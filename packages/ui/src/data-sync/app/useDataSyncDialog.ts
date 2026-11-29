import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { IServiceAccessor } from "@pixcode/services";
import type {
  DataSyncImportItem,
  DataSyncImportResultItem,
  DataSyncListItem,
  DataSyncWorkspaceMapping,
  DeviceSyncResult,
  SourceServerWorkspaceHistoryEntry,
} from "@pixcode/shared";
import { logger } from "@/logger.js";
import type {
  DataSyncAfterPushContext,
  DataSyncCategoryAdapter,
} from "@/data-sync/app/categories.js";
import type { DataSyncCategoryId } from "@/data-sync/contract.js";
import type { DataSyncPushControl } from "@/data-sync/app/marketplacePluginSync.js";
import {
  aggregateDeviceSyncResult,
  chunkDataSyncRows,
  compareDataSyncItems,
  selectDataSyncHashRequests,
  type DataSyncRow,
} from "@/data-sync/domain/compare.js";

/** Write permission pre-check timeout is consistent with the old synchronization pop-up window. */
export const DATA_SYNC_PREFLIGHT_TIMEOUT_MS = 15_000;

export type DataSyncPushState = "idle" | "pushing" | "done" | "failed";

export interface DataSyncItemError {
  status: "failed" | "conflict";
  message?: string;
}

export interface DataSyncCategoryView {
  id: DataSyncCategoryId;
  phase: "loading" | "ready" | "error";
  error?: string;
  rows: DataSyncRow[];
  localCount: number;
  remoteCount: number;
  /** The most recently loaded entry key of both ends (including unique items for each end) is used for dependency prompts of other categories; it is only valid when phase is ready. */
  sourceKeys: ReadonlySet<string>;
  targetKeys: ReadonlySet<string>;
  selected: ReadonlySet<string>;
  push: DataSyncPushState;
  /** Classify the reasons for overall failure (preflight, RPC, disconnection); `offline` means the device is disconnected during push. */
  pushError?: string;
  itemErrors: Readonly<Record<string, DataSyncItemError>>;
  failedCount: number;
  /** Items currently being "stopped" in the push (remote add / install phase of the marketplace plug-in). */
  stoppable: ReadonlySet<string>;
}

export type DataSyncPushAllState = "idle" | "pushing" | "done";

interface PushOutcome {
  succeeded: number;
  failed: number;
}

/** Push once (single category or push all). It is invalidated when disconnected, and late results are discarded according to the session identity. */
interface PushSession {
  kind: "category" | "all";
  outcomes: PushOutcome[];
  activeCategory?: DataSyncCategoryId;
}

class StalePushError extends Error {}

export const DATA_SYNC_OFFLINE_ERROR = "offline";
export const DATA_SYNC_PREFLIGHT_TIMEOUT_ERROR = "preflight-timeout";

function createInitialView(id: DataSyncCategoryId): DataSyncCategoryView {
  return {
    id,
    phase: "loading",
    rows: [],
    localCount: 0,
    remoteCount: 0,
    sourceKeys: new Set(),
    targetKeys: new Set(),
    selected: new Set(),
    push: "idle",
    itemErrors: {},
    failedCount: 0,
    stoppable: new Set(),
  };
}

function signatureOf(item: DataSyncListItem): string {
  return item.signature ? `${item.signature.fileCount}:${item.signature.totalBytes}` : "";
}

type HashCache = Map<string, { signature: string; hash: string }>;

/**
 * Caching in the pop-up window (Performance Measure 5): Items with unchanged signatures reuse the last hash; target items involved in the push will become invalid after being pushed.
 * Entries without a signature (JSON class, such as MCP) have a cheap hash and are not cached: otherwise the signature will always be empty and the old hash will still be hit after native editing.
 * Returns the hash of the cache hit and the key that still needs to be requested from the service.
 */
function readHashCache(
  cache: HashCache,
  items: readonly DataSyncListItem[],
  keys: readonly string[],
): { hashes: Record<string, string>; missing: string[] } {
  const signatureByKey = new Map(items.map((item) => [item.key, signatureOf(item)]));
  const hashes: Record<string, string> = {};
  const missing: string[] = [];
  for (const key of keys) {
    const signature = signatureByKey.get(key);
    const cached = signature ? cache.get(key) : undefined;
    if (cached && cached.signature === signature) hashes[key] = cached.hash;
    else missing.push(key);
  }
  return { hashes, missing };
}

function writeHashCache(
  cache: HashCache,
  items: readonly DataSyncListItem[],
  hashes: Readonly<Record<string, string>>,
): void {
  const signatureByKey = new Map(items.map((item) => [item.key, signatureOf(item)]));
  for (const [key, hash] of Object.entries(hashes)) {
    const signature = signatureByKey.get(key);
    if (signature) cache.set(key, { signature, hash });
  }
}

function toImportItem(row: DataSyncRow): DataSyncImportItem {
  return {
    key: row.key,
    mode: row.importMode ?? "createOnly",
    ...(row.expectedTargetHash ? { expectedTargetHash: row.expectedTargetHash } : {}),
  };
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(DATA_SYNC_PREFLIGHT_TIMEOUT_ERROR)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function workspaceParam(workspace: DataSyncWorkspaceMapping | undefined): {
  workspace?: DataSyncWorkspaceMapping;
} {
  return workspace ? { workspace } : {};
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Data synchronization pop-up window status owner.
 *
 * Generation: A connection for the pop-up window to bind the device. `online && targetServices` replacement (disconnection, reconnection, attachment replacement)
 * Increment generation when disconnected: disable the operation and mark the push in progress as failed when disconnected; clear the target hash cache and reload when reconnected.
 * All asynchronous results are checked against the generation / push session before being placed in the state, and late results from old connections are discarded.
 */
export function useDataSyncDialog(params: {
  categories: readonly DataSyncCategoryAdapter[];
  sourceServerId: string;
  sourceServices: IServiceAccessor | undefined;
  targetServices: IServiceAccessor | undefined;
  online: boolean;
  workspaceHistory?: readonly SourceServerWorkspaceHistoryEntry[];
  workspaceTabs?: DataSyncAfterPushContext["workspaceTabs"];
  /** Only passed to the source (hash and export); it remains unchanged while the pop-up window is open. */
  workspace?: DataSyncWorkspaceMapping;
  onPushFinished(result: DeviceSyncResult): void | Promise<void>;
  /** Report the final status of sync on a plug-in-by-plugin basis; it will not be transmitted when there is no platform (such as testing). */
  reportPluginSyncResult?: DataSyncPushControl["reportPluginSyncResult"];
}) {
  const { categories, sourceServices } = params;
  const connection = params.online ? params.targetServices : undefined;
  const [views, setViews] = useState<Record<string, DataSyncCategoryView>>(() =>
    Object.fromEntries(categories.map((category) => [category.id, createInitialView(category.id)])),
  );
  const [pushAllState, setPushAllState] = useState<DataSyncPushAllState>("idle");
  const viewsRef = useRef(views);
  viewsRef.current = views;
  const generationRef = useRef(0);
  const connectionRef = useRef(connection);
  const sessionRef = useRef<PushSession | null>(null);
  /** Stop callback of stoppable items in the current push category; cleared when the push ends or becomes invalid. */
  const stoppersRef = useRef<Map<string, () => void> | null>(null);
  /** Serial queue refreshed after push: executed in push order, does not belong to push session, push does not wait for it. */
  const afterPushQueueRef = useRef<Promise<void>>(Promise.resolve());
  const sourceCacheRef = useRef(new Map<DataSyncCategoryId, HashCache>());
  const targetCacheRef = useRef(new Map<DataSyncCategoryId, HashCache>());
  const latestParamsRef = useRef(params);
  latestParamsRef.current = params;

  const updateView = useCallback(
    (id: DataSyncCategoryId, update: (view: DataSyncCategoryView) => DataSyncCategoryView) => {
      setViews((current) => {
        const view = current[id];
        return view ? { ...current, [id]: update(view) } : current;
      });
    },
    [],
  );

  const cacheFor = (store: Map<DataSyncCategoryId, HashCache>, id: DataSyncCategoryId) => {
    let cache = store.get(id);
    if (!cache) {
      cache = new Map();
      store.set(id, cache);
    }
    return cache;
  };

  const loadCategory = useCallback(
    async (category: DataSyncCategoryAdapter, mode: "initial" | "refresh") => {
      const generation = generationRef.current;
      const target = connectionRef.current;
      if (!sourceServices || !target) return;
      const sourceService = category.getService(sourceServices);
      const targetService = category.getService(target);
      if (mode === "initial") {
        updateView(category.id, (view) => ({ ...view, phase: "loading", error: undefined }));
      }
      try {
        // Parallelism on both ends (Performance Measure 4); Overview shows loading status row by category.
        const [sourceList, targetList] = await Promise.all([
          sourceService.listSyncItems(),
          targetService.listSyncItems(),
        ]);
        if (generation !== generationRef.current) return;
        const requests = selectDataSyncHashRequests(
          sourceList.items,
          targetList.items,
          targetList.importBlockedReason,
        );
        const sourceCache = cacheFor(sourceCacheRef.current, category.id);
        const targetCache = cacheFor(targetCacheRef.current, category.id);
        const sourceCached = readHashCache(sourceCache, sourceList.items, requests.sourceKeys);
        const targetCached = readHashCache(targetCache, targetList.items, requests.targetKeys);
        const [sourceHashes, targetHashes] = await Promise.all([
          sourceCached.missing.length > 0
            ? // The source end brings the target end home: the classification that requires path rewriting (MCP) is calculated based on the destination end path and then compared.
              sourceService.getSyncContentHashes({
                keys: sourceCached.missing,
                targetHomeDir: targetList.homeDir,
                ...workspaceParam(latestParamsRef.current.workspace),
              })
            : Promise.resolve({ hashes: {} }),
          targetCached.missing.length > 0
            ? targetService.getSyncContentHashes({ keys: targetCached.missing })
            : Promise.resolve({ hashes: {} }),
        ]);
        if (generation !== generationRef.current) return;
        writeHashCache(sourceCache, sourceList.items, sourceHashes.hashes);
        writeHashCache(targetCache, targetList.items, targetHashes.hashes);
        const rows = compareDataSyncItems({
          sourceItems: sourceList.items,
          targetItems: targetList.items,
          sourceHashes: { ...sourceCached.hashes, ...sourceHashes.hashes },
          targetHashes: { ...targetCached.hashes, ...targetHashes.hashes },
          targetBlockedReason: targetList.importBlockedReason,
        });
        const selectable = new Set(rows.filter((row) => row.selectable).map((row) => row.key));
        updateView(category.id, (view) => ({
          ...view,
          phase: "ready",
          error: undefined,
          rows,
          localCount: sourceList.items.length,
          remoteCount: targetList.items.length,
          sourceKeys: new Set(sourceList.items.map((item) => item.key)),
          targetKeys: new Set(targetList.items.map((item) => item.key)),
          // The default check is used for the first load; refresh after push to retain the selections that the user can still check (failed items are retained for easy "synchronization again").
          selected:
            mode === "initial"
              ? new Set(rows.filter((row) => row.defaultSelected).map((row) => row.key))
              : new Set([...view.selected].filter((key) => selectable.has(key))),
        }));
      } catch (error) {
        if (generation !== generationRef.current) return;
        logger.warn("[DataSync] Failed to load categories", {
          category: category.id,
          error: errorMessage(error),
        });
        updateView(category.id, (view) => ({
          ...view,
          phase: "error",
          error: errorMessage(error),
        }));
      }
    },
    [sourceServices, updateView],
  );

  /**
   * Disconnection or generation change: invalidate the push in progress, mark the current category as failed, and press one push to end and write the device synchronization status.
   * Repair: Originally, the disconnection was counted as the failure of 1 item in the current classification and then summarized by the items. When the previous classification was successful, it was written as partial;
   * The spec stipulates that the device fails to be written when the device is disconnected during push. Here, write failed directly.
   */
  const abandonActiveSession = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    stoppersRef.current = null;
    if (session.activeCategory) {
      updateView(session.activeCategory, (view) =>
        view.push === "pushing"
          ? { ...view, push: "failed", pushError: DATA_SYNC_OFFLINE_ERROR, stoppable: new Set() }
          : view,
      );
    }
    setPushAllState("idle");
    logger.info(
      "[DataSync] The device was disconnected during push and the results were invalid.",
      {
        sourceServerId: latestParamsRef.current.sourceServerId,
      },
    );
    void latestParamsRef.current.onPushFinished("failed");
  }, [updateView]);

  useEffect(() => {
    generationRef.current += 1;
    connectionRef.current = connection;
    abandonActiveSession();
    if (!connection) return;
    targetCacheRef.current.clear();
    for (const category of categories) void loadCategory(category, "initial");
  }, [abandonActiveSession, categories, connection, loadCategory]);

  const runCategoryPush = useCallback(
    async (category: DataSyncCategoryAdapter, session: PushSession): Promise<PushOutcome> => {
      // Reason for repair: After the session is disconnected and invalidated, all the old loops pushed will still enter the next category after the old RPC ends.
      // Get a new connection and mark the category as "pushing" and then interrupt it with assertAlive. The pop-up window will always stop pushing. The entrance first checks the session.
      if (sessionRef.current !== session) throw new StalePushError();
      const view = viewsRef.current[category.id];
      const target = connectionRef.current;
      if (!view || !sourceServices || !target) return { succeeded: 0, failed: 0 };
      const rows = view.rows.filter((row) => row.selectable && view.selected.has(row.key));
      if (rows.length === 0) return { succeeded: 0, failed: 0 };
      const stoppers = new Map<string, () => void>();
      stoppersRef.current = stoppers;
      const control: DataSyncPushControl = {
        setStoppable(key, stop) {
          if (sessionRef.current !== session || stoppersRef.current !== stoppers) return;
          if (stop) stoppers.set(key, stop);
          else stoppers.delete(key);
          const keys = new Set(stoppers.keys());
          updateView(category.id, (current) => ({ ...current, stoppable: keys }));
        },
        reportPluginSyncResult(outcome) {
          latestParamsRef.current.reportPluginSyncResult?.(outcome);
        },
      };
      const sourceService = category.getService(sourceServices);
      const targetService = category.getService(target, control);
      const assertAlive = () => {
        if (sessionRef.current !== session) throw new StalePushError();
      };
      session.activeCategory = category.id;
      updateView(category.id, (current) => ({
        ...current,
        push: "pushing",
        pushError: undefined,
        itemErrors: {},
        failedCount: 0,
      }));
      try {
        const access = await withTimeout(
          targetService.checkSyncWriteAccess(),
          DATA_SYNC_PREFLIGHT_TIMEOUT_MS,
        );
        assertAlive();
        if (!access.ok)
          throw new Error(access.error ? `${access.path}: ${access.error}` : access.path);
        const results: DataSyncImportResultItem[] = [];
        // The same category is exported and imported serially in batches; the target end imports each batch once. When the skills of father and son are selected at the same time, they are in the same batch and the superior comes first.
        // Reason for repair: It turns out that all batches share the outer catch of the classification. When the latter batch throws an error, the results written in the previous batch are discarded.
        // The entire category is recorded as a total failure, and hash invalidation and post-push refresh are also skipped. Modification: If there is an abnormality within a batch, only each item in the batch will be recorded as a failure.
        // Continue to the next batch, and finally summarize them uniformly; exceptions from old sessions are still thrown out as expired.
        for (const batch of chunkDataSyncRows(rows, category.maxBatchBytes, view.rows)) {
          try {
            const payload = await sourceService.exportSyncItems({
              keys: batch.map((row) => row.key),
              ...workspaceParam(latestParamsRef.current.workspace),
            });
            assertAlive();
            const imported = await targetService.importSyncItems({
              payload,
              items: batch.map(toImportItem),
            });
            assertAlive();
            results.push(...imported.results);
          } catch (error) {
            if (error instanceof StalePushError || sessionRef.current !== session) {
              throw new StalePushError();
            }
            const message = errorMessage(error);
            logger.warn("[DataSync] Batch push failed", {
              category: category.id,
              keys: batch.map((row) => row.key),
              error: message,
            });
            for (const row of batch)
              results.push({ key: row.key, status: "failed", error: message });
          }
        }
        const resultByKey = new Map(results.map((result) => [result.key, result]));
        const itemErrors: Record<string, DataSyncItemError> = {};
        let succeeded = 0;
        for (const row of rows) {
          const result = resultByKey.get(row.key);
          if (result && result.status !== "failed" && result.status !== "conflict") {
            succeeded += 1;
          } else {
            itemErrors[row.key] = {
              status: result?.status === "conflict" ? "conflict" : "failed",
              ...(result?.error ? { message: result.error } : {}),
            };
          }
        }
        const failed = rows.length - succeeded;
        // After push, only the affected items are recalculated: the hash cache of these keys on the target side is invalidated (conflicting items are also invalidated to avoid repeated conflicts).
        const targetCache = cacheFor(targetCacheRef.current, category.id);
        for (const row of rows) targetCache.delete(row.key);
        updateView(category.id, (current) => ({
          ...current,
          push: failed > 0 ? "failed" : "done",
          itemErrors,
          failedCount: failed,
        }));
        logger.info("[DataSync] Category push completed", {
          sourceServerId: latestParamsRef.current.sourceServerId,
          category: category.id,
          succeeded,
          failed,
        });
        // Reason for repair: It turns out that await afterPush is used to return, and the push session cannot be closed when the refresh is not completed:
        // onPushFinished is not called (the device synchronization status is not written), sessionRef is always occupied, and subsequent pushes are silently ignored by the entrance.
        // afterPush only refreshes the running state and is not a condition for successful import. Fix: Put it into the serial queue in the pop-up window without blocking the push;
        // The purpose of serialization is to maintain the order of refresh of each category and avoid the first refresh arriving late and overwriting the results of the last refresh.
        const context: DataSyncAfterPushContext = {
          sourceServerId: latestParamsRef.current.sourceServerId,
          targetServices: target,
          workspaceHistory: latestParamsRef.current.workspaceHistory,
          workspaceTabs: latestParamsRef.current.workspaceTabs,
        };
        afterPushQueueRef.current = afterPushQueueRef.current
          .then(() => category.afterPush?.(context))
          .catch((error: unknown) =>
            logger.warn("[DataSync] Refresh failed after push", {
              category: category.id,
              error: errorMessage(error),
            }),
          );
        void loadCategory(category, "refresh");
        return { succeeded, failed };
      } catch (error) {
        // Reason for repair: When the RPC of the old session is rejected after reconnection, it is handled as a normal failure and the new session will be overwritten.
        // "Pushing" and release to close. Late results will be discarded, and exceptions from old sessions will also be handled as expired.
        if (error instanceof StalePushError || sessionRef.current !== session) {
          throw new StalePushError();
        }
        logger.warn("[DataSync] Category push failed", {
          category: category.id,
          error: errorMessage(error),
        });
        updateView(category.id, (current) => ({
          ...current,
          push: "failed",
          pushError: errorMessage(error),
          failedCount: rows.length,
        }));
        return { succeeded: 0, failed: rows.length };
      } finally {
        if (stoppersRef.current === stoppers) {
          stoppersRef.current = null;
          updateView(category.id, (current) => ({ ...current, stoppable: new Set() }));
        }
      }
    },
    [loadCategory, sourceServices, updateView],
  );

  const runSession = useCallback(
    async (kind: PushSession["kind"], targets: readonly DataSyncCategoryAdapter[]) => {
      if (sessionRef.current || !connectionRef.current) return;
      const session: PushSession = { kind, outcomes: [] };
      sessionRef.current = session;
      if (kind === "all") setPushAllState("pushing");
      try {
        for (const category of targets) {
          session.outcomes.push(await runCategoryPush(category, session));
        }
      } catch (error) {
        if (error instanceof StalePushError) return;
        throw error;
      }
      if (sessionRef.current !== session) return;
      sessionRef.current = null;
      const result = aggregateDeviceSyncResult(session.outcomes);
      if (kind === "all") setPushAllState(result === "success" ? "done" : "idle");
      await latestParamsRef.current.onPushFinished(result);
    },
    [runCategoryPush],
  );

  const pushCategory = useCallback(
    (id: DataSyncCategoryId) => {
      const category = categories.find((candidate) => candidate.id === id);
      if (category) void runSession("category", [category]);
    },
    [categories, runSession],
  );

  /** Push all: Only execute categories with checked options, serialized by category. */
  const pushAll = useCallback(() => {
    const targets = categories.filter(
      (category) => (viewsRef.current[category.id]?.selected.size ?? 0) > 0,
    );
    if (targets.length > 0) void runSession("all", targets);
  }, [categories, runSession]);

  /** "Stop" by line: only applies to the item in the remote add / install stage in the current push category. */
  const stopItem = useCallback((id: DataSyncCategoryId, key: string) => {
    if (sessionRef.current?.activeCategory !== id) return;
    stoppersRef.current?.get(key)?.();
  }, []);

  const setSelection = useCallback(
    (id: DataSyncCategoryId, keys: Iterable<string>) => {
      setPushAllState((state) => (state === "done" ? "idle" : state));
      updateView(id, (view) => {
        const selectable = new Set(view.rows.filter((row) => row.selectable).map((row) => row.key));
        return { ...view, selected: new Set([...keys].filter((key) => selectable.has(key))) };
      });
    },
    [updateView],
  );

  const pushing = useMemo(
    () =>
      Object.values(views).some((view) => view.push === "pushing") || pushAllState === "pushing",
    [pushAllState, views],
  );

  return {
    views,
    /** online and the attachment is ready; otherwise the operation is disabled (the offline prompt is displayed by the caller pressing online). */
    connected: Boolean(connection),
    pushing,
    pushAllState,
    setSelection,
    pushCategory,
    pushAll,
    stopItem,
  };
}
