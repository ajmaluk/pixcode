import { mcpUiInstances } from "../src/pixcode-protocol/mcp-ui/instances.js";
import { createMcpUiHandlers } from "../src/pixcode-protocol/mcp-ui/index.js";
import { createExampleSessionAccess } from "../src/pixcode-protocol/mcp-ui/contract.example.js";
import { DatabaseSync } from "node:sqlite";
// M5 cold recovery (open historical session) acceptance network: memory registry is empty after CLI restart, v4 subscribes to historical session
// The record must be pulled up through host.resumePersistedSession instead of throwing it
// "Session is not active" (real bug: after restarting the desktop, click the sidebar history session and it will always be "Connecting").
//
// Two layers of coverage:
// - gateway unit (stub host): single flight idempotent / complete event log hydration path /
//   notFound vs resumeFailed Error typing / The host does not implement the degenerate behavior of the hook.
// - Integration (true sqlite sessionStore + PixCodeProtocolAgentServer + binder):
//   Write transcript → Reopen the library (simulate CLI restart, context.sessions is empty) →
//   v4 subscribe → snapshot contains historical lines (transcript synthesis path) → sendText sends another round successfully;
//   restoreWarning semantic fidelity (sendText is rejected when there is no available model in the workspace);
//   store No such session → fault.subscribe.sessionNotFound.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { PassThrough } from "node:stream";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSqliteSessionStore } from "@pixcode/adapters/storage";
import {
  pixcodeProtocolMethods,
  pixcodeSessionStateSnapshotSchema,
  type PixCodeProtocolMessage,
} from "@pixcode/shared";
import {
  V4_METHODS,
  applyConversationDeltas,
  type ConversationSnapshot,
  V4_NOTIFICATIONS,
  commandAckSchema,
  conversationTopic,
  conversationTopicFrameSchema,
  routedTopicWireFrameSchema,
  sessionsIndexTopic,
  sessionsIndexTopicFrameSchema,
  v4ConversationSubscribeResultSchema,
  v4ConversationRowsRangeResultSchema,
  v4SessionsIndexSubscribeResultSchema,
  type ConversationTopicFrame,
} from "@pixcode/shared/pixcode-protocol-v4";
import type {
  EventId,
  MessageId,
  MessagePart,
  MessageWithParts,
  ModelId,
  ModelProviderId,
  ProjectId,
  SessionEvent,
  SessionId,
  TraceId,
  WorkspaceId,
} from "@pixcode/contracts";
import {
  CompactTrigger,
  PLUGIN_DISCOVERY_INPUT,
  SESSION_ENTRY_MODEL_SELECTION,
  SessionEventType,
  type CompactBoundaryPayload,
} from "@pixcode/contracts";
import {
  ModelConfig,
  ModelOptionSpecsConfig,
  ModelPropertiesConfig,
  ProviderRegistry,
  type Provider,
} from "@pixcode/provider";
import {
  ConversationV4Gateway,
  V4SubscribeSessionUnavailableError,
  type ColdSessionResumeOutcome,
} from "../src/pixcode-protocol-v4/index.js";
import { resolveSessionContextUsage } from "../src/pixcode-protocol/session-mapper.js";
import { getRegistryBackedModel } from "../src/app/provider-registry-selection.js";
import { PixCodeProtocolAgentServer } from "../src/pixcode-protocol/server.js";
import { PixCodeProtocolNdjsonConnection } from "../src/pixcode-protocol/transport.js";
import type { SessionUsageSeed } from "../src/pixcode-protocol-v4/product-projection.js";
import type { PixCodeApp, PixCodeAppOptions } from "../src/app/types.js";
import { createApiKeyProviderConfig } from "./provider-config-fixtures.js";
import { createRegistryBackedTestApp } from "./helpers/registry-backed-test-app.js";
import {
  HISTORY_MARKER,
  SURVIVOR_ID,
  seedFailedForkRace,
} from "../../adapters/tests/fixtures/session-transaction-race.js";
import { answerReplyLanguageRequest } from "./helpers/fake-host-requests.js";

// ── gateway unit layer (stub host, mode alignment v4-gateway.test.ts)───────────────────

interface ColdHostStub {
  sessions: Set<string>;
  frames: ConversationTopicFrame[];
  errors: Array<{ scope: string; error: unknown }>;
  resumeCalls: string[];
  debugMessages: string[];
  resumeThoughtLevels: Array<string | undefined>;
  resumeImpl: (sessionId: string) => Promise<ColdSessionResumeOutcome>;
  persistedEvents: Map<string, SessionEvent[]>;
  usageSeeds: Map<string, SessionUsageSeed>;
  synthesizedSessions: Set<string>;
}

function makeColdHost(): ColdHostStub {
  const host: ColdHostStub = {
    sessions: new Set(),
    frames: [],
    errors: [],
    resumeCalls: [],
    debugMessages: [],
    resumeThoughtLevels: [],
    // Default piling: successful recovery = the session enters the memory registry (corresponding to binder's resumeSession to create a record).
    resumeImpl: async (sessionId) => {
      host.sessions.add(sessionId);
      return { status: "resumed" };
    },
    persistedEvents: new Map(),
    usageSeeds: new Map(),
    synthesizedSessions: new Set(),
  };
  return host;
}

function coldResumeHook(host: ColdHostStub) {
  return async (sessionId: string, resumeThoughtLevel?: string) => {
    host.resumeCalls.push(sessionId);
    host.resumeThoughtLevels.push(resumeThoughtLevel);
    return await host.resumeImpl(sessionId);
  };
}

function makeColdGateway(
  host: ColdHostStub,
  options: { withResumeHook?: boolean; now?: () => number } = {},
): ConversationV4Gateway {
  const withResumeHook = options.withResumeHook ?? true;
  return new ConversationV4Gateway(
    {
      sessionExists: (sessionId) => host.sessions.has(sessionId),
      emitWireFrame: (wire) => {
        if (wire.kind !== "complete" || !wire.topic.startsWith("conversation/")) {
          throw new Error("cold-resume test adapter only accepts complete conversation wires");
        }
        host.frames.push(wire.frame as ConversationTopicFrame);
      },
      executeCommand: async () => undefined,
      ...(withResumeHook
        ? {
            resumePersistedSession: coldResumeHook(host),
          }
        : {}),
      loadPersistedEvents: async (sessionId) => ({
        events: host.persistedEvents.get(sessionId) ?? [],
        synthesized: host.synthesizedSessions.has(sessionId),
      }),
      getSessionUsageSeed: (sessionId) => host.usageSeeds.get(sessionId) ?? null,
      onError: (scope, error) => host.errors.push({ scope, error }),
      onDebug: (message) => host.debugMessages.push(message),
    },
    {
      now: options.now ?? (() => 1_700_000_999_000),
      createLogEpoch: () => "epoch-cold",
    },
  );
}

function makeEvent(
  sessionId: string,
  seq: number,
  type: SessionEvent["type"],
  payload: unknown,
): SessionEvent {
  return {
    id: `event-${seq}` as EventId,
    sessionId: sessionId as SessionId,
    turnId: undefined,
    type,
    timestamp: new Date(1_700_000_000_000 + seq * 1000),
    traceId: "trace-cold" as TraceId,
    sequenceNumber: seq,
    payload,
  } as SessionEvent;
}

function subscribeParams(sessionId: string) {
  return {
    topic: conversationTopic(sessionId),
    connectionId: "conn-cold",
    clientMode: "desktop-continuous",
  };
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

function nextMacrotask(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

describe("v4 cold recovery (gateway unit)", () => {
  it("rowsRange resident-only: cold session reports proto.sessionNotResident, no cold recovery", async () => {
    const host = makeColdHost();
    host.persistedEvents.set("sess-cold", [
      makeEvent("sess-cold", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    ]);
    const gateway = makeColdGateway(host);

    await expect(
      gateway.rowsRange({ sessionId: "sess-cold", limit: 30, residency: "resident-only" }),
    ).rejects.toMatchObject({ reasonCode: "proto.sessionNotResident" });
    expect(host.resumeCalls).toEqual([]);
  });

  it("rowsRange resident-only: The session in memory returns the latest page as usual", async () => {
    const host = makeColdHost();
    host.sessions.add("sess-live");
    host.persistedEvents.set("sess-live", [
      makeEvent("sess-live", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    ]);
    const gateway = makeColdGateway(host);

    const result = await gateway.rowsRange({
      sessionId: "sess-live",
      limit: 30,
      residency: "resident-only",
    });
    expect(Array.isArray(result.rows)).toBe(true);
    expect(host.resumeCalls).toEqual([]);
  });

  it("Cold subscription does not load the session: a single READY completes activation and hydration", async () => {
    const host = makeColdHost();
    host.persistedEvents.set("sess-cold", [
      makeEvent("sess-cold", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    ]);
    const gateway = makeColdGateway(host);

    const result = await gateway.subscribe(subscribeParams("sess-cold"));
    expect(host.resumeCalls).toEqual(["sess-cold"]);
    expect(result.ack.mode).toBe("snapshot");
    expect(result.ack.openTiming).toMatchObject({
      version: 1,
      sessionRuntimeState: "cold",
      cliSessionRestoreMs: expect.any(Number),
      initialFrameEncodeMs: expect.any(Number),
      snapshotRowCount: expect.any(Number),
    });
    expect(result.initialFrame?.payload.kind).toBe("snapshot");
    // The fact that cold recovery completion is only observable from the agent side (E2E's subsession cold recovery barrier relies on it);
    // Lifecycle refactoring has deleted this diagnostic, so E2E cannot wait for any completion signal.
    expect(host.debugMessages).toContain("cold resume completed session=sess-cold");
  });

  it("Todo123: The same batch of capacity seeds will not be queried twice, and the new model and usage will overwrite the old seeds during recovery.", async () => {
    const entered = deferred();
    const release = deferred();
    const getSessionUsageSeed = vi.fn(() => null);
    const sessionId = "sess-usage-race";
    const gateway = new ConversationV4Gateway({
      sessionExists: () => true,
      emitWireFrame: () => {},
      executeCommand: async () => undefined,
      getSessionUsageSeed,
      loadPersistedEvents: async () => {
        entered.resolve();
        await release.promise;
        return {
          synthesized: true,
          sourceEventSeq: 1,
          events: [
            makeEvent(sessionId, 1, SessionEventType.SessionCreated, { contextWindow: 1_000_000 }),
          ],
          usageSeed: {
            contextWindow: {
              usedTokens: 29908,
              maxTokens: 1_000_000,
              autoCompactThresholdTokens: null,
            },
          },
        };
      },
    });
    try {
      const pending = gateway.subscribe(subscribeParams(sessionId));
      await entered.promise;
      gateway.ingest(
        sessionId,
        makeEvent(sessionId, 2, SessionEventType.ModelSelected, {
          modelSelection: { providerId: "new", modelId: "new-model" },
          contextWindow: 500_000,
        }),
      );
      gateway.ingest(
        sessionId,
        makeEvent(sessionId, 3, SessionEventType.ModelComplete, {
          content: "",
          stopReason: "end_turn",
          querySource: "main_turn",
          usage: { inputTokens: 700, outputTokens: 30 },
        }),
      );
      release.resolve();
      const result = await pending;
      if (result.initialFrame?.payload.kind !== "snapshot") throw new Error("Expected snapshot");
      expect(result.initialFrame.payload.snapshot.config.model).toBe("new-model");
      expect(result.initialFrame.payload.snapshot.usage.contextWindow).toMatchObject({
        usedTokens: 730,
        maxTokens: 500_000,
      });
      expect(getSessionUsageSeed).not.toHaveBeenCalled();
    } finally {
      release.resolve();
      gateway.dispose();
    }
  });

  it("The first frame encoding time includes wire projection construction", async () => {
    const sessionId = "sess-live-initial-frame-timing";
    const host = makeColdHost();
    host.sessions.add(sessionId);
    let monotonicTime = 0;
    let simulateWireProjectionBuild = false;
    const gateway = makeColdGateway(host, {
      now: () => {
        // When the publisher builds the initial frame, it will write sentAt; it uses the open clock gap to advance the monotonic clock.
        // Deterministically verify that the build time is contained in initialFrameEncodeMs, independent of real CPU speed.
        if (simulateWireProjectionBuild) monotonicTime += 25;
        return 1_700_000_999_000;
      },
    });
    gateway.ingest(
      sessionId,
      makeEvent(sessionId, 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    );

    const nowSpy = vi.spyOn(performance, "now").mockImplementation(() => monotonicTime);
    simulateWireProjectionBuild = true;

    try {
      const result = await gateway.subscribe(subscribeParams(sessionId));
      expect(result.ack.openTiming?.initialFrameEncodeMs).toBe(25);
    } finally {
      nowSpy.mockRestore();
      gateway.dispose();
    }
  });

  it("Cold subscription only gives the task-local thought hint to the first resume", async () => {
    const host = makeColdHost();
    const gateway = makeColdGateway(host);

    await gateway.subscribe({
      ...subscribeParams("sess-cold-thought"),
      resumeThoughtLevel: "deep",
    });

    expect(host.resumeThoughtLevels).toEqual(["deep"]);
  });

  it("Desktop and mobile phones concurrently cold subscribe to the same session: activation flies alone and the first final state is consistent", async () => {
    const host = makeColdHost();
    const messages: MessageWithParts[] = [];
    const loadedPersistedMessages: unknown[] = [];
    const usagePersistedMessages: unknown[] = [];
    const resumeEntered = deferred();
    const resumeGate = deferred();
    host.resumeImpl = async (sessionId) => {
      // production registers record first before app.resume(); the second subscription will observe live at this time,
      // However, activation flight must still be added, and hydration cannot be preempted by empty materialization.
      host.sessions.add(sessionId);
      resumeEntered.resolve();
      await resumeGate.promise;
      return { status: "resumed", persistedMessages: messages };
    };
    const gateway = new ConversationV4Gateway(
      {
        sessionExists: (sessionId) => host.sessions.has(sessionId),
        resumePersistedSession: coldResumeHook(host),
        loadPersistedEvents: async (_sessionId, persistedMessages) => {
          loadedPersistedMessages.push(persistedMessages);
          return { events: [], synthesized: true };
        },
        getSessionUsageSeed: (_sessionId, persistedMessages) => {
          usagePersistedMessages.push(persistedMessages);
          return null;
        },
        emitWireFrame: () => {},
        executeCommand: async () => undefined,
      },
      { now: () => 1_700_000_999_000, createLogEpoch: () => "epoch-cold" },
    );

    const first = gateway.subscribe(subscribeParams("sess-cold"));
    const second = gateway.subscribe({
      ...subscribeParams("sess-cold"),
      clientMode: "web-remote-replayable",
      connectionId: "conn-cold-2",
    });
    // Wait until the real recovery enters the barrier before releasing it to avoid relying on the microtask layer of the internal Promise chain.
    await resumeEntered.promise;
    resumeGate.resolve();

    const [a, b] = await Promise.all([first, second]);
    expect(host.resumeCalls).toEqual(["sess-cold"]);
    expect(loadedPersistedMessages).toEqual([messages]);
    expect(usagePersistedMessages).toEqual([messages]);
    if (a.initialFrame?.payload.kind !== "snapshot") {
      throw new Error("Expected desktop snapshot frame");
    }
    if (b.initialFrame?.payload.kind !== "snapshot") {
      throw new Error("Expected mobile snapshot frame");
    }
    expect(a.ack.subscriptionId).not.toBe(b.ack.subscriptionId);
    expect(a.initialFrame.payload.snapshot).toEqual(b.initialFrame.payload.snapshot);
  });

  it("cold READY blocks command/query at the same time, and only enters the existing process once after completion.", async () => {
    const host = makeColdHost();
    const resumeStarted = deferred();
    const resumeGate = deferred();
    const hydrationStarted = deferred();
    const hydrationGate = deferred();
    const queryCommandId = "cmd-query-cold-ready";
    let discardedReady = false;
    host.resumeImpl = async (sessionId) => {
      // Reproduction: record is entered first, and the remaining admitted input becomes discarded at the end of resume.
      host.sessions.add(sessionId);
      resumeStarted.resolve();
      await resumeGate.promise;
      discardedReady = true;
      return { status: "resumed", persistedMessages: [] };
    };
    const admitCommandInput = vi.fn(async () => null);
    const executeCommand = vi.fn(async () => undefined);
    const invalidatePersistentCommandFacts = vi.fn();
    const lookupDiscardedCommand = vi.fn(async (key: { commandId: string }) =>
      discardedReady && key.commandId === queryCommandId
        ? {
            commandId: queryCommandId,
            status: "failed" as const,
            reasonCode: "fault.command.inputDiscardedOnRestart",
            revisionAtDecision: 0,
          }
        : null,
    );
    const gateway = new ConversationV4Gateway(
      {
        sessionExists: (sessionId) => host.sessions.has(sessionId),
        resumePersistedSession: coldResumeHook(host),
        loadPersistedEvents: async () => {
          hydrationStarted.resolve();
          await hydrationGate.promise;
          return { events: [], synthesized: true };
        },
        admitCommandInput,
        lookupDiscardedCommand,
        invalidatePersistentCommandFacts,
        emitWireFrame: () => {},
        executeCommand,
      },
      { now: () => 1_700_000_999_000, createLogEpoch: () => "epoch-cold" },
    );

    const sessionId = "sess-command-ready";
    const subscribing = gateway.subscribe(subscribeParams(sessionId));
    await resumeStarted.promise;
    let commandSettled = false;
    let querySettled = false;
    const commanding = gateway
      .handleCommand({
        commandId: "cmd-command-ready",
        clientId: "client-command-ready",
        sessionId,
        type: "sendText",
        payload: { text: "continue" },
        issuedAt: 1_700_000_999_000,
      })
      .then((ack) => {
        commandSettled = true;
        return ack;
      });
    const querying = gateway
      .queryCommands({ commands: [{ sessionId, commandId: queryCommandId }] })
      .then((result) => {
        querySettled = true;
        return result;
      });

    try {
      await nextMacrotask();
      expect(commandSettled).toBe(false);
      expect(querySettled).toBe(false);
      expect(admitCommandInput).not.toHaveBeenCalled();
      expect(lookupDiscardedCommand).not.toHaveBeenCalled();
      expect(executeCommand).not.toHaveBeenCalled();

      resumeGate.resolve();
      await hydrationStarted.promise;
      expect(invalidatePersistentCommandFacts).not.toHaveBeenCalled();
      await nextMacrotask();
      expect(commandSettled).toBe(false);
      expect(querySettled).toBe(false);
      expect(admitCommandInput).not.toHaveBeenCalled();
      expect(lookupDiscardedCommand).not.toHaveBeenCalled();
      expect(executeCommand).not.toHaveBeenCalled();

      hydrationGate.resolve();
      const [subscription, ack, query] = await Promise.all([subscribing, commanding, querying]);
      expect(subscription.initialFrame?.payload.kind).toBe("snapshot");
      expect(ack.status).toBe("accepted");
      expect(query.results).toEqual([
        {
          key: { sessionId, commandId: queryCommandId },
          result: {
            commandId: queryCommandId,
            status: "failed",
            reasonCode: "fault.command.inputDiscardedOnRestart",
            revisionAtDecision: 0,
          },
        },
      ]);
      expect(admitCommandInput).toHaveBeenCalledTimes(1);
      expect(executeCommand).toHaveBeenCalledTimes(1);
      expect(
        lookupDiscardedCommand.mock.calls.filter(([key]) => key.commandId === queryCommandId),
      ).toHaveLength(1);
    } finally {
      resumeGate.resolve();
      hydrationGate.resolve();
      await Promise.allSettled([subscribing, commanding, querying]);
      gateway.dispose();
    }
  });

  it("The first hydration of an existing live session does not introduce a cold READY command to wait.", async () => {
    const host = makeColdHost();
    host.sessions.add("sess-live-hydration");
    const hydrationStarted = deferred();
    const hydrationGate = deferred();
    const executeCommand = vi.fn(async () => undefined);
    const gateway = new ConversationV4Gateway({
      sessionExists: (sessionId) => host.sessions.has(sessionId),
      loadPersistedEvents: async () => {
        hydrationStarted.resolve();
        await hydrationGate.promise;
        return { events: [], synthesized: false };
      },
      emitWireFrame: () => {},
      executeCommand,
    });

    const subscribing = gateway.subscribe(subscribeParams("sess-live-hydration"));
    await hydrationStarted.promise;
    const commanding = gateway.handleCommand({
      commandId: "cmd-live-hydration",
      clientId: "client-live-hydration",
      sessionId: "sess-live-hydration",
      type: "sendText",
      payload: { text: "continue" },
      issuedAt: 1_700_000_999_000,
    });

    try {
      await nextMacrotask();
      expect(executeCommand).toHaveBeenCalledTimes(1);
      await expect(commanding).resolves.toMatchObject({ status: "accepted" });
      hydrationGate.resolve();
      await subscribing;
    } finally {
      hydrationGate.resolve();
      await Promise.allSettled([subscribing, commanding]);
      gateway.dispose();
    }
  });

  it("When there is no cold READY, the command is only parsed once by inbox.", async () => {
    const executeCommand = vi.fn(async () => undefined);
    const gateway = new ConversationV4Gateway({
      sessionExists: () => true,
      emitWireFrame: () => {},
      executeCommand,
    });
    let sessionIdReads = 0;
    const command = {
      commandId: "cmd-without-cold-ready",
      clientId: "client-without-cold-ready",
      get sessionId() {
        sessionIdReads += 1;
        return "sess-without-cold-ready";
      },
      type: "sendText",
      payload: { text: "continue" },
      issuedAt: 1_700_000_999_000,
    };

    try {
      await expect(gateway.handleCommand(command)).resolves.toMatchObject({ status: "accepted" });
      expect(executeCommand).toHaveBeenCalledTimes(1);
      expect(sessionIdReads).toBe(1);
    } finally {
      gateway.dispose();
    }
  });

  it("When the record is enrolled but cold recovery fails: command retains lifecycle error and never admits", async () => {
    const host = makeColdHost();
    const resumeStarted = deferred();
    const resumeGate = deferred();
    const resumeError = new Error("resume storage failed");
    host.resumeImpl = async (sessionId) => {
      host.sessions.add(sessionId);
      resumeStarted.resolve();
      await resumeGate.promise;
      throw resumeError;
    };
    const admitCommandInput = vi.fn(async () => null);
    const executeCommand = vi.fn(async () => undefined);
    const gateway = new ConversationV4Gateway({
      sessionExists: (sessionId) => host.sessions.has(sessionId),
      resumePersistedSession: coldResumeHook(host),
      loadPersistedEvents: async () => ({ events: [], synthesized: true }),
      admitCommandInput,
      emitWireFrame: () => {},
      executeCommand,
    });

    const subscribing = gateway.subscribe(subscribeParams("sess-command-resume-failed"));
    await resumeStarted.promise;
    const commanding = gateway.handleCommand({
      commandId: "cmd-command-resume-failed",
      clientId: "client-command-resume-failed",
      sessionId: "sess-command-resume-failed",
      type: "sendText",
      payload: { text: "continue" },
      issuedAt: 1_700_000_999_000,
    });

    try {
      resumeGate.resolve();
      const [subscribeFailure, commandFailure] = await Promise.all([
        subscribing.catch((error: unknown) => error),
        commanding.catch((error: unknown) => error),
      ]);
      expect(subscribeFailure).toBeInstanceOf(V4SubscribeSessionUnavailableError);
      expect(commandFailure).toBe(subscribeFailure);
      expect((commandFailure as V4SubscribeSessionUnavailableError).reasonCode).toBe(
        "fault.subscribe.resumeFailed",
      );
      expect(host.sessions.has("sess-command-resume-failed")).toBe(true);
      expect(admitCommandInput).not.toHaveBeenCalled();
      expect(executeCommand).not.toHaveBeenCalled();
    } finally {
      resumeGate.resolve();
      await Promise.allSettled([subscribing, commanding]);
      gateway.dispose();
    }
  });

  it("There is no such thing in the store: fault.subscribe.sessionNotFound (structured reasonCode)", async () => {
    const host = makeColdHost();
    host.resumeImpl = async () => ({ status: "notFound" });
    const gateway = makeColdGateway(host);

    const failure = await gateway
      .subscribe(subscribeParams("sess-ghost"))
      .then(() => null)
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(V4SubscribeSessionUnavailableError);
    const typed = failure as V4SubscribeSessionUnavailableError;
    expect(typed.reasonCode).toBe("fault.subscribe.sessionNotFound");
    // The renderer subscribes to the error block and directly displays the message → reasonCode must be revealed along with the text.
    expect(typed.message).toContain("fault.subscribe.sessionNotFound");
  });

  it("Recovery failed before record entry: retain the original cause and release the rejected READY entry", async () => {
    const host = makeColdHost();
    host.resumeImpl = async () => {
      // It only represents the failure of the record in production before it is registered; lifecycle recovery after registration is not the responsibility of READY.
      throw new Error("sqlite is on fire");
    };
    const gateway = makeColdGateway(host);

    const failure = await gateway
      .subscribe(subscribeParams("sess-cold"))
      .then(() => null)
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(V4SubscribeSessionUnavailableError);
    const typed = failure as V4SubscribeSessionUnavailableError;
    expect(typed.reasonCode).toBe("fault.subscribe.resumeFailed");
    expect(typed.message).toContain("sqlite is on fire");
    expect((typed.cause as Error).message).toBe("sqlite is on fire");
    expect(host.errors.some((entry) => entry.scope === "v4.subscribe.resume")).toBe(true);
    expect(host.resumeCalls).toEqual(["sess-cold"]);

    // This only proves that the rejected READY promise is not cached; it is not claimed that the activation after the record is registered can be automatically retried.
    host.resumeImpl = async (sessionId) => {
      host.sessions.add(sessionId);
      return { status: "resumed" };
    };
    const retried = await gateway.subscribe(subscribeParams("sess-cold"));
    expect(retried.initialFrame?.payload.kind).toBe("snapshot");
    expect(host.resumeCalls).toEqual(["sess-cold", "sess-cold"]);
  });

  it("Host does not implement hooks (old host/test stub): maintain not active reject with sessionNotFound", async () => {
    const host = makeColdHost();
    const gateway = makeColdGateway(host, { withResumeHook: false });
    await expect(gateway.subscribe(subscribeParams("sess-cold"))).rejects.toThrow(
      /not active.*fault\.subscribe\.sessionNotFound/,
    );
  });

  it("transcript Synthetic cold recovery: use runtime usage seed to cover 0/200,000 occupancy context meter", async () => {
    const host = makeColdHost();
    host.synthesizedSessions.add("sess-cold");
    host.persistedEvents.set("sess-cold", [
      makeEvent("sess-cold", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
      makeEvent("sess-cold", 2, SessionEventType.ModelComplete, {
        content: "",
        contextWindow: 200_000,
        querySource: "main_turn",
        stopReason: "end_turn",
        usage: {
          inputTokens: 0,
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        },
      }),
    ]);
    host.usageSeeds.set("sess-cold", {
      contextWindow: {
        usedTokens: 16_727,
        maxTokens: 1_000_000,
        autoCompactThresholdTokens: null,
        cache: {
          inputTokens: 16_638,
          cacheReadTokens: 1408,
          cacheWriteTokens: 0,
          latestHitRate: 0.08462555595624474,
          hitRate: 0.08462555595624474,
          hitRateRequestCount: 1,
          totalInputTokens: 16_638,
          totalCacheReadTokens: 1408,
          totalCacheWriteTokens: 0,
        },
        breakdown: [
          { source: "system_prompt", chars: 3236 },
          { source: "system_tool_schemas", chars: 57_600 },
        ],
      },
      cumulative: {
        inputTokens: 16_638,
        outputTokens: 89,
        cacheReadTokens: 1408,
        cacheWriteTokens: 0,
      },
    });
    const gateway = makeColdGateway(host);

    const result = await gateway.subscribe(subscribeParams("sess-cold"));
    if (result.initialFrame?.payload.kind !== "snapshot") {
      throw new Error("Expected snapshot initial frame");
    }

    expect(result.initialFrame.payload.snapshot.usage.contextWindow).toMatchObject({
      usedTokens: 16_727,
      maxTokens: 1_000_000,
      cache: { hitRate: 0.08462555595624474 },
      breakdown: [
        { source: "system_prompt", chars: 3236 },
        { source: "system_tool_schemas", chars: 57_600 },
      ],
    });
  });
});

// ──Integration layer (real sqlite store + PixCodeProtocolAgentServer + binder)──────────────

const WORKSPACE_PATH = "/workspace/cold-resume";
const workspace = { workspacePath: WORKSPACE_PATH, workspaceKey: WORKSPACE_PATH };
const REMOTE_WORKSPACE_IDENTITY =
  "remote:ssh:example.test:22:coder:/workspace/cold-resume" as WorkspaceId;
const remoteWorkspace = {
  workspaceIdentity: REMOTE_WORKSPACE_IDENTITY,
  workspaceKey: REMOTE_WORKSPACE_IDENTITY,
  workspacePath: WORKSPACE_PATH,
};
type TestSessionStore = Awaited<ReturnType<typeof createSqliteSessionStore>>;

async function requestResult(server: PixCodeProtocolAgentServer, message: PixCodeProtocolMessage) {
  const response = await server.handleMessage(message);
  if (!response || !("result" in response)) {
    throw new Error(`Expected protocol success response: ${JSON.stringify(response)}`);
  }
  return response.result;
}

function takeInitialFrameParams(
  server: PixCodeProtocolAgentServer,
  requestId: string | number,
): unknown {
  const messages = server.takePostResponseMessages(requestId);
  expect(messages).toHaveLength(1);
  expect(messages[0]).toMatchObject({ method: V4_NOTIFICATIONS.conversationFrame });
  const wire = routedTopicWireFrameSchema.parse((messages[0] as { params: unknown }).params);
  if (wire.kind !== "complete") {
    throw new Error("cold-resume initial-frame adapter expected one complete physical wire");
  }
  return wire.frame;
}

async function saveUserTextMessage(
  store: TestSessionStore,
  sessionId: SessionId,
  messageId: MessageId,
  text: string,
  created: number,
) {
  await store.saveMessage({
    id: messageId,
    sessionID: sessionId,
    role: "user",
    time: { created },
    agent: "pixcode-agent",
    model: {
      providerID: "glm" as ModelProviderId,
      modelID: "glm-4-air" as ModelId,
    },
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
) {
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

/** Minimal fake app for cold recovery integration (subset from pixcode-protocol.test.ts createFakeApp). */
interface ColdFakeAppProbe {
  getWorkflowActivityHistory?: PixCodeApp["getWorkflowActivityHistory"];
  pluginDiscoveryInputs?: boolean[];
  resumeGate?: Promise<void>;
  failResume?: boolean;
  closeCalls?: number;
  persistedMessagesReloadRequired?: boolean;
  readTodosCalls: number;
  resumeCalls: number;
  resumeEventTypes?: SessionEvent["type"][];
  resumePersistedMessagesProvided?: boolean[];
}

function createColdFakeApp(
  options: PixCodeAppOptions | undefined,
  sentInputs: Array<{ text: string }>,
  probe?: ColdFakeAppProbe,
): PixCodeApp {
  const sessionId = options?.sessionId ?? ("sess_cold" as SessionId);
  const traceId = options?.traceContext?.traceId ?? ("trace_cold" as never);
  let runtimeSink: { onSessionEvent(event: SessionEvent): Promise<void> | void } | undefined;
  let mode = options?.runtimeConfig?.mode ?? "build";
  let model = options?.runtimeConfig?.modelSelection
    ? `${options.runtimeConfig.modelSelection.providerId}/${options.runtimeConfig.modelSelection.modelId}`
    : "glm/glm-4.6";
  let thoughtLevel = options?.runtimeConfig?.modelSelection?.options?.reasoningLevel ?? "medium";
  const providerRegistry = options?.providerRegistry;
  const initialProviderId = options?.runtimeConfig?.modelSelection?.providerId ?? "glm";
  const initialModelId = options?.runtimeConfig?.modelSelection?.modelId ?? "glm-4.6";
  let runtimeContextWindow =
    options?.runtimeConfig?.contextWindow ??
    providerRegistry?.getModel(initialProviderId, initialModelId)?.config.properties
      ?.contextWindow ??
    128_000;
  const modelProperties = {
    inputFormat: {
      supportsText: true,
      supportsImage: false,
      supportsVideo: false,
      supportsAudio: false,
      supportsPdf: false,
    },
    outputFormat: { supportsText: true },
  } as const;
  const baseModels = [
    {
      ref: { providerId: "glm", modelId: "glm-4.6" },
      label: "GLM 4.6",
      providerLabel: "glm",
      properties: modelProperties,
    },
    {
      ref: { providerId: "glm", modelId: "glm-4-air" },
      label: "GLM 4 Air",
      providerLabel: "glm",
      properties: modelProperties,
    },
  ];
  let models = [...baseModels];

  return {
    ...(probe?.getWorkflowActivityHistory
      ? { getWorkflowActivityHistory: probe.getWorkflowActivityHistory }
      : {}),
    clearTarget: async () => false,
    close: async () => {
      if (probe?.closeCalls !== undefined) probe.closeCalls += 1;
    },
    connectMcpServer: async () => {
      throw new Error("MCP is not available in fake app");
    },
    continueActiveTarget: async () => null,
    disconnectMcpServer: async () => undefined,
    forkFromCheckpoint: async () => {
      throw new Error("Fork is not available in fake app");
    },
    getDefaultThoughtLevel: () => "medium",
    getLocale: () => "en-US",
    getMode: () => mode,
    getModel: () => model,
    getTheme: () => "auto",
    getThoughtLevel: () => thoughtLevel,
    generateWorkspaceText: async () => {
      throw new Error("Workspace text generation is not available in fake app");
    },
    listCheckpoints: async () => [],
    listMcpServers: async () => ({}),
    listModels: () => models,
    getModelOption: (selection) =>
      providerRegistry && getRegistryBackedModel(providerRegistry, selection),
    listPlugins: async () => ({ loaded: [], failed: [] }) as never,
    listThoughtLevels: () => ["medium", "deep"],
    loadSessionTranscript: async () => [],
    readToolResultArtifact: async (uri) => ({
      bytes: 0,
      content: "",
      contentType: "text/plain",
      uri,
    }),
    readTodos: async () => {
      if (probe) probe.readTodosCalls += 1;
      return [];
    },
    readTarget: async () => null,
    recallPreviousInputHistory: async () => null,
    recordInputHistory: async () => null,
    resume: async (resumeOptions) => {
      if (probe) probe.resumeCalls += 1;
      await probe?.resumeGate;
      if (probe?.failResume) throw new Error("controlled resume failure");
      probe?.resumePersistedMessagesProvided?.push(resumeOptions?.persistedMessages !== undefined);
      for (const [index, type] of (probe?.resumeEventTypes ?? []).entries()) {
        const payload =
          type === SessionEventType.WorkspaceHookAdmissionUpdated ||
          type === SessionEventType.WorkspaceMcpAdmissionUpdated
            ? {
                pendingCount: 0,
                bundleDigest: "cold-resume-admission",
                workspaceIdentity: WORKSPACE_PATH,
              }
            : {
                hookEventName: "SessionStart",
                hookIndex: 0,
                hookRunId: `cold-resume-hook-${index + 1}`,
              };
        await runtimeSink?.onSessionEvent(makeEvent(String(sessionId), index + 1, type, payload));
      }
      return {
        directory: options?.runtimeConfig?.workingDirectory ?? WORKSPACE_PATH,
        interruptedToolCount: 0,
        messageCount: 0,
        partCount: 0,
        persistedMessagesReloadRequired: probe?.persistedMessagesReloadRequired ?? false,
        restoredMessages: [],
        traceId,
      };
    },
    runtime: {
      beginShutdown: () => undefined,
      // The TTL pool must also read authoritative idle facts when the resident does not exceed the water level; cold recovery fake must be the same as
      // The production runtime, which explicitly declares no foreground or background work, can no longer rely on the old capacity branch to be short-circuited.
      hasActiveOrQueuedTurnWork: () => false,
      hasRunningBackgroundTasks: () => false,
      hasResidencyBlockingWork: () => false,
      // After merging, the afterLegacyStateMutation of sendText will read the foreground execution bit through auto-drain;
      // Same argument as above: fake must explicitly state that it has no foreground work, rather than having an absent property become a TypeError.
      getActiveForegroundExecutionId: () => undefined,
      getSessionModelSelection: () => {
        const separator = model.indexOf("/");
        return {
          providerId: model.slice(0, separator),
          modelId: model.slice(separator + 1),
          ...(thoughtLevel ? { options: { reasoningLevel: thoughtLevel } } : {}),
        };
      },
      getProjection: async () =>
        ({
          activeToolCalls: [],
          backgroundTasks: [],
          contextUsed: 0,
          contextWindow: runtimeContextWindow,
          createdAt: new Date(1),
          id: sessionId,
          mode,
          pendingPermissions: [],
          pendingSteerInputs: [],
          status: "idle",
          streamingToolLedger: [],
          target: null,
          totalTokenCount: 0,
          turnCount: 0,
          updatedAt: new Date(1),
        }) as never,
      getActiveTurnInfo: () => undefined,
      initializeSessionShellEnvironmentIfNeeded: () => false,
      subscribeEvents: (sink) => {
        runtimeSink = sink;
        return () => {};
      },
      updateConfig: (patch) => {
        if ("contextWindow" in patch) {
          runtimeContextWindow = patch.contextWindow ?? 0;
        }
      },
    } as never,
    sendInput: async (input, sendOptions) => {
      const text = (input as { text: string }).text;
      sentInputs.push({ text });
      probe?.pluginDiscoveryInputs?.push(sendOptions?.intent?.[PLUGIN_DISCOVERY_INPUT] === true);
      const turnStarted = {
        ...makeEvent(String(sessionId), 0, SessionEventType.TurnStarted, {
          input: text,
          inputId: sendOptions?.inputId,
          turnNumber: 3,
        }),
        turnId: "turn-cold-send",
      } as SessionEvent;
      await runtimeSink?.onSessionEvent(turnStarted);
      sendOptions?.onTurnStartedObserved?.(turnStarted);
      return { kind: "accepted" } as never;
    },
    sessionId,
    setLocale: async (locale) => ({
      configPath: "/tmp/pixcode/config.json",
      locale: locale === "zh-CN" ? "zh-CN" : "en-US",
      previousLocale: "en-US",
      requestedLocale: locale,
      traceId,
    }),
    setMode: async (nextMode) => {
      const previousMode = mode;
      mode = nextMode;
      return { mode, previousMode, traceId };
    },
    setPluginEnabled: async () => {
      throw new Error("Plugins are not available in fake app");
    },
    setTarget: async () => {
      throw new Error("Targets are not available in fake app");
    },
    setModel: async (nextModel) => {
      if (
        !models.some((option) => `${option.ref.providerId}/${option.ref.modelId}` === nextModel)
      ) {
        throw new Error(`Unsupported model in fake app: ${nextModel}`);
      }
      const previousModel = model;
      model = nextModel;
      return { model, previousModel, traceId };
    },
    setThoughtLevel: async (level) => {
      const previousThoughtLevel = thoughtLevel;
      thoughtLevel = level;
      return { previousThoughtLevel, thoughtLevel, traceId };
    },
    steerTurn: async () => ({ kind: "rejected", reason: "no_active_turn" }),
    submitPrompt: async () => {
      throw new Error("Prompt execution is not available in fake app");
    },
    traceId,
    updateTargetStatus: async () => null,
  } as PixCodeApp;
}

const SESSION_ID = "sess_cold_resume" as SessionId;
const PARENT_SESSION_ID = "sess_cold_parent" as SessionId;

function createColdProviderRegistry(): ProviderRegistry {
  const modelConfig = new ModelConfig({
    properties: new ModelPropertiesConfig({
      requiresMfjsToolSchema: false,
      contextWindow: 1_000_000,
      inputFormat: {
        supportsText: true,
        supportsImage: true,
        supportsVideo: true,
        supportsAudio: false,
        supportsPdf: true,
      },
      outputFormat: { supportsText: true },
      supportsToolCall: true,
      supportsJsonSchemaOutput: true,
      supportsNativeWebSearch: false,
      supportsMidConversationSystem: true,
    }),
    optionSpecs: new ModelOptionSpecsConfig({
      reasoningLevel: {
        values: ["medium", "deep"],
        map: '{"reasoning_effort":reasoningLevel}',
      },
      maxOutputTokens: {
        max: 32_000,
        map: '{"max_completion_tokens":maxOutputTokens}',
      },
    }),
  });
  const provider: Provider = {
    providerId: "glm",
    config: createApiKeyProviderConfig({
      apiFormat: "openai-chat-completions",
      apiKey: "sk-test",
      baseURL: "https://api.example.test/v1",
      models: ["glm-4-air", "glm-4.6"],
    }),
    models: [
      { modelId: "glm-4-air", config: modelConfig },
      { modelId: "glm-4.6", config: modelConfig },
    ],
  };
  return new ProviderRegistry([provider]);
}

describe("v4 cold recovery (integrated: true sqlite + server + binder)", () => {
  let tempRoot: string;

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "pixcode-v4-cold-resume-"));
  });

  afterEach(async () => {
    await rm(tempRoot, { force: true, recursive: true });
  });

  /** The first life: write a user/assistant transcript to the store and then close the library (simulating CLI exit). */
  async function seedPersistedSession(
    dbPath: string,
    workspaceIdentity?: WorkspaceId,
    taskType:
      | "interactive"
      | "fork"
      | "subagent_child"
      | "workflow_child"
      | "nested_workflow_child"
      | "selection_side_chat" = "interactive",
  ): Promise<void> {
    const store = await createSqliteSessionStore({ dbPath });
    try {
      await store.createSession({
        id: SESSION_ID,
        parentID: PARENT_SESSION_ID,
        taskType,
        projectID: "project_cold_resume" as ProjectId,
        ...(workspaceIdentity ? { workspaceID: workspaceIdentity } : {}),
        slug: "cold-resume-session",
        directory: WORKSPACE_PATH,
        path: WORKSPACE_PATH,
        title: "Cold resume session",
        version: "test-version",
        time: { created: 1, updated: 4 },
      });
      await saveUserTextMessage(store, SESSION_ID, "msg_cold_user_1" as MessageId, "history question one", 1);
      await saveAssistantTextMessage(
        store,
        SESSION_ID,
        "msg_cold_assistant_1" as MessageId,
        "msg_cold_user_1" as MessageId,
        "history answer one",
        2,
      );
      await saveUserTextMessage(store, SESSION_ID, "msg_cold_user_2" as MessageId, "history question two", 3);
      await saveAssistantTextMessage(
        store,
        SESSION_ID,
        "msg_cold_assistant_2" as MessageId,
        "msg_cold_user_2" as MessageId,
        "history answer two",
        4,
      );
      await store.savePart({
        id: "msg_cold_assistant_2_reasoning" as MessagePart["id"],
        sessionID: SESSION_ID,
        messageID: "msg_cold_assistant_2" as MessageId,
        type: "reasoning",
        text: "history reasoning two",
        time: { start: 4, end: 4 },
      });
      await store.savePart({
        id: "msg_cold_assistant_2_tool" as MessagePart["id"],
        sessionID: SESSION_ID,
        messageID: "msg_cold_assistant_2" as MessageId,
        type: "tool",
        callID: "call_cold_read",
        tool: "Read",
        state: {
          status: "completed",
          input: { file_path: "README.md" },
          output: "history tool output",
          title: "Read README.md",
          metadata: {},
          time: { start: 4, end: 4 },
        },
      });
    } finally {
      store.close();
    }
  }

  async function seedPersistedCompactedSession(dbPath: string): Promise<void> {
    await seedPersistedSession(dbPath);
    const store = await createSqliteSessionStore({ dbPath });
    const summaryMessageId = "msg_cold_compact_summary" as MessageId;
    const compactBoundary: CompactBoundaryPayload = {
      boundaryId: "boundary_cold_compact",
      trigger: CompactTrigger.Manual,
      preCompactTokenCount: 2,
      postCompactTokenCount: 2,
      truePostCompactTokenCount: 1,
      summarizedMessageCount: 4,
      summaryMessageIds: [summaryMessageId],
      traceId: "trace_cold_compact" as TraceId,
    };
    try {
      await store.saveMessage({
        id: summaryMessageId,
        sessionID: SESSION_ID,
        role: "user",
        time: { created: 5 },
        summary: { title: "Compact summary", body: "compressed summary", diffs: [] },
        agent: "pixcode-agent",
        model: {
          providerID: "glm" as ModelProviderId,
          modelID: "glm-4-air" as ModelId,
        },
        tools: {},
      });
      await store.savePart({
        id: "part_cold_compact_boundary" as MessagePart["id"],
        sessionID: SESSION_ID,
        messageID: summaryMessageId,
        type: "compaction",
        auto: false,
        compactBoundary,
      });
    } finally {
      store.close();
    }
  }

  /** Second life: Reopen the same db file → new server (memory registry is empty = CLI restart). */
  async function bootRestartedServer(
    dbPath: string,
    sentInputs: Array<{ text: string }>,
    probe?: ColdFakeAppProbe,
    createdAppOptions: PixCodeAppOptions[] = [],
  ) {
    const store = await createSqliteSessionStore({ dbPath });
    const providerRegistry = createColdProviderRegistry();
    const server = new PixCodeProtocolAgentServer({
      createPixCodeApp: (options) => {
        const effectiveOptions = { ...options, providerRegistry };
        createdAppOptions.push(effectiveOptions);
        return createColdFakeApp(effectiveOptions, sentInputs, probe);
      },
      cwd: WORKSPACE_PATH,
      sessionStore: store,
    });
    return { server, store };
  }

  it.each(["restart", "ensureReady"] as const)(
    "while a cold-open startup read has not returned, %s shares the lifecycle and eventually completes",
    async (operation) => {
      const dbPath = join(tempRoot, `opening-${operation}.db`);
      await seedPersistedSession(dbPath);
      const created: PixCodeAppOptions[] = [];
      const probe = { closeCalls: 0 };
      const { server, store } = await bootRestartedServer(dbPath, [], probe, created);
      const entered = deferred();
      const release = deferred();
      let completed = false;
      let response: unknown;
      try {
        await requestResult(server, {
          id: "opening",
          method: V4_METHODS.conversationSubscribe,
          params: { ...subscribeParams(SESSION_ID), historyFirst: true },
        });
        // The history has been prepared, and the next getSession is to start information reading; the barrier does not block subsequent queries.
        const getSession = store.getSession.bind(store);
        vi.spyOn(store, "getSession").mockImplementationOnce(async (id) => {
          entered.resolve();
          await release.promise;
          return getSession(id);
        });
        const frame = conversationTopicFrameSchema.parse(takeInitialFrameParams(server, "opening"));
        if (frame.payload.kind !== "snapshot") throw new Error("Expected history snapshot");
        expect(frame.payload.snapshot.runtimeInitialization?.status).toBe("initializing");
        expect(JSON.stringify(frame.payload.snapshot)).toContain("history question one");
        await entered.promise;
        expect(created).toHaveLength(0);
        const pending = server
          .handleMessage({
            id: "lifecycle",
            method:
              operation === "restart"
                ? pixcodeProtocolMethods.sessionLifecycleRestart
                : pixcodeProtocolMethods.sessionLifecycleEnsureReady,
            params: { sessionId: SESSION_ID },
          })
          .then((value) => {
            response = value;
            completed = true;
          });
        // Make sure that lifecycle requests are registered and that read windows cannot be circumvented by scheduling speed.
        await requestResult(server, {
          id: "observing",
          method: pixcodeProtocolMethods.sessionLifecycleGetState,
          params: { sessionId: SESSION_ID },
        });
        release.resolve();
        await vi.waitFor(() => expect(completed).toBe(true), { timeout: 2000 });
        await pending;
        expect(response).toMatchObject({ result: { completed: true } });
        expect(created).toHaveLength(operation === "restart" ? 2 : 1);
        expect(probe.closeCalls).toBe(operation === "restart" ? 1 : 0);
        expect(
          await requestResult(server, {
            id: "ready",
            method: pixcodeProtocolMethods.sessionLifecycleGetState,
            params: { sessionId: SESSION_ID },
          }),
        ).toMatchObject({ state: "ready" });
      } finally {
        release.resolve();
        // Failed probes must also be able to exit; they cannot wait for shutdown in the waiting loop under test.
        if (completed) await server.shutdown();
        server.disposeProjections();
        store.close();
      }
    },
  );

  it("When the first historical frame has not yet been submitted, ensureReady reuses the history and completes instance startup.", async () => {
    const dbPath = join(tempRoot, "history-before-activation.db");
    await seedPersistedSession(dbPath);
    const created: PixCodeAppOptions[] = [];
    const { server, store } = await bootRestartedServer(dbPath, [], undefined, created);
    let completed = false;
    try {
      await requestResult(server, {
        id: "history-only",
        method: V4_METHODS.conversationSubscribe,
        params: { ...subscribeParams(SESSION_ID), historyFirst: true },
      });
      expect(created).toHaveLength(0);
      const pending = requestResult(server, {
        id: "ensure-existing-history",
        method: pixcodeProtocolMethods.sessionLifecycleEnsureReady,
        params: { sessionId: SESSION_ID },
      }).then((result) => {
        completed = true;
        return result;
      });
      void pending.catch(() => undefined);
      takeInitialFrameParams(server, "history-only");
      await vi.waitFor(() => expect(completed).toBe(true), { timeout: 2000 });
      expect(await pending).toEqual({ completed: true });
      expect(created).toHaveLength(1);
    } finally {
      if (completed) await server.shutdown();
      server.disposeProjections();
      store.close();
    }
  });

  // Model restoration must use the real app, and the life cycle test avatar cannot copy the production migration logic.
  function prepareLegacySelectionUpgrade(dbPath: string) {
    // Old format fixtures must be upgraded for the first time; new versions of Reader no longer implicitly migrate session selections by reading messages.
    const db = new DatabaseSync(dbPath);
    try {
      db.exec(
        "DELETE FROM schema_migration WHERE id IN ('0020_provider_model_selection','0021_official_glm_selection','0022_backfilled_session_reasoning')",
      );
    } finally {
      db.close();
    }
  }

  async function bootRealRestartedServer(dbPath: string, registry = createColdProviderRegistry()) {
    const store = await createSqliteSessionStore({ dbPath });
    const apps: PixCodeApp[] = [];
    const server = new PixCodeProtocolAgentServer({
      cwd: process.cwd(),
      sessionStore: store,
      createPixCodeApp: async (options) => {
        const app = await createRegistryBackedTestApp({
          ...options,
          // Real App cold recovery will migrate the proxy configuration; the test must be stored in isolation and cannot touch the developer directory.
          env: { PIXCODE_STORAGE_DIR: join(tempRoot, "app-storage") },
          skipUserConfig: true,
          providerRegistry: registry,
        });
        apps.push(app);
        return app;
      },
    });
    server.setNotificationSink((message) => {
      if (answerReplyLanguageRequest(server, message)) return;
      if (!("id" in message)) return;
      if (message.method === pixcodeProtocolMethods.sessionRequestRuntimePreferences) {
        void server.handleMessage({
          id: message.id,
          result: {
            nativeSearchEnhancementsEnabled: false,
            memoryEnabled: false,
          },
        });
      }
    });
    return {
      server,
      apps,
      close: async () => {
        for (const app of apps) await app.close();
        store.close();
      },
    };
  }

  it.each(["desktop-continuous", "web-remote-replayable"] as const)(
    "the independent session after a %s fork rollback can cold-subscribe over the real protocol",
    async (clientMode) => {
      const dbPath = join(tempRoot, `fork-isolation-${clientMode}.db`);
      const store = await createSqliteSessionStore({ dbPath, forkCommitFaultAt: "beforeCommit" });
      try {
        const results = await seedFailedForkRace(store, WORKSPACE_PATH);
        expect(results[0]?.status).toBe("rejected");
        expect(results.slice(1).map((result) => result.status)).toEqual(Array(4).fill("fulfilled"));
      } finally {
        store.close();
      }
      const { server, close } = await bootRealRestartedServer(dbPath);
      try {
        await requestResult(server, {
          id: "fork-isolation",
          method: V4_METHODS.conversationSubscribe,
          params: { topic: conversationTopic(SURVIVOR_ID), connectionId: clientMode, clientMode },
        });
        const frame = conversationTopicFrameSchema.parse(
          takeInitialFrameParams(server, "fork-isolation"),
        );
        if (frame.payload.kind !== "snapshot") throw new Error("Expected snapshot");
        expect(
          frame.payload.snapshot.rows.window.some(
            (row) => row.kind === "userInput" && row.text === HISTORY_MARKER,
          ),
        ).toBe(true);
      } finally {
        await server.shutdown();
        server.disposeProjections();
        await close();
      }
    },
  );

  it("cold rename/delete persist before acknowledgement and duplicate delete does not resume again", async () => {
    const dbPath = join(tempRoot, "metadata.db");
    await seedPersistedSession(dbPath);
    const { server, apps, close } = await bootRealRestartedServer(dbPath);
    const command = (
      commandId: string,
      type: "renameSession" | "deleteSession",
      payload: object,
    ) => ({
      commandId,
      clientId: "metadata-test",
      sessionId: SESSION_ID,
      type,
      payload,
      issuedAt: 100,
    });
    try {
      const rename = await requestResult(server, {
        id: "rename",
        method: V4_METHODS.command,
        params: command("rename-1", "renameSession", { title: "Renamed offline" }),
      });
      expect(rename).toMatchObject({ status: "accepted" });
      const check = await createSqliteSessionStore({ dbPath });
      try {
        expect(await check.getSession(SESSION_ID)).toMatchObject({
          title: "Renamed offline",
          titleSource: "custom",
        });
        const source = { identity: "shared-mcp", generation: 1 };
        const binding = {
          workspace: "/workspace",
          sessionId: SESSION_ID,
          pluginId: "p",
          serverName: "plugin:example-plugin:widget",
          scopeId: "panel",
          resourceUri: "ui://app",
          ownerWebContentsId: 1,
        };
        const instance = mcpUiInstances.open(binding, source);
        const other = mcpUiInstances.open({ ...binding, sessionId: "another-session" }, source);
        const access = createExampleSessionAccess();
        const executing = Promise.withResolvers<void>();
        const finish = Promise.withResolvers<{ content: [] }>();
        let signal: AbortSignal | undefined;
        access.callTool = async (_server, _tool, _args, options) => {
          signal = options?.signal;
          executing.resolve();
          return finish.promise;
        };
        const pending = createMcpUiHandlers().callTool(access, {
          ...binding,
          instance,
          callId: "draft-call",
          toolName: "ping",
        });
        const rejected = expect(pending).rejects.toThrow();
        await executing.promise;
        const deletion = command("delete-1", "deleteSession", {});
        // The two servers are stuck in unsubscription; deletion cannot release the pool lease early.
        const nextServer = Promise.withResolvers<void>();
        const lastServer = Promise.withResolvers<void>();
        const order: string[] = [];
        const unsubscribe = vi
          .spyOn(apps[0], "unsubscribeMcpResourcesForUi")
          .mockImplementation(async (prefix) => {
            expect(prefix).toBe(`${SESSION_ID}|`);
            order.push("server-a");
            await nextServer.promise;
            order.push("server-b");
            await lastServer.promise;
            order.push("unsubscribed");
            return 2;
          });
        const closeApp = vi.spyOn(apps[0], "close");
        const deleting = requestResult(server, {
          id: "delete",
          method: V4_METHODS.command,
          params: deletion,
        });
        try {
          await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledTimes(1));
          expect(closeApp).not.toHaveBeenCalled();
          nextServer.resolve();
          await vi.waitFor(() => expect(order).toEqual(["server-a", "server-b"]));
          expect(closeApp).not.toHaveBeenCalled();
        } finally {
          nextServer.resolve();
          lastServer.resolve();
        }
        const deleteAck = await deleting;
        expect(order).toEqual(["server-a", "server-b", "unsubscribed"]);
        expect(closeApp).toHaveBeenCalledTimes(1);
        expect(deleteAck, JSON.stringify(deleteAck)).toMatchObject({ status: "accepted" });
        expect((await check.getSession(SESSION_ID))?.time.deleted).toBeTypeOf("number");
        // While the shared connection is still alive, deletion only revokes the token and call of this session.
        finish.resolve({ content: [] });
        await rejected;
        expect(signal?.aborted).toBe(true);
        expect(mcpUiInstances.find(instance.token)).toBeUndefined();
        expect(mcpUiInstances.find(other.token)).toBeDefined();
        mcpUiInstances.close(other);
        expect(
          await requestResult(server, {
            id: "retry",
            method: V4_METHODS.command,
            params: deletion,
          }),
        ).toMatchObject({ status: "duplicate" });
      } finally {
        check.close();
      }
    } finally {
      await close();
    }
  });

  it.each(["desktop-continuous", "web-remote-replayable"] as const)(
    "Todo123: %s legacy selection without a level still displays 1M per Registry, and the execution selection is not backfilled",
    async (clientMode) => {
      const dbPath = join(tempRoot, "missing-reasoning.db");
      await seedPersistedSession(dbPath);
      const store = await createSqliteSessionStore({ dbPath });
      const selection = { providerId: "glm", modelId: "glm-4-air" };
      await store.saveSessionEntry({
        id: "entry_missing_reasoning",
        sessionID: SESSION_ID,
        type: SESSION_ENTRY_MODEL_SELECTION,
        data: selection,
        time: { created: 5, updated: 5 },
      });
      store.close();
      const { server, apps, close } = await bootRealRestartedServer(dbPath);
      try {
        await requestResult(server, {
          id: "missing-reasoning",
          method: V4_METHODS.conversationSubscribe,
          params: { topic: conversationTopic(SESSION_ID), connectionId: clientMode, clientMode },
        });
        const frame = conversationTopicFrameSchema.parse(
          takeInitialFrameParams(server, "missing-reasoning"),
        );
        if (frame.payload.kind !== "snapshot") throw new Error("Expected snapshot");
        expect(frame.payload.snapshot.config.modelSelection).toEqual(selection);
        expect(frame.payload.snapshot.usage.contextWindow).toMatchObject({
          usedTokens: 2,
          maxTokens: 1_000_000,
        });
        expect(apps[0].runtime.getSessionModelSelection()).toBeUndefined();
        expect(
          frame.payload.snapshot.rows.window.some(
            (row) => row.kind === "assistantText" && row.text === "history answer two",
          ),
        ).toBe(true);
      } finally {
        await close();
      }
    },
  );

  it("Todo123: No corresponding Registry model can still cold read content, the capacity is unknown instead of 200,000", async () => {
    const dbPath = join(tempRoot, "unknown-model.db");
    await seedPersistedSession(dbPath);
    const { server, close } = await bootRealRestartedServer(dbPath, new ProviderRegistry([]));
    try {
      await requestResult(server, {
        id: "unknown-model",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(SESSION_ID),
          connectionId: "unknown",
          clientMode: "desktop-continuous",
        },
      });
      const frame = conversationTopicFrameSchema.parse(
        takeInitialFrameParams(server, "unknown-model"),
      );
      if (frame.payload.kind !== "snapshot") throw new Error("Expected snapshot");
      expect(frame.payload.snapshot.usage.contextWindow).toBeNull();
      expect(
        frame.payload.snapshot.rows.window.some(
          (row) => row.kind === "assistantText" && row.text === "history answer two",
        ),
      ).toBe(true);
    } finally {
      await close();
    }
  });

  it("When rowsRange-first is concurrent with subscribe, it will only be cold-restored once based on the current Host settings.", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    await seedPersistedSession(dbPath);
    const createdAppOptions: PixCodeAppOptions[] = [];
    const { server, store } = await bootRestartedServer(dbPath, [], undefined, createdAppOptions);
    let pendingPreferenceRequestId: string | number | undefined;
    let markPreferenceRequested: (() => void) | undefined;
    const preferenceRequested = new Promise<void>((resolve) => {
      markPreferenceRequested = resolve;
    });
    const preferenceRequests: PixCodeProtocolMessage[] = [];
    server.setNotificationSink((message) => {
      if (
        "id" in message &&
        message.method === pixcodeProtocolMethods.sessionRequestRuntimePreferences
      ) {
        preferenceRequests.push(message);
        pendingPreferenceRequestId = message.id;
        markPreferenceRequested?.();
      }
    });

    try {
      const rowsPromise = requestResult(server, {
        id: 2,
        method: V4_METHODS.conversationRowsRange,
        params: { sessionId: SESSION_ID, limit: 20 },
      });
      await preferenceRequested;
      const subscribePromise = requestResult(server, {
        id: 3,
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(SESSION_ID),
          connectionId: "conn-query-first",
          clientMode: "desktop-continuous",
          additionalDirectories: ["/late-must-not-replace"],
        },
      });
      await server.handleMessage({
        id: pendingPreferenceRequestId!,
        result: {
          additionalDirectories: ["/work/backend"],
          nativeSearchEnhancementsEnabled: false,
          memoryEnabled: false,
        },
      });

      const [rows] = await Promise.all([rowsPromise, subscribePromise]);
      expect(v4ConversationRowsRangeResultSchema.parse(rows).rows).not.toHaveLength(0);
      expect(preferenceRequests).toHaveLength(1);
      expect(preferenceRequests[0]).toMatchObject({
        params: { sessionId: SESSION_ID, scope: "runtime-materialization" },
      });
      const resumedRuntimeOptions = createdAppOptions.filter(
        (options) => options.sessionId === SESSION_ID,
      );
      expect(resumedRuntimeOptions).toHaveLength(1);
      expect(resumedRuntimeOptions[0]?.additionalDirectories).toEqual(["/work/backend"]);
      expect(resumedRuntimeOptions[0]?.runtimeConfig?.nativeSearchEnhancementsEnabled).toBe(false);
      expect(resumedRuntimeOptions[0]?.runtimeConfig?.memory?.enabled).toBe(false);
    } finally {
      store.close();
    }
  });

  it.each(["direct", "resolved"] as const)(
    "the resume entry with workspace accepts legacy WSL %s records and rejects other users",
    async (shape) => {
      const path = "/home/dev/project";
      const identity = "remote:wsl:Debian:dev:/home/dev/project" as WorkspaceId;
      const target = { workspacePath: path, workspaceKey: identity, workspaceIdentity: identity };
      const legacy = shape === "direct" ? identity : `${path}/${identity}`;
      const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "wsl.db") });
      const apps: string[] = [];
      const server = new PixCodeProtocolAgentServer({
        cwd: path,
        sessionStore: store,
        createPixCodeApp: (options) => {
          apps.push(options?.runtimeConfig?.workingDirectory ?? "");
          return createColdFakeApp(options, []);
        },
      });
      try {
        for (const method of [
          pixcodeProtocolMethods.sessionResume,
          pixcodeProtocolMethods.sessionLifecycleEnsureReady,
          pixcodeProtocolMethods.sessionLifecycleRestart,
          V4_METHODS.conversationSubscribe,
        ]) {
          const id = `sess_legacy_${method.replaceAll("/", "_")}` as SessionId;
          await store.createSession({
            id,
            projectID: "legacy" as ProjectId,
            slug: id,
            directory: legacy,
            path: legacy,
            title: "Legacy",
            version: "3.4.2",
            time: { created: 1, updated: 2 },
          });
          const params =
            method === V4_METHODS.conversationSubscribe
              ? {
                  topic: conversationTopic(id),
                  connectionId: id,
                  clientMode: "desktop-continuous",
                  workspace: target,
                }
              : { sessionId: id, workspace: target };
          const wrongIdentity = "remote:wsl:Debian:other:/home/dev/project";
          const response = await server.handleMessage({
            id: `${id}-wrong`,
            method,
            params: {
              ...params,
              workspace: {
                ...target,
                workspaceKey: wrongIdentity,
                workspaceIdentity: wrongIdentity,
              },
            },
          });
          expect(response).toHaveProperty("error");
          expect(await store.getSession(id)).toMatchObject({
            path: legacy,
            workspaceID: undefined,
          });
          await requestResult(server, { id, method, params });
          expect(await store.getSession(id)).toMatchObject({
            path,
            directory: path,
            workspaceID: identity,
          });
        }
        expect(apps).toEqual([path, path, path, path]);
      } finally {
        store.close();
      }
    },
  );

  it.each(["desktop-continuous", "web-remote-replayable"] as const)(
    "V4 %s cold resume registers the workspace before starting and rejects conflicting joins",
    async (clientMode) => {
      const dbPath = join(tempRoot, "flight.db");
      await seedPersistedSession(dbPath);
      const store = await createSqliteSessionStore({ dbPath });
      const entered = Promise.withResolvers<void>();
      const gate = Promise.withResolvers<void>();
      let activated = 0;
      const server = new PixCodeProtocolAgentServer({
        cwd: WORKSPACE_PATH,
        sessionStore: store,
        createPixCodeApp: async (options) => {
          activated++;
          entered.resolve();
          await gate.promise;
          return createColdFakeApp(options, []);
        },
      });
      const subscribe = requestResult(server, {
        id: "cold",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(SESSION_ID),
          connectionId: "cold",
          clientMode,
          workspace,
        },
      });
      try {
        await entered.promise;
        for (const method of [
          pixcodeProtocolMethods.sessionLifecycleEnsureReady,
          pixcodeProtocolMethods.sessionLifecycleRestart,
          pixcodeProtocolMethods.sessionResume,
        ]) {
          const response = await server.handleMessage({
            id: method,
            method,
            params: {
              sessionId: SESSION_ID,
              workspace: { workspacePath: "/wrong", workspaceKey: "/wrong" },
            },
          });
          expect(response).toHaveProperty("error");
        }
        const joined = requestResult(server, {
          id: "same",
          method: pixcodeProtocolMethods.sessionLifecycleEnsureReady,
          params: { sessionId: SESSION_ID, workspace },
        });
        gate.resolve();
        await Promise.all([subscribe, joined]);
        expect(activated).toBe(1);
      } finally {
        gate.resolve();
        await subscribe.catch(() => {});
        store.close();
      }
    },
  );

  it("Fix real working directory when cold restoring 3.4.2 legacy WSL explicit user tasks", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    const legacySessionId = "sess_wsl_explicit_user_legacy" as SessionId;
    const unrelatedSessionId = "sess_wsl_explicit_user_unrelated" as SessionId;
    const workspacePath = "/home/dev/coding/DEMO-ERP-NEW";
    const workspaceIdentity =
      "remote:wsl:Ubuntu-24.04:dev:/home/dev/coding/DEMO-ERP-NEW" as WorkspaceId;
    const unrelatedWorkspaceIdentity =
      "remote:wsl:Ubuntu-24.04:other:/home/dev/coding/DEMO-ERP-NEW" as WorkspaceId;
    const seedStore = await createSqliteSessionStore({ dbPath });
    try {
      await seedStore.createSession({
        id: legacySessionId,
        projectID: "project_wsl_explicit_user_legacy" as ProjectId,
        slug: "wsl-explicit-user-legacy",
        directory: workspaceIdentity,
        path: workspaceIdentity,
        title: "WSL legacy task",
        version: "3.4.2",
        time: { created: 1, updated: 2 },
      });
      await seedStore.createSession({
        id: unrelatedSessionId,
        projectID: "project_wsl_explicit_user_unrelated" as ProjectId,
        slug: "wsl-explicit-user-unrelated",
        directory: unrelatedWorkspaceIdentity,
        path: unrelatedWorkspaceIdentity,
        title: "Unrelated WSL legacy task",
        version: "3.4.2",
        time: { created: 3, updated: 4 },
      });
    } finally {
      seedStore.close();
    }

    const store = await createSqliteSessionStore({ dbPath });
    const resumedWorkingDirectories: string[] = [];
    const server = new PixCodeProtocolAgentServer({
      createPixCodeApp: (options) => {
        resumedWorkingDirectories.push(options?.runtimeConfig?.workingDirectory ?? "");
        return createColdFakeApp(options, []);
      },
      cwd: workspacePath,
      sessionStore: store,
    });
    try {
      await requestResult(server, {
        id: "wsl-legacy-resume",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(legacySessionId),
          connectionId: "conn-wsl-legacy-resume",
          clientMode: "desktop-continuous",
        },
      });

      expect(resumedWorkingDirectories).toEqual([workspacePath]);
      await expect(store.getSession(legacySessionId)).resolves.toMatchObject({
        directory: workspacePath,
        path: workspacePath,
        workspaceID: workspaceIdentity,
      });
      await expect(store.getSession(unrelatedSessionId)).resolves.toMatchObject({
        directory: unrelatedWorkspaceIdentity,
        path: unrelatedWorkspaceIdentity,
        workspaceID: undefined,
      });
    } finally {
      store.close();
    }
  });

  it("Cold recovery is spliced ​​through path.resolve and the 3.4.2 WSL task of remote identity", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    const legacySessionId = "sess_wsl_resolved_identity_legacy" as SessionId;
    const workspacePath = "/home/dev/coding/DEMO-ERP-NEW";
    const workspaceIdentity =
      "remote:wsl:Ubuntu-24.04:dev:/home/dev/coding/DEMO-ERP-NEW" as WorkspaceId;
    const resolvedLegacyDirectory = `${workspacePath}/${workspaceIdentity}`;
    const seedStore = await createSqliteSessionStore({ dbPath });
    try {
      await seedStore.createSession({
        id: legacySessionId,
        projectID: "project_wsl_resolved_identity_legacy" as ProjectId,
        slug: "wsl-resolved-identity-legacy",
        directory: resolvedLegacyDirectory,
        path: resolvedLegacyDirectory,
        title: "WSL resolved identity legacy task",
        version: "3.4.2",
        time: { created: 1, updated: 2 },
      });
    } finally {
      seedStore.close();
    }

    const store = await createSqliteSessionStore({ dbPath });
    const resumedWorkingDirectories: string[] = [];
    const server = new PixCodeProtocolAgentServer({
      createPixCodeApp: (options) => {
        resumedWorkingDirectories.push(options?.runtimeConfig?.workingDirectory ?? "");
        return createColdFakeApp(options, []);
      },
      cwd: workspacePath,
      sessionStore: store,
    });
    try {
      await requestResult(server, {
        id: "wsl-resolved-legacy-resume",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(legacySessionId),
          connectionId: "conn-wsl-resolved-legacy-resume",
          clientMode: "desktop-continuous",
        },
      });

      expect(resumedWorkingDirectories).toEqual([workspacePath]);
      await expect(store.getSession(legacySessionId)).resolves.toMatchObject({
        directory: workspacePath,
        path: workspacePath,
        workspaceID: workspaceIdentity,
      });
    } finally {
      store.close();
    }
  });

  it("NULL identity disables materialization runtime when atomic repair misses and rereads still pollute", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    const sessionId = "sess_wsl_failed_atomic_repair" as SessionId;
    const workspacePath = "/home/dev/project";
    const workspaceIdentity = "remote:wsl:Debian:dev:/home/dev/project" as WorkspaceId;
    const store = await createSqliteSessionStore({ dbPath });
    await store.createSession({
      id: sessionId,
      projectID: "project_wsl_failed_atomic_repair" as ProjectId,
      slug: "wsl-failed-atomic-repair",
      directory: workspaceIdentity,
      path: workspaceIdentity,
      title: "WSL failed atomic repair",
      version: "3.4.2",
      time: { created: 1, updated: 2 },
    });
    store.repairLegacyRemoteSessionWorkspace = vi.fn(async () => false);
    const resumedWorkingDirectories: string[] = [];
    const server = new PixCodeProtocolAgentServer({
      createPixCodeApp: (options) => {
        resumedWorkingDirectories.push(options?.runtimeConfig?.workingDirectory ?? "");
        return createColdFakeApp(options, []);
      },
      cwd: workspacePath,
      sessionStore: store,
    });
    try {
      const response = await server.handleMessage({
        id: "wsl-failed-atomic-repair",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(sessionId),
          connectionId: "conn-wsl-failed-atomic-repair",
          clientMode: "desktop-continuous",
        },
      });

      expect(response).toMatchObject({
        error: { message: expect.stringContaining("workspace repair") },
      });
      expect(resumedWorkingDirectories).toEqual([]);
      await expect(store.getSession(sessionId)).resolves.toMatchObject({
        directory: workspaceIdentity,
        path: workspaceIdentity,
        workspaceID: undefined,
      });
    } finally {
      store.close();
    }
  });

  it("NULL identity Atomic repair returns a miss but recovery continues when concurrent requests are fully repaired", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    const sessionId = "sess_wsl_concurrent_atomic_repair" as SessionId;
    const workspacePath = "/home/dev/project";
    const workspaceIdentity = "remote:wsl:Debian:dev:/home/dev/project" as WorkspaceId;
    const store = await createSqliteSessionStore({ dbPath });
    await store.createSession({
      id: sessionId,
      projectID: "project_wsl_concurrent_atomic_repair" as ProjectId,
      slug: "wsl-concurrent-atomic-repair",
      directory: workspaceIdentity,
      path: workspaceIdentity,
      title: "WSL concurrent atomic repair",
      version: "3.4.2",
      time: { created: 1, updated: 2 },
    });
    const persistRepair = store.repairLegacyRemoteSessionWorkspace.bind(store);
    store.repairLegacyRemoteSessionWorkspace = vi.fn(async (input) => {
      await persistRepair(input);
      return false;
    });
    const resumedWorkingDirectories: string[] = [];
    const server = new PixCodeProtocolAgentServer({
      createPixCodeApp: (options) => {
        resumedWorkingDirectories.push(options?.runtimeConfig?.workingDirectory ?? "");
        return createColdFakeApp(options, []);
      },
      cwd: workspacePath,
      sessionStore: store,
    });
    try {
      await requestResult(server, {
        id: "wsl-concurrent-atomic-repair",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(sessionId),
          connectionId: "conn-wsl-concurrent-atomic-repair",
          clientMode: "desktop-continuous",
        },
      });

      expect(resumedWorkingDirectories).toEqual([workspacePath]);
      await expect(store.getSession(sessionId)).resolves.toMatchObject({
        directory: workspacePath,
        path: workspacePath,
        workspaceID: workspaceIdentity,
      });
    } finally {
      store.close();
    }
  });

  it("SSH cold subscription sessions-index: only migrate 3.3.6 historical sessions that task-index allowlist proves ownership", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    const seedStore = await createSqliteSessionStore({ dbPath });
    const currentSessionId = "sess_current_remote_index" as SessionId;
    const foreignSessionId = "sess_foreign_remote_index" as SessionId;
    const unprovenLegacySessionId = "sess_unproven_legacy_remote_index" as SessionId;
    const remoteWorkspaceIdentity = "remote:ssh:example.test:22:coder:/workspace/cold-resume";
    const foreignWorkspaceIdentity =
      "remote:ssh:other.example.test:22:coder:/workspace/cold-resume";
    try {
      await seedStore.createSession({
        id: SESSION_ID,
        projectID: "project_remote_index" as ProjectId,
        slug: "remote-index-session",
        directory: WORKSPACE_PATH,
        path: WORKSPACE_PATH,
        title: "Remote index session",
        version: "test-version",
        time: { created: 1, updated: 2 },
      });
      await seedStore.createSession({
        id: currentSessionId,
        projectID: "project_current_remote_index" as ProjectId,
        workspaceID: remoteWorkspaceIdentity as WorkspaceId,
        slug: "current-remote-index-session",
        directory: WORKSPACE_PATH,
        path: WORKSPACE_PATH,
        title: "Current remote index session",
        version: "test-version",
        time: { created: 3, updated: 4 },
      });
      await seedStore.createSession({
        id: unprovenLegacySessionId,
        projectID: "project_unproven_legacy_remote_index" as ProjectId,
        slug: "unproven-legacy-remote-index-session",
        directory: WORKSPACE_PATH,
        path: WORKSPACE_PATH,
        title: "Unproven legacy remote index session",
        version: "test-version",
        time: { created: 4, updated: 5 },
      });
      await seedStore.createSession({
        id: foreignSessionId,
        projectID: "project_foreign_remote_index" as ProjectId,
        workspaceID: foreignWorkspaceIdentity as WorkspaceId,
        slug: "foreign-remote-index-session",
        directory: WORKSPACE_PATH,
        path: WORKSPACE_PATH,
        title: "Foreign remote index session",
        version: "test-version",
        time: { created: 5, updated: 6 },
      });
    } finally {
      seedStore.close();
    }

    const { server, store } = await bootRestartedServer(dbPath, []);
    try {
      await requestResult(server, {
        id: "remote-index",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: sessionsIndexTopic(remoteWorkspaceIdentity),
          connectionId: "conn-remote-index",
          clientMode: "desktop-continuous",
          legacyTaskIds: [SESSION_ID],
        },
      });
      const frame = sessionsIndexTopicFrameSchema.parse(
        takeInitialFrameParams(server, "remote-index"),
      );
      if (frame.payload.kind !== "snapshot") {
        throw new Error("Expected sessions-index snapshot frame");
      }
      expect(frame.payload.snapshot.workspaceId).toBe(remoteWorkspaceIdentity);
      expect(frame.payload.snapshot.sessions).toEqual([
        expect.objectContaining({
          sessionId: currentSessionId,
          workspaceId: remoteWorkspaceIdentity,
          title: "Current remote index session",
        }),
        expect.objectContaining({
          sessionId: SESSION_ID,
          workspaceId: remoteWorkspaceIdentity,
          title: "Remote index session",
        }),
      ]);
      await expect(store.getSession(SESSION_ID)).resolves.toMatchObject({
        workspaceID: remoteWorkspaceIdentity,
      });
      expect((await store.getSession(unprovenLegacySessionId))?.workspaceID).toBeUndefined();
      await expect(store.getSession(foreignSessionId)).resolves.toMatchObject({
        workspaceID: foreignWorkspaceIdentity,
      });

      // Empty identity sessions that are not owned by the current identity's task index must not be migrated;
      // Local path subscriptions in the same database can still only see this unowned record.
      await requestResult(server, {
        id: "local-index-after-remote",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: sessionsIndexTopic(WORKSPACE_PATH),
          connectionId: "conn-local-index-after-remote",
          clientMode: "desktop-continuous",
        },
      });
      const localFrame = sessionsIndexTopicFrameSchema.parse(
        takeInitialFrameParams(server, "local-index-after-remote"),
      );
      if (localFrame.payload.kind !== "snapshot") {
        throw new Error("Expected local sessions-index snapshot frame");
      }
      expect(localFrame.payload.snapshot.sessions).toEqual([
        expect.objectContaining({ sessionId: unprovenLegacySessionId }),
      ]);
    } finally {
      store.close();
    }
  });

  it("Local path cold subscription sessions-index: maintain original directory query semantics", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    const seedStore = await createSqliteSessionStore({ dbPath });
    const remoteSessionId = "sess_remote_same_path" as SessionId;
    try {
      await seedStore.createSession({
        id: SESSION_ID,
        projectID: "project_local_index" as ProjectId,
        slug: "local-index-session",
        directory: WORKSPACE_PATH,
        path: WORKSPACE_PATH,
        title: "Local index session",
        version: "test-version",
        time: { created: 1, updated: 2 },
      });
      await seedStore.createSession({
        id: remoteSessionId,
        projectID: "project_remote_same_path" as ProjectId,
        workspaceID: "remote:ssh:example.test:22:coder:/workspace/cold-resume" as WorkspaceId,
        slug: "remote-same-path-session",
        directory: WORKSPACE_PATH,
        path: WORKSPACE_PATH,
        title: "Remote same path session",
        version: "test-version",
        time: { created: 3, updated: 4 },
      });
    } finally {
      seedStore.close();
    }

    const { server, store } = await bootRestartedServer(dbPath, []);
    try {
      await requestResult(server, {
        id: "local-index",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: sessionsIndexTopic(WORKSPACE_PATH),
          connectionId: "conn-local-index",
          clientMode: "desktop-continuous",
          // To prevent misinformation from old/mixed version clients: local topics must completely ignore the remote migration allowlist.
          legacyTaskIds: [SESSION_ID],
        },
      });
      const frame = sessionsIndexTopicFrameSchema.parse(
        takeInitialFrameParams(server, "local-index"),
      );
      if (frame.payload.kind !== "snapshot") {
        throw new Error("Expected sessions-index snapshot frame");
      }
      expect(frame.payload.snapshot.workspaceId).toBe(WORKSPACE_PATH);
      expect(frame.payload.snapshot.sessions).toEqual([
        expect.objectContaining({
          sessionId: SESSION_ID,
          workspaceId: WORKSPACE_PATH,
          title: "Local index session",
        }),
      ]);
      expect((await store.getSession(SESSION_ID))?.workspaceID).toBeUndefined();
    } finally {
      store.close();
    }
  });

  it("First subscription to sessions-index after restart: parented fork is visible and secondary child remains hidden", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    const seedStore = await createSqliteSessionStore({ dbPath });
    const rootSessionId = "sess_index_root" as SessionId;
    const forkSessionId = "sess_index_fork" as SessionId;
    const workflowParentSessionId = "sess_index_workflow_parent" as SessionId;
    try {
      const fixtures = [
        { id: rootSessionId, taskType: "interactive" as const },
        {
          id: forkSessionId,
          parentID: rootSessionId,
          taskType: "fork" as const,
        },
        {
          id: workflowParentSessionId,
          taskType: "workflow_parent" as const,
        },
        {
          id: "sess_index_selection_side_chat" as SessionId,
          parentID: rootSessionId,
          taskType: "selection_side_chat" as const,
        },
        {
          id: "sess_index_subagent_child" as SessionId,
          parentID: rootSessionId,
          taskType: "subagent_child" as const,
        },
        {
          id: "sess_index_workflow_child" as SessionId,
          parentID: workflowParentSessionId,
          taskType: "workflow_child" as const,
        },
        {
          id: "sess_index_nested_workflow_child" as SessionId,
          parentID: workflowParentSessionId,
          taskType: "nested_workflow_child" as const,
        },
      ];
      for (const [index, fixture] of fixtures.entries()) {
        await seedStore.createSession({
          ...fixture,
          projectID: `project_index_membership_${index}` as ProjectId,
          slug: `index-membership-${index}`,
          directory: WORKSPACE_PATH,
          path: WORKSPACE_PATH,
          title: `Index membership ${index}`,
          version: "test-version",
          time: { created: index + 1, updated: index + 1 },
        });
      }
    } finally {
      seedStore.close();
    }

    const { server, store } = await bootRestartedServer(dbPath, []);
    try {
      // Without resuming any child first, directly simulate the first list subscription after app restart.
      // First time facts may also come from reconciliation by ID, the parent-child relationship must be consistent with the live/cold summary.
      expect(
        await requestResult(server, {
          id: "fork-reconcile-before-index",
          method: V4_METHODS.sessionsIndexReconcile,
          params: { workspaceId: WORKSPACE_PATH, sessionIds: [forkSessionId, rootSessionId] },
        }),
      ).toMatchObject({
        sessions: [
          { sessionId: forkSessionId, parentSessionId: rootSessionId, exists: true },
          { sessionId: rootSessionId, exists: true },
        ],
      });
      await requestResult(server, {
        id: "cold-index-membership",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: sessionsIndexTopic(WORKSPACE_PATH),
          connectionId: "conn-cold-index-membership",
          clientMode: "desktop-continuous",
        },
      });
      const frame = sessionsIndexTopicFrameSchema.parse(
        takeInitialFrameParams(server, "cold-index-membership"),
      );
      if (frame.payload.kind !== "snapshot") {
        throw new Error("Expected sessions-index snapshot frame");
      }
      expect(frame.payload.snapshot.sessions.map((session) => session.sessionId).sort()).toEqual(
        [rootSessionId, forkSessionId, workflowParentSessionId].sort(),
      );
      expect(
        frame.payload.snapshot.sessions.find((session) => session.sessionId === forkSessionId),
      ).toMatchObject({
        parentSessionId: rootSessionId,
        sessionId: forkSessionId,
      });
    } finally {
      store.close();
    }
  });

  for (const childKind of ["subagent_child", "workflow_child", "nested_workflow_child"] as const) {
    for (const clientMode of ["desktop-continuous", "web-remote-replayable"] as const) {
      for (const lifecycle of ["warm", "grace", "parent-release", "cold"] as const) {
        it(`SAT27/SAT28: ${clientMode} ${childKind} ${lifecycle} reopening stays hidden and rejects user input`, async () => {
          const dbPath = join(tempRoot, "sessions.db");
          await seedPersistedSession(dbPath, undefined, childKind);
          const sentInputs: Array<{ text: string }> = [];
          const options: PixCodeAppOptions[] = [];
          const { server, store } = await bootRestartedServer(
            dbPath,
            sentInputs,
            undefined,
            options,
          );
          const { v4Gateway: gateway } = (
            server as unknown as {
              context: { v4Gateway: ConversationV4Gateway };
            }
          ).context;
          async function subscribe(id: string, topic: string) {
            await requestResult(server, {
              id,
              method: V4_METHODS.conversationSubscribe,
              params: { topic, connectionId: id, clientMode },
            });
            return takeInitialFrameParams(server, id);
          }
          try {
            await subscribe("index-before", sessionsIndexTopic(WORKSPACE_PATH));
            if (lifecycle !== "cold") {
              gateway.ingestDetachedLiveSession(
                SESSION_ID,
                makeEvent(SESSION_ID, 1, SessionEventType.SessionCreated, {
                  mode: "default",
                  contextWindow: 200_000,
                }),
                PARENT_SESSION_ID,
              );
              gateway.ingestDetachedLiveSession(
                SESSION_ID,
                {
                  ...makeEvent(SESSION_ID, 2, SessionEventType.TurnStarted, {
                    turnNumber: 1,
                    input: "child task",
                  }),
                  turnId: "child-turn",
                },
                PARENT_SESSION_ID,
              );
              gateway.ingestDetachedLiveSession(
                SESSION_ID,
                {
                  ...makeEvent(SESSION_ID, 3, SessionEventType.ModelStreaming, {
                    kind: "text_delta",
                    delta: "child done",
                    done: false,
                  }),
                  turnId: "child-turn",
                },
                PARENT_SESSION_ID,
              );
              gateway.ingestDetachedLiveSession(
                SESSION_ID,
                {
                  ...makeEvent(SESSION_ID, 4, SessionEventType.TurnComplete, {
                    duration: 1,
                    response: "done",
                    resultType: "success",
                    tokenCount: 1,
                    toolCallCount: 0,
                  }),
                  turnId: "child-turn",
                },
                PARENT_SESSION_ID,
              );
            }
            if (lifecycle === "grace")
              expect(gateway.pruneDetachedChildPublishers(Date.now() + 180_000)).toBe(1);
            if (lifecycle === "parent-release") gateway.deactivateSession(PARENT_SESSION_ID);
            const child = conversationTopicFrameSchema.parse(
              await subscribe("child", conversationTopic(SESSION_ID)),
            );
            if (child.payload.kind !== "snapshot") throw new Error("expected child snapshot");
            expect(child.payload.snapshot.rows.window.length).toBeGreaterThan(0);
            const index = sessionsIndexTopicFrameSchema.parse(
              await subscribe("index-after", sessionsIndexTopic(WORKSPACE_PATH)),
            );
            if (index.payload.kind !== "snapshot") throw new Error("expected index snapshot");
            expect(
              index.payload.snapshot.sessions.map((session) => session.sessionId),
            ).not.toContain(SESSION_ID);
            const legacy = (await requestResult(server, {
              id: "legacy-list",
              method: pixcodeProtocolMethods.sessionList,
              params: { workspace },
            })) as { sessions: Array<{ sessionId: string }> };
            expect(legacy.sessions.map((session) => session.sessionId)).not.toContain(SESSION_ID);
            expect((await store.getSession(SESSION_ID))?.taskType).toBe(childKind);
            if (lifecycle !== "warm")
              expect(
                options.find((option) => option.sessionId === SESSION_ID)?.runtimeConfig?.taskType,
              ).toBe(childKind);
            for (const type of [
              "sendText",
              "sendGoalCommand",
              "compact",
              "retryTurn",
              "editUserQuery",
            ] as const) {
              const targetRow = child.payload.snapshot.rows.window.findLast(
                (row) => row.kind === (type === "editUserQuery" ? "userInput" : "assistantText"),
              );
              const ack = commandAckSchema.parse(
                await requestResult(server, {
                  id: type,
                  method: V4_METHODS.command,
                  params: {
                    commandId: `child-${type}`,
                    clientId: "child-test",
                    sessionId: SESSION_ID,
                    type,
                    baseRevision: child.payload.snapshot.revision,
                    baseLogEpoch: child.payload.snapshot.logEpoch,
                    payload:
                      type === "sendText" || type === "sendGoalCommand"
                        ? { text: "continue child" }
                        : type === "retryTurn" || type === "editUserQuery"
                          ? {
                              target: {
                                rowId: targetRow?.rowId ?? 1,
                                entityId: targetRow?.entityId ?? "missing",
                              },
                              ...(type === "editUserQuery" ? { newText: "edit child" } : {}),
                            }
                          : {},
                    issuedAt: Date.now(),
                  },
                }),
              );
              expect(ack).toMatchObject(
                lifecycle === "warm"
                  ? { status: "rejected", reasonCode: "proto.sessionNotFound" }
                  : { status: "failed", reasonCode: "guard.subagentReadOnly" },
              );
            }
            expect(await store.listSessionInputs({ sessionID: SESSION_ID })).toEqual([]);
            expect(sentInputs).toEqual([]);
          } finally {
            gateway.dispose();
            store.close();
          }
        });
      }
    }
  }

  it.each(["subagent_child", "workflow_child", "nested_workflow_child"] as const)(
    "SAT28: legacy session/send also rejects continuing %s",
    async (childKind) => {
      const dbPath = join(tempRoot, "sessions.db");
      await seedPersistedSession(dbPath, undefined, childKind);
      const { server, store } = await bootRestartedServer(dbPath, []);
      try {
        await requestResult(server, {
          id: "open-child",
          method: V4_METHODS.conversationSubscribe,
          params: {
            topic: conversationTopic(SESSION_ID),
            connectionId: "legacy-child",
            clientMode: "desktop-continuous",
          },
        });
        const result = await server.handleMessage({
          id: "legacy-send",
          method: pixcodeProtocolMethods.sessionSend,
          params: {
            sessionId: SESSION_ID,
            content: "continue child",
            queryId: "legacy-child-send",
          },
        });
        expect(result).toMatchObject({ error: { data: { reasonCode: "guard.subagentReadOnly" } } });
        expect(await store.listSessionInputs({ sessionID: SESSION_ID })).toEqual([]);
      } finally {
        store.close();
      }
    },
  );

  it.each(["desktop-continuous", "web-remote-replayable"] as const)(
    "SAT30: selection side chat remains writable after cold resume on %s",
    async (clientMode) => {
      const dbPath = join(tempRoot, "sessions.db");
      await seedPersistedSession(dbPath, undefined, "selection_side_chat");
      const sentInputs: Array<{ text: string }> = [];
      const { server, store } = await bootRestartedServer(dbPath, sentInputs);
      try {
        await requestResult(server, {
          id: "open-side",
          method: V4_METHODS.conversationSubscribe,
          params: { topic: conversationTopic(SESSION_ID), connectionId: "side-test", clientMode },
        });
        const frame = conversationTopicFrameSchema.parse(
          takeInitialFrameParams(server, "open-side"),
        );
        if (frame.payload.kind !== "snapshot") throw new Error("expected snapshot");
        const ack = await requestResult(server, {
          id: "send-side",
          method: V4_METHODS.command,
          params: {
            commandId: "side-send",
            clientId: "side-test",
            sessionId: SESSION_ID,
            type: "sendText",
            baseRevision: frame.payload.snapshot.revision,
            baseLogEpoch: frame.payload.snapshot.logEpoch,
            payload: { text: "continue side chat" },
            issuedAt: Date.now(),
          },
        });
        expect(ack).toMatchObject({ status: "accepted" });
        await vi.waitFor(() =>
          expect(sentInputs).toContainEqual(
            expect.objectContaining({ text: "continue side chat" }),
          ),
        );
        expect((await store.getSession(SESSION_ID))?.taskType).toBe("selection_side_chat");
      } finally {
        store.close();
      }
    },
  );

  it("SAT29: Explicit session/list query hidden identity by workspace, do not activate child; ordinary list retains fork", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    await seedPersistedSession(dbPath, undefined, "subagent_child");
    const options: PixCodeAppOptions[] = [];
    const { server, store } = await bootRestartedServer(dbPath, [], undefined, options);
    try {
      await store.createSession({
        id: "visible-fork" as SessionId,
        parentID: PARENT_SESSION_ID,
        taskType: "fork",
        projectID: "project" as ProjectId,
        slug: "fork",
        title: "fork",
        directory: WORKSPACE_PATH,
        path: WORKSPACE_PATH,
        version: "test",
      });
      const read = (id: string, params: unknown) =>
        requestResult(server, { id, method: pixcodeProtocolMethods.sessionList, params }) as Promise<{
          sessions: Array<{ sessionId: string; sessionKind: string }>;
        }>;
      const normal = await read("normal", { workspace });
      expect(normal.sessions.map((item) => item.sessionId)).toEqual(["visible-fork"]);
      const explicit = await read("explicit", {
        workspace,
        sessionIds: [SESSION_ID, "visible-fork", "missing"],
      });
      expect(explicit.sessions.map((item) => [item.sessionId, item.sessionKind])).toEqual([
        [SESSION_ID, "subagent_child"],
        ["visible-fork", "fork"],
      ]);
      expect(
        (await read("foreign", { workspace: remoteWorkspace, sessionIds: [SESSION_ID] })).sessions,
      ).toEqual([]);
      expect(options).toEqual([]);
    } finally {
      store.close();
    }
  });

  describe.each([
    "subagent_child",
    "workflow_child",
    "selection_side_chat",
    "nested_workflow_child",
  ] as const)("SAT30 %s", (childKind) => {
    it.each(["desktop-continuous", "web-remote-replayable"] as const)(
      "SAT30: restarted %s child carries its directory source through cold materialization",
      async (clientMode) => {
        const dbPath = join(tempRoot, "directory-source.db");
        await seedPersistedSession(dbPath, undefined, childKind);
        const seed = await createSqliteSessionStore({ dbPath });
        await seed.createSession({
          id: PARENT_SESSION_ID,
          workspaceID: REMOTE_WORKSPACE_IDENTITY,
          taskType: "interactive",
          projectID: "project" as ProjectId,
          slug: "parent",
          title: "parent",
          directory: WORKSPACE_PATH,
          path: WORKSPACE_PATH,
          version: "test",
        });
        seed.close();
        // The old Agent treats cwd execution as the binding directory after Bash cd; the parent chain is still intact.
        const legacy = new DatabaseSync(dbPath);
        legacy
          .prepare("UPDATE session SET path=?, directory=? WHERE id=?")
          .run(`${WORKSPACE_PATH}/src`, `${WORKSPACE_PATH}/src`, SESSION_ID);
        legacy.close();
        for (let lifetime = 0; lifetime < 2; lifetime += 1) {
          const apps: PixCodeAppOptions[] = [];
          const { server, store } = await bootRestartedServer(dbPath, [], undefined, apps);
          const preferences: unknown[] = [];
          const input = new PassThrough();
          const output = new PassThrough();
          const subscribed = Promise.withResolvers<void>();
          const connection = new PixCodeProtocolNdjsonConnection({
            input,
            output,
            handleMessage: (message) => server.handleMessage(message),
          });
          // Through the real NDJSON serial queue: reverse requests must be answered directly and the parent chain cannot be queried from the CLI.
          output.on("data", (chunk: Buffer) => {
            const message = JSON.parse(chunk.toString()) as PixCodeProtocolMessage;
            if (!("id" in message)) return;
            if (
              "method" in message &&
              message.method === pixcodeProtocolMethods.sessionRequestRuntimePreferences
            ) {
              const params = message.params as { sessionId: string; directorySessionId?: string };
              preferences.push(params);
              input.write(
                JSON.stringify(
                  params.directorySessionId === PARENT_SESSION_ID
                    ? {
                        id: message.id,
                        result: {
                          nativeSearchEnhancementsEnabled: false,
                          memoryEnabled: false,
                          additionalDirectories: [],
                        },
                      }
                    : {
                        id: message.id,
                        error: { code: -32603, message: "project.remote-project-required" },
                      },
                ) + "\n",
              );
            } else if (message.id === "directory-subscribe") {
              if ("error" in message) subscribed.reject(new Error(message.error.message));
              else subscribed.resolve();
            }
          });
          server.setNotificationSink((message) => connection.send(message));
          connection.start();
          try {
            await requestResult(server, {
              id: "directory-capability",
              method: pixcodeProtocolMethods.runtimeCapabilities,
              params: {
                hostCapabilities: {
                  sessionDirectorySource: true,
                  ...(lifetime === 1 ? { sessionWorkspaceRouting: true } : {}),
                },
              },
            });
            const metadata = await requestResult(server, {
              id: "directory-metadata",
              method: pixcodeProtocolMethods.sessionList,
              params: { workspace: remoteWorkspace, sessionIds: [SESSION_ID] },
            });
            expect(apps).toEqual([]);
            if (lifetime === 1) {
              await requestResult(server, {
                id: "explicit-resume",
                method: pixcodeProtocolMethods.sessionResume,
                params: { workspace: remoteWorkspace, sessionId: SESSION_ID },
              });
            }
            input.write(
              JSON.stringify({
                id: "directory-subscribe",
                method: V4_METHODS.conversationSubscribe,
                params: { ...subscribeParams(SESSION_ID), clientMode, workspace: remoteWorkspace },
              }) + "\n",
            );
            await subscribed.promise;
            expect(metadata).toMatchObject({
              sessions: [{ sessionId: SESSION_ID, directorySessionId: PARENT_SESSION_ID }],
            });
            expect(preferences).toEqual([
              expect.objectContaining({
                sessionId: SESSION_ID,
                directorySessionId: PARENT_SESSION_ID,
              }),
            ]);
            if (lifetime === 1) expect(preferences[0]).toHaveProperty("workspace", remoteWorkspace);
            else expect(preferences[0]).not.toHaveProperty("workspace");

            const frame = conversationTopicFrameSchema.parse(
              takeInitialFrameParams(server, "directory-subscribe"),
            );
            if (frame.payload.kind !== "snapshot") throw new Error("Expected snapshot");
            expect(
              frame.payload.snapshot.rows.window.some(
                (row) => row.kind === "assistantText" && row.text === "history answer two",
              ),
            ).toBe(true);
            expect(apps).toHaveLength(1);
            expect(apps[0]?.sessionId).toBe(SESSION_ID);
          } finally {
            input.end();
            await connection.waitForClose();
            await server.shutdown();
            store.close();
          }
        }
      },
    );
    it.each([
      "valid",
      "foreign-parent",
      "missing-parent",
      "deleted-parent",
      "foreign-cwd",
      "foreign-child",
      "cycle",
    ])(
      "SAT30: explicit remote child metadata resolves persisted lineage (%s) without activation",
      async (scenario) => {
        const dbPath = join(tempRoot, "sessions.db");
        await seedPersistedSession(
          dbPath,
          scenario === "foreign-child"
            ? ("remote:server:other:/workspace/cold-resume" as WorkspaceId)
            : undefined,
          childKind,
        );
        const options: PixCodeAppOptions[] = [];
        const { server, store } = await bootRestartedServer(dbPath, [], undefined, options);
        try {
          if (scenario !== "missing-parent") {
            await store.createSession({
              id: PARENT_SESSION_ID,
              ...(scenario === "cycle"
                ? { parentID: SESSION_ID }
                : {
                    workspaceID:
                      scenario === "foreign-parent"
                        ? ("remote:server:other:/workspace/cold-resume" as WorkspaceId)
                        : REMOTE_WORKSPACE_IDENTITY,
                  }),
              taskType: scenario === "cycle" ? childKind : "interactive",
              projectID: "project" as ProjectId,
              slug: "parent",
              title: "parent",
              directory: scenario === "foreign-cwd" ? `${WORKSPACE_PATH}-other` : WORKSPACE_PATH,
              path: scenario === "foreign-cwd" ? `${WORKSPACE_PATH}-other` : WORKSPACE_PATH,
              version: "test",
            });
          }
          await requestResult(server, {
            id: "directory-capability",
            method: pixcodeProtocolMethods.runtimeCapabilities,
            params: { hostCapabilities: { sessionDirectorySource: true } },
          });
          if (scenario === "deleted-parent") await store.softDeleteSession?.(PARENT_SESSION_ID, 2);
          const explicit = (await requestResult(server, {
            id: "legacy-child",
            method: pixcodeProtocolMethods.sessionList,
            params: { workspace: remoteWorkspace, sessionIds: [SESSION_ID] },
          })) as { sessions: Array<{ sessionId: string; workspace: unknown }> };
          expect(explicit.sessions.map((session) => session.sessionId)).toEqual(
            scenario === "valid" ? [SESSION_ID] : [],
          );
          if (scenario === "valid") {
            expect(explicit.sessions[0]).toMatchObject({
              workspace: remoteWorkspace,
              directorySessionId: PARENT_SESSION_ID,
            });
          } else {
            await expect(
              requestResult(server, {
                id: "invalid-resume",
                method: pixcodeProtocolMethods.sessionResume,
                params: { workspace: remoteWorkspace, sessionId: SESSION_ID },
              }),
            ).rejects.toThrow();
          }
          const normal = (await requestResult(server, {
            id: "normal-list",
            method: pixcodeProtocolMethods.sessionList,
            params: { workspace: remoteWorkspace },
          })) as { sessions: Array<{ sessionId: string }> };
          expect(normal.sessions.some((session) => session.sessionId === SESSION_ID)).toBe(false);
          expect(options).toEqual([]);
          if (scenario !== "foreign-child")
            expect((await store.getSession(SESSION_ID))?.workspaceID).toBeUndefined();
        } finally {
          store.close();
        }
      },
    );
  });

  it.each(["interactive", "fork", "workflow_parent"] as const)(
    "SAT30: nested children stop directory inheritance at %s",
    async (ownerKind) => {
      const dbPath = join(tempRoot, "directory-owner.db");
      await seedPersistedSession(dbPath, REMOTE_WORKSPACE_IDENTITY, "nested_workflow_child");
      const { server, store } = await bootRestartedServer(dbPath, []);
      try {
        for (const [id, parentID, taskType] of [
          [PARENT_SESSION_ID, "directory-owner", "workflow_child"],
          ["directory-owner", "missing-upstream", ownerKind],
        ] as const) {
          await store.createSession({
            id: id as SessionId,
            parentID: parentID as SessionId,
            taskType,
            workspaceID: REMOTE_WORKSPACE_IDENTITY,
            projectID: "project" as ProjectId,
            slug: id,
            title: id,
            path: WORKSPACE_PATH,
            directory: WORKSPACE_PATH,
            version: "test",
          });
        }
        const read = () =>
          requestResult(server, {
            id: "owner",
            method: pixcodeProtocolMethods.sessionList,
            params: { workspace: remoteWorkspace, sessionIds: [SESSION_ID] },
          }) as Promise<{ sessions: Array<{ directorySessionId?: string }> }>;
        // The strict old metadata schema will not receive the new fields when the old Host does not have the declarative capability.
        expect((await read()).sessions[0]).not.toHaveProperty("directorySessionId");
        await requestResult(server, {
          id: "enable",
          method: pixcodeProtocolMethods.runtimeCapabilities,
          params: { hostCapabilities: { sessionDirectorySource: true } },
        });
        // Ordinary capability detection cannot revoke confirmed contracts in the same process.
        await requestResult(server, {
          id: "probe",
          method: pixcodeProtocolMethods.runtimeCapabilities,
          params: {},
        });
        expect((await read()).sessions[0]?.directorySessionId).toBe("directory-owner");
      } finally {
        store.close();
      }
    },
  );

  it.each([true, false])(
    "history marker=%s: cold subscribe and later input on the same instance are each decided by the current connection",
    async (historical) => {
      const dbPath = join(tempRoot, "capability.db");
      await seedPersistedSession(dbPath);
      const probe: ColdFakeAppProbe = {
        readTodosCalls: 0,
        resumeCalls: 0,
        pluginDiscoveryInputs: [],
      };
      const { server, store } = await bootRestartedServer(dbPath, [], probe);
      try {
        if (historical) {
          await store.saveSessionEntry({
            id: "old-ui",
            sessionID: SESSION_ID,
            type: "runtime/plugin_discovery_ui",
            time: { created: 1, updated: 1 },
            data: { supported: true },
          });
        }
        for (const [i, capable] of [!historical, historical].entries()) {
          await requestResult(server, {
            id: 10 + i,
            method: V4_METHODS.conversationSubscribe,
            params: {
              topic: conversationTopic(SESSION_ID),
              connectionId: "conn-" + i,
              clientMode: i === 0 ? "desktop-continuous" : "web-remote-replayable",
              ...(capable ? { pluginDiscoveryUi: true } : {}),
            },
          });
          const result = commandAckSchema.parse(
            await requestResult(server, {
              id: 20 + i,
              method: V4_METHODS.command,
              params: {
                commandId: "input-" + i,
                clientId: "client-" + i,
                sessionId: SESSION_ID,
                issuedAt: 100 + i,
                type: "sendText",
                payload: { text: "ask " + i },
                ...(capable ? { pluginDiscoveryUi: true } : {}),
              },
            }),
          );
          expect(result.status).toBe("accepted");
          expect(probe.pluginDiscoveryInputs?.at(-1)).toBe(capable);
        }
        expect(probe.resumeCalls).toBe(1);
      } finally {
        store.close();
      }
    },
  );

  it("Cold subscription after restart: transcript synthesis and reconstruction history + interactive + sendText is successful in another round", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    await seedPersistedSession(dbPath);
    const sentInputs: Array<{ text: string }> = [];
    const { server, store } = await bootRestartedServer(dbPath, sentInputs);
    try {
      const subscribed = v4ConversationSubscribeResultSchema.parse(
        await requestResult(server, {
          id: 2,
          method: V4_METHODS.conversationSubscribe,
          params: {
            topic: conversationTopic(SESSION_ID),
            connectionId: "conn-desktop",
            clientMode: "desktop-continuous",
          },
        }),
      );
      expect(subscribed.ack.mode).toBe("snapshot");
      const frame = conversationTopicFrameSchema.parse(takeInitialFrameParams(server, 2));
      if (frame?.payload.kind !== "snapshot") {
        throw new Error("Expected snapshot initial frame");
      }
      const snapshot = frame.payload.snapshot;
      // Bug root cause: the old cold hydration fixed synthesis of 200,000, causing the first frame to be corrected before subsequent live events
      // Full load/compression triggered. The first original snapshot must directly use 1M of the current registry.
      expect(snapshot.usage.contextWindow).toMatchObject({
        maxTokens: 1_000_000,
        usedTokens: 2,
      });
      // The history lines are complete (transcript→event synthesis path: the memory event log of record is empty after restarting).
      const texts = snapshot.rows.window
        .filter((row) => row.kind === "userInput" || row.kind === "assistantText")
        .map((row) => ("text" in row ? row.text : ""));
      expect(texts).toEqual(["history question one", "history answer one", "history question two", "history answer two"]);
      expect(snapshot.rows.window.find((row) => row.kind === "reasoning")).toMatchObject({
        text: "history reasoning two",
        state: "complete",
      });
      expect(snapshot.rows.window.find((row) => row.kind === "toolCall")).toMatchObject({
        output: { text: "history tool output" },
        status: "success",
        toolCallId: "call_cold_read",
        toolName: "Read",
      });
      // control can be interacted with: completion state + direct input (composer should not be disabled).
      expect(snapshot.control.phase).toBe("completedSuccess");
      expect(snapshot.control.canStop).toBe(false);
      expect(snapshot.inputRouting.mode).toBe("startNow");

      // Another round: sendText must be accepted and fall to runtime sendInput.
      const ack = commandAckSchema.parse(
        await requestResult(server, {
          id: 3,
          method: V4_METHODS.command,
          params: {
            commandId: "cmd-cold-send-1",
            clientId: "client-cold",
            sessionId: SESSION_ID,
            type: "sendText",
            payload: { text: "new question after restart" },
            issuedAt: 1_700_000_100_000,
          },
        }),
      );
      expect(ack.status).toBe("accepted");
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(sentInputs).toEqual([{ text: "new question after restart" }]);

      // sessions-index linkage: The restored session enters the live registry, and the list subscription is visible.
      const indexResult = v4SessionsIndexSubscribeResultSchema.parse(
        await requestResult(server, {
          id: 4,
          method: V4_METHODS.conversationSubscribe,
          params: {
            topic: sessionsIndexTopic(WORKSPACE_PATH),
            connectionId: "conn-desktop-index",
            clientMode: "desktop-continuous",
          },
        }),
      );
      const indexFrame = sessionsIndexTopicFrameSchema.parse(takeInitialFrameParams(server, 4));
      if (indexFrame.payload.kind !== "snapshot") {
        throw new Error("Expected sessions-index snapshot frame");
      }
      const resumedSummary = indexFrame.payload.snapshot.sessions.find(
        (session) => session.sessionId === SESSION_ID,
      );
      expect(resumedSummary?.parentSessionId).toBe(PARENT_SESSION_ID);

      // Idempotent: Subscribing to the same session again will no longer rebuild the record (no duplicate recovery side effects), and directly emit the frame.
      const resubscribed = v4ConversationSubscribeResultSchema.parse(
        await requestResult(server, {
          id: 5,
          method: V4_METHODS.conversationSubscribe,
          params: {
            topic: conversationTopic(SESSION_ID),
            connectionId: "conn-desktop-2",
            clientMode: "desktop-continuous",
          },
        }),
      );
      expect(resubscribed.ack.mode).toBe("snapshot");
      expect(
        conversationTopicFrameSchema.parse(takeInitialFrameParams(server, 5)).payload.kind,
      ).toBe("snapshot");
    } finally {
      store.close();
    }
  });

  it("The current local attachment path takes precedence over the old session's canonical path.", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    await seedPersistedSession(dbPath);
    const sentInputs: Array<{ text: string }> = [];
    const createdAppOptions: PixCodeAppOptions[] = [];
    const { server, store } = await bootRestartedServer(
      dbPath,
      sentInputs,
      undefined,
      createdAppOptions,
    );
    const attachmentWorkspace = {
      workspacePath: `${WORKSPACE_PATH}/`,
      workspaceKey: `${WORKSPACE_PATH}/`,
    };
    try {
      await requestResult(server, {
        id: "subscribe-with-trailing-slash",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(SESSION_ID),
          connectionId: "conn-trailing-slash",
          clientMode: "desktop-continuous",
          workspace: attachmentWorkspace,
        },
      });
      takeInitialFrameParams(server, "subscribe-with-trailing-slash");

      const ack = commandAckSchema.parse(
        await requestResult(server, {
          id: "send-after-trailing-slash-resume",
          method: V4_METHODS.command,
          params: {
            commandId: "cmd-trailing-slash-resume",
            clientId: "client-trailing-slash-resume",
            sessionId: SESSION_ID,
            type: "sendText",
            payload: { text: "continue" },
            issuedAt: 1_700_000_100_000,
          },
        }),
      );

      expect(ack.status).toBe("accepted");
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(sentInputs).toEqual([{ text: "continue" }]);
      expect(createdAppOptions[0]?.runtimeConfig?.workspacePath).toBe(
        attachmentWorkspace.workspacePath,
      );
    } finally {
      store.close();
    }
  });

  it.each(["desktop-continuous", "web-remote-replayable"] as const)(
    "historyFirst starts the runtime only after the real store returns the body; failure cleans up and retry preserves the body (%s)",
    async (clientMode) => {
      const dbPath = join(tempRoot, "history-first.db");
      await seedPersistedSession(dbPath);
      const gate = deferred();
      const probe: ColdFakeAppProbe = {
        readTodosCalls: 0,
        resumeCalls: 0,
        closeCalls: 0,
        resumeGate: gate.promise,
        failResume: true,
      };
      const apps: PixCodeAppOptions[] = [];
      // Storage migration has been asynchronous; new historical use cases must wait for the fixture to be ready, and unfinished Promises cannot be deconstructed.
      const { server, store } = await bootRestartedServer(dbPath, [], probe, apps);
      const journal = store.workflowJournalStore();
      journal.createRun({
        runId: "history-success",
        parentSessionId: SESSION_ID,
        cwd: WORKSPACE_PATH,
        scriptText: "return 1",
        scriptHash: "test-hash",
        caps: { maxConcurrency: 1 },
        spentTokens: 0,
        status: "completed",
      });
      probe.getWorkflowActivityHistory = async () =>
        (
          journal as typeof journal & {
            getActivityHistory(
              id: string,
            ): Awaited<ReturnType<NonNullable<PixCodeApp["getWorkflowActivityHistory"]>>>;
          }
        ).getActivityHistory(SESSION_ID);
      const originalTime = (await store.getSession(SESSION_ID))?.time;
      const messages = vi.spyOn(store, "messages");
      let observed: ConversationSnapshot | undefined;
      server.setNotificationSink((message) => {
        if (
          "id" in message &&
          message.method === pixcodeProtocolMethods.sessionRequestRuntimePreferences
        ) {
          void server.handleMessage({
            id: message.id,
            result: { nativeSearchEnhancementsEnabled: false, memoryEnabled: false },
          });
          return;
        }
        if (message.method !== V4_NOTIFICATIONS.conversationFrame) return;
        const wire = routedTopicWireFrameSchema.parse(message.params);
        if (wire.kind === "complete" && wire.topic === conversationTopic(SESSION_ID)) {
          const frame = conversationTopicFrameSchema.parse(wire.frame);
          if (frame.payload.kind === "snapshot") observed = frame.payload.snapshot;
          else if (observed)
            observed = {
              ...applyConversationDeltas(observed, frame.payload.deltas),
              seq: frame.toSeq,
            };
        }
      });
      const latest = () => observed;
      const subscribe = async (id: string, retryInitialization?: string) => {
        await requestResult(server, {
          id,
          method: V4_METHODS.conversationSubscribe,
          params: {
            topic: conversationTopic(SESSION_ID),
            connectionId: "history-first",
            clientMode,
            historyFirst: true,
            ...(retryInitialization ? { retryInitialization } : {}),
          },
        });
        const frame = conversationTopicFrameSchema.parse(takeInitialFrameParams(server, id));
        if (frame.payload.kind !== "snapshot") throw new Error("missing snapshot");
        observed = frame.payload.snapshot;
        return frame.payload.snapshot;
      };
      try {
        const initial = await subscribe("first");
        expect(initial.completedActivityCount).toBeNull();
        expect(probe.resumeCalls).toBe(0);
        expect(initial.runtimeInitialization?.status).toBe("initializing");
        expect(JSON.stringify(initial.rows)).toContain("history answer two");
        expect(JSON.stringify(initial.rows)).toContain("history tool output");
        await vi.waitFor(() => expect(probe.resumeCalls).toBe(1));
        gate.resolve();
        await vi.waitFor(() => expect(latest()?.runtimeInitialization?.status).toBe("failed"));
        expect(probe.closeCalls).toBe(1);
        expect(
          messages.mock.calls.filter(([input]) => input.sessionID === SESSION_ID),
        ).toHaveLength(1);
        const failed = latest()!;
        expect(failed.completedActivityCount).toBeNull();
        expect(JSON.stringify(failed.rows)).toContain("history answer two");
        const reconnect = await subscribe("reconnect");
        expect(reconnect.runtimeInitialization?.status).toBe("failed");
        expect(reconnect.completedActivityCount).toBeNull();
        expect(apps).toHaveLength(1);
        probe.failResume = false;
        await subscribe("retry", failed.runtimeInitialization!.attemptId);
        await vi.waitFor(() => expect(latest()?.runtimeInitialization?.status).toBe("ready"));
        expect(apps).toHaveLength(2);
        expect(latest()?.completedActivityCount).toBe(1);
        expect(latest()!.seq).toBeGreaterThan(initial.seq);
        expect(latest()!.rows.totalCount).toBe(initial.rows.totalCount);
        expect(
          messages.mock.calls.filter(([input]) => input.sessionID === SESSION_ID),
        ).toHaveLength(2);
        expect((await store.getSession(SESSION_ID))?.time).toEqual(originalTime);
      } finally {
        gate.resolve();
        store.close();
      }
    },
  );

  it("V4 cold subscription only activates the runtime and reuses the persistent materialization once, legacy resume still returns the complete snapshot", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    await seedPersistedSession(dbPath);
    const probe: ColdFakeAppProbe = { readTodosCalls: 0, resumeCalls: 0 };
    const { server, store } = await bootRestartedServer(dbPath, [], probe);
    const messagesSpy = vi.spyOn(store, "messages");
    try {
      await requestResult(server, {
        id: "subscribe-activation-only",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(SESSION_ID),
          connectionId: "conn-activation-only",
          clientMode: "desktop-continuous",
        },
      });
      const frame = conversationTopicFrameSchema.parse(
        takeInitialFrameParams(server, "subscribe-activation-only"),
      );
      if (frame.payload.kind !== "snapshot") throw new Error("Expected snapshot frame");

      // Bug root cause: The old V4 resume hook will first build a legacy snapshot that no one consumes.
      // usage seed and then build a second copy. readTodos only belongs to full snapshot and can be used as stable seam
      // Prove that V4 now only does activation + its own durable hydration.
      expect(probe).toEqual({ readTodosCalls: 0, resumeCalls: 1 });
      // Performance root cause: The same parent session messages were used by hydration, subagent seed, and usage seed in the past
      // Read each once. Normal cold subscriptions must be materialized only once at the activation starting point.
      expect(
        messagesSpy.mock.calls.filter(([input]) => input.sessionID === SESSION_ID),
      ).toHaveLength(1);
      expect(frame.payload.snapshot.usage.contextWindow).toMatchObject({
        // The model registry of the current branch is the authoritative context-window; narrow reading only replaces the usage fetch.
        // The old 128k denominator of the cold runtime projection cannot be re-overwritten to the V4 first frame.
        maxTokens: 1_000_000,
        usedTokens: 2,
      });

      const legacy = pixcodeSessionStateSnapshotSchema.parse(
        await requestResult(server, {
          id: "legacy-resume-after-v4",
          method: pixcodeProtocolMethods.sessionResume,
          params: { sessionId: SESSION_ID, workspace },
        }),
      );
      expect(probe).toEqual({ readTodosCalls: 1, resumeCalls: 1 });
      expect(legacy.runtime.contextUsage).toMatchObject({
        size: 1_000_000,
        used: 2,
      });
      expect(frame.payload.snapshot.usage.contextWindow?.cache).toEqual(
        legacy.runtime.contextUsage?.cache,
      );
    } finally {
      store.close();
    }
  });

  it("Fresh server's legacy session/resume does not inject V4 persistent materialization into the runtime", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    await seedPersistedSession(dbPath);
    const probe: ColdFakeAppProbe = {
      readTodosCalls: 0,
      resumeCalls: 0,
      resumePersistedMessagesProvided: [],
    };
    const { server, store } = await bootRestartedServer(dbPath, [], probe);

    try {
      const legacy = pixcodeSessionStateSnapshotSchema.parse(
        await requestResult(server, {
          id: "fresh-legacy-resume",
          method: pixcodeProtocolMethods.sessionResume,
          params: { sessionId: SESSION_ID, workspace },
        }),
      );

      expect(probe).toMatchObject({
        readTodosCalls: 1,
        resumeCalls: 1,
        resumePersistedMessagesProvided: [false],
      });
      expect(legacy.session.sessionId).toBe(SESSION_ID);
      expect(legacy.runtime.contextUsage).toMatchObject({
        size: 1_000_000,
        used: 2,
      });
    } finally {
      store.close();
    }
  });

  it("Runtime patch only refreshes persistent materialization once after interrupting compact", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    await seedPersistedSession(dbPath);
    const probe: ColdFakeAppProbe = {
      persistedMessagesReloadRequired: true,
      readTodosCalls: 0,
      resumeCalls: 0,
    };
    const { server, store } = await bootRestartedServer(dbPath, [], probe);
    const messagesSpy = vi.spyOn(store, "messages");
    try {
      await requestResult(server, {
        id: "subscribe-compact-refresh",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(SESSION_ID),
          connectionId: "conn-compact-refresh",
          clientMode: "desktop-continuous",
        },
      });

      expect(
        messagesSpy.mock.calls.filter(([input]) => input.sessionID === SESSION_ID),
      ).toHaveLength(2);
      expect(probe.resumeCalls).toBe(1);
    } finally {
      store.close();
    }
  });

  it("compact is the last operation: the first frame after restart remains compressed usage", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    await seedPersistedCompactedSession(dbPath);
    const { server, store } = await bootRestartedServer(dbPath, []);
    try {
      await requestResult(server, {
        id: "subscribe-compact-desktop",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(SESSION_ID),
          connectionId: "conn-compact-desktop",
          clientMode: "desktop-continuous",
        },
      });
      const desktopFrame = conversationTopicFrameSchema.parse(
        takeInitialFrameParams(server, "subscribe-compact-desktop"),
      );
      if (desktopFrame.payload.kind !== "snapshot") {
        throw new Error("Expected desktop snapshot frame");
      }

      expect(desktopFrame.payload.snapshot.usage.contextWindow).toMatchObject({
        maxTokens: 1_000_000,
        usedTokens: 1,
      });
      expect(desktopFrame.payload.snapshot.usage.contextWindow?.cache).toBeUndefined();
    } finally {
      store.close();
    }
  });

  it("Keep assistant usage fallback when old assistant boundary lacks compressed token", async () => {
    const compactBoundary: CompactBoundaryPayload = {
      boundaryId: "boundary_cold_legacy",
      trigger: CompactTrigger.Manual,
      preCompactTokenCount: 9,
      summarizedMessageCount: 2,
      summaryMessageIds: [],
      traceId: "trace_cold_legacy_boundary" as TraceId,
    };
    const legacyMessage = {
      info: {
        role: "assistant",
        tokens: { input: 7, output: 2, reasoning: 0, cache: { read: 0, write: 0 } },
      } as MessageWithParts["info"],
      parts: [
        {
          type: "compaction",
          auto: false,
          compactBoundary,
        } as MessagePart,
      ],
    };
    const projection = await createColdFakeApp(undefined, []).runtime.getProjection();

    expect(resolveSessionContextUsage({ messages: [legacyMessage], projection })).toMatchObject({
      size: 128_000,
      used: 9,
    });
  });

  it("Cold subscription after restart: restore task-local thought from Agent durable selection first", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    await seedPersistedSession(dbPath);
    const seedStore = await createSqliteSessionStore({ dbPath });
    try {
      await seedStore.saveSessionEntry({
        id: `${SESSION_ID}:runtime-model-selection`,
        sessionID: SESSION_ID,
        type: SESSION_ENTRY_MODEL_SELECTION,
        time: { created: 5, updated: 5 },
        data: { modelId: "glm-4.6", providerId: "glm", options: { reasoningLevel: "deep" } },
      });
    } finally {
      seedStore.close();
    }

    const { server, close } = await bootRealRestartedServer(dbPath);
    try {
      await requestResult(server, {
        id: "subscribe-thought",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(SESSION_ID),
          connectionId: "conn-thought",
          clientMode: "desktop-continuous",
          // Even if the host's legacy hint is late/expired, the Agent's own durable selection still takes precedence.
          resumeThoughtLevel: "medium",
        },
      });
      const frame = conversationTopicFrameSchema.parse(
        takeInitialFrameParams(server, "subscribe-thought"),
      );
      if (frame.payload.kind !== "snapshot") throw new Error("Expected snapshot frame");
      expect(frame.payload.snapshot.config).toMatchObject({
        model: "glm-4.6",
        provider: "glm",
        thought: "deep",
        thoughtLevels: ["medium", "deep"],
      });
    } finally {
      await close();
    }
  });

  it("Cold subscription after restart: When the old fork message lacks a slot, the slot of the adjacent message will not be borrowed.", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    const legacyForkSessionId = "sess_legacy_fork_thought" as SessionId;
    const parentSessionId = "sess_legacy_fork_parent";
    const targetMessageId = "msg_legacy_fork_target";
    const hiddenMessageId = "msg_legacy_fork_hidden" as MessageId;
    const noticeMessageId = "msg_legacy_fork_notice" as MessageId;
    const forkOrigin = { parentSessionId, targetMessageId };
    const seedStore = await createSqliteSessionStore({ dbPath });
    try {
      await seedStore.createSession({
        id: legacyForkSessionId,
        parentID: parentSessionId as SessionId,
        projectID: "project_legacy_fork_thought" as ProjectId,
        slug: "legacy-fork-thought",
        directory: WORKSPACE_PATH,
        path: WORKSPACE_PATH,
        title: "Legacy fork thought",
        version: "test-version",
        time: { created: 1, updated: 4 },
      });
      await seedStore.saveMessage({
        id: hiddenMessageId,
        sessionID: legacyForkSessionId,
        role: "user",
        time: { created: 1 },
        agent: "pixcode-agent",
        model: {
          providerID: "glm" as ModelProviderId,
          modelID: "glm-4-air" as ModelId,
          variant: "deep",
        },
        metadata: { forkOrigin },
        semantics: {
          origin: "system",
          kind: "fork_notice",
          uiVisibility: "hidden",
          providerVisibility: "hidden",
          transcriptVisibility: "hidden",
        },
        source: "fork",
        synthetic: true,
        visibility: "model-only",
        tools: {},
      });
      await seedStore.savePart({
        id: `${hiddenMessageId}_text` as MessagePart["id"],
        sessionID: legacyForkSessionId,
        messageID: hiddenMessageId,
        type: "text",
        text: "fork notice",
        synthetic: true,
        time: { start: 1, end: 1 },
      });
      await seedStore.saveMessage({
        id: noticeMessageId,
        sessionID: legacyForkSessionId,
        role: "assistant",
        time: { created: 2, completed: 2 },
        parentID: hiddenMessageId,
        providerID: "glm" as ModelProviderId,
        modelID: "glm-4-air" as ModelId,
        mode: "build",
        agent: "pixcode-agent",
        path: { cwd: WORKSPACE_PATH, root: WORKSPACE_PATH },
        cost: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
        metadata: { forkOrigin },
        semantics: {
          origin: "system",
          kind: "timeline_event",
          uiVisibility: "visible",
          providerVisibility: "hidden",
          transcriptVisibility: "visible",
        },
      });
      await seedStore.savePart({
        id: `${noticeMessageId}_timeline` as MessagePart["id"],
        sessionID: legacyForkSessionId,
        messageID: noticeMessageId,
        type: "timeline",
        timelineType: "session_fork",
        display: "separator",
        status: "completed",
        parentSessionId: parentSessionId as SessionId,
        targetMessageId: targetMessageId as MessageId,
        time: { start: 2, end: 2 },
      });
    } finally {
      seedStore.close();
    }

    prepareLegacySelectionUpgrade(dbPath);
    const { server, close } = await bootRealRestartedServer(dbPath);
    try {
      await requestResult(server, {
        id: "subscribe-legacy-fork-thought",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(legacyForkSessionId),
          connectionId: "conn-legacy-fork-thought",
          clientMode: "desktop-continuous",
        },
      });
      const frame = conversationTopicFrameSchema.parse(
        takeInitialFrameParams(server, "subscribe-legacy-fork-thought"),
      );
      if (frame.payload.kind !== "snapshot") throw new Error("Expected snapshot frame");
      expect(frame.payload.snapshot.config).toMatchObject({
        model: "glm-4-air",
        provider: "glm",
        thought: "",
      });
    } finally {
      await close();
    }
  });

  it.each(["desktop-continuous", "web-remote-replayable"] as const)(
    "during %s cold resume, internal hook and MCP admission events do not refresh the activity time",
    async (clientMode) => {
      const dbPath = join(tempRoot, "sessions.db");
      await seedPersistedSession(dbPath);
      const seedStore = await createSqliteSessionStore({ dbPath });
      const persistedActivityAt = (await seedStore.getSession(SESSION_ID))?.time.updated;
      seedStore.close();
      expect(persistedActivityAt).toBeTypeOf("number");
      const resumeNow = persistedActivityAt! + 60_000;
      const probe: ColdFakeAppProbe = {
        readTodosCalls: 0,
        resumeCalls: 0,
        resumeEventTypes: [
          SessionEventType.HookRunStarted,
          SessionEventType.HookRunProgress,
          SessionEventType.HookRunCompleted,
          SessionEventType.HookRunFailed,
          SessionEventType.HookRunBlocked,
          SessionEventType.WorkspaceHookAdmissionUpdated,
          SessionEventType.WorkspaceMcpAdmissionUpdated,
        ],
      };
      const { server, store } = await bootRestartedServer(dbPath, [], probe);
      const nowSpy = vi.spyOn(Date, "now").mockReturnValue(resumeNow);
      try {
        await requestResult(server, {
          id: "subscribe-resume-activity",
          method: V4_METHODS.conversationSubscribe,
          params: {
            topic: conversationTopic(SESSION_ID),
            connectionId: "conn-resume-activity",
            clientMode,
          },
        });
        takeInitialFrameParams(server, "subscribe-resume-activity");

        await requestResult(server, {
          id: "index-resume-activity",
          method: V4_METHODS.conversationSubscribe,
          params: {
            topic: sessionsIndexTopic(WORKSPACE_PATH),
            connectionId: "conn-index-resume-activity",
            clientMode,
          },
        });
        const frame = sessionsIndexTopicFrameSchema.parse(
          takeInitialFrameParams(server, "index-resume-activity"),
        );
        if (frame.payload.kind !== "snapshot") {
          throw new Error("Expected sessions-index snapshot frame");
        }
        expect(
          frame.payload.snapshot.sessions.find((session) => session.sessionId === SESSION_ID)
            ?.lastActivityAt,
        ).toBe(persistedActivityAt);
        expect((await store.getSession(SESSION_ID))?.time.updated).toBe(persistedActivityAt);
      } finally {
        nowSpy.mockRestore();
        store.close();
      }
    },
  );

  it.each(["desktop-continuous", "web-remote-replayable"] as const)(
    "after %s cold resume, the synchronous append-message mode does not refresh the activity time",
    async (clientMode) => {
      const dbPath = join(tempRoot, "followup-activity.db");
      await seedPersistedSession(dbPath);
      const seedStore = await createSqliteSessionStore({ dbPath });
      const persistedActivityAt = (await seedStore.getSession(SESSION_ID))!.time.updated;
      seedStore.close();
      const { server, close } = await bootRealRestartedServer(dbPath);
      try {
        await requestResult(server, {
          id: "followup-resume",
          method: V4_METHODS.conversationSubscribe,
          params: {
            topic: conversationTopic(SESSION_ID),
            connectionId: "followup-resume",
            clientMode,
          },
        });
        const resumed = conversationTopicFrameSchema.parse(
          takeInitialFrameParams(server, "followup-resume"),
        );
        if (resumed.payload.kind !== "snapshot") throw new Error("Expected snapshot");
        let revision = resumed.payload.snapshot.revision;

        // Opening a historical session automatically synchronizes global preferences; repeating synchronization and reverse switching only changes configurations.
        for (const [index, mode] of (["guide", "guide", "queue"] as const).entries()) {
          const commandId = `followup-config-${index}`;
          expect(
            await requestResult(server, {
              id: commandId,
              method: V4_METHODS.command,
              params: {
                commandId,
                clientId: "followup-activity-test",
                sessionId: SESSION_ID,
                baseRevision: revision,
                type: "setFollowupMode",
                payload: { mode },
                issuedAt: Date.now(),
              },
            }),
          ).toMatchObject({ status: "accepted" });

          const conversationId = `followup-conversation-${index}`;
          await requestResult(server, {
            id: conversationId,
            method: V4_METHODS.conversationSubscribe,
            params: {
              topic: conversationTopic(SESSION_ID),
              connectionId: conversationId,
              clientMode,
            },
          });
          const conversation = conversationTopicFrameSchema.parse(
            takeInitialFrameParams(server, conversationId),
          );
          if (conversation.payload.kind !== "snapshot") throw new Error("Expected snapshot");
          expect(conversation.payload.snapshot.config.followupMode).toBe(mode);
          revision = conversation.payload.snapshot.revision;

          const indexId = `followup-index-${index}`;
          await requestResult(server, {
            id: indexId,
            method: V4_METHODS.conversationSubscribe,
            params: {
              topic: sessionsIndexTopic(WORKSPACE_PATH),
              connectionId: indexId,
              clientMode,
            },
          });
          const frame = sessionsIndexTopicFrameSchema.parse(
            takeInitialFrameParams(server, indexId),
          );
          if (frame.payload.kind !== "snapshot") throw new Error("Expected index snapshot");
          expect(
            frame.payload.snapshot.sessions.find((session) => session.sessionId === SESSION_ID)
              ?.lastActivityAt,
          ).toBe(persistedActivityAt);
        }
      } finally {
        await close();
      }
    },
  );

  it("Cold subscription after restart: Leave the old transcript blank if there is no file, and the task-index prompt will not be read.", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    await seedPersistedSession(dbPath);
    prepareLegacySelectionUpgrade(dbPath);

    const { server, close } = await bootRealRestartedServer(dbPath);
    try {
      await requestResult(server, {
        id: "subscribe-legacy-thought",
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(SESSION_ID),
          connectionId: "conn-legacy-thought",
          clientMode: "desktop-continuous",
          // Old messages have no slots, and desktop prompts cannot be substituted for users.
          resumeThoughtLevel: "deep",
        },
      });
      const frame = conversationTopicFrameSchema.parse(
        takeInitialFrameParams(server, "subscribe-legacy-thought"),
      );
      if (frame.payload.kind !== "snapshot") throw new Error("Expected snapshot frame");
      expect(frame.payload.snapshot.config).toMatchObject({
        model: "glm-4-air",
        provider: "glm",
        thought: "",
        thoughtLevels: ["medium", "deep"],
      });
    } finally {
      await close();
    }
  });

  it("After the remote identity historical session is cold restored, the persistent identity will be used, and sendText is successful.", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    await seedPersistedSession(dbPath, REMOTE_WORKSPACE_IDENTITY);
    const sentInputs: Array<{ text: string }> = [];
    const { server, store } = await bootRestartedServer(dbPath, sentInputs);
    try {
      await requestResult(server, {
        id: 2,
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic(SESSION_ID),
          connectionId: "conn-remote-desktop",
          clientMode: "desktop-continuous",
        },
      });

      const ack = commandAckSchema.parse(
        await requestResult(server, {
          id: 3,
          method: V4_METHODS.command,
          params: {
            commandId: "cmd-remote-cold-send",
            clientId: "client-remote-cold",
            sessionId: SESSION_ID,
            type: "sendText",
            payload: { text: "new question after remote reconnect" },
            issuedAt: 1_700_000_100_000,
          },
        }),
      );
      expect(ack.status).toBe("accepted");
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(sentInputs).toEqual([{ text: "new question after remote reconnect" }]);
    } finally {
      store.close();
    }
  });

  it("There is no such session in the store: subscription report fault.subscribe.sessionNotFound (binder notFound type)", async () => {
    const dbPath = join(tempRoot, "sessions.db");
    await seedPersistedSession(dbPath);
    const sentInputs: Array<{ text: string }> = [];
    const { server, store } = await bootRestartedServer(dbPath, sentInputs);
    try {
      const response = await server.handleMessage({
        id: 1,
        method: V4_METHODS.conversationSubscribe,
        params: {
          topic: conversationTopic("sess_never_existed"),
          connectionId: "conn-desktop",
          clientMode: "desktop-continuous",
        },
      } as PixCodeProtocolMessage);
      if (!response || !("error" in response)) {
        throw new Error(`Expected protocol error response: ${JSON.stringify(response)}`);
      }
      expect(response.error.message).toContain("fault.subscribe.sessionNotFound");
    } finally {
      store.close();
    }
  });
});
