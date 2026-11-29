import type { InputRouting } from "@pixcode/shared/pixcode-protocol-v4";
import type { ConversationComposerSendOptions } from "@/v4/ConversationComposer.js";

export interface PromptScrollFocusPolicyInput {
  draftMode: boolean;
  inputRoutingMode: InputRouting["mode"] | null;
  heldQueueDisposition?: ConversationComposerSendOptions["heldQueueDisposition"];
}

/**
 * The new prompt only focuses on the bottom of the timeline when actually taking the send-immediate path.
 * Reason: enqueue expresses future intentions. The user may be reading the above at the moment, and joining the queue cannot take away the reading position;
 * Both explicit dispositions of held choice startNow immediately and are therefore the same as normal straight hair.
 */
export function shouldFocusTimelineAfterComposerSend(input: PromptScrollFocusPolicyInput): boolean {
  if (input.draftMode) return true;
  if (input.heldQueueDisposition) return true;
  return input.inputRoutingMode === "startNow";
}
