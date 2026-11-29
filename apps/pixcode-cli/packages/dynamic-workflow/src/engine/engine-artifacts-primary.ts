/**
 * Reason for repair: engine-artifacts.ts reaches the oxlint max-lines limit (400 lines). What was dismantled was a complete
 * Concept - **deliverable flag** (`primary`): full run with at most one id (docs/dynamic-workflow/authoring.md
 * "Ids, tags and versions"), the admission of content members and preset members requires the same set of criteria, so it is inherently
 * It should have its own module, rather than being scattered in the release path.
 *
 * All three functions are **pure**: read-only `state.artifacts` (derived from the journal line, naturally consistent after resume),
 * No falling into the library and no events being sent - the caller decides whether to reject or failRun after getting the criteria.
 */

import type { EngineState } from "./engine-state.js";
import type { InstanceRef } from "./types.js";
import { refToString } from "./types.js";

/** The current primary id of this run (at most one); if not, it is undefined. Derived from `state.artifacts`, naturally consistent after resume. */
export function primaryArtifactId(state: EngineState): string | undefined {
  for (const [id, idState] of state.artifacts) if (idState.primary) return id;
  return undefined;
}

/** `id` wants to be primary and **other** id is already ⇒ return that id; otherwise undefined (does not want to be / is itself). */
export function primaryConflict(
  state: EngineState,
  id: string,
  primary: boolean,
): string | undefined {
  if (!primary) return undefined;
  const holder = primaryArtifactId(state);
  return holder === undefined || holder === id ? undefined : holder;
}

export function primaryConflictMessage(
  id: string,
  holder: string,
  fix: string,
  instance: InstanceRef | undefined,
): string {
  const where = instance === undefined ? "" : ` (at ${refToString(instance)})`;
  return (
    `Cannot mark "${id}" as primary${where}: "${holder}" is already this run's primary artifact. ` +
    `A run has one deliverable; ${fix}, or publish it as a new version of "${holder}".`
  );
}
