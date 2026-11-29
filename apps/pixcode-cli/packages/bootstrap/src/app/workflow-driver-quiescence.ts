// ============================================================
// AgentRuntime-backed WorkflowDriver: session release and silent ledger when dispose
// ============================================================
// Two things live in the same module, because they are two sides of the same body at the same time: dispose **not waiting** is a flying turn, and the silent account is exactly
// Remembered for this matter. The release orchestration ({@link releaseActorSessions}) conveniently controls "Are there any turns being written at this moment?"
// Registered in the ledger, there is no second observation point between the two.
//
// See apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Amend-resume"
// "What is imported" and "Tool contract and refusals" are two lines.
//
// Why is this account needed: When revising a **flying** predecessor, amend first aborts it and then awaits its own settlement promise.
// Then count the number of messages in the predecessor session and treat that number as the "continuation position" (`inFlight.messageBoundary`). but
// `dispose()` is synchronous - it only suspends one `state.turn.then(close, close)` for the session that is still turning.
// does not wait; instead the engine resolves immediately after `cancelAsk` aborts the turn. Therefore, "settlement promise has been resolved" does not imply
// "The aborted turn has finished writing its tail": the number counted at that moment may be one less message, or one part may be counted.
// The news is not yet complete. Completed prefixes are not affected - their boundaries are already journaled when ask resolves.
//
// Therefore, at the moment of dispose, the driver records the turns of each session that are still flying at this moment into this account, and amend then asks again.
// "Which conversations have been silenced", only the silenced conversations will be continued.
//
// **This is not using a timeout to cover up a race condition**: a session that has not landed at the end will not be "continued as silently", it just can't get it
// `inFlight` - This is the behavior before this feature (the entire in-flight transcription is discarded, and the ask is restarted with the complete prefix). We would rather do less
// Once optimized, never use a changing number to truncate the transcription.
//
// ——————————————————————————————————————————————————————————————
// The one thing that **can’t be closed** by this floodgate (verified on 2026-09-19, ruled to be accepted)
// ——————————————————————————————————————————————————————————————
// The core's turn main line is fully await: when aborting, await `abandon("cancelled")`
// (core/src/runtime/methods/turn-model-step.ts:365), `persistCancelledStreamSnapshot` (same as above: 372)
// and `persistAssistantMessage` (same as above: 405), so the "turn landing" that this gate waits for does indeed include the completion of these steps.
//
// What is leaking out is the part of the streaming tool. There are two paths, both of which have nothing to do with the number of messages:
//   1. Same as above: `throwIfTurnAborted` in :633 outside the try/catch running `abandon()` (`drain()` in :646),
//      Therefore, the abort reached in the window of "stream end → drain" will bypass abandon and throw away the flying streaming tool handle;
//   2. `abandon()` only waits for 250ms (core/src/runtime/methods/streaming-tool-coordinator.ts:38, :121).
// Both of them allow a dropped assistant message to **grow a part** after it is released through this gate.
// (Same as the pending part of :253, the running part of :294). Can't wait for it: Those handles are the same as the promise we await
// Already decoupled. Session closing is now done by runtime.closeOwnedWork waiting for tool execution ledger;
// The item number optimization of amend still only waits for the turn, and does not mix resource cleanup into its bounded query.
//
// Why is it acceptable: **When the number of messages is at amend, the copied message is sent for the first time by the successor agent**
// (The seedActorTranscript of workflow-actor-transcript.ts reads `messageCount` together with the part).
// The part that lands in the middle will be copied as it is; the only part that is really lost is the part that was "still absent at the moment of copying". Both forms are available
// Normal rehydration (core/src/agent/session-history-hydrator.ts):
//   - part is present but stopped in pending/running: hydrator only gives `completed` and `error` separate branches, and the rest are the same
//     It falls to `INTERRUPTED_TOOL_RESULT` of :189, so pending and running take the same path;
//   - part is entirely absent: the assistant's utility call is taken from the part that is present (ibid. `addAssistant` at :173),
//     Therefore, a `tool_use` without results will not appear out of thin air; instead, a `tool_use` will have no text, no reasoning, and no tool part.
//     Assistant messages without a token baseline will be skipped entirely (ibid.: 162), and no empty messages will be left.
// Both forms will not produce a history that is illegal in the provider's eyes (there will be no tool_use, no tool_result, no empty
// assistant). In addition, the three states of part are **upsert** on the same part id (adapters'
// `savePart`, `on conflict(id) do update`) of storage/session-store/repositories/messages.ts,
// It is not appended, so the late part will not change the number of messages and cannot move any boundaries.
//
// The correct answer to Article 1 lies in core (move the sentence `throwIfTurnAborted` into the abandon protection zone), not in this document.

import type { WorkflowClock } from "./workflow-driver-concurrency.js";
import { defaultSchedule } from "./workflow-driver-helpers.js";
import type { AgentRuntimeWorkflowDriverDeps, SessionState } from "./workflow-driver-types.js";

/**
 * The upper bound that waits for an aborted turn to finish writing the tail.
 *
 * Reason for value: It is waiting for the **turn that has been aborted** to complete the steps on the core side and has been awaited for persistence.
 * (abandon → cancel snapshot → assistant message) is the end of milliseconds, not a model request. 5 seconds is enough
 * The margin of slow disk and one retry will not make the interaction of "revising one on the fly" significantly slower - and exceeding it is just
 * One less connection is not a failure.
 */
export const AMEND_TRANSCRIPT_QUIESCE_MS = 5_000;

/** A run actor session silently probes the surface. Driver private capabilities, **not superior to** Boundary B's `WorkflowDriver`. */
export interface ActorSessionQuiescence {
  /**
   * The session id that is now silent (no more turns being written). Bounded waiting, see {@link AMEND_TRANSCRIPT_QUIESCE_MS}.
   *
   * "Not in the collection" has two causes. The caller treats both equally (neither continues): the session is still being written at the end of the session, or this
   * The driver doesn't recognize it at all - the latter will only appear in the form of "the driver has never created a session for this actor in this life".
   * Just read it conservatively so that it is not silent (the price is one less continuation, and in turn, a number that no one is responsible for is used to truncate the transcription).
   */
  quietSessions(): Promise<ReadonlySet<string>>;
  /** The shutdown must wait for a complete cleanup and cannot be replaced by amend's bounded silent query. */
  drain(): Promise<void>;
}

/** The writing surface on the driver side: {@link ActorSessionQuiescence} adds a registration port for dispose. */
export interface ActorSessionQuiescenceLedger extends ActorSessionQuiescence {
  /**
   * Register a session with the turn closing chain (`SessionState.turn`) that it is still flying at the moment. `pendingTurn` absent
   * That is, the session is not turning and is immediately considered silent.
   *
   * Once for each session under its name by `dispose()`: it is the only one that "can still see all sessions and has no new ones"
   * "turn will be initiated" moment (`sessions` will be cleared after dispose).
   */
  noteDisposed(sessionId: string, pendingTurn: Promise<unknown> | undefined): void;
  /** Register the actual release chain for session closing, waiting and receiving cleanup failures. */
  trackRelease(work: Promise<unknown>, retry?: () => Promise<unknown>): void;
}

/**
 * Create a silent account of conversations. Pure memory, no I/O; clocks can be injected, so testing doesn't have to actually sleep.
 *
 * Ownership: Each driver instance has exactly one copy, which lives and dies with the driver. Deliberately **not do** process-level registry - a session
 * Which run it belongs to has been clarified by the driver's ownership relationship. The second table will only bring "who to believe when the two sides are inconsistent".
 */
export function createActorSessionQuiescence(options?: {
  clock?: WorkflowClock;
  /** Default {@link AMEND_TRANSCRIPT_QUIESCE_MS}. */
  quiesceMs?: number;
}): ActorSessionQuiescenceLedger {
  /** sessionId → dispose the turn that was still flying at that moment (`undefined` = the turn was not flying at that time). */
  const disposed = new Map<string, Promise<unknown> | undefined>();
  const schedule = options?.clock?.schedule ?? defaultSchedule;
  const quiesceMs = options?.quiesceMs ?? AMEND_TRANSCRIPT_QUIESCE_MS;

  const releases = new Set<Promise<unknown>>();
  const failed = new Map<Promise<unknown>, { error: unknown; retry?: () => Promise<unknown> }>();
  return {
    trackRelease(work, retry) {
      releases.add(work);
      void work.then(
        () => releases.delete(work),
        (error: unknown) => {
          releases.delete(work);
          failed.set(work, { error, retry });
        },
      );
    },
    async drain() {
      while (releases.size > 0) await Promise.allSettled(releases);
      // Only explicitly held idempotent release handles are retried; the failure history is not the current resource state.
      const retries = [...failed.entries()];
      await Promise.all(
        retries.map(async ([work, failure]) => {
          if (!failure.retry) return;
          try {
            await failure.retry();
            failed.delete(work);
          } catch (error) {
            failure.error = error;
          }
        }),
      );
      if (failed.size) throw failed.values().next().value!.error;
    },
    noteDisposed(sessionId, pendingTurn) {
      disposed.set(sessionId, pendingTurn);
    },

    async quietSessions() {
      const quiet = new Set<string>();
      const waits: Promise<unknown>[] = [];
      for (const [sessionId, pending] of disposed) {
        if (pending === undefined) {
          quiet.add(sessionId);
          continue;
        }
        // The success or failure of the turn closing chain has nothing to do with silence: regardless of resolve or reject, it will not write to the session again.
        waits.push(
          pending.then(
            () => quiet.add(sessionId),
            () => quiet.add(sessionId),
          ),
        );
      }
      if (waits.length > 0) await settleWithin(Promise.all(waits), quiesceMs, schedule);
      // Take a snapshot and hand it over: Sessions that are launched after the point are still written to `quiet`, and what the caller reads must be
      // The "moment of asking" fact - a collection that grows on its own behind the scenes is much more dangerous than a conservative collection.
      return new Set(quiet);
    },
  };
}

/**
 * Dispose's per-session release: unsubscribe from activity observation, undo backoff and redrive, **register for silence**, and then wait until the flight turns to close after landing.
 * actor runtime.
 *
 * runtime.close first cancels and waits for subagents, tools and auxiliary tasks to be completed, and then releases node_repl and browser resources.
 * dispose still returns synchronously, and the closing failure is logged and retained in the ledger; the drain of App.close must receive the failure.
 *
 * Register and use the current state.turn; dispose returns synchronously, and the actual release of the Promise is left to the owner drain.
 */
export function releaseActorSessions(
  deps: AgentRuntimeWorkflowDriverDeps,
  sessions: Iterable<SessionState>,
  ledger: ActorSessionQuiescenceLedger,
): Promise<void> {
  const releases: Promise<void>[] = [];
  for (const state of sessions) {
    state.modelActivity.unsubscribe();
    state.cancelRedrive?.();
    state.cancelRedrive = undefined;
    ledger.noteDisposed(state.sessionId, state.turn);
    // Turn off admission for each actor first and issue a cancellation before waiting; you cannot let the first slow turn prevent the remaining actors from stopping.
    state.runtime.beginShutdown?.();
    const owned = state.runtime.close();
    const release = (async () => {
      const results = await Promise.allSettled([state.turn, owned]);
      const ownedResult = results[1];
      if (ownedResult?.status === "rejected") throw ownedResult.reason;
    })();
    void release.catch((error: unknown) =>
      deps.logger?.warn?.("Workflow actor cleanup failed", {
        event: "dynamic_workflow.actor_runtime.close_failed",
        sessionId: state.sessionId,
        errorMessage: error instanceof Error ? error.message : String(error),
      }),
    );
    ledger.trackRelease(release, () => state.runtime.close());
    releases.push(release);
  }
  const completion = Promise.allSettled(releases).then((results) => {
    const failure = results.find((result) => result.status === "rejected");
    if (failure?.status === "rejected") throw failure.reason;
  });
  // The caller of synchronous dispose does not have to wait; failure is left on the ledger and App.close must consume it.
  void completion.catch(() => undefined);
  return completion;
}

/** Wait for `work` to be implemented, up to `delayMs`. Return when reaching the point (without throwing it away), and the alarm clock will be removed after any branch. */
async function settleWithin(
  work: Promise<unknown>,
  delayMs: number,
  schedule: (callback: () => void, delayMs: number) => () => void,
): Promise<void> {
  let cancel: (() => void) | undefined;
  const deadline = new Promise<void>((resolve) => {
    cancel = schedule(resolve, delayMs);
  });
  try {
    await Promise.race([work, deadline]);
  } finally {
    // The alarm clock must be removed when work is landed first: a setTimeout that has not yet sounded will drag the CLI exit to the upper limit.
    cancel?.();
  }
}
