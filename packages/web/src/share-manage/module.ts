/**
 * web-share-manage module manifest (architecture-governance managed module).
 * Layer: ui. Keep requires in sync with architecture-policy.yaml (verified by the checker).
 */
export const webShareManageModule = {
  id: "web-share-manage",
  requires: ["shared", "ui", "web", "web-auth"],
  provides: ["web-share-manage"],
  publicEntrypoints: ["index.ts", "contract.ts", "mockConversationShareManageClient.ts"],
} as const;
