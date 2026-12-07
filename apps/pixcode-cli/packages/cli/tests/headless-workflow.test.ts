import assert from "node:assert/strict";
import test from "node:test";
import {
  SessionEventType,
  type DynamicWorkflowRunProgressPayload,
  type SessionEvent,
} from "@pixcode/contracts";
import type { RunContext } from "@pixcode/shared-types";
import { pixcodeSessionEventTypeSchema } from "@pixcode/shared";
import { run } from "../src/run.js";
import type { RunDependencies } from "../src/run.js";
import {
  WORKFLOW_RUN_PROGRESS_STREAM_TYPE,
  createHeadlessPermissionBroker,
  createWorkflowProgressReporter,
  isDynamicWorkflowRunProgressEvent,
  mapWorkflowRunProgressStreamLine,
  waitForHeadlessSettle,
} from "../src/headless-workflow.js";

const progressEvent = (
  payload: Partial<DynamicWorkflowRunProgressPayload> & { eventType: string },
  envelope: Partial<SessionEvent> = {},
): SessionEvent =>
  ({
    id: "evt-dwf-1",
    sessionId: "session-test",
    traceId: "trace-test",
    type: SessionEventType.DynamicWorkflowRunProgress,
    timestamp: new Date(1_700_000_000_000),
    sequenceNumber: 7,
    payload: {
      runId: "dwfrun-abc",
      sequence: 3,
      payload: {},
      ...payload,
    },
    ...envelope,
  }) as SessionEvent;

const permissionRequest = (toolName: string) =>
  ({
    requestId: "perm_1",
    sessionId: "session-test",
    traceId: "trace-test",
    toolCallId: "call-1",
    toolName,
    input: {},
    mode: "build",
    ruleId: "tool.alwaysAsk",
    reason: `Tool ${toolName} always requires explicit approval`,
    riskLevel: "low",
    requestedAt: new Date(),
  }) as never;

// —————————————————————————————————————————————————————————————
// Approval bypass (headless broker)
// —————————————————————————————————————————————————————————————

test("headless broker allows CreateWorkflow", async () => {
  const broker = createHeadlessPermissionBroker();
  const result = await broker.requestPermission(permissionRequest("CreateWorkflow"));
  assert.equal(result.decision, "allow");
});

test("headless broker leaves every other tool at today's deny semantics", async () => {
  // Return nail: The bypass must be a hole as per the tool name, not a switch. Copywriting is also nailed – it comes from core
  // Deny broker, the bypass only delegates and does not rewrite, so the assertion here also proves "there is no second copy".
  const broker = createHeadlessPermissionBroker();
  for (const toolName of ["Bash", "Write", "Edit", "Agent", "Workflow"]) {
    const result = await broker.requestPermission(permissionRequest(toolName));
    assert.equal(result.decision, "deny", `${toolName} must stay denied`);
    assert.equal(
      result.reason,
      `PixCode requested permissions to use ${toolName}, but you haven't granted it yet.`,
    );
  }
});

// —————————————————————————————————————————————————————————————
// stream-json stereotype line
// —————————————————————————————————————————————————————————————

test("dwf progress events are recognised, other session events are not", () => {
  assert.equal(
    isDynamicWorkflowRunProgressEvent(progressEvent({ eventType: "run-started" })),
    true,
  );
  assert.equal(
    isDynamicWorkflowRunProgressEvent(
      progressEvent({ eventType: "run-started" }, { type: SessionEventType.AssistantMessage }),
    ),
    false,
  );
});

test("the CLI-private stream type stays out of the v3 protocol enum", () => {
  // Tripwire: The stereotype line's type is intentionally not a member of pixcodeSessionEventTypeSchema. That enum is a closed set
  // And fed to the discriminated union of pixcodeSessionEventSchema, the bonus is equal to letting v3 app-server in
  // Declare an event on the type surface that it will never emit (the protocol path is already in mapSessionEventForProtocol
  // peeled off the event). Whoever moves the mapping into the protocol enumeration, this one will be red first.
  assert.equal(
    pixcodeSessionEventTypeSchema.options.includes(WORKFLOW_RUN_PROGRESS_STREAM_TYPE as never),
    false,
  );
});

test("the typed stream-json line carries its own type and the bounded payload verbatim", () => {
  const event = progressEvent({
    eventType: "node-settled",
    runId: "dwfrun-abc",
    sequence: 12,
    toolCallId: "call-42",
    payload: { instance: { siteId: "ask#1", ordinal: 2 }, outcome: "ok" },
    truncated: true,
  });

  const line = mapWorkflowRunProgressStreamLine(event);

  // Stereotype: independent type, not catch-all session.updated.
  assert.equal(line.type, WORKFLOW_RUN_PROGRESS_STREAM_TYPE);
  assert.notEqual(line.type as string, "session.updated");
  // The envelope is aligned with mapSessionEvent (same as String()/getTime() normalization).
  assert.equal(line.eventId, "evt-dwf-1");
  assert.equal(line.sessionId, "session-test");
  assert.equal(line.traceId, "trace-test");
  assert.equal(line.seq, 7);
  assert.equal(line.timestamp, 1_700_000_000_000);
  // The dwf event is a turn, and there is no turnId key in the envelope (not an undefined value).
  assert.equal("turnId" in line, false);
  // The payload is as is: the field name is not reshaped, and the reader interprets it according to eventType.
  assert.deepEqual(line.payload, {
    runId: "dwfrun-abc",
    sequence: 12,
    toolCallId: "call-42",
    eventType: "node-settled",
    payload: { instance: { siteId: "ask#1", ordinal: 2 }, outcome: "ok" },
    truncated: true,
  });
  // A line of NDJSON must be parsable independently.
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(line)));
});

// —————————————————————————————————————————————————————————————
// stderr progress in text mode
// —————————————————————————————————————————————————————————————

const collectProgress = (
  events: readonly SessionEvent[],
  options: { throttleMs?: number; clock?: number[] } = {},
): string[] => {
  const lines: string[] = [];
  const clock = options.clock ? [...options.clock] : undefined;
  let fallbackNow = 0;
  const reporter = createWorkflowProgressReporter({
    now: () => (clock ? (clock.shift() ?? 0) : fallbackNow++),
    ...(options.throttleMs === undefined ? {} : { throttleMs: options.throttleMs }),
    write: (line) => lines.push(line),
  });
  for (const event of events) reporter(event);
  return lines;
};

test("run lifecycle and log lines are never throttled away", () => {
  const lines = collectProgress(
    [
      progressEvent({ eventType: "run-started" }),
      progressEvent({ eventType: "log", payload: { message: "compiled" } }),
      progressEvent({ eventType: "log", payload: { message: "asking reviewer" } }),
      progressEvent({ eventType: "run-settled", payload: { status: "completed" } }),
    ],
    // The clock doesn't move: any time-based throttling will eat up the last three here - which is exactly the regression this use case is trying to prevent.
    { clock: [0, 0, 0, 0] },
  );
  assert.deepEqual(lines, [
    "workflow dwfrun-abc: started\n",
    "workflow dwfrun-abc: log: compiled\n",
    "workflow dwfrun-abc: log: asking reviewer\n",
    "workflow dwfrun-abc: completed\n",
  ]);
});

test("a failed settle carries the error message", () => {
  const lines = collectProgress([
    progressEvent({
      eventType: "run-settled",
      payload: { status: "errored", error: { code: "DriverError", message: "boom" } },
    }),
  ]);
  assert.deepEqual(lines, ["workflow dwfrun-abc: errored: boom\n"]);
});

test("a stopped settle prints the stop reason next to the status", () => {
  const lines = collectProgress([
    progressEvent({
      eventType: "run-settled",
      payload: {
        status: "stopped",
        stopReason: "provider",
        error: { code: "ProviderStop", message: "sign-in expired" },
      },
    }),
  ]);
  assert.deepEqual(lines, ["workflow dwfrun-abc: stopped/provider: sign-in expired\n"]);
});

test("node phase transitions are throttled but the first one gets through", () => {
  const nodeEvent = (eventType: string, ordinal: number) =>
    progressEvent({
      eventType,
      payload: {
        instance: { siteId: "ask#1", ordinal },
        ...(eventType === "node-settled" ? { outcome: "ok" } : {}),
      },
    });
  // Throttling treats **all** node phases equally, `node-settled` will also be eaten - deliberately so: run's
  // The endpoint is guaranteed by run-settled (the use case above). Node-level completion is not a must-have, otherwise a
  // A 100-node run will refresh the screen in text mode.
  const lines = collectProgress(
    [
      nodeEvent("node-queued", 1),
      nodeEvent("node-dispatched", 1),
      nodeEvent("node-settled", 1),
      nodeEvent("node-queued", 2),
    ],
    { clock: [0, 100, 200, 1_000], throttleMs: 400 },
  );
  assert.deepEqual(lines, [
    "workflow dwfrun-abc: queued ask#1@1\n",
    "workflow dwfrun-abc: queued ask#1@2\n",
  ]);
});

test("counting-only and non-transition events produce no progress line", () => {
  const lines = collectProgress([
    progressEvent({ eventType: "usage-updated", payload: { spentTokens: 12 } }),
    progressEvent({
      eventType: "actor-created",
      payload: { actor: { siteId: "actor#1", ordinal: 1 } },
    }),
    progressEvent({ eventType: "compaction", payload: {} }),
    progressEvent({ eventType: "log", payload: {} }),
    progressEvent({ eventType: "run-started" }, { type: SessionEventType.AssistantMessage }),
  ]);
  assert.deepEqual(lines, []);
});

// —————————————————————————————————————————————————————————————
// End-to-end wiring via run() (headless prompt path)
// —————————————————————————————————————————————————————————————

type CapturedWriteStream = NodeJS.WriteStream & { output: () => string };

const createWriteStream = (): CapturedWriteStream => {
  let output = "";
  return {
    output: () => output,
    write: (
      chunk: string | Uint8Array,
      encodingOrCallback?: BufferEncoding | ((err?: Error | null) => void),
      callback?: (err?: Error | null) => void,
    ): boolean => {
      output += typeof chunk === "string" ? chunk : chunk.toString();
      (typeof encodingOrCallback === "function" ? encodingOrCallback : callback)?.();
      return true;
    },
  } as CapturedWriteStream;
};

const createContext = (
  argv: string[],
): RunContext & { stderr: CapturedWriteStream; stdout: CapturedWriteStream } => ({
  argv,
  stderr: createWriteStream(),
  stdin: { isTTY: false } as NodeJS.ReadStream,
  stdout: createWriteStream(),
});

const turnEvents: readonly SessionEvent[] = [
  progressEvent({ eventType: "run-started" }, { id: "evt-1" }),
  progressEvent(
    {
      eventType: "node-settled",
      payload: { instance: { siteId: "ask#1", ordinal: 1 }, outcome: "ok" },
    },
    { id: "evt-2", sequenceNumber: 8 },
  ),
  {
    ...progressEvent({ eventType: "run-started" }),
    id: "evt-3",
    type: SessionEventType.TurnComplete,
    payload: {},
  } as SessionEvent,
];

const createRunDeps = (): RunDependencies & { appOptions: () => unknown } => {
  let appOptions: unknown;
  return {
    appOptions: () => appOptions,
    createPixCodeApp: (options?: unknown) => {
      appOptions = options;
      return {
        getModel: () => "openai/gpt-test",
        getThoughtLevel: () => "medium",
        sessionId: "session-test",
        traceId: "trace-test",
        runtime: {} as never,
        submitPrompt: async (
          _prompt: unknown,
          submitOptions?: { onEvent?: (event: unknown) => void | Promise<void> },
        ) => {
          for (const event of turnEvents) submitOptions?.onEvent?.(event);
          return {
            events: turnEvents,
            projection: {
              contextUsed: 12,
              contextWindow: 1000,
              status: "idle",
              totalTokenCount: 12,
              turnCount: 1,
            } as never,
            response: "the answer",
            traceId: "trace-test" as never,
            turnId: "turn-test" as never,
          };
        },
      } as never;
    },
    loadDotenv: () => ({ keys: [], loaded: false }),
    // The prompt command now starts the process Provider Registry runtime before it
    // creates the app; without this stand-in `run` exits 1 before the broker is built.
    startProcessProviderRegistryRuntime: async () =>
      ({
        dispose: () => {},
        runtime: { registryService: {} },
      }) as never,
    mapSessionEvent: ((event: { id: string; type: string }) => ({
      eventId: event.id,
      type: event.type,
    })) as never,
  } as RunDependencies & { appOptions: () => unknown };
};

test("headless app creation installs the CreateWorkflow-only broker", async () => {
  const ctx = createContext(["--workflow-mode", "alwaysOn", "--prompt", "hi"]);
  const deps = createRunDeps();
  assert.equal(await run(ctx, deps), 0);

  const broker = (deps.appOptions() as { permissionBroker?: { requestPermission: unknown } })
    .permissionBroker;
  const allowed = await (
    broker as { requestPermission: (r: unknown) => Promise<{ decision: string }> }
  ).requestPermission(permissionRequest("CreateWorkflow"));
  assert.equal(allowed.decision, "allow");
  const denied = await (
    broker as { requestPermission: (r: unknown) => Promise<{ decision: string }> }
  ).requestPermission(permissionRequest("Bash"));
  assert.equal(denied.decision, "deny");
});

test("stream-json emits the typed workflow line and still terminates with the result line", async () => {
  const ctx = createContext([
    "--workflow-mode",
    "alwaysOn",
    "--output-format",
    "stream-json",
    "--prompt",
    "hi",
  ]);
  assert.equal(await run(ctx, createRunDeps()), 0);

  const lines = ctx.stdout
    .output()
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as { type: string; payload?: { eventType?: string } });

  const workflowLines = lines.filter((line) => line.type === WORKFLOW_RUN_PROGRESS_STREAM_TYPE);
  assert.equal(workflowLines.length, 2);
  assert.deepEqual(
    workflowLines.map((line) => line.payload?.eventType),
    ["run-started", "node-settled"],
  );
  // Return nail: These two items were leaked into catch-all session.updated today.
  assert.equal(
    lines.some((line) => line.type === "session.updated"),
    false,
  );
  // Non-dwf events still go through mapSessionEvent, and the result line is still the terminator of the stream.
  assert.equal(lines.at(-2)?.type, "turn_complete");
  assert.equal(lines.at(-1)?.type, "result");
});

test("text mode prints workflow progress to stderr and keeps stdout to the answer", async () => {
  const ctx = createContext(["--workflow-mode", "alwaysOn", "--prompt", "hi"]);
  assert.equal(await run(ctx, createRunDeps()), 0);

  assert.equal(ctx.stdout.output(), "the answer\n");
  const stderr = ctx.stderr.output();
  assert.match(stderr, /^workflow dwfrun-abc: started$/m);
  assert.match(stderr, /^workflow dwfrun-abc: settled ask#1@1 \(ok\)$/m);
});

test("json mode stays exactly one object: no progress, no stderr noise", async () => {
  const ctx = createContext([
    "--workflow-mode",
    "alwaysOn",
    "--output-format",
    "json",
    "--prompt",
    "hi",
  ]);
  assert.equal(await run(ctx, createRunDeps()), 0);

  assert.doesNotThrow(() => JSON.parse(ctx.stdout.output()));
  assert.equal(ctx.stderr.output().includes("workflow dwfrun-abc"), false);
});

test("stream-json does not duplicate progress onto stderr", async () => {
  const ctx = createContext([
    "--workflow-mode",
    "alwaysOn",
    "--output-format",
    "stream-json",
    "--prompt",
    "hi",
  ]);
  assert.equal(await run(ctx, createRunDeps()), 0);
  assert.equal(ctx.stderr.output().includes("workflow dwfrun-abc"), false);
});

test("headless /update is handled locally without building an app", async () => {
  const ctx = createContext(["--prompt", "/update check"]);
  const deps = createRunDeps();
  let receivedArgs: string | undefined;
  deps.updateCli = async (args) => {
    receivedArgs = args;
    return "PixCode CLI 1.0.1 is up to date.";
  };
  assert.equal(await run(ctx, deps), 0);
  assert.equal(receivedArgs, "check");
  assert.match(ctx.stdout.output(), /is up to date/u);
  // A local update response must not start a model turn.
  assert.equal(deps.appOptions(), undefined);
});

// —————————————————————————————————————————————————————————————
// Waiting for settlement (on the fly run + notification driven round)
// —————————————————————————————————————————————————————————————

const abortedSignal = (): AbortSignal => {
  const controller = new AbortController();
  controller.abort();
  return controller.signal;
};

test("the wait returns immediately when the runtime reports no work", async () => {
  let polls = 0;
  await waitForHeadlessSettle({
    runtime: {
      hasActiveOrQueuedTurnWork: () => {
        polls += 1;
        return false;
      },
      hasRunningBackgroundTasks: () => false,
    },
    signal: new AbortController().signal,
    sleep: async () => assert.fail("must not sleep when there is nothing to wait for"),
  });
  assert.equal(polls, 1);
});

test("the wait polls until both busy facts clear", async () => {
  // The predicate is "or": the background task is cleared first, but the notification round is still in the queue, and the waiting must continue.
  // The two counters are independent of each other because the predicate is short-circuited - the background task does no work at all when it is true.
  let backgroundCalls = 0;
  let turnWorkCalls = 0;
  let sleeps = 0;
  await waitForHeadlessSettle({
    runtime: {
      hasActiveOrQueuedTurnWork: () => {
        turnWorkCalls += 1;
        return turnWorkCalls <= 1;
      },
      hasRunningBackgroundTasks: () => {
        backgroundCalls += 1;
        return backgroundCalls <= 2;
      },
    },
    signal: new AbortController().signal,
    sleep: async () => {
      sleeps += 1;
    },
  });
  // 2 rounds of waiting for the background + 1 round of waiting for the notification round, and exiting after both are cleared in the 4th round.
  assert.equal(sleeps, 3);
  assert.equal(backgroundCalls, 4);
});

test("an already-aborted signal never enters the wait: Ctrl-C is not swallowed", async () => {
  await waitForHeadlessSettle({
    runtime: {
      hasActiveOrQueuedTurnWork: () => true,
      hasRunningBackgroundTasks: () => true,
    },
    signal: abortedSignal(),
    sleep: async () => assert.fail("an aborted wait must not sleep"),
  });
});

test("aborting mid-wait breaks the loop even while the runtime stays busy", async () => {
  const controller = new AbortController();
  let sleeps = 0;
  await waitForHeadlessSettle({
    runtime: {
      hasActiveOrQueuedTurnWork: () => true,
      hasRunningBackgroundTasks: () => true,
    },
    signal: controller.signal,
    sleep: async () => {
      sleeps += 1;
      if (sleeps === 2) controller.abort();
    },
  });
  assert.equal(sleeps, 2);
});

/**
 * An app stand-in that "starts dwf run, resolves, and then drives a round with notifications."
 *
 * Key point: `submitPrompt` fans the event to the resident subscription sink and `options.onEvent` at the same time - true
 * This is the behavior of the runtime when both are installed. So "exactly once" is provable under this assembly:
 * If both prompt-command and prompt-command are installed, two lines will appear for each event.
 */
const createWaitingRunDeps = (
  script: {
    busyPolls: number;
    /** The response text of the first round, which defaults to the text of the workflow avatar. */
    firstResponse?: string;
    notificationTurns?: readonly { turnId: string; response: string }[];
    /** The first round of events, with dwf activity by default. */
    turnEvents?: readonly SessionEvent[];
  } = {
    busyPolls: 2,
  },
): RunDependencies & { pollCount: () => number } => {
  let remainingBusyPolls = script.busyPolls;
  let polls = 0;
  const sinks: ((event: SessionEvent) => void)[] = [];
  const firstTurnEvents = script.turnEvents ?? turnEvents;
  return {
    pollCount: () => polls,
    createPixCodeApp: () =>
      ({
        getModel: () => "openai/gpt-test",
        getThoughtLevel: () => "medium",
        sessionId: "session-test",
        traceId: "trace-test",
        runtime: {
          subscribeEvents: (sink: { onSessionEvent: (event: SessionEvent) => void }) => {
            sinks.push(sink.onSessionEvent);
            return () => {
              const at = sinks.indexOf(sink.onSessionEvent);
              if (at >= 0) sinks.splice(at, 1);
            };
          },
          hasRunningBackgroundTasks: () => {
            polls += 1;
            return remainingBusyPolls-- > 0;
          },
          hasActiveOrQueuedTurnWork: () => false,
        } as never,
        submitPrompt: async (
          _prompt: unknown,
          submitOptions?: { onEvent?: (event: SessionEvent) => void | Promise<void> },
        ) => {
          const emit = (event: SessionEvent) => {
            for (const sink of [...sinks]) sink(event);
            void submitOptions?.onEvent?.(event);
          };
          for (const event of firstTurnEvents) emit(event);
          // The notification-driven round arrives during the waiting period: this 0ms timer must be triggered before sleep(100).
          setTimeout(() => {
            for (const turn of script.notificationTurns ?? []) {
              emit({
                ...progressEvent({ eventType: "run-settled" }),
                id: `evt-${turn.turnId}`,
                turnId: turn.turnId as never,
                type: SessionEventType.TurnComplete,
                payload: { response: turn.response },
              } as SessionEvent);
            }
          }, 0);
          return {
            events: firstTurnEvents,
            projection: {
              contextUsed: 12,
              contextWindow: 1000,
              status: "idle",
              totalTokenCount: 12,
              turnCount: 1,
            } as never,
            response: script.firstResponse ?? "starting the workflow",
            traceId: "trace-test" as never,
            turnId: "turn-test" as never,
          };
        },
      }) as never,
    loadDotenv: () => ({ keys: [], loaded: false }),
    startProcessProviderRegistryRuntime: async () =>
      ({
        dispose: () => {},
        runtime: { registryService: {} },
      }) as never,
    mapSessionEvent: ((event: { id: string; type: string }) => ({
      eventId: event.id,
      type: event.type,
    })) as never,
  } as RunDependencies & { pollCount: () => number };
};

test("text mode waits for settle and prints every turn, ending with the post-settle answer", async () => {
  const ctx = createContext(["--workflow-mode", "alwaysOn", "--prompt", "run my workflow"]);
  const deps = createWaitingRunDeps({
    busyPolls: 2,
    notificationTurns: [{ turnId: "turn-notify", response: "the workflow produced 42" }],
  });
  assert.equal(await run(ctx, deps), 0);

  // The wait actually happened (the predicate was polled more than once).
  assert.ok(deps.pollCount() >= 3, `expected repeated polling, got ${deps.pollCount()}`);
  // The two rounds are in order of arrival, and the last paragraph is the summary after settlement.
  assert.equal(ctx.stdout.output(), "starting the workflow\n\nthe workflow produced 42\n");
});

test("json mode reports the last turn as response and every turn in turnResponses", async () => {
  const ctx = createContext([
    "--workflow-mode",
    "alwaysOn",
    "--output-format",
    "json",
    "--prompt",
    "run my workflow",
  ]);
  const deps = createWaitingRunDeps({
    busyPolls: 1,
    notificationTurns: [{ turnId: "turn-notify", response: "the workflow produced 42" }],
  });
  assert.equal(await run(ctx, deps), 0);

  const parsed = JSON.parse(ctx.stdout.output()) as {
    response: string;
    turnResponses?: string[];
  };
  assert.equal(parsed.response, "the workflow produced 42");
  assert.deepEqual(parsed.turnResponses, ["starting the workflow", "the workflow produced 42"]);
});

test("a late turn_complete for the first turn is not counted twice", async () => {
  // The text of the first pass comes from the return value of submitPrompt. If its turn_complete arrives during the waiting period,
  // Must be blocked by turnId - otherwise the response will return the text of the first turn.
  const ctx = createContext([
    "--workflow-mode",
    "alwaysOn",
    "--output-format",
    "json",
    "--prompt",
    "run my workflow",
  ]);
  const deps = createWaitingRunDeps({
    busyPolls: 1,
    notificationTurns: [
      { turnId: "turn-notify", response: "the workflow produced 42" },
      { turnId: "turn-test", response: "starting the workflow" },
    ],
  });
  assert.equal(await run(ctx, deps), 0);

  const parsed = JSON.parse(ctx.stdout.output()) as { response: string; turnResponses?: string[] };
  assert.equal(parsed.response, "the workflow produced 42");
  assert.deepEqual(parsed.turnResponses, ["starting the workflow", "the workflow produced 42"]);
});

test("every event reaches stdout exactly once even though both sinks are offered", async () => {
  // This nail is a duplicate line: the substitute fans each event to the resident sink and options.onEvent at the same time.
  // prompt-command must choose one of the two - if both are installed, each event will be two lines.
  const ctx = createContext([
    "--workflow-mode",
    "alwaysOn",
    "--output-format",
    "stream-json",
    "--prompt",
    "run my workflow",
  ]);
  const deps = createWaitingRunDeps({
    busyPolls: 1,
    notificationTurns: [{ turnId: "turn-notify", response: "the workflow produced 42" }],
  });
  assert.equal(await run(ctx, deps), 0);

  const lines = ctx.stdout
    .output()
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as { type: string; eventId?: string });

  const eventIds = lines.filter((line) => line.eventId !== undefined).map((line) => line.eventId);
  assert.deepEqual(
    eventIds.length,
    new Set(eventIds).size,
    `duplicate NDJSON lines for the same event: ${eventIds.join(", ")}`,
  );
  // Events that notify the turn are also in the stream (resident subscriptions span turns), and the result line is still the only terminator.
  assert.equal(
    lines.some((line) => line.eventId === "evt-turn-notify"),
    true,
  );
  assert.equal(lines.filter((line) => line.type === "result").length, 1);
  assert.equal(lines.at(-1)?.type, "result");
});

test("a resolvable custom command waits for settle instead of early-returning", async () => {
  // Bug regression: The custom command was parsed as type === "unknown". In the past, it resulted in early exit to command-center.
  // Exit the process at the end of the first round and orphan the flying run into stopped (interrupted). Now it can be parsed into reality
  // The custom command takes the normal prompt path, so both waiting and "last turn" semantics take effect; what is submitted to the app is
  // Original text (expansion is handled by facade). The example command is a project custom command (`/workflow` is a built-in reserved name, see the next item).
  const ctx = createContext([
    "--workflow-mode",
    "alwaysOn",
    "--prompt",
    "/launch-plan build me a plan",
  ]);
  const deps = createWaitingRunDeps({
    busyPolls: 2,
    notificationTurns: [{ turnId: "turn-notify", response: "the workflow produced 42" }],
  });
  const loadedNames: string[] = [];
  const exitCode = await run(ctx, {
    ...deps,
    isReservedSlashCommandName: () => false,
    loadCustomCommand: async (options) => {
      loadedNames.push(options.name);
      return {
        content: "Run the dynamic workflow: $ARGUMENTS.",
        metadata: {
          description: "Start a dynamic workflow",
          name: "launch-plan",
          path: "/workspace/.pixcode/commands/launch-plan.md",
          scope: "project",
          source: "pixcode",
        },
      } as never;
    },
  });

  assert.equal(exitCode, 0);
  assert.deepEqual(loadedNames, ["launch-plan"]);
  assert.ok(deps.pollCount() >= 3, `expected repeated polling, got ${deps.pollCount()}`);
  assert.equal(ctx.stdout.output(), "starting the workflow\n\nthe workflow produced 42\n");
});

test("the builtin /workflow command rides the plain prompt path without a custom command lookup", async () => {
  // `/workflow` is now the CLI built-in prompt command (bootstrap/src/builtin-workflow-command.ts):
  // Parsed into known and not expert/goal, it goes directly to the normal prompt path and no longer detects custom commands; the original text is handed over to
  // facade expands. dwf settlement wait with "last turn" semantics consistent with custom commands. Standalone CLI disabled by default
  // (launch.md "The standalone CLI: `--workflow-mode`"), so it is explicitly enabled here.
  const ctx = createContext([
    "--prompt",
    "/workflow build me a plan",
    "--workflow-mode",
    "alwaysOn",
  ]);
  const deps = createWaitingRunDeps({
    busyPolls: 2,
    notificationTurns: [{ turnId: "turn-notify", response: "the workflow produced 42" }],
  });
  const loadedNames: string[] = [];
  const exitCode = await run(ctx, {
    ...deps,
    loadCustomCommand: async (options) => {
      loadedNames.push(options.name);
      throw new Error(`Custom command not found: ${options.name}`);
    },
  });

  assert.equal(exitCode, 0);
  assert.deepEqual(loadedNames, []);
  assert.ok(deps.pollCount() >= 3, `expected repeated polling, got ${deps.pollCount()}`);
  assert.equal(ctx.stdout.output(), "starting the workflow\n\nthe workflow produced 42\n");
});

// Fixed regression: wait originally started only after dwf activity was observed. After Agent always runs in the background, the model dispatches sub-agents,
// The process exits at the end of the first round. Before the subagent is finished, the benchmark verification starts immediately.
test("a run waits for a background subagent although no workflow ran", async () => {
  const ctx = createContext(["--output-format", "json", "--prompt", "delegate the review"]);
  const deps = createWaitingRunDeps({
    busyPolls: 2,
    firstResponse: "I started a reviewer agent",
    notificationTurns: [{ turnId: "turn-notify", response: "the reviewer found 3 issues" }],
    turnEvents: [],
  });
  assert.equal(await run(ctx, deps), 0);

  assert.ok(deps.pollCount() >= 3, `expected repeated polling, got ${deps.pollCount()}`);
  const parsed = JSON.parse(ctx.stdout.output()) as { response: string; turnResponses?: string[] };
  assert.equal(parsed.response, "the reviewer found 3 issues");
  assert.deepEqual(parsed.turnResponses, [
    "I started a reviewer agent",
    "the reviewer found 3 issues",
  ]);
});

test("a run with no background work checks the runtime once and keeps its output", async () => {
  const ctx = createContext(["--prompt", "hi"]);
  const deps = createWaitingRunDeps({ busyPolls: 0, firstResponse: "the answer", turnEvents: [] });

  assert.equal(await run(ctx, deps), 0);
  assert.equal(ctx.stdout.output(), "the answer\n");
  assert.equal(deps.pollCount(), 1);
});
