import type {
  ConversationRow,
  ConversationRowsPartition,
  ToolCallRow,
} from "@pixcode/shared/pixcode-protocol-v4";
import { resolvePluginUiLogicalScope } from "./pluginUiLogicalScope.js";

/**: Plug-in cards in recent rounds are expanded by default, and earlier ones are folded into the folded area by default. */
export const PLUGIN_UI_AUTO_EXPAND_TURNS = 3;

/** A logical UI: only the explicit surface or widgetSessionId with the same permission scope are shared, and the rest of the calls are independent. */
export interface PluginUiLogicalInstance {
  key: string;
  /** Currently displayed calls: the latest successful one (non-isError); the latest unsuccessful one. */
  activeToolCallId: string;
  /** Successful calls replaced by newer success results; they do not build a sandbox, just keep normal tool records. */
  supersededToolCallIds: string[];
}

/** The display decision of a single plug-in tool line; the rendering layer decides whether to enter the folding area and whether to build a sandbox based on this. */
export interface PluginUiRowDisposition {
  key: string;
  superseded: boolean;
  /** The round is within the last PLUGIN_UI_AUTO_EXPAND_TURNS rounds. */
  autoExpand: boolean;
  /** Tool-level `openai/widgetShowCodexWidgetInline` (display.ui.showInline). */
  forcedInline: boolean;
}

export interface PluginUiInstanceDerivation {
  instances: PluginUiLogicalInstance[];
  byToolCallId: Readonly<Record<string, PluginUiRowDisposition>>;
}

export const EMPTY_PLUGIN_UI_INSTANCE_DERIVATION: PluginUiInstanceDerivation = {
  instances: [],
  byToolCallId: {},
};

function isPluginUiToolRow(row: ConversationRow): row is ToolCallRow {
  return (
    row.kind === "toolCall" && row.display?.kind === "mcp_tool" && row.display.ui !== undefined
  );
}

function isSuccessfulUiRow(row: ToolCallRow): boolean {
  return (
    row.status === "success" &&
    !(row.display?.kind === "mcp_tool" && row.display.ui?.isError === true)
  );
}

/**
 * Pure functions: deduce logical UI instances from projected rows with a presentation verdict (V-a) for each row.
 * The key binds sources, servers, resources, permissions and logical views at the same time; the latest successful result in the same key replaces the earlier successful result.
 * Lines running / failed / isError neither replace others nor are replaced (each shows its own status).
 * autoExpand takes the latest N rounds in the round order of all rows (a round without plug-in cards is also counted as one round).
 */
export function deriveLogicalUiInstances(
  rows: readonly ConversationRow[],
  options: { autoExpandTurns?: number } = {},
): PluginUiInstanceDerivation {
  // Domain does not use Map/Set (module boundary constraints), all uses arrays and ordinary objects.
  const turnOrder: string[] = [];
  // Streaming append will repeatedly derive the entire window; array includes duplication checking will become square-level overhead with the number of historical rounds.
  const seenTurns: Record<string, true | undefined> = Object.create(null);
  for (const row of rows) {
    if (!seenTurns[row.turnId]) {
      seenTurns[row.turnId] = true;
      turnOrder.push(row.turnId);
    }
  }
  const recentTurns = Object.fromEntries(
    turnOrder
      .slice(-(options.autoExpandTurns ?? PLUGIN_UI_AUTO_EXPAND_TURNS))
      .map((id) => [id, true]),
  );
  const groupKeys: string[] = [];
  const groups: Record<string, ToolCallRow[]> = {};
  for (const row of rows) {
    if (!isPluginUiToolRow(row)) continue;
    const display = row.display;
    if (display?.kind !== "mcp_tool" || !display.ui) continue;
    const logical = resolvePluginUiLogicalScope(display.ui, {
      kind: "toolCall",
      toolCallId: row.toolCallId,
    });
    const key = JSON.stringify([
      display.ui.pluginId,
      display.serverName,
      display.ui.resourceUri,
      logical,
    ]);
    const group = groups[key];
    if (group) group.push(row);
    else {
      groups[key] = [row];
      groupKeys.push(key);
    }
  }
  const instances: PluginUiLogicalInstance[] = [];
  const byToolCallId: Record<string, PluginUiRowDisposition> = {};
  for (const key of groupKeys) {
    const group = groups[key]!;
    const successes = group.filter(isSuccessfulUiRow);
    const active = successes.at(-1) ?? group.at(-1)!;
    const superseded = successes.filter((row) => row !== active).map((row) => row.toolCallId);
    const supersededById = Object.fromEntries(superseded.map((id) => [id, true]));
    instances.push({ key, activeToolCallId: active.toolCallId, supersededToolCallIds: superseded });
    for (const row of group) {
      byToolCallId[row.toolCallId] = {
        key,
        superseded: Object.hasOwn(supersededById, row.toolCallId),
        autoExpand: Object.hasOwn(recentTurns, row.turnId),
        forcedInline: row.display?.kind === "mcp_tool" && row.display.ui?.showInline === true,
      };
    }
  }
  return { instances, byToolCallId };
}

function sameRefs<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

/**
 * deriveLogicalUiInstances Read-only turn order for plugin UI rows and all rows.
 *
 * Root cause of the bug: The timeline re-derives the entire rows every frame, and the cost increases linearly with the history length when streaming output for a long session.
 * The caller passes in the "history + tail wheel" partition corresponding to rows (the two rounds do not intersect, see
 * docs/ui/chat-virtual-scroll.md "Cost derived per frame"): the history segment reference remains unchanged, and the tail wheel's turn sequence and plug-in UI
 * When the row references remain unchanged, the derivation input is exactly the same, and the previous result is directly reused; otherwise, the entire window is re-derivated.
 */
export function createLogicalUiInstancesSelector() {
  let previous: {
    history: readonly ConversationRow[];
    tailTurnIds: string[];
    tailUiRows: ToolCallRow[];
    result: PluginUiInstanceDerivation;
  } | null = null;
  return (
    rows: readonly ConversationRow[],
    partition: ConversationRowsPartition,
  ): PluginUiInstanceDerivation => {
    const tailTurnIds: string[] = [];
    const tailUiRows: ToolCallRow[] = [];
    for (const row of partition.tail) {
      if (!tailTurnIds.includes(row.turnId)) tailTurnIds.push(row.turnId);
      if (isPluginUiToolRow(row)) tailUiRows.push(row);
    }
    if (
      previous?.history === partition.history &&
      sameRefs(previous.tailTurnIds, tailTurnIds) &&
      sameRefs(previous.tailUiRows, tailUiRows)
    ) {
      return previous.result;
    }
    const result = deriveLogicalUiInstances(rows);
    previous = { history: partition.history, tailTurnIds, tailUiRows, result };
    return result;
  };
}
