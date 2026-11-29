import { z } from "zod";
import { modelSelectionSchema } from "../model-selection.js";

// ── config──
export const sessionConfigStateSchema = z.object({
  /** Sparse selection intent accepted and persisted by Session; provider/model/thought are only UI effective projections. */
  modelSelection: modelSelectionSchema.optional(),
  provider: z.string(),
  model: z.string(),
  thought: z.string(),
  // Thought levels are a capability of the current model, not a workspace/UI preference.
  // default is only for legacy snapshot compatibility; new agents must project the actual set from runtime.
  thoughtLevels: z.array(z.string()).default([]),
  followupMode: z.enum(["queue", "guide"]),
  // Additive (frozen surface evolution, same ruling as meta): agent collaboration mode (core CollaborationMode).
  // Must have a default so parsing legacy snapshots/senders is not broken; projection is updated via SessionModeChanged events.
  mode: z.string().default("build"),
  planEnabled: z.boolean().optional(),
  /** Explicit approval result; draft consumes once by interactionId, and normal mode updates do not reset it. */
  permissionGrant: z.object({ interactionId: z.string().min(1) }).optional(),
  /** Correlation for recent tool transitions to enable targeted draft sync; does not add visible history events. */
  planTransition: z
    .object({
      toolCallId: z.string(),
      planEnabled: z.boolean(),
    })
    .optional(),
});
export type SessionConfigState = z.infer<typeof sessionConfigStateSchema>;

export const sessionModelTransitionSchema = z.object({
  eventId: z.string().min(1),
  origin: z.literal("registryFallback"),
  from: z.object({
    provider: z.string(),
    model: z.string(),
  }),
  to: z.object({
    provider: z.string(),
    model: z.string(),
  }),
});
export type SessionModelTransition = z.infer<typeof sessionModelTransitionSchema>;
