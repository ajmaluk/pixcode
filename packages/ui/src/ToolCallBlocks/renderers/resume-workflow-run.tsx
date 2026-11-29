import { RotateCcw, Workflow } from "lucide-react";
import { useCallback, useMemo } from "react";
import { cn } from "@/components/lib/utils.js";
import {
  RUN_STATUS_DOT,
  RUN_STATUS_TEXT,
} from "@/components/workflow-graph/run-status-presentation.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { ToolSnapshotFieldNotice } from "@/ToolCallBlocks/ToolSnapshotFieldNotice.js";
import { readToolResultDisplay } from "@/ToolCallBlocks/toolResultDisplay.js";
import { ToolLayout } from "../ToolLayout.js";
import { WorkflowRunCompactCard } from "./workflow-run-compact-card.js";
import type { ToolCallBlockRenderContext } from "../shared.js";

/** The icon of the compact run state card is the same as that of CreateWorkflow (consistent within the family); the folded state retains RotateCcw and talks about "recovery". */
const RESUME_WORKFLOW_RUN_TOOL_ICON = (
  <Workflow className="size-4 shrink-0 text-foreground-subtle" />
);
const RESUME_WORKFLOW_RUN_FALLBACK_ICON = (
  <RotateCcw className="size-4 shrink-0 text-foreground-subtle" />
);

/** The height of the plain text panel without display (according to the output panel magnitude of get-workflow-run). */
const FALLBACK_OUTPUT_MAX_HEIGHT_CLASS = "max-h-60";

/**
 * Chat card for ResumeWorkflowRun.
 *
 * Two states:
 * - **run is connected** (the host presses display.runId to connect workflowRuns projection, `workflowRunCardJoin`
 *   byRunId table) → reuse CreateWorkflow’s compact clickable card (`WorkflowRunCompactCard`), label replacement
 *   "Workflow instance has been restored", the status word/step number is driven in real time, click on the entire card to open the sidebar run view - tab identity
 *   The runId key is the same tab that the original create card opened.
 * - **Not Connected** (display absent old session/failed path/projection not yet ready) → ToolLayout collapse card:
 *   runId (mono) + "Background running" status word (run status glossary running file) + expanded localization continuation
 *   Note; bounded plain text panel without display, never raw JSON dump.
 */
export function ResumeWorkflowRunToolCallBlock(context: ToolCallBlockRenderContext) {
  const { intl } = usePixCodeIntl();
  const { toolCall } = context.toolCallNode;

  const display = readToolResultDisplay(toolCall.raw);
  const runDisplay = display?.kind === "resume_workflow_run" ? display : undefined;

  const kindLabel = intl.formatMessage({
    id: context.isRunning
      ? "chat.toolCall.workflow.resumeRun.resuming"
      : "chat.toolCall.workflow.resumeRun.label",
  });
  const backgroundLabel = intl.formatMessage({
    id: "chat.toolCall.workflow.resumeRun.inBackground",
  });
  const hintLabel = intl.formatMessage({ id: "chat.toolCall.workflow.resumeRun.hint" });

  const snapshotNotice = (
    <ToolSnapshotFieldNotice
      refs={toolCall.snapshotRefs ?? []}
      onLoadFullToolCallFields={
        context.onLoadFullToolCallFields
          ? () => context.onLoadFullToolCallFields?.(toolCall.toolId)
          : undefined
      }
    />
  );

  const onOpenWorkflowRun = context.onOpenWorkflowRun;
  const runId = runDisplay?.runId;

  // Fix rules-of-hooks: all hooks must be called unconditionally before returning early to avoid workflowRun from being undefined
  // React rendering crashes when the number of hooks changes when switching to loaded.
  const primaryText = useMemo(
    () =>
      runId === undefined ? undefined : (
        <span className="min-w-0 truncate font-mono text-foreground-subtlest" title={runId}>
          {runId}
        </span>
      ),
    [runId],
  );

  // Status words are always next to dots: status is never expressed solely by color or animation (DESIGN.md accessibility rules).
  // display is only constructed on successful output, and the failure path is showFailureStatus + text panel.
  const statusLabel = useMemo(
    () =>
      runDisplay === undefined ? undefined : (
        <span className="flex shrink-0 items-center gap-1.5">
          <span
            aria-hidden="true"
            className={cn("size-1.5 rounded-full", RUN_STATUS_DOT.running)}
          />
          <span className={cn("text-ui-sm", RUN_STATUS_TEXT.running)}>{backgroundLabel}</span>
        </span>
      ),
    [backgroundLabel, runDisplay],
  );

  const renderContent = useCallback(() => {
    if (runDisplay === undefined) {
      // Old session/failure path without display: The text projection of formatModelContent is also bounded information, directly given
      // Panel, does not do JSON dump.
      const fallbackText =
        typeof toolCall.output === "string" && toolCall.output.trim().length > 0
          ? toolCall.output
          : undefined;
      if (fallbackText === undefined) return null;
      return (
        <pre
          className={`${FALLBACK_OUTPUT_MAX_HEIGHT_CLASS} mb-2 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-panel px-4 py-3 font-mono text-ui-base text-foreground-subtle`}
        >
          {fallbackText}
        </pre>
      );
    }
    return (
      <p className="mb-2 rounded-lg border border-border bg-panel px-4 py-3 text-ui-sm leading-5 text-foreground-subtle">
        {hintLabel}
      </p>
    );
  }, [hintLabel, runDisplay, toolCall.output]);

  // —— run state: compact and clickable (shared components with CreateWorkflow, see component header comments for semantics) ——
  if (context.workflowRun !== undefined) {
    const runStatusLabel = intl.formatMessage({
      id: `chat.toolCall.workflow.run.status.${context.workflowRun.status}`,
    });
    const runStepsLabel = intl.formatMessage(
      { id: "chat.toolCall.workflow.card.steps" },
      { done: context.workflowRun.nodesSettled, total: context.workflowRun.nodesTotal },
    );
    return (
      <WorkflowRunCompactCard
        ariaLabel={kindLabel}
        icon={RESUME_WORKFLOW_RUN_TOOL_ICON}
        labelText={kindLabel}
        primaryText={runDisplay?.runId ?? context.workflowRun.runId}
        workflowRun={context.workflowRun}
        statusLabel={runStatusLabel}
        stepsLabel={runStepsLabel}
        onOpen={onOpenWorkflowRun !== undefined ? () => onOpenWorkflowRun({}) : undefined}
        showIcon={context.showIcon !== false}
      >
        {snapshotNotice}
      </WorkflowRunCompactCard>
    );
  }

  // —— Folded state: ToolLayout + status keyword + expansion description ——

  const hasDetails =
    runDisplay !== undefined ||
    (typeof toolCall.output === "string" && toolCall.output.trim().length > 0);

  return (
    <>
      <ToolLayout
        toolId={toolCall.toolId}
        icon={RESUME_WORKFLOW_RUN_FALLBACK_ICON}
        showIcon={context.showIcon !== false}
        canToggle={hasDetails && (context.canToggle ?? true)}
        forceOpen={hasDetails && (context.forceOpen ?? false)}
        kindLabel={context.kindLabelOverride ?? kindLabel}
        sourceLabel={context.sourceLabel}
        primaryText={primaryText}
        secondaryText={undefined}
        statusLabel={statusLabel}
        showStatusLabel={statusLabel !== undefined}
        statusTooltip={context.errorText}
        showFailureStatus={toolCall.status === "failed"}
        isRunning={context.isRunning}
        title={toolCall.title}
        renderContent={hasDetails ? renderContent : undefined}
      />
      {snapshotNotice}
    </>
  );
}
