// ============================================================
// workflowRuns The empty branches of the reduction: `hole-reached` / `hole-filled`, and the empty subscripts on the stage table
// ============================================================
// Unpacked from workflow-runs-reducer.ts (max-lines gate, same precedent as phases / started ).
// For the contract, please see the paragraph "The model" of "Holes on the timeline" in docs/dynamic-workflow/presentation.md
// apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Holes".

import {
  WORKFLOW_RUNS_LIMITS,
  type WorkflowRunHole,
  type WorkflowRunState,
} from "./workflow-runs.js";
import { boundedPhaseName, nonEmptyString } from "./workflow-runs-entries.js";

/**
 * Blank site id: `hole#` plus 8 hexadecimal digits, the key is the blank **name**, regardless of the nesting depth (CLI's
 * analysis/hole-id.ts casting; apps/pixcode-cli/packages/dynamic-workflow/docs/analysis.md "Sites").
 * The nesting relationship is no longer written in the id: which blank a blank is in depends on the `fill` on its own stage/station.
 */
export const WORKFLOW_HOLE_SITE_ID_PATTERN = /^hole#[0-9a-f]{8}$/u;

function readEpoch(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : undefined;
}

/**
 * Moving of `run-launched.holes` / `hole-filled.holes`: the subscript points to the **accepted** `phaseNames`, so
 * Out-of-bounds, non-integer, and repeated subscripts will be discarded - out-of-bounds subscripts will cause the sidebar to draw a dotted light to a station that does not exist. When nothing is left
 * Returns `undefined`: the key is not created.
 */
export function readPhaseHoles(raw: unknown, count: number): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: number[] = [];
  for (const value of raw) {
    if (typeof value !== "number" || !Number.isInteger(value)) continue;
    if (value < 0 || value >= count || out.includes(value)) continue;
    out.push(value);
    if (out.length >= WORKFLOW_RUNS_LIMITS.maxPhases) break;
  }
  return out.length === 0 ? undefined : out;
}

/**
 * Declaration phase table on the payload (`run-launched` is the same as `hole-filled`): in declaration order, clipped to the same pair boundary as `phases`.
 * An empty table returns `undefined`, and the caller does not move the existing table accordingly.
 */
export function readPhaseNames(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const names: string[] = [];
  for (const value of raw) {
    if (typeof value !== "string") continue;
    const name = value.slice(0, WORKFLOW_RUNS_LIMITS.maxPhaseNameLength);
    if (name.length === 0) continue;
    names.push(name);
    if (names.length >= WORKFLOW_RUNS_LIMITS.maxPhases) break;
  }
  return names.length === 0 ? undefined : names;
}

/**
 * `hole-reached`: run to an open space, where the branch stops. Press **site id** upsert - the same site will be parked in the loop
 * The second ordinal only keeps the latest one in the table; replaying the same event does not change byte by byte (the top-level structure comparison then returns null).
 * `name` is the entire reason for the existence of this record (every page labels it by name), and its absence only raises the bar. Boundaries are of the same family as nodes / actors:
 * New entries are rejected, existing entries are updated as usual, and truncated is set.
 */
/** The upper limit of the prompt message is: stay for too long 499 word plus `…`, the total length is still 500. */
function boundedHolePrompt(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const max = WORKFLOW_RUNS_LIMITS.maxHolePromptLength;
  return raw.length <= max ? raw : `${raw.slice(0, max - 1)}…`;
}

export function reduceHoleReached(
  run: WorkflowRunState,
  payload: Record<string, unknown>,
): WorkflowRunState {
  const instance = payload.instance;
  if (typeof instance !== "object" || instance === null) return run;
  const siteId = nonEmptyString((instance as Record<string, unknown>).siteId);
  const ordinalRaw = (instance as Record<string, unknown>).ordinal;
  const ordinal = typeof ordinalRaw === "number" && Number.isInteger(ordinalRaw) ? ordinalRaw : 0;
  const name = boundedPhaseName(nonEmptyString(payload.name));
  if (siteId === undefined || name === undefined) return run;
  const type = nonEmptyString(payload.type)?.slice(0, WORKFLOW_RUNS_LIMITS.maxHoleTypeLength);
  const prompt = boundedHolePrompt(nonEmptyString(payload.prompt));
  // The arrival time can only be carried by events (this module has no clock); both key names are recognized: `reachedAt` is the word of the notification payload, and `since` is the word of projection.
  const since = readEpoch(payload.reachedAt) ?? readEpoch(payload.since);
  const entry: WorkflowRunHole = {
    siteId,
    ordinal,
    name,
    ...(type === undefined ? {} : { type }),
    ...(prompt === undefined ? {} : { prompt }),
    state: "waiting",
    ...(since === undefined ? {} : { since }),
  };
  const existing = run.holes ?? [];
  const index = existing.findIndex((hole) => hole.siteId === siteId);
  if (index >= 0) {
    // Existing records (including those that have been completed and then re-reached - that is resume replaying to a site that has not been completed yet): replace with waiting,
    // If the type is absent, the demerited one is used.
    const previous = existing[index]!;
    const merged: WorkflowRunHole = {
      ...entry,
      ...(entry.type === undefined && previous.type !== undefined ? { type: previous.type } : {}),
      ...(entry.prompt === undefined && previous.prompt !== undefined
        ? { prompt: previous.prompt }
        : {}),
    };
    return { ...run, holes: existing.map((hole, i) => (i === index ? merged : hole)) };
  }
  if (existing.length >= WORKFLOW_RUNS_LIMITS.maxHoles) return { ...run, truncated: true };
  return { ...run, holes: [...existing, entry] };
}

/**
 * `hole-filled`: The completion of the main agent is passed into the run. Three things are done in one step - the record is converted into filled, and the stage table is converted into completed
 * The declaration table (superset: the blank body is expanded at the blank position) and the blank subscript table are completely renewed. "Also running" table is moved to the right according to the insertion position:
 * The completion only inserts k stations after the blank station. The subscripts > h in the old table are always +k; if the shape of the table does not match (this is not an insertion), it will be discarded.
 * It would be better to draw fewer double line segments on the sidebar than connect it to the wrong station.
 */
export function reduceHoleFilled(
  run: WorkflowRunState,
  payload: Record<string, unknown>,
): WorkflowRunState {
  const siteId = nonEmptyString(payload.siteId);
  if (siteId === undefined) return run;
  const filledAt = readEpoch(payload.filledAt);
  const filledBy = nonEmptyString(payload.filledBy)?.slice(0, 128);
  let next: WorkflowRunState = run;

  const existing = run.holes ?? [];
  const index = existing.findIndex((hole) => hole.siteId === siteId);
  if (index >= 0) {
    // The prompt only exists for the waiting body: it is discarded after completion, and the resolved run state does not carry it.
    const { prompt: _prompt, ...reached } = existing[index]!;
    void _prompt;
    const filled: WorkflowRunHole = {
      ...reached,
      state: "filled",
      ...(filledAt === undefined ? {} : { filledAt }),
      ...(filledBy === undefined ? {} : { filledBy }),
    };
    next = { ...next, holes: existing.map((hole, i) => (i === index ? filled : hole)) };
  }

  const phaseNames = readPhaseNames(payload.phaseNames);
  if (phaseNames === undefined) return next;
  const phaseHoles = readPhaseHoles(payload.holes, phaseNames.length);
  const phaseAlongside = shiftPhaseAlongside(run, phaseNames);
  const { phaseAlongside: _stale, phaseHoles: _staleHoles, ...rest } = next;
  void [_stale, _staleHoles];
  return {
    ...rest,
    phaseNames,
    ...(phaseAlongside === undefined ? {} : { phaseAlongside }),
    ...(phaseHoles === undefined ? {} : { phaseHoles }),
  };
}

/** Old table + "Insert k stations after the blank position" → "Running at the same time" subscript on the new table; if the shapes do not match, undefined is returned. */
function shiftPhaseAlongside(
  run: WorkflowRunState,
  names: readonly string[],
): number[][] | undefined {
  const old = run.phaseNames;
  const alongside = run.phaseAlongside;
  if (old === undefined || alongside === undefined) return undefined;
  const inserted = names.length - old.length;
  if (inserted < 0) return undefined;
  // Find the insertion point h: The prefix old[0..h] and the suffix old[h+1..] are both word-for-word identical.
  let h = -1;
  for (let i = 0; i < old.length; i += 1) {
    if (old[i] !== names[i]) break;
    h = i;
  }
  if (h < 0) return undefined;
  for (let i = h + 1; i < old.length; i += 1) {
    if (old[i] !== names[i + inserted]) return undefined;
  }
  const shift = (i: number): number => (i <= h ? i : i + inserted);
  const out: number[][] = [];
  for (let i = 0; i < names.length; i += 1) {
    const source = i <= h ? i : i - inserted;
    const entry = i > h && i <= h + inserted ? [] : (alongside[source] ?? []);
    out.push(entry.map(shift));
  }
  return out.some((entry) => entry.length > 0) ? out : undefined;
}

/**
 * Peel off the waiting record (new life/final state): the truth is that the parking deferred in the process has the same reason as pendingQuestions——
 * A stopped run has no one waiting for completion; resuming to that site will send another `hole-reached` message. filled records are retained across generations:
 * That's the code connected to run, not the afterimage. When no more keys are left, the entire key is removed.
 */
export function withoutWaitingHoles(run: WorkflowRunState): WorkflowRunState {
  if (run.holes === undefined) return run;
  const kept = run.holes.filter((hole) => hole.state === "filled");
  if (kept.length === run.holes.length) return run;
  const { holes: _dropped, ...rest } = run;
  void _dropped;
  return kept.length === 0 ? rest : { ...rest, holes: kept };
}
