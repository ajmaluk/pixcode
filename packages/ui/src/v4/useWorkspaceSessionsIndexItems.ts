// Aggregate sessions-index sessions of several workspace scopes into PixCodeTaskMeta[] (responsive),
// Serves as live activity/detail input for each list in the sidebar; persistent row collection provided by tasks-index.
// Multi-consumer sharing: Subscriptions to the same endpoint+workspace are reused through sessionsIndexRegistry reference counting (basic).
// scope carries the endpoint dimension and the agentService of the endpoint (product of resolveWorkspaceServices),
// The remote shard (web/mobile remote control/SSH workspace) takes the same sessions-index link via @pixcode/rpc proxy.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PixCodeTaskMeta } from "@pixcode/shared";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { comparePixCodeTaskListItems } from "@/lib/taskListOrdering.js";
import { mapSessionSummaryToTaskMeta } from "@/v4/mapSessionSummaryToTaskMeta.js";
import {
  buildTaskListItemIdentityKey,
  stabilizeTaskListItems,
} from "@/v4/taskListItemStabilization.js";
import {
  LOCAL_SESSIONS_INDEX_ENDPOINT,
  buildSessionsIndexEntryKey,
  type SessionsIndexAgentService,
  type SessionsIndexScope,
} from "@/v4/sessionsIndexRegistry.js";
import type { SessionsIndexStore } from "@/v4/sessionsIndexStore.js";
import {
  WorkspaceSessionsIndexSubscriptionSet,
  type WorkspaceSessionsIndexBinding,
} from "@/v4/workspaceSessionsIndexSubscriptionSet.js";

export interface WorkspaceSessionsIndexScope {
  workspacePath: string;
  workspaceIdentity?: string;
  /** endpoint dimension (remote shard's remoteSessionId); default = native __base__. */
  endpointKey?: string;
  /** The agent service of the endpoint to which scope belongs (product of resolveWorkspaceServices); default = base services. */
  agentService?: SessionsIndexAgentService;
}

export interface WorkspaceSessionsIndexItemsResult {
  /** Aggregate session meta (running is at the top; the rest are in descending order by updatedAt; tick drives recalculation, and references are stable). */
  items: PixCodeTaskMeta[];
  /**
   * Read-only generation for each endpoint + workspace scope. Contains service binding and store
   * logEpoch/seq, for asynchronous tasks-index membership joins to accurately reject old activity snapshots.
   */
  sourceRevisionByScopeKey: Readonly<Record<string, string>>;
  /**
   * The endpoint ("__base__" or remoteSessionId) that is subscribed but has not yet received the first snapshot.
   * The consumer uses it to maintain loading/syncing prompts to prevent the remote end from treating the list as empty before the first frame arrives.
   */
  hydratingEndpointKeys: string[];
}

/** workspace reuse key = services resolveWorkspaceKey caliber (identity?? path). */
function workspaceKeyOf(scope: WorkspaceSessionsIndexScope): string {
  return scope.workspaceIdentity?.trim() || scope.workspacePath;
}

function entryKeyOf(scope: WorkspaceSessionsIndexScope): string {
  return buildSessionsIndexEntryKey({
    workspaceKey: workspaceKeyOf(scope),
    ...(scope.endpointKey ? { endpointKey: scope.endpointKey } : {}),
  });
}

export function buildWorkspaceSessionsIndexSourceKey(
  scope: Pick<WorkspaceSessionsIndexScope, "workspacePath" | "workspaceIdentity" | "endpointKey">,
): string {
  return entryKeyOf(scope);
}

function toRegistryScope(scope: WorkspaceSessionsIndexScope): SessionsIndexScope {
  return {
    workspaceKey: workspaceKeyOf(scope),
    workspacePath: scope.workspacePath,
    ...(scope.workspaceIdentity ? { workspaceIdentity: scope.workspaceIdentity } : {}),
    ...(scope.endpointKey ? { endpointKey: scope.endpointKey } : {}),
  };
}

function buildScopeBindingKey(
  scope: WorkspaceSessionsIndexScope,
  agentService: SessionsIndexAgentService,
): string {
  return `${buildSessionsIndexEntryKey(toRegistryScope(scope), agentService)}\0path:${scope.workspacePath}`;
}

/** The store does not yet hold any snapshot (connecting/the first frame has not arrived); error does not count as hydrating (to avoid permanent loading). */
function isHydratingStore(store: SessionsIndexStore): boolean {
  return (
    store.getState().workspaceId === null &&
    (store.getStatus() === "idle" || store.getStatus() === "connecting")
  );
}

/**
 * Subscribe to the sessions-index of the given workspace scope and aggregate PixCodeTaskMeta[] (running is at the top, and the rest are in descending order by updatedAt).
 * Life cycle: When the scope collection changes, the acquire/release shared store is counted according to the reference; any store changes will be recalculated.
 * sessions-index The change is conflated Low frequency list events, not high frequency snapshot.
 */
export function useWorkspaceSessionsIndexItems(
  scopes: WorkspaceSessionsIndexScope[],
): WorkspaceSessionsIndexItemsResult {
  const baseServices = useBaseWorkspaceServices();
  const baseAgentService = baseServices.pixcodeAgentService;

  // The scope signature is stabilized to avoid recalculation and coordination for each rendering; effect/memo reads the latest scopes with equivalent content through ref.
  // Changes in endpointKey, workspacePath or agentService generation will change the signature.
  const signature = useMemo(
    () =>
      scopes
        .map((scope) => {
          const agentService = scope.agentService ?? baseAgentService;
          return agentService
            ? buildScopeBindingKey(scope, agentService)
            : `${entryKeyOf(scope)} ${scope.workspacePath} service-unavailable`;
        })
        .sort()
        .join("|"),
    [scopes, baseAgentService],
  );
  const scopesRef = useRef(scopes);
  scopesRef.current = scopes;

  // Tick: Any store change +1, driving aggregation memo recalculation.
  const [tick, setTick] = useState(0);
  const bumpTick = useCallback(() => setTick((n) => n + 1), []);
  const subscriptionSetRef = useRef<WorkspaceSessionsIndexSubscriptionSet | null>(null);
  if (subscriptionSetRef.current === null) {
    subscriptionSetRef.current = new WorkspaceSessionsIndexSubscriptionSet(bumpTick);
  }
  const subscriptionSet = subscriptionSetRef.current;

  useEffect(() => {
    const bindings: WorkspaceSessionsIndexBinding[] = [];
    for (const scope of scopesRef.current) {
      // Defense: The test/downgrade environment may not have pixcodeAgentService (sessions-index transport plane), so the scope is not subscribed at this time.
      const agentService = scope.agentService ?? baseAgentService;
      if (!agentService) {
        continue;
      }
      bindings.push({ scope: toRegistryScope(scope), agentService });
    }
    subscriptionSet.reconcile(bindings);
    // signature covers scopes, endpoint, workspacePath and service generation changes;
    // reconcile Only acquire/release Bindings that really change.
  }, [signature, baseAgentService, subscriptionSet]);

  useEffect(
    () => () => {
      subscriptionSet.dispose();
    },
    [subscriptionSet],
  );

  // Aggregate sessions from each store → PixCodeTaskMeta + hydration status (tick driver recalculation, reference is stable).
  const previousItemsRef = useRef<PixCodeTaskMeta[]>([]);
  const previousHydratingRef = useRef<string[]>([]);
  return useMemo(() => {
    const metas: PixCodeTaskMeta[] = [];
    const hydratingEndpointKeys = new Set<string>();
    const sourceRevisionByScopeKey: Record<string, string> = {};
    const previousByKey = new Map(
      previousItemsRef.current.map((meta) => [buildTaskListItemIdentityKey(meta), meta]),
    );
    for (const scope of scopesRef.current) {
      const sourceKey = entryKeyOf(scope);
      const agentService = scope.agentService ?? baseAgentService;
      const bindingRevision = agentService
        ? buildScopeBindingKey(scope, agentService)
        : `${sourceKey} service-unavailable`;
      const store = subscriptionSet.getStore({
        workspaceKey: workspaceKeyOf(scope),
        ...(scope.endpointKey ? { endpointKey: scope.endpointKey } : {}),
      });
      if (!store) {
        sourceRevisionByScopeKey[sourceKey] = `${bindingRevision}:missing`;
        continue;
      }
      const storeState = store.getState();
      sourceRevisionByScopeKey[sourceKey] =
        `${bindingRevision}:${storeState.logEpoch ?? "none"}:${storeState.seq}:${store.getStatus()}`;
      if (isHydratingStore(store)) {
        hydratingEndpointKeys.add(scope.endpointKey ?? LOCAL_SESSIONS_INDEX_ENDPOINT);
      }
      for (const summary of store.getSessions()) {
        metas.push(
          mapSessionSummaryToTaskMeta(summary, {
            workspacePath: scope.workspacePath,
            ...(scope.workspaceIdentity ? { workspaceIdentity: scope.workspaceIdentity } : {}),
            previous: previousByKey.get(buildSummaryIdentityKey(scope, summary.sessionId)),
          }),
        );
      }
    }
    metas.sort((a, b) => comparePixCodeTaskListItems(a, b, "updated"));
    // Metas are fully rebuilt every tick, even if the content has not changed at all (for example, cold recovery replaces seed with
    // The live projection only changes the preview field that is not consumed by the list), and the downstream will also treat the "new array reference" as new data:
    // Grouped view tree refresh, workspace row cache invalidate, each list republish——
    // The performance is "open a historical task and the entire list on the left is reloaded". Here is the reference-by-reference stabilization:
    // The old objects are reused equally for content; the old arrays are reused equally for the entire table, short-circuiting all effects that depend on the identity of the array.
    const items = stabilizeTaskListItems(previousItemsRef.current, metas);
    previousItemsRef.current = items;
    const nextHydrating = [...hydratingEndpointKeys].sort();
    const hydrating =
      nextHydrating.length === previousHydratingRef.current.length &&
      nextHydrating.every((key, index) => key === previousHydratingRef.current[index])
        ? previousHydratingRef.current
        : nextHydrating;
    previousHydratingRef.current = hydrating;
    return {
      items,
      sourceRevisionByScopeKey,
      hydratingEndpointKeys: hydrating,
    };
  }, [signature, subscriptionSet, tick]);
}

function buildSummaryIdentityKey(scope: WorkspaceSessionsIndexScope, sessionId: string): string {
  return `${scope.workspaceIdentity?.trim() || scope.workspacePath}::${sessionId}`;
}
