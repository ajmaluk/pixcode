import { laneClassOf, MAIN_LANE_ID, type LaneClass, type WorkflowLaneData } from "./types.js";
import { formatNamePattern, type NamePattern } from "./name-pattern.js";

/**
 * A unique strategy point for lane display names.
 *
 * The site id (`actor#3`) is the **identity**: the key of the journal, the anchor in the hover title, and the starting point when troubleshooting problems.
 * The display name is **Performance**. When the two are mixed together, a line called "actor #3" will appear on the interface - that is the key
 * Used as a name. There are only two sources of names: the name written in the script (displayed as it is, localizing it means changing the author's words),
 * And analyze the localization details when the name cannot be obtained.
 *
 * Why the bottom line must happen during rendering: projection (flow-elements.ts) is a pure function memo-encrypted and has nothing to do with language;
 * Bake the localized copy into the projection, and when the user switches language midway, the string of text becomes expired text (two lanes of workspace/unresolved
 * Always localize when rendering, exactly for this reason). Therefore, the projection only moves the data, and the copywriting is formed here.
 */

/**
 * All input required to determine the display name of a lane - excluding the id: the id is the identity and never participates in the naming.
 * Both `LaneHead` and the candidate lane reference (`LaneRef`) satisfy this shape, so the two call points share a policy.
 */
export interface LaneNaming {
  laneClass: LaneClass;
  /** The name given by `agent("planner")` in the script; absent when analysis cannot get the literal value. */
  name?: string;
  /**
   * The name is interpolated (`` agent(`researcher${i + 1}`) ``), the literals at both ends of the template. ranked `name`
   * Afterwards, before the anonymous revelation: it tells one more true story than the "unnamed agent", and it is not the exact word written by the author.
   */
  namePattern?: NamePattern;
  /** 1-based serial number when there are multiple anonymous agent lanes coexisting in the same picture; when there is only one lane, it is absent. */
  anonymousIndex?: number;
}

/**
 * The minimal shape of `IntlInstance["formatMessage"]`. The helper only needs this function and does not touch React.
 * So you can use the fake formatter to single-test the strategy itself.
 */
export type LaneNameFormatter = (
  descriptor: { id: string },
  values?: Record<string, string | number>,
) => string;

/** Synthetic lanes are not identified by name: they are "what runs here" and the copy is fixed. */
const NAME_ID_BY_CLASS: Partial<Record<LaneClass, string>> = {
  unresolved: "chat.toolCall.workflow.graph.lane.unresolved",
  workspace: "chat.toolCall.workflow.graph.lane.script",
};

export function laneDisplayName(lane: LaneNaming, formatMessage: LaneNameFormatter): string {
  const classNameId = NAME_ID_BY_CLASS[lane.laneClass];
  if (classNameId !== undefined) return formatMessage({ id: classNameId });
  // The author's original words appear as they are: localizing it means changing the author's words.
  if (lane.name !== undefined) return lane.name;
  // The name is interpolated: the shape is still the author's words, so it is also not localized, just an ellipsis is added.
  const patterned = formatNamePattern(lane.namePattern);
  if (patterned !== undefined) return patterned;
  // Numbers only appear when distinction is needed: there is only one anonymous lane in the picture, and the 1 in "Unnamed Agent 1" says nothing.
  return lane.anonymousIndex === undefined
    ? formatMessage({ id: "chat.toolCall.workflow.graph.lane.anonymous" })
    : formatMessage(
        { id: "chat.toolCall.workflow.graph.lane.anonymousIndexed" },
        { index: lane.anonymousIndex },
      );
}

/**
 * A reference to a lane: the identity (`id`) plus all the stuff needed to make the display name. **Never a assembled display string**——
 * The anonymous cover copy is only formed by `laneDisplayName` when rendering, see the file header section.
 */
export interface LaneRef extends LaneNaming {
  id: string;
}

/**
 * 1-based serial number, issued to the "unnamed agent lane" in lane order, and only issued when there are more than two:
 * When there is only one anonymous lane in the picture, the 1 in "Unnamed Agent 1" does not distinguish the object, but is just noise.
 *
 * **A lane with a pattern is considered "named"** and is not included in this count: it has "Researcher..." written on it and an anonymous serial number.
 * It will only cause the serial number to not match the number of anonymous lanes visible on the screen. Two patterns will collide when they happen to be the same - that and two
 * Lane collision names that are both literally called `"worker"` are the same thing, and no new disambiguation is needed here.
 *
 * Counting is language-agnostic, so it belongs in this layer (and can be measured individually); the copy itself takes shape when rendered.
 */
function anonymousLaneIndexes(lanes: readonly WorkflowLaneData[]): Map<string, number> {
  const anonymous = lanes.filter(
    (lane) =>
      lane.name === undefined &&
      formatNamePattern(lane.namePattern) === undefined &&
      laneClassOf(lane.id) === "agent" &&
      // The master agent's lane is never drawn: if it were included, the only truly anonymous lane would have a "1" for nothing.
      lane.id !== MAIN_LANE_ID,
  );
  if (anonymous.length < 2) return new Map();
  return new Map(anonymous.map((lane, index) => [lane.id, index + 1]));
}

/**
 * lane id → named material (not display string).
 *
 * Three consumers share this one: the roster of graphs, the candidate lanes of step cards, and the instance selector of transcript drill-down.
 * **Must have the same source**——The anonymous number is "which anonymous lane is in the picture". If calculated once, there will always be one day when they are not equal. The performance is in the selector.
 * "Unnamed agent 2" faces "unnamed agent 1" in the picture.
 *
 * It lives here instead of the projection layer (flow-elements.ts), for consumers who don't draw pictures (drill-down analysis is a pure function)
 * No need to drag React Flow into dependencies for a named asset. Lane ids not shown in the picture are determined by the caller.
 * `{id, laneClass}`: Future changes such as site specializations should not break the drill down.
 */
export function laneRefsById(lanes: readonly WorkflowLaneData[]): Map<string, LaneRef> {
  const anonymousIndexes = anonymousLaneIndexes(lanes);
  return new Map(
    lanes.map((lane) => {
      const anonymousIndex = anonymousIndexes.get(lane.id);
      return [
        lane.id,
        {
          id: lane.id,
          laneClass: laneClassOf(lane.id),
          ...(lane.name === undefined ? {} : { name: lane.name }),
          ...(lane.namePattern === undefined ? {} : { namePattern: lane.namePattern }),
          ...(anonymousIndex === undefined ? {} : { anonymousIndex }),
        },
      ];
    }),
  );
}
