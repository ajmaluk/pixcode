import * as executionAdapters from "@pixcode/adapters/exec";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNodeFileSystemAdapter } from "@pixcode/adapters/fs";
import { createInMemorySessionEventStore, createSqliteSessionStore } from "@pixcode/adapters/storage";
import { type AgentRuntime, PermissionService, defaultPermissionConfig } from "@pixcode/core";
import { createModelTelemetry } from "@pixcode/telemetry";
import {
  createRootTraceContext,
  createSessionId,
  createToolCallId,
  createTraceId,
  CREATE_WORKFLOW_TOOL_NAME,
  ESCALATE_TOOL_NAME,
  EVAL_WORKFLOW_SNIPPET_TOOL_NAME,
  LIST_SAVED_WORKFLOWS_TOOL_NAME,
  LIST_WORKFLOW_RUNS_TOOL_NAME,
  type McpConnectionSnapshot,
  type McpServerToolSnapshot,
  type Model,
  type ModelResult,
  type ModelSelection,
  type PermissionBrokerRequest,
  SessionEventType,
  SUBMIT_RESULT_TOOL_NAME,
  type SessionEvent,
  type SessionEventStorePort,
  type SessionStorePort,
  type SkillRoot,
  type WorkflowEscalatePort,
  type WorkflowSubmitPort,
} from "@pixcode/contracts";
import {
  createScriptWorkflowAgentRuntime,
  createWorkflowChildSkillPort,
  type ScriptWorkflowAgentRuntimeDeps,
} from "../src/app/script-workflow-child-runtime.js";
import { createProtocolBrowserControlBroker } from "../src/pixcode-protocol/browser-control-broker.js";
import type { PixCodeProtocolAgentServerContext } from "../src/pixcode-protocol/server-types.js";
import {
  parseWorkflowSubagentPermissionMode,
  workflowActorInteractionDescription,
  workflowActorPermissionPolicy,
  type WorkflowSubagentPermissionMode,
} from "../src/app/workflow-actor-permission.js";
import { workflowActorToolPolicy } from "../src/app/workflow-actor-tools.js";
import {
  createTestAgentRuntime,
  createTestModelFactory,
  createTestModelFactoryFromAdapter,
} from "./helpers/test-agent-runtime.js";

/**
 * The live broadcast channel of actor transcript (same as subagent). Three things were nailed:
 * The shared event store, the sink starts from seq 1 during the construction period, and there is exactly one copy of the event in the shared store.
 */
describe("script workflow child runtime — actor transcript live channel", () => {
  const parentSessionId = createSessionId("dwf-parent");
  const actorSessionId = createSessionId("dwf-actor-a-1");

  let tempRoot: string;
  let parentStore: SessionEventStorePort;
  let sessionStore: SessionStorePort;
  let parentRuntime: AgentRuntime;
  let forwarded: SessionEvent[];

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "pixcode-actor-transcript-"));
    parentStore = createInMemorySessionEventStore();
    sessionStore = await createSqliteSessionStore({ dbPath: ":memory:" });
    forwarded = [];
    parentRuntime = createTestAgentRuntime(
      parentSessionId,
      { workingDirectory: tempRoot },
      {
        eventStore: parentStore,
        fileSystemPort: createNodeFileSystemAdapter(),
        modelFactory: scriptedModelFactory,
      },
    );
    // The protocol server listens to the parent record's own runtime subscription (server-operations.ts's
    // `record.unsubscribe = app.runtime.subscribeEvents(...)`), sub-sessionId of detached
    // There it is routed into a live topic. The test therefore breaks on the same face, rather than any injected bypass.
    parentRuntime.subscribeEvents({
      onSessionEvent: (event) => {
        forwarded.push(event);
      },
    });
  });

  afterEach(async () => {
    await rm(tempRoot, { force: true, recursive: true });
  });

  // The model factory of the parent session: in production, the child and the main turn share the one created by create-app (see
  // deps.modelFactory of script-workflow-child-runtime.ts).
  const scriptedModelFactory = createTestModelFactoryFromAdapter({
    async generateText() {
      return {
        finishReason: "stop",
        providerMetadata: undefined,
        text: "actor done",
        usage: { inputTokens: 3, outputTokens: 2, totalTokens: 5 },
      } as unknown as ModelResult;
    },
  });

  function makeDeps(): ScriptWorkflowAgentRuntimeDeps {
    return {
      agentTelemetry: createModelTelemetry().agentExecution,
      appOptions: { env: process.env },
      appVersion: "0.0.0-test",
      configResult: {
        config: {
          features: { skill: false },
          modelStream: { idleTimeoutMs: 0 },
          network: {},
          skillOverrides: {},
          skills: { enabled: false, roots: [] },
        },
      },
      fileSystemPort: createNodeFileSystemAdapter(),
      imageProcessorPort: {},
      logger: undefined,
      modelFactory: scriptedModelFactory,
      permissionService: new PermissionService(defaultPermissionConfig),
      runtime: parentRuntime,
      runtimeConfig: { workingDirectory: tempRoot },
      sessionId: parentSessionId,
      sessionStore,
      storageRoot: tempRoot,
      workingDirectory: tempRoot,
    } as unknown as ScriptWorkflowAgentRuntimeDeps;
  }

  async function makeActorRuntime(): Promise<AgentRuntime> {
    return createScriptWorkflowAgentRuntime({
      childSessionId: actorSessionId,
      deps: makeDeps(),
      request: { opts: {} } as never,
      traceContext: createRootTraceContext({ sessionId: parentSessionId }),
    });
  }

  it("borrows the parent's current MCP directory without reconciling or closing its connections", async () => {
    const startup = Promise.withResolvers<McpConnectionSnapshot>();
    const connect = vi.fn(() => startup.promise);
    const close = vi.fn(async () => {});
    const live: Record<string, McpServerToolSnapshot> = {
      current: {
        status: { status: "connected", transport: "stdio", toolCount: 1, updatedAt: "now" },
        toolsVersion: "1",
        tools: [{ serverName: "current", toolName: "ping", inputSchema: { type: "object" } }],
      },
    };
    const port = {
      connectConfiguredServers: connect,
      close,
      getToolSnapshot: () => live,
      connectServer: vi.fn(),
      disconnectServer: vi.fn(),
      status: async () => ({}),
      listTools: async () => [],
      callTool: vi.fn(),
    };
    parentRuntime = createTestAgentRuntime(
      parentSessionId,
      {
        workingDirectory: tempRoot,
        mcp: { enabled: true, servers: { current: { type: "stdio", command: "current" } } },
      },
      { eventStore: parentStore, modelFactory: scriptedModelFactory, mcpPort: port },
    );
    const deps = makeDeps();
    deps.runtimeConfig.mcp = {
      enabled: true,
      servers: { stale: { type: "stdio", command: "old" } },
    };
    // The parent startup is never completed: the child without scope does not wait for the entire startup and directly borrows the currently connected directory.
    const actor = await createScriptWorkflowAgentRuntime({
      childSessionId: actorSessionId,
      deps,
      request: { opts: {} } as never,
      traceContext: createRootTraceContext({ sessionId: parentSessionId }),
    });
    try {
      await actor.executeTurn("go");
      expect(connect).toHaveBeenCalledTimes(1);
      expect(actor.getToolRegistry().has("mcp__current__ping")).toBe(true);
      expect(actor.getToolRegistry().has("mcp__stale__ping")).toBe(false);
    } finally {
      actor.beginShutdown();
      parentRuntime.beginShutdown();
      startup.resolve({ statuses: {}, tools: [] });
    }
    expect(close).not.toHaveBeenCalled();
  });

  it("The actor runtime shares the event store with the parent runtime", async () => {
    const execution = vi.spyOn(executionAdapters, "createNodeExecutionAdapter");
    const actorRuntime = await makeActorRuntime();
    expect(execution).toHaveBeenCalledWith(
      expect.objectContaining({
        bashOutputTempDir: tmpdir(),
        outputRootDir: join(tempRoot, "cli", "exec"),
      }),
    );
    execution.mockRestore();
    expect(actorRuntime.getSessionEventStore()).toBe(parentStore);

    await actorRuntime.ensureSessionPersistedForExternalActivity("workflow actor a#1@1");
    await actorRuntime.executeTurn("go");

    // v4's loadPersistedEvents reads record.eventStore, which is obtained by actorSessionId;
    // When creating a private memory store, this is always empty, and the transcript is always blank.
    const stored = await parentStore.getEvents(actorSessionId);
    expect(stored.length).toBeGreaterThan(1);
    // Session rows also fall on the shared sessionStore (prerequisite for v4 cold hydration).
    expect(await sessionStore.getSession(actorSessionId)).toBeDefined();
  });

  it("The forwarding stream starts from sequenceNumber 1 (SessionTitleUpdated) and retains the actor's sessionId.", async () => {
    const actorRuntime = await makeActorRuntime();

    await actorRuntime.ensureSessionPersistedForExternalActivity("workflow actor a#1@1");
    await actorRuntime.executeTurn("go");

    expect(forwarded.length).toBeGreaterThan(1);
    // The sink is installed during the construction period, so the title event of seq 1 is also in the stream. Old subscriptions installed after persist can only be retrieved from
    // seq 2 onwards, whereas the v4 gateway only drains consecutive seqs - it will wait forever for a seq 1 which never comes.
    expect(forwarded[0]!.type).toBe(SessionEventType.SessionTitleUpdated);
    expect(forwarded[0]!.sequenceNumber).toBe(1);
    expect(forwarded.every((event) => event.sessionId === actorSessionId)).toBe(true);
    expect(forwarded.map((event) => event.sequenceNumber)).toEqual(
      forwarded.map((_event, index) => index + 1),
    );
  });

  it("Exactly once: There is only one copy of each actor event in the shared store, and the parent session is not contaminated", async () => {
    const actorRuntime = await makeActorRuntime();

    await actorRuntime.ensureSessionPersistedForExternalActivity("workflow actor a#1@1");
    await actorRuntime.executeTurn("go");

    const stored = await parentStore.getEvents(actorSessionId);
    expect(stored.length).toBeGreaterThan(1);
    const idCounts = new Map<string, number>();
    for (const event of stored) idCounts.set(event.id, (idCounts.get(event.id) ?? 0) + 1);
    expect([...idCounts.values()].filter((count) => count !== 1)).toEqual([]);

    // Forwarding is "only notify but not append": the number of forwarded items is the same as the number of dropped items, and there is no second write.
    expect(forwarded.map((event) => event.id)).toEqual(stored.map((event) => event.id));
    // The parent session has no events of its own: the actor body must not fall onto the parent timeline.
    expect(await parentStore.getEvents(parentSessionId)).toEqual([]);
  });

  /**
   * Two control ports for actor sessions → Two control tools (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md).
   *
   * This line is the **entire lifeblood** of escalate: the port goes from run service through create-app's createActorRuntime
   * When the flow reaches here, core then uses "port presence" as the gate registration tool. The reason why it breaks in the registry instead of in parameter transparent transmission is because
   * If any link in the middle is missed (missing the connection, writing the wrong name, writing the door criteria backwards), the transparent transmission assertion will still be green, and the actor's help channel
   * That’s gone—it’s just dead-on or opportunistic bypassing when it hits a broken door.
   */
  describe("script workflow child runtime — control tool surface for actors", () => {
    const submitPort: WorkflowSubmitPort = { respond: async () => ({ accept: true }) };
    const escalatePort: WorkflowEscalatePort = {
      escalate: async () => ({ kind: "answered", answer: "ok", qid: "dwfq-x-1" }),
    };

    function actorRuntimeWith(ports: {
      workflowSubmitPort?: WorkflowSubmitPort;
      workflowEscalatePort?: WorkflowEscalatePort;
    }): Promise<AgentRuntime> {
      return createScriptWorkflowAgentRuntime({
        childSessionId: createSessionId("dwf-actor-tools"),
        deps: makeDeps(),
        request: { opts: {} } as never,
        traceContext: createRootTraceContext({ sessionId: parentSessionId }),
        ...ports,
      });
    }

    it("Injecting the escalatePort registers the escalate for the session.", async () => {
      const registry = (
        await actorRuntimeWith({
          workflowSubmitPort: submitPort,
          workflowEscalatePort: escalatePort,
        })
      ).getToolRegistry();
      expect(registry.has(ESCALATE_TOOL_NAME)).toBe(true);
      expect(registry.has(SUBMIT_RESULT_TOOL_NAME)).toBe(true);
    });

    it("The two ports are independent gates: only submitPort will not be registered when it escalates.", async () => {
      const registry = (
        await actorRuntimeWith({ workflowSubmitPort: submitPort })
      ).getToolRegistry();
      expect(registry.has(SUBMIT_RESULT_TOOL_NAME)).toBe(true);
      expect(registry.has(ESCALATE_TOOL_NAME)).toBe(false);
    });

    it("Neither tool registers when both ports are absent (non-actor session shape)", async () => {
      const registry = (await actorRuntimeWith({})).getToolRegistry();
      expect(registry.has(SUBMIT_RESULT_TOOL_NAME)).toBe(false);
      expect(registry.has(ESCALATE_TOOL_NAME)).toBe(false);
    });
  });

  // persona is superimposed on the base via configOverrides.workflowActor, systemPrompt must be absent - even if the parent
  // The session comes with a custom system prompt (docs/dynamic-workflow/authoring.md "The system prompt").
  describe("script workflow child runtime — persona uses workflowActor instead of systemPrompt", () => {
    function configOf(runtime: AgentRuntime): Record<string, unknown> {
      return (runtime as unknown as { config: Record<string, unknown> }).config;
    }

    it("workflowActor falls into child config, systemPrompt is not polluted by the parent session's custom prompt", async () => {
      const deps = makeDeps();
      const runtime = await createScriptWorkflowAgentRuntime({
        childSessionId: createSessionId("dwf-actor-persona"),
        configOverrides: { workflowActor: { name: "reviewer", persona: "You review." } },
        deps: {
          ...deps,
          runtimeConfig: { ...deps.runtimeConfig, systemPrompt: "parent custom prompt" },
        },
        request: { opts: {} } as never,
        traceContext: createRootTraceContext({ sessionId: parentSessionId }),
      });
      const config = configOf(runtime);
      expect(config.workflowActor).toEqual({ name: "reviewer", persona: "You review." });
      expect(config.systemPrompt).toBeUndefined();
    });

    it("When there is no workflowActor, systemPrompt still falls back to the parent session configuration.", async () => {
      const deps = makeDeps();
      const runtime = await createScriptWorkflowAgentRuntime({
        childSessionId: createSessionId("dwf-actor-legacy"),
        deps: {
          ...deps,
          runtimeConfig: { ...deps.runtimeConfig, systemPrompt: "parent custom prompt" },
        },
        request: { opts: {} } as never,
        traceContext: createRootTraceContext({ sessionId: parentSessionId }),
      });
      expect(configOf(runtime).systemPrompt).toBe("parent custom prompt");
    });
  });

  /**
   * The shape of the dynamic workflow gray gate on the workflow child (docs/dynamic-workflow/launch.md "Gray release"):
   * There is **no** second judgment here. The child config inherits the conclusion of the parent session as a whole by `...deps.runtimeConfig`.
   * Pinned it because the construction point uses expansion instead of field-by-field enumeration - someone will change it to enumeration in the future (subagent.ts is an enumeration,
   * and therefore misses this field), this use case will be red.
   *
   * All three values ​​must be broken: the parent session is open (run can only be started in an open session) and the child must get all tools;
   * The parent session does not participate in grayscale (TUI / headless) for the same reason; when the parent session is closed, the child is also closed, which is not reachable in production.
   * (If it is turned off, there will be no CreateWorkflow and run cannot be started.) It is just to prove that there is no directional error in inheritance.
   */
  describe("script workflow child runtime — Grayscale Gate inherits the entire parent session", () => {
    function childRuntimeForParent(parentFlag: boolean | undefined): Promise<AgentRuntime> {
      const deps = makeDeps();
      return createScriptWorkflowAgentRuntime({
        childSessionId: createSessionId(`dwf-actor-gray-${String(parentFlag)}`),
        deps: {
          ...deps,
          runtimeConfig: {
            ...deps.runtimeConfig,
            ...(parentFlag === undefined ? {} : { dynamicWorkflowEnabled: parentFlag }),
          },
        },
        request: { opts: {} } as never,
        traceContext: createRootTraceContext({ sessionId: parentSessionId }),
      });
    }

    it.each([
      { parentFlag: true, available: true },
      { parentFlag: undefined, available: true },
      { parentFlag: false, available: false },
    ])("Parent session dynamicWorkflowEnabled=%j", async ({ parentFlag, available }) => {
      const runtime = await childRuntimeForParent(parentFlag);
      expect(
        (runtime as unknown as { config: { dynamicWorkflowEnabled?: boolean } }).config
          .dynamicWorkflowEnabled,
      ).toBe(parentFlag);
      const registry = runtime.getToolRegistry();
      // The probe intentionally uses two **read-only** tools: CreateWorkflow/AmendWorkflow/SaveWorkflow/
      // ResumeWorkflowRun / ResolveWorkflowQuestion has another structural prohibition in workflow_child
      // (WORKFLOW_CHILD_DISALLOWED_TOOLS of tool-allowlist.ts), the three values ​​are always false.
      // Using them as probes simply writes a false assertion that is always true. Same for ListWorkflowRuns / GetWorkflowRun
      // (2026-10-21 Starter runtime does not hold the run port and does not register it, see RUN_INTROSPECTION_TOOLS), so replace it with
      // ListSavedWorkflows without run port.
      expect(registry.has(LIST_SAVED_WORKFLOWS_TOOL_NAME)).toBe(available);
      expect(registry.has(EVAL_WORKFLOW_SNIPPET_TOOL_NAME)).toBe(available);
      // Reverse assertion: The door only touches those parts of the workflow, and the common tool surface is present under the three values.
      expect(registry.has("Read")).toBe(true);
      // Structural prohibitions and grayscale gates do not interfere with each other: CreateWorkflow is always absent in workflow_child.
      expect(registry.has(CREATE_WORKFLOW_TOOL_NAME)).toBe(false);
    });
  });
});

/**
 * The actor/script workflow child's model face must be from the same origin (a copy of the model factory) as the parent session.
 *
 * Incident review (2026-09-02 log package): The custom provider was initially saved as openai-compatible, and both the main turn and actor
 * 404; After the user changed to anthropopic and pushed the registry, the main turn was restored, but the actor started two minutes later still used the old kind——
 * Because the child uses the configuration frozen when the app was created to build its own registry. After the provider is refactored, the Registry view is process-level.
 * Model is created by factory according to the view at the time of creation (docs/working-memory/provider-refactor/design/registry/runtime.md),
 * So there is only one thing left to nail here: the child must use the factory of the parent session in deps to create the Model, and use the parent session
 * The **current** selection is the baseline.
 */
describe("script workflow child runtime — share model factory with parent session", () => {
  const parentSessionId = createSessionId("dwf-parent-model");
  let tempRoot: string;

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "pixcode-actor-model-"));
  });

  afterEach(async () => {
    await rm(tempRoot, { force: true, recursive: true });
  });

  async function baseDeps(parentRuntime: AgentRuntime): Promise<ScriptWorkflowAgentRuntimeDeps> {
    return {
      agentTelemetry: createModelTelemetry().agentExecution,
      appOptions: { env: {} },
      appVersion: "0.0.0-test",
      configResult: {
        config: {
          features: { skill: false },
          modelStream: { idleTimeoutMs: 0 },
          network: {},
          skillOverrides: {},
          skills: { enabled: false, roots: [] },
        },
      },
      fileSystemPort: createNodeFileSystemAdapter(),
      imageProcessorPort: {},
      logger: undefined,
      permissionService: new PermissionService(defaultPermissionConfig),
      runtime: parentRuntime,
      runtimeConfig: { workingDirectory: tempRoot },
      sessionId: parentSessionId,
      sessionStore: await createSqliteSessionStore({ dbPath: ":memory:" }),
      storageRoot: tempRoot,
      workingDirectory: tempRoot,
    } as unknown as ScriptWorkflowAgentRuntimeDeps;
  }

  it("The child uses the factory of the parent session in deps to create a Model, and uses the current selection of the parent session as the baseline.", async () => {
    const parentModelFactory = vi.fn(
      (target: { selection: ModelSelection }): Model => ({
        providerId: target.selection.providerId as Model["providerId"],
        modelId: target.selection.modelId as Model["modelId"],
        properties: {
          contextWindow: 200_000,
          inputFormat: {
            supportsText: true,
            supportsImage: false,
            supportsVideo: false,
            supportsAudio: false,
            supportsPdf: false,
          },
          outputFormat: { supportsText: true },
          supportsMidConversationSystem: false,
          supportsNativeWebSearch: false,
          supportsJsonSchemaOutput: true,
          supportsToolCall: true,
        } as unknown as Model["properties"],
        optionSpecs: { maxOutputTokens: { max: 4096 } },
        options: { maxOutputTokens: 4096 },
        bind() {
          return this;
        },
        async generateText() {
          return {
            finishReason: "stop",
            providerMetadata: undefined,
            text: "actor done",
            usage: { inputTokens: 3, outputTokens: 2, totalTokens: 5 },
          } as unknown as ModelResult;
        },
        streamText(): never {
          throw new Error("streamText is not part of this fixture");
        },
      }),
    );
    const parentRuntime = createTestAgentRuntime(
      parentSessionId,
      {
        modelSelection: { providerId: "glm", modelId: "GLM-5.3-Highspeed" },
        workingDirectory: tempRoot,
      },
      {
        eventStore: createInMemorySessionEventStore(),
        fileSystemPort: createNodeFileSystemAdapter(),
        modelFactory:
          parentModelFactory as unknown as ScriptWorkflowAgentRuntimeDeps["modelFactory"],
      },
    );
    const deps = await baseDeps(parentRuntime);
    deps.modelFactory =
      parentModelFactory as unknown as ScriptWorkflowAgentRuntimeDeps["modelFactory"];

    const actorRuntime = await createScriptWorkflowAgentRuntime({
      childSessionId: createSessionId("dwf-actor-model-wiring"),
      deps,
      request: { opts: {} } as never,
      traceContext: createRootTraceContext({ sessionId: parentSessionId }),
    });
    expect(actorRuntime.getSessionModelSelection()).toEqual({
      providerId: "glm",
      modelId: "GLM-5.3-Highspeed",
    });
    await actorRuntime.ensureSessionPersistedForExternalActivity("workflow actor a#1@1");
    await actorRuntime.executeTurn("go");

    expect(
      parentModelFactory.mock.calls.some(
        ([target]) =>
          target.selection.providerId === "glm" && target.selection.modelId === "GLM-5.3-Highspeed",
      ),
    ).toBe(true);
  });

  it("request.opts.model must have a provider segment: the naked model name is no longer completed by the provider of the parent session.", async () => {
    const parentRuntime = createTestAgentRuntime(
      parentSessionId,
      {
        modelSelection: { providerId: "glm", modelId: "GLM-5.3-Highspeed" },
        workingDirectory: tempRoot,
      },
      {
        eventStore: createInMemorySessionEventStore(),
        fileSystemPort: createNodeFileSystemAdapter(),
      },
    );
    const deps = await baseDeps(parentRuntime);
    deps.modelFactory = createTestModelFactoryFromAdapter({
      async generateText() {
        throw new Error("not called");
      },
    });
    await expect(
      createScriptWorkflowAgentRuntime({
        childSessionId: createSessionId("dwf-actor-model-bare"),
        deps,
        request: { opts: { model: "GLM-5.3-Highspeed" } } as never,
        traceContext: createRootTraceContext({ sessionId: parentSessionId }),
      }),
    ).rejects.toThrow(/provider-qualified/);
  });
});

/**
 * docs/pixcode-protocol-model-backed-control-requests.md "Session Routing and Termination Guarantees for Backed Requests" Contract 2.
 *
 * Bug root cause (2026-09-09): The external interaction port of the actor used to be taken directly from `appOptions` / `deps.permissionBroker`,
 * So I brought my own `sess_dwf-…` ask desktop; desktop `requireSession` Wrong throw,response Never send out,
 * 8 subagents hang for 80 minutes before the first model request (there is only one model.request.started in the log).
 * Now ports can only be cast by the parent runtime, and the routing identity is always the parent session.
 */
describe("script workflow child runtime — External interaction ports are cast by the parent runtime", () => {
  const parentSessionId = createSessionId("dwf-parent-routing");
  const actorSessionId = createSessionId("dwf-actor-routing-1");

  let tempRoot: string;
  let parentRuntime: AgentRuntime;
  let refreshes: Array<{ providerId: string; routedSessionId?: string }>;
  let permissionRequests: Array<{ sessionId: string; origin?: unknown }>;

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "pixcode-actor-routing-"));
    refreshes = [];
    permissionRequests = [];
    parentRuntime = createTestAgentRuntime(parentSessionId, { workingDirectory: tempRoot }, {
      eventStore: createInMemorySessionEventStore(),
      fileSystemPort: createNodeFileSystemAdapter(),
      // The port of the main runtime: reports its own sessionId each time it is called; what the child gets is an instance derived from the parent runtime.
      // The derived layer rewrites the sessionId to the parent session (core's child-client-ports.ts).
      providerRuntimeHeadersPort: {
        shouldRefreshBeforeModelRequest: () => true,
        async refreshBeforeModelRequest(input) {
          refreshes.push({ providerId: input.providerId, routedSessionId: input.sessionId });
          return { headersApplied: true };
        },
      },
      modelFactory: routingModelFactory,
      permissionBroker: {
        async requestPermission(request) {
          permissionRequests.push({ sessionId: request.sessionId, origin: request.origin });
          return { decision: "allow" };
        },
      },
    } as never);
  });

  afterEach(async () => {
    await rm(tempRoot, { force: true, recursive: true });
  });

  // The real adapter refreshes the runtime headers before each attempt is issued; this is done here so that the assertion falls on the real link
  // (runtime deps → calling context → port).
  const routingModelFactory = createTestModelFactory({
    async generateText(_request, observation) {
      await observation.invocationContext?.refreshRuntimeHeadersBeforeAttempt?.({ attempt: 1 });
      return {
        finishReason: "stop",
        providerMetadata: undefined,
        text: "actor done",
        usage: { inputTokens: 3, outputTokens: 2, totalTokens: 5 },
      } as unknown as ModelResult;
    },
  });

  async function makeActorRuntime(): Promise<AgentRuntime> {
    const deps = {
      agentTelemetry: createModelTelemetry().agentExecution,
      appOptions: { env: process.env },
      appVersion: "0.0.0-test",
      configResult: {
        config: {
          features: { skill: false },
          modelStream: { idleTimeoutMs: 0 },
          network: {},
          skillOverrides: {},
          skills: { enabled: false, roots: [] },
        },
      },
      fileSystemPort: createNodeFileSystemAdapter(),
      imageProcessorPort: {},
      logger: undefined,
      modelFactory: routingModelFactory,
      permissionService: new PermissionService(defaultPermissionConfig),
      runtime: parentRuntime,
      runtimeConfig: { workingDirectory: tempRoot },
      sessionId: parentSessionId,
      sessionStore: await createSqliteSessionStore({ dbPath: ":memory:" }),
      storageRoot: tempRoot,
      workingDirectory: tempRoot,
    } as unknown as ScriptWorkflowAgentRuntimeDeps;
    return createScriptWorkflowAgentRuntime({
      childSessionId: actorSessionId,
      deps,
      request: { opts: { agentType: "reviewer", label: "Reviewer" }, prompt: "go" } as never,
      traceContext: createRootTraceContext({ sessionId: parentSessionId }),
    });
  }

  it("The actor's provider runtime headers are refreshed with the parent session as the routing identity.", async () => {
    const actorRuntime = await makeActorRuntime();
    await actorRuntime.executeTurn("go");

    expect(refreshes.length).toBeGreaterThan(0);
    // The sessionId in the port input parameter must be the parent session: the desktop only subscribes to the session of the parent task, and no one responds when taking the child session.
    expect(refreshes.every((entry) => entry.routedSessionId === parentSessionId)).toBe(true);
  });

  it("Parent runtime cast permission broker with parent session identity and child broker origin", async () => {
    // This is exactly what createScriptWorkflowAgentRuntime loads into actor deps (see implementation
    // `...deps.runtime.createChildClientPorts(...)`).
    const ports = parentRuntime.createChildClientPorts({
      agentId: actorSessionId,
      agentType: "reviewer",
      childSessionId: actorSessionId,
      description: "Reviewer",
    });

    await ports.permissionBroker!.requestPermission({
      requestId: "req-actor",
      sessionId: actorSessionId,
      traceId: createTraceId(),
      toolCallId: createToolCallId(),
      toolName: "Bash",
      input: {},
      mode: "yolo",
      ruleId: "rule",
      reason: "test",
      riskLevel: "low",
      requestedAt: new Date(0),
    } as never);

    expect(permissionRequests).toHaveLength(1);
    // The desktop UI only subscribes to the sessionId of the parent task; if you bring in a child session, no one can answer it.
    expect(permissionRequests[0]!.sessionId).toBe(parentSessionId);
    expect(permissionRequests[0]!.origin).toMatchObject({
      kind: "subagent",
      childSessionId: actorSessionId,
      parentSessionId,
    });
  });
});

/**
 * The workflow subagent runs in permission mode for initiating sessions (docs/dynamic-workflow/launch.md "Permissions inside a
 * run"): When requesting the user through the broker derived from the parent runtime, origin marks this sub-agent and mirrors it to the parent session;
 * The dangerous command of guarded is user-once. When rejected, the command will not be executed and the rejection result will be returned to the subagent. YOLO doesn’t ask for ordinary tools.
 * The subagent does not have an AskUserQuestion: it escalates to the main agent when asking for judgment.
 */
describe("script workflow child runtime — the child agent requests permissions and questions from the parent broker", () => {
  const parentSessionId = createSessionId("dwf-parent-guarded");
  const actorSessionId = createSessionId("dwf-actor-guarded-1");

  let tempRoot: string;
  let parentRuntime: AgentRuntime;
  let requests: PermissionBrokerRequest[];
  let modelRequests: string[];
  let execute: ReturnType<typeof vi.fn>;
  /** actor Tool call issued by the first model request; defaults to a dangerous Bash. */
  let firstToolCall: { id: string; name: string; input: Record<string, unknown> };

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "pixcode-actor-guarded-"));
    requests = [];
    modelRequests = [];
    firstToolCall = {
      id: "actor-guarded-rm",
      name: "Bash",
      input: { command: "rm -rf fixture-only" },
    };
    execute = vi.fn(async () => ({
      status: "completed" as const,
      stdout: { text: "executed", bytes: 8, truncated: false },
      stderr: { text: "", bytes: 0, truncated: false },
      exitCode: 0,
      durationMs: 1,
      timedOut: false,
      cancelled: false,
      startedAt: new Date(),
      completedAt: new Date(),
    }));
    parentRuntime = createTestAgentRuntime(
      parentSessionId,
      { workingDirectory: tempRoot, mode: "guarded" },
      {
        eventStore: createInMemorySessionEventStore(),
        fileSystemPort: createNodeFileSystemAdapter(),
        modelFactory: guardedModelFactory,
        permissionBroker: {
          async requestPermission(request: PermissionBrokerRequest) {
            requests.push(request);
            return { decision: "deny", reason: "guarded actor fixture denial" };
          },
        },
      } as never,
    );
  });

  afterEach(async () => {
    await rm(tempRoot, { force: true, recursive: true });
  });

  // The first request issues firstToolCall; it ends after getting the tool result.
  const guardedModelFactory = createTestModelFactoryFromAdapter({
    async generateText(request) {
      modelRequests.push(JSON.stringify(request));
      const usage = { inputTokens: 1, outputTokens: 1, totalTokens: 2 };
      if (modelRequests.length === 1) {
        return {
          finishReason: "tool-calls",
          text: "",
          usage,
          toolCalls: [firstToolCall],
        } as unknown as ModelResult;
      }
      return { finishReason: "stop", text: "actor done", usage } as unknown as ModelResult;
    },
  });

  async function makeActorRuntime(
    subagentPermissionMode: WorkflowSubagentPermissionMode | undefined,
  ): Promise<AgentRuntime> {
    const deps = {
      agentTelemetry: createModelTelemetry().agentExecution,
      appOptions: { env: process.env, executionPort: { run: execute } },
      appVersion: "0.0.0-test",
      configResult: {
        config: {
          features: { skill: false },
          modelStream: { idleTimeoutMs: 0 },
          network: {},
          skillOverrides: {},
          skills: { enabled: false, roots: [] },
        },
      },
      fileSystemPort: createNodeFileSystemAdapter(),
      imageProcessorPort: {},
      logger: undefined,
      modelFactory: guardedModelFactory,
      permissionService: new PermissionService(defaultPermissionConfig),
      runtime: parentRuntime,
      runtimeConfig: { workingDirectory: tempRoot, mcp: { enabled: false } },
      sessionId: parentSessionId,
      sessionStore: await createSqliteSessionStore({ dbPath: ":memory:" }),
      storageRoot: tempRoot,
      workingDirectory: tempRoot,
    } as unknown as ScriptWorkflowAgentRuntimeDeps;
    // Expand the same group as the actor factory of create-app: tool plane + permission plane + interaction attribution description.
    return createScriptWorkflowAgentRuntime({
      childSessionId: actorSessionId,
      configOverrides: {
        ...workflowActorToolPolicy(),
        ...workflowActorPermissionPolicy(subagentPermissionMode),
      },
      deps,
      interactionDescription: workflowActorInteractionDescription({
        actor: { siteId: "agent#1", ordinal: 0 },
        persona: { name: "reviewer" },
      }),
      request: { opts: {} } as never,
      traceContext: createRootTraceContext({ sessionId: parentSessionId }),
    });
  }

  it("guarded: a user-once request, parent session route, sub-agent origin; will not be executed after rejection and the result will be returned to the sub-agent", async () => {
    const actorRuntime = await makeActorRuntime("guarded");
    expect(actorRuntime.getMode()).toBe("guarded");
    await actorRuntime.executeTurn("go");

    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      approvalMode: "user-once",
      sessionId: parentSessionId,
      toolName: "Bash",
      origin: {
        kind: "subagent",
        agentId: actorSessionId,
        childSessionId: actorSessionId,
        description: "reviewer (agent#1@0)",
        parentSessionId,
      },
    });
    expect(execute).not.toHaveBeenCalled();
    expect(modelRequests.some((request) => request.includes("guarded actor fixture denial"))).toBe(
      true,
    );
    // Guarded of a child agent does not change the mode of the parent session.
    expect(parentRuntime.getMode()).toBe("guarded");
  });

  it("Interaction events are mirrored to the parent session: PermissionRequested (with origin) and subsequent final state are seen in the parent flow", async () => {
    // Regression (2026-09-23 real machine): The request reaches the broker, but the desktop is only generated from the real-time projection of the parent session
    // Confirmation window; the actor's PermissionRequested only falls in the sub-session, the window does not appear, and the sub-agent waits forever.
    const parentEvents: SessionEvent[] = [];
    parentRuntime.subscribeEvents({
      onSessionEvent: (event) => {
        if (event.sessionId === parentSessionId) parentEvents.push(event);
      },
    });
    const actorRuntime = await makeActorRuntime("guarded");
    await actorRuntime.executeTurn("go");

    const requested = parentEvents.filter(
      (event) => event.type === SessionEventType.PermissionRequested,
    );
    expect(requested).toHaveLength(1);
    const payload = requested[0]!.payload as Record<string, unknown>;
    expect(payload).toMatchObject({
      requestId: requests[0]!.requestId,
      toolName: "Bash",
      approvalMode: "user-once",
      childSessionId: actorSessionId,
      origin: {
        kind: "subagent",
        childSessionId: actorSessionId,
        description: "reviewer (agent#1@0)",
        parentSessionId,
      },
    });
    // The final state must also be mirrored, otherwise the to-do interaction in the parent projection will never disappear.
    const settled = parentEvents.filter(
      (event) =>
        event.type === SessionEventType.PermissionResolved ||
        event.type === SessionEventType.PermissionDenied,
    );
    expect(settled.length).toBeGreaterThan(0);
    expect(
      settled.every(
        (event) => (event.payload as { toolCallId?: unknown }).toolCallId === payload.toolCallId,
      ),
    ).toBe(true);
    // Mirror interactions only: the actor's tool events do not enter the parent session timeline.
    expect(
      parentEvents.some(
        (event) =>
          event.type === SessionEventType.ToolCallStarted ||
          event.type === SessionEventType.ToolCallResult,
      ),
    ).toBe(false);
  });

  it("Stop run (actor turn is abort) Cancel pending request: broker receives abort, command is not executed", async () => {
    const aborted = Promise.withResolvers<void>();
    const registered = Promise.withResolvers<void>();
    // Change to a broker that never responds and only responds to abort: it represents the confirmation window that the user has not yet seen.
    parentRuntime = createTestAgentRuntime(
      parentSessionId,
      { workingDirectory: tempRoot, mode: "guarded" },
      {
        eventStore: createInMemorySessionEventStore(),
        fileSystemPort: createNodeFileSystemAdapter(),
        modelFactory: guardedModelFactory,
        permissionBroker: {
          requestPermission(request: PermissionBrokerRequest, options?: { signal?: AbortSignal }) {
            requests.push(request);
            registered.resolve();
            return new Promise((_resolve, reject) => {
              options?.signal?.addEventListener(
                "abort",
                () => {
                  aborted.resolve();
                  reject(new Error("aborted"));
                },
                { once: true },
              );
            });
          },
        },
      } as never,
    );
    const actorRuntime = await makeActorRuntime("guarded");
    const controller = new AbortController();
    const turn = actorRuntime.executeTurn("go", undefined, { abortSignal: controller.signal });
    await registered.promise;
    controller.abort();
    await aborted.promise;
    await turn.catch(() => undefined);

    expect(requests).toHaveLength(1);
    expect(execute).not.toHaveBeenCalled();
  });

  it("YOLO run (key absent): The subagent does not ask, the command is executed as usual", async () => {
    const actorRuntime = await makeActorRuntime(undefined);
    expect(actorRuntime.getMode()).toBe("yolo");
    await actorRuntime.executeTurn("go");

    expect(requests).toHaveLength(0);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("build run: the child agent's normal Bash is also requested by the parent session (not user-once) and mirrored to the parent session", async () => {
    const parentEvents: SessionEvent[] = [];
    parentRuntime.subscribeEvents({
      onSessionEvent: (event) => {
        if (event.sessionId === parentSessionId) parentEvents.push(event);
      },
    });
    const actorRuntime = await makeActorRuntime("build");
    expect(actorRuntime.getMode()).toBe("build");
    await actorRuntime.executeTurn("go");

    expect(requests).toHaveLength(1);
    expect(requests[0]!.approvalMode).not.toBe("user-once");
    expect(requests[0]).toMatchObject({
      sessionId: parentSessionId,
      toolName: "Bash",
      origin: { kind: "subagent", description: "reviewer (agent#1@0)" },
    });
    expect(execute).not.toHaveBeenCalled();
    expect(parentEvents.some((event) => event.type === SessionEventType.PermissionRequested)).toBe(
      true,
    );
  });

  it("AskUserQuestion: There is no it in the child agent's tool interface, the call will not ask the user questions, and there is no PermissionRequested in the parent flow.", async () => {
    firstToolCall = {
      id: "actor-question",
      name: "AskUserQuestion",
      input: {
        questions: [
          {
            question: "Which file should I review first?",
            header: "Order",
            multiSelect: false,
            options: [
              { label: "a.ts", description: "The entry point" },
              { label: "b.ts", description: "The helper" },
            ],
          },
        ],
      },
    };
    const parentEvents: SessionEvent[] = [];
    parentRuntime.subscribeEvents({
      onSessionEvent: (event) => {
        if (event.sessionId === parentSessionId) parentEvents.push(event);
      },
    });
    // Ordinary tools will ask in build mode; even so, AskUserQuestion cannot reach the user.
    const actorRuntime = await makeActorRuntime("build");
    await actorRuntime.executeTurn("go");

    expect(requests).toHaveLength(0);
    expect(
      parentEvents.filter((event) => event.type === SessionEventType.PermissionRequested),
    ).toHaveLength(0);
    // The tool call is returned to the subagent as an unavailable tool, and the turn ends as usual (the second model request carries this error result).
    expect(modelRequests).toHaveLength(2);
    expect(modelRequests[1]).toContain("actor-question");
  });
});

describe("workflow actor permission —run read back the noted pattern", () => {
  it("Recognized patterns are read back unchanged; absence, unknown values, and plan are read as absent (= YOLO)", () => {
    for (const mode of ["build", "edit", "yolo", "guarded", "auto"] as const) {
      expect(parseWorkflowSubagentPermissionMode(mode)).toBe(mode);
      expect(workflowActorPermissionPolicy(mode)).toEqual({ mode });
    }
    for (const raw of [undefined, "plan", "full-auto-2027", 42]) {
      expect(parseWorkflowSubagentPermissionMode(raw)).toBeUndefined();
    }
    expect(workflowActorPermissionPolicy(undefined)).toEqual({ mode: "yolo" });
  });
});

/**
 * Browser Use of dynamic workflow subagent (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md
 * "Subagent sessions").
 *
 * Bug root cause (2026-09-30): actor's `mcp__node_repl__js` brings its own `sess_dwf-…` to the protocol broker,
 * `requireSession` only recognizes client sessions, each `agent.browsers.*` fails with `Session is not active`; actor
 * The runtime also has no browser port, and turn end/close never notifies the desktop. Now the child port is derived from the parent port: tab ownership is
 * The actor's own sessionId, workspace/clientMode takes the parent session, closeTabs and deregisters when closed.
 */
describe("script workflow child runtime — Browser Use for child agents", () => {
  const parentSessionId = createSessionId("dwf-parent-browser");
  const actorSessionId = createSessionId("dwf-dwfrun-b-actor_1_1");

  let tempRoot: string;
  let parentRuntime: AgentRuntime;

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "pixcode-actor-browser-"));
    parentRuntime = createTestAgentRuntime(
      parentSessionId,
      { workingDirectory: tempRoot },
      {
        eventStore: createInMemorySessionEventStore(),
        fileSystemPort: createNodeFileSystemAdapter(),
        modelFactory: browserModelFactory,
      },
    );
  });

  afterEach(async () => {
    await rm(tempRoot, { force: true, recursive: true });
  });

  const browserModelFactory = createTestModelFactoryFromAdapter({
    async generateText() {
      return {
        finishReason: "stop",
        providerMetadata: undefined,
        text: "actor done",
        usage: { inputTokens: 3, outputTokens: 2, totalTokens: 5 },
      } as unknown as ModelResult;
    },
  });

  /** Protocol server context: Only register the parent session (the only session the client knows). */
  function makeProtocolContext(requestClient: ReturnType<typeof vi.fn>) {
    return {
      requestClient,
      sessions: new Map([
        [
          parentSessionId,
          {
            deliveryKind: "desktop-continuous",
            workspace: { workspaceKey: "/repo", workspacePath: "/repo" },
          },
        ],
      ]),
    } as unknown as PixCodeProtocolAgentServerContext;
  }

  async function makeActorRuntime(
    browserControlPort: Parameters<
      typeof createScriptWorkflowAgentRuntime
    >[0]["browserControlPort"],
  ): Promise<AgentRuntime> {
    const deps = {
      agentTelemetry: createModelTelemetry().agentExecution,
      appOptions: { env: process.env },
      appVersion: "0.0.0-test",
      configResult: {
        config: {
          features: { skill: false },
          modelStream: { idleTimeoutMs: 0 },
          network: {},
          skillOverrides: {},
          skills: { enabled: false, roots: [] },
        },
      },
      fileSystemPort: createNodeFileSystemAdapter(),
      imageProcessorPort: {},
      logger: undefined,
      modelFactory: browserModelFactory,
      permissionService: new PermissionService(defaultPermissionConfig),
      pluginSkillRoots: [],
      runtime: parentRuntime,
      runtimeConfig: {
        workingDirectory: tempRoot,
        runtimeFeatures: { browserUse: true },
      },
      sessionId: parentSessionId,
      sessionStore: await createSqliteSessionStore({ dbPath: ":memory:" }),
      storageRoot: tempRoot,
      workingDirectory: tempRoot,
    } as unknown as ScriptWorkflowAgentRuntimeDeps;
    return createScriptWorkflowAgentRuntime({
      childSessionId: actorSessionId,
      deps,
      request: { opts: {} } as never,
      traceContext: createRootTraceContext({ sessionId: parentSessionId }),
      ...(browserControlPort === undefined ? {} : { browserControlPort }),
    });
  }

  function sentCommands(requestClient: ReturnType<typeof vi.fn>) {
    return requestClient.mock.calls.map((call) => {
      const params = call[1] as {
        command?: Record<string, unknown>;
        sessionId: string;
        workspaceKey: string;
      };
      return {
        command: params.command,
        sessionId: params.sessionId,
        workspaceKey: params.workspaceKey,
      };
    });
  }

  it("The actor uses its own sessionId through the browser request of node_repl, and the workspace takes the parent session; turn end and shutdown both reach the desktop.", async () => {
    const requestClient = vi.fn(async () => ({ ok: true, elapsedMs: 0 }));
    const context = makeProtocolContext(requestClient);
    // There are two instances in production: the app's runtime port (the parent port passed to the factory) and the one used by the process-level node_repl broker.
    const appPort = createProtocolBrowserControlBroker(context);
    const nodeReplPort = createProtocolBrowserControlBroker(context);
    const actorRuntime = await makeActorRuntime(appPort);

    // The actor's `mcp__node_repl__js` is eventually transferred to the process-level instance with the actor's session_id.
    await expect(
      nodeReplPort.execute({
        browserId: "iab-1",
        browserGeneration: 7,
        sessionId: actorSessionId,
        command: { method: "newTab" },
      }),
    ).resolves.toMatchObject({ ok: true });
    await actorRuntime.executeTurn("go");
    await actorRuntime.closeBrowserSession();

    expect(sentCommands(requestClient)).toEqual([
      { command: { method: "newTab" }, sessionId: actorSessionId, workspaceKey: "/repo" },
      {
        command: expect.objectContaining({ method: "turnEnded" }),
        sessionId: actorSessionId,
        workspaceKey: "/repo",
      },
      {
        command: { method: "closeSession", closeTabs: true },
        sessionId: actorSessionId,
        workspaceKey: "/repo",
      },
    ]);
    // Closing is deregistration: subsequent sessions with the same ID will be rejected as unregistered sessions.
    await expect(nodeReplPort.list({ sessionId: actorSessionId })).rejects.toThrow(
      `Session is not active: ${actorSessionId}`,
    );
  });

  it("Do not pass the parent port (legacy Workflow child): the actor has no Browser registration and is closed without sending any browser requests.", async () => {
    const requestClient = vi.fn(async () => ({ ok: true, elapsedMs: 0 }));
    const nodeReplPort = createProtocolBrowserControlBroker(makeProtocolContext(requestClient));
    const actorRuntime = await makeActorRuntime(undefined);

    await expect(nodeReplPort.list({ sessionId: actorSessionId })).rejects.toThrow(
      `Session is not active: ${actorSessionId}`,
    );
    await actorRuntime.executeTurn("go");
    await actorRuntime.closeBrowserSession();
    expect(requestClient).not.toHaveBeenCalled();
  });

  it("The port does not have forChildSession (CLI headless CDP): the actor directly uses the parent port and closes its own session when it is closed.", async () => {
    const closed: string[] = [];
    const port = {
      list: vi.fn(async () => []),
      execute: vi.fn(async () => ({ ok: true, elapsedMs: 0 })),
      closeSession: vi.fn(async (input: { sessionId: string }) => {
        closed.push(input.sessionId);
      }),
    };
    const actorRuntime = await makeActorRuntime(port);
    await actorRuntime.closeBrowserSession();
    expect(closed).toEqual([actorSessionId]);
  });
});

describe("script workflow child runtime — child agent’s skills list", () => {
  const PACKAGES_ROOT = fileURLToPath(new URL("../../", import.meta.url));
  let tempRoot: string;

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "pixcode-actor-skills-"));
  });

  afterEach(async () => {
    await rm(tempRoot, { force: true, recursive: true });
  });

  function skillDeps(input: { pluginSkillRoots: SkillRoot[] }) {
    return {
      appOptions: { env: process.env },
      configResult: {
        config: {
          features: { skill: true },
          skillOverrides: {},
          skills: { enabled: true, roots: [join(tempRoot, "configured")] },
        },
      },
      pluginSkillRoots: input.pluginSkillRoots,
    } as unknown as ScriptWorkflowAgentRuntimeDeps;
  }

  // Bug root cause (2026-09-30): When the child built his own skill adapter, he only brought the roots configured by the user, and the plug-in skill root
  // (browser-use, control-browser, etc.) were added to the main session later, and the child side has drifted away.
  it("The plug-in skill root and user configuration root are both in: actor can see the control-browser of browser-use", async () => {
    await mkdir(join(tempRoot, "configured", "house-style"), { recursive: true });
    await writeFile(
      join(tempRoot, "configured", "house-style", "SKILL.md"),
      "---\nname: house-style\ndescription: House style.\n---\n\nBody.\n",
    );
    const port = createWorkflowChildSkillPort(
      skillDeps({
        pluginSkillRoots: [
          {
            path: join(PACKAGES_ROOT, "browser-use-plugin", "skills"),
            priority: 1_000,
            scope: "system",
            source: "plugin",
            pluginId: "browser-use@pixcode-plugins-official",
          },
        ],
      }),
    );

    const outcome = await port!.discoverSkills({ workingDirectory: tempRoot });
    const names = outcome.skills.map((skill) => skill.name);
    expect(names).toEqual(expect.arrayContaining(["control-browser", "house-style"]));
    // The bundled dynamic-workflows skill is not given to subagents: it cannot initiate workflows.
    expect(names).not.toContain("dynamic-workflows");
  });

  it("There is no skill port when the skill master switch is turned off.", () => {
    const deps = skillDeps({ pluginSkillRoots: [] });
    (deps.configResult.config.features as { skill: boolean }).skill = false;
    expect(createWorkflowChildSkillPort(deps)).toBeUndefined();
  });
});
