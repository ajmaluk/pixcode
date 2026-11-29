/**
 * live-config-watch Standard call example: a domain loader receives a process-level registry superior.
 */
import { createRefcountedRegistry, createWatchedEntry } from "./watched-source.js";
import type { WatchedLoad } from "./contract.js";

interface ExampleLoad extends WatchedLoad {
  value: string;
}

export function exampleLiveConfigWatch(load: () => Promise<ExampleLoad>) {
  return createRefcountedRegistry({
    label: "Example source",
    key: (options: { root: string }) => options.root,
    // Read and register all dependent files and directories each time; commit only when adopted.
    create: (options) => createWatchedEntry({ load, bounds: [options.root], label: "Example" }),
    view: (entry, _options, release) => ({ read: () => entry.current().value, close: release }),
  });
}
