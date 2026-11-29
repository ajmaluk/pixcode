/**
 * `phase("…")` compile-time verification of tags.
 *
 * Two rules, same reason - the tag must make it clear what it refers to before submitting it. The name is a compile-time literal,
 * Because the stage set is displayed in the confirmation window (the same as the cmd of `world.run`: the name that is only formed during runtime is not displayed
 * object); the call must be an independent statement, because the meaning of the mark is "from here to the end of the block", one stays in the initializer/
 * Markers in actual parameters/ternary arms have no referable range. Both are **positioning diagnosis** rather than running-time diagnostics: the teaching reform occurred during
 * Cheaper side.
 *
 * Alias ​​escape (`const p = phase`) is not here - `phase` is a facade function declaration, facade-misuse
 * pass 1 has rejected any reference that is not directly at the calling location.
 */

import ts from "typescript";
import type { CompileDiagnostic, ScriptLoc, WorkflowProgram } from "../compiler/compile.js";
import type { SiteTable } from "./sites.js";

/** Diagnostic code of phase tag (9001 = facade-siting, 9002 = schema, 9003 = world-run, postponed). */
export const PHASE_MARKER_CODE = 9004;

const LITERAL_MESSAGE =
  'phase()\'s argument must be a compile-time string literal ("gate" or a no-substitution ' +
  "template): the script's phase names are fixed when it is submitted, because they label " +
  "the graph the user confirms before anything runs. Write the name inline — a name that " +
  "only exists at run time cannot be drawn.";

const EMPTY_MESSAGE =
  'phase("") has no name to show: the phase label is what the confirmation graph draws. ' +
  'Give the group a word ("preflight", "gate", "wrap-up"), or drop the marker — a script ' +
  "with no markers is perfectly legal and is drawn step by step.";

const STATEMENT_MESSAGE =
  'phase("…") must stand alone as its own statement. The marker claims the rest of the block ' +
  "it stands in, so one in expression position (a variable initializer, an argument, a " +
  "ternary arm) has no rest-of-block to claim. Put the call on its own line at the head of " +
  "the steps it names.";

/**
 * Verify the collected phase markers. If not empty, the script cannot be submitted (`analyzeWorkflowScript` and misuse /
 * world.run is handled by the same seat).
 *
 * One mark can be guilty of two errors at the same time (`const x = phase(bad)`), and both are reported: the author can see everything to be changed at once.
 */
export function collectPhaseMarkerDiagnostics(
  workflow: WorkflowProgram,
  table: SiteTable,
): CompileDiagnostic[] {
  const diagnostics: CompileDiagnostic[] = [];
  const push = (loc: ScriptLoc, message: string): void => {
    diagnostics.push({ code: PHASE_MARKER_CODE, column: loc.column, line: loc.line, message });
  };

  for (const marker of table.phases) {
    // The diagnosis of the name falls on the expression in question (returning to the calling position in its absence): that is what the author wants to change.
    const nameLoc =
      marker.nameExpr === undefined
        ? marker.loc
        : workflow.toScriptLoc(marker.nameExpr.getStart(workflow.scriptFile));
    if (marker.name === undefined) {
      push(nameLoc, LITERAL_MESSAGE);
    } else if (marker.name.trim() === "") {
      push(nameLoc, EMPTY_MESSAGE);
    }
    if (!ts.isExpressionStatement(marker.call.parent)) {
      push(marker.loc, STATEMENT_MESSAGE);
    }
  }
  return diagnostics;
}
