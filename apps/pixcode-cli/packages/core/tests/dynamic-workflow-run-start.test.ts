// The hub directly launches the runtime method of the saved workflow (docs/dynamic-workflow/launch.md "On the agent"
// row with "Start Wheel"). It is the second caller of `port.submit` and is isomorphic to the CreateWorkflow tool path: reuse
// resolveSavedWorkflow + validateWorkflowArgs normalization, trackExternalBackgroundTask tracking, but bypassing
// Permission determination + alwaysAsk, and a controlOnly startup wheel to drop the user's real actions into the session.
//
// Two sets of invariants are nailed here:
//   1. Failure before any persistence - not_found / invalid_name / invalid_args / compile_failed /
//      session_busy has zero submits, zero messages, zero events, zero tracking for either.
//   2. Success path submit parameter + startup wheel message (source/visibility/metadata) + TurnStarted/TurnComplete
//      (controlOnly, workflowLaunch) + trackExternalBackgroundTask composite CreateWorkflow shape +
//      Session title = workflow name.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  SessionEventType,
  WORKFLOW_DRAFTS_DIR,
  createSessionId,
  type CreateSessionInput,
  type MessageInfo,
  type MessagePart,
  type MessageWithParts,
  type SavedWorkflowMeta,
  type SessionEvent,
  type SessionInfo,
  type ModelCatalogPort,
} from "@pixcode/contracts";
import { AgentRuntime, saveSavedWorkflow } from "../src/index.js";
import { createTestSessionEventStore } from "./test-event-store.js";

const OK_SCRIPT = "return 42;";
/** The script in the analyzer corpus (the same corpus and the same reading method as create-workflow-tool.test.ts). */
function fixture(name: string): string {
  return readFileSync(
    new URL(`../../dynamic-workflow/tests/graphs/${name}`, import.meta.url),
    "utf8",
  );
}
// Script with stage markers and two subagents: the display must have three levels (site/stage glossary/subagent cards).
const PHASED_SCRIPT = [
  'phase("plan");',
  'const plan = await agent("planner").ask<string>("plan it");',
  'phase("verify");',
  'await agent("checker").ask<string>(`check ${plan}`);',
  "return plan;",
].join("\n");
const BAD_SCRIPT = 'const x: number = "nope";\nreturn x;';
const MODEL_CATALOG: ModelCatalogPort = {
  listModels: () => [{ providerId: "acme", modelId: "gpt-5", reasoningLevels: [], current: true }],
};

const dirs: string[] = [];
function makeDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

// The global root defaults to os.homedir():Bundle HOME Point to the empty temporary directory to avoid scanning the real directory of the development machine. ~/.pixcode/workflows.
let originalHome: string | undefined;
let originalUserProfile: string | undefined;
beforeEach(() => {
  originalHome = process.env.HOME;
  originalUserProfile = process.env.USERPROFILE;
  const home = makeDir("dwf-launch-home-");
  process.env.HOME = home;
  process.env.USERPROFILE = home;
});
afterEach(() => {
  if (originalHome === undefined) delete process.env.HOME;
  else process.env.HOME = originalHome;
  if (originalUserProfile === undefined) delete process.env.USERPROFILE;
  else process.env.USERPROFILE = originalUserProfile;
  while (dirs.length > 0) rmSync(dirs.pop()!, { force: true, recursive: true });
});

interface RecordingStore {
  createdSessions: CreateSessionInput[];
  savedMessages: MessageInfo[];
  savedParts: MessagePart[];
}

/** Minimum recording session store: enough for ensureSessionPersisted + startup wheel message storage and assertion. */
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

interface SubmitCall {
  scriptText: string;
  cwd: string;
  name?: string;
  args?: Record<string, unknown>;
  parentSessionId?: string;
  toolCallId?: string;
  /** Two tables for mini-tracks in the sidebar; the hub direct launch and the CreateWorkflow tool path must draw the same track. */
  phaseNames?: string[];
  phaseAlongside?: number[][];
  /** The landing point of the working copy (docs/dynamic-workflow/launch.md "Script files"). */
  scriptPath?: string;
  /** Models of script names (docs/dynamic-workflow/launch.md "Models the script names"). */
  modelBindings?: Record<string, unknown>;
  /** Record on the test side: The number of session rows dropped in the store at the moment of submit (the parent session must be dropped before submit). */
  sessionsPersistedAtSubmit?: number;
}

function makeRuntime(options: {
  name: string;
  cwd: string;
  modelCatalogPort?: ModelCatalogPort;
  submit?: (request: SubmitCall) => { ok: true; runId: string } | { ok: false; reason: string };
}): {
  runtime: AgentRuntime;
  events: SessionEvent[];
  store: RecordingStore;
  submitCalls: SubmitCall[];
} {
  const submitCalls: SubmitCall[] = [];
  const store = createRecordingStore();
  const runtime = new AgentRuntime(
    createSessionId(options.name),
    { agentName: "dwf-launch-test", workingDirectory: options.cwd },
    {
      eventStore: createTestSessionEventStore(),
      sessionStore: store as never,
      modelAdapter: {} as never,
      ...(options.modelCatalogPort === undefined
        ? {}
        : { modelCatalogPort: options.modelCatalogPort }),
      dynamicWorkflowRunPort: {
        async submit(request: SubmitCall) {
          submitCalls.push({ ...request, sessionsPersistedAtSubmit: store.createdSessions.length });
          return options.submit ? options.submit(request) : { ok: true, runId: "dwfrun-launch-1" };
        },
        // The tracker will hang a waiter; it will never settle until the test is completed.
        async getTask() {
          return {
            runId: "dwfrun-launch-1",
            taskId: "dwfrun-launch-1",
            startedAt: new Date(),
            status: "running",
          };
        },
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
  return { runtime, events, store, submitCalls };
}

function seed(cwd: string, name: string, script: string, meta?: Partial<SavedWorkflowMeta>): void {
  saveSavedWorkflow({
    cwd,
    name,
    scope: "project",
    script,
    meta: { description: meta?.description ?? `${name} workflow`, ...meta },
  });
}

describe("startSavedWorkflowRun — Fails before any persistence", () => {
  it("session_busy: zero submit, zero persistence, and zero events when there is an active turn", async () => {
    const cwd = makeDir("dwf-launch-cwd-");
    seed(cwd, "reporter", OK_SCRIPT);
    const { runtime, events, store, submitCalls } = makeRuntime({ name: "busy", cwd });
    // Make busy: hasActiveOrQueuedTurnWork read activeTurn.
    (runtime as unknown as { activeTurn: unknown }).activeTurn = { pendingInputs: [] };

    const result = await runtime.startSavedWorkflowRun({ name: "reporter" });

    expect(result).toEqual({ ok: false, reason: "session_busy" });
    expect(submitCalls).toHaveLength(0);
    expect(store.createdSessions).toHaveLength(0);
    expect(store.savedMessages).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it("not_found: zero side effects without this definition", async () => {
    const cwd = makeDir("dwf-launch-cwd-");
    const { runtime, events, store, submitCalls } = makeRuntime({ name: "missing", cwd });

    const result = await runtime.startSavedWorkflowRun({ name: "ghost" });

    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ reason: "not_found" });
    expect(submitCalls).toHaveLength(0);
    expect(store.createdSessions).toHaveLength(0);
    expect(store.savedMessages).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it("invalid_name: The name of the path crossing shape is blocked by name verification", async () => {
    const cwd = makeDir("dwf-launch-cwd-");
    const { runtime, submitCalls, store } = makeRuntime({ name: "badname", cwd });

    const result = await runtime.startSavedWorkflowRun({ name: "../../etc/passwd" });

    expect(result).toMatchObject({ ok: false, reason: "invalid_name" });
    expect(submitCalls).toHaveLength(0);
    expect(store.savedMessages).toHaveLength(0);
  });

  it("invalid_args: Multi-pass undeclared parameters will be rejected, zero submit", async () => {
    const cwd = makeDir("dwf-launch-cwd-");
    seed(cwd, "reporter", OK_SCRIPT); // No args statement
    const { runtime, submitCalls, store, events } = makeRuntime({ name: "badargs", cwd });

    const result = await runtime.startSavedWorkflowRun({ name: "reporter", args: { pr: "12" } });

    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ reason: "invalid_args" });
    expect((result as { message?: string }).message).toContain("pr");
    expect(submitCalls).toHaveLength(0);
    expect(store.savedMessages).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it("compile_failed: The script that cannot be compiled is rejected, the diagnosis is entered as message, and there is zero submit", async () => {
    const cwd = makeDir("dwf-launch-cwd-");
    seed(cwd, "broken", BAD_SCRIPT);
    const { runtime, submitCalls, store, events } = makeRuntime({ name: "compilefail", cwd });

    const result = await runtime.startSavedWorkflowRun({ name: "broken" });

    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ reason: "compile_failed" });
    expect((result as { message?: string }).message).toContain("not assignable");
    expect(submitCalls).toHaveLength(0);
    expect(store.savedMessages).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  // docs/dynamic-workflow/launch.md "On the agent": The model named by the script is parsed in the same code segment as CreateWorkflow.
  // The unsolvable name is 9011, rejected as compile_failed.
  it("compile_failed: The model named by the script cannot be parsed in the local directory (9011), zero submit", async () => {
    const cwd = makeDir("dwf-launch-cwd-");
    seed(cwd, "judged", 'await agent("Reviewer", { model: "gemini-3" }).ask("x");\nreturn 1;');
    const { runtime, submitCalls, store } = makeRuntime({
      name: "modelfail",
      cwd,
      modelCatalogPort: MODEL_CATALOG,
    });

    const result = await runtime.startSavedWorkflowRun({ name: "judged" });

    expect(result).toMatchObject({ ok: false, reason: "compile_failed" });
    expect((result as { message?: string }).message).toContain('The model "gemini-3"');
    expect((result as { message?: string }).message).toContain("acme/gpt-5");
    expect(submitCalls).toHaveLength(0);
    expect(store.savedMessages).toHaveLength(0);
  });

  it("start_failed: Port absent → capability not supported (after clean compilation)", async () => {
    const cwd = makeDir("dwf-launch-cwd-");
    seed(cwd, "reporter", OK_SCRIPT);
    const store = createRecordingStore();
    const runtime = new AgentRuntime(
      createSessionId("noport"),
      { agentName: "dwf-launch-test", workingDirectory: cwd },
      {
        eventStore: createTestSessionEventStore(),
        sessionStore: store as never,
        modelAdapter: {} as never,
        // None dynamicWorkflowRunPort.
      },
    );
    const result = await runtime.startSavedWorkflowRun({ name: "reporter" });
    expect(result).toMatchObject({ ok: false, reason: "start_failed" });
    expect((result as { message?: string }).message).toContain("port unavailable");
    expect(store.savedMessages).toHaveLength(0);
  });
});

describe("startSavedWorkflowRun — success path", () => {
  it("The launch wheel metadata display diagram is complete in three layers: site, stage glossary, and subagent card (same projection as CreateWorkflow)", async () => {
    // 2026-09-14 Real machine root cause: The startup path is hand-assembled and the boundCausalityGraph actual parameter is passed but only the cause and effect graph is passed. The display has a site.
    // But there are no phases / participants, and the run details side panel only has an empty ridge line and no subagents. Zero ask for OK_SCRIPT
    // It is not obvious that this layer is missing, so here we use a script with stages and two subagents to pin down the three layers.
    const cwd = makeDir("dwf-launch-cwd-");
    seed(cwd, "phased", PHASED_SCRIPT);
    const { runtime, store } = makeRuntime({
      name: "ok-phased",
      cwd,
      submit: () => ({ ok: true, runId: "dwfrun-phased" }),
    });

    const result = await runtime.startSavedWorkflowRun({ name: "phased" });
    expect(result).toMatchObject({ ok: true, runId: "dwfrun-phased" });

    const launchMessage = store.savedMessages.find((m) => m.source === "workflow_launch");
    const display = (
      launchMessage?.metadata?.workflowLaunch as
        | {
            display?: {
              causalityGraph?: {
                steps: unknown[];
                phases?: { name?: string }[];
                participants: { lane: string; phase: string }[];
              };
            };
          }
        | undefined
    )?.display;
    const graph = display?.causalityGraph;
    expect(graph).toBeDefined();
    expect(graph!.steps).toHaveLength(2);
    expect(graph!.phases?.map((phase) => phase.name)).toEqual(["plan", "verify"]);
    expect(graph!.participants).toHaveLength(2);
    expect(new Set(graph!.participants.map((participant) => participant.lane)).size).toBe(2);
    for (const participant of graph!.participants) {
      expect(
        graph!.phases!.some((phase) => (phase as { id?: string }).id === participant.phase),
      ).toBe(true);
    }
  });

  // Two tables of sidebar mini-tracks (docs/dynamic-workflow/presentation.md "The sidebar run line"):
  // The hub directly starts and the CreateWorkflow tool path reads the same projection, the same pair of functions, and the same script draws the same track.
  it("submit brings the declaration stage table and the \"running at the same time\" table", async () => {
    const cwd = makeDir("dwf-launch-cwd-");
    seed(cwd, "parallel", fixture("strand-fanout-two-phases-join.ts"));
    const { runtime, submitCalls } = makeRuntime({
      name: "ok-alongside",
      cwd,
      submit: () => ({ ok: true, runId: "dwfrun-alongside" }),
    });

    const result = await runtime.startSavedWorkflowRun({ name: "parallel" });

    expect(result.ok).toBe(true);
    expect(submitCalls).toHaveLength(1);
    expect(submitCalls[0]!.phaseNames).toEqual(["A", "B", "C"]);
    expect(submitCalls[0]!.phaseAlongside).toEqual([[], [0], []]);
  });

  // docs/dynamic-workflow/launch.md "Script files": central launch directly and the saved source of CreateWorkflow
  // It's the same thing, so the working copy is written according to the same rules - byte by byte, and the saved definition itself doesn't touch a word.
  it("Submit brings the drop point of the working copy, and the copy is equal to the saved file byte by byte.", async () => {
    const cwd = makeDir("dwf-launch-cwd-");
    seed(cwd, "reporter", OK_SCRIPT, { description: "Write a daily report" });
    const { runtime, submitCalls } = makeRuntime({
      name: "ok-scriptpath",
      cwd,
      submit: () => ({ ok: true, runId: "dwfrun-scriptpath" }),
    });

    const result = await runtime.startSavedWorkflowRun({ name: "reporter" });

    expect(result.ok).toBe(true);
    const draft = join(cwd, WORKFLOW_DRAFTS_DIR, "reporter.dwf.ts");
    expect(submitCalls[0]!.scriptPath).toBe(draft);
    expect(readFileSync(draft, "utf8")).toBe(
      readFileSync(join(cwd, ".pixcode/workflows/reporter.dwf.ts"), "utf8"),
    );
  });

  it("submit The model named by the script has been parsed into a structured selection", async () => {
    const cwd = makeDir("dwf-launch-cwd-");
    seed(cwd, "judged", 'await agent("Reviewer", { model: "GPT-5" }).ask("x");\nreturn 1;');
    const { runtime, submitCalls } = makeRuntime({
      name: "ok-models",
      cwd,
      modelCatalogPort: MODEL_CATALOG,
      submit: () => ({ ok: true, runId: "dwfrun-models" }),
    });

    expect((await runtime.startSavedWorkflowRun({ name: "judged" })).ok).toBe(true);
    expect(submitCalls[0]!.modelBindings).toEqual({
      "GPT-5": { providerId: "acme", modelId: "gpt-5" },
    });
  });

  it("submit parameter + start round message + turn boundary + tracking + session title (no actual parameters)", async () => {
    const cwd = makeDir("dwf-launch-cwd-");
    seed(cwd, "reporter", OK_SCRIPT, { description: "Write a daily report" });
    const { runtime, events, store, submitCalls } = makeRuntime({
      name: "ok-noargs",
      cwd,
      submit: () => ({ ok: true, runId: "dwfrun-ok" }),
    });

    const result = await runtime.startSavedWorkflowRun({ name: "reporter" });

    const toolCallId = (result as { toolCallId: string }).toolCallId;
    expect(result).toMatchObject({ ok: true, runId: "dwfrun-ok" });
    expect(toolCallId).toMatch(/^launch-/);
    // The protocol layer accordingly lets the session leave the draft (the sidebar is visible only after entering session/list and sessions-index).
    expect(runtime.isSessionPersisted()).toBe(true);

    // submit: script verbatim, name = resolved name, parentSessionId = session, toolCallId = launch- prefix; no args key.
    expect(submitCalls).toHaveLength(1);
    expect(submitCalls[0]).toMatchObject({
      scriptText: OK_SCRIPT,
      cwd,
      name: "reporter",
      parentSessionId: "sess_ok-noargs",
      toolCallId,
    });
    expect(submitCalls[0]!.args).toBeUndefined();
    // The parent session line must be dropped before submit (actor's session_task_link.parent_session_id vs. session(id)
    // There are foreign keys; on 2026-09-03, the root cause of the settlement was DriverError "Failed to create actor session" when the real machine was first started).
    expect(submitCalls[0]!.sessionsPersistedAtSubmit).toBe(1);
    expect(store.createdSessions[0]).toMatchObject({ id: "sess_ok-noargs" });

    // Launch wheel messages: role=user, synthetic, source/visibility, real_user semantics, workflowLaunch metadata.
    const launchMessage = store.savedMessages.find((m) => m.source === "workflow_launch");
    expect(launchMessage).toBeDefined();
    expect(launchMessage).toMatchObject({
      role: "user",
      synthetic: true,
      source: "workflow_launch",
      visibility: "user-visible",
    });
    expect(launchMessage?.semantics).toMatchObject({
      origin: "real_user",
      kind: "user_prompt",
      source: "workflow_launch",
      transcriptVisibility: "visible",
    });
    expect(launchMessage?.metadata?.workflowLaunch).toMatchObject({
      runId: "dwfrun-ok",
      toolCallId,
      name: "reporter",
      scope: "project",
      description: "Write a daily report",
    });
    // Pictures and scripts follow the startup wheel (press toolCallId on the side panel to find the startup line to get pictures/scripts, and there is no tool line for direct startup).
    // OK_SCRIPT is a minimal script with zero ask: the image can be empty, but the display body (same constructor) and the script original text must be there.
    const launchMeta = launchMessage?.metadata?.workflowLaunch as
      | { display?: { kind?: string; ok?: boolean; diagnostics?: unknown[] }; script?: string }
      | undefined;
    expect(launchMeta?.display).toMatchObject({
      kind: "create_workflow",
      ok: true,
      diagnostics: [],
    });
    expect(launchMeta?.script).toBe(OK_SCRIPT);

    // Message text = standard English sentence (old client is downgraded and presented), to discourage repeated startups.
    const part = store.savedParts.find(
      (p) => p.messageID === launchMessage?.id && p.type === "text",
    );
    expect((part as { text?: string } | undefined)?.text).toContain(
      'Started the saved workflow "reporter" (project)',
    );
    expect((part as { text?: string } | undefined)?.text).toContain("do not start it again");
    expect((part as { text?: string } | undefined)?.text).not.toContain("Arguments:");

    // TurnStarted: controlOnly + inputSource + workflowLaunch.
    const turnStarted = events.find((e) => e.type === SessionEventType.TurnStarted);
    expect(turnStarted?.payload).toMatchObject({
      executionKind: "controlOnly",
      inputSource: "workflow_launch",
      workflowLaunch: { runId: "dwfrun-ok", name: "reporter", scope: "project" },
    });
    expect(events.some((e) => e.type === SessionEventType.TurnComplete)).toBe(true);

    // Trace: Synthesize CreateWorkflow descriptor → BackgroundTaskStarted(workflow panel, cancelable, subject=name).
    const started = events.find((e) => e.type === SessionEventType.BackgroundTaskStarted);
    expect(started?.payload).toMatchObject({
      cancellable: true,
      description: "reporter",
      status: "running",
      taskId: "dwfrun-ok",
      taskKind: "workflow",
      toolCallId,
      toolName: "CreateWorkflow",
    });
    expect(runtime.hasRunningBackgroundTasks()).toBe(true);

    // Session title = workflow name (first_input).
    expect(store.createdSessions[0]?.title).toBe("reporter");
    expect(store.createdSessions[0]?.titleSource).toBe("first_input");
  });

  it("There are actual parameters: submit.args + metadata args + message body with JSON block attached", async () => {
    const cwd = makeDir("dwf-launch-cwd-");
    seed(cwd, "review", OK_SCRIPT, {
      description: "Review a PR",
      args: { pr: { type: "string", required: true }, deep: { type: "boolean", default: false } },
    });
    const { runtime, events, store, submitCalls } = makeRuntime({
      name: "ok-args",
      cwd,
      submit: () => ({ ok: true, runId: "dwfrun-args" }),
    });

    const result = await runtime.startSavedWorkflowRun({ name: "review", args: { pr: "42" } });

    expect(result.ok).toBe(true);
    // validateWorkflowArgs backfills the default value deep=false.
    expect(submitCalls[0]!.args).toEqual({ pr: "42", deep: false });

    const launchMessage = store.savedMessages.find((m) => m.source === "workflow_launch");
    expect(launchMessage?.metadata?.workflowLaunch).toMatchObject({
      args: { pr: "42", deep: false },
    });
    const part = store.savedParts.find(
      (p) => p.messageID === launchMessage?.id && p.type === "text",
    );
    expect((part as { text?: string } | undefined)?.text).toContain("Arguments:");
    expect((part as { text?: string } | undefined)?.text).toContain('"pr": "42"');

    const turnStarted = events.find((e) => e.type === SessionEventType.TurnStarted);
    const startedPayload = turnStarted?.payload as
      | { workflowLaunch?: { args?: unknown } }
      | undefined;
    expect(startedPayload?.workflowLaunch?.args).toEqual({
      pr: "42",
      deep: false,
    });
  });
});
