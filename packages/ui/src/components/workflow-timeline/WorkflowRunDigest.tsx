import { useMemo, useState } from "react";
import {
  MessageCircleQuestionIcon,
  RotateCcwIcon,
  SlidersHorizontalIcon,
  SquareIcon,
} from "lucide-react";
import { TID_CHAT_WORKFLOW_RUN_DIGEST } from "@pixcode/shared";
import { testId } from "@pixcode/shared/test-ids";
import type { WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import type { WorkflowCausalityGraphData } from "@/components/workflow-graph/types.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { WorkflowRunCardSummary } from "@/ToolCallBlocks/fileSummaryTypes.js";
import type { HoleLabels } from "./timeline-holes.js";
import { buildWorkflowTimeline, type TimelinePill } from "./timeline-model.js";
import { workflowCardDetail } from "./timeline-summary.js";
import { HolesWaitingChip } from "./WorkflowHoleParts.js";
import {
  WORKFLOW_RUN_ENDED_KIND_ID,
  WorkflowCardHeader,
  workflowRunKindMessageId,
} from "./WorkflowCardChrome.js";
import { WorkflowArtifactStrip } from "./WorkflowArtifactStrip.js";
import {
  useWorkflowRunSettingsPopoverState,
  WorkflowRunSettingsPopover,
  type WorkflowRunSettingsHost,
} from "./WorkflowRunSettingsPopover.js";
import { timelineHeight, WorkflowTimeline } from "./WorkflowTimeline.js";
import { WorkflowTruncatedNotice } from "./WorkflowTruncatedNotice.js";

/** The running card below is expanded by default and has no arrow but can still be collapsed; the status is expressed by the title. */
export interface WorkflowRunDigestProps {
  name: string;
  runId: string;
  /** The initiation diagram of the run (found by the initiation toolCallId); if it is absent, the stage line cannot be drawn (the row window does not have an initiation line). */
  graph: WorkflowCausalityGraphData | undefined;
  /** The name and type of the completed blank space (the completion line input parameter), the header text is taken from it (when the type is not remembered in the projection). */
  holeLabels?: HoleLabels;
  /**
   * Join summary of live projections. Absent = run not in projection (eight cap eliminations/cold recovery without journal hits): card retreats to neutral single line
   * ——The category word "Workflow has ended", no lights, no tracks, no Cancel/Resume, only ⤢ (the side panel will say "No more real-time tracking").
   */
  summary: WorkflowRunCardSummary | undefined;
  /** The number of questions to be answered in this run; when > 0, a warning color chip will appear on the header. */
  pendingQuestions?: number;
  /**
   * Open the run details; if it is absent, there is no ⤢, the chip cannot be clicked, and the line "n more" is static. With `landing`, the details page lands
   * Which stop: Only that line will bring, ⤢ and the problem chip open the entire run.
   */
  onOpenRun?: (landing?: { phaseId: string }) => void;
  /** Resume run; Resume will only be rendered if `summary.resumable` and callback are present. */
  onResume?: () => void;
  /**
   * Stop running; only run and callback
   * Stop is rendered when present and occupies the same position as Resume - two mutually exclusive states. The user can see the two ways out of run from the card.
   */
  onCancel?: () => void;
  /** Clicking a pill opens the transcript of that sub-agent; if absent, the pill cannot be clicked. */
  onOpenPill?: (pill: TimelinePill) => void;
  /** Click the script pill to open the script transcript and fall to that station; if you are absent, the script pill cannot be clicked. */
  onOpenWorkspace?: (pill: TimelinePill) => void;
  /** Click a product pill to open the product tab; if it is absent, the product pill is disabled. */
  onOpenArtifact?: (artifactId: string) => void;
  /**
   * providerId → providerName (given by the host from the session's model list, see useWorkflowSubagentModelProviderName).
   * Absence means returning the naked modelId by spelling the name - **never display the providerId** (it is a UUID for the team package).
   */
  subagentModelProviderName?: (providerId: string) => string | undefined;
  /**
   * "Configure" the host of the elastic layer. Being present means there is something on the table
   * Configure button - The host only gives it if the callback is present and the run can be configured.
   */
  settingsHost?: WorkflowRunSettingsHost;
  /** testid suffix (unit.key + toolCallId). */
  testIdKey: string;
}

export function WorkflowRunDigest({
  graph,
  holeLabels,
  name,
  onOpenArtifact,
  onOpenPill,
  onOpenRun,
  onOpenWorkspace,
  onResume,
  onCancel,
  pendingQuestions = 0,
  runId,
  settingsHost,
  subagentModelProviderName,
  summary,
  testIdKey,
}: WorkflowRunDigestProps) {
  const { intl } = usePixCodeIntl();
  const run = summary?.run;
  const [expanded, setExpanded] = useState(true);

  // The stage line is only drawn when there is a live projection and a picture: pictures without projection are all pending lights, and a completed run will be drawn as if it has not been run.
  const model = useMemo(
    () =>
      graph !== undefined && graph.steps.length > 0 && run !== undefined
        ? buildWorkflowTimeline(graph, run, holeLabels)
        : undefined,
    [graph, holeLabels, run],
  );
  const hasRail = model !== undefined && model.stations.length > 0;
  const shown = useMemo(
    () =>
      expanded || !model
        ? model
        : {
            ...model,
            stations: model.stations.map((station) => ({ ...station, pills: [] })),
          },
    [expanded, model],
  );
  // Removing the arrow does not mean unfolding. Only the blank area switches and the child controls continue to perform their respective operations.
  const hitsControl = (target: EventTarget | null, root: HTMLElement) => {
    const control =
      target instanceof Element
        ? target.closest("button, a, input, textarea, select, [role='button']")
        : null;
    return control !== null && control !== root;
  };

  const format = intl.formatMessage.bind(intl);
  // Lineage is intentionally not drawn on the card:
  // The two sentences "Adjusted from/has been replaced" are only said on the details page and confirmation window; the card only changes the category words - the card is too noisy.
  // The last paragraph of the details string is the subagent model name (this paragraph will not exist if the model is not specified), and the strength and specifications are stringed into the tooltip.
  const cardDetail = workflowCardDetail(format, model, graph, run, subagentModelProviderName);
  const live = summary?.status === "running";
  const kind = format({
    id: summary === undefined ? WORKFLOW_RUN_ENDED_KIND_ID : workflowRunKindMessageId(summary),
  });
  const questionsLabel =
    pendingQuestions > 0
      ? format(
          {
            id:
              pendingQuestions === 1
                ? "chat.toolCall.workflow.digest.question"
                : "chat.toolCall.workflow.digest.questions",
          },
          { count: pendingQuestions },
        )
      : undefined;
  const questions =
    questionsLabel === undefined ? undefined : onOpenRun === undefined ? (
      <span
        className="wf-arrive flex shrink-0 items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--color-warning)_12%,transparent)] py-0.5 pl-1.5 pr-2 text-ui-xs font-medium text-warning"
        data-testid="workflow-digest-questions"
      >
        <MessageCircleQuestionIcon aria-hidden className="size-3" />
        {questionsLabel}
      </span>
    ) : (
      <button
        className="wf-arrive flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--color-warning)_12%,transparent)] py-0.5 pl-1.5 pr-2 text-ui-xs font-medium text-warning outline-none transition-colors hover:bg-[color-mix(in_oklab,var(--color-warning)_20%,transparent)] focus-visible:ring-2 focus-visible:ring-ring/40"
        data-testid="workflow-digest-questions"
        onClick={() => onOpenRun()}
        type="button"
      >
        <MessageCircleQuestionIcon aria-hidden className="size-3" />
        {questionsLabel}
      </button>
    );
  // "{n} spaces are left blank to be completed" (docs/dynamic-workflow/presentation.md "Holes on the timeline"): pen chip, falling into the problem
  // In the slot of the chip, two chips can be in at the same time; click it to start the entire run.
  const holesWaiting = (run?.holes ?? []).filter((hole) => hole.state === "waiting").length;
  const leading =
    questions === undefined && holesWaiting === 0 ? undefined : (
      <>
        {questions}
        <HolesWaitingChip
          count={holesWaiting}
          {...(onOpenRun === undefined ? {} : { onOpen: () => onOpenRun() })}
        />
      </>
    );
  const resume =
    summary?.resumable === true && onResume !== undefined ? (
      <Button
        data-testid="workflow-digest-resume"
        onClick={onResume}
        size="default"
        type="button"
        variant="outline"
      >
        <RotateCcwIcon className="size-3.5" />
        {format({ id: "chat.toolCall.workflow.run.resume" })}
      </Button>
    ) : undefined;
  // Stop and Resume are mutually exclusive (running vs stopped) and share the same position on the right side of the header. Run the same command on the details page.
  // After clicking Stop, the button enters the disabled "Stop..." state until the projection changes the state: press the status key to re-hang, and the state changes
  // The button is new (the same goes for canceled → resume and then running). Reset used to be run by pressing status
  // effect setState, each state change is updated after the synchronous submission of the projection frame - crashes with workflow card React #185
  // The throwing point is the same; there is no second submission for keyed rehang.
  const cancel =
    live && onCancel !== undefined ? (
      <CancelRunButton key={summary?.status} onCancel={onCancel} />
    ) : undefined;
  // Configure is ranked before Resume / Stop and is in the same position in each state, so it never moves ⤢ whether it appears or not.
  const configure =
    settingsHost !== undefined && run !== undefined ? (
      <ConfigureRunButton host={settingsHost} run={run} />
    ) : undefined;

  return (
    <section
      aria-label={kind}
      className={cn(
        "wf-motion wf-arrive flex w-full min-w-0 flex-col gap-1 rounded-xl border border-border/70 bg-card/70 px-3.5 pb-2 pt-1.5 outline-none",
        hasRail && "cursor-pointer focus-visible:ring-2 focus-visible:ring-ring/40",
      )}
      data-expanded={hasRail ? String(expanded) : undefined}
      data-testid={testId(TID_CHAT_WORKFLOW_RUN_DIGEST, testIdKey)}
      data-workflow-run-digest="true"
      data-workflow-run-id={runId}
      data-workflow-run-status={summary?.status ?? "absent"}
      role={hasRail ? "button" : undefined}
      tabIndex={hasRail ? 0 : undefined}
      aria-expanded={hasRail ? expanded : undefined}
      onClick={(event) => {
        if (hasRail && !hitsControl(event.target, event.currentTarget))
          setExpanded((value) => !value);
      }}
      onKeyDown={(event) => {
        if (
          !hasRail ||
          hitsControl(event.target, event.currentTarget) ||
          (event.key !== "Enter" && event.key !== " ")
        )
          return;
        event.preventDefault();
        setExpanded((value) => !value);
      }}
    >
      <WorkflowCardHeader
        detail={cardDetail?.detail}
        {...(cardDetail?.title === undefined ? {} : { detailTitle: cardDetail.title })}
        expanded={expanded}
        kind={kind}
        leading={leading}
        live={live}
        name={name}
        trailing={
          configure === undefined ? (
            (resume ?? cancel)
          ) : (
            <>
              {configure}
              {resume ?? cancel}
            </>
          )
        }
        {...(onOpenRun === undefined ? {} : { onOpenDetails: () => onOpenRun() })}
      />
      {shown === undefined || !hasRail ? null : (
        // When collapsed, only the agent is hidden, leaving the stage line as an overview of the run's progress.
        <div
          className={cn("wf-digest-plot overflow-hidden")}
          data-testid="workflow-digest-plot"
          style={{ height: timelineHeight(shown) + 8 }}
        >
          <WorkflowTimeline
            className="py-1"
            model={shown}
            {...(onOpenPill === undefined ? {} : { onOpenPill })}
            {...(onOpenWorkspace === undefined ? {} : { onOpenWorkspace })}
            {...(onOpenRun === undefined
              ? {}
              : {
                  onOpenMore: (station) => onOpenRun({ phaseId: station.id }),
                  // The head of the completion: open the side panel and drop to the first station written on it (the section head of that station is the title of the completion).
                  onOpenFill: (fill) => {
                    const first = shown.stations[fill.from];
                    if (first !== undefined) onOpenRun({ phaseId: first.id });
                  },
                })}
          />
        </div>
      )}
      {/* The sentence under the timeline "Only show the details of n/m steps": the count in the header is already the real number of steps, this line only says
          Parked in bounds are **Details**. The folded state is also there - it explains the numbers above, not the pills.
          Cards without tracks (the originating row cannot be opened in the row window) are **single row** according to the specification, and there is no count to limit.
          This sentence is absent along with it. */}
      {hasRail ? <WorkflowTruncatedNotice run={run} testId="workflow-digest-truncated" /> : null}
      {/* Product strip (note "Product pills"): The deliverables of the run, both in the collapsed and expanded states - it is the most useful line on the receipt. */}
      {run?.artifacts !== undefined && run.artifacts.length > 0 ? (
        <WorkflowArtifactStrip
          artifacts={run.artifacts}
          className="pb-0.5 pt-0.5"
          moreTestId="workflow-digest-artifacts-more"
          pillTestId="workflow-digest-artifact"
          testId="workflow-digest-artifacts"
          {...(onOpenArtifact === undefined ? {} : { onOpenArtifact })}
        />
      ) : null}
    </section>
  );
}

/**
 * The Configure button on the header: the ghost of the slider icon
 * `icon-md`, the same shape as Stop - the header cannot accommodate a button with words. Click it to open the "Configuration" pop-up layer below it.
 */
function ConfigureRunButton({
  host,
  run,
}: {
  host: WorkflowRunSettingsHost;
  run: WorkflowRunState;
}) {
  const { intl } = usePixCodeIntl();
  const { anchorRef, open, setOpen, toggleFrom } = useWorkflowRunSettingsPopoverState();
  const label = intl.formatMessage({ id: "chat.toolCall.workflow.run.settings.title" });
  return (
    <>
      <ControlHintTooltip title={label} side="top">
        <Button
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={label}
          data-testid="workflow-digest-configure"
          onClick={(event) => toggleFrom(event.currentTarget)}
          size="icon-md"
          type="button"
          variant="ghost"
        >
          <SlidersHorizontalIcon className="size-3.5" />
        </Button>
      </ControlHintTooltip>
      <WorkflowRunSettingsPopover
        anchorRef={anchorRef}
        host={host}
        onOpenChange={setOpen}
        open={open}
        run={run}
      />
    </>
  );
}

/**
 * The Stop button on the meter header: the same shape as ⤢ Open details (ghost icon button + prompt, without text - the meter header cannot accommodate a word with words
 * button). "Stop" is its own local state; the host gives it the key according to the run state, and it will rehang and reset naturally as soon as the state changes.
 *
 * The second line of the prompt "You can resume at any time after stopping, and the completed steps will be retained.": After the verb is changed from "cancel" to "stop",
 * Also say "not discard" the moment you press it (a stopped run is resumable). That sentence when stopping
 * Evacuate - the decision has been made, there is nothing more to persuade.
 */
function CancelRunButton({ onCancel }: { onCancel: () => void }) {
  const { intl } = usePixCodeIntl();
  const [cancelling, setCancelling] = useState(false);
  const label = intl.formatMessage({
    id: cancelling ? "chat.toolCall.workflow.run.cancelling" : "chat.toolCall.workflow.run.cancel",
  });
  return (
    <ControlHintTooltip
      title={label}
      side="top"
      {...(cancelling
        ? {}
        : {
            description: intl.formatMessage({ id: "chat.toolCall.workflow.run.stopHint" }),
          })}
    >
      <Button
        aria-label={label}
        data-testid="workflow-digest-cancel"
        disabled={cancelling}
        onClick={() => {
          setCancelling(true);
          onCancel();
        }}
        size="icon-md"
        type="button"
        variant="ghost"
      >
        <SquareIcon className="size-3.5 fill-current" />
      </Button>
    </ControlHintTooltip>
  );
}
