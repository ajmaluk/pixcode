import {
  TID_WORKFLOW_DETAIL_MENU,
  TID_WORKFLOW_DETAIL_PROJECT,
  TID_WORKFLOW_DETAIL_RUN,
  TID_WORKFLOW_ACTION_DELETE,
  TID_WORKFLOW_ACTION_MOVE,
  type PixCodeSavedWorkflowEntry,
} from "@pixcode/shared";
import { testId } from "@pixcode/shared/test-ids";
import { Button } from "@/components/ui/button.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import {
  AutomationMoreHorizontalIcon,
  AutomationRunNowIcon,
  AutomationTrashIcon,
} from "@/settings/AutomationDesignPrimitives.js";

interface SavedWorkflowDetailHeaderProps {
  name: string;
  /** Attribution tag next to the title: project name, global file is "Global". */
  projectLabel: string;
  description: string;
  entry: PixCodeSavedWorkflowEntry | undefined;
  busy: boolean;
  onRun: () => void;
  onRevise: () => void;
  onCopyPath: () => void;
  /** Scope action: Project file "Promote to global" (AI summary) / Global file "Move to project..."; only appears when passed in. */
  onMove?: () => void;
  onDelete: () => void;
}

/**
 * Header row of the details page: title + attribution subscript + description + "Run" and ⋯ menu on the upper right. Detach from the details page to maintain max-lines (≤400).
 */
export function SavedWorkflowDetailHeader({
  name,
  projectLabel,
  description,
  entry,
  busy,
  onRun,
  onRevise,
  onCopyPath,
  onMove,
  onDelete,
}: SavedWorkflowDetailHeaderProps) {
  const { intl } = usePixCodeIntl();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1.5">
        {/* Bugfix: Project ownership was originally the middle level of the breadcrumb (Automation › Project › Name). But the items are just a group in the list,
            It’s not a page. That level has nowhere to go. It can only be made into text that cannot be clicked, but the color is the same as that of the level that can be clicked. It looks like it’s broken.
            Link. Change the breadcrumbs back to two levels, move the attribution here, and write it as a subscript that is clearly not a control (the same as the list group header)
            The "current" subscript has the same style). */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h1 className="min-w-0 text-ui-xl font-semibold text-foreground">{name}</h1>
          <span
            data-testid={TID_WORKFLOW_DETAIL_PROJECT}
            className="max-w-60 truncate rounded-sm border border-border px-1.5 text-ui-xs leading-4 text-foreground-subtlest"
          >
            {projectLabel}
          </span>
        </div>
        {description ? <p className="text-ui-base text-foreground-subtle">{description}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button
          type="button"
          size="lg"
          data-icon="inline-start"
          data-testid={TID_WORKFLOW_DETAIL_RUN}
          disabled={busy || !entry}
          onClick={onRun}
        >
          <AutomationRunNowIcon className="size-4" aria-hidden="true" />
          {intl.formatMessage({ id: "workflows.hub.detail.run" })}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              aria-label={intl.formatMessage({ id: "workflows.hub.card.menu" })}
              data-testid={TID_WORKFLOW_DETAIL_MENU}
              disabled={busy}
            >
              <AutomationMoreHorizontalIcon className="size-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onRevise}>
              {intl.formatMessage({ id: "workflows.hub.card.revise" })}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onCopyPath}>
              {intl.formatMessage({ id: "workflows.hub.card.copyPath" })}
            </DropdownMenuItem>
            {onMove ? (
              <DropdownMenuItem
                data-testid={testId(TID_WORKFLOW_ACTION_MOVE, name)}
                onSelect={onMove}
              >
                {intl.formatMessage({
                  id:
                    entry?.scope === "global"
                      ? "workflows.hub.card.moveToProject"
                      : "workflows.hub.card.promoteToGlobal",
                })}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              data-testid={testId(TID_WORKFLOW_ACTION_DELETE, name)}
              className="text-destructive focus:text-destructive"
              onSelect={onDelete}
            >
              <AutomationTrashIcon />
              {intl.formatMessage({ id: "workflows.hub.card.delete" })}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
