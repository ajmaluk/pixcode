// ============================================================
// AmendWorkflow Tool - revise a run: stop it if it is still going, import its finished work, start the revision
// ============================================================
//
// The reason for splitting CreateWorkflow into two tools: Revision is another action, another card - the model is not initiating anything,
// It's changing what the user is looking at, and the precursor may still be running. Both share the same output shape, so executor's
// There is only one copy of background tracking, `backgrounded` contract and display payload.

import { z } from "zod";
import { toToolJsonSchema } from "./json-schema.js";
import {
  WorkflowAdjustableSettingsSchema,
  WorkflowModelBindingsSchema,
} from "./workflow-settings.js";
import {
  WORKFLOW_RUN_LIFECYCLE_STATUSES,
  WORKFLOW_RUN_STOP_REASONS,
} from "./list-workflow-runs.js";

export const AMEND_WORKFLOW_TOOL_NAME = "AmendWorkflow";

/**
 * "At most a revised script" violation description. The same position and tone as `CREATE_WORKFLOW_SOURCE_CONFLICT_ERROR`;
 * The difference is that neither of them is **legal** here - that is "following the predecessor's script".
 */
export const AMEND_WORKFLOW_SOURCE_ERROR =
  "Provide at most one revised script: `path` for the script file you edited (the usual form), or `script` for the whole revised script inline. Passing both is ambiguous; omit both to keep the predecessor's script unchanged.";

/**
 * Model surface input parameters. Only `run_id` is required, and every other field follows the same rule: **If omitted, the predecessor will be used**. `predecessor` is not here - that is
 * resolveInput backfills the fact (below) that the model's JSON schema does not list it.
 */
const AmendWorkflowModelInputSchema = z.object({
  run_id: z
    .string()
    .min(1)
    .describe("ID of the run to amend (from a result, a notification, GetWorkflowRun or ListWorkflowRuns)."),
  /**
   * Both `script` and `path` are omitted = the script of the predecessor archive is used:
   * You don’t have to copy thousands of tokens of scripts again just to change the settings. Same life cycle as the two settings - `resolveInput` read predecessor
   * The script is backfilled in and stamped with `predecessor.script_inherited`. After that, the hook, confirmation window and handler all face the same copy.
   * script. The runtime schema must still accept the absence: after the hook is rewritten, the call-runner will verify it twice according to the original shape of the model.
   */
  script: z
    .string()
    .min(1)
    .optional()
    .describe(
      "The whole revised script, inline. This OR `path`, never both; omit both to keep the predecessor's script.",
    ),
  /**
   * The normal source of revision: the precursor script file changes one line in place,
   * Then hand the same path back. Inlining still closes, but it requires streaming the entire script over again - and that's what this path eliminates.
   */
  path: z
    .string()
    .min(1)
    .optional()
    .describe(
      "The revised script's file, usually the predecessor's own script file edited in place. This OR `script`, never both.",
    ),
  name: z
    .string()
    .min(1)
    .optional()
    .describe("Display label for the new run; defaults to the predecessor's."),
  /**
   * Three states (docs/dynamic-workflow/concurrency.md "Two bounds on a run"): omitted = use the upper bound of the predecessor,
   * `null` = disable (return to default concurrency), number = set (round down to at least 1, no upper limit). Tristate only lives up to `resolveInput`: there put it
   * Normalized to a number or absent, the value read by the confirmation window and handler is the value that will take effect. Runtime schema remains `nullable`
   * This is because after the hook is rewritten, the call-runner will verify the original shape of the model twice.
   */
  max_concurrency: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe(
      "Omit to keep the predecessor's limit, null to return to the default, a number to set one above or below it (only when the user asks).",
    ),
  /**
   * Three states, literally identical to `max_concurrency`:
   * Omitted = Inherit the selection of the predecessor (`resolveInput` **re-parse** after backfilling from the predecessor snapshot, so that one has been
   * Deleted models now fail instead of being dragged to the first opening of the subagent), `null` = clear (return to session model),
   * string = setting . Tristate only lives up to `resolveInput`: where it is normalized to a canonical string or absent.
   */
  subagent_model: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .describe(
      "Omit to keep the predecessor's choice, null for the session model, a model id to set one (only when the user asks, never a model under another provider the user did not name — ask them first if one would help).",
    ),
});

/**
 * resolveInput backfills the predecessor fact (step 2).
 *
 * Both the permission determination (no confirmation required for run of this session) and the confirmation window ("still running, will be stopped") read it, and both places are
 * before the handler and must be synchronized - so resolveInput (asynchronous, the only read port in the whole process) is calculated and placed into the input parameters.
 * Normalized **unconditional coverage**: the model fakes it as invalid (same precedent for saved.path).
 */
export const AmendWorkflowPredecessorSchema = z
  .object({
    name: z.string().min(1).optional(),
    status: z.enum(WORKFLOW_RUN_LIFECYCLE_STATUSES),
    stop_reason: z.enum(WORKFLOW_RUN_STOP_REASONS).optional(),
    owned_by_this_session: z.boolean(),
    /**
     * Neither `script` nor `path` is given in this call. The `script` in the input parameter is read from the predecessor archive by resolveInput. There is only one value: "presence is true":
     * According to the confirmation window, it says "script unchanged" in the lineage line, and the handler changes it to the copy and diagnostic first sentence of "inherit". together with the whole piece
     * Overwritten unconditionally, model falsification is invalid.
     */
    script_inherited: z.literal(true).optional(),
    /**
     * This revision will cause providers used by subagents that are unused by predecessors and sessions (deduplicated, in alphabetical order) to be present only when new ones are available.
     * Calculated by resolveInput from the session model, the model on the predecessor `run-launched` and the normalized model this time, together with the whole block
     * Unconditionally overwritten: the model can neither fake it nor erase it. Exit this session while present. Run without confirmation.
     * ({@link isAmendWorkflowOwnedPredecessor}): The full model name only proves that the writing method is clear, but does not prove that the user clicked the name.
     */
    introduces_providers: z.array(z.string().min(1)).nonempty().optional(),
  })
  .strict();

export type AmendWorkflowPredecessor = z.infer<typeof AmendWorkflowPredecessorSchema>;

/**
 * "This predecessor returns to the original session and was not stopped by the user himself" - Confirmation-free owner rule
 * (docs/dynamic-workflow/launch.md "Amending this session's runs").
 *
 * It lives in a contract rather than a permissions service because it now has **two** readers, and both readers must agree verbatim:
 * According to it, the permission service is released in the always-ask branch. When in-place concurrency encounters `not_live`, the handler will judge this time and fall back according to it.
 * The revision was originally about whether to open the window ("When the port says `not_live`"). Write it in both places, and one day you will get one
 * The call "Nothing is approved" quietly starts a new run.
 *
 * Receive `unknown`: The permission service gets the tool input parameters that have not been parsed, and the handler gets the parsed fact block.
 */
export function isAmendWorkflowOwnedPredecessor(predecessor: unknown): boolean {
  if (!predecessor || typeof predecessor !== "object") return false;
  const facts = predecessor as Record<string, unknown>;
  // Revisions introducing new providers are not exempt: the key is present as usual ask (docs/dynamic-workflow/launch.md
  // "Amending this session's runs"). Bugfix: Originally, only the ownership was looked at, and the main agent wrote the full name of another provider.
  // Model name, you can change the sub-agent to another bill without the user.
  return (
    facts.owned_by_this_session === true &&
    facts.stop_reason !== "user" &&
    facts.introduces_providers === undefined
  );
}

/**
 * Runtime input parameters: those keys in the model + backfilled `predecessor` and `script_line_offset`. `.strict()`:
 * Old spellings like `resume_from` are also visible errors here.
 */
export const AmendWorkflowInputSchema = AmendWorkflowModelInputSchema.extend({
  predecessor: AmendWorkflowPredecessorSchema.optional(),
  /**
   * Text line → file line offset, non-zero only if `path` file has `/* pixcode-workflow` block. with `predecessor`
   * The same gesture: the parsing result is not a fillable parameter, and the model's JSON schema does not list it.
   */
  script_line_offset: z.number().int().nonnegative().optional(),
  /** The two adjustable settings of the confirmation window are the same as CreateWorkflow and the same backfill rule (workflow-settings.ts). */
  adjustable_settings: WorkflowAdjustableSettingsSchema.optional(),
  /** The binding table parsed into the model named by the new script is the same as CreateWorkflow (the same name follows the binding of the predecessor, see launch.md). */
  model_bindings: WorkflowModelBindingsSchema.optional(),
}).strict();

export type AmendWorkflowInput = z.infer<typeof AmendWorkflowInputSchema>;

/** JSON schema passed to the model: does not contain `predecessor`, `script_line_offset`, `adjustable_settings` and `model_bindings`. */
export const AmendWorkflowInputJsonSchema = toToolJsonSchema(
  AmendWorkflowModelInputSchema.strict(),
);
