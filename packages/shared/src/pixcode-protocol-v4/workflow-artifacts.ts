// ============================================================
// Protocol vocabulary for user-facing artifacts
// ============================================================
// ⚠ Terminology:
// The artifact of this module is the output produced by the script for users to see through `artifact.*` - a file, a section of markdown,
// Or a preset board fed by the `report` stream. It is in the same directory as `workflow-artifact.ts` (singular)
// `serializeWorkflowArtifact` **not the same thing**: that artifact is the engine's internal response to the "script top-level return value"
// The name (`RunSettlement.artifact`) is for the **model** to see. There is only one s difference between the two file names. When reading the code, press
// This comment distinguishes, do not rely on the file name.
//
// This module only stores the schema + the parameters/result shapes of three v4 queries. **Summary** element on status key
// (`workflowRuns[].artifacts`) also lives here instead of workflow-runs.ts: it is shared with three queries
// The enumeration of `kind` and the pruning rule of "without spec, without bytes, without items" will cause two differences sooner or later.
//
// Hierarchical: Bytes are never entered into any schema (except `workflowRunArtifactRead` which is base64 one block at a time).
// The authority is in the journal - `workflowRuns.artifacts` is just a signal of "whether there has been any change".

import { z } from "zod";

import { PROTOCOL_V4_LIMITS, v4ColdResumeWorkspaceSchema } from "./core.js";

/**
 * Member type of user interface product, = six members of facade `artifact.*`.
 *
 * Two families: content members (`file` / `markdown`) have byte and version history; preset dashboard
 * (`chart` / `table` / `metrics` / `board`) There are no bytes, each point is a labeled
 * `report` journal line (Kanban is the projection of journal).
 *
 * Closed set enumeration. Bonus is **destructive** skew (old read-side whole frame rejection), same level as `workflowRuns[].status`.
 */
export const workflowRunArtifactKindSchema = z.enum([
  "file",
  "markdown",
  "chart",
  "table",
  "metrics",
  "board",
]);
export type WorkflowRunArtifactKind = z.infer<typeof workflowRunArtifactKindSchema>;

/** The display upper bound of the product field. The number is the contract - the upper limit of the same name on the engine side is `ARTIFACT_CAPS`. */
export const WORKFLOW_ARTIFACT_LIMITS = {
  maxIdLength: 64,
  maxTitleLength: 120,
  maxDescriptionLength: 500,
  /** Versions per id ≤ 16 (`ARTIFACT_CAPS.maxVersionsPerArtifact`). */
  maxVersions: 16,
  /** `workflowRunArtifactData` upper bound of entries on one page; `limit` is clamped on the gateway side. */
  maxItemsPerPage: 500,
  /** The default number of items on a page (the gateway uses it when the caller does not pass limit). */
  defaultItemsPerPage: 200,
  /**
   * `workflowRunArtifactData` The byte upper bound of a page (in terms of serialized bytes in storage), passed by the gateway to the storage layer.
   * Take a quarter of the upper limit of the single frame of the protocol (16 MiB): the upper limit of the number of entries alone cannot control the bytes - 500 entries × 32 KiB is the limit
   * There is a single frame limit, so one page may not be sent at all. A page contains at least one item, so the upper limit of a single item (`REPORT_CAPS`)
   * Must be much smaller than the single frame limit.
   */
  maxPageBytes: PROTOCOL_V4_LIMITS.logicalFrameAssemblyMaxBytes / 4,
  /** `workflowRunArtifactData` can name at most several field paths at a time (a Kanban spec does not use so many). */
  maxFieldsPerRequest: 32,
  /** The maximum length of a field path. */
  maxFieldPathLength: 256,
  /**
   * The serialized byte upper bound for a field value. Exceeding values ​​are returned as a truncated string (the first 1,000 characters plus "..."):
   * Charts only use numerical values, and the grids of tables and dashboards only display short text.
   */
  maxFieldValueBytes: 4096,
} as const;

/**
 * Get the value from a report item by point path: "timing.after", "rounds.0.ms" (docs/execution-engine.md
 * "Reading the journal").
 *
 * This is a **contract on the agreement**, not just a tool function of the renderer: when fetching numbers from the kanban board, the CLI follows the same set of rules in SQLite.
 * Fields are taken out (dwf-journal-fields.ts of adapters), and the value obtained by the renderer must be the same as its own value from the entire item.
 * The ones taken out are word for word identical. Rules: Press `.` Cut into segments; when the current value is an array, segment by `Number(part)` When the subscript (a non-negative integer and
 * It only counts if it is within the bounds); when it is an object, it is obtained by pressing the key; when it is unavailable (null, scalar, out of bounds, missing key), it is `undefined`.
 */
export function readWorkflowArtifactField(item: unknown, path: string): unknown {
  let cursor: unknown = item;
  for (const segment of path.split(".")) {
    if (cursor === null || cursor === undefined) return undefined;
    if (Array.isArray(cursor)) {
      const index = Number(segment);
      if (!Number.isInteger(index) || index < 0 || index >= cursor.length) return undefined;
      cursor = cursor[index];
      continue;
    }
    if (typeof cursor !== "object") return undefined;
    cursor = (cursor as Record<string, unknown>)[segment];
  }
  return cursor;
}

/**
 * **Metadata** of an artifact version (journal `dwf_node.result_json` on `ArtifactVersionRecord`
 * zod mirror). The bytes are not here - `uri` points to the tool-artifact store, take the bytes and go
 * `workflowRunArtifactRead`.
 *
 * `publishedAt` **required**: driver always writes `Date.now()` on each record (engine
 * It does not have a clock, so the TS type on the pure packet side is still optional). This is required to allow "version without time" in the agreement
 * The border will be red instead of letting the UI version stepper get an undefined for sorting.
 */
export const workflowRunArtifactVersionSchema = z
  .object({
    version: z.number().int().positive().max(WORKFLOW_ARTIFACT_LIMITS.maxVersions),
    title: z.string().min(1).max(WORKFLOW_ARTIFACT_LIMITS.maxTitleLength).optional(),
    description: z.string().min(1).max(WORKFLOW_ARTIFACT_LIMITS.maxDescriptionLength).optional(),
    contentType: z.string().min(1).max(128).optional(),
    /** The number of bytes of this version in the store (only for content members). */
    bytes: z.number().int().nonnegative().optional(),
    /** store of `pixcode-artifact://…`;**only give CLI Side use**, model and renderer Can't even read it. */
    uri: z.string().min(1).max(512).optional(),
    /** The original path relative to the workspace (only available for `file`) - the card's "Show in workspace" is positioned according to it. */
    sourcePath: z.string().min(1).max(1024).optional(),
    /** Preset Kanban spec (canonical). Shapes are interpreted by each of the UI's four renderers, and the protocol is not repeated. */
    spec: z.unknown().optional(),
    /** Release time (epoch milliseconds). */
    publishedAt: z.number().int().nonnegative(),
    /** This version is a deliverable of run; hood stamp, sticky by id. */
    primary: z.literal(true).optional(),
  })
  .strict();
export type WorkflowRunArtifactVersion = z.infer<typeof workflowRunArtifactVersionSchema>;

/**
 * **All** versions of a product + the tag report count fed to it. `workflowRunArtifacts` query elements,
 * Also the durable pronunciation of cold recovery and hub details.
 *
 * The top-level `title` / `description` / `contentType` / `sourcePath` / `spec` takes the value of the latest version:
 * Readers who only care about "what is now" do not need to translate `versions` themselves. with contracts
 * `DynamicWorkflowRunArtifact` is the same shape (there is the TS image, here is the online verification).
 */
export const workflowRunArtifactSchema = z
  .object({
    id: z.string().min(1).max(WORKFLOW_ARTIFACT_LIMITS.maxIdLength),
    kind: workflowRunArtifactKindSchema,
    title: z.string().min(1).max(WORKFLOW_ARTIFACT_LIMITS.maxTitleLength).optional(),
    description: z.string().min(1).max(WORKFLOW_ARTIFACT_LIMITS.maxDescriptionLength).optional(),
    contentType: z.string().min(1).max(128).optional(),
    sourcePath: z.string().min(1).max(1024).optional(),
    spec: z.unknown().optional(),
    /** The latest version number (= version of the last item in `versions`). */
    version: z.number().int().positive().max(WORKFLOW_ARTIFACT_LIMITS.maxVersions),
    /** Versions in ascending order. Failed release not here: failed row does not claim id/kind/version. */
    versions: z.array(workflowRunArtifactVersionSchema).max(WORKFLOW_ARTIFACT_LIMITS.maxVersions),
    /** The number of `report` entries tagged with this id (the data volume of the preset dashboard; the content product is always 0). */
    itemCount: z.number().int().nonnegative(),
    /** run's deliverable (at most one); the list starts with it. */
    primary: z.literal(true).optional(),
  })
  .strict();
export type WorkflowRunArtifact = z.infer<typeof workflowRunArtifactSchema>;

/**
 * Elements of `workflowRuns[].artifacts`: **take only the latest version of metadata**.
 *
 * Deliberately without `versions` / `spec` / `sourcePath` / `uri`, let alone bytes or entries: this is a high-frequency status key,
 * And its readers only need to know "what products are there, which edition it is now, and whether it has changed." It really depends on the content, two queries
 * (`workflowRunArtifacts` gets the full metadata, `workflowRunArtifactData` gets the Kanban items,
 * `workflowRunArtifactRead` takes bytes) pull on demand - the authority is always in the journal.
 *
 * The responsibility of `itemCount` here is to **refresh the signal**: when the Kanban hook sees it changing, it will use `afterSequence` to increment the count.
 * Put the original value of the label report into this high-frequency status key. How many bytes are there in a run entry? How many bytes must be moved in each frame.
 */
export const workflowRunArtifactSummarySchema = z
  .object({
    id: z.string().min(1).max(WORKFLOW_ARTIFACT_LIMITS.maxIdLength),
    kind: workflowRunArtifactKindSchema,
    title: z.string().min(1).max(WORKFLOW_ARTIFACT_LIMITS.maxTitleLength).optional(),
    version: z.number().int().positive().max(WORKFLOW_ARTIFACT_LIMITS.maxVersions),
    contentType: z.string().min(1).max(128).optional(),
    bytes: z.number().int().nonnegative().optional(),
    itemCount: z.number().int().nonnegative().optional(),
    /** run's deliverable (at most one). The UI sorts and selects the state according to it; if it is absent, it is not. */
    primary: z.literal(true).optional(),
  })
  .strict();
export type WorkflowRunArtifactSummary = z.infer<typeof workflowRunArtifactSummarySchema>;

// ── v4 query ①: workflowRunArtifacts (artifact list) ──
// Same family as workflowRunEvents: read-only, stateless, timeout retransmission safe, deliberately not v4 command.
// Also **without** atSeq / atLogEpoch: the journal is read, which has nothing to do with the conversation log, and there is no staleness to prevent
// (For the complete argument, see the comment after the workflowRunEvents result schema in transport.ts).
// The new method is naturally biased towards safety - the old desktop wouldn't call it at all.
export const v4ConversationWorkflowRunArtifactsParamsSchema = z
  .object({
    workspace: v4ColdResumeWorkspaceSchema,
    sessionId: z.string().min(1),
    runId: z.string().min(1),
  })
  .strict();
export type V4ConversationWorkflowRunArtifactsParams = z.infer<
  typeof v4ConversationWorkflowRunArtifactsParamsSchema
>;

export const v4ConversationWorkflowRunArtifactsResultSchema = z
  .object({
    /** In order of first appearance (= ordinal of the first artifact line with this id in the journal). */
    artifacts: z.array(workflowRunArtifactSchema),
  })
  .strict();
export type V4ConversationWorkflowRunArtifactsResult = z.infer<
  typeof v4ConversationWorkflowRunArtifactsResultSchema
>;

// ── v4 query ②: workflowRunArtifactData (the data acquisition side of the preset Kanban board)──
// Deliberately **not reusing** workflowRunEvents: Then you have to go through the entire journal to filter out an entry with an id.
// cursor = journal sequence (same cursor semantics as event log, `afterSequence` is strictly greater than).
export const v4ConversationWorkflowRunArtifactDataParamsSchema = z
  .object({
    workspace: v4ColdResumeWorkspaceSchema,
    sessionId: z.string().min(1),
    runId: z.string().min(1),
    artifactId: z.string().min(1).max(WORKFLOW_ARTIFACT_LIMITS.maxIdLength),
    /** Only take the entries whose sequence is strictly greater than this value; by default, take them from the beginning. */
    afterSequence: z.number().int().nonnegative().optional(),
    /** Default 200, clamp [1, 500] - both are executed on the gateway side (the storage layer must not create its own page size, nor must it be clamped). */
    limit: z.number().int().positive().max(WORKFLOW_ARTIFACT_LIMITS.maxItemsPerPage).optional(),
    /**
     * Only take these field paths (the rules of {@link readWorkflowArtifactField}), not the entire item: Kanban read-only
     * For the fields named in the spec, a 1 MiB item should not be moved into the renderer in its entirety just for one number. Give it, the result is every
     * With `fields` without `item`. Default = the entire item (the shape of the old renderer).
     *
     * Skew: The strict schema of the old CLI does not recognize this key and the entire request is rejected; the renderer returns accordingly and tries again without it.
     */
    fields: z
      .array(z.string().min(1).max(WORKFLOW_ARTIFACT_LIMITS.maxFieldPathLength))
      .min(1)
      .max(WORKFLOW_ARTIFACT_LIMITS.maxFieldsPerRequest)
      .optional(),
  })
  .strict();
export type V4ConversationWorkflowRunArtifactDataParams = z.infer<
  typeof v4ConversationWorkflowRunArtifactDataParamsSchema
>;

export const v4ConversationWorkflowRunArtifactDataResultSchema = z
  .object({
    items: z.array(
      z
        .object({
          /** journal sequence - returned as `afterSequence` is the cursor of the next page. */
          sequence: z.number().int().nonnegative(),
          /** The report site that produced this entry (e.g. `report#1`). */
          siteId: z.string().min(1).max(64),
          ordinal: z.number().int().nonnegative(),
          /**
           * The original value of the entry, **no preview serialization**: the pure function of the Kanban board needs to take the number according to the field path
           * (`ChartSpec.x.field` is in the form of "timing.after"), it is impossible to retrieve a piece of pretty JSON text.
           * A single item is bounded by `REPORT_CAPS.maxItemSerializedBytes` on the write side, and a page is bounded by
           * `WORKFLOW_ARTIFACT_LIMITS.maxPageBytes` is bounded. Absent when requesting with `fields`.
           */
          item: z.unknown(),
          /**
           * When requesting with `fields`: path → value. The dead path is not in the table (= `undefined`); exceeds
           * The value of `maxFieldValueBytes` is a truncated string.
           */
          fields: z.record(z.string(), z.unknown()).optional(),
        })
        .strict(),
    ),
    /** There are still entries after this page (the page may end early due to the number of entries or the upper bound of bytes; determined by the storage layer). */
    hasMore: z.boolean(),
  })
  .strict();
export type V4ConversationWorkflowRunArtifactDataResult = z.infer<
  typeof v4ConversationWorkflowRunArtifactDataResultSchema
>;

// ── v4 query ③: workflowRunArtifactRead (content artifact bytes) ──
// **Verbatim `v4AttachmentRead*`**: ≤ 512 KiB chunk (PROTOCOL_V4_LIMITS.attachmentChunkMaxBytes,
// The same constant (no additional casting), host→CLI's existing proof of ≤ 1 MiB per request is therefore carried over as is.
//
// Deliberately not reusing attachmentRead itself: it is authorized by the user row of the conversation, and the product does not hang on any messages
// OK. The authorization chain is on the CLI side: sessionId must be the parentSessionId of the run ∧
// (artifactId, version) There is a completed row in the journal ⇒ Then take the uri on the row and go to the store to read it.
// Any id passed by the renderer **never** directly becomes a path - the same discipline as attachmentRead.
export const v4ConversationWorkflowRunArtifactReadParamsSchema = z
  .object({
    workspace: v4ColdResumeWorkspaceSchema,
    sessionId: z.string().min(1),
    runId: z.string().min(1),
    artifactId: z.string().min(1).max(WORKFLOW_ARTIFACT_LIMITS.maxIdLength),
    version: z.number().int().positive().max(WORKFLOW_ARTIFACT_LIMITS.maxVersions),
    offset: z.number().int().nonnegative(),
    limit: z.number().int().positive().max(PROTOCOL_V4_LIMITS.attachmentChunkMaxBytes),
  })
  .strict();
export type V4ConversationWorkflowRunArtifactReadParams = z.infer<
  typeof v4ConversationWorkflowRunArtifactReadParamsSchema
>;

export const v4ConversationWorkflowRunArtifactReadResultSchema = z
  .object({
    /** base64 (without data: prefix); decoded ≤ attachmentChunkMaxBytes. */
    dataBase64: z.string(),
    /**
     * The contentType of this version takes the value on the journal record (the driver calculates it according to the extension table, `opts.contentType`
     * overridable) - that's the exact match contract for the UI dispatch renderer. Deliberately not like attachmentRead does
     * mediaType is limited to image/video/pdf: the legal type of the product is the 17-item extension list of driver plus
     * `application/octet-stream`, the limit will make it impossible to read the entire markdown and office files.
     */
    mediaType: z.string().min(1).max(128),
    /** The total number of bytes for this version (≤ ARTIFACT_CAPS.maxFileBytes = attachmentMaxBytes). */
    totalBytes: z.number().int().nonnegative().max(PROTOCOL_V4_LIMITS.attachmentMaxBytes),
    /** The offset of the next block; it is null when the end of this block is read. */
    nextOffset: z.number().int().positive().nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    const decodedBytes = decodedBase64ByteLength(value.dataBase64);
    if (decodedBytes === null) {
      context.addIssue({ code: "custom", message: "invalid base64", path: ["dataBase64"] });
      return;
    }
    if (decodedBytes > PROTOCOL_V4_LIMITS.attachmentChunkMaxBytes) {
      context.addIssue({
        code: "too_big",
        maximum: PROTOCOL_V4_LIMITS.attachmentChunkMaxBytes,
        origin: "string",
        inclusive: true,
        message: "workflow artifact read chunk exceeds decoded byte limit",
        path: ["dataBase64"],
      });
    }
    if (value.nextOffset !== null && value.nextOffset > value.totalBytes) {
      context.addIssue({
        code: "custom",
        message: "nextOffset exceeds totalBytes",
        path: ["nextOffset"],
      });
    }
  });
export type V4ConversationWorkflowRunArtifactReadResult = z.infer<
  typeof v4ConversationWorkflowRunArtifactReadResultSchema
>;

/**
 * The number of decoded bytes of the base64 string. If the input is illegal, null will be returned.
 *
 * Identical to the private helper of the same name in transport.ts verbatim, instead of exporting that one: that file doesn't export it,
 * And import will form a loop - transport.ts → snapshot.ts → workflow-runs.ts → this module. Ten lines of pure arithmetic
 * Making a copy is cheaper than opening a new public module for it - if the two places drift, the superRefine test of both sides will be red.
 */
function decodedBase64ByteLength(value: string): number | null {
  if (value.length === 0) return 0;
  if (value.length % 4 !== 0) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  return (value.length / 4) * 3 - padding;
}
