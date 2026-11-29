import { IMPLICIT_PHASE_ID, UNPHASED_PHASE_ID } from "./types.js";
import type { LaneNameFormatter } from "./lane-name.js";

/**
 * The only strategic point of the stage display name is isomorphic to lane-name.ts (there is only one set of rules for the same thing):
 * Author's original words > Localization gives the bottom line.
 *
 * The secret must happen during rendering: the projection is a pure function that is memo-encrypted and has nothing to do with language. The copy is baked in and the user cuts it off midway.
 * The string of words in language has expired. `unphased` is the only phase that doesn't get `name` - it's not a word written by the author, it's
 * "The steps before the first token", so its name is always localized.
 */

/** Make all the input required for a stage display name - no identifying information other than the id. */
export interface PhaseNaming {
  id: string;
  /** The name given by `phase("preflight")` in the script; `unphased` does not. */
  name?: string;
}

export function phaseDisplayName(phase: PhaseNaming, formatMessage: LaneNameFormatter): string {
  if (phase.name !== undefined) return phase.name;
  if (phase.id === UNPHASED_PHASE_ID) {
    return formatMessage({ id: "chat.toolCall.workflow.graph.phase.unphased" });
  }
  // Implicitly unique module for untagged scripts (participant-model.ts): the entire script is a stage.
  if (phase.id === IMPLICIT_PHASE_ID) {
    return formatMessage({ id: "chat.toolCall.workflow.graph.phase.workflow" });
  }
  // Can't get here: stages other than `unphased` have the author's original words. When the time id (identity) really appears instead of "ungrouped"——
  // Calling a stage with a name a covert stage is a lie, revealing the ID is at least traceable.
  return phase.id;
}

/**
 * The stage name of display is cut off by `boundGraphText` so many characters (contracts
 * `CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS`), the runtime name (entry record, instance birth stamp) is complete
 * Name (the reducer itself cuts to the same upper bound).
 */
export const DISPLAY_PHASE_NAME_BOUND = 128;

/**
 * The only association rule for display stage name ↔ runtime stage name is an exact match,
 * Only when the display name ** hits the upper bound **, the prefix will be used - the prefix will only be opened when the truncation actually occurs, otherwise the "plan" will
 * Misunderstood "planned repair". It is shared by the entry record of the timeline, `currentPhase` and instance binding.
 *
 * Absent on either side → false: The association requires two names, and "unnamed" is not a matching name. Unnamed display stage
 * (`unphased` / implicit `workflow`) Pairing with unpoked instances is another rule, handled explicitly by `phasesOf`.
 */
export function phaseNameMatches(
  displayName: string | undefined,
  runtimeName: string | undefined,
): boolean {
  if (displayName === undefined || runtimeName === undefined) return false;
  if (displayName === runtimeName) return true;
  return displayName.length >= DISPLAY_PHASE_NAME_BOUND && runtimeName.startsWith(displayName);
}
