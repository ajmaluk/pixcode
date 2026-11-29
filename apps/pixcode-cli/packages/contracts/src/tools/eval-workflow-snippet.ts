// ============================================================
// EvalWorkflowSnippet Tool - synchronously compile and run a dynamic workflow snippet (scratch facade)
// ============================================================
// Experimental channels for workflow authoring:
// The same compilation / lowering / sandbox / world-read execution surface, memory journal, completely transient.

import { z } from "zod";
import { CreateWorkflowDiagnosticSchema, WORKFLOW_SOURCE_MISSING_HINT } from "./create-workflow.js";
import { toToolJsonSchema } from "./json-schema.js";

export const EVAL_WORKFLOW_SNIPPET_TOOL_NAME = "EvalWorkflowSnippet";

/** The default snippet wall clock is 60s; the upper limit is 600s (a margin is required to test the real build class check). */
export const EVAL_WORKFLOW_SNIPPET_DEFAULT_TIMEOUT_MS = 60_000;
export const EVAL_WORKFLOW_SNIPPET_MAX_TIMEOUT_MS = 600_000;
export const EVAL_WORKFLOW_SNIPPET_MIN_TIMEOUT_MS = 1_000;

/** Both sources are given (same tone as the other three tools). */
export const EVAL_WORKFLOW_SNIPPET_SOURCE_CONFLICT_ERROR =
  "Provide exactly one snippet source: `code` for the snippet inline, or `path` for a file holding it. Passing both is ambiguous.";

/** None: Most likely the parameters were not parsed. See {@link WORKFLOW_SOURCE_MISSING_HINT} for the reason. */
export const EVAL_WORKFLOW_SNIPPET_SOURCE_MISSING_ERROR = `No snippet source arrived. Pass \`code\` for the snippet inline, or \`path\` for a file holding it. ${WORKFLOW_SOURCE_MISSING_HINT}`;

const EvalWorkflowSnippetModelInputSchema = z
  .object({
    code: z
      .string()
      .min(1)
      .optional()
      .describe("The snippet, inline. This OR `path`, never both."),
    /**
     * Second source of the fragment. **The entire file is code**:
     * Fragments do not preserve the semantics of definitions, and a file that happens to begin with `/* pixcode-workflow` should not be stripped off as a declaration block.
     */
    path: z
      .string()
      .min(1)
      .optional()
      .describe("A file holding the snippet, read whole. This OR `code`, never both."),
    timeoutMs: z
      .number()
      .int()
      .min(EVAL_WORKFLOW_SNIPPET_MIN_TIMEOUT_MS)
      .max(EVAL_WORKFLOW_SNIPPET_MAX_TIMEOUT_MS)
      .optional()
      .describe("Wall clock for the whole snippet, in ms. Default 60000, at most 600000."),
  })
  .strict();

/**
 * Runtime input parameters: those fields in the model + `script` backfilled by `resolveInput`.
 *
 * `script` is always equal to the normalized `code`. Three other tools for submitting scripts (CreateWorkflow/AmendWorkflow/
 * FillWorkflowHole) fields are called `script`, read-only `tool_input.script`'s PreToolUse hook was originally on the fragment
 * If nothing is read, the system is released silently (2026-10 user return test). `code` reserved: UI rendering and existing hooks to read it.
 * Same gesture as `CreateWorkflow.script_line_offset` - the parsing result, the model's JSON schema does not list it;
 * If the model is filled in hard, normalization will be overridden unconditionally.
 */
export const EvalWorkflowSnippetInputSchema = EvalWorkflowSnippetModelInputSchema.extend({
  script: z.string().min(1).optional(),
}).strict();

export type EvalWorkflowSnippetInput = z.infer<typeof EvalWorkflowSnippetInputSchema>;

/** JSON schema passed to the model: does not contain `script`. */
export const EvalWorkflowSnippetInputJsonSchema = toToolJsonSchema(
  EvalWorkflowSnippetModelInputSchema,
);

// The limit of logs (all payloads on the protocol boundary are bounded): number of entries × length of a single entry. Excess logs will be truncated and marked on the service side.
export const EVAL_WORKFLOW_SNIPPET_MAX_LOGS = 100;
export const EVAL_WORKFLOW_SNIPPET_MAX_LOG_CHARS = 2_048;
/** The upper limit of serialization of top-level return values ​​(harness does not measure artifact volume - this boundary belongs to the service/tool ​​layer). */
export const EVAL_WORKFLOW_SNIPPET_MAX_ARTIFACT_BYTES = 256 * 1024;

export const EvalWorkflowSnippetOutputSchema = z
  .object({
    /** Compilation is clean and the script is normal return is true; diagnostics present or run failure (timeout/throw error/cap) is false. */
    ok: z.boolean(),
    diagnostics: z.array(CreateWorkflowDiagnosticSchema),
    /** Engine `log()` events are captured in arrival order (bounded; when truncated, the last entry is the annotation). */
    logs: z.array(z.string().max(EVAL_WORKFLOW_SNIPPET_MAX_LOG_CHARS)),
    /** Model-oriented text: product serialization / diagnostic list / structured failure (error code + message). */
    response: z.string(),
    durationMs: z.number().int().nonnegative(),
  })
  .strict();

export type EvalWorkflowSnippetOutput = z.infer<typeof EvalWorkflowSnippetOutputSchema>;

export const EvalWorkflowSnippetOutputJsonSchema = toToolJsonSchema(
  EvalWorkflowSnippetOutputSchema,
);
