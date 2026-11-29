// ============================================================
// Two adjustable run settings in the confirmation window (shared by CreateWorkflow / AmendWorkflow)
// ============================================================
// docs/dynamic-workflow/launch.md「Adjusting the settings in the window」.
//
// Two schemas, one goes and one comes back:
//   - `WorkflowAdjustableSettingsSchema`: `resolveInput` backfills the fact that the entered parameters are entered, telling the confirmation window "This agent will apply
//     The value you changed in the window" and the local ceiling.
//   - `WorkflowSettingsAdjustmentSchema`: Respond to the changes brought back in `content` when the user presses Allow.
//
// The backfill block goes through the input parameter channel instead of `create_workflow` display: The field set of display is frozen (see
// warning on tool-result-metadata.ts), one more key will cause clients that strictly parse it to discard the entire connected graph together; the input channel pair
// Each client version does not have a schema. If the old client does not recognize this block, it will still draw the plain text conditional line. If the old agent does not write this block, the new client will
// It doesn't provide a change that it would throw away.

import { z } from "zod";

/** The maximum length of the canonical form `providerId/modelId[$level]` (providerId for team packages is UUID). */
const WORKFLOW_SETTINGS_MAX_MODEL_CHARS = 512;

/**
 * `resolveInput` backfills the "Confirm window is adjustable" fact. Same as `script_line_offset`, `AmendWorkflow.predecessor`
 * Posture: Parse results instead of fillable parameters. The JSON schema of the model does not list it, and hard-filling of the model will be unconditionally overwritten.
 */
export const WorkflowAdjustableSettingsSchema = z
  .object({
    /** The host has a model directory and can parse the model selected in the confirmation window. When false, the confirmation window only allows the upper limit to be adjusted, and the model line is one sentence. */
    subagent_model: z.boolean(),
    /**
     * Default concurrency D (the key name is earlier than the concept of "default concurrency" and is reserved for compatibility with the old end); absent when the port cannot be stated. It is not an upper limit:
     * The stepper does not have an upper bound, just use it to write the prompt and judgment of "default N" as "equal to default = do not set its own bound".
     */
    concurrency_ceiling: z.number().int().positive().optional(),
  })
  .strict();

export type WorkflowAdjustableSettings = z.infer<typeof WorkflowAdjustableSettingsSchema>;

/** The maximum number of different model names that a script can name (the upper limit of the binding table entries). Far more than any real script, just to keep the table bounded. */
export const WORKFLOW_MODEL_BINDINGS_MAX_ENTRIES = 64;
/** The maximum length of a model name in the script (the name is the model id or `providerId/modelId[$level]`). */
const WORKFLOW_MODEL_NAME_MAX_CHARS = 512;

/**
 * Models of script names → canonical form (docs/dynamic-workflow/launch.md "Models the script names"): key is script
 * The name written **verbatim** (without trim: this is the string that is included in the persona at runtime), and the value is `providerId/modelId[$level]`.
 *
 * The same posture and the same channel as {@link WorkflowAdjustableSettingsSchema}: `resolveInput` backfills the input parameters.
 * The model's JSON schema does not list it, and the model's hard-filling will be unconditionally overwritten. The confirmation window does not draw it by name (the choice of the script is that of the author model
 * Decision), only based on its presence, the sentence about the model was changed to "The subagent runs by default in"; its field was not changed in the response.
 */
export const WorkflowModelBindingsSchema = z
  .record(
    z.string().min(1).max(WORKFLOW_MODEL_NAME_MAX_CHARS),
    z.string().trim().min(1).max(WORKFLOW_SETTINGS_MAX_MODEL_CHARS),
  )
  .refine((bindings) => Object.keys(bindings).length <= WORKFLOW_MODEL_BINDINGS_MAX_ENTRIES, {
    message: `at most ${WORKFLOW_MODEL_BINDINGS_MAX_ENTRIES} model names`,
  });

export type WorkflowModelBindings = z.infer<typeof WorkflowModelBindingsSchema>;

/**
 * The settings changed by the user in the confirmation window, that is, the `content` of the Allow response. Use the tool's own field names and three states: omitted = unchanged,
 * `null` = return to default (session model / default concurrency), value = setting - identical to the three states of the `AmendWorkflow` model face, verbatim,
 * So there is only one set of parsing on the agent side.
 *
 * Deliberately **not** strict: the response comes from the client, and the broker only gets the two keys it recognizes and discards the rest, not because of one it doesn't recognize.
 * The key will invalidate the two changes made by the user.
 */
export const WorkflowSettingsAdjustmentSchema = z.object({
  subagent_model: z
    .string()
    .trim()
    .min(1)
    .max(WORKFLOW_SETTINGS_MAX_MODEL_CHARS)
    .nullable()
    .optional(),
  max_concurrency: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional(),
});

export type WorkflowSettingsAdjustment = z.infer<typeof WorkflowSettingsAdjustmentSchema>;

/** Parse a response `content`: a change consisting of recognized keys; an inconsistent shape or not a key is `undefined`. */
export function parseWorkflowSettingsAdjustment(
  content: unknown,
): WorkflowSettingsAdjustment | undefined {
  const parsed = WorkflowSettingsAdjustmentSchema.safeParse(content);
  if (!parsed.success) return undefined;
  const adjustment: WorkflowSettingsAdjustment = {};
  if (parsed.data.subagent_model !== undefined) {
    adjustment.subagent_model = parsed.data.subagent_model;
  }
  if (parsed.data.max_concurrency !== undefined) {
    adjustment.max_concurrency = parsed.data.max_concurrency;
  }
  return Object.keys(adjustment).length === 0 ? undefined : adjustment;
}
