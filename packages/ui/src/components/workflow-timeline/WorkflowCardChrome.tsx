import type { ReactNode } from "react";
import { ChevronRightIcon, ListIcon, Maximize2Icon, Workflow } from "lucide-react";
import type { WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import { Button } from "@/components/ui/button.js";
import { cn } from "@/components/lib/utils.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import {
  RUN_STATUS_DOT,
  RUN_STATUS_TEXT,
  STATUS_DOT,
  readWorkflowRunStopReason,
  workflowRunStopReasonMessageId,
  isWorkflowRunSuperseded,
} from "@/components/workflow-graph/run-status-presentation.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

/**
 * The header and footer of the workflow card.
 *
 * Not going `ToolLayout`: its summary line is `inline-flex self-start`, and the right-aligned state cluster cannot be placed there. Header line:
 * Icon + category word + name, right light + status word + monospaced detail + [⤢] + chevron. There is no longer a rank band when the number of stations exceeds one column:
 * Invisibly standing on the edge of the timeline itself.
 */
export const WORKFLOW_CARD_ICON = <Workflow className="size-4 shrink-0 text-foreground-subtle" />;

/** Category words connected to run: The same run must have the same name on the card, end summary, notification, and details page. */
export const WORKFLOW_RUN_KIND_ID: Record<WorkflowRunState["status"], string> = {
  pending: "chat.toolCall.workflow.card.started",
  running: "chat.toolCall.workflow.card.running",
  completed: "chat.toolCall.workflow.card.completed",
  errored: "chat.toolCall.workflow.card.errored",
  stopped: "chat.toolCall.workflow.card.stopped",
};
/**
 * Neutral type word when run is not in the live projection (eight upper limit elimination / cold recovery without journal hit): the card only says "there was a run here",
 * Don’t pretend to be an end state.
 */
export const WORKFLOW_RUN_ENDED_KIND_ID = "chat.toolCall.workflow.card.ended";

/** Category word for run replaced by revision. */
export const WORKFLOW_RUN_SUPERSEDED_KIND_ID = "chat.toolCall.workflow.card.superseded";

/**
 * The only entry for category words: stopped ∧ superseded means "has been replaced", and the rest are looked up in the table according to status. Three places of consumption (card, wheel summary,
 * The old host run card) all go here, otherwise the same replaced run will be called "stopped" in one place and "replaced" in another place.
 */
export function workflowRunKindMessageId(run: {
  status: WorkflowRunState["status"];
  stopReason?: unknown;
}): string {
  return isWorkflowRunSuperseded(run)
    ? WORKFLOW_RUN_SUPERSEDED_KIND_ID
    : WORKFLOW_RUN_KIND_ID[run.status];
}

/**Run-level state: light + word, always appear in pairs (invariant 3). */
export function WorkflowRunStatus({
  className,
  status,
  run,
  testId,
}: {
  /** Take `run.status` when absent (give at least one of the two). */
  status?: WorkflowRunState["status"];
  /**
   * Source object with `stopReason` (projected run / join summary): `stopped` when the reason word follows the status word.
   * Read according to structure, not tied to a certain protocol type.
   *
   * `resumable` is the **status bit**, followed by run from CLI,
   * When presence is true, add a word after the cause word. The UI never infers it by status - "stopped" does not imply resumable.
   */
  run?:
    | { status: WorkflowRunState["status"]; stopReason?: unknown; resumable?: unknown }
    | undefined;
  className?: string;
  testId?: string;
}) {
  const { intl } = usePixCodeIntl();
  const effectiveStatus = status ?? run?.status ?? "pending";
  const reason =
    run === undefined ? undefined : readWorkflowRunStopReason({ ...run, status: effectiveStatus });
  return (
    <span className={cn("flex shrink-0 items-center gap-1.5", className)}>
      <span
        aria-hidden
        className={cn("wf-lamp size-2 shrink-0 rounded-full", RUN_STATUS_DOT[effectiveStatus])}
      />
      {/* Status words are changed by value: old words exit and new words enter (note the Kind section of "Hover and Movement"). */}
      <span
        className={cn("wf-swap text-ui-sm", RUN_STATUS_TEXT[effectiveStatus])}
        data-testid={testId}
        key={effectiveStatus}
      >
        {intl.formatMessage({ id: `chat.toolCall.workflow.run.status.${effectiveStatus}` })}
      </span>
      {reason ? (
        <span
          className="text-ui-sm text-foreground-subtlest"
          data-testid={testId ? `${testId}-reason` : undefined}
        >
          · {intl.formatMessage({ id: workflowRunStopReasonMessageId(reason) })}
        </span>
      ) : null}
      {/* The third word: This run can continue to run. The verb "stop" only talks about the action, not the consequences - put the consequences back
          Status line, users don’t have to click on the details page first to know that they haven’t lost anything. */}
      {run?.resumable === true ? (
        <span
          className="text-ui-sm text-foreground-subtlest"
          data-testid={testId ? `${testId}-resumable` : undefined}
        >
          · {intl.formatMessage({ id: "chat.toolCall.workflow.run.resumable" })}
        </span>
      ) : null}
    </span>
  );
}

/** Static (not yet connected to run) state: empty ring light + one word ("compiled"). */
export function WorkflowStaticStatus({ word }: { word: string }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", STATUS_DOT.pending)} />
      <span className="text-ui-sm text-foreground-subtle" data-testid="workflow-card-static-status">
        {word}
      </span>
    </span>
  );
}

export function WorkflowCardHeader({
  detail,
  detailTitle,
  expanded,
  kind,
  leading,
  live = false,
  name,
  onOpenDetails,
  onToggle,
  status,
  toggleLabel: toggleLabelOverride,
  trailing,
}: {
  /** Category words; when strings are used, words are changed according to the copy (word change means re-linking, playing wf-swap). */
  kind: ReactNode;
  name: string;
  /** Sweeping the running category word (the same expression as ToolLayout's isRunning). */
  live?: boolean;
  status?: ReactNode;
  detail?: string;
  /** Tooltip for details string; given only if subagent model is present (strength and specification strings live here). */
  detailTitle?: string;
  /** Slot before status (To-Answer chip for end-of-wheel summary). */
  leading?: ReactNode;
  /** The slot after details and before ⤢ (the tail summary puts Resume into the header). */
  trailing?: ReactNode;
  onOpenDetails?: () => void;
  expanded: boolean;
  /** Cannot be folded when absent (forceOpen / canToggle=false). */
  onToggle?: () => void;
  /** Accessibility name for chevron; when absent is the tool card's "expand/collapse tool details". */
  toggleLabel?: string;
}) {
  const { intl } = usePixCodeIntl();
  const openLabel = intl.formatMessage({ id: "chat.toolCall.workflow.openRunDetails" });
  const toggleLabel =
    toggleLabelOverride ??
    intl.formatMessage({
      id: expanded ? "chat.toolCall.collapseDetails" : "chat.toolCall.expandDetails",
    });
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-2 text-ui-base"
      data-testid="workflow-card-header"
    >
      {WORKFLOW_CARD_ICON}
      {/* Category words are changed according to the copy (key = copy, old words exit and new words enter). The word-changing wf-swap must be included in the sweep
          animated-gradient-text **outside**: background-clip:text only cuts the text on its own layer.
          Once the child element is lifted to an independent layer by the transform/opacity animation, the text becomes transparent - only a blank space is left on the header. */}
      <span className="shrink-0 whitespace-nowrap font-medium" data-testid="workflow-card-kind">
        <span className="wf-swap" key={typeof kind === "string" ? kind : undefined}>
          <span className={live ? "animated-gradient-text" : "text-foreground"}>{kind}</span>
        </span>
      </span>
      <span
        // The name is UI text; the tool summary and card headers shared by states such as Cancel are all modified in the same way.
        // The status cluster of the mobile sharing page once squeezed the name to 0 width; the name retained the minimum width, and the status group was wrapped when there was insufficient space.
        className="min-w-20 flex-1 truncate text-foreground-subtle"
        data-testid="workflow-card-name"
        title={name}
      >
        {name}
      </span>
      {/* The right cluster is compressible, and only the detail strings in the cluster will give way: chips, states and buttons are all shrink-0 (the Button base class comes with it),
          The detail string min-w-0 + truncate, so all the negative space falls on it, and Configure / Stop / ⤢ remains in the card.
          min-w-0 on the cluster is required, do not delete it as redundant: the automatic minimum size of flex item is equal to
          min-content, and `white-space:nowrap` of truncate makes the min-content of the detail string equal to the entire string width.
          ——`overflow:hidden` and min-w-0 of the child element will not count it as small. Do not write the min-w-0 of the cluster, the floor of the cluster
          It's "the whole string of details + buttons". It won't shrink a single pixel, and the buttons are still pushed out of the card (the reason for this repair).
          Browser actual measurement (card width narrowed step by step): Before the repair, the button went out of bounds from 520px; after the repair, there was zero overflow above 290px.
          380px with Q&A chip - The chip is also shrink-0, which raises the floor overall.
          ml-auto only takes effect when the right cluster is wrapped to an independent line (shared page narrow screen): the name is flex-1, and it has no effect when it is in the same row. */}
      <span className="ml-auto flex min-w-0 items-center gap-2">
        {leading}
        {status}
        {detail === undefined || detail.length === 0 ? null : (
          <span
            className="min-w-0 truncate text-ui-base tabular-nums text-foreground-subtlest"
            data-testid="workflow-card-detail"
            {...(detailTitle === undefined ? {} : { title: detailTitle })}
          >
            {detail}
          </span>
        )}
        {trailing}
        {onOpenDetails === undefined ? null : (
          <ControlHintTooltip title={openLabel} side="top">
            <Button
              aria-label={openLabel}
              data-testid="workflow-card-open-details"
              onClick={onOpenDetails}
              size="icon-md"
              type="button"
              variant="ghost"
            >
              <Maximize2Icon className="size-3.5" />
            </Button>
          </ControlHintTooltip>
        )}
        {onToggle === undefined ? null : (
          <Button
            aria-expanded={expanded}
            aria-label={toggleLabel}
            data-testid="workflow-card-toggle"
            onClick={onToggle}
            size="icon-md"
            type="button"
            variant="ghost"
          >
            <ChevronRightIcon
              className={cn("size-4 transition-transform", expanded && "rotate-90")}
            />
          </Button>
        )}
      </span>
    </div>
  );
}

/** Footer summary line: light + status word + list icon + each paragraph separated by `·` + end control (Resume for failure). */
export function WorkflowCardFooter({
  parts = [],
  status,
  trailing,
}: {
  status: WorkflowRunState["status"];
  /** Each paragraph of the summary; when absent or empty, only lights, status words and trailing are drawn. */
  parts?: readonly string[];
  trailing?: ReactNode;
}) {
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-ui-sm text-foreground-subtle"
      data-testid="workflow-card-footer"
    >
      <WorkflowRunStatus status={status} />
      {parts.length > 0 ? (
        <>
          <ListIcon aria-hidden className="size-3.5 shrink-0 text-foreground-subtlest" />
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 tabular-nums">
            {parts.map((part, i) => (
              <span className="flex items-center gap-x-2" key={i}>
                {i > 0 ? (
                  <span aria-hidden className="text-foreground-subtlest">
                    ·
                  </span>
                ) : null}
                <span>{part}</span>
              </span>
            ))}
          </span>
        </>
      ) : null}
      {trailing}
    </div>
  );
}
