import { PenIcon } from "lucide-react";
import type { ToolCallCreateWorkflowCausalityGraph } from "@pixcode/shared/pixcode-protocol-v4";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

/**
 * The blank line of the confirmation window ("The hole station" of "Holes on the timeline" in docs/dynamic-workflow/presentation.md):
 * The blank space that is still open is arranged in a row of chips in source code order (pen, name; type is not on the interface), and the following sentence "will pause when running to the blank space, waiting for the main agent"
 * Continue after completion. "——The user approves a run that will stop and wait for the code. This sentence must be read before pressing Allow. If there is no space left, the entire row will be absent.
 * Detach (max-lines gate) from WorkflowPermissionBlock.tsx.
 */
export function WorkflowPermissionHoles({
  holes,
}: {
  holes: NonNullable<ToolCallCreateWorkflowCausalityGraph["holes"]> | undefined;
}) {
  const { intl } = usePixCodeIntl();
  if (holes === undefined || holes.length === 0) return null;
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
      data-testid="workflow-permission-holes"
    >
      <span className="shrink-0 text-ui-sm text-foreground-subtlest">
        {intl.formatMessage({ id: "chat.permission.workflow.holes.label" })}
      </span>
      {holes.map((hole) => (
        <span
          className="inline-flex h-6 min-w-0 items-center gap-1.5 rounded-md border border-border bg-surface px-2 text-ui-sm text-foreground"
          data-hole-id={hole.siteId}
          data-testid="workflow-permission-hole"
          key={hole.siteId}
          title={hole.name}
        >
          <PenIcon aria-hidden className="size-3.5 shrink-0 text-foreground-subtle" />
          <span className="min-w-0 truncate">{hole.name}</span>
        </span>
      ))}
      <span className="text-ui-sm text-foreground-subtlest">
        {intl.formatMessage({ id: "chat.permission.workflow.holes.note" })}
      </span>
    </div>
  );
}
