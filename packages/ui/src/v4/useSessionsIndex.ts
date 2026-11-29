// React binding for sessions-index: one read-only SessionsIndexStore + transport connection per consumer.
// The sidebar/task list consumption hook takes the session summary list and replaces the zustand task state (08-phasing M5 step 2);
// When multiple list consumers share the same workspace subscription, use sessionsIndexRegistry (reference counting reuse store) instead.
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { SessionSummary } from "@pixcode/shared/pixcode-protocol-v4";
import { useServices } from "@/hooks/useServices.js";
import { createAgentSessionsIndexTransport } from "@/v4/agentSessionsIndexTransport.js";
import { SessionsIndexStore, type SessionsIndexStoreStatus } from "@/v4/sessionsIndexStore.js";

export interface UseSessionsIndexResult {
  sessions: SessionSummary[];
  status: SessionsIndexStoreStatus;
}

/**
 * Subscribe to the sessions-index of a workspace and return a summary list of sessions (default in descending order by lastActivityAt).
 * Life cycle: rebuild the store + reconnect when the workspace changes; close (unsubscribe + unlisten) when uninstalling.
 */
export function useSessionsIndex(
  workspacePath: string,
  workspaceIdentity?: string,
): UseSessionsIndexResult {
  const { pixcodeAgentService } = useServices();

  const store = useMemo(
    () => new SessionsIndexStore(),
    // One store instance per workspace (dependency changes → new store cold start).
    [workspacePath, workspaceIdentity, pixcodeAgentService],
  );

  useEffect(() => {
    const transport = createAgentSessionsIndexTransport(pixcodeAgentService, {
      workspacePath,
      ...(workspaceIdentity ? { workspaceIdentity } : {}),
    });
    void store.connect(transport, { forceSnapshot: true });
    return () => store.close();
  }, [store, workspacePath, workspaceIdentity, pixcodeAgentService]);

  // useSyncExternalStore: store.subscribe/getState is a class field arrow function with stable reference.
  const state = useSyncExternalStore(store.subscribe, store.getState);
  // Changes in state mean that the list may change; getSessions internally caches stable references.
  const sessions = useMemo(() => store.getSessions(), [store, state]);

  return { sessions, status: store.getStatus() };
}
