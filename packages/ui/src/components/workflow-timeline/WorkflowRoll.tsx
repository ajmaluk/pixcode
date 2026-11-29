import { Fragment, type ReactNode } from "react";
import { CircleCheckIcon, CircleXIcon, LoaderCircle } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import type { StepRunStatus } from "@/components/workflow-graph/types.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { RollGroup } from "./roster-model.js";
import type { TimelinePill } from "./timeline-model.js";

/**
 * Roster Behind the Door: Sideboard Roster Station Not Nailed
 * People, each once, are grouped according to status, the group order is the attention order (failed → running → pending → done), and the order of participants in the group.
 * The group header is the item in the counting row - icon, number of people, status word, semantic color, with a thin line on the right pulled to the side - so the counting row does not have to be when the door is open
 * Appear again. Rows are rendered by the caller (each side has its own wiring), here only two columns are arranged, and entry delays are issued.
 *
 * Those outside the list (`unlisted`) have no line left: the gate and count lines count them, and the list can only explain the difference with a line of plain text at the end.
 * Instead of pretending that those things are there (remember "those things outside the surface").
 */
/** Rows land sequentially: 8 ms per row, 400 ms cap (follow the rhythm of the grid; a 30 ms pill cadence is too slow for a roll list). */
export const ROW_STAGGER_MS = 8;
export const ROW_STAGGER_CAP_MS = 400;

const GROUP_TONE: Record<StepRunStatus, string> = {
  done: "text-success",
  failed: "text-destructive",
  pending: "text-foreground-subtlest",
  running: "text-warning",
};

function GroupIcon({ status }: { status: StepRunStatus }) {
  if (status === "done") return <CircleCheckIcon aria-hidden className="size-2.5" />;
  if (status === "running") {
    return (
      <LoaderCircle aria-hidden className="size-2.5 animate-spin motion-reduce:animate-none" />
    );
  }
  if (status === "failed") return <CircleXIcon aria-hidden className="size-2.5" />;
  return <span aria-hidden className="size-2 rounded-full border-[1.5px] border-current" />;
}

export function WorkflowRoll({
  groups,
  renderRow,
  unlisted = 0,
}: {
  groups: readonly RollGroup[];
  /** Render a row; `enterDelayMs` is the landing delay of this row in the entire list. */
  renderRow: (pill: TimelinePill, enterDelayMs: number) => ReactNode;
  /** The number of sub-agents that cannot be listed in this station (those who have finished running and those who have not yet run are counted); zero means that the row of plain characters is absent. */
  unlisted?: number;
}) {
  const { intl } = usePixCodeIntl();
  let index = 0;
  return (
    <div className="wf-unfold grid grid-cols-2 gap-x-2 pt-0.5" data-testid="workflow-roster-roll">
      {groups.map((group) => {
        const label = intl.formatMessage(
          { id: `chat.toolCall.workflow.timeline.roster.${group.status}` },
          { count: group.pills.length },
        );
        // Entries in both languages ​​begin with the number of people (`{count} done` / `{count} completed`): The number of people is in bold, the rest is as usual.
        const split = /^(\d+)(.*)$/.exec(label);
        return (
          <Fragment key={group.status}>
            <div
              aria-level={4}
              className={cn(
                "col-span-2 mt-1 flex h-[22px] items-center gap-[5px] pl-1 font-mono text-ui-xs leading-none tabular-nums first:mt-0",
                GROUP_TONE[group.status],
              )}
              data-roll-group={group.status}
              data-testid="workflow-roll-heading"
              role="heading"
            >
              <GroupIcon status={group.status} />
              {split === null ? (
                <span>{label}</span>
              ) : (
                <>
                  <span className="font-medium">{split[1]}</span>
                  <span>{split[2]!.trim()}</span>
                </>
              )}
              <span aria-hidden className="ml-[3px] h-px flex-1 bg-border" />
            </div>
            {group.pills.map((pill) =>
              renderRow(pill, Math.min(ROW_STAGGER_MS * index++, ROW_STAGGER_CAP_MS)),
            )}
          </Fragment>
        );
      })}
      {unlisted <= 0 ? null : (
        <p
          className="col-span-2 mt-1.5 min-w-0 text-ui-xs text-foreground-subtlest"
          data-testid="workflow-roll-unlisted"
        >
          {intl.formatMessage(
            {
              id:
                unlisted === 1
                  ? "chat.toolCall.workflow.timeline.roster.unlisted.one"
                  : "chat.toolCall.workflow.timeline.roster.unlisted.many",
            },
            { count: unlisted },
          )}
        </p>
      )}
    </div>
  );
}
