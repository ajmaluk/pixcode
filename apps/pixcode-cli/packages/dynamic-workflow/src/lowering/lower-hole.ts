import ts from "typescript";
import type { HoleSite } from "../analysis/sites.js";

/**
 * Leave blank the two lines of "From script to sandbox input: lowering" holes in execution-engine.md.
 * and "The vm cell"):
 *
 *   hole<T>(n, p?)                 -> __host.hole("hole#1", n, p ?? void 0, (__src) => eval(__src))
 *   hole<T>(n, p?, async () => …)  -> __host.hole("hole#1", n, p ?? void 0, (__src) => eval(__src),
 *                                                 async () => { …lowered body… })
 *
 * The last `(__src) => eval(__src)` is the evaluator emitted at the site: its `eval` is called directly, so
 * The completed text is evaluated in the lexical scope of the blank - every binding before the blank is read, including `__host`; each arrival
 * A new evaluator is created, and the blank space in the loop is bound to each round. The completed blank passes the function body as the fifth argument.
 * Go, cell calls it directly without sending a message.
 *
 * Separate from lower.ts (max-lines gate), and deliberately only make pure functions: rewrite according to the node identity given by the site table, and other
 * The same transform is used on the site and will not be recognized a second time.
 */

/** The formal parameter name of the evaluator: cell. Feed the completion text to it. */
const EVALUATOR_PARAM = "__src";

/** Erase options shared by both downgrades: the main body and the blank function body must be produced by the same set of parameters (execution-engine.md "The text that runs"). */
export const TRANSPILE_OPTIONS: ts.CompilerOptions = {
  isolatedModules: false,
  module: ts.ModuleKind.ESNext,
  newLine: ts.NewLineKind.LineFeed,
  removeComments: false,
  target: ts.ScriptTarget.ES2022,
};

/** A rewrite of a blank call; the completed blank records the rewritten function body into `bodies` for printing by {@link printHoleBodies}. */
export function lowerHoleCall(
  call: ts.CallExpression,
  site: HoleSite,
  factory: ts.NodeFactory,
  hostMember: (name: string) => ts.Expression,
  siteArg: (id: string) => ts.Expression,
  visitExpr: (expr: ts.Expression) => ts.Expression,
  bodies: Map<string, ts.Expression>,
): ts.Expression {
  const [first] = call.arguments;
  const name = first === undefined ? factory.createVoidZero() : visitExpr(first);
  const prompt = site.prompt === undefined ? factory.createVoidZero() : visitExpr(site.prompt);
  const evaluator = factory.createArrowFunction(
    undefined,
    undefined,
    [factory.createParameterDeclaration(undefined, undefined, EVALUATOR_PARAM)],
    undefined,
    factory.createToken(ts.SyntaxKind.EqualsGreaterThanToken),
    factory.createCallExpression(factory.createIdentifier("eval"), undefined, [
      factory.createIdentifier(EVALUATOR_PARAM),
    ]),
  );
  const args: ts.Expression[] = [siteArg(site.id), name, prompt, evaluator];
  if (site.body !== undefined) {
    const body = visitExpr(site.body);
    bodies.set(site.id, body);
    args.push(body);
  }
  return factory.createCallExpression(hostMember("hole"), undefined, args);
}

/**
 * Each blank-completed function body as **printed, type-erased** text `(async () => {\n…\n})`: live completion
 * Let the cell `eval` it, and subsequent replays run the same rewrite inline in the main body - each site on both paths carries the same
 * `hole#<hash>/…` id, because the text comes from the same transform (execution-engine.md "The text that runs").
 *
 * Print it as an expression statement and then erase it. The trailing `;\n` is the end of the statement added by transpile. Remove it - what is left is a
 * Directly `eval` into a parenthetical expression of a function value.
 */
export function printHoleBodies(
  bodies: ReadonlyMap<string, ts.Expression>,
  printer: ts.Printer,
  sourceFile: ts.SourceFile,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [siteId, body] of bodies) {
    const printed = printer.printNode(ts.EmitHint.Expression, body, sourceFile);
    const erased = ts.transpileModule(`(${printed})`, {
      compilerOptions: TRANSPILE_OPTIONS,
      reportDiagnostics: false,
    }).outputText;
    out[siteId] = erased.replace(/;\n?$/, "");
  }
  return out;
}
