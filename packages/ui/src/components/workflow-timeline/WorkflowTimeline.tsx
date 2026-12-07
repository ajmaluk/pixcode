import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { cn } from "@/components/lib/utils.js";
import { laneDisplayName } from "@/components/workflow-graph/lane-name.js";
import { phaseDisplayName } from "@/components/workflow-graph/phase-name.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { TimelinePill, TimelineStation, WorkflowTimelineModel } from "./timeline-model.js";
import { ROSTER_PINS_CARD, rosterMore, stationRosterOf } from "./roster-model.js";
import { useTypewriter } from "./use-typewriter.js";
import { WorkflowAgentPill } from "./WorkflowAgentPill.js";
import { WorkflowMoreRow } from "./WorkflowMoreRow.js";
import {
  PILL_GAP,
  PILL_HEIGHT,
  RAIL_ROW,
  STATION_PITCH,
  STATION_WIDTH,
  stationX,
  timelineLayout,
  timelineWidth,
} from "./timeline-geometry.js";
import { WorkflowTimelineArcs } from "./WorkflowTimelineArcs.js";
import {
  WorkflowTimelineFills,
  useFillHeadTarget,
  useFreshFills,
} from "./WorkflowTimelineFills.js";
import type { TimelineFill } from "./timeline-holes.js";
import { timelineFrames } from "./timeline-frames.js";
import { WorkflowStationPlatform, WorkflowStationRow } from "./WorkflowTimelineStation.js";
import { WorkflowTimelineLamps, WorkflowTimelineTracks } from "./WorkflowTimelineTracks.js";
import {
  NO_FOLD,
  flightAfterScroll,
  foldStations,
  ledgeStubWidth,
  railKey,
  stationCameraLeft,
  timelineMaskStyle,
  type CameraFlight,
} from "./timeline-ledge.js";
import { useTimelineViewport } from "./use-timeline-viewport.js";
import { slideClass, slideStyle, useFillGrowth } from "./use-fill-growth.js";
import {
  WorkflowLedge,
  WorkflowTimelineScrollbar,
  prefersReducedMotion,
} from "./WorkflowTimelineLedge.js";

export { STATION_GAP, STATION_PITCH, STATION_WIDTH, timelineWidth } from "./timeline-geometry.js";

/**
 * Horizontal timeline: a track, standing on the track,
 * Pills hung beneath the station and arced in the air above the track. Pure DOM + one layer of SVG (only arcs are drawn), no canvas library.
 *
 * The geometric constants are verbatim as in the design canvas (`timeline-geometry.ts`): site width 168, site spacing 24 (five sites = 936, packed into 960
 * session column), track row 24, arc pitch 14. The light falls on the pill avatar column (left edge of the station + 17), and the name falls on the sub-agent name column (left edge of the station + 34)
 * ——The station head is just a pill with no background.
 *
 * If it is wider than the container, it will scroll freely: the lamp that rolls out of the viewport is folded to the **side eaves** on that side - the same lamp, 16px,
 * Drops on a clean base at the edge of the viewport; the track line fades 40px beside the eaves, and the pill fades only at the real edge of the viewport; the position is inside a 2px scroll bar at the bottom.
 * The native scroll bar is hidden, the gradient is no longer painted on the right edge, and the rank band is no longer needed in the table header. The camera is still aimed at the running station; the target station remains unchanged when the camera is flying.
 * (The viewport is measured before scrollTo, and it is a false positive that it is outside the field of view based on the old position during flight).
 *
 * The draft (`model.draft`) is written by pen: the stations are revealed one by one in the order of declaration, and the track segments extend from the left,
 * The lamp fell to the ground, the name was written word for word, and the cursor flashed as it followed the pen and caught up with the stream. The station that the pen has not reached is not yet on the track.
 */
function stationHeight(station: TimelineStation): number {
  // The station that passes the threshold is five pinned pills plus a line "n more": that line is the sixth pill
  // pills, so a stop is never more than six pills.
  const roster = stationRosterOf(station, ROSTER_PINS_CARD);
  const n = roster === undefined ? station.pills.length : roster.pinned.length + 1;
  return n === 0 ? 0 : n * PILL_HEIGHT + (n - 1) * PILL_GAP;
}

/**
 * The overall height of the timeline (arc + track row + platform row + tallest row of pills). End of Wheel Summary Expand /
 * Transition the height of the outline between two values ​​when collapsed, so it must be calculated outside of rendering - the layout of the rows is therefore
 * Pure functions in `timeline-geometry.ts`. The 8px space at the end is the home of the scroll bar (6px and 2px under the pill,
 * Hover 4px) - It overlaps the white space against the bottom edge without changing the height.
 */
export function timelineHeight(model: WorkflowTimelineModel): number {
  const rows = timelineLayout(model.arcs, model.bands, hasFillHeads(model));
  return rows.pillsTop + Math.max(0, ...model.stations.map(stationHeight)) + 8;
}

/** Only completed timelines have the first line (docs/dynamic-workflow/presentation.md "Holes on the timeline"). */
function hasFillHeads(model: Pick<WorkflowTimelineModel, "fills">): boolean {
  return (model.fills?.length ?? 0) > 0;
}

/** The interval between pills landing one after another (same value as the design canvas). */
export const PILL_STAGGER_MS = 30;

function pillName(pill: TimelinePill, format: Parameters<typeof laneDisplayName>[1]): string {
  return pill.runtimeName ?? laneDisplayName(pill.lane, format);
}

export interface WorkflowTimelineProps {
  model: WorkflowTimelineModel;
  className?: string;
  /** Click on a site; absent means that the site head is not a control - the click bubbles to the host (the whole switch of the tail summary). */
  onSelectStation?: (station: TimelineStation) => void;
  /**
   * Click on the "n more" line of the roster station: open the run details and fall to this station. with the station head
   * `onSelectStation` separates the door control: the station head is still part of the entire switch in the wheel summary, that line
   * But it's a door. Absent i.e. that row is static.
   */
  onOpenMore?: (station: TimelineStation) => void;
  /** Click a pill (transcript is opened if there is a session, but placeholder is not opened); you cannot click if you are absent. */
  onOpenPill?: (pill: TimelinePill) => void;
  /**
   * Click the script pill: open the transcript of the entire run,
   * Falling into this station; absence is a script that cannot be taken. and `onOpenPill` each gate their own lanes.
   */
  onOpenWorkspace?: (pill: TimelinePill) => void;
  /**
   * Click the completion head once (docs/dynamic-workflow/presentation.md "Holes on the timeline"): open the side panel and drop to the completion
   * Title (the first stop it is written on). Absence means the header is not a control.
   */
  onOpenFill?: (fill: TimelineFill) => void;
}

export const WorkflowTimeline = memo(function WorkflowTimeline({
  className,
  model,
  onOpenFill,
  onOpenMore,
  onOpenPill,
  onOpenWorkspace,
  onSelectStation,
}: WorkflowTimelineProps) {
  const { intl } = usePixCodeIntl();
  const format = intl.formatMessage.bind(intl);
  const markerId = useId();
  const scrollId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  // The scroll layer elements enter the state at the same time: the first draft frame n === 0 returns null, the scroll layer is hung up one frame later - the viewport hook relies on the element,
  // The element will only be monitored when it appears (when relying on the ref object, the null in the first frame will never allow it to be monitored).
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const attachScroller = useCallback((element: HTMLDivElement | null) => {
    scrollRef.current = element;
    setScroller(element);
  }, []);
  // A flight of shots: recorded when taking off, cleared when landing or user takes over; target station not broken during flight.
  const [flight, setFlight] = useState<CameraFlight | undefined>(undefined);

  const { arcs } = model;
  const draft = model.draft !== undefined;
  const fullNames = model.stations.map((station) => phaseDisplayName(station.naming, format));
  const pen = useTypewriter(draft ? fullNames : undefined);
  const stations = draft ? model.stations.slice(0, pen.visible) : model.stations;
  const n = stations.length;
  const rails = draft ? model.rails.filter((rail) => rail.to < n) : model.rails;
  // Arrangement of rows: When there is a belt, the main line falls at the bottom
  // A row, branches are stacked on it, and the station head is moved to the platform row; when there is no belt, the entire set of formulas returns to the previous "arc + track row" pixel by pixel.
  // DOM also takes the original one.
  // Completion (docs/dynamic-workflow/presentation.md "Holes on the timeline"): When there is a head, there is an extra line of 24px at the top; tail
  // Leave 40px more space after the last station; which head the pointer or keyboard focus falls on (`data-fill-head`, as well as the pen mark for non-stage completion) is determined by the root node
  // The commission is drawn, and that frame is drawn accordingly. Stations and pills don't light anything - see timeline-frames.ts for fix.
  const fills = (model.fills ?? []).filter((fill) => fill.to < n);
  const layout = timelineLayout(model.arcs, model.bands, fills.length > 0);
  const { banded, inset, pillsTop } = layout;
  const top = layout.rowY[0]! - RAIL_ROW / 2;
  const width = timelineWidth(n, inset, model.tailStub !== undefined);
  const height = timelineHeight(draft ? { ...model, stations } : model);
  const frames = timelineFrames({
    columnHeight: (i) => stationHeight(stations[i]!),
    fills,
    height,
    inset,
    layout,
    parents: model.holeParents ?? {},
    stations,
    width,
  });
  const fillTarget = useFillHeadTarget(frames.length > 0);
  const fresh = useFreshFills(frames);
  // Growth: The station on the right side of the inserted column slides away when the completion access is run (`use-fill-growth.ts`).
  const slide = useFillGrowth(model);
  // The pills fall to the ground sequentially from left to right according to the station, and from top to bottom within the station: the kth pill is delayed k × 30 ms (the line "n more" is also queued).
  let pillOrdinal = 0;
  const nextDelay = () => {
    const delay = PILL_STAGGER_MS * pillOrdinal;
    pillOrdinal += 1;
    return delay;
  };
  // Check the track section by **pair of stations**: one station in the belt can grow one of the main lines at the same time,
  // Bifurcated one and two line segments.
  const railByPair = useMemo(
    () => new Map(rails.map((rail) => [railKey(rail.from, rail.to), rail])),
    [rails],
  );

  // Viewport: Where to scroll, how wide, and how wide the content is. When the amount is less than (jsdom), the three are 0, and nothing below is folded.
  const viewport = useTimelineViewport(scroller, width);
  // The flight is settled after each rolling sampling: it ends when it lands or deviates. Determined only by position, no timer required.
  useEffect(() => {
    setFlight((current) => flightAfterScroll(current, viewport.scrollLeft));
  }, [viewport.scrollLeft]);
  const overflow = viewport.clientWidth > 0 && viewport.scrollWidth > viewport.clientWidth;
  const fold = overflow
    ? foldStations(n, viewport.scrollLeft, viewport.clientWidth, flight?.index, inset)
    : NO_FOLD;
  const folded = useMemo(() => new Set([...fold.left, ...fold.right]), [fold]);
  // The mask is divided into two bands: the track band fades next to the eaves, and the pill band fades only at the real boundary of the viewport.
  const mask = overflow
    ? timelineMaskStyle(fold, pillsTop - 8, {
        left: viewport.scrollLeft > 0,
        right: viewport.scrollLeft < viewport.scrollWidth - viewport.clientWidth - 1,
      })
    : undefined;

  const scrollTo = useCallback((left: number) => {
    const element = scrollRef.current;
    if (element === null) return;
    element.scrollTo({ behavior: prefersReducedMotion() ? "auto" : "smooth", left });
  }, []);
  // Light on the eaves: The shot brings that station back to the center (same rule as the shot of the running station).
  const selectFolded = useCallback(
    (index: number) =>
      scrollTo(stationCameraLeft(index, scrollRef.current?.clientWidth ?? 0, inset)),
    [inset, scrollTo],
  );
  // When the focus is on the lamp at the head of the station or on the eaves, ← → roll one station each.
  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const target = event.target as HTMLElement;
      if (target.closest("[data-testid='workflow-timeline-station'], .wf-ledge") === null) return;
      const element = scrollRef.current;
      if (element === null || element.scrollWidth <= element.clientWidth) return;
      event.preventDefault();
      scrollTo(element.scrollLeft + (event.key === "ArrowLeft" ? -STATION_PITCH : STATION_PITCH));
    },
    [scrollTo],
  );

  // Lens: When it is wider than the container, the focus station will be rolled into the field of view; the user will no longer grab it if he rolls across it (only re-anchor when the focus station changes).
  // In run, the focus is the running station (centered); in draft, the focus follows the pen - the latest displayed station is against the right edge.
  // The landing point of the draft is index·PITCH + STATION_WIDTH − clientWidth: You cannot add an extra station distance (it will overshoot by 24px, and it can only fall correctly if it is clamped by the browser).
  const focusIndex = draft ? (n > 0 ? n - 1 : undefined) : model.runningIndex;
  useEffect(() => {
    const element = scrollRef.current;
    if (element === null || focusIndex === undefined) return;
    if (element.scrollWidth <= element.clientWidth) return;
    const left = draft
      ? Math.max(0, stationX(focusIndex, inset) + STATION_WIDTH - element.clientWidth)
      : stationCameraLeft(focusIndex, element.clientWidth, inset);
    // Take-off: The target is clamped according to the rolling range; it is not considered flying if it is on the target.
    const target = Math.min(left, element.scrollWidth - element.clientWidth);
    const from = element.scrollLeft;
    setFlight(Math.abs(from - target) <= 1 ? undefined : { from, index: focusIndex, target });
    element.scrollTo({ behavior: prefersReducedMotion() ? "auto" : "smooth", left });
  }, [draft, focusIndex, inset]);

  if (n === 0) return null;

  const stationTitleOf = (phaseId: string): string => {
    const station = model.stations.find((candidate) => candidate.id === phaseId);
    return station === undefined ? phaseId : phaseDisplayName(station.naming, format);
  };
  const stationTitle = (station: TimelineStation): string => {
    const name = phaseDisplayName(station.naming, format);
    return station.onLoop && station.rounds > 0
      ? `${name} · ${intl.formatMessage({ id: "chat.toolCall.workflow.timeline.rounds" }, { count: station.rounds })}`
      : name;
  };

  const renderPill = (pill: TimelinePill) => {
    const enterDelayMs = nextDelay();
    const label = pillName(pill, format);
    // All sub-agent pills in the live run can be opened: there is a session to open the transcript, but it has not been started yet.
    // Open a placeholder for the same tab - the slot identity (`pill.slot`) is its starting point. Without run there is no slot.
    // The same set of opening syntax for script pills: there are grabbers in the live run
    // You can open the first card that falls to this station. Without hue, hover strokes fall back to border-hover (the pill's own rules).
    const open =
      onOpenPill !== undefined && pill.slot !== undefined
        ? {
            label: format({ id: "chat.toolCall.workflow.timeline.openAgent" }, { name: label }),
            onOpen: () => onOpenPill(pill),
            testId: "workflow-timeline-pill-open",
          }
        : onOpenWorkspace !== undefined && pill.workspace !== undefined
          ? {
              label: format(
                { id: "chat.toolCall.workflow.timeline.openScript" },
                { phase: stationTitleOf(pill.workspace.phaseId) },
              ),
              onOpen: () => onOpenWorkspace(pill),
              testId: "workflow-timeline-workspace-open",
            }
          : undefined;
    return (
      <WorkflowAgentPill
        enterDelayMs={enterDelayMs}
        key={pill.key}
        avatarIndex={pill.avatarIndex}
        laneClass={pill.laneClass}
        name={label}
        status={pill.status}
        {...(open === undefined ? {} : { open })}
      />
    );
  };

  const ledgeProps = {
    nameOf: (index: number) => fullNames[index]!,
    onSelect: selectFolded,
    rails: railByPair,
    stations,
    top,
  };

  return (
    <div
      className={cn("wf-motion wf-timeline min-w-0", className)}
      data-testid="workflow-timeline"
      onKeyDown={onKeyDown}
      {...fillTarget.handlers}
    >
      {/* The eaves and scroll bars are stacked on top of the scroll layer and positioned relative to it rather than the padded outline. */}
      <div className="relative">
        <div
          className="wf-scroller overflow-x-auto overflow-y-hidden"
          data-testid="workflow-timeline-scroller"
          data-timeline-fade={
            fold.left.length > 0 && fold.right.length > 0
              ? "both"
              : fold.left.length > 0
                ? "left"
                : fold.right.length > 0
                  ? "right"
                  : undefined
          }
          id={scrollId}
          ref={attachScroller}
          style={mask}
        >
          <div className="relative" style={{ height, width }}>
            {/* Completed boxes (under everything) and headers (on the header line): docs/dynamic-workflow/presentation.md "Holes on the timeline". */}
            <WorkflowTimelineFills
              active={fillTarget.active}
              fills={fills}
              frames={frames}
              fresh={fresh}
              height={height}
              inset={inset}
              width={width}
              {...(onOpenFill === undefined ? {} : { onOpenFill })}
            />
            <WorkflowTimelineArcs
              arcs={arcs}
              bands={model.bands}
              height={height}
              layout={layout}
              markerId={markerId}
              stations={model.stations}
              width={width}
            >
              {/* When there is a band, the track also enters this layer. SVG: bifurcation and convergence are curves, and the DOM border cannot be drawn. */}
              {banded ? (
                <WorkflowTimelineTracks
                  folded={folded}
                  layout={layout}
                  model={{ bands: model.bands, rails, stations }}
                />
              ) : null}
            </WorkflowTimelineArcs>

            {banded ? (
              <WorkflowTimelineLamps
                draft={draft}
                folded={folded}
                layout={layout}
                stations={stations}
                {...(slide === undefined ? {} : { slide })}
              />
            ) : null}

            {banded ? (
              <WorkflowStationPlatform
                folded={folded}
                fullNames={fullNames}
                layout={layout}
                stations={stations}
                titleOf={stationTitle}
                {...(slide === undefined ? {} : { slide })}
                {...(onSelectStation === undefined ? {} : { onSelectStation })}
              />
            ) : (
              <WorkflowStationRow
                draft={draft}
                folded={folded}
                fresh={fresh}
                fullNames={fullNames}
                pen={pen}
                rails={railByPair}
                stations={stations}
                titleOf={stationTitle}
                top={top}
                width={width}
                {...(slide === undefined ? {} : { slide })}
                {...(model.tailStub === undefined ? {} : { tailStub: model.tailStub })}
                {...(onSelectStation === undefined ? {} : { onSelectStation })}
              />
            )}

            {stations.map((station, i) => {
              const roster = stationRosterOf(station, ROSTER_PINS_CARD);
              // There is still something to say about the roster: when all the pills in a station are eliminated by the world, the line "n more" is left instead of disappearing out of thin air.
              if (station.pills.length === 0 && roster === undefined) return null;
              return (
                <div
                  className={cn(
                    "absolute flex flex-col",
                    station.ghost && "wf-ghost",
                    slideClass(i, slide),
                  )}
                  data-fill={station.fill}
                  data-station-roster={roster === undefined ? undefined : "true"}
                  data-testid="workflow-timeline-pills"
                  key={station.id}
                  style={{
                    ...slideStyle(i, slide),
                    gap: PILL_GAP,
                    left: stationX(i, inset),
                    top: pillsTop,
                    width: STATION_WIDTH,
                  }}
                >
                  {roster === undefined ? (
                    station.pills.map(renderPill)
                  ) : (
                    // Roster Station: The pinned five follows the wiring of the pill, followed by a row
                    // "There are n more" - click it to open the run details and drop to this stop (`onOpenMore`, your own door).
                    <>
                      {roster.pinned.map(renderPill)}
                      <WorkflowMoreRow
                        enterDelayMs={nextDelay()}
                        more={rosterMore(roster)}
                        {...(onOpenMore === undefined ? {} : { onOpen: () => onOpenMore(station) })}
                      />
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {/* Side eaves (note "side eaves"): Fold to the stations on both sides of the viewport, a row of lights falls on the track row, and the content under the eaves has been masked and cleared. */}
        <WorkflowLedge
          indexes={fold.left}
          side="left"
          stubWidth={ledgeStubWidth(fold, "left", viewport.scrollLeft, viewport.clientWidth, inset)}
          {...ledgeProps}
        />
        <WorkflowLedge
          indexes={fold.right}
          side="right"
          stubWidth={ledgeStubWidth(
            fold,
            "right",
            viewport.scrollLeft,
            viewport.clientWidth,
            inset,
          )}
          {...ledgeProps}
        />
        {overflow ? (
          <WorkflowTimelineScrollbar
            scrollRef={scrollRef}
            viewport={viewport}
            controlsId={scrollId}
          />
        ) : null}
      </div>
    </div>
  );
});
