/**
 * List of bot-topic-history-attachment modules (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const botTopicHistoryAttachmentModule = {
  id: "bot-topic-history-attachment",
  requires: ["shared"],
  provides: ["bot-topic-history-attachment"],
  publicEntrypoints: ["../topicHistoryAttachment.ts", "contract.ts"],
} as const;
