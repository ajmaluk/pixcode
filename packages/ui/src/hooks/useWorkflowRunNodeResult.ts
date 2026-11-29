import { useEffect, useMemo, useState } from "react";
import type { V4ConversationWorkflowRunNodeResultResult } from "@pixcode/shared/pixcode-protocol-v4";
import { logger } from "@/logger.js";
import { useV4Conversation } from "@/v4/V4ConversationContext.js";

/**
 * Body of a workspace node (docs/dynamic-workflow/transcript-and-notifications.md "The panel"):
 * Only fetched when the card is expanded; once fetched, cached by (session, run, site@ordinal) -
 * collapsing and expanding does not re-read, and another tab of the same run reuses it as well.
 *
 * The cache only accepts **settled** rows: settled journal rows are no longer rewritten,
 * so cached entries never expire; running rows have no body and nothing to cache.
 * Cap at 256 items, discarding the oldest when full - a 32 KB upper bound body times 256 is 8 MB,
 * which is the budget the renderer process is willing to pay for instant opening.
 */

const CACHE_CAP = 256;
const cache = new Map<string, V4ConversationWorkflowRunNodeResultResult>();

function cacheKey(sessionId: string, runId: string, siteId: string, ordinal: number): string {
  return `${sessionId}\0${runId}\0${siteId}@${ordinal}`;
}

function remember(key: string, value: V4ConversationWorkflowRunNodeResultResult): void {
  if (cache.size >= CACHE_CAP) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

/** For tests: clear module-level cache. */
export function resetWorkflowRunNodeResultCache(): void {
  cache.clear();
}

interface WorkflowRunNodeResultState {
  result: V4ConversationWorkflowRunNodeResultResult | null;
  loading: boolean;
  error: string | null;
}

export function useWorkflowRunNodeResult(options: {
  sessionId: string;
  runId: string;
  siteId: string;
  ordinal: number;
  /** When disabled, do not read (collapsed cards, running rows). */
  enabled?: boolean;
}): WorkflowRunNodeResultState {
  const { workflowRunNodeResult } = useV4Conversation();
  const { ordinal, runId, sessionId, siteId } = options;
  const key = cacheKey(sessionId, runId, siteId, ordinal);
  const enabled =
    options.enabled !== false && sessionId.length > 0 && runId.length > 0 && siteId.length > 0;
  const [state, setState] = useState<WorkflowRunNodeResultState>(() => ({
    result: cache.get(key) ?? null,
    loading: false,
    error: null,
  }));

  useEffect(() => {
    const cached = cache.get(key);
    if (cached !== undefined) {
      setState({ result: cached, loading: false, error: null });
      return;
    }
    if (!enabled) {
      setState({ result: null, loading: false, error: null });
      return;
    }
    let alive = true;
    setState({ result: null, loading: true, error: null });
    void (async () => {
      try {
        const result = await workflowRunNodeResult({ sessionId, runId, siteId, ordinal });
        if (!alive) return;
        if (result.status !== "running") remember(key, result);
        setState({ result, loading: false, error: null });
      } catch (caught) {
        if (!alive) return;
        const message = caught instanceof Error ? caught.message : String(caught);
        logger.warn("[workflow-workspace] Failed to read node body", {
          error: message,
          ordinal,
          runId,
          sessionId,
          siteId,
        });
        setState({ result: null, loading: false, error: message });
      }
    })();
    return () => {
      alive = false;
    };
  }, [enabled, key, ordinal, runId, sessionId, siteId, workflowRunNodeResult]);

  return useMemo(() => state, [state]);
}
