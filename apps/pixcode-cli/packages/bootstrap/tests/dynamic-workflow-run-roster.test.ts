// The rules layer of the situation section (docs/dynamic-workflow/launch.md "`GetWorkflowRun`"): stage table, subagent roster,
// The three sets of health fields are a set of judgments derived from "journal events + node rows + actor rows + reduction status".
//
// Here we deliberately do not touch SQLite or afford the engine: the rule density is high (the order of determining status words, the pronunciation of absence, the only source of time),
// And the real number side is ridiculously expensive in the test. Events and rows are handled manually, and the reduction state follows the production casting chain (toProgressPayload →
// reduceWorkflowRunsState) - It is the one shared by the run panel and cold playback, and does not create a new one. Is the wiring connected?
// Real library use case proof of dynamic-workflow-run-service.test.ts.
import { describe, expect, it } from "vitest";
import type {
  ActorRecord,
  NodeRecord,
  NodeRecordStatus,
  RunEvent,
  StoredEvent,
} from "@pixcode/dynamic-workflow";
import {
  reduceWorkflowRunsState,
  type WorkflowRunsState,
  type WorkflowRunState,
} from "@pixcode/shared/pixcode-protocol-v4";
import { toProgressPayload } from "../src/app/dynamic-workflow-run-launch.js";
import { buildWorkflowRunRoster } from "../src/app/dynamic-workflow-run-roster.js";

const RUN_ID = "dwfrun-roster";
/** The base of the event moment (2023-11-14T22:13:20Z), always write in assertions as `T0 + offset`. */
const T0 = 1_700_000_000_000;
/** The time of this reading: falls after all events, so the clamp does not take effect, and the assertion reads is the time of the event itself. */
const NOW = T0 + 600_000;

type Entry = readonly [offset: number | undefined, event: RunEvent];

/** Manual event track: sequence is allocated in order, `undefined` offset means "this event has no timestamp" (old journal). */
function evented(entries: readonly Entry[]): StoredEvent[] {
  return entries.map(([offset, event], index) => ({
    sequence: index + 1,
    event,
    ...(offset === undefined ? {} : { timeCreated: T0 + offset }),
  }));
}

/**
 * The same casting chain as production: event → progress load → run panel with the same reduction status.
 *
 * `ceiling` is the default concurrency at the moment the load is cast (the online key `concurrencyCeiling` only falls on `run-started`). gave it,
 * Only in the reduction state can it be recognized that "this run has set a boundary different from the default" - the two numbers on the concurrent health side are calculated from that boundary.
 */
function reduceOf(events: readonly StoredEvent[], ceiling?: number): WorkflowRunState | undefined {
  let state: WorkflowRunsState | undefined;
  for (const stored of events) {
    const payload = toProgressPayload({
      event: stored.event,
      runId: RUN_ID,
      sequence: stored.sequence,
      ...(ceiling === undefined ? {} : { concurrencyCeiling: ceiling }),
    });
    state = reduceWorkflowRunsState(state, payload) ?? state;
  }
  return state?.runs.find((run) => run.runId === RUN_ID);
}

function actorRow(siteId: string, name: string): ActorRecord {
  return { runId: RUN_ID, siteId, ordinal: 1, name };
}

function askRow(input: {
  siteId: string;
  ordinal?: number;
  actorSiteId: string;
  actorSeq: number;
  status: NodeRecordStatus;
  tokens?: number;
}): NodeRecord {
  const ordinal = input.ordinal ?? 1;
  return {
    runId: RUN_ID,
    siteId: input.siteId,
    ordinal,
    kind: "ask",
    actorSiteId: input.actorSiteId,
    actorOrdinal: 1,
    actorSeq: input.actorSeq,
    inputHash: `hash-${input.siteId}-${ordinal}`,
    status: input.status,
    ...(input.tokens === undefined
      ? {}
      : { stats: { tokens: input.tokens, toolCalls: 3, turns: 2 } }),
  };
}

// ── (a) Flying run: Each of the four sub-agents is in a situation ────────────────────────────────────
describe("Situation cross-section - run in flight", () => {
  const events = evented([
    [0, { type: "run-started", runId: RUN_ID, caps: { maxConcurrency: 4 } }],
    [0, { type: "run-launched", inputId: "in-1", phaseNames: ["collect", "verify"] }],
    [1_000, { type: "phase-entered", name: "collect", ordinal: 1 }],

    // ① scout: The model request is really running, and two progress events indicate that it is still moving.
    [
      1_100,
      {
        type: "actor-created",
        actor: { siteId: "agent#1", ordinal: 1 },
        name: "scout",
        phaseName: "collect",
      },
    ],
    [
      1_200,
      {
        type: "node-queued",
        instance: { siteId: "ask#1", ordinal: 1 },
        kind: "ask",
        actor: { siteId: "agent#1", ordinal: 1 },
        actorSeq: 1,
        phaseName: "collect",
        instructionsHead: "Read the release notes and list every regression you can name.",
      },
    ],
    [1_300, { type: "node-dispatched", instance: { siteId: "ask#1", ordinal: 1 } }],
    [1_400, { type: "node-executing", instance: { siteId: "ask#1", ordinal: 1 } }],
    [
      2_000,
      {
        type: "node-progress",
        instance: { siteId: "ask#1", ordinal: 1 },
        turn: 1,
        toolCalls: 2,
        lastTool: { name: "Read", target: "docs/release.md" },
      },
    ],
    [2_010, { type: "usage-updated", spentTokens: 400 }],
    [
      2_100,
      {
        type: "node-progress",
        instance: { siteId: "ask#1", ordinal: 1 },
        turn: 2,
        toolCalls: 5,
        lastTool: { name: "Bash", target: "rg -n regression" },
      },
    ],
    [2_110, { type: "usage-updated", spentTokens: 900 }],

    // ② runner: On the retreat ladder, send two node-waitings in succession.
    [
      3_000,
      {
        type: "actor-created",
        actor: { siteId: "agent#2", ordinal: 1 },
        name: "runner",
        phaseName: "collect",
      },
    ],
    [
      3_100,
      {
        type: "node-queued",
        instance: { siteId: "ask#2", ordinal: 1 },
        kind: "ask",
        actor: { siteId: "agent#2", ordinal: 1 },
        actorSeq: 1,
        phaseName: "collect",
        instructionsHead: "Re-run the failing suite and report the first red test.",
      },
    ],
    [3_200, { type: "node-dispatched", instance: { siteId: "ask#2", ordinal: 1 } }],
    [3_300, { type: "node-executing", instance: { siteId: "ask#2", ordinal: 1 } }],
    [
      4_000,
      {
        type: "node-waiting",
        instance: { siteId: "ask#2", ordinal: 1 },
        cause: "backoff",
        reason: "provider returned 429",
        attempt: 1,
        retryAfterMs: 30_000,
      },
    ],
    [
      5_000,
      {
        type: "node-waiting",
        instance: { siteId: "ask#2", ordinal: 1 },
        cause: "backoff",
        reason: "provider returned 429",
        attempt: 2,
        retryAfterMs: 60_000,
      },
    ],

    // ③ asker: Upgrade the question to the main agent and stop there waiting for the answer.
    [
      6_000,
      {
        type: "actor-created",
        actor: { siteId: "agent#3", ordinal: 1 },
        name: "asker",
        phaseName: "collect",
      },
    ],
    [
      6_100,
      {
        type: "node-queued",
        instance: { siteId: "ask#3", ordinal: 1 },
        kind: "ask",
        actor: { siteId: "agent#3", ordinal: 1 },
        actorSeq: 1,
        phaseName: "collect",
        instructionsHead: "Decide which fixture to keep.",
      },
    ],
    [6_200, { type: "node-dispatched", instance: { siteId: "ask#3", ordinal: 1 } }],
    [6_300, { type: "node-executing", instance: { siteId: "ask#3", ordinal: 1 } }],
    [
      6_400,
      {
        type: "escalation-raised",
        qid: "dwfq-roster-1",
        actor: { siteId: "agent#3", ordinal: 1 },
        actorName: "asker",
        question: "Which fixture should survive?",
        askedAt: T0 + 6_400,
      },
    ],

    // ④ idler: Both ask requests have been settled, and the last one is a replay hit (no queued, settled is a birth event).
    [
      7_000,
      {
        type: "actor-created",
        actor: { siteId: "agent#4", ordinal: 1 },
        name: "idler",
        phaseName: "collect",
      },
    ],
    [
      7_100,
      {
        type: "node-queued",
        instance: { siteId: "ask#4", ordinal: 1 },
        kind: "ask",
        actor: { siteId: "agent#4", ordinal: 1 },
        actorSeq: 1,
        phaseName: "collect",
        instructionsHead: "Summarise the findings.",
      },
    ],
    [7_200, { type: "node-dispatched", instance: { siteId: "ask#4", ordinal: 1 } }],
    [7_300, { type: "node-settled", instance: { siteId: "ask#4", ordinal: 1 }, outcome: "ok" }],
    [
      7_400,
      {
        type: "node-settled",
        instance: { siteId: "ask#4", ordinal: 2 },
        outcome: "ok",
        cached: true,
        phaseName: "collect",
      },
    ],

    // ⑤ Run-level observation: The gate is lowered by the current limit, and there is no progress for a period of time.
    [
      10_000,
      {
        type: "concurrency-changed",
        key: "acme/glm-4",
        previous: 4,
        next: 2,
        reason: "rate_limited",
        cooldownMs: 5_000,
      },
    ],
    [11_000, { type: "run-stalled", sinceMs: 120_000, reason: "no turn resolved", cap: 2 }],
  ]);

  const nodes: NodeRecord[] = [
    askRow({ siteId: "ask#1", actorSiteId: "agent#1", actorSeq: 1, status: "running" }),
    askRow({ siteId: "ask#2", actorSiteId: "agent#2", actorSeq: 1, status: "running" }),
    askRow({ siteId: "ask#3", actorSiteId: "agent#3", actorSeq: 1, status: "running" }),
    askRow({
      siteId: "ask#4",
      actorSiteId: "agent#4",
      actorSeq: 1,
      status: "completed",
      tokens: 120,
    }),
    askRow({
      siteId: "ask#4",
      ordinal: 2,
      actorSiteId: "agent#4",
      actorSeq: 2,
      status: "completed",
      tokens: 80,
    }),
  ];

  const roster = buildWorkflowRunRoster({
    run: reduceOf(events),
    events,
    nodes,
    actors: [
      actorRow("agent#1", "scout"),
      actorRow("agent#2", "runner"),
      actorRow("agent#3", "asker"),
      actorRow("agent#4", "idler"),
    ],
    status: "running",
    pendingQuestions: [
      {
        qid: "dwfq-roster-1",
        actor: "agent#3@1",
        actorName: "asker",
        question: "Which fixture should survive?",
        askedAt: T0 + 6_400,
      },
    ],
    now: NOW,
  });

  const subagentOf = (siteId: string) =>
    roster.subagents.find((subagent) => subagent.siteId === siteId);

  it("The running subagent shows the task summary, round reading and latest tool (take the node-progress at the time)", () => {
    expect(subagentOf("agent#1")).toMatchObject({
      name: "scout",
      state: "executing",
      phaseName: "collect",
      currentAsk: {
        siteId: "ask#1",
        ordinal: 1,
        actorSeq: 1,
        instructionsHead: "Read the release notes and list every regression you can name.",
        // The start time is node-dispatched, not node-queued: queuing is not running.
        startedAt: T0 + 1_300,
        turn: 2,
        toolCalls: 5,
        lastTool: { name: "Bash", target: "rg -n regression", at: T0 + 2_100 },
      },
      stepsSettled: 0,
      tokens: 0,
      // The run-level usage-updated does not have an instance, so it does not count against this subagent.
      lastProgressAt: T0 + 2_100,
    });
  });

  it("The sub-agent in retreat reports waiting, since is the time when **entered** this time of waiting instead of the last observation.", () => {
    expect(subagentOf("agent#2")).toMatchObject({
      state: "waiting",
      wait: {
        cause: "backoff",
        reason: "provider returned 429",
        // The second step on the ladder brings a new retry interval, but "how long it has been stuck" must be calculated from the first step.
        retryAfterMs: 60_000,
        since: T0 + 4_000,
      },
    });
    // Waiting is not progress: the last progress is still the moment it started.
    expect(subagentOf("agent#2")?.lastProgressAt).toBe(T0 + 3_300);
    // The three readings on the ask without node-progress are all absent and do not give 0.
    const currentAsk = subagentOf("agent#2")?.currentAsk;
    expect(currentAsk).toBeDefined();
    expect("turn" in currentAsk!).toBe(false);
    expect("toolCalls" in currentAsk!).toBe(false);
    expect("lastTool" in currentAsk!).toBe(false);
  });

  it("The subagent parked waiting for an answer reports parked instead of executing (it does have ask running, but that's not where it is at the moment)", () => {
    expect(subagentOf("agent#3")).toMatchObject({
      state: "parked",
      parkedOn: "dwfq-roster-1",
      currentAsk: { siteId: "ask#3", ordinal: 1 },
    });
  });

  it("The sub-agents that have all been settled in the living run are idle (done is a word that only exists in the final state), and the token only accumulates the settled ask", () => {
    const idler = subagentOf("agent#4");
    expect(idler).toMatchObject({
      state: "idle",
      stepsSettled: 2,
      stepsFailed: 0,
      tokens: 200,
      lastProgressAt: T0 + 7_400,
    });
    expect("currentAsk" in idler!).toBe(false);
  });

  it("Stage table: The one that has been reached is current, the one that has not been reached is declared as ahead and rounds is 0", () => {
    expect(roster.phases).toEqual([
      {
        name: "collect",
        state: "current",
        rounds: 1,
        nodesSettled: 2,
        nodesRunning: 3,
        enteredAt: T0 + 1_000,
      },
      { name: "verify", state: "ahead", rounds: 0, nodesSettled: 0, nodesRunning: 0 },
    ]);
  });

  it("Health: The stagnation moment is the last run-stalled (there is no progress thereafter), and the report is \"a few are released in my own world.\"", () => {
    expect(roster.health).toEqual({
      // The last progress is the cache settlement of idler; concurrency-changed and run-stalled are not considered progress.
      lastProgressAt: T0 + 7_400,
      stalledSince: T0 + 11_000,
      concurrency: { effective: 2, cap: 4, reason: "rate_limited", since: T0 + 10_000 },
      consecutiveFailures: 0,
      cachedSteps: 1,
      pendingQuestionsKnown: true,
    });
  });
});

// ── Definition of progress: The script itself counts as moving, but not waiting for slots ─────────────────────────────────
describe("Situational Cross-section - What counts as progress", () => {
  function healthOf(events: readonly StoredEvent[]) {
    return buildWorkflowRunRoster({
      run: reduceOf(events),
      events,
      nodes: [],
      actors: [],
      status: "running",
      pendingQuestions: [],
      now: NOW,
    }).health;
  }

  it("The line of log after the stagnation clears the stagnation and pushes the final progress to that moment: that is when the script is moving forward.", () => {
    // A series of world read scripts are run between two ask events, and none of the ask events are sent, and the log is excluded.
    // That period of time will be completely misreported as stagnation.
    const narrated = evented([
      [0, { type: "run-started", runId: RUN_ID, caps: { maxConcurrency: 4 } }],
      [1_000, { type: "run-stalled", sinceMs: 120_000, reason: "no turn resolved" }],
      [2_000, { type: "log", message: "scanning the workspace" }],
    ]);
    const health = healthOf(narrated);
    expect("stalledSince" in health).toBe(false);
    expect(health.lastProgressAt).toBe(T0 + 2_000);
  });

  it("A phase-entered also counts as progress: a run that has just entered the phase and is being dispatched should not be read as stalled", () => {
    const advanced = evented([
      [0, { type: "run-started", runId: RUN_ID, caps: { maxConcurrency: 4 } }],
      [1_000, { type: "run-stalled", sinceMs: 120_000, reason: "no turn resolved" }],
      [3_000, { type: "phase-entered", name: "verify", ordinal: 1 }],
    ]);
    const health = healthOf(advanced);
    expect("stalledSince" in health).toBe(false);
    expect(health.lastProgressAt).toBe(T0 + 3_000);
  });

  it("Stasis is still present when all that is left after stasis is waiting to see: that waiting is stasis itself", () => {
    const stuck = evented([
      [0, { type: "run-started", runId: RUN_ID, caps: { maxConcurrency: 4 } }],
      [
        1_000,
        {
          type: "node-queued",
          instance: { siteId: "ask#1", ordinal: 1 },
          kind: "ask",
          actor: { siteId: "agent#1", ordinal: 1 },
          actorSeq: 1,
        },
      ],
      [2_000, { type: "run-stalled", sinceMs: 120_000, reason: "no slot" }],
      [3_000, { type: "node-waiting", instance: { siteId: "ask#1", ordinal: 1 }, cause: "slot" }],
      [
        4_000,
        {
          type: "concurrency-changed",
          key: "acme/glm-4",
          previous: 4,
          next: 1,
          reason: "rate_limited",
        },
      ],
    ]);
    const health = healthOf(stuck);
    expect(health.stalledSince).toBe(T0 + 2_000);
    // The last real progress is the queue.
    expect(health.lastProgressAt).toBe(T0 + 1_000);
  });
});

// ── Concurrent health aspect: The two numbers say "how many are released in its own realm" ─────────────────────────
describe("Situational Cross-section - Concurrency", () => {
  /** This run is set to 3, and the machine ceiling is 6; the manager presses the shared gate to 2. */
  const throttled = evented([
    [0, { type: "run-started", runId: RUN_ID, caps: { maxConcurrency: 3 } }],
    [
      1_000,
      {
        type: "concurrency-changed",
        key: "acme/glm-4",
        previous: 6,
        next: 2,
        reason: "rate_limited",
      },
    ],
  ]);

  function healthOf(events: readonly StoredEvent[], ceiling: number) {
    return buildWorkflowRunRoster({
      run: reduceOf(events, ceiling),
      events,
      nodes: [],
      actors: [],
      status: "running",
      pendingQuestions: [],
      now: NOW,
    }).health;
  }

  it("cap is the upper bound of this run rather than the machine ceiling (otherwise a 3-core run will always appear to be current-limited)", () => {
    expect(healthOf(throttled, 6).concurrency).toEqual({
      effective: 2,
      cap: 3,
      reason: "rate_limited",
      since: T0 + 1_000,
    });
  });

  it("A run that fills one's own boundary: the entire concurrency field is absent (presence means \"being restricted\")", () => {
    // Only the upper bound of this run is lower than the ceiling, and the shared gate has not been touched ⇒ effective === cap ⇒ Nothing to say.
    const unthrottled = evented([
      [0, { type: "run-started", runId: RUN_ID, caps: { maxConcurrency: 3 } }],
    ]);
    expect("concurrency" in healthOf(unthrottled, 6)).toBe(false);
  });
});

// ── (b) Completed run: complete stage table + three status words of the final state ─────────────────────────────
describe("Situation Section — Completed runs", () => {
  const events = evented([
    [0, { type: "run-started", runId: RUN_ID, caps: { maxConcurrency: 4 } }],
    [
      0,
      {
        type: "run-launched",
        inputId: "in-2",
        phaseNames: ["plan", "build", "verify", "publish"],
      },
    ],
    [1_000, { type: "phase-entered", name: "plan", ordinal: 1 }],
    [1_100, { type: "actor-created", actor: { siteId: "agent#1", ordinal: 1 }, name: "planner" }],
    [
      1_200,
      {
        type: "node-queued",
        instance: { siteId: "ask#1", ordinal: 1 },
        kind: "ask",
        actor: { siteId: "agent#1", ordinal: 1 },
        actorSeq: 1,
        phaseName: "plan",
        instructionsHead: "Draft the plan.",
      },
    ],
    [1_300, { type: "node-dispatched", instance: { siteId: "ask#1", ordinal: 1 } }],
    [1_400, { type: "node-settled", instance: { siteId: "ask#1", ordinal: 1 }, outcome: "ok" }],

    [2_000, { type: "phase-entered", name: "build", ordinal: 1 }],
    [2_100, { type: "actor-created", actor: { siteId: "agent#2", ordinal: 1 }, name: "builder" }],
    [
      2_200,
      {
        type: "node-queued",
        instance: { siteId: "ask#2", ordinal: 1 },
        kind: "ask",
        actor: { siteId: "agent#2", ordinal: 1 },
        actorSeq: 1,
        phaseName: "build",
        instructionsHead: "Build it.",
      },
    ],
    [2_300, { type: "node-dispatched", instance: { siteId: "ask#2", ordinal: 1 } }],
    [2_400, { type: "node-settled", instance: { siteId: "ask#2", ordinal: 1 }, outcome: "failed" }],
    [
      2_500,
      {
        type: "node-queued",
        instance: { siteId: "ask#2", ordinal: 2 },
        kind: "ask",
        actor: { siteId: "agent#2", ordinal: 1 },
        actorSeq: 2,
        phaseName: "build",
        instructionsHead: "Build it again.",
      },
    ],
    [2_600, { type: "node-dispatched", instance: { siteId: "ask#2", ordinal: 2 } }],
    [2_700, { type: "node-settled", instance: { siteId: "ask#2", ordinal: 2 }, outcome: "failed" }],

    // Return: The control flow goes back to plan again, and then goes to verify.
    [3_000, { type: "phase-entered", name: "plan", ordinal: 2 }],
    [4_000, { type: "phase-entered", name: "verify", ordinal: 1 }],
    [5_000, { type: "run-settled", status: "completed" }],
  ]);

  const roster = buildWorkflowRunRoster({
    run: reduceOf(events),
    events,
    nodes: [
      askRow({
        siteId: "ask#1",
        actorSiteId: "agent#1",
        actorSeq: 1,
        status: "completed",
        tokens: 50,
      }),
      askRow({
        siteId: "ask#2",
        actorSiteId: "agent#2",
        actorSeq: 1,
        status: "failed",
        tokens: 10,
      }),
      askRow({
        siteId: "ask#2",
        ordinal: 2,
        actorSiteId: "agent#2",
        actorSeq: 2,
        status: "failed",
        tokens: 20,
      }),
    ],
    actors: [actorRow("agent#1", "planner"), actorRow("agent#2", "builder")],
    status: "completed",
    pendingQuestions: [],
    now: NOW,
  });

  it("The stage table is in the order of declaration. The stage to return to is the most recent entry, and the exit time is the moment when the next stage with the same name enters.", () => {
    expect(roster.phases).toEqual([
      {
        name: "plan",
        state: "done",
        // Entered twice; the time taken was the second time, not the first time.
        rounds: 2,
        nodesSettled: 1,
        nodesRunning: 0,
        enteredAt: T0 + 3_000,
        exitedAt: T0 + 4_000,
      },
      {
        name: "build",
        state: "done",
        rounds: 1,
        nodesSettled: 2,
        nodesRunning: 0,
        enteredAt: T0 + 2_000,
        exitedAt: T0 + 3_000,
      },
      // The last phase entered has no exit moment; run is final, so it is not current.
      {
        name: "verify",
        state: "done",
        rounds: 1,
        nodesSettled: 0,
        nodesRunning: 0,
        enteredAt: T0 + 4_000,
      },
      { name: "publish", state: "ahead", rounds: 0, nodesSettled: 0, nodesRunning: 0 },
    ]);
  });

  it("The only status words left in the final state of run are done / failed, and the losing streak at the end is counted as 2", () => {
    expect(roster.subagents).toMatchObject([
      { name: "planner", state: "done", stepsSettled: 1, stepsFailed: 0, tokens: 50 },
      { name: "builder", state: "failed", stepsSettled: 2, stepsFailed: 2, tokens: 30 },
    ]);
    expect(roster.health).toMatchObject({ consecutiveFailures: 2, cachedSteps: 0 });
    // There are no rows left, the entire field is absent (0 is noise).
    expect("leftoverRunning" in roster.health).toBe(false);
  });
});

// ── (c) ​​A run that was interrupted and not in the hands of this session ───────────────────────────────────────
describe("Situation cross-section - run interrupted and no parking table found", () => {
  const events = evented([
    [0, { type: "run-started", runId: RUN_ID, caps: { maxConcurrency: 4 } }],
    [0, { type: "run-launched", inputId: "in-3", phaseNames: ["work"] }],
    [1_000, { type: "phase-entered", name: "work", ordinal: 1 }],
    [1_100, { type: "actor-created", actor: { siteId: "agent#1", ordinal: 1 }, name: "worker" }],
    [
      1_200,
      {
        type: "node-queued",
        instance: { siteId: "ask#1", ordinal: 1 },
        kind: "ask",
        actor: { siteId: "agent#1", ordinal: 1 },
        actorSeq: 1,
        phaseName: "work",
        instructionsHead: "Do the long thing.",
      },
    ],
    [1_300, { type: "node-dispatched", instance: { siteId: "ask#1", ordinal: 1 } }],
    [1_400, { type: "node-executing", instance: { siteId: "ask#1", ordinal: 1 } }],
  ]);

  const roster = buildWorkflowRunRoster({
    run: reduceOf(events),
    events,
    nodes: [askRow({ siteId: "ask#1", actorSiteId: "agent#1", actorSeq: 1, status: "running" })],
    actors: [actorRow("agent#1", "worker")],
    status: "stopped",
    // The parking table cannot be found: run belongs to another process, and this time the reading cannot distinguish between "no one is waiting" and "don't know".
    now: NOW,
  });

  it("The line also indicates that the running subagent is unfinished on the final state run and is counted leftoverRunning", () => {
    expect(roster.subagents[0]).toMatchObject({ name: "worker", state: "unfinished" });
    expect(roster.health.leftoverRunning).toBe(1);
  });

  it("When the parking table cannot be found, pendingQuestionsKnown is false and no subagent is reported as parked.", () => {
    expect(roster.health.pendingQuestionsKnown).toBe(false);
    expect(roster.subagents.every((subagent) => !("parkedOn" in subagent))).toBe(true);
  });

  // The stop event will clear out the nodes in the reduction state (revision, replacement, and user stop all go this way), and only the rows are still marked running.
  it("The reduction state has been resolved and the stage marked running is also unfinished.", () => {
    const stopped = reduceOf(events);
    const view = buildWorkflowRunRoster({
      run: {
        ...stopped,
        nodes: stopped.nodes.map((node) => ({ ...node, phase: "settled" as const })),
      },
      events,
      nodes: [askRow({ siteId: "ask#1", actorSiteId: "agent#1", actorSeq: 1, status: "running" })],
      actors: [actorRow("agent#1", "worker")],
      status: "stopped",
      now: NOW,
    });
    expect(view.phases?.[0]).toMatchObject({
      state: "unfinished",
      nodesSettled: 0,
      nodesRunning: 1,
    });
  });

  it("In the final state run, the stage where ask is still flying is unfinished, not done.", () => {
    expect(roster.phases).toEqual([
      {
        name: "work",
        state: "unfinished",
        rounds: 1,
        nodesSettled: 0,
        nodesRunning: 1,
        enteredAt: T0 + 1_000,
      },
    ]);
  });
});

// ── (d) Old journal: no node-progress, no instructionsHead, no timestamp ──────────
describe("Situation cross-section — old journal", () => {
  const events = evented([
    [undefined, { type: "run-started", runId: RUN_ID, caps: { maxConcurrency: 4 } }],
    [undefined, { type: "phase-entered", name: "work", ordinal: 1 }],
    [
      undefined,
      { type: "actor-created", actor: { siteId: "agent#1", ordinal: 1 }, name: "veteran" },
    ],
    [
      undefined,
      {
        type: "node-queued",
        instance: { siteId: "ask#1", ordinal: 1 },
        kind: "ask",
        actor: { siteId: "agent#1", ordinal: 1 },
        actorSeq: 1,
        phaseName: "work",
      },
    ],
    [undefined, { type: "node-dispatched", instance: { siteId: "ask#1", ordinal: 1 } }],
    [undefined, { type: "node-executing", instance: { siteId: "ask#1", ordinal: 1 } }],
  ]);

  const roster = buildWorkflowRunRoster({
    run: reduceOf(events),
    events,
    nodes: [askRow({ siteId: "ask#1", actorSiteId: "agent#1", actorSeq: 1, status: "running" })],
    actors: [actorRow("agent#1", "veteran")],
    status: "running",
    pendingQuestions: [],
    now: NOW,
  });

  it("Absent at all times, there is no need to tell the whole story at the moment of reading, and there will never be NaN", () => {
    const subagent = roster.subagents[0]!;
    expect(subagent.state).toBe("executing");
    expect("lastProgressAt" in subagent).toBe(false);
    expect("startedAt" in subagent.currentAsk!).toBe(false);
    expect("lastProgressAt" in roster.health).toBe(false);
    expect("enteredAt" in roster.phases![0]!).toBe(false);
    // A JSON round trip goes around the entire tree: any NaN will become null here and be caught by the assertion.
    expect(JSON.stringify(roster)).not.toContain("null");
  });

  it("When there is no node-queued task summary and no node-progress reading, none of the keys will be edited.", () => {
    const currentAsk = roster.subagents[0]!.currentAsk!;
    expect(currentAsk).toEqual({ siteId: "ask#1", ordinal: 1, actorSeq: 1 });
  });

  it("When there is no event in run: the stage table is completely absent, the roster is empty, and the health is all zero", () => {
    const empty = buildWorkflowRunRoster({
      run: undefined,
      events: [],
      nodes: [],
      actors: [],
      status: "pending",
      pendingQuestions: [],
      now: NOW,
    });
    expect(empty).toEqual({
      subagents: [],
      health: { consecutiveFailures: 0, cachedSteps: 0, pendingQuestionsKnown: true },
    });
  });
});
