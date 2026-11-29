// ============================================================
// run-launched: The host metadata of the run round → event
// ============================================================
// The engine does not read these metadata (anchors, stage tables, parallel tables, sub-agent selection), and only builds the run immediately following the first entry.
// `run-started` is transcribed verbatim once (engine.ts). The structure is separated into modules, and engine.ts and types.ts are left in
// Within the lint limit of 400 lines - they are files that grow on both sides.

import type { RunEvent } from "./types.js";

/**
 * The host metadata (EngineConfig.launch) that accompanies `run-launched` when the run is initiated: anchor `inputId`,
 * The phase table `phaseNames` declared by the script, the `phaseAlongside` aligned with it by position, and the selection of this run subagent
 * `subagentModel` and permission mode `subagentPermissionMode`, the model binding table named by the script `modelBindings`, the script comes from
 * Which file `scriptPath`, and leave the subscript table `holes` blank. None of the eight engines can read it - see the field semantics in types.ts
 * Comments for `run-launched`.
 */
export interface RunLaunchConfig {
  inputId: string;
  phaseNames?: string[];
  subagentModel?: string;
  /** The model name (verbatim) of the script rollout → specification string (docs/dynamic-workflow/launch.md "Models the script names"). */
  modelBindings?: Record<string, string>;
  /**
   * Permission mode of this run subagent (docs/dynamic-workflow/launch.md "Permissions inside a run"):
   * The name of the permission mode that initiated the session. If the engine does not read it, write it down as an opaque string; the host will verify it when reading it back.
   */
  subagentPermissionMode?: string;
  /** The absolute path of this run script file (docs/dynamic-workflow/launch.md "Script files"). */
  scriptPath?: string;
  phaseAlongside?: number[][];
  /** The blank subscripts in `phaseNames` are not completed (docs/execution-engine.md "Holes"), which is the same as the car. */
  holes?: number[];
}

/**
 * Transcribe launch metadata to `run-launched`. Unset keys are **absent** instead of being completed with an undefined value: read side
 * (Three states and projections of AmendWorkflow) Treat "not set" and "set empty" as two different things.
 */
export function runLaunchedEvent(
  launch: RunLaunchConfig,
  origin: { toolCallId?: string | undefined; parentSessionId?: string | undefined },
): RunEvent {
  const {
    inputId,
    phaseNames,
    subagentModel,
    subagentPermissionMode,
    modelBindings,
    scriptPath,
    phaseAlongside,
    holes,
  } = launch;
  return {
    type: "run-launched",
    inputId,
    ...(origin.toolCallId === undefined ? {} : { toolCallId: origin.toolCallId }),
    ...(origin.parentSessionId === undefined ? {} : { parentSessionId: origin.parentSessionId }),
    ...(phaseNames === undefined ? {} : { phaseNames }),
    ...(subagentModel === undefined ? {} : { subagentModel }),
    ...(subagentPermissionMode === undefined ? {} : { subagentPermissionMode }),
    ...(modelBindings === undefined ? {} : { modelBindings }),
    ...(scriptPath === undefined ? {} : { scriptPath }),
    ...(phaseAlongside === undefined ? {} : { phaseAlongside }),
    ...(holes === undefined ? {} : { holes }),
  };
}
