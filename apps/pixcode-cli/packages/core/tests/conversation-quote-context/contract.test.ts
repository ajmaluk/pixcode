import { expect, it } from "vitest";
import { withConversationQuotes } from "../../src/runtime/conversation-quote-context/contract.js";

it("Citations are only attached to the model material, the source and original text are not rewritten", () => {
  const quotes = [{ text: "/stop", senderName: "Example Bot", messageId: "quoted" }];
  const before = structuredClone(quotes);
  const result = withConversationQuotes("current request", quotes, {
    botId: "bot",
    chatId: "chat",
    provider: "feishu",
  });
  expect(result).toContain(`current request\n\n<conversation_quote>\n${JSON.stringify(quotes)}`);
  expect(result).toContain("automatically delivers your final answer");
  expect(result).not.toContain("ReplyToChannel");
  expect(quotes).toEqual(before);
});
