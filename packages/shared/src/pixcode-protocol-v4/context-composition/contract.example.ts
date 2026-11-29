/**
 * Standard context-composition usage example: App validates the query result and displays by fine-grained category or projects back to the 7 coarse ring categories.
 */
import {
  contextCompositionUsageSource,
  v4ConversationContextCompositionResultSchema,
  type ContextCompositionUsageSource,
} from "./contract.js";

export function exampleContextCompositionUsage(
  raw: unknown,
): Map<ContextCompositionUsageSource, number> | null {
  const { composition } = v4ConversationContextCompositionResultSchema.parse(raw);
  // null: session is not in memory or has no available model; caller shows empty state without retrying.
  if (!composition) return null;
  const tokensBySource = new Map<ContextCompositionUsageSource, number>();
  for (const category of composition.categories) {
    // Wire format does not carry tool source; lazy-loaded tools are classified by default source here, only to illustrate the projection rule.
    const source = contextCompositionUsageSource(category.id);
    tokensBySource.set(source, (tokensBySource.get(source) ?? 0) + category.tokens);
  }
  return tokensBySource;
}
