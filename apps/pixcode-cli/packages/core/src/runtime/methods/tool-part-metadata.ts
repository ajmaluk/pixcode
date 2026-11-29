import { PersistedToolSearchContentSchema } from "@pixcode/contracts";
import {
  COMPLETED_TOOL_PART_METADATA_SCHEMA_VERSION,
  type CompletedToolPartMetadata,
  type ToolExecutionResult,
} from "../deps.js";
import { createMcpToolDisplay } from "../../tool/executor/result-display.js";
import { isErrorForToolResult } from "../helpers/tool-result.js";

export function mcpToolPartMetadata(
  presentation: { serverName: string; toolName: string; description?: string } | undefined,
): CompletedToolPartMetadata | undefined {
  const display = createMcpToolDisplay(presentation);
  return display
    ? { schemaVersion: COMPLETED_TOOL_PART_METADATA_SCHEMA_VERSION, display }
    : undefined;
}

export function completedToolPartMetadata(result: ToolExecutionResult): CompletedToolPartMetadata {
  const modelContent = PersistedToolSearchContentSchema.safeParse(result.modelContent);
  const serialization = result.serialization
    ? {
        truncated: result.serialization.truncated,
        originalBytes: result.serialization.originalBytes,
        returnedBytes: result.serialization.returnedBytes,
        budgetStrategy: result.serialization.budgetStrategy,
        ...(result.serialization.artifactPath
          ? { artifactPath: result.serialization.artifactPath }
          : {}),
      }
    : undefined;
  return {
    schemaVersion: COMPLETED_TOOL_PART_METADATA_SCHEMA_VERSION,
    ...(modelContent.success ? { modelContent: modelContent.data } : {}),
    ...(result.display ? { display: result.display } : {}),
    ...(serialization ? { serialization } : {}),
    // resume needs to restore the file snapshot that the model actually read at that time; it only relies on tool_result text
    // The main path will be tied to the provider display format, so the new session structured persistence read-state.
    ...(result.readFileStateMetadata ? { readFileState: result.readFileStateMetadata } : {}),
    // Reason for repair: The part of the error result (Bash non-zero exit, timeout, cancellation, MCP isError) is still completed, and the cold recovery is originally fixed
    // Play back according to the successful result, discard the is_error in the live request, and the cache will be invalid from this result after recovery. The same judgment as live is stored here.
    ...(isErrorForToolResult(result) ? { providerIsError: true } : {}),
  };
}
