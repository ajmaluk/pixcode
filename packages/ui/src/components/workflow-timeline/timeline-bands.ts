/**
 * Belts and tracks.
 *
 * The `alongside` reported by the analyzer is the **node fact**: when entering this stage, the strands in other stages that have not been joined are still running.
 * Here it is folded into a **belt** on the screen - a sequentially continuous stage, and the interior is divided into a number of **tracks**, with track 0 being the main line.
 * (bottom row), with branch tracks stacked on top of it. The strips diverge before and merge later; the arc treats the entire strip as a node.
 *
 * Only subscripts, no ids, no ink, no pixels: the timeline model shares the same set of folds as the sidebar’s mini-running lines, which only
 * Subscript space for `phaseNames`, no display diagram.
 */

/**
 * A stage stream (docs/dynamic-workflow/presentation.md "Streams"): `from` stands and hands things over when both are running.
 * `to` station. Only subscripts, in the same subscript space as `alongside`.
 */
export interface StreamSpec {
  from: number;
  to: number;
}

/** A strip: all stations on the closed interval `[from, to]`; `tracks[0]` is the main line. */
export interface PhaseBand {
  from: number;
  to: number;
  tracks: number[][];
}

/**
 * Fold belt. `alongside[i]` = the subscript of the station parallel to the i-th station (out-of-bounds, self-referential and unlisted ones are ignored).
 *
 * 1. Symmetry: `alongside` can only be reported by latecomers (A is still running when entering B, and there is no B in the load of A). On the screen
 *    The two stations are equal.
 * 2. The connected components of `~` have members ≥ 2 in the interval `[min, max]`; the intersecting intervals are combined; gaps in the interval are also counted as members
 *    (For robustness - it won't happen without a loop).
 * 3. The track is the greedy coloring of the interval graph, according to the **declaration order**: each member falls to the lowest path where "there is no member parallel to it on the road",
 *    Otherwise, open another one. The first member is therefore always on orbit 0.
 * 4. When there are streams (`streams`), the coloring only treats the two stations of "no one can reach each other" as parallel: one stage and each stage downstream of it are
 *    Work on the same line should be on the same track no matter how fast it runs. A band with all members falling on one track **disbanded** - it's not
 *    Bands, stations return to the main line, connected by rails (spec "Bands and tracks"). The mini running lines in the sidebar do not pass the flow.
 */
export function foldPhaseBands(
  count: number,
  alongside: readonly (readonly number[])[],
  streams: readonly StreamSpec[] = [],
): PhaseBand[] {
  const near = Array.from({ length: Math.max(0, count) }, () => new Set<number>());
  for (let i = 0; i < near.length; i += 1) {
    for (const j of alongside[i] ?? []) {
      if (!Number.isInteger(j) || j < 0 || j >= near.length || j === i) continue;
      near[i]!.add(j);
      near[j]!.add(i);
    }
  }

  const seen = Array.from({ length: near.length }, () => false);
  const spans: { from: number; to: number }[] = [];
  for (let root = 0; root < near.length; root += 1) {
    if (seen[root] === true || near[root]!.size === 0) continue;
    let from = root;
    let to = root;
    const stack = [root];
    seen[root] = true;
    while (stack.length > 0) {
      const i = stack.pop()!;
      if (i < from) from = i;
      if (i > to) to = i;
      for (const j of near[i]!) {
        if (seen[j] === true) continue;
        seen[j] = true;
        stack.push(j);
      }
    }
    spans.push({ from, to });
  }

  spans.sort((left, right) => left.from - right.from);
  const merged: { from: number; to: number }[] = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last !== undefined && span.from <= last.to) last.to = Math.max(last.to, span.to);
    else merged.push({ ...span });
  }

  const reach = streamReach(near.length, streams);
  const apart = (i: number, j: number): boolean =>
    near[i]!.has(j) && !reach[i]!.has(j) && !reach[j]!.has(i);
  return merged.flatMap((span) => {
    const tracks: number[][] = [];
    for (let i = span.from; i <= span.to; i += 1) {
      const free = tracks.find((members) => !members.some((member) => apart(i, member)));
      if (free === undefined) tracks.push([i]);
      else free.push(i);
    }
    return tracks.length > 1 ? [{ from: span.from, to: span.to, tracks }] : [];
  });
}

/** Reachable along the stream: `reach[i]` = the station reached by walking along the stream from the i-th station (cross-border and self-referential streams are not mentioned). */
function streamReach(count: number, streams: readonly StreamSpec[]): Set<number>[] {
  const next = Array.from({ length: count }, () => [] as number[]);
  for (const stream of streams) {
    if (!inRange(stream.from, count) || !inRange(stream.to, count)) continue;
    if (stream.from !== stream.to) next[stream.from]!.push(stream.to);
  }
  return next.map((_, start) => {
    const reached = new Set<number>();
    const stack = [...next[start]!];
    while (stack.length > 0) {
      const i = stack.pop()!;
      if (reached.has(i)) continue;
      reached.add(i);
      stack.push(...next[i]!);
    }
    return reached;
  });
}

const inRange = (i: number, count: number): boolean => Number.isInteger(i) && i >= 0 && i < count;

/** The band where the i-th station is located; undefined outside the band. */
export function bandOf<T extends PhaseBand>(bands: readonly T[], i: number): T | undefined {
  return bands.find((band) => band.from <= i && i <= band.to);
}

/** The track where the i-th station is located; always 0 outside the band (main line). */
export function trackOf(bands: readonly PhaseBand[], i: number): number {
  const track = bandOf(bands, i)?.tracks.findIndex((members) => members.includes(i));
  return track === undefined || track < 0 ? 0 : track;
}

/** Type of track segment; absent = ordinary segment on a track; `stream` = flow of stages between two adjacent stations on the same track. */
export type TimelineRailKind = "fork" | "merge" | "twin" | "stream";

export interface RailSpec {
  from: number;
  to: number;
  kind?: TimelineRailKind;
}

export interface ArcSpec {
  from: number;
  to: number;
  /** Draw the space of which orbit: Arcs of the same orbit within the zone use the space of that orbit, and the others use the space of the top one. */
  air: number;
  /** Non-adjacent stage flow: It is drawn as an arc, but it is said to be "feeding", not a loop or a control jump. */
  stream?: true;
}

/** Belt + Its two endpoints on the screen: the precursor station where the bifurcation is and the successor station where the convergence is. */
export interface BoundBand extends PhaseBand {
  pred?: number;
  join?: number;
}

export interface PhaseEdgeFold {
  bands: BoundBand[];
  rails: RailSpec[];
  arcs: ArcSpec[];
}

/** The precursor/convergence of the band: The immediately adjacent station is outside the band and has an edge with any member of the band. There is no recognition between the two adjacent belts, there is a section of flat track. */
function bindBands(
  count: number,
  bands: readonly PhaseBand[],
  edges: readonly { from: number; to: number }[],
): BoundBand[] {
  const outside = (i: number): boolean => i >= 0 && i < count && bandOf(bands, i) === undefined;
  return bands.map((band) => {
    const before = band.from - 1;
    const after = band.to + 1;
    const pred =
      outside(before) &&
      edges.some((edge) => edge.from === before && bandOf(bands, edge.to) === band);
    const join =
      outside(after) &&
      edges.some((edge) => edge.to === after && bandOf(bands, edge.from) === band);
    return {
      ...band,
      ...(join ? { join: after } : {}),
      ...(pred ? { pred: before } : {}),
    };
  });
}

/**
 * Orbital segments that grow out of the band: adjacent members of the same orbit (**unconditional**, an orbit is a strand; when there is a flow between them
 * It is a flow track), bifurcation, convergence, and double line segment.
 */
function bandRails(bands: readonly BoundBand[], streamed: ReadonlySet<string>): RailSpec[] {
  const rails: RailSpec[] = [];
  for (const band of bands) {
    band.tracks.forEach((members, track) => {
      for (let k = 1; k < members.length; k += 1) {
        const from = members[k - 1]!;
        const to = members[k]!;
        rails.push({
          from,
          ...(streamed.has(`${from}>${to}`) ? { kind: "stream" as const } : {}),
          to,
        });
      }
      if (band.pred !== undefined) {
        rails.push({
          from: band.pred,
          ...(track === 0 ? {} : { kind: "fork" as const }),
          to: members[0]!,
        });
      }
      if (band.join !== undefined) {
        rails.push({
          from: members[members.length - 1]!,
          ...(track === 0 ? {} : { kind: "merge" as const }),
          to: band.join,
        });
      }
    });
    // Double line segment: Two stations in the band that are adjacent in sequence but are not on the same track. Only the shelves and sidebars read it, never the march.
    for (let i = band.from; i < band.to; i += 1) {
      if (trackOf(bands, i) !== trackOf(bands, i + 1))
        rails.push({ from: i, kind: "twin", to: i + 1 });
    }
  }
  return rails;
}

/**
 * Edges → Orbital segments and arcs. Eat part of it with the handle: bifurcation and convergence have been solved
 * "Control passes here" is made clear, and the rest becomes an arc, and the endpoints of the arc are **rehung** to both ends of the belt - the belt is a node.
 */
export function foldPhaseEdges(
  count: number,
  folded: readonly PhaseBand[],
  edges: readonly { from: number; to: number }[],
  streams: readonly StreamSpec[] = [],
): PhaseEdgeFold {
  const bands = bindBands(count, folded, edges);
  const top = Math.max(1, ...bands.map((band) => band.tracks.length)) - 1;
  const streamed = new Set(
    streams
      .filter((stream) => inRange(stream.from, count) && inRange(stream.to, count))
      .map((stream) => `${stream.from}>${stream.to}`),
  );
  const rails = bandRails(bands, streamed);
  const arcs: ArcSpec[] = [];
  // Flow (spec "Rails" category 6 and the following section): adjacent flow rails on the same track (the ones within the band have been drawn by bandRails),
  // Those that are not adjacent are flow arcs; those that cross tracks within the band are not drawn - bifurcation and confluence have already been said to be running at the same time.
  for (const key of streamed) {
    const [from, to] = key.split(">").map(Number) as [number, number];
    if (from === to) continue;
    const source = bandOf(bands, from);
    const target = bandOf(bands, to);
    if (source === undefined && target === undefined) {
      if (to === from + 1) rails.push({ from, kind: "stream", to });
      else arcs.push({ air: top, from, stream: true, to });
      continue;
    }
    if (source === undefined || source !== target) continue;
    const track = trackOf(bands, from);
    if (track !== trackOf(bands, to)) continue;
    const members = source.tracks[track]!;
    if (members[members.indexOf(from) + 1] !== to)
      arcs.push({ air: track, from, stream: true, to });
  }
  for (const edge of edges) {
    const source = bandOf(bands, edge.from);
    const target = bandOf(bands, edge.to);
    if (source === undefined && target === undefined) {
      if (edge.to === edge.from + 1) rails.push({ from: edge.from, to: edge.to });
      else arcs.push({ air: top, from: edge.from, to: edge.to });
      continue;
    }
    if (source !== undefined && source === target) {
      const track = trackOf(bands, edge.from);
      if (track !== trackOf(bands, edge.to)) {
        // Cross-track: The forward side bifurcation has already been said; the backward one is the self-looping of the entire belt.
        if (edge.to < edge.from) arcs.push({ air: top, from: source.to, to: source.from });
        continue;
      }
      const members = source.tracks[track]!;
      // Same orbit and next to each other: the strand is already there, no need to draw it again.
      if (members[members.indexOf(edge.from) + 1] !== edge.to) {
        arcs.push({ air: track, from: edge.from, to: edge.to });
      }
      continue;
    }
    // Outgoing/incoming belt: The one immediately adjacent has been absorbed by the convergence/bifurcation, and the rest are re-hung to both ends of the belt.
    if (source !== undefined && target === undefined && edge.to === source.to + 1) continue;
    if (source === undefined && target !== undefined && edge.from === target.from - 1) continue;
    const from = source === undefined ? edge.from : source.to;
    const to = target === undefined ? edge.to : target.from;
    if (source !== undefined && target !== undefined && source.to + 1 === target.from) {
      rails.push({ from, to });
      continue;
    }
    arcs.push({ air: top, from, to });
  }
  // Flow rails replace normal segments of the same pair of stations: only one track is drawn between a pair of stations, and flow says more than normal segments.
  const streamRails = new Set(
    rails.filter((rail) => rail.kind === "stream").map((rail) => `${rail.from}>${rail.to}`),
  );
  return {
    arcs: dedupe(arcs, (arc) => `${arc.air}:${arc.from}>${arc.to}:${arc.stream ? "s" : ""}`),
    bands,
    rails: order(
      rails.filter(
        (rail) => rail.kind !== undefined || !streamRails.has(`${rail.from}>${rail.to}`),
      ),
    ),
  };
}

function dedupe<T extends { from: number; to: number }>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (item.from === item.to || seen.has(key(item))) return false;
    seen.add(key(item));
    return true;
  });
}

/** The track segments are arranged according to the left end and then the right end; when there is no belt, the order is the same as before, station by station. */
function order(rails: RailSpec[]): RailSpec[] {
  return dedupe(rails, (rail) => `${rail.from}>${rail.to}:${rail.kind ?? ""}`).sort(
    (left, right) => left.from - right.from || left.to - right.to,
  );
}

/** The number of arc lanes (highest lane + 1); the render layer uses this to give height to the arcs. */
export function arcLaneCount(arcs: readonly { lane: number }[]): number {
  return arcs.reduce((max, arc) => Math.max(max, arc.lane + 1), 0);
}

/**
 * Lane splitting of arcs: Greedy coloring of interval graphs. The arcs fall on the **lowest empty channel** in order from short to long span (the same span maintains the load order)——
 * "Empty" = The existing arc on the road does not intersect with its index at the station (closed interval: even those that share an endpoint are considered to intersect, because the two arcs
 * Vertical segments at the same station will be connected in a line). So: unrelated arcs have the same height; nested arcs are shorter inside and taller outside (shorter ones fall first, longer ones
 * can only go up); only truly intersecting arcs are pushed up.
 *
 * The previous way of writing was "the k-th arc is the k-th path": there are two unrelated edges at each end, one is taller and the other is short, and the reader will look for the one.
 * There is no reason to exist.
 */
export function assignArcLanes(
  pairs: readonly { from: number; to: number }[],
): { from: number; to: number; lane: number }[] {
  const placed: { lo: number; hi: number; lane: number }[] = [];
  return pairs.map((pair) => {
    const lo = Math.min(pair.from, pair.to);
    const hi = Math.max(pair.from, pair.to);
    const taken = new Set(
      placed
        .filter((other) => Math.max(lo, other.lo) <= Math.min(hi, other.hi))
        .map((other) => other.lane),
    );
    let lane = 0;
    while (taken.has(lane)) lane += 1;
    placed.push({ hi, lane, lo });
    return { from: pair.from, lane, to: pair.to };
  });
}

/**
 * Color them separately according to `air`: the space of a track only contains the arc of that track, and the arcs across tracks are always in the top layer of space.
 * The arcs in the two layers of space intersect at x and do not give way to each other. Returns the lane number corresponding to the input parameter.
 */
export function assignAirLanes(arcs: readonly ArcSpec[]): number[] {
  const lanes = Array.from({ length: arcs.length }, () => 0);
  for (const air of new Set(arcs.map((arc) => arc.air))) {
    const group = arcs.flatMap((arc, at) => (arc.air === air ? [{ ...arc, at }] : []));
    assignArcLanes(group).forEach((placed, k) => {
      lanes[group[k]!.at] = placed.lane;
    });
  }
  return lanes;
}
