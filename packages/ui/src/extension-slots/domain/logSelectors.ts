import {
  EXTENSION_LOG_BUFFER_LIMIT,
  type ExtensionLogEntry,
  type ExtensionLogLevel,
} from "@pixcode/shared/extension-host";
import type {
  ExtensionLogLevelFilter,
  ExtensionLogSourceFilter,
} from "@/extension-slots/contract.js";

// Pure functions for log tags (docs/plugins/extension-host.md §16.8): merging, filtering, formatting. No reading from the store, no IO.

const LEVEL_RANK: Record<ExtensionLogLevel, number> = { info: 0, warn: 1, error: 2 };
const MIN_LEVEL_RANK: Record<ExtensionLogLevelFilter, number> = { all: 0, warn: 1, error: 2 };

/** Append deduplicated entries in ascending order by seq, leaving only the most recent limit entries (the same upper limit as Main's buffer). */
export function appendExtensionLogs(
  current: readonly ExtensionLogEntry[],
  incoming: readonly ExtensionLogEntry[],
  limit: number = EXTENSION_LOG_BUFFER_LIMIT,
): ExtensionLogEntry[] {
  const next = current.length === 0 ? [...incoming] : [...current, ...incoming];
  return next.length > limit ? next.slice(next.length - limit) : next;
}

export function filterExtensionLogs(
  entries: readonly ExtensionLogEntry[],
  source: ExtensionLogSourceFilter,
  level: ExtensionLogLevelFilter,
): ExtensionLogEntry[] {
  const minRank = MIN_LEVEL_RANK[level];
  const pluginId = source.startsWith("plugin:") ? source.slice("plugin:".length) : null;
  return entries.filter((entry) => {
    if (LEVEL_RANK[entry.level] < minRank) return false;
    if (source === "host") return entry.pluginId === undefined;
    if (pluginId !== null) return entry.pluginId === pluginId;
    return true;
  });
}

/** Plug-in IDs (source filtering options) that have appeared in the current entry, in dictionary order. */
export function listExtensionLogPlugins(entries: readonly ExtensionLogEntry[]): string[] {
  const ids = new Set<string>();
  for (const entry of entries) if (entry.pluginId) ids.add(entry.pluginId);
  return [...ids].sort();
}

const pad = (value: number, width = 2) => String(value).padStart(width, "0");

/** Local time `HH:MM:SS.mmm`: Uniform width column, does not change with language. */
export function formatExtensionLogTime(ts: number): string {
  const date = new Date(ts);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

/** Text for copying: each line is `time level [source] message`; lines without a plugin id use hostLabel as the source. */
export function formatExtensionLogsForCopy(
  entries: readonly ExtensionLogEntry[],
  hostLabel: string,
): string {
  return entries
    .map(
      (entry) =>
        `${formatExtensionLogTime(entry.ts)} ${entry.level.toUpperCase()} [${entry.pluginId ?? `${hostLabel} gen=${entry.gen}`}] ${entry.message}`,
    )
    .join("\n");
}
