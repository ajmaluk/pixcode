/**
 * Whether the review has just ended (the transition of "with review → without review").
 *
 * The Runtime's Trust mutation may come from another capable attachment; when auditing settled
 * The store will clear binding, so this transition can be used to make up for a static Trust snapshot refresh.
 *
 * You can't just judge "there is currently no review": it is also true when it is mounted for the first time, and will be triggered once after initialize
 * Load excess and compete with it.
 */
export function didWorkspaceHookReviewSettle(input: {
  previousInteractionId: string | undefined;
  currentInteractionId: string | undefined;
}): boolean {
  return input.previousInteractionId !== undefined && input.currentInteractionId === undefined;
}

/**
 * reasonCode → i18n key mapping.
 *
 * When the command is rejected, the inline Trust/revoke directly replaces the original reasonCode
 * (such as workspace_hooks_review_superseded) is rendered to the user - unreadable by both Chinese and English users.
 * Missing key will render the original id to the interface. Centralized mapping here, unknown code falls back to
 * Generic "operation denied" instead of raw id to avoid leaking internal enumeration literals.
 */
const WORKSPACE_HOOK_REASON_CODE_MESSAGE_IDS: Record<string, string> = {
  workspace_hooks_review_superseded: "settings.hooks.review.reason.review_superseded",
  workspace_hooks_snapshot_mismatch: "settings.hooks.review.reason.snapshot_mismatch",
  workspace_hooks_bundle_changed: "settings.hooks.review.reason.bundle_changed",
  workspace_hooks_config_unreadable: "settings.hooks.review.reason.config_unreadable",
  workspace_hooks_config_write_failed: "settings.hooks.review.reason.config_write_failed",
  workspace_hooks_config_rebuild_failed: "settings.hooks.review.reason.config_rebuild_failed",
  workspace_hooks_trust_store_corrupt: "settings.hooks.review.reason.trust_store_corrupt",
  workspace_hooks_blocked_by_policy: "settings.hooks.review.reason.blocked_by_policy",
  workspace_hooks_policy_requires_pretrust: "settings.hooks.review.reason.policy_requires_pretrust",
  workspace_hooks_interaction_timeout: "settings.hooks.review.reason.interaction_timeout",
  workspace_hooks_require_trust_capable_host: "settings.hooks.review.reason.host_unavailable",
  workspace_hook_script_unavailable: "settings.hooks.review.scriptUnavailable",
};

const WORKSPACE_HOOK_REASON_CODE_FALLBACK_ID = "settings.hooks.review.reason.rejected";

export function resolveWorkspaceHookReasonCodeMessageId(reasonCode: string | undefined): string {
  if (!reasonCode) return WORKSPACE_HOOK_REASON_CODE_FALLBACK_ID;
  return (
    WORKSPACE_HOOK_REASON_CODE_MESSAGE_IDS[reasonCode] ?? WORKSPACE_HOOK_REASON_CODE_FALLBACK_ID
  );
}

/**
 * Determines whether a rejected command should converge silently (without showing an error to the user).
 *
 * When an inline Trust button is double-clicked, a new commandId is generated for each click.
 * The first click is successful and the audit flow is terminated (store clear binding); the commandId of the second click
 * For flows that are verified as terminated, workspace_hooks_review_superseded is returned. The panel cannot treat it as
 * Real errors are shown to the user - while the user intent is successful, the error copy is confusing and trains us to
 * True superseded error reporting distrust.
 *
 * Determination rule: only when rejection is a superseded class **and** there is no live pending binding locally
 * (That is, the review has ended,binding has been clear/advance) was silent. for real superseded(during review
 * Bundle changes, binding is still pending, users need to re-review) must be displayed - hasLivePendingBinding
 * Not silent when true.
 *
 * This function is a pure function and does not read the store - hasLivePendingBinding is used by the caller after await is completed.
 * Store is retrieved from the current snapshot (see useWorkspaceHookInlineTrust).
 */
export function shouldSilenceStaleRejection(input: {
  reasonCode: string | undefined;
  hasLivePendingBinding: boolean;
}): boolean {
  if (input.reasonCode !== "workspace_hooks_review_superseded") return false;
  return !input.hasLivePendingBinding;
}
