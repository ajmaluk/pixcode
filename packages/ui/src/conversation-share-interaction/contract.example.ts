import type { ConversationSharePreflightRequest } from "@/conversation-share-interaction/contract.js";
import { scheduleConversationSharePreflightRequest } from "@/conversation-share-interaction/conversationSharePreflightRequest.js";

/** Effect returns the cancellation function; dependency changes or uninstallation will invalidate the old generation, and the status is still updated by the incoming owner callback. */
export function beginSharePreflight<T>(owner: ConversationSharePreflightRequest<T>): () => void {
  return scheduleConversationSharePreflightRequest(owner);
}
