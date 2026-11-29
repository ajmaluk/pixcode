import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { cn } from "@/components/lib/utils.js";
import type { WorkflowTimelineModel } from "@/components/workflow-timeline/timeline-model.js";
import {
  fillDepthOf,
  fillMarksOf,
  framePath,
  spineFrameBox,
  type FrameBox,
} from "@/components/workflow-timeline/timeline-frames.js";
import {
  useFillHeadTarget,
  useFreshFills,
} from "@/components/workflow-timeline/WorkflowTimelineFills.js";

/**
 * The completed frame on the side panel (docs/dynamic-workflow/presentation.md "The pane"): the same frame drawn vertically on the card - the same ink, the same rounded corners,
 * Same stroke. The box on the card is calculated based on column geometry; here the height of the section changes with expansion/collapse and list opening and closing, so the vertical position is measured from the DOM:
 * The top of the header line (`data-fill-heading`) and the bottom of the last completed section (`data-phase-id`), relative to the list content (counting scrolling).
 * Measure it again after each submission. If the list size changes, it will be supplemented by ResizeObserver; if the size is the same as last time, the state will not change.
 *
 * Light up only the head (`useFillHeadTarget`, shared with the card): the title line and pen mark have `data-fill-head`.
 * The side panels are not indented (user revision: nesting is spoken by boxes within boxes), and nested boxes are indented 4px per level.
 *
 * Invariant: What is drawn from the measured geometry must not change the next measured value. svg is in the scroll box being measured, once measured
 * `clientWidth × scrollHeight` fixed size: when the side panel width is a decimal (such as 547.55), `clientWidth` is rounded up to 548, and the svg is larger than the box
 * The width is less than 1px → a horizontal scroll bar (14px) → a vertical scroll bar is not high enough → `clientWidth` becomes 534 → svg becomes narrower →
 * The scroll bar disappears → the value reaches 548 again...the two values ​​jump back and forth. "It will not move if it is the same as last time". It can never be stopped. React reports Maximum update.
 * depth, the entire side panel enters the error boundary. Therefore, the svg box is only determined by CSS (1px square, overflow is visible), and does not take into account the measured size;
 * The measured width is only used to calculate the path.
 */
interface SpineFrameGeometry {
  width: number;
  boxes: Readonly<Record<string, FrameBox>>;
}

const EMPTY: SpineFrameGeometry = { width: 0, boxes: {} };

function sectionOf(root: HTMLElement, attribute: string, value: string): HTMLElement | undefined {
  return [...root.querySelectorAll<HTMLElement>(`[${attribute}]`)].find(
    (element) => element.getAttribute(attribute) === value,
  );
}

export function useSpineFillFrames(
  rootRef: RefObject<HTMLDivElement | null>,
  model: WorkflowTimelineModel,
): {
  /** The delegate hanging at the root of the list (an empty object if there is no completion). */
  handlers: ReturnType<typeof useFillHeadTarget>["handlers"];
  /** The box drawn at this moment (the pointer or head where the focus is). */
  active: string | undefined;
  fresh: ReadonlySet<string>;
  frames: ReactNode;
} {
  const fills = model.fills ?? [];
  const marks = fillMarksOf(model.stations, fills);
  const parents = model.holeParents ?? {};
  const fresh = useFreshFills([...fills, ...marks]);
  const [geometry, setGeometry] = useState<SpineFrameGeometry>(EMPTY);
  const any = fills.length + marks.length > 0;

  const measure = () => {
    const root = rootRef.current;
    if (root === null || !any) return;
    const rootTop = root.getBoundingClientRect().top - root.scrollTop;
    const top = (element: HTMLElement) => element.getBoundingClientRect().top - rootTop;
    const bottom = (element: HTMLElement) => top(element) + element.getBoundingClientRect().height;
    const width = root.clientWidth;
    const boxes: Record<string, FrameBox> = {};
    for (const fill of fills) {
      const heading = sectionOf(root, "data-fill-heading", fill.holeId);
      const last = model.stations[fill.to];
      const section = last === undefined ? undefined : sectionOf(root, "data-phase-id", last.id);
      if (heading === undefined || section === undefined) continue;
      boxes[fill.holeId] = spineFrameBox({
        bottom: bottom(section),
        depth: fillDepthOf(fill.holeId, fills, parents),
        headed: true,
        top: top(heading),
        width,
      });
    }
    for (const mark of marks) {
      const station = model.stations[mark.index];
      const section =
        station === undefined ? undefined : sectionOf(root, "data-phase-id", station.id);
      if (section === undefined) continue;
      boxes[mark.holeId] = spineFrameBox({
        bottom: bottom(section),
        depth: fillDepthOf(mark.holeId, fills, parents),
        headed: false,
        top: top(section),
        width,
      });
    }
    const next: SpineFrameGeometry = { boxes, width };
    setGeometry((previous) =>
      JSON.stringify(previous) === JSON.stringify(next) ? previous : next,
    );
  };
  // The observer is only created once, but always adjusted to the latest version of the measurement method (its closure contains the fills and stations of this frame).
  const measureRef = useRef(measure);
  measureRef.current = measure;
  useLayoutEffect(() => measureRef.current());
  useEffect(() => {
    const root = rootRef.current;
    if (root === null || !any || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => measureRef.current());
    observer.observe(root);
    // When a section is expanded/collapsed, the list's own box remains unchanged and the content height changes: observe together with each section. Box own svg is not observed.
    for (const child of root.children) if (!(child instanceof SVGElement)) observer.observe(child);
    return () => observer.disconnect();
  }, [any, rootRef]);

  const { active, handlers } = useFillHeadTarget(any);
  if (!any) return { active: undefined, fresh, frames: null, handlers };

  const frames = (
    <svg
      aria-hidden
      // The box is only determined by CSS (see invariants in the file header); 1px square instead of 0: svg with empty viewport is not drawn at all.
      className="pointer-events-none absolute left-0 top-0 size-px overflow-visible"
      data-testid="workflow-run-fill-frames"
    >
      {[...fills, ...marks].map(({ holeId }) => {
        const box = geometry.boxes[holeId];
        const isFresh = fresh.has(holeId);
        return (
          <path
            className={cn("wf-fill-frame", isFresh && "wf-fill-frame-fresh")}
            d={box === undefined ? "" : framePath(box)}
            data-fill-frame={holeId}
            data-fill-fresh={isFresh ? "true" : undefined}
            data-fill-on={isFresh || active === holeId ? "true" : undefined}
            data-testid="workflow-run-fill-frame"
            key={holeId}
            pathLength={1}
          />
        );
      })}
    </svg>
  );
  return { active, fresh, frames, handlers };
}
