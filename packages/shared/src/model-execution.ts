import { z } from "zod";
import { modelSelectionSchema } from "./model-selection.js";

/**
 * Reasons why an execution Selection falls back to the Session Selection. Declared by the caller in `selectionFallback` rules;
 * CLI simply forwards the matched reason without interpreting provider error codes itself.
 */
export const modelExecutionSelectionFallbackReasonSchema = z.enum([
  "highspeed_card_expired",
  "highspeed_request_failed",
  "highspeed_selection_unavailable",
]);

/** Execution constraints shared by text and attachment sends; credentials belong only to a single execution and never enter Session config. */
export const modelExecutionSchema = z
  .object({
    memoryExtraction: z.literal("skip").optional(),
    selectionScope: z.literal("execution"),
    offPeak: z
      .object({
        executionId: z.string().min(1),
        ticketId: z.string().min(1),
        providerErrorCode: z.string().min(1),
      })
      .strict()
      .optional(),
    requestAuth: z
      .object({
        apiKey: z.string().min(1).optional(),
        apiKeyId: z.string().trim().min(1).optional(),
        accountScope: z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .optional(),
        headers: z.record(z.string().min(1), z.string().min(1)).optional(),
      })
      .strict()
      .optional(),
    subagents: z
      .object({
        foregroundModel: z.literal("submission"),
        background: z.enum(["deny", "allow"]),
      })
      .strict()
      .optional(),
    /**
     * When this execution's Selection fails, fall back to the original model within the same turn to finish rather than failing the whole turn.
     * Trigger conditions are declared by the caller: `providerId` restricts matching to the provider targeted by this turn's execution Selection;
     * `rules` match in declaration order, where the first match sets the fallback reason and omitted `providerErrorCode` matches any failure from that provider
     * (except user cancellation and context-window overflow). CLI never hardcodes on provider ID prefixes, model names, or error copy.
     * Fallback target prefers `target` (the submitted selection when the caller drew the card, i.e. the session's original model), then the runtime sticky
     * session selection copied before admitting this turn: normal submission selection binds when admitting the user message, whereas sticky selection lives only
     * in runtime memory and may be unbound under cold-recovery races, so callers must declare `target` (`docs/highspeed/highspeed-card-spec.md` §2.2).
     */
    selectionFallback: z
      .object({
        providerId: z.string().min(1),
        rules: z
          .array(
            z
              .object({
                reason: modelExecutionSelectionFallbackReasonSchema,
                providerErrorCode: z.string().min(1).optional(),
              })
              .strict(),
          )
          .min(1),
        target: modelSelectionSchema.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type ModelExecution = z.infer<typeof modelExecutionSchema>;
export type ModelExecutionSelectionFallback = NonNullable<ModelExecution["selectionFallback"]>;
export type ModelExecutionSelectionFallbackRule = ModelExecutionSelectionFallback["rules"][number];
export type ModelExecutionSelectionFallbackReason = z.infer<
  typeof modelExecutionSelectionFallbackReasonSchema
>;
