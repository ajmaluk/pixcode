/**
 * provider-tool-rounds Standard call example: After the server executes the built-in tool, it writes the closed round as playback entries.
 */
import type { ModelToolCall } from "@pixcode/contracts";
import type { RuntimeMessageEntry } from "../../agent/message-history.js";
import {
  createProviderToolRoundEntries,
  providerToolOutputText,
  type ProviderToolRound,
} from "./contract.js";

/** One round = text before call + server tool call + result; playback is assistant(text, tool_use) + tool(result). */
export function exampleReplayProviderToolRound(
  toolCall: ModelToolCall,
  assistantMessageId: string,
): RuntimeMessageEntry[] {
  const round: ProviderToolRound = {
    messageId: assistantMessageId,
    reasoning: [],
    text: "The image has been uploaded, now use visual analysis tools to identify the text.",
    toolCall,
    result: {
      output: providerToolOutputText([{ type: "text", text: "Order Console" }]),
      isError: false,
    },
  };
  return createProviderToolRoundEntries([round]);
}
