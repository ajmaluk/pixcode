// ============================================================
// How to read the birth fact: how the strings written by the script author become an actor entry along line boundaries.
// ============================================================
// Split out of workflow-runs-reducer.ts (the main file's max-lines gate), following the same precedent and
// discipline as -caps.ts / -eviction.ts / -started.ts: pure functions, no clocks, no I/O.
//
// These bounds are not a display budget but a **security boundary**. Names and stage names are arbitrary
// strings authored by the script (`agent("reader-" + paths.join("+"))`, `phase("check " + file)`), and the
// CLI does not validate outbound frames: on 2026-09-04, a 131-character subagent name made the parent session
// permanently unusable after the actor appeared. Any frame (live / recovery / initial snapshot) that fails
// strict renderer validation ends the subscription with `fault.subscription.recoveryFailed`.
// The producer therefore clamps values to the schema bounds, which keeps every frame legal on the wire while
// the full value stays in the journal.

import { WORKFLOW_RUNS_LIMITS, type WorkflowRunActor } from "./workflow-runs.js";

/**
 * The casting of an actor entry. The two calls must be **verbatim**: `actor-created`, and the one with the birth fact
 * `node-dispatched` (activation of workflow-runs-eviction.ts) - the same subagent grows out by arrival path
 * The two entries are two records that will not match in the cold replay.
 *
 * `status` is a placeholder value: the following `withDerivedWorkflowActorStatuses` will be recalculated according to the node and run final state.
 */
export function workflowActorEntry(
  ref: { siteId: string; ordinal: number },
  name: unknown,
  phaseName: string | undefined,
  sessionId: string | undefined,
  model: unknown,
): WorkflowRunActor {
  const bounded = boundedActorName(nonEmptyString(name));
  const canonical = boundedActorModel(nonEmptyString(model));
  return {
    siteId: ref.siteId,
    ordinal: ref.ordinal,
    ...(bounded === undefined ? {} : { name: bounded }),
    ...(sessionId ? { sessionId } : {}),
    ...(phaseName === undefined ? {} : { phaseName }),
    ...(canonical === undefined ? {} : { model: canonical }),
    status: "waiting",
  };
}

/**
 * Online bounds for subagent models: out-of-bounds **throw away** entirely without truncation - the truncated specification string is another (non-existent) model,
 * It's a lie when drawn; absence simply returns the "run on run's subagent model" box.
 */
function boundedActorModel(model: string | undefined): string | undefined {
  return model === undefined || model.length > WORKFLOW_RUNS_LIMITS.maxSubagentModelLength
    ? undefined
    : model;
}

/** The online bound of the subagent display name (see file header for when the subscription expires). */
export function boundedActorName(name: string | undefined): string | undefined {
  return name === undefined ? undefined : name.slice(0, WORKFLOW_RUNS_LIMITS.maxActorNameLength);
}

/**
 * Online bounds for instance birth stage names (docs/dynamic-workflow/presentation.md). with {@link boundedActorName}
 * Same family, same reason, but **direct truncation, no ellipsis** - this field is not human-readable text but an associated key.
 * The UI's `phaseNameMatches` associate the truncated name back to the display phase by prefix.
 */
export function boundedPhaseName(name: string | undefined): string | undefined {
  return name === undefined ? undefined : name.slice(0, WORKFLOW_RUNS_LIMITS.maxPhaseNameLength);
}

/**
 * Online reading of session id: non-empty strings within the bounds are accepted as they are, and the rest are treated as absent. **No truncation**——Same as the sub-agent model string,
 * A shortened id points to another conversation and would rather be ignored.
 */
export function boundedSessionId(value: unknown): string | undefined {
  const text = nonEmptyString(value);
  return text !== undefined && text.length <= WORKFLOW_RUNS_LIMITS.maxSessionIdLength
    ? text
    : undefined;
}

/** Empty strings are treated as absent: there are only two states of "key present" and "key absent" on the protocol line. */
export function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** The engine's `InstanceRef` / `ActorRef` isomorphism: site id × sequence number. If any one is missing, positioning cannot be performed and null is returned. */
export function workflowInstanceRef(value: unknown): { siteId: string; ordinal: number } | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const siteId = nonEmptyString(record.siteId);
  const ordinal = record.ordinal;
  if (siteId === undefined || typeof ordinal !== "number") return null;
  return { siteId, ordinal };
}
