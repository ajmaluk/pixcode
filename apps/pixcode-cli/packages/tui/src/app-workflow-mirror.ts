// ============================================================
// workflowRuns image on TUI side
// ============================================================
// Single clock: The running state is maintained **only** by the shared reducer event-by-event reduction (@pixcode/shared's
// workflow-runs-reducer, the same implementation as the v4 projection), plus one-time reseeding during cold start/recovery.
// There is no polling, no setInterval - the legacy workflow panel is fully repulsed every second, which is a negative example.
//
// The image has two more things than the protocol status key, both of which are intentional:
//   1. `logTailByRunId`: log events are not in workflowRuns schema (they only enter the journal event log),
//      However, the expanded details need to display the tail of the log, so TUI keeps the most recent ones (bounded).
//   2. `seedByRunId`: **Display meta information** (label / updatedAt) brought back from listDynamicWorkflowRuns by cold reseeding.
//      Running status (status, steps, usage, resumable) **not** from the summary: journal events during cold start/`/resume`
//      After `replayWorkflowRuns` is played back into the same reducer (cold playback), the run in the image is the same as before restarting byte by byte; `resumable` is the status bit, which is controlled by CLI in
//      The run-settled payload rule - the existing rule "render server boolean" of dynamic-workflow-run.port.ts remains the same.

import {
  reduceWorkflowRunsState,
  workflowRunStepCounts as sharedWorkflowRunStepCounts,
  type WorkflowRunActor,
  type WorkflowRunUsage,
  type WorkflowRunProgressEnvelope,
  type WorkflowRunState,
  type WorkflowRunsState,
} from "@pixcode/shared/pixcode-protocol-v4";

/** The limit at the end of the log: both the number of entries and the length of a single entry are limited to prevent a talkative run from turning the image into an unbounded one. */
const TUI_WORKFLOW_LOG_TAIL_LIMITS = {
  maxEntries: 10,
  maxEntryLength: 200,
} as const;

/**
 * The **display** field that TUI will render in the cold replanting summary (the running state will always be played back, see the file header).
 *
 * `label` / `updatedAt` are additive optional (see spec's `/dwf` boundary line "Implementation revision"):
 * It is undefined when the server has not brought it. The rendering side will always return the runId and never create a false label here.
 */
export type TuiWorkflowRunSeed = {
  runId: string;
  label?: string;
  updatedAt?: number;
};

export type TuiWorkflowMirror = {
  /** Share the authoritative running state maintained by the reducer. */
  state: WorkflowRunsState;
  logTailByRunId: Readonly<Record<string, readonly string[]>>;
  seedByRunId: Readonly<Record<string, TuiWorkflowRunSeed>>;
};

export const EMPTY_TUI_WORKFLOW_MIRROR: TuiWorkflowMirror = {
  state: { revision: 0, runs: [] },
  logTailByRunId: {},
  seedByRunId: {},
};

/**
 * A dwf progress event → new image.
 *
 * **Return the same reference passed in when there is no change**, so React's setState will directly skip re-rendering:
 * The "null = no change in semantics" contract of the shared reducer is implemented here as "no redrawing", and no additional equality judgment is required.
 */
export function applyWorkflowProgressToMirror(
  mirror: TuiWorkflowMirror,
  envelope: WorkflowRunProgressEnvelope,
): TuiWorkflowMirror {
  const state = reduceWorkflowRunsState(mirror.state, envelope);
  const logTailByRunId = appendWorkflowLogTail(mirror.logTailByRunId, envelope);
  if (state === null && logTailByRunId === mirror.logTailByRunId) return mirror;
  return {
    ...mirror,
    ...(state === null ? {} : { state }),
    logTailByRunId,
  };
}

/**
 * Cold reseeding: Merge the **display name** in the session-level summary of `listDynamicWorkflowRuns` into the image.
 *
 * Only fill in meta information, do not forge running state entries - running state is provided by cold replay (`replayWorkflowRuns` → shared reducer)
 * Given, it is consistent byte by byte before restarting; nothing that is not included in the summary (except label) is created here.
 */
export function seedWorkflowMirror(
  mirror: TuiWorkflowMirror,
  seeds: readonly TuiWorkflowRunSeed[],
): TuiWorkflowMirror {
  if (seeds.length === 0) return mirror;
  const seedByRunId = { ...mirror.seedByRunId };
  let changed = false;
  for (const seed of seeds) {
    if (!seed.runId) continue;
    const existing = seedByRunId[seed.runId];
    if (existing && sameSeed(existing, seed)) continue;
    seedByRunId[seed.runId] = seed;
    changed = true;
  }
  return changed ? { ...mirror, seedByRunId } : mirror;
}

/**
 * Step progress: **Settled / Scheduled** (settled / observed).
 *
 * Dynamic workflows do not have static totals, so the denominator is the number of scheduled nodes and never pretends to be a full percentage.
 *
 * There is only one counting method - @pixcode/shared's `workflowRunStepCounts` (the run card and timeline summary are shared here).
 * Here I was counting `nodes` before, so a run that hits the node boundary displays three numbers on three reading surfaces, and all three are larger than
 * The real number of steps is small: the boundary is **rejection of new**, and the rejected instances are not in `nodes` at all, only on the two counters of usage.
 * This function only retains the field names of TUI (cards and i18n refer to nodesSettled / nodesTotal).
 */
export function workflowRunStepCounts(run: WorkflowRunState): {
  nodesSettled: number;
  nodesTotal: number;
} {
  const { total, settled } = sharedWorkflowRunStepCounts(run);
  return { nodesSettled: settled, nodesTotal: total };
}

/** All the facts you need for card rendering - make views pure functions of props (TUI tests call components functionally). */
export type TuiWorkflowCard = {
  runId: string;
  status: WorkflowRunState["status"];
  /** Reason for `stopped`; reducer moved from run-settled load. */
  stopReason?: WorkflowRunState["stopReason"];
  nodesSettled: number;
  nodesTotal: number;
  label?: string;
  resumable?: boolean;
  usage?: WorkflowRunUsage;
  actors: readonly WorkflowRunActor[];
  logTail: readonly string[];
  error?: string;
  resultPreview?: string;
  truncated?: boolean;
};

/**
 * For the connection of tool card → workflow run, press `toolCallId` (in the schema comment, it is the "association key of tool card → details page").
 * Same as GUI `buildWorkflowRunByToolCallId`. There is only one source of running state - mirror state (live events and
 * Cold replay goes through the same reducer), and reseeding only gives the display name.
 */
export function buildTuiWorkflowCardIndex(
  mirror: TuiWorkflowMirror,
): ReadonlyMap<string, TuiWorkflowCard> {
  const byToolCallId = new Map<string, TuiWorkflowCard>();
  for (const run of mirror.state.runs) {
    // A run without toolCallId has no connectable cards and is not entered into the table.
    if (!run.toolCallId) continue;
    byToolCallId.set(run.toolCallId, cardFromRun(run, mirror));
  }
  return byToolCallId;
}

function cardFromRun(run: WorkflowRunState, mirror: TuiWorkflowMirror): TuiWorkflowCard {
  const { nodesSettled, nodesTotal } = workflowRunStepCounts(run);
  const seed = mirror.seedByRunId[run.runId];
  return {
    runId: run.runId,
    status: run.status,
    ...(run.stopReason === undefined ? {} : { stopReason: run.stopReason }),
    nodesSettled,
    nodesTotal,
    // The label is only known by the server; projection entries do not carry it, and reseeding is used when reseeding is hit.
    ...(seed?.label === undefined ? {} : { label: seed.label }),
    // resumable is a status bit (CLI arbitrates on run-settled loads, reducer handles), TUI does not re-derive.
    ...(run.resumable === undefined ? {} : { resumable: run.resumable }),
    usage: run.usage,
    actors: run.actors,
    logTail: mirror.logTailByRunId[run.runId] ?? [],
    ...(run.error === undefined ? {} : { error: run.error }),
    ...(run.resultPreview === undefined ? {} : { resultPreview: run.resultPreview }),
    ...(run.truncated === undefined ? {} : { truncated: run.truncated }),
  };
}

function appendWorkflowLogTail(
  current: Readonly<Record<string, readonly string[]>>,
  envelope: WorkflowRunProgressEnvelope,
): Readonly<Record<string, readonly string[]>> {
  if (envelope.eventType !== "log" || !envelope.runId) return current;
  const message = logMessage(envelope.payload);
  if (message === undefined) return current;
  const previous = current[envelope.runId] ?? [];
  const appended = [...previous, message].slice(-TUI_WORKFLOW_LOG_TAIL_LIMITS.maxEntries);
  return { ...current, [envelope.runId]: appended };
}

function logMessage(payload: Record<string, unknown> | undefined): string | undefined {
  if (!payload) return undefined;
  const raw = payload.message;
  if (typeof raw !== "string") return undefined;
  const collapsed = raw.replace(/\s+/gu, " ").trim();
  if (collapsed.length === 0) return undefined;
  return collapsed.slice(0, TUI_WORKFLOW_LOG_TAIL_LIMITS.maxEntryLength);
}

function sameSeed(left: TuiWorkflowRunSeed, right: TuiWorkflowRunSeed): boolean {
  return left.label === right.label && left.updatedAt === right.updatedAt;
}
