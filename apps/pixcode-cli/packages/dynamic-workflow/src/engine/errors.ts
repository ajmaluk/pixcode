/**
 * Structural errors of the engine (docs/execution-engine.md "Errors are first-class"): stable error codes,
 * Its serializable form, and the {@link WorkflowError} itself thrown across Boundary A.
 *
 * The reason for being a separate file is the same as run-terminal.ts: types.ts has reached the 400-line limit of oxlint, and this family
 * Highly self-sufficient - it only relies on the schema's `Violation` and final state specification, and does not rely on anything else in the vocabulary.
 * As usual, consumers still fetch from types.ts (and then export it as is), so the import path does not need to be changed at all.
 */

import type { Violation } from "../schema/types.js";
import type { ProviderStopDetails } from "./run-terminal.js";

/**
 * Stable error code. Distinguish between node-level (rejecting the promise of a single ask) and run-level (failing the entire run):
 * - node level: ValidationFailed / ResultNotSubmitted / DriverError / Cancelled / ContextLimit /
 *   WorldReadCapExceeded - A world read exceeds the upper limit of its op (`files.grep`: 2000 hits or
 *   256KB serialized, first come first served; `git.diff`: 512KB; see `facade/world-read-caps.ts`). It is node level
 *   Instead of run level, relying on **Channel Denied** rather than severity: world read returns a script that can `catch`
 *   promise, so "narrowing the pattern or adding a glob" is a real way for scripts to go. Also deliberately **not** folding in
 *   DriverError - The upper limit is that the script can rewrite its own contract, and the matching message text distinguishes the two,
 *   That's what this union type exists to prevent.
 * - run level: InputHashMismatch / UnknownActor / MissingAskSpec /
 *   DuplicateActorName—createActor twice in the same run gets the same **non-null** effective name
 *   (Effective name = `spec.name` after normalizePersona, persona.name overrides the name argument). rule pair
 *   **All** runs take effect not just revision runs: named actors are amend-resume cached imported identity keys, while any
 *   run are potential precursors for future revisions. Duplicate names in the precursors will cause import matching ambiguity (docs/execution-engine.md
 *   "Named Uniqueness (Engine)" line). Anonymous (name absent or empty string) is not checked or banned - the price is that it is not eligible for caching.
 *   There is a compile-time courtesy diagnosis (analysis/actor-names.ts) for duplicate literal names, but dynamic names can only be checked at runtime.
 *   So this is the real door.
 *   ReportCapExceeded - A run exceeds 65,536 reports, a single item serialization exceeds 1 MiB, or all items exceed 1 GiB
 *   (See `facade/report-caps.ts`). It is run level instead of node level, which is the same as WorldReadCapExceeded above.
 *   The demarcation is the same, but the conclusion is opposite: `report` returns `void`, the script has no catch channel, and there is nowhere to put it except run.
 *   That's why these two numbers must be so wide that no reasonable script can ever touch them - the script author can't write a recovery path.
 *   Also deliberately not folded into DriverError: the upper limit is the contract against which scripts can rewrite themselves.
 * - Construction period (run has not started yet, the engine constructor throws synchronously): ScriptHashMismatch
 * - Host level (**Engine never produces**): Interrupted - the process owning the run is gone before settlement, and the host will
 *   During the next construction, the line that converges will always stop at the running record (`bootstrap/src/app/dynamic-workflow-run-service.ts`
 *   Orphan convergence, desktop measured bug 2026-08-19). It must be **standalone code** and not reused DriverError: script
 *   If you throw an error yourself, it will also be encoded as DriverError (`dynamic-workflow-runtime/src/harness.ts:311`). If the two have the same code,
 *   "The process was killed" and "the script really failed" can only be distinguished by the message text - and this is what this union type wants to avoid.
 *   ProviderStop - A subagent (or tool-side) model request hits a **deterministic** model-side error (authentication failure,
 *   The model is not in the package, the quota is exhausted..., the policy table in docs/execution-engine.md), the driver lets
 *   run stops with `stopped(provider)` instead of failing the node; structured details in `providerStop`. it is host level
 *   Another one: the engine is only dropped in `stop("provider", error)` as is.
 * The code here will always be used for process judgment and will never match error text.
 */
export type WorkflowErrorCode =
  | "ValidationFailed"
  | "ResultNotSubmitted"
  | "DriverError"
  | "WorldReadCapExceeded"
  | "Cancelled"
  | "ContextLimit"
  | "ReportCapExceeded"
  | "InputHashMismatch"
  | "UnknownActor"
  | "MissingAskSpec"
  | "DuplicateActorName"
  | "ScriptHashMismatch"
  | "Interrupted"
  | "ProviderStop"
  // —————————— User interface product (docs/dynamic-workflow/authoring.md "Publishing content") ————————————
  // ⚠ Terminology: This batch of artifacts are all **user-side products** (outputs released by the script for users to see), and
  // `RunSettlement.artifact` (the top-level return value) is irrelevant.
  //
  // The channel is split by **member family**, which is the same argument as the WorldReadCapExceeded / ReportCapExceeded boundary:
  // Content members (`file`/`markdown`) return promise, and the script can be caught, so it is rejected at the node level; preset members
  // Returning void, there is nothing to reject into, so the same thing is true for failRun in that family. Three driver side
  // The code (Missing/Outside/TooLarge/StoreUnavailable) can only come from content members, so it is always at the node level.
  | "ArtifactSourceMissing"
  | "ArtifactPathOutsideWorkspace"
  | "ArtifactTooLarge"
  | "ArtifactStoreUnavailable"
  | "ArtifactVersionCapExceeded"
  | "ArtifactKindMismatch"
  | "ArtifactCapExceeded"
  | "ArtifactSpecInvalid"
  | "ArtifactRedeclared"
  | "ArtifactUndeclared"
  // The second id wants to be the primary (docs/dynamic-workflow/authoring.md "Ids, tags and versions"): the content member is node-level rejection,
  // The preset member is failRun - the same line of demarcation as above.
  | "ArtifactPrimaryConflict";

/**
 * Structured alignment where values ​​do not match (which side changed). The value in the record is `expected`, and the value passed in this time is `got`.
 * What you need to check for resume rejections is these two values, rather than picking them out from the message - Process Judgment and Display
 * Neither should rely on error text.
 */
export interface WorkflowErrorMismatch {
  expected: string;
  got: string;
}

/** The serializable form of the error falls into journal (dwf_node.error_json / dwf_run.failure_json). */
export interface WorkflowErrorJson {
  code: WorkflowErrorCode;
  message: string;
  violations?: Violation[];
  finalText?: string;
  mismatch?: WorkflowErrorMismatch;
  /** Only present when `code === "ProviderStop"`. */
  providerStop?: ProviderStopDetails;
}

/**
 * Structured error thrown across Boundary A. With stable code and optional violations / finalText / mismatch,
 * Make the script side try/catch and the upper layer process according to the structure without relying on string matching.
 */
export class WorkflowError extends Error {
  readonly code: WorkflowErrorCode;
  readonly violations?: Violation[];
  readonly finalText?: string;
  readonly mismatch?: WorkflowErrorMismatch;
  readonly providerStop?: ProviderStopDetails;

  constructor(
    code: WorkflowErrorCode,
    message: string,
    extra?: {
      violations?: Violation[];
      finalText?: string;
      mismatch?: WorkflowErrorMismatch;
      providerStop?: ProviderStopDetails;
      cause?: unknown;
    },
  ) {
    super(message);
    this.name = "WorkflowError";
    this.code = code;
    if (extra?.violations !== undefined) this.violations = extra.violations;
    if (extra?.finalText !== undefined) this.finalText = extra.finalText;
    if (extra?.mismatch !== undefined) this.mismatch = extra.mismatch;
    if (extra?.providerStop !== undefined) this.providerStop = extra.providerStop;
    if (extra?.cause !== undefined) (this as { cause?: unknown }).cause = extra.cause;
  }

  /** Convert to serializable form and drop journal. */
  toJSON(): WorkflowErrorJson {
    const json: WorkflowErrorJson = { code: this.code, message: this.message };
    if (this.violations !== undefined) json.violations = this.violations;
    if (this.finalText !== undefined) json.finalText = this.finalText;
    if (this.mismatch !== undefined) json.mismatch = this.mismatch;
    if (this.providerStop !== undefined) json.providerStop = this.providerStop;
    return json;
  }

  /** Rebuild from journal records (used when replay hits a failed node). */
  static fromJSON(json: WorkflowErrorJson): WorkflowError {
    return new WorkflowError(json.code, json.message, {
      violations: json.violations,
      finalText: json.finalText,
      mismatch: json.mismatch,
      providerStop: json.providerStop,
    });
  }
}
