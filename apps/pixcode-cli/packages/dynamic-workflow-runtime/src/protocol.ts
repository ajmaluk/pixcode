/**
 * NDJSON wire protocol (transfer encoding for Boundary A).
 *
 * Newline-delimited JSON communication on stdio is used between the sandbox process and the parent harness process. This module is the **only true source**,
 * Describe the types and fields of each message; mirror these in pure handwriting in the child process source code (embedded string in child-source.ts)
 * Shape - it cannot import this module (run through the `toString()` embedded entry file), so both places must be changed together. The parent process side directly
 * Importing these types ensures that the bridge code is strictly typed.
 *
 * Direction agreement:
 *   child → parent: create-actor (fire and forget) / request (ask/world-read/publish-artifact/hole, response required) /
 *                   event(log, report, declare-artifact)/complete
 *   parent → child: response (respond to request and carry the latest budget snapshot)
 *
 * Why create-actor doesn't go request/response: Boundary A requires `createActor` **synchronous** return handle. The child process cannot wait for a round-trip for synchronous return, so it creates a synchronous
 * child-local handle (`local#N`) and forget a create-actor, the parent process is processing according to the FIFO order of stdio
 * The mapping of local→engine ActorId is done before any ask referencing this handle (the parent process's create-actor handling is purely synchronous).
 */

import type { ArtifactContentOp, ArtifactPresetOp, WorldReadOp } from "@pixcode/dynamic-workflow";

// ————————————————————————————————————————————————————————————————
// Wrong structured line pattern
// ————————————————————————————————————————————————————————————————

/**
 * Boundary-crossing error patterns. The rejection of ask (WorkflowError) crosses the boundary, and the child process rebuilds a band in the sandbox accordingly.
 * Error of `code`/`violations`/`finalText`, so that the script's try/catch can be processed according to the structure.
 * Model-side errors are no longer out of bounds: they are either retried within the runtime,
 * Either the entire run stops and the script never sees it.
 */
export interface WireError {
  name: string;
  message: string;
  code?: string;
  violations?: unknown[];
  finalText?: string;
  stack?: string;
}

// ————————————————————————————————————————————————————————————————
// child → parent
// ————————————————————————————————————————————————————————————————

/** Create actors synchronously: fire and forget, the parent process establishes local→ActorId mapping according to FIFO before subsequent ask. */
export interface CreateActorMessage {
  kind: "create-actor";
  localId: string;
  siteId: string;
  name?: string;
  persona?: unknown;
}

/**
 * Host calls to respond to: ask, world-read, or release of content product.
 *
 * The two families of products part ways here: the content members (`file`/`markdown`) are
 * Effect, the script awaits it and can catch its rejection, so it uses request/response; the preset members are declared and returned
 * void, take the event channel below.
 */
export interface RequestMessage {
  kind: "request";
  id: string;
  /**
   * `hole`: The script reaches an uncompleted blank (docs/execution-engine.md "Holes"). The parent process stops it through the engine,
   * Until the main agent completes it, then respond with `{code}`; the parked branch is an in-flight request, the sibling branches will still run, and the stall detection will not sound.
   */
  type: "ask" | "world-read" | "publish-artifact" | "hole";
  siteId: string;
  /** ask exclusive: child-local actor handle. */
  actor?: string;
  /** ask exclusive: command text. */
  instructions?: string;
  /** hole exclusive: the literal name of a blank space. */
  name?: string;
  /** hole exclusive: Prompt for the main agent (cut to 4000 characters before engine recording). Absence means the author did not write. */
  prompt?: string;
  /** Exclusive to world-read: op (the vocabulary is derived from the world-read registry, adding primitives does not change this file). */
  op?: WorldReadOp;
  /**
   * publish-artifact Exclusive: op for content members. **Deliberately split `op` into two fields** instead of widening `op` into
   * The union of two vocabularies: after widening, the parent process gets a value that must be narrowed again when dispatched, and the basis for narrowing
   * There's only `type` - that's exactly what the two fields represent. With two registration forms and two fields, no one has to guess.
   */
  artifactOp?: ArtifactContentOp;
  /**
   * Exclusive to world-read: **positional argument group**. lowering packages the actual parameters of the script call point as they are, and transparently transmits them as they are in this layer.
   * The arity and checksum belong to the driver.
   * Single-argument `arg?: string` cannot support multi-parameter/no-parameter ops (`files.grep(pattern, glob?)`, `git.status()`).
   */
  args?: unknown[];
}

/**
 * Events that occur and are forgotten are judged by `type`. None of the three require a response, but the **durability is different**: `log` will only lose one line if it is lost.
 * Gossip, if `report` is lost, it will lose a discovery (the parent process will drop it into the journal), so the FIFO order of the event channel is correct.
 * The report is load-bearing - what the parent process journals is what arrives.
 *
 * `declare-artifact` is on the same channel as the report, and **must** be so: a tagged report is only on the
 * Its artifact declaration is only valid after it has reached the parent process (otherwise the engine fails the entire run with `ArtifactUndeclared`).
 * In the script, the declaration comes first and the report comes after, and the same FIFO ensures that the parent process also sees them in this order. Change the statement to
 * The request that needs to be answered cannot improve this, it will only make a facade member that returns void synchronously wait one more time out of thin air.
 */
export type EventMessage =
  | LogEventMessage
  | ReportEventMessage
  | DeclareArtifactEventMessage
  | PhaseEnteredEventMessage;

/**
 * Control flow passes through a `phase("…")` marker. Take the event channel: the script never awaits it; there is no site, no journal, and the parent process only lets the engine send one
 * `phase-entered`. The order of arrival is still load-bearing - "Go to B first and then dispatch the ask in B" is the basis for lighting up the timeline.
 */
export interface PhaseEnteredEventMessage {
  kind: "event";
  type: "phase-entered";
  /** The author's original word, lowering, has been stripped of both ends. */
  name: string;
}

/** Progress message: No site, no journal dropped. */
export interface LogEventMessage {
  kind: "event";
  type: "log";
  message: string;
}

/**
 * An intermediate result. Go the event channel instead of request/response because the script never awaits it; but unlike `log`,
 * The parent process will put it into a row `dwf_node` by `siteId` × ordinal.
 */
export interface ReportEventMessage {
  kind: "event";
  type: "report";
  siteId: string;
  item: unknown;
  /**
   * Product tag (`report(item, "perf")`): Which preset product is fed to this item at the same time. Absence means no label
   * (JSON.stringify will throw away the entire undefined key, so the line is "there is no such key").
   */
  artifactId?: string;
}

/**
 * A declaration of a prefab artifact (`artifact.chart`, etc.). Take the event channel instead of request/response because
 * The facade member returns void synchronously—the script never awaits it. The parent process drops a line by `siteId` × ordinal
 * `dwf_node` (except for idempotent repeated declarations), so the arrival order of this message is also load-bearing (see {@link EventMessage}).
 */
export interface DeclareArtifactEventMessage {
  kind: "event";
  type: "declare-artifact";
  siteId: string;
  op: ArtifactPresetOp;
  /** Position actual parameter group (`[id, spec]`), lowering is packaged as it is, and this layer is transparently transmitted as it is. */
  args: unknown[];
}

/** Script execution termination: top-level artifact or error thrown. */
export interface CompleteMessage {
  kind: "complete";
  ok: boolean;
  value?: unknown;
  error?: WireError;
}

/** All messages of child → parent. */
export type ChildMessage = CreateActorMessage | RequestMessage | EventMessage | CompleteMessage;

// ————————————————————————————————————————————————————————————————
// parent → child
// ————————————————————————————————————————————————————————————————

/** A response to a request. */
export interface ResponseMessage {
  kind: "response";
  id: string;
  ok: boolean;
  value?: unknown;
  error?: WireError;
}

/** All messages of parent → child. */
export type ParentMessage = ResponseMessage;

/**
 * The initial payload of the child process. As a JSON literal embedded in the entry file (`renderChildEntry` of child-source.ts),
 * No longer via argv/base64: Windows command line limit of 32,767 characters.
 */
export interface ChildPayload {
  /** lowered script's async function body (free identifier only `__host`). */
  lowered: string;
  /**
   * The actual parameters of this run are injected into the sandbox and become the **frozen** `args` global (lowering reads the `args` in the script
   * rewritten as `__host.args`).
   *
   * It only crosses the bounds once during spawn and is not updated after that - the actual parameters are constant throughout the life cycle of the run. Absence is interpreted as
   * `{}`: inline run and old journal
   * All lines go this way, so `args.x` in the script is always a valid property read and not a crash.
   */
  args?: Record<string, unknown>;
  /**
   * The identity of this run is injected into the sandbox and becomes the **frozen** `run` global (lowering reads and rewrites `run` in the script to
   * `__host.run`). `resumedFrom` is the predecessor of the revision. Run id: resume is read back from the journal by the caller.
   * The same value in both worlds - if the script spells it into the ask command, changing the value will cause the replay hash of the same run to not match.
   */
  run: { id: string; resumedFrom?: string };
  /**
   * Heap limit (MB). **Only takes effect in the argsPrefix (SEA from re-exec) path**: Unable to upload on that path
   * `--max-old-space-size`, the entry file uses `v8.setFlagsFromString` when the flag cannot be seen in `execArgv`
   * best-effort. The default path is taken into effect by the real Node flag. If the entry file sees the flag, it will skip this field.
   * The effect is not guaranteed (V8 may no longer ignore flags that have been consumed during the startup period), and is recorded as a SEA limit.
   */
  maxOldSpaceSizeMb?: number;
}
