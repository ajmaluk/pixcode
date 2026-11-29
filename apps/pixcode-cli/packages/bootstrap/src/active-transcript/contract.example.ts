import type { MessageWithParts, SessionEvent, SessionInfo } from "@pixcode/contracts";
import { projectActiveSessionMessages } from "./index.js";

/** The reader first gets the persistent message, session line and rewind event, and then projects the active branch. */
export function readActiveBranchExample(
  messages: MessageWithParts[],
  session: SessionInfo | null,
  rewindEvents: SessionEvent[],
): MessageWithParts[] {
  return projectActiveSessionMessages(messages, session, rewindEvents);
}
