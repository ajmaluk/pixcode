import type { CSSProperties } from "react";
import { cn } from "@/components/lib/utils.js";
import type { TimelineInk } from "./timeline-model.js";

/**
 * chevron of stream rails (docs/dynamic-workflow/presentation.md "Stream rails"): the rail breaks in the middle of its visible span
 * A section of `STREAM_GAP`, with a group of `›››` standing in the gap - three 5px apart, each 2.6 × 6.4, stroke 1.35, rounded head and rounded corners, facing the flow.
 * direction. Ink on chevron: `faint` (nothing has passed yet) is workflow-trace, `strong` (has been in the past, not at this moment) is
 * workflow-trace-strong, `march` (both ends are running, things are passing) are warning colors, and three lights up in sequence along the flow direction
 * (`wf-stream-flow`, 1.2s round, 0.15s apart). The track itself doesn't move; only the chevron moves.
 *
 * Drawn in SVG coordinates (the arc layer of the card and the track layer of the belt are both SVG); the DOM track of the header row uses {@link StreamChevronsBox}
 * Wrap a layer of small SVG. Use the ridges vertically, two pieces, facing down.
 */
export const STREAM_GAP = 22;
const PITCH = 5;
const HALF_WIDTH = 1.3;
const HALF_HEIGHT = 3.2;
const STAGGER_S = 0.15;

const STROKE: Record<TimelineInk, string> = {
  faint: "var(--color-workflow-trace)",
  march: "var(--color-warning)",
  strong: "var(--color-workflow-trace-strong)",
};

export type StreamDirection = "right" | "left" | "down";

/** A set of chevron paths (pure functions): centered at (x, y), `count` elements are arranged along `direction` and point towards it. */
export function streamChevronPaths(
  x: number,
  y: number,
  direction: StreamDirection,
  count = 3,
): string[] {
  const sign = direction === "left" ? -1 : 1;
  return Array.from({ length: count }, (_, k) => {
    const offset = (k - (count - 1) / 2) * PITCH * sign;
    if (direction === "down") {
      const cy = y + offset;
      return `M${x - HALF_HEIGHT},${cy - HALF_WIDTH} L${x},${cy + HALF_WIDTH} L${x + HALF_HEIGHT},${cy - HALF_WIDTH}`;
    }
    const cx = x + offset;
    return `M${cx - HALF_WIDTH * sign},${y - HALF_HEIGHT} L${cx + HALF_WIDTH * sign},${y} L${cx - HALF_WIDTH * sign},${y + HALF_HEIGHT}`;
  });
}

export function StreamChevrons({
  count = 3,
  direction = "right",
  ink,
  x,
  y,
}: {
  x: number;
  y: number;
  ink: TimelineInk;
  direction?: StreamDirection;
  count?: number;
}) {
  const flowing = ink === "march";
  return (
    <g aria-hidden data-stream-ink={ink} data-testid="workflow-stream-chevrons">
      {streamChevronPaths(x, y, direction, count).map((d, k) => (
        <path
          className={cn("wf-ink", flowing && "wf-stream-flow")}
          d={d}
          fill="none"
          key={d}
          stroke={STROKE[ink]}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.35}
          // Lights up in sequence: the kth one along the flow direction is 0.15 s·k later.
          style={flowing ? { animationDelay: `${k * STAGGER_S}s` } : undefined}
        />
      ))}
    </g>
  );
}

/** A small piece of SVG used in the DOM: the center is attached to the host (left, top), and the host is responsible for disconnecting its own lines here. */
export function StreamChevronsBox({
  count = 3,
  direction = "right",
  ink,
  style,
}: {
  ink: TimelineInk;
  direction?: StreamDirection;
  count?: number;
  style?: CSSProperties;
}) {
  const vertical = direction === "down";
  const long = (count - 1) * PITCH + 2 * HALF_HEIGHT + 2;
  const width = vertical ? 2 * HALF_HEIGHT + 2 : long;
  const height = vertical ? long : 2 * HALF_HEIGHT + 2;
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute overflow-visible"
      height={height}
      style={{ transform: "translate(-50%, -50%)", ...style }}
      viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`}
      width={width}
    >
      <StreamChevrons count={count} direction={direction} ink={ink} x={0} y={0} />
    </svg>
  );
}
