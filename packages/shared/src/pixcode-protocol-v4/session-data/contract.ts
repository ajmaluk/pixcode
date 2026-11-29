// Permanent deletion of project data (docs/superpowers/specs/2026-10-24-project-management.md "Permanent Data Deletion").
// CLI is unaware of projects: Host passes session IDs and directories, and CLI only handles the database rows and cli/* files it wrote.
// Size only counts files actually deleted from disk; database files do not shrink after row deletion and are not counted.
import { z } from "zod";

const directorySchema = z
  .object({ workspacePath: z.string().min(1), workspaceIdentity: z.string().min(1).optional() })
  .strict();
const bytesSchema = z.number().int().nonnegative();

export const v4SessionDataParamsSchema = z
  .object({ sessionIds: z.array(z.string().min(1)), directories: z.array(directorySchema) })
  .strict();
export type V4SessionDataParams = z.infer<typeof v4SessionDataParamsSchema>;

const sessionBytesSchema = z.object({ sessionId: z.string().min(1), bytes: bytesSchema }).strict();
const memoryBytesSchema = z
  .object({ workspacePath: z.string().min(1), bytes: bytesSchema })
  .strict();

/** Session size includes files of its subordinate descendant sessions (subagent / workflow / side Q&A). */
export const v4SessionDataMeasureResultSchema = z
  .object({ sessions: z.array(sessionBytesSchema), memory: z.array(memoryBytesSchema) })
  .strict();
export type V4SessionDataMeasureResult = z.infer<typeof v4SessionDataMeasureResultSchema>;

/**
 * Running sessions are retained (running); sessions whose attachments are still referenced by sessions that are not deleted this time are retained (referenced);
 * Sessions that fail to delete files are not deleted and recorded as failed. They can still be found after trying again.
 */
export const v4SessionDataPurgeResultSchema = z
  .object({
    deleted: z.array(sessionBytesSchema),
    kept: z.array(
      z
        .object({ sessionId: z.string().min(1), reason: z.enum(["running", "referenced"]) })
        .strict(),
    ),
    failed: z.array(
      z
        .object({
          sessionId: z.string().min(1).optional(),
          workspacePath: z.string().min(1).optional(),
          code: z.string().min(1),
        })
        .strict(),
    ),
    memory: z.array(memoryBytesSchema),
  })
  .strict();
export type V4SessionDataPurgeResult = z.infer<typeof v4SessionDataPurgeResultSchema>;

/** Archive permanent deletion: CLI only handles single root and owned trees, and does not accept directory-level deletion parameters. */
export const v4SessionDeletionParamsSchema = z
  .object({
    sessionId: z.string().regex(/^[A-Za-z0-9_-]+$/),
    workspace: directorySchema,
  })
  .strict();
export type V4SessionDeletionParams = z.infer<typeof v4SessionDeletionParamsSchema>;
export const v4SessionDeletionPreviewSchema = z
  .object({
    sessionId: z.string(),
    revision: z.string(),
    sessionIds: z.array(z.string()),
    forks: z.array(z.object({ sessionId: z.string(), title: z.string() }).strict()),
    retainedArtifacts: z.array(
      z
        .object({
          sessionId: z.string(),
          artifactId: z.string(),
          fileName: z.string(),
          referrers: z.array(z.object({ sessionId: z.string(), title: z.string() }).strict()),
        })
        .strict(),
    ),
    deletedFiles: z.number().int().nonnegative(),
    blockedReason: z
      .enum(["running", "in-use", "not-found", "not-archived", "unavailable", "changed"])
      .optional(),
    incomplete: z.boolean(),
    completed: z.boolean(),
  })
  .strict();
export type V4SessionDeletionPreview = z.infer<typeof v4SessionDeletionPreviewSchema>;
/** The maximum number of pre-checked roots for one RPC; the UI is 20 items per batch, leaving a margin but preventing unbounded growth in a single synchronization scan. */
export const V4_SESSION_DELETION_PREVIEW_BATCH_MAX = 100;
/**
 * Batch preflight: CLI only performs a reference scan for the entire batch to avoid blocking the event loop with an item-by-item full table scan.
 * The results return preflight or error codes one by one in the order of items. Failure of a single item does not affect other items in the same batch.
 */
export const v4SessionDeletionPreviewBatchParamsSchema = z
  .object({
    items: z.array(v4SessionDeletionParamsSchema).min(1).max(V4_SESSION_DELETION_PREVIEW_BATCH_MAX),
  })
  .strict();
export type V4SessionDeletionPreviewBatchParams = z.infer<
  typeof v4SessionDeletionPreviewBatchParamsSchema
>;
export const v4SessionDeletionPreviewBatchItemSchema = z.union([
  z.object({ preview: v4SessionDeletionPreviewSchema }).strict(),
  z.object({ error: z.object({ code: z.string().min(1) }).strict() }).strict(),
]);
export type V4SessionDeletionPreviewBatchItem = z.infer<
  typeof v4SessionDeletionPreviewBatchItemSchema
>;
export const v4SessionDeletionPreviewBatchResultSchema = z
  .object({ results: z.array(v4SessionDeletionPreviewBatchItemSchema) })
  .strict();
export type V4SessionDeletionPreviewBatchResult = z.infer<
  typeof v4SessionDeletionPreviewBatchResultSchema
>;
export const v4SessionDeletionExecuteParamsSchema = v4SessionDeletionParamsSchema
  .extend({
    revision: z.string().min(1),
    operationId: z.string().min(1),
  })
  .strict();
export type V4SessionDeletionExecuteParams = z.infer<typeof v4SessionDeletionExecuteParamsSchema>;
export const v4SessionDeletionResultSchema = z
  .object({
    sessionId: z.string(),
    status: z.enum(["deleted", "blocked", "incomplete"]),
    sessionIds: z.array(z.string()),
    retainedArtifacts: z.number().int().nonnegative(),
    reason: z.string().optional(),
  })
  .strict();
export type V4SessionDeletionResult = z.infer<typeof v4SessionDeletionResultSchema>;
