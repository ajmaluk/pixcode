// ============================================================
// Evacuate seats when the table is full: who can give up their seats, when they will take their seats, and how the vacated items can continue to be counted.
// ============================================================
// Live outside the reduce main file, with workflow-runs-caps.ts / -concurrency.ts / -phases.ts / -started.ts
// Same reason (max-lines gate in main file), same discipline: pure functions, no clocks, no I/O. Addition and subtraction in grid tables
// in the same race workflow-runs-unlisted.ts.
//
// Why should we make room? The old semantics of touching the boundary is **reject new**, and the reading picture is "which subagents are running at this moment" - so a wide
// After the fan-out run exceeds 1024, no new sub-agent can enter, and the run card and site roster will always stop at the earliest
// The reason for the existence of this characteristic has just been erased from the bodies of those people who have finished killing them. Make way to reverse it: the final entry gives way.
//
// Just vacating the seat is not enough. The accident on 2026-09-20 (5 × 2000 subagents, 13 concurrency) refers to the remaining half: a stage
// After sending **all** actor-created and **all** node-queued in the first few seconds, the first 1024 items were still queued and the two tables were sent.
// It was full and there was no final state, so the next 976 jobs including people and jobs were all rejected; the scheduler then dispatched jobs according to FIFO, starting from the 1025th job.
// Initially every subagent that is running is not on the list. A subagent becomes important at the moment it is dispatched, not when
// The moment it is enqueued - so `node-dispatched` is also an enqueue opportunity (activation below).
//
// The priority in the table is from high to low, according to what this sub-agent is doing **at the moment**: **Running** (there are nodes in dispatched /
// executing/waiting/repairing/nudged)> **idle** (nothing is running, and there is still a queue: it is
// Waiting for slots) > **Completed** (all settled). Three invariants restrict who can give way, each of which corresponds to a visible consequence:
//   1. Running items will never give way - the ones running are exactly what you want to keep;
//   2. An actor never outlives its last **listed** node: the actor tristate is derived from the node under its name
//      (workflow-runs-actor-status.ts), actors without nodes will be derived as waiting, which is a
//      The pending badge will never move. Therefore, when walking, the whole group walks (actor + all its nodes), and you cannot bring yourself along.
//      The completed actor of that node is simply not listed (orphan rule);
//   3. The items that give way are still countable: in addition to the two counters of the run level (workflow-runs-caps.ts), press the **birth stage**
//      Remember one grid (workflow-runs-unlisted.ts) - the reading surface is drawn according to stations.

import {
  WORKFLOW_RUNS_LIMITS,
  type WorkflowRunActor,
  type WorkflowRunNode,
  type WorkflowRunState,
} from "./workflow-runs.js";
import { addToUnlistedBucket, withUnlistedBuckets } from "./workflow-runs-unlisted.js";

/**
 * Three entry bounds used for reduction. The default value of this package is {@link WORKFLOW_RUNS_LIMITS}; it is defined as an interface separately for
 * Let the test be injected into small bounds - 1024 events require more than 3,000 events to hit, and the rules here have nothing to do with the size of the bounds.
 */
export interface WorkflowRunEntryLimits {
  readonly maxActors: number;
  readonly maxNodes: number;
  readonly maxPhases: number;
}

interface InstanceRef {
  siteId: string;
  ordinal: number;
}

/** A candidate victim: the two keys used for sorting within the class + its index in the table. */
interface Candidate {
  index: number;
  phaseName: string | undefined;
  failed: boolean;
}

/** A **non-live group**: an actor plus all listed nodes (subscripts) under its name, and which category it belongs to. */
interface Group extends Candidate {
  nodeIndexes: number[];
  /** All nodes under his name have been settled: the work of this sub-agent is finished. */
  finished: boolean;
  /** There is no one running, but there is still a queue: This sub-agent is waiting for a slot, and its work has not started yet. */
  idle: boolean;
  /** There is no listed node under the name: it has not been asked yet, or its settlement is a cache hit without actors in the old journal. */
  zeroNode: boolean;
}

/** The increment of a departing subagent on its square (`phaseName` is its **birth** phase). */
interface EvictedAgent {
  phaseName: string | undefined;
  actors: number;
  actorsSettled?: number;
  actorsFailed?: number;
}

/** The seating result of a node event. */
export interface WorkflowNodeSeating {
  /** A run where the position has been vacated (several entries may have been eliminated) and the actor is in place. */
  run: WorkflowRunState;
  /** Can this instance be entered into the node table (false = new ones will still be rejected, and the caller will be counted as rejected). */
  admitNew: boolean;
  /** This time, an **out-of-table** instance is put back into the node table (the caller decrements nodesUnlisted by 1 accordingly). */
  activated: boolean;
}

function sameInstance(left: InstanceRef, right: InstanceRef): boolean {
  return left.siteId === right.siteId && left.ordinal === right.ordinal;
}

function isFailed(node: WorkflowRunNode): boolean {
  return node.outcome === "failed" || node.outcome === "cancelled";
}

/**
 * Can this event put a **new key** into the table - and similarly, can it add a step to `nodesUsed`.
 *
 * **Only the overflowed run (`truncated`) is tightened**, `live` passes the tightened condition (the birth that has been raised above the water level)
 * event, or activation below). They are all allowed under the border, which is literally the same as before the transformation.
 *
 * Why it’s tightened: Clearing a seat is the first thing that makes a watch shorter**, so a vacant seat may include a line that’s already been included.
 * The instance of `nodesUnlisted` is put back (the replayed event, or the intermediate phase arrived after `queued` was rejected), that instance
 * Just list and count, and tell lies about the total.
 *
 * Why not generalize this to all run:reduction ** applied as usual ** events below the water level (it just refuses to pull the water level back), while
 * The CLI's cold materialization feeds journal replay and online events into the same reduce. If the online event is really started with a run,
 * The entire journal prefix is ​​below the water level - indiscriminate tightening will leave the run card empty. Both of these caves are named after
 * The premise is "rejection or elimination has occurred before", which is `truncated`, so pressing it will not move any path under the boundary.
 */
export function admitsNewEntry(run: WorkflowRunState, live: boolean): boolean {
  return run.truncated !== true || live;
}

/**
 * When the actor meter is full, make room for a live newcomer: Eliminate a completed group. The watch is not full, the new person is already in the watch, or a
 * When there are no completed groups, return as is (the caller will still upsert as usual, and the boundary will still be rejected).
 *
 * The birthplace can only squeeze in the **completed**: How can one newcomer who is still lining up squeeze out another one who is still lining up - neither of them has started work?
 * No matter who you put in the table, it will still be the same record with no information content. The idle group only gives way in front of activation (really starting work).
 */
export function withRoomForActor(
  run: WorkflowRunState,
  ref: InstanceRef,
  limits: WorkflowRunEntryLimits = WORKFLOW_RUNS_LIMITS,
): WorkflowRunState {
  if (run.actors.length < limits.maxActors) return run;
  if (run.actors.some((actor) => sameInstance(actor, ref))) return run;
  const victim = pickVictim(listedGroups(run).filter((group) => group.finished));
  return victim === undefined ? run : evictGroup(run, victim, limits);
}

/**
 * The entry of a node event: the only entrance to three events: vacating the seat, B2's rejection, and activation with the fact of birth.
 *
 * Therefore, the reduction master document only needs to hand over the incident as it is, and there is no need to judge "whether this article should be seated" - there are three criteria for that article.
 * Each one has a reason to exist only after it spills.
 */
export function seatWorkflowNode(
  run: WorkflowRunState,
  seat: {
    eventType: string;
    ref: InstanceRef;
    actorRef: InstanceRef | null;
    /** Only `node-dispatched` with birth facts has: actor entries cast based on that facts. */
    actor: WorkflowRunActor | null;
    /** This event is the birth event of this instance (`node-queued`, or `node-settled` for cache hits). */
    born: boolean;
    advancesWaterMark: boolean;
  },
  limits: WorkflowRunEntryLimits = WORKFLOW_RUNS_LIMITS,
): WorkflowNodeSeating {
  const byBirth = admitsNewEntry(run, seat.born && seat.advancesWaterMark);
  if (!seat.advancesWaterMark) return { run, admitNew: byBirth, activated: false };
  // The replayed event neither vacates the seat nor takes the seat: the following two are both based on the premise of "lifting over the water level".
  if (seat.eventType === "node-dispatched" && seat.actor !== null && run.truncated === true) {
    return activateInstance(run, seat.ref, seat.actor, limits);
  }
  // B2: In the overflowed run, a **born** that does not recognize its owner should not even occupy a seat - it cannot draw a badge (pill button
  // run.actors filter), and the job sent later needs that seat. Both births count: `node-queued`, and
  // Reissued cached settlement of birth facts. Putting the latter in will cause **stuck**: the node named actor is not a free node, but the group is by
  // It was created by a listed actor, so it does not fall into any category of victims and can never be eliminated. Free nodes (world-read) are not included in this list.
  if (
    seat.born &&
    run.truncated === true &&
    seat.actorRef !== null &&
    !run.actors.some((actor) => sameInstance(actor, seat.actorRef!))
  ) {
    return { run, admitNew: false, activated: false };
  }
  // A cache hit that is resolved at birth is never cleared (it has not run through and has no progress to show); it is only cleared for live newcomers.
  if (seat.eventType !== "node-queued") return { run, admitNew: byBirth, activated: false };
  return {
    run: withRoomForNode(run, seat.ref, seat.actorRef, limits),
    admitNew: byBirth,
    activated: false,
  };
}

/**
 * When the node table is full, make room for a live newcomer: first eliminate a settled free node (world-read does not belong to anyone's group,
 * Eliminate it if it is missing only one line), if not, eliminate a completed group. It also returns to the original position when the position cannot be vacated.
 *
 * `owner` is the actor to which this new node belongs. **Its own group is never a victim**: A subagent that does ask three times in a row
 * When it hits the full table for the fourth time, its previous three groups appear to be "completed". Eliminating it is equivalent to removing the sub-agent that is currently being dispatched.
 * Removed from the actor table - the new node remains in the table, pointing to an actor that is not on the table, so it does not have a badge.
 * A group that has just received live action is not completed by definition.
 */
function withRoomForNode(
  run: WorkflowRunState,
  ref: InstanceRef,
  owner: InstanceRef | null,
  limits: WorkflowRunEntryLimits,
): WorkflowRunState {
  if (run.nodes.length < limits.maxNodes) return run;
  if (run.nodes.some((node) => sameInstance(node, ref))) return run;
  const loose = pickVictim(looseSettledNodes(run));
  if (loose !== undefined) return evictSingleNode(run, loose, limits);
  const victim = pickVictim(spareGroups(run, owner).filter((group) => group.finished));
  return victim === undefined ? run : evictGroup(run, victim, limits);
}

/**
 * **Seat immediately upon distribution. ** A `node-dispatched` with the birth fact (the engine resends this instance at the moment of dispatch
 * `node-queued` carries the same fact as its subagent's `actor-created`) and puts the out-of-table instance back into the node table,
 * Put it back into the actor table along with its subagents when needed.
 *
 * The order of vacating positions is "actor position first, node position later". Each step is judged separately: Eliminating a **group** for the actor position will continue
 * Leave at least one row of nodes empty, and eliminate a **zero node** actor. There is no empty row - so the second step is to take another look at the table length.
 * If there is no room for it, reject the entire line (the previous elimination step will be invalidated, and the original run will be returned), **not** just put the node in——
 * A node pointing to an actor outside the table is exactly what this rule is trying to eliminate.
 */
function activateInstance(
  run: WorkflowRunState,
  ref: InstanceRef,
  actor: WorkflowRunActor,
  limits: WorkflowRunEntryLimits,
): WorkflowNodeSeating {
  const nodeListed = run.nodes.some((node) => sameInstance(node, ref));
  const actorListed = run.actors.some((listed) => sameInstance(listed, actor));
  if (nodeListed && actorListed) return { run, admitNew: true, activated: false };
  let next = run;
  if (!actorListed && next.actors.length >= limits.maxActors) {
    const victim = pickGroupVictim(next, null, true);
    if (victim === undefined) return { run, admitNew: false, activated: false };
    next = evictGroup(next, victim, limits);
  }
  if (!nodeListed && next.nodes.length >= limits.maxNodes) {
    // Order: The oldest settled node under your own name > settled free node > other people’s group. Throw away your own history first,
    // It's because there's only one row missing when you lose it, and the actor is still on the table (the badge doesn't move) - a subagent before taking someone else's row
    // Hand over your own first. Without this, a sub-agent that performs ask k times in a row will be blocked by tasks that it has already completed.
    // Outside the table: They are neither a group that can be eliminated (their own group is not a victim), but they also occupy seats.
    const own = ownSettledNodes(next, actor)[0];
    if (own !== undefined) next = evictSingleNode(next, own, limits);
    else {
      const loose = pickVictim(looseSettledNodes(next));
      if (loose !== undefined) next = evictSingleNode(next, loose, limits);
      else {
        // The zero-node actor cannot help here (it is the actor slot, not the node slot), so it is not allowed to be a victim.
        const victim = pickGroupVictim(next, actor, false);
        if (victim === undefined) return { run, admitNew: false, activated: false };
        next = evictGroup(next, victim, limits);
      }
    }
  }
  if (!actorListed) {
    // The subagent returned to the table is subtracted from its cell (workflow-runs-unlisted.ts): it is no longer one outside the table.
    next = withUnlistedBuckets(
      { ...next, actors: [...next.actors, actor] },
      addToUnlistedBucket(next.unlistedByPhase, actor.phaseName, { actors: -1 }, limits.maxPhases),
    );
  }
  return { run: next, admitNew: true, activated: !nodeListed };
}

/**
 * A **rejected** `actor-created`: The run level has no actor counter, its only trace is its own tile.
 * This grid can then be added or subtracted - it says "the number of subagents that are not on the list at the moment", not a historical accumulation.
 */
export function absorbRefusedActor(
  run: WorkflowRunState,
  phaseName: string | undefined,
  limits: WorkflowRunEntryLimits = WORKFLOW_RUNS_LIMITS,
): WorkflowRunState {
  return withUnlistedBuckets(
    run,
    addToUnlistedBucket(run.unlistedByPhase, phaseName, { actors: 1 }, limits.maxPhases),
  );
}

/**
 * A **settled upon birth** node is excluded from the table (the `node-settled` hit by the cache is itself a birth event):
 * Record the cell of its birth stage, and remove the actor that does not have any listed nodes according to the orphan rules.
 *
 * actor When it was not on the watch originally**Only**Note the cell of the node: that subagent has already been `actors` Count on**itself**birth
 * stage, and the stage stamps of nodes may not be the same; what's more, a subagent with two cache hits will be recorded as "Ended" twice.
 * It is better not to remember the attribution that cannot be remembered - it is still an unlisted subagent, and the reader will count it as pending until it is relisted.
 * The two run-level counters are not added here - that is the job of `countUnlistedInstance`, and adding them in two places will double them.
 */
export function absorbRefusedSettledNode(
  run: WorkflowRunState,
  node: WorkflowRunNode,
  limits: WorkflowRunEntryLimits = WORKFLOW_RUNS_LIMITS,
): WorkflowRunState {
  let buckets = addToUnlistedBucket(
    run.unlistedByPhase,
    node.phaseName,
    { settled: 1 },
    limits.maxPhases,
  );
  const owner =
    node.actorSiteId === undefined || node.actorOrdinal === undefined
      ? null
      : { siteId: node.actorSiteId, ordinal: node.actorOrdinal };
  const index = owner === null ? -1 : run.actors.findIndex((actor) => sameInstance(actor, owner));
  const actor = index < 0 ? undefined : run.actors[index]!;
  const orphan = actor !== undefined && !ownsListedNode(run, actor);
  if (orphan) {
    // Orphaning is attributable and happens only once: the actor is on the table and its birth stage is the one it brought in.
    buckets = addToUnlistedBucket(
      buckets,
      actor.phaseName,
      { actors: 1, actorsSettled: 1, actorsFailed: isFailed(node) ? 1 : 0 },
      limits.maxPhases,
    );
  }
  return withUnlistedBuckets(
    orphan ? { ...run, actors: run.actors.filter((_, position) => position !== index) } : run,
    buckets,
  );
}

/**
 * Two tables from the new generation. **Restart the overflowed run from the empty table**: Heavy arm will send the entire script prefix again, but only the empty table can
 * Let each instance be either listed or counted exactly once in this life. Leaving a table with missing entries counts both ends - in the prefix
 * The eliminated instance was first listed as `nodesUnlisted`, and fell back into the list when it was reissued.
 *
 * Runs that have not overflowed are retained as they are (even the references are not changed): the history of ordinary resumes should not be erased.
 */
export function workflowRunTablesForNewLife(run: WorkflowRunState): {
  actors: WorkflowRunActor[];
  nodes: WorkflowRunNode[];
} {
  if (run.truncated !== true) return { actors: run.actors, nodes: run.nodes };
  return { actors: [], nodes: [] };
}

/**
 * Group victims of an activation: completed group > idle group > zero-node actor. The `owner` group is always excluded.
 *
 * `allowZeroNode` only has **actor bits** that branch is true: a zero node actor leaves and only leaves one actor bit.
 * If a row of nodes is not empty, using it to move to the top node will make the caller think that the space has been vacated, but the actual node is still unable to enter.
 */
function pickGroupVictim(
  run: WorkflowRunState,
  owner: InstanceRef | null,
  allowZeroNode: boolean,
): Group | undefined {
  const groups = spareGroups(run, owner);
  return (
    pickVictim(groups.filter((group) => group.finished)) ??
    // The free group is the last one in the list: the last one created under the FIFO is the last one to be dispatched, and its seat is the least urgent to use.
    groups.filter((group) => group.idle).at(-1) ??
    // In the same way, the zero-node actor is the last one, and it is the last one: it has no nodes, no scores, and no history in the table or inside.
    // The reader will see nothing lost by eliminating it, and it will come back with the facts the next time it is dispatched. Missing this gear, once
    // The wide fan-out after resume will be stuck - the empty table will be restarted and the prefix will re-create 2000 actors, and their
    // The first question has not come back (the settlement of hit cache in the old journal does not include actors), so there is a table full of actors with zero nodes.
    // No one could be eliminated, and every distribution since then was rejected.
    (allowZeroNode ? groups.filter((group) => group.zeroNode).at(-1) : undefined)
  );
}

function spareGroups(run: WorkflowRunState, owner: InstanceRef | null): Group[] {
  const groups = listedGroups(run);
  if (owner === null) return groups;
  return groups.filter((group) => !sameInstance(run.actors[group.index]!, owner));
}

/**
 * Sorting within the class: Those who have not failed go first (failure is the only settled fact that readers still want to find back), and then the one with the most candidates is chosen.
 * stage (the boundary is spent in crowded places), and finally the top one in the table is taken. Pure function, so cold replay eliminates the same collection.
 */
function pickVictim<T extends Candidate>(candidates: readonly T[]): T | undefined {
  if (candidates.length === 0) return undefined;
  const unfailed = candidates.filter((candidate) => !candidate.failed);
  const pool = unfailed.length > 0 ? unfailed : candidates;
  const crowd = new Map<string, number>();
  // The stage name cannot be an empty string (schema's min(1)), so using the empty string as the key for the "no stage" cell will not cause a crash.
  for (const candidate of pool) {
    const key = candidate.phaseName ?? "";
    crowd.set(key, (crowd.get(key) ?? 0) + 1);
  }
  let best = pool[0]!;
  let bestCrowd = crowd.get(best.phaseName ?? "") ?? 0;
  for (const candidate of pool) {
    const size = crowd.get(candidate.phaseName ?? "") ?? 0;
    // Substitutions are only made when the queue is more crowded, so the one at the front of the table is left at the same time.
    if (size > bestCrowd) {
      best = candidate;
      bestCrowd = size;
    }
  }
  return best;
}

/**
 * All **non-live** groups in the table, in order of actor table. The premise is that there is at least one listed node that is in a group - one that has not yet received the live one
 * actor is not a candidate for anyone (its `node-queued` may be on the way).
 *
 * Divided into two categories, according to what this sub-agent is doing at the moment: there are no nodes in the queue = its work is finished (finished);
 * There is a node in the queue = it is waiting for a slot (idle), and there are several settled asks under its name. This does not change this. Do one three times in a row
 * When ask's subagent runs for the first time and is still queued for the second time, it is the latter - click "All nodes are queued" to identify it, and it becomes
 * A group that neither lives nor can be eliminated by anyone, so a table full of such groups will block out the newcomers who are really running.
 * That's exactly the symptom that this set of rules aims to eliminate (each run in the generated engine-shaped event stream will therefore miss 2–4 running subagents).
 */
function listedGroups(run: WorkflowRunState): Group[] {
  const owned = new Map<
    string,
    { nodeIndexes: number[]; live: boolean; queued: boolean; failed: boolean }
  >();
  run.nodes.forEach((node, index) => {
    if (node.actorSiteId === undefined || node.actorOrdinal === undefined) return;
    const key = instanceKey({ siteId: node.actorSiteId, ordinal: node.actorOrdinal });
    const bucket = owned.get(key) ?? { nodeIndexes: [], live: false, queued: false, failed: false };
    bucket.nodeIndexes.push(index);
    if (node.phase === "queued") bucket.queued = true;
    else if (node.phase !== "settled") bucket.live = true;
    if (isFailed(node)) bucket.failed = true;
    owned.set(key, bucket);
  });
  const groups: Group[] = [];
  run.actors.forEach((actor, index) => {
    const bucket = owned.get(instanceKey(actor));
    if (bucket?.live === true) return;
    groups.push({
      index,
      phaseName: actor.phaseName,
      failed: bucket?.failed ?? false,
      nodeIndexes: bucket?.nodeIndexes ?? [],
      finished: bucket !== undefined && !bucket.queued,
      idle: bucket?.queued === true,
      // There is no listed node: only the actor bit of activation that takes it as a victim (see pickGroupVictim),
      // Both birth paths only recognize `finished`, so this will not change anything below the boundary.
      zeroNode: bucket === undefined,
    });
  });
  return groups;
}

/** Free nodes: Listed nodes without actors (world-read, or cache hits of old journals). Only settled ones are candidates. */
function looseSettledNodes(run: WorkflowRunState): Candidate[] {
  const candidates: Candidate[] = [];
  run.nodes.forEach((node, index) => {
    if (node.actorSiteId !== undefined || node.phase !== "settled") return;
    candidates.push({ index, phaseName: node.phaseName, failed: isFailed(node) });
  });
  return candidates;
}

/**
 * The nodes that have been settled under the new person's own name, in table order (frontmost = oldest ask).
 *
 * Don’t go {@link pickVictim}: The choice in this category is not “which one should go the most” but “which piece of history is the oldest”, and the oldest one
 * It happens to be the last thing readers come back for. The entire group is still not meant to be victims - it's the business, not the people, that's being lost here.
 */
function ownSettledNodes(run: WorkflowRunState, owner: InstanceRef): Candidate[] {
  const candidates: Candidate[] = [];
  run.nodes.forEach((node, index) => {
    if (node.actorSiteId !== owner.siteId || node.actorOrdinal !== owner.ordinal) return;
    if (node.phase !== "settled") return;
    candidates.push({ index, phaseName: node.phaseName, failed: isFailed(node) });
  });
  return candidates;
}

function ownsListedNode(run: WorkflowRunState, actor: WorkflowRunActor): boolean {
  return run.nodes.some(
    (node) => node.actorSiteId === actor.siteId && node.actorOrdinal === actor.ordinal,
  );
}

function instanceKey(ref: InstanceRef): string {
  return `${ref.siteId}\0${ref.ordinal}`;
}

/** The entire group leaves the scene: the actor and all its nodes disappear from the two tables in the same reduction, and the remaining entries are in order. */
function evictGroup(
  run: WorkflowRunState,
  group: Group,
  limits: WorkflowRunEntryLimits,
): WorkflowRunState {
  const actor = run.actors[group.index]!;
  const dropped = new Set(group.nodeIndexes);
  const evicted = group.nodeIndexes.map((index) => run.nodes[index]!);
  // The completed group left with "This subagent has ended"; the idle group just gave way, its work has not started yet, and it will continue to work in the future.
  // Returns to the activation table (activation) at the moment it is dispatched, so actorsSettled is not recorded.
  return {
    ...withUnlistedEvictions(
      run,
      evicted,
      {
        phaseName: actor.phaseName,
        actors: 1,
        ...(group.finished ? { actorsSettled: 1, actorsFailed: group.failed ? 1 : 0 } : {}),
      },
      limits,
    ),
    actors: run.actors.filter((_, index) => index !== group.index),
    nodes: run.nodes.filter((_, index) => !dropped.has(index)),
    truncated: true,
  };
}

/**
 * A single row of nodes leaves the field: a settled free node, or the oldest settled node in the newcomer's name.
 *
 * The two places use the same accounting line, because they have no impact on **people**'s accounts: no actors leave, so there are only three transactions at the node
 * (Two counters at run level + `settled` of the cell in the birth stage of this node).
 */
function evictSingleNode(
  run: WorkflowRunState,
  candidate: Candidate,
  limits: WorkflowRunEntryLimits,
): WorkflowRunState {
  const node = run.nodes[candidate.index]!;
  return {
    ...withUnlistedEvictions(run, [node], undefined, limits),
    nodes: run.nodes.filter((_, index) => index !== candidate.index),
    truncated: true,
  };
}

/**
 * Eliminated entries are recorded in two counters at the run level and in the cells of their respective birth stages.
 *
 * `nodesUnlisted` adds **all** nodes that have been eliminated, `nodesUnlistedSettled` only adds **settled** ones among them:
 * When an idle group leaves, it takes with it the nodes that are still queued up. They have not yet been settled, and counting them will make the completion degree falsely high.
 */
function withUnlistedEvictions(
  run: WorkflowRunState,
  nodes: readonly WorkflowRunNode[],
  agent: EvictedAgent | undefined,
  limits: WorkflowRunEntryLimits,
): WorkflowRunState {
  let buckets = run.unlistedByPhase;
  if (agent !== undefined) {
    const { phaseName, ...delta } = agent;
    buckets = addToUnlistedBucket(buckets, phaseName, delta, limits.maxPhases);
  }
  let settledCount = 0;
  for (const node of nodes) {
    if (node.phase !== "settled") continue;
    settledCount += 1;
    buckets = addToUnlistedBucket(buckets, node.phaseName, { settled: 1 }, limits.maxPhases);
  }
  const settledTotal = (run.usage.nodesUnlistedSettled ?? 0) + settledCount;
  return withUnlistedBuckets(
    {
      ...run,
      usage: {
        ...run.usage,
        nodesUnlisted: (run.usage.nodesUnlisted ?? 0) + nodes.length,
        // At zero time the entire key is absent (same as workflow-runs-caps.ts).
        ...(settledTotal > 0 ? { nodesUnlistedSettled: settledTotal } : {}),
      },
    },
    buckets,
  );
}
