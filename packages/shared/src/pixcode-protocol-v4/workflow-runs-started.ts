// ============================================================
// The `run-started` branch of workflowRuns reduction
// ============================================================
// Split out of workflow-runs-reducer.ts (max-lines gate): the main reducer keeps only switch
// dispatch, following the same precedent as `concurrency-changed` / `phase-entered`. This
// event has the most to say -- resume's re-arm semantics, the lineage pointer, and this
// run's own concurrency bounds -- and the three are interlinked: the second `run-started` for
// the same runId must clear the previous life's settlement leftovers without wiping the
// shared cap already learned in this process back to the default concurrency.

import { reduceRunStartedConcurrency } from "./workflow-runs-concurrency.js";
import { workflowRunTablesForNewLife } from "./workflow-runs-eviction.js";
import { withoutWaitingHoles } from "./workflow-runs-holes.js";
import { readRunIdField } from "./workflow-runs-lineage.js";
import { WORKFLOW_RUNS_LIMITS, type WorkflowRunState } from "./workflow-runs.js";

/**
 * The subagent model on the payload (canonical string `providerId/modelId[$reasoningLevel]`).
 * An over-bound value is dropped entirely rather than truncated: a shortened model id is a
 * lie, and showing nothing is better.
 */
function readSubagentModel(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text.length > 0 && text.length <= WORKFLOW_RUNS_LIMITS.maxSubagentModelLength
    ? text
    : undefined;
}

/**
 * `run-started` -> the run goes back to running, usage resets to zero, and the previous
 * life's settlement leftovers are peeled off.
 *
 * Resume fix:
 * The same runId can `run-started` again (in-process cancel -> resume). Spreading as-is would
 * leave the previous life's settlement leftovers (error / resultPreview) hanging on a running
 * run -- the projection-side counterpart of the journal's clearing semantics (updateRunStatus
 * clears settlement for non-terminal states) is exactly these lines.
 * The parked-upgrade problem also belongs to "previous life leftovers", and has even less
 * reason to survive than the settlement leftovers: those questions hang on the previous life's
 * parked deferred and were already rejected along with cancelAsk on cancel. In the new life
 * the corresponding ask runs again, the actor asks again, and gets a **new qid** -- keeping
 * the old one would only make the sidebar show a question that can never be answered and that
 * nobody is waiting for anymore.
 * `resumable` is likewise a settlement fact of the previous life: once a resume starts
 * running, it is no longer resumable.
 *
 * Usage is replaced wholesale with a zero object, so **both rejected-instance counters
 * (`nodesUnlisted` / `nodesUnlistedSettled`) are also reset to zero** -- which is exactly the
 * semantics they need: re-arming re-sends the whole script prefix (cached settles for
 * completed instances, queued for new ones), and not resetting would add up the "steps that
 * never entered the table" across two lives. See workflow-runs-caps.ts.
 * For the same reason `unlistedByPhase` is cleared (it records where the previous life spent
 * its bounds), and **a run that ever overflowed clears both tables together** -- the rule and
 * the reasoning live in workflowRunTablesForNewLife in workflow-runs-eviction.ts.
 *
 * `concurrency` is **not** peeled off: it is not a leftover from the previous life but the
 * fact of what concurrency this run executes under (both bounds), and on the shared-bucket
 * side it is even process-level current state. The rules live in
 * workflow-runs-concurrency.ts. `subagentModel` is the same, only firmer: it is the condition
 * the user set for this run, and a resume re-arm carries the same value.
 */
export function reduceRunStarted(
  run: WorkflowRunState,
  payload: Record<string, unknown>,
): WorkflowRunState {
  const {
    error: staleError,
    resultPreview: staleResultPreview,
    pendingQuestions: staleQuestions,
    resumable: staleResumable,
    stopReason: staleStopReason,
    unlistedByPhase: staleUnlisted,
    ...rebased
  } = run;
  void [
    staleError,
    staleResultPreview,
    staleQuestions,
    staleResumable,
    staleStopReason,
    staleUnlisted,
  ];
  // The lineage pointer arrives with `run-started` (the CLI derives it from launch args or the journal row); a re-arm carries the same value, so just ferry it.
  const resumedFrom = readRunIdField(payload.resumedFrom) ?? rebased.resumedFrom;
  // Subagent model: a "condition belonging to this run", in the same family as `limit`, and it
  // only arrives on this event. If unreadable, fall back to the known value -- an old CLI does
  // not send this key, and wiping a model that is already displayed is the worst kind of
  // regression: the run looks like it switched models when it merely lost a field. Absent
  // means the whole key is gone (not undefined).
  const subagentModel = readSubagentModel(payload.subagentModel) ?? rebased.subagentModel;
  // Parked holes, like parked questions, are leftovers from the previous life (workflow-runs-holes.ts): a resume that re-runs to that site sends another `hole-reached`; holes already filled are code wired into the run and survive across lives.
  return reduceRunStartedConcurrency(
    {
      ...withoutWaitingHoles(rebased as WorkflowRunState),
      ...(resumedFrom === undefined ? {} : { resumedFrom }),
      ...(subagentModel === undefined ? {} : { subagentModel }),
      status: "running",
      usage: { spentTokens: 0, nodesUsed: 0 },
      ...workflowRunTablesForNewLife(run),
    },
    payload,
  );
}
