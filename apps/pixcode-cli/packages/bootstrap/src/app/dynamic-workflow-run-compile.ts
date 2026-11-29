// ============================================================
// "Compile once": A ts.Program feeds the site table, schema synthesis and lowering at the same time
// ============================================================
// Removed from dynamic-workflow-run-submit.ts (max-lines gate): submit / amend uses compileOnce, resume first uses the same
// Program takes the diagnosis (boundedResumeDiagnostics) and hands it to compileProgram. Pure compilation, without touching the registry or journal.

import { createHash } from "node:crypto";
import {
  buildAskSpecs,
  collectSites,
  collectWorldRunCommands,
  createWorkflowProgram,
  collectPhaseNames,
  collectSitePhases,
  deriveActorSubmitProfiles,
  interpret,
  lowerWorkflow,
  projectControlFlow,
  synthesizeAskSchemas,
  type CompileDiagnostic,
  type SiteTable,
  type WorkflowProgram,
} from "@pixcode/dynamic-workflow";
import { projectSiteGraph } from "@pixcode/dynamic-workflow/projections";
import { compiledHolesOf } from "./dynamic-workflow-run-holes.js";
import type { CompiledDynamicWorkflowScript } from "./dynamic-workflow-run-launch.js";

/**
 * Compile once: a ts.Program simultaneously feeds site tables, schema synthesis and lowering.
 *
 * The dirty script fails hard here and **does not build run**: the handler only calls submit when `ok`, so the dirty script that goes here
 * It could only be a wiring error. The defensive check reads the program diagnosis of the same compilation and does not start a second Program
 * (That would break "compile once"). resume uses the same function to reorganize the original text in the journal - byte-identical
 * The script must re-pass the same set of checks.
 */
export function compileOnce(scriptText: string): CompiledDynamicWorkflowScript {
  return compileProgram(scriptText, createWorkflowProgram(scriptText));
}

/** Resume rejects the upper limit of diagnosis in the copy (the same magnitude as compile_failed started directly by the hub). */
const RESUME_DIAGNOSTICS_MAX_CHARS = 2000;

/** Human-readable diagnosis of compile_failed: one `L:C message` per line, bounded overall. */
export function boundedResumeDiagnostics(runId: string, diagnostics: CompileDiagnostic[]): string {
  const body = [
    `The stored script of run ${runId} no longer compiles against the current workflow facade:`,
    ...diagnostics.map(
      (diagnostic) => `L${diagnostic.line}:C${diagnostic.column} ${diagnostic.message}`,
    ),
  ].join("\n");
  return body.length > RESUME_DIAGNOSTICS_MAX_CHARS
    ? `${body.slice(0, RESUME_DIAGNOSTICS_MAX_CHARS - 1)}…`
    : body;
}

/**
 * The second half of compileOnce: doing site table/schema synthesis/lowering on the **already built** Program. resume first use the same
 * If Program retrieves the diagnosis and submits it here, it will still be "compiled once" (Program caches its own diagnosis and will not recalculate it if it is reread).
 */
export function compileProgram(
  scriptText: string,
  workflow: WorkflowProgram,
  /**
   * Site tables that have already been collected (the completion service collects them once before the stability review, so there is no need to go through it again on the same Program).
   * Absence is collected here.
   */
  collected?: SiteTable,
): CompiledDynamicWorkflowScript {
  const diagnostics = [
    ...workflow.program.getSyntacticDiagnostics(),
    ...workflow.program.getSemanticDiagnostics(),
  ];
  if (diagnostics.length > 0) {
    throw new Error(
      `dynamic workflow submit received a script that does not typecheck (${diagnostics.length} diagnostics); no run was created`,
    );
  }

  const table = collected ?? collectSites(workflow);
  const { diagnostics: schemaDiagnostics, schemas } = synthesizeAskSchemas(workflow, table);
  if (schemaDiagnostics.length > 0) {
    throw new Error(
      `dynamic workflow submit received a script with unsupported ask result types: ${schemaDiagnostics
        .map((diagnostic) => `L${diagnostic.line}:C${diagnostic.column} ${diagnostic.message}`)
        .join("; ")}`,
    );
  }
  // The authorization interface of world.run is the compile-time literal (9003) + confirmation window display; the driver no longer holds another command set for review
  // (workflow-world-read.ts file header item 2). The non-literal cmd has been blocked in the analyze phase of the handler;
  // At this point, there is still a wiring error, a hard failure and no run.
  const worldRun = collectWorldRunCommands(workflow, table);
  if (worldRun.diagnostics.length > 0) {
    throw new Error(
      `dynamic workflow submit received a script with non-literal world.run commands (${worldRun.diagnostics.length} diagnostics); no run was created`,
    );
  }

  // buildAskSpecs is the only correct construct for askSpecs: untyped site explicit notation {typed:false}.
  // Using schemas keys to construct will make the untyped site completely absent, and the engine will hard-fail the absence as a wiring error.
  const askSpecs = buildAskSpecs(table, schemas);

  // Do an explanation on the **same** Program (analyzeWorkflowScript has already analyzed the same file in the handler's analyze phase.
  // text is run), or "compile once"; the two products are read from the same core: submit profile uses site map projection,
  // The lexical birth stage table reads trace directly (docs/execution-engine.md "Identity: sites, ordinals, phases").
  // resume recalculates byte-identical text using the same function, deterministically.
  const core = interpret(workflow, table);
  const lowered = lowerWorkflow(workflow, table);

  return {
    askSpecs,
    // Submit profiles for each actor site (docs/execution-engine.md "Submit profiles").
    actorSubmitProfiles: deriveActorSubmitProfiles(projectSiteGraph(core), askSpecs),
    sitePhases: collectSitePhases(core),
    lowered: lowered.code,
    // Blank space (docs/execution-engine.md "Holes"): The blank function body text that has been completed is the `code` given to the engine by completion
    // ——The same lowering output as the rest of the script, the current complement and future replay will execute the same text byte by byte; leave blank
    // The compile-time fact table (name/type/row) is read by snapshots and progress loads; the stage table is taken by control flow projection (leave blank by name
    // placeholders, the same source as createWorkflowPhaseNames of contracts), the recalculated table after completion is therefore the same as when launching
    // The tables are aligned according to the same rules.
    holeBodies: lowered.holeBodies,
    holes: compiledHolesOf(table),
    phases: collectPhaseNames(projectControlFlow(core)),
    // The ownership of scriptHash is here, not in the harness. harness collects scriptText and lowered at the same time,
    // And deliberately not verify whether the two are self-consistent - verification is equivalent to running the compilation again, which is what "compile once" should omit.
    // (harness.ts writes this as an invariant for the caller). So the hash must be calculated on the author's original text:
    // If you let the harness hash the text it sees, the lowered path will be the hash of the lowered function body.
    // And resume compares the original text of the author - the comparison object will be silently misaligned. This function is produced simultaneously from the same compilation
    // Lowered and hash are structurally consistent.
    scriptHash: createHash("sha256").update(scriptText, "utf8").digest("hex"),
  };
}
