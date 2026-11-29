// ============================================================
// AgentRuntime-backed WorkflowDriver: Transcription orchestration (two driver-private things of amend-resume)
// ============================================================
// workflow-driver.ts reaches the upper limit of oxlint max-lines (400 lines), and arranges the transcription on the driver side——
// Different actor transcription truncation (seedActorSession), ask boundary accounting count (countSessionTranscript) and writeback
// (journalAskMessageBoundary) - Split this file into free functions; the public side remains unchanged. The mechanism itself still lives in
// workflow-actor-transcript.ts (copying and counting), here are just three calls made by the driver and their failure choices.
// The original method body is retained verbatim, only `this.deps` / `this.journal` is replaced with the deps passed in explicitly.

import type { SessionId } from "@pixcode/contracts";
import type { AgentRuntime } from "@pixcode/core";
import {
  refToString,
  WorkflowError,
  type ActorSessionSeed,
  type InstanceRef,
} from "@pixcode/dynamic-workflow";
import { countActorTranscript, seedActorTranscript } from "./workflow-actor-transcript.js";
import type { AgentRuntimeWorkflowDriverDeps, SessionState } from "./workflow-driver-types.js";

/**
 * Different actors' transcription truncation (amend-resume): Copy the first N messages of the source session into the newly cast session, and then let the runtime
 * Start with this paragraph above.
 *
 * The sequence is **load-oriented** and cannot be replaced in any of the three steps:
 *   1. The factory has returned ⇒ The session row has been dropped into the database (`message.session_id` has an FK for `session(id)`, so copying it first will fail);
 *   2. Copy to the **persistence layer** instead of the memory history - the copy that the two readers rely on: the rehydration of this run,
 *      and **future revisions** to this run (chain walking will read this session as a transcribed source);
 *   3. Rehydrate the existing `resumeFromStore` (re-hook the same machine as resume) and never create another hydration path.
 *      At this moment, the conversation line and message have just been placed, so they will not be copied here. launch The one on the side `SessionNotFound → brand new`
 *      The downgraded branch: the cause of that branch was "session cleared", whereas here it could only mean that the wiring was wrong and it failed loudly.
 *
 * **Conditions** of step 3: if it is copied, it must be hydrated; no one is copied (skipped) and the journal has recorded the session id.
 * Note that the runtime factory has just been reinstalled according to the resume path (launch's attachActorSession) and rehydrated again.
 * Only one more SessionResumed will be sent and one more SessionStart hook will be run. The case where neither condition is true (skip copying
 * And the journal has no records = the previous life collapsed between copying and putActor) still needs to be hydrated, otherwise the runtime will bring a full
 * The message session starts with an empty context.
 *
 * This condition is true for both skipping of {@link seedActorTranscript}, there is no need to distinguish which one: Criteria for both
 * Both "the target session already has its own content", and `attachActorSession` uses the same predicate to decide whether to reattach
 * (Is there the sessionId of this actor in the journal), so the two places are always established at the same time or not at the same time.
 */
export async function seedActorSession(
  deps: AgentRuntimeWorkflowDriverDeps,
  input: {
    journaledSessionId: string | undefined;
    runtime: AgentRuntime;
    seed: ActorSessionSeed;
    sessionId: SessionId;
  },
): Promise<void> {
  const { journaledSessionId, runtime, seed, sessionId } = input;
  const store = deps.actorTranscriptStore;
  if (store === undefined) {
    throw new WorkflowError(
      "DriverError",
      `Subagent session ${sessionId} carries a transcript seed, but the driver has no ` +
        `transcript store (wiring error).`,
    );
  }
  const copied = await seedActorTranscript({
    ...(deps.logger === undefined ? {} : { logger: deps.logger }),
    seed,
    store,
    targetSessionId: sessionId,
  });
  if (copied === undefined && journaledSessionId !== undefined) return;
  await runtime.resumeFromStore();
}

/** Count the number of messages that have been dropped in this session; if failed, the accounting will be abandoned (the boundary is absent, not a wrong boundary). */
export async function countSessionTranscript(
  deps: AgentRuntimeWorkflowDriverDeps,
  state: SessionState,
  instance: InstanceRef,
): Promise<number | undefined> {
  const store = deps.actorTranscriptStore;
  if (store === undefined) return undefined;
  try {
    return await countActorTranscript(store, state.sessionId);
  } catch (error) {
    deps.logger?.warn?.("Dynamic workflow ask message boundary count failed", {
      errorMessage: error instanceof Error ? error.message : String(error),
      event: "dynamic_workflow.ask.message_boundary.count_failed",
      instance: refToString(instance),
      module: "bootstrap.app",
      sessionId: state.sessionId,
    });
    return undefined;
  }
}

/**
 * Write the message number boundary into the journal line of this ask (`NodeRecord.messageBoundary`).
 *
 * Same family as stats backfill**: the record written by the engine during settlement does not contain this field (it is a fact owned by the driver), so here
 * Use the same set of reading, modification and writing - `getNode` to get the entire record that has just been settled, only add the boundary and then `putNode`, status / result /
 * actorSeq / inputHash / stats None. It is necessary to write after the settlement: the engine's settlement is the entire replacement, written after
 * It would have been erased before.
 *
 * Write every ask, without distinguishing between named/anonymous, revision/normal run: **Anonymous or not is determined only when imported**, and any run
 * All are potential precursors to future revisions. The cost is one small write per ask.
 *
 * There are two reasons for early exit: the record is not there (the run has been cleared) and there is nowhere to write; `currentInstance` has been replaced to indicate this session
 * The next ask has already started, and the length counted at this moment no longer belongs to this exchange - rather let the boundary be absent (this ask cannot be imported),
 * Don't write a larger value (truncation will add an extra paragraph to the opening of the next ask).
 */
export function journalAskMessageBoundary(
  deps: AgentRuntimeWorkflowDriverDeps,
  state: SessionState,
  instance: InstanceRef,
  boundary: number,
): void {
  const key = refToString(instance);
  if (state.currentInstance !== undefined && refToString(state.currentInstance) !== key) return;
  const runId = deps.runId ?? "run";
  try {
    const recorded = deps.journal.getNode(runId, instance.siteId, instance.ordinal);
    if (recorded === undefined) return;
    deps.journal.putNode({ ...recorded, messageBoundary: boundary });
  } catch (error) {
    // Failure in accounting writing should not trigger an ask that has been settled (and this is running on a free promise, so the throw will only become
    // unhandled rejection). The cost is the same as counting failure: the ask is not importable, and run is therefore not a precursor.
    deps.logger?.warn?.("Dynamic workflow ask message boundary write failed", {
      errorMessage: error instanceof Error ? error.message : String(error),
      event: "dynamic_workflow.ask.message_boundary.write_failed",
      instance: key,
      module: "bootstrap.app",
      runId,
    });
  }
}
