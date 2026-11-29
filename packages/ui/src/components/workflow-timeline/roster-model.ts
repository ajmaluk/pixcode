import type { StepRunStatus } from "@/components/workflow-graph/types.js";
import type { TimelinePill, TimelineStation } from "./timeline-model.js";

/**
 * Stage roster: Participants at one stop have passed the threshold, and pills are listed
 * Replace it with "a few pinned pills + the rest". Here we only make pure divisions - who is pinned, who is the rest, how many people are in each state - cards, tail summary,
 * Confirm that the same rule applies to windows and side panels (invariant 1). Card folded "the rest" into a line "n more" (note "five pills and a door",
 * `rosterMore`); the side panel uses the same row as a door, and behind the door is a list grouped by status (note "a door and a roll of lists", `rosterRoll`).
 *
 * There is no pill for unlisted subagents in the world (`station.unlisted`), but the threshold, total, count and "n more" must be counted
 * They: The number of a station does not shrink as its descendants leave the table, only the number of guilds decreases.
 */

/** Participants ≤ this many pills are still in the pill column (six = 222 px, already higher than the roster). */
export const ROSTER_THRESHOLD = 6;
/** Number of pills pinned on the card: five + "n more" row = height of six pills. */
export const ROSTER_PINS_CARD = 5;
/** The number of pills nailed to the side panel (fill up the column, add a few more names if there is room). */
export const ROSTER_PINS_PANE = 5;
/** The number of faces superimposed on the line "n more". */
export const ROSTER_DECK = 3;

export type RosterCounts = Record<StepRunStatus, number>;

/**
 * Those outside the table (`station.unlisted`): subagents whose reduction cannot be listed on the bounds, have no pills, no faces, and no rows.
 * Rosters only count them - a station's numbers cannot shrink as its sub-agents leave the roster. `settled` is the one that is known to be completed.
 * `failed ⊆ settled`; the remaining `actors − settled` still have to run.
 */
export interface RosterUnlisted {
  actors: number;
  settled: number;
  failed: number;
}

const NO_UNLISTED: RosterUnlisted = { actors: 0, failed: 0, settled: 0 };

export interface StationRoster {
  /** Pinned pills: asking → running → failed → fill in the order of participants, the slot is never empty. */
  pinned: TimelinePill[];
  /** Remaining participants (not pinned): in order of participants. The off-the-charts aren't here - they don't have pills. */
  rest: TimelinePill[];
  /** All participants (both pinned and off-table) are counted by status; static pills are counted as pending. */
  counts: RosterCounts;
  /** Those outside the table; zero when there is no missing item. */
  unlisted: RosterUnlisted;
  total: number;
}

/** Static (no run) is the same as pending pixel by pixel, and the counts are also classified into the same category. */
export function pillStatusOf(pill: Pick<TimelinePill, "status">): StepRunStatus {
  return pill.status ?? "pending";
}

/** Instance key (`siteId@ordinal`): Press it to link the question to the questioner; there is no synthetic lane. */
export function pillInstanceKey(pill: Pick<TimelinePill, "instance">): string | undefined {
  return pill.instance === undefined
    ? undefined
    : `${pill.instance.siteId}@${pill.instance.ordinal}`;
}

export function rosterCounts(pills: readonly TimelinePill[]): RosterCounts {
  const counts: RosterCounts = { done: 0, failed: 0, pending: 0, running: 0 };
  for (const pill of pills) counts[pillStatusOf(pill)] += 1;
  return counts;
}

/**
 * Add those outside the list into a count: only the `settled` part has an ending (failed goes into failed, the rest done), the rest
 * It's not finished yet, enter pending. Sub-agents that are rejected at birth or eliminated from the queue are also in `actors` - mark them as done
 * This is the only lie that cannot be told in the world. The count line and the count of the entire site share this line, and the two places are always consistent.
 */
function addUnlisted(counts: RosterCounts, unlisted: RosterUnlisted): RosterCounts {
  counts.done += unlisted.settled - unlisted.failed;
  counts.failed += unlisted.failed;
  counts.pending += Math.max(0, unlisted.actors - unlisted.settled);
  return counts;
}

/** Attention order: The most important thing is that the stack of faces "n more" appears first; the groups of the list are also arranged according to it. */
export const ATTENTION_ORDER: readonly StepRunStatus[] = ["failed", "running", "pending", "done"];
const ATTENTION_RANK: Record<StepRunStatus, number> = {
  failed: 0,
  running: 1,
  pending: 2,
  done: 3,
};

/** Stable attention ordering: maintain the order of participants in the same file. */
function byAttention(pills: readonly TimelinePill[]): TimelinePill[] {
  return pills
    .map((pill, index) => ({ index, pill }))
    .sort(
      (left, right) =>
        ATTENTION_RANK[pillStatusOf(left.pill)] - ATTENTION_RANK[pillStatusOf(right.pill)] ||
        left.index - right.index,
    )
    .map((entry) => entry.pill);
}

/**
 * Pin order asking → running → failed → Participant order: There is no upper limit for the running one, and any number of running pins will be fully pinned. Keep in barrel
 * Participants are in order, so a running peg only gives up when it stops - the pegs are only changed one at a time, not the whole column. Finished
 * run has neither asking nor running pills. This sequence itself degenerates into a failed → participant sequence without additional survival input.
 */
export function stationRoster(
  pills: readonly TimelinePill[],
  options: { pins: number; unlisted?: RosterUnlisted },
): StationRoster | undefined {
  const unlisted = options.unlisted ?? NO_UNLISTED;
  // The threshold is judged according to **in-table + out-of-table**: there are only four pills left, 300 eliminated stations behind, and it is still a roster - otherwise that line
  // Once they disappeared, the three hundred subagents ceased to exist on the screen.
  const total = pills.length + unlisted.actors;
  if (total <= ROSTER_THRESHOLD) return undefined;
  const counts = addUnlisted(rosterCounts(pills), unlisted);

  const pinned: TimelinePill[] = [];
  const pin = (pill: TimelinePill) => {
    if (pinned.length < options.pins && !pinned.includes(pill)) pinned.push(pill);
  };
  for (const pill of pills) if (pill.asking === true) pin(pill);
  for (const pill of pills) if (pillStatusOf(pill) === "running") pin(pill);
  for (const pill of pills) if (pillStatusOf(pill) === "failed") pin(pill);
  for (const pill of pills) pin(pill);

  const rest = pills.filter((pill) => !pinned.includes(pill));
  return { counts, pinned, rest, total, unlisted };
}

/**
 * One station's roster: The grid outside the table is taken from the station (`station.unlisted`), so the card and side panel read the same value.
 * No one has to translate `run.unlistedByPhase` themselves.
 */
export function stationRosterOf(
  station: Pick<TimelineStation, "pills" | "unlisted">,
  pins: number,
): StationRoster | undefined {
  return stationRoster(station.pills, {
    pins,
    // The `nodesSettled` in the standing cell refers to nodes, and the roster counts people: it only enters fraction, not here.
    ...(station.unlisted === undefined
      ? {}
      : {
          unlisted: {
            actors: station.unlisted.actors,
            failed: station.unlisted.failed,
            settled: station.unlisted.settled,
          },
        }),
  });
}

/** Count row for the row with the door closed: everything behind the door - the rest inside the table, plus those outside the table without the pills. */
export function rosterRestCounts(roster: StationRoster): RosterCounts {
  return addUnlisted(rosterCounts(roster.rest), roster.unlisted);
}

/** The content of the line "n more" on the card (note "five pills and a door"). */
export interface RosterMore {
  /** Number of participants who are not pinned (even those outside the table count - they are also after this line). */
  count: number;
  /** Stacked faces: the first few in order of attention among the others (failed → running → pending → done). Outside the surface, there is no face. */
  deck: TimelinePill[];
  /** The number of failed hidden behind this line (pinned ones are not counted, failed ones outside the table are counted) - the only status that this line on the card will say. */
  failed: number;
}

export function rosterMore(roster: StationRoster, deck: number = ROSTER_DECK): RosterMore {
  const pinnedFailed = roster.pinned.filter((pill) => pillStatusOf(pill) === "failed").length;
  return {
    count: roster.rest.length + roster.unlisted.actors,
    deck: byAttention(roster.rest).slice(0, deck),
    // `counts.failed` already includes the ones that failed outside the table, minus the pinned ones, that is, "there are still a few hidden behind this line."
    failed: roster.counts.failed - pinnedFailed,
  };
}

/** A group in the side panel list: the remaining participants in the same state, participant order. */
export interface RollGroup {
  status: StepRunStatus;
  pills: TimelinePill[];
}

/** List behind the door: The rest are grouped by status, the group order is the attention order, and the empty group is absent. */
export function rosterRoll(roster: StationRoster): RollGroup[] {
  return ATTENTION_ORDER.map((status) => ({
    pills: roster.rest.filter((pill) => pillStatusOf(pill) === status),
    status,
  })).filter((group) => group.pills.length > 0);
}
