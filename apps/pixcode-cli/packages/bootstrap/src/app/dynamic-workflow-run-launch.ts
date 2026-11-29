// ============================================================
// The startup execution body of Dynamic Workflow Run (the shared half of submit and resume)
// ============================================================
// submit (new runId) and resume (existing runId, the engine will
// resume branch) is completely isomorphic in the section "Assembly driver → Run runWorkflowScript", and this file is shared:
// Each of the two entrances maintains a copy. Sooner or later, one of them forgets to intercept the event sequence or rehydrate the actor.
//
// This document holds three things:
//   1. Journal sequence interception (emit side gets the sequence of the event just appended);
//   2. RunEvent → Session event payload (bounded + derived fields; implemented in dynamic-workflow-run-progress-payload.ts);
//   3. Actor runtime access: new (drop session line + task link) or rehydrated (resumeFromStore).

import { randomUUID } from "node:crypto";
import {
  CoreErrorType,
  PIXCODE_DWF_CHILD_COMMAND,
  type CreateSessionTaskLinkInput,
  type SessionId,
} from "@pixcode/contracts";
import type { AgentRuntime } from "@pixcode/core";
import { parseModelPickerValue, type ModelSelection } from "@pixcode/shared/model-selection";
import {
  type ActorSubmitProfile,
  refToString,
  validate,
  type ActorRef,
  type AskSpec,
  type Caps,
  type ImportedRunCache,
  type JournalStorePort,
  type JsonSchema,
  type RunSettlement,
  type ValidateFn,
} from "@pixcode/dynamic-workflow";
import { runWorkflowScript } from "@pixcode/dynamic-workflow-runtime";
import { createJournalSequenceCapture } from "./dynamic-workflow-run-sequence-capture.js";
import type { CompiledHole } from "./dynamic-workflow-run-holes.js";
import { toProgressPayload } from "./dynamic-workflow-run-progress-payload.js";
import {
  readRunLaunchAnchor,
  readRunModelBindings,
  readRunSubagentModel,
  readRunSubagentPermissionMode,
  type RunLaunch,
} from "./dynamic-workflow-run-launch-anchor.js";
import { resolveWorkflowDefaultConcurrency } from "./workflow-default-concurrency.js";
import type { ActorSessionQuiescence } from "./workflow-driver-quiescence.js";
import { resolveActorPersonaModel } from "./workflow-actor-model.js";
import { createAgentRuntimeWorkflowDriver } from "./workflow-driver.js";
import type { WorkflowEscalationRegistry } from "./workflow-escalation-registry.js";
import { runBoundTarget, type WorkflowRunControl } from "./workflow-run-control.js";
import { createWorkflowRunSeatGate } from "./workflow-seat-gate.js";
import type { DynamicWorkflowRunServiceDeps } from "./dynamic-workflow-run-service.js";

export { toProgressPayload, toProtocolEvent } from "./dynamic-workflow-run-progress-payload.js";

/** Adapt the validator in the adaptation package to the engine's ValidateFn contract (launch is the only call point for runWorkflowScript). */
const validateFn: ValidateFn = (schema, value) => validate(schema as JsonSchema, value);

/** All products compiled at once. Four consumers share the same ts.Program (compiled once, see run service invariant 2). */
export interface CompiledDynamicWorkflowScript {
  lowered: string;
  scriptHash: string;
  askSpecs: Map<string, AskSpec>;
  /** Submit profile for each actor site. */
  actorSubmitProfiles: ReadonlyMap<string, ActorSubmitProfile>;
  /** Site → Lexical birth phase name (docs/execution-engine.md "Identity: sites, ordinals, phases"). */
  sitePhases: ReadonlyMap<string, string>;
  /**
   * The blank function body text has been completed (site id → `(async () => { … })`; docs/execution-engine.md「The text
   * that runs”). The completion service hands `holeBodies[siteId]` to the engine as the `code` for that blank space.
   */
  holeBodies: Readonly<Record<string, string>>;
  /** Compilation-time facts of every blank space in the script (open and completed, source code sequence): type / line source of snapshot and progress load. */
  holes: readonly CompiledHole[];
  /**
   * The phase table taken according to the control flow projection and the open index (`collectPhaseNames`) in it. The completion service uses it to the engine
   * `phaseNames` / `holes` of `fillHole`; the declaration table of launch still comes from the submitter (the tool layer is calculated from the same projection).
   */
  phases: { phaseNames: string[]; holes: number[] };
}

interface LaunchDynamicWorkflowRunInput {
  caps: Caps;
  compiled: CompiledDynamicWorkflowScript;
  cwd: string;
  deps: DynamicWorkflowRunServiceDeps;
  /** Display name of run (optional `input.name` of `CreateWorkflow`): Dropped by EngineConfig in dwf_run.name when creatingRun. */
  name?: string;
  /**
   * The actual parameters of this run (the verified parameter bag of saved workflow). Two places to go: drop with EngineConfig
   * `dwf_run.args_json`, and the `args` global that injects the spawn payload into the sandbox.
   *
   * The resume branch passes the copy read back from the journal, not the one newly given by the caller - see run service
   * resume comments.
   */
  args?: Record<string, unknown>;
  parentSessionId?: string;
  runId: string;
  scriptText: string;
  signal: AbortSignal;
  toolCallId?: string;
  /**
   * Revise the lineage pointer of resume run (`dwf_run.resumed_from`) and import cache. Both appear in pairs:
   * The pointer is a row-level fact (the UI is "continued from run
   *
   * The same path as the rest of the metadata - launch → harness → EngineConfig, zero processing in the middle. Build (read predecessor journal,
   * Walking the `resumed_from` chain, parsing the transcription source) all happens in run service: this is already the execution side, put the build in
   * It is equivalent to letting resume and submit be constructed once each (and they must be two calls of the same pure function).
   */
  resumedFrom?: string;
  importedCache?: ImportedRunCache;
  /**
   * The starting point of usage when building a run: `spentTokens` after settlement of the predecessor.
   * The same path as the lineage pointer - launch → harness → EngineConfig, zero processing in the middle; the amend path is given,
   * New submit and resume are absent (the latter's usage is resumed from existing rows).
   */
  inheritedTokens?: number;
  /**
   * The anchor point for the round that initiated the run. The submit path is given (the engine is under construction run
   * That is `run-launched`); the resume path is absent, and this function reads back from journal - both paths use the same value for
   * The `actor-created` / `run-settled` progress event derives `launchInputId`. The submit path is also declared with a script.
   * The phase table (`phaseNames`) and the subagent model of this run (`subagentModel`, standard picker string) are the same.
   * Only when building the journal of the run event, the resume path will be read back from that event.
   */
  launch?: RunLaunch;
  /**
   * Upgraded Q&A docking registry. One is held by run service,
   * Across all the flying runs under its name, the two entries (submit/resume) pass the **same object** - the registration form presses the complete qid
   * Index, holding one in each of the two entries will prevent the run after resume from answering the question you just asked.
   */
  escalationRegistry: WorkflowEscalationRegistry;
  /**
   * The living control surface of this run (docs/dynamic-workflow/concurrency.md "The control path"). by run
   * Create a service according to the **registry entry** (create all three entries of submit / amend / resume). This function puts its
   * Connect both ends: harness is responsible for `bind(engine)`, and this function is responsible for `bindSeatGate`.
   *
   * Absence means that there is no control surface (snippet, integration test) during this startup - the run is completed as usual, but the upper bound cannot be changed midway.
   */
  control?: WorkflowRunControl;
  /**
   * Receive the **session quiescence probe** (workflow-driver-quiescence.ts) of the driver created by this launch.
   * All three entries pass the same thing: hang it on the registry entry of this run so that when it is revised in the future, amend
   * The question is, "Have you finished writing the precursor conversation?" Download it as is, this file will not read it.
   */
  onQuiescenceProbe?: (probe: ActorSessionQuiescence) => void;
  /**
   * The original text of the type argument that is left blank somewhere (the progress load adds `type` to `hole-reached`, docs/execution-engine.md
   * "Holes"). It is a function rather than a table: a completion will replace the valid script, and new white space nested in the function body will appear.
   * The table changes during the lifetime of the run - the caller (run service) asks it to read the current registry entry. Absences will not be made up.
   */
  holeTypeOf?: (siteId: string) => string | undefined;
}

/**
 * Start (or resume) a run: assembly sequence intercept → emit hook → real driver → runWorkflowScript.
 * The semantics of fire-and-forget are determined by the caller (this function only returns the settlement promise and does not do registry bookkeeping).
 */
export function launchDynamicWorkflowRun(
  input: LaunchDynamicWorkflowRunInput,
): Promise<RunSettlement> {
  const {
    args,
    caps,
    compiled,
    control,
    cwd,
    deps,
    escalationRegistry,
    importedCache,
    name,
    parentSessionId,
    resumedFrom,
    runId,
    scriptText,
    signal,
    toolCallId,
  } = input;
  const childSpawn = dynamicWorkflowChildSpawn();
  // The **second** execution point of this run's own upper bound (docs/dynamic-workflow/concurrency.md "Two enforcement
  // points"): The scheduler controls "whether another ask can be sent", and the gate controls "whether the next requests that are already running can be sent out."
  // The starting point is the caps of this startup (submit is the clamped request value, resume is the copy in the journal line), so a
  // A run that has never been retune always takes the fast path through the gate—no events, no tickets, and is literally the same as before.
  const seatGate = createWorkflowRunSeatGate({ limit: caps.maxConcurrency });
  // The same upper bound is also registered with the process-level manager (docs/dynamic-workflow/concurrency.md "The governor"):
  // It raises the upper limit of the growth of the provider key used by this run - 40 users are required to reach the bucket cap of 40, otherwise
  // The scheduler releases 40 subagents, the manager only gives 2D requests, and most of them stop in the "waiting slot". Cleared when launch settles.
  // The retune falls here through the control surface and changes value at the same moment as the seat gate. The three places (scheduler, gate, and manager) will not insist on each other.
  deps.concurrency?.setRunBound(runId, caps.maxConcurrency);
  control?.bindSeatGate(runBoundTarget(seatGate, deps.concurrency, runId));
  // Anchor point: given by submit (this build run) or in journal (resume). pre-upgrade run has neither → absent,
  // The progress event does not have launchInputId and is not reported by the subagent.
  const launch = input.launch ?? readRunLaunchAnchor(deps.journal, runId);
  // lineage pointer: The submit/amend path is given by the input parameter; the resume path input parameter is absent (createRun has already been hard-coded), from
  // Journal line readback - `run-started` payloads for both paths are therefore isomorphic.
  const lineageFrom = resumedFrom ?? deps.journal.getRun(runId)?.resumedFrom;
  // Default concurrency: The second host-derived field of the `run-started` payload (online key `concurrencyCeiling`). every launch
  // Count once instead of once for each event - it is a process fact. The number of cores will not change after a run reaches half the time.
  // `availableParallelism()` is a system call.
  const defaultConcurrency = resolveWorkflowDefaultConcurrency(deps.availableParallelism);
  // Subagent model: given by submit (same as anchor) or in journal (resume is read back from the same run-launched).
  // With the same argument as the anchor, the two paths are therefore isomorphic; pre-upgrade run has neither side → absent = running on the conversational model.
  const subagentModel = input.launch?.subagentModel ?? readRunSubagentModel(deps.journal, runId);
  // String → selection, parsed once per launch. The progress payload takes the original string (toProgressPayload below),
  // What the actor runtime factory wants is structured selection (including reasoning gear, the two identities of pin cannot be brought back).
  const runSubagentModel =
    subagentModel === undefined ? undefined : parseModelPickerValue(subagentModel);
  // The model binding table named by the script: comes from the same source as the subagent model (given by submit, or read back from the same run-launched by resume).
  // The name is parsed once during launch, and will not be re-parsed against the directory thereafter - the run of resume still runs the same models as when the user approved it.
  const modelBindings = input.launch?.modelBindings ?? readRunModelBindings(deps.journal, runId);
  // Subagent permission mode (docs/dynamic-workflow/launch.md "Permissions inside a run"): given by submit
  // It is the mode of the session at the moment when run is created; resume only reads back from run-launched, **does not look at the mode of the session at this moment**——
  // Changing to Full access mid-session cannot release a guarded / build run subagent.
  const subagentPermissionMode =
    input.launch === undefined
      ? readRunSubagentPermissionMode(deps.journal, runId)
      : input.launch.subagentPermissionMode;

  // The journal sequence of events is only known by appendEvent, and the engine is in record()
  // `journal.appendEvent(...)` is **synchronously** followed by `driver.emit(...)`, and the returned
  // StoredEvent(engine.ts). So here is a layer of journal to cut off the assigned sequence:
  // What emit got must be the one just now. The alternatives are worse - the local incrementing counter will be in resume(sequence
  // Continuing from the existing maximum value), the overall offset will occur, and checking the journal once for each event is a waste of IO.
  // The premise of "append follows emit, one-to-one correspondence" is nailed by the test: the sequence sequence seen by the hook must be consistent with
  // listEvents returns item-by-item equality.
  const sequenceCapture = createJournalSequenceCapture(deps.journal);

  const makeDriver = createAgentRuntimeWorkflowDriver({
    journal: sequenceCapture.journal,
    emit: (event) => {
      // Event fanout must not suspend run: the hook is an observer, and exceptions are swallowed at this boundary and logged.
      try {
        if (deps.onRunEvent === undefined) return;
        deps.onRunEvent(
          toProgressPayload({
            event,
            runId,
            sequence: sequenceCapture.sequenceOf(event),
            ...(toolCallId === undefined ? {} : { toolCallId }),
            // Leave the two host-derived fields of arrival blank: the type comes from the compiled product, and the arrival time comes from the stamp stamped by the journal for this event.
            //(Cold replay reads back the same number from `timeCreated`, so the payload on both sides is therefore equal byte-for-byte).
            ...(input.holeTypeOf === undefined ? {} : { holeTypeOf: input.holeTypeOf }),
            ...(() => {
              const reachedAt = sequenceCapture.timeCreatedOf(event);
              return reachedAt === undefined ? {} : { reachedAt };
            })(),
            ...(launch === undefined ? {} : { launchInputId: launch.inputId }),
            ...(lineageFrom === undefined ? {} : { resumedFrom: lineageFrom }),
            concurrencyCeiling: defaultConcurrency,
            ...(subagentModel === undefined ? {} : { subagentModel }),
            ...(modelBindings === undefined ? {} : { modelBindings }),
          }),
          // Routing and payload are separated: the event must fall in the session that initiated the run, and parentSessionId is
          // The only basis for judging "whether it is that conversation".
          parentSessionId === undefined ? {} : { parentSessionId },
        );
      } catch (error) {
        deps.logger?.warn?.("Dynamic workflow run event hook failed", {
          errorMessage: error instanceof Error ? error.message : String(error),
          event: "dynamic_workflow.run_event.hook_failed",
          module: "bootstrap.app",
          runId,
        });
      }
    },
    executionPort: deps.executionPort,
    fileSystemPort: deps.fileSystemPort,
    escalationRegistry,
    cwd,
    // The placement point of user-facing products. Session scope fetch** this service
    // The ** parent session (= the session of this app) instead of the optional parentSessionId in the launch input parameter: both are
    // The same value in production (run start passes the runtime's own sessionId), but only the former is required, while
    // There should not be an undefined branch in "Which session's directory the bytes are written to". When store is absent, the entire pair will not be transmitted.
    // The driver side therefore rejects it loudly as ArtifactStoreUnavailable.
    ...(deps.artifactStore === undefined
      ? {}
      : {
          artifactStore: deps.artifactStore,
          parentSessionId: deps.parentSessionId as SessionId,
        }),
    // Which submit_result (typed/generic/none) each actor site takes is determined at compile time.
    actorSubmitProfiles: compiled.actorSubmitProfiles,
    runId,
    // Boundary accounting and seed replication both read and write actor session messages (on the driver side, see the file header of workflow-driver.ts).
    ...(deps.actorTranscriptStore === undefined
      ? {}
      : { actorTranscriptStore: deps.actorTranscriptStore }),
    ...(deps.logger === undefined ? {} : { logger: deps.logger }),
    // Narrow port of process-level concurrency manager: present driver to each
    // actor runtime is a request-level access port (the runtimeFactory is downloaded as is below); its absence means that the actor is not subject to the gate.
    ...(deps.concurrency === undefined ? {} : { concurrency: deps.concurrency }),
    // The seat gate of this run: the driver wraps the admission port of each actor into it and feeds it the start and end of the ask
    // (startAsk with engine's `node-settled`).
    seatGate,
    // Test injected driver clock (fault matrix); production absent, driver real time.
    ...(deps.driverClock === undefined ? {} : { clock: deps.driverClock }),
    // The backfill port of the session silent probe (see input parameter field comments): driver is called once during construction.
    ...(input.onQuiescenceProbe === undefined
      ? {}
      : { onQuiescenceProbe: input.onQuiescenceProbe }),
    runtimeFactory: async ({
      sessionId,
      actor,
      persona,
      escalatePort,
      webSearchBudgetPort,
      seed,
      submitPort,
      submitProfile,
      modelRequestAdmission,
    }) => {
      const runtime = await deps.createActorRuntime({
        runId,
        sessionId,
        actor,
        persona,
        submitPort,
        // The factory determines whether the port is injected and whether the declaration is typed (createActorRuntime of create-app.ts) based on the profile.
        submitProfile,
        // The request-level admission port and the two tool ports are downloaded to the runtime deps via the same path.
        ...(modelRequestAdmission === undefined ? {} : { modelRequestAdmission }),
        // The upgrade port and the submit port are transmitted through the same path: the registration gate on the core side is subject to the existence of the port, so it is always transmitted.
        escalatePort,
        webSearchBudgetPort,
        // Resume pin: The model on which this actor ran last time. Must be read before **creating the runtime,
        // Because the following line journalActorResolvedModel will write this round of parsing results back to the same field.
        //
        // The pin brought by the seed is amend-resume: when the run is revised for the first time, the journal of this run is still there.
        // Without analysis results, pin can only come from the precursor - the silent change model under transcriptional continuation is exactly the identity mutation that pin needs to prevent. Both are there
        // field (revised run resumes after crash), the record of this run shall prevail: that is the actual behavior of this actor in **this run**
        // The running model is more specific than the front-wheel drive one, and the two are meant to be equal. The loud failure of misshapen pins follows the established routine.
        // (WorkflowActorPinnedModelError of workflow-actor-model.ts), no forking here.
        pinnedModel:
          pinnedActorModel({ actor, journal: deps.journal, runId }) ?? seed?.resolvedModel,
        // Subagent model for this run: on top of pin (priority table in workflow-actor-model.ts). It is the user's
        // This time the explicit statement of run (AmendWorkflow with subagent_model is the explicit statement of "resume when changing model"
        // Determine), pin just sticks to the implicit default without it. Unlike pin, it goes down the whole line with reasoning gear——
        // The pin of the journal only records two paragraphs of identity.
        ...(runSubagentModel === undefined ? {} : { runSubagentModel }),
        // The model named by persona (highest priority, workflow-actor-model.ts): Check the entire selection according to the binding table of this run.
        // The absence of this name in the table could only come from bypassing the type assertion of 9010 - thrown here during session creation, this time the ask failed with a DriverError.
        ...(() => {
          const actorModel = resolveActorPersonaModel(persona.model, modelBindings);
          return actorModel === undefined ? {} : { actorModel };
        })(),
        ...(subagentPermissionMode === undefined ? {} : { subagentPermissionMode }),
      });
      // Which model the model gear of persona is actually parsed into can only be determined accurately by the built runtime (see gear mapping)
      // workflow-actor-model.ts). Drop the database first and then connect to the session: a failed session persistence will cause the ask to fail.
      // But the audit fact "which model was selected at that time" remains in the journal. The rehydrate path must also be written——
      // When the pin is absent (the old run before the upgrade), this round is the first time that the parsing results can be recorded.
      journalActorResolvedModel({
        actor,
        journal: deps.journal,
        selection: requireActorModelSelection(runtime, actor),
        runId,
      });
      const attached = await attachActorSession({
        actor,
        deps,
        runId,
        runtime,
        sessionId,
      });
      if (attached === "rehydrated") return runtime;
      await persistActorSession({
        actor,
        deps,
        parentSessionId,
        runId,
        runtime,
        sessionId,
      });
      return runtime;
    },
  });

  const settlement = runWorkflowScript({
    askSpecs: compiled.askSpecs,
    sitePhases: compiled.sitePhases,
    caps,
    // The spawn strategy must be changed under SEA, and will not be passed under non-SEA.
    ...(childSpawn === undefined ? {} : { childSpawn }),
    cwd,
    lowered: compiled.lowered,
    makeDriver,
    // When the entry file cannot be written into the project `.pixcode/`, the harness falls back to the OS temporary directory and reports a -run sound and starts as usual.
    // But this log is the only clue to troubleshoot "why there is no workflow-runs archive in the project".
    onWarning: (warning) => {
      deps.logger?.warn?.("Dynamic workflow entry file fell back to the OS temp dir", {
        event: "dynamic_workflow.entry_file.fallback",
        module: "bootstrap.app",
        runId,
        ...warning,
      });
    },
    // name and scriptText share the same metadata path: harness is transferred to EngineConfig as it is (journal when resume
    // Hit short-circuit createRun, passing it is harmless and keeps the submit/resume two launch inputs homogeneous).
    ...(name === undefined ? {} : { name }),
    // Really participates in the same metadata path of name / scriptText, but has one more destination: harness is transferred to EngineConfig
    // (fall args_json), also put into the spawn payload injection sandbox.
    ...(args === undefined ? {} : { args }),
    ...(parentSessionId === undefined ? {} : { parentSessionId }),
    runId,
    // What is persisted is the author's original text and its hash, not the lowered function body (resume compares the original text).
    scriptHash: compiled.scriptHash,
    scriptText,
    // The associated anchor point is dropped with run: after restarting, the tool card join and resume notifications can only restore it from dwf_run.
    ...(toolCallId === undefined ? {} : { toolCallId }),
    // Revision and continuation: drop the lineage pointer into the library (createRun is written once) and import the cache injection engine (pure data, core zero I/O).
    // What is passed is lineageFrom instead of the input parameter: it is also the run.resumedFrom read by the script, resume that input parameter is absent,
    // If you only pass in parameters, the script will read undefined when it continues to run (the engine will no longer drop it when it hits an existing line, so passing it is harmless).
    ...(lineageFrom === undefined ? {} : { resumedFrom: lineageFrom }),
    ...(importedCache === undefined ? {} : { importedCache }),
    // The usage starting point is the same as the cache: the engine writes it as the initial value of spent_tokens when creatingRun, and ignores it when it hits an existing row.
    ...(input.inheritedTokens === undefined ? {} : { inheritedTokens: input.inheritedTokens }),
    // The anchor point is only built in the run journal (the door on the engine side), and it is harmless when resumed.
    ...(launch === undefined ? {} : { launch }),
    signal,
    // The control surface is the same as the signal: that one is "stop this run", this one is "change a setting of this run".
    // The harness binds (harness.ts) in the same synchronization piece that the engine constructed, so the run can be modified from the first event.
    ...(control === undefined ? {} : { control }),
    validate: validateFn,
  });
  // The upper bound on the manager ends with launch: after settlement (including failure and cancellation), this run will no longer raise the growth upper limit of any key.
  // Caps higher than the new upper limit are pulled down by the manager on the spot (`limit_lowered`).
  return settlement.finally(() => deps.concurrency?.clearRunBound(runId));
}

/**
 * The spawn strategy of the sandbox process: SEA hides subcommands from re-exec when going down, otherwise it does not express its status (harness defaults
 * `node --max-old-space-size=… <entry>`).
 *
 * SEA single file binary does not interpret Node CLI flags, harness default argv
 * `--max-old-space-size` will fall into the strict parseArgs of CLI as it is, and the child process will immediately report an error and exit - **Everyone under SEA
 * workflow run must fail**. The revision method is the same as the official plugin host
 * (`officialPluginHostPrefixArgs` of official-plugin-runtime.ts).
 *
 * SEA determines to stay in bootstrap without sinking to harness: harness is app-free (only relies on
 * `@pixcode/dynamic-workflow` and node built-in), neither can get the subcommand constants of contracts nor should they know it
 * Which host has you been packaged by? `isSea` can be injected only for testability - the default probe must return false in the test process.
 * Therefore, "non-SEA is not allowed to bring argsPrefix" is also a fact that can be asserted.
 */
export function dynamicWorkflowChildSpawn(
  isSea: boolean = isSeaRuntime(),
): { argsPrefix: readonly string[] } | undefined {
  return isSea ? { argsPrefix: [PIXCODE_DWF_CHILD_COMMAND] } : undefined;
}

/** SEA runtime probe (local image of official-plugin-runtime.ts private helper with the same name, deliberately not reused across files). */
function isSeaRuntime(): boolean {
  const getBuiltinModule = process.getBuiltinModule as
    | ((id: "node:sea") => { isSea(): boolean })
    | undefined;
  try {
    return getBuiltinModule?.("node:sea").isSea() === true;
  } catch {
    return false;
  }
}

/**
 * resume rehydration: journal has recorded the session id of the actor ⇒ This is a re-hook (the session lines and messages have long been dropped,
 * `mintActorSessionId` is purely deterministic, so the sessionId is the current one, and there is mutual verification on the driver side).
 * `resumeFromStore` rebuilds messageHistory from the dropped message/part line - interrupted tool calls will be
 * hydrator is nailed to "[Tool execution was interrupted before resume]", which is the correct semantics of the killed ask.
 *
 * `SessionNotFound` (session line cleared) is not an error but a documented exception: fall back to a new persistence path and the actor starts over with an empty context - more honest than letting the entire run freeze.
 * The remaining exceptions are thrown up as they are (the lower layer does not swallow errors, house rule).
 */
async function attachActorSession(input: {
  actor: ActorRef;
  deps: DynamicWorkflowRunServiceDeps;
  runId: string;
  runtime: AgentRuntime;
  sessionId: SessionId;
}): Promise<"fresh" | "rehydrated"> {
  const { actor, deps, runId, runtime } = input;
  const journaledSessionId = deps.journal.getActor(runId, actor.siteId, actor.ordinal)?.sessionId;
  if (journaledSessionId === undefined) return "fresh";
  try {
    await runtime.resumeFromStore();
    // The session line and task link were both dropped in the previous life (both were upsert), and they will not be rebuilt again if they are hung again.
    return "rehydrated";
  } catch (error) {
    if (!isSessionNotFound(error)) throw error;
    deps.logger?.warn?.("Dynamic workflow actor session pruned; starting fresh", {
      actor: refToString(actor),
      event: "dynamic_workflow.actor.rehydrate_fallback",
      module: "bootstrap.app",
      runId,
      sessionId: input.sessionId,
    });
    return "fresh";
  }
}

/** SessionNotFound of structured judgment core (does not rely on error text for process judgment). */
function isSessionNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { type?: unknown }).type === CoreErrorType.SessionNotFound
  );
}

/**
 * Actor session realization: drop the session line + create a task link (a demonstration of the legacy path is in
 * script-workflow-runtime.ts).
 *
 * The order is load-bearing: `session_task_link.child_session_id` has FK for `session(id)`,
 * Therefore, you must first drop the session line and then create the link. This is why ActorRuntimeFactory allows returning Promises.
 *
 * Here we no longer subscribe to actor runtime events: the live broadcast channel is installed during the construction period of the child runtime.
 * (eventSink of script-workflow-child-runtime.ts → external sink set of parent runtime). old
 * The `subscribeEvents` channel is installed after the following line `ensureSessionPersistedForExternalActivity`,
 * And it will write SessionTitleUpdated as sequenceNumber 1 - v4 gateway only drains consecutive seq,
 * So the subscription starts from seq 2 and waits forever for a seq 1 that will never come again, and the transcript is always blank.
 */
async function persistActorSession(input: {
  actor: ActorRef;
  deps: DynamicWorkflowRunServiceDeps;
  parentSessionId?: string;
  runId: string;
  runtime: AgentRuntime;
  sessionId: SessionId;
}): Promise<void> {
  const { actor, deps, parentSessionId, runId, runtime, sessionId } = input;
  const title = `workflow subagent ${refToString(actor)}`;

  await runtime.ensureSessionPersistedForExternalActivity(title);

  if (deps.taskLinkStore) {
    await deps.taskLinkStore.createSessionTaskLink({
      childSessionId: sessionId,
      id: `tasklink_${randomUUID()}`,
      // rootWorkflowRunId is intentionally left blank. **Verified Fact** (not a guess): The column is declared as
      // `root_workflow_run_id text references workflow_run(id)` (migration 0007,
      // See session_task_link table creation), pointing to the **legacy** workflow_run table, and the records of workflow run are in
      // dwf_run;migration runner on pragma foreign_keys = on. Detected against the real store:
      // Calling with workflow runId will result in `FOREIGN KEY constraint failed`, if omitted, it will succeed. So run as identity
      // The path column below has no FK. Don't "fix" it back.
      //
      // path is a mini-contract: `dwf/<runId>/<siteId>@<ordinal>`. runId is character set safe; siteId segment
      // Keep the original `#`/`@` (free text column and sanitized form in session id). **No code today
      // Parse it** - it serves human reading and possible future prefix scanning ("all actor sessions for this run").
      // If you want to build an index query based on run id in the future, you will need a rebuild
      // The migration of session_task_link changes or removes FK.
      path: `dwf/${runId}/${refToString(actor)}`,
      ...(parentSessionId === undefined ? {} : { parentSessionId: parentSessionId as SessionId }),
      // It is deliberately distinguished from the legacy "workflow_agent" (script-workflow-runtime.ts), rather than reused:
      // The two are different groups of people. The root_workflow_run_id of the legacy row points to workflow_run and is not empty, the dwf row
      // This column is always empty and the run identity is in path. Sharing a role value will cause "fetch rows by role and then dereference"
      // consumer of root_workflow_run_id" got null from dwf row. Column is `text not null`, no CHECK,
      // There is no enum and no zod on the contract side (checked), so the new value is legal.
      role: "workflow_actor",
      status: "running",
    } satisfies CreateSessionTaskLinkInput);
  }
}

/**
 * Write the model on which the actor actually runs into the journal (`ActorRecord.resolvedModel`, falling into dwf_actor
 * resolved_model column).
 *
 * Why it is necessary to **read and modify**: `putActor` is the replacement of the entire record, and several other fields of this record (name /
 * persona/sessionId) is not part of this function; directly writing a record with only resolvedModel will replace the record just written by the engine.
 * Freeze persona erase.
 *
 * Why driver profile: The model on which the child agent runs is the host fact (the parent session's choice at the time), the engine is in createActor
 * It is not visible at the moment when time synchronizes with persona. The two putActors on the engine side will bring this field as it is, see
 * engine.ts/scheduler.ts for dynamic-workflow.
 */
export function journalActorResolvedModel(input: {
  actor: ActorRef;
  journal: JournalStorePort;
  selection: ModelSelection;
  runId: string;
}): void {
  const { actor, journal, selection, runId } = input;
  const existing = journal.getActor(runId, actor.siteId, actor.ordinal);
  journal.putActor({
    ...(existing ?? { runId, siteId: actor.siteId, ordinal: actor.ordinal }),
    resolvedModel: formatActorResolvedModel(selection),
  });
}

/** The writing method of `resolvedModel` in journal: `providerId/modelId`, which is opposite to the reading method of pin (workflow-actor-model.ts). */
function formatActorResolvedModel(selection: ModelSelection): string {
  return `${selection.providerId}/${selection.modelId}`;
}

/**
 * The created actor runtime must already have a model selection: child inherits the current selection of the parent session (script-workflow-child-runtime.ts),
 * When the parent session has no selection, it cannot even send the first model request. Fail loudly here instead of leaving "no model selected" as an empty pin.
 */
function requireActorModelSelection(runtime: AgentRuntime, actor: ActorRef): ModelSelection {
  const selection = runtime.getSessionModelSelection();
  if (selection === undefined) {
    throw new Error(
      `Actor session has no model selection and cannot record resolvedModel: ${actor.siteId}#${actor.ordinal}`,
    );
  }
  return selection;
}

/**
 * The pin of resume reads: the `resolvedModel` (`providerId/modelId`) recorded by this actor in the journal.
 *
 * Only resume will read the value: the engine saves this field carry-forward when replaying `createActor`;
 * The new run has no parsed results at the moment when the runtime factory is run, so it is naturally absent. **Must be read before building runtime**,
 * Because `journalActorResolvedModel` will then write the parsing of this round back to the same field - if you read it late, the result of this round will be
 * Mistaken as a pin from the previous round. Which one takes precedence between pin and this run's subagentModel, see workflow-actor-model.ts
 * (The run selection is on top; pin only maintains the default when there is no run selection, and persona freezes the persistent half of the invariant).
 */
export function pinnedActorModel(input: {
  actor: ActorRef;
  journal: JournalStorePort;
  runId: string;
}): string | undefined {
  return input.journal.getActor(input.runId, input.actor.siteId, input.actor.ordinal)
    ?.resolvedModel;
}
