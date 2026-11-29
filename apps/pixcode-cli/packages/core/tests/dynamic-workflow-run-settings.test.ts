// GUI "configuration" runtime method (docs/dynamic-workflow/launch.md "Changing a run's settings from the
// GUI"). It is the second caller of `port.amend` and shares three-state normalization with the AmendWorkflow tool, but does not go through the model wheel,
// Don't open a confirmation window, and use a queued controlOnly "settings wheel" to record this.
//
// Pinned invariants:
//   1. Every rejection occurs before `port.amend` - zero amends, zero messages, zero events.
//   2. Success path: amend input parameters (inherit script, inheritArgs, new settings, settings- prefix) + synthesis AmendWorkflow
//      Tracking + settings wheel (metadata with amend block, no scope/path/script).
//   2b. Write down the script file for the new run: If the predecessor file still has the same number of bytes, continue to write it down, otherwise write a new draft (use the same script as the tool)
//      The same rule, docs/dynamic-workflow/launch.md "Provenance").
//   3. When the main agent is in a round, the setting wheel waits for the end of this round; the absorption of the activity turn stops here, and the notifications that arrive later are queued behind it.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  SessionEventType,
  WORKFLOW_DRAFTS_DIR,
  createSessionId,
  type CreateSessionInput,
  type DynamicWorkflowRunAmendRequest,
  type DynamicWorkflowRunRetuneRequest,
  type DynamicWorkflowRunRetuneResult,
  type DynamicWorkflowRunSnapshot,
  type MessageInfo,
  type MessagePart,
  type MessageWithParts,
  type ModelCatalogPort,
  type SessionEvent,
  type SessionInfo,
} from "@pixcode/contracts";
import { AgentRuntime } from "../src/index.js";
import { createRuntimeCommandId } from "../src/runtime/command-queue.js";
import { drainPendingRuntimeCommandsForActiveLoop } from "../src/runtime/methods/runtime-command-active-loop.js";
import { buildSettingsMessageText } from "../src/runtime/methods/dynamic-workflow-run-settings.js";
import { createTestSessionEventStore } from "./test-event-store.js";

const STORED_SCRIPT = [
  'phase("plan");',
  'const plan = await agent("planner").ask<string>("plan it");',
  "return plan;",
].join("\n");
const BROKEN_SCRIPT = 'const x: number = "nope";\nreturn x;';
const PREVIOUS = "dwfrun-prev";

interface RecordingStore {
  createdSessions: CreateSessionInput[];
  savedMessages: MessageInfo[];
  savedParts: MessagePart[];
}

function createRecordingStore(): RecordingStore & Record<string, unknown> {
  const createdSessions: CreateSessionInput[] = [];
  const savedMessages: MessageInfo[] = [];
  const savedParts: MessagePart[] = [];
  const sessions = new Map<string, SessionInfo>();
  return {
    createdSessions,
    savedMessages,
    savedParts,
    async createSession(input: CreateSessionInput) {
      createdSessions.push(input);
      const now = Date.now();
      const session = {
        ...input,
        taskType: input.taskType ?? "interactive",
        time: { created: now, updated: now },
      } as SessionInfo;
      sessions.set(input.id, session);
      return session;
    },
    async getSession(id: string) {
      return sessions.get(id) ?? null;
    },
    async listSessions() {
      return Array.from(sessions.values());
    },
    async updateSession(input: { id: string }) {
      return sessions.get(input.id) ?? null;
    },
    async saveMessage(input: MessageInfo) {
      savedMessages.push(input);
    },
    async savePart(input: MessagePart) {
      savedParts.push(input);
    },
    async messages(input: { sessionID: string }): Promise<MessageWithParts[]> {
      return savedMessages
        .filter((message) => message.sessionID === input.sessionID)
        .map((info) => ({
          info,
          parts: savedParts.filter((part) => part.messageID === info.id),
        }));
    },
  };
}

const CATALOG: ModelCatalogPort = {
  listModels: () => [
    { providerId: "account-provider", modelId: "GLM-5.3", reasoningLevels: [], current: true },
    { providerId: "account-provider", modelId: "GLM-5.3-Flash", reasoningLevels: [] },
  ],
};

// The successful path will be drafted in the working directory, so the working directory must be a temporary directory that can be deleted after use, rather than a shared /tmp path.
const SETTINGS_CWD = mkdtempSync(join(tmpdir(), "dwf-settings-"));
afterAll(() => rmSync(SETTINGS_CWD, { recursive: true, force: true }));

function makeRuntime(options: {
  name: string;
  snapshot?: Partial<DynamicWorkflowRunSnapshot> | null;
  script?: string | null;
  defaultConcurrency?: number;
  catalog?: ModelCatalogPort | null;
  amend?: (
    request: DynamicWorkflowRunAmendRequest,
  ) =>
    | { ok: true; runId: string; supersededRunId?: string }
    | { ok: false; reason: "run_not_found" | "missing_boundaries" };
  /**
   * Reply to `retuneConcurrency` (docs/dynamic-workflow/launch.md "The fork"). Absent means the port does not have this
   * Method (the state of the old host) - At that time, only the "configuration" that changed the concurrency still completed a revision.
   */
  retune?: DynamicWorkflowRunRetuneResult;
}): {
  runtime: AgentRuntime;
  events: SessionEvent[];
  store: RecordingStore;
  amends: DynamicWorkflowRunAmendRequest[];
  retunes: DynamicWorkflowRunRetuneRequest[];
  getScriptCalls: string[];
  sessionId: string;
} {
  const sessionId = createSessionId(options.name);
  const amends: DynamicWorkflowRunAmendRequest[] = [];
  const retunes: DynamicWorkflowRunRetuneRequest[] = [];
  const getScriptCalls: string[] = [];
  const store = createRecordingStore();
  const snapshot: DynamicWorkflowRunSnapshot | undefined =
    options.snapshot === null
      ? undefined
      : ({
          runId: PREVIOUS,
          taskId: PREVIOUS,
          startedAt: new Date(),
          status: "running",
          name: "triage",
          parentSessionId: sessionId,
          ...options.snapshot,
        } as DynamicWorkflowRunSnapshot);
  const runtime = new AgentRuntime(
    sessionId,
    { agentName: "dwf-settings-test", workingDirectory: SETTINGS_CWD },
    {
      eventStore: createTestSessionEventStore(),
      sessionStore: store as never,
      modelAdapter: {} as never,
      ...(options.catalog === null ? {} : { modelCatalogPort: options.catalog ?? CATALOG }),
      dynamicWorkflowRunPort: {
        async submit() {
          throw new Error("settings never submit");
        },
        async amend(request: DynamicWorkflowRunAmendRequest) {
          amends.push(request);
          return options.amend
            ? options.amend(request)
            : { ok: true, runId: "dwfrun-next", supersededRunId: PREVIOUS };
        },
        async getTask(runId: string) {
          if (runId === PREVIOUS) return snapshot;
          // The new run keeps running in the eyes of the tracker (waiter never settles) and does not generate any notifications.
          return {
            runId,
            taskId: runId,
            startedAt: new Date(),
            status: "running",
            parentSessionId: sessionId,
          } as DynamicWorkflowRunSnapshot;
        },
        async getScript(runId: string) {
          getScriptCalls.push(runId);
          if (runId !== PREVIOUS || options.script === null) return undefined;
          return options.script ?? STORED_SCRIPT;
        },
        ...(options.retune === undefined
          ? {}
          : {
              async retuneConcurrency(request: DynamicWorkflowRunRetuneRequest) {
                retunes.push(request);
                return options.retune as DynamicWorkflowRunRetuneResult;
              },
            }),
        defaultConcurrency: () => options.defaultConcurrency ?? 13,
        waitForTask: () => new Promise(() => {}),
        async cancel() {
          return true;
        },
        async listEvents() {
          return [];
        },
      } as never,
    },
  );
  const events: SessionEvent[] = [];
  runtime.subscribeEvents({ onSessionEvent: (event) => events.push(event) });
  return { runtime, events, store, amends, retunes, getScriptCalls, sessionId };
}

/** Set the queue to drop when the round is running; when the idle session is queued, it will run immediately and wait for its TurnComplete. */
async function settleQueue(events: SessionEvent[]): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (events.some((event) => event.type === SessionEventType.TurnComplete)) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe("amendWorkflowRunSettings — reject before port.amend", () => {
  it.each([
    ["not_found: no such run", { snapshot: null }, { maxConcurrency: 4 }, "not_found"],
    [
      "not_found: the run belongs to another session",
      { snapshot: { parentSessionId: "sess_other" } },
      { maxConcurrency: 4 },
      "not_found",
    ],
    [
      "not_configurable: already completed",
      { snapshot: { runStatus: "completed", status: "completed" } },
      { maxConcurrency: 4 },
      "not_configurable",
    ],
    [
      "not_configurable: superseded",
      { snapshot: { runStatus: "stopped", supersededBy: "dwfrun-x" } },
      { maxConcurrency: 4 },
      "not_configurable",
    ],
    ["script_missing: no stored script", { script: null }, { maxConcurrency: 4 }, "script_missing"],
    [
      "model_unavailable: the model is not in the catalog",
      {},
      { subagentModel: "account-provider/GLM-9" },
      "model_unavailable",
    ],
    [
      "model_unavailable: a model change is requested without a catalog",
      { catalog: null },
      { subagentModel: "account-provider/GLM-5.3-Flash" },
      "model_unavailable",
    ],
    ["unchanged: nothing passed", {}, {}, "unchanged"],
    [
      "unchanged: set to the current value",
      { snapshot: { maxConcurrency: 4, subagentModel: "account-provider/GLM-5.3-Flash" } },
      { maxConcurrency: 4, subagentModel: "account-provider/GLM-5.3-Flash" },
      "unchanged",
    ],
    [
      "unchanged: stays at the default concurrency = it never had its own bound",
      { defaultConcurrency: 13 },
      { maxConcurrency: 13 },
      "unchanged",
    ],
    [
      "compile_failed: the stored script does not compile",
      { script: BROKEN_SCRIPT },
      { maxConcurrency: 4 },
      "compile_failed",
    ],
  ] as const)("%s", async (_case, setup, change, reason) => {
    const { runtime, amends, store, events } = makeRuntime({
      name: `reject-${reason}`,
      ...(setup as Parameters<typeof makeRuntime>[0]),
    });

    const result = await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, ...change });

    expect(result).toMatchObject({ ok: false, reason });
    expect(amends).toHaveLength(0);
    expect(store.savedMessages).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it("Compilation diagnosis and model analysis diagnosis follow message", async () => {
    const broken = makeRuntime({ name: "diag-compile", script: BROKEN_SCRIPT });
    const compile = await broken.runtime.amendWorkflowRunSettings({
      runId: PREVIOUS,
      maxConcurrency: 4,
    });
    expect((compile as { message?: string }).message).toContain("not assignable");

    const unknown = makeRuntime({ name: "diag-model" });
    const model = await unknown.runtime.amendWorkflowRunSettings({
      runId: PREVIOUS,
      subagentModel: "account-provider/GLM-9",
    });
    expect((model as { message?: string }).message).toBeTruthy();
  });

  it.each([
    ["run_not_found", "not_found"],
    ["missing_boundaries", "missing_boundaries"],
  ] as const)("port rejects %s → %s without recording a settings round", async (portReason, reason) => {
    const { runtime, store, events } = makeRuntime({
      name: `port-${portReason}`,
      amend: () => ({ ok: false, reason: portReason }),
    });

    const result = await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, maxConcurrency: 4 });

    expect(result).toEqual({ ok: false, reason });
    expect(store.savedMessages).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it("Port throws error → start_failed, message is the reason", async () => {
    const { runtime } = makeRuntime({
      name: "port-throw",
      amend: () => {
        throw new Error("journal locked");
      },
    });

    const result = await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, maxConcurrency: 4 });

    expect(result).toEqual({ ok: false, reason: "start_failed", message: "journal locked" });
  });
});

// docs/dynamic-workflow/launch.md "On the agent": What is re-run is run's own script, and the model named in the script is used.
// The binding table during launch (the models changed by the user in the confirmation window are therefore retained), and the directory is parsed again.
describe("amendWorkflowRunSettings — model named by the script", () => {
  const JUDGED_SCRIPT = [
    'phase("judge");',
    'const verdict = await agent("Reviewer", { model: "GLM-5.3-Flash" }).ask<string>("judge");',
    "return verdict;",
  ].join("\n");

  it("Inherit the predecessor's binding (not re-parse by name) and pass it to port.amend", async () => {
    const { runtime, amends } = makeRuntime({
      name: "models-kept",
      script: JUDGED_SCRIPT,
      // The user replaced the line "GLM-5.3-Flash" with GLM-5.3 in the precursor confirmation window.
      snapshot: { modelBindings: { "GLM-5.3-Flash": "account-provider/GLM-5.3" } },
    });
    const result = await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, maxConcurrency: 4 });
    expect(result).toMatchObject({ ok: true });
    expect(amends[0]!.modelBindings).toEqual({
      "GLM-5.3-Flash": { providerId: "account-provider", modelId: "GLM-5.3" },
    });
  });

  it("The inherited model is no longer in the directory: model_unavailable, diagnosis goes with message, zero amend", async () => {
    const { runtime, amends, store } = makeRuntime({
      name: "models-gone",
      script: JUDGED_SCRIPT,
      snapshot: { modelBindings: { "GLM-5.3-Flash": "retired/GLM-4" } },
    });
    const result = await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, maxConcurrency: 4 });
    expect(result).toMatchObject({ ok: false, reason: "model_unavailable" });
    expect((result as { message?: string }).message).toContain("retired/GLM-4");
    expect(amends).toHaveLength(0);
    expect(store.savedMessages).toHaveLength(0);
  });
});

describe("amendWorkflowRunSettings — Success path", () => {
  it("Use the script and parameters, bring the new settings, register the synthesized AmendWorkflow, and drop a setting wheel", async () => {
    const { runtime, amends, store, events, sessionId } = makeRuntime({
      name: "ok",
      snapshot: { maxConcurrency: 8 },
    });

    const result = await runtime.amendWorkflowRunSettings({
      runId: PREVIOUS,
      subagentModel: "account-provider/GLM-5.3-Flash",
      maxConcurrency: 4,
    });

    expect(result).toMatchObject({ ok: true, runId: "dwfrun-next", supersededRunId: PREVIOUS });
    const toolCallId = (result as { toolCallId: string }).toolCallId;
    expect(toolCallId).toMatch(/^settings-/);

    expect(amends).toHaveLength(1);
    expect(amends[0]).toMatchObject({
      scriptText: STORED_SCRIPT,
      predecessorRunId: PREVIOUS,
      parentSessionId: sessionId,
      toolCallId,
      maxConcurrency: 4,
      subagentModel: { providerId: "account-provider", modelId: "GLM-5.3-Flash" },
      inheritArgs: true,
      phaseNames: ["plan"],
    });
    // The display name is not passed down: the service uses the name of the predecessor.
    expect(amends[0]!.name).toBeUndefined();

    // Trace: Synthesize AmendWorkflow descriptor → BackgroundTaskStarted (workflow panel, cancelable).
    const started = events.find((event) => event.type === SessionEventType.BackgroundTaskStarted);
    expect(started?.payload).toMatchObject({
      cancellable: true,
      taskId: "dwfrun-next",
      taskKind: "workflow",
      toolCallId,
      toolName: "AmendWorkflow",
    });

    await settleQueue(events);
    const message = store.savedMessages.find((m) => m.source === "workflow_launch");
    expect(message).toMatchObject({ role: "user", synthetic: true, visibility: "user-visible" });
    const meta = message?.metadata?.workflowLaunch as Record<string, unknown> | undefined;
    expect(meta).toMatchObject({
      runId: "dwfrun-next",
      toolCallId,
      name: "triage",
      amend: {
        predecessorRunId: PREVIOUS,
        subagentModel: { to: "account-provider/GLM-5.3-Flash" },
        maxConcurrency: { from: 8, to: 4 },
        ceiling: 13,
      },
    });
    // The setting wheel does not refer to saving files, nor does it include scripts (scripts are front-end, and the side panel only requires pictures).
    expect(meta).not.toHaveProperty("scope");
    expect(meta).not.toHaveProperty("path");
    expect(meta).not.toHaveProperty("script");
    expect((meta?.display as { kind?: string } | undefined)?.kind).toBe("create_workflow");

    const turnStarted = events.find((event) => event.type === SessionEventType.TurnStarted);
    expect(turnStarted?.payload).toMatchObject({
      executionKind: "controlOnly",
      inputSource: "workflow_launch",
      workflowLaunch: { runId: "dwfrun-next", amend: { predecessorRunId: PREVIOUS } },
    });
    const part = store.savedParts.find(
      (candidate) => candidate.messageID === message?.id && candidate.type === "text",
    );
    expect((part as { text?: string } | undefined)?.text).toContain(
      `Changed the settings of workflow run ${PREVIOUS} ("triage") from the GUI`,
    );
  });

  it("null returns to default: model returns to session model, boundary returns to default concurrency; both port keys are absent", async () => {
    const { runtime, amends, store, events } = makeRuntime({
      name: "reset",
      snapshot: { maxConcurrency: 4, subagentModel: "account-provider/GLM-5.3-Flash" },
    });

    const result = await runtime.amendWorkflowRunSettings({
      runId: PREVIOUS,
      subagentModel: null,
      maxConcurrency: null,
    });

    expect(result.ok).toBe(true);
    expect(amends[0]).not.toHaveProperty("maxConcurrency");
    expect(amends[0]).not.toHaveProperty("subagentModel");
    await settleQueue(events);
    const meta = store.savedMessages.find((m) => m.source === "workflow_launch")?.metadata
      ?.workflowLaunch as { amend?: Record<string, unknown> } | undefined;
    expect(meta?.amend).toEqual({
      predecessorRunId: PREVIOUS,
      subagentModel: { from: "account-provider/GLM-5.3-Flash" },
      maxConcurrency: { from: 4 },
      ceiling: 13,
    });
  });

  it("When only changing the concurrency model, the model will use the previous one (parse it again), and the setting wheel will only remember the changed item.", async () => {
    const { runtime, amends, store, events } = makeRuntime({
      name: "keep-model",
      snapshot: { subagentModel: "account-provider/GLM-5.3-Flash" },
    });

    await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, maxConcurrency: 2 });

    expect(amends[0]).toMatchObject({
      maxConcurrency: 2,
      subagentModel: { providerId: "account-provider", modelId: "GLM-5.3-Flash" },
    });
    await settleQueue(events);
    const meta = store.savedMessages.find((m) => m.source === "workflow_launch")?.metadata
      ?.workflowLaunch as { amend?: Record<string, unknown> } | undefined;
    expect(meta?.amend).not.toHaveProperty("subagentModel");
    expect(meta?.amend).toMatchObject({ maxConcurrency: { to: 2 } });
  });

  it("The main agent is in a round: the setting round is queued, the absorption of the active round stops here, and the notifications that arrive later are queued behind it.", async () => {
    const { runtime, store } = makeRuntime({ name: "busy" });
    const internal = runtime as unknown as {
      runtimeCommandDrainActive: boolean;
      runtimeCommandQueue: { snapshot(): readonly { mode: string }[] };
      enqueueRuntimeCommand(command: unknown): void;
      branchGeneration: number;
      rootTraceContext: unknown;
    };
    // Create "in progress": the drain of the queue is occupied, and new commands can only be queued.
    internal.runtimeCommandDrainActive = true;

    const result = await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, maxConcurrency: 4 });
    expect(result.ok).toBe(true);
    // Notifications for new runs are enqueued after the setup round.
    internal.enqueueRuntimeCommand({
      branchGeneration: internal.branchGeneration,
      createdAt: new Date(),
      id: createRuntimeCommandId(),
      mode: "task-notification",
      priority: "next",
      source: "background_task",
      taskId: "dwfrun-next",
      text: "run dwfrun-next completed",
      traceContext: internal.rootTraceContext,
    });

    expect(store.savedMessages).toHaveLength(0);
    expect(internal.runtimeCommandQueue.snapshot().map((command) => command.mode)).toEqual([
      "control-only-turn",
      "task-notification",
    ]);
    // The absorption of the active wheel does not go beyond the setting wheel: notifications should be left in the outer queue, after the setting wheel.
    const drained = await drainPendingRuntimeCommandsForActiveLoop.call(runtime as never);
    expect(drained.drained).toBe(0);
    expect(internal.runtimeCommandQueue.snapshot()).toHaveLength(2);
  });
});

describe("amendWorkflowRunSettings — script file for new run", () => {
  it("The precursor script file is still this byte: the new run will continue to remember it without writing a new draft.", async () => {
    const dir = join(SETTINGS_CWD, WORKFLOW_DRAFTS_DIR);
    mkdirSync(dir, { recursive: true });
    const file = join(dir, "kept-by-settings.dwf.ts");
    writeFileSync(file, STORED_SCRIPT, "utf8");
    const { runtime, amends } = makeRuntime({ name: "keep-file", snapshot: { scriptPath: file } });

    const result = await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, maxConcurrency: 4 });

    expect(result).toMatchObject({ ok: true });
    expect(amends[0]!.scriptPath).toBe(file);
  });

  it("The predecessor file has been modified (or the file has not been recorded): write a new draft containing the archive script and record it", async () => {
    const dir = join(SETTINGS_CWD, WORKFLOW_DRAFTS_DIR);
    mkdirSync(dir, { recursive: true });
    const file = join(dir, "edited-since.dwf.ts");
    writeFileSync(file, `${STORED_SCRIPT}\n// edited\n`, "utf8");
    const { runtime, amends } = makeRuntime({
      name: "diverged-file",
      snapshot: { scriptPath: file, name: "settings diverged" },
    });

    const result = await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, maxConcurrency: 4 });

    expect(result).toMatchObject({ ok: true });
    const recorded = amends[0]!.scriptPath;
    expect(recorded).toBe(join(dir, "settings-diverged.dwf.ts"));
    expect(readFileSync(recorded!, "utf8")).toBe(STORED_SCRIPT);
    expect(readFileSync(file, "utf8")).toContain("// edited");
  });

  it("Rejected calls are not left untouched: zero side effects until port.amend", async () => {
    const { runtime, amends } = makeRuntime({
      name: "unchanged-no-draft",
      snapshot: { name: "never written", maxConcurrency: 4 },
    });

    const result = await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, maxConcurrency: 4 });

    expect(result).toMatchObject({ ok: false, reason: "unchanged" });
    expect(amends).toHaveLength(0);
    expect(() =>
      readFileSync(join(SETTINGS_CWD, WORKFLOW_DRAFTS_DIR, "never-written.dwf.ts")),
    ).toThrow();
  });
});

describe("amendWorkflowRunSettings — nameless run", () => {
  // 2026-09-18 Actual machine: The setting wheel of the unnamed run was once named `run <id>`, and the card and side panel titles became a string of run ids.
  it("The precursor has no name: neither the setting wheel metadata nor the synthetic tracking has a name, and the specification sentence is not compiled.", async () => {
    const { runtime, store, events } = makeRuntime({
      name: "unnamed",
      snapshot: { name: undefined },
    });

    const result = await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, maxConcurrency: 4 });
    expect(result.ok).toBe(true);

    const started = events.find((event) => event.type === SessionEventType.BackgroundTaskStarted);
    expect((started?.payload as { description?: string } | undefined)?.description).not.toContain(
      "run dwfrun",
    );
    await settleQueue(events);
    const message = store.savedMessages.find((m) => m.source === "workflow_launch");
    expect(message?.metadata?.workflowLaunch).not.toHaveProperty("name");
    const part = store.savedParts.find(
      (candidate) => candidate.messageID === message?.id && candidate.type === "text",
    );
    expect((part as { text?: string } | undefined)?.text).toContain(
      `Changed the settings of workflow run ${PREVIOUS} from the GUI`,
    );
  });
});

// Only the concurrency is changed, and the run is still alive ⇒ It takes effect locally (the forked line of "On the agent" in docs/dynamic-workflow/launch.md):
// The same runId, no supersededRunId, the second background task is not registered, and the amend block of the setting wheel does not have
// predecessorRunId (absence means "effective in place"). The script reading is moved after the fork, so run without archived script can also be called.
describe("amendWorkflowRunSettings — only change concurrency and it will take effect locally", () => {
  it("The same runId, no supersededRunId, no amend, no script reading, set the wheel and note this hand", async () => {
    const { runtime, amends, retunes, getScriptCalls, store, events } = makeRuntime({
      name: "retune-ok",
      snapshot: { maxConcurrency: 8 },
      retune: { ok: true, maxConcurrency: 4, previous: 8, defaultConcurrency: 13 },
    });

    const result = await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, maxConcurrency: 4 });

    expect(result).toEqual({ ok: true, runId: PREVIOUS, toolCallId: expect.any(String) });
    expect((result as { toolCallId: string }).toolCallId).toMatch(/^settings-/);
    expect(retunes).toEqual([{ runId: PREVIOUS, maxConcurrency: 4 }]);
    expect(amends).toHaveLength(0);
    // Branch before script reading: no script is needed for this path.
    expect(getScriptCalls).toHaveLength(0);
    // run is already in the tracker and no longer registers a second background task.
    expect(events.find((event) => event.type === SessionEventType.BackgroundTaskStarted)).toBe(
      undefined,
    );

    await settleQueue(events);
    const message = store.savedMessages.find((m) => m.source === "workflow_launch");
    const meta = message?.metadata?.workflowLaunch as Record<string, unknown> | undefined;
    expect(meta).toMatchObject({
      runId: PREVIOUS,
      name: "triage",
      amend: { maxConcurrency: { from: 8, to: 4 }, ceiling: 13 },
    });
    // The absence means "effective in place"; this path is not compiled, so there is no display.
    expect(meta?.amend).not.toHaveProperty("predecessorRunId");
    expect(meta).not.toHaveProperty("display");
    const part = store.savedParts.find(
      (candidate) => candidate.messageID === message?.id && candidate.type === "text",
    );
    const text = (part as { text?: string } | undefined)?.text ?? "";
    expect(text).toContain(
      `Changed the settings of workflow run ${PREVIOUS} ("triage") from the GUI`,
    );
    expect(text).toContain("at most 4 of its subagents run at once");
    expect(text).toContain("keeps running under the new limit");
    expect(text).not.toContain("supersedes");
  });

  it("Return to the default concurrency: the side equal to the default is absent, and the copy says that the upper limit returns to the default.", async () => {
    const { runtime, retunes, store, events } = makeRuntime({
      name: "retune-default",
      snapshot: { maxConcurrency: 4 },
      retune: { ok: true, maxConcurrency: 13, previous: 4, defaultConcurrency: 13 },
    });

    const result = await runtime.amendWorkflowRunSettings({
      runId: PREVIOUS,
      maxConcurrency: null,
    });

    expect(result).toMatchObject({ ok: true, runId: PREVIOUS });
    // The `null` of the elastic layer goes to the port as it is: by default, only the port knows the number of concurrencies.
    expect(retunes).toEqual([{ runId: PREVIOUS, maxConcurrency: null }]);
    await settleQueue(events);
    const message = store.savedMessages.find((m) => m.source === "workflow_launch");
    const meta = message?.metadata?.workflowLaunch as { amend?: Record<string, unknown> };
    expect(meta.amend).toEqual({ maxConcurrency: { from: 4 }, ceiling: 13 });
    const part = store.savedParts.find(
      (candidate) => candidate.messageID === message?.id && candidate.type === "text",
    );
    expect((part as { text?: string } | undefined)?.text).toContain(
      "the limit on subagents at once is back to the default",
    );
  });

  it("Adjust to the default concurrency: it takes effect locally, and both ends are numbers.", async () => {
    const { runtime, retunes, store, events } = makeRuntime({
      name: "retune-raise",
      snapshot: {},
      retune: { ok: true, maxConcurrency: 40, previous: 13, defaultConcurrency: 13 },
    });

    const result = await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, maxConcurrency: 40 });

    expect(result).toMatchObject({ ok: true, runId: PREVIOUS });
    expect(retunes).toEqual([{ runId: PREVIOUS, maxConcurrency: 40 }]);
    await settleQueue(events);
    const message = store.savedMessages.find((m) => m.source === "workflow_launch");
    const meta = message?.metadata?.workflowLaunch as { amend?: Record<string, unknown> };
    expect(meta.amend).toEqual({ maxConcurrency: { to: 40 }, ceiling: 13 });
  });

  it("Port answer unchanged (value was moved after the fork) → existing unchanged reject", async () => {
    const { runtime, amends, store, events } = makeRuntime({
      name: "retune-unchanged",
      snapshot: { maxConcurrency: 8 },
      retune: { ok: false, reason: "unchanged", current: 4 },
    });

    const result = await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, maxConcurrency: 4 });

    expect(result).toMatchObject({ ok: false, reason: "unchanged" });
    expect(amends).toHaveLength(0);
    expect(store.savedMessages).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it("port answer not_live → flat fall back to today's revision", async () => {
    const { runtime, amends, retunes, getScriptCalls } = makeRuntime({
      name: "retune-not-live",
      snapshot: { maxConcurrency: 8 },
      retune: { ok: false, reason: "not_live" },
    });

    const result = await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, maxConcurrency: 4 });

    expect(retunes).toHaveLength(1);
    expect(result).toMatchObject({ ok: true, runId: "dwfrun-next", supersededRunId: PREVIOUS });
    expect(getScriptCalls).toEqual([PREVIOUS]);
    expect(amends).toHaveLength(1);
    expect(amends[0]?.maxConcurrency).toBe(4);
  });

  it("Change the model at the same time → It is still a revision, the retuneConcurrency of the port is not touched once", async () => {
    const { runtime, amends, retunes } = makeRuntime({
      name: "retune-with-model",
      snapshot: { maxConcurrency: 8 },
      retune: { ok: true, maxConcurrency: 4, previous: 8, defaultConcurrency: 13 },
    });

    const result = await runtime.amendWorkflowRunSettings({
      runId: PREVIOUS,
      maxConcurrency: 4,
      subagentModel: "account-provider/GLM-5.3-Flash",
    });

    expect(retunes).toHaveLength(0);
    expect(result).toMatchObject({ ok: true, runId: "dwfrun-next" });
    expect(amends).toHaveLength(1);
  });

  it("The port does not have retuneConcurrency (old host) → still revised once", async () => {
    const { runtime, amends } = makeRuntime({
      name: "retune-old-host",
      snapshot: { maxConcurrency: 8 },
    });

    const result = await runtime.amendWorkflowRunSettings({ runId: PREVIOUS, maxConcurrency: 4 });

    expect(result).toMatchObject({ ok: true, runId: "dwfrun-next" });
    expect(amends).toHaveLength(1);
  });
});

describe("buildSettingsMessageText", () => {
  it("Only the changed settings are mentioned; there is one sentence for each of the two nulls; the settled predecessor is read as takes over from", () => {
    const text = buildSettingsMessageText({
      name: "triage",
      previous: "dwfrun-a",
      runId: "dwfrun-b",
      superseded: false,
      amend: {
        predecessorRunId: "dwfrun-a",
        subagentModel: { from: "account-provider/GLM-5.3" },
        maxConcurrency: { from: 4 },
      },
    });
    expect(text).toContain("its subagents are back on the session model");
    expect(text).toContain("the limit on subagents at once is back to the default");
    expect(text).toContain("which takes over from run dwfrun-a");
    expect(text).toContain("do not amend, resume or restart it");
  });

  // The absent predecessorRunId is "effective in place": the above sentence will cause the model to find a run B that does not exist.
  it("Effective in place: Only name one run, saying that it continues to run and there is no new run.", () => {
    const text = buildSettingsMessageText({
      name: "triage",
      previous: "dwfrun-a",
      runId: "dwfrun-a",
      superseded: false,
      amend: { maxConcurrency: { from: 8, to: 2 }, ceiling: 13 },
    });
    expect(text).toContain('Changed the settings of workflow run dwfrun-a ("triage") from the GUI');
    expect(text).toContain("at most 2 of its subagents run at once");
    expect(text).toContain("Run dwfrun-a keeps running under the new limit");
    expect(text).toContain("nothing was stopped and no new run was started");
    expect(text).not.toContain("dwfrun-b");
    expect(text).not.toContain("takes over from");
    expect(text).toContain("do not amend, resume or restart it");
  });
});
