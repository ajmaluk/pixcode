import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { WorkflowRunWorkspaceNode } from "@pixcode/shared/pixcode-protocol-v4";
import { logger } from "@/logger.js";
import { useV4Conversation } from "@/v4/V4ConversationContext.js";

/**
 * A workflow run script transcript list.
 *
 * ```
 * Live projection run.lastEventSequence raises ──┐ (refresh signal: every node event will raise it)
 *                                    ├─▶ workflowRunWorkspace({sessionId, runId}) ─▶ nodes[]
 * tab open/cut run ─────────────────┘
 * ```
 *
 * The list **without text** makes it easier to recheck; the text can be retrieved on demand from `useWorkflowRunNodeResult`. After the signal rises
 * Merge 250 ms and check again: there are three events of queued / dispatched / settled before and after `world.run` is settled.
 * Rechecking each item is just reading the same list three times.
 */

const REFRESH_DEBOUNCE_MS = 250;

interface WorkflowRunWorkspaceState {
  nodes: readonly WorkflowRunWorkspaceNode[];
  /** Read it successfully at least once (please wait for it for placeholder and placement). */
  loaded: boolean;
  loading: boolean;
  /** List was truncated by gateway (exceeded maxNodes). */
  truncated: boolean;
  /** Sessions do not support workspace queries (old CLI). */
  unavailable: boolean;
  error: string | null;
}

/** The criterion for capability absence is the same as product hook: only message is reliable after crossing JSON-RPC. */
function isWorkflowRunWorkspaceCapabilityMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("capabilityUnsupported") || message.includes("WorkspaceNodes");
}

export function useWorkflowRunWorkspace(options: {
  sessionId: string;
  runId: string;
  /** Refresh signal: `lastEventSequence` of the run in the live projection; absent when the run is not in the projection (only checked once). */
  refreshSignal?: number;
  enabled?: boolean;
}): WorkflowRunWorkspaceState {
  const { workflowRunWorkspace } = useV4Conversation();
  const [nodes, setNodes] = useState<readonly WorkflowRunWorkspaceNode[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Request version number: Late responses after switching run / switching sessions must be discarded.
  const requestVersionRef = useRef(0);

  const { runId, sessionId } = options;
  const enabled = options.enabled !== false && sessionId.length > 0 && runId.length > 0;

  const fetchNodes = useCallback(async () => {
    const requestVersion = ++requestVersionRef.current;
    setLoading(true);
    try {
      const result = await workflowRunWorkspace({ sessionId, runId });
      if (requestVersion !== requestVersionRef.current) return;
      setNodes(result.nodes);
      setTruncated(result.truncated === true);
      setUnavailable(false);
      setError(null);
      setLoaded(true);
      setLoading(false);
    } catch (caught) {
      if (requestVersion !== requestVersionRef.current) return;
      setLoading(false);
      if (isWorkflowRunWorkspaceCapabilityMissing(caught)) {
        setUnavailable(true);
        setLoaded(true);
        return;
      }
      const message = caught instanceof Error ? caught.message : String(caught);
      logger.warn("[workflow-workspace] Failed to read workspace list", {
        error: message,
        runId,
        sessionId,
      });
      setError(message);
    }
  }, [runId, sessionId, workflowRunWorkspace]);

  // Switch run / switch session: discard the old list and check again.
  useEffect(() => {
    requestVersionRef.current += 1;
    setNodes([]);
    setLoaded(false);
    setTruncated(false);
    setUnavailable(false);
    setError(null);
    if (!enabled) {
      setLoading(false);
      return;
    }
    void fetchNodes();
  }, [enabled, fetchNodes]);

  // Signal raised: Recheck after merge. The first mount is responsible for the above effect, and undefined is skipped here.
  const signal = options.refreshSignal;
  const lastSignalRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!enabled || signal === undefined) return;
    if (lastSignalRef.current === undefined) {
      lastSignalRef.current = signal;
      return;
    }
    if (signal <= lastSignalRef.current) return;
    lastSignalRef.current = signal;
    const timer = window.setTimeout(() => {
      void fetchNodes();
    }, REFRESH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [enabled, fetchNodes, signal]);

  return useMemo(
    () => ({ nodes, loaded, loading, truncated, unavailable, error }),
    [error, loaded, loading, nodes, truncated, unavailable],
  );
}
