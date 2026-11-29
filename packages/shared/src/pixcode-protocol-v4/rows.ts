import { conversationQuotesSchema } from "../conversationSelection.js";
import { botGroupInputSourceSchema } from "../bots.js";
// ConversationRow: row types are self-contained.
// Three structural rules: a row is self-contained (rendering any row needs no other rows);
// structural change replaces the whole row (row.upserted), text growth uses append (row.delta); turn is a label on a row, not a container.
import { z } from "zod";
import { highspeedMessageMetaSchema } from "../highspeed.js";
import { executionOutputPreviewSchema } from "../execution-output-preview.js";
import { timestampSchema, type Timestamp } from "./core.js";
import { conversationInputSourceSchema } from "./input-intent.js";
import { backgroundResultOriginMetaSchema, workflowLaunchMetaSchema } from "./workflow-row-meta.js";
import { attachmentRefSchema } from "./attachment-ref.js";
import { modelSelectionSchema } from "../model-selection.js";
import { submissionModeSchema } from "./submission.js";

// RowBase. rowId: monotonic within a session, never reused, a deterministic pure function of the event log.
const rowBaseFields = {
  rowId: z.number(),
  turnId: z.string(),
  // canonical identity: new CLI sends it on every row; optional only for compatibility with old frames.
  // entityId locates the persistent entity, productTurnId is the product turn; the UI must not re-guess them.
  entityId: z.string().min(1).optional(),
  productTurnId: z.string().min(1).optional(),
  visibility: z.literal("visible").optional(),
  createdAt: timestampSchema,
  createdAtSeq: z.number(),
  // Defaults to all false; only keys that are true are sent. canRewind is not in the payload (rewind = the UI entry point of editUserQuery).
  actions: z
    .object({
      canFork: z.literal(true).optional(),
      canEdit: z.literal(true).optional(),
      canRetry: z.literal(true).optional(),
      canRewindFiles: z.literal(true).optional(),
      editDisposition: z.enum(["rewind", "fork"]).optional(),
    })
    .optional(),
} as const;

export const rowActionsSchema = rowBaseFields.actions;
export type RowActions = NonNullable<z.infer<typeof rowActionsSchema>>;

// Per-row metadata for workflow turns was split into workflow-row-meta.ts (max-lines); the names are re-exported unchanged here.
export {
  backgroundResultOriginMetaSchema,
  subagentResultMetaSchema,
  workflowBlockedMetaSchema,
  workflowLaunchMetaSchema,
  workflowNotificationMetaSchema,
  workflowSettingsAmendMetaSchema,
  type BackgroundResultOriginMeta,
  type WorkflowBlockedMeta,
  type WorkflowLaunchMeta,
  type WorkflowNotificationMeta,
  type WorkflowSettingsAmendMeta,
} from "./workflow-row-meta.js";

export const turnWorkSegmentSchema = z.object({
  segmentId: z.string().min(1),
  triggerEntityId: z.string().min(1).optional(),
  startedAt: timestampSchema,
  endedAt: timestampSchema.optional(),
  activeMs: z.number().nonnegative().optional(),
});
export type TurnWorkSegment = z.infer<typeof turnWorkSegmentSchema>;

// turnHeader: product turn boundary + authoritative work time + per-turn file summary.
// Internal collapse boundaries produced by guide are expressed by workSegments; row ownership is still decided by the CLI, the client has no ownership logic.
export const turnHeaderRowSchema = z.object({
  ...rowBaseFields,
  kind: z.literal("turnHeader"),
  // workflowLaunch: a controlOnly turn started directly by the hub.
  // Documented skew: adding a value to a closed-set enum makes an old desktop with a new CLI fail
  // to parse this row (same tier as adding backgroundSource: "workflow" below), accepted because
  // CLI and desktop ship in the same batch.
  // Correction (2026-11-04): this used to say "the row is dropped", which the code cannot do — window is
  // z.array(conversationRowSchema), so one failing row rejects the whole frame and the subscription fails closed.
  // Per-row degradation is provided by displayConversationRowSchema, so the row now truly only
  // degrades into an unreadable placeholder row.
  origin: z.enum([
    "userInput",
    "backgroundResult",
    "goalContinuation",
    "editRerun",
    "workflowLaunch",
  ]),
  // Execution semantics are decided by the CLI projection; the UI must not infer them from input text or duration.
  // optional only for compatibility with old snapshots; new turnHeaders always write it explicitly.
  executionKind: z.enum(["agent", "controlOnly"]).optional(),
  // Command attribution and history round count of the current query; optional for old transcript/snapshot compatibility.
  sourceCommandId: z.string().optional(),
  historyRoundCount: z.number().int().nonnegative().optional(),
  state: z.enum(["running", "completedSuccess", "completedInterrupted", "failed"]),
  startedAt: timestampSchema,
  endedAt: timestampSchema.optional(),
  // Authoritative work time: excludes permission waits / user input waits / verifier waits.
  activeMs: z.number().optional(),
  // Accumulated output usage of the main-chain ModelComplete within the current product turn; optional for old snapshot compatibility.
  outputTokens: z.number().int().nonnegative().optional(),
  // Real durations aggregated by the CLI from runtime events; optional for old snapshots and ordinary turns.
  modelDurationMs: z.number().nonnegative().optional(),
  toolDurationMs: z.number().nonnegative().optional(),
  otherDurationMs: z.number().nonnegative().optional(),
  // guide does not split product turns; one drain boundary takes all waiting guides in FIFO order and they
  // share the visually open first work segment.
  // Ordinary turns omit it to stay compatible with old snapshots; once a guide appears, the CLI is responsible
  // for fully projecting the first and following segments.
  workSegments: z.array(turnWorkSegmentSchema).optional(),
  originMeta: backgroundResultOriginMetaSchema.optional(),
  // Present on turns where origin === "workflowLaunch" (source of the live projection); sits beside originMeta
  // and does not reuse its shape.
  workflowLaunch: workflowLaunchMetaSchema.optional(),
  fileChanges: z
    .object({
      additions: z.number(),
      deletions: z.number(),
      files: z.number(),
      state: z.enum(["active", "reverted"]).optional(),
    })
    .optional(),
});
export type TurnHeaderRow = z.infer<typeof turnHeaderRowSchema>;

// userInput. originMeta eliminates text sniffing.
export const userInputRowSchema = z.object({
  ...rowBaseFields,
  kind: z.literal("userInput"),
  inputOrigin: z.enum(["desktop", "mobile"]).optional(),
  botGroupSource: botGroupInputSourceSchema.optional(),
  conversationQuotes: conversationQuotesSchema.optional(),
  // Execution configuration at submit time (canonical intent projected as-is): loaded into the toolbar when
  // editing the last message, consistent with queue item editing (docs/ui/composer-edit-mode.md).
  // Old inputs omit it, the client keeps the current configuration.
  modelSelection: modelSelectionSchema.optional(),
  mode: submissionModeSchema.optional(),
  planEnabled: z.boolean().optional(),
  text: z.string(),
  // text from this index onward is engine-appended text (dwf ask footer /
  // nudge); the GUI folds it into the disclosure collapsed by default; 0 = the whole string; absent = none
  // (old transcripts, non-workflow sessions).
  epilogueStart: z.number().int().nonnegative().optional(),
  // workflowLaunch: the user-visible row of a turn started directly by the hub.
  // The message text still goes into text (the degraded presentation of old clients / TUI is that
  // canonical English sentence); new clients use the workflowLaunch metadata below to draw a turn-tail
  // run card instead of a bubble. Closed-set addition skew is the same as the turnHeader.origin comment.
  origin: z.enum([
    "realUser",
    "backgroundResult",
    "goalContinuation",
    "mailbox",
    "synthetic",
    "workflowLaunch",
  ]),
  originMeta: z
    .object({
      // Same value set as backgroundResultOriginMetaSchema (including "workflow" for workflow runs).
      backgroundSource: z.enum(["bash", "subagent", "workflow"]).optional(),
      workId: z.string().optional(),
      senderSessionId: z.string().optional(),
      senderLabel: z.string().optional(),
    })
    .optional(),
  // Present on rows where origin === "workflowLaunch"; sits beside originMeta, the same instance as on turnHeader.
  workflowLaunch: workflowLaunchMetaSchema.optional(),
  // Injected through turn-steer (guideModeTurnSteer).
  guided: z.literal(true).optional(),
  // Required for realUser/guided; absent for system sources. Overlay settlement anchor.
  sourceCommandId: z.string().optional(),
  // edit/retry produce a new sourceCommandId; this field always points at the canonical input root,
  // used for cross-rerun lineage decisions such as the one-shot recovery budget. Old transcripts may omit it.
  rootSourceCommandId: z.string().optional(),
  // Submitter identity written by CLI admission; old transcripts may omit it.
  clientId: z.string().optional(),
  // Persisted fact for accelerated history display; omitted for ordinary messages and old snapshots.
  highspeed: highspeedMessageMetaSchema.optional(),
  // Duplicate definitions used to strip the source during post-dequeue row validation, which lost the preview
  // entry for historical attachments; shares the schema with inbound references.
  attachments: z.array(attachmentRefSchema).optional(),
  // Messages sent on behalf of a plugin UI carry their source; the card shows "from plugin X". Old transcripts may omit it.
  source: conversationInputSourceSchema.optional(),
});
export type UserInputRow = z.infer<typeof userInputRowSchema>;

// assistantText / reasoning.
// Invariant: appends only go into rows with state="streaming"; a normal new response always has a new rowId.
// The only exception is an output-token Continue already confirmed by length/zero-tool facts in
// ProductProjection, which reopens the assistantText row in the same turn and visually adjacent; the client
// still only observes standard row.upserted + row.delta.
export const assistantTextRowSchema = z.object({
  ...rowBaseFields,
  kind: z.literal("assistantText"),
  // Body text and tools of the same model response share this ID; optional for old snapshot compatibility.
  assistantResponseId: z.string().min(1).optional(),
  text: z.string(),
  state: z.enum(["streaming", "complete", "interrupted", "failed"]),
  model: z.string().optional(),
  feedback: z.enum(["like", "dislike"]).optional(),
});
export type AssistantTextRow = z.infer<typeof assistantTextRowSchema>;

export const reasoningRowSchema = z.object({
  ...rowBaseFields,
  kind: z.literal("reasoning"),
  // Thinking, body text and tools of the same model response share this ID; optional for old snapshot compatibility.
  assistantResponseId: z.string().min(1).optional(),
  text: z.string(),
  state: z.enum(["streaming", "complete", "interrupted"]),
  durationMs: z.number().optional(),
});
export type ReasoningRow = z.infer<typeof reasoningRowSchema>;

// The toolCall display schema was split into ./toolDisplay.ts (rows.ts is bounded by max-lines).
import { toolCallDisplaySchema, toolOutputSchema, toolProgressSchema } from "./toolDisplay.js";

export const cuaAppIdentitySchema = z
  .object({
    pid: z.number().int().positive(),
    name: z.string().trim().min(1).max(256),
    bundleId: z.string().trim().min(1).max(512).optional(),
  })
  .strict();
export type CuaAppIdentity = z.infer<typeof cuaAppIdentitySchema>;

export const toolCallRowSchema = z.object({
  ...rowBaseFields,
  kind: z.literal("toolCall"),
  // Body text and tools of the same model response share this ID; optional for old snapshot compatibility.
  assistantResponseId: z.string().min(1).optional(),
  toolCallId: z.string(),
  toolName: z.string(),
  status: z.enum(["inputStreaming", "pendingApproval", "running", "success", "error", "cancelled"]),
  inputText: z.string(),
  input: z.unknown().optional(),
  cuaApp: cuaAppIdentitySchema.optional(),
  output: toolOutputSchema.optional(),
  // A display parse failure only drops this card's payload, it does not reject the whole row (see the
  // toolOutputSchema comment in toolDisplay.ts: decorative payloads must not decide the life or death of a row/frame/subscription).
  display: toolCallDisplaySchema.optional().catch(undefined),
  // (2026-09-12): the former widgetState / widgetStateVisibility were removed; plugin UI interface state
  // no longer enters rows.
  // Required when status=error.
  error: z.object({ code: z.string(), message: z.string() }).optional(),
  // Present while running (ToolCallProgress event), cleared in terminal states.
  progress: toolProgressSchema.optional(),
  // Bounded Bash content shared by continuous/replayable, cleared on terminal state or when handed off to background.
  outputPreview: executionOutputPreviewSchema.optional(),
  // Points at a pendingInteractions entry when status=pendingApproval.
  approvalInteractionId: z.string().optional(),
  backgrounded: z.literal(true).optional(),
  workId: z.string().optional(),
  startedAt: timestampSchema.optional(),
  endedAt: timestampSchema.optional(),
});
export type ToolCallRow = z.infer<typeof toolCallRowSchema>;

// Shared results are part of the session's canonical projection; in the local projection ref is a
// Host-authorized read reference, and the public share projection must replace it with
// pixcode-artifact://share/:id; local paths must never be passed through.
export const conversationArtifactTypeSchema = z.enum([
  "pdf",
  "pptx",
  "docx",
  "xlsx",
  "image",
  "html",
  "md",
  "text",
]);
export type ConversationArtifactType = z.infer<typeof conversationArtifactTypeSchema>;

export const artifactRowSchema = z.object({
  ...rowBaseFields,
  kind: z.literal("artifact"),
  artifactVersionId: z.string().trim().min(1),
  logicalArtifactKey: z.string().trim().min(1),
  displayName: z.string().trim().min(1),
  artifactType: conversationArtifactTypeSchema,
  mimeType: z.string().trim().min(1),
  sizeBytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  ref: z.string().trim().min(1),
  state: z.literal("current"),
});
export type ArtifactRow = z.infer<typeof artifactRowSchema>;

// subagent. Premise: subagent mirror events must enter the event log.
export const subagentRowSchema = z.object({
  ...rowBaseFields,
  kind: z.literal("subagent"),
  // The Agent/Task tool call that triggered this subagent; concurrent spawn order must not be used as a correlation key.
  parentToolCallId: z.string().optional(),
  subagentType: z.string(),
  status: z.enum(["running", "success", "failed", "cancelled"]),
  summaryText: z.string(),
  // Present → the UI can drill down and subscribe to conversation/<childSessionId> (child rows are not embedded).
  childSessionId: z.string().optional(),
  backgrounded: z.literal(true).optional(),
  workId: z.string().optional(),
  startedAt: timestampSchema.optional(),
  endedAt: timestampSchema.optional(),
});
export type SubagentRow = z.infer<typeof subagentRowSchema>;

// Hook runtime descriptors are used only for CLI event/projection input compatibility. Conversation wire rows
// use the client-safe summary below and carry no commands, absolute paths, stdin/stdout/stderr/tool input or environment variables.
export const hookExecutionDescriptorSchema = z
  .object({
    clientVisible: z.literal(true),
    sourceKind: z.enum(["user", "plugin", "project", "internal"]),
    sourcePath: z.string().optional(),
    pluginId: z.string().optional(),
    pluginName: z.string().optional(),
    statusMessage: z.string().optional(),
    executionType: z.enum(["process", "command"]),
    executionMode: z.enum(["foreground", "background"]),
    commandDisplay: z.string(),
    timeoutMs: z.number().int().positive(),
  })
  .strict();
export type HookExecutionDescriptor = z.infer<typeof hookExecutionDescriptorSchema>;

export const hookExecutionProjectionSchema = z
  .object({
    hookRunId: z.string().min(1),
    hookIndex: z.number().int().nonnegative(),
    // true only after HookRunStarted has been observed for the same runId; false for admission-only blocked.
    didExecute: z.boolean(),
    state: z.enum(["running", "completed", "failed"]),
    outcome: z.enum(["success", "blocked", "failed", "cancelled", "timed_out"]).optional(),
    blockReason: z.string().trim().min(1).optional(),
    startedAt: timestampSchema,
    endedAt: timestampSchema.optional(),
    durationMs: z.number().nonnegative().optional(),
    displayName: z.string().trim().min(1),
    sourceKind: z.enum(["user", "plugin", "project"]),
    pluginName: z.string().optional(),
    toolName: z.string().optional(),
  })
  .strict();
export type HookExecutionProjection = z.infer<typeof hookExecutionProjectionSchema>;

export const hookInvocationRowSchema = z.object({
  ...rowBaseFields,
  kind: z.literal("hookInvocation"),
  hookInvocationId: z.string().min(1),
  hookEventName: z.enum([
    "SessionStart",
    "UserPromptSubmit",
    "PreToolUse",
    "PermissionRequest",
    "PostToolUse",
    "PostToolUseFailure",
    "Stop",
  ]),
  hookCount: z.number().int().positive(),
  state: z.enum(["running", "completed", "failed"]),
  startedAt: timestampSchema,
  endedAt: timestampSchema.optional(),
  durationMs: z.number().nonnegative().optional(),
  lane: z.enum(["assistantWork", "toolBefore", "toolAfter"]),
  anchorToolCallId: z.string().optional(),
  executions: z.array(hookExecutionProjectionSchema),
});
export type HookInvocationRow = z.infer<typeof hookInvocationRowSchema>;

// timelineMarker.
// compact.status=cancelled means auto compact was stopped; the failure terminal state is failed.
export const timelineMarkerPayloadSchema = z.union([
  z.object({
    type: z.literal("compact"),
    origin: z.enum(["manual", "auto"]),
    status: z.enum(["running", "success", "failed", "noop", "cancelled"]),
    tokensBefore: z.number().optional(),
    tokensAfter: z.number().optional(),
    summaryRef: z.string().optional(),
  }),
  // Appears at the head of a child session (forkTimelineIsBoundary).
  z.object({
    type: z.literal("forkNotice"),
    parentSessionId: z.string(),
    parentRowId: z.number(),
  }),
  // Appears in the parent (optional display).
  z.object({
    type: z.literal("forkCreated"),
    childSessionId: z.string(),
    atRowId: z.number(),
  }),
  z.object({
    type: z.literal("modelChange"),
    fromProvider: z.string(),
    fromModel: z.string(),
    toProvider: z.string(),
    toModel: z.string(),
    toThought: z.string(),
  }),
  z.object({
    type: z.literal("modelChange"),
    // An explicit ∅→X model boundary has no source; never guarantees the two source fields cannot
    // appear alone, so the renderer never receives half a provider/model tuple.
    fromProvider: z.never().optional(),
    fromModel: z.never().optional(),
    toProvider: z.string(),
    toModel: z.string(),
    toThought: z.string(),
  }),
  // Result of creating a managed worktree, appears in the first round of a worktree task (docs/git/worktree.md §6.6.4).
  z.object({
    type: z.literal("worktreeCreated"),
    path: z.string(),
    sha: z.string(),
    ref: z.string().nullable(),
    output: z.string(),
  }),
  z.object({
    type: z.literal("goalSet"),
    objective: z.string(),
    previousObjective: z.string().optional(),
  }),
  z.object({
    type: z.literal("goalVerify"),
    iteration: z.number(),
    outcome: z.enum(["running", "pass", "notSatisfied", "failed"]),
    detail: z.string().optional(),
  }),
  z.object({
    type: z.literal("retryNotice"),
    attempt: z.number(),
    reasonCode: z.string(),
  }),
  // Receipt of a workspace domain action on the timeline.
  z.object({
    type: z.literal("checkpointRestored"),
    checkpointId: z.string(),
  }),
]);
export type TimelineMarkerPayload = z.infer<typeof timelineMarkerPayloadSchema>;

/**
 * marker lanes:
 * Placement semantics are decided by the CLI projection; the UI only assembles by lane and must not
 * infer by marker type.
 * - assistantWork: assistant work activity (compact), goes into the "Worked" collapsed group;
 * - turnTailBoundary: turn tail boundary (goalVerify/forkNotice), stays at the end of the turn without collapsing;
 * - lightBoundary: light boundary at the top of a turn (modelChange), rendered before user input.
 * optional = old snapshot compatibility (the UI falls back to a marker-type mapping when absent).
 */
export const timelineMarkerLaneSchema = z.enum([
  "assistantWork",
  "turnTailBoundary",
  "lightBoundary",
]);
export type TimelineMarkerLane = z.infer<typeof timelineMarkerLaneSchema>;

export const timelineMarkerRowSchema = z.object({
  ...rowBaseFields,
  kind: z.literal("timelineMarker"),
  // Required for user-triggered markers.
  sourceCommandId: z.string().optional(),
  lane: timelineMarkerLaneSchema.optional(),
  marker: timelineMarkerPayloadSchema,
});
export type TimelineMarkerRow = z.infer<typeof timelineMarkerRowSchema>;

/**
 * Rows on the wire: the nine kinds produced by the sender. deltas (`row.appended` / `row.upserted`) and
 * the share export use it, and a parse failure must reject the frame — losing one row change would let the
 * projection diverge from the authority.
 */
export const conversationRowSchema = z.discriminatedUnion("kind", [
  turnHeaderRowSchema,
  userInputRowSchema,
  assistantTextRowSchema,
  reasoningRowSchema,
  toolCallRowSchema,
  artifactRowSchema,
  subagentRowSchema,
  hookInvocationRowSchema,
  timelineMarkerRowSchema,
]);
export type WireConversationRow = z.infer<typeof conversationRowSchema>;

/**
 * The "this row is unreadable" placeholder row (10-protocol-spec §4.4.9). **The sender never produces it**;
 * the consumer synthesizes it.
 *
 * Why it is needed: the last rung of the recovery ladder is forceSnapshot, and it goes through the same
 * full-frame schema, so before this "can't read one row" meant "can't read one frame" — one tool card with
 * two extra keys, or a new CLI adding a value to some closed-set enum, could make the whole session
 * permanently unopenable (2026-09-21 sess_4142de31 was exactly that). Per-row degradation makes the last
 * rung un-rejectable, which gives the ladder an endpoint.
 *
 * Only the four most stable fields of RowBase are kept: rowId/turnId decide identity, ordering and turn
 * grouping; createdAt/createdAtSeq decide the timeline position. These four have not changed since V4 was
 * frozen; if even they cannot be read, the envelope itself is broken. All other fields are dropped — there
 * is no way to tell whether the skew is in one of them.
 */
export interface UnreadableConversationRow {
  kind: "unreadable";
  rowId: number;
  turnId: string;
  createdAt: Timestamp;
  createdAtSeq: number;
  /** The kind the row reported in the original frame, kept verbatim, to distinguish "unknown row type" from "known type with skewed fields". */
  sourceKind: string;
  // Placeholder rows do not have these facts. Explicitly declared as undefined instead of making
  // consumers write a type branch at twenty-some read sites: share eligibility, fork targets and retry
  // entries should skip this row when they read undefined anyway, which is exactly the desired behavior.
  // Required fields (e.g. toolCallId) are still not declared, so mistaking a placeholder row for a concrete
  // row remains a compile error.
  entityId?: undefined;
  productTurnId?: undefined;
  visibility?: undefined;
  actions?: undefined;
}

export const unreadableRowSchema = z
  .object({
    rowId: z.number(),
    turnId: z.string(),
    createdAt: timestampSchema,
    createdAtSeq: z.number(),
    kind: z.string(),
  })
  .transform(
    (row): UnreadableConversationRow => ({
      kind: "unreadable",
      rowId: row.rowId,
      turnId: row.turnId,
      createdAt: row.createdAt,
      createdAtSeq: row.createdAtSeq,
      sourceKind: row.kind,
    }),
  );

/**
 * Row for display: parse with the strict union first, fall back to the placeholder row only on failure.
 * Used only for the snapshot's `rows.window` and history backfill of `rows/range`, not for deltas
 * (the three-tier table of closed rule 13).
 *
 * The order of the union is part of the semantics: strict members must come first, otherwise legitimate
 * rows are treated as placeholders.
 */
export const displayConversationRowSchema = z.union([conversationRowSchema, unreadableRowSchema]);

/** Rows the consumer can hold. One more placeholder row than the wire, so the rendering switch must cover `unreadable`. */
export type ConversationRow = WireConversationRow | UnreadableConversationRow;
export type ConversationRowKind = ConversationRow["kind"];

/** Narrow to a wire row. Share export, fork targets and similar can only act on truly readable rows. */
export function isWireConversationRow(row: ConversationRow): row is WireConversationRow {
  return row.kind !== "unreadable";
}

/**
 * The "frozen history + tail turn" partition of rows.window (spec: docs/ui/chat-virtual-scroll.md
 * "per-frame derivation cost").
 *
 * It is only a view type over an array of rows, never goes on the wire and has no schema; construction and
 * caching live in the renderer's conversationProjectionStore. It lives here so that domain layers such as
 * plugin UI depend only on protocol types, not on the v4 store.
 * Concatenating history and tail yields item-by-item the same as rows.
 */
export interface ConversationRowsPartition {
  /** Rows before tail; the reference only changes when the history segment changes. */
  readonly history: readonly ConversationRow[];
  /**
   * Suffix of the window: contains every row of the turn that holds the last row, possibly spanning
   * multiple turns (an old turn had rows appended, or the tail turn was truncated internally), and does
   * not overlap the turns of history. Consumers must not assume the tail has only one turn.
   */
  readonly tail: readonly ConversationRow[];
}
