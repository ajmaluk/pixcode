/**
 * Parent process harness (host side of Boundary A + sandbox process orchestration).
 *
 * Responsibility: Run a workflow script (or lowered function body) in a controlled sub-process and use NDJSON to bridge it
 * The child process's `__host.*` calls to a {@link WorkflowEngine} instance, ultimately returning the engine's {@link RunSettlement}.
 * This package **only** relies on `@pixcode/dynamic-workflow` and node built-in - proving that the entire pipeline can run app-free,
 * Never import `@pixcode/core`/`@pixcode/contracts`/`@pixcode/bootstrap`/`@pixcode/adapters`.
 *
 * Timing (happy path):
 *
 *   parent                         child(vm)
 *     │ write <cwd>/.pixcode/workflow-runs/<runId>.mjs (payload: lowered+args embedded)
 *     │  spawn(node <entry>)
 *     │──────────────────────────▶│  build __host in context
 *     │◀── create-actor(local#1) ──│ createActor returns local#1 synchronously
 *     │  map local#1 → ActorId     │
 *     │◀── request ask(local#1) ───│  await __host.ask(...)
 *     │  engine.ask → driver.startAsk … settle
 *     │── response(value) ────────▶│  resolve
 *     │◀────── complete(ok,value) ──│ Script return
 *     │  engine.complete(value) → settled=completed
 *
 * Failure/cancellation: The decision of the run belongs to the engine. Termination failed (script threw error-complete, child process crashed/non-zero exit,
 * Wall clock timeout, subprocess line JSON parsing failure) are called `engine.fail(error)` (settlement failed + journal failure_json);
 * The abort signal is the only "true cancellation", adjust `engine.stop(initiator)` (settlement stopped; `signal.reason` is
 * `"model"` means the main agent TaskStop, `"interrupted"` means it stops its own run when the host App is closed, otherwise it counts as a user). The engine's own run level failed
 * (reportCap/inputHash/unknownActor) also appears via engine.settled. first-wins on harness side
 * finalize only cleans up the child process (clearing timer, turning off stdin, killing child) and does not create its own settlement.
 */

import { spawn, type ChildProcess } from "node:child_process";
import { createInterface, type Interface } from "node:readline";
import {
  lowerWorkflowScript,
  WorkflowEngine,
  WorkflowError,
  type ActorId,
  type AskSpec,
  type Caps,
  type ImportedRunCache,
  type RunSettlement,
  type ValidateFn,
  type WorkflowDriver,
  type WorkflowReportSink,
} from "@pixcode/dynamic-workflow";
import { type ChildMessage, type ChildPayload, type ResponseMessage } from "./protocol.js";
import { renderChildEntry } from "./child-source.js";
import { writeChildEntryFile, type HarnessWarning } from "./child-entry-file.js";

/** Driver factory: The harness first builds the sink (the upward return side of the engine), gives it to the factory to build the driver, and then uses the driver to build the engine. */
export type DriverFactory = (sink: WorkflowReportSink) => WorkflowDriver;

/**
 * run's **living control surface**: harness gives the engine of this life to it after the engine is constructed, so the side holding the handle
 * (run service) can reach live engines. Two commands - change the concurrency upper bound of this run in place
 * (docs/dynamic-workflow/concurrency.md "Two bounds on a run") and complete a blank space
 * (docs/execution-engine.md "Holes").
 *
 * Plus two read-only surfaces `openHoles` / `filledHoles`: `holes[].state === "waiting"` in the run snapshot must be read from the engine's
 * Parking table projection (docs/execution-engine.md "The run snapshot" - after the process dies, there are no promises waiting, just look at it
 * The event will report the left blank as waiting), and this binding is the only seam for the run service to reach the live engine.
 *
 * Narrowed to `Pick<…>` instead of the entire engine: the control surface is a **command** channel, not a
 * The host bypasses the harness to drive the backdoor of the run life cycle (settlement still only goes through the three paths of complete/stop/fail).
 *
 * Same as `signal`: harness only does wiring, no interpretation, no verification, no details; command survival determination and no-op semantics
 * It's all in the engine (`setMaxConcurrency` returns false meaning nothing happens this time).
 */
export interface RunControlBinding {
  bind(
    engine: Pick<WorkflowEngine, "setMaxConcurrency" | "fillHole" | "openHoles" | "filledHoles">,
  ): void;
}

/**
 * Input parameters of {@link runWorkflowScript}. The execution body comes from `scriptText` or `lowered` (the latter takes precedence);
 * Both of them give the form of "compile once" at the same time - the caller compiles it by himself and gets `lowered`, and at the same time, the author writes
 * `scriptText` is handed over and dropped into the library.
 *
 * **harness never verifies that the pair is self-consistent**: it cannot be verified (whether `lowered` is really determined by `scriptText`
 * Downgrading is equivalent to running the compilation again, and that is the time that "compile once" will omit). Hand in a copy that doesn't match
 * combination, the `script_text` dropped into the library will be inconsistent with the actual executed code, and the comparison benchmark of resume will be distorted——
 * This self-consistency belongs to the caller.
 */
export interface RunWorkflowOptions {
  /**
   * The workflow script source code written by the author has two uses:
   * 1. `lowered` By default, it gets the execution body by harness lower;
   * 2. **Always** fall into `dwf_run.script_text` as run metadata (the comparison benchmark of resume is the author’s original text,
   *    not lowered function body).
   */
  scriptText?: string;
  /**
   * Lowered async function body (free identifier only `__host`). Bypass the compiler and feed the sandbox directly——
   * Security testing uses it to feed handwritten lowered bodies (the vm contract itself is the object under test), and it is used to compile the path once.
   * Hand over the product of your compilation. When given, takes precedence over `scriptText` as the executable body.
   */
  lowered?: string;
  runId?: string;
  /** driver factory (see {@link DriverFactory}). The driver comes with journal and emit. */
  makeDriver: DriverFactory;
  caps: Caps;
  /** Static specs per ask site. **Every ask site in the script must be overridden** - the engine treats absences as hard failures as wiring errors. */
  askSpecs: ReadonlyMap<string, AskSpec>;
  /**
   * Site → lexical birth phase name (`collectSitePhases`); verbatim forwards `EngineConfig.sitePhases`.
   * Absent is an empty table: the engine returns the dynamic current stage (old compiled products, snippets, directly feeding lowered bodies) for each site.
   */
  sitePhases?: ReadonlyMap<string, string>;
  /** Injected schema validator (engine does not import schema implementation). */
  validate: ValidateFn;
  /** External cancellation signal: abort ask on the fly and kill the child process, run clear cancelled. */
  signal?: AbortSignal;
  /**
   * Binding port for living control surfaces (see {@link RunControlBinding}). Passed through the same gap as `signal`:
   * That one is the channel for "stopping this run", and this one is the channel for "changing a setting of this run". In absence, this time starts
   * No control plane (integration tests, snippet execution).
   */
  control?: RunControlBinding;
  /** Wall clock timeout (ms): At the point where the child process is killed, run settlement failed. The default is no limit. */
  timeoutMs?: number;
  /** The upper limit of the child process heap (MB), mapped to `--max-old-space-size`. Default 256. */
  maxOldSpaceSizeMb?: number;
  /**
   * Alternative form of the child process spawn strategy: when given spawn `process.execPath [...argsPrefix, <entry path>]`,
   * **Without any Node CLI flags**.
   *
   * Reason for existence: SEA single-file binaries do not interpret Node CLI flags, the default path's `--max-old-space-size` will be used as
   * Ordinary tokens fall into the CLI's strict parseArgs and must exit with an error (every workflow run fails under SEA). SEA under
   * The hidden subcommand name is passed in by bootstrap as argsPrefix, and the subprocess re-executes the binary before parseArgs.
   * `import()` entry file, call its `start`.
   *
   * Cost: The heap upper limit can only be set by the entry file itself `v8.setFlagsFromString` best-effort.
   */
  childSpawn?: { argsPrefix: readonly string[] };
  /**
   * Reporting port for non-fatal situations (there is only one type today: the entry file cannot be written into the project `.pixcode/` and falls back to the OS temporary directory).
   * The harness is app-free and has no logger; bootstrap connects it to its own warn log.
   */
  onWarning?: (warning: HarnessWarning) => void;
  /** The working directory of the subprocess, defaults to process.cwd(); also falls into dwf_run.cwd as run metadata. */
  cwd?: string;
  /**
   * run metadata, passed **as is** to `EngineConfig` (createRun in dwf_run). All optional, harness
   * Not processed or inferred: `scriptHash` **computed by the caller**. harness If hash "the text it sees", in
   * The library in the lowered path is the hash of the lowered function body - the resume check will get a silent error
   * Comparison object. The original script text goes to `scriptText` above.
   */
  scriptHash?: string;
  parentSessionId?: string;
  /** The display name of run (the label source of the host enumeration surface). Same way as `scriptText`, harness only forwards. */
  name?: string;
  /**
   * The actual parameters of this run (declarative parameters of the saved workflow, which have been verified by the caller and backfilled with default values).
   *
   * **Two places**, this is how it differs from the rest of the metadata: both with `EngineConfig` and `dwf_run.args_json`
   * (resume reads the replay from there) and also spawns the payload into the frozen `args` global. harness
   * No verification, no processing - declaration and verification are both on the caller (tool side). Absence is `{}`.
   */
  args?: Record<string, unknown>;
  /** CreateWorkflow tool call id that initiates run (join/notification anchor after restart); verbatim transfers to EngineConfig. */
  toolCallId?: string;
  /**
   * A pair of input parameters for amend-resume are the same as other metadata: **verbatim is transferred to EngineConfig**,
   * Harness does not read, process, or infer. `resumedFrom` is the lineage pointer of `dwf_run.resumed_from`,
   * At the same time, `run.resumedFrom`, which is visible to the script, enters the spawn payload (the caller should pass the value in journal when resume,
   * When the engine hits an existing row, it will no longer be dropped into the library, and passing it is harmless); `importedCache` is a pure data cache table injected into the engine.
   *
   * The same division of labor as the `scriptText`/`lowered` pair: **Consistency between the two belongs to the caller**. Harness cannot be judged
   * Is this table really built by the predecessor run (that requires it to read the journal by itself, and this package does not even know the storage).
   * If you pass in a table that doesn't match, what you get is a run that treats other people's answers as its own cache. Build AND gates are all running
   * service (bootstrap's dynamic-workflow-import.ts).
   */
  resumedFrom?: string;
  /**
   * Anchor point for the round that initiated the run; verbatim forwarded to EngineConfig.
   * `subagentModel` is the same as the anchor point and stage table: the specification picker string of this run subagent
   * (`providerId/modelId[$reasoningLevel]`), harness also does not read, parse, or process - it has zero SQL
   * Living in the `run-launched` event, resolution and priority are on the host side (bootstrap's workflow-actor-model.ts).
   * `phaseAlongside` and `phaseNames` are aligned by position (the subscript points to the same table), and the same rules apply to the same car.
   */
  launch?: {
    inputId: string;
    phaseNames?: string[];
    subagentModel?: string;
    /** The model named by the script → specification string (docs/dynamic-workflow/launch.md "Models the script names"), the same as the car. */
    modelBindings?: Record<string, string>;
    phaseAlongside?: number[][];
    /** The blank subscripts in `phaseNames` are not completed (docs/execution-engine.md "Holes"), which is the same as the car. */
    holes?: number[];
  };
  importedCache?: ImportedRunCache;
  /**
   * The usage starting point when creating the run (`spentTokens` of the predecessor run); the same as other metadata: **verbatim transfer
   * EngineConfig**, harness does not read or process. Reading the predecessor line occurs in run service.
   */
  inheritedTokens?: number;
}

const DEFAULT_MAX_OLD_SPACE_MB = 256;
const STDERR_LIMIT = 64 * 1024;

/**
 * Run a workflow script to checkout. Returns the engine's {@link RunSettlement}.
 * Failures are first-class citizens, but they are divided into two categories: script throwing errors are the fault of the script,
 * Normalized to `{status:"errored", error}`; the child process cannot start/crash/wall clock timeout/protocol damage is a host-side fault.
 * It's probably best to rerun it, and return it to `{status:"stopped", reason:"interrupted", error}` (can be resumed).
 * Neither is swallowed in silence.
 */
export async function runWorkflowScript(options: RunWorkflowOptions): Promise<RunSettlement> {
  const lowered = resolveLowered(options);
  const runId = options.runId ?? "run";

  // Sink late binding: The engine is constructed after the driver, but the driver requires the sink to return - use a forward proxy to break the ring dependency.
  let engine!: WorkflowEngine;
  const sink: WorkflowReportSink = {
    askSubmitAttempted: (instance, payload) => engine.askSubmitAttempted(instance, payload),
    askTurnEnded: (instance, finalText) => engine.askTurnEnded(instance, finalText),
    askProgress: (instance, progress) => engine.askProgress(instance, progress),
    askStats: (instance, stats) => engine.askStats(instance, stats),
    askFailed: (instance, error) => engine.askFailed(instance, error),
    // Deterministic model side error → the entire run stops, again just forwarding.
    stopRun: (error) => engine.stopRun(error),
    // The three pure observations and run-level stall observations of adaptive concurrency are also just forwarding.
    askWaiting: (instance, info) => engine.askWaiting(instance, info),
    askExecuting: (instance) => engine.askExecuting(instance),
    // The only observation that causes the engine to make decisions (about import caching) is again just forwarding.
    askMutating: (instance) => engine.askMutating(instance),
    concurrencyChanged: (change) => engine.concurrencyChanged(change),
    runStalled: (info) => engine.runStalled(info),
  };
  const driver = options.makeDriver(sink);
  engine = new WorkflowEngine({
    runId,
    driver,
    caps: options.caps,
    askSpecs: options.askSpecs,
    validate: options.validate,
    ...(options.sitePhases === undefined ? {} : { sitePhases: options.sitePhases }),
    // Metadata verbatim transfer, default remains absent (undefined key is not implemented). cwd is actually used by the child process
    // are the same value, so the bottom line of process.cwd() is also recorded here - the cwd dropped in the library is the directory where run actually runs.
    ...(options.scriptText === undefined ? {} : { scriptText: options.scriptText }),
    ...(options.name === undefined ? {} : { name: options.name }),
    ...(options.args === undefined ? {} : { args: options.args }),
    ...(options.scriptHash === undefined ? {} : { scriptHash: options.scriptHash }),
    ...(options.parentSessionId === undefined ? {} : { parentSessionId: options.parentSessionId }),
    ...(options.toolCallId === undefined ? {} : { toolCallId: options.toolCallId }),
    ...(options.resumedFrom === undefined ? {} : { resumedFrom: options.resumedFrom }),
    ...(options.launch === undefined ? {} : { launch: options.launch }),
    ...(options.importedCache === undefined ? {} : { importedCache: options.importedCache }),
    ...(options.inheritedTokens === undefined ? {} : { inheritedTokens: options.inheritedTokens }),
    cwd: options.cwd ?? process.cwd(),
  });
  // The control surface is tied as soon as it is constructed: run can be changed from the first event without having to wait for the child process to come up - the following one
  // The failed spawn path is also resolved by the engine, and the handle is still safe after that (the command's own settled decision is responsible for closing).
  options.control?.bind(engine);

  const maxOldSpaceSizeMb = options.maxOldSpaceSizeMb ?? DEFAULT_MAX_OLD_SPACE_MB;
  const cwd = options.cwd ?? process.cwd();
  const payload: ChildPayload = {
    lowered,
    // Actual parameters only cross the bounds once at startup (constant during the run life cycle).
    ...(options.args === undefined ? {} : { args: options.args }),
    // The run identity is the same as the actual parameters. The predecessor id uses the lineage pointer dropped into the library (the caller reads from the journal when resume
    // Read it back and then pass it in), so the script reads the same value during the second run and the second run.
    run: {
      id: runId,
      ...(options.resumedFrom === undefined ? {} : { resumedFrom: options.resumedFrom }),
    },
    // The upper limit of the heap comes with the payload entry file and only serves the argsPrefix path: there is no Node flag to pass on that path.
    // The entry file can only be set by best-effort yourself. The default path is taken into effect by the true flag, and the entry file is skipped when it sees the flag.
    maxOldSpaceSizeMb,
  };

  // The payload is limited to the command line: the Windows command line limit is 32,767 characters, and the entire lowered script is about 18 KB.
  // Just `spawn ENAMETOOLONG`. Written as an entry file,
  // argv leaves only one path, the length of which is independent of the script size.
  let child: ChildProcess;
  try {
    const entry = writeChildEntryFile({
      cwd,
      runId,
      source: renderChildEntry(payload, { runId }),
      ...(options.onWarning === undefined ? {} : { onWarning: options.onWarning }),
    });
    child = spawn(
      process.execPath,
      options.childSpawn === undefined
        ? [`--max-old-space-size=${maxOldSpaceSizeMb}`, entry.path]
        : [...options.childSpawn.argsPrefix, entry.path],
      {
        cwd,
        stdio: ["pipe", "pipe", "pipe"],
        // The desktop agent is run by the Electron Helper (process.execPath points to the Helper), while the CLI
        // ELECTRON_RUN_AS_NODE will be sanitized from its own env during startup. If you do not bring it explicitly, the child process will press the complete
        // Electron/Chromium application starts and gets stuck on GPU initialization - always silent and never exits, run gets stuck on run-started.
        // This variable is invalid under pure Node's execPath and has no side effects (same processing as official-plugin-runtime.ts).
        // Both spawn strategies must be carried: the desktop packaging state may also use the argsPrefix path.
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      },
    );
  } catch (cause) {
    // Node only converts EACCES/EAGAIN/EMFILE/ENFILE/ENOENT into error
    // event, the remaining spawn failed (ENAMETOOLONG, E2BIG...) **synchronous throw**. At this point the engine has been constructed and the journal line has been
    // running is dropped; letting the exception pop up directly will bypass the engine settlement - the registry is recorded as final, but the journal line is forever
    // running, subsequent resume_from was rejected by "has not settled yet". The entry file cannot be written (both directories are
    // Failure) in the same way. All resolved by the engine stopped (interrupted): Host side failure, can be resumed.
    const message = cause instanceof Error ? cause.message : String(cause);
    engine.stop(
      "interrupted",
      new WorkflowError("Interrupted", `Could not start the workflow sandbox process: ${message}`, {
        cause,
      }),
    );
    return engine.settled;
  }

  return bridge({ child, engine, runId, signal: options.signal, timeoutMs: options.timeoutMs });
}

/** Parse lowered body: `lowered` is preferred, otherwise lower `scriptText` (dirty script throws an error and does not start the child process). */
function resolveLowered(options: RunWorkflowOptions): string {
  if (options.lowered !== undefined) return options.lowered;
  if (options.scriptText === undefined) {
    throw new Error("runWorkflowScript: pass either scriptText or lowered");
  }
  const result = lowerWorkflowScript(options.scriptText);
  if (!result.ok || result.lowered === undefined) {
    const detail = result.diagnostics.map((d) => `${d.line}:${d.column} ${d.message}`).join("; ");
    throw new Error(
      `runWorkflowScript: the script failed compilation/analysis and is not run degraded: ${detail}`,
    );
  }
  return result.lowered.code;
}

interface BridgeDeps {
  child: ChildProcess;
  engine: WorkflowEngine;
  /** Only used for error text in abort normalization (the "interrupted" one should specify which run was shut down). */
  runId: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

/**
 * NDJSON bridging + lifecycle convergence. single-writer finalize: regardless of engine settlement, child process exit, timeout, or
 * When abort is reached, the first one to arrive wins, and then kills the child process and honors the result.
 */
function bridge(deps: BridgeDeps): Promise<RunSettlement> {
  const { child, engine, runId, signal, timeoutMs } = deps;

  // Mapping of local#N (child-local handle) → engine ActorId; stdio FIFO + synchronous create-actor handling guarantees
  // The map is ready before any ask that references a handle arrives.
  const actorMap = new Map<string, ActorId>();
  let stderr = "";
  let finalized = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reader: Interface | undefined;

  return new Promise<RunSettlement>((resolve) => {
    const finalize = (settlement: RunSettlement): void => {
      if (finalized) return;
      finalized = true;
      if (timer !== undefined) clearTimeout(timer);
      if (signal !== undefined) signal.removeEventListener("abort", onAbort);
      reader?.close();
      if (child.exitCode === null && child.signalCode === null) child.kill();
      resolve(settlement);
    };

    // Termination failures (script throw error/subprocess crash/timeout/protocol damage) are all run failures: handed over to the engine's public fail(),
    // By its first-wins settlement, driver-side cancellation on the fly ask, journal record failed + failure_json——run verdict
    // Owned by the engine, the journal does not diverge from the results seen by the caller. Child process cleanup is handled by finalize (via engine.settled).
    const failRun = (error: WorkflowError): void => {
      if (finalized) return;
      engine.fail(error);
    };
    // Host-side failure (sandbox crash/timeout/protocol damage): stopped (interrupted), can be resumed.
    const interruptRun = (message: string, cause?: unknown): void => {
      if (finalized) return;
      engine.stop(
        "interrupted",
        new WorkflowError("Interrupted", message, cause === undefined ? undefined : { cause }),
      );
    };

    // abort is the only "true cancellation": go to engine.stop(initiator) and settle stopped. initiator
    // `AbortController.abort(reason)` comes from: literal "model", amend path
    // `{ superseded: newRunId }` (successor id will be stored with the same reason), literal "interrupted" (host App
    // Close, see below), the rest are all "user".
    function onAbort(): void {
      if (finalized) return;
      const reason: unknown = signal?.reason;
      const supersededBy = readSupersededBy(reason);
      if (supersededBy !== undefined) {
        engine.stop("superseded", undefined, supersededBy);
        return;
      }
      // The host actively stops the run it owns (close() of run service). It is not user cancelled: Failed encoding with Interrupted dropped library, with timeout /
      // Sandbox crashes are in the same family - stopped(interrupted) can be resumed, while stopped(user) is read on the UI as
      // "The user pressed stop". The error text names the run and the cause, and the details page will interpret this line according to it the next time it is activated.
      if (reason === "interrupted") {
        engine.stop(
          "interrupted",
          new WorkflowError(
            "Interrupted",
            `dynamic workflow run ${runId} was interrupted: the owning session closed before the run settled`,
          ),
        );
        return;
      }
      engine.stop(reason === "model" ? "model" : "user");
    }

    // All settlements (complete/fail/stop/engine internal cap failure) emerge to finalize through engine.settled.
    void engine.settled.then(finalize);

    if (signal !== undefined) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }

    if (timeoutMs !== undefined) {
      timer = setTimeout(() => {
        interruptRun(
          `The workflow sandbox process exceeded its wall-clock timeout of ${timeoutMs}ms`,
        );
      }, timeoutMs);
      timer.unref?.();
    }

    child.stderr?.on("data", (chunk: Buffer) => {
      stderr = trimTail(stderr + chunk.toString("utf8"), STDERR_LIMIT);
    });
    // There may still be a response to be written after the child process exits: hang error monitoring on stdin to prevent EPIPE from causing uncaught exceptions.
    child.stdin?.on("error", () => undefined);

    reader = createInterface({ input: child.stdout! });
    reader.on("line", (line) => {
      if (line.trim().length === 0) return;
      let message: ChildMessage;
      try {
        message = JSON.parse(line) as ChildMessage;
      } catch (cause) {
        // Child process line JSON corruption: exposed instead of swallowed.
        interruptRun(
          `The workflow sandbox process emitted a line that is not valid NDJSON: ${line}`,
          cause,
        );
        return;
      }
      handleChildMessage(message, { engine, actorMap, child, failRun });
    });

    child.on("error", (error) => {
      interruptRun(`Could not start the workflow sandbox process: ${error.message}`, error);
    });

    child.on("close", (code, sig) => {
      if (finalized) return;
      // Child process exited but engine not settled: crashed/killed without complete. Attributed to stderr.
      const reason =
        stderr.trim().length > 0
          ? stderr.trim()
          : `The workflow sandbox process exited (code=${code}, signal=${sig}) before completing`;
      interruptRun(reason);
    });
  });
}

interface MessageDeps {
  engine: WorkflowEngine;
  actorMap: Map<string, ActorId>;
  child: ChildProcess;
  failRun: (error: WorkflowError) => void;
}

/** Distribute a child→parent message. ask/world-read asynchronously bridges to the engine and responds (with the latest budget). */
function handleChildMessage(message: ChildMessage, deps: MessageDeps): void {
  const { engine, actorMap, child, failRun } = deps;

  switch (message.kind) {
    case "create-actor": {
      // Synchronous processing: the mapping is established before any ask that refers to the handle (stdio FIFO prerequisite). createActor is purely synchronous,
      // If the run has been settled, an error will be thrown synchronously - there is no response channel at this time, and the run will be classified as a failure after capture (mostly a harmless ending race condition).
      try {
        const actorId = engine.createActor(
          message.siteId,
          message.name,
          message.persona as string | undefined,
        );
        actorMap.set(message.localId, actorId);
      } catch (cause) {
        failRun(
          cause instanceof WorkflowError
            ? cause
            : new WorkflowError("DriverError", `createActor failed at site ${message.siteId}`, {
                cause,
              }),
        );
      }
      return;
    }
    case "event":
      // Synchronous dispatch, consistent with log: the FIFO order of the event channel is load-bearing for both report and declare-artifact
      // (The journal of the parent process is what arrives, and a tagged report must be dropped later than its declaration),
      // Asynchronization decouples arrival order from journal order.
      if (message.type === "report") {
        engine.report(message.siteId, message.item, message.artifactId);
      } else if (message.type === "declare-artifact") {
        engine.declareArtifact(message.siteId, message.op, message.args);
      } else if (message.type === "phase-entered") {
        engine.enterPhase(message.name);
      } else {
        engine.log(message.message);
      }
      return;
    case "complete":
      if (message.ok) {
        engine.complete(message.value);
      } else {
        // The script throws an error: run failed (error details come from the sandbox).
        const err = message.error;
        failRun(
          new WorkflowError("DriverError", err?.message ?? "The workflow script threw an error", {
            cause: err?.stack ?? err?.name,
          }),
        );
      }
      return;
    case "request":
      handleRequest(message, { engine, actorMap, child, failRun });
      return;
    default: {
      const _exhaustive: never = message;
      void _exhaustive;
    }
  }
}

/** Bridge a host call that needs to be answered (ask / world-read / publish-artifact / hole) to the engine, and return the response after settling. */
function handleRequest(
  message: Extract<ChildMessage, { kind: "request" }>,
  deps: MessageDeps,
): void {
  const { engine, actorMap, child } = deps;

  const respond = (ok: boolean, value: unknown, error?: WorkflowError): void => {
    const response: ResponseMessage = {
      kind: "response",
      id: message.id,
      ok,
      ...(ok ? { value } : { error: toWireError(error) }),
    };
    // The child process may have exited (cancelled/failed to end): only write when writable, I/O races such as EPIPE are swallowed at this boundary (run is already settling).
    const stdin = child.stdin;
    if (stdin === null || !stdin.writable) return;
    stdin.write(`${JSON.stringify(response)}\n`, () => undefined);
  };

  let promise: Promise<unknown>;
  if (message.type === "ask") {
    const actorId = actorMap.get(message.actor ?? "");
    if (actorId === undefined) {
      // Missing mapping (should not happen: FIFO guarantee) - normalization to UnknownActor structured rejection, not silent.
      respond(
        false,
        undefined,
        new WorkflowError("UnknownActor", `Unknown subagent handle: ${message.actor}`),
      );
      return;
    }
    promise = engine.ask(message.siteId, actorId, message.instructions ?? "");
  } else if (message.type === "publish-artifact") {
    const op = message.artifactOp;
    if (op === undefined) {
      // The missing op is a wiring error (lowering always fill it in). **Do not program a default value**: one is treated as file
      // Markdown publishing, errors will appear far away from the point of failure. Normalized into structured rejection, the script is visible.
      respond(
        false,
        undefined,
        new WorkflowError(
          "DriverError",
          `publish-artifact request is missing artifactOp (site ${message.siteId})`,
        ),
      );
      return;
    }
    promise = engine.publishArtifact(message.siteId, op, message.args ?? []);
  } else if (message.type === "hole") {
    // Leave blank: The engine stops the promise under the site, and the main agent can only answer the `{code}` after it is released through fillHole in the control plane;
    // Before that, it was an in-flight request (docs/execution-engine.md "The vm cell").
    promise = engine.hole(message.siteId, message.name ?? "", message.prompt);
  } else {
    // op/args Transfer engine as is: Do not view this layer op, does not check arity (that is driver responsibilities). Missing args Normalized to an empty array,
    // Let the driver's argument validation loudly reject it instead of quietly coding a default value here.
    promise = engine.worldRead(message.siteId, message.op ?? "read", message.args ?? []);
  }

  promise.then(
    (value) => respond(true, value),
    (cause: unknown) => {
      const error =
        cause instanceof WorkflowError
          ? cause
          : new WorkflowError(
              "DriverError",
              cause instanceof Error ? cause.message : String(cause),
              { cause },
            );
      respond(false, undefined, error);
    },
  );
}

/** WorkflowError → Line form (code/violations/finalText is reserved for structured processing by sandbox script try/catch). */
function toWireError(error: WorkflowError | undefined): ResponseMessage["error"] {
  if (error === undefined) return { name: "Error", message: "unknown error" };
  const wire: NonNullable<ResponseMessage["error"]> = {
    name: error.name,
    message: error.message,
    code: error.code,
  };
  if (error.violations !== undefined) wire.violations = error.violations;
  if (error.finalText !== undefined) wire.finalText = error.finalText;
  return wire;
}

/** Keep the content within limit bytes at the end of the string (stderr is truncated). */
function trimTail(value: string, limit: number): string {
  if (Buffer.byteLength(value, "utf8") <= limit) return value;
  return value.slice(-limit);
}

/** When abort reason is `{ superseded: <runId> }`, the successor id is taken out; otherwise undefined is returned. */
function readSupersededBy(reason: unknown): string | undefined {
  if (typeof reason !== "object" || reason === null) return undefined;
  const value = (reason as { superseded?: unknown }).superseded;
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
