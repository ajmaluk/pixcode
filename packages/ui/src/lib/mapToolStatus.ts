/**
 * mapToolStatus — Map ChatToolCall.status to the ToolPart["state"] expected by the ai-elements Tool component
 *
 * Reason: The Tool component of ai-elements uses the ToolUIPart/DynamicToolUIPart status enumeration of ai-sdk.
 * And our PixCode Agent layer uses a custom status string. This mapping bridges the two.
 */
import type { ToolPart } from "../components/ai-elements/tool.js";

const statusMap: Record<string, ToolPart["state"]> = {
  pending: "input-streaming",
  in_progress: "input-available",
  completed: "output-available",
  failed: "output-error",
  stopped: "output-error",
  denied: "output-denied", // This field is not included in the definition of todo PixCode schema
};

export function mapToolStatus(status: string): ToolPart["state"] {
  return statusMap[status] ?? "input-streaming";
}
