// ============================================================
// SaveWorkflow Tool - Save a dwf script along with metadata as a reusable definition in the project
// ============================================================

import { z } from "zod";
import { toToolJsonSchema } from "./json-schema.js";
import { CreateWorkflowDiagnosticSchema } from "./create-workflow.js";
import {
  SAVED_WORKFLOW_MAX_NAME_CHARS,
  SavedWorkflowArgsDeclarationSchema,
  SavedWorkflowScopeSchema,
  SavedWorkflowShadowingSchema,
} from "./saved-workflow.js";

export const SAVE_WORKFLOW_TOOL_NAME = "SaveWorkflow";

/**
 * "Give exactly one text source" violation description. The field is not called `path` because `path` has already been parsed and backfilled by this tool**
 * Drop point** (the confirmation window and UI read it), two fields with the same name, one is input and the other is output, will only make the model regard the save target as
 * The source file is passed in.
 */
export const SAVE_WORKFLOW_SOURCE_ERROR =
  "Provide exactly one script source: `script` for the body inline, or `script_path` for the file holding it (a draft, usually). Passing both, or neither, is ambiguous.";

/** Business failure description when the model passes in the script with its own frontmatter. */
export const SAVE_WORKFLOW_SENTINEL_IN_SCRIPT_ERROR =
  "The `script` must be the workflow body only — it already starts with a `/* pixcode-workflow` metadata block. Pass the metadata through the `description` / `whenToUse` / `args` fields instead; the block is written for you.";

export const SaveWorkflowInputSchema = z
  .object({
    name: z
      .string()
      .min(1)
      .max(SAVED_WORKFLOW_MAX_NAME_CHARS)
      .describe("File-safe identifier: letters, digits, dot, dash and underscore."),
    description: z
      .string()
      .min(1)
      .describe("One line saying what the workflow does."),
    whenToUse: z
      .string()
      .min(1)
      .optional()
      .describe("When this workflow is the right answer."),
    args: SavedWorkflowArgsDeclarationSchema.optional().describe(
      "Argument declarations the script reads off `args`.",
    ),
    script: z
      .string()
      .optional()
      .describe(
        "The script body, inline, without a metadata block. This OR `script_path`, never both.",
      ),
    /**
     * The second source of the text: a file already on disk,
     * Usually the draft that just ran. When the file has a metadata block, the block is discarded - the metadata is determined by the field called this time.
     * The user approves those fields, not the one in the document.
     */
    script_path: z
      .string()
      .min(1)
      .optional()
      .describe(
        "A file holding the script body, usually a draft a result named. This OR `script`, never both.",
      ),
    // The scope is stated by the model, not guessed by the system - there is no default value, it must be judged every time. Criterion Neutral: Whether the script
    // Reference something from this repository? Yes → project, no → global.
    scope: SavedWorkflowScopeSchema.describe(
      '"project" when the script depends on this repository; "global" when it depends on nothing in it. Required, no default.',
    ),
    /**
     * Traceability (docs/dynamic-workflow/launch.md "`SaveWorkflow`"): which run this definition is extracted from.
     * **Not the third text source** - the text can still only come from `script` / `script_path`, and the handler will not read it.
     * Its only purpose is to make the completion card of that run recognize that it has been saved.
     * (docs/dynamic-workflow/transcript-and-notifications.md "Which workflow a run is saved as"),
     * This is the only lasting connection between the model's surviving definition and that run: the name was renamed from the model, the script was rewritten in general,
     * Neither can connect back.
     */
    run_id: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Provenance only: the id of the run this workflow was distilled from, when saving a workflow that just ran. Pass it whenever you know it; it does not change what is saved.",
      ),
    // ——The following three fields are parsed and backfilled by `resolveInput`, and are not filled in by the model——
    // They are the facts to be displayed in the confirmation window: which file this save falls into, whether it is overwritten once, and whether it blocks another file.
    // Enter parameter instead of display because the parameter input channel is transparent transmission without schema for each client version. The old desktop and
    // legacy v3 can therefore also see the full content.
    /** Parsing backfill: file placement point. */
    path: z.string().min(1).optional(),
    /** Parsing backfill: The target already exists, and the approval this time is an **override**. */
    overwrite: z.boolean().optional(),
    /** Parsing backfill: Another file already has a definition with the same name (covering the fact for display in the confirmation window). Absent = no namesake. */
    shadowing: SavedWorkflowShadowingSchema.optional(),
  })
  .strict();

export type SaveWorkflowInput = z.infer<typeof SaveWorkflowInputSchema>;

export const SaveWorkflowInputJsonSchema = toToolJsonSchema(SaveWorkflowInputSchema);

/**
 * The output shares a schema with CreateWorkflow's diagnostic shape: both tools run the same type checker,
 * Asking the model to see different shaped diagnoses in two places simply teaches it to write two sets of parses.
 *
 * `overwritten` only appears when the file is actually written - the result of diagnosis-only does not have "overwritten" at all, send a
 * `false` will make the model think that the placement is successful.
 */
export const SaveWorkflowOutputSchema = z
  .object({
    diagnostics: z.array(CreateWorkflowDiagnosticSchema),
    ok: z.boolean(),
    response: z.string(),
    name: z.string().min(1),
    scope: SavedWorkflowScopeSchema,
    /** The file placement point (when it is not written, it is the location where it should have been written, so that the model can explain the error clearly). */
    path: z.string().min(1),
    overwritten: z.boolean().optional(),
  })
  .strict();

export type SaveWorkflowOutput = z.infer<typeof SaveWorkflowOutputSchema>;

export const SaveWorkflowOutputJsonSchema = toToolJsonSchema(SaveWorkflowOutputSchema);
