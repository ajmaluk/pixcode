import { deferred } from "./session-facade-fixture.js";
import { describe, expect, it, vi } from "vitest";
import {
  DefaultRuntimeConfig,
  createProjectId,
  createSessionId,
  type ModelSelection,
} from "@pixcode/contracts";
import type { AgentRuntime } from "@pixcode/core";
import { createSessionFacade } from "../src/app/session-facade.js";

describe("session facade shutdown", () => {
  it("keeps group mode changes in the session rather than the project", async () => {
    const saveProjectPermissionMode = vi.fn();
    const updateSession = vi.fn(async () => undefined);
    const setExecutionState = vi.fn();
    const facade = createSessionFacade({
      configResult: { config: DefaultRuntimeConfig },
      sessionId: "group-session",
      traceContext: { traceId: "group-mode" },
      runtime: { getMode: () => "build", setExecutionState },
      logger: { info: vi.fn(), warn: vi.fn() },
      localSettingStore: { saveProjectPermissionMode },
      sessionStore: {
        getSession: async () => ({ permission: { version: 1, scope: "session", mode: "build" } }),
        updateSession,
      },
    } as never);
    await facade.setMode("yolo");
    expect(saveProjectPermissionMode).not.toHaveBeenCalled();
    expect(updateSession).toHaveBeenCalledWith({
      id: "group-session",
      permission: { version: 1, scope: "session", mode: "yolo" },
    });
    expect(setExecutionState).toHaveBeenCalledWith({ mode: "yolo" }, { traceId: "group-mode" });
  });

  // Closing sequence (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Engine ownership" rule 2): The closing of dwf is sandwiched in
  // Between beginShutdown and resource shutdown - the former allows the final state notification brought by the settlement to be discarded, and the latter allows the sub-agent to still have
  // execution / MCP / store is available, the engine and journal can write your own.
  it("closes all work owners before releasing shared resources", async () => {
    const drainGate = deferred<void>();
    const calls: string[] = [];
    const closeOwnedWork = vi.fn(async () => {
      calls.push("drain:start");
      await drainGate.promise;
      calls.push("drain");
    });
    const facade = createSessionFacade({
      closeDynamicWorkflowRuns: async () => {
        calls.push("dwf");
      },
      closeScriptWorkflowRuns: async () => {
        calls.push("script");
      },
      configResult: {
        config: DefaultRuntimeConfig,
        configPort: {} as never,
        sources: {} as never,
      },
      getConfiguredMcpServers: () => ({}),
      executionPort: {
        async close() {
          calls.push("execution");
        },
      } as never,
      logger: {} as never,
      loggerFactory: {} as never,
      mcpPort: {
        async close() {
          calls.push("mcp");
        },
      } as never,
      modelAdapter: {} as never,
      modelConfig: undefined,
      ownsExecutionPort: true,
      ownsMcpPort: true,
      ownsSessionStore: true,
      prepareResume: async () => {},
      prepareUserExecutionBoundary: async () => {},
      projectID: createProjectId("session-facade-memory-drain"),
      resolveUiLocale: () => "en-US",
      runtime: {
        beginShutdown: vi.fn(() => {
          calls.push("shutdown");
        }),
        closeBrowserSession: async () => {
          calls.push("browser");
        },
        closeOwnedWork,
        getModelRef: () => ({ providerId: "builtin:pixcode", modelId: "GLM-5" }),
      } as unknown as AgentRuntime,
      sessionId: createSessionId("session-facade-memory-drain"),
      sessionStore: {
        close() {
          calls.push("store");
        },
      } as never,
      traceContext: {} as never,
      untrustedProjectMcpServers: new Set(),
      workingDirectory: "/workspace",
    });

    const closing = facade.close?.();
    await nextTask();
    expect(calls).toEqual(["shutdown", "drain:start", "dwf", "script"]);

    drainGate.resolve();
    await closing;

    expect(closeOwnedWork).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([
      "shutdown",
      "drain:start",
      "dwf",
      "script",
      "drain",
      "shutdown",
      "browser",
      "execution",
      "mcp",
      "store",
    ]);
  });

  // The stuck or wrong dwf shutdown cannot consume the resource shutdown: the worst case is to leave a line of orphan run, which will be converged during the next construction.
  // However, if the resource is not closed, it will leak child processes, MCP connections and sqlite handles.
  it("still closes owned resources when closing dynamic workflow runs throws", async () => {
    const calls: string[] = [];
    const warn = vi.fn();
    const facade = createSessionFacade({
      closeDynamicWorkflowRuns: async () => {
        calls.push("dwf");
        throw new Error("engine refused to stop");
      },
      configResult: {
        config: DefaultRuntimeConfig,
        configPort: {} as never,
        sources: {} as never,
      },
      getConfiguredMcpServers: () => ({}),
      executionPort: {
        async close() {
          calls.push("execution");
        },
      } as never,
      logger: { warn } as never,
      loggerFactory: {} as never,
      mcpPort: {
        async close() {
          calls.push("mcp");
        },
      } as never,
      modelAdapter: {} as never,
      modelConfig: undefined,
      ownsExecutionPort: true,
      ownsMcpPort: true,
      ownsSessionStore: true,
      prepareResume: async () => {},
      prepareUserExecutionBoundary: async () => {},
      projectID: createProjectId("session-facade-dwf-close-throws"),
      resolveUiLocale: () => "en-US",
      runtime: {
        beginShutdown: () => {
          calls.push("shutdown");
        },
        closeBrowserSession: async () => {
          calls.push("browser");
        },
        closeOwnedWork: async () => {
          calls.push("drain");
        },
      } as unknown as AgentRuntime,
      sessionId: createSessionId("session-facade-dwf-close-throws"),
      sessionStore: {
        close() {
          calls.push("store");
        },
      } as never,
      traceContext: {} as never,
      untrustedProjectMcpServers: new Set(),
      workingDirectory: "/workspace",
    });

    await expect(facade.close?.()).rejects.toBeInstanceOf(AggregateError);

    expect(calls).toEqual([
      "shutdown",
      "drain",
      "dwf",
      "shutdown",
      "browser",
      "execution",
      "mcp",
      "store",
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("session facade model selection", () => {
  it("reads and updates the session selection without projecting a runtime ModelSelection", async () => {
    let modelSelection: ModelSelection = {
      providerId: "temporary-provider",
      modelId: "temporary-model",
      options: { reasoningLevel: "high" },
    };
    // Facade's completion and query must observe the same View; the old fake only has lookup, missing the formal getView contract.
    const provider = {
      providerId: "temporary-provider",
      config: { label: "Temporary", enabled: true },
      models: [
        {
          modelId: "temporary-model",
          config: {
            optionSpecs: {
              reasoningLevel: { values: ["low", "high"] },
            },
          },
        },
      ],
    };
    const saveSessionEntry = vi.fn(async () => {});
    const markContextCompositionChanged = vi.fn();
    const validateSelection = vi.fn((selection: ModelSelection) =>
      selection.options?.reasoningLevel === "invalid"
        ? {
            ok: false,
            code: "reasoning-level-not-supported",
            ...selection,
            reasoningLevel: "invalid",
          }
        : { ok: true },
    );
    const facade = createSessionFacade({
      configResult: {
        config: DefaultRuntimeConfig,
        configPort: {} as never,
        sources: {} as never,
      },
      getConfiguredMcpServers: () => ({}),
      executionPort: {} as never,
      logger: { info: vi.fn(), warn: vi.fn() } as never,
      loggerFactory: {} as never,
      localSettingStore: {
        getProjectPermissionMode: () => null,
        saveProjectPermissionMode: vi.fn(),
      },
      ownsExecutionPort: false,
      ownsMcpPort: false,
      ownsSessionStore: false,
      prepareResume: async () => {},
      prepareUserExecutionBoundary: async () => {},
      projectID: createProjectId("session-facade-selection"),
      providerRegistry: {
        getProvider: () => provider,
        getModel: () => provider.models[0],
        getView: () => ({ providers: [provider] }),
        validateSelection,
      } as never,
      resolveUiLocale: () => "en-US",
      runtime: {
        getSessionModelSelection: () => modelSelection,
        setSessionModelSelection: (selection: typeof modelSelection) => {
          modelSelection = selection;
        },
        markContextCompositionChanged,
        updateConfig: vi.fn(),
        recordPendingModelChange: vi.fn(),
      } as unknown as AgentRuntime,
      sessionId: createSessionId("session-facade-selection"),
      sessionStore: { saveSessionEntry } as never,
      traceContext: { traceId: "trace-selection" } as never,
      untrustedProjectMcpServers: new Set(),
      workingDirectory: "/workspace",
    });

    expect(facade.getModel()).toBe("temporary-provider/temporary-model");
    expect(facade.getDefaultThoughtLevel()).toBeUndefined();
    expect(facade.getThoughtLevel()).toBe("high");
    expect(facade.listThoughtLevels()).toEqual(["low", "high"]);
    await expect(
      facade.setModel("temporary-provider/temporary-model", { transient: true }),
    ).resolves.not.toHaveProperty("thoughtLevel");
    // Cross-model switching only updates the model identity; Reasoning has no default value and must be chosen separately by the user.
    expect(modelSelection).toEqual({
      providerId: "temporary-provider",
      modelId: "temporary-model",
    });
    await expect(facade.setThoughtLevel("low")).resolves.toMatchObject({
      previousThoughtLevel: undefined,
      thoughtLevel: "low",
    });
    expect(modelSelection.options?.reasoningLevel).toBe("low");

    // The structured commands of Bot /model must be applied completely and cannot be converted into strings first and lose the gear.
    saveSessionEntry.mockClear();
    const submitted: ModelSelection = {
      providerId: "temporary-provider",
      modelId: "temporary-model",
      options: { reasoningLevel: "high" },
    };
    await facade.setModel(submitted);
    expect(validateSelection).toHaveBeenLastCalledWith(submitted);
    expect(modelSelection).toEqual(submitted);
    expect(saveSessionEntry).toHaveBeenCalledTimes(1);
    expect(saveSessionEntry).toHaveBeenLastCalledWith(expect.objectContaining({ data: submitted }));
    submitted.options!.reasoningLevel = "low";
    expect(modelSelection.options?.reasoningLevel).toBe("high");

    saveSessionEntry.mockClear();
    await expect(
      facade.setModel({ ...submitted, options: { reasoningLevel: "invalid" } }),
    ).rejects.toThrow("not supported");
    expect(modelSelection.options?.reasoningLevel).toBe("high");
    expect(saveSessionEntry).not.toHaveBeenCalled();
    // Each time the model is successfully changed, the context composition will be invalidated and notified; the time when the verification fails is not counted (context-composition.md §3.4).
    expect(markContextCompositionChanged).toHaveBeenCalledTimes(2);
  });

  // ZCT-2109847556412547072: App sets the gear before the first message of the deferred session, and the entry is written because the session line is not created.
  // FOREIGN KEY is reported; the first persistence will be rewritten with the current selection, so only debug is recorded in this sequence, and the persisted session still needs to warn.
  it.each([
    [false, "debug", "session.model_selection.persist_deferred"],
    [true, "warn", "session.model_selection.persist_failed"],
  ] as const)("selection write failure records %s when sessionPersisted=%s", async (persisted, level, event) => {
    let modelSelection: ModelSelection = {
      providerId: "temporary-provider",
      modelId: "temporary-model",
      options: { reasoningLevel: "high" },
    };
    const provider = {
      providerId: "temporary-provider",
      config: { label: "Temporary", enabled: true },
      models: [
        {
          modelId: "temporary-model",
          config: { optionSpecs: { reasoningLevel: { values: ["low", "high"] } } },
        },
      ],
    };
    const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn() };
    const saveSessionEntry = vi.fn(async () => {
      throw new Error("FOREIGN KEY constraint failed");
    });
    const facade = createSessionFacade({
      configResult: { config: DefaultRuntimeConfig, configPort: {} as never, sources: {} as never },
      configuredMcpServers: {},
      executionPort: {} as never,
      logger: logger as never,
      loggerFactory: {} as never,
      localSettingStore: {
        getProjectPermissionMode: () => null,
        saveProjectPermissionMode: vi.fn(),
      },
      ownsExecutionPort: false,
      ownsMcpPort: false,
      ownsSessionStore: false,
      prepareResume: async () => {},
      prepareUserExecutionBoundary: async () => {},
      projectID: createProjectId("session-facade-deferred-selection"),
      providerRegistry: {
        getProvider: () => provider,
        getModel: () => provider.models[0],
        getView: () => ({ providers: [provider] }),
        validateSelection: () => ({ ok: true }),
      } as never,
      resolveUiLocale: () => "en-US",
      runtime: {
        getSessionModelSelection: () => modelSelection,
        setSessionModelSelection: (selection: ModelSelection) => {
          modelSelection = selection;
        },
        isSessionPersisted: () => persisted,
        markContextCompositionChanged: vi.fn(),
        updateConfig: vi.fn(),
        recordPendingModelChange: vi.fn(),
      } as unknown as AgentRuntime,
      sessionId: createSessionId("session-facade-deferred-selection"),
      sessionStore: { saveSessionEntry } as never,
      traceContext: { traceId: "trace-deferred-selection" } as never,
      untrustedProjectMcpServers: new Set(),
      workingDirectory: "/workspace",
    });

    // The selection still takes effect in the current runtime, and failure will not be disguised as a switch failure.
    await expect(facade.setThoughtLevel("low")).resolves.toMatchObject({ thoughtLevel: "low" });
    expect(modelSelection.options?.reasoningLevel).toBe("low");
    expect(saveSessionEntry).toHaveBeenCalledTimes(1);
    const other = level === "debug" ? logger.warn : logger.debug;
    expect(logger[level]).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ event, error: "FOREIGN KEY constraint failed" }),
    );
    expect(other).not.toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ event: expect.stringMatching(/^session\.model_selection\./) }),
    );
  });
});

async function nextTask(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

it("lists and connects the current MCP configuration instead of the initial map", async () => {
  let configured: Record<string, { type: string; command: string }> = {
    old: { type: "stdio", command: "old" },
  };
  const connectServer = vi.fn(async () => ({ status: "connected" }));
  const facade = createSessionFacade({
    configResult: { config: DefaultRuntimeConfig },
    runtime: {},
    getConfiguredMcpServers: () => configured,
    mcpPort: { status: async () => ({}), connectServer },
    traceContext: { traceId: "mcp-config" },
    workingDirectory: "/workspace",
  } as never);
  expect(Object.keys(await facade.listMcpServers())).toEqual(["old"]);
  configured = { next: { type: "stdio", command: "next" } };
  expect(Object.keys(await facade.listMcpServers())).toEqual(["next"]);
  await expect(facade.connectMcpServer("old")).rejects.toThrow("not configured");
  await facade.connectMcpServer("next");
  expect(connectServer).toHaveBeenCalledWith("next", configured.next, expect.anything());
});
