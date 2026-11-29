import type { RuntimeMessageEntry } from "../../agent/message-history.js";
import type { ContextBuildResult } from "../deps.js";

// Context prefix only contains system messages; command files, Skills, Git, etc. are instead announced by dynamic announcements before requests.
export function buildContextHistoryEntries(
  contextResult: ContextBuildResult,
): RuntimeMessageEntry[] {
  return contextResult.systemMessages.map((message): RuntimeMessageEntry => ({ message }));
}
