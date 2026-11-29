import type {
  ConversationRow,
  ConversationRowsPartition,
  ToolCallRow,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { OfficialMcpToolErrorCode } from "@pixcode/shared";
import { memoizeByRows } from "@/v4/conversationProjectionStore.js";

/**
 * The fact that the official Server MCP is judged to be unavailable during this session (limit exhausted/no Coding Plan).
 *
 * The source of fact is `display.unavailable` on the tool row - the CLI side only populates the results of the official MCP and isError,
 * Therefore, there is no need to judge the source here.
 */
export interface McpUnavailableNotice {
  code: OfficialMcpToolErrorCode;
  serverName: string;
  toolName: string;
  /** Dereuse: The same call will only prompt once, and a new failed call will prompt again. */
  rowId: number;
}

function toolKeyOf(display: { serverName: string; toolName: string }): string {
  return `${display.serverName}\u0000${display.toolName}`;
}

/** The latest MCP call for each tool, sorted by position from newest to oldest. */
function latestMcpRowsPerTool(rows: readonly ConversationRow[]): ToolCallRow[] {
  const latest: ToolCallRow[] = [];
  const seenTools = new Set<string>();
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index];
    if (row?.kind !== "toolCall" || row.display?.kind !== "mcp_tool") continue;
    const toolKey = toolKeyOf(row.display);
    if (seenTools.has(toolKey)) continue;
    seenTools.add(toolKey);
    latest.push(row);
  }
  return latest;
}

const latestMcpRowsByRows = memoizeByRows(latestMcpRowsPerTool);

function toNotice(row: ToolCallRow): McpUnavailableNotice | null {
  const display = row.display;
  if (display?.kind !== "mcp_tool" || !display.unavailable) return null;
  return {
    code: display.unavailable.code,
    rowId: row.rowId,
    serverName: display.serverName,
    toolName: display.toolName,
  };
}

/**
 * Get the latest official MCP tool call with an unavailable flag in the window; the result is the same as scanning the whole window in reverse order using history ++ tail.
 *
 * Choose "latest" instead of "first": In the same session, you may hit the quota first, and then change the connection and hit the rights again. It reminds you to follow the latest facts.
 * The latest success facts for the same tool overwrite old failures, so each tool only looks at its latest one.
 * Note that rows is a window view. After scrolling far, the old logo will leave the window and the prompt will disappear - the call that just occurred must be within the window.
 * This is an acceptable trade-off.
 *
 * Bug root cause: When there is no unavailable flag, the original implementation needs to scan the entire window in reverse order and execute it with each streaming frame, and the cost increases linearly with history.
 * Now each of the two paragraphs takes the "latest one of each tool" (the historical paragraph is cached by reference): the lines in the last paragraph are newer than the historical paragraph, so look at the last paragraph first,
 * Looking at the tools that have not appeared in the last section of the history section, the order is consistent with the reverse order scanning of the entire window.
 */
export function resolveMcpUnavailableNoticeInPartition(
  partition: ConversationRowsPartition | null,
): McpUnavailableNotice | null {
  if (!partition) return null;
  const history = latestMcpRowsByRows(partition.history);
  const tail = latestMcpRowsByRows(partition.tail);
  for (const row of tail) {
    const notice = toNotice(row);
    if (notice) return notice;
  }
  const tailTools = new Set(
    tail.flatMap((row) => (row.display?.kind === "mcp_tool" ? [toolKeyOf(row.display)] : [])),
  );
  for (const row of history) {
    if (row.display?.kind !== "mcp_tool" || tailTools.has(toolKeyOf(row.display))) continue;
    const notice = toNotice(row);
    if (notice) return notice;
  }
  return null;
}
