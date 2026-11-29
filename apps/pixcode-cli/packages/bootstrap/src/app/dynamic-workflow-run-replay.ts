// ============================================================
// Cold replay of Dynamic Workflow Run: journal → the same progress load as live
// ============================================================
// `workflowRuns` projection has only one source of memory.
// It is empty after restarting; and dwf_event contains every event sent by the engine - the same bounded serialization that is fed to the projection during live.
// This module recasts them into DynamicWorkflowRunProgressPayload in journal order. Cold materialization treats this batch of payloads as
// Memory events are fed to the same reducer, so the projections before and after restarts are consistent byte by byte.
//
// Separate into modules rather than stuffed into observation.ts: the casting chain (toProgressPayload) is in launch.ts, and launch.ts
// Already import observation.ts (predicate), the reverse import is the ring.

import type { DwfRunSessionListItem } from "@pixcode/adapters/storage";
import type { DynamicWorkflowRunProgressPayload } from "@pixcode/contracts";
import type {
  JournalStorePort,
  ListEventsOptions,
  RunEvent,
  StoredEvent,
} from "@pixcode/dynamic-workflow";
import { WORKFLOW_RUNS_LIMITS } from "@pixcode/shared/pixcode-protocol-v4";
import { coldCompiledHoles } from "./dynamic-workflow-run-holes.js";
import { toProgressPayload } from "./dynamic-workflow-run-launch.js";
import { TERMINAL_RUN_STATUSES } from "./dynamic-workflow-run-observation.js";

/**
 * All progress loads of a run, in ascending order of journal sequence.
 *
 * **Settlement is based on the line**: When the line is in the final state (completed/errored/stopped), the last line played back `run-settled`
 * Always cast by line - the `run-settled` stored at the end (if any) is replaced by it, and the `run-settled` (if any) at the end is not overwritten (process death, orphan convergence only overwrites
 * OK, we deliberately don't synthesize events - the journal's contract is "what the engine has sent") and just add it. Same casting chain, same resumable
 * Predicate (internal toProgressPayload); the `run-settled` branch of the reducer has been fully normalized, and there is no need for the second one here
 * Normalizer. The cast payload only exists in the return value of this playback and is never written to dwf_event.
 *
 * Final state vocabulary reconstruction (completed / errored / stopped) is only available in
 * Mapping has been done in the codec of the line, and the payload of dwf_event is the original JSON - the `run-settled` written before has the old word
 * `cancelled` / `failed`. When the original implementation sees that there is already `run-settled` at the end, it will no longer synthesize it and feed the old words to the reducer as they are.
 * The reducer doesn't recognize the word, so run is left running: the card is lit, Cancel can be clicked, and there is nothing to cancel in the backend. row is status
 * The only authority of (codec has translated the old lines into new words), so the settlement is always derived from the lines; no matter how the vocabulary of events changes, cold playback will not
 * Will lie about old events again. The two paths to the new vocabulary's run give byte-for-byte identical payloads (the engine's `run-settled` happens to only take
 * Those four fields on the line), the contract between live and cold playback remains unchanged.
 *
 * `defaultConcurrency` is **required** rather than optional: it is a host-derived field on the `run-started` payload (the online key name is still
 * `concurrencyCeiling`), the live side is always present (calculated at the moment of launch). If it is omitted here, the first load ratio of cold playback will be
 * live has one less key - and "both sides are equal byte by byte" is the only contract of this module. The caller gives the same
 * `resolveWorkflowDefaultConcurrency`.
 */
export function replayRunProgress(
  row: DwfRunSessionListItem,
  journal: Pick<JournalStorePort, "listEvents">,
  defaultConcurrency: number,
): DynamicWorkflowRunProgressPayload[] {
  return replayRunProgressFromEvents(
    row,
    journal.listEvents(row.runId, COLD_REPLAY_EVENT_READ),
    defaultConcurrency,
  );
}

/**
 * Cold playback (with GetWorkflowRun) read event shape: all events, but the report event after item 64 of this run does not
 * `item` (docs/dynamic-workflow/presentation.md "Cold replay", docs/execution-engine.md
 * "Reading the journal").
 *
 * Why is the reduction result the same as reading the entire amount byte by byte: the reducer upserts report entries by instance and rejects new instances after 64 entries are reached.
 * `run-started` does not clear the table, and each report instance only sends an event once (replay hits are silently skipped) - so the first 64 items
 * report events are exactly those for which the reducer will generate a preview; each subsequent one is a read-only instance (set to `truncated`)
 * with tags (number of kanban entries). Reason for repair: Before reading the full volume here, a run that reported 65,536 items had to be read when the session was opened.
 * About 2 GiB of items are decoded into memory, and none of them are displayed.
 */
export const COLD_REPLAY_EVENT_READ: ListEventsOptions = {
  types: "all",
  reportItems: { limit: WORKFLOW_RUNS_LIMITS.maxReports },
};

/**
 * The same casting chain, but the event is passed in by the caller **has been read**.
 *
 * There is only one reason for existence: `getRunDetail` is to reduce the run state and calculate the situation according to the event time in the same call.
 * section. Let each side `listEvents` once,
 * That's paying twice for the same data - and this reading is the most expensive section on a long run.
 *
 * What is passed in must be **all events of the run, in ascending sequence** (i.e. `listEvents(runId, COLD_REPLAY_EVENT_READ)`
 * return), the replacement logic of tail settlement relies on "the last item is the last item".
 */
export function replayRunProgressFromEvents(
  row: DwfRunSessionListItem,
  stored: readonly StoredEvent[],
  defaultConcurrency: number,
): DynamicWorkflowRunProgressPayload[] {
  const toolCallId = row.toolCallId === undefined ? {} : { toolCallId: row.toolCallId };
  // Blank type (derived field of `hole-reached`): live reads the compiled product on the registry entry. There is no entry here, only
  // Rebuild the site table for the (valid) scripts in the row - only do this compilation if there are actually empty spaces in the batch of events, most of them
  // run is left blank, so the cold playback is literally the same as before. If the script is missing in the row (the old row), it will not be filled in.
  const holeTypeOf = coldHoleTypeOf(row.scriptText, stored);
  // Launch anchor point: The same casting chain as live, and the derived fields must also be consistent——
  // It is a contract (test pinning) of this module that cold replay payloads are byte-for-byte equal to live payloads. The anchor point is in this batch of events (the first
  // run-launched), there is no need to check the journal again; the run before upgrade does not have it, and the field is absent.
  const launched = stored.find((entry) => entry.event.type === "run-launched")?.event;
  const launchInputId =
    launched?.type === "run-launched" ? { launchInputId: launched.inputId } : {};
  // The lineage pointer has the same origin as live (the launch side reads from the input parameter or journal line, here it is directly the line).
  const resumedFrom = row.resumedFrom === undefined ? {} : { resumedFrom: row.resumedFrom };
  // Subagent model has the same origin as the anchor: the same `run-launched` event (zero SQL, no column on dwf_run).
  // The live side reads back the same specification string from the launch input parameters or the same event, so the loads on both sides are still equal byte by byte. Be present only after setting it up.
  const subagentModel =
    launched?.type === "run-launched" && launched.subagentModel !== undefined
      ? { subagentModel: launched.subagentModel }
      : {};
  // Model binding table named by the script: the same event, the same argument (the derived `model` of actor-created is mapped according to it), loads on both sides
  // So still equal byte by byte.
  const modelBindings =
    launched?.type === "run-launched" && launched.modelBindings !== undefined
      ? { modelBindings: launched.modelBindings }
      : {};
  const terminal = TERMINAL_RUN_STATUSES.has(row.status);
  const last = stored.at(-1);
  // Only replace the **tail** settlement: the `run-settled` of the previous life is still lying in the middle of the run after resume. That is real history.
  // The following `run-started` will turn it back to running (the existing semantics of reducer), leaving it unchanged.
  const trailingSettle = terminal && last?.event.type === "run-settled" ? last : undefined;
  const replayable = trailingSettle === undefined ? stored : stored.slice(0, -1);
  const payloads = replayable.map((entry) =>
    toProgressPayload({
      event: entry.event,
      runId: row.runId,
      sequence: entry.sequence,
      ...toolCallId,
      ...launchInputId,
      ...resumedFrom,
      ...subagentModel,
      ...modelBindings,
      concurrencyCeiling: defaultConcurrency,
      ...(holeTypeOf === undefined ? {} : { holeTypeOf }),
      ...(entry.event.type === "hole-reached" && entry.timeCreated !== undefined
        ? { reachedAt: entry.timeCreated }
        : {}),
    }),
  );
  if (!terminal) return payloads;
  const settled: RunEvent = {
    type: "run-settled",
    status: row.status,
    // The stopped line must have a reason (when the old line is decoded and the warehouse has changed to user), the other states do not.
    ...(row.status === "stopped" ? { stopReason: row.stopReason ?? "user" } : {}),
    ...(row.status === "stopped" && row.supersededBy !== undefined
      ? { supersededBy: row.supersededBy }
      : {}),
    ...(row.failure === undefined ? {} : { error: row.failure }),
  };
  payloads.push({
    ...toProgressPayload({
      event: settled,
      runId: row.runId,
      // The composite settlement cannot preempt N+1, otherwise the restored real launch event will collide with it.
      sequence: trailingSettle?.sequence ?? last?.sequence ?? 0,
      ...toolCallId,
      ...launchInputId,
      ...resumedFrom,
      ...subagentModel,
      ...modelBindings,
      concurrencyCeiling: defaultConcurrency,
    }),
    ...(trailingSettle ? {} : { syntheticSettlement: true }),
  });
  return payloads;
}

/**
 * Blank type query for cold replay (derived field of `hole-reached`): fact table consists of {@link coldCompiledHoles} only in
 * Rebuild when necessary; if `type` is not present, `type` will not be added, and the UI will return to the display load.
 */
function coldHoleTypeOf(
  scriptText: string | undefined,
  stored: readonly StoredEvent[],
): ((siteId: string) => string | undefined) | undefined {
  const holes = coldCompiledHoles(scriptText, stored);
  return holes === undefined
    ? undefined
    : (siteId) => holes.find((hole) => hole.siteId === siteId)?.type;
}
