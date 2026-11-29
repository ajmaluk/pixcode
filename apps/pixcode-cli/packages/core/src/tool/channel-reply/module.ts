/**
 * List of channel-reply-tool modules (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const channelReplyToolModule = {
  id: "channel-reply-tool",
  requires: ["shared", "pixcode-cli"],
  provides: ["channel-reply-tool"],
  publicEntrypoints: ["../handlers/reply-to-channel.ts", "contract.ts"],
} as const;
