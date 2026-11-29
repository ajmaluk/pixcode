import { memo, useCallback, useEffect, useState } from "react";
import type { PixCodeAgentRuntimeExitedEvent } from "@pixcode/services";
import { resolveWorkspaceKey } from "@pixcode/shared";
import { useServices } from "@/hooks/useServices.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

/**
 * The background runtime (app-server) of the current workspace recently exited unexpectedly.
 *
 * Just for display: when the process crashes, the CLI has no time to write the final state, and the closing of the round and subagent is given by the CLI projection after reconnection
 * (apps/pixcode-cli/docs/design/v2/tool/07-subagent.md "Agent left over from the previous generation runtime"), the session is not rewritten here
 * Status, which only tells the user what happened. The event does not exist in the service interface of mobile phone remote control and is not displayed.
 */
export function useAgentRuntimeExitNotice(target: {
  workspacePath: string;
  workspaceIdentity?: string;
}): { exit: PixCodeAgentRuntimeExitedEvent | null; dismiss: () => void } {
  const { pixcodeAgentService } = useServices();
  const [exit, setExit] = useState<PixCodeAgentRuntimeExitedEvent | null>(null);
  // The same caliber as when services publish events: identity takes precedence, otherwise the path.
  const workspaceKey = resolveWorkspaceKey(target);
  useEffect(() => {
    setExit(null);
    const subscription = pixcodeAgentService.onAgentRuntimeExited?.((event) => {
      if (event.workspaceKey === workspaceKey) setExit(event);
    });
    return () => subscription?.dispose();
  }, [workspaceKey, pixcodeAgentService]);
  const dismiss = useCallback(() => setExit(null), []);
  return { exit, dismiss };
}

export interface AgentRuntimeExitBannerProps {
  exit: PixCodeAgentRuntimeExitedEvent;
  onDismiss: () => void;
}

/**
 * The same non-blocking prompt as PendingCommandRecoveryBanner, only explaining the reason. When reconnection fails, the pane changes to the subscription error panel.
 * The banner is displayed with it, "Reconnect" uses the button on the error panel, and there is no second one here.
 */
export const AgentRuntimeExitBanner = memo(function AgentRuntimeExitBanner({
  exit,
  onDismiss,
}: AgentRuntimeExitBannerProps) {
  const { intl } = usePixCodeIntl();
  return (
    <div
      role="status"
      data-testid="agent-runtime-exit-banner"
      data-exit-cause={exit.cause ?? "unknown"}
      className="mb-3 flex w-full shrink-0 flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-ui-base text-foreground backdrop-blur-md"
    >
      <p className="min-w-0 flex-1">
        {intl.formatMessage({
          id:
            exit.cause === "native_out_of_memory"
              ? "chat.runtimeExit.outOfMemory"
              : "chat.runtimeExit.generic",
        })}
      </p>
      <button
        type="button"
        className="shrink-0 rounded-md px-2 py-1 text-foreground-subtle hover:bg-hover"
        onClick={onDismiss}
      >
        {intl.formatMessage({ id: "chat.runtimeExit.dismiss" })}
      </button>
    </div>
  );
});
