import {
  createPixCodeApp,
  startProcessProviderRegistryRuntime,
} from "../../../../../../apps/pixcode-cli/packages/bootstrap/dist/index.js";

// MCP hot updates are not available for current products. This driver is only used for Runtime/Adapter HTTP integration tests:
// Injecting directory changes that do not replace model adapter, compact, persistence or announcement logic does not count as MCP user flow E2E.
const providers = await startProcessProviderRegistryRuntime(process.env);
const options = JSON.parse(process.argv[3] ?? "{}");
const recordingTool = "mcp__catalog__lookup";
const recordedRequests = [];
const app = await createPixCodeApp({
  providerRegistry: providers.runtime.registryService,
  configuredDefaultModelSelection: providers.configuredDefaultModelSelection,
  env: process.env,
  // Memory events that have completed the turn will cut off messages; evidence is collected when the real event arrives, and statistics cannot be used as text afterwards.
  eventSink: {
    onSessionEvent(event) {
      if (event.type === "model_request") recordedRequests.push(structuredClone(event.payload));
    },
  },
  runtimeConfig: {
    workingDirectory: process.cwd(),
    toolSearch: { mode: options.mode ?? "native" },
    modelStreaming: process.argv[2] ?? "on",
    titleGeneration: { enabled: false },
    toolAllowlist: [
      "Read",
      "ToolSearch",
      "TaskOutput",
      "TodoRead",
      "DeferredToolCall",
      ...(options.recording ? [recordingTool] : []),
    ],
    ...(options.autoCompact
      ? { compact: { contextWindow: 40000, bufferTokens: 10, summaryReserveTokens: 0 } }
      : {}),
  },
});
// The first user execution initializes the shell and rebuilds the built-in tools; this boundary is completed before injecting the directory scene.
await app.runtime.ensureSessionPersistedForExternalActivity("E2E_TOOLSEARCH_CATALOG_SETUP");
await app.resume();
const registry = app.runtime.getToolRegistry();
const original = new Map(registry.list().map((name) => [name, registry.get(name)]));
process.on("message", async ({ id, command, name, state, prompt }) => {
  try {
    let value;
    if (command === "catalog") {
      if (state === "absent") registry.unregister(name);
      else {
        const entry = original.get(name);
        if (!entry) throw new Error(`Unknown test tool: ${name}`);
        registry.register(
          { ...entry, metadata: { ...entry.metadata, alwaysLoad: state === "resident" } },
          { silentDuplicateWarning: true },
        );
      }
      app.runtime.invalidateToolCache();
    } else if (command === "turn") {
      await app.submitPrompt(prompt);
    } else if (command === "history") {
      value = app.runtime.messageHistory.toRuntimeEntries();
    } else if (command === "records") {
      value = recordedRequests;
    } else if (command === "close") {
      await app.close();
      providers.dispose();
      process.send({ id, value });
      process.disconnect();
      return;
    } else throw new Error(`Unknown driver command: ${command}`);
    process.send({ id, value });
  } catch (error) {
    process.send({ id, error: error.stack ?? String(error) });
  }
});
process.send({ ready: true });
