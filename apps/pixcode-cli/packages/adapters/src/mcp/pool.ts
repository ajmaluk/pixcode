import { mcpConfigKey } from "@pixcode/contracts";
import type {
  Logger,
  McpCallToolOptions,
  McpCallToolRequest,
  McpConnectOptions,
  McpConnectionSnapshot,
  McpPort,
  McpReadResourceRequest,
  McpReadResourceResult,
  McpServerConfig,
  McpServerStatus,
  McpServerToolSnapshot,
  McpToolCallResult,
  McpToolDescriptor,
  McpWaitForServerOptions,
} from "@pixcode/contracts";
import { randomUUID } from "node:crypto";
import type { McpTelemetryTracker } from "./telemetry.js";

const DEFAULT_IDLE_GRACE_MS = 30_000;

export interface CreateMcpAdapterForPoolInput {
  connectionContext: McpConnectionContext;
  config: McpServerConfig;
  serverName: string;
  workingDirectory?: string;
  workspaceKey?: string;
}

export interface McpConnectionContext {
  mcpConnectionId: string;
  mcpIsolation: "session" | "workspace";
  sessionId?: string;
  workspaceKey?: string;
}

export interface McpConnectionPoolOptions {
  createAdapter(input: CreateMcpAdapterForPoolInput): McpPort;
  idleGraceMs?: number;
  logger?: Logger;
  telemetry?: McpTelemetryTracker;
}

export interface McpConnectionPool {
  acquireLease(options?: { leaseId?: string; sessionId?: string }): McpPort;
  close(): Promise<void>;
  stats(): { activeConnections: number; pendingCloseConnections: number };
}

interface PoolEntry {
  adapter: McpPort;
  closeTimer?: ReturnType<typeof setTimeout>;
  connectionContext: McpConnectionContext;
  key: string;
  refs: Set<string>;
  controller: AbortController;
  closing?: Promise<void>;
  serverName: string;
}

export function createMcpConnectionPool(options: McpConnectionPoolOptions): McpConnectionPool {
  const entries = new Map<string, PoolEntry>();
  const idleGraceMs = options.idleGraceMs ?? DEFAULT_IDLE_GRACE_MS;
  const logger = options.logger?.child({ module: "adapters.mcp.pool" });
  let closed = false;
  let leaseSequence = 0;
  const snapshotListeners = new Set<() => void>();
  const notifySnapshot = () => {
    for (const listener of snapshotListeners) {
      // Listeners belong to different sessions: errors in one session cannot interrupt notifications in other sessions, nor can they become uncaught exceptions.
      try {
        listener();
      } catch (error) {
        logger?.error(
          "MCP snapshot listener failed",
          error instanceof Error ? error : new Error(String(error)),
          { event: "mcp.snapshot.listener_failed" },
        );
      }
    }
  };

  const closeEntry = (entry: PoolEntry): Promise<void> => {
    entry.closing ??= (async () => {
      if (entry.closeTimer) clearTimeout(entry.closeTimer);
      entry.closeTimer = undefined;
      if (entries.get(entry.key) === entry) entries.delete(entry.key);
      entry.controller.abort(new Error("MCP connection closed"));
      try {
        await entry.adapter.close();
        logger?.info("MCP pooled connection closed", {
          ...entry.connectionContext,
          event: "mcp.pool.connection.closed",
          mcpServerName: entry.serverName,
          status: "completed",
        });
      } finally {
        options.telemetry?.unregisterConnection({
          connectionId: entry.connectionContext.mcpConnectionId,
        });
      }
    })();
    return entry.closing;
  };
  const closeIdleEntry = (entry: PoolEntry): void => {
    void closeEntry(entry).catch((error: unknown) =>
      logger?.warn("MCP pooled connection close failed", {
        ...entry.connectionContext,
        event: "mcp.pool.connection.close.failed",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  };

  const scheduleClose = (entry: PoolEntry): void => {
    if (entry.closeTimer) return;
    if (idleGraceMs <= 0) {
      closeIdleEntry(entry);
      return;
    }
    entry.closeTimer = setTimeout(() => {
      entry.closeTimer = undefined;
      if (entry.refs.size === 0) closeIdleEntry(entry);
    }, idleGraceMs);
    entry.closeTimer.unref?.();
  };

  const acquireLease = (leaseOptions: { leaseId?: string; sessionId?: string } = {}): McpPort => {
    if (closed) throw new Error("MCP connection pool is closed");
    const leaseId = `${++leaseSequence}:${leaseOptions.leaseId ?? "lease"}`;
    const sessionId = leaseOptions.sessionId?.trim() || undefined;
    const leased = new Map<string, string>();
    const configuredServers = new Map<string, McpServerConfig>();
    const appListeners = new Map<string, Set<{ listener: () => void; off: () => void }>>();
    const invalidateApps = (serverName: string) => {
      const watchers = appListeners.get(serverName);
      appListeners.delete(serverName);
      for (const watcher of watchers ?? []) {
        watcher.off();
        watcher.listener();
      }
    };
    // Resource subscription registered with this lease: serverName → JSON [uri, subscriberKey].
    // Only these keys are unsubscribed when releasing; unsubscribing by session prefix before repairing, the subscription of another lease (overlapping window when reopening) of the same session is also deleted.
    const subscriptions = new Map<string, Set<string>>();
    const releaseSubscriptions = (serverName: string, adapter: McpPort): void => {
      const keys = subscriptions.get(serverName);
      subscriptions.delete(serverName);
      if (!adapter.unsubscribeResource) return;
      for (const item of keys ?? []) {
        const [uri, subscriberKey] = JSON.parse(item) as [string, string];
        void adapter.unsubscribeResource({ serverName, uri, subscriberKey }).catch(() => undefined);
      }
    };
    let leaseClosed = false;
    const leaseShutdown = new AbortController();
    let leaseClose: Promise<void> | undefined;
    const assertOpen = () => {
      if (leaseClosed || closed) throw new Error("MCP session lease is closed");
    };
    const callerSignal = (signal?: AbortSignal) =>
      signal ? AbortSignal.any([leaseShutdown.signal, signal]) : leaseShutdown.signal;
    const wait = async <T>(work: Promise<T>, signal = leaseShutdown.signal): Promise<T> => {
      signal.throwIfAborted();
      let abort: (() => void) | undefined;
      try {
        const value = await Promise.race([
          work,
          new Promise<never>((_, reject) => {
            abort = () => reject(signal.reason);
            signal.addEventListener("abort", abort, { once: true });
          }),
        ]);
        signal.throwIfAborted();
        return value;
      } finally {
        if (abort) signal.removeEventListener("abort", abort);
      }
    };
    const leaseListeners = new Set<() => void>();
    let sessionStartupReported = false;

    const requireEntry = (serverName: string): PoolEntry => {
      assertOpen();
      const key = leased.get(serverName);
      const entry = key ? entries.get(key) : undefined;
      if (!entry) throw new Error(`MCP server is not leased by this session: ${serverName}`);
      return entry;
    };

    const release = (
      serverName: string,
      dispose = false,
      immediate = false,
      closeOnLastRef = false,
    ): Promise<void> | undefined => {
      const key = leased.get(serverName);
      if (!key) return;
      leased.delete(serverName);
      queueMicrotask(notifySnapshot);
      invalidateApps(serverName);
      const entry = entries.get(key);
      if (!entry) return;
      // Before the repair, the old entry could not be traversed after the lease was released, and the registration was leaked together with the remote subscription.
      releaseSubscriptions(serverName, entry.adapter);
      if (!entry.refs.delete(leaseId)) return;
      options.telemetry?.releaseOwner({
        connectionId: entry.connectionContext.mcpConnectionId,
        ownerId: leaseId,
      });
      logger?.info("MCP connection lease released", {
        ...entry.connectionContext,
        event: "mcp.pool.lease.released",
        mcpLeaseId: leaseId,
        mcpServerName: serverName,
        refCount: entry.refs.size,
        ...(sessionId ? { sessionId } : {}),
      });
      if (entry.refs.size === 0) {
        // Configuration removal (dispose): The old configuration is no longer used by any lease and is shut down immediately. Failures are only logged.
        // Explicit disconnection (closeOnLastRef): Immediately terminate the ongoing OAuth/child process and cannot wait for the 30s grace period to end.
        // Lease closure (immediate): The session-isolated connection is released immediately and waits for completion, and the rest are recycled according to the grace period.
        if (dispose) closeIdleEntry(entry);
        else if (closeOnLastRef) return closeEntry(entry);
        else if (immediate && entry.connectionContext.mcpIsolation === "session")
          return closeEntry(entry);
        else scheduleClose(entry);
      }
    };

    const acquire = async (
      serverName: string,
      config: McpServerConfig,
      connectOptions: McpConnectOptions = {},
    ): Promise<McpServerStatus> => {
      assertOpen();
      const signal = callerSignal(connectOptions.signal);
      signal.throwIfAborted();
      const key = connectionKey({
        config,
        connectOptions,
        leaseId,
        serverName,
      });
      const previousKey = leased.get(serverName);
      let entry = entries.get(key);
      let ownerAdded = false;
      if (entry) {
        if (entry.closeTimer) clearTimeout(entry.closeTimer);
        entry.closeTimer = undefined;
        const previousRefCount = entry.refs.size;
        entry.refs.add(leaseId);
        ownerAdded = entry.refs.size !== previousRefCount;
      } else {
        // In the past, the logs of pool, adapter and stdio PID did not have stable correlation keys with each other and could not be retrieved from one
        // session catches up to the actual MCP child process. The connection context is fixed when the entry is created, and subsequent leases share the same ID.
        const connectionContext = createConnectionContext({
          config,
          connectOptions,
          sessionId,
        });
        options.telemetry?.registerConnection({
          connectionId: connectionContext.mcpConnectionId,
          isolation: connectionContext.mcpIsolation,
          serverName,
          ...(config.source
            ? {
                source:
                  config.source.kind === "user" || config.source.kind === "workspace"
                    ? "custom"
                    : config.source.kind,
              }
            : {}),
        });
        const adapter = options.createAdapter({
          connectionContext,
          config,
          serverName,
          workingDirectory: connectOptions.workingDirectory,
          ...(connectOptions.workspaceKey ? { workspaceKey: connectOptions.workspaceKey } : {}),
        });
        // The connection belongs to the pool and cannot inherit the closing signal of the first session, otherwise other leases will be terminated.
        const controller = new AbortController();
        adapter.onSnapshotChanged?.(notifySnapshot);
        entry = {
          adapter,
          controller,
          connectionContext,
          key,
          refs: new Set([leaseId]),
          serverName,
        };
        entries.set(key, entry);
        ownerAdded = true;
        logger?.info("MCP pooled connection created", {
          ...connectionContext,
          event: "mcp.pool.connection.created",
          mcpServerName: serverName,
          transport: config.type,
        });
      }
      if (previousKey && previousKey !== key) {
        invalidateApps(serverName);
        const previous = entries.get(previousKey);
        if (previous) {
          releaseSubscriptions(serverName, previous.adapter);
          if (previous.refs.delete(leaseId)) {
            options.telemetry?.releaseOwner({
              connectionId: previous.connectionContext.mcpConnectionId,
              ownerId: leaseId,
            });
            logger?.info("MCP connection lease released", {
              ...previous.connectionContext,
              event: "mcp.pool.lease.released",
              mcpLeaseId: leaseId,
              mcpServerName: serverName,
              refCount: previous.refs.size,
              ...(sessionId ? { sessionId } : {}),
            });
            if (previous.refs.size === 0) void closeEntry(previous);
          }
        }
      }
      leased.set(serverName, key);
      queueMicrotask(notifySnapshot);
      if (ownerAdded) {
        options.telemetry?.acquireOwner({
          connectionId: entry.connectionContext.mcpConnectionId,
          ownerId: leaseId,
          ...(sessionId ? { sessionId } : {}),
        });
      }
      if (previousKey !== key) {
        // The workspace isolation connection will be shared by multiple sessions, and the first session cannot be recorded as the only owner;
        // Recording the lease life cycle separately can accurately express the many-to-one relationship.
        logger?.info("MCP connection lease acquired", {
          ...entry.connectionContext,
          event: "mcp.pool.lease.acquired",
          mcpLeaseId: leaseId,
          mcpServerName: serverName,
          refCount: entry.refs.size,
          ...(sessionId ? { sessionId } : {}),
        });
      }
      // The lease is submitted first; each wait is directly handed over to the connection owner, and the first caller's budget or cancellation results cannot be reused.
      // Closing the session or canceling the caller will only end this wait. The connection task still belongs to the adapter and does not affect other leases sharing the connection.
      return await wait(
        entry.adapter.connectServer(serverName, config, { ...connectOptions, signal }),
        signal,
      );
    };

    const snapshot = async (): Promise<McpConnectionSnapshot> => {
      assertOpen();
      const statuses: Record<string, McpServerStatus> = {};
      const tools: McpToolDescriptor[] = [];
      for (const [serverName, key] of leased) {
        const entry = entries.get(key);
        if (!entry) continue;
        const status = (await entry.adapter.status())[serverName];
        if (status) statuses[serverName] = status;
        tools.push(...(await entry.adapter.listTools()));
      }
      assertOpen();
      if (sessionId && !sessionStartupReported) {
        sessionStartupReported = true;
        const enabledServers = [...configuredServers].filter(
          ([, config]) => config.enabled !== false,
        );
        const connectedCount = enabledServers.filter(
          ([serverName]) => statuses[serverName]?.status === "connected",
        ).length;
        options.telemetry?.recordSessionStartup({
          configuredCount: enabledServers.length,
          connectedCount,
          failedCount: enabledServers.length - connectedCount,
          processCount: enabledServers.filter(
            ([serverName, config]) =>
              config.type === "stdio" && statuses[serverName]?.status === "connected",
          ).length,
          sessionId,
        });
      }
      return { statuses, tools };
    };

    // Reason for fix: App connection identities must have only one format. waitForAppConnection once directly returned the original snapshot of the adapter,
    // appConnectionSnapshot has a lease connection prefix; when the MCP App is opened, it compares the two identities and connects through the pool
    // It is always judged as "connection unavailable" (Windows E2E plug-in sandbox handshake failed, two identities are visible in the log).
    const toLeaseSnapshot = (
      entry: PoolEntry,
      snapshot: { identity: string; generation: number } | null | undefined,
    ) =>
      snapshot
        ? {
            ...snapshot,
            identity: `${entry.connectionContext.mcpConnectionId}:${snapshot.identity}`,
          }
        : null;

    return {
      async waitForAppConnection(serverName) {
        const key = leased.get(serverName);
        if (!key) return null;
        const entry = entries.get(key);
        if (!entry) return null;
        // The connection task belongs to the connection record of the adapter; reconnection within the same entry is determined by the adapter according to the connection generation.
        try {
          const source = entry.adapter.waitForAppConnection
            ? await wait(entry.adapter.waitForAppConnection(serverName))
            : (entry.adapter.appConnectionSnapshot?.(serverName) ?? null);
          // The shared connection may still be held by other sessions; waiting for the end of the session cannot revive the lease that has been released or changed sources.
          return !leaseClosed && leased.get(serverName) === key && entries.get(key) === entry
            ? toLeaseSnapshot(entry, source)
            : null;
        } catch (error) {
          if (leaseClosed) return null;
          throw error;
        }
      },
      onSnapshotChanged(listener) {
        snapshotListeners.add(listener);
        leaseListeners.add(listener);
        return () => {
          snapshotListeners.delete(listener);
          leaseListeners.delete(listener);
        };
      },
      appConnectionSnapshot(serverName) {
        const key = leased.get(serverName);
        const entry = key ? entries.get(key) : undefined;
        return entry ? toLeaseSnapshot(entry, entry.adapter.appConnectionSnapshot?.(serverName)) : null;
      },
      onAppConnectionInvalidated(serverName, listener) {
        const entry = requireEntry(serverName);
        const watchers = appListeners.get(serverName) ?? new Set();
        const watcher = {
          listener,
          off: entry.adapter.onAppConnectionInvalidated?.(serverName, listener) ?? (() => {}),
        };
        watchers.add(watcher);
        appListeners.set(serverName, watchers);
        return () => {
          watcher.off();
          watchers.delete(watcher);
          if (!watchers.size) appListeners.delete(serverName);
        };
      },
      async callTool(
        request: McpCallToolRequest,
        callOptions?: McpCallToolOptions,
      ): Promise<McpToolCallResult> {
        const entry = requireEntry(request.serverName);
        const signal = callerSignal(callOptions?.signal);
        if (!callOptions?.appConnection)
          return await entry.adapter.callTool(request, {
            ...callOptions,
            signal,
            // Other sessions can continue to hold connections, but cannot replay calls for this lease that has been released.
            retryAllowed: () =>
              leased.get(request.serverName) === entry.key &&
              entries.get(entry.key) === entry &&
              callOptions?.retryAllowed?.() !== false,
          });
        const current = entry.adapter.appConnectionSnapshot?.(request.serverName);
        // When the adapter is re-created with the same configuration, the generation can be counted from the beginning, and the pool entry identity must be fixed at the same time.
        if (
          !current ||
          `${entry.connectionContext.mcpConnectionId}:${current.identity}` !==
            callOptions.appConnection.identity ||
          current.generation !== callOptions.appConnection.generation
        )
          throw new Error("MCP App connection changed");
        return await entry.adapter.callTool(request, {
          ...callOptions,
          signal,
          appConnection: current,
        });
      },
      async readResource(
        request: McpReadResourceRequest,
        callOptions?: McpCallToolOptions,
      ): Promise<McpReadResourceResult> {
        const adapter = requireEntry(request.serverName).adapter;
        if (!adapter.readResource) {
          throw new Error(`MCP adapter does not support resources: ${request.serverName}`);
        }
        return await adapter.readResource(request, {
          ...callOptions,
          signal: callerSignal(callOptions?.signal),
        });
      },
      // The resource list and subscription pass through the adapter of the same entry; the registration table is in the adapter (connection layer) and is shared by multiple sessions.
      async listResources(request, callOptions) {
        const adapter = requireEntry(request.serverName).adapter;
        if (!adapter.listResources) {
          throw new Error(`MCP adapter does not support resources: ${request.serverName}`);
        }
        return await adapter.listResources(request, {
          ...callOptions,
          signal: callerSignal(callOptions?.signal),
        });
      },
      async listResourceTemplates(request, callOptions) {
        const adapter = requireEntry(request.serverName).adapter;
        if (!adapter.listResourceTemplates) {
          throw new Error(`MCP adapter does not support resources: ${request.serverName}`);
        }
        return await adapter.listResourceTemplates(request, {
          ...callOptions,
          signal: callerSignal(callOptions?.signal),
        });
      },
      async subscribeResource(request, callOptions) {
        const adapter = requireEntry(request.serverName).adapter;
        if (!adapter.subscribeResource) {
          throw new Error(`MCP adapter does not support resources: ${request.serverName}`);
        }
        // Register first: The lease is released while the subscription is still in progress, and the waiting registration must be unsubscribed. It will not be deleted if it fails:
        // Unsubscribing to a key that does not exist does not send a request, and multiple registrations are harmless; deletion will miss the successful concurrent subscription of the same key.
        const keys = subscriptions.get(request.serverName) ?? new Set<string>();
        subscriptions.set(
          request.serverName,
          keys.add(JSON.stringify([request.uri, request.subscriberKey])),
        );
        await adapter.subscribeResource(request, {
          ...callOptions,
          signal: callerSignal(callOptions?.signal),
        });
      },
      async unsubscribeResource(request, callOptions) {
        const adapter = requireEntry(request.serverName).adapter;
        subscriptions
          .get(request.serverName)
          ?.delete(JSON.stringify([request.uri, request.subscriberKey]));
        if (!adapter.unsubscribeResource) return;
        await adapter.unsubscribeResource(request, {
          ...callOptions,
          signal: callerSignal(callOptions?.signal),
        });
      },
      async unsubscribeResourcesBySubscriber(prefix) {
        for (const keys of subscriptions.values())
          for (const item of keys)
            if ((JSON.parse(item) as [string, string])[1].startsWith(prefix)) keys.delete(item);
        let released = 0;
        const seen = new Set<string>();
        for (const key of leased.values()) {
          if (seen.has(key)) continue;
          seen.add(key);
          const adapter = entries.get(key)?.adapter;
          if (adapter?.unsubscribeResourcesBySubscriber) {
            released += await adapter.unsubscribeResourcesBySubscriber(prefix);
          }
        }
        return released;
      },
      close(): Promise<void> {
        leaseClosed = true;
        leaseShutdown.abort(new Error("MCP session lease closed"));
        for (const listener of leaseListeners) snapshotListeners.delete(listener);
        leaseListeners.clear();
        leaseClose ??= Promise.allSettled(
          [...leased.keys()].map((name) => release(name, false, true)),
        ).then((results) => {
          const errors = results.flatMap((result) =>
            result.status === "rejected" ? [result.reason] : [],
          );
          if (errors.length) throw new AggregateError(errors, "MCP lease cleanup failed");
        });
        return leaseClose;
      },
      async connectConfiguredServers(
        servers: Record<string, McpServerConfig>,
        connectOptions: McpConnectOptions = {},
      ): Promise<McpConnectionSnapshot> {
        assertOpen();
        callerSignal(connectOptions.signal).throwIfAborted();
        configuredServers.clear();
        for (const [serverName, config] of Object.entries(servers)) {
          configuredServers.set(serverName, config);
        }
        const configuredNames = new Set(Object.keys(servers));
        for (const serverName of [...leased.keys()]) {
          if (!configuredNames.has(serverName)) release(serverName, true);
        }
        await Promise.all(
          Object.entries(servers).map(([serverName, config]) =>
            acquire(serverName, config, connectOptions),
          ),
        );
        callerSignal(connectOptions.signal).throwIfAborted();
        return await wait(snapshot(), callerSignal(connectOptions.signal));
      },
      async connectServer(
        serverName: string,
        config: McpServerConfig,
        connectOptions: McpConnectOptions = {},
      ): Promise<McpServerStatus> {
        return await acquire(serverName, config, connectOptions);
      },
      async disconnectServer(serverName: string): Promise<McpServerStatus | undefined> {
        const key = leased.get(serverName);
        const entry = key ? entries.get(key) : undefined;
        const status = entry ? (await entry.adapter.status())[serverName] : undefined;
        await release(serverName, false, false, true);
        return status
          ? {
              ...status,
              status: "disconnected",
              toolCount: 0,
              updatedAt: new Date().toISOString(),
            }
          : undefined;
      },
      async listTools(): Promise<McpToolDescriptor[]> {
        return (await snapshot()).tools;
      },
      getToolSnapshot(): Record<string, McpServerToolSnapshot> {
        const result: Record<string, McpServerToolSnapshot> = {};
        for (const [serverName, key] of leased) {
          const entry = entries.get(key);
          if (!entry) continue;
          const adapterSnapshot = entry.adapter.getToolSnapshot();
          const current = adapterSnapshot[serverName];
          if (current) {
            // Version number with connection ID: After the server with the same name is replaced with a new pooled connection, the version will not conflict with the old connection.
            result[serverName] = current.toolsVersion
              ? {
                  ...current,
                  toolsVersion: `${entry.connectionContext.mcpConnectionId}:${current.toolsVersion}`,
                }
              : current;
          }
        }
        return result;
      },
      async waitForServer(
        serverName: string,
        waitOptions: McpWaitForServerOptions,
      ): Promise<{ timedOut: boolean }> {
        waitOptions.signal?.throwIfAborted();
        const key = leased.get(serverName);
        const entry = key ? entries.get(key) : undefined;
        if (!entry) return { timedOut: false };
        return (
          (await entry.adapter.waitForServer?.(serverName, waitOptions)) ?? { timedOut: false }
        );
      },
      async refreshAuthorizedServers(refreshOptions?: {
        timeoutMs?: number;
        signal?: AbortSignal;
      }): Promise<void> {
        const signal = callerSignal(refreshOptions?.signal);
        signal.throwIfAborted();
        const seen = new Set<string>();
        const pending: Array<Promise<void>> = [];
        for (const key of leased.values()) {
          if (seen.has(key)) continue;
          seen.add(key);
          const entry = entries.get(key);
          if (entry?.adapter.refreshAuthorizedServers) {
            pending.push(
              entry.adapter.refreshAuthorizedServers({
                ...refreshOptions,
                signal,
              }),
            );
          }
        }
        if (pending.length > 0) {
          await Promise.all(pending);
        }
      },
      async pingServer(serverName: string, pingOptions?: { timeoutMs?: number }): Promise<boolean> {
        const key = leased.get(serverName);
        const entry = key ? entries.get(key) : undefined;
        if (!entry) return false;
        return (await entry.adapter.pingServer?.(serverName, pingOptions)) ?? true;
      },
      async status(): Promise<Record<string, McpServerStatus>> {
        return (await snapshot()).statuses;
      },
    };
  };

  return {
    acquireLease,
    async close(): Promise<void> {
      closed = true;
      const pending = [...entries.values()];
      entries.clear();
      await Promise.all(pending.map(closeEntry));
    },
    stats() {
      return {
        activeConnections: entries.size,
        pendingCloseConnections: [...entries.values()].filter((entry) => entry.refs.size === 0)
          .length,
      };
    },
  };
}

function createConnectionContext(input: {
  config: McpServerConfig;
  connectOptions: McpConnectOptions;
  sessionId?: string;
}): McpConnectionContext {
  const mcpIsolation = input.config.isolation === "workspace" ? "workspace" : "session";
  const workspaceKey = resolveWorkspaceKey(input.connectOptions);
  return {
    mcpConnectionId: randomUUID(),
    mcpIsolation,
    ...(workspaceKey ? { workspaceKey } : {}),
    ...(mcpIsolation === "session" && input.sessionId ? { sessionId: input.sessionId } : {}),
  };
}

function resolveWorkspaceKey(connectOptions: McpConnectOptions): string | undefined {
  return (
    connectOptions.workspaceIdentity?.trim() || connectOptions.workingDirectory?.trim() || undefined
  );
}

function connectionKey(input: {
  config: McpServerConfig;
  connectOptions: McpConnectOptions;
  leaseId: string;
  serverName: string;
}): string {
  // Default session isolation; only stateless servers with explicitly declared workspaces are allowed to be reused across sessions.
  // Shares are grouped by working directory (cwd of the stdio process); session keys also go into the group because the adapter fixes the key when it is created,
  // If sessions with different keys under the same cwd (for example, the managed worktree directory is added as a separate project) reuse the connection, the official MCP
  // Authorization headers are routed by the key of the first session (MR !3520 review SG-01).
  const scope =
    input.config.isolation === "workspace"
      ? [
          resolveWorkspaceKey(input.connectOptions) ?? "",
          input.connectOptions.workspaceKey ?? "",
        ].join("\u0000")
      : input.leaseId;
  return [input.serverName, scope, mcpConfigKey(input.config)].join("\u0000");
}
