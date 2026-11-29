/**
 * Diagnostic filtering of the analysis corpus (tests/graphs/** and inline scripts in each analysis test).
 *
 * Corpus scripts are **never executed**: their entire purpose is to nail the artifacts of static analysis (site diagrams, actor diagrams, cause and effect diagrams).
 * And 9006 (static actor name in fan-out body, see src/analysis/actor-names.ts) is a purely
 * **Runtime** thing - such a script will hit DuplicateActorName when running. The two are orthogonal, so the corpus is exempt from it.
 *
 * Why not change the corpus (put `agent("w")` Change all to `` agent(`w-${item}`) ``): That would 26 indivual fixture
 * The whole thing is moved to the **another** code path of `ActorSite.namePattern`, and it is regenerated into about 78 copies of golden.
 * And "static name in fan-out" is exactly the shape that the analyzer must continue to handle correctly (`ActorNode.family`, actor
 * labels are rendered from it). Removing analyzer overrides for an authoring rule is the opposite.
 *
 * Exemption **only for 9006**: 9005 (two literals with the same name) must still be zero in the corpus - it is a statically determined fact,
 * It has nothing to do with whether the script is executed or not. The two clauses are split into two codes precisely to allow precise exemptions without having to match the message text.
 */

import type { CompileDiagnostic } from "../../src/index.js";
import { FANOUT_ACTOR_NAME_CODE } from "../../src/analysis/actor-names.js";

/** Diagnosis of corpus concerns: all except 9006 (the corpus script does not run, so 9006 is not applicable). */
export function corpusDiagnostics(diagnostics: CompileDiagnostic[]): CompileDiagnostic[] {
  return diagnostics.filter((d) => d.code !== FANOUT_ACTOR_NAME_CODE);
}
