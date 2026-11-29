import type { CSSProperties, ReactNode } from "react";
import {
  ArrowUpRightIcon,
  CircleCheckIcon,
  CircleHelpIcon,
  CircleXIcon,
  LoaderCircle,
  TerminalIcon,
} from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { LaneClass, StepRunStatus } from "@/components/workflow-graph/types.js";
import { WorkflowAgentFace, agentColor } from "@/components/workflow-timeline/WorkflowAgentFace.js";

export { agentColor, avatarColor } from "@/components/workflow-timeline/WorkflowAgentFace.js";

/**
 * Subagent Pills: Colored Avatar +
 * Name + status mark on the right. It's all under the card's station and in the rows on the sidebar - there's only one pill for the same characteristic.
 *
 * The avatar is a tile face (`WorkflowAgentFace`): the body color is taken from the nine-color ring according to the agent number, and the expression reads status.
 * The workspace has no identity, so no color, just the terminal glyph. `pending` is the same as stateless per-pixel (invariant 3):
 * No markings, name in subdued color, face asleep.
 *
 * When it can be opened (`open` is present), the whole pill is a button: hover and land four things at the same time (the background color is raised one level, the avatar hue is
 * Inner stroke, enlarge and deepen the avatar, ↗ in the tail groove to replace the status mark), click to directly open the transcript of that sub-agent. No
 * Open pills have no hover state; `inertTitle` explains why.
 *
 * The tail slot (`wf-pill-tail`) is a 14px space shared by the status mark and ↗: the two are stacked in the same cell, and the mark shrinks when hovering.
 * Arrow indent. So the status markers of the subagent pill and the script pill fall on the same right edge - ↗ never takes its own place
 * (↗ The space cannot be occupied when invisible: otherwise the mark of the sub-agent will be one space to the left of the work area).
 */

/** Lane glyph: The agent lane is a tile face (the number is fixed color, the status is fixed expression), and the workspace/unresolved lane is an icon. */
export function LaneGlyph({
  laneClass,
  className,
  avatarIndex,
  name,
  status,
}: {
  laneClass: LaneClass;
  className?: string;
  name: string;
  avatarIndex?: number | undefined;
  status?: StepRunStatus | undefined;
}) {
  if (laneClass === "agent") {
    return (
      <WorkflowAgentFace
        avatarIndex={avatarIndex}
        className={className}
        name={name}
        status={status}
        showCompletionMark={status === "done"}
      />
    );
  }
  const Glyph = laneClass === "workspace" ? TerminalIcon : CircleHelpIcon;
  return <Glyph aria-hidden className={className} />;
}

/** Status marks: circle/check/cross; `pending` and undefined are not marked. The new marker pops in when the state changes; it gives way to ↗ when the openable pill is hovered. */
export function PillStatusMark({ status }: { status: StepRunStatus | undefined }) {
  const { intl } = usePixCodeIntl();
  if (status === undefined || status === "pending") return null;
  const label = intl.formatMessage({ id: `chat.toolCall.workflow.graph.status.${status}` });
  return (
    <span
      aria-label={label}
      className={cn(
        "wf-mark flex size-3.5 shrink-0 items-center justify-center",
        // Use a neutral color for the running ring to avoid normal loading being read as a warning.
        status === "running" && "text-foreground-subtle",
        status === "done" && "text-foreground-subtle",
        status === "failed" && "text-destructive",
      )}
      data-testid="workflow-pill-status"
      key={status}
      role="img"
      title={label}
    >
      {status === "running" ? (
        <LoaderCircle aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />
      ) : status === "done" ? (
        <CircleCheckIcon aria-hidden className="size-3.5" />
      ) : (
        <CircleXIcon aria-hidden className="size-3.5" />
      )}
    </span>
  );
}

/** Wiring when the pill is openable: click callback, accessibility label, testid and data attribute of ↗ (the sidebar row pins the instance with them). */
export interface WorkflowAgentPillOpen {
  onOpen: () => void;
  label: string;
  testId?: string;
  data?: Record<`data-${string}`, string>;
}

export function WorkflowAgentPill({
  children,
  avatarIndex,
  className,
  enterDelayMs,
  inertTitle,
  laneClass,
  name,
  open,
  size = "md",
  status,
  title,
  trailing,
}: {
  avatarIndex?: number | undefined;
  /** Admission delay (a column of pills lands one after another, each one misses 30 ms); absence means immediate. */
  enterDelayMs?: number;
  /** Localized display name (runtime name > lane display name). */
  name: string;
  laneClass: LaneClass;
  status: StepRunStatus | undefined;
  title?: string;
  className?: string;
  /** The presence of the entire pill is the button (the presence of the callback is the gate). */
  open?: WorkflowAgentPillOpen;
  /** Prompt when it cannot be opened ("Session records will not be available until the subagent is started"); return title / name when absent. */
  inertTitle?: string;
  /** Ancillary information (activity and count of sidebar rows) after the name and before the status tag. */
  children?: ReactNode;
  /** The control after the status mark. */
  trailing?: ReactNode;
  /** `row` (24 px, no background when still, only becomes a pill when hovering) for the two columns of the side panel list; default 32 px. */
  size?: "md" | "row";
}) {
  const { intl } = usePixCodeIntl();
  const tinted = laneClass === "agent";
  const completedAgent = tinted && status === "done";
  // Delayed entries must be filled backwards: keep the starting frame during the waiting period, otherwise the pill will be fully displayed first and then flash again to enter again.
  // Not using both:forwards will leave the transform on the element.
  const style = {
    ...(tinted ? { "--wf-avatar": agentColor(avatarIndex, name) } : {}),
    ...(enterDelayMs === undefined || enterDelayMs <= 0
      ? {}
      : { animationDelay: `${enterDelayMs}ms`, animationFillMode: "backwards" as const }),
  } as CSSProperties;
  const settled = status !== undefined && status !== "pending";
  const hasMark = settled && !completedAgent;
  const hasTail = hasMark || open !== undefined;
  const Root = open === undefined ? "span" : "button";
  const body = (
    <>
      <LaneGlyph
        laneClass={laneClass}
        name={name}
        avatarIndex={avatarIndex}
        status={status}
        className={cn(
          "shrink-0",
          size === "row" ? "size-3.5" : "size-4",
          tinted ? "text-[var(--wf-avatar)]" : "text-foreground-subtle",
        )}
      />
      <span
        className={cn(
          "wf-pill-name min-w-0 flex-1 truncate",
          settled ? "text-foreground" : "text-foreground-subtle",
        )}
      >
        {name}
      </span>
      {children}
      {completedAgent ? (
        <span className="sr-only">
          {intl.formatMessage({ id: "chat.toolCall.workflow.graph.status.done" })}
        </span>
      ) : null}
      {hasTail ? (
        <span
          className="wf-pill-tail grid size-3.5 shrink-0 place-items-center [&>*]:col-start-1 [&>*]:row-start-1"
          data-testid="workflow-pill-tail"
        >
          {/* The agent completion check has been moved to the corner of the avatar, and only the details entry remains at the end. */}
          {hasMark ? <PillStatusMark status={status} /> : null}
          {open === undefined ? null : (
            <span
              aria-hidden
              className="wf-pill-go flex size-3.5 items-center justify-center text-foreground-subtlest"
              data-testid={open.testId ?? "workflow-pill-open"}
              {...open.data}
            >
              <ArrowUpRightIcon className="size-3.5" />
            </span>
          )}
        </span>
      ) : null}
      {trailing}
    </>
  );
  return (
    <Root
      aria-label={open?.label}
      className={cn(
        "wf-pill wf-agent-pill wf-arrive flex rounded-full min-w-0 items-center",
        size === "row"
          ? "h-6 gap-1.5 pl-1 pr-1.5 text-ui-sm"
          : "h-8 gap-2 bg-surface pl-2 pr-2.5 text-ui-sm",
        open !== undefined &&
          "wf-pill-open cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
        className,
      )}
      data-agent-open={open === undefined ? undefined : "true"}
      data-agent-status={status ?? "pending"}
      data-pill-size={size}
      data-testid="workflow-agent-pill"
      onClick={open?.onOpen}
      style={style}
      title={open === undefined ? (inertTitle ?? title ?? name) : (title ?? name)}
      {...(open === undefined ? {} : { type: "button" as const })}
    >
      {body}
    </Root>
  );
}
