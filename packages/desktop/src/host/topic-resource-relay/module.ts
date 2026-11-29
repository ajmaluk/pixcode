/** Host is responsible for binding the physical connection of resource requests and the current logical session. */
export const windowTopicResourceRelayModule = {
  id: "window-topic-resource-relay",
  requires: ["services", "shared"],
  provides: ["window-topic-resource-relay"],
  publicEntrypoints: ["contract.ts", "../windowTopicResourceRelay.ts"],
} as const;
