/**
 * Collection of compile-time commands for world.run.
 *
 * The authorization side of `world.run` is **approved + nailed**: cmd must be a compile-time string literal, and the script's command set is therefore
 * It is a closed collection before submission - the confirmation window displays it, and the driver verifies it when executing. A cmd that takes shape during runtime
 * There are no authorized objects to display, so it's a local diagnostic rather than a runtime rejection (teaching overwrites happens on the cheap side,
 * Same posture as the facade-siting rule).
 *
 * Just look at the first actual parameter: the args array and opts are allowed to carry runtime values ​​(ask product interpolation into args is exactly the data side
 * Source); what is nailed is "which command to run", not "what to run with".
 */

import ts from "typescript";
import type { CompileDiagnostic, WorkflowProgram } from "../compiler/compile.js";
import type { SiteTable } from "./sites.js";

/** world.run non-literal cmd diagnostic code (9001 = facade-siting, 9002 = schema, deferred). */
export const WORLD_RUN_LITERAL_CODE = 9003;

export interface WorldRunCommands {
  /** Command set declared by the script: deduplication, lexicographic order (the shape shared by the confirmation window and driver revalidation). */
  commands: string[];
  /** Positioning diagnosis of non-literal cmd; if it is not empty, the script cannot be submitted. */
  diagnostics: CompileDiagnostic[];
}

/**
 * Collect the command set of world.run from the site table. cmd must be a hole-free string literal (`"lean"` or
 * `` `lean` ``——`ts.isStringLiteralLike` Covers both; templates with holes and arbitrary expressions are rejected).
 */
export function collectWorldRunCommands(
  workflow: WorkflowProgram,
  table: SiteTable,
): WorldRunCommands {
  const commands = new Set<string>();
  const diagnostics: CompileDiagnostic[] = [];
  for (const site of table.worldReads) {
    if (site.op !== "run") continue;
    const cmd = site.args[0];
    if (cmd !== undefined && ts.isStringLiteralLike(cmd)) {
      commands.add(cmd.text);
      continue;
    }
    // Element errors (cmd absence) are blocked first by type checking: the absence that can reach this point means that the call point should not even be compiled,
    // But diagnostic collection should not rely on this inference - reporting by site location would rather have one more error that can be located.
    const loc = cmd === undefined ? site.loc : workflow.toScriptLoc(cmd.getStart());
    diagnostics.push({
      code: WORLD_RUN_LITERAL_CODE,
      column: loc.column,
      line: loc.line,
      message:
        "world.run's first argument must be a compile-time string literal (\"lean\" or a " +
        "no-substitution template): the script's command set is shown to the user at " +
        "confirmation and only those commands are executable. Move the command name out of " +
        "the variable/template, and put runtime values in the args array instead.",
    });
  }
  return { commands: [...commands].sort(), diagnostics };
}
