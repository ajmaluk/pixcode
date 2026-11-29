// SessionsIndexStore registry (reference counting) reused by endpoint + workspaceKey - multi-pane/multi-list
// The foundation of consumer parallel subscription: multiple consumers of the same endpoint and the same workspace share a sessions-index subscription
// (When switching data sources in the sidebar, useGlobalTaskList handles the workspace scope array and cannot adjust hooks by scope.
// Consumers go here). Isomorphic to SessionDataLayer's per-session acquire/release.
// Reuse key plus endpoint dimension - sessions-index of remote shard (web/mobile remote control/SSH workspace)
// Use the agentService proxy of each endpoint. Endpoints with different workspaceKeys cannot share the store.
import type { IPixCodeAgentService } from "@pixcode/services";
import { logger } from "@/logger.js";
import { remoteAgentServiceGeneration } from "@/lib/remoteAgentServiceGeneration.js";
import { findRemoteWorkspaceSessionIdForAgentService } from "@/store/remoteWorkspaceSessionStore.js";
import { createAgentSessionsIndexTransport } from "@/v4/agentSessionsIndexTransport.js";
import { SessionsIndexStore } from "@/v4/sessionsIndexStore.js";

/** The narrow side of agentService required by the registry (= the dependency side of transport, to facilitate test injection). */
export type SessionsIndexAgentService = Pick<
  IPixCodeAgentService,
  | "subscribeSessionsIndexV4"
  | "resyncSessionsIndexV4"
  | "helloConversationV4"
  | "initializeConversationV4"
  | "unsubscribeSessionsIndexV4"
  | "onDynamicSessionsIndexFrame"
  | "onAgentRuntimeRestarted"
>;

interface RegistryEntry {
  key: string;
  agentService: SessionsIndexAgentService;
  agentServiceGeneration: number;
  store: SessionsIndexStore;
  refCount: number;
}

const registry = new Map<string, RegistryEntry>();
const entriesByStore = new WeakMap<SessionsIndexStore, RegistryEntry>();
/** The reported endpoints are inconsistent with the scope; the same scope is acquired repeatedly (re-rendering/multiple consumers) and only one log is left. */
const reportedScopeEndpointMismatches = new Set<string>();

/** Reserved key for native endpoint (same caliber as task list shardKey). */
export const LOCAL_SESSIONS_INDEX_ENDPOINT = "__base__";

export interface SessionsIndexScope {
  /** workspace reuse key (= services resolveWorkspaceKey caliber: workspaceIdentity ?? workspacePath). */
  workspaceKey: string;
  workspacePath: string;
  workspaceIdentity?: string;
  /** Endpoint dimension: remoteSessionId of remote shard; default = native __base__. */
  endpointKey?: string;
}

/**
 * Diagnosis: The endpoint declared by the scope must be consistent with the remote session to which the agentService actually belongs, otherwise the same
 * The remote workspace will be registered as two entries and send two subscriptions to the same topic, while the CLI only retains the same connection/topic.
 * Latest one - the first arriving subscription was silently replaced and the sidebar has since received no frames without any errors. This type of key is inconsistent
 * (For example, Root loses remoteSessionId when the Settings tab is overwritten.) There is no trace of renderer in the production log, so we can only rely on
 * RPC fingerprint reverse inference; the lifecycle channel is used here to download, so that inconsistencies in similar keys are directly visible in the user log. Only records, does not change keys.
 */
function reportScopeEndpointMismatch(
  scope: SessionsIndexScope,
  agentService: SessionsIndexAgentService,
): void {
  const remoteSessionId = findRemoteWorkspaceSessionIdForAgentService(agentService);
  if (!remoteSessionId) return;
  const endpointKey = scope.endpointKey ?? LOCAL_SESSIONS_INDEX_ENDPOINT;
  if (endpointKey === remoteSessionId) return;
  const reportKey = `${endpointKey}\0${scope.workspaceKey}\0${remoteSessionId}`;
  if (reportedScopeEndpointMismatches.has(reportKey)) return;
  reportedScopeEndpointMismatches.add(reportKey);
  logger.lifecycle.warn(
    "[v4-sessions-index] scope endpoint is inconsistent with remote agent ownership",
    {
      event: "v4.sessions_index.scope_endpoint_mismatch",
      endpointKey,
      remoteSessionId,
      workspaceKey: scope.workspaceKey,
      workspacePath: scope.workspacePath,
    },
  );
}

export function resetSessionsIndexScopeEndpointMismatchReportsForTest(): void {
  reportedScopeEndpointMismatches.clear();
}

function createSessionsIndexTransport(
  scope: SessionsIndexScope,
  agentService: SessionsIndexAgentService,
) {
  const workspaceIdentity = scope.workspaceIdentity?.trim();
  return createAgentSessionsIndexTransport(agentService, {
    workspacePath: scope.workspacePath,
    ...(workspaceIdentity ? { workspaceIdentity } : {}),
  });
}

/** Registry entry key = endpoint + workspaceKey (the same workspaceKey and different endpoints are not shared). */
export function buildSessionsIndexEntryKey(
  scope: Pick<SessionsIndexScope, "workspaceKey" | "endpointKey">,
  agentService?: SessionsIndexAgentService,
): string {
  const entryKey = `${scope.endpointKey ?? LOCAL_SESSIONS_INDEX_ENDPOINT}\0${scope.workspaceKey}`;
  return agentService
    ? `${entryKey}\0service-generation:${remoteAgentServiceGeneration(agentService)}`
    : entryKey;
}

/** Get/build the shared sessions-index store of an endpoint+workspace, refCount++ (first acquisition initiates subscription). */
export function acquireSessionsIndex(
  scope: SessionsIndexScope,
  agentService: SessionsIndexAgentService,
): SessionsIndexStore {
  reportScopeEndpointMismatch(scope, agentService);
  const entryKey = buildSessionsIndexEntryKey(scope);
  const incomingServiceGeneration = remoteAgentServiceGeneration(agentService);
  const existing = registry.get(entryKey);
  if (existing?.agentService === agentService) {
    existing.refCount += 1;
    return existing.store;
  }
  if (
    existing &&
    (scope.endpointKey ?? LOCAL_SESSIONS_INDEX_ENDPOINT) !== LOCAL_SESSIONS_INDEX_ENDPOINT
  ) {
    existing.refCount += 1;
    // During the remote RPC proxy replacement, different React consumers may temporarily hold the old and new services.
    // The CLI only retains the last subscription to the same connection/topic; if a second store is created in parallel here, the old store
    // Will continue to show live/empty snapshots but never receive frames. The remote scope always reuses the same store and press service
    // Generation one-way, serial switching transport; late old consumers are not allowed to switch the transport back.
    if (incomingServiceGeneration > existing.agentServiceGeneration) {
      existing.agentService = agentService;
      existing.agentServiceGeneration = incomingServiceGeneration;
      const transport = createSessionsIndexTransport(scope, agentService);
      // The subscribe of any intermediate proxy may be permanently pending, and replacement cannot be queued.
      // Previous I/O. The store generation will synchronize detach old transports and let late results expire on their own.
      void existing.store.replaceTransport(transport).catch((error) => {
        logger.warn("[v4-sessions-index] remote transport replacement failed", error);
      });
    }
    return existing.store;
  }
  if (existing) {
    // Local __base__ maintains the original life cycle: a new store is created when the service instance is replaced; the old consumer
    // Subsequent cleanup will still be released accurately according to the store identity, and the refCount of the new entry cannot be reduced by mistake.
    registry.delete(entryKey);
    if (existing.refCount <= 0) {
      existing.store.close();
      entriesByStore.delete(existing.store);
    }
  }
  const store = new SessionsIndexStore();
  const transport = createSessionsIndexTransport(scope, agentService);
  // The initial subscribe may be pending forever after the old RPC proxy is destroyed. The replacement queue cannot
  // Wait for this old I/O; replaceTransport will use store generation to invalidate its late results.
  void store.connect(transport, { forceSnapshot: true });
  const entry: RegistryEntry = {
    key: entryKey,
    agentService,
    agentServiceGeneration: incomingServiceGeneration,
    store,
    refCount: 1,
  };
  registry.set(entryKey, entry);
  entriesByStore.set(store, entry);
  return store;
}

/** refCount--, return to zero to close + remove (unsubscribe + unlisten). */
export function releaseSessionsIndex(
  scope: Pick<SessionsIndexScope, "workspaceKey" | "endpointKey">,
  store: SessionsIndexStore,
): void {
  const entryKey = buildSessionsIndexEntryKey(scope);
  const entry = entriesByStore.get(store);
  if (!entry || entry.key !== entryKey) return;
  entry.refCount -= 1;
  if (entry.refCount <= 0) {
    entry.store.close();
    entriesByStore.delete(entry.store);
    if (registry.get(entryKey) === entry) registry.delete(entryKey);
  }
}

/** For testing/diagnostics only: Number of currently registered endpoint+workspaceKey entries. */
export function sessionsIndexRegistrySize(): number {
  return registry.size;
}
