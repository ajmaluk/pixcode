import { SidebarNativeTooltip } from "@/ControlHintTooltip.js";
// Mini track for workflow running (docs/dynamic-workflow/presentation.md "The sidebar run line"): 6px light button
// Arrange the statements in order, with 6×1px rail segments in between - use strong colors to control the flow of segments, and draw double line segments between two parallel stations; fold when more than six stations
// Operating station ±2 with "+n" tail. The sidebar run line shares this component with the task island's run line: a run looks the same in both places.
import { cn } from "@/components/lib/utils.js";
import { STATUS_DOT } from "@/components/workflow-graph/run-status-presentation.js";
import type { WorkflowRunRail as WorkflowRunRailModel } from "@/lib/workflowRunLine.js";

export interface WorkflowRunRailIntl {
  formatMessage: (desc: { id: string }, values?: Record<string, string>) => string;
}

const TRACE_FAINT = "var(--color-workflow-trace)";
const TRACE_STRONG = "var(--color-workflow-trace-strong)";

export function WorkflowRunRail({
  rail,
  intl,
}: {
  rail: WorkflowRunRailModel;
  intl: WorkflowRunRailIntl;
}) {
  if (rail.implicit) {
    return (
      <span
        data-workflow-run-rail="true"
        data-implicit="true"
        className="flex shrink-0 items-center"
      >
        <span aria-hidden="true" className={cn("size-1.5 rounded-full", STATUS_DOT.running)} />
      </span>
    );
  }
  return (
    <span data-workflow-run-rail="true" className="flex shrink-0 items-center">
      {rail.stations.map((station, index) => (
        <span key={`${station.name}:${index}`} className="flex items-center">
          {index > 0 ? (
            station.twin === true ? (
              // Double line segment: This station is parallel to the previous station, and the control flow does not go from that station to this station. Two 1px lines 2px apart
              // (Container 4px, one above and below), the width and ink color rules are exactly the same as ordinary paragraphs.
              <span
                aria-hidden="true"
                data-rail-segment={station.reached ? "strong" : "faint"}
                data-rail-twin="true"
                className="flex h-1 w-1.5 flex-col justify-between"
              >
                <span
                  className="h-px w-full"
                  style={{ backgroundColor: station.reached ? TRACE_STRONG : TRACE_FAINT }}
                />
                <span
                  className="h-px w-full"
                  style={{ backgroundColor: station.reached ? TRACE_STRONG : TRACE_FAINT }}
                />
              </span>
            ) : (
              <span
                aria-hidden="true"
                data-rail-segment={station.reached ? "strong" : "faint"}
                className="h-px w-1.5"
                style={{ backgroundColor: station.reached ? TRACE_STRONG : TRACE_FAINT }}
              />
            )
          ) : null}
          {station.hole === undefined ? (
            <SidebarNativeTooltip>
              <span
                aria-hidden="true"
                data-rail-station={station.status}
                title={station.name}
                className={cn("size-1.5 rounded-full", STATUS_DOT[station.status])}
              />
            </SidebarNativeTooltip>
          ) : (
            // Leave blank ("The sidebar" of "Holes on the timeline" in docs/dynamic-workflow/presentation.md):
            // Dotted line 6px light, warning color when waiting. After completion, it will be an ordinary station, and this branch will no longer go.
            <SidebarNativeTooltip>
              <span
                aria-hidden="true"
                data-rail-station={station.status}
                data-rail-hole={station.hole}
                title={station.name}
                className={cn(
                  "size-1.5 rounded-full border border-dashed bg-transparent",
                  station.hole === "waiting" ? "border-warning" : "border-foreground-subtlest",
                )}
              />
            </SidebarNativeTooltip>
          )}
        </span>
      ))}
      {rail.hidden > 0 ? (
        <span className="ml-1 text-ui-xs leading-none text-foreground-subtlest">
          {intl.formatMessage(
            { id: "taskList.workflowRun.moreStations" },
            { count: String(rail.hidden) },
          )}
        </span>
      ) : null}
    </span>
  );
}
