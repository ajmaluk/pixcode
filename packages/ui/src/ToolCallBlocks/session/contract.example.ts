import { isSessionToolName, SessionToolCallBlock } from "@/ToolCallBlocks/session/contract.js";
/** The registry only selects session displays for four precise tool names, and other tools continue to be diverted. */
export function sessionRendererExample(toolName: string) {
  return isSessionToolName(toolName) ? SessionToolCallBlock : undefined;
}
