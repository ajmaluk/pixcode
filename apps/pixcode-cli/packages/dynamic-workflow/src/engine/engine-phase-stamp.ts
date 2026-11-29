/**
 * Two stamping functions for birth stage coordinates (docs/dynamic-workflow/presentation.md postscript 2026-09-09).
 *
 * Reason for splitting: engine.ts reaches the upper limit of oxlint max-lines (400 lines). These two were chosen over others because they
 * Highly homogeneous - only instances of the same `instancePhases` table (instance `siteId@ordinal` → its **birth** phase name)
 * There are two readers, one stamps the event and the other `ProviderStop` details the completion stage, and both are pure functions: the table is determined by the caller (engine)
 * Owned and written at the casting point, read only here. The public side is still only used by engine.ts.
 */

import type { RunEvent } from "./types.js";
import { refToString, WorkflowError } from "./types.js";

/** Instance key (`siteId@ordinal`) → the stage name at which it was born. Read-only view of the engine's `instancePhases`. */
export type InstancePhases = ReadonlyMap<string, string>;

/**
 * Add the birth stage to **birth event**: `actor-created` of actor, look up table by actor, `node-queued` of node
 * Look up the table by instance and hit the cached `node-settled { cached: true }`. Also press instance - the hit node
 * Without queued, that settle is its birth event. The rest of the events are returned as is: the remaining emission points of the scheduler are zero-changed,
 * The reducer carries forward using the `actorSiteId` precedent.
 *
 * The only exception is ask's `node-dispatched`, which repeats its own birth fact (the event of the same name in types.ts), so
 * Fill in the two phase names together here: `phaseName` according to instance, `actorPhaseName` according to its actor, check both times
 * The same birth table, so literally identical to this instance's `node-queued` and this actor's `actor-created`. with `actor`
 * Just a bonus - world-read is dispatched without sub-agents and remains naked.
 *
 * It is not the current phase when this event was emitted: node-queued may be delayed by the hold rule until the next token,
 * The birth time is in the previous stage; dispatch may be stuck behind the concurrency upper bound until the script has passed several marks.
 */
export function stampBirthPhase(event: RunEvent, instancePhases: InstancePhases): RunEvent {
  if (event.type === "actor-created") {
    const phaseName = instancePhases.get(refToString(event.actor));
    return phaseName === undefined ? event : { ...event, phaseName };
  }
  if (event.type === "node-queued") {
    const phaseName = instancePhases.get(refToString(event.instance));
    return phaseName === undefined ? event : { ...event, phaseName };
  }
  if (event.type === "node-dispatched" && event.actor !== undefined) {
    const phaseName = instancePhases.get(refToString(event.instance));
    const actorPhaseName = instancePhases.get(refToString(event.actor));
    if (phaseName === undefined && actorPhaseName === undefined) return event;
    return {
      ...event,
      ...(phaseName === undefined ? {} : { phaseName }),
      ...(actorPhaseName === undefined ? {} : { actorPhaseName }),
    };
  }
  if (event.type === "node-settled" && event.cached === true) {
    const phaseName = instancePhases.get(refToString(event.instance));
    return phaseName === undefined ? event : { ...event, phaseName };
  }
  // The arrival of blank space is also a birth (docs/execution-engine.md "Holes"): the serial number and the node are cast in the same family, and the birth
  // Stages are the same table - no rows, events are its only coordinates.
  if (event.type === "hole-reached") {
    const phaseName = instancePhases.get(refToString(event.instance));
    return phaseName === undefined ? event : { ...event, phaseName };
  }
  return event;
}

/**
 * Add `ProviderStop` to the **birth stage** of the subagent that triggers the stop (docs/execution-engine.md
 * `phase=` of "notification copy"): The driver only knows the actor ref, and the phase is only known by the engine (the same as `phaseName` on the event stream
 * of the same table). There is no providerStop, no subagent, phased, or the ref was born in any `phase()`
 * Marked before → Return as is.
 */
export function enrichProviderStopPhase(
  error: WorkflowError,
  instancePhases: InstancePhases,
): WorkflowError {
  const details = error.providerStop;
  if (details === undefined || details.subagent === undefined || details.phase !== undefined) {
    return error;
  }
  const phase = instancePhases.get(details.subagent);
  if (phase === undefined) return error;
  return new WorkflowError(error.code, error.message, {
    providerStop: { ...details, phase },
    cause: (error as { cause?: unknown }).cause,
  });
}
