import { useEffect, useState, type CSSProperties } from "react";
import { STATION_PITCH } from "./timeline-geometry.js";
import type { WorkflowTimelineModel } from "./timeline-model.js";

/**
 * Growth of completion ("Growth" of "Holes on the timeline" in docs/dynamic-workflow/presentation.md): When completion is connected to run
 * The station on the right side of the insertion column slides out according to the insertion width - a 320ms transform, and it will fall to the new position after playing (the new position is the layout position,
 * The animation only starts from −width). The new station itself is launched with `wf-land` / `wf-rail-grow`, and the area is fresh for two seconds, all are elsewhere.
 *
 * The model has no time or history, so "how many stations have been inserted" is determined by comparing the two frames before and after the component: the new completion header + the increment of the number of stations.
 * The first frame does not have the previous frame, and a completed timeline will not slip when opened coldly. The camera does not move: the first stop of the completion has the same subscript and x as the blank space.
 * `scrollLeft` remains unchanged as "the camera stops at x of the waiting station". The animation of `.wf-slide` under reduced-motion is none, and new lines appear directly.
 */
export const SLIDE_MS = 320;

export interface FillSlide {
  /** The station whose subscript is greater than it slides. */
  after: number;
  /** Insert width (px): Station slides from −shift to 0. */
  shift: number;
  /** Change a key for each growth, so that two consecutive growths can be sown once. */
  key: number;
}

interface SeenShape {
  key: string;
  stations: number;
  fills: readonly string[];
}

function shapeOf(model: WorkflowTimelineModel): SeenShape {
  const fills = (model.fills ?? []).map((fill) => fill.holeId);
  return {
    key: `${model.stations.map((station) => station.id).join("\u0000")}\u0001${fills.join("\u0000")}`,
    stations: model.stations.length,
    fills,
  };
}

/** What has grown from the previous frame to this frame: New completion headers and an increase in the number of stations are considered growth. */
export function fillGrowth(
  previous: Pick<SeenShape, "stations" | "fills">,
  model: WorkflowTimelineModel,
): Pick<FillSlide, "after" | "shift"> | undefined {
  const grown = (model.fills ?? []).filter((fill) => !previous.fills.includes(fill.holeId));
  const delta = model.stations.length - previous.stations;
  if (grown.length === 0 || delta <= 0) return undefined;
  return { after: Math.max(...grown.map((fill) => fill.to)), shift: delta * STATION_PITCH };
}

export function useFillGrowth(model: WorkflowTimelineModel): FillSlide | undefined {
  const shape = shapeOf(model);
  const [seen, setSeen] = useState(shape);
  const [slide, setSlide] = useState<FillSlide | undefined>(undefined);
  // Rendering period derivation (React's way of writing "state derived from props"): When the shape of the frame is different from the previous frame, record this frame on the spot, and start sliding if there is any growth.
  if (seen.key !== shape.key) {
    const growth = fillGrowth(seen, model);
    setSeen(shape);
    if (growth !== undefined) setSlide((current) => ({ ...growth, key: (current?.key ?? 0) + 1 }));
  }
  // Remove the class after the animation is played (or not played at all in reduced-motion) to avoid having to play it again on re-installed sites later.
  useEffect(() => {
    if (slide === undefined) return undefined;
    const timer = setTimeout(() => setSlide(undefined), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [slide]);
  return slide;
}

export function slideClass(index: number, slide: FillSlide | undefined): string | undefined {
  return slide !== undefined && index > slide.after ? "wf-slide" : undefined;
}

export function slideStyle(index: number, slide: FillSlide | undefined): CSSProperties {
  return slide !== undefined && index > slide.after
    ? ({ "--wf-slide": `${-slide.shift}px` } as CSSProperties)
    : {};
}
