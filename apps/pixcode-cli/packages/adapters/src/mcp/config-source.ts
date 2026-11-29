import { createHash } from "node:crypto";
import { dirname } from "node:path";
import type {
  Logger,
  McpConfigurationSnapshot,
  McpConfigurationSource,
  McpServerConfig,
} from "@pixcode/contracts";
import { mcpConfigKey } from "@pixcode/contracts";
import {
  createMcpConfigurationLoader,
  type McpConfigurationLoaderOptions,
} from "./config-loader.js";
import {
  createRefcountedRegistry,
  createWatchedEntry,
  WATCHED_SOURCE_DEBOUNCE_MS,
  type WatchedEntry,
} from "../watch/watched-source.js";

/** A save often generates multiple raw / all events; tail debounce combines them into one disk read. */
export const MCP_CONFIG_EVENT_DEBOUNCE_MS = WATCHED_SOURCE_DEBOUNCE_MS;

export interface McpConfigurationSourceOptions extends McpConfigurationLoaderOptions {
  /** Each session's own shaping (built-in server, computerUse, explicit enabled, broker); must be copied and modified. */
  prepare?(
    servers: Record<string, McpServerConfig>,
    pluginServers: Record<string, McpServerConfig>,
    enabled: boolean,
  ): McpConfigurationSnapshot;
}

export interface McpConfigSourceRegistry {
  /** The same session entered in the same process shares a set of watchers and disk reading results; each time a view that can be released idempotently is returned. */
  acquire(options: McpConfigurationSourceOptions): Promise<McpConfigurationSource>;
  /** Force all entries to be closed when the process exits; subsequent view releases that are late do nothing. */
  close(): void;
}

type LoadedConfiguration = Awaited<
  ReturnType<ReturnType<typeof createMcpConfigurationLoader>["load"]>
>;

type SharedConfigEntry = WatchedEntry<LoadedConfiguration>;

/** Configuration source of a single caller (TUI, headless, test): private registry, all resources are closed when the view is released. */
export async function createDynamicMcpConfigSource(
  options: McpConfigurationSourceOptions,
): Promise<McpConfigurationSource> {
  return createMcpConfigSourceRegistry().acquire(options);
}

/**
 * The key and loader input are taken from the same options and have the same coverage. Set is first converted into an ordered array: handed directly to
 * mcpConfigKey is always "{}". Only the official root directory is used by the loader. Contains the original value of env, only the hash is retained.
 */
function sourceKey(options: McpConfigurationLoaderOptions): string {
  const byKey = ([left]: [string, unknown], [right]: [string, unknown]) =>
    left < right ? -1 : left > right ? 1 : 0;
  return createHash("sha256")
    .update(
      JSON.stringify([
        options.configPaths,
        options.userConfigPath ?? null,
        Object.entries(options.fallbackPaths ?? {}).toSorted(byKey),
        options.pluginStorageRoot,
        // Reason for fix: Trusted project directory plugins are also loader inputs. When there is only the official root directory in the key, trust the ones created before and after
        // Sessions share the same source, and new sessions after trusting still cannot get the plug-in's MCP and skills (WPL-014 runtime log confirmation).
        options.pluginRoots
          .filter((root) => root.source === "official" || root.workspaceTrust?.state === "trusted")
          .map((root) => [
            root.rootPath,
            root.marketplace,
            root.workspaceTrust?.state === "trusted" ? root.workspaceTrust.declarationDigest : null,
          ]),
        mcpConfigKey(options.explicitServers),
        options.workingDirectory,
        Object.entries(options.env ?? process.env).toSorted(byKey),
        [...(options.defaultEnabledPlugins ?? [])].toSorted(),
      ]),
    )
    .digest("hex");
}

export function createMcpConfigSourceRegistry(
  registryOptions: { logger?: Logger } = {},
): McpConfigSourceRegistry {
  return createRefcountedRegistry<
    McpConfigurationSourceOptions,
    SharedConfigEntry,
    McpConfigurationSource
  >({
    label: "MCP configuration source",
    key: ({ prepare: _prepare, ...loaderOptions }) => sourceKey(loaderOptions),
    // Reason for fix: Item outlives the session that creates it; having prepare closure makes the session's app scope unrecyclable.
    create: ({ prepare: _prepare, ...loaderOptions }) =>
      createSharedConfigEntry({
        ...loaderOptions,
        logger: registryOptions.logger ?? loaderOptions.logger,
      }),
    view: (entry, options, release) =>
      createConfigView(entry, options.prepare, release, options.logger),
  });
}

function createConfigView(
  entry: SharedConfigEntry,
  prepare: McpConfigurationSourceOptions["prepare"],
  release: () => void,
  logger: Logger | undefined,
): McpConfigurationSource {
  const snapshot = () => {
    const loaded = entry.current();
    return prepare
      ? prepare(loaded.configuration.servers, loaded.pluginServers, loaded.configuration.enabled)
      : loaded.configuration;
  };
  let current = snapshot();
  let currentKey = mcpConfigKey(current);
  let closed = false;
  const listeners = new Set<() => void>();
  // Items are notified for each adoption; views with unchanged content are not notified of the session to avoid redundant reconciliation.
  const unlisten = entry.listen(() => {
    const next = snapshot();
    const nextKey = mcpConfigKey(next);
    if (nextKey === currentKey) return;
    logger?.debug("MCP configuration snapshot published", {
      serverNames: Object.keys(next.servers),
    });
    current = next;
    currentKey = nextKey;
    // Traversing copies: Unsubscribing in the callback cannot skip other subscribers.
    for (const listener of Array.from(listeners)) listener();
  });
  return {
    getSnapshot: () => current,
    subscribe(listener) {
      if (closed) return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close() {
      // Once the app is closed, beginShutdown will be executed multiple times; the reference will only be released once.
      if (closed) return;
      closed = true;
      listeners.clear();
      unlisten();
      release();
    },
  };
}

/** First load and subsequent file events only call the same loader; the listener does not parse or merge configuration. */
function createSharedConfigEntry(
  options: McpConfigurationLoaderOptions,
): Promise<SharedConfigEntry> {
  const loader = createMcpConfigurationLoader(options);
  return createWatchedEntry({
    load: () => loader.load(),
    // Missing directories are only anchored upward within these root directories.
    bounds: [
      options.workingDirectory,
      dirname(options.pluginStorageRoot),
      ...(options.userConfigPath ? [dirname(options.userConfigPath)] : []),
    ],
    label: "MCP configuration",
    logger: options.logger,
  });
}
