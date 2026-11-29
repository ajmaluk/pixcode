import { z } from "zod";
import { workspaceRefSchema } from "#src/extension-host/slots.js";

// Generation rate (docs/plugins/extension-host.md §10). The sole aggregation point is Window Host:
// estimated from stream.chunk character counts during streaming, and exact from provider usage after request completion. Only counts main-turn requests.

/** Streaming estimates are pushed at most once every 500ms per request. */
export const GENERATION_STREAMING_PUSH_INTERVAL_MS = 500;

export const generationMetricsSchema = z.strictObject({
  sessionId: z.string().min(1),
  workspace: workspaceRefSchema,
  requestId: z.string().min(1),
  model: z.strictObject({ providerId: z.string(), modelId: z.string() }),
  phase: z.enum(["streaming", "final"]),
  outputTokensPerSecond: z.number().nonnegative(),
  /** Provider-reported value when phase is final. */
  outputTokens: z.number().nonnegative().optional(),
  /** Provided when phase is final. */
  timeToFirstTokenMs: z.number().nonnegative().optional(),
});
export type GenerationMetrics = z.infer<typeof generationMetricsSchema>;
