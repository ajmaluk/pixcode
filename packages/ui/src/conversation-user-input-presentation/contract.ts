import type { ConversationUserInputBubble } from "@/v4/ConversationUserInputBubble.js";

/** The display input uses the actual component as the only type source, and the caller continues to hold the message state. */
export type ConversationUserInputPresentationProps = Parameters<
  typeof ConversationUserInputBubble
>[0];
