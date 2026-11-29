import type { TimelineStation } from "./timeline-model.js";
import { fillContains, type HoleParents, type TimelineFill } from "./timeline-holes.js";
import {
  HEAD_ROW,
  MARK_X,
  RAIL_ROW,
  STATION_WIDTH,
  stationX,
  type TimelineLayout,
} from "./timeline-geometry.js";

/**
 * The completed box (docs/dynamic-workflow/presentation.md "Filled with phases" of "Holes on the timeline" and
 * "The stroke"): A 1px line, rounded corners 8, surrounding what is written once completed, only when the pointer falls on its **head** (or keyboard
 * It is drawn when the focus is on the head); it is drawn by itself in the two seconds after completion is connected to run. The line is **one stroke**: starting from the starting point of the upper edge, clockwise
 * Go around in a circle and return to the starting point - the starting point of the completion with a head is the x of the pen (the head is the legend, the line emerges from the right end of the name and ends at the pen), and the completion without a head
 * Starting from the upper left corner. Pure geometry, no React, no DOM.
 *
 * Reason for repair (actual measurement on 2026-09-29): The previous "area" was a colored background, and the pointer would light up when it landed on any station/pill in the completion.
 * It flashes when you swipe across the card; nested completions are stacked into dark and light pieces, reading like panels; there is nothing on the side panels.
 */

/** The amount by which the box extends beyond the sides of the column it encloses. */
export const FRAME_OUTSET = 8;
/** The amount by which each layer of nested boxes starting from the same column shrinks inwards. */
export const FRAME_NEST_INSET = 4;
/** Rounded corners of the box. */
export const FRAME_RADIUS = 8;
/** The space left for the line on both sides of the first line. */
export const FRAME_LEGEND_GAP = 4;

/** The bounding rectangle of the box (integer pixels), `start` is the x at the upper edge of the pen; if absent, the pen starts from the upper left corner. */
export interface FrameBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  start?: number;
}

export interface TimelineFrame {
  holeId: string;
  box: FrameBox;
  /** Completion time: the fresh state (two seconds) counts as it. */
  filledAt?: number;
}

/**
 * A path drawn in one stroke: starting from `start` on the upper edge, going right, going around clockwise, and returning to `start`. 1px line falls on half a pixel
 * It’s not blurry: the rectangle is moved inwards by half a pixel. `pathLength` is given 1 by the caller, and the dashed line offset goes from 1 to 0 to "draw".
 */
export function framePath(box: FrameBox, radius = FRAME_RADIUS): string {
  const x0 = box.x0 + 0.5;
  const y0 = box.y0 + 0.5;
  const x1 = box.x1 - 0.5;
  const y1 = box.y1 - 0.5;
  const r = Math.max(0, Math.min(radius, (x1 - x0) / 2, (y1 - y0) / 2));
  const start = Math.min(Math.max(box.start ?? x0 + r, x0 + r), x1 - r);
  return [
    `M${start},${y0}`,
    `H${x1 - r}`,
    `Q${x1},${y0} ${x1},${y0 + r}`,
    `V${y1 - r}`,
    `Q${x1},${y1} ${x1 - r},${y1}`,
    `H${x0 + r}`,
    `Q${x0},${y1} ${x0},${y1 - r}`,
    `V${y0 + r}`,
    `Q${x0},${y0} ${x0 + r},${y0}`,
    `H${start}`,
  ].join(" ");
}

/** Stageless completion: Leave your own site tags blank, those not in `fills` (their boxes are only one column around yourself). */
export interface FillMark {
  holeId: string;
  index: number;
  filledAt?: number;
}

export function fillMarksOf(
  stations: readonly Pick<TimelineStation, "hole">[],
  fills: readonly Pick<TimelineFill, "holeId">[],
): FillMark[] {
  const headed = new Set(fills.map((fill) => fill.holeId));
  return stations.flatMap((station, index) => {
    const hole = station.hole;
    if (hole?.state !== "filled" || headed.has(hole.siteId)) return [];
    return [
      {
        holeId: hole.siteId,
        index,
        ...(hole.filledAt === undefined ? {} : { filledAt: hole.filledAt }),
      },
    ];
  });
}

/** It starts in the same column as `fill` and has several layers of completions surrounding it: the box shrinks inward according to the layers. */
function sameStartDepth(
  fill: TimelineFill,
  fills: readonly TimelineFill[],
  parents: HoleParents,
): number {
  return fills.filter(
    (other) =>
      other.holeId !== fill.holeId &&
      other.from === fill.from &&
      fillContains(other.holeId, fill.holeId, parents),
  ).length;
}

/** There are several layers of completion wrapping `holeId` (the frame of the side panel is drawn inward according to it). */
export function fillDepthOf(
  holeId: string,
  fills: readonly Pick<TimelineFill, "holeId">[],
  parents: HoleParents,
): number {
  return fills.filter(
    (other) => other.holeId !== holeId && fillContains(other.holeId, holeId, parents),
  ).length;
}

/**
 * Card on the box. Headed completion: x goes from the left edge of the first column - 8 to the right edge of the last column + 8, y goes from the center line of the first row to 8px below the pill in its highest column
 * (There are no pills in those columns - for example, when the card is folded - 4px below the track row/platform row); the nested boxes starting from the same column are left, right, and
 * 4px below each. Stageless completion: its column, 4px above the track row to 8px below its pill, starting from the top left corner. Always included
 * In the canvas of the timeline (the frames in the first and last columns will not be cut off by the scroll layer).
 */
export function timelineFrames({
  columnHeight,
  fills,
  height,
  inset,
  layout,
  parents,
  stations,
  width,
}: {
  fills: readonly TimelineFill[];
  stations: readonly Pick<TimelineStation, "hole" | "track">[];
  layout: Pick<TimelineLayout, "pillsTop" | "rowY">;
  /** The height of the pill column at station i (0 for no pills). */
  columnHeight: (index: number) => number;
  height: number;
  width: number;
  inset: number;
  parents: HoleParents;
}): TimelineFrame[] {
  const bottomOf = (from: number, to: number): number => {
    let tallest = 0;
    for (let i = from; i <= to; i += 1) tallest = Math.max(tallest, columnHeight(i));
    // Pill column top = track row (or platform row) bottom + 8, so without pills pillsTop − 4 is 4px below that row.
    return tallest > 0 ? layout.pillsTop + tallest + FRAME_OUTSET : layout.pillsTop - 4;
  };
  const clamp = (box: FrameBox): FrameBox => ({
    ...box,
    x0: Math.max(0, box.x0),
    x1: Math.min(width, box.x1),
    y0: Math.max(0, box.y0),
    y1: Math.min(height, box.y1),
  });
  const frames: TimelineFrame[] = fills.map((fill) => {
    const k = sameStartDepth(fill, fills, parents) * FRAME_NEST_INSET;
    return {
      holeId: fill.holeId,
      box: clamp({
        x0: stationX(fill.from, inset) - FRAME_OUTSET + k,
        x1: stationX(fill.to, inset) + STATION_WIDTH + FRAME_OUTSET - k,
        y0: HEAD_ROW / 2,
        y1: bottomOf(fill.from, fill.to) - k,
        start: stationX(fill.from, inset) + MARK_X,
      }),
      ...(fill.filledAt === undefined ? {} : { filledAt: fill.filledAt }),
    };
  });
  for (const mark of fillMarksOf(stations, fills)) {
    const rowY = layout.rowY[stations[mark.index]?.track ?? 0] ?? layout.rowY[0]!;
    frames.push({
      holeId: mark.holeId,
      box: clamp({
        x0: stationX(mark.index, inset) - FRAME_OUTSET,
        x1: stationX(mark.index, inset) + STATION_WIDTH + FRAME_OUTSET,
        y0: rowY - RAIL_ROW / 2 - 4,
        y1: bottomOf(mark.index, mark.index),
      }),
      ...(mark.filledAt === undefined ? {} : { filledAt: mark.filledAt }),
    });
  }
  return frames;
}

/** Header row hollowed out on the upper edge (illustration): one rectangle per row, leaving 4px on each side. If the width is less than (0), no digging will be done. */
export function legendGaps(
  rows: readonly { left: number; width: number }[],
): { x: number; width: number }[] {
  return rows
    .filter((row) => row.width > 0)
    .map((row) => ({ x: row.left - FRAME_LEGEND_GAP, width: row.width + 2 * FRAME_LEGEND_GAP }));
}

/**
 * Side panel box: x from 8 to list right edge − 12, 4px for each level of nesting; titled completion starts from the center line of the title and ends below its last section
 * 4px, start the pen at the x of the track (21, the section covered by the pen); the non-stage completion surrounds its own section, 2px above and below, and starts from the upper left corner.
 * Vertical position is measured from the DOM by the caller (expanding/collapsing sections will change them).
 */
export const SPINE_FRAME_LEFT = 8;
export const SPINE_FRAME_RIGHT = 12;
export const SPINE_RAIL_X = 21;

export function spineFrameBox({
  bottom,
  depth,
  headed,
  top,
  width,
}: {
  /** The top of the title line (with header) or the top of that section (without header), relative to the list content. */
  top: number;
  /** Bottom of the last section. */
  bottom: number;
  width: number;
  depth: number;
  headed: boolean;
}): FrameBox {
  const k = depth * FRAME_NEST_INSET;
  return headed
    ? {
        x0: SPINE_FRAME_LEFT + k,
        x1: width - SPINE_FRAME_RIGHT - k,
        y0: Math.round(top + HEAD_ROW / 2),
        y1: Math.round(bottom + 4),
        start: SPINE_RAIL_X,
      }
    : {
        x0: SPINE_FRAME_LEFT + k,
        x1: width - SPINE_FRAME_RIGHT - k,
        y0: Math.round(top + 2),
        y1: Math.round(bottom - 2),
      };
}
