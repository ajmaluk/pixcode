import { Box, Server, TerminalSquare } from "lucide-react";
import type { SourceServerTransportKind } from "@pixcode/shared";
import { cn } from "@/components/lib/utils.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import {
  resolveRemoteConnectionPresentation,
  type RemoteConnectionPresentation,
  type RemoteConnectionStatus,
} from "@/lib/remoteConnectionPresentation.js";
export { formatConnectionProfileTarget } from "@/lib/remoteConnectionPresentation.js";

export type RemoteConnectionDisplayStatus = RemoteConnectionStatus;

/**
 * The only source of color matching for connection types. The type token only expresses the connection type (DESIGN.md),
 * Type labels, type switching of new connection forms, and association labels are shared with candidate icon blocks (RDUX-27).
 */
export const REMOTE_KIND_PRESENTATION = {
  ssh: {
    Icon: Server,
    className: "border-remote-ssh-border bg-remote-ssh-surface text-remote-ssh-foreground",
    selectedClassName:
      "bg-remote-ssh-surface text-remote-ssh-foreground ring-1 ring-inset ring-remote-ssh-border",
    tileClassName: "bg-remote-ssh-surface text-remote-ssh-foreground",
  },
  wsl: {
    Icon: TerminalSquare,
    className: "border-remote-wsl-border bg-remote-wsl-surface text-remote-wsl-foreground",
    selectedClassName:
      "bg-remote-wsl-surface text-remote-wsl-foreground ring-1 ring-inset ring-remote-wsl-border",
    tileClassName: "bg-remote-wsl-surface text-remote-wsl-foreground",
  },
  docker: {
    Icon: Box,
    className: "border-remote-docker-border bg-remote-docker-surface text-remote-docker-foreground",
    selectedClassName:
      "bg-remote-docker-surface text-remote-docker-foreground ring-1 ring-inset ring-remote-docker-border",
    tileClassName: "bg-remote-docker-surface text-remote-docker-foreground",
  },
} as const;

/** Block of type icons to the left of the candidate list row. */
export function RemoteConnectionKindTile({ kind }: { kind: SourceServerTransportKind }) {
  const { Icon, tileClassName } = REMOTE_KIND_PRESENTATION[kind];
  return (
    <span
      aria-hidden="true"
      className={cn("flex size-8 shrink-0 items-center justify-center rounded-md", tileClassName)}
    >
      <Icon className="size-4" />
    </span>
  );
}

const BASE_TAG_CLASS_NAME =
  "inline-flex h-6 w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2 text-ui-xs font-semibold";

export function RemoteConnectionKindTag({
  kind,
  className,
}: {
  kind: SourceServerTransportKind;
  className?: string;
}) {
  const { intl } = usePixCodeIntl();
  const presentation = REMOTE_KIND_PRESENTATION[kind];
  const Icon = presentation.Icon;
  return (
    <span
      data-remote-connection-kind={kind}
      className={cn(BASE_TAG_CLASS_NAME, presentation.className, className)}
    >
      <Icon className="size-3" />
      {intl.formatMessage({ id: `remote.kind.${kind}` })}
    </span>
  );
}

export function RemoteConnectionStatusTag({
  status,
  presentation: supplied,
  className,
  compact = false,
  progressPercent,
}: {
  status?: RemoteConnectionDisplayStatus;
  presentation?: RemoteConnectionPresentation;
  className?: string;
  /** Only the short status (RDUX-13) is displayed in the device row of the settings page; the number of automatic recovery times is still retained, and full labels are displayed in other positions. */
  compact?: boolean;
  /** The known percentage of the ongoing operation, appended after the status text. */
  progressPercent?: number;
}) {
  const { intl } = usePixCodeIntl();
  const presentation = supplied ?? resolveRemoteConnectionPresentation({ state: status });
  const primaryMessageId =
    compact && !presentation.recovery ? presentation.shortMessageId : presentation.messageId;
  return (
    <span
      role="status"
      aria-atomic="true"
      data-remote-connection-status={presentation.status}
      className={cn(
        BASE_TAG_CLASS_NAME,
        presentation.foreground,
        presentation.surface,
        presentation.border,
        className,
      )}
    >
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", presentation.dot)} />
      {intl.formatMessage({ id: primaryMessageId })}
      {presentation.recovery ? (
        <>
          {" · "}
          <span>
            {intl.formatMessage(
              { id: presentation.recovery.shortMessageId },
              presentation.recovery.values,
            )}
          </span>
        </>
      ) : !compact && presentation.shortMessageId !== presentation.messageId ? (
        <>
          {" "}
          · <span>{intl.formatMessage({ id: presentation.shortMessageId })}</span>
        </>
      ) : null}
      {progressPercent !== undefined ? (
        <>
          {" "}
          <span className="tabular-nums">{progressPercent}%</span>
        </>
      ) : null}
    </span>
  );
}
