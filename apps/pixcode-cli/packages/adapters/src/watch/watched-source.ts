import type { Stats } from "node:fs";
import { stat } from "node:fs/promises";
import { watch } from "chokidar";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import type {
  RefcountedRegistry,
  WatchedEntry,
  WatchedEntryOptions,
  WatchedLoad,
} from "./contract.js";

export type { RefcountedRegistry, WatchedEntry, WatchedEntryOptions, WatchedLoad };

/** A save often generates multiple raw / all events; tail debounce combines them into one disk read. */
export const WATCHED_SOURCE_DEBOUNCE_MS = 300;

/**
 * The total deadline for a bind to establish a listener (1 second selected by the person in charge).
 * Before the repair, when the network disk response was slow, bind had no upper limit on the stat of the anchor point and the wait for watcher ready/error;
 * stat hangs or watcher is neither ready nor reports an error, entry creation and flush wait, and new session creation is delayed.
 * This is the circuit breaker decided by the person in charge: it only decides whether to continue monitoring, not the configuration content (the content is still determined by full disk reading).
 */
export const WATCH_BIND_TIMEOUT_MS = 1000;

/** stat times out and the identity of the anchor point cannot be obtained in the abandoned mark; bind will skip it directly when it encounters it, and no longer stat. */
const BIND_TIMED_OUT = "bind-timed-out";

/**
 * Wait for the result of start before the deadline; it will not start after the deadline.
 * Timeouts are just no more waiting: emitted stat cannot be canceled and late results are discarded; the watcher is closed by the caller abort.
 */
async function beforeDeadline<T>(
  deadline: number,
  start: () => Promise<T>,
): Promise<T | typeof BIND_TIMED_OUT> {
  const remaining = deadline - Date.now();
  if (remaining <= 0) return BIND_TIMED_OUT;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<typeof BIND_TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(BIND_TIMED_OUT), remaining);
    // The timer does not prevent the process from exiting or the test ending.
    timer.unref?.();
  });
  try {
    return await Promise.race([start(), expired]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Registry of process-level shared entries: slot, reference counting, flush, release and forced shutdown during reuse.
 * key and create are taken from the same options, and the caller is responsible for removing the session-private closure to prevent the entry from holding session scope.
 */
export function createRefcountedRegistry<
  O,
  E extends { flush(): Promise<void>; close(): void },
  V,
>(spec: {
  label: string;
  key(options: O): string;
  create(options: O): Promise<E>;
  view(entry: E, options: O, release: () => void): V;
}): RefcountedRegistry<O, V> {
  interface Slot {
    refs: number;
    ready: Promise<E>;
    entry?: E;
  }
  const slots = new Map<string, Slot>();
  let closed = false;
  const closedError = () => new Error(`${spec.label} registry is closed`);

  function closeSlot(slot: Slot): void {
    // Ready entries are closed synchronously, and no watcher handles or timers remain after release.
    if (slot.entry) slot.entry.close();
    else
      void slot.ready.then(
        (entry) => entry.close(),
        () => undefined,
      );
  }

  return {
    async acquire(options) {
      if (closed) throw closedError();
      const key = spec.key(options);
      const existing = slots.get(key);
      let slot = existing;
      if (!slot) {
        const created: Slot = { refs: 0, ready: spec.create(options) };
        created.ready.then(
          (entry) => {
            created.entry = entry;
          },
          // If the first load fails, only this entry is deleted; the waiter receives the same error and is reloaded the next time acquire occurs.
          () => {
            if (slots.get(key) === created) slots.delete(key);
          },
        );
        slots.set(key, created);
        slot = created;
      }
      const shared = slot;
      // The reference count is registered before any await: concurrent releases do not close shared entries early.
      shared.refs += 1;
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        shared.refs -= 1;
        if (shared.refs > 0 || slots.get(key) !== shared) return;
        slots.delete(key);
        closeSlot(shared);
      };
      try {
        const entry = await shared.ready;
        // Reused entries may be hung with a debounce timer: skip waiting to read the disk immediately, and the first snapshot of the new session is the latest content of the disk.
        if (existing) await entry.flush();
        if (closed) throw closedError();
        // Reading snapshots, creating views, and subscribing are completed in the same synchronization block, and the publications in between will not be missed.
        return spec.view(entry, options, release);
      } catch (error) {
        release();
        throw error;
      }
    },
    close() {
      closed = true;
      for (const slot of slots.values()) closeSlot(slot);
      slots.clear();
    },
  };
}

/** First load and subsequent file events only call the same loader; the listener does not parse or merge content. */
export async function createWatchedEntry<L extends WatchedLoad>(
  options: WatchedEntryOptions<L>,
): Promise<WatchedEntry<L>> {
  const initial = await options.load();
  initial.commit();
  let current = initial;
  let files = initial.files;
  let directories = initial.directories ?? new Set<string>();
  const bounds = options.bounds.map((bound) => resolve(bound));
  const bindTimeoutMs = options.bindTimeoutMs ?? WATCH_BIND_TIMEOUT_MS;
  let closed = false;
  let dirty = false;
  let draining: Promise<void> | undefined;
  let quietTimer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  /** stable: This watcher has completed one drain submission during its existence, and the file event received after that indicates that the monitoring has been restored. */
  const watchers = new Map<
    string,
    { controller: AbortController; identity: string; stable: boolean }
  >();
  /**
   * Anchor → Identity: failures means it has failed once, abandoned means it has stopped monitoring.
   * If an error is reported after the repair is ready and an error is reported, the system will be re-binded immediately. When the new watcher reports an error again, there is no upper limit (some Windows network share paths
   * `UNKNOWN: unknown error, watch` is reported repeatedly), the drain does not end, flush and new session creation are delayed.
   * Stop monitoring if the same anchor point and the same identity fails twice; try again after the identity changes or the entry is rebuilt. The status follows the item.
   * The bind timeout circuit break is also recorded as abandoned: the stat timeout identity is recorded as BIND_TIMED_OUT.
   */
  const failures = new Map<string, string>();
  const abandoned = new Map<string, string>();

  function contains(parent: string, file: string): boolean {
    const child = relative(resolve(parent), file);
    return child === "" || (child !== ".." && !child.startsWith(`..${sep}`) && !isAbsolute(child));
  }

  function isDirectChild(directory: string, path: string): boolean {
    const child = relative(directory, path);
    return contains(directory, path) && child !== "" && !child.includes(sep);
  }

  /**
   * File is the registered file or its ancestor; directory entries also accept its immediate subdirectories.
   * Before the repair, only the registered files and their ancestors were recognized, and the newly created directory events under the skill root directory were discarded.
   * When there is a file type (chokidar filtering), the direct sub-file is not relevant if it is not registered: chokidar will give each file that passes the filter
   * Open the system handle separately. When filtering is not performed, files such as `.DS_Store` will also occupy one file each. Native events have no file type,
   * Filter only by name: `README.md` Events for ordinary files such as this will trigger a reread, and the results will remain unchanged.
   */
  function relevant(path: string, stats?: Stats): boolean {
    if ([...files].some((file) => contains(path, file))) return true;
    for (const directory of directories) {
      if (contains(path, directory)) return true;
      if (!isDirectChild(directory, path)) continue;
      if (stats?.isFile()) return false;
      return options.childName?.(basename(path)) ?? true;
    }
    return false;
  }

  /**
   * An existing directory in which the target is located (directory entries starting from itself); if it does not exist, only the outermost boundary containing it is searched upward.
   * Before repairing, go all the way up to find the existing directory and then monitor its parent directory. The user directory and its superiors will be monitored.
   * The parent directory of the inline plug-in root directory enters files due to transaction log files, and atomic rename can still be discovered; the cache plug-in only listens for installation records.
   */
  async function anchorOf(
    target: string,
    self: boolean,
    statAnchor: (anchor: string) => Promise<Stats | undefined | typeof BIND_TIMED_OUT>,
  ) {
    const bound = bounds
      .filter((candidate) => contains(candidate, target))
      .sort((left, right) => left.length - right.length)[0];
    for (let anchor = self ? target : dirname(target); ; anchor = dirname(anchor)) {
      // The anchor point of stat timeout circuit break is no longer stat: When the network disk is still hung, each disk read will wait for another deadline.
      if (abandoned.get(anchor) === BIND_TIMED_OUT) return undefined;
      const info = await statAnchor(anchor);
      if (info === BIND_TIMED_OUT) return undefined;
      if (info?.isDirectory()) return { anchor, info };
      if (!bound || anchor === bound || !contains(bound, anchor) || dirname(anchor) === anchor)
        return undefined;
    }
  }

  /** Timeout circuit break: stop monitoring this anchor point, do not schedule rebinding, and do not count as changed; the status follows the entry, and try again after the entry is rebuilt. */
  function tripTimedOut(anchor: string, identity: string, started: number): void {
    // bind may still be waiting when the entry is closed: status and logs are no longer recorded.
    if (closed) return;
    abandoned.set(anchor, identity);
    options.logger?.warn(`${options.label} watcher bind timed out`, {
      path: anchor,
      elapsedMs: Date.now() - started,
    });
  }

  async function bind(): Promise<boolean> {
    // All anchor points share a deadline: each anchor point is given a timeout that will accumulate with the number of anchor points. A bind will only wait for about 1 second at most.
    const started = Date.now();
    const deadline = started + bindTimeoutMs;
    /**
     * The same anchor is only statted once per round, and targets that share it reuse the same results (project-level configuration files are usually anchored on the workspace).
     * Target-by-target stat before repair: The same anchor point on the slow disk gets the identity first, and then times out. The timeout mark is overwritten by the identity break below.
     * After that, every time bind is performed, stat is performed again, and the deadline is reached. The same anchor point is recorded with 2 warns in each round.
     */
    const statted = new Map<string, Promise<Stats | undefined | typeof BIND_TIMED_OUT>>();
    /**
     * If the deadline has passed and there is no time to stat this round but the anchor point is already monitoring: keep the original watcher, do not route, and perform stat as usual in the next round.
     * Fixed the problem that when the stat of the previous anchor hangs, the normally working watcher behind it is also closed by a circuit break, and no longer monitors while the entry is alive.
     */
    const kept = new Set<string>();
    const statAnchor = (anchor: string) => {
      let pending = statted.get(anchor);
      if (!pending && deadline - Date.now() <= 10 && watchers.has(anchor)) {
        kept.add(anchor);
        pending = Promise.resolve(BIND_TIMED_OUT);
        statted.set(anchor, pending);
      }
      if (!pending) {
        pending = beforeDeadline(deadline, () => stat(anchor).catch(() => undefined)).then(
          (info) => {
            if (info === BIND_TIMED_OUT) tripTimedOut(anchor, BIND_TIMED_OUT, started);
            return info;
          },
        );
        statted.set(anchor, pending);
      }
      return pending;
    };
    const wanted = new Map<string, string>();
    const targets = [
      ...[...files].map((file) => [file, false] as const),
      ...[...directories].map((directory) => [directory, true] as const),
    ];
    for (const [target, self] of targets) {
      const found = await anchorOf(target, self, statAnchor);
      if (found) wanted.set(found.anchor, `${found.info.dev}:${found.info.ino}`);
    }
    // New declaration files under the same inode must also be resubscribed; updating the ignored closure will not allow the watcher to scan previously ignored files.
    for (const [anchor, identity] of wanted) {
      const covered = [...files].filter((file) => contains(anchor, file)).sort();
      const watchedDirectories = [...directories]
        .filter((directory) => contains(anchor, directory))
        .sort();
      wanted.set(
        anchor,
        `${identity}:${JSON.stringify(covered)}${
          watchedDirectories.length > 0 ? `:${JSON.stringify(watchedDirectories)}` : ""
        }`,
      );
    }
    let changed = false;
    for (const [path, watcher] of watchers) {
      if (kept.has(path)) continue;
      if (wanted.get(path) !== watcher.identity) {
        watcher.controller.abort();
        watchers.delete(path);
      }
    }
    for (const [anchor, identity] of wanted) {
      if (closed) return changed;
      // The identity that has stopped monitoring will no longer create a watcher; flush will still re-read in full, and new sessions will read the latest configuration.
      if (watchers.has(anchor) || abandoned.get(anchor) === identity) continue;
      // The deadline has passed: anchor points that have not been processed in this round will no longer build watchers and will be directly disconnected.
      if (Date.now() >= deadline) {
        tripTimedOut(anchor, identity, started);
        continue;
      }
      options.logger?.debug(`${options.label} watcher bound`, { anchor, identity });
      const controller = new AbortController();
      const record = { controller, identity, stable: false };
      watchers.set(anchor, record);
      // The completion of the creation of the native directory watcher does not mean that the file monitoring is ready. Reuse the ready boundary of the existing listening library,
      // Then it is reread by drain to avoid losing the atomic replacement immediately following the initialization; no delay or polling synchronization is required.
      const watcher = watch(anchor, {
        depth: 0,
        ignoreInitial: true,
        usePolling: false,
        followSymlinks: true,
        ignored: (path, stats) => !relevant(path, stats),
      });
      watcher.on("all", (_event, path) => invalidate(path));
      // The change will be throttled by the library; the original event only invalidates the source, and the final content is still read in full by the same drain.
      // The watchedPath of directory events and file events are different, and the real target is restored before filtering.
      watcher.on("raw", (_event, path, details) => {
        const watchedPath = (details as { watchedPath?: unknown } | undefined)?.watchedPath;
        const watched = typeof watchedPath === "string" ? watchedPath : anchor;
        // Filename can be omitted for native events (such as directory overflow); in this case, the listening scope is re-read, and null values ​​cannot be passed to the path API.
        invalidate(
          typeof path !== "string"
            ? watched
            : files.has(watched)
              ? watched
              : resolve(watched, path),
        );
      });
      function invalidate(path: string): void {
        if (controller.signal.aborted || !relevant(path)) return;
        // Only events after stabilization are recognized: a directory that sends an event first and then reports an error each time. If cleared here, a cycle will be re-formed.
        if (record.stable) failures.delete(anchor);
        scheduleAfterQuiet();
      }
      let failed = false;
      let bound = false;
      const settled = new Promise<void>((ready) => {
        watcher.once("ready", () => {
          bound = true;
          ready();
        });
        watcher.on("error", (error) => {
          const active = !controller.signal.aborted;
          failed = true;
          if (watchers.get(anchor)?.controller === controller) watchers.delete(anchor);
          controller.abort();
          ready();
          // If an aborted watcher reports an error again, it will not be counted: if the same watcher reports multiple times in a row, it will only be counted as one failure.
          if (!active) return;
          // Errors reported before and after being ready are counted. If the same identity fails for the second time, monitoring will stop and no more scheduling will be performed.
          if (failures.get(anchor) === identity) {
            abandoned.set(anchor, identity);
            options.logger?.warn(`${options.label} watcher stopped after repeated failures`, {
              path: anchor,
              error: String(error),
            });
            return;
          }
          failures.set(anchor, identity);
          options.logger?.warn(`${options.label} watcher failed`, {
            path: anchor,
            error: String(error),
          });
          // If an error is reported after it is ready, it will be re-binded by the next drain; only the watcher will be deleted before repairing, and subsequent changes will no longer be discovered.
          // If an error is reported before it is ready, it will not be actively scheduled. Bind will try again the next time the disk is read.
          if (bound) schedule();
        });
        controller.signal.addEventListener(
          "abort",
          () => {
            void watcher.close();
            ready();
          },
          { once: true },
        );
      });
      // Just wait for the remaining time: if it is neither ready nor an error is reported before the deadline, the watcher will be closed and the circuit will be disconnected.
      if ((await beforeDeadline(deadline, () => settled)) === BIND_TIMED_OUT) {
        if (watchers.get(anchor) === record) watchers.delete(anchor);
        controller.abort();
        tripTimedOut(anchor, identity, started);
        continue;
      }
      changed ||= !failed;
    }
    return changed;
  }

  /**
   * File events are debounced at the tail end: before repairing, each event marks the drain as dirty and saves and reads more than 2 times at a time.
   * Read multiple sessions again. Debounce only determines when to read, not the status; binding changes and watcher rebinding will still read immediately.
   */
  function scheduleAfterQuiet(): void {
    if (closed) return;
    if (quietTimer) clearTimeout(quietTimer);
    quietTimer = setTimeout(() => {
      quietTimer = undefined;
      schedule();
    }, WATCHED_SOURCE_DEBOUNCE_MS);
    quietTimer.unref?.();
  }

  function schedule(): void {
    if (closed) return;
    dirty = true;
    draining ??= (async () => {
      while (dirty && !closed) {
        dirty = false;
        try {
          const loaded = await options.load();
          files = loaded.files;
          directories = loaded.directories ?? new Set<string>();
          // Closing may occur during a read; late results can neither be published nor the listening resource re-created.
          if (closed) continue;
          if (await bind()) dirty = true;
          if (closed || dirty) continue;
          loaded.commit();
          current = loaded;
          for (const watcher of watchers.values()) watcher.stable = true;
          // Each view is reshaped and deduplicated according to content; an error in one view does not affect other views.
          // Traversing copies: closing the view in the callback cannot skip other views.
          for (const listener of Array.from(listeners)) {
            try {
              listener();
            } catch (error) {
              options.logger?.warn(`${options.label} view refresh failed`, {
                error: String(error),
              });
            }
          }
        } catch (error) {
          options.logger?.warn(`${options.label} refresh failed`, { error: String(error) });
        }
      }
    })().finally(() => {
      draining = undefined;
      if (dirty && !closed) schedule();
    });
  }

  async function flush(): Promise<void> {
    if (closed) return;
    if (quietTimer) clearTimeout(quietTimer);
    quietTimer = undefined;
    schedule();
    // finally may have started the next round of drain; just wait once before fixing, and return the old snapshot before the new round of adoption.
    while (draining) await draining;
  }

  await bind();
  await flush();
  return {
    current: () => current,
    listen(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    flush,
    close() {
      closed = true;
      if (quietTimer) clearTimeout(quietTimer);
      quietTimer = undefined;
      for (const watcher of watchers.values()) watcher.controller.abort();
      watchers.clear();
      listeners.clear();
    },
  };
}
