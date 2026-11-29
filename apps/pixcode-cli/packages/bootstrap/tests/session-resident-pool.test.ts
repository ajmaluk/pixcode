// Session resident pool acceptance network (spec: apps/pixcode-cli/docs/design/v2/session-idle-deactivation.md):
// A single app-server actively recycles long-term idle runtime with idle TTL and uses high/low water LRU
// Limit the number of sudden residents; operations, background work, subscriptions, and protocol operations must be kept alive first.
//
// Three layers of coverage:
// - Pool unit (fake host): TTL, high/low water LRU, protection conditions, operation lease,
//   fresh facts secondary validation, waitForDeactivation gates and failure isolation.
// - Execution surface unit (stub context): memory removal is completed in the same sync slice (unsubscribe → gateway deactivation →
//   sessions.delete), app.close is asynchronous; repeated calls are idempotent.
// - Integration (true sqlite + PixCodeProtocolAgentServer + binder): subscribe → unsubscribe →
//   Capacity rebalance deactivation → sessions-index subscribers cannot receive session.removed → then subscribe to cold recovery to complete
//   snapshot; then activate the gate to suspend concurrent subscribe before app.close is completed.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createProtocolBrowserControlBroker } from "../src/pixcode-protocol/browser-control-broker.js";
import { createSqliteSessionStore } from "@pixcode/adapters/storage";
import type {
  MessageId,
  MessagePart,
  ModelId,
  ModelProviderId,
  ProjectId,
  SessionId,
  WorkspaceId,
} from "@pixcode/contracts";
import { pixcodeProtocolMethods, type PixCodeProtocolMessage } from "@pixcode/shared";
import {
  V4_METHODS,
  conversationTopic,
  conversationTopicFrameSchema,
  sessionsIndexTopic,
  routedTopicWireFrameSchema,
  sessionsIndexTopicFrameSchema,
  v4ConversationSubscribeResultSchema,
  v4SessionsIndexSubscribeResultSchema,
  V4_NOTIFICATIONS,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  SessionResidentPool,
  type SessionDeactivationDecision,
  type SessionResidencyFacts,
  type SessionResidentPoolOptions,
  type SessionResidentPoolHost,
} from "../src/pixcode-protocol/session-resident-pool.js";
import {
  acquireSessionResidencyFinalization,
  deactivateSessionRecord,
  getSessionLifecycle,
  runWithSessionResidencyFinalization,
} from "../src/pixcode-protocol/session-residency.js";
import type {
  PixCodeProtocolAgentDependencies,
  PixCodeProtocolAgentServerContext,
  PixCodeProtocolSessionRecord,
} from "../src/pixcode-protocol/server-types.js";
import { PixCodeProtocolAgentServer } from "../src/pixcode-protocol/server.js";
import { createFakeApp } from "./helpers/fake-pixcode-app.js";
import type { PixCodeApp } from "../src/app/types.js";

// ── Resident pool unit (fake host)───────────────────────────────────────────────

function idleFacts(overrides: Partial<SessionResidencyFacts> = {}): SessionResidencyFacts {
  return {
    hasPendingInteractions: false,
    hasQueuedCommands: false,
    hasLegacySubscriber: false,
    hasResidencyBlockingWork: false,
    hasSubscribers: false,
    lastActivityAt: 0,
    persisted: true,
    ...overrides,
  };
}

interface FakeHost {
  host: SessionResidentPoolHost;
  sessions: Map<string, SessionResidencyFacts>;
  deactivated: Array<{ sessionId: string; decision: SessionDeactivationDecision }>;
  errors: Array<{
    sessionId: string;
    error: unknown;
    decision: SessionDeactivationDecision;
  }>;
  setDeactivateImpl(impl: (sessionId: string) => Promise<void>): void;
  setReadImpl(impl: (sessionId: string) => SessionResidencyFacts | null): void;
}

function makeFakeHost(): FakeHost {
  const sessions = new Map<string, SessionResidencyFacts>();
  const deactivated: Array<{
    sessionId: string;
    decision: SessionDeactivationDecision;
  }> = [];
  const errors: Array<{
    sessionId: string;
    error: unknown;
    decision: SessionDeactivationDecision;
  }> = [];
  let deactivateImpl = async (sessionId: string): Promise<void> => {
    sessions.delete(sessionId);
  };
  let readImpl = (sessionId: string) => sessions.get(sessionId) ?? null;
  return {
    host: {
      deactivate: (sessionId) => deactivateImpl(sessionId),
      listSessionIds: () => [...sessions.keys()],
      onDeactivated: (sessionId, decision) => deactivated.push({ sessionId, decision }),
      onError: (sessionId, error, decision) => errors.push({ sessionId, error, decision }),
      readResidencyFacts: (sessionId) => readImpl(sessionId),
    },
    sessions,
    deactivated,
    errors,
    setDeactivateImpl: (impl) => {
      deactivateImpl = impl;
    },
    setReadImpl: (impl) => {
      readImpl = impl;
    },
  };
}

interface TestClock {
  advance(ms: number): void;
  now(): number;
}

function createTestClock(initialNow = 0): TestClock {
  let current = initialNow;
  return {
    advance(ms) {
      current += ms;
    },
    now: () => current,
  };
}

function makePool(fake: FakeHost, options: SessionResidentPoolOptions = {}): SessionResidentPool {
  return new SessionResidentPool(fake.host, options);
}

function sessionIds(entries: Array<{ sessionId: string }>): string[] {
  return entries.map((entry) => entry.sessionId);
}

async function waitForAll(pool: SessionResidentPool, sessionIds: string[]): Promise<void> {
  await Promise.all(sessionIds.map((sessionId) => pool.waitForDeactivation(sessionId)));
}

describe("SessionResidentPool", () => {
  it.each([
    [{ targetCount: -1 }, "targetCount"],
    [{ targetCount: 3, highWaterCount: 2 }, "highWaterCount"],
    [{ idleTimeoutMs: -1 }, "idleTimeoutMs"],
  ] as const)("reject illegal mixed policy parameters: %o", (options, expectedField) => {
    const fake = makeFakeHost();
    expect(() => makePool(fake, options)).toThrow(expectedField);
  });

  it("Only TTL starts when eligible appears for the first time. After timeout, it will be recycled even if it is lower than target.", async () => {
    const fake = makeFakeHost();
    const clock = createTestClock(1_000);
    fake.sessions.set("sess-idle", idleFacts());
    const pool = makePool(fake, {
      highWaterCount: 16,
      idleTimeoutMs: 100,
      now: clock.now,
      targetCount: 8,
    });

    pool.rebalance();
    clock.advance(99);
    pool.rebalance();
    expect(fake.sessions.has("sess-idle")).toBe(true);

    clock.advance(1);
    pool.rebalance();
    await pool.waitForDeactivation("sess-idle");

    expect(sessionIds(fake.deactivated)).toEqual(["sess-idle"]);
    expect(fake.deactivated[0]?.decision).toMatchObject({
      idleMs: 100,
      reason: "idle_timeout",
    });
  });

  it("touch will reset idle TTL", async () => {
    const fake = makeFakeHost();
    const clock = createTestClock();
    fake.sessions.set("sess-idle", idleFacts());
    const pool = makePool(fake, {
      highWaterCount: 16,
      idleTimeoutMs: 100,
      now: clock.now,
      targetCount: 8,
    });

    pool.rebalance();
    clock.advance(90);
    pool.touch("sess-idle");
    pool.rebalance();
    clock.advance(99);
    pool.rebalance();
    expect(fake.sessions.has("sess-idle")).toBe(true);

    clock.advance(1);
    pool.rebalance();
    await pool.waitForDeactivation("sess-idle");
    expect(sessionIds(fake.deactivated)).toEqual(["sess-idle"]);
  });

  it("The protection fact will clear the old TTL, and the time will start from the new eligible time after the protection is lifted.", async () => {
    const fake = makeFakeHost();
    const clock = createTestClock();
    fake.sessions.set("sess-background", idleFacts());
    const pool = makePool(fake, {
      highWaterCount: 16,
      idleTimeoutMs: 100,
      now: clock.now,
      targetCount: 8,
    });

    pool.rebalance();
    clock.advance(90);
    fake.sessions.set("sess-background", idleFacts({ hasResidencyBlockingWork: true }));
    pool.rebalance();
    clock.advance(100);
    fake.sessions.set("sess-background", idleFacts());
    pool.rebalance();
    expect(fake.sessions.has("sess-background")).toBe(true);

    clock.advance(99);
    pool.rebalance();
    expect(fake.sessions.has("sess-background")).toBe(true);
    clock.advance(1);
    pool.rebalance();
    await pool.waitForDeactivation("sess-background");
    expect(sessionIds(fake.deactivated)).toEqual(["sess-background"]);
  });

  it("When highWater is exceeded, press LRU to recycle to target", async () => {
    const fake = makeFakeHost();
    fake.sessions.set("sess-1", idleFacts({ lastActivityAt: 100 }));
    fake.sessions.set("sess-2", idleFacts({ lastActivityAt: 200 }));
    fake.sessions.set("sess-3", idleFacts({ lastActivityAt: 300 }));
    fake.sessions.set("sess-4", idleFacts({ lastActivityAt: 400 }));
    fake.sessions.set("sess-5", idleFacts({ lastActivityAt: 500 }));
    const pool = makePool(fake, {
      highWaterCount: 4,
      idleTimeoutMs: 1_000,
      now: () => 0,
      targetCount: 2,
    });

    pool.rebalance();
    await waitForAll(pool, ["sess-1", "sess-2", "sess-3"]);

    expect(sessionIds(fake.deactivated)).toEqual(["sess-1", "sess-2", "sess-3"]);
    expect(fake.deactivated.every((entry) => entry.decision.reason === "high_water_lru")).toBe(
      true,
    );
    expect([...fake.sessions.keys()]).toEqual(["sess-4", "sess-5"]);
  });

  it("No recycling will occur when resident is equal to highWater and TTL has not expired.", () => {
    const fake = makeFakeHost();
    for (let index = 1; index <= 4; index += 1) {
      fake.sessions.set(`sess-${index}`, idleFacts());
    }
    const pool = makePool(fake, {
      highWaterCount: 4,
      idleTimeoutMs: 100,
      now: () => 0,
      targetCount: 2,
    });

    pool.rebalance();

    expect(fake.deactivated).toEqual([]);
    expect(fake.sessions.size).toBe(4);
  });

  it("TTL and highWater will not be closed repeatedly when hit in the same round", async () => {
    const fake = makeFakeHost();
    fake.sessions.set("sess-1", idleFacts());
    fake.sessions.set("sess-2", idleFacts());
    const pool = makePool(fake, {
      highWaterCount: 1,
      idleTimeoutMs: 0,
      now: () => 0,
      targetCount: 0,
    });

    pool.rebalance();
    await waitForAll(pool, ["sess-1", "sess-2"]);

    expect(sessionIds(fake.deactivated)).toEqual(["sess-1", "sess-2"]);
    expect(fake.deactivated.every((entry) => entry.decision.reason === "idle_timeout")).toBe(true);
  });

  it.each([
    ["runtime owned work", { hasResidencyBlockingWork: true }],
    ["draft not persisted", { persisted: false }],
    ["pending interaction", { hasPendingInteractions: true }],
    ["gateway queue not empty", { hasQueuedCommands: true }],
    ["conversation has subscribers", { hasSubscribers: true }],
    ["legacy stream has subscribers", { hasLegacySubscriber: true }],
  ] as const)("guard condition blocks: %s", async (_label, guard) => {
    const fake = makeFakeHost();
    fake.sessions.set("sess-protected", idleFacts(guard));
    const pool = makePool(fake, {
      highWaterCount: 0,
      idleTimeoutMs: 0,
      targetCount: 0,
    });

    pool.rebalance();
    await pool.waitForDeactivation("sess-protected");

    expect(fake.deactivated).toEqual([]);
    expect(fake.sessions.has("sess-protected")).toBe(true);
  });

  it("When the number of protected sessions exceeds highWater, excess is allowed and no work will be canceled.", () => {
    const fake = makeFakeHost();
    for (let index = 1; index <= 4; index += 1) {
      fake.sessions.set(`sess-${index}`, idleFacts({ hasResidencyBlockingWork: true }));
    }
    const pool = makePool(fake, {
      highWaterCount: 2,
      idleTimeoutMs: 0,
      targetCount: 1,
    });

    pool.rebalance();

    expect(fake.deactivated).toEqual([]);
    expect(fake.sessions.size).toBe(4);
  });

  it("protocol finalization lease supports nesting and release is idempotent", () => {
    const record: Pick<PixCodeProtocolSessionRecord, "residencyFinalizationCount"> = {};
    const releaseFirst = acquireSessionResidencyFinalization(record);
    const releaseSecond = acquireSessionResidencyFinalization(record);

    expect(record.residencyFinalizationCount).toBe(2);
    releaseFirst();
    releaseFirst();
    expect(record.residencyFinalizationCount).toBe(1);
    releaseSecond();
    expect(record.residencyFinalizationCount).toBe(0);
  });

  it("The protocol finalization runner releases the lease after both synchronous error throwing and asynchronous reject.", async () => {
    const record: Pick<PixCodeProtocolSessionRecord, "residencyFinalizationCount"> = {};

    await expect(
      runWithSessionResidencyFinalization(record, () => {
        throw new Error("sync failure");
      }),
    ).rejects.toThrow("sync failure");
    expect(record.residencyFinalizationCount).toBe(0);

    await expect(
      runWithSessionResidencyFinalization(record, async () => {
        throw new Error("async failure");
      }),
    ).rejects.toThrow("async failure");
    expect(record.residencyFinalizationCount).toBe(0);
  });

  it("The operation lease prevents sampler recycling and converges immediately after release.", async () => {
    const fake = makeFakeHost();
    fake.sessions.set("sess-1", idleFacts());
    const pool = makePool(fake, {
      highWaterCount: 0,
      idleTimeoutMs: 1_000,
      targetCount: 0,
    });
    const release = await pool.acquireOperation("sess-1");

    pool.rebalance();
    expect(fake.sessions.has("sess-1")).toBe(true);

    release();
    await pool.waitForDeactivation("sess-1");
    expect(sessionIds(fake.deactivated)).toEqual(["sess-1"]);
  });

  it("Process-level operation leases without explicit sessionId also prevent cross-session recycling", async () => {
    const fake = makeFakeHost();
    fake.sessions.set("sess-other", idleFacts());
    const pool = makePool(fake, {
      highWaterCount: 0,
      idleTimeoutMs: 1_000,
      targetCount: 0,
    });
    const release = await pool.acquireOperation();

    pool.rebalance();
    expect(fake.sessions.has("sess-other")).toBe(true);

    release();
    await pool.waitForDeactivation("sess-other");
    expect(sessionIds(fake.deactivated)).toEqual(["sess-other"]);
  });

  it("Fresh facts are reread before execution after candidate sorting, and protected old candidates are skipped", async () => {
    const fake = makeFakeHost();
    fake.sessions.set("sess-old", idleFacts({ lastActivityAt: 100 }));
    fake.sessions.set("sess-new", idleFacts({ lastActivityAt: 200 }));
    const reads = new Map<string, number>();
    fake.setReadImpl((sessionId) => {
      const count = (reads.get(sessionId) ?? 0) + 1;
      reads.set(sessionId, count);
      const facts = fake.sessions.get(sessionId);
      if (!facts) return null;
      if (sessionId === "sess-old" && count >= 2) {
        return { ...facts, hasSubscribers: true };
      }
      return facts;
    });
    const pool = makePool(fake, {
      highWaterCount: 1,
      idleTimeoutMs: 1_000,
      now: () => 0,
      targetCount: 1,
    });

    pool.rebalance();
    await pool.waitForDeactivation("sess-new");

    expect(sessionIds(fake.deactivated)).toEqual(["sess-new"]);
    expect(fake.sessions.has("sess-old")).toBe(true);
  });

  it("Before deactivating close, wait for new operations of the same session.", async () => {
    const fake = makeFakeHost();
    fake.sessions.set("sess-1", idleFacts());
    let releaseClose: (() => void) | undefined;
    fake.setDeactivateImpl(async (sessionId) => {
      fake.sessions.delete(sessionId);
      await new Promise<void>((resolve) => {
        releaseClose = resolve;
      });
    });
    const pool = makePool(fake, {
      highWaterCount: 0,
      idleTimeoutMs: 1_000,
      targetCount: 0,
    });
    pool.rebalance();
    expect(releaseClose).toBeDefined();

    let acquired = false;
    const acquire = pool.acquireOperation("sess-1").then((release) => {
      acquired = true;
      return release;
    });
    await Promise.resolve();
    expect(acquired).toBe(false);

    releaseClose?.();
    const release = await acquire;
    expect(acquired).toBe(true);
    release();
  });

  it("If a single close fails, it will be reported, the gate will be released, and other candidates will not be blocked.", async () => {
    const fake = makeFakeHost();
    fake.sessions.set("sess-bad", idleFacts({ lastActivityAt: 1 }));
    fake.sessions.set("sess-good", idleFacts({ lastActivityAt: 2 }));
    fake.setDeactivateImpl(async (sessionId) => {
      fake.sessions.delete(sessionId);
      if (sessionId === "sess-bad") throw new Error("close exploded");
    });
    const pool = makePool(fake, {
      highWaterCount: 0,
      idleTimeoutMs: 1_000,
      targetCount: 0,
    });

    pool.rebalance();
    await waitForAll(pool, ["sess-bad", "sess-good"]);

    expect(fake.errors).toHaveLength(1);
    const closeError = fake.errors[0]!;
    expect(closeError.sessionId).toBe("sess-bad");
    expect((closeError.error as Error).message).toBe("close exploded");
    expect(sessionIds(fake.deactivated)).toEqual(["sess-good"]);
    const release = await pool.acquireOperation("sess-bad");
    release();
  });

  it("deactivate reports when a synchronization error occurs and does not leave a deactivation gate", async () => {
    const fake = makeFakeHost();
    fake.sessions.set("sess-1", idleFacts());
    fake.setDeactivateImpl(() => {
      throw new Error("sync boom");
    });
    const pool = makePool(fake, {
      highWaterCount: 0,
      idleTimeoutMs: 1_000,
      targetCount: 0,
    });

    expect(() => pool.rebalance()).not.toThrow();
    await pool.waitForDeactivation("sess-1");

    expect(fake.errors).toHaveLength(1);
    expect((fake.errors[0]!.error as Error).message).toBe("sync boom");
  });
});

// ──Execution surface unit (stub context)─────────────────────────────────────────────

interface ExecutorHarness {
  context: PixCodeProtocolAgentServerContext;
  record: PixCodeProtocolSessionRecord;
  calls: string[];
  releaseClose(): void;
}

function makeExecutorHarness(sessionId: string): ExecutorHarness {
  const calls: string[] = [];
  let releaseClose: () => void = () => {};
  const closeGate = new Promise<void>((resolve) => {
    releaseClose = resolve;
  });
  const record = {
    app: {
      sessionId,
      close: async () => {
        calls.push("app.close");
        await closeGate;
      },
    },
    // The in-memory event store must be equivalent to "never loaded" after deactivation (session-event-store-retention.md).
    eventStore: {
      deleteSession: async (id: string) => {
        calls.push(`eventStore.deleteSession:${id}`);
      },
    },
    persistence: "immediate",
    unsubscribe: () => {
      calls.push("unsubscribe");
    },
    updatedAt: 0,
  } as unknown as PixCodeProtocolSessionRecord;
  const context = {
    notify: () => {},
    sessions: new Map([[sessionId, record]]),
    v4Gateway: {
      assertSessionRuntimeDeactivatable: () => {},
      deactivateSession: (id: string) => {
        calls.push(`gateway.deactivateSession:${id}`);
      },
    },
  } as unknown as PixCodeProtocolAgentServerContext;
  return { context, record, calls, releaseClose: () => releaseClose() };
}

describe("deactivateSessionRecord (execution surface)", () => {
  it.each([true, false])(
    "automatic reclamation removes the record then releases the browser; ok=%s decides the final lifecycle",
    async (ok) => {
      const sessionId = "sess-browser-idle";
      const harness = makeExecutorHarness(sessionId);
      harness.record.workspace = { workspacePath: "/repo", workspaceKey: "/repo" };
      const requestClient = vi.fn(async () => ({ ok: true, elapsedMs: 0 }));
      harness.context.requestClient = requestClient as typeof harness.context.requestClient;
      harness.context.deps = {
        sessionStore: { getSession: async () => ({ time: {} }) },
      } as unknown as typeof harness.context.deps;
      const broker = createProtocolBrowserControlBroker(harness.context);
      await broker.execute({
        sessionId,
        browserId: "browser-idle",
        browserGeneration: 1,
        command: { method: "getState" },
      });
      requestClient.mockResolvedValue({ ok, elapsedMs: 0 });
      harness.record.app.close = async () => {
        expect(harness.context.sessions.has(sessionId)).toBe(false);
        expect((await getSessionLifecycle(harness.context).getState(sessionId)).state).toBe(
          "stopping",
        );
        await broker.closeSession!({ sessionId });
      };
      const deactivation = deactivateSessionRecord(harness.context, sessionId);
      if (ok) await deactivation;
      else await expect(deactivation).rejects.toThrow();
      expect(requestClient).toHaveBeenLastCalledWith(
        pixcodeProtocolMethods.interactionBrowserExecute,
        expect.objectContaining({
          sessionId,
          workspaceKey: "/repo",
          command: { method: "closeSession" },
        }),
        expect.anything(),
      );
      expect((await getSessionLifecycle(harness.context).getState(sessionId)).state).toBe(
        ok ? "unloaded" : "faulted",
      );
    },
  );

  it("Memory removal is completed in the same synchronization slice, and app.close is followed by asynchronous wait.", async () => {
    const harness = makeExecutorHarness("sess-exec");
    const promise = deactivateSessionRecord(harness.context, "sess-exec");
    // The moment the call returns (not awaited): unsubscribe, gateway deactivation, and registry deletion must be completed——
    // Under JS single thread, this ensures that the subscribe/command cannot hit the window that "passes the verification but has not been removed".
    expect(harness.calls).toEqual([
      "unsubscribe",
      "gateway.deactivateSession:sess-exec",
      "app.close",
    ]);
    expect(harness.context.sessions.has("sess-exec")).toBe(false);

    let settled = false;
    void promise.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false); // close No settlement will be made before closing is completed
    harness.releaseClose();
    await promise;
    expect(settled).toBe(true);
    // The memory event store is released after app.close, which belongs to the end of the same deactivation transaction.
    expect(harness.calls.at(-1)).toBe("eventStore.deleteSession:sess-exec");
  });

  it("Idempotent silence when record does not exist", async () => {
    const harness = makeExecutorHarness("sess-exec");
    harness.releaseClose();
    await deactivateSessionRecord(harness.context, "sess-exec");
    await deactivateSessionRecord(harness.context, "sess-exec");
    expect(harness.calls.filter((entry) => entry === "unsubscribe")).toHaveLength(1);
  });

  /**
   * The deactivate of the real gateway and the execution surface preflight must reuse the same pure verification; so the current implementation will
   * Rejected by deactivate after unsubscribe, and rejected by preflight before the first side effect after fixing.
   */
  function makeThrowingGatewayHarness(sessionId: string): ExecutorHarness {
    const harness = makeExecutorHarness(sessionId);
    const assertSessionRuntimeDeactivatable = (id: string) => {
      harness.calls.push(`gateway.assertSessionRuntimeDeactivatable:${id}`);
      throw new Error(`Session command inbox is still pinned: ${id}`);
    };
    (
      harness.context as unknown as {
        v4Gateway: {
          assertSessionRuntimeDeactivatable(id: string): void;
          deactivateSession(id: string): void;
        };
      }
    ).v4Gateway = {
      assertSessionRuntimeDeactivatable,
      deactivateSession: (id: string) => {
        harness.calls.push(`gateway.deactivateSession:${id}`);
        assertSessionRuntimeDeactivatable(id);
      },
    };
    return harness;
  }

  it("Gateway deactivation does not leave a half-clear state when the verification throws an error", async () => {
    const harness = makeThrowingGatewayHarness("sess-pinned");

    await expect(deactivateSessionRecord(harness.context, "sess-pinned")).rejects.toThrow(
      "Session command inbox is still pinned",
    );

    // Bug root cause: The throwable gateway check was located after unsubscribe, resulting in resident record
    // Still in the registry but the runtime event subscription has been torn down; preflight failures must leave the available state intact.
    expect(harness.context.sessions.has("sess-pinned")).toBe(true);
    expect(harness.calls).not.toContain("unsubscribe");
  });
});

// ──Integration (real sqlite + server + binder)───────────────────────────────────

const WORKSPACE_PATH = "/workspace/idle-deactivation";
const SESSION_ID = "sess_idle_deactivate" as SessionId;
type TestSessionStore = Awaited<ReturnType<typeof createSqliteSessionStore>>;

async function requestResult(server: PixCodeProtocolAgentServer, message: PixCodeProtocolMessage) {
  const response = await server.handleMessage(message);
  if (!response || !("result" in response)) {
    throw new Error(`Expected protocol success response: ${JSON.stringify(response)}`);
  }
  return response.result;
}

async function saveTextMessage(
  store: TestSessionStore,
  sessionId: SessionId,
  messageId: MessageId,
  role: "user" | "assistant",
  text: string,
  created: number,
  parentMessageId?: MessageId,
) {
  await store.saveMessage({
    id: messageId,
    sessionID: sessionId,
    role,
    time: role === "assistant" ? { created, completed: created } : { created },
    agent: "pixcode-agent",
    ...(role === "assistant"
      ? {
          parentID: parentMessageId,
          providerID: "glm" as ModelProviderId,
          modelID: "glm-4-air" as ModelId,
          mode: "build",
          path: { cwd: WORKSPACE_PATH, root: WORKSPACE_PATH },
          cost: 0,
          tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
        }
      : {
          model: {
            providerID: "glm" as ModelProviderId,
            modelID: "glm-4-air" as ModelId,
          },
          tools: {},
        }),
  } as never);
  await store.savePart({
    id: `${messageId}_text` as MessagePart["id"],
    sessionID: sessionId,
    messageID: messageId,
    type: "text",
    text,
    time: { start: created, end: created },
  });
}

async function seedPersistedSession(dbPath: string): Promise<void> {
  const store = await createSqliteSessionStore({ dbPath });
  try {
    await store.createSession({
      id: SESSION_ID,
      projectID: "project_idle_deactivation" as ProjectId,
      slug: "idle-deactivation-session",
      directory: WORKSPACE_PATH,
      path: WORKSPACE_PATH,
      title: "Idle deactivation session",
      version: "test-version",
      time: { created: 1, updated: 2 },
    });
    await saveTextMessage(store, SESSION_ID, "msg_idle_user_1" as MessageId, "user", "question", 1);
    await saveTextMessage(
      store,
      SESSION_ID,
      "msg_idle_assistant_1" as MessageId,
      "assistant",
      "answer",
      2,
      "msg_idle_user_1" as MessageId,
    );
  } finally {
    store.close();
  }
}

interface IntegrationHarness {
  server: PixCodeProtocolAgentServer;
  store: TestSessionStore;
  createdApps: PixCodeApp[];
  sessions: Map<string, PixCodeProtocolSessionRecord>;
}

async function bootServer(
  dbPath: string,
  options: {
    appOverrides?: Partial<PixCodeApp>;
    onApp?: (app: PixCodeApp) => void;
    poolOptions?: SessionResidentPoolOptions;
  } = {},
): Promise<IntegrationHarness> {
  const store = await createSqliteSessionStore({ dbPath });
  const createdApps: PixCodeApp[] = [];
  const server = new PixCodeProtocolAgentServer({
    createPixCodeApp: (appOptions) => {
      const app = createFakeApp(appOptions, options.appOverrides ?? {});
      createdApps.push(app);
      options.onApp?.(app);
      return app;
    },
    cwd: WORKSPACE_PATH,
    sessionResidentPoolOptions: options.poolOptions ?? {
      highWaterCount: 0,
      idleTimeoutMs: 10 * 60 * 1_000,
      targetCount: 0,
    },
    sessionStore: store,
  });
  const sessions = (server as unknown as { context: PixCodeProtocolAgentServerContext }).context
    .sessions;
  return { server, store, createdApps, sessions };
}

// subscribe response is strictly ACK-only; initial snapshot is request-scoped post-response
// outbox (owned notification after response line) is parsed here and returned together.
async function subscribeConversation(
  server: PixCodeProtocolAgentServer,
  requestId: string,
  connectionId: string,
) {
  const result = await requestResult(server, {
    id: requestId,
    method: V4_METHODS.conversationSubscribe,
    params: {
      topic: conversationTopic(SESSION_ID),
      connectionId,
      clientMode: "desktop-continuous",
    },
  });
  const { ack } = v4ConversationSubscribeResultSchema.parse(result);
  const messages = server.takePostResponseMessages(requestId);
  expect(messages).toHaveLength(1);
  expect(messages[0]).toMatchObject({ method: V4_NOTIFICATIONS.conversationFrame });
  const wire = routedTopicWireFrameSchema.parse((messages[0] as { params: unknown }).params);
  if (wire.kind !== "complete") {
    throw new Error("initial-frame adapter expected one complete physical wire");
  }
  return { ack, initialFrame: conversationTopicFrameSchema.parse(wire.frame) };
}

describe("session resident pool (integrated: true sqlite + server + binder)", () => {
  let tempRoot: string;

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "pixcode-session-idle-deactivation-"));
  });

  afterEach(async () => {
    await rm(tempRoot, { force: true, recursive: true });
  });

  it("Idle session is deactivated: registry removal, no session.removed, resubscription cold recovery", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    await seedPersistedSession(dbPath);
    const clock = createTestClock(1_000);
    const { server, store, createdApps, sessions } = await bootServer(dbPath, {
      poolOptions: {
        highWaterCount: 16,
        idleTimeoutMs: 100,
        now: clock.now,
        targetCount: 8,
      },
    });
    const indexFrames: unknown[] = [];
    server.setNotificationSink((message) => {
      // After hanging the sink, cold recovery will actually send runtime preferences reverse request and wait for the response, automatically responding to avoid timeout.
      if (
        "id" in message &&
        "method" in message &&
        message.method === pixcodeProtocolMethods.sessionRequestRuntimePreferences
      ) {
        void server.handleMessage({
          id: message.id,
          result: { nativeSearchEnhancementsEnabled: true, memoryEnabled: false },
        });
        return;
      }
      if ("method" in message && message.method === V4_NOTIFICATIONS.conversationFrame) {
        const wire = routedTopicWireFrameSchema.parse((message as { params: unknown }).params);
        if (wire.kind === "complete" && wire.topic.startsWith("sessions-index/")) {
          indexFrames.push(wire.frame);
        }
      }
    });
    try {
      // Sidebar list subscribers: Verify that deactivation does not produce session.removed delta frames.
      const indexResult = await requestResult(server, {
        id: "idx-sub",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: sessionsIndexTopic(WORKSPACE_PATH),
          connectionId: "conn-index",
          clientMode: "desktop-continuous",
        },
      });
      v4SessionsIndexSubscribeResultSchema.parse(indexResult);
      server.takePostResponseMessages("idx-sub");

      const subscribed = await subscribeConversation(server, "conv-sub", "conn-desktop");
      expect(sessions.has(SESSION_ID)).toBe(true);
      expect(createdApps).toHaveLength(1);

      // The idle TTL must not start while the conversation subscriber is present.
      server.rebalanceResidentSessions();
      expect(sessions.has(SESSION_ID)).toBe(true);

      await requestResult(server, {
        id: "conv-unsub",
        method: V4_METHODS.conversationUnsubscribe,
        params: {
          topic: conversationTopic(SESSION_ID),
          connectionId: "conn-desktop",
          subscriptionId: subscribed.ack.subscriptionId,
        },
      });

      // When the subscriber leaves, it only starts a new idle TTL and retains the hot runtime when highWater is not exceeded.
      expect(sessions.has(SESSION_ID)).toBe(true);
      clock.advance(99);
      server.rebalanceResidentSessions();
      expect(sessions.has(SESSION_ID)).toBe(true);
      clock.advance(1);
      server.rebalanceResidentSessions();
      expect(sessions.has(SESSION_ID)).toBe(false);
      await (
        server as unknown as {
          context: { sessionResidentPool?: { waitForDeactivation(id: string): Promise<void> } };
        }
      ).context.sessionResidentPool?.waitForDeactivation(SESSION_ID);

      // List subscribers did not receive session.removed (sidebar items must remain intact).
      const removedFrames = indexFrames
        .map((frame) => sessionsIndexTopicFrameSchema.parse(frame))
        .filter(
          (frame) =>
            frame.payload.kind === "deltas" &&
            frame.payload.deltas.some((delta) => delta.op === "session.removed"),
        );
      expect(removedFrames).toEqual([]);

      // Re-subscribe: Restore and rebuild the record (create a second app) after going cold, and the snapshot includes history.
      const resubscribed = await subscribeConversation(server, "conv-resub", "conn-desktop-2");
      if (resubscribed.initialFrame.payload.kind !== "snapshot") {
        throw new Error("Expected cold-resume snapshot");
      }
      expect(
        resubscribed.initialFrame.payload.snapshot.rows.window.some(
          (row) => row.kind === "userInput" && row.text === "question",
        ),
      ).toBe(true);
      expect(
        resubscribed.initialFrame.payload.snapshot.rows.window.some(
          (row) => row.kind === "assistantText" && row.text === "answer",
        ),
      ).toBe(true);
      expect(sessions.has(SESSION_ID)).toBe(true);
      expect(createdApps).toHaveLength(2);
    } finally {
      store.close();
    }
  });

  it("Reactivate the gate: Before app.close is completed, the cold subscription of the same session will succeed after waiting.", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    await seedPersistedSession(dbPath);
    let releaseClose: (() => void) | undefined;
    const closeGate = new Promise<void>((resolve) => {
      releaseClose = resolve;
    });
    let closeCount = 0;
    const { server, store, createdApps, sessions } = await bootServer(dbPath, {
      appOverrides: {
        close: async () => {
          closeCount += 1;
          if (closeCount === 1) await closeGate; // Only hang the ending of the first deactivation
        },
      },
    });
    try {
      const subscribed = await subscribeConversation(server, "gate-sub", "conn-gate");
      await requestResult(server, {
        id: "gate-unsub",
        method: V4_METHODS.conversationUnsubscribe,
        params: {
          topic: conversationTopic(SESSION_ID),
          connectionId: "conn-gate",
          subscriptionId: subscribed.ack.subscriptionId,
        },
      });
      expect(sessions.has(SESSION_ID)).toBe(false); // The synchronization segment has been removed and the close is pending.

      let resubscribeSettled = false;
      const resubscribePromise = subscribeConversation(server, "gate-resub", "conn-gate-2").then(
        (result) => {
          resubscribeSettled = true;
          return result;
        },
      );
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(resubscribeSettled).toBe(false); // Gate: The ending is not completed and the new record is not materialized.
      expect(createdApps).toHaveLength(1);

      releaseClose?.();
      const resubscribed = await resubscribePromise;
      expect(resubscribed.initialFrame?.payload.kind).toBe("snapshot");
      expect(sessions.has(SESSION_ID)).toBe(true);
      expect(createdApps).toHaveLength(2);
    } finally {
      store.close();
    }
  });
});

// ── Server assembly layer configuration rollback ────────────────────────────────────────────────

describe("SessionResidentPool configuration fallback", () => {
  function makeServer(deps: Partial<PixCodeProtocolAgentDependencies>) {
    return new PixCodeProtocolAgentServer({
      createPixCodeApp: (appOptions) => createFakeApp(appOptions, {}),
      cwd: WORKSPACE_PATH,
      ...deps,
    });
  }

  function contextOf(server: PixCodeProtocolAgentServer) {
    return (server as unknown as { context: PixCodeProtocolAgentServerContext }).context;
  }

  function addIdleResident(context: PixCodeProtocolAgentServerContext, sessionId: string) {
    context.sessions.set(sessionId, {
      app: {
        close: async () => {},
        runtime: { hasResidencyBlockingWork: () => false },
      },
      legacyStreamSubscribed: false,
      persistence: "immediate",
      updatedAt: 0,
    } as unknown as PixCodeProtocolSessionRecord);
  }

  it("legacy sessionResidentTargetCount only expresses low-water and does not collapse the hysteresis window", () => {
    const server = makeServer({ sessionResidentTargetCount: 2 });
    const context = contextOf(server);
    for (const sessionId of ["s1", "s2", "s3"]) addIdleResident(context, sessionId);

    context.sessionResidentPool!.rebalance();

    // Bug root cause: legacy low-water once covered high-water at the same time, and 3 residents will be cut down to 2 immediately.
    // Let the default 16/low-water 2 hysteresis window degenerate into a zero-width window.
    expect(context.sessions.size).toBe(3);
  });

  it("Only override targetCount and do not let server construction fail when it is higher than the default high-water", () => {
    // The assembly layer should parse out the effective high-water; the test only restricts CLI startup and does not lock the specific derivation strategy.
    expect(() => makeServer({ sessionResidentPoolOptions: { targetCount: 20 } })).not.toThrow();
  });
});

// The lifecycle protocol uses a real store/server to verify that queries and changes are not just a separate state machine.
describe("session lifecycle protocol", () => {
  let root: string;
  let harness: IntegrationHarness;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "session-lifecycle-"));
    const dbPath = join(root, "sessions.sqlite");
    await seedPersistedSession(dbPath);
    harness = await bootServer(dbPath, { poolOptions: { highWaterCount: 16, targetCount: 8 } });
  });
  afterEach(async () => {
    await Promise.allSettled((harness?.createdApps ?? []).map((app) => app.close?.()));
    harness?.store.close();
    await rm(root, { recursive: true, force: true });
  });
  const call = (h: IntegrationHarness, method: string) =>
    requestResult(h.server, {
      id: Math.random().toString(),
      method: method as never,
      params: { sessionId: SESSION_ID },
    });

  it.each(["desktop-continuous", "web-remote-replayable"] as const)(
    "carries the attachment through cold open and lifecycle activation (%s)",
    async (clientMode) => {
      const workspace = { workspacePath: WORKSPACE_PATH + "/", workspaceKey: WORKSPACE_PATH + "/" };
      const requests: unknown[] = [];
      await requestResult(harness.server, {
        id: "capabilities",
        method: pixcodeProtocolMethods.runtimeCapabilities,
        params: {
          hostCapabilities: { sessionDirectorySource: true, sessionWorkspaceRouting: true },
        },
      });
      harness.server.setNotificationSink((message) => {
        if (!("id" in message) || !("method" in message)) return;
        requests.push(message.params);
        const correct = (message.params as { workspace?: unknown }).workspace;
        void harness.server.handleMessage(
          JSON.stringify(correct) === JSON.stringify(workspace)
            ? { id: message.id, result: { nativeSearchEnhancementsEnabled: false } }
            : {
                id: message.id,
                error: { code: -32602, message: "Request workspace is not owned by this CLI" },
              },
        );
      });
      const before = await harness.store.getSession(SESSION_ID);
      await requestResult(harness.server, {
        id: "open-with-workspace",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(SESSION_ID),
          connectionId: "viewer",
          clientMode,
          workspace,
        },
      });
      for (const method of [
        pixcodeProtocolMethods.sessionLifecycleRestart,
        pixcodeProtocolMethods.sessionLifecycleEnsureReady,
      ]) {
        if (method === pixcodeProtocolMethods.sessionLifecycleEnsureReady)
          await call(harness, "session/lifecycle/stop");
        await requestResult(harness.server, {
          id: method,
          method,
          params: { sessionId: SESSION_ID, workspace },
        });
        expect(harness.sessions.get(SESSION_ID)?.workspace).toEqual(workspace);
      }
      expect(requests).toHaveLength(3);
      expect(await harness.store.getSession(SESSION_ID)).toEqual(before);
      const count = harness.createdApps.length;
      const rejected = await harness.server.handleMessage({
        id: "wrong-workspace",
        method: pixcodeProtocolMethods.sessionLifecycleRestart,
        params: {
          sessionId: SESSION_ID,
          workspace: { workspacePath: "/other", workspaceKey: "/other" },
        },
      });
      expect(rejected).toHaveProperty("error");
      expect(await call(harness, "session/lifecycle/getState")).toMatchObject({ state: "ready" });
      expect(harness.createdApps).toHaveLength(count);
    },
  );

  it.each([
    pixcodeProtocolMethods.sessionLifecycleEnsureReady,
    pixcodeProtocolMethods.sessionLifecycleRestart,
  ])("rejects identity-only changes before touching a ready runtime (%s)", async (method) => {
    const sessionId = "sess_remote_identity_guard" as SessionId;
    const identity = `remote:ssh:host-a.example:22:dev:${WORKSPACE_PATH}`;
    const workspace = {
      workspacePath: WORKSPACE_PATH,
      workspaceKey: identity,
      workspaceIdentity: identity,
      remoteSessionId: "route-a",
    };
    await harness.store.createSession({
      id: sessionId,
      projectID: "remote_identity" as ProjectId,
      workspaceID: identity as WorkspaceId,
      slug: "remote-identity",
      directory: WORKSPACE_PATH,
      path: WORKSPACE_PATH,
      title: "Remote identity",
      version: "test",
      time: { created: 1, updated: 2 },
    });
    await requestResult(harness.server, {
      id: "start-remote",
      method: pixcodeProtocolMethods.sessionLifecycleEnsureReady,
      params: { sessionId, workspace },
    });
    const record = harness.sessions.get(sessionId)!;
    const close = vi.spyOn(record.app, "close");
    const state = await getSessionLifecycle(
      (harness.server as unknown as { context: PixCodeProtocolAgentServerContext }).context,
    ).getState(sessionId);
    const appsBefore = harness.createdApps.length;
    for (const workspaceIdentity of [
      `remote:ssh:host-b.example:22:other:${WORKSPACE_PATH}`,
      undefined,
    ]) {
      const response = await harness.server.handleMessage({
        id: `wrong-${workspaceIdentity ?? "missing"}`,
        method,
        params: { sessionId, workspace: { ...workspace, workspaceIdentity } },
      });
      expect(response).toMatchObject({ error: { message: "project.session-lineage-invalid" } });
      expect(close).not.toHaveBeenCalled();
      expect(harness.createdApps).toHaveLength(appsBefore);
      expect(harness.sessions.get(sessionId)).toBe(record);
      expect(
        await requestResult(harness.server, {
          id: "state",
          method: pixcodeProtocolMethods.sessionLifecycleGetState,
          params: { sessionId },
        }),
      ).toMatchObject({ state: "ready", generation: state.generation });
    }
    await requestResult(harness.server, {
      id: "correct",
      method,
      params: { sessionId, workspace },
    });
    expect(close).toHaveBeenCalledTimes(
      method === pixcodeProtocolMethods.sessionLifecycleRestart ? 1 : 0,
    );
  });

  it("settles the inbox after goal pause failure and preserves the failed stage", async () => {
    await call(harness, "session/lifecycle/ensureReady");
    const context = (harness.server as unknown as { context: PixCodeProtocolAgentServerContext })
      .context;
    const record = harness.sessions.get(SESSION_ID)!;
    record.app.readTarget = vi.fn().mockResolvedValue({ status: "active" });
    record.app.updateTargetStatus = vi.fn().mockRejectedValue(new Error("target write failed"));
    const finish = vi.spyOn(context.v4Gateway!, "finishSessionRelease");
    await expect(call(harness, "session/lifecycle/stop")).rejects.toThrow("goal_pause");
    expect(finish).toHaveBeenCalledWith(SESSION_ID);
    expect(await call(harness, "session/lifecycle/getState")).toMatchObject({ state: "faulted" });
  });

  it("queries unloaded without activation, then ensures/restarts/stops while preserving history", async () => {
    expect(await call(harness, "session/lifecycle/getState")).toMatchObject({ state: "unloaded" });
    expect(harness.createdApps).toHaveLength(0);
    await Promise.all([
      call(harness, "session/lifecycle/ensureReady"),
      call(harness, "session/lifecycle/ensureReady"),
    ]);
    expect(harness.createdApps).toHaveLength(1);
    expect(await call(harness, "session/lifecycle/getState")).toMatchObject({ state: "ready" });
    await call(harness, "session/lifecycle/restart");
    expect(harness.createdApps).toHaveLength(2);
    await call(harness, "session/lifecycle/stop");
    expect(await call(harness, "session/lifecycle/getState")).toMatchObject({ state: "unloaded" });
    expect(await harness.store.getSession(SESSION_ID)).toBeTruthy();
    expect(await harness.store.messages({ sessionID: SESSION_ID })).toHaveLength(2);
  });

  it("restarts an actively subscribed session and rebuilds its publisher", async () => {
    await subscribeConversation(harness.server, "subscribe", "desktop");
    const response = await harness.server.handleMessage({
      id: "restart",
      method: "session/lifecycle/restart" as never,
      params: { sessionId: SESSION_ID },
    });
    expect(response).toMatchObject({ result: { completed: true } });
    expect(harness.createdApps).toHaveLength(2);
    await subscribeConversation(harness.server, "resubscribe", "desktop");
    expect(harness.sessions.has(SESSION_ID)).toBe(true);
    expect(await call(harness, "session/lifecycle/getState")).toMatchObject({ state: "ready" });
  });
  it("reports partial initialization and joins legacy resume with lifecycle activation", async () => {
    harness.store.close();
    const entered = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    harness = await bootServer(join(root, "sessions.sqlite"), {
      poolOptions: { highWaterCount: 16, targetCount: 8 },
      onApp: (app) => {
        const resume = app.resume.bind(app);
        app.resume = async (...args) => {
          entered.resolve();
          await gate.promise;
          return resume(...args);
        };
      },
    });
    const first = call(harness, "session/lifecycle/ensureReady");
    await entered.promise;
    expect(await call(harness, "session/lifecycle/getState")).toMatchObject({ state: "starting" });
    const legacy = call(harness, "session/resume");
    const stop = await harness.server.handleMessage({
      id: "conflict",
      method: "session/lifecycle/stop",
      params: { sessionId: SESSION_ID },
    });
    expect(stop).toMatchObject({ error: { data: { code: "conflict" } } });
    gate.resolve();
    await Promise.all([first, legacy]);
    expect(harness.createdApps).toHaveLength(1);
  });

  it("does not recreate an instance after a close failure, including the legacy resume path", async () => {
    harness.store.close();
    harness = await bootServer(join(root, "sessions.sqlite"), {
      poolOptions: { highWaterCount: 16, targetCount: 8 },
      appOverrides: {
        close: async () => {
          throw new Error("resource still owned");
        },
      },
    });
    await call(harness, "session/lifecycle/ensureReady");
    await expect(call(harness, "session/lifecycle/stop")).rejects.toThrow();
    expect(await call(harness, "session/lifecycle/getState")).toMatchObject({ state: "faulted" });
    for (const method of [
      "session/resume",
      "session/lifecycle/ensureReady",
      "session/lifecycle/restart",
      "session/lifecycle/stop",
    ]) {
      const response = await harness.server.handleMessage({
        id: method,
        method: method as never,
        params: { sessionId: SESSION_ID },
      });
      expect(response).toMatchObject({ error: { data: { code: "recoveryRequired" } } });
    }
    expect(harness.createdApps).toHaveLength(1);
  });

  it("ignores callbacks queued by the previous instance after it is released", async () => {
    harness.store.close();
    let emit: ((event: never) => void) | undefined;
    harness = await bootServer(join(root, "sessions.sqlite"), {
      poolOptions: { highWaterCount: 16, targetCount: 8 },
      onApp: (app) => {
        app.runtime.subscribeEvents = (handlers) => {
          emit = (event) => {
            handlers.onSessionEvent?.(event);
          };
          return () => {};
        };
      },
    });
    await call(harness, "session/lifecycle/ensureReady");
    const emitOld = emit!;
    await call(harness, "session/lifecycle/restart");
    // Unconsumed old callbacks cannot parse events, let alone write to new publishers.
    expect(() =>
      emitOld({
        get type() {
          throw new Error("stale event consumed");
        },
      } as never),
    ).not.toThrow();
    expect(await call(harness, "session/lifecycle/getState")).toMatchObject({ state: "ready" });
  });
  it("owns a materialized app even when event subscription fails before initialization finishes", async () => {
    harness.store.close();
    let closed = 0;
    harness = await bootServer(join(root, "sessions.sqlite"), {
      poolOptions: { highWaterCount: 16, targetCount: 8 },
      onApp: (app) => {
        app.runtime.subscribeEvents = () => {
          throw new Error("subscribe failed");
        };
      },
      appOverrides: {
        close: async () => {
          closed += 1;
          throw new Error("resource still owned");
        },
      },
    });
    await expect(call(harness, "session/lifecycle/ensureReady")).rejects.toThrow();
    expect(closed).toBe(1);
    expect(await call(harness, "session/lifecycle/getState")).toMatchObject({ state: "faulted" });
  });
});
