import { PenIcon } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent,
} from "react";
import { cn } from "@/components/lib/utils.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { TimelineFill } from "./timeline-holes.js";
import { framePath, legendGaps, type TimelineFrame } from "./timeline-frames.js";
import { HEAD_ROW, MARK_X, stationX } from "./timeline-geometry.js";

/** Complete the duration of drawing the frame and dyeing the head with a warning color after connecting to run (docs/dynamic-workflow/presentation.md "The stroke"). */
export const FILL_FRESH_MS = 2_000;

/**
 * Which completions are "fresh" at the moment: two seconds after `filledAt`. Use state + timer instead of reading the clock every frame: the model has no time,
 * The clock only exists here, for these two seconds. Headed completions are treated the same as stageless completions (pen marks).
 */
export function useFreshFills(
  fills: readonly { holeId: string; filledAt?: number }[],
): ReadonlySet<string> {
  const compute = () => {
    const now = Date.now();
    return new Set(
      fills
        .filter((fill) => fill.filledAt !== undefined && now - fill.filledAt < FILL_FRESH_MS)
        .map((fill) => fill.holeId),
    );
  };
  const [fresh, setFresh] = useState<ReadonlySet<string>>(compute);
  const key = fills.map((fill) => `${fill.holeId}@${fill.filledAt ?? ""}`).join("\u0000");
  useEffect(() => {
    const next = compute();
    setFresh(next);
    if (next.size === 0) return undefined;
    const now = Date.now();
    const latest = Math.max(
      ...fills.filter((fill) => next.has(fill.holeId)).map((fill) => fill.filledAt ?? now),
    );
    const timer = setTimeout(() => setFresh(new Set()), Math.max(0, latest + FILL_FRESH_MS - now));
    return () => clearTimeout(timer);
    // Recalculate only based on the identity and time of completion (`key`): The `fills` array is a new reference every frame, and relying on it will reset the timer every frame.
  }, [key]);
  return fresh;
}

/** The completion head (`data-fill-head`) to which the event target belongs; when using `inside`, the pen mark inside the target is also recognized (the site head button gets the focus). */
function fillHeadOf(target: EventTarget, inside: boolean): string | undefined {
  // The pointer often falls on the pen icon in the head - that's an SVGElement, not an HTMLElement, so it's called Element.
  if (!(target instanceof Element)) return undefined;
  const owner =
    target.closest<HTMLElement>("[data-fill-head]") ??
    (inside ? target.querySelector<HTMLElement>("[data-fill-head]") : null);
  return owner?.dataset.fillHead;
}

function focusVisible(target: EventTarget): boolean {
  if (!(target instanceof Element)) return false;
  try {
    return target.matches(":focus-visible");
  } catch {
    // The :focus-visible environment (old jsdom) is not recognized: it is treated as the focus of the pointer, and no frame is drawn.
    return false;
  }
}

/**
 * Which box should be drawn at the moment (shared with the card and the side panel): The delegate hanging on the root only recognizes the **head** - the element of `data-fill-head` (the header on the card,
 * Title line of side panel, pen mark without stage completion). The pointer is on top, or the focus-visible focus is on top (the one with the pen mark in the site header button
 * Also counts). Only focus-visible: when nodding to open the side panel, the focus remains on the head, and the frame should not be left on all the time. When `enabled` is false, the delegate will not be hung.
 */
export function useFillHeadTarget(enabled: boolean): {
  active: string | undefined;
  handlers: {
    onPointerOver?: (event: PointerEvent<HTMLDivElement>) => void;
    onPointerLeave?: () => void;
    onFocus?: (event: FocusEvent<HTMLDivElement>) => void;
    onBlur?: () => void;
  };
} {
  const [hovered, setHovered] = useState<string | undefined>(undefined);
  const [focused, setFocused] = useState<string | undefined>(undefined);
  const onPointerOver = useCallback((event: PointerEvent<HTMLDivElement>) => {
    setHovered(fillHeadOf(event.target, false));
  }, []);
  const onPointerLeave = useCallback(() => setHovered(undefined), []);
  const onFocus = useCallback((event: FocusEvent<HTMLDivElement>) => {
    setFocused(focusVisible(event.target) ? fillHeadOf(event.target, true) : undefined);
  }, []);
  const onBlur = useCallback(() => setFocused(undefined), []);
  return enabled
    ? { active: hovered ?? focused, handlers: { onBlur, onFocus, onPointerLeave, onPointerOver } }
    : { active: undefined, handlers: {} };
}

/**
 * The width of the first few lines (the legend is hollowed out on the upper edge of the box): measure it after each submission. If the font or copywriting changes, it will be supplemented by ResizeObserver.
 * If the amount is less than (jsdom, before the first frame), it will be empty - the frame will be drawn, but it will not be hollowed out.
 */
function useRowWidths(key: string): {
  refFor: (from: number) => (element: HTMLElement | null) => void;
  widths: Readonly<Record<number, number>>;
} {
  const rows = useRef(new Map<number, HTMLElement>());
  const [widths, setWidths] = useState<Readonly<Record<number, number>>>({});
  const measure = useCallback(() => {
    const next: Record<number, number> = {};
    for (const [from, element] of rows.current) next[from] = element.offsetWidth;
    setWidths((previous) => {
      const same =
        Object.keys(previous).length === Object.keys(next).length &&
        Object.entries(next).every(([from, width]) => previous[Number(from)] === width);
      return same ? previous : next;
    });
  }, []);
  useLayoutEffect(measure);
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    for (const element of rows.current.values()) observer.observe(element);
    return () => observer.disconnect();
  }, [key, measure]);
  const refFor = useCallback(
    (from: number) => (element: HTMLElement | null) => {
      if (element === null) rows.current.delete(from);
      else rows.current.set(from, element);
    },
    [],
  );
  return { refFor, widths };
}

/**
 * Completed headers and boxes (docs/dynamic-workflow/presentation.md "Holes on the timeline").
 *
 * Header: A 24px line that only exists on the timeline with completion. The pen (12px) is aligned with the x of the first new lamp. The blank name (caption,
 * medium, small, 300px truncation). There is no bottom, no line. Click it to open the side panel and go to the completed title. it (stylus with stageless completion)
 * With `data-fill-head`: the timeline only reads from here on hover with keyboard focus, standing with pill no longer lights anything up.
 * Frame: `timeline-frames.ts` Calculated bounding rectangle, a path with `pathLength` equal to 1; dotted line offset when `data-fill-on`
 * Go from 1 to 0 (one stroke, 420ms), and when leaving, the entire line fades out in 160ms. In the fresh two seconds it brings `wf-fill-frame-fresh`
 * Draw it yourself (animation rather than transition: the frame it mounts is already lit). The first few lines are hollowed out (masked) on the upper edge, so
 * The head is the legend, and it holds true regardless of which bottom the timeline falls on. Only one box is illuminated at a time: nested completions do not overlap.
 * When nested completions start in the same column as the outer layer, the inner layer's header comes after the outer layer's header: 12px beyond the right edge of the outer layer's header, in the same line - the header with the same starting point
 * Put into the same flex row (gap 12px), calculated by layout rather than measuring width; heads with different starting points are each aligned with their own first light.
 */
export function WorkflowTimelineFills({
  active,
  fills,
  frames,
  fresh,
  height,
  inset,
  onOpenFill,
  width,
}: {
  fills: readonly TimelineFill[];
  /** Complete one frame at a time (both headed and stageless, `timelineFrames`). */
  frames: readonly TimelineFrame[];
  /** The box drawn at this moment: the pointer is on its head, or the keyboard focus is on its head. */
  active: string | undefined;
  fresh: ReadonlySet<string>;
  height: number;
  width: number;
  inset: number;
  onOpenFill?: (fill: TimelineFill) => void;
}) {
  const { intl, locale } = usePixCodeIntl();
  const maskId = `wf-fill-legend-${useId().replace(/:/gu, "")}`;
  // The models are in ascending order from from, with the outer layer at the same starting point first, so heads with the same starting point are lined up in the same order.
  const headRows = new Map<number, TimelineFill[]>();
  for (const fill of fills) {
    const row = headRows.get(fill.from);
    if (row === undefined) headRows.set(fill.from, [fill]);
    else row.push(fill);
  }
  const rowLeft = (from: number): number => stationX(from, inset) + MARK_X - 6;
  const { refFor, widths } = useRowWidths([...headRows.keys()].join(","));
  if (frames.length === 0 && fills.length === 0) return null;
  const gaps = legendGaps(
    [...headRows.keys()].map((from) => ({ left: rowLeft(from), width: widths[from] ?? 0 })),
  );

  const renderHead = (fill: TimelineFill) => {
    const isFresh = fresh.has(fill.holeId);
    const on = active === fill.holeId;
    // The time is formatted according to the interface language (if locale is not passed, it will fall into the system language, for example, the Chinese system + Japanese interface displays "3:00 PM")
    const time =
      fill.filledAt === undefined ? undefined : new Date(fill.filledAt).toLocaleTimeString(locale);
    const title = intl.formatMessage(
      {
        id:
          time === undefined
            ? "chat.toolCall.workflow.hole.head.title.untimed"
            : "chat.toolCall.workflow.hole.head.title",
      },
      { name: fill.name, time: time ?? "" },
    );
    const body = (
      <>
        <PenIcon aria-hidden className="size-3 shrink-0" />
        <span className="min-w-0 max-w-[300px] truncate text-ui-caption font-medium">
          {fill.name}
        </span>
      </>
    );
    const className = cn(
      "wf-fill-head flex h-full items-center gap-1.5 whitespace-nowrap rounded-md",
      isFresh ? "wf-land text-warning" : on ? "text-foreground" : "text-foreground-subtle",
      onOpenFill !== undefined &&
        "cursor-pointer outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40",
    );
    const shared = {
      className,
      "data-fill-head": fill.holeId,
      "data-fill-on": on ? "true" : undefined,
      "data-testid": "workflow-timeline-fill-head",
      title,
    };
    return onOpenFill === undefined ? (
      <span key={fill.holeId} {...shared}>
        {body}
      </span>
    ) : (
      <button key={fill.holeId} onClick={() => onOpenFill(fill)} type="button" {...shared}>
        {body}
      </button>
    );
  };
  return (
    <>
      {/* Framed beneath everything: lights and rails are drawn along its sides. */}
      <svg
        aria-hidden
        className="pointer-events-none absolute left-0 top-0 overflow-visible"
        data-testid="workflow-timeline-fill-frames"
        height={height}
        width={width}
      >
        {gaps.length === 0 ? null : (
          <defs>
            <mask
              height={height + 40}
              id={maskId}
              maskUnits="userSpaceOnUse"
              width={width + 40}
              x={-20}
              y={-20}
            >
              <rect fill="white" height={height + 40} width={width + 40} x={-20} y={-20} />
              {gaps.map((gap) => (
                <rect
                  fill="black"
                  height={HEAD_ROW}
                  key={gap.x}
                  width={gap.width}
                  x={gap.x}
                  y={0}
                />
              ))}
            </mask>
          </defs>
        )}
        {frames.map((frame) => {
          const isFresh = fresh.has(frame.holeId);
          return (
            <path
              className={cn("wf-fill-frame", isFresh && "wf-fill-frame-fresh")}
              d={framePath(frame.box)}
              data-fill-frame={frame.holeId}
              data-fill-fresh={isFresh ? "true" : undefined}
              data-fill-on={isFresh || active === frame.holeId ? "true" : undefined}
              data-testid="workflow-timeline-fill-frame"
              key={frame.holeId}
              {...(gaps.length === 0 ? {} : { mask: `url(#${maskId})` })}
              pathLength={1}
            />
          );
        })}
      </svg>
      {[...headRows].map(([from, row]) => (
        // Align the center of the pen with the lamp center: the lamp center is at the left edge of the station + MARK_X, the pen is 12px wide, and the left edge is 6 points further back. The second header from the same starting point is placed 12px after the previous one.
        <span
          className="absolute flex items-center gap-3"
          data-testid="workflow-timeline-fill-heads"
          key={from}
          ref={refFor(from)}
          style={{ height: HEAD_ROW, left: rowLeft(from), top: 0 }}
        >
          {row.map(renderHead)}
        </span>
      ))}
    </>
  );
}
