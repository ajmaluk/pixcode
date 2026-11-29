import { isSessionToolName } from "@/ToolCallBlocks/session/contract.js";
import type { IntlInstance } from "@/i18n/IntlProvider.js";
import * as workflowToolNames from "@/lib/workflowToolNames.js";
import { isPixCodeCuaToolName } from "@/lib/cuaPermissionAction.js";
import { joinFilePath } from "@/lib/path.js";
import { readRawToolCallFileSummaries } from "@/ToolCallBlocks/fileSummaries.js";
import { resolveToolCallIdentity } from "@/lib/toolIdentity.js";
import type {
  ConversationRow,
  SubagentRow,
  ToolCallRow,
} from "@pixcode/shared/pixcode-protocol-v4";
import { isShellToolCallAwaitingCommand } from "@/lib/exploreToolCall.js";
import {
  isConversationReasoningRowVisible,
  type ConversationReasoningVisibility,
} from "@/v4/conversationRowContext.js";
import type { AssistantWorkRow } from "@/v4/conversationTurnRenderUnits.js";
import { toolCallRowToLegacyNode } from "@/v4/toolCallRowAdapter.js";

export type ConversationAssistantWorkRenderItem =
  | { kind: "row"; key: string; row: AssistantWorkRow }
  | { kind: "agentToolCall"; key: string; row: ToolCallRow; subagentRow: SubagentRow };

const SUBAGENT_TOOL_NAMES = new Set(["Agent", "Task", "subagent"]);
const isToolCallRow = (row: AssistantWorkRow): row is ToolCallRow => row.kind === "toolCall";
const isAgentToolCallRow = (row: AssistantWorkRow): row is ToolCallRow =>
  isToolCallRow(row) && SUBAGENT_TOOL_NAMES.has(row.toolName);

function shouldDeferUnclassifiedShellToolCall(row: AssistantWorkRow): boolean {
  if (!isToolCallRow(row) || (row.status !== "inputStreaming" && row.status !== "running")) {
    return false;
  }
  const legacyNode = toolCallRowToLegacyNode(row);
  return isShellToolCallAwaitingCommand({
    kind: legacyNode.toolCall.kind,
    input: legacyNode.toolCall.input,
  });
}

/**
 * Agent tool rows ↔ subagent rows must be paired exactly by parentToolCallId.
 *
 * The tool call lines of concurrent Agent tools in the same round appear in the order of model output, but SubagentSpawned
 * Events arrive in asynchronous dispatch order; the old FIFO would concatenate one Agent's header with another's childSessionId.
 * Only the unambiguous compatibility of "the only remaining pair with the same turn" is retained for historical data that lacks new fields.
 */
function pairSubagentRows(rows: readonly AssistantWorkRow[]): {
  subagentByAgentToolRowId: Map<number, SubagentRow>;
  claimedSubagentRowIds: Set<number>;
} {
  const subagentByAgentToolRowId = new Map<number, SubagentRow>();
  const claimedSubagentRowIds = new Set<number>();
  const agentToolByTurnAndCallId = new Map<string, ToolCallRow>();
  const agentToolRows: ToolCallRow[] = [];
  const subagentRows: SubagentRow[] = [];
  const legacySubagentRows: SubagentRow[] = [];

  for (const row of rows) {
    if (isAgentToolCallRow(row)) {
      agentToolRows.push(row);
      agentToolByTurnAndCallId.set(`${row.turnId}\0${row.toolCallId}`, row);
    } else if (row.kind === "subagent") {
      subagentRows.push(row);
    }
  }
  for (const row of subagentRows) {
    if (!row.parentToolCallId) {
      legacySubagentRows.push(row);
      continue;
    }
    const host = agentToolByTurnAndCallId.get(`${row.turnId}\0${row.parentToolCallId}`);
    if (host && host.turnId === row.turnId && !subagentByAgentToolRowId.has(host.rowId)) {
      subagentByAgentToolRowId.set(host.rowId, row);
      claimedSubagentRowIds.add(row.rowId);
    }
  }

  const remainingAgentToolsByTurn = new Map<string, ToolCallRow[]>();
  for (const row of agentToolRows) {
    if (subagentByAgentToolRowId.has(row.rowId)) continue;
    const turnRows = remainingAgentToolsByTurn.get(row.turnId);
    if (turnRows) {
      turnRows.push(row);
    } else {
      remainingAgentToolsByTurn.set(row.turnId, [row]);
    }
  }
  const legacySubagentsByTurn = new Map<string, SubagentRow[]>();
  for (const row of legacySubagentRows) {
    const turnRows = legacySubagentsByTurn.get(row.turnId);
    if (turnRows) {
      turnRows.push(row);
    } else {
      legacySubagentsByTurn.set(row.turnId, [row]);
    }
  }
  for (const [turnId, subagentRows] of legacySubagentsByTurn) {
    const toolRows = remainingAgentToolsByTurn.get(turnId);
    if (toolRows?.length !== 1 || subagentRows.length !== 1) continue;
    const host = toolRows[0];
    const subagent = subagentRows[0];
    if (!host || !subagent) continue;
    subagentByAgentToolRowId.set(host.rowId, subagent);
    claimedSubagentRowIds.add(subagent.rowId);
  }

  return { subagentByAgentToolRowId, claimedSubagentRowIds };
}

export function buildAssistantWorkRenderItems(
  rows: readonly AssistantWorkRow[],
  reasoningVisibility: ConversationReasoningVisibility & { messageStreamShowTodos?: boolean },
): ConversationAssistantWorkRenderItem[] {
  const visibleRows = rows.filter(
    (row) =>
      (row.kind !== "reasoning" ||
        ((row.state !== "streaming" || row.text.length > 0) &&
          isConversationReasoningRowVisible(row.rowId, reasoningVisibility))) &&
      (row.kind !== "toolCall" ||
        reasoningVisibility.messageStreamShowTodos === true ||
        resolveToolCallIdentity(toolCallRowToLegacyNode(row).toolCall).family !== "todo") &&
      !shouldDeferUnclassifiedShellToolCall(row),
  );
  const { subagentByAgentToolRowId, claimedSubagentRowIds } = pairSubagentRows(visibleRows);
  const items: ConversationAssistantWorkRenderItem[] = [];
  for (const row of visibleRows) {
    if (row.kind === "subagent" && claimedSubagentRowIds.has(row.rowId)) continue;
    const subagentRow = isToolCallRow(row) ? subagentByAgentToolRowId.get(row.rowId) : undefined;
    if (isToolCallRow(row) && subagentRow) {
      items.push({ kind: "agentToolCall", key: `agent:${row.rowId}`, row, subagentRow });
    } else {
      items.push({ kind: "row", key: `row:${row.rowId}`, row });
    }
  }
  return items;
}

type AssistantSummaryToolCategory = "explore" | "run" | "change" | "session" | null;
// Groups, statistics, and icons were iteratively adapted and categorized across all historical tools during streaming tail-line updates.
// Tool rows are immutable, and derived results are reused by object; new row objects are recalculated, and old rows are not retained by the cache after they are released.
const summaryCategoryByRow = new WeakMap<ToolCallRow, AssistantSummaryToolCategory>();

export function getAssistantSummaryToolCategory(
  row: AssistantWorkRow,
): AssistantSummaryToolCategory {
  if (row.kind !== "toolCall" || row.status === "pendingApproval") return null;
  const cached = summaryCategoryByRow.get(row);
  if (cached !== undefined) return cached;
  const category = resolveAssistantSummaryToolCategory(row);
  summaryCategoryByRow.set(row, category);
  return category;
}

function resolveAssistantSummaryToolCategory(row: ToolCallRow): AssistantSummaryToolCategory {
  const tool = toolCallRowToLegacyNode(row).toolCall;
  // Reuse the name determination of the dedicated renderer to prevent the snake_case workflow from being swallowed up by the general list/search classification.
  if (Object.values(workflowToolNames).some((matches) => matches(tool))) return null;
  // The session tool retains independent categories to maintain the priority of representative icons, and the number of executions is combined according to the number of calls when making statistics.
  if (isSessionToolName(tool.toolName ?? tool.kind)) return "session";
  const family = resolveToolCallIdentity(tool).family;
  if (["file-read", "search", "web-fetch", "explore"].includes(family)) return "explore";
  if (
    family === "shell" ||
    family === "node-repl" ||
    [tool.toolName, tool.kind].some(isPixCodeCuaToolName)
  )
    return "run";
  if (family === "file-write") return "change";
  return null;
}

/** Text, Workflow, Subagent and unclassified tools are boundaries; real tool relationships are not re-spliced. */
export function groupConsecutiveAssistantSummaries(
  items: readonly ConversationAssistantWorkRenderItem[],
) {
  const groups: { key: string; items: ConversationAssistantWorkRenderItem[] }[] = [];
  let current: (typeof groups)[number] | undefined;
  for (const item of items) {
    const summary =
      item.kind !== "agentToolCall" &&
      (item.row.kind === "reasoning" || getAssistantSummaryToolCategory(item.row) !== null);
    if (!summary) {
      groups.push({ key: item.key, items: [item] });
      current = undefined;
      continue;
    }
    if (!current) {
      current = { key: item.key, items: [] };
      groups.push(current);
    }
    current.items.push(item);
  }
  return groups;
}

// Tool lines are immutable; in the past only the path was cached, the file list still rebuilt the diff on every render. The full summary cache is shared between both places.
const fileSummariesByRow = new WeakMap<
  ToolCallRow,
  ReturnType<typeof readRawToolCallFileSummaries>
>();
function fileSummaries(row: ToolCallRow) {
  const cached = fileSummariesByRow.get(row);
  if (cached) return cached;
  const tool = toolCallRowToLegacyNode(row).toolCall;
  const summaries = readRawToolCallFileSummaries(tool.raw, tool);
  fileSummariesByRow.set(row, summaries);
  return summaries;
}
function changedPaths(row: ToolCallRow): readonly string[] {
  // filePath is a directory presentation field; the count uses the original full path containing the file name.
  return fileSummaries(row)
    .map((file) => file.path)
    .filter(Boolean);
}

// Path aliases were treated as distinct files; counts and lists must share the lexical deduplication key, independent of the host file system.
function summaryFilePath(path: string, workspacePath?: string): string {
  const joined = (workspacePath ? joinFilePath(workspacePath, path) : path).replace(/\\/g, "/");
  const root = joined.startsWith("//")
    ? (joined.match(/^\/\/[^/]+\/[^/]+/)?.[0] ?? "//")
    : (joined.match(/^[A-Za-z]:\//)?.[0] ?? (joined.startsWith("/") ? "/" : ""));
  const parts: string[] = [];
  for (const part of joined.slice(root.length).split("/")) {
    if (!part || part === ".") continue;
    if (part === ".." && parts.length && parts.at(-1) !== "..") parts.pop();
    else if (part !== ".." || !root) parts.push(part);
  }
  return root + (root && !root.endsWith("/") && parts.length ? "/" : "") + parts.join("/");
}

export function formatAssistantSummaryStatistics(
  items: readonly ConversationAssistantWorkRenderItem[],
  intl: IntlInstance,
  workspacePath?: string,
  completed = false,
): string {
  let explore = 0,
    run = 0,
    unresolved = 0;
  const files = new Set<string>();
  for (const item of items) {
    const category =
      item.kind === "agentToolCall" ? null : getAssistantSummaryToolCategory(item.row);
    if (category === "explore") explore++;
    // When the statistical tool is called, the number of returned targets is not counted; multiple operations in the same session are also counted separately.
    if (category === "run" || category === "session") run++;
    if (category === "change" && item.row.kind === "toolCall") {
      const paths = changedPaths(item.row);
      if (!paths.length) unresolved++;
      for (const path of paths) files.add(summaryFilePath(path, workspacePath));
    }
  }
  const parts = (
    [
      ["explore", explore],
      ["run", run],
      ["change", files.size],
      ["unresolved", unresolved],
    ] as const
  )
    .filter(([, count]) => count > 0)
    .map(([category, count]) =>
      // Project intl only replaces placeholders and does not parse ICU; reuses one/other keys to avoid displaying the original template text to the user.
      intl.formatMessage(
        {
          id: `chat.summaryGroup.${category}.${completed ? "completed." : ""}${count === 1 ? "one" : "other"}`,
        },
        { count },
      ),
    );
  return (
    parts.join(intl.formatMessage({ id: "chat.summaryGroup.separator" })) ||
    intl.formatMessage({ id: "chat.summaryGroup.reasoning" })
  );
}

/** The visible tail items of the entire round determine the groups that can be appended; the display of history/text cannot be split into independent life cycles. */
export function getAssistantSummaryTailRowId(
  rows: readonly ConversationRow[],
  visibility: ConversationReasoningVisibility & { messageStreamShowTodos?: boolean },
): number | undefined {
  if (rows.at(-1)?.kind === "userInput") return undefined;
  const workRows = rows.filter(
    (row): row is AssistantWorkRow => row.kind !== "turnHeader" && row.kind !== "userInput",
  );
  return buildAssistantWorkRenderItems(workRows, visibility).at(-1)?.row.rowId;
}

/** Activity summary and structure closure are derived separately, and the temporary lack of activity items cannot be misjudged as closure. */
export function getActiveAssistantSummaryItem(
  items: readonly ConversationAssistantWorkRenderItem[],
) {
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index]!;
    const row = item.row;
    if (
      row.kind === "reasoning"
        ? row.state === "streaming"
        : row.kind === "toolCall" && (row.status === "inputStreaming" || row.status === "running")
    )
      return item;
  }
  return undefined;
}

/** Select representative icons for statistics only, without changing tool order or activity summary icons. */
export function getAssistantSummaryIconItem(items: readonly ConversationAssistantWorkRenderItem[]) {
  let selected: ConversationAssistantWorkRenderItem | undefined;
  let selectedPriority = Infinity;
  for (const item of items) {
    const category = getAssistantSummaryToolCategory(item.row);
    if (!category || item.row.kind !== "toolCall") continue;
    const tool = toolCallRowToLegacyNode(item.row).toolCall;
    const priority = [tool.toolName, tool.kind].some(isPixCodeCuaToolName)
      ? 0
      : resolveToolCallIdentity(tool).family === "node-repl"
        ? 1
        : category === "change"
          ? 2
          : category === "run"
            ? 3
            : 4;
    if (priority < selectedPriority) {
      selected = item;
      selectedPriority = priority;
    }
  }
  return selected;
}

/** Only the count of Change can display files; Thinking does not count, and the hybrid tool retains the original statistics. */
export function getAssistantSummaryChangeFiles(
  items: readonly ConversationAssistantWorkRenderItem[],
  workspacePath?: string,
) {
  const files = new Map<string, ReturnType<typeof readRawToolCallFileSummaries>[number]>();
  let unresolved = 0;
  for (const item of items) {
    const category = getAssistantSummaryToolCategory(item.row);
    if (category && category !== "change") return undefined;
    if (category !== "change" || item.row.kind !== "toolCall") continue;
    const summaries = fileSummaries(item.row);
    if (!summaries.length) unresolved++;
    for (const file of summaries) {
      const path = summaryFilePath(file.path, workspacePath);
      if (!files.has(path)) files.set(path, { ...file, path });
    }
  }
  return files.size ? { files: [...files.values()], unresolved } : undefined;
}
