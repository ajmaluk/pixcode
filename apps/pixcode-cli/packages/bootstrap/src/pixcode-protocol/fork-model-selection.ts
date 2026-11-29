// Resident Selection derivation for session derivation (stable fork / pre-edit fork / auxiliary conversation).
// Extracted from v4-bridge: These functions are pure selection derivation, have nothing to do with gateway wiring, and require independent regression testing.
import type { ModelSelection } from "@pixcode/contracts";
import { isHighspeedProviderId } from "@pixcode/shared";

export function cloneModelSelection(
  selection: ModelSelection | undefined,
): ModelSelection | undefined {
  if (!selection) return undefined;
  return {
    providerId: selection.providerId,
    modelId: selection.modelId,
    ...(selection.options ? { options: { ...selection.options } } : {}),
  };
}

export function modelSelectionWithOptionFallback(
  selection: ModelSelection | undefined,
  fallback: ModelSelection | undefined,
): ModelSelection | undefined {
  if (!selection || !selection.providerId?.trim() || !selection.modelId?.trim())
    return fallback && cloneModelSelection(fallback);
  // Compatibility with old fork messages may lack reasoning; the output budget belongs to a single request, not to Selection.
  const reasoningLevel = selection.options?.reasoningLevel ?? fallback?.options?.reasoningLevel;
  return {
    providerId: selection.providerId,
    modelId: selection.modelId,
    ...(reasoningLevel !== undefined ? { options: { reasoningLevel } } : {}),
  };
}

/**
 * The initial resident Selection of the derived session: the selection on the fork point message is inherited first, and the accelerator card selection must be skipped.
 *
 * Bug root cause: The user/assistant message of the acceleration round records the real execution model of this round according to highspeed-card-spec §5
 * `account:*-highspeed-card`, that is a single round fact for `selectionScope=execution`, only with the same round
 * requestAuth is only valid in pairs (the acceleration wheel never overrides the session-resident Selection). The derived session directly inherits this message selection.
 * The child session resides on an acceleration provider that has no credentials and does not exist in the model list: the user sees "Accelerating session"
 * The original model was not brought over after the fork", and the sub-session will fail with ModelRequestAuthMissing for the first time. After skipping acceleration selection
 * Returns the parent session-resident Selection - it was the user's original model during acceleration (same caliber as §3 Rule 13).
 */
export function derivedSessionModelSelection(
  messageSelection: ModelSelection | undefined,
  sessionSelection: ModelSelection | undefined,
): ModelSelection | undefined {
  const inheritable =
    messageSelection && isHighspeedProviderId(messageSelection.providerId)
      ? undefined
      : messageSelection;
  return modelSelectionWithOptionFallback(inheritable, sessionSelection);
}
