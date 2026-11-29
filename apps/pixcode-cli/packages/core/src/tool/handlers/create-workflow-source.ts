// ============================================================
// CreateWorkflow - Verification and normalization of input parameters
// ============================================================
//
// This module is where **two sources are merged into one script**, and it is also the only disk read in the entire process. The confluence point must remain single:
// Put it back in the handler, it will gradually be entangled with the handler's branch, and the next person will naturally open another "saved run special"
// "Processing" side road, and the first victim of that side road is the confirmation window - it will start showing bytes that are different from what is going to be executed.

import {
  CREATE_WORKFLOW_ARGS_WITHOUT_PATH_ERROR,
  CREATE_WORKFLOW_SOURCE_CONFLICT_ERROR,
  CREATE_WORKFLOW_SOURCE_MISSING_ERROR,
  CreateWorkflowInputSchema,
  type CreateWorkflowInput,
  type ModelCatalogPort,
  type SavedWorkflowArgsDeclaration,
  type SavedWorkflowScope,
} from "@pixcode/contracts";
import type { ToolHandlerFailure, ToolInputResolutionResult } from "../types.js";
import { resolveModelReference } from "./model-reference.js";
import {
  listSavedWorkflows,
  resolveSavedWorkflow,
  validateWorkflowArgs,
} from "./saved-workflows/index.js";
import { writeWorkflowDraft } from "./workflow-drafts.js";
import { readWorkflowScriptFile } from "./workflow-path-source.js";

/** The error code of business failure has the same shape as the existing handler failure convention (it is also used for failure of confirmation window adjustment). */
export const CREATE_WORKFLOW_FAILURE_CODE = 400;

function failure(message: string): ToolHandlerFailure {
  return { result: false, errorCode: CREATE_WORKFLOW_FAILURE_CODE, message };
}

/**
 * Choose one of three sources (plus "`args` only follows `path`"), which is only true for ** input parameters emitted by the ** model.
 *
 * This cannot be written into zod: after normalization, the presence of `script` and `saved` / `path` at the same time is a legal execution state, and schema will be in
 * The handler's parse and hook's rewritten secondary verification will blow it up - and only on non-inline paths.
 */
export function validateCreateWorkflowSource(
  input: unknown,
): { result: true } | ToolHandlerFailure {
  const parsed = CreateWorkflowInputSchema.safeParse(input);
  // The failure of the schema itself has been closed by the executor at an earlier position, and only XOR is used here.
  if (!parsed.success) return { result: true };
  const sources = [parsed.data.script, parsed.data.saved, parsed.data.path].filter(
    (source) => source !== undefined,
  );
  // "Not given" and "over given" are reported separately: Not given is probably the parameter JSON that was not parsed out and was restored to `{}` by the adapter.
  // (See WORKFLOW_SOURCE_MISSING_HINT), and the reason why the scripted model cannot be read becomes a sentence.
  if (sources.length === 0) return failure(CREATE_WORKFLOW_SOURCE_MISSING_ERROR);
  if (sources.length > 1) return failure(CREATE_WORKFLOW_SOURCE_CONFLICT_ERROR);
  // `args` and `path` go together: the actual parameters of `saved` go to `saved.args`, and the inline script has no declaration to verify. silence
  // Ignoring it will make the caller think that the parameters are valid, and the `args` read by the script is empty.
  if (parsed.data.args !== undefined && parsed.data.path === undefined) {
    return failure(CREATE_WORKFLOW_ARGS_WITHOUT_PATH_ERROR);
  }
  return { result: true };
}

/**
 * Normalization of concurrency upper bounds (docs/dynamic-workflow/concurrency.md "Two bounds on a run"): round down to at least 1,
 * **No upper limit**. The default concurrency D is the starting point, not the ceiling - if the user wants 40, it means 40, and the number above D counts the same as below D;
 * What really controls the provider is the 429 feedback from the process-level manager, not the number of machine cores.
 *
 * `CreateWorkflow`, `AmendWorkflow`, confirmation window adjustment and GUI settings share this function: the same number is normalized on several paths.
 * Different results are the kind of inconsistencies that are only discovered when the user changes the concurrency once.
 */
export function normalizeWorkflowMaxConcurrency(value: number): number {
  // The value has passed the schema (positive integer), and the lower bound is still written: this helper is a common entrance for several roads, and the schema has been changed.
  // You also shouldn't let zeros, negative numbers, or decimals pass through it (it doesn't make sense to have "3.7 flying ask", and rounding up will sneak past the number the user said).
  return Math.max(1, Math.floor(value));
}

/**
 * The normalized result of the subagent model: the solved canonical form, or a business failure.
 *
 * Use `result` instead of making your own `ok` for the discriminant bit: the call point must be able to `return` the failure as it is, and
 * The discriminant bit of `ToolHandlerFailure` is `result: false`.
 */
type SubagentModelResolution = { result: true; canonical?: string } | ToolHandlerFailure;

/**
 * Parse `subagent_model` into canonical form (the half of `CreateWorkflow`; the three states of `AmendWorkflow` in
 * amend-workflow.ts, shared by both sides `resolveModelReference`).
 *
 * When the port is absent but the field is present, it is **explicitly rejected** and not silently allowed: a string that the host cannot understand is passed along and will eventually
 * Explodes when the subagent first opens its mouth - well before the user presses confirm, and at that point it looks like a problem with the model.
 */
function resolveCreateSubagentModel(
  requested: string | undefined,
  catalog: ModelCatalogPort | undefined,
): SubagentModelResolution {
  if (requested === undefined) return { result: true };
  if (catalog === undefined) return failure(SUBAGENT_MODEL_UNAVAILABLE);
  const resolution = resolveModelReference(requested, catalog.listModels());
  // If it cannot be solved, the entire call fails: nothing is started, and the confirmation window is not opened (the same path as "the saved definition does not exist").
  if (!resolution.ok) return failure(resolution.message);
  return { result: true, canonical: resolution.canonical };
}

/** Rejection text when host has no model directory (shared by `AmendWorkflow`, so constant rather than inline string). */
export const SUBAGENT_MODEL_UNAVAILABLE =
  "This host cannot choose a subagent model; omit subagent_model.";

/**
 * Normalize input parameters into execution facts. The inline source is the **identity function** (no disk operation is performed); the saved source parsing file,
 * Verify the actual parameters, backfill the default values, write a working copy, and output `{name, script, saved: {name, args, path, scope,
 * draft}}`;`path` The source reads that file (with metadata blocks, strip off the blocks and verify `args`),output
 * `{name, script, path, args?, script_line_offset?}`.
 *
 * After normalization, `script` must be present, so the downstream (hook, permission rules, prepareApproval, handler) has three
 * The source is the same piece of code. `saved` / `path` is just the ins and outs from now on: the details of the run tag, the persistence of the actual parameters and
 * The logging of the script file reads them, the execution does not read a single byte of them.
 *
 * `catalog` is the local model catalog (`context.modelCatalogPort`, if it is absent, the model cannot be selected). `max_concurrency` and
 * `subagent_model` are all top-level fields, and the three sources are processed in the same way.
 */
export async function resolveCreateWorkflowInput(
  input: unknown,
  cwd: string,
  catalog?: ModelCatalogPort,
): Promise<ToolInputResolutionResult> {
  const parsed = CreateWorkflowInputSchema.safeParse(input);
  if (!parsed.success) return { result: true, input };
  const model: CreateWorkflowInput = parsed.data;
  const requested = model.max_concurrency;

  // Model parsing comes before disk reading: three sources come from the same code, and a call that cannot be solved should not scan the disk first.
  const subagentModel = resolveCreateSubagentModel(model.subagent_model, catalog);
  if (!subagentModel.result) return subagentModel;
  const subagentModelField =
    subagentModel.canonical === undefined ? {} : { subagent_model: subagentModel.canonical };
  const boundField =
    requested === undefined ? {} : { max_concurrency: normalizeWorkflowMaxConcurrency(requested) };

  if (model.path !== undefined) {
    return resolvePathSource(model, model.path, cwd, {
      ...boundField,
      ...subagentModelField,
    });
  }

  // Inline: Identity. The inline path must not be touched once - that is a measurable form of "zero regression".
  if (model.saved === undefined) {
    // The two exceptions are "If you rewrite it, the disk will not be read. If you don't rewrite it, the confirmation window will display something other than what will take effect.": Concurrency that requires rounding
    // Upper bound, and the name of the model that has not yet been normalized to canonical form. When neither is touched, it remains the same byte by byte.
    const normalized =
      requested === undefined ? undefined : normalizeWorkflowMaxConcurrency(requested);
    // The model name compares to the **original** input parameters instead of `model.subagent_model`: the schema has `.trim()`, so there are
    // The blank string is parsed to be equal to the canonical form, and the identity release will cause the confirmation window to display the string of blanks.
    const rawSubagentModel = (input as { subagent_model?: unknown } | null)?.subagent_model;
    if (normalized === requested && subagentModel.canonical === rawSubagentModel) {
      return { result: true, input };
    }
    return {
      result: true,
      input: {
        ...model,
        ...(normalized === undefined ? {} : { max_concurrency: normalized }),
        ...subagentModelField,
      } satisfies CreateWorkflowInput,
    };
  }

  const found = resolveSavedWorkflow({ cwd, name: model.saved.name, scope: model.saved.scope });
  if (!found.ok) return describeResolveFailure(model.saved.name, found, cwd, model.saved.scope);

  const validated = validateWorkflowArgs(found.meta.args, model.saved.args);
  if (!validated.ok) {
    return failure(
      [
        `The arguments for saved workflow '${model.saved.name}' are not valid:`,
        ...validated.errors.map((error) => `- ${error}`),
        "",
        describeArgsDeclaration(`'${found.name}'`, found.meta.args),
      ].join("\n"),
    );
  }

  // The working copy is written just after this read, and what is written is the string of bytes just read (together with the metadata block), so there is no possibility
  // The second read forked with it. The definition itself is never changed from one run: the model is modified by this copy.
  const draft = await writeWorkflowDraft({
    cwd,
    name: model.name ?? found.name,
    source: found.source,
  });

  return {
    result: true,
    input: {
      // When no display name is specified, the saved name is taken: run enumerated across sessions so you can still recognize which workflow it is, rather than
      // A string of bare runIds. The existing read rule for `readWorkflowName` (reading input.name) therefore hits unchanged.
      name: model.name ?? found.name,
      // Verbatim script ontology. Old desktop's `readWorkflowScript(raw.script)` so **structural** hits -
      // Not compatible processing.
      script: found.script,
      saved: {
        name: found.name,
        args: validated.args,
        path: found.path,
        scope: found.scope,
        // When the draft cannot be written, the entire field will be absent (best effort), and the model will be returned to the old copy.
        ...(draft === undefined ? {} : { draft: draft.path }),
      },
      // Copies are copied byte-by-byte with metadata blocks, so diagnostic file lines skip lines within the block.
      ...(found.bodyLineOffset === 0 ? {} : { script_line_offset: found.bodyLineOffset }),
      ...boundField,
      // The saved branch is composed of new parameters from scratch, so each top-level field must be named here once, otherwise it will be
      // Silently lost - and "only lost on the saved path" is the most difficult kind of failure to detect.
      ...subagentModelField,
    } satisfies CreateWorkflowInput,
  };
}

/**
 * Normalization of `path` sources.
 *
 * Don’t write a draft: The file is already a working copy, and copying it again will only make the model confused about which one to change next time.
 *
 * Files with metadata blocks are parsed according to the saving definition, and `args` is verified according to the declaration in the block (the default values ​​​​are also completed); files without blocks are completely
 * It's a script, and giving `args` at this time is an error - no statement can verify them, and silently discarding them will make the caller think that the parameters are valid.
 */
async function resolvePathSource(
  model: CreateWorkflowInput,
  inputPath: string,
  cwd: string,
  extraFields: { max_concurrency?: number; subagent_model?: string },
): Promise<ToolInputResolutionResult> {
  const read = await readWorkflowScriptFile({ cwd, inputPath });
  if (!read.ok) return failure(read.message);
  const file = read.file;

  if (file.meta === undefined && model.args !== undefined) {
    return failure(
      `The workflow script file ${file.described} declares no arguments (it has no \`/* pixcode-workflow\` metadata block), so it takes none. Drop \`args\`, or add a block declaring them.`,
    );
  }

  const validated = validateWorkflowArgs(file.meta?.args, model.args);
  if (!validated.ok) {
    return failure(
      [
        `The arguments for the workflow script file ${file.described} are not valid:`,
        ...validated.errors.map((error) => `- ${error}`),
        "",
        describeArgsDeclaration(file.described, file.meta?.args),
      ].join("\n"),
    );
  }

  return {
    result: true,
    input: {
      // The same discipline as the saved branch: here a new input parameter is assembled from scratch, and each top-level field must be named once.
      ...(model.name === undefined ? {} : { name: model.name }),
      script: file.script,
      path: file.path,
      // When declared empty, the actual parameter is always `{}`; no empty shell key is created, and it maintains the same shape as the "no actual parameter" of inline run.
      ...(Object.keys(validated.args).length === 0 ? {} : { args: validated.args }),
      ...(file.bodyLineOffset === 0 ? {} : { script_line_offset: file.bodyLineOffset }),
      ...extraFields,
    } satisfies CreateWorkflowInput,
  };
}

/**
 * Explanation of parsing failure. **List actual available names** (with scope labels) when not found: most useful if the model guesses a wrong name
 * The next step of information is the correct batch, otherwise it will just guess again.
 *
 * The copy that cannot be found is divided into two categories: if it is given `scope`, it will say "it is not in this scope", and if it is not given, it will say "it is not found anywhere" - in both cases, the two
 * The names in the files are listed so that the model can see whether the one it wants is in another file.
 */
function describeResolveFailure(
  name: string,
  found: Exclude<ReturnType<typeof resolveSavedWorkflow>, { ok: true }>,
  cwd: string,
  scope: SavedWorkflowScope | undefined,
): ToolHandlerFailure {
  if (found.reason === "invalid_name") {
    return failure(`'${name}' is not a usable workflow name: ${found.detail}`);
  }
  if (found.reason === "parse_error") {
    return failure(
      [
        `The saved workflow '${name}' at ${found.path} could not be read: ${found.detail}`,
        "",
        "Its metadata block is malformed — most likely hand-edited. Fix the file, or save the workflow again.",
      ].join("\n"),
    );
  }
  if (found.reason === "read_error") {
    return failure(
      `The saved workflow '${name}' at ${found.path} could not be read: ${found.detail}`,
    );
  }

  const headline =
    scope === undefined
      ? `No saved workflow named '${name}' in this project or globally.`
      : `No ${scope} workflow named '${name}'.`;
  return failure(`${headline}\n\n${describeAvailableWorkflows(cwd)}`);
}

/**
 * The names actually available in the two files, each with a scope label. Directionally scan each root (without masking) so that those covered by the project file
 * The global definition also appears in the manifest - this is how the model knows to specify `scope: "global"` to access it.
 */
function describeAvailableWorkflows(cwd: string): string {
  const project = listSavedWorkflows({ cwd, scope: "project" }).entries;
  const global = listSavedWorkflows({ cwd, scope: "global" }).entries;
  const tagged = [
    ...project.map((entry) => `${entry.name} (project)`),
    ...global.map((entry) => `${entry.name} (global)`),
  ];
  if (tagged.length === 0) {
    return "There are no saved workflows yet, in this project or globally. Use SaveWorkflow to create one, or pass an inline `script` instead.";
  }
  return `Available saved workflows: ${tagged.join(", ")}. Use ListSavedWorkflows for their descriptions.`;
}

/** A compact restatement of the parameter declaration, appended after parameter validation failure, so that the model can be corrected once instead of having to guess again. */
function describeArgsDeclaration(
  label: string,
  args: SavedWorkflowArgsDeclaration | undefined,
): string {
  const declared = Object.entries(args ?? {});
  if (declared.length === 0) return `${label} declares no arguments.`;
  return [
    `${label} declares:`,
    ...declared.map(([key, spec]) => {
      const notes = [
        spec.type,
        spec.required === true ? "required" : "optional",
        spec.default === undefined ? undefined : `default ${JSON.stringify(spec.default)}`,
      ].filter((note) => note !== undefined);
      return `- ${key} (${notes.join(", ")})${spec.description === undefined ? "" : `: ${spec.description}`}`;
    }),
  ].join("\n");
}
