/**
 * List of conversation-share-interaction modules (architecture-governance managed module).
 * Layer: ui. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const conversationShareInteractionModule = {
  id: "conversation-share-interaction",
  requires: ["services", "shared", "ui"],
  provides: ["conversation-share-interaction"],
  publicEntrypoints: [
    "index.ts",
    "contract.ts",
    "ConversationSharePopover.tsx",
    "ConversationShareExpiryPicker.tsx",
    "ConversationSharePreflightStatus.tsx",
    "conversationSharePopoverActions.ts",
    "conversationSharePreflightRequest.ts",
    "conversationSharePreflightResponse.ts",
    "SettingsShareManagement.tsx",
  ],
} as const;
