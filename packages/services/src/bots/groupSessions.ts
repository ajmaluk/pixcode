import type { BotActor, BotContextState } from "@pixcode/shared";

/** The group identity cannot be replaced by the sender, otherwise multiple people will join the private chat or create tasks independently. */
export function getBotConversationKey(
  actor: Pick<BotActor, "botId" | "chatType" | "chatId" | "threadId" | "conversationThreadId">,
): string {
  if (actor.chatType === "private") return actor.botId;
  const chatId = actor.chatId?.trim();
  if (!chatId) throw new Error("Group chat ID is required");
  // The old default group key remains unchanged; topics must go into independent keys and cannot override group default tasks.
  const threadId = (
    actor.conversationThreadId !== undefined ? actor.conversationThreadId : actor.threadId
  )?.trim();
  return JSON.stringify(threadId ? [actor.botId, chatId, threadId] : [actor.botId, chatId]);
}

export function getBotStateKey(context: BotContextState): string {
  return getBotConversationKey({
    botId: context.botId,
    chatType: context.group ? "group" : "private",
    chatId: context.group?.chatId,
    threadId: context.group?.threadId,
  });
}

export function isGroupOwnerCommand(command: string): boolean {
  return !["help", "status", "message", "answer"].includes(command);
}

export function canAnswerGroupQuestion(
  actorId: string,
  ownerId: string,
  initiatorId: string | undefined,
  isPlan: boolean,
): boolean {
  return actorId === ownerId || (!isPlan && actorId === initiatorId);
}
