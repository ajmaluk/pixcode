import { resolvePluginIconSource } from "@/lib/pluginIconSource.js";
import type { PixCodePluginReferenceCatalogEntry } from "@pixcode/shared";
import type { ConversationRowsPartition } from "@pixcode/shared/pixcode-protocol-v4";
import { memoizeByRows, type ConversationStoreStatus } from "@/v4/conversationProjectionStore.js";

export function isSessionPluginCatalogReady(
  projectionStatus: ConversationStoreStatus,
  sessionId: string | null,
  snapshotSessionId: string | null | undefined,
): boolean {
  return Boolean(projectionStatus === "live" && sessionId && snapshotSessionId === sessionId);
}

export function hasPluginReferenceRows(
  rows: readonly {
    kind: string;
    text?: string;
    display?: { ui?: { pluginId?: string }; kind?: string };
  }[],
): boolean {
  return rows.some(
    (row) =>
      (row.kind === "userInput" && row.text?.includes("(plugin://")) ||
      (row.kind === "toolCall" && Boolean(row.display?.ui?.pluginId)),
  );
}

const pluginReferenceRowsByRows = memoizeByRows(hasPluginReferenceRows);

/**
 * Same result as hasPluginReferenceRows(history ++ tail).
 * Bug root cause: SessionPane scans the entire history line by line each time it is rendered (each frame during streaming); only the tail wheel is cleared after the history segment is determined to be cached by reference.
 */
export function hasPluginReferenceRowsInPartition(partition: ConversationRowsPartition): boolean {
  return pluginReferenceRowsByRows(partition.history) || pluginReferenceRowsByRows(partition.tail);
}

/**
 * A display-only projection of the Plugin chip has been sent.
 *
 * Historical messages can only be reconstructed and displayed from canonical stable ID; if workspace is misused
 * authority will cause the existing Session to display data that does not belong to its own identity boundary after the Plugin is started and stopped.
 * Therefore, only clear Session authority can create an icon map, and all other situations will fail closed.
 */
export function buildSessionPluginIconMap(
  authority: "session" | "workspace" | null,
  entries: readonly PixCodePluginReferenceCatalogEntry[],
): ReadonlyMap<string, string> {
  if (authority !== "session") {
    return new Map();
  }

  const iconById = new Map<string, string>();
  for (const entry of entries) {
    const icon = resolvePluginIconSource(entry.pluginId, entry.icon);
    if (icon) {
      iconById.set(entry.pluginId, icon);
    }
  }
  return iconById;
}
