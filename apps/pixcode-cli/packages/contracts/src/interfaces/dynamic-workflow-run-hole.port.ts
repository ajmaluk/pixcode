// ============================================================
// Dynamic Workflow Run Port - Reading and completion of the blank (hole) surface
// ============================================================
// Removed from dynamic-workflow-run.port.ts (oxlint max-lines 400 lines), follow the example of retune
// (dynamic-workflow-run-retune.port.ts): The blank entries on the snapshot, the requests and results of `fillHole` live here, the port
// The method itself is still on DynamicWorkflowRunPort; the public name remains unchanged, and the main port file `export type *` is exported again.
// spec: docs/dynamic-workflow/launch.md "The `FillWorkflowHole` tool";
// apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Holes".

import type { SessionId, ToolCallId } from "./shared.js";
import type { TraceContext } from "../tracing/tracer.js";

/**
 * The shadow of a blank space on the snapshot (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "The run snapshot"):
 * By `hole-reached` / `hole-filled` events plus the parking table projection in engine memory - **`waiting` only when the engine says it is waiting**
 * Established (there is no promise waiting after the process dies, relying on events alone will report a blank that no one asks as waiting), `filled` comes from the event.
 * When there are zero entries, the whole field is absent, ≤32.
 *
 * `line` / `before` / `after` are the three things to be read by the blank notification (core's progress emitter): the blank call line in the draft,
 * The stage names before and after it all come from the compiled product; if it cannot be read, the notice will omit that sentence. The draft path is not here - it is
 * The `scriptPath` of the snapshot.
 */
export interface DynamicWorkflowRunHole {
  /** Leave blank site id (`hole#21b40fca`, name key); `fillHole` only recognizes it. */
  siteId: string;
  /** The serial number of this place (the same site can be reached multiple times in the loop). */
  ordinal: number;
  /** Leave blank the literal name. */
  name: string;
  /** The original text of the type actual parameter (`Verdict`) is written according to the script. */
  type: string;
  state: "waiting" | "filled";
  /** Arrival time (epoch ms); present when `waiting` is present. */
  since?: number;
  /** Completion time (epoch ms); present when `filled` is present. */
  filledAt?: number;
  /** Complete its session (`parentSessionId` requested by `fillHole`). */
  filledBy?: string;
  /** Leave blank the line number (starting from 1) in the run draft where the call is made. */
  line?: number;
  /** Leave blank the previous stage name. */
  before?: string;
  /** The name of the stage left blank. */
  after?: string;
}

/**
 * {@link DynamicWorkflowRunPort.fillHole} request (docs/dynamic-workflow/launch.md "The `FillWorkflowHole`
 * tool"; engine documentation "The fill service's checks"). `body` is the **statement** of the blank function body, byte by byte; splicing, compilation,
 * Site stability checks and draft rewriting are all on the port implementation side.
 */
export interface DynamicWorkflowRunFillHoleRequest {
  runId: string;
  /** Leave blank site id (`hole#21b40fca`, name key). */
  holeId: string;
  body: string;
  /** Completed sessions, fall into `hole-filled.filledBy`. */
  parentSessionId?: SessionId | string;
  /** Initiate the FillWorkflowHole tool call for this completion. */
  toolCallId?: ToolCallId | string;
  trace: TraceContext;
}

/**
 * Complete the structured reasons for rejection. The four pairs of models are four different next steps: change the run id / look at the status of the run (if stopped, first
 * ResumeWorkflowRun) / Change the fill file and submit `path` / Don’t change anything, this is a host fault.
 */
export type DynamicWorkflowRunFillHoleRefusalReason =
  /** There is no such run in the journal. */
  | "run_not_found"
  /** The run is not flying, or the blank is not what it is waiting for (has been filled in, not yet arrived, unknown id); message indicates which type it is. */
  | "hole_not_waiting"
  /** Not valid scriptable; `diagnostics` present. Nothing was spelled out, nothing was memorized, nothing was left blank, still waiting. */
  | "compile_failed"
  /** A valid script has been written to change the number of an existing site: the numbering rule of the analyzer is broken, which is a fault of the host rather than the model; the blank is still waiting. */
  | "fill_ids_unstable";

/**
 * A complete diagnosis. When `inFill` is true, `line` / `column` is the coordinate in the **function body** (the segment that is spelled in), otherwise it is
 * Script coordinates - where the tool layer anchors it to the fill file or run's draft.
 */
export interface DynamicWorkflowRunFillHoleDiagnostic {
  line: number;
  column: number;
  message: string;
  code: number;
  inFill: boolean;
}

/**
 * Structured results of `fillHole`. When successful, `scriptText` is a **valid script** (the one that has been spelled into the function body and has been dropped into the library),
 * The tool layer casts display from it; `scriptPath` is a draft of run (which has been rewritten in place into a valid script; when run originally had no draft
 * Cast by the implementation); `phasesAdded` is the phase name brought by the function body.
 */
export type FillWorkflowHoleResult =
  | { ok: true; phasesAdded: string[]; scriptPath?: string; scriptText: string }
  | {
      ok: false;
      reason: DynamicWorkflowRunFillHoleRefusalReason;
      message: string;
      diagnostics?: DynamicWorkflowRunFillHoleDiagnostic[];
    };
