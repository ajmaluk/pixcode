import type { CSSProperties } from "react";
import { lampX, stationX, STATION_WIDTH } from "./timeline-geometry.js";

/**
 * Pure geometry of the eaves: a rail compressed at both ends.
 *
 * The timeline scrolls freely; the light that rolls beyond the edge of the viewport **collapses** to the edge of that side - the same 10px light, 16px one,
 * In between are small track segments of the same ink, resting on a clean base at the edge of the viewport. The track row fades 40px beside the eaves; the pill fades only at the viewport border.
 * Folding is a fixed point: the wider the eaves (the more lights), the more stations are pressed under it, so the calculations are repeated until the set no longer changes.
 *
 * All in viewport coordinates (x = center of station − scrollLeft). No React, no DOM.
 */
export const LEDGE_LAMP = 10;
export const LEDGE_PITCH = 16;
export const LEDGE_PAD = 8;
export const LEDGE_FADE = 40;
export const LEDGE_MAX_LAMPS = 3;
/** `+n` counts the width. */
const LEDGE_MORE = 26;
/** If the short track segment from the edge to the content side is shorter than it, it will not be drawn (it will be drawn as a point). */
const STUB_MIN = 6;
/** The minimum length of the scrollbar thumb. */
const THUMB_MIN = 24;

export interface TimelineFold {
  /** Stand folded to left eaves (ascending order). */
  left: number[];
  /** Stand folded to right eaves (ascending order). */
  right: number[];
}

export const NO_FOLD: TimelineFold = { left: [], right: [] };

/** The width occupied by the eaves on one side (including the inner margins on both sides; 0 lamps = no eaves). */
export function ledgeWidth(count: number): number {
  if (count <= 0) return 0;
  const lamps = Math.min(count, LEDGE_MAX_LAMPS) * LEDGE_PITCH - (LEDGE_PITCH - LEDGE_LAMP);
  return LEDGE_PAD + lamps + (count > LEDGE_MAX_LAMPS ? LEDGE_MORE : 0) + LEDGE_PAD;
}

/**
 * Folding set: The station of the light under "Eaves + Fade"; iterate to the fixed point. Nothing is folded when the viewport is not measured (width 0).
 * `keep` is the station the camera is flying to: the viewport is measured before `scrollTo`, and smooth scrolling is flying
 * During those few hundred milliseconds, it was counted out of the field of view according to the old scrollLeft - but when it was about to come in, a light flashing on the eaves was a false alarm, so neither side accepted it.
 * `inset` is the right movement of the entire track when there is a belt: the light follows, and the folding criterion also follows.
 */
export function foldStations(
  count: number,
  scrollLeft: number,
  clientWidth: number,
  keep?: number,
  inset = 0,
): TimelineFold {
  if (count === 0 || clientWidth <= 0) return NO_FOLD;
  const xs = Array.from({ length: count }, (_, i) => lampX(i, inset) - scrollLeft);
  let left: number[] = [];
  let right: number[] = [];
  for (let pass = 0; pass < 8; pass += 1) {
    const lw = left.length === 0 ? 0 : ledgeWidth(left.length) + LEDGE_FADE;
    const rw = right.length === 0 ? 0 : ledgeWidth(right.length) + LEDGE_FADE;
    const nextLeft = xs.flatMap((x, i) => (x < lw && i !== keep ? [i] : []));
    const nextRight = xs.flatMap((x, i) =>
      x > clientWidth - rw && i !== keep && !nextLeft.includes(i) ? [i] : [],
    );
    if (nextLeft.length === left.length && nextRight.length === right.length) break;
    left = nextLeft;
    right = nextRight;
  }
  return left.length === 0 && right.length === 0 ? NO_FOLD : { left, right };
}

/** The lights exposed on the side eaves (maximum three, priority is given to the end of the content) and counting. */
export function ledgeLamps(
  indexes: readonly number[],
  side: "left" | "right",
): { shown: number[]; more: number } {
  const more = Math.max(0, indexes.length - LEDGE_MAX_LAMPS);
  const shown =
    more === 0
      ? [...indexes]
      : side === "left"
        ? indexes.slice(more)
        : indexes.slice(0, LEDGE_MAX_LAMPS);
  return { shown, more };
}

/**
 * The width of the short track section between the side eaves and the first open station: the left eaves are 6px from the inner edge of the eaves to the front of the lights of that station; the right eaves are 6px from the last open station
 * The **channel end** of the station (not the lamp - which would otherwise cut across its station header) to the inside edge of the eaves. Shorter than 6 do not draw.
 */
export function ledgeStubWidth(
  fold: TimelineFold,
  side: "left" | "right",
  scrollLeft: number,
  clientWidth: number,
  inset = 0,
): number {
  const indexes = side === "left" ? fold.left : fold.right;
  if (indexes.length === 0) return 0;
  const inner = ledgeWidth(indexes.length) - LEDGE_PAD;
  let width: number;
  if (side === "left") {
    const open = indexes[indexes.length - 1]! + 1;
    width = lampX(open, inset) - scrollLeft - STUB_MIN - inner;
  } else {
    const open = indexes[0]! - 1;
    width = clientWidth - inner - (stationX(open, inset) + STATION_WIDTH - scrollLeft);
  }
  return width < STUB_MIN ? 0 : Math.round(width);
}

/** Whether there is still content outside the viewport on both sides (left: scrolled; right: not scrolled to the end). */
export interface EdgeOverflow {
  left: boolean;
  right: boolean;
}

/**
 * The mask of the scrolling layer is divided into two horizontal strips (user revision: the pill only fades out at the real boundary, advancing and retreating with the light on its own station):
 *   - RailBand (arc air + rail row, height `railBand`): The side with the eaves is completely transparent, and then 40px gradually becomes opaque - the eaves must fall
 *     Clean base; no eaves but overflow side fades 40px from the edge of the viewport (the header text is not hard-cut).
 *   - Pill Band (rest of height): only fades at 40px from the edge of the viewport, and only if there is actual content outside that side. Pills do not fold with the light
 *     (symmetrical on both sides), illuminated under the eaves, all the way to the border.
 * Each of the two layers of masks occupies one strip (no-repeat, cut according to position/size), and the default add synthesis = union. There is no masking when there is no overflow on either side.
 */
export function timelineMaskStyle(
  fold: TimelineFold,
  railBand: number,
  edges: EdgeOverflow,
): CSSProperties | undefined {
  if (!edges.left && !edges.right) return undefined;
  const edgeLeft = edges.left ? `transparent 0px, #000 ${LEDGE_FADE}px` : "#000 0px";
  const edgeRight = edges.right
    ? `#000 calc(100% - ${LEDGE_FADE}px), transparent 100%`
    : "#000 100%";
  const railLeft =
    fold.left.length > 0
      ? `transparent ${ledgeWidth(fold.left.length) + LEDGE_PAD}px, #000 ${ledgeWidth(fold.left.length) + LEDGE_PAD + LEDGE_FADE}px`
      : edgeLeft;
  const railRight =
    fold.right.length > 0
      ? `#000 calc(100% - ${ledgeWidth(fold.right.length) + LEDGE_PAD + LEDGE_FADE}px), transparent calc(100% - ${ledgeWidth(fold.right.length) + LEDGE_PAD}px)`
      : edgeRight;
  const image = `linear-gradient(90deg, ${railLeft}, ${railRight}), linear-gradient(90deg, ${edgeLeft}, ${edgeRight})`;
  const size = `100% ${railBand}px, 100% calc(100% - ${railBand}px)`;
  const position = `0 0, 0 ${railBand}px`;
  return {
    WebkitMaskImage: image,
    WebkitMaskPosition: position,
    WebkitMaskRepeat: "no-repeat, no-repeat",
    WebkitMaskSize: size,
    maskImage: image,
    maskPosition: position,
    maskRepeat: "no-repeat, no-repeat",
    maskSize: size,
  };
}

/** Scroll bar thumb: length = viewport² / content (not shorter than 24), position according to scroll ratio; none when not overflowing. */
export function scrollbarThumb(
  scrollLeft: number,
  clientWidth: number,
  scrollWidth: number,
): { left: number; width: number } | undefined {
  if (clientWidth <= 0 || scrollWidth <= clientWidth) return undefined;
  const width = Math.max(THUMB_MIN, (clientWidth * clientWidth) / scrollWidth);
  const range = scrollWidth - clientWidth;
  const left = ((clientWidth - width) * Math.min(Math.max(scrollLeft, 0), range)) / range;
  return { left: Math.round(left), width: Math.round(width) };
}

/**
 * A flight of shots: `scrollTo(target)` has been sent but has not yet landed. `index` does not fold in flight.
 * `from` is the last scrollLeft taken - smooth scrolling will only move monotonically closer to the target, so "further than last time" means the user has taken over.
 */
export interface CameraFlight {
  index: number;
  /** The `scrollWidth − clientWidth` clamped drop point has been pressed. */
  target: number;
  from: number;
}

/**
 * Is the flight still there after a scroll sampling: it ends when it lands (±1px) or deviates (the user takes over), otherwise the position is recorded and the flight continues.
 * Determined only by the scroll position, without a timer - smooth scrolling interrupted by the user will never reach the target, and the timer will cause the target station to miss the fold.
 */
export function flightAfterScroll(
  flight: CameraFlight | undefined,
  scrollLeft: number,
): CameraFlight | undefined {
  if (flight === undefined) return undefined;
  const distance = Math.abs(scrollLeft - flight.target);
  if (distance <= 1) return undefined;
  if (distance > Math.abs(flight.from - flight.target) + 1) return undefined;
  return scrollLeft === flight.from ? flight : { ...flight, from: scrollLeft };
}

/** Lens: Scroll one stop to scrollLeft in the center of the viewport (the left end does not exceed 0). Take this route when the lamp on the side eaves is lit. */
export function stationCameraLeft(index: number, clientWidth: number, inset = 0): number {
  return Math.max(0, stationX(index, inset) - (clientWidth - STATION_WIDTH) / 2);
}

/**
 * Lookup key for track segment: **Pair of stations**, not the starting point. One station in the belt can grow several segments at the same time——
 * One of the main line, one of the bifurcation, one of the double line segment - press the starting point to check and you will get the one that comes first.
 */
export function railKey(from: number, to: number): string {
  return `${from}>${to}`;
}
