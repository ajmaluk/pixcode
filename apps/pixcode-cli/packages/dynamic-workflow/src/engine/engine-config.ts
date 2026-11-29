/**
 * Engine build configuration ({@link EngineConfig}). The definition is moved from engine.ts to this file: that file is linked to oxlint
 * max-lines upper limit (400 lines), and this configuration is a pure type and is only read once by the constructor. The public side remains unchanged - engine.ts
 * Export it in place, and the reference paths of src/index.ts and harness will remain unchanged.
 */

import type { RunLaunchConfig } from "./engine-launch.js";
import type { AskSpec, Caps, ImportedRunCache, ValidateFn, WorkflowDriver } from "./types.js";

/** Engine construction configuration. */
export interface EngineConfig {
  runId: string;
  driver: WorkflowDriver;
  caps: Caps;
  /**
   * Static specification (typed + schema) per ask site. **Must cover every ask site in the script**——
   * The site table and schema synthesis are from the same compilation, so the absence can only be a wiring error, and the engine handles it as a hard error
   * (MissingAskSpec). Untyped sites should be explicitly marked as `{ typed: false }`.
   */
  askSpecs: ReadonlyMap<string, AskSpec>;
  /** Injected schema validator (core does not import schema implementation). */
  validate: ValidateFn;
  /**
   * Site → compile-time table of birth phase names (`collectSitePhases`, docs/execution-engine.md "Identity: sites,
   * "ordinals, phases"). **lexical priority** when casting an instance: if the site is in the table, it will poke the stage in the table, if it is not in the table (it is called in two places)
   * helper, calls before the first tag, old compiled products) only return the tag most recently passed by the script. Absent equals an empty list.
   */
  sitePhases?: ReadonlyMap<string, string>;
  /** run metadata (dropped into dwf_run, only written during this createRun; records will not be overwritten during resume). */
  scriptText?: string;
  /**
   * The display name of run (optional `input.name` of `CreateWorkflow`). The engine does not read it, only when building run
   * `scriptText` is dropped into the library together - the host's enumeration labels the run according to it. See {@link RunRecord.name}.
   */
  name?: string;
  /**
   * A hash of the script text. Compare it with the value in the journal record when resume: If both sides are present and different, this resume will be rejected.
   * (V1 resume is only effective for scripts that are byte-for-byte identical).
   */
  scriptHash?: string;
  /**
   * The actual parameters of this run (verified and backfilled). The engine does not read it and only drops it with `scriptText` when building the run;
   * The injection on the sandbox side uses the spawn payload of the harness without going through the engine. See {@link RunRecord.args}.
   */
  args?: Record<string, unknown>;
  parentSessionId?: string;
  cwd?: string;
  /**
   * The CreateWorkflow tool call id that initiated the run (see {@link RunRecord.toolCallId}).
   * The engine doesn't read it, it's just dropped in createRun along with the rest of the metadata.
   */
  toolCallId?: string;
  /**
   * Which predecessor run this run is revised from (see {@link RunRecord.resumedFrom}). The engine doesn't read it,
   * Only the rest of the metadata is dropped in createRun - the import cache is built in the run service, not in the core.
   */
  resumedFrom?: string;
  /**
   * The anchor point for the round that initiated the run. The engine doesn't read it and only builds run that life
   * Immediately after the first `run-started`, record a `run-launched`; when resume hits an existing row, it will not be recorded (the anchor point is unique across the life cycle).
   * `phaseNames` follows the anchor point: the phase table declared by the script is also not read by the engine, but only dropped in the journal. `phaseAlongside`
   * Align it with it by position (the subscript points to the same table), the same car and the same rules.
   * `subagentModel` also has the same car: the selection of this run subagent (standard picker string), the engine also does not read - the entire model surface
   * On the host side (bootstrap's workflow-actor-model.ts), the host reads it back from this event, zero SQL.
   * `scriptPath` is the same as the car: which file (absolute path) the script of this run comes from, the engine does not read it, the host starts from this event
   * Read it back to the model surface.
   */
  launch?: RunLaunchConfig;
  /**
   * The starting point of usage when building a run: the `spentTokens` of the predecessor run. amend path given, new submit absent (= starting from scratch),
   * The resume path is useless - when an existing row is hit, the usage is restored from the row.
   *
   * The semantics is "this run reports the cost of the entire lineage": the number of each predecessor is already a cumulative value, so the chain revision
   * Summing by construction, no one needs to walk the `resumed_from` chain. No more money will be added if the cache is hit (the account is in this inherited value),
   * Only the current live turn will be added.
   */
  inheritedTokens?: number;
  /**
   * amend-resume's import cache ({@link ImportedRunCache}). **Pure Data Injection** - The core therefore remains
   * Deterministic state machine with zero I/O: reading the predecessor journal, walking the `resumed_from` chain, and parsing the transcription source, all occur in
   * run service, the engine only gets a built table and sorts it according to the runtime identity (actor name + persona,
   * `{op,args}` content + appearance order) comparison. Absence means that this is not a revised continuation.
   */
  importedCache?: ImportedRunCache;
  /**
   * Clock injection. The core itself does not read the clock; the only reader is the blank (docs/execution-engine.md "Holes") - the dwell time
   * `since` and the completion time `filledAt` are observation values ​​for readers to calculate "how long they have waited" and do not involve any decision-making or progress.
   * inputHash, replay do not compare to it. Default `Date.now`; test injects settings.
   */
  now?: () => number;
}
