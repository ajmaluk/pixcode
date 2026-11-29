import { useEffect, useMemo, useRef, useState } from "react";
import type {
  PixCodePluginReferenceCatalogEntry,
  PixCodePluginsReferenceCatalogResult,
} from "@pixcode/shared";
import { useWorkspaceServicesResolution } from "@/hooks/useWorkspaceServices.js";
import { logger } from "@/logger.js";

export interface PluginReferenceCatalogState {
  entries: PixCodePluginReferenceCatalogEntry[];
  authority: "session" | "workspace" | null;
  loading: boolean;
  error: string | null;
}

const EMPTY_STATE: PluginReferenceCatalogState = {
  entries: [],
  authority: null,
  loading: false,
  error: null,
};

interface ScopedPluginReferenceCatalogState {
  scope: object | null;
  value: PluginReferenceCatalogState;
}

const EMPTY_SCOPED_STATE: ScopedPluginReferenceCatalogState = {
  scope: null,
  value: EMPTY_STATE,
};

export interface PluginReferenceCatalogOptions {
  preferredRemoteSessionId?: string;
  /** Explicit retry generation; query again when the menu is reopened, closing the menu does not clear the loaded directory. */
  refreshRevision?: number;
  /** Only merge the same Session request that has not been completed in the current runtime; release immediately after settling. */
  dedupeSessionRequest?: boolean;
  suppressErrorLog?: boolean;
}

let sessionCatalogRequests = new WeakMap<
  object,
  Map<string, Promise<PixCodePluginsReferenceCatalogResult>>
>();

export function clearPluginReferenceCatalogCacheForTest(): void {
  sessionCatalogRequests = new WeakMap();
}

function releaseSessionCatalogRequest(
  services: object,
  serviceCache: Map<string, Promise<PixCodePluginsReferenceCatalogResult>>,
  requestKey: string,
  request: Promise<PixCodePluginsReferenceCatalogResult>,
): void {
  // The successful Promise persisted permanently and continued to pretend to be new after the Agent runtime was replaced.
  // Session authority of the runtime. The cache can only be used for in-flight solo flights during the mounting period; old requests
  // settle/unmount Do not delete the same file by mistake key Download the new request that has been replaced.
  if (serviceCache.get(requestKey) !== request) return;
  serviceCache.delete(requestKey);
  if (serviceCache.size === 0) {
    sessionCatalogRequests.delete(services);
  }
}

function releaseSessionCatalogRequestWhenSettled(
  services: object,
  serviceCache: Map<string, Promise<PixCodePluginsReferenceCatalogResult>>,
  requestKey: string,
  request: Promise<PixCodePluginsReferenceCatalogResult>,
): void {
  const release = () => releaseSessionCatalogRequest(services, serviceCache, requestKey, request);
  void request.then(release, release);
}

/**
 * The Plugin dialog references the catalog.
 * authority is determined by sessionId: null (new draft) → workspace current catalog;
 * Non-null (Existing Session) → The session-owned catalog frozen when this Session was created.
 * Asynchronous result press `workspaceKey + sessionId + runtime restart generation + Request serial number` check:key After a change or new request is issued,
 * Returns from old workspace/session/process generations are discarded and must not be backfilled to the new target.
 */
export function usePluginReferenceCatalog(
  workspacePath: string,
  workspaceIdentity: string | undefined,
  sessionId: string | null,
  enabled: boolean,
  options?: PluginReferenceCatalogOptions,
): PluginReferenceCatalogState {
  const resolution = useWorkspaceServicesResolution(
    workspacePath,
    options?.preferredRemoteSessionId,
    workspaceIdentity,
  );
  const [scopedState, setScopedState] =
    useState<ScopedPluginReferenceCatalogState>(EMPTY_SCOPED_STATE);
  const [runtimeRevision, setRuntimeRevision] = useState(0);
  const requestSeqRef = useRef(0);
  // Unified identity/isolation semantics workspaceKey = workspaceIdentity?.trim() || workspacePath.
  const workspaceKey = workspaceIdentity?.trim() || workspacePath;
  const remoteSessionId =
    resolution.remoteSessionId ?? options?.preferredRemoteSessionId ?? undefined;
  // Remote attachments are also authority boundaries. When switching remote runtime in the same workspace/session
  // Catalog Promises frozen by old processes must not be reused.
  const requestKey = `${workspaceKey}|${remoteSessionId ?? "local"}|${sessionId ?? "draft"}|runtime:${runtimeRevision}|refresh:${options?.refreshRevision ?? 0}`;
  const services = resolution.services;
  const rpcReady = resolution.rpcReady;

  useEffect(() => {
    if (!enabled || !workspacePath || !sessionId || !rpcReady) return;
    const subscription = services.pixcodeAgentService.onAgentRuntimeRestarted((event) => {
      if (event.workspaceKey !== workspaceKey) return;
      // workspace/session/attachment may remain unchanged after Runtime restart; explicitly advance the generation,
      // Invalidate the first frame of the old authority and ensure that the new runtime must re-execute the RPC.
      setRuntimeRevision((current) => current + 1);
    });
    return () => subscription.dispose();
  }, [enabled, rpcReady, services, sessionId, workspaceKey, workspacePath]);
  // Every time Picker is reopened, workspace/session/remote attachment changes, or services
  // A new request identity is created when the instance reconnects. Rendering only accepts results from the same scope, so the effect is not yet
  // The first frame of a new request will not temporarily leak the catalog of the previous authority.
  const requestScope = useMemo(
    () => ({}),
    [enabled, remoteSessionId, requestKey, rpcReady, services, workspacePath],
  );

  useEffect(() => {
    if (!enabled || !workspacePath || !rpcReady) {
      return;
    }
    const seq = ++requestSeqRef.current;
    let cancelled = false;
    setScopedState({
      scope: requestScope,
      value: { entries: [], authority: null, loading: true, error: null },
    });
    const params = {
      workspacePath,
      ...(workspaceIdentity ? { workspaceIdentity } : {}),
      ...(remoteSessionId ? { remoteSessionId } : {}),
      ...(sessionId ? { sessionId } : {}),
    };
    let request: Promise<PixCodePluginsReferenceCatalogResult>;
    let requestServiceCache: Map<string, Promise<PixCodePluginsReferenceCatalogResult>> | undefined;
    if (options?.dedupeSessionRequest && sessionId) {
      let serviceCache = sessionCatalogRequests.get(services);
      if (!serviceCache) {
        serviceCache = new Map();
        sessionCatalogRequests.set(services, serviceCache);
      }
      const cached = serviceCache.get(requestKey);
      request = cached ?? services.pluginManagementService.getPluginReferenceCatalog(params);
      requestServiceCache = serviceCache;
      if (!cached) {
        serviceCache.set(requestKey, request);
        releaseSessionCatalogRequestWhenSettled(services, serviceCache, requestKey, request);
      }
    } else {
      request = services.pluginManagementService.getPluginReferenceCatalog(params);
    }
    request
      .then((result) => {
        if (cancelled || seq !== requestSeqRef.current) return;
        setScopedState({
          scope: requestScope,
          value: {
            entries: result.plugins,
            authority: result.authority,
            loading: false,
            error: null,
          },
        });
      })
      .catch((error: unknown) => {
        if (cancelled || seq !== requestSeqRef.current) return;
        const message = error instanceof Error ? error.message : String(error);
        // fail closed: Picker displays an error state when the query fails and does not fall back to data from other authorities.
        if (!options?.suppressErrorLog) {
          logger.warn("[usePluginReferenceCatalog] Failed to pull Plugin reference catalog", {
            error: message,
            requestKey,
          });
        }
        setScopedState({
          scope: requestScope,
          value: {
            entries: [],
            authority: null,
            loading: false,
            error: message,
          },
        });
      });
    return () => {
      cancelled = true;
      if (requestServiceCache) {
        releaseSessionCatalogRequest(services, requestServiceCache, requestKey, request);
      }
    };
    // requestKey already covers the combination of workspaceKey and sessionId.
  }, [
    enabled,
    options?.dedupeSessionRequest,
    options?.suppressErrorLog,
    remoteSessionId,
    requestKey,
    requestScope,
    rpcReady,
    services,
    sessionId,
    workspaceIdentity,
    workspacePath,
  ]);

  if (!enabled || !workspacePath || !rpcReady || scopedState.scope !== requestScope) {
    return EMPTY_STATE;
  }
  return scopedState.value;
}
