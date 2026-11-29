import type { WorkspaceFileEntry } from "@pixcode/shared";
import { logger } from "@/logger.js";
import { unpackWorkspaceFileEntries } from "@pixcode/shared/workspaceFileEntriesCodec";
import {
  filterWorkspaceFileSearchCandidates,
  mapWorkspaceFileEntriesToSearchCandidates,
  type FilterWorkspaceFileSearchCandidatesOptions,
} from "./workspaceFileSearch.js";

/**
 * Workspace file search filtering backend abstraction: execution position of candidate scoring + top-K sorting.
 *
 * Background: Candidate base after releasing node_modules and other directories
 * Up to hundreds of thousands, main thread synchronous scoring 50-300ms per key blocking input - scoring has been moved to Web Worker.
 * Data transfer also cannot use structured cloning: postMessage cloning of 370,000 entries measured ~471ms
 * The main thread is blocked synchronously (one of the main reasons why the whole window freezes for several seconds when the @ panel is opened), so worker transmission is used instead
 * Column packed string (measured ~31ms), decoding and building candidates within the worker.
 *
 * The synchronous implementation retains two uses: (1) downgrade path when the Worker is unavailable/failed, and the behavior is consistent with the historical version;
 * (2) Injection into single test environment (no Web Worker under Node).
 */
export interface WorkspaceFileSearchFilterBackend {
  /** Full candidate update (column packed string + rootPath used to spell back name/path); existing filter results will be invalidated after the call. */
  setPacked(packed: string, rootPath: string): void;
  /**
   * Filter by query and return an ordered list of entries (mapped back to the original object, ≤limit entries).
   * Promise never rejects: expired results (after setEntries or updated filter) resolve to null,
   * The caller discards accordingly.
   */
  filter(
    query: string,
    options: FilterWorkspaceFileSearchCandidatesOptions,
  ): Promise<WorkspaceFileEntry[] | null>;
  dispose(): void;
}

export function createSyncWorkspaceFileSearchFilterBackend(): WorkspaceFileSearchFilterBackend {
  let candidates: ReturnType<typeof mapWorkspaceFileEntriesToSearchCandidates> = [];
  let byId: Map<string, WorkspaceFileEntry> = new Map();
  return {
    setPacked(packed, rootPath) {
      const entries = unpackWorkspaceFileEntries(packed, rootPath);
      candidates = mapWorkspaceFileEntriesToSearchCandidates(entries);
      byId = new Map(entries.map((entry) => [entry.relativePath, entry]));
    },
    filter(query, options) {
      return Promise.resolve(
        filterWorkspaceFileSearchCandidates(candidates, query, options)
          .map((candidate) => byId.get(candidate.id) ?? null)
          .filter((entry): entry is WorkspaceFileEntry => entry !== null),
      );
    },
    dispose() {
      candidates = [];
      byId = new Map();
    },
  };
}

export function createWorkerWorkspaceFileSearchFilterBackend(): WorkspaceFileSearchFilterBackend {
  // When the Node test environment (vitest node project) does not have a module worker running, it directly takes the synchronization path;
  // Environments such as jsdom that have document but are not implemented by Worker are downgraded by try/catch below.
  if (typeof document === "undefined") {
    return createSyncWorkspaceFileSearchFilterBackend();
  }
  let worker: Worker;
  try {
    worker = new Worker(new URL("./workspaceFileSearchFilter.worker.ts", import.meta.url), {
      type: "module",
      name: "pixcode-workspace-file-search",
    });
  } catch (error) {
    // Downgrade path: Fallback to synchronous scoring when very old event loops/test environments do not support module workers.
    logger.warn(
      "[workspace-file-search] Worker creation failed, falling back to main thread synchronization filtering",
      {
        error: error instanceof Error ? error.message : String(error),
      },
    );
    return createSyncWorkspaceFileSearchFilterBackend();
  }

  let seq = 0;
  const pending = new Map<number, { resolve: (entries: WorkspaceFileEntry[] | null) => void }>();

  worker.onmessage = (
    event: MessageEvent<{ type: string; seq?: number; entries?: WorkspaceFileEntry[] }>,
  ) => {
    const data = event.data;
    if (data.type !== "result" || typeof data.seq !== "number") {
      return;
    }
    const waiter = pending.get(data.seq);
    if (!waiter) {
      return;
    }
    pending.delete(data.seq);
    waiter.resolve(Array.isArray(data.entries) ? data.entries : null);
  };

  worker.onerror = (event) => {
    // Runtime failure: let all requests in transit expire (null), and subsequent filters will still try again;
    // Continuous failure is sensed by the caller via a null result and does not affect input.
    logger.warn(
      "[workspace-file-search] Worker failed to run and the filtering results of this round were discarded.",
      {
        message: event.message,
      },
    );
    for (const [, waiter] of pending) {
      waiter.resolve(null);
    }
    pending.clear();
  };

  return {
    setPacked(packed, rootPath) {
      seq += 1;
      for (const [, waiter] of pending) {
        waiter.resolve(null);
      }
      pending.clear();
      // packed is directly output by listWorkspaceFiles on the Host side (RPC returns a string, memcpy level transmission),
      // The renderer does not build entries objects in the entire process - 370,000 actual measurements save 11-14s of structured cloning.
      worker.postMessage({ type: "entries", packed, rootPath });
    },
    filter(query, options) {
      seq += 1;
      const currentSeq = seq;
      return new Promise<WorkspaceFileEntry[] | null>((resolve) => {
        pending.set(currentSeq, { resolve });
        worker.postMessage({
          type: "filter",
          seq: currentSeq,
          query,
          options,
        });
      });
    },
    dispose() {
      seq += 1;
      for (const [, waiter] of pending) {
        waiter.resolve(null);
      }
      pending.clear();
      worker.terminate();
    },
  };
}
