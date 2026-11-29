/**
 * The two rules of idempotent seed truncation replication and "never write to an already running session"
 * (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Driver side: boundaries and seeding").
 *
 * True SQLite session storage: The criteria for these two rules are the message id and the number of messages, and the return order of `messages()`
 * (In ascending order of `sequence`) This is exactly half of the criterion - using a fake store assumes the property being tested.
 */

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createSqliteSessionStore } from "@pixcode/adapters/storage";
import {
  createMessageId,
  createPartId,
  type MessageId,
  type MessagePart,
  type SessionId,
} from "@pixcode/contracts";
import { WorkflowError } from "@pixcode/dynamic-workflow";
import {
  seedActorTranscript,
  type ActorTranscriptStore,
} from "../src/app/workflow-actor-transcript.js";

const SOURCE = "sess-source" as SessionId;
const TARGET = "sess-target" as SessionId;
const CWD = "/tmp/dwf-seed";

type Store = ActorTranscriptStore & {
  close(): void;
  createSession(input: unknown): Promise<unknown>;
};

/**
 * The id rule of the seed copy must be word-for-word consistent with the `seededMessageId` of workflow-actor-transcript.ts——
 * This is the criterion for "whether I copied this message in", so even the prefix of `createMessageId` has to go through the same function.
 */
function seedId(sessionId: SessionId, index: number): MessageId {
  return createMessageId(`${sessionId}-seed-${index}`);
}

async function saveMessage(
  store: ActorTranscriptStore,
  input: {
    id: MessageId;
    sessionId: SessionId;
    text: string;
    at: number;
    /** The default is a part id bound to the message id; the seed prefix should be the one produced (see {@link fillSeeded}). */
    partId?: MessagePart["id"];
  },
): Promise<void> {
  await store.saveMessage({
    id: input.id,
    sessionID: input.sessionId,
    role: "user",
    time: { created: input.at },
    path: { cwd: CWD, root: CWD },
  } as never);
  await store.savePart({
    id: input.partId ?? (`${input.id}_text` as MessagePart["id"]),
    sessionID: input.sessionId,
    messageID: input.id,
    type: "text",
    text: input.text,
    time: { start: input.at, end: input.at },
  } as never);
}

/** Source session: `count` identifiable messages. */
async function fillSource(store: ActorTranscriptStore, count: number): Promise<void> {
  for (let index = 0; index < count; index++) {
    await saveMessage(store, {
      id: `src-${index}` as MessageId,
      sessionId: SOURCE,
      text: `source ${index}`,
      at: index + 1,
    });
  }
}

/**
 * Target session: `count` messages with **seed id** (a copied prefix).
 *
 * The IDs of messages and parts are all cast according to the production set (`seededMessageId` / `seededPartId`), because the copy relies on
 * "Same id upsert": If the part id is different, re-copying will create an extra part under the same message instead of overwriting it.
 */
async function fillSeeded(store: ActorTranscriptStore, count: number): Promise<void> {
  for (let index = 0; index < count; index++) {
    await saveMessage(store, {
      id: seedId(TARGET, index),
      sessionId: TARGET,
      text: `seeded ${index}`,
      at: index + 1,
      partId: createPartId(`${TARGET}-seed-${index}-0`),
    });
  }
}

async function textsOf(store: ActorTranscriptStore, sessionId: SessionId): Promise<string[]> {
  const messages = await store.messages({ sessionID: sessionId });
  return messages.map((message) =>
    message.parts.map((part) => (part.type === "text" ? part.text : "")).join(""),
  );
}

/** `message.session_id` has an FK on `session(id)`, so both session lines have to fall first. */
async function createSessionRow(store: Store, sessionId: SessionId): Promise<void> {
  await store.createSession({
    id: sessionId,
    projectID: "project_dwf_seed",
    slug: `slug-${sessionId}`,
    directory: CWD,
    path: CWD,
    title: `session ${sessionId}`,
    version: "test-version",
    time: { created: 1, updated: 1 },
  } as never);
}

async function withStore(body: (store: Store) => Promise<void>): Promise<void> {
  const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-seed-"));
  const store = (await createSqliteSessionStore({
    dbPath: join(tempRoot, "session.sqlite"),
  })) as unknown as Store;
  try {
    await createSessionRow(store, SOURCE);
    await createSessionRow(store, TARGET);
    await body(store);
  } finally {
    store.close();
    await rm(tempRoot, { force: true, recursive: true });
  }
}

describe("seedActorTranscript — skip rules", () => {
  it("The target already has ≥ messageCount items → skip the entire section (the normal behavior of resume after a crash)", async () => {
    await withStore(async (store) => {
      await fillSource(store, 4);
      await fillSeeded(store, 3);

      const copied = await seedActorTranscript({
        seed: { sourceSessionId: SOURCE, messageCount: 3 },
        store,
        targetSessionId: TARGET,
      });
      expect(copied).toBeUndefined();
      expect(await textsOf(store, TARGET)).toEqual(["seeded 0", "seeded 1", "seeded 2"]);
    });
  });

  // The half-prefix left by a crash during copying: it's all the seed id, so it's safe to fill it up.
  it("The target has only k < N seed messages → fill up to N", async () => {
    await withStore(async (store) => {
      await fillSource(store, 4);
      await fillSeeded(store, 1);

      const copied = await seedActorTranscript({
        seed: { sourceSessionId: SOURCE, messageCount: 3 },
        store,
        targetSessionId: TARGET,
      });
      expect(copied).toBe(3);
      // The first one was upsert with the same id as the content of the source, and the last two are newly copied; the order is consistent with the source.
      expect(await textsOf(store, TARGET)).toEqual(["source 0", "source 1", "source 2"]);
    });
  });

  // A later snapshot of the same ask: the target still only has the seed message, so it's safe to extend to M.
  it("The target is N seed messages, and the boundary is extended to M > N → extended to M", async () => {
    await withStore(async (store) => {
      await fillSource(store, 5);
      await fillSeeded(store, 2);

      const copied = await seedActorTranscript({
        seed: { sourceSessionId: SOURCE, messageCount: 4 },
        store,
        targetSessionId: TARGET,
      });
      expect(copied).toBe(4);
      expect(await textsOf(store, TARGET)).toEqual([
        "source 0",
        "source 1",
        "source 2",
        "source 3",
      ]);
    });
  });

  /**
   * The core defense line of this round: the target already has its own live message, and the reconstructed boundary is larger than the total number of targets.
   *
   * The old rule will copy 0..M-1 - the previous ones are upserts to the seed id, and N..M-1 is the new id, so the predecessor message is
   * Appended to the session's own history** (`sequence` takes max+1 when inserting). It was a story that was upside down and upside down.
   * Doesn't belong above this subagent, and quietly.
   */
  it("The target already has its own live message → do not write a single byte, even if the total number is less than messageCount", async () => {
    await withStore(async (store) => {
      await fillSource(store, 9);
      await fillSeeded(store, 2);
      // Two items came out of this session: the id is not the seed id.
      await saveMessage(store, {
        id: "live-0" as MessageId,
        sessionId: TARGET,
        text: "live 0",
        at: 10,
      });
      await saveMessage(store, {
        id: "live-1" as MessageId,
        sessionId: TARGET,
        text: "live 1",
        at: 11,
      });
      const before = await textsOf(store, TARGET);

      const copied = await seedActorTranscript({
        seed: { sourceSessionId: SOURCE, messageCount: 7 },
        store,
        targetSessionId: TARGET,
      });
      expect(copied).toBeUndefined();
      expect(await textsOf(store, TARGET)).toEqual(before);
      // In particular: no predecessor message is appended to the live message.
      expect(await textsOf(store, TARGET)).toEqual(["seeded 0", "seeded 1", "live 0", "live 1"]);
    });
  });

  it("Empty targets are copied as usual", async () => {
    await withStore(async (store) => {
      await fillSource(store, 3);

      const copied = await seedActorTranscript({
        seed: { sourceSessionId: SOURCE, messageCount: 2 },
        store,
        targetSessionId: TARGET,
      });
      expect(copied).toBe(2);
      expect(await textsOf(store, TARGET)).toEqual(["source 0", "source 1"]);
    });
  });

  // Sources shorter than the boundary are corruption-level: the service-side gate should have discarded such candidates first (see countSource over there).
  it("Source session shorter than bounds → DriverError", async () => {
    await withStore(async (store) => {
      await fillSource(store, 2);

      await expect(
        seedActorTranscript({
          seed: { sourceSessionId: SOURCE, messageCount: 5 },
          store,
          targetSessionId: TARGET,
        }),
      ).rejects.toThrow(WorkflowError);
      expect(await textsOf(store, TARGET)).toEqual([]);
    });
  });

  it("Skip writing into a running session and write a warn (the only visible place where the border grows)", async () => {
    await withStore(async (store) => {
      await fillSource(store, 9);
      await fillSeeded(store, 1);
      await saveMessage(store, {
        id: "live-0" as MessageId,
        sessionId: TARGET,
        text: "live 0",
        at: 10,
      });
      const warnings: { message: string; context?: Record<string, unknown> }[] = [];

      await seedActorTranscript({
        logger: {
          warn: (message: string, context?: Record<string, unknown>) =>
            warnings.push({ message, context }),
        } as never,
        seed: { sourceSessionId: SOURCE, messageCount: 7 },
        store,
        targetSessionId: TARGET,
      });

      expect(warnings).toHaveLength(1);
      expect(warnings[0]?.context).toMatchObject({
        event: "dynamic_workflow.actor.seed_skipped_live_session",
        existingMessageCount: 2,
        messageCount: 7,
      });
    });
  });
});
