import type { AgentRuntimeInternal } from "../internal.js";
import type { RegularTurnLoopState } from "../methods/turn-loop-state.js";
import { rebuildContextPrefix } from "../methods/context-refresh.js";
import { createTurnModel, sameModelSelection } from "../methods/turn-model.js";
import { getOffPeakModelBinding } from "./model-binding.js";
import { getOffPeakExecution } from "./runtime.js";

/** User acceptance only changes the ownership; the main wheel applies the new selection at the complete request boundary, and the sub-wheel does not call this hook. */
export function refreshOffPeakTurnAfterTakeover(
  runtime: AgentRuntimeInternal,
  state: RegularTurnLoopState,
): boolean {
  if (!state.offPeakExecutionId) return false;
  const execution = getOffPeakExecution(runtime);
  if (!execution?.lifecycle.ownedByUser || execution.executionId !== state.offPeakExecutionId)
    return false;
  const model = createTurnModel(runtime);
  getOffPeakModelBinding(state.subagentModelOverride?.requestDependencies)?.release();
  // Reason for repair: The Harness copy of Context Prefix is ​​generated according to the mid-conversation system capability of the request model;
  // When only changing state.model, the request after taking over still carries the copy of the idle model, which is inconsistent with the actual reminder channel.
  const selectionChanged = !sameModelSelection(state.model, model);
  state.model = model;
  if (selectionChanged) {
    state.turnRequestState.entries = rebuildContextPrefix(runtime, {
      model,
      turnRequestEntries: state.turnRequestState.entries,
    });
  }
  state.modelSelectionScope = undefined;
  state.subagentModelOverride = undefined;
  state.offPeakTaskId = undefined;
  state.offPeakExecutionId = undefined;
  return true;
}

export function isOffPeakUserTakeover(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "off_peak_user_takeover"
  );
}
