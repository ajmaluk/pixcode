import { PenIcon } from "lucide-react";
import type { WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import { cn } from "@/components/lib/utils.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { TimelineHole } from "./timeline-holes.js";

/**
 * Blank small parts (docs/dynamic-workflow/presentation.md "Holes on the timeline"), shared by cards, side panels and tool rows:
 * After stageless completion, there is the pen mark next to the station name (its header), the waiting metadata word "waiting for completion", and the "{n} blank to be completed" chip on the header and side panel.
 *
 * The blank type (the T of `hole<T>`) **does not appear on any interface**: it is a contract between the compiler and the main agent, and is not intended to be read by the user.
 * something. In the actual test on 2026-09-28, it was hung as a constant-width logo after the site name: `{ target: string; reason: string }`
 * Such original text fills up the site header and squeezes the site name to zero width - so only the name is left here.
 */
export function HoleFillMark({ className, holeId }: { className?: string; holeId: string }) {
  // The pen mark is the head of the completion without phases (presentation.md "Filled without phases"): the pointer falls on it, the timeline and the side panel
  // Draw the box for this station (`data-fill-head`).
  return (
    <span
      className={cn(
        "inline-flex h-4 shrink-0 items-center rounded-sm bg-tag px-1 text-foreground-subtle transition-colors hover:bg-surface-hover hover:text-foreground",
        className,
      )}
      data-fill-head={holeId}
      data-testid="workflow-hole-fill-mark"
    >
      <PenIcon aria-hidden className="size-2.5" />
    </span>
  );
}

/** "Waiting for completion" on the right side of the site header: warning color, no line break; only appears when run stops on this blank space. */
export function HoleWaitingMeta({ hole }: { hole: TimelineHole | undefined }) {
  const { intl } = usePixCodeIntl();
  if (hole?.state !== "waiting") return null;
  return (
    <span
      className="shrink-0 whitespace-nowrap text-ui-xs text-warning"
      data-testid="workflow-hole-waiting"
    >
      {intl.formatMessage({ id: "chat.toolCall.workflow.hole.waiting" })}
    </span>
  );
}

/** The same chip of the side panel status header: directly read the blank table of run and count the waiting ones. */
export function RunHolesWaitingChip({
  run,
  testId,
}: {
  run: Pick<WorkflowRunState, "holes"> | undefined;
  testId: string;
}) {
  const count = (run?.holes ?? []).filter((hole) => hole.state === "waiting").length;
  return <HolesWaitingChip count={count} testId={testId} />;
}

/**
 * "{n} spaces are left blank to be completed" chip (run card header, side panel status header): pen icon, which falls on the slot of the problem chip; two can be in at the same time.
 * The same face as the problem chip (warning color 12% bottom, `text-ui-xs`), you can click to open the run details.
 */
export function HolesWaitingChip({
  count,
  onOpen,
  testId = "workflow-digest-holes",
}: {
  count: number;
  onOpen?: () => void;
  testId?: string;
}) {
  const { intl } = usePixCodeIntl();
  if (count <= 0) return null;
  const label = intl.formatMessage(
    {
      id:
        count === 1 ? "chat.toolCall.workflow.digest.hole" : "chat.toolCall.workflow.digest.holes",
    },
    { count },
  );
  const face =
    "wf-arrive flex shrink-0 items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--color-warning)_12%,transparent)] py-0.5 pl-1.5 pr-2 text-ui-xs font-medium text-warning";
  return onOpen === undefined ? (
    <span className={face} data-testid={testId}>
      <PenIcon aria-hidden className="size-3" />
      {label}
    </span>
  ) : (
    <button
      className={cn(
        face,
        "cursor-pointer outline-none transition-colors hover:bg-[color-mix(in_oklab,var(--color-warning)_20%,transparent)] focus-visible:ring-2 focus-visible:ring-ring/40",
      )}
      data-testid={testId}
      onClick={onOpen}
      type="button"
    >
      <PenIcon aria-hidden className="size-3" />
      {label}
    </button>
  );
}
