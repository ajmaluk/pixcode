// ============================================================
// Partition subcomponent of WorkflowRunSidePane (state header/final state result area)
// ============================================================
// Unpacked from WorkflowRunSidePane.tsx (eslint max-lines 400 lines): panel file hosting
// Data assembly and interactive wiring, this file hosts a pure display partition. props are all cooked view values ​​- no contact
// Projection, lease or command channel.

import { workflowRunStopReasonMessageId } from "@/components/workflow-graph/run-status-presentation.js";
import { memo, type ReactNode } from "react";
import type { WorkflowRunSaveSlots } from "@/project-workflow/WorkflowRunSaveControls.js";
import {
  ArrowUpRightIcon,
  ListIcon,
  RotateCcwIcon,
  SlidersHorizontalIcon,
  SquareIcon,
} from "lucide-react";
import type { WorkflowRunState, WorkflowRunUsage } from "@pixcode/shared/pixcode-protocol-v4";
import { Button } from "@/components/ui/button.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { workflowRunResultView } from "@/app-shell/workflowRunPanel.js";
import { workflowRunConcurrencyChip } from "@/app-shell/workflowRunThrottle.js";
import { WorkflowRunStatus } from "@/components/workflow-timeline/WorkflowCardChrome.js";
import { RunHolesWaitingChip } from "@/components/workflow-timeline/WorkflowHoleParts.js";
import { WorkflowTruncatedNotice } from "@/components/workflow-timeline/WorkflowTruncatedNotice.js";
import { useNowTicker } from "@/components/workflow-graph/use-now-ticker.js";

const formatCount = (value: number): string => value.toLocaleString();

/**
 * Model section of the summary line: When run can be configured, it is also a button (hover underline), opening the same "Configuration" pop-up layer, anchored on itself;
 * Otherwise, it is a paragraph of text with tooltip.
 */
function SubagentModelSegment({
  children,
  className,
  configureOpen,
  onConfigureFrom,
  title,
}: {
  children: ReactNode;
  className?: string;
  configureOpen: boolean;
  onConfigureFrom?: (element: HTMLElement) => void;
  title: string;
}) {
  if (onConfigureFrom === undefined) {
    return (
      <span className={className} data-testid="workflow-run-subagent-model" title={title}>
        {children}
      </span>
    );
  }
  return (
    <button
      aria-expanded={configureOpen}
      aria-haspopup="dialog"
      className={`${className ?? ""} cursor-pointer rounded-sm text-left underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40`}
      data-testid="workflow-run-subagent-model"
      onClick={(event) => onConfigureFrom(event.currentTarget)}
      title={title}
      type="button"
    >
      {children}
    </button>
  );
}

/**
 * Status header: The first line is the name and control (Configure,
 * Resume, Stop), the second row is the light and status word + concurrent chip - the three buttons are too crowded next to the status, so the status is in a separate row.
 * Below that is a lineage line and a summary line with the same copy as the chat card footer - the same run must say the same thing on both sides.
 * When the summary row material is absent (the picture is not available and the timeline cannot be built), the existing usage row is returned.
 */
export const WorkflowRunStatusHeader = memo(function WorkflowRunStatusHeader({
  cancellable,
  configureOpen = false,
  onCancel,
  onConfigureFrom,
  onOpenSuccessor,
  onResume,
  rejection,
  resumable,
  run,
  saveSlots,
  subagentModel,
  summaryParts,
  title,
  usage,
}: {
  cancellable: boolean;
  /** The "Configure" popup is now open (Configure button and model section aria-expanded). */
  configureOpen?: boolean;
  onCancel: () => void;
  /**
   * Open the "Configuration" popup and anchor on the element in the point. The absence means that this run cannot be configured: there is no Configure button, and the model segments are just words.
   */
  onConfigureFrom?: (element: HTMLElement) => void;
  /** The explanation for the latest Stop/Resume rejection; `detail` is the diagnosis carried by the ACK. */
  rejection?: { text: string; detail?: string };
  /** Open the successor (`run.supersededBy`) that replaces this run; if the host cannot parse the successor, it will be absent, and that line will be static text. */
  onOpenSuccessor?: () => void;
  onResume: () => void;
  resumable: boolean;
  run: WorkflowRunState | undefined;
  /**
   * "Saved" chip and "Save"/"Run Again" (docs/dynamic-workflow/transcript-and-notifications.md
   * "Saving the run, and running it again"). The same run must say the same sentence in the completion card and here, so there are two places
   * These two nodes are created using the same controller. This component is only responsible for positioning: the verb is before Stop, and the chip is in the second row.
   * `null` / Absent means there is no service context (no controls are drawn at that time).
   */
  saveSlots?: WorkflowRunSaveSlots | null;
  /**
   * The subagent model of this run: `name` is the word on the screen, and `title` is the intensity and specification string.
   * (docs/dynamic-workflow/presentation.md "The run pane"). The first line of the status header no longer displays the model chip——
   * Model is the first word in the second line, which starts both the summary line and the degraded usage line. Absence means nothing to say.
   */
  subagentModel?: { name: string; title: string };
  /** Summary row sections (`workflowSummaryParts`); returns usage row in absence. */
  summaryParts: readonly string[] | undefined;
  title: string;
  usage: WorkflowRunUsage | undefined;
}) {
  const { intl, locale } = usePixCodeIntl();
  const saveChip = saveSlots?.leading ?? null;
  const saveVerb = saveSlots?.trailing ?? null;
  const cancelLabel = intl.formatMessage({ id: "chat.toolCall.workflow.run.cancel" });
  const resumeLabel = intl.formatMessage({ id: "chat.toolCall.workflow.run.resume" });
  // Concurrency chip (docs/dynamic-workflow/concurrency.md "What the user sees"): effective bounds (shared cap and
  // The bounds of this run (whichever is smaller) are pressed below the bounds, or the run has its own bounds, and the run can be configured to be present; cooling is a deadline,
  // So when there is a cooldown, move the second hand and let it expire on its own.
  const cooldownActive = run?.concurrency?.cooldownMs !== undefined;
  const now = useNowTicker(cooldownActive);
  const concurrency = workflowRunConcurrencyChip(run, now);
  // lineage line (docs/dynamic-workflow/presentation.md "The run pane" status header): The revised run says who it was modified from,
  // The replaced run points to the successor. The two are not mutually exclusive (a revision run may also be replaced), so each has its own line.
  const resumedFrom = run?.resumedFrom;
  const supersededBy = run?.supersededBy;

  return (
    <div className="shrink-0 border-b border-border px-4 py-3">
      <div className="flex items-center gap-2">
        {/* The runname is the identifier:monospaced (DESIGN.md leaves font-mono to the technical value). */}
        <span className="min-w-0 flex-1 truncate font-mono text-ui-base font-medium text-foreground">
          {title}
        </span>
        {/* Configure is ranked before Resume/Stop: Open the "Configuration" pop-up layer and anchor it under this button. */}
        {onConfigureFrom === undefined ? null : (
          <Button
            aria-expanded={configureOpen}
            aria-haspopup="dialog"
            data-testid="workflow-run-configure"
            onClick={(event) => onConfigureFrom(event.currentTarget)}
            size="sm"
            type="button"
            variant="outline"
          >
            <SlidersHorizontalIcon className="size-3.5" />
            {intl.formatMessage({ id: "chat.toolCall.workflow.run.configure" })}
          </Button>
        )}
        {/* Resume only renders when resumable (predicate see isWorkflowRunResumable): the very existence of the button is capability gating. */}
        {resumable ? (
          <ControlHintTooltip
            title={intl.formatMessage({ id: "chat.toolCall.workflow.run.resumeHint" })}
            side="bottom"
          >
            <Button
              aria-label={resumeLabel}
              data-testid="workflow-run-resume"
              onClick={onResume}
              size="sm"
              type="button"
              variant="outline"
            >
              <RotateCcwIcon className="size-3.5" />
              {resumeLabel}
            </Button>
          </ControlHintTooltip>
        ) : null}
        {/* "Save"/"Run again" comes before Stop: the same order as the completion card header - "leave it" first,
            The final step is to "stop it." */}
        {saveVerb}
        {/* Stop has the same icon as the button on the card (solid square): the same action cannot appear differently on both sides. Prompt when available
            With the second line "stopped operation can be resumed" - after the verb is changed from "cancel", it must be made clear before pressing the button
            This is not discarding; when it is unavailable, there is only one sentence about why it is unavailable, and there is no second line to say. */}
        <ControlHintTooltip
          title={
            cancellable
              ? cancelLabel
              : intl.formatMessage({ id: "chat.toolCall.workflow.run.cancelDisabled" })
          }
          side="bottom"
          {...(cancellable
            ? { description: intl.formatMessage({ id: "chat.toolCall.workflow.run.stopHint" }) }
            : {})}
        >
          <Button
            aria-label={cancelLabel}
            data-testid="workflow-run-cancel"
            disabled={!cancellable}
            onClick={onCancel}
            size="sm"
            type="button"
            variant="outline"
          >
            <SquareIcon className="size-3.5 fill-current" />
            {cancelLabel}
          </Button>
        </ControlHintTooltip>
      </div>
      {/* Second row: lights and status words + concurrent chips. When run is not in the projection, neither is present, and the entire line is absent. */}
      {run === undefined && concurrency === undefined && saveChip === null ? null : (
        <div
          className="mt-1.5 flex min-w-0 flex-wrap items-center gap-2"
          data-testid="workflow-run-status-row"
        >
          {run ? <WorkflowRunStatus run={run} testId="workflow-run-status" /> : null}
          {/* "{n} spaces are left blank for completion" (docs/dynamic-workflow/presentation.md "Holes on the timeline"): the same chip as the card. */}
          <RunHolesWaitingChip run={run} testId="workflow-run-holes" />
          {/* The chip follows the status word: the first row of three buttons is already full, and it is not an action in the first place. */}
          {saveChip}
          {/* "Maximum concurrency 4": This run can have up to several subagents flying at the same time - the manager pushes the shared bucket to the boundary of this run
            below, or the user sets his own upper limit for this run (higher or lower than the default). The reason for the speed of run is here, which can be seen at a glance.
            The entire block is absent when running on default, or when run is no longer configurable (completed/replaced).
            The same shape as the status logo (border+text), active color: this is a runtime adjustment, not a fault. */}
          {concurrency === undefined ? null : (
            <span
              className="shrink-0 rounded-xs border border-warning/60 px-1.5 py-0.5 font-mono text-ui-xs leading-none text-warning"
              data-testid="workflow-run-concurrency"
            >
              {intl.formatMessage(
                { id: "chat.toolCall.workflow.run.concurrency.label" },
                { cap: String(concurrency.cap) },
              )}
              {concurrency.cooldownUntil === undefined
                ? null
                : ` · ${intl.formatMessage(
                    { id: "chat.toolCall.workflow.run.concurrency.cooldown" },
                    { time: new Date(concurrency.cooldownUntil).toLocaleTimeString(locale) },
                  )}`}
            </span>
          )}
        </div>
      )}

      {/* Rejected Stop/Resume: one sentence + optional diagnosis. warning rather than destructive - nothing happened, it's not broken. */}
      {rejection === undefined ? null : (
        <div
          className="mt-1.5 text-ui-xs text-warning"
          data-testid="workflow-run-rejection"
          role="status"
        >
          <span>{rejection.text}</span>
          {rejection.detail === undefined ? null : (
            <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap font-mono text-ui-xs text-foreground-subtle">
              {rejection.detail}
            </pre>
          )}
        </div>
      )}

      {resumedFrom === undefined ? null : (
        <div
          className="mt-1.5 flex min-w-0 items-baseline gap-2 text-ui-xs text-foreground-subtlest"
          data-testid="workflow-run-amends"
        >
          <span className="shrink-0">
            {intl.formatMessage({ id: "chat.toolCall.workflow.run.amends" })}
          </span>
          <span className="min-w-0 truncate font-mono" title={resumedFrom}>
            {resumedFrom}
          </span>
        </div>
      )}
      {supersededBy === undefined ? null : onOpenSuccessor === undefined ? (
        <div
          className="mt-1.5 flex min-w-0 items-baseline gap-2 text-ui-xs text-foreground-subtlest"
          data-testid="workflow-run-superseded-by"
        >
          <span className="shrink-0">
            {intl.formatMessage({ id: "chat.toolCall.workflow.run.supersededBy" })}
          </span>
          <span className="min-w-0 truncate font-mono" title={supersededBy}>
            {supersededBy}
          </span>
        </div>
      ) : (
        <button
          className="mt-1.5 flex min-w-0 cursor-pointer items-baseline gap-2 rounded-md text-left text-ui-xs text-foreground-subtle outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
          data-testid="workflow-run-superseded-by"
          onClick={onOpenSuccessor}
          type="button"
        >
          <span className="shrink-0">
            {intl.formatMessage({ id: "chat.toolCall.workflow.run.supersededBy" })}
          </span>
          <span className="min-w-0 truncate font-mono" title={supersededBy}>
            {supersededBy}
          </span>
          <ArrowUpRightIcon aria-hidden className="size-3 shrink-0 self-center" />
        </button>
      )}

      {summaryParts !== undefined ? (
        <div
          className="mt-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-ui-sm text-foreground-subtle"
          data-testid="workflow-run-usage"
        >
          <ListIcon aria-hidden className="size-3.5 shrink-0 text-foreground-subtlest" />
          {summaryParts.map((part, i) => (
            <span className="flex items-center gap-x-2 tabular-nums" key={i}>
              {i > 0 ? (
                <span aria-hidden className="text-foreground-subtlest">
                  ·
                </span>
              ) : null}
              {i === 0 && subagentModel !== undefined ? (
                <SubagentModelSegment
                  configureOpen={configureOpen}
                  title={subagentModel.title}
                  {...(onConfigureFrom === undefined ? {} : { onConfigureFrom })}
                >
                  {part}
                </SubagentModelSegment>
              ) : (
                <span>{part}</span>
              )}
            </span>
          ))}
        </div>
      ) : usage ? (
        // Usage is an observation surface, there is no upper limit to use as the denominator: one line "Usage: N tokens · M steps", no progress track is drawn
        <div
          className="mt-2 flex items-baseline justify-between gap-2"
          data-testid="workflow-run-usage"
        >
          {/* When the figure is unavailable, the entire summary line is absent, and the model cannot disappear along with it - it is a condition set by the user for this run.
              It doesn’t matter whether there are pictures or not. So it starts here too, with the same word and the same tooltip as the summary line. */}
          <span className="flex min-w-0 items-baseline gap-2">
            {subagentModel === undefined ? null : (
              <SubagentModelSegment
                className="min-w-0 truncate text-ui-xs text-foreground-subtle"
                configureOpen={configureOpen}
                title={subagentModel.title}
                {...(onConfigureFrom === undefined ? {} : { onConfigureFrom })}
              >
                {intl.formatMessage(
                  { id: "chat.toolCall.workflow.run.subagentModel.label" },
                  { model: subagentModel.name },
                )}
              </SubagentModelSegment>
            )}
            <span className="shrink-0 text-ui-xs text-foreground-subtle">
              {intl.formatMessage({ id: "chat.toolCall.workflow.run.usage.label" })}
            </span>
          </span>
          <span className="font-mono text-ui-xs tabular-nums text-foreground">
            {intl.formatMessage(
              { id: "chat.toolCall.workflow.run.usage.value" },
              { tokens: formatCount(usage.spentTokens), steps: usage.nodesUsed },
            )}
          </span>
        </div>
      ) : null}
      {/* The sentence "Only show the details of n/m steps" under the summary line is the same as the implementation on the card: the spine column is retained by the instance table
          Those, the numbers in the rows have already included the ones outside the table - this row is talking about this difference. */}
      <WorkflowTruncatedNotice className="mt-1.5" run={run} testId="workflow-run-truncated" />
    </div>
  );
});

/** Final state area: Untrackable prompt/Complete product preview/Error panel for failure and cancellation. Each is absent in non-corresponding final states. */
export const WorkflowRunResultSections = memo(function WorkflowRunResultSections({
  result,
}: {
  result: ReturnType<typeof workflowRunResultView>;
}) {
  const { intl } = usePixCodeIntl();

  return (
    <>
      {/* run is not in the projection: CLI before obsolescence or cold start. The wording only says "the real-time state is gone" and does not imply that run disappears. */}
      {result.kind === "absent" ? (
        <div
          className="shrink-0 border-b border-border px-4 py-3"
          data-testid="workflow-run-untracked"
        >
          <div className="text-ui-base text-foreground">
            {intl.formatMessage({ id: "chat.toolCall.workflow.run.untracked.title" })}
          </div>
          <p className="mt-1 text-ui-xs text-foreground-subtle">
            {intl.formatMessage({ id: "chat.toolCall.workflow.run.untracked.body" })}
          </p>
        </div>
      ) : null}

      {/* Results/Failure Panel */}
      {result.kind === "completed" ? (
        <div
          className="shrink-0 border-b border-border px-4 py-3"
          data-testid="workflow-run-result"
        >
          <div className="text-ui-xs font-medium text-foreground-subtle">
            {intl.formatMessage({ id: "chat.toolCall.workflow.run.result.title" })}
          </div>
          {result.preview === undefined ? (
            <p className="mt-1 text-ui-base text-foreground-subtle">
              {intl.formatMessage({ id: "chat.toolCall.workflow.run.result.completedHint" })}
            </p>
          ) : (
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-ui-xs text-foreground">
              {result.preview}
            </pre>
          )}
        </div>
      ) : null}

      {result.kind === "error" ? (
        <div
          className="shrink-0 border-b border-destructive/40 px-4 py-3"
          data-testid="workflow-run-error"
        >
          <div className="text-ui-xs font-medium text-destructive">
            {intl.formatMessage({
              id:
                result.status === "stopped"
                  ? "chat.toolCall.workflow.run.result.stoppedTitle"
                  : "chat.toolCall.workflow.run.result.erroredTitle",
            })}
            {result.status === "stopped" && result.stopReason ? (
              <span
                className="font-normal text-foreground-subtle"
                data-testid="workflow-run-stop-reason"
              >
                {" · "}
                {intl.formatMessage({ id: workflowRunStopReasonMessageId(result.stopReason) })}
              </span>
            ) : null}
          </div>
          {/*
            The projection written into `error` is `WorkflowErrorJson.message`——product-projection.ts
            The run-settled branch only takes `.message` (`code` is discarded), and the messages in the engine are human short sentences:
            "The run has been canceled" "The result was not submitted at the end of typed ask" "The number of nodes exceeds the upper limit of 100". So click here
            Text typesetting instead of monowidth code blocks (DESIGN.md leaves font-mono to path/commands/code/identifiers/
            terminal data). reserve pre-wrap Just in case message Line breaks are not collapsed.
            No `code` can be given here, and there is no longer a second drop point on the panel: the event log area has been removed (2026-09-04
            User instructions, see docs/dynamic-workflow/presentation.md), structured payloads only stay in the journal
            - Its readers are the model and the CLI, not the person sitting in front of this panel.
          */}
          <p
            className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words text-ui-base text-foreground"
            data-testid="workflow-run-error-message"
          >
            {result.message ??
              intl.formatMessage({ id: "chat.toolCall.workflow.run.result.noError" })}
          </p>
        </div>
      ) : null}
    </>
  );
});
