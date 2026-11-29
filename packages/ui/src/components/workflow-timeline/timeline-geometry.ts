import { arcLaneCount } from "./timeline-bands.js";
import type { TimelineArc, TimelineBand, TimelineStation } from "./timeline-model.js";

/**
 * Geometric constants for horizontal timelines. Verbatim same as Design Canvas:
 * The stand width is 168, the stand distance is 24, and the light falls on the left edge of the stand + 17 (pill head column). It's in a separate file because of the side eaves.
 * Pure geometry should read them, and it should not rely on rendering components in turn.
 */
export const STATION_WIDTH = 168;
export const STATION_GAP = 24;
export const STATION_PITCH = STATION_WIDTH + STATION_GAP;
/** Distance between lamp center and left edge of station: outer margin 12 + radius 5. */
export const MARK_X = 17;

/** Track row height. */
export const RAIL_ROW = 24;
/** The height difference between two adjacent arcs. */
export const ARC_LANE = 14;
/**
 * The height of the lowest arc from the center line of the orbit. It has to fit: rounded corners 8 + vertical sections (arrow 5.25 long, leaving a few pixels straight,
 * The arrow looks like it fell from above). It used to be 16: after the rounded corners took up 8, only −1px was left in the vertical section - the last section moved up one pixel instead.
 * `marker-end` follows upward, and the arrow "disappears".
 */
export const ARC_BASE = 26;
/** The distance between two adjacent arc ends (takeoff or landing) on ​​the same light. */
export const TERMINAL_PITCH = 10;
export const PILL_HEIGHT = 32;
export const PILL_GAP = 6;

/**
 * Platform line: only available with the timeline,
 * 24px row, station header (name + metadata) moved here from track row - main line is right above it, only branch track stations need it
 * A lead.
 */
export const PLATFORM_ROW = 24;
/** The left edge of the name on the platform: has the same value as the outer margin of the lamp, so the lamp, name, and pill portrait form a vertical ridge. */
export const CAPTION_X = 12;
/** The distance between the branch point and the left edge of the first station; the branch track moves 8 to the left for each higher level. */
export const FORK_BACK = 16;
/** Distance of the merging point from the left edge of the merging station (negative value = to the left of it). */
export const MERGE_BACK = 10;
/** The length of the tail when there is no precursor, and the length of the stump when there is no rendezvous station. */
export const TAIL = 4;
export const STUB = 6;

/**
 * The first line of completion (docs/dynamic-workflow/presentation.md "Holes on the timeline"): only on the timeline with completion
 * exist,24px, pressing on the arc——Pen 12px Aimed at the first new light x, the name is the same as `· T` Follow behind, no bottom or line.
 */
export const HEAD_ROW = 24;
/** The extra width that the tail space occupies after the last station: when it is on, it is the fragment of the dotted line that fades out, and when it is completed, it is the room for the head to fall. */
export const TAIL_STUB = 40;

export function timelineWidth(count: number, inset = 0, tail = false): number {
  return count === 0
    ? 0
    : (count - 1) * STATION_PITCH + STATION_WIDTH + inset + (tail ? TAIL_STUB : 0);
}

/** Left edge of station i. */
export function stationX(index: number, inset = 0): number {
  return index * STATION_PITCH + inset;
}

/** The lamp core at station i. */
export function lampX(index: number, inset = 0): number {
  return stationX(index, inset) + MARK_X;
}

/** A strip with an x ​​branching off the main line; the strip starts from station 0 with no room to the left and falls at 4 (the timeline is shifted overall to the right by `inset`). */
export function bandForkX(band: Pick<TimelineBand, "from">, inset = 0): number {
  return band.from === 0 ? TAIL : stationX(band.from, inset) - FORK_BACK;
}

/** The x where a strip joins on the main line; without a join station it falls 6px behind the end of the slot at the end station - where the strands still meet. */
export function bandMergeX(band: Pick<TimelineBand, "join" | "to">, inset = 0): number {
  return band.join === undefined
    ? stationX(band.to, inset) + STATION_WIDTH + STUB
    : stationX(band.join, inset) - MERGE_BACK;
}

/** The band where the i-th station is located; undefined outside the band (the function of the same name in `timeline-bands.ts` only recognizes the subscript band, here it recognizes the band of the model). */
export function bandAt(bands: readonly TimelineBand[], index: number): TimelineBand | undefined {
  return bands.find((band) => band.from <= index && index <= band.to);
}

/**
 * Where do the two ends of an arc hang. arcs within the same orbit
 * Both ends are lights (`inTrack`); the remaining arcs treat the band as a node: the source is in the band and takes off from the band's meeting point (`fromBand`), and the target is in
 * The band falls on the fork point of the band (`toBand`). Both ends of the self-loop of the belt are also in the same belt, but its `air` is the top layer of air.
 * The drop point is always on track 0, so it will not be recognized as `inTrack`.
 */
export interface ArcEnds {
  inTrack: boolean;
  fromBand: boolean;
  toBand: boolean;
}

export function arcEnds(
  arc: Pick<TimelineArc, "air" | "from" | "to">,
  bands: readonly TimelineBand[],
  stations: readonly Pick<TimelineStation, "track">[],
): ArcEnds {
  const source = bandAt(bands, arc.from);
  const target = bandAt(bands, arc.to);
  const trackOf = (index: number): number => stations[index]?.track ?? 0;
  const inTrack =
    source !== undefined &&
    source === target &&
    trackOf(arc.from) === arc.air &&
    trackOf(arc.to) === arc.air;
  return {
    fromBand: !inTrack && source !== undefined,
    inTrack,
    toBand: !inTrack && target !== undefined,
  };
}

/**
 * Slots at the arc ends: the two ends of the arc on the lamp - the **takeoff** of the source station and the **landing** of the target station——
 * They are all at the end of this station. Each arc end of a station occupies a slot, the slot distance is `TERMINAL_PITCH`, with the center of the lamp as the center; stations with only one arc end still use
 * Damp core, so the timeline without conflicts does not move pixel by pixel.
 *
 * Previously, only landings would be staggered, and takeoffs would always be at the center of the lamp: when a station has both an incoming arc and an outgoing arc, the vertical segment going out would just cross the incoming arrow.
 * The two vertical sections are stacked into a line, and the arrow is stuck halfway (there are two stations, branch A and branch B, in testfield's "Workflow Stress Test"). Two lanes
 * Arcs that share the same station are separated on y, but have no control over x.
 *
 * The order of the slots, from left to right: first the far end is at the arc end on the **left** of this station, then the far end is on the **right**; the lowest lane on each side is at
 * The outermost**. The vertical and horizontal segments of an arc are an L that opens toward the far end: the one facing left is placed on the left, the one facing right is placed on the right, and the L's on both sides are never back to back.
 * meet; if the one with a low turn on the same side stands inside, the vertical section of the high turn will pass through its horizontal section - this is exactly the closed interval argument of the lane.
 * Ninety degrees. The bifurcation point and the confluence point of the belt do not occupy slots: there is only landing on the bifurcation point, and only take-off on the converging point. The vertical segments on the same point are like strands.
 * They still share the same line, and there will never be an arrow underneath.
 *
 * Returns the two column offsets corresponding to `arcs` (relative to the lamp center, px); the side of the endpoint that is not the lamp is always 0.
 */
export function arcTerminalOffsets(
  arcs: readonly Pick<TimelineArc, "air" | "from" | "lane" | "to">[],
  bands: readonly TimelineBand[],
  stations: readonly Pick<TimelineStation, "track">[],
): { takeoff: number[]; landing: number[] } {
  const takeoff = arcs.map(() => 0);
  const landing = arcs.map(() => 0);
  interface Terminal {
    arc: number;
    end: "takeoff" | "landing";
    /** The far end is −1 on the left and 1 on the right. */
    side: -1 | 1;
    lane: number;
  }
  const byStation = new Map<number, Terminal[]>();
  const add = (station: number, terminal: Terminal): void => {
    const list = byStation.get(station) ?? [];
    list.push(terminal);
    byStation.set(station, list);
  };
  arcs.forEach((arc, j) => {
    const ends = arcEnds(arc, bands, stations);
    if (!ends.fromBand) {
      add(arc.from, { arc: j, end: "takeoff", lane: arc.lane, side: arc.to > arc.from ? 1 : -1 });
    }
    if (!ends.toBand) {
      add(arc.to, { arc: j, end: "landing", lane: arc.lane, side: arc.from > arc.to ? 1 : -1 });
    }
  });
  for (const list of byStation.values()) {
    // When arcs at the same station and on the same floor intersect two by two (closed intervals), the lanes must be different; stable sequencing allows the arc sequence to be guaranteed.
    list.sort(
      (left, right) =>
        left.side - right.side || (left.side < 0 ? left.lane - right.lane : right.lane - left.lane),
    );
    list.forEach((terminal, k) => {
      const offset = (k - (list.length - 1) / 2) * TERMINAL_PITCH;
      if (terminal.end === "takeoff") takeoff[terminal.arc] = offset;
      else landing[terminal.arc] = offset;
    });
  }
  return { landing, takeoff };
}

/** The rows of the timeline: the center line of each track, the platform row, the top of the pill column, and the overall right shift. */
export interface TimelineLayout {
  /** The center line y of each track, subscript = track number; `rowY[0]` is the main line (the bottom row). */
  rowY: number[];
  /** The center line of the platform row; when there is no belt, it degenerates into the main line row - when the station head is still on the track row. */
  capY: number;
  /** Top of the pill column. */
  pillsTop: number;
  /** The amount of right movement of the entire track: 12 when there is a belt starting from station 0 (the bifurcation must have a place to stay), otherwise 0. */
  inset: number;
  /** There is a band on the screen. */
  banded: boolean;
}

/**
 * Arrangement of rows: top to bottom `t = R−1 … 0`, each track
 * Leave your **air** (arc) first, and then a row of 24px tracks; the main line therefore falls at the bottom, next to the platform row. The air presses that layer
 * Count the arcs in the air: if there is no arc, leave 6px breath on the top layer, and 0 for the rest. When R = 1 without band, the whole set of formulas is returned pixel by pixel.
 * The old "arc + track".
 */
export function timelineLayout(
  arcs: readonly TimelineArc[],
  bands: readonly TimelineBand[],
  /** There is a timeline for completion: leave the head row (`HEAD_ROW`) at the top first, and move the rest of the formula down unchanged. */
  heads = false,
): TimelineLayout {
  const banded = bands.length > 0;
  const tracks = banded ? Math.max(2, ...bands.map((band) => band.tracks.length)) : 1;
  const rowY: number[] = [];
  let y = heads ? HEAD_ROW : 0;
  for (let t = tracks - 1; t >= 0; t -= 1) {
    const lanes = arcLaneCount(arcs.filter((arc) => arc.air === t));
    // The top line of the highest lane falls at y = 8: rowY = air + RAIL_ROW/2 = 8 + ARC_BASE + ARC_LANE × (lanes − 1).
    const air =
      lanes === 0
        ? t === tracks - 1
          ? 6
          : 0
        : 8 + ARC_BASE - RAIL_ROW / 2 + ARC_LANE * (lanes - 1);
    y += air;
    rowY[t] = y + RAIL_ROW / 2;
    y += RAIL_ROW;
  }
  const capY = banded ? y + PLATFORM_ROW / 2 : rowY[0]!;
  if (banded) y += PLATFORM_ROW;
  return {
    banded,
    capY,
    inset: banded && bands.some((band) => band.from === 0) ? CAPTION_X : 0,
    pillsTop: y + 8,
    rowY,
  };
}
