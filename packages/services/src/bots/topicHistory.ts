import type {
  BotTopicHistoryBatch,
  BotTopicHistoryRequest,
  BotTopicMessage,
} from "@pixcode/shared";

/** Distinguish between permission denial and temporary network errors to avoid incorrectly guiding users to authorize. */
export class TopicHistoryPermissionError extends Error {}

interface TopicHistoryReader {
  /** Native thread containers are paginated in reverse order of creation time; the interface does not support time filtering. */
  list(page?: string): Promise<{ messages: BotTopicMessage[]; next?: string }>;
  get(messageId: string): Promise<BotTopicMessage>;
  hydrate?(message: BotTopicMessage): Promise<BotTopicMessage>;
}

/** Only prepare immutable backgrounds, do not advance checkpoints; advancement must wait until CLI admission confirmation. */
export async function readTopicHistory(
  request: BotTopicHistoryRequest,
  reader: TopicHistoryReader,
): Promise<BotTopicHistoryBatch> {
  // The root message @ must also access the native history interface for the first time, and permission verification cannot be skipped because there are no old messages.
  if (request.messageId === request.rootMessageId && !request.checkpoint) {
    await reader.list();
    return { messages: [], checkpoint: request.messageId, hasGap: false };
  }
  const seen = new Set<string>();
  const messages: BotTopicMessage[] = [];
  let boundaryFound = false;
  let checkpointFound = !request.checkpoint;
  let hasGap = false;
  let page: string | undefined;
  let examined = 0;
  let finished = false;
  const validate = (message: BotTopicMessage) => {
    if (message.chatId !== request.chatId || message.threadId !== request.threadId)
      throw new Error("Topic history scope mismatch");
  };
  // The limited number of pages also limits the scanning of a large number of new messages after this @, preventing hot topics from never catching up.
  for (let pages = 0; pages < 8 && !finished; pages += 1) {
    const batch = await reader.list(page);
    for (const message of batch.messages) {
      validate(message);
      if (seen.has(message.id)) continue;
      seen.add(message.id);
      if (!boundaryFound) {
        if (message.id === request.messageId) boundaryFound = true;
        continue;
      }
      if (message.id === request.checkpoint) {
        checkpointFound = true;
        finished = true;
        break;
      }
      if (examined >= 200) {
        hasGap = true;
        finished = true;
        break;
      }
      examined += 1;
      if (message.deleted) hasGap = true;
      if (!message.deleted && message.id !== request.rootMessageId) messages.push(message);
    }
    if (!batch.next) finished = true;
    else if (!finished) page = batch.next;
  }
  if (!boundaryFound) throw new Error("Topic history invocation boundary unavailable");
  if (!finished || !checkpointFound) hasGap = true;
  messages.reverse();
  if (!request.checkpoint) {
    const root = await reader.get(request.rootMessageId);
    validate(root);
    if (root.deleted) hasGap = true;
    else if (root.id !== request.messageId) messages.unshift(root);
  }
  // Cards outside the history window and deleted cannot block this round of input due to failure to read the text; filter first and then read the necessary materials.
  if (reader.hydrate) {
    const hydrated = await Promise.all(messages.map((message) => reader.hydrate!(message)));
    messages.splice(0, messages.length, ...hydrated);
  }
  // Card text and bot confirmation replies are not discussion material; scanning still preserves native boundaries to avoid breaking checkpoints.
  const isBot = (message: BotTopicMessage) => message.senderType === "app";
  const cards = new Set(
    messages
      .filter((message) => isBot(message) && message.controlCard === true)
      .map((message) => message.id),
  );
  return {
    messages: messages.filter(
      (message) =>
        !cards.has(message.id) &&
        !(isBot(message) && message.parentId && cards.has(message.parentId)),
    ),
    checkpoint: request.messageId,
    hasGap,
  };
}
