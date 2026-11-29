// ============================================================
// **Situation Cross-section** of Dynamic Workflow Run: Stages / Subagents / Health
// ============================================================
// Detached from dynamic-workflow-run.port.ts for the same reason as dwf-journal-introspection.ts: that contract
// The max-lines limit of oxlint has been reached. The public side remains unchanged - the main port file is exported in place and every name here is exported.
// The import path of `@pixcode/contracts` is unchanged verbatim.
//
// Three sets of fields are hung on `DynamicWorkflowRunDetail`, which are derived when the reader reads in `getRunDetail`;
// See the notes for each type below for contracts and invariants.

// A discipline that runs through the three groups: **There is only one source of time**, that is, `dwf_event.time_created` (the event falls into the journal
// time). It is wrong for readers to retrieve `Date.now()` now - that will mark the entire history of a week ago in a cold reading as "just".
// The whole reason for the existence of these three groups of fields is to make "how long ago" credible. Old journals that do not have this column will always use the time field
// **Absent**, do not give 0, do not give NaN.

/**
 * The situation of a stage in the cross-section of the situation.
 *
 * - `ahead`: The script declares it, the control flow has not yet arrived - the **only** `rounds: 0` state;
 * - `current`: run is still alive and it is the last stage entered;
 * - `unfinished`: run has finalized, and there is still an unfinished ask in this stage (the process died under it);
 * - `done`: the rest.
 */
export type DynamicWorkflowRunPhaseState = "done" | "current" | "ahead" | "unfinished";

/** A phase in the situation section (`phase("…")` tag). */
export interface DynamicWorkflowRunPhaseView {
  /** Author's original words, in the same vocabulary as `run-launched.phaseNames` / `phase-entered.name`. */
  name: string;
  state: DynamicWorkflowRunPhaseState;
  /** Has been entered several times (reentry with the same name is +1). `ahead` is always 0, and the rest are always ≥ 1. */
  rounds: number;
  /** The number of settled/unsettled items in nodes born at this stage. */
  nodesSettled: number;
  nodesRunning: number;
  /**
   * The **most recent** entry moment, and that exit moment (the next synonymous `phase-entered` moment).
   * Take the most recent one instead of the first time: a stage that has been circled three times. What the reader has to ask is "how long has it been since this circle came in?"
   * There is no departure time in the current stage; when the event lacks a timestamp, both are absent.
   */
  enteredAt?: number;
  exitedAt?: number;
}

/**
 * The current situation of a subagent. **The order of reading is the order of writing**, the previous hit is finalized:
 *
 * run Unfinished state: `parked` (has its own questions parked there waiting for answers) → `waiting` (the last life of the current ask
 * The periodic event is `node-waiting`: waiting for a slot or backing off) → `executing` (the ask line is still running) → `failed`
 * (The last settled ask failed) → `idle`.
 *
 * run is finalized: all three living words have exited - `unfinished` (and the ask line is marked running, that is, the process dies in it
 * below) → `failed` → `done`.
 */
export type DynamicWorkflowRunSubagentState =
  | "idle"
  | "executing"
  | "waiting"
  | "parked"
  | "done"
  | "failed"
  | "unfinished";

/**
 * The most recently observed tool call in an ask. `target` is the **clue** for people to see (file path, command header),
 * It's not the input parameter itself - every section of this link from the engine to here is cut along the same boundary, and the full text of the input parameter never comes in.
 */
export interface DynamicWorkflowRunSubagentLastTool {
  name: string;
  target?: string;
  /** The drop-out moment of the `node-progress` that observed it; it is absent when the event has no timestamp. */
  at?: number;
}

/** The ask that the subagent is running at the moment (there is an ask line or `running` is present). */
export interface DynamicWorkflowRunSubagentAsk {
  siteId: string;
  ordinal: number;
  /** This is the subagent's ask number (`actorSeq` of journal); old rows that do not fall into this column are absent. */
  actorSeq?: number;
  /**
   * The first 240 words of the author's instructions for this ask. According to the reading, it answers "What is this sub-agent sent to do?" - Phase only
   * You can say "running". It is absent from old journals without `instructionsHead`, and **does not read the full text of instructions**.
   */
  instructionsHead?: string;
  /** The `node-dispatched` moment of this ask; absent when the event has no timestamp. */
  startedAt?: number;
  /**
   * Which round has it been parsed to and how many times have the tools been adjusted (arrived with `node-progress`).
   * Old journals without `node-progress` are always absent - absence is read as "don't know", `0` is read as
   * "Not a single tool has been adjusted." These are two different facts.
   */
  turn?: number;
  toolCalls?: number;
  lastTool?: DynamicWorkflowRunSubagentLastTool;
}

/** What ask is currently waiting for (last observation of `node-waiting`). */
export interface DynamicWorkflowRunSubagentWait {
  /** `slot` = waiting for the process-level admission gate; `backoff` = runner will retry after backing off. */
  cause: "slot" | "backoff";
  reason?: string;
  retryAfterMs?: number;
  /**
   * **The moment when this waiting** is entered (i.e. the first one after the latest non-waiting life cycle event)
   * `node-waiting`), not the last one: the escape ladder will be sent several times in a row, and the reader is asking "how long has it been stuck?"
   * Absent when event has no timestamp.
   */
  since?: number;
}

/** A subagent (= an actor instance) in the situation section. */
export interface DynamicWorkflowRunSubagentView {
  siteId: string;
  ordinal: number;
  /** A valid name for `agent("poet")`; in the absence of anonymous actors, no cover labels are synthesized here (same as pendingQuestions). */
  name?: string;
  state: DynamicWorkflowRunSubagentState;
  /** Which stage it was born in during the current (or last) ask; when it cannot read out, it retreats to its own birth stage. */
  phaseName?: string;
  currentAsk?: DynamicWorkflowRunSubagentAsk;
  wait?: DynamicWorkflowRunSubagentWait;
  /**
   * Which question it stops at (`pendingQuestions[].qid`). **You can only be present if you can actually find the parking table**:
   * When `health.pendingQuestionsKnown` is false, the read does not know if anyone is waiting, see that field.
   */
  parkedOn?: string;
  /** It has settled / the number of failed asks, and the sum of the tokens of these asks (`stats` of the node row). */
  stepsSettled: number;
  stepsFailed: number;
  tokens: number;
  /** The last time it was observed moving (the last progress event of any node under it). */
  lastProgressAt?: number;
}

/**
 * run level and find the status: how much it is pressed at the moment, how much it should be, and why and when.
 *
 * **The entire object is only present when `effective < cap`** (same absence rule as `maxConcurrency` in details):
 * There is nothing to say about a run that has filled its own boundary, and being present here means "it is being limited."
 */
export interface DynamicWorkflowRunConcurrencyHealth {
  /** The number actually released by the manager at this time = min (shared gate, {@link cap}). */
  effective: number;
  /**
   * **This run's own** upper bound: if the user has set it, it will be that number. If it is not set, it will be the ceiling of the machine.
   *
   * Deliberately not reporting the ceiling: a run starting with `max_concurrency: 3` will always be displayed as "3/6" on a six-core machine.
   * It reads like it is being throttled, and it is running within the boundaries set by the user - that boundary is not a fault, but a setting.
   */
  cap: number;
  /** Reason for the last `concurrency-changed` (`rate_limited` / `recovered` ...). */
  reason?: string;
  /** The time when that event was dropped; absent if there is no timestamp. */
  since?: number;
}

/** run The whole thing is still moving. */
export interface DynamicWorkflowRunHealth {
  /**Full run The moment of the last progress event. */
  lastProgressAt?: number;
  /**
   * The moment of the last `run-stalled`, and there is no progress event after that.
   * "Waiting for a slot" does not count as progress - that waiting is the stagnation itself, and if you include it, you will never see stagnation.
   */
  stalledSince?: number;
  concurrency?: DynamicWorkflowRunConcurrencyHealth;
  /** In order of settlement ** The number of consecutive ** failed ask at the end: 3 consecutive times and 3 scattered times are two different situations. */
  consecutiveFailures: number;
  /** The number of settlements that hit the completion cache (`node-settled { cached: true }`). */
  cachedSteps: number;
  /** **Final state run only**: Number of node lines also marked with `running`, that is, those under which the process died. Absent when 0. */
  leftoverRunning?: number;
  /**
   * Can you answer the question "Are there any questions waiting for answers" during this reading?
   *
   * Pending questions live only in the memory of the process asking them (see {@link DynamicWorkflowRunDetail.pendingQuestions}),
   * So when reading a running run under the name of another process, "no questions to answer" and "don't know" look exactly the same - and these two
   * There are two completely different next steps to the model. True if: this session holds a registry entry for this run, or run has been
   * Final state (final state run is by definition no one listening). When false the entire `pendingQuestions` field is absent and there is no
   * Subagents will be reported as `parked`.
   */
  pendingQuestionsKnown: boolean;
}
