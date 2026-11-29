// v4 line format composed of Context (extended process P1).
// Spec: apps/pixcode-cli/docs/design/v2/model/context-composition.md.
//
// This document is the only definition of the line format: CLI verification before output, App verification after receipt, using the same set of schemas.
// Discipline of this package: only put schema and pure functions, no IO.
import { z } from "zod";
import { modelSelectionSchema } from "../../model-selection.js";
import { pixcodeContextUsageBreakdownSourceSchema } from "../../pixcode-protocol-legacy-types.js";

/** Detailed categories; the order is the display order. */
export const CONTEXT_COMPOSITION_CATEGORY_IDS = [
  "system_prompt",
  "meta_user_context",
  "skills",
  "tool_prompt",
  "system_tool_schemas",
  "mcp_tool_schemas",
  "app_tool_schemas",
  "deferred_tool_schemas",
  "reminders",
  "compact_summary",
  "messages",
] as const;
export type ContextCompositionCategoryId = (typeof CONTEXT_COMPOSITION_CATEGORY_IDS)[number];

/** The maximum number of entries returned per category. */
export const CONTEXT_COMPOSITION_MAX_ITEMS = 50;
/** The maximum number of characters in the entry name, beyond truncation. */
export const CONTEXT_COMPOSITION_MAX_ITEM_NAME_CHARS = 200;

/**
 * 7 thick categories in donut format. Is the same enumeration as `pixcodeContextUsageBreakdownSourceSchema`:
 * The CLI of the remote workspace can be newer than the App. Adding values ​​to strict enumeration will cause the old one to fail to parse, so it is only quoted here and not extended.
 */
export type ContextCompositionUsageSource = z.infer<
  typeof pixcodeContextUsageBreakdownSourceSchema
>;

/** When lazy loading tools are projected onto the ring, they are classified according to the source of the tool itself. */
export type ContextCompositionToolOrigin = "system" | "mcp";

const USAGE_SOURCE_BY_CATEGORY: Record<
  Exclude<ContextCompositionCategoryId, "deferred_tool_schemas">,
  ContextCompositionUsageSource
> = {
  system_prompt: "system_prompt",
  meta_user_context: "meta_user_context",
  skills: "skills",
  tool_prompt: "tool_prompt",
  system_tool_schemas: "system_tool_schemas",
  mcp_tool_schemas: "mcp_tool_schemas",
  // Page tools were counted as built-in tools before the change; rings retained their original classification.
  app_tool_schemas: "system_tool_schemas",
  // The reminder belongs to "other" in the circle.
  reminders: "meta_user_context",
  compact_summary: "messages",
  messages: "messages",
};

/** Thin category → Unique mapping (pure function) of donut thick category. */
export function contextCompositionUsageSource(
  id: ContextCompositionCategoryId,
  toolOrigin: ContextCompositionToolOrigin = "system",
): ContextCompositionUsageSource {
  if (id === "deferred_tool_schemas") {
    return toolOrigin === "mcp" ? "mcp_tool_schemas" : "system_tool_schemas";
  }
  return USAGE_SOURCE_BY_CATEGORY[id];
}

const countSchema = z.number().int().nonnegative();

export const contextCompositionCategoryIdSchema = z.enum(CONTEXT_COMPOSITION_CATEGORY_IDS);

export const contextCompositionItemSchema = z
  .object({
    name: z.string().min(1).max(CONTEXT_COMPOSITION_MAX_ITEM_NAME_CHARS),
    tokens: countSchema,
  })
  .strict();
export type ContextCompositionItem = z.infer<typeof contextCompositionItemSchema>;

export const contextCompositionCategorySchema = z
  .object({
    id: contextCompositionCategoryIdSchema,
    tokens: countSchema,
    chars: countSchema,
    // In descending order of token, up to CONTEXT_COMPOSITION_MAX_ITEMS items; only name and size, no text.
    items: z.array(contextCompositionItemSchema).max(CONTEXT_COMPOSITION_MAX_ITEMS).optional(),
  })
  .strict();
export type ContextCompositionCategory = z.infer<typeof contextCompositionCategorySchema>;

export const contextCompositionPhaseSchema = z.enum(["request", "draft-preview"]);
export type ContextCompositionPhase = z.infer<typeof contextCompositionPhaseSchema>;

export const contextCompositionSchema = z
  .object({
    sessionId: z.string().min(1),
    // Monotonically increasing per session; owner is the tracker of the CLI protocol layer.
    revision: countSchema,
    phase: contextCompositionPhaseSchema,
    measuredAt: countSchema,
    model: z
      .object({
        providerId: z.string().min(1),
        modelId: z.string().min(1),
        contextWindow: z.number().int().positive().nullable(),
      })
      .strict(),
    tokenMethod: z.literal("estimated"),
    estimatedTokens: countSchema,
    // Only in phase=request: Input tokens reported by the request service provider for comparison with estimated values.
    providerInputTokens: countSchema.optional(),
    // Only in phase=request: the same function and the same usage as the input box usage ring (V4 state usage.contextWindow.usedTokens)
    // The calculated value is input + output of this reply. Use it when the consumer wants to align with the ring, don't add it yourself.
    providerContextTokens: countSchema.optional(),
    // null if contextWindow is unknown.
    freeTokens: countSchema.nullable(),
    categories: z
      .array(contextCompositionCategorySchema)
      .max(CONTEXT_COMPOSITION_CATEGORY_IDS.length),
  })
  .strict();
export type ContextComposition = z.infer<typeof contextCompositionSchema>;

/** `v4/conversation/contextComposition` request parameter. */
export const v4ConversationContextCompositionParamsSchema = z
  .object({
    sessionId: z.string().min(1),
    // Full model selection (including think gear); when omitted, the session's current model is used.
    modelSelection: modelSelectionSchema.optional(),
  })
  .strict();
export type V4ConversationContextCompositionParams = z.infer<
  typeof v4ConversationContextCompositionParamsSchema
>;

/** `v4/conversation/contextComposition` Result: null if the session is not in memory or there is no model available. */
export const v4ConversationContextCompositionResultSchema = z
  .object({ composition: contextCompositionSchema.nullable() })
  .strict();
export type V4ConversationContextCompositionResult = z.infer<
  typeof v4ConversationContextCompositionResultSchema
>;

/** `v4/conversation/contextCompositionChanged` notification parameters: only the revision number, the consumer can pull it on demand. */
export const v4ConversationContextCompositionChangedSchema = z
  .object({
    sessionId: z.string().min(1),
    revision: countSchema,
  })
  .strict();
export type ContextCompositionChangedEvent = z.infer<
  typeof v4ConversationContextCompositionChangedSchema
>;

/** Entry names are truncated to the line format limit. */
export function truncateContextCompositionItemName(name: string): string {
  return name.length > CONTEXT_COMPOSITION_MAX_ITEM_NAME_CHARS
    ? name.slice(0, CONTEXT_COMPOSITION_MAX_ITEM_NAME_CHARS)
    : name;
}
