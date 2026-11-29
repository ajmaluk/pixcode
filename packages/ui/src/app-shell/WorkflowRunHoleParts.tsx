import { PenIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import type { TimelineFill, TimelineHole } from "@/components/workflow-timeline/timeline-holes.js";
import { workflowRunQuestionWaitedLabel } from "@/app-shell/workflowRunQuestions.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

/**
 * The blank parts on the ridge line of the side panels ("The pane" of "Holes on the timeline" in docs/dynamic-workflow/presentation.md).
 * Unpack (max-lines gate) from WorkflowRunPhaseList.tsx.
 *
 * - Blank section header: dotted line light (warning color stroke while waiting + 3px constant light halo) falls on the main track; after completion, the name is followed by a pen mark.
 * - Waiting section: How long have you been waiting, "Waiting for completion by the main agent". The full text of the reminder is not in the projection (it follows the notice) and will not be repeated here.
 * - Staged completion: a line of 24px title stands in front of the first section it is written on, the pen (14px, background color covers the main track) falls at the position of the light,
 *   Then there's the name. The completed sections are **not indented** (user revision 2026-09-29: nesting is expressed by boxes within boxes); the title is the head of this completion,
 *   Draws a frame when the pointer or focus is on it (WorkflowRunFillFrames.tsx).
 */

export function SpineHoleLamp({
  hole,
  pitch,
  track = 0,
}: {
  hole: TimelineHole;
  pitch: number;
  track?: number;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "wf-lamp absolute left-4 top-[13px] size-2.5 rounded-full border-[1.5px] border-dashed bg-background",
        hole.state === "waiting"
          ? "wf-lamp-hole-waiting border-warning"
          : "border-foreground-subtlest",
      )}
      data-lamp={`hole-${hole.state}`}
      data-testid="workflow-run-phase-lamp"
      style={track === 0 ? undefined : { left: 16 + pitch * track }}
    />
  );
}

/** The waiting blank section (docs/dynamic-workflow/presentation.md "The pane"): how long it has been waiting + "waiting for completion by the main agent" + the prompt received by the main agent. */
export function HoleWaitingBody({ hole, now }: { hole: TimelineHole; now: number }) {
  const { intl } = usePixCodeIntl();
  const waited = workflowRunQuestionWaitedLabel(hole.since, now, (descriptor, values) =>
    intl.formatMessage(descriptor, values),
  );
  return (
    <div
      className="flex flex-col gap-1 pb-3 pr-3 text-ui-sm text-foreground-subtle"
      data-testid="workflow-run-hole-waiting"
    >
      <span className="text-warning">
        {intl.formatMessage({ id: "chat.toolCall.workflow.run.hole.waitingFor" })}
        {waited === undefined ? null : ` · ${waited}`}
      </span>
      {hole.prompt === undefined ? null : (
        <p
          className="whitespace-pre-wrap break-words text-foreground"
          data-testid="workflow-run-hole-prompt"
        >
          {hole.prompt}
        </p>
      )}
    </div>
  );
}

/**
 * Completed title line: standing in front of the first verse in which it is written. The main rail runs through this row from top to bottom, with the pen cap on the rail (the background color covers that section).
 * It is the legend of the box: both the pen and the name have a background color, and the upper edge of the box passes behind them. Hovering only changes the word color and does not lay out the background (the name is laid out when the background is laid out)
 * The background color becomes a patch). Clicking it is on the same path as the node head (the expansion/drop point is managed by the list); tooltip is on the same line as the head on the card.
 */
export function FillHeadingRow({
  fill,
  fresh = false,
  on = false,
  onSelect,
  textColumn,
}: {
  fill: TimelineFill;
  textColumn: { paddingLeft: number } | undefined;
  /** Its frame is painted at the moment. */
  on?: boolean;
  /** Completion of the two seconds just before run: the pen and name are dyed in warning color. */
  fresh?: boolean;
  onSelect?: () => void;
}) {
  const { intl, locale } = usePixCodeIntl();
  // The time is formatted according to the interface language (if locale is not passed, it will fall into the system language, for example, the Chinese system + Japanese interface displays "3:00 PM")
  const time =
    fill.filledAt === undefined ? undefined : new Date(fill.filledAt).toLocaleTimeString(locale);
  const title = intl.formatMessage(
    {
      id:
        time === undefined
          ? "chat.toolCall.workflow.hole.head.title.untimed"
          : "chat.toolCall.workflow.hole.head.title",
    },
    { name: fill.name, time: time ?? "" },
  );
  const body = (
    <>
      <span
        aria-hidden
        className="absolute left-[14px] top-[5px] grid size-3.5 place-items-center bg-background"
      >
        <PenIcon className="size-3.5" />
      </span>
      <span className="min-w-0 truncate bg-background pr-1.5 text-ui-sm font-medium">
        {fill.name}
      </span>
    </>
  );
  const className = cn(
    "wf-fill-head relative flex h-6 w-full items-center gap-1.5 pl-[39px] pr-3 text-left outline-none",
    fresh ? "text-warning" : on ? "text-foreground" : "text-foreground-subtle",
  );
  const shared = {
    className,
    "data-fill-head": fill.holeId,
    "data-fill-heading": fill.holeId,
    "data-fill-on": on ? "true" : undefined,
    "data-testid": "workflow-run-fill-heading",
    style: textColumn,
    title,
  };
  return onSelect === undefined ? (
    <div {...shared}>{body}</div>
  ) : (
    <button
      {...shared}
      aria-label={intl.formatMessage(
        { id: "chat.toolCall.workflow.hole.open" },
        { name: fill.name },
      )}
      className={cn(
        className,
        "cursor-pointer hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40",
      )}
      onClick={onSelect}
      type="button"
    >
      {body}
    </button>
  );
}
