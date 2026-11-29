import { mcpAppInstanceSchema } from "../mcp-apps/instance.js";
// ConversationDelta:Snapshot increment and plug-in UI of live-only Notification, operation collection closed (10-protocol-spec §4.5).
// No row.inserted (intermediate insertion), no row.moved, no field-level JSON patch——
// For any structural changes that cannot be expressed by this model, the server will issue snapshot resync to deliberately compress the client error surface.
//
// The only exception is the last two `workflowRun.*`: `workflowRuns` is a high-frequency status key, and the key level replacement is
// Each engine event requires retransmission of the entire table (O(N) bytes/event, O(N²)/run). They **only** opened one for this one key
// According to the increment of (runId, siteId, ordinal), the semantics is still "replace the entire key, but it is lowered two levels":
// Integer replacement of header keys and entire entries without any field-level deep merging. The rules are in workflow-runs-delta.ts.
import { z } from "zod";
import { streamablePathSchema } from "./core.js";
import { conversationRowSchema } from "./rows.js";
import { sharedContextImportStateSchema } from "./shared-context-import.js";
import {
  backgroundWorkSummarySchema,
  activitySummaryDismissedSchema,
  commandStateSummarySchema,
  goalStateSchema,
  inputRoutingSchema,
  pendingInteractionSchema,
  planStateSchema,
  queueStateSchema,
  runtimeInitializationSchema,
  sessionActionAvailabilitySchema,
  sessionConfigStateSchema,
  sessionControlSchema,
  sessionMetaStateSchema,
  sessionModelTransitionSchema,
  sessionUsageStateSchema,
  subagentProjectionStateSchema,
  workspaceHookAdmissionStateSchema,
  workspaceMcpAdmissionStateSchema,
} from "./snapshot.js";
import {
  WORKFLOW_RUNS_LIMITS,
  workflowRunActorSchema,
  workflowRunNodeSchema,
  workflowRunSchema,
  workflowRunsStateSchema,
} from "./workflow-runs.js";

// StatePatch: Key level overall replacement (Object.assign), key set is closed. There is never a deep merge within a key.
export const statePatchSchema = z.object({
  runtimeInitialization: runtimeInitializationSchema.optional(),
  revision: z.number().optional(),
  control: sessionControlSchema.optional(),
  sharedContextImport: sharedContextImportStateSchema.optional(),
  availability: sessionActionAvailabilitySchema.optional(),
  inputRouting: inputRoutingSchema.optional(),
  meta: sessionMetaStateSchema.optional(),
  config: sessionConfigStateSchema.optional(),
  modelTransition: sessionModelTransitionSchema.nullable().optional(),
  usage: sessionUsageStateSchema.optional(),
  queue: queueStateSchema.optional(),
  pendingInteractions: z.array(pendingInteractionSchema).optional(),
  pendingCommands: z.array(commandStateSummarySchema).optional(),
  backgroundWorks: z.array(backgroundWorkSummarySchema).optional(),
  activitySummaryDismissed: activitySummaryDismissedSchema.optional(),
  completedActivityCount: z.number().int().nonnegative().nullable().optional(),
  subagents: subagentProjectionStateSchema.optional(),
  // The real-time running state of workflow run. The container itself is not strict, so the old desktop receives this new key by simply stripping a key,
  // Keep all the rest of the patch keys - that's exactly why it doesn't need any version-deflection defense.
  workflowRuns: workflowRunsStateSchema.optional(),
  goal: goalStateSchema.nullable().optional(),
  plan: planStateSchema.nullable().optional(),
  // Soft access control: null = pending cleared (prompt bar disappears); object = pending review status update.
  workspaceHookAdmission: workspaceHookAdmissionStateSchema.nullable().optional(),
  workspaceMcpAdmission: workspaceMcpAdmissionStateSchema.nullable().optional(),
});
export type StatePatch = z.infer<typeof statePatchSchema>;

export const pluginUiResourceSubscriberSchema = z
  .object({
    scopeId: z.string(),
    generation: z.number().int().nonnegative(),
    instance: mcpAppInstanceSchema,
  })
  .strict();

/**
 * run's **header** = `workflowRunSchema` minus actors / nodes two tables that are incrementally synchronized by instance.
 *
 * `.omit` is derived instead of hand-copying a field table: the permanent invalidation of the subscription on 2026-09-04 is "write a run vocabulary list in two places"
 * consequences. Small collections (reports/artifacts/phases/pendingQuestions…) are left in the header and replaced by whole keys——
 * Their upper bounds are all dozens, and opening another set of incremental syntax for them will only add another set of things that can be written incorrectly.
 */
export const workflowRunHeaderSchema = workflowRunSchema.omit({ actors: true, nodes: true });
export type WorkflowRunHeader = z.infer<typeof workflowRunHeaderSchema>;

/** Partial update of header: present keys are replaced entirely, absent keys remain unchanged (never deep merge). */
export const workflowRunHeaderPatchSchema = workflowRunHeaderSchema.partial();
export type WorkflowRunHeaderPatch = z.infer<typeof workflowRunHeaderPatchSchema>;

/** Becomes the **absent** header key. "Zero ⇒ key absent" is the protocol for keys such as reports / pendingQuestions, so the increment must be able to say it. */
export const workflowRunHeaderKeySchema = workflowRunHeaderSchema.keyof();
export type WorkflowRunHeaderKey = z.infer<typeof workflowRunHeaderKeySchema>;

/**
 * The **identity** of an eliminated entry (the deduplication key shared by the two tables). `.pick` from actor schema instead of handwriting
 * Two fields: The boundary between these two fields should only be defined once, for the same reason as `.omit` of `workflowRunHeaderSchema`, literally.
 *
 * Deliberately **only identity**: All the content to be eliminated is "this one is gone". Bringing the item itself will only make consumers think that this is a one-time
 * upsert.
 */
export const workflowRunEntryRefSchema = workflowRunActorSchema.pick({
  siteId: true,
  ordinal: true,
});
export type WorkflowRunEntryRef = z.infer<typeof workflowRunEntryRefSchema>;

export const conversationDeltaSchema = z.discriminatedUnion("op", [
  // Append to the end (99%).
  z.object({ op: z.literal("row.appended"), row: conversationRowSchema }),
  // Replace entire row by rowId (state machine migration).
  z.object({ op: z.literal("row.upserted"), row: conversationRowSchema }),
  // Delete this line and everything after it (edit/retry branch). Acts on all rows with rowId >= fromRowId in the client-loaded collection.
  z.object({ op: z.literal("row.removed"), fromRowId: z.number() }),
  // Streaming text append. Only allowed to act on streaming behavior (guaranteed by the server, assertable by the client).
  z.object({
    op: z.literal("row.delta"),
    rowId: z.number(),
    path: streamablePathSchema,
    append: z.string(),
  }),
  z.object({ op: z.literal("state.updated"), patch: statePatchSchema }),
  // MCP resource notifications subscribed by the plug-in UI. live-only: Do not change the snapshot (apply is no-op), do not enter cold recovery;
  // The renderer is dispatched to the corresponding sandbox instance by subscribers.
  z.object({
    op: z.literal("pluginUi.resourceUpdated"),
    pluginId: z.string(),
    serverName: z.string(),
    uri: z.string(),
    subscribers: z.array(pluginUiResourceSubscriberSchema),
  }),
  z.object({
    op: z.literal("pluginUi.resourceListChanged"),
    pluginId: z.string(),
    serverName: z.string(),
    subscribers: z.array(pluginUiResourceSubscriberSchema),
  }),
  z.object({
    op: z.literal("pluginUi.instanceClosed"),
    pluginId: z.string(),
    serverName: z.string(),
    subscribers: z.array(pluginUiResourceSubscriberSchema),
  }),
  // "Instance mailbox" of App-Provided Tools: page tool call initiated by the model, live-only delivered to the only instance (subscribers is exactly one item);
  // After the rendering end claims the page tools/call, the result is returned via mcp/uiResolveAppToolCall. No changes to snapshots or cold recovery.
  z.object({
    op: z.literal("pluginUi.appToolCall"),
    activity: z.boolean().optional(),
    cancelled: z.boolean().optional(),
    pluginId: z.string(),
    serverName: z.string(),
    subscribers: z.array(pluginUiResourceSubscriberSchema),
    callId: z.string(),
    toolName: z.string(),
    arguments: z.record(z.string(), z.unknown()),
  }),
  /**
   * A key-level increment for a dwf run. `revision` is the `workflowRuns.revision` after this change (absolute value);
   * An engine event can generate at most one op (node ​​phase, derived actor state, usage, and water level all landed together, atomically).
   *
   * Each of the six payloads has its own semantics: `run` replaces the entire key, `cleared` says which keys have become absent,
   * `removedActors` / `removedNodes` press (siteId, ordinal) to delete an entry, `actors` / `nodes` press the same key
   * The whole upsert. The bounds of the four tables are the same as the state key - the increment should not spell out an illegal state.
   *
   * **The application order is header → delete → upsert**, written here and also written in the field order: the same key is deleted and added in an op
   * (The run that has overflowed will clear the table and reopen it during resume, or an entry will come back after being eliminated) must fall at the end of the table before it is applied in sequence.
   * The results of the two ops are consistent.
   */
  z.object({
    op: z.literal("workflowRun.updated"),
    runId: workflowRunSchema.shape.runId,
    revision: workflowRunsStateSchema.shape.revision,
    run: workflowRunHeaderPatchSchema.optional(),
    cleared: z
      .array(workflowRunHeaderKeySchema)
      .max(workflowRunHeaderKeySchema.options.length)
      .optional(),
    removedActors: z
      .array(workflowRunEntryRefSchema)
      .max(WORKFLOW_RUNS_LIMITS.maxActors)
      .optional(),
    removedNodes: z.array(workflowRunEntryRefSchema).max(WORKFLOW_RUNS_LIMITS.maxNodes).optional(),
    actors: z.array(workflowRunActorSchema).max(WORKFLOW_RUNS_LIMITS.maxActors).optional(),
    nodes: z.array(workflowRunNodeSchema).max(WORKFLOW_RUNS_LIMITS.maxNodes).optional(),
  }),
  /** This run is eliminated by the producer (only producers eliminate it, and it must be said - the client never imposes its own upper bound). */
  z.object({
    op: z.literal("workflowRun.removed"),
    runId: workflowRunSchema.shape.runId,
    revision: workflowRunsStateSchema.shape.revision,
  }),
]);
export type ConversationDelta = z.infer<typeof conversationDeltaSchema>;
export type PluginUiResourceDelta = Extract<
  ConversationDelta,
  { op: "pluginUi.resourceUpdated" | "pluginUi.resourceListChanged" }
>;
export type PluginUiAppToolCallDelta = Extract<ConversationDelta, { op: "pluginUi.appToolCall" }>;
/** All live-only increments delivered per sandbox instance. */
export type PluginUiInstanceDelta =
  | Extract<ConversationDelta, { op: "pluginUi.instanceClosed" }>
  | PluginUiResourceDelta
  | PluginUiAppToolCallDelta;
export type WorkflowRunUpdatedDelta = Extract<ConversationDelta, { op: "workflowRun.updated" }>;
export type WorkflowRunRemovedDelta = Extract<ConversationDelta, { op: "workflowRun.removed" }>;
