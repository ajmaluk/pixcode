/** Presentation layer ownership of user message body combination; does not own message or queue status. */
export const conversationUserInputPresentationModule = {
  id: "conversation-user-input-presentation",
  requires: ["ui", "shared", "image-preview-editor"],
  provides: ["conversation-user-input-presentation"],
  publicEntrypoints: ["contract.ts", "../v4/ConversationUserInputBubble.tsx"],
} as const;
