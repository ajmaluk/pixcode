// First subscription hydration of detached live child (dwf workflow actor / subagent child).
//
// Bug root cause (raison d'etre of this document): This type of subsession does not have its own bootstrap record - event manager
// ingestDetachedLiveSession takes the sink route of the parent record. Used by old loadPersistedEvents
// context.sessions.get(childSessionId) Get it directly. If you can’t get it, it will return synthesized:false.
// performHydration Therefore, take the "retain healthy live publisher" early exit branch and merge the three sources of durable transcript
// Never executed: Only this live event enters the projection, and any persistent text that does not appear in the form of a live event is lost.
// amend-resume is exactly this form - it copies the transcript prefix of the predecessor actor directly into the session store
// To seed a new actor session (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md), the sidebar will only have this round of increments.
//
// Coverage:
//   1. child has no record + persistent parentID points to live parent record → seed prefix and live increment are in the projection at the same time
//   2. The child has neither record nor can it fall to any record via parentID → maintain the behavior before repair (empty, non-synthetic)
//   3. A session that has a record of its own will still fetch the record directly and will not be overwritten by the parentID fallback.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createInMemorySessionEventStore, createSqliteSessionStore } from "@pixcode/adapters/storage";
import { conversationTopic } from "@pixcode/shared/pixcode-protocol-v4";
import type {
  EventId,
  MessageId,
  MessagePart,
  ModelId,
  ModelProviderId,
  ProjectId,
  SessionEvent,
  SessionEventType as SessionEventTypeUnion,
  SessionEventStorePort,
  SessionId,
  TraceId,
  TurnId,
} from "@pixcode/contracts";
import { SessionEventType } from "@pixcode/contracts";
import { createConversationV4Gateway } from "../src/pixcode-protocol/v4-bridge.js";
import type {
  PixCodeProtocolAgentServerContext,
  PixCodeProtocolSessionRecord,
} from "../src/pixcode-protocol/server-types.js";

type TestSessionStore = Awaited<ReturnType<typeof createSqliteSessionStore>>;

const WORKSPACE_PATH = "/tmp/pixcode-detached-child";
const PARENT_SESSION_ID = "sess_parent_chat" as SessionId;
const CHILD_SESSION_ID = "sess_actor_child" as SessionId;

class EventLog {
  private seq = 0;

  constructor(private readonly sessionId: string) {}

  push(
    type: SessionEventTypeUnion,
    payload: unknown,
    opts: { turnId?: string } = {},
  ): SessionEvent {
    this.seq += 1;
    return {
      id: `${this.sessionId}-event-${this.seq}` as EventId,
      sessionId: this.sessionId as SessionId,
      turnId: opts.turnId as TurnId | undefined,
      type,
      timestamp: new Date(1_700_000_000_000 + this.seq * 1000),
      traceId: "trace-detached" as TraceId,
      sequenceNumber: this.seq,
      payload,
    } as SessionEvent;
  }
}

async function saveUserTextMessage(
  store: TestSessionStore,
  sessionId: SessionId,
  messageId: MessageId,
  text: string,
  created: number,
): Promise<void> {
  await store.saveMessage({
    id: messageId,
    sessionID: sessionId,
    role: "user",
    time: { created },
    agent: "pixcode-agent",
    model: { providerID: "glm" as ModelProviderId, modelID: "glm-4-air" as ModelId },
    tools: {},
  });
  await store.savePart({
    id: `${messageId}_text` as MessagePart["id"],
    sessionID: sessionId,
    messageID: messageId,
    type: "text",
    text,
    time: { start: created, end: created },
  });
}

async function saveAssistantTextMessage(
  store: TestSessionStore,
  sessionId: SessionId,
  messageId: MessageId,
  parentMessageId: MessageId,
  text: string,
  created: number,
): Promise<void> {
  await store.saveMessage({
    id: messageId,
    sessionID: sessionId,
    role: "assistant",
    time: { created, completed: created },
    parentID: parentMessageId,
    providerID: "glm" as ModelProviderId,
    modelID: "glm-4-air" as ModelId,
    mode: "build",
    agent: "pixcode-agent",
    path: { cwd: WORKSPACE_PATH, root: WORKSPACE_PATH },
    cost: 0,
    tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
  });
  await store.savePart({
    id: `${messageId}_text` as MessagePart["id"],
    sessionID: sessionId,
    messageID: messageId,
    type: "text",
    text,
    time: { start: created, end: created },
  });
}

/** Seeding form of amend-resume: the precursor transcript prefix is ​​copied directly into the new actor session's store. */
async function seedActorTranscriptPrefix(
  store: TestSessionStore,
  sessionId: SessionId,
  label: string,
): Promise<void> {
  await saveUserTextMessage(
    store,
    sessionId,
    `${sessionId}-seed-0` as MessageId,
    `${label} seeded question`,
    1,
  );
  await saveAssistantTextMessage(
    store,
    sessionId,
    `${sessionId}-seed-1` as MessageId,
    `${sessionId}-seed-0` as MessageId,
    `${label} seeded answer`,
    2,
  );
}

/**
 * Contains only fields actually touched by loadPersistedEvents: shared event store, artifact reader,
 * Runtime model selection (getSessionModelSelection) and workspace used for contextWindow analysis. Just leave the rest of the abilities blank.
 * When missing, the gateway's seed hook will always return null for the child (the child has no record).
 */
function makeBackingRecord(eventStore: SessionEventStorePort): PixCodeProtocolSessionRecord {
  return {
    app: {
      readToolResultArtifact: async () => ({ content: "" }),
      runtime: {
        getSessionModelSelection: () => ({ providerId: "glm", modelId: "glm-4-air" }),
        // listSessionSubagents only reads the session if it itself has a record (live complement of subagent projection);
        // There is no subagent here, just return an empty projection.
        // readSessionContextUsage (synchronized read capacity seed in loadPersistedEvents since staging 6d4c3cc571) to read
        // projection.contextWindow / contextUsed; just give a minimum projection, and the subagent projection is empty.
        getProjection: async () => ({ contextUsed: 0, contextWindow: 200_000 }) as never,
      },
      sessionId: PARENT_SESSION_ID,
    },
    createdAt: 0,
    eventStore,
    persistence: "immediate",
    stateRevision: 1,
    updatedAt: 0,
    workspace: {
      workspaceKey: `local:${WORKSPACE_PATH}`,
      workspacePath: WORKSPACE_PATH,
    },
  } as unknown as PixCodeProtocolSessionRecord;
}

function makeContext(input: {
  sessions: Map<string, PixCodeProtocolSessionRecord>;
  store: TestSessionStore;
}): PixCodeProtocolAgentServerContext {
  const context = {
    appRuntimePreferences: {
      askUserQuestionAutoResolutionEnabled: false,
      modelIoFullRetentionEnabled: false,
    },
    deps: { sessionStore: input.store },
    notify: () => {},
    requestClient: async () => {
      throw new Error("detached-child hydration test does not issue reverse requests");
    },
    sessions: input.sessions,
    v4Interactions: { resolve: () => false },
    workspaceModelCatalogs: new Map(),
  } as unknown as PixCodeProtocolAgentServerContext;
  return context;
}

/** Child's live in-flight turn: TurnStarted has no final event → cold merge is recognized as the memory authoritative turn. */
async function ingestLiveTurn(
  gateway: ReturnType<typeof createConversationV4Gateway>,
  eventStore: SessionEventStorePort,
  sessionId: string,
  liveText: string,
): Promise<void> {
  const log = new EventLog(sessionId);
  const events = [
    log.push(SessionEventType.SessionCreated, { mode: "build", contextWindow: 200_000 }),
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: `${liveText} question` },
      { turnId: `${sessionId}-turn-live` },
    ),
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: `${liveText} delta`, done: false },
      { turnId: `${sessionId}-turn-live` },
    ),
  ];
  for (const event of events) {
    // Production form: child runtime shares event store with parent runtime (archived by child sessionId),
    // The same event is routed to the detached live channel of the gateway via the external sink of the parent record.
    await eventStore.append(event);
    gateway.ingestDetachedLiveSession(sessionId, event);
  }
}

async function snapshotRowTexts(
  gateway: ReturnType<typeof createConversationV4Gateway>,
  sessionId: string,
): Promise<string[]> {
  const result = await gateway.subscribe({
    topic: conversationTopic(sessionId),
    connectionId: `conn-${sessionId}`,
    clientMode: "desktop-continuous",
  });
  const payload = result.initialFrame?.payload;
  if (payload?.kind !== "snapshot") throw new Error("Expected snapshot initial frame");
  return payload.snapshot.rows.window.flatMap((row) =>
    "text" in row && typeof row.text === "string" && row.text.length > 0 ? [row.text] : [],
  );
}

describe("v4 detached live child's first subscription hydration", () => {
  let tempRoot: string;
  let store: TestSessionStore;

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "pixcode-detached-child-"));
    store = await createSqliteSessionStore({ dbPath: join(tempRoot, "sessions.db") });
  });

  afterEach(async () => {
    store.close();
    await rm(tempRoot, { force: true, recursive: true });
  });

  async function createSessionRow(sessionId: SessionId, parentId?: SessionId): Promise<void> {
    await store.createSession({
      id: sessionId,
      ...(parentId ? { parentID: parentId } : {}),
      projectID: "project_detached_child" as ProjectId,
      slug: `slug-${sessionId}`,
      directory: WORKSPACE_PATH,
      path: WORKSPACE_PATH,
      title: `session ${sessionId}`,
      version: "test-version",
      time: { created: 1, updated: 4 },
    });
  }

  it("child has no record: after the persistent parentID falls to the parent record, the seed prefix and live increment are visible at the same time", async () => {
    await createSessionRow(PARENT_SESSION_ID);
    await createSessionRow(CHILD_SESSION_ID, PARENT_SESSION_ID);
    await seedActorTranscriptPrefix(store, CHILD_SESSION_ID, "actor");

    const eventStore = createInMemorySessionEventStore();
    const sessions = new Map<string, PixCodeProtocolSessionRecord>([
      [PARENT_SESSION_ID, makeBackingRecord(eventStore)],
    ]);
    const context = makeContext({ sessions, store });
    const gateway = createConversationV4Gateway(context);
    context.v4Gateway = gateway;

    await ingestLiveTurn(gateway, eventStore, CHILD_SESSION_ID, "live");
    const texts = await snapshotRowTexts(gateway, CHILD_SESSION_ID);

    // There were only two lines here for live before the fix: the seeding prefix never entered the projection.
    expect(texts).toContain("actor seeded question");
    expect(texts).toContain("actor seeded answer");
    expect(texts).toContain("live question");
    expect(texts).toContain("live delta");
    // The order must also be "seeding prefix first, live round last".
    expect(texts.indexOf("actor seeded answer")).toBeLessThan(texts.indexOf("live delta"));
  });

  it("The child has neither record nor parentID nor any record: maintain the empty non-synthetic hydration before repair.", async () => {
    const orphanParentId = "sess_parent_not_resident" as SessionId;
    await createSessionRow(orphanParentId);
    await createSessionRow(CHILD_SESSION_ID, orphanParentId);
    await seedActorTranscriptPrefix(store, CHILD_SESSION_ID, "orphan");

    const eventStore = createInMemorySessionEventStore();
    // There is only one session in the registry that is not related to this child: the parentID cannot find the resident record.
    const sessions = new Map<string, PixCodeProtocolSessionRecord>([
      [PARENT_SESSION_ID, makeBackingRecord(eventStore)],
    ]);
    const context = makeContext({ sessions, store });
    const gateway = createConversationV4Gateway(context);
    context.v4Gateway = gateway;

    await ingestLiveTurn(gateway, eventStore, CHILD_SESSION_ID, "live");
    const texts = await snapshotRowTexts(gateway, CHILD_SESSION_ID);

    expect(texts).toEqual(["live question", "live delta"]);
  });

  it("A session with its own record will still access its own record directly and will not be overwritten by the parentID fallback.", async () => {
    await createSessionRow(PARENT_SESSION_ID);
    // The session has its own record, and the persistence layer also remembers the parentID; direct access must take precedence.
    await createSessionRow(CHILD_SESSION_ID, PARENT_SESSION_ID);
    await seedActorTranscriptPrefix(store, CHILD_SESSION_ID, "self");

    const ownEventStore = createInMemorySessionEventStore();
    const parentEventStore = createInMemorySessionEventStore();
    const sessions = new Map<string, PixCodeProtocolSessionRecord>([
      [PARENT_SESSION_ID, makeBackingRecord(parentEventStore)],
      [CHILD_SESSION_ID, makeBackingRecord(ownEventStore)],
    ]);
    const context = makeContext({ sessions, store });
    const gateway = createConversationV4Gateway(context);
    context.v4Gateway = gateway;

    // Discriminator: Put a forged event in the store of the parent record that can only be read through the parentID fallback.
    // It should not appear in the projection when direct access is in effect.
    await ingestLiveTurn(gateway, ownEventStore, CHILD_SESSION_ID, "live");
    const decoy = new EventLog(`${CHILD_SESSION_ID}-decoy`);
    await parentEventStore.append({
      ...decoy.push(
        SessionEventType.ModelStreaming,
        { kind: "text_delta", delta: "parent record pollution", done: false },
        { turnId: `${CHILD_SESSION_ID}-turn-live` },
      ),
      sessionId: CHILD_SESSION_ID,
    });

    const texts = await snapshotRowTexts(gateway, CHILD_SESSION_ID);
    expect(texts).toContain("self seeded question");
    expect(texts).toContain("live delta");
    expect(texts.join("")).not.toContain("parent record pollution");
  });
});
