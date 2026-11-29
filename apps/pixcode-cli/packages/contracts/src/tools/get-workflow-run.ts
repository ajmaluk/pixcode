// ============================================================
// GetWorkflowRun Tool - Adaptation details for a single workflow run (Progress Summary/Product/Failure)
// ============================================================

import { z } from "zod";
import { toToolJsonSchema } from "./json-schema.js";
import {
  GET_WORKFLOW_RUN_ROSTER_LIMITS,
  GetWorkflowRunHealthSchema,
  GetWorkflowRunPhaseSchema,
  GetWorkflowRunSubagentSchema,
} from "./get-workflow-run-roster.js";
import { WorkflowRunSummarySchema } from "./list-workflow-runs.js";

// The schema of the situation section (stage / subagent / health) lives in get-workflow-run-roster.ts, and is exported here as it is.
// to keep the import path of `@pixcode/contracts` unchanged.
export * from "./get-workflow-run-roster.js";

export const GET_WORKFLOW_RUN_TOOL_NAME = "GetWorkflowRun";

export const GetWorkflowRunInputSchema = z
  .object({
    // snake_case follows the `task_id` of TaskOutput: in the eyes of the model, these two keys are run/task identifiers of the same family.
    // Forking the naming style will just make it guess between the two tools.
    run_id: z
      .string()
      .min(1)
      .describe("The workflow run ID to inspect (as returned by CreateWorkflow or ListWorkflowRuns)"),
  })
  .strict();

export type GetWorkflowRunInput = z.infer<typeof GetWorkflowRunInputSchema>;

export const GetWorkflowRunInputJsonSchema = toToolJsonSchema(GetWorkflowRunInputSchema);

/**
 * The progress and usage of run (observable surface, without any upper limit). `nodesObserved` is the number of rows of dropped nodes (sum of three states),
 * Never pretend to be the "total number of steps": there is no static total number in a dynamic workflow, and `queued` only exists in the event phase and does not fall into the library.
 */
export const GetWorkflowRunUsageSchema = z
  .object({
    spentTokens: z.number(),
    nodesObserved: z.number(),
    nodesRunning: z.number(),
    nodesCompleted: z.number(),
    nodesFailed: z.number(),
  })
  .strict();

/** An actor site instance. `persona` is not intentional: the entire system prompt is a natural unbounded field. */
export const GetWorkflowRunActorSchema = z
  .object({
    siteId: z.string(),
    ordinal: z.number(),
    name: z.string().optional(),
  })
  .strict();

/**
 * A `log()` narrative. `at` is the time when this event was written into the journal (`dwf_event.time_created`), and the model is based on it
 * Renders "how long ago"; absent from old journals without this column, such rows do not have the age prefix - **never** use the read-time
 * `Date.now()` , that would mark the entire narrative from a week ago as "just".
 */
export const GetWorkflowRunLogEntrySchema = z
  .object({
    sequence: z.number(),
    message: z.string(),
    at: z.number().optional(),
  })
  .strict();

/**
 * An escalation question that is parked at this moment, waiting for an answer from the main agent.
 *
 * This is the **query bottom line** after the upgrade notification is discarded, and it is also the only discovery surface on the model side: `ResolveWorkflowQuestion` only recognizes
 * `qid`, while notifications have two known discard paths (stale branch generation/shutdown). `askedAt` lets the model
 * You can tell "how long this problem has been waiting for" - no timeout will take care of it.
 */
export const GetWorkflowRunPendingQuestionSchema = z
  .object({
    qid: z.string(),
    /** Asking actor, `site@ordinal` form. */
    actor: z.string(),
    /** The human-readable name of the actor; anonymous actors are absent (readers decide how to render "unnamed"). */
    actorName: z.string().optional(),
    question: z.string(),
    context: z.string().optional(),
    /** Question time (epoch ms, the same as createdAt / updatedAt). */
    askedAt: z.number(),
  })
  .strict();

/** The upper bound of `holes` is the same as the upper bound of the display contract (docs/dynamic-workflow/presentation.md). */
export const GET_WORKFLOW_RUN_MAX_HOLES = 32;

/**
 * Leave a blank space (docs/dynamic-workflow/authoring.md "Holes"). `waiting` is used for waiting for the main agent
 * `FillWorkflowHole` fills in the function body, `filled` has been filled in; `since` / `filledAt` is the same as createdAt.
 * As with the upgrade issue, this is the only surface found on the model side after notifications are lost.
 */
export const GetWorkflowRunHoleSchema = z
  .object({
    /** Leave the site id blank (`hole#21b40fca`, name key), the `hole_id` of `FillWorkflowHole` is it. */
    siteId: z.string(),
    ordinal: z.number(),
    /** Leave blank the literal name. */
    name: z.string(),
    /** Type actual parameter text (`Verdict`). */
    type: z.string(),
    state: z.enum(["waiting", "filled"]),
    /** Arrival time (epoch ms); present when `waiting` is present. */
    since: z.number().optional(),
    /** Completion time (epoch ms); present when `filled` is present. */
    filledAt: z.number().optional(),
    /** Complete its session. */
    filledBy: z.string().optional(),
  })
  .strict();

export type GetWorkflowRunHole = z.infer<typeof GetWorkflowRunHoleSchema>;

/**
 * A **user interface product**: the script is published to the user via `artifact.*`
 * The output is now placed in front of the user as a card.
 *
 * ⚠ Terminology: There are two different things from the `result` (the top-level return value of the script, also called artifact inside the engine) on the output of this tool.
 * thing**. The usage on the model side is also different: `result` is the content to be reported, and the product is to be pressed
 * The title **quotes** something.
 *
 * Deliberately **without `uri`**: the model cannot read the tool-artifact store. The field takes the value of **latest version** (`version` is the version
 * number, historical version metadata is on the UI side panel).
 */
export const GetWorkflowRunArtifactSchema = z
  .object({
    id: z.string(),
    kind: z.enum(["file", "markdown", "chart", "table", "metrics", "board"]),
    /** Card title; absent when the script is not given (the default title of the facade is id). */
    title: z.string().optional(),
    /** Latest version number. */
    version: z.number(),
    /** MIME of the content product; preset boards are absent. */
    contentType: z.string().optional(),
    /** The number of bytes of the latest version of the content product; the preset billboard is absent. */
    bytes: z.number().optional(),
    /** The workspace origin of the content product (the bytes have been copied into the store, this is just "where it was"). */
    sourcePath: z.string().optional(),
    /** The number of tags `report` received by the preset billboard; the content product is always 0. */
    itemCount: z.number(),
    /** run's deliverable (at most one), ranked first in the list. */
    primary: z.literal(true).optional(),
  })
  .strict();

/** Structural failure. `code` is a stable discriminant key - the model must be able to distinguish between "the process is dead" and "the script really failed". */
export const GetWorkflowRunErrorSchema = z
  .object({
    code: z.string(),
    message: z.string(),
    /** Only present when `code === "ProviderStop"`. */
    providerStop: z
      .object({
        kind: z.enum([
          "auth",
          "not_configured",
          "model_unavailable",
          "invalid_request",
          "quota",
          "other",
        ]),
        reason: z.string(),
        providerId: z.string().optional(),
        providerLabel: z.string().optional(),
        modelId: z.string().optional(),
        providerCode: z.string().optional(),
        subagent: z.string().optional(),
        subagentName: z.string().optional(),
        phase: z.string().optional(),
        rawMessage: z.string().optional(),
        resetAt: z.number().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

/** Character upper bound for `summary`. A one-sentence budget: anything beyond it is not an abstract, but another report. */
export const GET_WORKFLOW_RUN_SUMMARY_MAX_CHARS = 400;

export const GetWorkflowRunOutputSchema = WorkflowRunSummarySchema.extend({
  /**
   * A word about the situation: status + how long it has been run/finished + stage position + number of steps and on-the-fly breakdown + questions to be answered + final progress.
   * Deterministically spelled out by the handler from the following structured fields (no model involvement), so the same snapshot is always spelled out
   * The same sentence; the upper bound {@link GET_WORKFLOW_RUN_SUMMARY_MAX_CHARS}, when exceeded, the entire sentence will be discarded.
   */
  summary: z.string().max(GET_WORKFLOW_RUN_SUMMARY_MAX_CHARS),
  /**
   * The time at which this snapshot was read (epoch ms). Every "how long ago" on the model surface is calculated for it——
   * Only by outputting one ruler at a time can two ages be compared. `formatModelContent` only accepts one parameter (core's ToolEntry
   * contract), so the read clock can only occur in the handler and bring the result with the output; the formatter is therefore
   * A pure function of `(output) => text` that can be pinned literally.
   */
  generatedAt: z.number(),
  usage: GetWorkflowRunUsageSchema,
  /**
   * This run's own concurrency upper bound (the number of subagents flying at the same time), **only present when it is lower than the current ceiling**: running on the ceiling
   * run has nothing to say (same as pendingQuestions' "nothing means absence"). AmendWorkflow omits `max_concurrency`
   * This is the value that is inherited from time to time - this is how the model knows what a revision will inherit.
   */
  maxConcurrency: z.number().int().positive().optional(),
  /**
   * On which model the subagent of this run runs, the standard form is `providerId/modelId[$reasoningLevel]`, ** only when setting
   * Presence**: There is nothing to say about the run that follows the session model (same as `maxConcurrency`'s "no or absent").
   * AmendWorkflow inherits this value when `subagent_model` is omitted.
   */
  subagentModel: z.string().optional(),
  /**
   * The model named by the script of this run: the name written verbatim by the script → canonical form, **only present when the script named the model**.
   * The model with the same name in AmendWorkflow inherits these bindings.
   */
  modelBindings: z.record(z.string(), z.string()).optional(),
  /**
   * The script file of this run has been written as it should be seen on the model surface (under the session working directory is the relative path of the workspace,
   * Otherwise absolute path). **Only recorded files in this run
   * Always present** (same as "subagentModel"'s "absent"): projects that cannot be written in draft, projects initiated before this feature
   * There is nothing to say about run. When present, it is the `path` that should be passed to `AmendWorkflow` next time.
   */
  scriptPath: z.string().optional(),
  actors: z.array(GetWorkflowRunActorSchema),
  /** `log()` The tail of events, in chronological order (sequence ascending order). If there are no log events, the array will be empty. */
  logTail: z.array(GetWorkflowRunLogEntrySchema),
  /**
   * Phase table: The declared phases in the declaration sequence, followed by those that have been "entered but not declared". **The script does not have a declaration phase, and there is only one
   * The integer field is absent when it has not been entered** - there is no such thing as a stage in such a run, and an empty array reads like "the stage table is empty".
   */
  phases: z.array(GetWorkflowRunPhaseSchema).max(GET_WORKFLOW_RUN_ROSTER_LIMITS.maxPhases).optional(),
  /**
   * Sub-agent roster, in order of casting. **Constantly present**, run without an actor is an empty array: same as `phases`
   * The difference is, "How many subagents does this run have?" is always a question with an answer, and 0 is that answer.
   *
   * The parallel `actors` are deliberately not merged: it is a constant identity table, where each item is a read-time snapshot.
   */
  subagents: z.array(GetWorkflowRunSubagentSchema).max(GET_WORKFLOW_RUN_ROSTER_LIMITS.maxSubagents),
  /** The roster has been crossed by this line. If not, it is absent (same as `truncated` family: do not hit `false`). */
  subagentsTruncated: z.literal(true).optional(),
  /** run The whole thing is still moving. Always present. */
  health: GetWorkflowRunHealthSchema,
  /**
   * The top-level return value of the script, **serialized to text** (string as is, rest pretty JSON). Only completed
   * Run is only present; `undefined` is the result of the integer field being absent.
   *
   * The reason for collecting string instead of original value: model-oriented serialization has the only implementation in core
   * (`serializeWorkflowArtifact`, which is shared by completion notifications and TaskOutput). Releasing the original value is equivalent to allowing "the same
   * The run product looks different in the notification than it does in the tool."
   */
  result: z.string().optional(),
  /** errored is always present; stopped is only present for provider / interrupted. The code is exposed as it is, not folded. */
  error: GetWorkflowRunErrorSchema.optional(),
  /**
   * Escalation questions for which answers are not yet available at this time, in the order in which they are asked. **The integer field is absent for zero entries** (same as port projection, no empty array is sent):
   * The read side accordingly makes the entire pending area disappear instead of rendering an empty section.
   */
  pendingQuestions: z.array(GetWorkflowRunPendingQuestionSchema).optional(),
  /**
   * Blank space for this run (docs/dynamic-workflow/launch.md "The `FillWorkflowHole` tool"; engine documentation
   * "The run snapshot"): Everywhere we have reached, `waiting` is waiting for the function body of the main agent, and `filled` has been filled in.
   * Same rules as pendingQuestions: **zero full field is absent**, bounded 32; it is the query summary after the blank notification is lost.
   */
  holes: z.array(GetWorkflowRunHoleSchema).max(GET_WORKFLOW_RUN_MAX_HOLES).optional(),
  /**
   * The user interface products that have been released by this run, in the order of first release, are attached in any status (a run that is still running may also
   * The first image has been delivered). **The part time field is absent**, the same as pendingQuestions. Bounded 32
   * (= `ARTIFACT_CAPS.maxArtifactsPerRun`, the maximum number of ids a run can have).
   */
  artifacts: z.array(GetWorkflowRunArtifactSchema).optional(),
}).strict();

export type GetWorkflowRunOutput = z.infer<typeof GetWorkflowRunOutputSchema>;

export const GetWorkflowRunOutputJsonSchema = toToolJsonSchema(GetWorkflowRunOutputSchema);
