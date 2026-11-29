import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Writable } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createNodeProviderRuntimePathEnv } from "@pixcode/provider-node";

const telemetryMocks = vi.hoisted(() => ({
  preparationOptions: [] as unknown[],
  discoveryOwners: [] as unknown[],
  disposePluginDiscovery: vi.fn(),
  preparePlugins: vi.fn(async () => []),
  disposePluginPreparation: vi.fn(async () => {}),
  createdApp: vi.fn(),
  preparationOwners: [] as unknown[],
  closeMcp: vi.fn(async () => {}),
  emitMcpOnStart: false,
  emitToolOnAppCreate: false,
  appOptions: [] as Array<{ mcpStartupPolicy?: string }>,
  disposeProcessProviderRegistryRuntime: vi.fn(),
  disposeProviderRegistryRuntime: vi.fn(),
  prepareModelTelemetryEnv: vi.fn(async (env: Record<string, string | undefined>) => env),
  shutdownPreparedModelTelemetry: vi.fn(async () => {}),
}));

vi.mock("@pixcode/adapters/plugins", async (importOriginal) => {
  const original = await importOriginal<typeof import("@pixcode/adapters/plugins")>();
  return {
    ...original,
    createNodePluginAdapter(options: Parameters<typeof original.createNodePluginAdapter>[0]) {
      const adapter = original.createNodePluginAdapter(options);
      const dispose = adapter.dispose.bind(adapter);
      adapter.dispose = () => {
        telemetryMocks.disposePluginDiscovery();
        dispose();
      };
      telemetryMocks.discoveryOwners.push(adapter);
      return adapter;
    },
  };
});

vi.mock("../src/app/bundled-plugins.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/app/bundled-plugins.js")>();
  return {
    ...original,
    createOfficialPluginPreparation(
      options: Parameters<typeof original.createOfficialPluginPreparation>[0],
    ) {
      const owner = {
        startupDegraded: false,
        resolvePlugins: async (resolve: () => Promise<unknown>) => await resolve(),
        prepare: telemetryMocks.preparePlugins,
        dispose: telemetryMocks.disposePluginPreparation,
        invalidate: () => {},
        signal: new AbortController().signal,
      };
      telemetryMocks.preparationOptions.push(options);
      telemetryMocks.preparationOwners.push(owner);
      return owner;
    },
  };
});

vi.mock("../src/app/process-provider-registry-runtime.js", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../src/app/process-provider-registry-runtime.js")>();
  return {
    ...original,
    async startProcessProviderRegistryRuntime(
      ...args: Parameters<typeof original.startProcessProviderRegistryRuntime>
    ) {
      const started = await original.startProcessProviderRegistryRuntime(...args);
      return {
        ...started,
        dispose() {
          telemetryMocks.disposeProcessProviderRegistryRuntime();
          started.dispose();
        },
        runtime: new Proxy(started.runtime, {
          get(target, property, receiver) {
            if (property !== "dispose") return Reflect.get(target, property, receiver);
            return () => {
              telemetryMocks.disposeProviderRegistryRuntime();
              target.dispose();
            };
          },
        }),
      };
    },
  };
});

vi.mock("@pixcode/adapters/mcp", async (importOriginal) => {
  const original = await importOriginal<typeof import("@pixcode/adapters/mcp")>();
  return {
    ...original,
    createMcpAdapter: () => ({ close: telemetryMocks.closeMcp }),
    createMcpAdapterConnectionPool: () => ({
      acquireLease: () => ({ close: async () => {} }),
      close: telemetryMocks.closeMcp,
    }),
    createMcpTelemetryTracker(options: Parameters<typeof original.createMcpTelemetryTracker>[0]) {
      const tracker = original.createMcpTelemetryTracker(options);
      return {
        ...tracker,
        start() {
          tracker.start();
          if (!telemetryMocks.emitMcpOnStart) return;
          options.onResourceSamples?.([
            {
              mcpId: "builtin:node_repl",
              instanceToken: "cli-instance-01",
              sampledAt: 300000,
              intervalMs: 300000,
              processCount: 2,
              rssKbTotal: 120000,
              rssKbMaxProcess: 80000,
              cpuTimeMsDelta: 30000,
              uptimeMinutes: 5,
              platform: "linux",
              arch: "x64",
              logicalCpuCount: 8,
              totalMemoryGb: 32,
            },
          ]);
          options.onEvent({
            kind: "memory",
            mcpId: "builtin:node_repl",
            mcpInstanceId: "instance-1",
            mcpIsolation: "session",
            mcpSource: "builtin",
            memoryKb: 120000,
            memoryScope: "process_tree",
            orphanSuspected: false,
            ownerSessionCount: 1,
            unownedSeconds: 0,
            platform: "linux",
            arch: "x64",
            occurredAt: 300000,
          });
        },
      };
    },
  };
});

// Simulate the completed Bash at the App assembly boundary, and the verification entry will not lose the callback in the configuration transparent transmission.
vi.mock("../src/app/create-app.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/app/create-app.js")>();
  return {
    ...original,
    async createPixCodeApp(options: Parameters<typeof original.createPixCodeApp>[0]) {
      telemetryMocks.createdApp(options);
      telemetryMocks.appOptions.push(options ?? {});
      if (telemetryMocks.emitToolOnAppCreate)
        options.onToolExecResource?.({
          platform: "linux",
          toolName: "bash",
          durationMs: 40000,
          exitKind: "completed",
          sampleCount: 2,
          treeRssKbPeak: 300,
          treeCpuTimeMs: 6000,
          cliRssKb: 1024,
          systemFreeMemoryKb: 2048,
        });
      if (telemetryMocks.emitToolOnAppCreate)
        throw new Error("test app completed telemetry handoff");
      return original.createPixCodeApp(options);
    },
  };
});

vi.mock("@pixcode/telemetry", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@pixcode/telemetry")>()),
  prepareModelTelemetryEnv: telemetryMocks.prepareModelTelemetryEnv,
  shutdownPreparedModelTelemetry: telemetryMocks.shutdownPreparedModelTelemetry,
}));

import { runPixCodeProtocolAgent } from "../src/pixcode-protocol-entrypoint.js";

describe("PixCode Protocol telemetry lifecycle", () => {
  afterEach(() => {
    vi.clearAllMocks();
    telemetryMocks.emitMcpOnStart = false;
    telemetryMocks.emitToolOnAppCreate = false;
    telemetryMocks.preparationOwners = [];
    telemetryMocks.discoveryOwners = [];
    telemetryMocks.preparationOptions = [];
    telemetryMocks.appOptions = [];
  });

  it("does not enable the plugin startup budget or emit a degraded notification", async () => {
    const chunks: string[] = [];
    await runProtocolAgent(undefined, chunks);
    // The cold start seed is measured in Windows for about 3 seconds, and the protocol process disables the 3-second budget; the entry must no longer pass budget parameters.
    expect(telemetryMocks.preparationOptions).toEqual([undefined]);
    const messages = chunks
      .join("")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    expect(messages.some((message) => message.method === "startup/pluginsDegraded")).toBe(false);
  });

  it("prewarms plugins without a session and disposes the process preparation owner", async () => {
    await runProtocolAgent(undefined);
    expect(telemetryMocks.preparePlugins).toHaveBeenCalledOnce();
    expect(telemetryMocks.createdApp).not.toHaveBeenCalled();
    expect(telemetryMocks.disposePluginPreparation).toHaveBeenCalledOnce();
    expect(telemetryMocks.disposePluginDiscovery).toHaveBeenCalledOnce();
  });

  it.each([
    ["falls back to the local Host when injection is missing", undefined, "desktop_local_host"],
    ["preserves the remote Host injection", "remote_workspace_host", "remote_workspace_host"],
  ] as const)("%s", async (_label, injectedSurface, expectedSurface) => {
    await runProtocolAgent(injectedSurface);

    expect(telemetryMocks.prepareModelTelemetryEnv).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        runtimeSurface: expectedSurface,
      }),
    );
    expect(telemetryMocks.shutdownPreparedModelTelemetry).toHaveBeenCalledOnce();
  });

  it("OTLP Owner closes failed and remains bypassed", async () => {
    telemetryMocks.shutdownPreparedModelTelemetry.mockRejectedValueOnce(
      new Error("exporter shutdown failed"),
    );

    await expect(runProtocolAgent(undefined)).resolves.toBeUndefined();
  });

  it("MCP shutdown fails and continues to shut down OTLP Owner", async () => {
    telemetryMocks.closeMcp.mockRejectedValueOnce(new Error("mcp close failed"));

    await expect(runProtocolAgent(undefined)).resolves.toBeUndefined();

    expect(telemetryMocks.closeMcp).toHaveBeenCalledOnce();
    expect(telemetryMocks.shutdownPreparedModelTelemetry).toHaveBeenCalledOnce();
  });

  it("Bounded wait when MCP is closed and left floating and continues to close OTLP Owner", async () => {
    telemetryMocks.closeMcp.mockImplementationOnce(
      async () => await new Promise<void>(() => undefined),
    );

    await expect(runProtocolAgent(undefined)).resolves.toBeUndefined();

    expect(telemetryMocks.closeMcp).toHaveBeenCalledOnce();
    expect(telemetryMocks.shutdownPreparedModelTelemetry).toHaveBeenCalledOnce();
  }, 5_000);

  it("The MCP resource array is sent new notifications from the entrance, and the internal facts of the old memory are no longer sent to the protocol.", async () => {
    telemetryMocks.emitMcpOnStart = true;
    const chunks: string[] = [];
    await runProtocolAgent(undefined, chunks);
    const messages = chunks
      .join("")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    expect(messages.filter((message) => message.method === "process/mcpResourceSamples")).toEqual([
      {
        method: "process/mcpResourceSamples",
        params: [expect.objectContaining({ mcpId: "builtin:node_repl", rssKbTotal: 120000 })],
      },
    ]);
    expect(
      messages.some(
        (message) => message.method === "process/mcpTelemetry" && message.params?.kind === "memory",
      ),
    ).toBe(false);
  });

  it("App's Bash completion callback enters the independent protocol notification through the entrance", async () => {
    telemetryMocks.emitToolOnAppCreate = true;
    const chunks: string[] = [];
    await runProtocolAgent(undefined, chunks, true);
    expect(telemetryMocks.createdApp).toHaveBeenCalledWith(
      expect.objectContaining({
        pluginPreparation: telemetryMocks.preparationOwners[0],
        pluginDiscovery: telemetryMocks.discoveryOwners[0],
      }),
    );
    const messages = chunks
      .join("")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    expect(messages.find((message) => message.id === "test-create")?.error?.message).toBe(
      "test app completed telemetry handoff",
    );
    expect(messages.filter((message) => message.method === "process/toolExecResource")).toEqual([
      {
        method: "process/toolExecResource",
        params: expect.objectContaining({ toolName: "bash", durationMs: 40000 }),
      },
    ]);
  });

  it("Desktop protocol portal starts by requesting background MCP for interactive session", async () => {
    // Short-circuit of multiplexed callback testing: An error is thrown at the App assembly to avoid real assembly and only look at the options passed in at the entrance.
    telemetryMocks.emitToolOnAppCreate = true;
    await runProtocolAgent(undefined, [], true);
    expect(telemetryMocks.appOptions.map((options) => options.mcpStartupPolicy)).toEqual([
      "background",
    ]);
  });

  it("Release the complete Process Provider Registry Runtime owner when the Protocol is closed", async () => {
    await runProtocolAgent(undefined);

    expect(telemetryMocks.disposeProcessProviderRegistryRuntime).toHaveBeenCalledOnce();
    expect(telemetryMocks.disposeProviderRegistryRuntime).not.toHaveBeenCalled();
  });
});

async function runProtocolAgent(
  runtimeSurface: "remote_workspace_host" | undefined,
  outputChunks?: string[],
  createSession = false,
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "pixcode-protocol-telemetry-lifecycle-"));
  try {
    const providerEnv = await createProtocolProviderEnv(root);
    const input = new PassThrough();
    if (createSession)
      input.write(
        JSON.stringify({
          id: "test-create",
          method: "session/create",
          params: { workspace: { workspacePath: root, workspaceKey: root } },
        }) + "\n",
      );
    else input.end();
    await runPixCodeProtocolAgent({
      env: {
        PIXCODE_LOG_DIR: join(root, "log"),
        PIXCODE_SESSION_DB_PATH: join(root, "session.sqlite"),
        PIXCODE_STORAGE_DIR: root,
        ...providerEnv,
        ...(runtimeSurface ? { PIXCODE_TELEMETRY_RUNTIME_SURFACE: runtimeSurface } : {}),
      },
      input,
      output: new Writable({
        write(chunk, _encoding, callback) {
          outputChunks?.push(chunk.toString());
          if (createSession)
            for (const line of chunk.toString().split("\n").filter(Boolean)) {
              const message = JSON.parse(line);
              if (message.method === "session/requestRuntimePreferences")
                input.write(
                  JSON.stringify({
                    id: message.id,
                    result: { nativeSearchEnhancementsEnabled: false },
                  }) + "\n",
                );
            }
          if (
            createSession &&
            chunk
              .toString()
              .split("\n")
              .filter(Boolean)
              .some((line: string) => JSON.parse(line).id === "test-create")
          )
            input.end();
          callback();
        },
      }),
    });
  } finally {
    await rm(root, { force: true, recursive: true });
  }
}

async function createProtocolProviderEnv(root: string): Promise<Record<string, string>> {
  const pixcodeBuiltinFilePath = join(root, "pixcode-builtin.json");
  const personalFilePath = join(root, "provider-personal.json");
  const emptyBuiltinRelease = JSON.stringify({
    // The old fixture uses the retired v2 unwind structure, causing the lifecycle to be rejected by the schema before the lifecycle has started.
    schemaVersion: 1,
    revision: 1,
    config: {
      providerConfigRules: { providerRules: [], templateRules: [] },
      modelConfigRules: {
        modelRules: [],
        modelApiRules: [],
        providerSiteRules: [],
        templateModelRules: [],
        builtinProviderModelRules: [],
      },
    },
  });
  const emptyPersonalConfig = JSON.stringify({
    schemaVersion: 1,
    providers: {},
    modelConfigRules: [],
  });
  await Promise.all([
    writeFile(pixcodeBuiltinFilePath, emptyBuiltinRelease),
    writeFile(personalFilePath, emptyPersonalConfig),
  ]);
  return createNodeProviderRuntimePathEnv({ pixcodeBuiltinFilePath, personalFilePath });
}
