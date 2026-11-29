import { useEffect, useRef, useState } from "react";
import type { V4ConversationWorkflowRunSummary } from "@pixcode/shared/pixcode-protocol-v4";
import { logger } from "@/logger.js";
import { useV4Conversation } from "@/v4/V4ConversationContext.js";

/**
 * Discovery query for dwf run.
 *
 * It no longer gives the card join the benefit of the doubt -
 * Post-restart projections are completed by CLI cold materialization replaying from the journal. The remaining consumers are the run directory page and task list
 * "Ended workflow · N" count: the last 64 entries in the directory list, while only 8 entries remain in the projection. Cold-open first search may still be launched before subscription
 * and fails, so the retry semantics below remain intact.
 *
 * This logic was originally inlined in `SessionPane`, which was issued once and silently returned `null` if it failed.
 * It was found that the effect statement of the query was before the lease/subscription effect, and the CLI strictly dispatched the requests serially, so after restarting
 * When opening a historical session, it must be landed before the subscription, and the host record is not yet registered → `sessionNotFound` → roll back the entire block
 * Disappears, and the card stays in the "edited but not run" compilation state for the rest of its life (only scripts and static images are opened when clicked, and there is no details page entry).
 * The cold session prefix has been added on the CLI side; here is the second half: the retryable hop is really retried.
 */

/**
 * Absence of capabilities (the old CLI does not have this query / dwf journal is not available, the run service is not constructed at all) and ordinary failure
 * Must be separated: the former is a stable fact, and retrying will only cause one more RPC that is doomed to fail every time a pane is changed; the latter (cold session,
 * Jittery connection) Just ask again.
 *
 * Same reading as `isWorkflowRunEventsCapabilityMissing`: after the error crosses JSON-RPC, only the message is reliable,
 * Therefore, both modes collect - if reasonCode is transparently transmitted, it will hit it, otherwise it will hit the ability name written hard in the constructor.
 * Deliberately **not** count `sessionNotFound` as a capability absence: that's the kind of thing worth retrying.
 */
export function isWorkflowRunsCapabilityMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("capabilityUnsupported") || message.includes("listDynamicWorkflowRuns");
}

/**
 * Summary of journal run under a certain session name; `undefined` in query, `null` if not available - fallback to overall absence, card remains
 * The "edited but not run" form never pretends to have an entrance.
 *
 * historyFirst of subscriptions ACK Only indicates that the history is readable; the caller must wait runtime ready talent enabled/live.
 * `live` will only make one query after being raised, without polling or backing off to guess the initialization progress.
 *
 * `refreshKey` is the only **active** retrieval after closing (the source of freshness of run directory page and task list count): the caller presses "settled run monotonic count"
 * Give it, so after running a run in the middle of the session, there will be one more paging read. Deliberately not connected to the projected `revision` - every time that key comes
 * Node events are raised only once, which turns a read into a stream.
 */
export function useWorkflowRunJournalSummaries(options: {
  sessionId: string | null;
  live: boolean;
  /**
   * A gate for the caller to declare "this query is meaningful for this pane"; defaults to true.
   *
   * journal is keyed by **parent session**, while nested read-only transcript
   * The SessionPane of (dwf actor/subagent) issued this query with the subsession id indiscriminately.
   * Returning empty-handed is just a small start; the big head is that the CLI's cold session will be preceded by a **running** detached session
   * Materialize the second (ghost) runtime - double-write the same event log, and the live broadcast freezes at "xx seconds worked".
   * The CLI side has been closed by hasLiveConversation; here is the half of the UI side: the pane that should not be asked is not asked at all.
   */
  enabled?: boolean;
  /** This key is not provided by default, and the number of entries is determined by the CLI side (default 16 / upper limit 64). */
  limit?: number;
  refreshKey?: number | string;
}): readonly V4ConversationWorkflowRunSummary[] | null | undefined {
  const { workflowRuns } = useV4Conversation();
  const { enabled = true, limit, live, refreshKey, sessionId } = options;
  // The first frame has not yet obtained the query result, and cannot share null with failure, otherwise the directory will first flash "unable to list".
  const [summaries, setSummaries] = useState<
    readonly V4ConversationWorkflowRunSummary[] | null | undefined
  >(undefined);
  /**
   * The session that was **most recently** closed and its answer (summary on success, or `null` if the ability is absent).
   *
   * Remember "session + answer" instead of just a "asked" Boolean: pane's `effectiveSessionId` will change
   * (Draft to regular, fork, task switching), and if you only remember the session ID, switching back to a asked session will lose everything -
   * Not only did I leave early without checking again, but I also cleared the status by changing sessions and it was always empty. Switching to another session and then switching back will re-check the journal page.
   * It's cheap; a perpetually empty entrance isn't cheap.
   *
   * `refreshKey` is also noted: raising it will be regarded as "this answer has expired" and will be retrieved. **But ability absence is not affected by it**
   * (see below), so that file has a separate mark instead of being crammed in here for comparison.
   */
  const settledRef = useRef<{
    sessionId: string;
    refreshKey: number | string | undefined;
    summaries: readonly V4ConversationWorkflowRunSummary[] | null;
  } | null>(null);
  /**
   * Absence of capabilities is the endgame of per-session fact: the fact that the old CLI/journal is unavailable does not change just by running a run.
   * Record it separately from the above closure, just to prevent `refreshKey` from rising through this level - otherwise, every time a run is completed
   * It's a doomed RPC to hit again, and that's exactly the jitter this category was originally written to avoid.
   */
  const capabilityMissingSessionRef = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || !sessionId) {
      setSummaries(null);
      return;
    }
    if (capabilityMissingSessionRef.current === sessionId) {
      setSummaries(null);
      return;
    }
    const settled = settledRef.current;
    if (settled?.sessionId === sessionId && settled.refreshKey === refreshKey) {
      // Already have the answer: `live` does not require one more RPC to be promoted (live run returns to projection, journal only adds history).
      setSummaries(settled.summaries);
      return;
    }
    // Changing sessions: If the run of the previous session is used to join the cards of this session, it is an incorrect join.
    // (`refreshKey` is promoted in the same way: clear → retrieve, the old answer will not be displayed before the new answer is implemented.)
    setSummaries(undefined);
    let alive = true;
    workflowRuns({ sessionId, ...(limit === undefined ? {} : { limit }) }).then(
      (result) => {
        if (!alive) return;
        settledRef.current = { sessionId, refreshKey, summaries: result.runs };
        setSummaries(result.runs);
      },
      (error: unknown) => {
        if (!alive) return;
        if (isWorkflowRunsCapabilityMissing(error)) {
          capabilityMissingSessionRef.current = sessionId;
        } else {
          // Cold sessions are the most common type here. `live` will automatically start again when it is raised; log traces are easy to troubleshoot the rest.
          logger.warn(
            "[workflow-run] Failed to read run summary (journal fallback is currently missing)",
            {
              error: error instanceof Error ? error.message : String(error),
              live,
              sessionId,
            },
          );
        }
        setSummaries(null);
      },
    );
    return () => {
      alive = false;
    };
  }, [enabled, limit, live, refreshKey, sessionId, workflowRuns]);

  return summaries;
}
