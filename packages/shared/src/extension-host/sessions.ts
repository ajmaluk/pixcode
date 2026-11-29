import { z } from "zod";
import { appSessionRefSchema, sessionSummarySchema } from "@pixcode/session-control/contracts";
import { displayConversationRowSchema } from "#src/pixcode-protocol-v4/rows.js";
import { sessionPhaseSchema } from "#src/pixcode-protocol-v4/snapshot.js";

// Session read connection projections (docs/plugins/extension-host.md §17.3, §17.5, §17.6, P3b):
// list rows v1, session state, full rows, and `readRows`. Additive fields do not bump the version; removing fields or changing semantics does (§17.6).

/** Max distinct sessions subscribed concurrently per plugin (sum of session state + rows, §17.5). */
export const MAX_SESSION_SUBSCRIPTIONS_PER_PLUGIN = 8;
/** Max concurrently mirrored sessions globally (mirrors are shared across plugins). */
export const MAX_SESSION_MIRRORS = 32;
/** JSON byte budget per mirror window; evicts oldest rows when exceeded. */
export const SESSION_MIRROR_MAX_BYTES = 8 * 1024 * 1024;
/** JSON byte cap per single event; falls back to `stale` when exceeded. */
export const SESSION_EVENT_MAX_BYTES = 1024 * 1024;
/** Max rows per page in `readRows`. */
export const SESSION_READ_ROWS_MAX_LIMIT = 200;
/** Max rows in a list snapshot; carries `truncated: true` when exceeded. */
export const SESSION_LIST_MAX_ROWS = 1000;

const sessionIdSchema = z.string().min(1).max(200);

/**
 * List row v1: derived from `session-control` summary, omitting model-only `availableActions` and `executionId`,
 * and adding source availability. `session` uses the same reference format as write actions so read rows pass directly to writes.
 */
export const sessionListRowSchema = sessionSummarySchema
  .omit({ session: true, availableActions: true, executionId: true })
  .extend({
    session: appSessionRefSchema,
    sourceAvailability: z.enum(["online", "offline"]),
  });
export type SessionListRow = z.infer<typeof sessionListRowSchema>;

export const sessionListEventSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("snapshot"),
    rev: z.number().int().nonnegative(),
    sessions: z.array(sessionListRowSchema),
    /** True when exceeding `SESSION_LIST_MAX_ROWS`, returning only the top rows sorted descending by `updatedAt`. */
    truncated: z.literal(true).optional(),
  }),
  z.strictObject({
    kind: z.literal("delta"),
    rev: z.number().int().nonnegative(),
    upserted: z.array(sessionListRowSchema),
    removed: z.array(appSessionRefSchema),
  }),
]);
export type SessionListEvent = z.infer<typeof sessionListEventSchema>;

export const sessionTargetInputSchema = z.strictObject({ sessionId: sessionIdSchema });
export type SessionTargetInput = z.infer<typeof sessionTargetInputSchema>;

/** Session state: carries only revision and phase; bodies are read on demand via `readRows` or `onDidChangeRows`. */
export const sessionConversationEventSchema = z.strictObject({
  sessionId: sessionIdSchema,
  logEpoch: z.string(),
  revision: z.number(),
  phase: sessionPhaseSchema,
});
export type SessionConversationEvent = z.infer<typeof sessionConversationEventSchema>;

/** Full row: v4 `WireConversationRow` plus placeholder row for unreadable rows (`protocols.rows`). */
export const sessionRowSchema = displayConversationRowSchema;
export type SessionRow = z.infer<typeof sessionRowSchema>;

const rowsWatermark = { logEpoch: z.string(), revision: z.number() };

export const sessionRowsEventSchema = z.discriminatedUnion("kind", [
  /** Entire mirror window (ascending `rowId`). Pushed after subscribe, resync, or row deletion. */
  z.strictObject({ kind: z.literal("reset"), ...rowsWatermark, rows: z.array(sessionRowSchema) }),
  /** Added or updated rows (full post-apply rows). */
  z.strictObject({
    kind: z.literal("rows"),
    ...rowsWatermark,
    upserted: z.array(sessionRowSchema),
  }),
  /** Event exceeded `SESSION_EVENT_MAX_BYTES`: plugin should backfill via `readRows`. */
  z.strictObject({ kind: z.literal("stale"), ...rowsWatermark }),
]);
export type SessionRowsEvent = z.infer<typeof sessionRowsEventSchema>;

export const sessionReadRowsInputSchema = z.strictObject({
  sessionId: sessionIdSchema,
  /** Fetch rows with `rowId < beforeRowId`; defaults to reading backward from the tail. */
  beforeRowId: z.number().int().nonnegative().optional(),
  limit: z.number().int().min(1).max(SESSION_READ_ROWS_MAX_LIMIT),
});
export type SessionReadRowsInput = z.infer<typeof sessionReadRowsInputSchema>;

export const sessionReadRowsResultSchema = z.strictObject({
  logEpoch: z.string(),
  revision: z.number(),
  /** Ascending `rowId`. */
  rows: z.array(sessionRowSchema),
  hasMore: z.boolean(),
});
export type SessionReadRowsResult = z.infer<typeof sessionReadRowsResultSchema>;
