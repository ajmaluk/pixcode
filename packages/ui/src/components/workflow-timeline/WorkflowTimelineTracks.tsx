import { useId } from "react";
import { cn } from "@/components/lib/utils.js";
import type {
  TimelineBand,
  TimelineInk,
  TimelineStation,
  WorkflowTimelineModel,
} from "./timeline-model.js";
import {
  bandAt,
  bandForkX,
  bandMergeX,
  lampX,
  STUB,
  TAIL,
  type TimelineLayout,
} from "./timeline-geometry.js";
import { MarchLight } from "./WorkflowMarchLight.js";
import { STREAM_GAP, StreamChevrons } from "./WorkflowStreamChevrons.js";
import { stationLampClass } from "./WorkflowTimelineLedge.js";
import { slideClass, slideStyle, type FillSlide } from "./use-fill-growth.js";

/**
 * Orbital layer.
 *
 * In the timeline without the band, the track segment is still a border in the header row (pixel by pixel does not move). **When there is a belt**, the entire track is moved into the arc layer
 * SVG: The main line goes to the bottom row, the branch track is stacked on top of it, with the front branch, the back merge, and two 8px quarter-circle sections to handle the branches.
 * Lift it up and lower it (branch upwards). The light is still DOM (the status class needs
 * Use ), and the absolute positioning falls on the row of its own track; the station head is moved to the platform row, and the station on the branch track uses a dotted lead to connect its name.
 */
const INK_STROKE: Record<TimelineInk, string> = {
  faint: "var(--color-workflow-trace)",
  march: "var(--color-workflow-trace-strong)",
  strong: "var(--color-workflow-trace-strong)",
};

/** A point on the canvas. */
export interface TimelinePoint {
  x: number;
  y: number;
}

/** A section of track on the screen: a path, an ink, and two stations connected to it (handles for testing and debugging). */
export interface TimelineRailPiece {
  key: string;
  d: string;
  /**
   * The first and last points of the path are from the same group of numbers as `d` - the light on the traveling side should be gradient (`MarchLight`) according to these two points.
   * Instead of going back and parsing `d`.
   */
  start: TimelinePoint;
  end: TimelinePoint;
  ink: TimelineInk;
  /**
   * `fork` / `merge` is a curve with two ends; `tail` / `stub` is the small section of the main line without a precursor/merging station; `stream`
   * is a flow track on a track - the path breaks in the middle of the `STREAM_GAP`, and the `chevrons` are the centers of the gaps.
   */
  kind?: "fork" | "merge" | "tail" | "stub" | "stream";
  chevrons?: TimelinePoint;
  from?: number;
  to?: number;
}

/** The path and its first and last points: For each segment in `timelineRailPieces`, these three points are calculated first, and then ink and two stops are added. */
type RailShape = Pick<TimelineRailPiece, "d" | "end" | "start">;

/**
 * track segment → path (pure function). A common segment on a track is a straight line on that line (light + 8 → light − 8); the main line
 * Those lines pass through the bifurcation points and the convergence points, so the main line is naturally a straight line. Ordinary segments with both ends in **different bands** can only be
 * The section between two adjacent belts is drawn on the main line, from the confluence point of the previous belt to the bifurcation point of the latter belt. Double line segments are not drawn on the card.
 */
export function timelineRailPieces(
  model: Pick<WorkflowTimelineModel, "bands" | "rails" | "stations">,
  layout: TimelineLayout,
): TimelineRailPiece[] {
  const { bands, rails, stations } = model;
  const { inset, rowY } = layout;
  const y0 = rowY[0]!;
  const rowOf = (track: number): number => rowY[track] ?? y0;
  const lx = (i: number): number => lampX(i, inset);
  const forkX = (band: TimelineBand): number => bandForkX(band, inset);
  const mergeX = (band: TimelineBand): number => bandMergeX(band, inset);
  const trackOfStation = (i: number): number => stations[i]?.track ?? 0;

  /** A straight segment on a line. */
  const straight = (x1: number, x2: number, y: number): RailShape => ({
    d: `M${x1},${y} H${x2}`,
    end: { x: x2, y },
    start: { x: x1, y },
  });
  // The branch track t leaves the main line at forkX − 8(t−1), and the two quarter-circle sections rise to their own rows, and then reach 8px in front of the first light.
  const forkPath = (band: TimelineBand, track: number, head: number): RailShape => {
    const xf = forkX(band) - 8 * (track - 1);
    const yt = rowOf(track);
    return {
      d: `M${xf},${y0} Q${xf + 8},${y0} ${xf + 8},${y0 - 8} V${yt + 8} Q${xf + 8},${yt} ${xf + 16},${yt} H${lx(head) - 8}`,
      end: { x: lx(head) - 8, y: yt },
      start: { x: xf, y: y0 },
    };
  };
  // The merge is a mirror image of the fork: from 8px behind the last light to xm − 8, falling back to the main line. The higher the track in the belt, the further to the left the landing point is.
  const mergePath = (band: TimelineBand, track: number, tail: number): RailShape => {
    const xm = mergeX(band) - 8 * (band.tracks.length - 1 - track);
    const yt = rowOf(track);
    return {
      d: `M${lx(tail) + 8},${yt} H${xm - 8} Q${xm},${yt} ${xm},${yt + 8} V${y0 - 8} Q${xm},${y0} ${xm + 8},${y0}`,
      end: { x: xm + 8, y: y0 },
      start: { x: lx(tail) + 8, y: yt },
    };
  };

  const pieces: TimelineRailPiece[] = [];
  // The belt without a precursor/merging station has two ends: a small tail/stub of the main line, and the curve of the branch track - in the model
  // There is no corresponding track segment (bifurcation and merging must have a stop to form a segment), and the ink color takes the entry/exit of the track itself.
  for (const band of bands) {
    const main = band.tracks[0]!;
    if (band.pred === undefined) {
      const head = main.stations[0]!;
      pieces.push({
        ...straight(forkX(band) - TAIL, lx(head) - 8, y0),
        ink: main.entry,
        key: `tail:${band.from}`,
        kind: "tail",
        to: head,
      });
      band.tracks.forEach((track, t) => {
        if (t === 0) return;
        const first = track.stations[0]!;
        pieces.push({
          ...forkPath(band, t, first),
          ink: track.entry,
          key: `fork:${band.from}:${t}`,
          kind: "fork",
          to: first,
        });
      });
    }
    if (band.join === undefined) {
      const last = main.stations[main.stations.length - 1]!;
      pieces.push({
        ...straight(lx(last) + 8, mergeX(band) + STUB, y0),
        ink: main.exit,
        key: `stub:${band.to}`,
        kind: "stub",
        from: last,
      });
      band.tracks.forEach((track, t) => {
        if (t === 0) return;
        const end = track.stations[track.stations.length - 1]!;
        pieces.push({
          ...mergePath(band, t, end),
          ink: track.exit,
          key: `merge:${band.to}:${t}`,
          kind: "merge",
          from: end,
        });
      });
    }
  }

  for (const rail of rails) {
    // The double line segment only says "these two stations are parallel" and is not drawn on the card - the bifurcation and merging have already made the parallel clear.
    if (rail.kind === "twin") continue;
    const ends = { from: rail.from, ink: rail.ink, key: `${rail.from}>${rail.to}`, to: rail.to };
    if (rail.kind === "fork") {
      const band = bandAt(bands, rail.to);
      if (band === undefined) continue;
      pieces.push({ ...ends, ...forkPath(band, trackOfStation(rail.to), rail.to), kind: "fork" });
      continue;
    }
    if (rail.kind === "merge") {
      const band = bandAt(bands, rail.from);
      if (band === undefined) continue;
      pieces.push({
        ...ends,
        ...mergePath(band, trackOfStation(rail.from), rail.from),
        kind: "merge",
      });
      continue;
    }
    const source = bandAt(bands, rail.from);
    const target = bandAt(bands, rail.to);
    if (source !== undefined && target !== undefined && source !== target) {
      pieces.push({ ...ends, ...straight(mergeX(source), forkX(target), y0) });
      continue;
    }
    const yt = rowOf(trackOfStation(rail.from));
    const x1 = lx(rail.from) + 8;
    const x2 = lx(rail.to) - 8;
    if (rail.kind === "stream") {
      // Stream rails (presentation.md "Stream rails"): a straight line with two strokes, leaving a chevron gap in the middle.
      const mid = (x1 + x2) / 2;
      pieces.push({
        ...ends,
        chevrons: { x: mid, y: yt },
        d: `M${x1},${yt} H${mid - STREAM_GAP / 2} M${mid + STREAM_GAP / 2},${yt} H${x2}`,
        end: { x: x2, y: yt },
        kind: "stream",
        start: { x: x1, y: yt },
      });
      continue;
    }
    pieces.push({ ...ends, ...straight(x1, x2, yt) });
  }
  return pieces;
}

/**
 * Tracks and leads are drawn in the SVG layer of the arc (only hung when attached). The old rules of marching Duan Zhaohu are layered one layer at a time, but that layer
 * Now it's the **stationary** light (`MarchLight`): fading in from the beginning of the segment, brightest at the end of the lamp.
 */
export function WorkflowTimelineTracks({
  folded,
  layout,
  model,
}: {
  model: Pick<WorkflowTimelineModel, "bands" | "rails" | "stations">;
  layout: TimelineLayout;
  /** Station folded into the eaves: its leads fade out with the lights. */
  folded: ReadonlySet<number>;
}) {
  const pieces = timelineRailPieces(model, layout);
  // The track layer is hung in the arc layer SVG, and the gradient id must be unique in the entire SVG: instance prefix + segment key (remove `:` `>` these).
  const gradientBase = useId();
  return (
    <g>
      {pieces.map((piece) => (
        <g
          data-rail-from={piece.from}
          data-rail-ink={piece.ink}
          data-rail-kind={piece.kind}
          data-rail-to={piece.to}
          data-testid="workflow-timeline-rail"
          key={piece.key}
        >
          <path
            className="wf-ink"
            d={piece.d}
            fill="none"
            stroke={INK_STROKE[piece.ink]}
            strokeWidth={1}
          />
          {piece.chevrons === undefined ? null : (
            <StreamChevrons ink={piece.ink} x={piece.chevrons.x} y={piece.chevrons.y} />
          )}
          {/* The stream never overlaps the traveling light: its ink is on the chevron. */}
          {piece.ink === "march" && piece.kind !== "stream" ? (
            <MarchLight
              d={piece.d}
              from={piece.start}
              id={`${gradientBase}lit-${piece.key.replace(/[^\w-]/g, "-")}`}
              to={piece.end}
            />
          ) : null}
        </g>
      ))}
      {model.stations.map((station, i) =>
        station.track === 0 ? null : (
          <path
            className={cn("wf-foldable", folded.has(i) && "wf-folded")}
            d={`M${lampX(i, layout.inset)},${(layout.rowY[station.track] ?? layout.rowY[0]!) + 7} V${layout.capY - 10}`}
            data-leader-station={i}
            data-testid="workflow-timeline-leader"
            fill="none"
            key={station.id}
            stroke="var(--color-workflow-trace)"
            strokeDasharray="1 2"
            strokeLinecap="round"
            strokeWidth={1}
          />
        ),
      )}
    </g>
  );
}

/**
 * Light (with strips): It’s still a span of the DOM - the status class, halo and pulse are all in CSS - it’s just absolutely positioned to its own track
 * on the row instead of following the front row.
 */
export function WorkflowTimelineLamps({
  draft,
  folded,
  layout,
  slide,
  stations,
}: {
  stations: readonly TimelineStation[];
  layout: TimelineLayout;
  folded: ReadonlySet<number>;
  draft: boolean;
  /** Completed growth (`use-fill-growth.ts`): The light on the right side of the inserted column slides away with the station. */
  slide?: FillSlide;
}) {
  return (
    <>
      {stations.map((station, i) => (
        <span
          aria-hidden
          className={cn(
            stationLampClass(station.status, station.hole),
            "absolute",
            "wf-foldable",
            folded.has(i) && "wf-folded",
            draft && "wf-land",
            slideClass(i, slide),
          )}
          data-lamp={station.status ?? "pending"}
          data-lamp-track={station.track}
          key={station.id}
          style={{
            ...slideStyle(i, slide),
            left: lampX(i, layout.inset) - 5,
            top: (layout.rowY[station.track] ?? layout.rowY[0]!) - 5,
          }}
        />
      ))}
    </>
  );
}
