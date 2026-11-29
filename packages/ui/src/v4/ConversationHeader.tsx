import { memo } from "react";
import {
  TID_V4_PANE_WORKSPACE_BADGE,
  TID_V4_SESSION_TITLE,
  TID_V4_SPLIT_CLOSE,
} from "@pixcode/shared/test-ids";
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { runUserAction } from "@/lib/userActionTelemetry.js";

/** Home logos across workspace panes (multipath logos across workspace sessions are expanded here in the future). */
export interface PaneWorkspaceBadge {
  /** Display name (workspacePath basename). */
  label: string;
  /** Full path (tooltip). */
  workspacePath: string;
  /** Remote workspace (SSH/WSL/Docker) identification. */
  remote: boolean;
}

export interface ConversationHeaderProps {
  /** meta.title; only as a test/observable projection, no placeholder header is rendered. */
  title: string;
  /** Close this pane (only delivered to non-primary pane; close pane ≠ stop session). */
  onClosePane?: () => void;
  /** Attribution logo across workspace panes (issued when pane workspace ≠ shell current workspace). */
  workspaceBadge?: PaneWorkspaceBadge;
}

/**
 * Pane chrome: does not occupy the layout height, only suspends the workspace logo and closes the entrance (the split entrance is offline).
 * The title data node is retained for E2E to read the projection but not restore the old bars.
 */
function ConversationHeaderImpl({ title, onClosePane, workspaceBadge }: ConversationHeaderProps) {
  const { intl } = usePixCodeIntl();
  const hasFloatingActions = Boolean(workspaceBadge) || Boolean(onClosePane);

  return (
    <>
      <span data-testid={TID_V4_SESSION_TITLE} data-title={title} className="sr-only" />
      {hasFloatingActions ? (
        <div
          data-v4-pane-actions="floating"
          className="pointer-events-none absolute left-2 top-2 z-20 flex max-w-[calc(100%-1rem)] items-center gap-1"
        >
          {workspaceBadge ? (
            <span
              data-testid={TID_V4_PANE_WORKSPACE_BADGE}
              data-remote={workspaceBadge.remote ? "true" : "false"}
              title={workspaceBadge.workspacePath}
              className="pointer-events-auto flex h-7 max-w-[10rem] shrink items-center gap-1 rounded-md border border-[var(--color-border)] bg-[var(--color-popover)] px-2 font-mono text-ui-base text-[var(--color-foreground-subtle)] shadow-md"
            >
              <span className="truncate">{workspaceBadge.label}</span>
              {workspaceBadge.remote ? (
                <span className="shrink-0">{intl.formatMessage({ id: "v4Pane.remote" })}</span>
              ) : null}
            </span>
          ) : null}
          {onClosePane ? (
            <Button
              type="button"
              variant="outline"
              size="icon-md"
              data-testid={TID_V4_SPLIT_CLOSE}
              onClick={() =>
                runUserAction({
                  input: { featureId: "task.layout", action: "close_pane", trigger: "button" },
                  operation: onClosePane,
                  completed: { resultSource: "local_commit" },
                  failureStage: "pane_close",
                })
              }
              title={intl.formatMessage({ id: "v4Pane.closePaneTitle" })}
              aria-label={intl.formatMessage({ id: "v4Pane.closePane" })}
              className="pointer-events-auto bg-[var(--color-popover)] shadow-md"
            >
              <XIcon className="size-4" />
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

export const ConversationHeader = memo(ConversationHeaderImpl);
