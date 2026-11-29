import {
  compareSemverVersions,
  type DataSyncBlockedReason,
  type DataSyncImportMode,
  type DataSyncItemDependencies,
  type DataSyncListItem,
  type DataSyncModelOverrideSummary,
  type DeviceSyncResult,
} from "@pixcode/shared";

/**
 * Data synchronization comparison (docs/remote/data-sync.md "Row status and default selection"). Pure function, does not do IO.
 * In push mode: source = local machine, target = remote end.
 */

export type DataSyncRowStatus = "push" | "update" | "difference" | "synced" | "blocked";

export type DataSyncRowNote =
  | { kind: "metadata" }
  | { kind: "version"; from: string; to: string }
  | { kind: "sourceOlder" }
  | { kind: "contentDiffers" }
  | { kind: "blocked"; reason: DataSyncBlockedReason };

export interface DataSyncRow {
  key: string;
  name: string;
  description?: string;
  status: DataSyncRowStatus;
  note: DataSyncRowNote;
  selectable: boolean;
  defaultSelected: boolean;
  importMode?: DataSyncImportMode;
  expectedTargetHash?: string;
  /** The number of bytes at the source, used for exporting in batches. */
  totalBytes: number;
  /** Subagent classification: MCP/skill referenced by source item, used for inline dependency hints. */
  dependencies?: DataSyncItemDependencies;
  /** Skill classification: The source directory contains the latest skill of this item, which is used for pushing in the same batch. */
  parentKey?: string;
  /** Sub-agent classification: model coverage row of built-in agents. The target is only given in the "difference" line and is used to display the current model on the remote end. */
  builtInModelOverride?: {
    source: DataSyncModelOverrideSummary;
    target?: DataSyncModelOverrideSummary;
  };
}

export interface DataSyncHashRequests {
  sourceKeys: string[];
  targetKeys: string[];
}

const STATUS_ORDER: Record<DataSyncRowStatus, number> = {
  push: 0,
  update: 1,
  difference: 2,
  synced: 3,
  blocked: 4,
};

function signatureKey(item: DataSyncListItem): string {
  return item.signature ? `${item.signature.fileCount}:${item.signature.totalBytes}` : "";
}

/** Compare when both ends have version numbers; return null to indicate that the version cannot determine the result (missing, identical, or cannot be parsed). */
function compareVersions(source: DataSyncListItem, target: DataSyncListItem): number | null {
  if (!source.version || !target.version) return null;
  const result = compareSemverVersions(source.version, target.version);
  return result === null || result === 0 ? null : result;
}

function isComparable(source: DataSyncListItem, target: DataSyncListItem | undefined): boolean {
  return Boolean(target) && !source.exportBlockedReason && !target!.overwriteBlockedReason;
}

/**
 * Hash requests (Performance Measures 1–3): Only for items that are present on both sides and can be synchronized.
 * - Target side: Compute all, as expectedTargetHash when overridden (optimistic concurrency baseline).
 * - Source side: only calculated when the signatures are the same and the version cannot determine the result, used to determine "synchronized/different content".
 * List entries with contentHash are no longer requested; no hash is requested when the entire class on the target side cannot be imported.
 */
export function selectDataSyncHashRequests(
  sourceItems: readonly DataSyncListItem[],
  targetItems: readonly DataSyncListItem[],
  targetBlockedReason?: DataSyncBlockedReason,
): DataSyncHashRequests {
  if (targetBlockedReason) return { sourceKeys: [], targetKeys: [] };
  const targetByKey = new Map(targetItems.map((item) => [item.key, item]));
  const sourceKeys: string[] = [];
  const targetKeys: string[] = [];
  for (const source of sourceItems) {
    const target = targetByKey.get(source.key);
    // Entries that are only compared by version (marketplace plugin) do not have hashes calculated.
    if (!target || source.versionOnly || !isComparable(source, target)) continue;
    if (!target.contentHash) targetKeys.push(source.key);
    if (
      !source.contentHash &&
      compareVersions(source, target) === null &&
      signatureKey(source) === signatureKey(target)
    ) {
      sourceKeys.push(source.key);
    }
  }
  return { sourceKeys, targetKeys };
}

function compareRow(
  source: DataSyncListItem,
  target: DataSyncListItem | undefined,
  sourceHashes: Readonly<Record<string, string>>,
  targetHashes: Readonly<Record<string, string>>,
  targetBlockedReason: DataSyncBlockedReason | undefined,
): Omit<
  DataSyncRow,
  | "key"
  | "name"
  | "description"
  | "totalBytes"
  | "dependencies"
  | "parentKey"
  | "builtInModelOverride"
> {
  const blockedReason =
    targetBlockedReason ?? source.exportBlockedReason ?? target?.overwriteBlockedReason;
  if (blockedReason) {
    return {
      status: "blocked",
      note: { kind: "blocked", reason: blockedReason },
      selectable: false,
      defaultSelected: false,
    };
  }
  if (!target) {
    return {
      status: "push",
      note: { kind: "metadata" },
      selectable: true,
      defaultSelected: true,
      importMode: "createOnly",
    };
  }
  if (source.versionOnly) return compareVersionOnlyRow(source, target);
  const expectedTargetHash = target.contentHash ?? targetHashes[source.key];
  const overwrite = {
    importMode: "overwrite" as const,
    ...(expectedTargetHash ? { expectedTargetHash } : {}),
  };
  const versionResult = compareVersions(source, target);
  if (versionResult !== null) {
    return versionResult > 0
      ? {
          status: "update",
          note: { kind: "version", from: target.version!, to: source.version! },
          selectable: true,
          defaultSelected: true,
          ...overwrite,
        }
      : {
          status: "difference",
          note: { kind: "sourceOlder" },
          selectable: true,
          defaultSelected: false,
          ...overwrite,
        };
  }
  const sourceHash = source.contentHash ?? sourceHashes[source.key];
  const sameContent =
    signatureKey(source) === signatureKey(target) &&
    Boolean(sourceHash) &&
    sourceHash === expectedTargetHash;
  return sameContent
    ? { status: "synced", note: { kind: "metadata" }, selectable: false, defaultSelected: false }
    : {
        status: "difference",
        note: { kind: "contentDiffers" },
        selectable: true,
        defaultSelected: false,
        ...overwrite,
      };
}

/**
 * Compare only by version (marketplace plug-in): If the version is the same, it has been synchronized; when the remote end is newer, the difference is displayed but cannot be checked (the version cannot be specified or downgraded);
 * In other cases, it can only be updated when the latest version of the target source is exactly equal to the source version, otherwise it cannot be synchronized.
 */
function compareVersionOnlyRow(
  source: DataSyncListItem,
  target: DataSyncListItem,
): Omit<DataSyncRow, "key" | "name" | "description" | "totalBytes"> {
  if (source.version === target.version) {
    return {
      status: "synced",
      note: { kind: "metadata" },
      selectable: false,
      defaultSelected: false,
    };
  }
  const versionResult = compareVersions(source, target);
  if (versionResult !== null && versionResult < 0) {
    return {
      status: "difference",
      note: { kind: "sourceOlder" },
      selectable: false,
      defaultSelected: false,
    };
  }
  if (!source.version || target.latestVersion !== source.version) {
    return {
      status: "blocked",
      note: { kind: "blocked", reason: "remote-latest-mismatch" },
      selectable: false,
      defaultSelected: false,
    };
  }
  return {
    status: "update",
    note: target.version
      ? { kind: "version", from: target.version, to: source.version }
      : { kind: "metadata" },
    selectable: true,
    defaultSelected: true,
    importMode: "overwrite",
  };
}

/**
 * Rows that generate local entries; remote-unique entries are not displayed and never deleted. Sort: Push → Update → Difference → Synced → Unable to sync.
 * `targetBlockedReason`: The entire class on the target side cannot be imported (for example, the remote MCP uses ~/.agents compatible configuration), and all lines are unselectable.
 */
export function compareDataSyncItems(params: {
  sourceItems: readonly DataSyncListItem[];
  targetItems: readonly DataSyncListItem[];
  sourceHashes: Readonly<Record<string, string>>;
  targetHashes: Readonly<Record<string, string>>;
  targetBlockedReason?: DataSyncBlockedReason;
}): DataSyncRow[] {
  const targetByKey = new Map(params.targetItems.map((item) => [item.key, item]));
  return params.sourceItems
    .map((source) => {
      const target = targetByKey.get(source.key);
      const row = compareRow(
        source,
        target,
        params.sourceHashes,
        params.targetHashes,
        params.targetBlockedReason,
      );
      const targetOverride = row.status === "difference" ? target?.builtInModelOverride : undefined;
      return {
        key: source.key,
        name: source.name,
        ...(source.description ? { description: source.description } : {}),
        totalBytes: source.signature?.totalBytes ?? 0,
        ...(source.dependencies ? { dependencies: source.dependencies } : {}),
        ...(source.parentKey ? { parentKey: source.parentKey } : {}),
        ...(source.builtInModelOverride
          ? {
              builtInModelOverride: {
                source: source.builtInModelOverride,
                ...(targetOverride ? { target: targetOverride } : {}),
              },
            }
          : {}),
        ...row,
      };
    })
    .sort(
      (left, right) =>
        STATUS_ORDER[left.status] - STATUS_ORDER[right.status] ||
        left.name.localeCompare(right.name),
    );
}

export interface DataSyncMissingDependencies {
  mcpServers: string[];
  skills: string[];
}

/** The alignment keys of MCP and skill classification are all names trim + lowercase. */
function toDependencyKey(name: string): string {
  return name.trim().toLowerCase();
}

/** Depends on the entry keys at both ends of the classification (including unique items at each end). */
export interface DataSyncDependencyKeys {
  source: ReadonlySet<string>;
  target: ReadonlySet<string>;
}

/**
 * Dependency tip: The referenced MCP/skill is considered missing if the referenced MCP/skill exists in the local corresponding list and is not in the target list.
 * The lists at both ends are taken from the loading results of the corresponding categories in the same pop-up window, without additional requests; when a certain category is not ready (loading or failed), undefined is passed.
 * No judgment is made about this category. It is only used for in-row prompts and does not affect the row status and check. Returns undefined if there are no missing items.
 */
export function findMissingDataSyncDependencies(
  dependencies: DataSyncItemDependencies | undefined,
  categoryKeys: {
    mcp: DataSyncDependencyKeys | undefined;
    skills: DataSyncDependencyKeys | undefined;
  },
): DataSyncMissingDependencies | undefined {
  if (!dependencies) return undefined;
  // Fix: Originally only looking at the target list, the built-in skills and skills/MCP provided by the plug-in were not in the user list and were falsely reported as being missing from the remote end.
  // Instead, it only prompts for dependencies that are in the local list (the user can push them in this pop-up window) but are not available on the remote end.
  const missing = (
    names: readonly string[] | undefined,
    keys: DataSyncDependencyKeys | undefined,
  ) =>
    keys
      ? (names ?? []).filter((name) => {
          const key = toDependencyKey(name);
          return keys.source.has(key) && !keys.target.has(key);
        })
      : [];
  const result = {
    mcpServers: missing(dependencies.mcpServers, categoryKeys.mcp),
    skills: missing(dependencies.skills, categoryKeys.skills),
  };
  return result.mcpServers.length > 0 || result.skills.length > 0 ? result : undefined;
}

export type DataSyncCheckState = boolean | "indeterminate";

/** Three states of classification: all checkable items are selected/some/unselected. */
export function resolveDataSyncCheckState(
  rows: readonly DataSyncRow[],
  selected: ReadonlySet<string>,
): DataSyncCheckState {
  const selectable = rows.filter((row) => row.selectable);
  const count = selectable.filter((row) => selected.has(row.key)).length;
  if (count === 0) return false;
  return count === selectable.length ? true : "indeterminate";
}

/**
 * Group by "top selected parent": go up the parentKey chain (the unselected middle item on the chain also goes through),
 * Take the top option in the chain as the group header. The group is sorted hierarchically, with superiors first; the bytes of the group are taken from the bytes of the group header (the parent directory already contains subdirectories).
 */
function groupRowsByTopSelectedAncestor(
  rows: readonly DataSyncRow[],
  allRows: readonly DataSyncRow[],
): Array<{ rows: DataSyncRow[]; totalBytes: number }> {
  const parentByKey = new Map(allRows.map((row) => [row.key, row.parentKey]));
  const selectedByKey = new Map(rows.map((row) => [row.key, row]));
  const groups = new Map<string, { head: DataSyncRow; members: Array<[DataSyncRow, number]> }>();
  for (const row of rows) {
    let head = row;
    let depth = 0;
    let depthToHead = 0;
    const visited = new Set([row.key]);
    for (
      let cursor = parentByKey.get(row.key);
      cursor && !visited.has(cursor);
      cursor = parentByKey.get(cursor)
    ) {
      visited.add(cursor);
      depth += 1;
      const ancestor = selectedByKey.get(cursor);
      if (ancestor) {
        head = ancestor;
        depthToHead = depth;
      }
    }
    let group = groups.get(head.key);
    if (!group) {
      group = { head, members: [] };
      groups.set(head.key, group);
    }
    group.members.push([row, depthToHead]);
  }
  return [...groups.values()].map(({ head, members }) => ({
    rows: members.sort((left, right) => left[1] - right[1]).map(([member]) => member),
    totalBytes: head.totalBytes,
  }));
}

/**
 * It is divided into batches according to the number of source bytes, and a single batch does not exceed the upper limit; the upper limit of a single item is marked as unsynchronizable by the server, and will not be split here.
 *
 * Repair (F2): It used to be batched line by line. When the parent and child skills are selected at the same time, they may be divided into different batches (the parent directory bytes contain subdirectories, which is easy to cross batches).
 * The sub-skill imported first creates a parent directory on the remote end, and the parent skill subsequently fails to write to a non-empty directory. Subskills now follow the top selected superior
 * Put them into the same batch, with superiors first (the server lets the sub-skills be written along with the parent directory in the same import). `allRows` is used to pass through unselected intermediate ancestors.
 */
export function chunkDataSyncRows(
  rows: readonly DataSyncRow[],
  maxBatchBytes: number | undefined,
  allRows: readonly DataSyncRow[] = rows,
): DataSyncRow[][] {
  const groups = groupRowsByTopSelectedAncestor(rows, allRows);
  if (!maxBatchBytes) return rows.length > 0 ? [groups.flatMap((group) => group.rows)] : [];
  const batches: DataSyncRow[][] = [];
  let current: DataSyncRow[] = [];
  let currentBytes = 0;
  for (const group of groups) {
    if (current.length > 0 && currentBytes + group.totalBytes > maxBatchBytes) {
      batches.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(...group.rows);
    currentBytes += group.totalBytes;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

/** Summarize the results of a push (single category or push all) and write the device synchronization status. */
export function aggregateDeviceSyncResult(
  outcomes: ReadonlyArray<{ succeeded: number; failed: number }>,
): DeviceSyncResult {
  const succeeded = outcomes.reduce((total, outcome) => total + outcome.succeeded, 0);
  const failed = outcomes.reduce((total, outcome) => total + outcome.failed, 0);
  if (failed === 0) return "success";
  return succeeded === 0 ? "failed" : "partial";
}
