/**
 * live-config-watch External contract: The listening and reading primitives shared by the open session when rereading the configuration.
 * Realms (MCP configuration source, Skill live directory) only provide loaders; when to reread and which anchors to listen to are determined here.
 */
import type { Logger } from "@pixcode/contracts";

/** The result of a full read by the loader; commit is called only when it is adopted (becomes the current snapshot). */
export interface WatchedLoad {
  /** Files read or relied upon this time; missing files must also be registered and can only be discovered when they are created. */
  files: Set<string>;
  /** Only look at directories where direct subdirectories are added or deleted (skill root directory); files in subdirectories are not monitored. */
  directories?: Set<string>;
  commit(): void;
}

export interface WatchedEntry<L extends WatchedLoad> {
  current(): L;
  listen(listener: () => void): () => void;
  /** Skip debounce and read the disk immediately, waiting until this round and subsequent drains are all adopted. */
  flush(): Promise<void>;
  close(): void;
}

export interface WatchedEntryOptions<L extends WatchedLoad> {
  load(): Promise<L>;
  /** Missing paths only look for anchor points upward within the outermost boundary that contains it. */
  bounds: readonly string[];
  /** Direct subdirectory name filtering of directory entries; accept all if not passed. */
  childName?(name: string): boolean;
  /** Log prefix, such as "MCP configuration". */
  label: string;
  logger?: Logger;
  /** The total deadline (milliseconds) for a binding to establish monitoring; only for test injection, not for production, use `WATCH_BIND_TIMEOUT_MS`. */
  bindTimeoutMs?: number;
}

export interface RefcountedRegistry<O, V> {
  /** Callers with the same key in the same process share one entry; each time a view that can be released idempotently is returned. */
  acquire(options: O): Promise<V>;
  /** Force all entries to be closed when the process exits; subsequent view releases that are late do nothing. */
  close(): void;
}
