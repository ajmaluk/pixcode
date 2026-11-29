/**
 * Compilation-time rules for subagent tool budgets (docs/dynamic-workflow/authoring.md "A subagent's search budget";
 * docs/analysis.md "Diagnostics" line 9013).
 *
 * Rule: Persona's `budget.webSearch` is a known number before running - the type must be a numeric literal type or their
 * Union where each member is an integer from 0–{@link MAX_WEB_SEARCH_BUDGET_PER_ASK}. The script the user sees in the confirmation window
 * Therefore, it is specified how many times each subagent can be searched.
 *
 * The judgment method is the same as 9010 (actor-models.ts): judge by **type**, inline literals, const bindings, and three items between literals.
 * Rules are fully covered; the value widened to `number` (`let`, parameters, persona objects loaded into variables first) happens to be an indeterminate number
 * That category. Inline object literals syntactically take the initial value expression and then ask for its type, avoiding object literals in the context of `number`
 * Attribute broadening - `budget` is embedded in one layer, so it needs to be taken at two levels.
 *
 * Runtime fallback: The engine normalizePersona discards illegal values ​​(only type assertions can do this), and the subagent uses the default budget.
 */

import ts from "typescript";
import type { CompileDiagnostic, WorkflowProgram } from "../compiler/compile.js";
import { MAX_WEB_SEARCH_BUDGET_PER_ASK } from "../engine/types.js";
import { initializerValueType, lastPropertyInitializer } from "./actor-models.js";
import type { SiteTable } from "./sites.js";

/** persona's `budget.webSearch` is not an integer in range known before runtime. */
export const BUDGET_VALUE_CODE = 9013;

const WIDENED_BUDGET_MESSAGE =
  "A subagent's `budget.webSearch` must be known before the run starts: an integer literal " +
  `from 0 to ${MAX_WEB_SEARCH_BUDGET_PER_ASK}, a const bound to one, or a union of such ` +
  "literals. This value's type is {type}. Write the number inline in the agent() call, or add " +
  "`as const` where it is declared.";

/** Collect 9013 diagnostics. Only called on cleanly compiled programs. */
export function collectActorBudgetDiagnostics(
  workflow: WorkflowProgram,
  table: SiteTable,
): CompileDiagnostic[] {
  const { program, scriptFile, toScriptLoc } = workflow;
  const checker = program.getTypeChecker();
  const diagnostics: CompileDiagnostic[] = [];

  const checkValue = (expr: ts.Expression, type: ts.Type): void => {
    const members = type.isUnion() ? type.types : [type];
    const ok = members.every(
      (member) =>
        // The undefined = "not written" brought in by the optional attribute uses the default budget.
        (member.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void)) !== 0 ||
        (member.isNumberLiteral() && isBudgetValue(member.value)),
    );
    if (ok) return;
    const loc = toScriptLoc(expr.getStart(scriptFile));
    diagnostics.push({
      code: BUDGET_VALUE_CODE,
      line: loc.line,
      column: loc.column,
      message: WIDENED_BUDGET_MESSAGE.replace("{type}", `'${checker.typeToString(type)}'`),
    });
  };

  // Non-inline literals: `budget` → `webSearch` hierarchically by type. String persona (= system prompt) has no budget.
  const checkByType = (at: ts.Expression, type: ts.Type, path: readonly string[]): void => {
    const members = type.isUnion() ? type.types : [type];
    for (const member of members) {
      if ((member.flags & ts.TypeFlags.StringLike) !== 0) continue;
      const [key, ...rest] = path;
      if (key === undefined) continue;
      const property = checker.getPropertyOfType(member, key);
      if (property === undefined) continue;
      const propertyType = checker.getTypeOfSymbolAtLocation(property, at);
      if (rest.length === 0) {
        checkValue(at, propertyType);
      } else {
        checkByType(at, checker.getNonNullableType(propertyType), rest);
      }
    }
  };

  const checkObject = (expr: ts.Expression, path: readonly string[]): void => {
    if (ts.isParenthesizedExpression(expr)) {
      checkObject(expr.expression, path);
      return;
    }
    if (ts.isConditionalExpression(expr)) {
      checkObject(expr.whenTrue, path);
      checkObject(expr.whenFalse, path);
      return;
    }
    const [key, ...rest] = path;
    if (key === undefined) return;
    if (!ts.isObjectLiteralExpression(expr)) {
      // The name node of shorthand `{ budget }` should take the type bound by the reference, and initializerValueType will process it together.
      checkByType(expr, initializerValueType(expr, checker), path);
      return;
    }
    const initializer = lastPropertyInitializer(expr, key);
    if (initializer === "spread") {
      checkByType(expr, checker.getTypeAtLocation(expr), path);
    } else if (initializer !== undefined) {
      if (rest.length === 0) {
        checkValue(initializer, initializerValueType(initializer, checker));
      } else {
        checkObject(initializer, rest);
      }
    }
  };

  for (const site of table.actors) {
    const persona = site.call.arguments[1];
    if (persona !== undefined) checkObject(persona, ["budget", "webSearch"]);
  }
  return diagnostics;
}

function isBudgetValue(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= MAX_WEB_SEARCH_BUDGET_PER_ASK;
}
