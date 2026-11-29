import { createTopicHistoryAttachment } from "#src/bots/topicHistoryAttachment.js";
import type { CreateTopicHistoryAttachment } from "#src/bots/topic-history-attachment/contract.js";

/** The caller only relies on the attachment results and does not parse the text format. */
export const exampleCreateTopicHistoryAttachment: CreateTopicHistoryAttachment =
  createTopicHistoryAttachment;
