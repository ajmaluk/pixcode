/**
 * Blank sites (docs/dynamic-workflow/authoring.md "Holes: `hole<T>()`", docs/analysis.md "Sites"):
 * Site construction (argument dispatch of three overloads, tail determination) and compile-time rules 9012.
 *
 * Every rule of 9012 is of the "it's better to teach and rewrite it now than to blow it up during runtime" type (same seat as 9003 / 9004):
 *  - Type arguments must be written explicitly: T is the contract being checked for completion, the inferred `unknown` is not a contract;
 *  - The name is a non-empty literal, ≤128 characters, and is **unique** among the margins and stage tags of the script (nested completions also count): name
 *    It is the name of the blank stage and the identity displayed on each interface - two marks with the same name are one stage, but two blanks with the same name are two gaps;
 *  - The call must be awaited: leaving a blank space without an equal value will cause the script to cross a gap that has no value yet;
 *  - Cannot fall in fan-out **callback** (callbacks of array methods, whether they are promoted or not): elements run concurrently, and completion must be done in them
 *    Already written while running. `for...of` body **allows**: for...of with await is sequential - the first round stops in the blank,
 *    Now that the completion is complete, the function body will be run in each subsequent round, which is exactly what "Complete the blank space in the loop once and run it once in each round";
 *  - The function body must not refer to a binding that is declared after being left blank: the function body is a closure that the compiler does not check for "use first and declare later".
 *    The following `const` will not throw an error until TDZ is run;
 *  - The function body must be an inline function literal: lowering should print it as completion text. An identifier has no text to type.
 */

import ts from "typescript";
import type { CompileDiagnostic, ScriptLoc, WorkflowProgram } from "../compiler/compile.js";
import type { HoleSite, SiteTable } from "./sites.js";
import { literalText } from "./sites-labels.js";

/** Diagnostic codes for blank rules (9001 = facade-siting,..., 9010 = model name, postponed). */
export const HOLE_CODE = 9012;

/** The upper limit of the length of a blank name: the same as the stage name (docs/dynamic-workflow/authoring.md "Holes"). */
export const HOLE_NAME_MAX_CHARS = 128;

const TYPE_MESSAGE =
  "hole() needs an explicit type argument (hole<Plan>(...)): the type is the contract the " +
  "fill is compiled against, and an inferred unknown is no contract. Write what the rest of " +
  "the script needs from the hole.";

const NAME_LITERAL_MESSAGE =
  "hole()'s name must be a compile-time string literal: it is the hole's phase name and the " +
  "identity every surface shows (the station, the notification, the fill file). Write it inline.";

const NAME_EMPTY_MESSAGE =
  'hole("") has no name to show. Give the gap a word in the user\'s language ("Determine grouping", ' +
  '"choose the plan"); it labels the station and the notification.';

const NAME_LONG_MESSAGE = `hole()'s name is longer than ${HOLE_NAME_MAX_CHARS} characters; a phase name is a label, not a paragraph.`;

const AWAIT_MESSAGE =
  "hole() must be awaited where it is called (await hole<T>(...) or return await hole<T>(...)): " +
  "the script must not run past a gap that has no value yet.";

const FANOUT_MESSAGE =
  "hole() cannot stand inside a fan-out callback (xs.map(...), Promise.all(xs.map(...)) and the " +
  "other per-element array methods): the elements run concurrently, so its fill would have to " +
  "be written while they are already running. Hoist the decision out of the callback, or use a " +
  "loop (for, for...of, while), where one round waits and the fill runs in every later round.";

const BODY_INLINE_MESSAGE =
  "hole()'s body must be an inline async arrow (async () => { ... }): a fill is spliced into the " +
  "script as text, so a function held in a variable has nothing to splice.";

/** Copywriting of name collision: whether the collision is a mark or another blank space, please make it clear. */
function duplicateMessage(name: string, other: "hole" | "marker"): string {
  return other === "hole"
    ? `two holes are named "${name}"; a hole's name is its identity and must be unique among the script's holes and phase markers.`
    : `hole "${name}" shares its name with a phase("${name}") marker; a hole is a phase of its own, so the name must be unique among holes and markers.`;
}

/** Two hashes with different names collide (hole-id.ts): extremely rare, but never guess - just change one name. */
function idCollisionMessage(name: string, other: string): string {
  return (
    `hole "${name}" and hole "${other}" hash to the same site id; rename one of them ` +
    "(any change to the name gives it a new id)."
  );
}

function lateBindingMessage(name: string): string {
  return (
    `the hole's body reads "${name}", which is declared after the hole. The body runs at the ` +
    "hole, before that declaration executes, so the read would throw at run time. Declare it " +
    "before the hole, or compute it inside the body."
  );
}

function isFunctionLiteral(
  expr: ts.Expression | undefined,
): expr is ts.ArrowFunction | ts.FunctionExpression {
  return expr !== undefined && (ts.isArrowFunction(expr) || ts.isFunctionExpression(expr));
}

/** The call is not an operand of a top-level `return` (`return await hole(...)` or `return hole(...)`). */
function isTailPosition(call: ts.CallExpression): boolean {
  const parent = call.parent;
  if (ts.isReturnStatement(parent)) return true;
  return ts.isAwaitExpression(parent) && ts.isReturnStatement(parent.parent);
}

/**
 * Constructs a call site from a call that has been declared a facade `hole`. The dispatch of the three overloads only looks at the actual parameter shape: the second actual parameter is
 * The function literal is the function body, otherwise it is a hint; the third actual parameter (if any) is the function body. Non-literal function bodies are neither hints nor
 * Function body - leave 9012 to report "must be inlined".
 */
export function holeSiteOf(
  call: ts.CallExpression,
  id: string,
  order: number,
  loc: ScriptLoc,
  funcDepth: number,
  fill: string | undefined,
): HoleSite {
  const [first, second, third] = call.arguments;
  const body = isFunctionLiteral(second) ? second : isFunctionLiteral(third) ? third : undefined;
  const prompt = second !== undefined && body !== second ? second : undefined;
  const typeArg = call.typeArguments?.[0];
  const name = literalText(first);
  return {
    call,
    ...(fill === undefined ? {} : { fill }),
    id,
    loc,
    ...(name === undefined ? {} : { name }),
    nameExpr: first,
    order,
    ...(prompt === undefined ? {} : { prompt }),
    ...(body === undefined ? {} : { body }),
    tail: funcDepth === 0 && isTailPosition(call),
    ...(typeArg === undefined ? {} : { typeArg, typeText: typeArg.getText() }),
  };
}

/** Whether `node` is entirely within the source code range of the `span` node. */
function within(node: ts.Node, span: ts.Node, scriptFile: ts.SourceFile): boolean {
  return span.getStart(scriptFile) <= node.getStart(scriptFile) && node.getEnd() <= span.getEnd();
}

/**
 * Whether the declaration will be hoisted to the top of the scope, so "use first, declare later" is harmless at runtime: `function` and `var`.
 * `let` / `const` / `class` / `enum` are neither (TDZ or empty objects), and it is a runtime error to reference them.
 */
function isHoisted(declaration: ts.Declaration): boolean {
  if (ts.isFunctionDeclaration(declaration)) return true;
  if (!ts.isVariableDeclaration(declaration)) return false;
  const list = declaration.parent;
  return ts.isVariableDeclarationList(list) && (list.flags & ts.NodeFlags.BlockScoped) === 0;
}

/** Verify the collected blank sites. If not empty, the script cannot be submitted (`analyzeWorkflowScript` shares the same table as misuse). */
export function collectHoleDiagnostics(
  workflow: WorkflowProgram,
  table: SiteTable,
): CompileDiagnostic[] {
  const { program, scriptFile, toScriptLoc } = workflow;
  const checker = program.getTypeChecker();
  const diagnostics: CompileDiagnostic[] = [];
  const push = (loc: ScriptLoc, message: string): void => {
    diagnostics.push({ code: HOLE_CODE, column: loc.column, line: loc.line, message });
  };
  const at = (node: ts.Node | undefined, fallback: ScriptLoc): ScriptLoc =>
    node === undefined ? fallback : toScriptLoc(node.getStart(scriptFile));

  // The uniqueness of the name spans spaces and tags: the tag is registered first, so any space with the same name as the tag is reported, regardless of order; two
  // Leave blank and put the same name in the last one (source code sequence). The white space and marks in nested completion are also included in the table, so they are naturally included.
  const seen = new Map<string, "hole" | "marker">();
  for (const marker of table.phases) {
    const name = marker.name?.trim();
    if (name !== undefined && name !== "") seen.set(name, "marker");
  }
  // The hash of the name key crashes: the same id can only belong to one name (duplication of the same name has been reported by the above).
  const idOwner = new Map<string, string>();

  for (const site of [...table.holes].sort((a, b) => a.order - b.order)) {
    const nameLoc = at(site.nameExpr, site.loc);
    if (site.typeArg === undefined) push(site.loc, TYPE_MESSAGE);

    if (site.name === undefined) push(nameLoc, NAME_LITERAL_MESSAGE);
    else if (site.name.trim() === "") push(nameLoc, NAME_EMPTY_MESSAGE);
    else if (site.name.length > HOLE_NAME_MAX_CHARS) push(nameLoc, NAME_LONG_MESSAGE);
    else {
      const name = site.name.trim();
      const other = seen.get(name);
      if (other !== undefined) push(nameLoc, duplicateMessage(name, other));
      else {
        seen.set(name, "hole");
        const owner = idOwner.get(site.id);
        if (owner !== undefined && owner !== name) push(nameLoc, idCollisionMessage(name, owner));
        else idOwner.set(site.id, name);
      }
    }

    if (!ts.isAwaitExpression(site.call.parent)) push(site.loc, AWAIT_MESSAGE);

    // There are only array method callbacks (it counts whether it is promoted or not); the statement body of for...of is sequential and can be left blank.
    const inCallback = table.iterations.some(
      (cand) => cand.form === "array-method" && within(site.call, cand.body, scriptFile),
    );
    if (inCallback) push(site.loc, FANOUT_MESSAGE);

    // Non-inline function body: the second argument is not a prompt (not a string) and is not a literal, or the third argument is not a literal.
    const [, second, third] = site.call.arguments;
    const heldBody =
      (third !== undefined && site.body !== third ? third : undefined) ??
      (second !== undefined && site.prompt === second && isCallable(second, checker)
        ? second
        : undefined);
    if (heldBody !== undefined) push(at(heldBody, site.loc), BODY_INLINE_MESSAGE);

    if (site.body !== undefined) {
      collectLateBindings(site.call, site.body, checker, scriptFile, (node, name) =>
        push(at(node, site.loc), lateBindingMessage(name)),
      );
    }
  }
  return diagnostics;
}

function isCallable(expr: ts.Expression, checker: ts.TypeChecker): boolean {
  return checker.getTypeAtLocation(expr).getCallSignatures().length > 0;
}

/**
 * The identifier reference of each script declaration in the function body that is resolved to "after being left blank, outside the function body, and not promoted", each binding
 * Report once (first citation). The attribute name and declaration bit are not references and are skipped.
 */
function collectLateBindings(
  call: ts.CallExpression,
  body: ts.ArrowFunction | ts.FunctionExpression,
  checker: ts.TypeChecker,
  scriptFile: ts.SourceFile,
  report: (node: ts.Node, name: string) => void,
): void {
  const holeStart = call.getStart(scriptFile);
  const reported = new Set<ts.Symbol>();
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && isValueReference(node)) {
      const symbol = checker.getSymbolAtLocation(node);
      if (symbol !== undefined && !reported.has(symbol)) {
        const late = symbol.declarations?.some(
          (decl) =>
            decl.getSourceFile() === scriptFile &&
            !within(decl, body, scriptFile) &&
            decl.getStart(scriptFile) > holeStart &&
            !isHoisted(decl),
        );
        if (late === true) {
          reported.add(symbol);
          report(node, node.text);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(body.body);
}

/** Is the identifier a value reference (not a member name of `x.NAME`, not a declared name, not a property key). */
function isValueReference(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) return false;
  if ((ts.isPropertyAssignment(parent) || ts.isMethodDeclaration(parent)) && parent.name === node)
    return false;
  if (ts.isBindingElement(parent) && parent.propertyName === node) return false;
  if (
    (ts.isVariableDeclaration(parent) ||
      ts.isParameter(parent) ||
      ts.isBindingElement(parent) ||
      ts.isFunctionDeclaration(parent) ||
      ts.isClassDeclaration(parent)) &&
    parent.name === node
  ) {
    return false;
  }
  return true;
}
