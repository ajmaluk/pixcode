/**
 * Compilation-time rules for subagent models (docs/dynamic-workflow/authoring.md "Choosing a model per subagent";
 * docs/analysis.md "Diagnostics" line 9010).
 *
 * There is only one rule: **The model names that a script can give to the subagent are a closed set before running**. Accordingly, the launch tool displays the confirmation window
 * Previously, each name was parsed against the host's model directory (docs/dynamic-workflow/launch.md "Models the script
 * names"), what is displayed on the window is the model that will take effect. Unsolved names will be returned as 9011 and nothing will be run.
 *
 * Two sources of collections:
 *
 * 1. The actual parameter of the `model("…")` call must be a non-empty hole-free string literal (9010). `ModelRef` can only be created from it
 *    (The facade is a class with private constructor + private members, neither `new` nor object literals can be created), so any type is
 *    The values ​​of `ModelRef` all come from a certain `model()`, and the names are already in the collection.
 * 2. The **type** of the `model` attribute of persona on each `agent(name, persona)` site: must be `ModelRef`,
 *    String literal types, or their union (9010). Each literal member of the union is put into the set.
 *
 * Why judge**type**Rather than judging syntax literals:`const FLASH = "…"`,`hard ? "a" : "b"`,`MODELS[k]`
 * Which value these writing methods will take during runtime is uncertain, but the value set checker has been calculated - judged by type, one rule will cover it at the same time
 * inline literals, const bindings, and ternary values, while a value widened to a `string` (`let`, parameters, templates with holes, load-ahead
 * variable persona object) is exactly the kind of collection that is not closed.
 *
 * Why does the inline persona object literal need to take the initial value expression of `model` according to the syntax** and then ask its type, instead of asking the entire
 * Type of object: The property type of an object literal will be widened when the context type does not contain a literal type (`{ model: "x" }` in
 * In the context of `AgentPersona`, the attribute type is `string`), and judging by object type will falsely report the most common writing methods. initial value
 * The expression's own type is not affected by this broadening.
 *
 * Unlike actor-names.ts (9005/9006), this diagnostic **does not have a runtime cover**: there is no second place downstream to check "a subagent"
 * model might be”. If the host cannot find the binding when creating a session, it will only cause that ask to fail loudly (only type assertions can go there).
 * step), and that is already after the confirmation window. Therefore, it is better to overreport than to underreport here.
 *
 * By the way: `ModelRef` does not exist at runtime (lowering replaces `model("x")` with `"x"`, this class does not exist in the sandbox),
 * So the script's reference to `ModelRef` (`x instanceof ModelRef`) at **value position** is also reported here as 9010,
 * Instead of leaving it as a runtime ReferenceError.
 */

import ts from "typescript";
import type { CompileDiagnostic, ScriptLoc, WorkflowProgram } from "../compiler/compile.js";
import { facadeMemberOf, valueFunctionOfSymbol } from "../facade/registry.js";
import { findWorkflowBody, resolveSymbol, type SiteTable } from "./sites.js";

/** The model name is not closed (the `model` type of persona, the actual parameters of `model()`, and the `ModelRef` of the value position). */
export const MODEL_REFERENCE_CODE = 9010;

/**
 * The model name in the script cannot be parsed in the host's model directory (none, ambiguous, disabled, or in the wrong file). **Not** produced by this package
 * Diagnosis - the compiler does not know which models are configured by the host - but the launch tool (packages/core) after `resolveInput`
 * It is reported according to the position of {@link ModelReference}; the code is placed here so that the two places share one number and there is only one copy of the diagnostic table.
 */
export const MODEL_UNRESOLVED_CODE = 9011;

/** A model name that the script can pass to the subagent, and a location in the script where it appears. */
export interface ModelReference {
  /** The name, **verbatim** is as written in the script: this string is included in the persona during runtime, and the binding table of launch uses it as a key. */
  name: string;
  line: number;
  column: number;
}

export interface ActorModels {
  /** Appears one at a time, in the order found (`model()` call first, followed by each `agent()` site). */
  references: ModelReference[];
  /** 9010; If it is not empty, the script cannot be submitted. */
  diagnostics: CompileDiagnostic[];
}

/** Unified explanation of rejected `model` values: three correction methods are given so that the author can correct them in one go. */
const WIDENED_MODEL_MESSAGE =
  "A subagent's `model` must be known before the run starts: a string literal, a union of " +
  'string literals, or a ModelRef from model("…"). This value\'s type is {type}, which could ' +
  "be any model name. Write the name inline, add `as const` where it is declared, or declare " +
  "the candidates with model() and choose among those ModelRefs at run time.";

const MODEL_CALL_MESSAGE =
  "model() takes the model name as a non-empty string literal (a model id or " +
  '"providerId/modelId", optionally with "$level"): every model a script can use is checked ' +
  "against the configured models before the run starts. Put runtime choices in which ModelRef " +
  "you pass, not in the name.";

const MODEL_REF_VALUE_MESSAGE =
  "ModelRef exists only as a type: at run time a ModelRef is its model name. Use it in type " +
  "positions only; compare ModelRefs directly or keep a table keyed by your own choice.";

/** Collect a collection of model names with 9010 diagnostics. Only called on cleanly compiled programs. */
export function collectActorModels(workflow: WorkflowProgram, table: SiteTable): ActorModels {
  const { program, scriptFile, toScriptLoc } = workflow;
  const checker = program.getTypeChecker();
  const references: ModelReference[] = [];
  const diagnostics: CompileDiagnostic[] = [];
  const locOf = (node: ts.Node): ScriptLoc => toScriptLoc(node.getStart(scriptFile));
  const report = (at: ts.Node, message: string): void => {
    const loc = locOf(at);
    diagnostics.push({ code: MODEL_REFERENCE_CODE, column: loc.column, line: loc.line, message });
  };
  const collect = (name: string, at: ts.Node): void => {
    const loc = locOf(at);
    references.push({ column: loc.column, line: loc.line, name });
  };

  // 1. model() calls the ModelRef with the value position: go through the entire script body (including nested functions - the model table is always at the top level,
  //    But the model() written in the helper is also in the collection).
  const walk = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      if (valueFunctionOfSymbol(resolveSymbol(node.expression, checker)) === "model") {
        const arg = node.arguments[0];
        if (arg !== undefined && ts.isStringLiteralLike(arg) && arg.text.trim().length > 0) {
          collect(arg.text, arg);
        } else {
          report(arg ?? node, MODEL_CALL_MESSAGE);
        }
      }
    } else if (ts.isIdentifier(node) && isModelRefClass(resolveSymbol(node, checker))) {
      if (!isTypePosition(node)) report(node, MODEL_REF_VALUE_MESSAGE);
    }
    ts.forEachChild(node, walk);
  };
  walk(findWorkflowBody(scriptFile));

  // 2. The model of the persona on each agent() site.
  const checkModelValue = (expr: ts.Expression, type: ts.Type): void => {
    const members = type.isUnion() ? type.types : [type];
    for (const member of members) {
      // The undefined = "no model selected" brought in by the optional attribute is not a name.
      if ((member.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void)) !== 0) continue;
      if (isModelRefType(member)) continue;
      if (member.isStringLiteral()) {
        if (member.value.trim().length > 0) {
          collect(member.value, expr);
          continue;
        }
      }
      report(expr, WIDENED_MODEL_MESSAGE.replace("{type}", `'${checker.typeToString(type)}'`));
      return;
    }
  };

  const checkPersona = (persona: ts.Expression): void => {
    if (ts.isParenthesizedExpression(persona)) {
      checkPersona(persona.expression);
      return;
    }
    if (ts.isConditionalExpression(persona)) {
      checkPersona(persona.whenTrue);
      checkPersona(persona.whenFalse);
      return;
    }
    if (ts.isObjectLiteralExpression(persona)) {
      const modelExpr = lastPropertyInitializer(persona, "model");
      if (modelExpr === "spread") {
        checkPersonaType(persona);
      } else if (modelExpr !== undefined) {
        checkModelValue(modelExpr, initializerValueType(modelExpr, checker));
      }
      return;
    }
    checkPersonaType(persona);
  };

  // Not an inline object literal: take the model attribute according to the type of the actual parameter. String persona (= system prompt) has no model.
  const checkPersonaType = (persona: ts.Expression): void => {
    const type = checker.getTypeAtLocation(persona);
    const members = type.isUnion() ? type.types : [type];
    for (const member of members) {
      if ((member.flags & ts.TypeFlags.StringLike) !== 0) continue;
      const property = checker.getPropertyOfType(member, "model");
      if (property === undefined) continue;
      checkModelValue(persona, checker.getTypeOfSymbolAtLocation(property, persona));
    }
  };

  for (const site of table.actors) {
    const persona = site.call.arguments[1];
    if (persona !== undefined) checkPersona(persona);
  }

  return { diagnostics, references };
}

/**
 * The initial value expression of the `key` property written **last** in the inline object literal. If it expands later, the expansion may cover it.
 * Returns `"spread"` to be judged by type; `key` is never written but will still return `"spread"` when it is expanded; neither is undefined.
 * persona's `model` (9010) is shared with `budget.webSearch` (9013, actor-budgets.ts).
 */
export function lastPropertyInitializer(
  literal: ts.ObjectLiteralExpression,
  key: string,
): ts.Expression | "spread" | undefined {
  let found: ts.Expression | "spread" | undefined;
  for (const property of literal.properties) {
    if (ts.isSpreadAssignment(property)) {
      found = "spread";
    } else if (ts.isPropertyAssignment(property) && propertyNameText(property.name) === key) {
      found = property.initializer;
    } else if (ts.isShorthandPropertyAssignment(property) && property.name.text === key) {
      found = property.name;
    }
  }
  return found;
}

/** The initial value expression's own type (without widening the properties of the object literal); shorthand `{ model }` takes the type bound by the reference. */
export function initializerValueType(expr: ts.Expression, checker: ts.TypeChecker): ts.Type {
  const parent = expr.parent;
  if (ts.isShorthandPropertyAssignment(parent) && parent.name === expr) {
    const value = checker.getShorthandAssignmentValueSymbol(parent);
    if (value !== undefined) return checker.getTypeOfSymbolAtLocation(value, expr);
  }
  return checker.getTypeAtLocation(expr);
}

function propertyNameText(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  return undefined;
}

/** `ModelRef` class symbol in facade. */
function isModelRefClass(symbol: ts.Symbol | undefined): boolean {
  const member = facadeMemberOf(symbol);
  return (
    member !== undefined &&
    member.container === undefined &&
    member.member === "ModelRef" &&
    symbol !== undefined &&
    (symbol.flags & ts.SymbolFlags.Class) !== 0
  );
}

/** This type is the facade's `ModelRef` (its instance type). */
function isModelRefType(type: ts.Type): boolean {
  return isModelRefClass(type.getSymbol());
}

/** The identifier is in type position (on the qualified name chain of `x: ModelRef`, `typeof ModelRef`, `A.ModelRef`). */
function isTypePosition(node: ts.Identifier): boolean {
  let parent: ts.Node = node.parent;
  while (ts.isQualifiedName(parent)) parent = parent.parent;
  return ts.isTypeReferenceNode(parent) || ts.isTypeQueryNode(parent);
}
