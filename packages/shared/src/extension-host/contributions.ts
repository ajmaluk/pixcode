import { z } from "zod";
import { slotValueSchema } from "#src/extension-host/slots.js";

// Contribution table (docs/plugins/extension-host.md §3.4, §6, §16.1). Sole owner is the extension process;
// Window Host and Renderer hold only the latest snapshot and update it via deltas without maintaining a second copy.
// Since P2a, the contribution table contains only run states and dynamic slot values; static declarations such as
// commands, views, and slot items live in Window Host's static table (`staticTable.ts`) and Renderer merges both.

/** Run state of a single extension (§12.2). Manifest states (`invalid`, `incompatible`) live in the static table. */
export const EXTENSION_RUN_STATES = ["resolved", "activating", "active", "failed"] as const;
export const extensionRunStateSchema = z.enum(EXTENSION_RUN_STATES);
export type ExtensionRunState = z.infer<typeof extensionRunStateSchema>;

export const extensionRunStatusSchema = z.strictObject({
  pluginId: z.string().min(1),
  state: extensionRunStateSchema,
  /** Failure reason; displayed on hover on the startup page. */
  reason: z.string().optional(),
});
export type ExtensionRunStatus = z.infer<typeof extensionRunStatusSchema>;

const genSchema = z.number().int().nonnegative();
const revSchema = z.number().int().nonnegative();

/** Full snapshot: run state of each extension handed by Window Host to the extension process, plus all current dynamic values. */
export const contributionSnapshotSchema = z.strictObject({
  kind: z.literal("snapshot"),
  gen: genSchema,
  rev: revSchema,
  extensions: z.array(extensionRunStatusSchema),
  /** Global item ID -> scope key -> dynamic value. */
  values: z.record(z.string(), z.record(z.string(), slotValueSchema)),
});
export type ContributionSnapshot = z.infer<typeof contributionSnapshotSchema>;

/** Dynamic value delta: pushed per item + scope, sharing `rev` with snapshots. `value: null` means delete. */
export const contributionDeltaSchema = z.strictObject({
  kind: z.literal("delta"),
  gen: genSchema,
  rev: revSchema,
  itemId: z.string().min(1),
  scopeKey: z.string().min(1),
  value: slotValueSchema.nullable(),
});
export type ContributionDelta = z.infer<typeof contributionDeltaSchema>;

export const contributionMessageSchema = z.discriminatedUnion("kind", [
  contributionSnapshotSchema,
  contributionDeltaSchema,
]);
export type ContributionMessage = z.infer<typeof contributionMessageSchema>;

/**
 * Sole receiver merge rule (shared by Window Host and Renderer):
 * - Snapshot: newer `gen` replaces the whole snapshot; same `gen` accepts only larger `rev`.
 * - Delta: must match the existing snapshot's `gen` and have a larger `rev`, otherwise dropped (deltas without a base snapshot are also dropped).
 * Returns `null` when dropped, and the caller keeps its current state.
 */
export function applyContributionMessage(
  current: ContributionSnapshot | null,
  message: ContributionMessage,
): ContributionSnapshot | null {
  if (message.kind === "snapshot") {
    if (!current || message.gen > current.gen) return message;
    if (message.gen === current.gen && message.rev > current.rev) return message;
    return null;
  }
  if (!current || message.gen !== current.gen || message.rev <= current.rev) return null;
  const itemValues = { ...current.values[message.itemId] };
  if (message.value) itemValues[message.scopeKey] = message.value;
  else delete itemValues[message.scopeKey];
  const values = { ...current.values };
  if (Object.keys(itemValues).length > 0) values[message.itemId] = itemValues;
  else delete values[message.itemId];
  return { ...current, rev: message.rev, values };
}
