import { ArrowUpRightIcon } from "lucide-react";
import { useMemo } from "react";
import { WORKFLOW_CARD_ICON } from "@/components/workflow-timeline/WorkflowCardChrome.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { ToolLayout } from "@/ToolCallBlocks/ToolLayout.js";
import type { WorkflowRunCardSummary } from "@/ToolCallBlocks/shared.js";

/**
 * The completion row that has been connected to run (docs/dynamic-workflow/presentation.md "The fill row"): "Blank completion of {name} {k} stage {m} subagents ↗". The count is the completion **written** this time, not the entire run; the blank type will not be displayed on the interface.
 */
export interface WorkflowFillSummary {
  name: string;
  phases: number;
  agents: number;
}

export function WorkflowToolSummary({
  toolCallId,
  summary,
  onOpen,
  amend = false,
  fill,
}: {
  toolCallId: string;
  summary: WorkflowRunCardSummary;
  onOpen?: () => void;
  /** AmendWorkflow initiating line: the category word is replaced with "Workflow has been adjusted". */
  amend?: boolean;
  /** FillWorkflowHole row: count of blank words and completions; `amend` is not looked at when present. */
  fill?: WorkflowFillSummary;
}) {
  const { intl } = usePixCodeIntl();
  // ToolLayout is a memo component: primaryText If JSX is inlined, memo will be broken every time it is rendered (reactStableReferences test will block it).
  // Counting only counts subagents; when the host does not count subagents, leave that section blank, leaving only ↗.
  const agents = fill === undefined ? summary.agents : fill.agents;
  const primaryText = useMemo(
    () => (
      <span className="inline-flex min-w-0 items-center gap-2">
        {fill === undefined ? null : (
          <>
            <span className="min-w-0 truncate" data-testid="workflow-summary-hole-name">
              {fill.name}
            </span>
            <span data-testid="workflow-summary-hole-phases">
              {intl.formatMessage(
                { id: "chat.toolCall.workflow.hole.phasesAdded" },
                { count: fill.phases },
              )}
            </span>
          </>
        )}
        <span
          data-testid="workflow-summary-agents"
          className="inline-flex items-center gap-2 text-foreground-subtlest"
        >
          {agents === undefined
            ? null
            : intl.formatMessage(
                {
                  id:
                    agents === 1
                      ? "chat.toolCall.workflow.card.agent"
                      : "chat.toolCall.workflow.card.agents",
                },
                { count: agents },
              )}
          {onOpen ? (
            <ArrowUpRightIcon
              data-summary-chevron
              aria-hidden
              className="size-4 shrink-0 text-foreground-subtle opacity-0 transition-opacity group-hover/tool-summary:opacity-100 group-focus-visible/tool-summary:opacity-100"
            />
          ) : null}
        </span>
      </span>
    ),
    [agents, fill, intl, onOpen],
  );
  const kindId =
    fill !== undefined
      ? "chat.toolCall.workflow.hole.filled"
      : amend
        ? "chat.toolCall.workflow.amend.amended"
        : "chat.toolCall.workflow.ran";
  return (
    <div
      data-testid="workflow-tool-summary"
      data-tool-call-id={toolCallId}
      data-workflow-run-id={summary.runId}
    >
      <ToolLayout
        toolId={toolCallId}
        icon={WORKFLOW_CARD_ICON}
        kindLabel={intl.formatMessage({ id: kindId })}
        canToggle={false}
        primaryText={primaryText}
        summaryAction={
          onOpen
            ? {
                ariaLabel: intl.formatMessage({ id: "chat.toolCall.workflow.openRunDetails" }),
                onActivate: onOpen,
              }
            : undefined
        }
      />
    </div>
  );
}
