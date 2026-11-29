import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { cn } from "@/components/lib/utils.js";
import {
  RUN_STATUS_DOT,
  RUN_STATUS_TEXT,
} from "@/components/workflow-graph/run-status-presentation.js";
import type { WorkflowRunCardSummary } from "@/ToolCallBlocks/shared.js";

function isInteractiveDescendant(target: EventTarget | null, card: HTMLElement): boolean {
  if (!(target instanceof Element)) return false;
  const interactive = target.closest("button, a, input, textarea, select, [role='button']");
  // The card itself has role=button, closest will make the card hit itself anywhere, so "click the card to open the details"
  // It will never be executed (original bug of plan card). Only real child controls are intercepted here.
  return interactive !== null && interactive !== card;
}

/**
 * A compact clickable card for workflow run - the "third state of run state" shared by CreateWorkflow and ResumeWorkflowRun tool cards.
 *
 * The whole card is the entry point (DESIGN.md's semantic color + existing run state vocabulary): the measured discoverability failure is exactly
 * Because the entrance was once buried in the unfolded card body. The two callers only change labelText and primaryText (create uses
 * Workflow name, resume (use runId), status words and step count are all driven by the connection summary in real time.
 *
 * The absence of `onOpen` means pure display state: no role/tabIndex/hover - the host only injects it when there is indeed an openable run.
 * callback (gated semantics of `ToolCallBlockRenderContext.onOpenWorkflowRun`).
 */
export function WorkflowRunCompactCard({
  ariaLabel,
  icon,
  labelText,
  primaryText,
  primaryTitle,
  workflowRun,
  statusLabel,
  stepsLabel,
  onOpen,
  showIcon,
  children,
}: {
  ariaLabel: string;
  icon: ReactNode;
  labelText: string;
  primaryText: string;
  primaryTitle?: string;
  workflowRun: WorkflowRunCardSummary;
  statusLabel: string;
  stepsLabel: string;
  onOpen: (() => void) | undefined;
  showIcon: boolean;
  /** Additional content under the card (such as ToolSnapshotFieldNotice) is rendered with the card. */
  children?: ReactNode;
}) {
  // Click / Enter / Space for the whole card - follow the plan card idiom of switch-mode.tsx verbatim, including two reasons for guarding:
  // The card itself has role=button, so the card itself must be excluded from the judgment, otherwise "click the card to open details" will never be executed;
  // The keydown of the sub-control will continue to bubble up to the entire card, and one keyboard operation will open the details page twice.
  const handleCardClick = (event: MouseEvent<HTMLElement>) => {
    if (!onOpen) return;
    if (!isInteractiveDescendant(event.target, event.currentTarget)) onOpen();
  };
  const handleCardKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!onOpen) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    if (isInteractiveDescendant(event.target, event.currentTarget)) return;
    event.preventDefault();
    onOpen();
  };

  return (
    <>
      <section
        aria-label={ariaLabel}
        className={cn(
          "flex w-full min-w-0 items-center gap-2 overflow-hidden rounded-xl border border-card-border bg-card px-3 py-2.5 text-foreground shadow-xs outline-none transition-colors",
          onOpen
            ? "hover:border-border-hover focus-visible:border-input-border-focused focus-visible:ring-2 focus-visible:ring-ring/40"
            : undefined,
        )}
        data-testid="workflow-run-card"
        data-workflow-run-id={workflowRun.runId}
        data-workflow-run-status={workflowRun.status}
        onClick={handleCardClick}
        onKeyDown={handleCardKeyDown}
        role={onOpen ? "button" : undefined}
        tabIndex={onOpen ? 0 : undefined}
      >
        {showIcon ? icon : null}
        <span className="shrink-0 text-ui-base font-medium text-foreground-subtle">
          {labelText}
        </span>
        {/* The workflow name is the interface title, using the default font to avoid being treated as code and displayed in a fixed-width font. */}
        <span
          className="min-w-0 flex-1 truncate text-ui-base text-foreground-subtlest"
          title={primaryTitle ?? primaryText}
        >
          {primaryText}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {/* The status word is always next to the dot: status is never expressed solely by color or animation. */}
          <span
            aria-hidden="true"
            className={cn("size-1.5 shrink-0 rounded-full", RUN_STATUS_DOT[workflowRun.status])}
          />
          <span className={cn("text-ui-sm", RUN_STATUS_TEXT[workflowRun.status])}>
            {statusLabel}
          </span>
        </span>
        {/* The number of steps is "how many have been settled during the schedule", not the percentage of the whole process - there is no static total in dynamic workflows. */}
        <span className="shrink-0 font-mono text-ui-xs tabular-nums text-foreground-subtlest">
          {stepsLabel}
        </span>
      </section>
      {children}
    </>
  );
}
