import ts from "typescript";
import type { CompileDiagnostic, WorkflowProgram } from "../compiler/compile.js";
import { collectSites, type SiteTable } from "../analysis/sites.js";
import { createWorkflowProgram, collectDiagnostics } from "../compiler/compile.js";
// AskSpec is the engine's input parameter vocabulary, here only import type (erased at compile time, no runtime side). engine side
// Similarly, only the Violation of the schema is introduced in the form of type - both directions are pure types, and there is no import loop.
import type { AskSpec } from "../engine/types.js";
import { SchemaEmitter, SchemaRejection } from "./emit.js";
import { harvestConstraints, mergeConstraints } from "./jsdoc.js";
import type { JsonSchema } from "./types.js";
import { SCHEMA_DIAGNOSTIC_CODE } from "./types.js";

/**
 * Schema synthesis (compilation side): For each "typed" ask site, use the checker's structured view to combine the results
 * Type T emitted as plain JSON Schema, archived by site id (e.g. `ask#1`).
 *
 * "Typed" determination: ask explicitly has typed arguments `x.ask<T>(...)` and T is not a primitive `string` after parsing.
 * `ask()` and `ask<string>()` are both "untyped" ask (the result is the final text, no schema is emitted).
 * Non-serializable T to reject diagnostics targeting the ask site (CompileDiagnostic shape that reuses the analysis pipeline).
 *
 * Also checks the argument serializability of `report(item)` in the same pass - same emitter, same diagnostic channel,
 * See {@link reportItemDiagnostics} for reasons. The report site does not produce schema, but only contributes diagnostics.
 */

export interface SchemaSynthesisResult {
  /** JSON Schema for each site of type ask, archived by site id. */
  schemas: Record<string, JsonSchema>;
  /** Denial diagnosis, located in the corresponding ask site. */
  diagnostics: CompileDiagnostic[];
}

/**
 * The result type T of the ask site, if it is "untyped" ask returns undefined. This is determined by typed-ask
 * The only true source: the site table (analysis/sites.ts) only retains `call: ts.CallExpression` without the typed tag.
 * Therefore, it is analyzed from checker. untyped = T resolves to a primitive `string` (the default argument for `ask()` is explicit
 * `ask<string>()` all belong to this column; `type A = string; ask<A>()` will also be parsed as a raw string by the checker).
 *
 * Keep the module private: downstream (lowering/engine/driver) does not need independent predicates - a successfully started run must be zero
 * Diagnosis, so `siteId in schemas` is the predicate of typed-ask. But **don't** just use schemas keys accordingly
 * Construct the engine's askSpecs: That way the untyped site will be missing entirely, and the engine will treat the absence as a wiring error and hard fail.
 * To construct askSpecs, always go to {@link buildAskSpecs} (traverse by site table).
 */
function askResultType(checker: ts.TypeChecker, call: ts.CallExpression): ts.Type | undefined {
  const typeNode = call.typeArguments?.[0];
  if (typeNode === undefined) return undefined;
  const type = checker.getTypeFromTypeNode(typeNode);
  return (type.flags & ts.TypeFlags.String) !== 0 ? undefined : type;
}

/**
 * Core entry: emit schema for each typed ask on the same checker that builds the site table. and
 * Corresponding to `synthesizeAskSchemas(program, siteTable)` in docs, take {@link WorkflowProgram} here
 * In order to get `toScriptLoc` for positioning diagnosis.
 */
export function synthesizeAskSchemas(
  workflow: WorkflowProgram,
  table: SiteTable,
): SchemaSynthesisResult {
  const checker = workflow.program.getTypeChecker();
  const schemas: Record<string, JsonSchema> = {};
  const diagnostics: CompileDiagnostic[] = [];

  for (const site of table.asks) {
    const type = askResultType(checker, site.call);
    if (type === undefined) continue; // Untyped ask: the result is the final text, no schema is emitted

    try {
      const typeNode = site.call.typeArguments![0]!;
      const emitter = new SchemaEmitter(checker, typeNode);
      schemas[site.id] = attachTopDoc(emitter.emitTop(type), type, checker);
    } catch (error) {
      if (!(error instanceof SchemaRejection)) throw error;
      diagnostics.push({
        code: SCHEMA_DIAGNOSTIC_CODE,
        column: site.loc.column,
        line: site.loc.line,
        message: rejectionMessage(error, "ask result type"),
      });
    }
  }

  for (const site of table.reports) diagnostics.push(...reportItemDiagnostics(checker, site));

  return { diagnostics, schemas };
}

/**
 * Argument serializability check for `report(item)`.
 *
 * Why does the schema synthesis with ask take the same checker walk, the same transmitter, and the same diagnostic channel**:
 * The reported item and an artifact cross the journal and protocol boundary for exactly the same reason, so it is determined that
 * "What counts as serializable" must be the same answer. Building another parallel checker is equivalent to starting to maintain the second truth——
 * On the day when the two truths differ, it will only be displayed as a `{}` on the Results panel of a certain run.
 *
 * Two differences from ask:
 *   1. **Does not produce schema**. The report has no verification object - there is no model to submit according to it, the item is the script itself
 *      calculated value. Here we only need to judge whether it can be serialized, and the emitted schema will be discarded directly.
 *   2. The type is taken from the **argument expression** rather than the type argument. facade declares the parameter as `unknown` (`unknown` in
 *      The emitter is legal any-JSON), so the question is "What type is the value you actually passed in?"
 *      If x in `report(x)` is `unknown` or a normal JSON shape, it is passed and is a `Date`/function/class instance
 *      /Promise is rejected at the call site.
 */
function reportItemDiagnostics(
  checker: ts.TypeChecker,
  site: SiteTable["reports"][number],
): CompileDiagnostic[] {
  // If the actual parameters are absent, typecheck will be responsible for reporting errors (the `item` of the facade is a required parameter), and there is nothing to do here.
  if (site.item === undefined) return [];
  try {
    new SchemaEmitter(checker, site.item).emitTop(checker.getTypeAtLocation(site.item));
    return [];
  } catch (error) {
    if (!(error instanceof SchemaRejection)) throw error;
    return [
      {
        code: SCHEMA_DIAGNOSTIC_CODE,
        column: site.loc.column,
        line: site.loc.line,
        message: rejectionMessage(error, "report item type"),
      },
    ];
  }
}

/**
 * Convenient entrance: one-stop synthesis from script text (typecheck → site table → synthesis). Give the bag/engine side an unnecessary
 * Assemble the call point of program+table yourself; analyzeWorkflowScript is owned by the analysis domain and is not touched here.
 * If the script itself fails typecheck, its compilation diagnosis is returned and is not synthesized.
 */
export function synthesizeWorkflowSchemas(scriptText: string): SchemaSynthesisResult {
  const workflow = createWorkflowProgram(scriptText);
  const compileDiagnostics = collectDiagnostics(workflow.program);
  if (compileDiagnostics.length > 0) return { diagnostics: compileDiagnostics, schemas: {} };
  return synthesizeAskSchemas(workflow, collectSites(workflow));
}

/**
 * Assemble the site table and the synthesized schemas into the engine's `askSpecs`.
 *
 * **Why press `table.asks` to traverse instead of pressing keys of `schemas`**: schemas are only emitted for typed sites
 * (The result of untyped ask is the last round of text, no schema is emitted), and the engine requires askSpecs to cover **every**
 * ask site - Site absence is treated as a hard fail as a wiring error (`MissingAskSpec`) because the site table is combined with the schema
 * Coming from the same compilation, the absence can only be due to two products being pieced together. So untyped sites must be explicitly noted as
 * `{ typed: false }`, instead of relying on the "If it can't be found, treat it as untyped" policy: that policy will silence typed ask
 * Downgrade - do not register submit_result, use the last round of text as the result, and the schema verification completely disappears.
 *
 * This construct is critical to correctness and has only one way to write it, so it is included here: caller (run service, test assembly)
 * Always use it, don't implement it individually. The site table is the single source of truth for identity - keys in the schemas that do not match any site are ignored.
 */
export function buildAskSpecs(table: SiteTable, schemas: Record<string, JsonSchema>): Map<string, AskSpec> {
  const specs = new Map<string, AskSpec>();
  for (const site of table.asks) {
    const schema = schemas[site.id];
    specs.set(site.id, schema === undefined ? { typed: false } : { typed: true, schema });
  }
  return specs;
}

/** Description/constraints of the top-level type: derived from its alias or symbol (named interface/type alias). */
function attachTopDoc(schema: JsonSchema, type: ts.Type, checker: ts.TypeChecker): JsonSchema {
  const symbol = type.aliasSymbol ?? type.getSymbol();
  if (symbol === undefined) return schema;
  return mergeConstraints(schema, harvestConstraints(symbol, checker));
}

function rejectionMessage(error: SchemaRejection, subject: string): string {
  const where = error.path !== "$" && error.path.length > 0 ? ` (at ${error.path})` : "";
  return `unsupported ${subject}: ${error.reason}${where}`;
}
