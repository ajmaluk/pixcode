import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Logger } from "@pixcode/contracts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  WATCH_BIND_TIMEOUT_MS,
  createRefcountedRegistry,
  createWatchedEntry,
  type WatchedEntry,
  type WatchedLoad,
} from "../src/watch/watched-source.js";

/**
 * If an error is reported after it is ready before repair, it will be re-bound immediately. When the new watcher reports an error again, there will be no upper limit loop. Flush cannot wait for drain to end.
 * New session creation is stalled (Windows network share path repeatedly reports `UNKNOWN: unknown error, watch`).
 * The mock is configured by use case to have the watcher report an error before or after it is ready.
 *
 * Before the repair, when the network disk responded slowly, there was no upper limit for bind and other anchor points stat and watcher ready/error:
 * The watcher is neither ready nor reporting an error ("never"), or the stat is hung (hungStats), and the entry creation never returns.
 * slowStats simulates a network disk that is slow but does not hang: when multiple targets share an anchor point, the cumulative wait for target-by-target stat will exceed the deadline.
 */
type Behavior = "ok" | "never" | "error-before-ready" | "error-after-ready" | "event-then-error";

const state = vi.hoisted(() => ({
  behavior: "ok" as Behavior,
  watchers: [] as Array<EventEmitter & { anchor: string; closed: boolean }>,
  /** Path → hang after releasing several times (0 means hanging at the beginning); use cases such as hung stat call releaseStats. */
  hungStats: new Map<string, number>(),
  /** path → The number of milliseconds to delay each stat. */
  slowStats: new Map<string, number>(),
  /** Hanging stat: Use the real stat result when releasing to simulate the late response of the network disk. */
  pendingStats: [] as Array<() => void>,
  statCalls: [] as string[],
}));
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    stat: (path: string) => {
      state.statCalls.push(path);
      const calls = state.statCalls.filter((called) => called === path).length;
      const passes = state.hungStats.get(path);
      if (passes !== undefined && calls > passes)
        return new Promise((resolve, reject) => {
          state.pendingStats.push(() => actual.stat(path).then(resolve, reject));
        });
      const delay = state.slowStats.get(path);
      if (delay === undefined) return actual.stat(path);
      return new Promise((resolve) => setTimeout(resolve, delay)).then(() => actual.stat(path));
    },
  };
});
vi.mock("chokidar", () => ({
  watch: (anchor: string) => {
    const watcher = Object.assign(new EventEmitter(), {
      anchor,
      closed: false,
      close: vi.fn(async () => {
        watcher.closed = true;
      }),
    });
    state.watchers.push(watcher);
    const behavior = state.behavior;
    if (behavior === "never") return watcher;
    const fail = () => watcher.emit("error", watchFailure());
    if (behavior === "error-before-ready") {
      queueMicrotask(fail);
      return watcher;
    }
    queueMicrotask(() => {
      watcher.emit("ready");
      // Each time a valid event is sent first and then an error is reported: the watcher is not stable yet and the event cannot clear the failure record.
      if (behavior === "event-then-error")
        watcher.emit("raw", "change", CONFIG_NAME, { watchedPath: anchor });
    });
    if (behavior !== "ok") setImmediate(fail);
    return watcher;
  },
}));

const CONFIG_NAME = "config.json";
const STOP_MESSAGE = "MCP configuration watcher stopped after repeated failures";
const TIMEOUT_MESSAGE = "MCP configuration watcher bind timed out";
/** Short deadline for injection to make use cases faster; the default value also has a use case verified against production configuration. */
const SHORT_BIND_TIMEOUT_MS = 200;
/** Limited wait for test decisions: entry creation or flush will not end before fixing. */
const SETTLE_LIMIT_MS = 2_000;

type Loaded = WatchedLoad & { value: string };

let root: string;
let config: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "watched-source-failures-"));
  config = join(root, CONFIG_NAME);
  await writeFile(config, "v1");
  state.behavior = "ok";
  state.watchers = [];
  state.hungStats.clear();
  state.slowStats.clear();
  state.pendingStats = [];
  state.statCalls = [];
});
afterEach(async () => {
  state.behavior = "ok";
  state.hungStats.clear();
  releaseStats();
  await rm(root, { recursive: true, force: true });
});

function releaseStats(): void {
  for (const release of state.pendingStats.splice(0)) release();
}

function watchFailure(): Error {
  return Object.assign(new Error("UNKNOWN: unknown error, watch"), { code: "UNKNOWN" });
}

function loggerOf() {
  const warn = vi.fn();
  const logger: Logger = {
    debug: vi.fn(),
    info: vi.fn(),
    warn,
    error: vi.fn(),
    child: () => logger,
  };
  return { logger, warn };
}

function load(): Promise<Loaded> {
  return readFile(config, "utf8").then((value) => ({
    value,
    files: new Set([config]),
    commit: () => {},
  }));
}

function anchored(anchor: string) {
  return state.watchers.filter((watcher) => watcher.anchor === anchor);
}

async function settlesWithin<T>(promise: Promise<T>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), SETTLE_LIMIT_MS);
  });
  try {
    return await Promise.race([promise.then(() => true), limit]);
  } finally {
    clearTimeout(timer);
  }
}

it.each(["error-after-ready", "event-then-error"] as const)(
  "stops rebinding after two failures (%s) so entry creation and flush return",
  async (behavior) => {
    state.behavior = behavior;
    const { logger, warn } = loggerOf();
    const pending = (async () => {
      const entry = await createWatchedEntry({
        load,
        bounds: [root],
        label: "MCP configuration",
        logger,
      });
      await entry.flush();
      return entry;
    })();
    try {
      expect(await settlesWithin(pending)).toBe(true);
      const entry = await pending;
      const watchers = state.watchers.length;
      // After being ready for the first time, an error is reported and the system is bound again, and the second time it is stopped: exactly 2, and the degradation that stops once it fails will also be stopped.
      expect(watchers).toBe(2);
      // After stopping listening, flush will still re-read in full: the new session will read the latest configuration and no new watcher will be created.
      await writeFile(config, "v2");
      await entry.flush();
      expect(entry.current().value).toBe("v2");
      expect(state.watchers).toHaveLength(watchers);
      expect(warn).toHaveBeenCalledWith(STOP_MESSAGE, expect.objectContaining({ path: root }));
    } finally {
      // The loop before repair will not converge until the subsequent watcher succeeds; close the entry after releasing it, so as not to leave the loop to subsequent use cases.
      state.behavior = "ok";
      (await pending).close();
    }
  },
);

it("stops after two failures before ready and later flushes create no watcher", async () => {
  state.behavior = "error-before-ready";
  const { logger, warn } = loggerOf();
  const entry = await createWatchedEntry({
    load,
    bounds: [root],
    label: "MCP configuration",
    logger,
  });
  try {
    expect(anchored(root)).toHaveLength(2);
    expect(warn).toHaveBeenCalledWith(STOP_MESSAGE, expect.objectContaining({ path: root }));
    // Although the error reporting before repair is not scheduled, a watcher will be rebuilt every time the disk is read, which will inevitably fail.
    await entry.flush();
    await entry.flush();
    expect(anchored(root)).toHaveLength(2);
  } finally {
    entry.close();
  }
});

it("recovers from a single failure once the stable watcher saw a file event", async () => {
  const { logger, warn } = loggerOf();
  const entry = await createWatchedEntry({
    load,
    bounds: [root],
    label: "MCP configuration",
    logger,
  });
  try {
    const first = state.watchers.at(-1)!;
    first.emit("error", watchFailure());
    await entry.flush();
    const second = state.watchers.at(-1)!;
    expect(second).not.toBe(first);
    expect(second.closed).toBe(false);

    // A valid event is received after a disk read submission, indicating that monitoring has been restored and the failure record is cleared.
    second.emit("raw", "change", CONFIG_NAME, { watchedPath: root });
    second.emit("error", watchFailure());
    await entry.flush();
    const third = state.watchers.at(-1)!;
    expect(third).not.toBe(second);
    expect(third.closed).toBe(false);
    expect(warn).not.toHaveBeenCalledWith(STOP_MESSAGE, expect.anything());

    // If there is no event, an error is reported again, which is counted as the second failure of the same identity.
    third.emit("error", watchFailure());
    await entry.flush();
    expect(state.watchers.at(-1)).toBe(third);
    expect(warn).toHaveBeenCalledWith(STOP_MESSAGE, expect.objectContaining({ path: root }));
  } finally {
    entry.close();
  }
});

it("watches a recreated directory again after its old identity stopped", async () => {
  state.behavior = "error-before-ready";
  const skills = join(root, "skills");
  await mkdir(skills);
  const entry = await createWatchedEntry({
    load: async () => ({ files: new Set<string>(), directories: new Set([skills]), commit() {} }),
    bounds: [root],
    childName: () => true,
    label: "Skill catalog",
  });
  try {
    expect(anchored(skills)).toHaveLength(2);
    // Create a new directory first and then replace it to ensure that the inodes are different; rebuilding immediately after deletion may reuse the same inode.
    const replacement = join(root, "skills.next");
    await mkdir(replacement);
    await rm(skills, { recursive: true });
    await rename(replacement, skills);
    state.behavior = "ok";
    await entry.flush();
    expect(anchored(skills)).toHaveLength(3);
    expect(anchored(skills).at(-1)!.closed).toBe(false);
  } finally {
    entry.close();
  }
});

it("retries watching after every view is released and the entry is created again", async () => {
  state.behavior = "error-before-ready";
  const { logger } = loggerOf();
  const registry = createRefcountedRegistry<
    { root: string },
    WatchedEntry<Loaded>,
    { entry: WatchedEntry<Loaded>; release: () => void }
  >({
    label: "MCP configuration",
    key: (options) => options.root,
    create: () => createWatchedEntry({ load, bounds: [root], label: "MCP configuration", logger }),
    view: (entry, _options, release) => ({ entry, release }),
  });
  try {
    const first = await registry.acquire({ root });
    expect(anchored(root)).toHaveLength(2);

    // When reusing entries, flush will still re-read them in full: stop listening to the directory, and new sessions will also read the latest configuration.
    await writeFile(config, "v2");
    const second = await registry.acquire({ root });
    expect(second.entry).toBe(first.entry);
    expect(second.entry.current().value).toBe("v2");
    expect(anchored(root)).toHaveLength(2);

    // The failure record follows the entry; the entry is closed after the last view is released, and the listener is retried when it is rebuilt.
    first.release();
    second.release();
    state.behavior = "ok";
    const third = await registry.acquire({ root });
    expect(third.entry).not.toBe(first.entry);
    expect(anchored(root)).toHaveLength(3);
    expect(anchored(root).at(-1)!.closed).toBe(false);
    third.release();
  } finally {
    registry.close();
  }
});

/** Timing and waiting for entry creation; it will not return before repairing, the limited wait judgment fails, and the hung entries will not be left for subsequent use cases. */
async function timedCreate(options: Parameters<typeof createWatchedEntry<Loaded>>[0]) {
  const started = performance.now();
  const pending = createWatchedEntry(options).then((entry) => ({
    entry,
    elapsed: performance.now() - started,
  }));
  expect(await settlesWithin(pending)).toBe(true);
  return pending;
}

it("trips the breaker when a watcher never becomes ready within the default deadline", async () => {
  state.behavior = "never";
  const { logger, warn } = loggerOf();
  const { entry, elapsed } = await timedCreate({
    load,
    bounds: [root],
    label: "MCP configuration",
    logger,
  });
  try {
    // Production does not inject: wait up to about 1 second longer for a binding.
    expect(elapsed).toBeGreaterThanOrEqual(WATCH_BIND_TIMEOUT_MS - 50);
    expect(elapsed).toBeLessThan(WATCH_BIND_TIMEOUT_MS * 2);
    expect(warn).toHaveBeenCalledWith(TIMEOUT_MESSAGE, expect.objectContaining({ path: root }));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(anchored(root)).toHaveLength(1);
    expect(anchored(root)[0]!.closed).toBe(true);

    // After the circuit is broken, flush will no longer create a watcher, but will still re-read in full: the new session will read the latest configuration.
    await writeFile(config, "v2");
    await entry.flush();
    expect(entry.current().value).toBe("v2");
    expect(anchored(root)).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(1);
  } finally {
    entry.close();
  }
});

it("trips the breaker when stat of an anchor hangs and never stats it again", async () => {
  state.hungStats.set(root, 0);
  const { logger, warn } = loggerOf();
  const { entry, elapsed } = await timedCreate({
    load,
    bounds: [root],
    label: "MCP configuration",
    logger,
    bindTimeoutMs: SHORT_BIND_TIMEOUT_MS,
  });
  try {
    expect(elapsed).toBeLessThan(SHORT_BIND_TIMEOUT_MS * 2);
    expect(warn).toHaveBeenCalledWith(TIMEOUT_MESSAGE, expect.objectContaining({ path: root }));
    expect(state.statCalls.filter((path) => path === root)).toHaveLength(1);
    expect(state.watchers).toHaveLength(0);

    // Late stat results are discarded; subsequent bindings skip the anchor points of the timeout mark, no more stat, and no watcher is created.
    releaseStats();
    await writeFile(config, "v2");
    await entry.flush();
    expect(entry.current().value).toBe("v2");
    expect(state.statCalls.filter((path) => path === root)).toHaveLength(1);
    expect(state.watchers).toHaveLength(0);
    expect(warn).toHaveBeenCalledTimes(1);
  } finally {
    entry.close();
  }
});

it("bounds the total wait by one deadline when several anchors hang", async () => {
  state.behavior = "never";
  const names = ["a", "b", "c", "d", "e"];
  const skills = names.map((name) => join(root, name));
  for (const directory of skills) await mkdir(directory);
  const { logger, warn } = loggerOf();
  const { entry, elapsed } = await timedCreate({
    load: async () => ({
      value: "",
      files: new Set<string>(),
      directories: new Set(skills),
      commit() {},
    }),
    bounds: [root],
    childName: () => true,
    label: "MCP configuration",
    logger,
    bindTimeoutMs: SHORT_BIND_TIMEOUT_MS,
  });
  try {
    // All anchor points share a deadline: the total wait does not accumulate with the number of anchor points (waiting for 5 anchor points one by one will be 5 times).
    expect(elapsed).toBeLessThan(SHORT_BIND_TIMEOUT_MS * 2);
    for (const directory of skills)
      expect(warn).toHaveBeenCalledWith(
        TIMEOUT_MESSAGE,
        expect.objectContaining({ path: directory }),
      );
    expect(warn).toHaveBeenCalledTimes(skills.length);
    expect(state.watchers.every((watcher) => watcher.closed)).toBe(true);

    const created = state.watchers.length;
    await entry.flush();
    expect(state.watchers).toHaveLength(created);
  } finally {
    entry.close();
  }
});

it("keeps live updates for directories that bind before the deadline", async () => {
  const { logger, warn } = loggerOf();
  const { entry } = await timedCreate({
    load,
    bounds: [root],
    label: "MCP configuration",
    logger,
    bindTimeoutMs: SHORT_BIND_TIMEOUT_MS,
  });
  try {
    const watcher = anchored(root).at(-1)!;
    expect(watcher.closed).toBe(false);
    const refreshed = new Promise<void>((resolve) => entry.listen(resolve));
    await writeFile(config, "v2");
    watcher.emit("raw", "change", CONFIG_NAME, { watchedPath: root });
    expect(await settlesWithin(refreshed)).toBe(true);
    expect(entry.current().value).toBe("v2");
    expect(anchored(root)).toHaveLength(1);
    expect(warn).not.toHaveBeenCalled();
  } finally {
    entry.close();
  }
});

it("keeps healthy watchers that the deadline skipped when another anchor's stat hangs", async () => {
  const slow = join(root, "a");
  const healthy = join(root, "b");
  for (const directory of [slow, healthy]) await mkdir(directory);
  const { logger, warn } = loggerOf();
  const { entry } = await timedCreate({
    load: async () => ({
      value: "",
      files: new Set<string>(),
      directories: new Set([slow, healthy]),
      commit() {},
    }),
    bounds: [root],
    childName: () => true,
    label: "MCP configuration",
    logger,
    bindTimeoutMs: SHORT_BIND_TIMEOUT_MS,
  });
  try {
    expect(anchored(slow)).toHaveLength(1);
    expect(anchored(healthy)).toHaveLength(1);
    // After both directories have been monitored stably, a's stat begins to hang; a is ranked in front of b, and b has no time to perform stat this round.
    state.hungStats.set(slow, state.statCalls.filter((path) => path === slow).length);
    await entry.flush();
    // Once the deadline before repair has passed, b is also disconnected, the normal watcher is turned off, and it no longer monitors.
    expect(anchored(slow)[0]!.closed).toBe(true);
    expect(anchored(healthy)).toHaveLength(1);
    expect(anchored(healthy)[0]!.closed).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(TIMEOUT_MESSAGE, expect.objectContaining({ path: slow }));

    // Next round: Stuck a no longer stats, b stats as usual and continues to monitor.
    await entry.flush();
    expect(anchored(healthy)).toHaveLength(1);
    expect(anchored(healthy)[0]!.closed).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  } finally {
    entry.close();
  }
});

/** Register multiple configuration files in the same directory: they are all anchored on the root (project-level configuration files are usually anchored on the workspace). */
function loadSharingAnchor(): Promise<Loaded> {
  return load().then((loaded) => ({
    ...loaded,
    files: new Set([config, join(root, "b.json"), join(root, "c.json"), join(root, "d.json")]),
  }));
}

function rootStats(): number {
  return state.statCalls.filter((path) => path === root).length;
}

it("stats a shared anchor once per bind so a slow but healthy directory keeps watching", async () => {
  // A single stat is less than the deadline, and the cumulative wait for each stat of the four targets exceeds the deadline.
  state.slowStats.set(root, SHORT_BIND_TIMEOUT_MS * 0.3);
  const { logger, warn } = loggerOf();
  const { entry } = await timedCreate({
    load: loadSharingAnchor,
    bounds: [root],
    label: "MCP configuration",
    logger,
    bindTimeoutMs: SHORT_BIND_TIMEOUT_MS,
  });
  try {
    // Before repair, the same anchor point per target stat timed out for the fourth time, and the healthy directory was disconnected.
    expect(warn).not.toHaveBeenCalled();
    expect(anchored(root)).toHaveLength(1);
    expect(anchored(root)[0]!.closed).toBe(false);
    const before = rootStats();
    await entry.flush();
    expect(rootStats()).toBe(before + 1);
    expect(anchored(root)).toHaveLength(1);
    expect(anchored(root)[0]!.closed).toBe(false);
  } finally {
    entry.close();
  }
});

it("trips a shared anchor once when its stat hangs after succeeding and never stats it again", async () => {
  // The first stat succeeds, then hangs.
  state.hungStats.set(root, 1);
  const { logger, warn } = loggerOf();
  const { entry, elapsed } = await timedCreate({
    load: loadSharingAnchor,
    bounds: [root],
    label: "MCP configuration",
    logger,
    bindTimeoutMs: SHORT_BIND_TIMEOUT_MS,
  });
  try {
    // Before the repair, the identity was obtained first and then timed out in the same round. The timeout mark was overwritten by the identity: 2 warns were recorded for the same anchor point.
    // For the next binding, run stat again, wait for the deadline, and wait for 2 deadlines for entry creation.
    expect(elapsed).toBeLessThan(SHORT_BIND_TIMEOUT_MS * 2);
    expect(warn).toHaveBeenCalledWith(TIMEOUT_MESSAGE, expect.objectContaining({ path: root }));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(state.watchers.every((watcher) => watcher.closed)).toBe(true);

    // After the circuit is broken, flush no longer uses the stat anchor, and no longer waits for the deadline; it still rereads in full.
    const stats = rootStats();
    const watchers = state.watchers.length;
    releaseStats();
    await writeFile(config, "v2");
    const started = performance.now();
    await entry.flush();
    expect(performance.now() - started).toBeLessThan(SHORT_BIND_TIMEOUT_MS);
    expect(entry.current().value).toBe("v2");
    expect(rootStats()).toBe(stats);
    expect(state.watchers).toHaveLength(watchers);
    expect(warn).toHaveBeenCalledTimes(1);
  } finally {
    entry.close();
  }
});
