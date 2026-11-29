// ============================================================
// CreateWorkflow Tool - typecheck a dynamic-workflow script and start a background run
// ============================================================

import { z } from "zod";
import { toToolJsonSchema } from "./json-schema.js";
import { SAVED_WORKFLOW_MAX_NAME_CHARS, SavedWorkflowScopeSchema } from "./saved-workflow.js";
import {
  WorkflowAdjustableSettingsSchema,
  WorkflowModelBindingsSchema,
} from "./workflow-settings.js";

export const CREATE_WORKFLOW_TOOL_NAME = "CreateWorkflow";

/**
 * Teach the model to write the built-in skill name of the workflow (apps/pixcode-cli/packages/bundled-skills/skills/<name>/SKILL.md).
 * The resolveInput of the four authoring tools (Create/Amend/Save/EvalWorkflowSnippet) uses it as the door: there is no
 * Refuse to submit the script after loading this skill (docs/dynamic-workflow/authoring.md "The authoring surface").
 * It lives in contracts because both the core gate and the bootstrap skill package read it, and the two cannot import each other.
 */
export const DYNAMIC_WORKFLOW_SKILL_NAME = "dynamic-workflows";

/**
 * The common tail sentence of "Not a single source has arrived" (CreateWorkflow and EvalWorkflowSnippet; both fields are optional).
 *
 * Bug reason: When the parameter is not legal JSON, the adapter records `model.tool_input.normalize_failed` and then restores the call to
 * `{}` (adapters/src/model/tool-input-normalization.ts), `{}` can pass the schema, so in "exactly one source"
 * failed. The old copy combined "give more" and "give no more" into the sentence "...or none, is ambiguous", which is clearly scripted and cannot be read by the model.
 * The reason is that the same bad call will be reissued unchanged. So "not given" is made into a separate sentence, and the most common reasons and ways to avoid it are stated.
 */
export const WORKFLOW_SOURCE_MISSING_HINT =
  "If you did pass one, the call's arguments were not valid JSON, and a call that does not parse arrives empty. The usual cause is an unescaped backslash or double quote in the inline source: inside a JSON string a regex's `\\d` must be written `\\\\d`. Escape it, or write the source to a file and pass `path`.";

/** More sources were given (choose to withdraw). It is written as a constant because the model is its only reader, and the three paths are in the same sentence. */
export const CREATE_WORKFLOW_SOURCE_CONFLICT_ERROR =
  "Provide exactly one workflow source: `script` for a one-off script written inline, `saved` to run a workflow saved in this project, or `path` for a script file on disk (the file a previous result named). Passing more than one is ambiguous.";

/** No source at all: probably the parameters were not parsed (see {@link WORKFLOW_SOURCE_MISSING_HINT}). */
export const CREATE_WORKFLOW_SOURCE_MISSING_ERROR = `No workflow source arrived. Pass \`script\` for a one-off script written inline, \`saved\` to run a workflow saved in this project, or \`path\` for a script file on disk. ${WORKFLOW_SOURCE_MISSING_HINT}`;

/** `args` is a violation specification that only belongs to `path` sources (`saved` has its own `saved.args`, which is not declared in inline scripts). */
export const CREATE_WORKFLOW_ARGS_WITHOUT_PATH_ERROR =
  "`args` belongs to the `path` source: it carries values for the arguments a script file declares in its `/* pixcode-workflow` block. For a saved workflow pass `saved.args`; an inline `script` declares no arguments, so it takes none.";

/**
 * `saved` source. The model fills in `name`, optional `args` and `scope` (for disambiguation); `path` is `resolveInput`
 * The fact that **backfill** is done after parsing, and `scope` becomes the hit one after normalization, so both are optional.
 *
 * The normalized input is therefore a valid execution state of `script` and `saved` **simultaneously present** - which is why XOR cannot be written in
 * zod (see {@link CreateWorkflowInputSchema}).
 */
export const CreateWorkflowSavedSourceSchema = z
  .object({
    name: z
      .string()
      .min(1)
      .max(SAVED_WORKFLOW_MAX_NAME_CHARS)
      .describe("Name of a saved workflow (see ListSavedWorkflows)."),
    args: z
      .record(z.string(), z.unknown())
      .optional()
      .describe("Values for the arguments the saved workflow declares."),
    /** Parsing backfill: save the placement point of the file. The model is not filled in. */
    path: z.string().min(1).optional(),
    /**
     * Disambiguation: Which file should this workflow be taken from? By default, the existing search order is followed (when the same name is used, the project file covers the global file).
     * After normalization, `scope` becomes the **hit** one, see create-workflow-source.ts.
     */
    scope: SavedWorkflowScopeSchema.optional().describe(
      "Which archive to take it from; omit for the normal lookup order.",
    ),
  })
  .strict();

export type CreateWorkflowSavedSource = z.infer<typeof CreateWorkflowSavedSourceSchema>;

/**
 * Runtime `saved` block: Model face fields + `draft`.
 *
 * `draft` is the **drop point** that is backfilled after `resolveInput` writes the working copy: the saved definition will never be changed because of a run, it is this copy that needs to be changed in the model. it is related to
 * `AmendWorkflow.predecessor` same posture - the fact is calculated by the tool, the model's JSON schema does not list it, so the model
 * I don’t think I should fill in a path. When writing is impossible the field is entirely absent (the draft is a best effort).
 */
export const CreateWorkflowResolvedSavedSourceSchema = CreateWorkflowSavedSourceSchema.extend({
  draft: z.string().min(1).optional(),
}).strict();

export type CreateWorkflowResolvedSavedSource = z.infer<
  typeof CreateWorkflowResolvedSavedSourceSchema
>;

/**
 * There are three sources of executables, and there is exactly one - but this XOR is **deliberately not written on the schema**.
 *
 * The reason is normalization: after `resolveInput` parses the saved script (or `path` file), the input also contains
 * `script` (the bytes to run) vs. `saved` / `path` (its ins and outs). A superRefine will blow up in two places
 * This legal shape - the handler's own `parse`, and the call-runner's secondary verification after the hook rewrites the input - and
 * **Only explodes on non-inline paths, which is the kind of error that goes online without being detected. XOR is therefore represented by `entry.validateInput` in
 * **Model input parameters** are forced, and that's the only place where it's true. JSON schema cannot express refinement originally.
 * The model side is guided by field descriptions.
 */
const CreateWorkflowModelInputSchema = z
  .object({
    name: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Short run label in the user's language. Always pass it for an inline script; defaults to the saved workflow's name.",
      ),
    script: z
      .string()
      .optional()
      .describe(
        "The whole workflow script, inline. Exactly one of `script`, `saved` and `path`.",
      ),
    saved: CreateWorkflowSavedSourceSchema.optional().describe(
      "A saved workflow to run, by name. Exactly one of `script`, `saved` and `path`.",
    ),
    /**
     * The third source:
     * A script file on disk. It's a **return** to an inline commit - the tool writes a draft, the results name that file, and the next time the model
     * Change just one line and return the same path. Files with `/* pixcode-workflow` blocks are parsed as saved (blocks stripped,
     * The body is used as a script, and `args` is verified according to the declaration in the block).
     */
    path: z
      .string()
      .min(1)
      .optional()
      .describe(
        "A script file on disk (relative or absolute), usually the file a previous result named. Exactly one of `script`, `saved` and `path`.",
      ),
    /**
     * Arguments declared in the `path` file. `saved` has its own `saved.args` (the same set of validation rules), which is not declared in the inline script.
     * So this field goes hand in hand with `path` - `validateInput` pins this on the model input parameter.
     */
    args: z
      .record(z.string(), z.unknown())
      .optional()
      .describe("Values for the arguments a `path` file declares. Only with `path`."),
    /**
     * run's own concurrency upper bound (docs/dynamic-workflow/concurrency.md "Two bounds on a run"). above or below
     * By default, any concurrency is allowed and there is no upper limit: `resolveInput` only rounds down to at least 1. What the confirmation window and handler see is what will take effect.
     * value. Absence is concurrency by default. Set only when the user requires it - provider current limit is adaptive at runtime, and the model should not use it as insurance.
     */
    max_concurrency: z
      .number()
      .int()
      .positive()
      .optional()
      .describe(
        "Subagents working at once, above or below the default. Only when the user asks for more or less parallelism; never as a reaction to provider errors.",
      ),
    /**
     * On which model this run subagent runs. and
     * `max_concurrency` sibling: model face accepts a loose string, `resolveInput` is resolved into by model directory port
     * Canonical form `providerId/modelId[$reasoningLevel]` - what the confirmation window and handler read is the value that will take effect.
     * If you can't figure it out, it will be returned as a business failure before opening the window. The master agent itself remains on the session model; absent, so are the subagents.
     */
    subagent_model: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "Model for the subagents (`providerId/modelId` or a model id). Only when the user asks, and never a model under another provider the user did not name — ask them first if one would help; you stay on the session model.",
      ),
    // Revision continuation is not here: it is the work of `AmendWorkflow` (amend-workflow.ts). `.strict()` makes the old way of writing `resume_from` a visible schema error,
    // Rather than being silently ignored and then turned into a full-price rerun.
  })
  .strict();

/**
 * Runtime input parameters: those fields in the model + the fact of `resolveInput` backfill.
 *
 * Backfill items are in the same pose as `AmendWorkflow.predecessor` - the model's JSON schema does not list them because they are not
 * Fillable parameters are analytical results; if the model is filled in hard, normalization will override it unconditionally.
 */
export const CreateWorkflowInputSchema = CreateWorkflowModelInputSchema.extend({
  saved: CreateWorkflowResolvedSavedSourceSchema.optional(),
  /**
   * Text line → file line offset (non-zero if `path` / `saved` files have metadata blocks). When the diagnosis is reported by file line
   * Add it so that the line numbers can be glued directly into an `Edit` of the file.
   */
  script_line_offset: z.number().int().nonnegative().optional(),
  /**
   * Confirm the two settings that can be adjusted in the window (docs/dynamic-workflow/launch.md "Adjusting the settings in the window"),
   * The port is backfilled by `resolveInput` when present. Same as above: parsing the results, the model’s JSON schema does not list it.
   */
  adjustable_settings: WorkflowAdjustableSettingsSchema.optional(),
  /**
   * The model named by the script is parsed into a binding table (docs/dynamic-workflow/launch.md "Models the script names"),
   * `resolveInput` backfill. Same as above: parsing the results, the model’s JSON schema does not list it.
   */
  model_bindings: WorkflowModelBindingsSchema.optional(),
}).strict();

export type CreateWorkflowInput = z.infer<typeof CreateWorkflowInputSchema>;

/** The JSON schema handed to the model: does not contain `script_line_offset`, `adjustable_settings` and `model_bindings`, and `saved` does not contain `draft`. */
export const CreateWorkflowInputJsonSchema = toToolJsonSchema(CreateWorkflowModelInputSchema);

export const CreateWorkflowDiagnosticSchema = z
  .object({
    code: z.number(),
    column: z.number(),
    line: z.number(),
    message: z.string(),
  })
  .strict();

export type CreateWorkflowDiagnostic = z.infer<typeof CreateWorkflowDiagnosticSchema>;

// CreateWorkflow display is a bounded projection independent of the model text: diagnostics may be numerous and must be bounded at protocol boundaries,
// Avoid type checking results from expanding continuous/replayable messages into unbounded payloads.
// The diagnostic display entry shape is displayed by both create_workflow and eval_workflow_snippet at the same time.
// Payload reuse (same TS diagnostic shape, same limit length), so defined here instead of tool-result-metadata.ts
// ——The latter needs to back-reference the schema in this file, which will form a loop.
export const CREATE_WORKFLOW_DISPLAY_MAX_DIAGNOSTICS = 100;
export const CREATE_WORKFLOW_DISPLAY_MAX_MESSAGE_CHARS = 2_048;

export const createWorkflowToolResultDisplayDiagnosticSchema = z
  .object({
    line: z.number().int().nonnegative(),
    column: z.number().int().nonnegative(),
    code: z.number().int().nonnegative(),
    message: z.string().min(1).max(CREATE_WORKFLOW_DISPLAY_MAX_MESSAGE_CHARS),
  })
  .strict();

// The Causality graph is a bounded projection of the display channel, but bounded directly at the tool output boundaries: persistent tool
// The output and real-time display payloads share the same contract to prevent the two from evolving different truncation semantics.
// The payload only loads the fields that the GUI actually reads: the side is
// `{from, to, back?}` A shape, region / certainty / edge type are all left in the analyzer. second floor
// Is subagent-oriented: participant card + handover edge at each stage;
// The step edge is therefore no longer loaded (no readers), and the step / lane is left as a key for the run state and inspector.
export const CREATE_WORKFLOW_GRAPH_MAX_STEPS = 64;
export const CREATE_WORKFLOW_GRAPH_MAX_LANES = 32;
export const CREATE_WORKFLOW_GRAPH_MAX_PARTICIPANTS = 64;
export const CREATE_WORKFLOW_GRAPH_MAX_HANDOFFS = 256;
export const CREATE_WORKFLOW_GRAPH_MAX_HANDOFF_TYPES = 8;
export const CREATE_WORKFLOW_GRAPH_MAX_PHASES = 32;
export const CREATE_WORKFLOW_GRAPH_MAX_PHASE_EDGES = 128;
export const CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS = 64;
export const CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS = 128;

// `hole`: The open space is a site (docs/dynamic-workflow/presentation.md "Holes on the timeline"),
// The lane is the `main` of the main agent; the filled in space is no longer the site.
export const CREATE_WORKFLOW_STEP_KINDS = ["ask", "world-read", "hole"] as const;

// The name is only the part that is statically available when it is formed at runtime (`` agent(`researcher${i + 1}`) ``): before the first hole
// The literal (head) and the literal after the last hole (tail). At least one of the two is present - if the analyzer can't get it, the whole
// If the field is absent, the empty pattern will not be emitted. **Move data only**: The ellipsis that renders it as "researcher..." is a decision of the rendering layer.
export const CreateWorkflowNamePatternSchema = z
  .object({
    head: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS).optional(),
    tail: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS).optional(),
  })
  .strict();

export type CreateWorkflowNamePattern = z.infer<typeof CreateWorkflowNamePatternSchema>;

// a step = a facade operation to wait for (ask/files.*). lane is the actor executing it (or
// workspace / unknown); lanes only appears when the receiver is may-set. At this time, the step has been expanded into candidate lanes.
// One copy per lane (with source for each). repeat distinguishes two multiplicity cues: stack (instance coexistence, drawing stacked cards) and
// serial (succession of instances, already expressed by closed-loop arrows).
// Certainty / region does not load: the GUI does not draw them.
export const CreateWorkflowStepSchema = z
  .object({
    id: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
    kind: z.enum(CREATE_WORKFLOW_STEP_KINDS),
    label: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS),
    /** When `label` only gets the backend string (inline `agent()` receiver), the static shape of that name. */
    labelPattern: CreateWorkflowNamePatternSchema.optional(),
    line: z.number().int().positive().optional(),
    column: z.number().int().positive().optional(),
    lane: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
    lanes: z
      .array(z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS))
      .max(CREATE_WORKFLOW_GRAPH_MAX_LANES)
      .optional(),
    /**
     * The site id to expand from, only appears on copies expanded by the may-set lane (the copy id looks like `ask#2~actor#1`).
     * It is a real-time overlay associated key: the runtime instance reports the site id, so the card with source
     * `(node.siteId === source, node.actorSiteId === lane)` Receive status. Deliberately not involved in referential integrity
     * Convergence - it points to the site that was replaced by the copy. This node is not in the graph.
     */
    source: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS).optional(),
    /**
     * The author uses `phase("…")` to mark the phase in (`phase#2`, or the reserved `unphased`). with pictures
     * `phases` / `phaseEdges` / `exits` advance and retreat at the same time: all four are present (at this time **each** step has one,
     * The division is all), or all absent (zero mark script).
     */
    phase: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS).optional(),
    repeat: z.enum(["stack", "serial"]).optional(),
    /**
     * This site was written in by a certain blank completion: the value is the blank site that completed it id(name key `hole#<8 bit hexadecimal>`); leave blank**own**The stage is the white space that surrounds it. The timeline is drawn and completed according to it
     * Holes and areas (docs/dynamic-workflow/presentation.md "Holes on the timeline"); no completed script
     * Always absent.
     */
    fill: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS).optional(),
  })
  .strict();

export type CreateWorkflowStep = z.infer<typeof CreateWorkflowStepSchema>;

// Lane = one actor (plus one workspace lane). Multiplicity no longer hangs in the driveway (it used to be families →
// nesting): lanes are no longer rendered, and the number of family members is expressed by the `member` / `many` of the participant.
export const CreateWorkflowLaneSchema = z
  .object({
    id: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
    name: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS).optional(),
    /** Static shape when `name` is absent and the first parameter of `agent()` is a template string with holes; mutually exclusive with `name`. */
    namePattern: CreateWorkflowNamePatternSchema.optional(),
    line: z.number().int().positive().optional(),
    column: z.number().int().positive().optional(),
  })
  .strict();

export type CreateWorkflowLane = z.infer<typeof CreateWorkflowLaneSchema>;

// The edge only means one thing: runs after. The phase edge and the transition edge have the same shape. `back` marks the loop back edge - drawing method and others
// The edges are exactly the same, not labeled, only the layout ranking (the edges do not participate in the column order) and the frame header cycle count to read it. Analyzer's
// Kind / certainty / exact does not enter the load; both edges have undergone unified transitive reduction.
export const CreateWorkflowEdgeSchema = z
  .object({
    from: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
    to: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
    back: z.literal(true).optional(),
  })
  .strict();

export type CreateWorkflowEdge = z.infer<typeof CreateWorkflowEdgeSchema>;

/**
 * Stage flows (docs/dynamic-workflow/presentation.md "Streams"): The `from` stage puts things in when both are running
 * Handed over to the `to` phase - two future phases strung together by the channel. It **not** runs after, so it does not enter `phaseEdges`,
 * Without `back` (the direction is determined by the UI according to the position of the station), nor the edge type of the analyzer.
 */
export const CreateWorkflowStreamSchema = z
  .object({
    from: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
    to: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
  })
  .strict();

export type CreateWorkflowStream = z.infer<typeof CreateWorkflowStreamSchema>;

// Participant = a card on the second level of the board: the subagent (or workspace /
// not parsed). When the fan-out family is expanded according to the literal cardinality, there is one piece for each member (`member`), and when the cardinality is unknown, there is one piece of `many`
// The card represents all members. `steps` is its step in this phase - the run state is aggregated from it and the inspector is listed from ask.
// The order of the array is the handover order (determined by the analyzer): the folded surface is from top to bottom, the expanded surface is from left to right, and the first one is the starter.
export const CreateWorkflowParticipantSchema = z
  .object({
    /** `${phase}:${lane}`, family member `${phase}:${lane}[${index}]`. */
    id: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
    /** Phase id; when the script has no phase vocabulary, it is always `unphased` (in this case `phases` is absent). */
    phase: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
    lane: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
    steps: z
      .array(z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS))
      .min(1)
      .max(CREATE_WORKFLOW_GRAPH_MAX_STEPS),
    member: z
      .object({
        index: z.number().int().nonnegative(),
        of: z.number().int().positive(),
      })
      .strict()
      .optional(),
    many: z.literal(true).optional(),
  })
  .strict();

export type CreateWorkflowParticipant = z.infer<typeof CreateWorkflowParticipantSchema>;

// Handover = runs after between participants (what happens-before after reduction). `types` spans this edge
// Product type (data side of site map), only enter the viewer, no arrow.
export const CreateWorkflowHandoffSchema = CreateWorkflowEdgeSchema.extend({
  types: z
    .array(z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS))
    .min(1)
    .max(CREATE_WORKFLOW_GRAPH_MAX_HANDOFF_TYPES)
    .optional(),
}).strict();

export type CreateWorkflowHandoff = z.infer<typeof CreateWorkflowHandoffSchema>;

// Phase = a set of steps marked by the author with `phase("…")`. The name is the key (two tags with the same name are the same stage),
// So `name` is the author's original word; in the synthesis stage `unphased` **no name**, the display name is localized by UI
// (Same pattern as the workspace/unknown lane). loc is the position of the first mark.
export const CreateWorkflowPhaseSchema = z
  .object({
    id: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
    name: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS).optional(),
    line: z.number().int().positive().optional(),
    column: z.number().int().positive().optional(),
    /**
     * When entering this stage, other stages are still running: the strands they fan-out have not yet joined. stage sequence,
     * The listed stage id, excluding itself, is empty and the entire field is absent (advance and retreat with the vocabulary).
     *
     * It's a node fact rather than an edge - control doesn't transfer from those stages, both sides are present at the same time, so it's neither
     * Entering `phaseEdges` does not participate in the reduction of edges (reduction will treat it as runs after and cut off the real edges).
     * The reader is the timeline: the adjacent stages strung together by it are folded into a bifurcated "belt", and a branch track is formed on the main line;
     * The sidebar mini-track draws double line segments accordingly.
     */
    alongside: z
      .array(z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS))
      .min(1)
      .max(CREATE_WORKFLOW_GRAPH_MAX_PHASES)
      .optional(),
    /** This stage is written in for a certain blank completion: the value is the blank site id that completes it (same as `Step.fill`). */
    fill: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS).optional(),
  })
  .strict();

export type CreateWorkflowPhase = z.infer<typeof CreateWorkflowPhaseSchema>;

/** The upper bound of `holes` is the same number as the stage table: a blank space is a stage. */
export const CREATE_WORKFLOW_GRAPH_MAX_HOLES = CREATE_WORKFLOW_GRAPH_MAX_PHASES;

// A blank space that is still open (docs/dynamic-workflow/authoring.md "Holes"; presentation.md "Holes on the
// timeline"): The timeline is drawn as a dotted station, and the confirmation window is listed as a chip. The filled-in white space is not here - its function body has been
// It is an ordinary site and stage, with only the `fill` tag.
export const CreateWorkflowHoleSchema = z
  .object({
    /** Blank site id(name key `hole#<8 bit hexadecimal>`), which is also used as a stage id. */
    siteId: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
    /** Leave blank the literal name. */
    name: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS),
    /** Type actual parameter text (`Verdict`). */
    type: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS),
    /** The phase id of its birth (`phases[].id`); advances and retreats with the phase vocabulary. */
    phase: z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS).optional(),
    /** Leave the end blank: `return await hole(...)`, the end of the script has not been written yet. */
    tail: z.literal(true).optional(),
  })
  .strict();

export type CreateWorkflowHole = z.infer<typeof CreateWorkflowHoleSchema>;

// The name follows history (it once only housed cause and effect diagrams). Three layers: the step layer is the site (the key of the running state, no longer drawn); the participant layer
// It is the card and handover of each stage (the causal fact is quotient according to the card); the stage layer is the control flow fact (the stage quotient of the control flow graph). bridge between floors
// Is `Participant.phase` / `Participant.steps`, `Step.phase` and `exits`.
export const CreateWorkflowCausalityGraphSchema = z
  .object({
    steps: z.array(CreateWorkflowStepSchema).max(CREATE_WORKFLOW_GRAPH_MAX_STEPS),
    lanes: z.array(CreateWorkflowLaneSchema).max(CREATE_WORKFLOW_GRAPH_MAX_LANES),
    participants: z
      .array(CreateWorkflowParticipantSchema)
      .max(CREATE_WORKFLOW_GRAPH_MAX_PARTICIPANTS),
    handoffs: z.array(CreateWorkflowHandoffSchema).max(CREATE_WORKFLOW_GRAPH_MAX_HANDOFFS),
    /**
     * Phase glossary, with `phaseEdges`, `exits`, `Step.phase` **All or nothing**: zero-tagged script all four
     * In its absence, the view switching condition of the UI is "whether the vocabulary is present or not". Also absent when out of bounds (+ `truncated`)
     * ——Half-cut stage pictures lie. A zero-member stage (marker only, no step) is also in the table: control flow passes through it.
     */
    phases: z.array(CreateWorkflowPhaseSchema).max(CREATE_WORKFLOW_GRAPH_MAX_PHASES).optional(),
    phaseEdges: z
      .array(CreateWorkflowEdgeSchema)
      .max(CREATE_WORKFLOW_GRAPH_MAX_PHASE_EDGES)
      .optional(),
    /**
     * Stage flow: The two ends of the stage quotient of the cause-and-effect diagram are the `data` edges of `alongside` (obtained from the bounds layer), advancing and retreating at the same time as the vocabulary.
     * Absent when there is no one in the group. According to the timeline, each stage of the assembly line is taken out of the tape and arranged in a line to draw a flow track.
     */
    phaseStreams: z
      .array(CreateWorkflowStreamSchema)
      .max(CREATE_WORKFLOW_GRAPH_MAX_PHASE_EDGES)
      .optional(),
    /**
     * Control flow can be followed by normal completion of the stages (the source of the edge pointing to the sink terminal in the control flow graph stage quotient), in the order of the stages.
     * The "Phase → Return" arrow in the stage view reads it so that every arrow on that screen is a control flow. The group can be empty
     * (The script does not have a normal completion path), and cannot appear alone outside the group.
     */
    exits: z
      .array(z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS))
      .max(CREATE_WORKFLOW_GRAPH_MAX_PHASES)
      .optional(),
    /** Which steps provide the return items (data facts, used for drill-down); default when the script does not return. */
    sink: z
      .array(z.string().min(1).max(CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS))
      .max(CREATE_WORKFLOW_GRAPH_MAX_STEPS)
      .optional(),
    /**
     * Leave it blank, source sequence (docs/dynamic-workflow/presentation.md "The display contract"). Leave a blank space
     * It is just a stage, so the upper bound has the same value as the stage table; the filled space is not here, the stage and site it writes in have `fill`.
     * The integer field at zero is absent.
     */
    holes: z.array(CreateWorkflowHoleSchema).max(CREATE_WORKFLOW_GRAPH_MAX_HOLES).optional(),
    truncated: z.boolean().optional(),
  })
  .strict();

export type CreateWorkflowCausalityGraph = z.infer<typeof CreateWorkflowCausalityGraphSchema>;

/**
 * Declaration stage table of run: **famous** in the cause-and-effect diagram
 * Stages, in order of declaration. The running status only knows the stage that has been entered. If you want to draw "What other stations are ahead" on the sidebar mini-track, you must add this table when submitting.
 * Passed to the engine as `run-launched`. Two submission paths (`CreateWorkflow` tool, hub direct startup) share this function.
 * So the same script draws the same track on both roads. No diagram / No phase glossary / Only synthetic `unphased` → `undefined`
 * (The entire field is absent, not an empty array: the UI draws a hidden site based on the absence).
 */
export function createWorkflowPhaseNames(
  graph: Pick<CreateWorkflowCausalityGraph, "phases"> | undefined,
): string[] | undefined {
  return namedPhases(graph)?.map((phase) => phase.name);
}

/**
 * "While running" table **Positionally aligned** with {@link createWorkflowPhaseNames}: `out[i]` is i in the declaration table
 * The index of the other phase (index in the same named phase table) that the strand was still running when a named phase was entered.
 *
 * The subscript space is for the named stages, not for the original stage table of the causal diagram: the unnamed stages (synthesized `unphased`) are skipped,
 * References pointing to it, pointing to unlisted stages, or pointing to itself are discarded - the sidebar gets an out-of-bounds subscript and "running at the same time"
 * Connected to the wrong site. It enters `run-launched` with `DynamicWorkflowRunSubmitRequest.phaseAlongside`,
 * The side rail mini track draws two adjacent stations within the belt as double line segments.
 *
 * No diagram / No phase glossary / No phase with alongside → `undefined` (the field is entirely absent, rather than a string of empty
 * Array: Absence means "this track is a straight line").
 */
export function createWorkflowPhaseAlongside(
  graph: Pick<CreateWorkflowCausalityGraph, "phases"> | undefined,
): number[][] | undefined {
  const named = namedPhases(graph);
  if (named === undefined) return undefined;
  const indexOf = new Map(named.map((phase, index) => [phase.id, index]));
  let any = false;
  const out = named.map((phase, self) => {
    const indexes: number[] = [];
    for (const id of phase.alongside ?? []) {
      const index = indexOf.get(id);
      if (index === undefined || index === self || indexes.includes(index)) continue;
      indexes.push(index);
    }
    any = any || indexes.length > 0;
    return indexes;
  });
  return any ? out : undefined;
}

/** In the famous stage (declaration order, cut off to the upper bound), `name` has been narrowed. */
type CreateWorkflowNamedPhase = CreateWorkflowPhase & { name: string };

/**
 * The table shared by the above two functions: the famous stage in the causal diagram, declaration order, end
 * `CREATE_WORKFLOW_GRAPH_MAX_PHASES`. The purpose of extracting them into one function is to make them follow the same filtering path and fall into the same
 * In the subscript space - `phaseAlongside[i]` must refer to the station `phaseNames[i]`.
 */
function namedPhases(
  graph: Pick<CreateWorkflowCausalityGraph, "phases"> | undefined,
): CreateWorkflowNamedPhase[] | undefined {
  if (graph?.phases === undefined) return undefined;
  const named: CreateWorkflowNamedPhase[] = [];
  for (const phase of graph.phases) {
    const name = phase.name;
    if (name === undefined) continue;
    named.push({ ...phase, name });
    if (named.length >= CREATE_WORKFLOW_GRAPH_MAX_PHASES) break;
  }
  return named.length === 0 ? undefined : named;
}

// The two new fields only appear if a run is actually started after confirmation; the results of diagnostic-only remain unchanged.
// Use explicit schema instead of raw entrainment: The meaning of .strict() is that the shape change must be an explicit commit.
export const CreateWorkflowOutputSchema = z
  .object({
    diagnostics: z.array(CreateWorkflowDiagnosticSchema),
    ok: z.boolean(),
    response: z.string(),
    causalityGraph: CreateWorkflowCausalityGraphSchema.optional(),
    /** Only appears when background run is started; it is not a general status field, so only this literal is accepted. */
    status: z.literal("backgrounded").optional(),
    /** Background task id ≡ taskId ≡ runId (cancellation and status query both use it as the key). */
    backgroundTaskId: z.string().min(1).optional(),
    /**
     * `AmendWorkflow` is present only when changing concurrency and taking effect in place (docs/dynamic-workflow/launch.md "Changing only
     * the parallelism of a live run"): **There is** no new run, so there is neither `status: "backgrounded"` nor
     * `backgroundTaskId`, run is the same one in the call.
     *
     * It is an explicit block instead of letting the consumer guess based on the shape: "ok and no status" There are other ways to use this tool
     * ("typecheck only" when there is no run port). The numbers are all absolute values, `maxConcurrency === defaultConcurrency` i.e.
     * "This run has no boundaries of its own."
     *
     * ⚠ This fact does not cross v4: the protocol's `toolOutputSchema` only takes `text` / `display` / `truncated`,
     * So it serves CLI/TUI, in-process consumer and contract testing, and the desktop UI cannot read it.
     */
    retuned: z
      .object({
        runId: z.string().min(1),
        maxConcurrency: z.number().int().positive(),
        previous: z.number().int().positive(),
        defaultConcurrency: z.number().int().positive(),
      })
      .strict()
      .optional(),
    /**
     * Which blank space does `FillWorkflowHole` fill in (docs/dynamic-workflow/launch.md "The `FillWorkflowHole` tool"):
     * Site id and **name**, plus draft path and line number. Both success and rejection are present, and **cross v4** - the display projection takes it as it is,
     * The tool shop gave itself a name to it. It cannot be read from the input parameters of the row: the transcript stores the model's own input parameters, and resolveInput backfills them.
     * The `hole` block is only visible to permission rules and handlers, and cannot be accessed (2026-09-28, first solitaire test: the row title becomes a blank site id).
     */
    fill: z
      .object({
        siteId: z.string().min(1).max(64),
        name: z.string().min(1).max(128),
        draftPath: z.string().min(1).optional(),
        line: z.number().int().positive().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type CreateWorkflowOutput = z.infer<typeof CreateWorkflowOutputSchema>;

export const CreateWorkflowOutputJsonSchema = toToolJsonSchema(CreateWorkflowOutputSchema);
