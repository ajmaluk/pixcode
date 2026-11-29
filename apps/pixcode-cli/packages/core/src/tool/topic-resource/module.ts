/**
 * List of topic-resource-tool modules (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const topicResourceToolModule = {
  id: "topic-resource-tool",
  requires: ["shared", "pixcode-cli"],
  provides: ["topic-resource-tool"],
  publicEntrypoints: ["../handlers/read-topic-resource.ts", "contract.ts"],
} as const;
