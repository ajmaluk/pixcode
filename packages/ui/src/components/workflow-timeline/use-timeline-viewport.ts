import { useEffect, useLayoutEffect, useState } from "react";

/**
 * The three numbers of the scroll viewport (scrollLeft / clientWidth / scrollWidth) and the "scrolling" mark.
 * Scroll events are merged by frame; size changes go to ResizeObserver (both the container and the content layer are viewed, and the draft pen becomes wider every time the content is revealed).
 * There is less than (width 0) in jsdom, so the consumer folds nothing - static test results remain unchanged pixel by pixel.
 *
 * Depend on **element** instead of ref object: there is no station in the first frame of the draft, and the scrolling layer is hung up one frame later.
 * Effects that rely on ref objects will return early when encountering null in the first frame and never run again - the monitor is never connected, and the viewport only changes in width.
 * That old measurement, the latest station was permanently folded to the right eaves. The element is handed over by the consumer using callback ref to put it into the state: wire it when it appears and tear it down when it leaves.
 *
 * If the measured number does not change, the object will not be changed. ResizeObserver and
 * Each time the scroll callback creates a new object, the timeline is rendered in vain; during the idle period of the empty draft, these redundant updates together contribute to React's nested updates.
 * Counting and accounting.
 */
export interface TimelineViewport {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
  /** Scrolled within the last 800ms (scroll bar exposed accordingly). */
  scrolling: boolean;
}

const SCROLLING_MS = 800;
const EMPTY: TimelineViewport = { clientWidth: 0, scrollLeft: 0, scrollWidth: 0, scrolling: false };

function measure(element: HTMLElement): Omit<TimelineViewport, "scrolling"> {
  return {
    clientWidth: element.clientWidth,
    scrollLeft: element.scrollLeft,
    scrollWidth: element.scrollWidth,
  };
}

/** Merge a measurement into the previous viewport; if the three numbers and scrolling have not changed, return to the previous one, and React will skip this round of rendering accordingly. */
function merge(
  previous: TimelineViewport,
  measured: Omit<TimelineViewport, "scrolling">,
  scrolling = previous.scrolling,
): TimelineViewport {
  return previous.clientWidth === measured.clientWidth &&
    previous.scrollLeft === measured.scrollLeft &&
    previous.scrollWidth === measured.scrollWidth &&
    previous.scrolling === scrolling
    ? previous
    : { ...measured, scrolling };
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function useTimelineViewport(
  /** Scroll layer element; null when it has not been mounted (the first frame of the draft) or has been removed. */
  element: HTMLElement | null,
  /** The starting point for content changes (number of stations, width): If it changes, measure it again. */
  contentKey: number,
): TimelineViewport {
  const [viewport, setViewport] = useState<TimelineViewport>(EMPTY);

  useIsomorphicLayoutEffect(() => {
    if (element === null) return;
    setViewport((previous) => merge(previous, measure(element)));
  }, [element, contentKey]);

  useEffect(() => {
    if (element === null) return;
    let frame: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        setViewport((previous) => merge(previous, measure(element), true));
        if (timer !== undefined) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = undefined;
          setViewport((previous) =>
            previous.scrolling ? { ...previous, scrolling: false } : previous,
          );
        }, SCROLLING_MS);
      });
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        setViewport((previous) => merge(previous, measure(element)));
      });
      observer.observe(element);
      const content = element.firstElementChild;
      if (content !== null) observer.observe(content);
    }
    return () => {
      element.removeEventListener("scroll", onScroll);
      if (frame !== undefined) cancelAnimationFrame(frame);
      if (timer !== undefined) clearTimeout(timer);
      observer?.disconnect();
    };
  }, [element]);

  return viewport;
}
