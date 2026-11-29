import { withConversationQuotes } from "./contract.js";

/** Commands in quotes remain as material; canonical user text remains a separate string. */
export const quotedInputExample = withConversationQuotes("Explain this historical message", [
  { text: "/stop", messageId: "quoted-message", senderName: "Example Bot" },
]);
