import { resolveExecutionState, type ModelSelection } from "@pixcode/shared";
import { submissionModeSchema, type SubmissionMode } from "@pixcode/shared/pixcode-protocol-v4";
import type { ModelSelectionView } from "@pixcode/services";
import { validateModelSelectionOptions } from "@pixcode/provider";
import type { ModelSelectionState } from "@/hooks/useModelSelectionView.js";
import type { PixCodeUiError } from "@/lib/pixcodeUiError.js";

export interface ComposerSubmissionConfig {
  modelSelection: ModelSelection;
  mode: SubmissionMode;
  planEnabled: boolean;
}

/** The moment you click submit, freeze the Composer intention into the execution configuration of this Submission. */
export function createComposerSubmissionConfig(
  composer:
    | { mode?: string; planEnabled?: boolean; modelSelection?: ModelSelection }
    | null
    | undefined,
  view: ModelSelectionView | null,
): ComposerSubmissionConfig | null {
  // Read-only sub-session and SessionPane without Composer mounted do not provide drafts; there is no committable configuration in such scenarios.
  // You can't read undefined and crash the entire session area because of a render commit gate.
  if (!composer) {
    return null;
  }
  const selection = composer.modelSelection;
  const mode = submissionModeSchema.safeParse(composer.mode);
  const model =
    selection &&
    view?.providers
      .find((provider) => provider.providerId === selection.providerId)
      ?.models.find((candidate) => candidate.modelId === selection.modelId);
  if (!mode.success || !selection || !model || !validateModelSelectionOptions(model, selection).ok)
    return null;
  // Do not read the Session or display aliases; copy all selection leaves to prevent the user from changing this request after await.
  return Object.freeze({
    mode: mode.data === "plan" ? "build" : mode.data,
    planEnabled: resolveExecutionState(composer).planEnabled,
    modelSelection: Object.freeze({
      providerId: selection.providerId,
      modelId: selection.modelId,
      options: Object.freeze({ reasoningLevel: selection.options!.reasoningLevel! }),
    }),
  });
}

/** Stable code shared with CLI old protocol rejection, restoreWarning; ChatErrorBanner is localized according to it. */
export const SESSION_MODEL_UNAVAILABLE_ERROR_CODE = "PIXCODE_RUNTIME_MODEL_UNAVAILABLE";

/** There are three reasons why the original selection of the session cannot resolve the executable model in the current Registry view; the stall problem does not belong to "model unavailable". */
const SESSION_MODEL_UNAVAILABLE_ISSUES = new Set<ModelSelectionView["selectionIssue"]>([
  "provider-not-found",
  "model-not-found",
  "account-connection-unavailable",
]);

export interface SessionModelUnavailable {
  /**
   * Close fingerprint = failure reason + session original selection identity. After the user closes the banner, the same choice and the same reason will no longer pop up again.
   * (Irrelevant changes such as catalog revision are not affected); re-evaluate after changing the choice or changing the reasons.
   * Bug root cause: The fingerprint once only contained the reason. After turning off the banner of model A and then selecting B and B again, the banner was swallowed up by the old record when it failed due to the same reason.
   * Send is disabled again without explanation, reproducing the silent blocking that was meant to be resolved.
   */
  key: string;
  error: PixCodeUiError;
}

/**
 * Whether the session-resident model is no longer in the current Registry view.
 *
 * Root cause of the bug: After the trial package expires, the event ends, or the account is switched, the account provider is removed from the Registry, and the session is still bound to the old selection.
 * Model Selection View only parses out `selectionIssue` and `effectiveSelection` as null for the original selection of the session, so
 * Composer's draftConfig has no model, and the submission access control silently returns null: the send button and enter are invalid, and the toolbar returns
 * The "select model" occupies space without any explanation. The user thinks it is "stuck" or "cannot be sent."
 * Here we directly reuse the selectionIssue that View has calculated (the only source, the same as the clearing of draftConfig), no longer
 * Do another directory comparison and do not add a new protocol status. Only pre-existing sessions are evaluated: an empty selection for drafts is determined by
 * useDraftModelReadinessGate is responsible; when the view is not ready, "not yet loaded" cannot be mistakenly reported as "invalid".
 */
export function resolveSessionModelUnavailable(params: {
  sessionId: string | null;
  /** Session original selection (parsed input of View); when effectiveSelection fails, it is the parsed result, not it, that is null. */
  modelSelection: ModelSelection | undefined;
  modelSelectionState: ModelSelectionState;
}): SessionModelUnavailable | null {
  const { sessionId, modelSelection, modelSelectionState } = params;
  if (!sessionId || !modelSelection || modelSelectionState.status !== "ready") return null;
  const issue = modelSelectionState.view.selectionIssue;
  if (!issue || !SESSION_MODEL_UNAVAILABLE_ISSUES.has(issue)) return null;
  return {
    key: `${issue}:${modelSelection.providerId}/${modelSelection.modelId}`,
    error: {
      code: SESSION_MODEL_UNAVAILABLE_ERROR_CODE,
      message: `The session model selection is unavailable in the current model registry (${issue}).`,
    },
  };
}
