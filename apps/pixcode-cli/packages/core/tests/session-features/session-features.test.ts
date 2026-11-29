import { describe, expect, it, vi } from "vitest";
import {
  CREATE_WORKFLOW_TOOL_NAME,
  ModelRequestSessionFeature,
  SESSION_ENTRY_SESSION_FEATURES,
  createMessageId,
  createPartId,
  createProjectId,
  createSessionId,
  getCurrentModelInvocationContext,
  runWithModelInvocationContext,
  type Logger,
  type MessageWithParts,
  type ModelInvocationContext,
  type SessionEntryInfo,
  type SessionId,
  type SessionStorePort,
} from "@pixcode/contracts";
import type { AgentRuntime } from "../../src/runtime.js";
import type { AgentRuntimeInternal } from "../../src/runtime/internal.js";
import { createRuntimeModel } from "../../src/runtime/methods/runtime-model.js";
import {
  parseSessionFeaturesEntryData,
  readSessionFeatures,
  sessionFeaturesFromPersistedMessages,
  sessionFeaturesFromToolResult,
  writeSessionFeaturesEntryAfterFirstPersist,
} from "../../src/runtime/session-features/contract.js";
import { createToolRegistry } from "../../src/tool/registry.js";
import { createRecordingMessageStore } from "../runtime-output-token-continuation-test-helpers.js";
import { createTestAgentRuntime } from "../test-agent-runtime.js";
import { createTestSessionEventStore } from "../test-event-store.js";
import { createTestModelFactory } from "../test-runtime-model.js";

// Specifications: docs/design/v2/model/session-features-header.md.
const { WorkflowAuto, WorkflowAutoAttempt, WorkflowCmd } = ModelRequestSessionFeature;
const selection = { providerId: "test", modelId: "model" };
const modelRequest = { messages: [{ role: "user" as const, content: "hi" }] };
const stopResult = { text: "ok", finishReason: "stop" as const };

function internal(runtime: AgentRuntime): AgentRuntimeInternal {
  return runtime as unknown as AgentRuntimeInternal;
}

function savedFeatureEntries(saveSessionEntry: ReturnType<typeof vi.fn>): string[][] {
  return saveSessionEntry.mock.calls
    .map(([entry]) => entry as SessionEntryInfo)
    .filter((entry) => entry.type === SESSION_ENTRY_SESSION_FEATURES)
    .map((entry) => (entry.data as { features: string[] }).features);
}

function warnLogger() {
  const warn = vi.fn();
  const logger = {
    debug: vi.fn(),
    info: vi.fn(),
    warn,
    error: vi.fn(),
    child: () => logger,
  } as unknown as Logger;
  return { logger, warn };
}

describe("sessionFeaturesFromToolResult", () => {
  it("Only when CreateWorkflow successfully starts the background run will workflow_auto be opened.", () => {
    const backgrounded = { status: "backgrounded", ok: true, backgroundTaskId: "run_1" };
    expect(
      sessionFeaturesFromToolResult({
        toolName: CREATE_WORKFLOW_TOOL_NAME,
        success: true,
        output: backgrounded,
      }),
    ).toEqual([WorkflowAuto, WorkflowAutoAttempt]);
    // If the compilation fails and the host does not have a run port, success will be returned, but there is no backgrounded; only the try caliber is used.
    // (workflow-auto-attempt.test.ts).
    for (const output of [
      { ok: false, diagnostics: [], response: "errors" },
      { ok: true, diagnostics: [], response: "compiled cleanly" },
    ]) {
      expect(
        sessionFeaturesFromToolResult({
          toolName: CREATE_WORKFLOW_TOOL_NAME,
          success: true,
          output,
        }),
      ).toEqual([WorkflowAutoAttempt]);
    }
    expect(
      sessionFeaturesFromToolResult({
        toolName: CREATE_WORKFLOW_TOOL_NAME,
        success: false,
        output: backgrounded,
      }),
    ).toEqual([WorkflowAutoAttempt]);
    expect(
      sessionFeaturesFromToolResult({ toolName: "Bash", success: true, output: backgrounded }),
    ).toEqual([]);
  });
});

describe("sessionFeaturesFromPersistedMessages", () => {
  const sessionId = createSessionId("session-features-history");

  it("Successfully launch the display label from /workflow original text with CreateWorkflow", () => {
    expect(
      sessionFeaturesFromPersistedMessages([
        userMessage(sessionId, "  /workflow tidy the repo"),
        createWorkflowMessage(sessionId, { kind: "create_workflow", ok: true }),
      ]),
    ).toEqual(new Set([WorkflowAuto, WorkflowAutoAttempt, WorkflowCmd]));
  });

  it("Unexpected hits", () => {
    expect(
      sessionFeaturesFromPersistedMessages([
        userMessage(sessionId, "/workflows are cool"),
        userMessage(sessionId, "please run /workflow later"),
        assistantText(sessionId, "/workflow"),
        createWorkflowMessage(sessionId, { kind: "create_workflow", ok: false }),
        createWorkflowMessage(sessionId, undefined),
        createWorkflowMessage(sessionId, { kind: "create_workflow", ok: true }, "error"),
      ]),
      // The completed CreateWorkflow part hits the attempt caliber (workflow-auto-attempt.test.ts) regardless of display.
    ).toEqual(new Set([WorkflowAutoAttempt]));
  });
});

describe("parseSessionFeaturesEntryData", () => {
  it("Ignore out-of-vocabulary tags and illegal payloads", () => {
    expect(
      parseSessionFeaturesEntryData({ features: ["workflow_cmd", "future_feature", 1] }),
    ).toEqual([WorkflowCmd]);
    expect(parseSessionFeaturesEntryData(undefined)).toEqual([]);
    expect(parseSessionFeaturesEntryData({ features: "workflow_cmd" })).toEqual([]);
  });
});

describe("recordSessionFeature（owner）", () => {
  function createRuntime(saveSessionEntry = vi.fn(async (_entry: SessionEntryInfo) => {})) {
    const { logger, warn } = warnLogger();
    const runtime = createTestAgentRuntime(
      createSessionId(`session-features-owner-${Math.random().toString(36).slice(2)}`),
      { modelSelection: selection },
      {
        eventStore: createTestSessionEventStore(),
        logger,
        sessionStore: { saveSessionEntry } as unknown as SessionStorePort,
      },
    );
    return { runtime, saveSessionEntry, warn };
  }

  it("Idempotent, read as lexicographic order after deduplication", () => {
    const { runtime } = createRuntime();
    expect(runtime.recordSessionFeature({ feature: WorkflowCmd })).toBe(true);
    expect(runtime.recordSessionFeature({ feature: WorkflowAuto })).toBe(true);
    expect(runtime.recordSessionFeature({ feature: WorkflowCmd })).toBe(false);
    expect(readSessionFeatures(internal(runtime))).toEqual([WorkflowAuto, WorkflowCmd]);
  });

  it("Only the memory is modified when the order is not placed; it is rewritten once after the first placement.", async () => {
    const { runtime, saveSessionEntry } = createRuntime();
    runtime.recordSessionFeature({ feature: WorkflowCmd });
    await internal(runtime).sessionFeaturesWrite;
    expect(savedFeatureEntries(saveSessionEntry)).toEqual([]);

    internal(runtime).sessionPersisted = true;
    await writeSessionFeaturesEntryAfterFirstPersist(internal(runtime));
    expect(savedFeatureEntries(saveSessionEntry)).toEqual([[WorkflowCmd]]);
    const entry = saveSessionEntry.mock.calls[0]![0];
    expect(entry).toMatchObject({
      id: `${runtime.getSessionId()}:runtime-session-features`,
      touchSession: false,
    });
  });

  it("When there is no label, the first placement will not be written.", async () => {
    const { runtime, saveSessionEntry } = createRuntime();
    internal(runtime).sessionPersisted = true;
    await writeSessionFeaturesEntryAfterFirstPersist(internal(runtime));
    expect(saveSessionEntry).not.toHaveBeenCalled();
  });

  it("When writing concurrently, the serial number is written, and the last write contains all tags.", async () => {
    const gates: Array<() => void> = [];
    const saveSessionEntry = vi.fn(
      (_entry: SessionEntryInfo) => new Promise<void>((resolve) => gates.push(resolve)),
    );
    const { runtime } = createRuntime(saveSessionEntry);
    internal(runtime).sessionPersisted = true;
    runtime.recordSessionFeature({ feature: WorkflowCmd });
    runtime.recordSessionFeature({ feature: WorkflowAuto });
    // When the first writing is not completed, the second writing cannot be started.
    await vi.waitFor(() => expect(gates).toHaveLength(1));
    gates[0]!();
    await vi.waitFor(() => expect(gates).toHaveLength(2));
    gates[1]!();
    await internal(runtime).sessionFeaturesWrite;
    expect(savedFeatureEntries(saveSessionEntry).at(-1)).toEqual([WorkflowAuto, WorkflowCmd]);
  });

  it("If writing fails, only warn will be recorded, the memory label will be retained, and subsequent writing will continue as usual.", async () => {
    const saveSessionEntry = vi
      .fn(async (_entry: SessionEntryInfo) => {})
      .mockRejectedValueOnce(new Error("disk I/O error"));
    const { runtime, warn } = createRuntime(saveSessionEntry);
    internal(runtime).sessionPersisted = true;
    runtime.recordSessionFeature({ feature: WorkflowCmd });
    await internal(runtime).sessionFeaturesWrite;
    expect(warn).toHaveBeenCalledWith(
      "Session features entry write failed",
      expect.objectContaining({ event: "session_features.entry_write_failed" }),
    );
    expect(readSessionFeatures(internal(runtime))).toEqual([WorkflowCmd]);

    runtime.recordSessionFeature({ feature: WorkflowAuto });
    await internal(runtime).sessionFeaturesWrite;
    expect(savedFeatureEntries(saveSessionEntry).at(-1)).toEqual([WorkflowAuto, WorkflowCmd]);
  });
});

describe("cold recovery", () => {
  async function resume(input: {
    messages: MessageWithParts[];
    entries?: SessionEntryInfo[];
    failEntryRead?: boolean;
    /** Only allow the first N entries to fail to be read (all failed by default). */
    failEntryReadTimes?: number;
  }) {
    const sessionId = createSessionId(
      `session-features-resume-${Math.random().toString(36).slice(2)}`,
    );
    const saveSessionEntry = vi.fn(async (_entry: SessionEntryInfo) => {});
    const { logger, warn } = warnLogger();
    let featureReads = 0;
    const store = {
      getSession: vi.fn(async () => persistedSession(sessionId)),
      messages: vi.fn(async () => input.messages),
      sessionEntries: vi.fn(async ({ type }: { type?: string }) => {
        if (type !== SESSION_ENTRY_SESSION_FEATURES) return [];
        featureReads += 1;
        const failing =
          input.failEntryRead === true &&
          (input.failEntryReadTimes === undefined || featureReads <= input.failEntryReadTimes);
        if (failing) throw new Error("database is locked");
        return input.entries ?? [];
      }),
      readTodos: vi.fn(async () => []),
      readTarget: vi.fn(async () => null),
      saveMessage: vi.fn(async () => {}),
      savePart: vi.fn(async () => {}),
      saveSessionEntry,
      updateSession: vi.fn(async () => persistedSession(sessionId)),
    } as unknown as SessionStorePort;
    const runtime = createTestAgentRuntime(
      sessionId,
      { modelSelection: selection, workingDirectory: "/workspace/project" },
      { eventStore: createTestSessionEventStore(), logger, sessionStore: store },
    );
    await runtime.resumeFromStore();
    await internal(runtime).sessionFeaturesWrite;
    return {
      runtime,
      writes: savedFeatureEntries(saveSessionEntry),
      saveSessionEntry,
      sessionId,
      warn,
    };
  }

  // MR !3185 Second round of review SG-01: The entry was not read during recovery, and it cannot be overwritten with an incomplete memory set when a new label is created later.
  it("Failed to read entry during recovery, then create a new label: merge the original label of entry before writing", async () => {
    const sessionId = createSessionId("entry-read-failure-then-record");
    const { runtime, saveSessionEntry } = await resume({
      // workflow_auto cannot be inferred from the history: it only exists in entry.
      messages: [],
      entries: [featuresEntry(sessionId, ["workflow_auto"])],
      failEntryRead: true,
      failEntryReadTimes: 1,
    });
    expect(readSessionFeatures(internal(runtime))).toEqual([]);

    runtime.recordSessionFeature({ feature: WorkflowCmd });
    await internal(runtime).sessionFeaturesWrite;
    expect(savedFeatureEntries(saveSessionEntry)).toEqual([[WorkflowAuto, WorkflowCmd]]);
    // The read entry tag is merged back into the memory at the same time, and subsequent requests also bring it with it.
    expect(readSessionFeatures(internal(runtime))).toEqual([WorkflowAuto, WorkflowCmd]);
  });

  it("Reading entry before writing still fails: skip this write and record warn, memory label is retained", async () => {
    const sessionId = createSessionId("entry-read-failure-on-write");
    const { runtime, saveSessionEntry, warn } = await resume({
      messages: [],
      entries: [featuresEntry(sessionId, ["workflow_auto"])],
      failEntryRead: true,
    });
    runtime.recordSessionFeature({ feature: WorkflowCmd });
    await internal(runtime).sessionFeaturesWrite;
    expect(savedFeatureEntries(saveSessionEntry)).toEqual([]);
    // Once when restoring and once before writing.
    expect(
      warn.mock.calls.filter(
        ([, context]) =>
          (context as { event?: string } | undefined)?.event ===
          "session_features.entry_read_failed",
      ),
    ).toHaveLength(2);
    expect(readSessionFeatures(internal(runtime))).toEqual([WorkflowCmd]);
  });

  // MR !3185 Review SG-01: Tags are only used for statistics, and entry read failure cannot block cold recovery.
  it("An error is thrown when reading entry: the recovery is completed as usual, the label is from the history, record warn and does not overwrite entry", async () => {
    const sessionId = createSessionId("entry-read-failure");
    const { runtime, writes, warn } = await resume({
      messages: [userMessage(sessionId, "/workflow summarize")],
      failEntryRead: true,
    });
    expect(readSessionFeatures(internal(runtime))).toEqual([WorkflowCmd]);
    expect(warn).toHaveBeenCalledWith(
      "Session features entry read failed",
      expect.objectContaining({
        error: "database is locked",
        event: "session_features.entry_read_failed",
      }),
    );
    // If you can't read it, you don't know what is in the entry: the supplement may cover it with fewer tags at this time.
    expect(writes).toEqual([]);
  });

  it("Only entry: Restore tags in entry without rewriting; tags outside the vocabulary are ignored", async () => {
    const sessionId = createSessionId("any");
    const { runtime, writes } = await resume({
      messages: [],
      entries: [featuresEntry(sessionId, ["workflow_auto", "future_feature"])],
    });
    expect(readSessionFeatures(internal(runtime))).toEqual([WorkflowAuto]);
    expect(writes).toEqual([]);
  });

  it("Only history: push out the tag and write the entry (fork sub-session, follow this method)", async () => {
    const sessionId = createSessionId("history-only");
    const { runtime, writes } = await resume({
      messages: [userMessage(sessionId, "/workflow summarize")],
    });
    expect(readSessionFeatures(internal(runtime))).toEqual([WorkflowCmd]);
    expect(writes).toEqual([[WorkflowCmd]]);
  });

  it("entry ∪ history; the union is written when the union is longer than entry", async () => {
    const sessionId = createSessionId("union");
    const { runtime, writes } = await resume({
      messages: [userMessage(sessionId, "/workflow go")],
      entries: [featuresEntry(sessionId, ["workflow_auto"])],
    });
    expect(readSessionFeatures(internal(runtime))).toEqual([WorkflowAuto, WorkflowCmd]);
    expect(writes).toEqual([[WorkflowAuto, WorkflowCmd]]);
  });

  it("Don't write if there are no tags", async () => {
    const { runtime, writes } = await resume({ messages: [] });
    expect(readSessionFeatures(internal(runtime))).toEqual([]);
    expect(writes).toEqual([]);
  });
});

describe("runtime model handle", () => {
  function runtimeWithCapture(seen: ModelInvocationContext[], taskType?: "subagent_child") {
    return createTestAgentRuntime(
      createSessionId(`session-features-model-${Math.random().toString(36).slice(2)}`),
      { modelSelection: selection, ...(taskType ? { taskType } : {}) },
      {
        eventStore: createTestSessionEventStore(),
        modelFactory: createTestModelFactory({
          async generateText(_request, observation) {
            seen.push(observation.invocationContext!);
            return stopResult;
          },
          async *streamText() {
            await Promise.resolve();
            seen.push(getCurrentModelInvocationContext()!);
            yield { type: "finish", finishReason: "stop" };
          },
        }),
      },
    );
  }

  it("After the same handle adds a label midway through the session, the next call (including bind and stream) will bring the new value.", async () => {
    const seen: ModelInvocationContext[] = [];
    const runtime = runtimeWithCapture(seen);
    const model = createRuntimeModel(internal(runtime), { selection });
    await model.generateText(modelRequest);
    runtime.recordSessionFeature({ feature: WorkflowCmd });
    await model.bind({ maxOutputTokens: 64 }).generateText(modelRequest);
    runtime.recordSessionFeature({ feature: WorkflowAuto });
    for await (const _event of model.streamText(modelRequest)) {
      /* Consume the complete stream. */
    }
    expect(seen.map((context) => context.modelRequestSessionFeatures)).toEqual([
      undefined,
      [WorkflowCmd],
      [WorkflowAuto, WorkflowCmd],
    ]);
  });

  it("Title, compact and other uses inherit the host tag; the value brought in by the calling layer is overwritten.", async () => {
    const seen: ModelInvocationContext[] = [];
    const runtime = runtimeWithCapture(seen);
    const model = createRuntimeModel(internal(runtime), { selection });
    for (const querySource of ["compact", "session_title"]) {
      await runWithModelInvocationContext(
        { metadata: { querySource }, modelRequestSessionFeatures: [WorkflowAuto] },
        () => model.generateText(modelRequest),
      );
    }
    runtime.recordSessionFeature({ feature: WorkflowCmd });
    await runWithModelInvocationContext({ metadata: { querySource: "web_search_tool" } }, () =>
      model.generateText(modelRequest),
    );
    expect(seen.map((context) => context.modelRequestSessionFeatures)).toEqual([
      undefined,
      undefined,
      [WorkflowCmd],
    ]);
  });

  it("Workspace independent request without tags", async () => {
    const seen: ModelInvocationContext[] = [];
    const runtime = runtimeWithCapture(seen);
    runtime.recordSessionFeature({ feature: WorkflowCmd });
    const model = createRuntimeModel(internal(runtime), { selection, scope: "workspace" });
    await model.generateText(modelRequest);
    expect(seen.map((context) => context.modelRequestSessionFeatures)).toEqual([undefined]);
  });

  it("When subagent reuses the parent handle, it only carries the subsession's own label.", async () => {
    const seen: ModelInvocationContext[] = [];
    const parent = runtimeWithCapture(seen);
    parent.recordSessionFeature({ feature: WorkflowCmd });
    const parentModel = createRuntimeModel(internal(parent), { selection });
    const child = createTestAgentRuntime(
      createSessionId("session-features-model-child"),
      { modelSelection: selection, taskType: "subagent_child" },
      { eventStore: createTestSessionEventStore(), modelFactory: () => parentModel },
    );
    const childModel = createRuntimeModel(internal(child), { selection });

    await childModel.generateText(modelRequest);
    child.recordSessionFeature({ feature: WorkflowAuto });
    await childModel.generateText(modelRequest);
    await parentModel.generateText(modelRequest);

    expect(
      seen.map((context) => [context.modelRequestSessionType, context.modelRequestSessionFeatures]),
    ).toEqual([
      ["subagent", undefined],
      ["subagent", [WorkflowAuto]],
      ["main", [WorkflowCmd]],
    ]);
  });
});

describe("Tool results settlement management (end-to-end)", () => {
  async function runTurnWithCreateWorkflow(output: Record<string, unknown>) {
    const store = createRecordingMessageStore();
    const entries = new Map<string, SessionEntryInfo>();
    const sessionStore = {
      ...store,
      async getProjectPermission() {
        return null;
      },
      async saveSessionEntry(entry: SessionEntryInfo) {
        entries.set(entry.id, entry);
      },
    } as unknown as SessionStorePort;
    const registry = createToolRegistry();
    const fakeCreateWorkflow = {
      inputSchema: {},
      metadata: {
        name: CREATE_WORKFLOW_TOOL_NAME,
        concurrentSafe: true,
        destructive: false,
        needsApproval: false,
        readOnly: true,
        riskLevel: "low",
        sideEffectScope: "none",
      },
      handler: async () => output,
    };
    const seen: ModelInvocationContext[] = [];
    const runtime = createTestAgentRuntime(
      createSessionId(`session-features-turn-${Math.random().toString(36).slice(2)}`),
      { mode: "yolo", modelStreaming: "off", titleGeneration: { enabled: false } },
      {
        eventStore: createTestSessionEventStore(),
        sessionStore,
        toolRegistry: registry,
        modelFactory: createTestModelFactory({
          async generateText(_request, observation) {
            seen.push(observation.invocationContext!);
            if (seen.length === 1)
              return {
                text: "",
                finishReason: "tool-calls",
                usage: {},
                toolCalls: [{ id: "call_workflow", name: CREATE_WORKFLOW_TOOL_NAME, input: {} }],
              };
            return { text: "done", finishReason: "stop", usage: {} };
          },
        }),
      },
    );
    // The built-in tools are registered when the runtime is constructed, and then replaced with a fake CreateWorkflow that only returns the given output.
    runtime.getToolRegistry().register(fakeCreateWorkflow, { silentDuplicateWarning: true });
    runtime.invalidateToolCache();
    await runtime.executeTurn("start a workflow");
    await internal(runtime).sessionFeaturesWrite;
    return {
      features: seen.map((context) => context.modelRequestSessionFeatures),
      entries: [...entries.values()].filter(
        (entry) => entry.type === SESSION_ENTRY_SESSION_FEATURES,
      ),
    };
  }

  it("CreateWorkflow backgrounded: The next model request brings workflow_auto and writes entry", async () => {
    const { features, entries } = await runTurnWithCreateWorkflow({
      ok: true,
      diagnostics: [],
      response: "started",
      status: "backgrounded",
      backgroundTaskId: "run_1",
    });
    expect(features).toEqual([undefined, [WorkflowAuto, WorkflowAutoAttempt]]);
    expect(entries.map((entry) => entry.data)).toEqual([
      { features: [WorkflowAuto, WorkflowAutoAttempt] },
    ]);
  });

  it("Only compile but not start: do not hit workflow_auto, only hit workflow_auto_attempt", async () => {
    const { features, entries } = await runTurnWithCreateWorkflow({
      ok: true,
      diagnostics: [],
      response: "compiled cleanly",
    });
    expect(features).toEqual([undefined, [WorkflowAutoAttempt]]);
    expect(entries.map((entry) => entry.data)).toEqual([{ features: [WorkflowAutoAttempt] }]);
  });
});

function persistedSession(sessionId: SessionId) {
  return {
    id: sessionId,
    projectID: createProjectId("session-features"),
    directory: "/workspace/project",
    slug: "session-features",
    title: "session features",
    version: "test",
    taskType: "interactive",
    time: { created: 1, updated: 1 },
  };
}

function featuresEntry(sessionId: SessionId, features: string[]): SessionEntryInfo {
  return {
    id: `${sessionId}:runtime-session-features`,
    sessionID: sessionId,
    type: SESSION_ENTRY_SESSION_FEATURES,
    time: { created: 1, updated: 1 },
    data: { features },
  };
}

function userMessage(sessionId: SessionId, text: string): MessageWithParts {
  return textMessage(sessionId, "user", text);
}

function assistantText(sessionId: SessionId, text: string): MessageWithParts {
  return textMessage(sessionId, "assistant", text);
}

function textMessage(
  sessionId: SessionId,
  role: "user" | "assistant",
  text: string,
): MessageWithParts {
  const messageId = createMessageId();
  return {
    info: { id: messageId, sessionID: sessionId, role, agent: "pixcode-agent", time: { created: 1 } },
    parts: [
      { id: createPartId("u"), messageID: messageId, sessionID: sessionId, type: "text", text },
    ],
  } as unknown as MessageWithParts;
}

function createWorkflowMessage(
  sessionId: SessionId,
  display: Record<string, unknown> | undefined,
  status: "completed" | "error" = "completed",
): MessageWithParts {
  const messageId = createMessageId();
  const state =
    status === "completed"
      ? {
          status,
          input: {},
          output: "started",
          title: CREATE_WORKFLOW_TOOL_NAME,
          metadata: display === undefined ? {} : { display },
          time: { start: 1, end: 2 },
        }
      : { status, input: {}, error: "failed", metadata: { display }, time: { start: 1, end: 2 } };
  return {
    info: {
      id: messageId,
      sessionID: sessionId,
      role: "assistant",
      agent: "pixcode-agent",
      time: { created: 2, completed: 3 },
      tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
    },
    parts: [
      {
        id: createPartId("t"),
        messageID: messageId,
        sessionID: sessionId,
        type: "tool",
        callID: "call_1",
        tool: CREATE_WORKFLOW_TOOL_NAME,
        state,
      },
    ],
  } as unknown as MessageWithParts;
}
