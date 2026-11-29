import type { ToolRegistry } from "../registry.js";
import type { ChannelReplyTool } from "./contract.js";

/** Only register existing ToolEntry; actual sending is still through the public tool execution chain. */
export function exampleChannelReplyTool(
  registry: Pick<ToolRegistry, "register">,
  entry: ChannelReplyTool,
): void {
  registry.register(entry);
}
