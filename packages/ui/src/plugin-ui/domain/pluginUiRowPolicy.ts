import type { ConversationRow } from "@pixcode/shared/pixcode-protocol-v4";
import type { PluginUiRowDisposition } from "./pluginUiInstancePolicy.js";

/** Ruling by toolCallId provided by the rendering layer: derivation result + user manual pin/collapse. */
export interface PluginUiRowPinContext {
  disposition?: PluginUiRowDisposition;
  /** The user manually pins (true) or collapses (false); undefined follows the default rules. */
  manualPinned?: boolean;
}

export type PluginUiRowPinResolver = (toolCallId: string) => PluginUiRowPinContext | undefined;

/**
 * Whether the tool row with the plugin UI remains outside the "Worked for N seconds" fold:
 * Failed/cancelled rows are folded as usual; marching folding areas replaced by newer successful results (normal tool records); the rest are automatically expanded according to manual state → forced resident → the last three rounds.
 * Callers without a resolver (read-only shared timelines) continue to use "all resident".
 */
export function isPluginUiPinnedToolRow(
  row: ConversationRow,
  resolve?: PluginUiRowPinResolver,
): boolean {
  if (row.kind !== "toolCall") return false;
  if (row.status === "error" || row.status === "cancelled") return false;
  const display = row.display;
  if (display?.kind !== "mcp_tool" || display.ui === undefined) return false;
  // MCP isError does not necessarily map to a row-level error; it must be eliminated first, and then the fixed/latest round strategy is applied to avoid error cards from persisting.
  if (display.ui.isError === true) return false;
  if (!resolve) return true;
  const context = resolve(row.toolCallId);
  if (!context) return true;
  if (context.disposition?.superseded) return false;
  if (context.manualPinned !== undefined) return context.manualPinned;
  if (!context.disposition) return true;
  return context.disposition.forcedInline || context.disposition.autoExpand;
}
