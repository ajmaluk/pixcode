import { workflowRunStepCounts, type WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import { cn } from "@/components/lib/utils.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

/**
 * "Only show details of {shown}/{total} steps" (docs/dynamic-workflow/presentation.md "The run card"
 * and "The run pane"): After run hits `WORKFLOW_RUNS_LIMITS.maxNodes`, the instance table stops on the bounds, and it
 * The above numbers (number of steps, number of settlements) have included those outside the table. This line is talking about this difference - what didn't stop was the run,
 * What stops is the details of each step**.
 *
 * Cards and details pages share the same implementation: the same run must say the same sentence on both sides.
 *
 * Appears only if there are actual instances being excluded. `truncated` itself will also be used by small tables such as reports / artifacts / phases
 * When the boundary is set (workflow-runs.ts), there are many steps at that time. It is nonsense to say "only 40/40 steps are displayed".
 */
export function WorkflowTruncatedNotice({
  className,
  run,
  testId,
}: {
  className?: string;
  /** This run in the living projection; its absence (the run has been eliminated from the projection) means that it cannot be discussed. */
  run: WorkflowRunState | undefined;
  testId: string;
}) {
  const { intl } = usePixCodeIntl();
  if (run?.truncated !== true) return null;
  const shown = run.nodes.length;
  const { total } = workflowRunStepCounts(run);
  if (shown >= total) return null;
  return (
    <p
      className={cn("min-w-0 text-ui-xs text-foreground-subtlest", className)}
      data-testid={testId}
    >
      {/* The two numbers do not add thousandths: the section of the summary line next to them (`{done}/{total} steps`) is the bare number.
          A "2,001" and a "2001" in the same block are more glaring than having one more separator. */}
      {intl.formatMessage({ id: "chat.toolCall.workflow.run.truncated" }, { shown, total })}
    </p>
  );
}
