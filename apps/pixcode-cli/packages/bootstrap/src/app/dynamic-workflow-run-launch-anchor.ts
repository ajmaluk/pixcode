// ============================================================
// dwf run launch anchor point
// ============================================================
// The agent_step of the subagent should be classified under "the round that initiated this run". The anchor is an inputId,
// Live in the journal event `run-launched` with zero SQL (only once in the run generation):
//   - It is parsed from this file when submitting (active wheel / direct start casting value / front-wheel drive run anchor point / pocket casting value)
//     Leave it to the engine for storage;
//   - The derived fields of resume and progress events are read back from the journal, and the anchor points of the same run are therefore unique across the life cycle.
//
// The same event also carries several pieces of the same host metadata: the phase table (`phaseNames`) declared by the script, the run subagent's
// Selection (`subagentModel`) and permission mode (`subagentPermissionMode`, docs/dynamic-workflow/launch.md
// "Permissions inside a run"), the model binding table named by the script (`modelBindings`), and which file the script comes from
// (`scriptPath`, docs/dynamic-workflow/launch.md "Script files"). They are only written once in the life of building run.
// The engine does not read anything, all zero SQL——`dwf_run`
// There is no corresponding column.

import type { TraceContext } from "@pixcode/contracts";
import type { JournalStorePort, RunEvent } from "@pixcode/dynamic-workflow";
import { uuidv7 } from "@pixcode/shared";
import {
  parseWorkflowSubagentPermissionMode,
  type WorkflowSubagentPermissionMode,
} from "./workflow-actor-permission.js";

export interface RunLaunchAnchor {
  /** The inputId of the round that initiated the run (the hub directly starts as the cast UUID v7). */
  inputId: string;
}

/**
 * All contents recorded in `run-launched` by the engine: anchor point + stage table declared by the script + selection of this run subagent (`subagentModel`, standard picker string
 * `providerId/modelId[$reasoningLevel]`).
 *
 * The latter two are not part of the anchor point: the revised continuation uses the inputId of the predecessor, but uses the stage table of the new script, and never inherits it.
 * The model of the predecessor ("Omit it and use the predecessor" is the three states of the tool surface, normalized by AmendWorkflow's resolveInput)——
 * So they are merged side by side with the anchor in submit, rather than being stuffed into {@link resolveLaunchAnchor}.
 */
export interface RunLaunch extends RunLaunchAnchor {
  phaseNames?: string[];
  subagentModel?: string;
  /**
   * Models for script names → specification string (docs/dynamic-workflow/launch.md "Models the script names"). with subagent
   * The selection does not belong to the anchor point in the same way: the revised binding table is normalized by resolveInput of AmendWorkflow (the same name is inherited from the predecessor), and the port is not inherited.
   */
  modelBindings?: Record<string, string>;
  /**
   * The absolute path to this run script file. and stage table,
   * Subagent selection is not an anchor point as usual: the revision records which file the script of this revision comes from, and the predecessor will never be used.
   */
  scriptPath?: string;
  /**
   * Permission mode of this run subagent (docs/dynamic-workflow/launch.md "Permissions inside a run"):
   * Permission mode for initiating sessions (plan is not included). It also does not belong to the anchor point: the revision is the new run, the moment when the revision is taken
   * The session mode will never follow the precursor.
   */
  subagentPermissionMode?: WorkflowSubagentPermissionMode;
  /** The "running at the same time" table aligned with `phaseNames` by position (the subscript points to the same table); also only the journal of the run phase is being built. */
  phaseAlongside?: number[][];
}

/**
 * The first `run-launched` of this run (only the journal of the run is being built). Type filtering and `limit: 1` are both pushed down
 * Storage layer (docs/execution-engine.md "Reading the journal"): one query, one row, no need to read as before
 * The first 8 entries of the journal are then searched in memory.
 */
function firstRunLaunched(
  journal: JournalStorePort,
  runId: string,
): Extract<RunEvent, { type: "run-launched" }> | undefined {
  const [stored] = journal.listEvents(runId, {
    types: ["run-launched"],
    reportItems: { limit: 0 },
    limit: 1,
  });
  return stored?.event.type === "run-launched" ? stored.event : undefined;
}

/**
 * Read back the anchor point of run from journal: the first `run-launched`. The run initiated before the upgrade does not have this event → `undefined`,
 * The caller does not derive `launchInputId` based on this (the actual layer does not send `workflow.lifecycle`, and the sub-agent does not report it and does not repair it).
 */
export function readRunLaunchAnchor(
  journal: JournalStorePort,
  runId: string,
): RunLaunchAnchor | undefined {
  const launched = firstRunLaunched(journal, runId);
  return launched === undefined ? undefined : { inputId: launched.inputId };
}

/**
 * Read back the selection of this run subagent from the journal: `subagentModel` on the same `run-launched`. Resume, two reading surfaces and cold playback all restore the same specification string based on this——
 * Zero SQL, this column is not available on `dwf_run`. Absent means that the subagent runs on the session model (most runs, initiated before the upgrade
 * The same goes for run).
 *
 * The same read as the anchor point, but deliberately not hung on {@link RunLaunchAnchor}:
 * {@link resolveLaunchAnchor} will cause revision continuations to use the predecessor's anchor point, and models must not be inherited in this way - that is
 * The three states of the tool surface (omitted = inherit the predecessor, null = return to the session model, string = set), normalization occurs in
 * In resolveInput of `AmendWorkflow`, it is the same argument as `max_concurrency`.
 */
export function readRunSubagentModel(journal: JournalStorePort, runId: string): string | undefined {
  return firstRunLaunched(journal, runId)?.subagentModel;
}

/**
 * Read back the model named by this run script from the journal: `modelBindings` on the same `run-launched`
 * (docs/dynamic-workflow/launch.md "Models the script names"). Create a sub-agent session (including resume), two reading pages and
 * Cold playback maps the model name in the persona to the specification string based on this - the name is parsed once during launch, and will not be re-parsed against the directory thereafter.
 * Therefore, a resume run still runs the same models when the user approved it. Absent means the script does not name any model.
 *
 * The same read and the same reason as {@link readRunSubagentModel} is not hung on the anchor point.
 */
export function readRunModelBindings(
  journal: JournalStorePort,
  runId: string,
): Record<string, string> | undefined {
  return firstRunLaunched(journal, runId)?.modelBindings;
}

/**
 * Read back the permission mode of this run subagent from the journal: `subagentPermissionMode` on the same `run-launched`
 * (docs/dynamic-workflow/launch.md "Permissions inside a run"). resume accordingly allows the sub-agent to continue running in
 * It is based on the mode when running, regardless of the mode of the session at the moment. Absent or unknown values ​​are YOLO (as are runs initiated before this feature).
 */
export function readRunSubagentPermissionMode(
  journal: JournalStorePort,
  runId: string,
): WorkflowSubagentPermissionMode | undefined {
  const launched = firstRunLaunched(journal, runId);
  return launched === undefined
    ? undefined
    : parseWorkflowSubagentPermissionMode(launched.subagentPermissionMode);
}

/**
 * Read back the script file of this run from the journal: `scriptPath` on the same `run-launched`
 * (Provenance of "Script files" in docs/dynamic-workflow/launch.md). The two cold paths for reading the surface are based on this
 * Restore the same absolute path - zero SQL, no such column on `dwf_run`. Absence means that this run does not have an editable script file.
 * (Projects that cannot be written in draft, runs initiated before this feature).
 *
 * The same read as {@link readRunSubagentModel}, also **deliberately not hung**
 * {@link RunLaunchAnchor}: The anchor point will be used by the revised continuation, and the predecessor script path points to the old script.
 * Using it will let the model edit a file that is no longer running next time.
 */
export function readRunScriptPath(journal: JournalStorePort, runId: string): string | undefined {
  // Completion can be done for a run without a draft (docs/dynamic-workflow/launch.md "The draft after a fill"),
  // The path follows the `hole-filled` entry into the journal; the last one present trumps the record of the lifetime in which the run was created. once type filtering
  // Narrow reading: most runs are not hole-filled.
  let minted: string | undefined;
  for (const { event } of journal.listEvents(runId, {
    types: ["hole-filled"],
    reportItems: { limit: 0 },
  })) {
    if (event.type === "hole-filled" && event.scriptPath !== undefined) minted = event.scriptPath;
  }
  return minted ?? firstRunLaunched(journal, runId)?.scriptPath;
}

/**
 * Anchors are resolved on commit. Priority:
 *   1. The revised continuation (`resume_from`) follows the anchor point of the **predecessor** - all steps of the same job hang the same message;
 *   2. `launchInputId` explicitly given by the caller (direct launch of the hub: sharing the same UUID v7 with the controlOnly launch wheel);
 *   3. The inputId of the parent runtime activity wheel (chat CreateWorkflow: the tool is executed in that round);
 *   4. Create a UUID v7 (CLI, host without movable wheels, revision of front drive without anchor point).
 */
export function resolveLaunchAnchor(input: {
  requested?: string;
  trace: TraceContext;
  resolveLaunchInputId?: (trace: TraceContext) => string | undefined;
  predecessor?: RunLaunchAnchor;
  mint?: () => string;
}): RunLaunchAnchor {
  if (input.predecessor !== undefined) return input.predecessor;
  const inputId =
    input.requested ?? input.resolveLaunchInputId?.(input.trace) ?? (input.mint ?? uuidv7)();
  return { inputId };
}
