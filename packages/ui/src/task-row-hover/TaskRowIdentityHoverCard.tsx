import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Cloud, Folder, FolderGit2, GitBranch } from "lucide-react";
import type { GitRepositorySummary, PixCodeTaskMeta } from "@pixcode/shared";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card.js";
import { cn } from "@/components/lib/utils.js";
import { resolveGitBranchTriggerLabel } from "@/git-branch-switcher/display.js";
import {
  useBaseWorkspaceServices,
  useWorkspaceServicesResolution,
} from "@/hooks/useWorkspaceServices.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { getTaskChangeSummary } from "@/lib/taskChangeSummary.js";
import { formatWorktreeLabel } from "@/managed-worktrees/index.js";
import { RemoteTaskDeviceLabel } from "@/remote-connection/RemoteTaskDeviceLabel.js";
import type { TaskRowIdentityHoverCardProps } from "@/task-row-hover/contract.js";
import { WorkspaceContextPath } from "@/WorkspaceHeaderSections/WorkspaceContextPath.js";
import { WorkspaceLastActivity } from "@/WorkspaceHeaderSections/WorkspaceLastActivity.js";
import { formatWorkspaceContextPath } from "@/WorkspaceHeaderSections/workspaceContextPathFormat.js";

const HOVER_OPEN_DELAY_MS = 300;
const CHANGE_PARTS_EMPTY: string[] = [];

type WorkspaceServiceAccessor = ReturnType<typeof useBaseWorkspaceServices>;

/**
 * Session row hover card: Both local and remote tasks show the task's own directory, recent activity, and HEAD.
 *
 * The content is mounted after opening, so Git/remote home query only occurs when the user is actually staying; the snapshot is discarded when closing,
 * Do not write the row's hover state to the task or workspace store.
 */
export function TaskRowIdentityHoverCard({
  task,
  workspaceLabel,
  remoteSessionId,
  disabled = false,
  children,
}: TaskRowIdentityHoverCardProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLAnchorElement>(null);
  const detailsRef = useRef<HTMLDivElement>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const overDetails = useRef(false);

  const changeOpen = (next: boolean) => {
    clearTimeout(openTimer.current);
    setOpen(next);
  };
  const scheduleOpen = () => {
    // Focus/pointer events within menus and rows will be triggered continuously; only one open task will be retained to avoid the old timer popping up again after leaving.
    clearTimeout(openTimer.current);
    openTimer.current = setTimeout(() => setOpen(true), HOVER_OPEN_DELAY_MS);
  };
  const containsPointerTarget = (next: EventTarget | null) =>
    next instanceof Node &&
    Boolean(triggerRef.current?.contains(next) || detailsRef.current?.contains(next));
  const leave = (event: PointerEvent<HTMLElement>) => {
    event.preventDefault();
    if (containsPointerTarget(event.relatedTarget)) return;
    changeOpen(false);
  };
  useEffect(() => {
    // When the session is replaced, state changes are disabled, or the row is unloaded, the old floating layer cannot be brought to the next row.
    clearTimeout(openTimer.current);
    setOpen(false);
    overDetails.current = false;
    return () => clearTimeout(openTimer.current);
  }, [disabled, task.taskId, task.workspaceIdentity, task.workspacePath]);

  if (disabled) return children;

  return (
    <HoverCard open={open} onOpenChange={changeOpen}>
      <HoverCardTrigger
        asChild
        ref={triggerRef}
        onPointerEnter={(event) => {
          event.preventDefault();
          // Touch screen clicks will also synthesize pointerenter; only allow mouse/trackpad entry to open.
          if (event.pointerType !== "touch") scheduleOpen();
        }}
        onPointerLeave={leave}
        onFocus={(event) => {
          event.preventDefault();
          // Clicking on the conversation row will also focus; only the keyboard focus will open the card to avoid leaving a floating layer after clicking.
          if (event.target.matches(":focus-visible")) scheduleOpen();
        }}
        onBlur={(event) => {
          event.preventDefault();
          if (containsPointerTarget(event.relatedTarget)) return;
          // Clicking on card text defocuses the row but does not give it new focus; retains selection and copying while still within the card.
          if (event.relatedTarget || !overDetails.current) changeOpen(false);
        }}
      >
        {children}
      </HoverCardTrigger>
      {open ? (
        <HoverCardContent
          ref={detailsRef}
          data-testid="task-row-details"
          role="tooltip"
          side="right"
          align="start"
          onPointerEnter={(event) => {
            event.preventDefault();
            overDetails.current = true;
            clearTimeout(openTimer.current);
          }}
          onPointerLeave={(event) => {
            overDetails.current = false;
            leave(event);
          }}
          onContextMenu={(event) => {
            // Portal only changes the DOM position, React synthetic events will still bubble up to the outer layer of TaskList
            // ContextMenuTrigger; not intercepting it will cause Radix to eat up the native right-click menu, and the path cannot be copied in the card.
            event.stopPropagation();
          }}
          // Narrow screens and long paths cannot break the floating layer: press Radix to shrink the available width and scroll internally.
          className={cn(
            "w-80 max-w-(--radix-hover-card-content-available-width) rounded-xl p-0 text-ui-sm",
            "before:absolute before:inset-y-0 before:w-1 data-[side=right]:before:-left-1",
          )}
        >
          <TaskRowIdentityDetails
            task={task}
            workspaceLabel={workspaceLabel}
            remoteSessionId={remoteSessionId}
          />
        </HoverCardContent>
      ) : null}
    </HoverCard>
  );
}

/**
 * Local tasks and remote tasks use different service sources: local tasks must be pinned to base services,
 * A remote session cannot be inherited because a remote tab with the same path is active.
 */
function TaskRowIdentityDetails({
  task,
  workspaceLabel,
  remoteSessionId,
}: {
  task: PixCodeTaskMeta;
  workspaceLabel: string;
  remoteSessionId?: string;
}) {
  return task.workspaceIdentity?.trim() ? (
    <RemoteTaskRowIdentityDetails
      task={task}
      workspaceLabel={workspaceLabel}
      remoteSessionId={remoteSessionId}
    />
  ) : (
    <LocalTaskRowIdentityDetails task={task} workspaceLabel={workspaceLabel} />
  );
}

function LocalTaskRowIdentityDetails({
  task,
  workspaceLabel,
}: {
  task: PixCodeTaskMeta;
  workspaceLabel: string;
}) {
  const services = useBaseWorkspaceServices();
  const branchLabel = useGitBranchLabel(task, services, true);
  const taskCwd = task.cwd ?? task.workspacePath;
  return (
    <TaskRowIdentityDetailsBody
      task={task}
      workspaceLabel={workspaceLabel}
      isRemote={false}
      pathNode={<LocalWorkspaceContextPath path={taskCwd} services={services} />}
      branchLabel={branchLabel}
    />
  );
}

function RemoteTaskRowIdentityDetails({
  task,
  workspaceLabel,
  remoteSessionId,
}: {
  task: PixCodeTaskMeta;
  workspaceLabel: string;
  remoteSessionId?: string;
}) {
  const { services, rpcReady } = useWorkspaceServicesResolution(
    task.workspacePath,
    remoteSessionId,
    task.workspaceIdentity,
  );
  const branchLabel = useGitBranchLabel(task, services, rpcReady);
  const taskCwd = task.cwd ?? task.workspacePath;
  return (
    <TaskRowIdentityDetailsBody
      task={task}
      workspaceLabel={workspaceLabel}
      isRemote
      pathNode={
        rpcReady ? (
          <WorkspaceContextPath
            // The worktree task displays its own cwd and does not use the project home directory.
            workspacePath={taskCwd}
            workspaceIdentity={task.workspaceIdentity}
            remoteSessionId={remoteSessionId}
          />
        ) : (
          // Do not abbreviate home when disconnecting to avoid sending system.info to the disconnection agent.
          <RawWorkspaceContextPath path={taskCwd} />
        )
      }
      branchLabel={branchLabel}
    />
  );
}

function TaskRowIdentityDetailsBody({
  task,
  workspaceLabel,
  isRemote,
  pathNode,
  branchLabel,
}: {
  task: PixCodeTaskMeta;
  workspaceLabel: string;
  isRemote: boolean;
  pathNode: ReactNode;
  branchLabel: string | null;
}) {
  const { intl } = usePixCodeIntl();
  const changeSummary = getTaskChangeSummary(task);
  const changeParts = changeSummary ? formatChangeParts(changeSummary) : CHANGE_PARTS_EMPTY;
  return (
    <div className="@container/task-row-details max-h-(--radix-hover-card-content-available-height) overflow-y-auto p-3">
      <div className="flex min-w-0 items-start gap-2">
        <TaskRowIdentityIcon task={task} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="min-w-0 break-words [overflow-wrap:anywhere]">
            {formatWorktreeLabel(intl, task.worktreeRoot) ?? workspaceLabel}
          </span>
          {isRemote ? <RemoteTaskDeviceLabel task={task} /> : null}
          {pathNode}
        </span>
      </div>
      <div className="mt-3 flex min-w-0 flex-col gap-3">
        <WorkspaceLastActivity task={task} />
        {branchLabel ? (
          <span
            data-task-row-branch="true"
            className="flex min-w-0 items-center gap-2 border-t border-border/50 pt-3"
          >
            <GitBranch aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 break-words [overflow-wrap:anywhere]">{branchLabel}</span>
          </span>
        ) : null}
        {changeParts.length > 0 ? (
          <span className="flex min-w-0 items-center gap-1 border-t border-border/50 pt-3">
            {changeParts.map((part) => (
              <span
                key={part}
                className={part.startsWith("+") ? "text-diff-added" : "text-diff-removed"}
              >
                {part}
              </span>
            ))}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** The local path explicitly uses the home of base services and does not go through the workspace service inferred by active tabs. */
function LocalWorkspaceContextPath({
  path,
  services,
}: {
  path: string;
  services: WorkspaceServiceAccessor;
}) {
  const [home, setHome] = useState<string | undefined>(undefined);
  useEffect(() => {
    let disposed = false;
    void services.systemService.info().then(
      (info) => {
        if (!disposed) setHome(info.homedir);
      },
      () => {},
    );
    return () => {
      disposed = true;
    };
  }, [services]);
  return <RawWorkspaceContextPath path={formatWorkspaceContextPath(path, home)} />;
}

function RawWorkspaceContextPath({ path }: { path: string }) {
  return (
    <span
      data-workspace-context-path=""
      className="min-w-0 break-words text-ui-sm font-normal text-foreground-subtle [overflow-wrap:anywhere]"
    >
      {path}
    </span>
  );
}

function useGitBranchLabel(
  task: PixCodeTaskMeta,
  services: WorkspaceServiceAccessor,
  enabled: boolean,
): string | null {
  const { intl } = usePixCodeIntl();
  const [summary, setSummary] = useState<GitRepositorySummary | null>(null);
  const gitWorkspacePath = task.cwd ?? task.workspacePath;
  useEffect(() => {
    setSummary(null);
    // Git is not queried when the remote is not connected, nor is a connection actively established; the card retains known labels, paths, and activity times.
    if (!enabled) return;
    let disposed = false;
    void services.gitService.getRepositorySummary({ workspacePath: gitWorkspacePath }).then(
      (next) => {
        if (!disposed) setSummary(next);
      },
      () => {
        // If Git is unavailable, the directory has been deleted or is remotely disconnected, the status will be empty; hover prompts cannot amplify read-only query failures into errors.
      },
    );
    return () => {
      disposed = true;
    };
  }, [enabled, gitWorkspacePath, services]);

  if (!summary?.isGitAvailable || !summary.isRepository) return null;
  return resolveGitBranchTriggerLabel({
    headRefType: summary.headRefType,
    currentBranchName: summary.branchName,
    detachedLabel: intl.formatMessage({ id: "git.head.detached" }),
    fallbackLabel: intl.formatMessage({ id: "git.branchSwitcher.label" }),
  });
}

function TaskRowIdentityIcon({ task }: { task: PixCodeTaskMeta }) {
  if (task.workspaceIdentity?.trim()) {
    return <Cloud aria-hidden="true" className="mt-0.5 size-4 shrink-0" />;
  }
  if (task.worktreeRoot) {
    return <FolderGit2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />;
  }
  return <Folder aria-hidden="true" className="mt-0.5 size-4 shrink-0" />;
}

function formatChangeParts(summary: ReturnType<typeof getTaskChangeSummary>): string[] {
  if (!summary) return CHANGE_PARTS_EMPTY;
  const parts: string[] = [];
  if (summary.added > 0) parts.push(`+${summary.added}`);
  if (summary.removed > 0) parts.push(`-${summary.removed}`);
  return parts;
}
