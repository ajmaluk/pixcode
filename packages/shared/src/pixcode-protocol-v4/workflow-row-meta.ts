// ============================================================
// Row-level metadata for the workflow wheel (turnHeader / userInput members of rows.ts)
// ============================================================
// Detached from rows.ts: notification manifest, background result attribution, direct activation of three sections of schema to allow rows.ts to bypass
// max-lines upper limit (with create-workflow-display.ts same precedent——Feature level schema separate modules).
// The external name remains unchanged: rows.ts is exported as it is, and the @pixcode/shared bucket and relative import paths remain the same.

import { z } from "zod";
import { toolCallCreateWorkflowDisplaySchema } from "./create-workflow-display.js";
import { WORKFLOW_RUNS_LIMITS } from "./workflow-runs.js";

// Structured payload for workflow notifications.
// Launch-side casting, bounded; disables text unparsing from the model side. Upper bound principle: load changes with turnHeader row
// Take protocol + snapshot, truncate honesty (resultTruncated / count≠shown ⇒ preview is partial,
// The full amount is available via run id). The batch round deliberately does not carry it (one manifest per round does not hold in batches).
export const workflowNotificationMetaSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("terminal"),
    status: z.enum(["completed", "errored", "stopped"]),
    // `status === "stopped"` is only present.
    stopReason: z.enum(["user", "model", "provider", "interrupted", "superseded"]).optional(),
    summary: z.string().min(1).max(500),
    result: z.string().max(4000).optional(),
    resultForm: z.enum(["prose", "json"]).optional(),
    resultTruncated: z.literal(true).optional(),
    error: z.string().max(2000).optional(),
    reports: z
      .object({
        count: z.number().int().nonnegative(),
        shown: z.number().int().nonnegative(),
        preview: z.array(z.string().max(500)).max(8),
      })
      .optional(),
    // The chips load of the user interface product.
    // ⚠ Terminology: The artifact here is the output of the script published to the user via `artifact.*`, which is the same as the output on the same payload.
    // `result` (the top-level return value of the script, also called artifact inside the engine) has nothing to do with it.
    // Only fields that can be drawn with chip: number of bytes/number of entries can be seen by clicking on the side panel, and cannot be placed on the chip.
    // The upper bound is 8, beyond which (including those filtered out by types) artifactsTruncated; title's 120 and
    // ARTIFACT_CAPS.maxTitleLength has the same value, and is truncated on the transmitting side.
    // The exception is the deliverable (`primary`) one: it also has a `description` (≤ 500, the same as ARTIFACT_CAPS), because
    // Complete the card by drawing it as a line of deliverables with text, only this payload is readable on the cold transcript. List primary first.
    artifacts: z
      .array(
        z.object({
          id: z.string().min(1).max(64),
          kind: z.enum(["file", "markdown", "chart", "table", "metrics", "board"]),
          title: z.string().max(120).optional(),
          version: z.number().int().positive(),
          contentType: z.string().max(255).optional(),
          primary: z.literal(true).optional(),
          description: z.string().max(500).optional(),
        }),
      )
      .max(8)
      .optional(),
    artifactsTruncated: z.literal(true).optional(),
    durationMs: z.number().nonnegative().optional(),
  }),
  z.object({
    kind: z.literal("escalation"),
    qid: z.string().min(1),
    actor: z.string().min(1),
    question: z.string().min(1).max(4000),
    context: z.string().max(4000).optional(),
    askedAt: z.number().optional(),
  }),
  // Leave blank (the `hole` type of "The payload" in docs/dynamic-workflow/transcript-and-notifications.md): run Go to one
  // With the `hole<T>()` open, the branch is parked and the main agent owes a piece of code. `type` is the original type text (`Plan`) written by the author; `before` /
  // `after` is the stage name on both sides of the blank; `draftPath` / `line` points to the line in the draft file where the blank is located. prompt and upgrade issues
  // The same upper bound of 4000, intercepted first on the transmitting side. The same name as the contract (apps/pixcode-cli contracts side manual mirroring).
  z.object({
    kind: z.literal("hole"),
    siteId: z.string().min(1).max(64),
    ordinal: z.number().int().nonnegative(),
    name: z.string().min(1).max(128),
    type: z.string().min(1).max(128),
    prompt: z.string().max(4000).optional(),
    draftPath: z.string().max(1024).optional(),
    line: z.number().int().positive().optional(),
    before: z.string().max(128).optional(),
    after: z.string().max(128).optional(),
    reachedAt: z.number().optional(),
  }),
  // Run-level stall: one for each stall segment, not the final state.
  z.object({
    kind: z.literal("stall"),
    sinceMs: z.number().int().nonnegative(),
    reason: z.string().max(64).optional(),
    cap: z.number().int().nonnegative().optional(),
  }),
]);
export type WorkflowNotificationMeta = z.infer<typeof workflowNotificationMetaSchema>;

// Reminder when the main agent is idle and the run still needs a decision (docs/dynamic-workflow/transcript-and-notifications.md
// "Reminding an idle main agent"): One for each run, only the count at that moment and the longest wait - each decision
// The original text is on its own escalation / hole line, which is not repeated and does not flip in subsequent states.
//
// ⚠ It is an independent key on originMeta, not a member of the union above (same document "The payload"). it used to be
// `kind: "blocked"`: The closed set has one more member, and the client that does not recognize it (the mobile phone remote control page is deployed separately, may be older than the CLI) parses the entire frame
// Failure, forcing the snapshot to contain the same row, failed again, and the entire session could not be opened. Unrecognized **key**
// The rows are simply stripped off and returned to the bare header. Therefore, new optional keys will be added to new notification types, and no members will be added to this union.
export const workflowBlockedMetaSchema = z.object({
  questions: z.number().int().nonnegative(),
  holes: z.number().int().nonnegative(),
  sinceMs: z.number().int().nonnegative(),
});
export type WorkflowBlockedMeta = z.infer<typeof workflowBlockedMetaSchema>;

// The final state and failure text of the background Agent (SubagentResultMeta of contracts); the product status reads it and does not parse the notification text.
export const subagentResultMetaSchema = z.object({
  status: z.enum(["completed", "failed", "killed"]),
  error: z.string().optional(),
});

export const backgroundResultOriginMetaSchema = z.object({
  // The three values ​​​​are synchronized with the BackgroundResultOriginMeta of contracts.
  // "workflow" is dynamic-workflow run (workId ≡ runId), which reuses the entire background notification pipeline.
  backgroundSource: z.enum(["bash", "subagent", "workflow"]),
  workId: z.string().min(1),
  title: z.string().min(1),
  // Only present on single notification wheel with backgroundSource === "workflow"; zod strips unknown keys,
  // If not added here, the entire link will be lost silently - this field is the only data source for manifest rendering.
  workflowNotification: workflowNotificationMetaSchema.optional(),
  // Reminder payload, present at most one with workflowNotification. `.catch(undefined)`: Its shape will change in the future, understand this
  // Clients of the key treat it as absent (the bare header row) rather than dropping the entire frame.
  workflowBlocked: workflowBlockedMetaSchema.optional().catch(undefined),
  // Only present on the subagent's single notification wheel; when the shape is not recognized, it is regarded as absent, and the interface returns the notification text.
  subagentResult: subagentResultMetaSchema.optional().catch(undefined),
});
export type BackgroundResultOriginMeta = z.infer<typeof backgroundResultOriginMetaSchema>;

// Launch wheel metadata for direct launch.
// The GUI uses the hub's "Run" to directly start a saved workflow in a new session, and the agent casts a controlOnly wheel;
// Both turnHeader and userInput of this round are projected with origin: "workflowLaunch", and each carries this metadata.
// Cold recovery (message metadata) and live projection (TurnStarted payload) take the same part, and the cold and hot are of the same shape.
// The upper bound principle is consistent with workflowNotificationMetaSchema: emission-side casting, bounded, truncated honesty -
// The full script/diagnosis runId is available in the details side panel, and only this fixed-length summary is drawn on the card.
// Deliberately not reusing the backgroundSource shape of backgroundResultOriginMeta: that is the "background notification ownership",
// This is "activation initiated by the user from the hub". The semantics are different and the shape is independent to prevent the two places from dragging each other down during cross-evolution.
const workflowSubagentModelTextSchema = z
  .string()
  .min(1)
  .max(WORKFLOW_RUNS_LIMITS.maxSubagentModelLength);

// Setting wheel: The user is in the "Configuration" of the run card/details page
// After changing the settings, the agent uses the same script to revise a new run, and uses a controlOnly wheel with the same shape as the direct startup to record this.
// This section says **what has been changed**: only the changed settings are present; the from / to of each item is missing one end, that is, that end is the default
// (model = session model, cap = default concurrency). `ceiling` is the default concurrency D (the key name is earlier than "default concurrency" and is reserved for compatibility with the old end),
// Provides the reading "default 13 → 4".
export const workflowSettingsAmendMetaSchema = z.object({
  // Which run was revised from. **Absent = takes effect in place** (docs/dynamic-workflow/concurrency.md): only change the concurrency upper limit and run
  // When flying again, the "configuration" does not stop this run or start another one, so there is no predecessor to refer to - `runId` refers to the adjusted one
  // That one. Based on this, the rendering end only outputs that line and no longer outputs the card (drawing two cards in the same run will be read as two runs).
  // Documented skew (same file as scope / path below): it was required on the old desktop, the in-place settings wheel was there parse
  // If it fails, the entire row will be lost - only one row of records will be lost, and the run card and the run itself will not be affected.
  predecessorRunId: z.string().min(1).max(128).optional(),
  subagentModel: z
    .object({
      from: workflowSubagentModelTextSchema.optional(),
      to: workflowSubagentModelTextSchema.optional(),
    })
    .optional(),
  maxConcurrency: z
    .object({
      from: z.number().int().positive().optional(),
      to: z.number().int().positive().optional(),
    })
    .optional(),
  ceiling: z.number().int().positive().optional(),
});
export type WorkflowSettingsAmendMeta = z.infer<typeof workflowSettingsAmendMetaSchema>;

export const workflowLaunchMetaSchema = z.object({
  // runId ≡ workId: The real-time status/number of steps of the run card of the driver start wheel, and also the connection key of the cancel/resume/details side panel.
  runId: z.string().min(1).max(128),
  // launch-<uuid> prefix (different from the model tool call id); the same id as the synthesized CreateWorkflow toolCall.
  toolCallId: z.string().min(1).max(128),
  // The workflow name in the parsing result (to be filled in by the agent, neither the user nor the model can create another one). Center activates constant presence; setting wheel
  // Take the adjusted run's own name, and there will be no unnamed run - the cards and side panels are replaced with the bottom word according to the rules of any unnamed run.
  // Instead of using a run id as the title.
  name: z.string().min(1).max(200).optional(),
  // scope / path only belongs to the hub startup: the setting wheel (`amend` below) changes an existing run, and there is no saved file to refer to.
  // Documented skew: on the old desktop they were required, the new CLI's settings wheel where parse failed and the whole line was lost (unlike
  // The origin closed set bonus is the same); the central starting wheel is always there and is not affected.
  scope: z.enum(["project", "global"]).optional(),
  // Hit script placement path; only for details/diagnosis, the card is not displayed. 1024 Overriding deep global/project paths.
  path: z.string().min(1).max(1024).optional(),
  // Actual parameter key value table (card rendering source). Bounded: Serialization ≤ 4KB, same boundary as TurnStartedPayload on contracts side,
  // Prevents cramming entire large objects into each persistent message and live event.
  args: z
    .record(z.string(), z.unknown())
    .refine((value) => JSON.stringify(value).length <= 4096, {
      message: "workflowLaunch.args JSON must be ≤ 4096 bytes",
    })
    .optional(),
  // Description line (if any); the same paragraph of copy as the actual parameter window/hub card, 500 and the same boundary as the notification summary.
  description: z.string().max(500).optional(),
  // Create_workflow display compiled before startup (bounded cause-and-effect diagram + diagnosis): Find the run details side panel by toolCallId
  // "Start line" to get the picture, start directly without tool line, take the picture from here. Same schema as tool line display.
  // There is also no gate: the image parsing fails, but there is no image in this line, and the entire frame is not rejected (see toolDisplay.ts comment).
  display: toolCallCreateWorkflowDisplaySchema.optional().catch(undefined),
  // The original text of the script actually executed by this run (side panel Script area) corresponds to input.script in the tool line; the upper bound is the same as contracts
  // WORKFLOW_LAUNCH_SCRIPT_MAX_CHARS Same value.
  script: z.string().max(256_000).optional(),
  // Set the turn of events: which run was this run revised with "configuration" and what was changed.
  amend: workflowSettingsAmendMetaSchema.optional(),
});
export type WorkflowLaunchMeta = z.infer<typeof workflowLaunchMetaSchema>;
