// ============================================================
// FillWorkflowHole Tool - Fill in the function body of a blank space waiting for code
// ============================================================
// docs/dynamic-workflow/launch.md "The `FillWorkflowHole` tool"; engine side view
// apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Holes", port method
// `DynamicWorkflowRunPort.fillHole` (interfaces/dynamic-workflow-run.port.ts).
//
// The reason for splitting AmendWorkflow into two tools: complete **start nothing** - run keeps its id, journal and sub-agent,
// Just grow the paragraph written by the model in the blank space. The output shares a shape with CreateWorkflow / AmendWorkflow so that it is efficient
// The display payload of the script rides on the tool line as it is started, and the run card takes the latest copy under its run id.

import { z } from "zod";
import { CreateWorkflowOutputJsonSchema, CreateWorkflowOutputSchema } from "./create-workflow.js";
import { toToolJsonSchema } from "./json-schema.js";

export const FILL_WORKFLOW_HOLE_TOOL_NAME = "FillWorkflowHole";

/**
 * Violation description for "exactly one function body source". The same position and tone as `CREATE_WORKFLOW_SOURCE_CONFLICT_ERROR`;
 * The difference with AmendWorkflow is that not giving both here is also a violation - there is no function body that can be inherited.
 */
export const FILL_WORKFLOW_HOLE_SOURCE_ERROR =
  "Provide exactly one body source: `script` for the hole's statements written inline, or `path` for a file holding them (usually the fill file a rejected attempt was saved to). Passing both, or neither, is ambiguous.";

/**
 * Model surface input parameters. The `hole` is not here - that's the fact that resolveInput backfills (below), and the model's JSON schema doesn't list it.
 */
const FillWorkflowHoleModelInputSchema = z.object({
  run_id: z
    .string()
    .min(1)
    .describe("ID of the run that is waiting at the hole (from the hole notification)."),
  hole_id: z
    .string()
    .min(1)
    .describe(
      "The hole's site id from the notification or from GetWorkflowRun's holes, e.g. `hole#21b40fca`.",
    ),
  /**
   * The function body is just statements: no `hole(...)` calls, no arrows, no surrounding scripts. The tool puts it into the run archive
   * The script is compiled as a blank function body (docs/dynamic-workflow/launch.md "Input and output").
   */
  script: z
    .string()
    .min(1)
    .optional()
    .describe(
      "The body: only the statements of the hole's function, inline. This OR `path`, never both. It is compiled where the hole stands and sees every binding declared before it; it must return the hole's type.",
    ),
  /**
   * Rejected return attempt ("The fill file"): the inline commit is written to the fill file, and the diagnostic is given the line number of that file,
   * Next time, change only one line and return the same path.
   */
  path: z
    .string()
    .min(1)
    .optional()
    .describe(
      "A file holding those statements — usually the fill file named by a rejected attempt, edited in place. This OR `script`, never both.",
    ),
});

/**
 * The blank fact for resolveInput backfill (docs/dynamic-workflow/launch.md "Approval").
 *
 * Read it in both the permission determination (confirmation-free run of this session) and the confirmation window (blank name and type, draft path), and both places are
 * before the handler and must be synchronized - so resolveInput (asynchronous, the only read port in the whole process) is calculated and placed into the input parameters.
 * Normalized **unconditional coverage**: it is invalid for the model to fake it (same precedent as AmendWorkflow's `predecessor`).
 *
 * `owned_by_this_session` has been folded into the second condition of the amend rule: the run owned session ** and ** was not stopped by the user.
 * A run stopped by the user cannot still be waiting in the blank, so in practice this bit will only be false due to attribution.
 */
export const FillWorkflowHoleHoleSchema = z
  .object({
    /** Literal names left blank (`hole<T>("Decide on grouping", …)` of `"Decide on grouping"`). */
    name: z.string().min(1),
    /** The original text of the type actual parameters left blank (`Verdict`, `string[]`) is written according to the script. */
    type: z.string().min(1),
    /** Run's draft file (absolute path); absent when run does not remember the file. */
    draft_path: z.string().min(1).optional(),
    /** Leave blank to call the line number in the draft (starting from 1); absent if it cannot be read. */
    line: z.number().int().positive().optional(),
    owned_by_this_session: z.boolean(),
  })
  .strict();

export type FillWorkflowHoleHole = z.infer<typeof FillWorkflowHoleHoleSchema>;

/**
 * "This run returns to the original session and was not stopped by the user himself" - Confirmation-free owner rule
 * (docs/dynamic-workflow/launch.md "Approval" reads the item "Amending this session's runs").
 *
 * The same argument as `isAmendWorkflowOwnedPredecessor`: living in the contract, the permission service and the handler read the same predicate.
 * Receive `unknown`: The permission service gets the tool input parameters that have not been parsed, and the handler gets the parsed fact block.
 */
export function isFillWorkflowHoleOwnedRun(hole: unknown): boolean {
  if (!hole || typeof hole !== "object") return false;
  return (hole as Record<string, unknown>).owned_by_this_session === true;
}

/**
 * Runtime input parameters: those keys + backfilled `hole` on the model surface. `.strict()`: Any old spelling is a visible error here.
 * After normalization, `script` (the bytes of the function body) and `path` can be present at the same time - `path` is submitted and read as `script`, and the path is left as
 * The whole story follows the same "read once, read only once" discipline as AmendWorkflow.
 */
export const FillWorkflowHoleInputSchema = FillWorkflowHoleModelInputSchema.extend({
  hole: FillWorkflowHoleHoleSchema.optional(),
}).strict();

export type FillWorkflowHoleInput = z.infer<typeof FillWorkflowHoleInputSchema>;

/** JSON schema passed to the model: does not contain `hole`. */
export const FillWorkflowHoleInputJsonSchema = toToolJsonSchema(
  FillWorkflowHoleModelInputSchema.strict(),
);

/**
 * The output is `CreateWorkflowOutput` (same schema object, not a copy): the display payload is therefore on the protocol
 * Identical to the launch row, the UI's CreateWorkflow row renderer selects the row for this tool by its name. Completion doesn't start anything, so
 * `status: "backgrounded"` and `backgroundTaskId` are forever absent here.
 */
export const FillWorkflowHoleOutputSchema = CreateWorkflowOutputSchema;
export type FillWorkflowHoleOutput = z.infer<typeof FillWorkflowHoleOutputSchema>;
export const FillWorkflowHoleOutputJsonSchema = CreateWorkflowOutputJsonSchema;
