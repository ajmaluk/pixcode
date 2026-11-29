/** References and trusted source descriptions of model inputs; does not own input queues or message delivery. */
export const conversationQuoteContextModule = {
  id: "conversation-quote-context",
  requires: ["pixcode-cli"],
  provides: ["conversation-quote-context"],
  publicEntrypoints: ["contract.ts", "../helpers/conversation-quotes.ts"],
} as const;
