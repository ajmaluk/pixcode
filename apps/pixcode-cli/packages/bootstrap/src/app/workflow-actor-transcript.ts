// ============================================================
// Two things about actor session transcription: boundary counting and seed truncation replication (amend-resume)
// ============================================================
//
// These two things must live in the same module because they share a loadability invariant:
//
//   Boundary N ⇒ Copy the first N messages of the source conversation, just to get the complete transcription "up to the ask".
//
// The only reason why it is established is that counting messages and copying messages go through the same access interface ({@link ActorTranscriptStore.messages}),
// It is also the one read when core's `resumeFromStore` is rehydrated (core/src/runtime/methods/resume.ts).
// As long as one of the three readers changes to another caliber (such as counting only active branches, or counting by parts), the boundary will be in the eyes of the two readers.
// It is two lengths, and the truncated transcript will have one more or one less text - and that is the "top text seen by the model" and "the boundary between the journal notes"
// A quietly misplaced look. Therefore: **The counting caliber needs to be changed, and the three places must be changed at the same time**.
//
// The key property of the count offset (rather than the message id interval) is that the prefix remains unchanged after copying: the id changes completely after copying into a new session.
// The count remains unchanged, so the boundary value of the copied ask remains valid in the new session - chain revision (B copies from A, C then copies from B)
// The foundation is this.

import {
  createMessageId,
  createPartId,
  type Logger,
  type MessageId,
  type MessageInfo,
  type MessagePart,
  type MessageWithParts,
  type PartId,
  type SessionId,
} from "@pixcode/contracts";
import { cloneMessageForFork, clonePartForFork } from "@pixcode/core";
import { WorkflowError, type ActorSessionSeed } from "@pixcode/dynamic-workflow";

/**
 * The session transcription access interface required on the driver side: read all messages of a session, write a message/part.
 *
 * Structurally, it is a true subset of {@link import("@pixcode/contracts").SessionStorePort}, so production directly
 * Just pass it in from the session store. The reason for narrowing is the same as the journal / task-link port of run service: driver
 * Only these three methods are needed, and declaring the entire store will make "the driver relies on the full capabilities of the session store" true.
 */
export interface ActorTranscriptStore {
  messages(input: { sessionID: SessionId }): Promise<MessageWithParts[]>;
  saveMessage(input: MessageInfo): Promise<void>;
  savePart(input: MessagePart): Promise<void>;
}

/**
 * The number of messages currently persisted in an actor session (the value of ask boundary accounting).
 *
 * Only those that fall into the library: the driver asks this number at the end of an exchange, and the runtime's message persistence is already awaited within the turn.
 * Completed (core's persistMessage/persistPart), so the amount dropped at this moment is the entire output of this exchange.
 */
export async function countActorTranscript(
  store: ActorTranscriptStore,
  sessionId: SessionId,
): Promise<number> {
  return (await store.messages({ sessionID: sessionId })).length;
}

/**
 * Copies the first `seed.messageCount` messages (along with their respective parts) from the source session into the target session.
 *
 * Three properties:
 *
 * 1. **Precursor read only**. Each message and part copied out has a new ID - `message.id` / `part.id` is the primary key of the whole database.
 *    The upsert of `saveMessage` will change `session_id` to a new value when the ids conflict (adapters'
 *    messages.ts). Moving the ID as it is is not "copying", it is moving the predecessor's transcription. id recasting then requires `parentID`
 *    With part inline anchors followed by remapping, this is exactly what core's fork cloner {@link cloneMessageForFork}/
 *    {@link clonePartForFork} has done the right thing (fork is the same action as this function: copy one paragraph by value to another
 *    session, child is continued with local id), so they are reused here instead of writing a second copy.
 * 2. **Impotent and never written into an already running session**. Two skipping rules are indispensable:
 *
 *    - The target already has ≥ messageCount messages, that is, the entire section is skipped: that is the case of resume after the crash of revised run - session id
 *      It is cast purely deterministically from (runId, actorRef), and the one obtained by re-hanging is the one that already contains the "copied + new" content.
 *      Conversation, copying it again is equivalent to doubling the above text.
 *    - If there is a message in the target that is not the seed id of this session (see {@link seededMessageId}), it will also be skipped.
 *      Conversations that only contain seed messages have a prefix of "copied to half" and are filled in as usual; conversations that contain other things have their own
 *      History, not a single byte is allowed to be touched.
 *
 *    The second article was added on 2026-09-19. The root cause is not the collapse but the **boundary will grow**: `inFlight.messageBoundary` taken from
 *    The number of messages in the predecessor session at this moment is the only number in the import cache that is not a journal fact (see
 *    dynamic-workflow-import.ts file header). when it grows in size between builds (the predecessor is resumed and rewritten)
 *    several rounds, or a late background notification message falls in), a normal "stop → resume" of the revised run will bring
 *    A larger M is adjusted here again; if the target already has its own live message but the total number is still < M, the old rules will be copied again
 *    0..M-1 - The first N messages are upserts (harmless) to existing seed ids, and N..M-1 is a **new id**, so the predecessor message is
 *    Appended to the history of this session** (`message.sequence` takes `max+1` when inserting, and adapters
 *    messages.ts). It was a passage that read backwards and forwards, did not belong to this subagent, and was silent.
 *    "Only touch it if it contains all seed IDs" Block this matter at the **replication point** at once, and prevent any non-journal facts in the future
 *    They are all established, and there is no need to prove one by one that they will not become larger.
 * 3. **Lack of material means loud failure**. The source session does not exist (read back empty) or is shorter than bounds, indicating that the service was constructed from the journal fact
 *    The seed store cannot be redeemed - corruption level, not downgradeable (the half that can be downgraded is in the door on the service side:
 *    Candidates with missing sessions on the chain should be discarded there).
 *
 * @returns The actual number of copied items; `undefined` means skipping (both rules are attributed to this return value, because the caller is
 *          Both are handled the same: no more hydration a second time, see seedActorSession in workflow-driver-transcript.ts).
 */
export async function seedActorTranscript(input: {
  logger?: Logger;
  seed: ActorSessionSeed;
  store: ActorTranscriptStore;
  targetSessionId: SessionId;
}): Promise<number | undefined> {
  const { logger, seed, store, targetSessionId } = input;
  const existing = await store.messages({ sessionID: targetSessionId });
  if (existing.length >= seed.messageCount) return undefined;
  if (!holdsOnlySeedMessages(existing, targetSessionId)) {
    // One note: walking here means that the seed boundary is larger than last time, and this is the only place where you can see it.
    logger?.warn?.("Dynamic workflow actor session already has its own history; seeding skipped", {
      event: "dynamic_workflow.actor.seed_skipped_live_session",
      existingMessageCount: existing.length,
      messageCount: seed.messageCount,
      module: "bootstrap.app",
      sessionId: targetSessionId,
    });
    return undefined;
  }

  const source = await store.messages({ sessionID: seed.sourceSessionId as SessionId });
  if (source.length < seed.messageCount) {
    throw new WorkflowError(
      "DriverError",
      `Cannot seed the subagent transcript: source session ${seed.sourceSessionId} has only ` +
        `${source.length} messages, but the boundary requires the first ${seed.messageCount}.`,
      { mismatch: { expected: String(seed.messageCount), got: String(source.length) } },
    );
  }

  // Old id → New id: The parent ID of the assistant and the embedded anchor point of the part are remapped according to it. The prefixes are consecutive,
  // Therefore, the earlier message referenced by each message must already be in the table (the subscript is strictly increasing).
  const messageIds = new Map<MessageId, MessageId>();
  for (let index = 0; index < seed.messageCount; index++) {
    const message = source[index]!;
    const nextMessageId = seededMessageId(targetSessionId, index);
    const cloned = cloneMessageForFork(message.info, {
      forkedSessionId: targetSessionId,
      messageIdMap: messageIds,
      nextMessageId,
    });
    messageIds.set(message.info.id, nextMessageId);
    await store.saveMessage(cloned);
    for (const [partIndex, part] of message.parts.entries()) {
      await store.savePart(
        clonePartForFork(part, {
          forkedSessionId: targetSessionId,
          messageIdMap: messageIds,
          nextMessageId,
          nextPartId: seededPartId(targetSessionId, index, partIndex),
        }),
      );
    }
  }
  return seed.messageCount;
}

/**
 * Is there **only** the seed copy of this session in the target session (the i-th item happens to be the i-th item of {@link seededMessageId}).
 *
 * The criterion uses id instead of number or time: the seed id is purely determined by (target session, subscript), so "Did I copy this message?"
 * There's an answer that doesn't rely on any clocks, nor on anything other than the read order. Empty sessions are treated as true (I haven’t copied it yet,
 * Of course you can copy it). `messages()` returns in ascending order of `sequence`, and the seeds are written in subscript order, so the subscript is the position.
 */
function holdsOnlySeedMessages(
  existing: readonly MessageWithParts[],
  targetSessionId: SessionId,
): boolean {
  return existing.every(
    (message, index) => message.info.id === seededMessageId(targetSessionId, index),
  );
}

/**
 * id of seed copy: by (target session, prefix_subscript) Pure OK.
 *
 * What you buy with certainty is the **repairability of half-copy**: the copy crashes halfway, and the existing rows will be upserted back with the same id when re-hanging.
 * Instead of growing another one next to it. The session id already contains runId and actorRef, so copies of two different target sessions will naturally not collide.
 */
function seededMessageId(targetSessionId: SessionId, index: number): MessageId {
  return createMessageId(`${targetSessionId}-seed-${index}`);
}

function seededPartId(targetSessionId: SessionId, index: number, partIndex: number): PartId {
  return createPartId(`${targetSessionId}-seed-${index}-${partIndex}`);
}
