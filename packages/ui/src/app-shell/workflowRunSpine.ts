import type {
  TimelineInk,
  WorkflowTimelineModel,
} from "@/components/workflow-timeline/timeline-model.js";

/**
 * The arrangement of the spine (docs/dynamic-workflow/presentation.md "The spine"): Translate the timeline model into **each section**
 * Vertical rails to be drawn, and **joint rows** between sections. Pure function, only subscripts and pixels, no React, no DOM - renderer
 * Just follow the painting.
 *
 * Arrange it like a submission: track on the left, text on the right, not sharing a column. The vertical rail of track t is at `x = 21 + pitch·t`,
 * Text for the entire ridge starts in the same column (`39 + gutter`, `gutter = pitch·(T − 1)`, T is the track number of the widest band) - standing
 * Which track only moves its lights, not its characters. Previously, the section head only gave way to **own** track (`39 + 12·track`), and other tracks passed through it.
 * In this section, it passes through the station names; there are too many tracks, and the station names on the main line are passed through one by one.
 *
 * The bifurcation and merging occur between the two stations, so each one occupies its own row of joints (`SPINE_JOINT_PX`) instead of squeezing into the header of the adjacent section:
 * Each belt has a branching row hanging before the first section of the belt and a converging row hanging after the last section of the belt. Previously, the curve was drawn on top of the first section at 13px,
 * On top of the merging station or on the bottom of the stub - the belt branches off the list when starting from the first station and merges when it is brought to the last station.
 * Below the final pill, a main track that has ended long ago is connected.
 *
 * For strips without a leader, forked rows are open: the main rail does not come from the previous station, but starts with a rounded head - a root - 4px above the row;
 * Strips without merge stations, the merge rows are also open, and the main rail is closed 4px below the rows - a merge point (TAIL/STUB on the card).
 * Bug reason (2026-09-24 actual machine): The first version only draws the joint line when the front drive/merging station exists, and the strand is changed to its own light.
 * Start and end; when the entire workflow is a strip and each strand has only one station (the four stages are parallelized in pairs), the length of each strand is zero.
 * Only four hanging lights remained on the ridge. The open joint rows stay in their own row and do not press against the joints or pills, so they are drawn all together.
 *
 * The vertical rail of a strand runs from the bottom of the forking row to the top of the converging row. The vertical rail is still divided into upper and lower sections according to the section, and the `full` passes through the whole section.
 * Expand and collapse by itself without measuring.
 */

/**Height of connector row. */
export const SPINE_JOINT_PX = 16;
/** x (center) of the mainline vertical rail. */
export const SPINE_TRACK_X = 21;
/** When there are no more than this number of branch rails, the rail gauge is 12, and if there are more branch rails, it will be 8. */
const WIDE_PITCH_BRANCHES = 4;

/**
 * A section of vertical rail: `above` = top of section to lamp, `below` = lamp to bottom of section, `full` = entire section across. `stream` = it is half of a stream track:
 * Make a gap for the chevron at the node boundary, and the `below` half is responsible for drawing the chevron in the gap (presentation.md "The spine").
 */
export interface SpineRailPiece {
  track: number;
  ink: TimelineInk;
  position: "above" | "below" | "full";
  stream?: true;
}

/** A row of joints: the main rail runs straight through (the ink is the ink of the main line segment that crosses it), and each branch has a curve. */
export interface SpineJoint {
  main: TimelineInk;
  branches: { track: number; ink: TimelineInk }[];
  /** Opening: There is no precursor (root) in the branching row, and there is no merging station (merging point) in the merging row - the main track only extends a short end outside the row. */
  open?: true;
}

export interface SpineSection {
  rails: SpineRailPiece[];
  /** Hang on the branch line **before** this section (this section is the first section of a strip). */
  fork?: SpineJoint;
  /** Hang on the converging line **after** this section (this section is the last section of a certain strip). */
  merge?: SpineJoint;
}

export interface SpineLayout {
  /** The distance between two adjacent tracks. */
  pitch: number;
  /** The width of the text column is more than that without the band: `pitch·(T − 1)`; without the band, 0. */
  gutter: number;
  sections: SpineSection[];
}

export function spineLayout(model: WorkflowTimelineModel): SpineLayout {
  const { bands, rails, stations } = model;
  const widest = Math.max(1, ...bands.map((band) => band.tracks.length));
  const pitch = widest - 1 <= WIDE_PITCH_BRANCHES ? 12 : 8;
  const bandAt = (i: number) => bands.find((band) => band.from <= i && i <= band.to);
  // The double line segment only says "these two stations run parallel", and the ridge line is not drawn; the bifurcation/merging section is drawn by the joint line, and is not drawn in the section. Flow rail and ordinary section
  // Draw the two halves the same, only with one more gap.
  const plain = rails.filter((rail) => rail.kind === undefined || rail.kind === "stream");
  const railOf = (from: number, to: number) =>
    plain.find((rail) => rail.from === from && rail.to === to);
  const plainInk = (from: number, to: number): TimelineInk => railOf(from, to)?.ink ?? "faint";
  const streamMark = (from: number, to: number) =>
    railOf(from, to)?.kind === "stream" ? { stream: true as const } : {};

  const sections: SpineSection[] = stations.map((_, i) => {
    const band = bandAt(i);
    if (band === undefined) {
      // Stations outside the band: As before, draw the lower half of the previous station and the upper half of the next station; leave them blank if there are no adjacent ones. converging / bifurcating segments
      // The main line (kind absent) is connected here as usual, and the branch lines belong to the joint line.
      const pieces: SpineRailPiece[] = [];
      const above = plain.find((rail) => rail.to === i);
      const below = plain.find((rail) => rail.from === i);
      if (above !== undefined)
        pieces.push({ ink: above.ink, position: "above", ...streamMark(above.from, i), track: 0 });
      if (below !== undefined)
        pieces.push({ ink: below.ink, position: "below", ...streamMark(i, below.to), track: 0 });
      return { rails: pieces };
    }
    const pieces: SpineRailPiece[] = [];
    band.tracks.forEach((track, t) => {
      const members = track.stations;
      const at = members.indexOf(i);
      if (at >= 0) {
        // Own track: The upper half connects to the previous member or branch row, and the lower half connects to the next member or merging row.
        const previous = members[at - 1];
        const next = members[at + 1];
        pieces.push({
          ink: previous === undefined ? track.entry : plainInk(previous, i),
          position: "above",
          ...(previous === undefined ? {} : streamMark(previous, i)),
          track: t,
        });
        pieces.push({
          ink: next === undefined ? track.exit : plainInk(i, next),
          position: "below",
          ...(next === undefined ? {} : streamMark(i, next)),
          track: t,
        });
        return;
      }
      // Other tracks pass through this section entirely: the first member is preceded by the entry into the ink, the last member is followed by the exit from the ink, and in between is that section of the ink.
      // This is the same track where the main track passes through the branch station.
      const before = members.filter((member) => member < i).pop();
      const after = members.find((member) => member > i);
      const ink =
        before === undefined
          ? track.entry
          : after === undefined
            ? track.exit
            : plainInk(before, after);
      pieces.push({ ink, position: "full", track: t });
    });
    return { rails: pieces };
  });

  for (const band of bands) {
    const main = band.tracks[0]!;
    const branches = (end: "entry" | "exit") =>
      band.tracks.slice(1).map((track, k) => ({ ink: track[end], track: k + 1 }));
    sections[band.from]!.fork = {
      branches: branches("entry"),
      main: main.entry,
      ...(band.pred === undefined ? { open: true as const } : {}),
    };
    sections[band.to]!.merge = {
      branches: branches("exit"),
      main: main.exit,
      ...(band.join === undefined ? { open: true as const } : {}),
    };
  }
  return { gutter: pitch * (widest - 1), pitch, sections };
}
