import type { IPluginUiBridgeService } from "./contract.js";

/** Typical usage on the UI side: first prepare the sandbox to get the handle, and then give the handle to the webview for mounting; use `surface:<id>` for the panel scope. */
export async function examplePrepareAndMount(bridge: IPluginUiBridgeService) {
  const handle = await bridge.prepareSandbox({
    workspacePath: "/repo",
    sessionId: "session_1",
    pluginId: "example-plugin@example-marketplace",
    serverName: "plugin:example-plugin:widget",
    scopeId: "tool:call_1",
    resourceUri: "ui://example-plugin/widget.html",
    ownerWebContentsId: 1,
  });
  return { src: handle.shellUrl, partition: handle.partition, initId: handle.initId };
}

/** The page `resources/read` reads the binary resources of the same plug-in server via the bridge; the result is the same as MCP. */
export async function exampleReadBlob(bridge: IPluginUiBridgeService) {
  const result = await bridge.readResource({
    instance: {
      runtimeId: "test-agent",
      generation: 1,
      token: "test-token",
      appIdentity: "a".repeat(64),
    },
    workspacePath: "/repo",
    sessionId: "session_1",
    pluginId: "example-plugin@example-marketplace",
    serverName: "plugin:example-plugin:widget",
    uri: "ui://example-plugin/model.glb",
  });
  return result.contents[0]?.blob ?? null;
}

/** Sampling is bound to the existing page identity, the history is submitted by the App, and the results are only returned to the App. */
export function exampleSample(
  service: import("./samplingContract.js").IPluginUiSamplingService,
  scope: import("./contract.js").PluginUiPluginScope,
) {
  return service.sample({
    ...scope,
    operationId: "sample-1",
    request: {
      messages: [{ role: "user", content: { type: "text", text: "Explain 1/2" } }],
      maxTokens: 128,
    },
  });
}
