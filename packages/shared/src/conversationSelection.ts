import { z } from "zod";
export const CONVERSATION_SELECTION_MAX_TEXT_LENGTH = 8_000;
export const CONVERSATION_SELECTION_MAX_COUNT = 8;
export const CONVERSATION_SELECTION_MAX_TOTAL_LENGTH = 16_000;
export const CONVERSATION_SELECTION_MAX_COMMENT_LENGTH = 2_000;
export const CONVERSATION_SELECTION_MAX_AGENT_LENGTH = 200;

export const conversationQuoteSchema = z.object({
  text: z.string().max(CONVERSATION_SELECTION_MAX_TEXT_LENGTH),
  path: z.string().optional(),
  senderName: z.string().optional(),
  senderId: z.string().optional(),
  messageId: z.string().optional(),
  sentAt: z.string().datetime({ offset: true }).optional(),
  // User annotation on this selection; written only by the "Annotate" action, omitted for regular quotes.
  comment: z.string().max(CONVERSATION_SELECTION_MAX_COMMENT_LENGTH).optional(),
  // Records the agent type when the selection comes from a subagent output, allowing the model to distinguish main conversation from subagent responses.
  agent: z.string().max(CONVERSATION_SELECTION_MAX_AGENT_LENGTH).optional(),
});
export const conversationQuotesSchema = z
  .array(conversationQuoteSchema)
  .max(CONVERSATION_SELECTION_MAX_COUNT)
  .refine(
    (quotes) =>
      quotes.reduce((sum, quote) => sum + quote.text.length, 0) <=
      CONVERSATION_SELECTION_MAX_TOTAL_LENGTH,
  );
export type ConversationSelectionText = z.infer<typeof conversationQuoteSchema>;

export function buildPromptWithConversationSelections(
  visibleContent: string,
  references: readonly ConversationSelectionText[],
): string {
  if (references.length === 0) return visibleContent;
  // File selections previously sent only the body text, causing the model and history to lose the file source; keep only the path and do not send internal identity fields.
  const block = [
    "# userselect:",
    "```userselect",
    JSON.stringify(
      references.map(({ text, path, comment, agent }) => ({
        ...(path?.trim() ? { path } : {}),
        text,
        ...(agent ? { agent } : {}),
        ...(comment?.trim() ? { comment } : {}),
      })),
    ),
    "```",
  ].join("\n");
  return visibleContent ? `${visibleContent}\n\n${block}` : block;
}
