// ============================================================
// Side rail ridge parts
// ============================================================
// Unpacked from WorkflowRunPhaseList.tsx (max-lines 400): the manifest file holds expansion status, issue ownership and pill wiring,
// This file carries pure display pieces - track segments, joint rows, lights, avatar strings on folded joint headers, rounds, tails of subagent rows (counts and model names).

import { useId, useMemo, type CSSProperties } from "react";
import { Repeat2Icon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { STATUS_DOT } from "@/components/workflow-graph/run-status-presentation.js";
import type { StepRunStatus } from "@/components/workflow-graph/types.js";
import type {
  TimelineInk,
  TimelinePill,
  TimelineStation,
} from "@/components/workflow-timeline/timeline-model.js";
import { workflowActorModelLabels } from "@/components/workflow-timeline/subagent-model-label.js";
import { LaneGlyph, agentColor } from "@/components/workflow-timeline/WorkflowAgentPill.js";
import { MarchLight } from "@/components/workflow-timeline/WorkflowMarchLight.js";
import { StreamChevronsBox } from "@/components/workflow-timeline/WorkflowStreamChevrons.js";
import {
  SPINE_JOINT_PX,
  SPINE_TRACK_X,
  type SpineJoint,
  type SpineSection,
} from "@/app-shell/workflowRunSpine.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

/** The length of the main rail of the open header row extending out of the row (TAIL on the card). */
const SPINE_STUB_PX = 4;

/** The two halves of the flow rail give way so much before and after the node boundary, with two downward-facing chevrons standing in the gap. */
const SPINE_STREAM_GAP_PX = 7;

/** The maximum number of heads in the folded section; the rest go to `+n`. */
const CLUSTER_MAX = 3;

/**
 * Half of the track segment. A section of track between two adjacent stations is divided into two parts: the previous station is from the bottom of the lamp to the bottom of the festival, and the next station is from the top of the festival to the top of the lamp——
 * The two sections are of the same ink color and are connected at the border of the knot. In this way, the track will lengthen and shorten as the sections unfold/fold without measuring.
 *
 * There is also a third type in the belt: `full` passes through the entire section (the main track passes through the branch station, and the branch track passes through other people's stations). It is also the main track in the joint row.
 * Lanes with t > 0 get x from an inline style (`21 + pitch·t`): the value is computed, so Tailwind cannot generate that class.
 *
 * The march segment (`march`) is a 1.5px **lit** track that does not move: it refers to the edge that the control flow has passed, and the action is left to
 * Running lights. The brightness increases along the direction of the control flow - `data-rail-position` is used to select gradients for the style sheet, and both sections must be included
 * It: `below` (lower half of the previous section) fades from transparent to 70% warning color, `above` (runs the upper half of that section) rises from 70% to full,
 * Keep shining into the lamp, `full` is 70% of flat.
 */
export function SpineRail({
  ink,
  overhang,
  pitch,
  position,
  stream,
  track = 0,
}: {
  ink: TimelineInk;
  position: "above" | "below" | "full";
  /** Half of the flow track: yield `SPINE_STREAM_GAP_PX` at section boundaries, do not overlap traveling lights. */
  stream?: true;
  track?: number;
  /** Track gauge (`workflowRunSpine.ts`); only read it if track > 0. */
  pitch: number;
  /** The main rail of the open joint row: `SPINE_STUB_PX` extends out of the row - root at the top, sink at the bottom. */
  overhang?: "top" | "bottom";
}) {
  const x = SPINE_TRACK_X + pitch * track;
  const style: CSSProperties = {};
  // The rail's ink is on the chevron; its halves are always 1px flat ink.
  const lit = ink === "march" && stream !== true;
  if (track > 0) style.left = lit ? x - 0.75 : x - 0.5;
  if (stream === true && position === "below") style.bottom = SPINE_STREAM_GAP_PX;
  if (stream === true && position === "above") {
    style.top = SPINE_STREAM_GAP_PX;
    style.height = 12 - SPINE_STREAM_GAP_PX;
  }
  if (overhang !== undefined) {
    style.top = overhang === "top" ? -SPINE_STUB_PX : 0;
    style.bottom = overhang === "bottom" ? -SPINE_STUB_PX : 0;
  }
  return (
    <span
      aria-hidden
      className={cn(
        "wf-ink absolute rounded-full",
        lit ? "left-[20.25px] w-[1.5px]" : "left-[20.5px] w-px",
        position === "above" ? "top-0 h-3" : position === "below" ? "bottom-0 top-6" : "inset-y-0",
        !lit && "bg-foreground-subtlest",
        lit && "wf-spine-march",
      )}
      data-rail-ink={ink}
      data-rail-kind={stream === true ? "stream" : undefined}
      data-rail-position={position}
      data-rail-track={track}
      data-testid="workflow-run-spine-rail"
      style={Object.keys(style).length === 0 ? undefined : style}
    />
  );
}

/**
 * All the vertical rails in a section (`workflowRunSpine.ts` is calculated) are drawn in one go. The lower half of the flow rail is in the middle of the bottom edge of the node
 * Place two chevrons facing down (presentation.md "The spine"); z-index 1, the next section head's hover background cannot suppress it.
 */
export function SpinePieces({ pitch, section }: { pitch: number; section: SpineSection }) {
  return (
    <>
      {section.rails.map((rail) => (
        <SpineRail key={`${rail.track}:${rail.position}`} pitch={pitch} {...rail} />
      ))}
      {section.rails.map((rail) =>
        rail.stream === true && rail.position === "below" ? (
          <StreamChevronsBox
            count={2}
            direction="down"
            ink={rail.ink}
            key={`stream:${rail.track}`}
            style={{ left: SPINE_TRACK_X + pitch * rail.track, top: "100%", zIndex: 1 }}
          />
        ) : null,
      )}
    </>
  );
}

/**
 * Joint line (presentation.md "The spine"): bifurcates or merges between two sections** and occupies a line of 16px. The main rail runs straight through it; each
 * The branch leaves (or returns to) the main track along the same busbar of y = 8 - vertically, at a corner with radius min(6, pitch/2), and horizontally to itself
 * column, and then a corner vertically down to the bottom of the row; when there is only one branch, the two corners are connected to form an S. Convergence is the mirror image of bifurcation.
 *
 * Always draw the base ink of the curve first, and then layer a bright light (`MarchLight`) along the same path: fade in from the end that controls the flow,
 * Go to the brightest end of the lamp and don't move. The two ends of the gradient are the first and last points of the `path`; the `id` uses `useId()`, which is unique in an SVG.
 * The main rail of open rows (bifurcations without precursors, merging without junction stations) does not connect to the previous/next section, but extends 4px towards the outside of the row with a harvest round head:
 * One root, one sink (TAIL/STUB on card). The whole line is decoration (`aria-hidden`): it says what the lights and festival heads have already said. The absence of `joint` means there is no joint here and nothing is drawn.
 */
export function SpineJointRow({
  joint,
  kind,
  pitch,
}: {
  joint: SpineJoint | undefined;
  kind: "fork" | "merge";
  pitch: number;
}) {
  const lightBase = useId();
  if (joint === undefined) return null;
  const main = SPINE_TRACK_X - 0.5;
  const r = Math.min(6, pitch / 2);
  const bus = SPINE_JOINT_PX / 2;
  const curves = joint.branches.map((branch) => {
    const x = main + pitch * branch.track;
    const d =
      kind === "fork"
        ? `M${main},0 V${bus - r} Q${main},${bus} ${main + r},${bus} H${x - r} Q${x},${bus} ${x},${bus + r} V${SPINE_JOINT_PX}`
        : `M${x},0 V${bus - r} Q${x},${bus} ${x - r},${bus} H${main + r} Q${main},${bus} ${main},${bus + r} V${SPINE_JOINT_PX}`;
    const from = kind === "fork" ? { x: main, y: 0 } : { x, y: 0 };
    const to = kind === "fork" ? { x, y: SPINE_JOINT_PX } : { x: main, y: SPINE_JOINT_PX };
    return { ...branch, d, from, to };
  });
  const width = main + pitch * Math.max(1, ...joint.branches.map((branch) => branch.track)) + 8;
  return (
    <div
      aria-hidden
      className="relative shrink-0"
      data-joint-kind={kind}
      data-joint-open={joint.open === true ? "true" : undefined}
      data-testid="workflow-run-spine-joint"
      style={{ height: SPINE_JOINT_PX }}
    >
      <SpineRail
        ink={joint.main}
        pitch={pitch}
        position="full"
        {...(joint.open === true ? { overhang: kind === "fork" ? "top" : "bottom" } : {})}
      />
      <svg
        className="absolute left-0 top-0 overflow-visible"
        height={SPINE_JOINT_PX}
        viewBox={`0 0 ${width} ${SPINE_JOINT_PX}`}
        width={width}
      >
        {curves.map((curve) => (
          <g
            data-curve-ink={curve.ink}
            data-curve-track={curve.track}
            data-testid={`workflow-run-spine-${kind}`}
            key={curve.track}
          >
            <path
              className="wf-ink"
              d={curve.d}
              fill="none"
              stroke="var(--color-foreground-subtlest)"
              strokeLinecap="round"
              strokeWidth={1}
            />
          </g>
        ))}
        {/* The light is superimposed on all the base ink: several branches share a common bus line, and the base ink painted later cannot cover the light of the previous one. */}
        {curves.map((curve) =>
          curve.ink === "march" ? (
            <g data-testid={`workflow-run-spine-${kind}-lit`} key={`lit:${curve.track}`}>
              <MarchLight
                d={curve.d}
                from={curve.from}
                id={`${lightBase}lit-${curve.track}`}
                to={curve.to}
              />
            </g>
          ) : null,
        )}
      </svg>
    </div>
  );
}

/**
 * Lights on the track: Hollow = Not Arrived, Green = Passed, Red Band Ring = Failed, Amber Band Pulsating = Running. Running lights vs. lights on the card
 * The same life (`wf-lamp-running`): always bright halo plus a heartbeat; only halo left during `motion-reduce`.
 */
export function SpineLamp({
  pitch,
  status,
  track = 0,
}: {
  status: StepRunStatus;
  track?: number;
  pitch: number;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "wf-lamp absolute left-4 top-[13px] size-2.5 rounded-full",
        STATUS_DOT[status],
        status === "pending" && "bg-background",
        status === "running" && "wf-lamp-running motion-reduce:animate-none",
      )}
      data-lamp={status}
      data-testid="workflow-run-phase-lamp"
      style={track === 0 ? undefined : { left: 16 + pitch * track }}
    />
  );
}

/** The avatar string on the folded section header: Who is at this station can be seen at a glance; the sub-agent is a tile face fixed by number, and the work area is a terminal glyph. */
export function AvatarCluster({
  pills,
  nameOf,
}: {
  pills: readonly TimelinePill[];
  nameOf: (pill: TimelinePill) => string;
}) {
  if (pills.length === 0) return null;
  const shown = pills.slice(0, CLUSTER_MAX);
  const more = pills.length - shown.length;
  return (
    <span className="flex items-center gap-1" data-testid="workflow-run-phase-cluster">
      {shown.map((pill) => {
        const tinted = pill.laneClass === "agent";
        const color = tinted ? agentColor(pill.avatarIndex, nameOf(pill)) : undefined;
        return (
          <span
            className={cn(
              "contents",
              tinted ? "text-[var(--wf-avatar)]" : "text-foreground-subtle",
            )}
            key={pill.key}
            style={color === undefined ? undefined : { ["--wf-avatar" as string]: color }}
            title={nameOf(pill)}
          >
            <LaneGlyph
              className="size-4 shrink-0"
              avatarIndex={pill.avatarIndex}
              laneClass={pill.laneClass}
              name={nameOf(pill)}
              status={pill.status}
            />
          </span>
        );
      })}
      {more > 0 ? (
        <span className="ml-1 font-mono text-ui-xs tabular-nums text-foreground-subtlest">
          +{more}
        </span>
      ) : null}
    </span>
  );
}

/** Rounds: `⟳ n`, only present when returning to both ends of the edge and running at least one round (same rule as on the card). */
export function Rounds({ station }: { station: TimelineStation }) {
  const { intl } = usePixCodeIntl();
  if (!station.onLoop || station.rounds === 0) return null;
  return (
    <span
      className="flex items-center gap-[3px]"
      data-testid="workflow-run-phase-rounds"
      title={intl.formatMessage(
        { id: "chat.toolCall.workflow.timeline.rounds" },
        { count: station.rounds },
      )}
    >
      <Repeat2Icon aria-hidden className="size-[11px]" />
      <span>{station.rounds}</span>
    </span>
  );
}

/**
 * The tail of the subagent line: count ("{n} tasks · {n} reads"), followed by the model name when persona named the model
 * (presentation.md "The spine"). The model name can be very long (custom provider's "name/model"): it is the same as the subagent name
 * Give way together and don’t give way in counting.
 */
export function SpinePillTrailer({
  counts,
  modelName,
}: {
  counts: readonly string[];
  modelName: string | undefined;
}) {
  return (
    <>
      {counts.length === 0 ? null : (
        <span className="shrink-0 font-mono text-ui-xs tabular-nums text-foreground-subtlest">
          {counts.join(" · ")}
        </span>
      )}
      {modelName === undefined ? null : (
        <span
          className="min-w-0 max-w-[45%] truncate font-mono text-ui-xs text-foreground-subtlest"
          data-testid="workflow-run-agent-model"
        >
          {counts.length === 0 ? modelName : `· ${modelName}`}
        </span>
      )}
    </>
  );
}

/** {@link workflowActorModelLabels} Memorize actors table and language once (check every time the spine is re-rendered). */
export function useWorkflowActorModelLabels(
  actors: readonly { siteId: string; ordinal: number; model?: string }[] | undefined,
  providerName: ((providerId: string) => string | undefined) | undefined,
): ReadonlyMap<string, { name: string; canonical: string }> {
  const { intl } = usePixCodeIntl();
  return useMemo(
    () =>
      workflowActorModelLabels(actors, {
        formatMessage: intl.formatMessage.bind(intl),
        ...(providerName === undefined ? {} : { providerName }),
      }),
    [actors, intl, providerName],
  );
}
