// ============================================================
// Model named by script: parsed into binding table, unresolved report 9011 (shared by CreateWorkflow / AmendWorkflow / direct startup / GUI configuration)
// ============================================================
// See docs/dynamic-workflow/launch.md "Models the script names" and
// docs/dynamic-workflow/authoring.md「Choosing a model per subagent」.
//
// The compiler ensures that the script can hand over a closed set of model names to subagents (9010), and the analysis results are handed over as `modelReferences`.
// This does the half of what the compiler can't do - parse each name against the **native** model directory:
//
//   - `resolveInput` writes the solution into the `model_bindings` of the parameter (name verbatim → specification string);
//   - `prepareApproval` will not open the window when it sees a name that is not bound;
//   - The handler reports unbound names as 9011 diagnosis, and takes the path of "cannot edit" (file line, file modification, `path` recrossing).
//
// The unsolvable name is not a business failure called (unlike the unsolvable `subagent_model`): it is written in the script, and the change is
// script file, so it should look exactly like the compilation error, rather than a sentence asking the model to change parameters.

import {
  MODEL_UNRESOLVED_CODE,
  type AnalyzeResult,
  type ModelReference,
} from "@pixcode/dynamic-workflow";
import type { CreateWorkflowDiagnostic, ModelCatalogPort, ModelSelection } from "@pixcode/contracts";
import { parseModelPickerValue } from "@pixcode/shared/model-selection";
import type { ToolInputResolutionResult } from "../types.js";
import { analyzeScript } from "./workflow-script-analysis.js";
import { resolveModelReference } from "./model-reference.js";

/** name → canonical string `providerId/modelId[$level]`. */
export type ScriptModelBindings = Record<string, string>;

/** When the host does not have a model directory, 9011 copy of each name (modified on the script side, not on the parameter side). */
export const SCRIPT_MODELS_UNAVAILABLE =
  "This host cannot choose models; remove `model` from the personas (the subagents then run on the run's subagent model).";

/**
 * The result of parsing a name. The `inherited` presence indicates that the binding is inherited from the predecessor (`AmendWorkflow` / GUI configuration):
 * That branch of the solution is the specification string written down by the predecessor. The failure copy should state clearly that "the model used is gone", otherwise the model will be changed.
 * It didn't spell the wrong name at all.
 */
type NameResolution = { ok: true; canonical: string } | { ok: false; message: string };

function resolveName(
  name: string,
  catalog: ModelCatalogPort | undefined,
  inherited: ScriptModelBindings | undefined,
): NameResolution {
  if (catalog === undefined) return { ok: false, message: SCRIPT_MODELS_UNAVAILABLE };
  const entries = catalog.listModels();
  const previous = inherited?.[name];
  if (previous !== undefined) {
    // Inherit the binding of the predecessor: the solution is the specification string it recorded (hit the first gear), not the name itself - the user confirms the window in the predecessor
    // If the model has been changed for this name, re-parsing the name will quietly remove that selection.
    const resolution = resolveModelReference(previous, entries);
    if (resolution.ok) return { ok: true, canonical: resolution.canonical };
    return {
      ok: false,
      message: `"${name}" keeps the model the amended run bound it to, ${previous}, which cannot be used now. ${resolution.message}`,
    };
  }
  const resolution = resolveModelReference(name, entries);
  if (resolution.ok) return { ok: true, canonical: resolution.canonical };
  return {
    ok: false,
    message: `The model "${name}" named in the script cannot be used: ${resolution.message}`,
  };
}

/** The names after deduplication are in the order of first appearance (the names in the confirmation window row and the result copy column use this order). */
export function distinctModelNames(references: readonly ModelReference[]): string[] {
  return [...new Set(references.map((reference) => reference.name))];
}

/**
 * Parse each name named by the script into a binding table. Only what can be understood is included; what cannot be solved is not included in the table - `prepareApproval` and
 * Handlers are all based on "named but not bound", so a second carrier is not required for failure.
 */
export function resolveScriptModelBindings(
  names: readonly string[],
  catalog: ModelCatalogPort | undefined,
  inherited?: ScriptModelBindings,
): ScriptModelBindings {
  const bindings: ScriptModelBindings = {};
  for (const name of names) {
    const resolution = resolveName(name, catalog, inherited);
    if (resolution.ok) bindings[name] = resolution.canonical;
  }
  return bindings;
}

/**
 * The last step of `resolveInput`: compile the normalized script (single-slot memory makes the next two compilations free), and put `model_bindings`
 * Write entry parameters. **Unconditional override** the value given by the model (same attitude as `adjustable_settings`: faking it has no effect); script
 * The entire key is missing when no model can be programmed or no model is named.
 */
export function withScriptModelBindings(
  input: Record<string, unknown>,
  catalog: ModelCatalogPort | undefined,
  inherited?: ScriptModelBindings,
): Record<string, unknown> {
  const { model_bindings: _forged, ...rest } = input;
  void _forged;
  const script = rest.script;
  if (typeof script !== "string") return rest;
  const analysis = analyzeScript(script);
  if (!analysis.ok) return rest;
  const names = distinctModelNames(analysis.modelReferences);
  if (names.length === 0) return rest;
  const bindings = resolveScriptModelBindings(names, catalog, inherited);
  return Object.keys(bindings).length === 0 ? rest : { ...rest, model_bindings: bindings };
}

/** {@link withScriptModelBindings} is applied to the normalized result: if it fails, it will be released as it is, and if it succeeds, the parameters will be added to the binding table. */
export function withScriptModelBindingsResolved(
  resolution: ToolInputResolutionResult,
  catalog: ModelCatalogPort | undefined,
  inherited?: ScriptModelBindings,
): ToolInputResolutionResult {
  if (!resolution.result) return resolution;
  const input = resolution.input;
  if (typeof input !== "object" || input === null || Array.isArray(input)) return resolution;
  return {
    result: true,
    input: withScriptModelBindings(input as Record<string, unknown>, catalog, inherited),
  };
}

/** The binding table in the input parameter (the one written by `resolveInput`; if the hook changes the shape, it will be treated as if it does not exist). */
export function readScriptModelBindings(input: unknown): ScriptModelBindings {
  if (typeof input !== "object" || input === null) return {};
  const raw = (input as { model_bindings?: unknown }).model_bindings;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const bindings: ScriptModelBindings = {};
  for (const [name, canonical] of Object.entries(raw)) {
    if (typeof canonical === "string") bindings[name] = canonical;
  }
  return bindings;
}

/** Whether all the names named by the script are bound (`prepareApproval` decides whether to open the window based on this). */
export function allScriptModelsBound(
  analysis: AnalyzeResult,
  bindings: ScriptModelBindings,
): boolean {
  return analysis.modelReferences.every((reference) => bindings[reference.name] !== undefined);
}

/**
 * Unbound names → 9011 diagnostic, **one entry per name**, falls at the position where it first occurs. Everywhere will report the maximum length of forty lines
 * The candidate list is repeated N times; if the name is correct, just one change is enough. It can be obtained by re-parsing the copy (the handler has a directory in hand),
 * So `resolveInput` does not need to insert failure text into parameters.
 */
export function unresolvedScriptModelDiagnostics(
  analysis: AnalyzeResult,
  bindings: ScriptModelBindings,
  catalog: ModelCatalogPort | undefined,
  inherited?: ScriptModelBindings,
): CreateWorkflowDiagnostic[] {
  const diagnostics: CreateWorkflowDiagnostic[] = [];
  const reported = new Set<string>();
  for (const reference of analysis.modelReferences) {
    if (bindings[reference.name] !== undefined || reported.has(reference.name)) continue;
    reported.add(reference.name);
    const resolution = resolveName(reference.name, catalog, inherited);
    diagnostics.push({
      code: MODEL_UNRESOLVED_CODE,
      line: reference.line,
      column: reference.column,
      // At this point, we can figure out that the only possibility is that the directory has changed after resolveInput (the provider has just been added back). Still reported:
      // User-approved windows (or windows that are not open) do not contain this model, and using it quietly is an option that no one has ever seen.
      message: resolution.ok
        ? `The model "${reference.name}" became available only after this call was checked; submit the script again.`
        : resolution.message,
    });
  }
  return diagnostics;
}

/** Binding table → Structured selection of port requirements. The specification string that cannot be solved is a wiring fault (the one written in `resolveInput` must be able to be solved). */
export function scriptModelSelections(
  bindings: ScriptModelBindings,
): Record<string, ModelSelection> | undefined {
  const names = Object.keys(bindings);
  if (names.length === 0) return undefined;
  const selections: Record<string, ModelSelection> = {};
  for (const name of names) {
    try {
      selections[name] = parseModelPickerValue(bindings[name]!);
    } catch (cause) {
      throw new Error(`workflow model_bindings reached the handler un-canonicalised: ${name}`, {
        cause,
      });
    }
  }
  return selections;
}

/**
 * The sentence in the resulting copy (docs/dynamic-workflow/launch.md "Models the script names"): It is talking about the specification string.
 * The model can be pasted unchanged into the next call. Appears only when the table is not empty; starts with a space and follows the setting sentence.
 */
export function describeScriptModelBindings(bindings: ScriptModelBindings): string {
  const entries = Object.entries(bindings);
  if (entries.length === 0) return "";
  const pairs = entries.map(([name, canonical]) => `"${name}" = ${canonical}`);
  return ` Models named in the script: ${pairs.join("; ")}.`;
}

/**
 * The two startup paths without a confirmation window (hub direct startup, GUI configuration) are completed in one step: parse all names, hand over the port selection and
 * 9011 with no bound name. The caller rejects `unbound` when it is not empty, and `selections` is not used.
 */
export function bindScriptModels(
  analysis: AnalyzeResult,
  catalog: ModelCatalogPort | undefined,
  inherited?: ScriptModelBindings,
): {
  selections: Record<string, ModelSelection> | undefined;
  unbound: CreateWorkflowDiagnostic[];
} {
  const bindings = resolveScriptModelBindings(
    distinctModelNames(analysis.modelReferences),
    catalog,
    inherited,
  );
  const unbound = unresolvedScriptModelDiagnostics(analysis, bindings, catalog, inherited);
  return { selections: unbound.length > 0 ? undefined : scriptModelSelections(bindings), unbound };
}
