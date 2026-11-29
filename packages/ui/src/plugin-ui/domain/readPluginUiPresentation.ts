import { mcpToolDisplayUiSchema } from "@pixcode/shared/mcp-apps";
import type { PluginUiPresentation } from "../contract.js";

/**
 * Read plug-in UI rendering information from ToolCallRow's legacy raw.display. display.ui is projected by agent and passed through strict schema
 * Verify persistence; the purpose of verifying again here is to prevent old snapshots or manually modified data. If it fails, it will fall back to the ordinary McpToolCallBlock.
 */
export function readPluginUiPresentation(raw: unknown): PluginUiPresentation | null {
  if (typeof raw !== "object" || raw === null) return null;
  const display = (raw as { display?: unknown }).display;
  if (typeof display !== "object" || display === null) return null;
  const record = display as Record<string, unknown>;
  if (record.kind !== "mcp_tool" || typeof record.serverName !== "string") return null;
  const parsed = mcpToolDisplayUiSchema.safeParse(record.ui);
  if (!parsed.success) return null;
  return { serverName: record.serverName, ...parsed.data };
}

/** Parse structuredContent / widgetMeta persisted as JSON text in display.ui; illegal JSON is considered missing. */
export function parseJsonText(text: string | undefined): unknown {
  if (typeof text !== "string" || text.length === 0) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
