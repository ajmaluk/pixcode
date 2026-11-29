import type { Hook } from "@pixcode/shared";
import { CircleAlert } from "lucide-react";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

/** Keep the same judgment as the Trust button in the HooksList row to avoid risk prompts from forming a second set of review status. */
export function requiresWorkspaceHookTrust(hook: Hook): boolean {
  return Boolean(hook.workspaceHook) && hook.workspaceHook?.trustState !== "trusted_persistent";
}

export function hasWorkspaceHooksRequiringReview(hooks: readonly Hook[]): boolean {
  return hooks.some(requiresWorkspaceHookTrust);
}

export function shouldShowWorkspaceHookTrustNotice({
  hooks,
  loadedWorkspaceKey,
  rpcReady,
  targetWorkspaceKey,
}: {
  hooks: readonly Hook[];
  loadedWorkspaceKey: string | null;
  rpcReady: boolean;
  targetWorkspaceKey: string | null;
}): boolean {
  // hooksStore is a singleton. After switching workspace, the connection phase may still retain the previous one.
  // workspace hooks. The security prompt is only allowed to be displayed when the current target is ready and the snapshot key matches.
  // Avoid attributing risk from A to B being connected.
  return (
    rpcReady &&
    targetWorkspaceKey !== null &&
    loadedWorkspaceKey === targetWorkspaceKey &&
    hasWorkspaceHooksRequiringReview(hooks)
  );
}

/**
 * Only the risk description for the current scope is displayed; auditing, navigation, and switch interaction are still the responsibility of existing components.
 * worktreeSourcePath: Settings page When a managed worktree discovery statement indicates that the trust record is shared with the source repository (D23).
 */
export function WorkspaceHookTrustNotice({
  hooks,
  worktreeSourcePath,
}: {
  hooks: readonly Hook[];
  worktreeSourcePath?: string;
}) {
  const { intl } = usePixCodeIntl();

  if (!hasWorkspaceHooksRequiringReview(hooks)) return null;

  return (
    <div
      role="note"
      data-testid="workspace-hook-trust-notice"
      className="flex w-full items-start gap-3 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-ui-base text-foreground"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
      <div className="flex min-w-0 flex-col gap-1">
        <p>{intl.formatMessage({ id: "settings.hooks.review.notice" })}</p>
        {worktreeSourcePath ? (
          <p
            data-testid="workspace-hook-worktree-notice"
            className="break-words text-ui-sm text-foreground-subtle"
          >
            {intl.formatMessage(
              { id: "settings.hooks.review.worktreeNotice" },
              { path: worktreeSourcePath },
            )}
          </p>
        ) : null}
      </div>
    </div>
  );
}
