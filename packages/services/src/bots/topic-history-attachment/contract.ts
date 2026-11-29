import type { BotTopicHistoryBatch, PixCodePromptFileAttachment } from "@pixcode/shared";

/**
 * Write a topic increment as a text/plain attachment sent with the user's message; return undefined when there is no message and no gap.
 * Each item in the resource index (A1, A2...) at the end of the attachment is the input object of ReadTopicResource. Pure function, no IO.
 */
export type CreateTopicHistoryAttachment = (
  batch: BotTopicHistoryBatch,
  inputId: string,
  title: string,
) => PixCodePromptFileAttachment | undefined;
