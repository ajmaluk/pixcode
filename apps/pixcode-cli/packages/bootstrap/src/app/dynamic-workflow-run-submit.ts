// ============================================================
// Dynamic Workflow Run Service: three startup entrances (submit / amend / resume) and "compile once"
// ============================================================
// dynamic-workflow-run-service.ts reaches the upper limit of oxlint max-lines (400 lines), put `submit` /
// `resume` The two entries together with their shared mintRunId are split into this file (compileOnce and then split into dynamic-workflow-run-compile.ts); the public side is still from
// dynamic-workflow-run-service.ts export. The two entrances have opposite directions and never share the same door (the file header invariant 1 there),
// But they share the same registration form, the same parking list and the same settlement bookkeeping - these three things
// {@link DynamicWorkflowRunEntryContext} is passed in explicitly from service. This file does not hold any state of its own.

import { randomUUID } from "node:crypto";
import type {
  DynamicWorkflowRunAmendRequest,
  DynamicWorkflowRunAmendResult,
  DynamicWorkflowRunResumeResult,
  DynamicWorkflowRunSubmitRequest,
  DynamicWorkflowRunSubmitResult,
  TraceContext,
} from "@pixcode/contracts";
import {
  collectDiagnostics,
  createWorkflowProgram,
  type Caps,
  type ImportedRunCache,
  type RunSettlement,
} from "@pixcode/dynamic-workflow";
import { formatModelPickerValue } from "@pixcode/shared/model-selection";
import type { ModelSelection } from "@pixcode/shared/model-selection";
import {
  buildImportedCache,
  preflightAmendImport,
  rebuildImportedCacheForResume,
} from "./dynamic-workflow-import.js";
import {
  boundedResumeDiagnostics,
  compileOnce,
  compileProgram,
} from "./dynamic-workflow-run-compile.js";
import {
  openHoleIndexes,
  phaseNamesFromEvents,
  readRunHoleEvents,
} from "./dynamic-workflow-run-holes.js";
import { launchDynamicWorkflowRun } from "./dynamic-workflow-run-launch.js";
import {
  readRunLaunchAnchor,
  readRunModelBindings,
  readRunScriptPath,
  readRunSubagentModel,
  resolveLaunchAnchor,
  type RunLaunch,
} from "./dynamic-workflow-run-launch-anchor.js";
import { isResumableRecord, type RunRegistryEntry } from "./dynamic-workflow-run-observation.js";
import type { DynamicWorkflowRunServiceDeps } from "./dynamic-workflow-run-service.js";
import { workflowSubagentPermissionModeField } from "./workflow-actor-permission.js";
import type { WorkflowEscalationRegistry } from "./workflow-escalation-registry.js";
import { createWorkflowRunControl } from "./workflow-run-control.js";

/**
 * The internal state of the service used by the two entries. They are all **references** rather than copies: the registry and docking table are the copies of the service,
 * `trackSettlement` is the settlement bookkeeping of the service (final state entry, failure normalization, settlement notification), `caps` is submit
 * The upper bound calculated by current concurrency detection on the path (resume follows the caps in the journal record without passing it).
 */
export interface DynamicWorkflowRunEntryContext {
  assertOpen(): void;
  deps: DynamicWorkflowRunServiceDeps;
  runs: Map<string, RunRegistryEntry>;
  escalations: WorkflowEscalationRegistry;
  /**
   * Caps for this startup. The input parameter is the requested concurrency upper bound (`CreateWorkflow` / `AmendWorkflow`
   * `max_concurrency`, has been normalized to one number by the tool layer or absent): absent means default concurrency, if given, it will be rounded down to at least 1, and there is no upper limit.
   */
  caps: (requestedMaxConcurrency?: number) => Caps;
  trackSettlement: (
    runId: string,
    entry: RunRegistryEntry,
    launched: Promise<RunSettlement>,
  ) => Promise<RunSettlement>;
}

/** Implementation body of `DynamicWorkflowRunPort.submit`: brand new run, no precursor, no cache. */
export async function submitDynamicWorkflowRun(
  ctx: DynamicWorkflowRunEntryContext,
  request: DynamicWorkflowRunSubmitRequest,
): Promise<DynamicWorkflowRunSubmitResult> {
  const runId = startNewRun(ctx, {
    runId: mintRunId(),
    scriptText: request.scriptText,
    cwd: request.cwd,
    ...(request.name === undefined ? {} : { name: request.name }),
    ...(request.args === undefined ? {} : { args: request.args }),
    ...(request.parentSessionId === undefined ? {} : { parentSessionId: request.parentSessionId }),
    ...(request.toolCallId === undefined ? {} : { toolCallId: request.toolCallId }),
    ...(request.launchInputId === undefined ? {} : { launchInputId: request.launchInputId }),
    ...(request.phaseNames === undefined ? {} : { phaseNames: request.phaseNames }),
    ...(request.maxConcurrency === undefined ? {} : { maxConcurrency: request.maxConcurrency }),
    ...(request.subagentModel === undefined ? {} : { subagentModel: request.subagentModel }),
    ...(request.modelBindings === undefined ? {} : { modelBindings: request.modelBindings }),
    // The script file is in the same vehicle as the subagent model: download it as it is.
    // The port makes no inferences - whether a draft was written or not is a fact on the tool's side, and absence means there really is no document.
    ...(request.scriptPath === undefined ? {} : { scriptPath: request.scriptPath }),
    ...(request.phaseAlongside === undefined ? {} : { phaseAlongside: request.phaseAlongside }),
    trace: request.trace,
  });
  return { ok: true, runId };
}

/**
 * Implementation of `DynamicWorkflowRunPort.amend`.
 *
 * Order is all semantics:
 *   1. **Pre-check** Precursor (existence ∧ boundary complete) - nothing is moved when rejected, the precursor is still running;
 *   2. Create a new id;
 *   3. If the precursor is flying, it cancels it with `{ superseded: newRunId }` and **awaits its own settlement promise** - not a timeout,
 *      Not polling the journal; the predecessor therefore resolves to `stopped(superseded, supersededBy)`;
 *   4. Wait for the aborted turn in a bounded manner. After writing the tail, ask "Which conversations can be safely counted at this moment" - only its influence is flying.
 *      The continuation of ask, the boundary of the completion prefix is ​​the journal fact (see the full argument in the note below);
 *   5. Build the cache from the settled predecessor - the preflight has passed, and any rejection here may only be caused by a host failure, so throw it up;
 *   6. Start with the same launch path as the new submit, with `resumedFrom` and cache.
 *
 * The old version made `submit({resumeFrom})` return `not_amendable` on the fly, and the model could only be polled to TaskStop →
 * stopped → Three steps of resubmission; this method puts stopping and settlement waiting into service, and the race condition disappears.
 */
export async function amendDynamicWorkflowRun(
  ctx: DynamicWorkflowRunEntryContext,
  request: DynamicWorkflowRunAmendRequest,
): Promise<DynamicWorkflowRunAmendResult> {
  const { deps, runs } = ctx;
  const preflight = preflightAmendImport(deps.journal, request.predecessorRunId);
  if (!preflight.ok) {
    deps.logger?.info?.("Dynamic workflow amend refused", {
      event: "dynamic_workflow.amend.refused",
      module: "bootstrap.app",
      predecessorRunId: request.predecessorRunId,
      reason: preflight.reason,
    });
    return { ok: false, reason: preflight.reason };
  }
  const predecessor = preflight.run;
  const runId = mintRunId();

  // In Feiju, look at the **registry of this process** instead of the journal status: journal says running but it is not in the registry, it is something else.
  // When the process (or dead process) runs, this service cannot be stopped or waited for - it will be processed as settled and let the final state gate built by the import speak.
  // (If it is not the final state, it is thrown away, see below).
  const live = runs.get(request.predecessorRunId);
  let supersededRunId: string | undefined;
  if (live !== undefined && live.terminal === undefined) {
    live.controller.abort({ superseded: runId });
    // Wait for the predecessor's own settlement promise (the same promise as waitForTask; trackSettlement guarantees that it will never reject).
    await live.settlement;
    supersededRunId = request.predecessorRunId;
    deps.logger?.info?.("Dynamic workflow run superseded by an amendment", {
      event: "dynamic_workflow.amend.superseded",
      module: "bootstrap.app",
      predecessorRunId: request.predecessorRunId,
      runId,
    });
  }

  // Silent gate (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "What is imported").
  //
  // Root cause: `dispose()` is synchronous, and only one `state.turn.then(close, close)` is hung for the session that is still turning.
  // Instead of waiting for it; the engine resolves immediately after `cancelAsk` aborts the turn. So the above sentence `await live.settlement`
  // What is guaranteed is "the run is resolved", not "the aborted turn has finished writing its tail". Now let’s count the precursor sessions
  // The number of messages, maybe one less, or one message whose part has not yet been completed - and that number will become the continuation position
  // (`inFlight.messageBoundary`), used by the driver to truncate and copy. Completed prefixes are not listed here: their boundaries are
  // The ask is already journaled at settlement, and is a fact rather than an observation at the moment.
  //
  // So ask the driver "Which sessions have been silenced" and only continue the silenced sessions. **This is not using timeouts to cover up race conditions**:
  // A session that has not landed at this point will not be used as a silent continuation, it just cannot get `inFlight` - which is what it was before this feature.
  // Behavior (entire on-the-fly transcription discarded, ask restarted with full prefix). We would rather do one less optimization than take one optimization
  // Change the number of bars to truncate the transcript.
  //
  // Neither case waits for a second, because there is no doubtful number in either case:
  //   - This process does not have a live entry for this predecessor (already terminated, or a line left by a dead process) → without a driver, there is nothing.
  //     the session in which it was written;
  //   - The entire assembly has no transcription access interface → the number of entries cannot be counted at all, and `inFlight` cannot be generated (the same is required on the builder side)
  //     `messageCount` will be discussed later), waiting is in vain.
  // Both fall into the "absent = all silent" category (see AmendImportOptions.quietSessions).
  const quietSessions =
    deps.actorTranscriptStore === undefined ? undefined : await live?.quiescence?.quietSessions();

  const built = await buildImportedCache(
    deps,
    request.predecessorRunId,
    quietSessions === undefined ? undefined : { quietSessions },
  );
  if (!built.ok) {
    // The pre-inspection has just passed: run exists and the boundaries are complete; it has been rejected until now and only the "precursor non-final state" is left - the registry says it is no longer flying.
    // The journal says it is still running (held by another process). This is not an input that can be changed by the model, and will be thrown up due to wiring faults.
    throw new Error(
      `dynamic workflow amend could not import from run ${request.predecessorRunId} after preflight: ${built.reason}`,
    );
  }

  // Usage starting point: **After precursor settlement** read the row again. The preflight one is a snapshot before stopping. Using it will miss the last few rounds of the front wheel drive.
  // Spend - Revise an on-the-fly run happens to be the most common use of this path. Unreadable lines are treated as 0 (the predecessor has just been cleared).
  const settledPredecessor = deps.journal.getRun(request.predecessorRunId);
  const inheritedTokens = settledPredecessor?.spentTokens ?? 0;
  // Actual parameters are only used when explicitly stated by the caller (GUI "Configuration" reruns the precursor's own script, see port field comments); tool path
  // If not passed, the revision will still take no actual parameters. When the predecessor has no arguments (inline script/old line) the entire field is absent.
  const inheritedArgs =
    request.inheritArgs === true && settledPredecessor?.args !== undefined
      ? settledPredecessor.args
      : undefined;

  startNewRun(ctx, {
    runId,
    scriptText: request.scriptText,
    cwd: request.cwd,
    inheritedTokens,
    // The display name follows the predecessor: revision is the next version of the same work. Changing the name in cards and notifications will only make users think it is another workflow.
    ...(request.name !== undefined
      ? { name: request.name }
      : predecessor.name === undefined
        ? {}
        : { name: predecessor.name }),
    ...(inheritedArgs === undefined ? {} : { args: inheritedArgs }),
    ...(request.parentSessionId === undefined ? {} : { parentSessionId: request.parentSessionId }),
    ...(request.toolCallId === undefined ? {} : { toolCallId: request.toolCallId }),
    ...(request.phaseNames === undefined ? {} : { phaseNames: request.phaseNames }),
    // The concurrency upper bound is not inherited from the predecessor: "If omitted, the predecessor will be used" is a three-state of **tool surface**, `AmendWorkflow`
    // resolveInput has normalized it to a number here or absent (absent = default concurrency). If the port is inherited again,
    // "Unrestriction" (`null`) will never get here.
    ...(request.maxConcurrency === undefined ? {} : { maxConcurrency: request.maxConcurrency }),
    // The subagent model also does not inherit from the predecessor. It is the same argument as the upper concurrency bound above: "Omitting it means inheriting the predecessor" is the **tool surface**
    // Three-state, `AmendWorkflow`'s resolveInput has normalized it to a choice here or absence (absence = return
    // session model). If the port is inherited again, "return to the session model" (`null`) will never get here.
    ...(request.subagentModel === undefined ? {} : { subagentModel: request.subagentModel }),
    // The model named by the script also does not inherit from the predecessor by the port: "The same name inherits the binding of the predecessor" is the rule of the tool surface, AmendWorkflow's
    // resolveInput has normalized it into a table here.
    ...(request.modelBindings === undefined ? {} : { modelBindings: request.modelBindings }),
    // Script files **never inherit from predecessor**: the revision records which file the script of this revision comes from (`path` submission is
    // That document, inline commit is the draft you just wrote). Following the path of the predecessor is equivalent to letting the model edit the old script next time.
    ...(request.scriptPath === undefined ? {} : { scriptPath: request.scriptPath }),
    ...(request.phaseAlongside === undefined ? {} : { phaseAlongside: request.phaseAlongside }),
    trace: request.trace,
    imported: { cache: built.cache, resumedFrom: built.resumedFrom },
  });
  return { ok: true, runId, ...(supersededRunId === undefined ? {} : { supersededRunId }) };
}

interface StartNewRunInput {
  runId: string;
  scriptText: string;
  cwd: string;
  name?: string;
  args?: Record<string, unknown>;
  parentSessionId?: string;
  toolCallId?: string;
  launchInputId?: string;
  /** The stage table declared by the script (both submit and amend pass: revise the stage table with **new script**). */
  phaseNames?: string[];
  /** Requested concurrency upper bound; absence means default concurrency. Normalized in {@link DynamicWorkflowRunEntryContext.caps}. */
  maxConcurrency?: number;
  /**
   * The subagent model for this run. Absent means that the subagent runs on the session model.
   * Structured selection comes in and is normalized to the picker string before being dropped into the library - see the comments in startNewRun.
   */
  subagentModel?: ModelSelection;
  /** The model named by the script (name → structured selection); it is normalized together with the sub-agent model into a standard string before being dropped into the library. Absent means not named. */
  modelBindings?: Record<string, ModelSelection>;
  /**
   * The absolute path to this run script file. Absence is this
   * run has no editable script file. Pure model surface metadata: does not participate in execution or resume verification.
   */
  scriptPath?: string;
  /** The "running at the same time" table aligned with `phaseNames`; the subscript points to the above table, both come and go together. */
  phaseAlongside?: number[][];
  trace: TraceContext;
  /**
   * The starting point of usage for this run (`spentTokens` after precursor settlement). amend path is given, completely new submit is absent (= 0).
   */
  inheritedTokens?: number;
  /** amend path: lineage pointer appears in pairs with the import cache. */
  imported?: { cache: ImportedRunCache; resumedFrom: string };
}

/**
 * The launch tail shared by submit and amend is: compile → anchor → registry entry → fire-and-forget launch.
 * Returns runId (synchronous: the registry entry exists before this function returns, see note below).
 */
function startNewRun(ctx: DynamicWorkflowRunEntryContext, input: StartNewRunInput): string {
  const { deps, runs, escalations } = ctx;
  const { imported, runId } = input;
  const compiled = compileOnce(input.scriptText);
  // The normalized upper bound is counted only once: it must be dropped both with EngineConfig dwf_run.caps_max_concurrency and as
  // A gapped copy of the registry entry (the only place getTask / getRunDetail can read before the journal line appears).
  // Counting twice is equivalent to having the two reading surfaces give different numbers at the moment the default value changes.
  const caps = ctx.caps(input.maxConcurrency);
  // Canonical string form (`providerId/modelId[$reasoningLevel]`). The port accepts structured selection, and the journal
  // The event, two reading surfaces and the progress load all require a string - they are normalized once here and transported throughout the downstream process.
  const subagentModel =
    input.subagentModel === undefined ? undefined : formatModelPickerValue(input.subagentModel);
  // The binding table has the same return point: structured selection → canonical string, recorded in `run-launched` and the entry is in the same table.
  const modelBindings = formatModelBindings(input.modelBindings);

  // Initiation anchor point: revision inherits from predecessor, direct activation uses explicit value, chat uses activity wheel,
  // If you don't have any, just cast one. When the engine is being run, remember it as run-launched.
  // The stage table declared by the script is merged side by side with the subagent model and anchor point of this run: the revised continuation uses the inputId of the predecessor,
  // However, it uses the stage table of **new script** and never inherits the model of the predecessor, so neither of them enter resolveLaunchAnchor.
  const launch: RunLaunch = {
    ...resolveLaunchAnchor({
      ...(input.launchInputId === undefined ? {} : { requested: input.launchInputId }),
      trace: input.trace,
      ...(deps.resolveLaunchInputId === undefined
        ? {}
        : { resolveLaunchInputId: deps.resolveLaunchInputId }),
      ...(imported === undefined
        ? {}
        : (() => {
            const predecessor = readRunLaunchAnchor(deps.journal, imported.resumedFrom);
            return predecessor === undefined ? {} : { predecessor };
          })()),
    }),
    ...(input.phaseNames === undefined ? {} : { phaseNames: input.phaseNames }),
    // Subagent models are placed side by side with the stage table (also without resolveLaunchAnchor: the revision never inherits the predecessor's model).
    // Zero SQL - it lives in this event, and there is no corresponding column on `dwf_run` (no migration is done on purpose).
    ...(subagentModel === undefined ? {} : { subagentModel }),
    // The model named by the script is in the same car as the subagent model (also not included in resolveLaunchAnchor). Zero SQL.
    ...(modelBindings === undefined ? {} : { modelBindings }),
    // Subagent permission mode: Read the mode for creating run sessions at this moment (docs/dynamic-workflow/launch.md "Permissions
    // inside a run"). Do not enter resolveLaunchAnchor - the revision is a new run, and the predecessor will never be used; resume does not go here.
    ...workflowSubagentPermissionModeField(deps.permissionMode?.()),
    // The script file is in the same car as the subagent model (also not included in resolveLaunchAnchor: the revision notes the file of the new script).
    // Zero SQL - it lives in this event and there is no corresponding column on `dwf_run`.
    ...(input.scriptPath === undefined ? {} : { scriptPath: input.scriptPath }),
    ...(input.phaseAlongside === undefined ? {} : { phaseAlongside: input.phaseAlongside }),
    // Which sites in the stage table are open are left blank (docs/execution-engine.md "Holes"): The blank sites are given by the submitter by name.
    // In the declaration table (9012 to ensure that the names do not overlap each other), subscript according to the open blank name of the compiled product. If there is no space left, the field is absent.
    ...(() => {
      const holes = openHoleIndexes(input.phaseNames, compiled.holes);
      return holes === undefined ? {} : { holes };
    })(),
  };

  // Registration must precede startup: cancellation may arrive at any time after submit returns, and background trackers may
  // Start polling the snapshot immediately - the registry is the only synchronized fact that "run exists" (journal's dwf_run line
  // You have to wait for the engine to be constructed, which will be a few microtasks later).
  const controller = new AbortController();
  // The living control surface and the AbortController are created and entered at the same time (see RunRegistryEntry.control):
  // "Stop this run" and "Change a setting of this run" are two channels that should be available at the same moment, and both of them must be in
  // Exists before launch - retune may arrive in any microtask after submit returns.
  const control = createWorkflowRunControl();
  const entry: RunRegistryEntry = {
    controller,
    control,
    startedAt: new Date(),
    ...(input.toolCallId === undefined ? {} : { toolCallId: input.toolCallId }),
    ...(input.parentSessionId === undefined ? {} : { parentSessionId: input.parentSessionId }),
    // The only source of project keys and tags that the enumeration can read before the journal line appears (see RunRegistryEntry).
    cwd: input.cwd,
    ...(input.name === undefined ? {} : { name: input.name }),
    scriptText: input.scriptText,
    // The effective concurrency upper bound (= the share that falls into the library). Same gap argument: resolveInput of `AmendWorkflow` reads
    // getTask determines "what to use", and revising a run that has just started will fall into this gap.
    maxConcurrency: caps.maxConcurrency,
    // A gapped copy of the subagent model, consistent with the concurrency upper bound (see RunRegistryEntry.subagentModel). Here it is
    // The **only** thing about "structured selection → canonical string" is that it is recorded as `run-launched`, and the two reads are the same as
    // This is what the `run-started` payload reads, so the format cannot be forked between the three places.
    ...(subagentModel === undefined ? {} : { subagentModel }),
    // A gapped copy of the binding table, identical to the subagent model (see RunRegistryEntry.modelBindings).
    ...(modelBindings === undefined ? {} : { modelBindings }),
    // A gapped copy of the script file, as in the subagent model (see RunRegistryEntry.scriptPath).
    ...(input.scriptPath === undefined ? {} : { scriptPath: input.scriptPath }),
    ...(imported === undefined ? {} : { resumedFrom: imported.resumedFrom }),
    // Leave the fact table and phase table blank (see RunRegistryEntry.holes / phaseNames): one completion will replace both with valid scripts.
    holes: compiled.holes,
    ...(input.phaseNames === undefined ? {} : { phaseNames: input.phaseNames }),
    // The gap copy of the usage starting point is the same as the concurrency upper bound: before the journal line falls, the two reading surfaces can only read the usage from the entry.
    // And revising a just-started run happens to fall into those few microtasks - reporting 0 will cause the details to say "This lineage costs nothing."
    ...(input.inheritedTokens === undefined ? {} : { inheritedTokens: input.inheritedTokens }),
    // The actual settlement promise is replaced below; a placeholder is taken first to satisfy the type (sync visible).
    settlement: Promise.resolve<RunSettlement>({ status: "stopped", reason: "user" }),
  };
  // amend/resume may have crossed await; disabling registration of new engine on old owner after shutdown.
  ctx.assertOpen();
  runs.set(runId, entry);

  // fire-and-forget: Never await settlement in submit. The contract of submit is "start and hand over runId".
  entry.settlement = ctx.trackSettlement(
    runId,
    entry,
    launchDynamicWorkflowRun({
      caps,
      compiled,
      cwd: input.cwd,
      deps,
      // name is in the same metadata path as scriptText / cwd: launch → harness is transferred to EngineConfig as is,
      // The engine drops dwf_run.name on createRun. The service side deliberately does not do the second UPDATE - then
      // Makes the second writer of dwf_run (same argument for file header invariant 1).
      ...(entry.name === undefined ? {} : { name: entry.name }),
      // The actual parameters follow the same metadata path: launch → harness → EngineConfig (fall args_json) + spawn
      // payload (the args global injected into the sandbox). Inline scripts have no arguments and fields are completely absent.
      ...(input.args === undefined ? {} : { args: input.args }),
      ...(entry.parentSessionId === undefined ? {} : { parentSessionId: entry.parentSessionId }),
      escalationRegistry: escalations,
      control,
      runId,
      scriptText: input.scriptText,
      signal: controller.signal,
      ...(entry.toolCallId === undefined ? {} : { toolCallId: entry.toolCallId }),
      // The session silence probe is backfilled to the entry: when this run is revised in the future, that amend will ask it
      // (quietSessions of dynamic-workflow-import.ts). All three entrances are connected, because which run will become
      // The precursor is something that will only be known in the future.
      onQuiescenceProbe: (probe) => {
        entry.quiescence = probe;
      },
      // The blank type reads the ** fact table at the moment of the ** entry: after completing the table change, the arrival of the new blank in the function body can also read the type.
      holeTypeOf: (siteId) => entry.holes?.find((hole) => hole.siteId === siteId)?.type,
      // The lineage pointer and the cache table are downloaded in pairs (launch → harness → EngineConfig): the former falls into dwf_run
      // resumed_from (createRun is written once), the latter only lives in this execution.
      ...(imported === undefined
        ? {}
        : { importedCache: imported.cache, resumedFrom: imported.resumedFrom }),
      // The usage starts from the same path (launch → harness → EngineConfig): the engine writes the initial value of spent_tokens according to it.
      ...(input.inheritedTokens === undefined ? {} : { inheritedTokens: input.inheritedTokens }),
      // The subagent model doesn't just go all the way: it's in launch (see RunLaunch above), along with a `run-launched`
      // After entering the journal, the launch side takes it out from the same object and parses it into a selection and hands it to the actor runtime factory.
      launch,
    }),
  );

  return runId;
}

/** Implementation of `DynamicWorkflowRunPort.resume`. */
export async function resumeDynamicWorkflowRun(
  ctx: DynamicWorkflowRunEntryContext,
  runId: string,
): Promise<DynamicWorkflowRunResumeResult> {
  const { deps, runs, escalations } = ctx;
  const record = deps.journal.getRun(runId);
  if (record === undefined) return { ok: false, reason: "not_found" };
  // in-process In flight, the runId: journal status is running, which is not recoverable; the single column reason is
  // Because it and "irrecoverable final state" are different actions for the caller (wait for it to resolve vs. give up).
  const live = runs.get(runId);
  if (live !== undefined && live.terminal === undefined) {
    return { ok: false, reason: "already_running" };
  }
  // The revised run single-column reason: and "irrecoverable final state" are different actions for the caller (see follow-up vs abandon).
  if (record.status === "stopped" && record.stopReason === "superseded") {
    return { ok: false, reason: "superseded" };
  }
  if (!isResumableRecord(record)) return { ok: false, reason: "not_resumable" };
  // scriptText is dropped from workflow-live-run; earlier records do not have rerunable scripts.
  if (record.scriptText === undefined) return { ok: false, reason: "script_missing" };

  // The original text of the journal of the old run was written according to the facade at that time. After reconstruction,
  // May no longer pass type checking. compileOnce is a hard fail for dirty scripts (that's a miswired channel), resume hits it but
  // A user-predictable business branch - structured rejection + bounded diagnosis, UI / TUI / tool surface points to AmendWorkflow accordingly,
  // Rather than a generalized "execution failure". Diagnosis and subsequent compilation share the same Program and are still "compile once".
  const workflow = createWorkflowProgram(record.scriptText);
  const diagnostics = collectDiagnostics(workflow.program);
  if (diagnostics.length > 0) {
    deps.logger?.warn?.("Dynamic workflow resume refused: stored script no longer compiles", {
      diagnosticCount: diagnostics.length,
      event: "dynamic_workflow.resume.compile_failed",
      module: "bootstrap.app",
      runId,
    });
    return {
      ok: false,
      reason: "compile_failed",
      message: boundedResumeDiagnostics(runId, diagnostics),
    };
  }
  const compiled = compileProgram(record.scriptText, workflow);
  // Server-side prioritization (the engine is still verified twice during construction, defense depth): the record itself has been overwritten by an external force (scriptText and
  // scriptHash is no longer self-consistent), the registry entry will not be created and will not start - the engine side synchronization error will cause the entry book to be
  // failed final state, covering up the fact that "the record can still be repaired".
  if (record.scriptHash !== undefined && record.scriptHash !== compiled.scriptHash) {
    deps.logger?.warn?.("Dynamic workflow resume refused: script hash mismatch", {
      event: "dynamic_workflow.resume.script_hash_mismatch",
      expected: record.scriptHash,
      got: compiled.scriptHash,
      module: "bootstrap.app",
      runId,
    });
    return { ok: false, reason: "script_mismatch" };
  }

  // Revised resume of run: rebuild import cache.
  // Consumed hits are true in the journal of this run and are replayed as usual; unconsumed imports only live in memory.
  // If you don't rebuild, it will become a live rerun in this continuation run. Reconstruction and commit-time construction are the same pure function that reads the same precursor.
  // journal, so the certainty is established - the engine re-pushes the divergence point according to the record line of this run (imported-cache.ts
  // reconcileRecorded), so the two sides are not misaligned.
  //
  // **Reconstruction failure will never bring down resume**: The precursor journal is the survival dependency of the revised run, but it is only an acceleration structure——
  // It becomes expensive if you lose it, but it’s not wrong. When the precursor is cleared/the boundary gate is no longer passed, it will start without cache as usual, and unconsumed imports will degrade into
  // live re-executes, while run's own journal lines are still replayed one by one.
  const rebuilt =
    record.resumedFrom === undefined
      ? undefined
      : await rebuildImportedCacheForResume(deps, {
          predecessorRunId: record.resumedFrom,
          runId,
        });

  // Replace registry entries: same runId, new AbortController, new settlement promise - cancel will be available from now on.
  // Must precede launch (header invariant 5: entry is a prerequisite for watcher).
  const resumedSubagentModel = readRunSubagentModel(deps.journal, runId);
  const resumedModelBindings = readRunModelBindings(deps.journal, runId);
  const resumedScriptPath = readRunScriptPath(deps.journal, runId);
  // The stage table in effect at this moment: after completion, it is the last `hole-filled`, otherwise it is the declaration table of `run-launched`.
  const resumedPhaseNames = phaseNamesFromEvents(readRunHoleEvents(deps.journal, runId));
  const controller = new AbortController();
  // Same as submit method: new entry = new AbortController + new control plane. The handle of the previous life is tied to the one that has been settled.
  // engine, leaving it in will let retune speak to a dead engine.
  const control = createWorkflowRunControl();
  const entry: RunRegistryEntry = {
    controller,
    control,
    startedAt: new Date(),
    // The effective concurrency upper bound of this run: **resume route is subject to journal behavior** (an in-place retune has already written the new value into
    // `caps_max_concurrency`, so the one in the row is the upper bound to run in this life). The entry is copied so that
    // `retuneConcurrency` has only one rule with two reading surfaces - there are entries reading entries.
    maxConcurrency: record.caps.maxConcurrency,
    ...(record.toolCallId === undefined ? {} : { toolCallId: record.toolCallId }),
    ...(record.parentSessionId === undefined ? {} : { parentSessionId: record.parentSessionId }),
    // Gap metadata for the enumeration side (see RunRegistryEntry): the resume authority is in the journal record,
    // Here is just a memory copy of the same fact. cwd has the same origin as the value of launch below.
    cwd: record.cwd ?? process.cwd(),
    ...(record.name === undefined ? {} : { name: record.name }),
    scriptText: record.scriptText,
    // Subagent model: Read the event header once and copy the entry (see RunRegistryEntry.subagentModel). It’s worth building and running that life
    // Just write it down on `run-launched`, and the run will remain unchanged for the rest of its life, so copying it will not branch from the event; after copying it, there will be two readings
    // There is only one rule left - read the entries if there are entries, and scan the events only if you are cold.
    ...(resumedSubagentModel === undefined ? {} : { subagentModel: resumedSubagentModel }),
    // Binding table: the same reading and argument as the sub-agent model.
    ...(resumedModelBindings === undefined ? {} : { modelBindings: resumedModelBindings }),
    // Script file: The same reading and the same argument as the sub-agent model (build run and write it to death in that life, and it will remain unchanged in the rest of your life. It will not work if you copy it.
    // fork with events). After resume, the two reading pages are still "there are entries to read entries".
    ...(resumedScriptPath === undefined ? {} : { scriptPath: resumedScriptPath }),
    // The blank fact table comes from this compilation of the (valid) script in the line; the stage table is read back from the event (the completed run is the one with `hole-filled`).
    holes: compiled.holes,
    ...(resumedPhaseNames === undefined ? {} : { phaseNames: resumedPhaseNames }),
    settlement: Promise.resolve<RunSettlement>({ status: "stopped", reason: "user" }),
  };
  // amend/resume may have crossed await; disabling registration of new engine on old owner after shutdown.
  ctx.assertOpen();
  runs.set(runId, entry);

  entry.settlement = ctx.trackSettlement(
    runId,
    entry,
    launchDynamicWorkflowRun({
      holeTypeOf: (siteId) => entry.holes?.find((hole) => hole.siteId === siteId)?.type,
      // Caps follows the journal record: spentTokens are accumulated against this set of caps.
      // To recalculate is to quietly move the goalposts.
      caps: record.caps,
      compiled,
      cwd: record.cwd ?? process.cwd(),
      deps,
      ...(record.name === undefined ? {} : { name: record.name }),
      // resume **replays** the saved arguments and never accepts new ones: the identity of a run includes its arguments,
      // This is the same rule as "only valid for byte-identical scripts". The resume entry deliberately has no actual parameters.
      // So the only source here is the journal record; there are no old rows for this column (absent → sandbox
      // Pronounced `{}`). Changing actual parameters = a new run = a new confirmation window.
      ...(record.args === undefined ? {} : { args: record.args }),
      // The sub-agent model is not downloaded either: it lives with the anchor `run-launched`, and the run version is programmed to death, and the launch side
      // Read back from the event header of the journal yourself (the same read that copied the entry above). Same discipline as caps / args
      // ——The identity of a run includes the model on which it is run. Resume replays the saved copy and never accepts new ones.
      ...(record.parentSessionId === undefined ? {} : { parentSessionId: record.parentSessionId }),
      // Both portals share the same docking table (see field notes above).
      escalationRegistry: escalations,
      // The control surface is different from the parking table: **Build one** for each entrance (it is tied to the engine of this life and the seat gate of this life).
      control,
      runId,
      scriptText: record.scriptText,
      signal: controller.signal,
      ...(record.toolCallId === undefined ? {} : { toolCallId: record.toolCallId }),
      // The same thing as submit / amend: the resumed run may still become the precursor to the next revision.
      onQuiescenceProbe: (probe) => {
        entry.quiescence = probe;
      },
      // resumedFrom will no longer be downloaded: createRun has been written to death as early as submission, and the engine hits the existing file on the resume path.
      // OK, don’t use createRun at all. Only the rebuilt cache needs to be deleted.
      ...(rebuilt === undefined ? {} : { importedCache: rebuilt }),
    }),
  );

  return {
    ok: true,
    runId,
    ...(record.toolCallId === undefined ? {} : { toolCallId: record.toolCallId }),
  };
}

/**
 * run id. The character set must be safe: it will access actor session ids, URLs, file paths and logs, so just use
 * `[A-Za-z0-9-]` (the output of randomUUID is this character set), never `#`/`@`/`/`.
 */
function mintRunId(): string {
  return `dwfrun-${randomUUID()}`;
}

/** The only common point for binding tables: structured selection → canonical picker string. Empty table is synonymous with absence (no empty shell keys are created). */
function formatModelBindings(
  bindings: Record<string, ModelSelection> | undefined,
): Record<string, string> | undefined {
  if (bindings === undefined) return undefined;
  const entries = Object.entries(bindings);
  if (entries.length === 0) return undefined;
  return Object.fromEntries(
    entries.map(([name, selection]) => [name, formatModelPickerValue(selection)]),
  );
}
