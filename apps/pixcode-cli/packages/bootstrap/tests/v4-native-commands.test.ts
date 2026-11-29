// L2: v4 native command executor (sendText/stop) - verified to be ported from the old server-operations
// Decision semantics are maintained at the native layer: steer divergence, draft promotion, ready boundary, goal-pause barrier.
// 08-phasing M4 completes the defined L2 layer (command → core call → state advancement, without going through the old protocol code).
import { SessionEventType, type SessionEvent } from "@pixcode/contracts";
import { describe, expect, it, vi } from "vitest";
import { V4InteractionRegistry } from "../src/pixcode-protocol-v4/interaction-registry.js";
import {
  PERMISSION_FULL_ACCESS_OPTION_ID,
  type CommandEnvelope,
} from "@pixcode/shared/pixcode-protocol-v4";
import { createInputFacade } from "../src/app/input-facade.js";
import type { SendInputOptions } from "../src/app/types.js";
import { V4CommandExecutor } from "../src/pixcode-protocol-v4/commands/executor.js";
import { V4PromptRejectedError } from "../src/pixcode-protocol-v4/commands/prompt-turn.js";
import { V4InputAdmissionRejectedError } from "../src/pixcode-protocol-v4/commands/input-admission.js";
import type {
  V4CommandCoreHost,
  V4SessionRecordView,
} from "../src/pixcode-protocol-v4/commands/types.js";

const ORDINARY_MODEL_SELECTION = {
  providerId: "builtin:account-provider-coding-plan",
  modelId: "GLM-5.3",
};

function makeApp(overrides: Record<string, unknown> = {}) {
  return {
    sessionId: "s1",
    sendInput: vi.fn().mockImplementation(async (_input, options) => {
      if (options?.requireQueue) {
        return {
          kind: "queued",
          pendingInputId: "queue_cmd-1",
          queueLength: 1,
          turnId: "turn-1",
        };
      }
      options?.onTurnStartedObserved?.({
        id: "event-started",
        type: SessionEventType.TurnStarted,
        payload: { messageId: "msg-event-started" },
      });
      return {
        completion: Promise.resolve({}),
        kind: "started_turn",
        turnId: "turn-1",
      };
    }),
    steerTurn: vi.fn().mockResolvedValue({
      kind: "queued",
      pendingInputId: "queue_cmd-1",
      queueLength: 1,
      turnId: "turn-1",
    }),
    getModel: vi.fn().mockReturnValue("account:pixcode-start-plan/glm-5"),
    readTarget: vi.fn().mockResolvedValue(null),
    updateTargetStatus: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
}

function makeRecord(
  overrides: Partial<V4SessionRecordView> & { app?: ReturnType<typeof makeApp> } = {},
): V4SessionRecordView {
  return {
    app: (overrides.app ?? makeApp()) as unknown as V4SessionRecordView["app"],
    workspace: { workspacePath: "/w" },
    persistence: "immediate",
    ...overrides,
  } as V4SessionRecordView;
}

function makeHost(
  record: V4SessionRecordView,
  overrides: Partial<V4CommandCoreHost> = {},
): V4CommandCoreHost & {
  legacyMutations: string[];
} {
  const legacyMutations: string[] = [];
  return {
    getRecord: (id) => (id === "s1" ? record : undefined),
    afterLegacyStateMutation: async (_r, reason) => {
      legacyMutations.push(reason);
    },
    waitForProjectionEventCommit: async () => {},
    legacyMutations,
    ...overrides,
  };
}

function envelope(type: string, payload: unknown): CommandEnvelope {
  return {
    type,
    payload,
    sessionId: "s1",
    commandId: "cmd-1",
    clientId: "client-test",
    issuedAt: 1,
    baseRevision: 0,
  } as unknown as CommandEnvelope;
}

it("Full access returns saveable permission credentials to the initiating end only after actual authorization", async () => {
  const interactions = new V4InteractionRegistry();
  interactions.register("permission", vi.fn(), {
    sessionId: "s1",
    kind: "other",
    fullAccess: async () => {},
  });
  const executor = new V4CommandExecutor(makeHost(makeRecord(), { interactions }));
  const command = envelope("resolveInteraction", {
    interactionId: "permission",
    answer: { optionId: PERMISSION_FULL_ACCESS_OPTION_ID },
  });
  expect(await executor.execute(command)).toMatchObject({
    type: "resolveInteraction",
    resolvedBy: { clientId: command.clientId, optionId: PERMISSION_FULL_ACCESS_OPTION_ID },
  });
  expect(await executor.execute({ ...command, commandId: "late" })).toBeUndefined();
});

async function settle() {
  // The background turn is a microtask chain started by void, and two rounds of flush ensure that finally is executed.
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
}

async function flushMicrotasks(turns = 8) {
  for (let index = 0; index < turns; index += 1) {
    await Promise.resolve();
  }
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, reject, resolve };
}

type PromptSendInputOptions = {
  abortSignal: AbortSignal;
  onEvent?: (event: SessionEvent) => void;
  onTurnStartedObserved?: (event: SessionEvent) => void;
};

function workspaceHookReviewRequest(input: {
  interactionId: string;
  deadlineAt: number;
  createdAt?: number;
  generation?: number;
  reviewFlowId?: string;
}) {
  return {
    kind: "workspaceHookReview",
    reviewFlowId: input.reviewFlowId ?? "review-flow-1",
    generation: input.generation ?? 1,
    interactionId: input.interactionId,
    sessionId: "s1",
    taskId: "task-1",
    runId: "run-1",
    workspaceIdentity: "/w",
    workspaceLabel: "w",
    bundleDigest: "a".repeat(64),
    createdAt: input.createdAt ?? Date.now(),
    deadlineAt: input.deadlineAt,
    sourceFiles: [
      {
        path: "/w/.pixcode/config.json",
        displayPath: ".pixcode/config.json",
        editable: true,
      },
    ],
    summary: { eventCount: 1, hookCount: 1, pendingCount: 1 },
    items: [
      {
        reviewItemId: "review-item-1",
        event: "PreToolUse",
        matcher: "*",
        type: "process",
        displayName: "echo hello",
        displayCommand: "echo hello",
        sourcePath: "/w/.pixcode/config.json",
        resolvedTimeoutMs: 1_000,
        resolvedMaxOutputBytes: 1_024,
        executionMode: "foreground",
        configuredEnabled: true,
        editable: true,
        trustState: "pending_trust",
      },
    ],
    warningCode: "workspace_hooks_execute_code",
  };
}

function workspaceHookReviewRequestedEvent(input: {
  id: string;
  interactionId: string;
  deadlineAt: number;
  createdAt?: number;
  generation?: number;
  reviewFlowId?: string;
  sequenceNumber?: number;
}): SessionEvent {
  return {
    id: input.id,
    sequenceNumber: input.sequenceNumber ?? 1,
    timestamp: new Date("2026-08-07T00:00:00.000Z"),
    type: SessionEventType.WorkspaceHookReviewRequested,
    payload: {
      request: workspaceHookReviewRequest(input),
    },
  } as unknown as SessionEvent;
}

function workspaceHookReviewSettledEvent(input: {
  id: string;
  interactionId: string;
  sequenceNumber?: number;
}): SessionEvent {
  return {
    id: input.id,
    sequenceNumber: input.sequenceNumber ?? 2,
    timestamp: new Date("2026-08-07T00:00:01.000Z"),
    type: SessionEventType.WorkspaceHookReviewSettled,
    payload: {
      interactionId: input.interactionId,
      state: "resolved",
    },
  } as unknown as SessionEvent;
}

function turnStartedEvent(id = "event-turn-started"): SessionEvent {
  return {
    id,
    type: SessionEventType.TurnStarted,
    payload: { inputId: "cmd-1", messageId: `msg-${id}` },
  } as unknown as SessionEvent;
}

function makeAbortablePendingPromptApp() {
  let options: PromptSendInputOptions | undefined;
  const app = makeApp({
    sendInput: vi.fn().mockImplementation(
      (_input: unknown, nextOptions: PromptSendInputOptions) =>
        new Promise<Record<string, never>>((_resolve, reject) => {
          options = nextOptions;
          const rejectOnAbort = () => reject(nextOptions.abortSignal.reason);
          if (nextOptions.abortSignal.aborted) rejectOnAbort();
          else nextOptions.abortSignal.addEventListener("abort", rejectOnAbort, { once: true });
        }),
    ),
  });
  return {
    app,
    getOptions: () => {
      if (!options) throw new Error("sendInput options have not been captured");
      return options;
    },
  };
}

describe("v4 native sendText", () => {
  it("The old sender admission retains the sparse Session Selection of the runtime and does not backfill effective thought", async () => {
    let capturedOptions: SendInputOptions | undefined;
    const app = makeApp({
      getThoughtLevel: vi.fn(() => "high"),
      runtime: {
        getSessionModelSelection: vi.fn(() => ({ providerId: "provider-a", modelId: "model-a" })),
      },
      sendInput: vi.fn().mockImplementation(async (_input, options) => {
        capturedOptions = options;
        return {
          completion: Promise.resolve({}),
          kind: "started_turn",
          turnId: "turn-sparse-selection",
        };
      }),
    });

    await new V4CommandExecutor(makeHost(makeRecord({ app }))).execute(
      envelope("sendText", { text: "keep sparse selection" }),
    );

    expect(capturedOptions?.intent?.modelSelection).toEqual({
      providerId: "provider-a",
      modelId: "model-a",
    });
  });

  it("app input facade hands start/queue decisions to Core admission and does not query activeTurn", async () => {
    const runtime = {
      getActiveTurnInfo: vi.fn().mockReturnValue(undefined),
      admitPrompt: vi.fn().mockResolvedValue({
        completion: Promise.resolve({}),
        kind: "started",
        turnId: "turn-1",
      }),
    };
    const facade = createInputFacade({
      logger: { warn: vi.fn() } as never,
      prepareUserExecutionBoundary: async () => {},
      runtime: runtime as never,
      sessionId: "s1" as never,
      traceContext: { traceId: "trace-1" } as never,
    });
    const modelExecution = {
      selectionScope: "execution",
      requestDependencies: {
        requestAuth: { source: { resolve: vi.fn().mockResolvedValue({ apiKey: "request-key" }) } },
      },
    } as const;

    await facade.sendInput("hi", {
      inputId: "cmd-1",
      offPeakTaskId: "off-peak-task-1",
      offPeakRunType: "init",
      modelExecution,
    });

    expect(runtime.getActiveTurnInfo).not.toHaveBeenCalled();
    expect(runtime.admitPrompt).toHaveBeenCalledWith(
      "hi",
      undefined,
      expect.objectContaining({
        offPeakTaskId: "off-peak-task-1",
        offPeakRunType: "init",
        modelExecution,
      }),
    );
  });

  it("Hook review of cold resume boundary is captured by prompt observer, and AbortSignal runs through admission", async () => {
    let temporarySink: { onSessionEvent(event: SessionEvent): Promise<void> | void } | undefined;
    const onEvent = vi.fn();
    const abortController = new AbortController();
    const reviewEvent = workspaceHookReviewRequestedEvent({
      id: "review-during-resume",
      interactionId: "interaction-resume",
      deadlineAt: Date.now() + 60_000,
    });
    const runtime = {
      getActiveTurnInfo: vi.fn().mockReturnValue(undefined),
      subscribeEvents: vi.fn().mockImplementation((sink) => {
        temporarySink = sink;
        return () => {};
      }),
      admitPrompt: vi.fn().mockResolvedValue({
        completion: Promise.resolve({}),
        kind: "started",
        turnId: "turn-resume",
      }),
    };
    const prepareUserExecutionBoundary = vi.fn(async (options?: { abortSignal?: AbortSignal }) => {
      expect(options?.abortSignal).toBe(abortController.signal);
      expect(temporarySink).toBeDefined();
      await temporarySink?.onSessionEvent(reviewEvent);
    });
    const facade = createInputFacade({
      logger: { warn: vi.fn() } as never,
      prepareUserExecutionBoundary,
      runtime: runtime as never,
      sessionId: "s1" as never,
      traceContext: { traceId: "trace-1" } as never,
    });

    await facade.sendInput("resume me", {
      abortSignal: abortController.signal,
      inputId: "cmd-resume",
      onEvent,
    });

    expect(onEvent).toHaveBeenCalledWith(reviewEvent);
    expect(runtime.admitPrompt).toHaveBeenCalledTimes(1);
  });

  it("Idle session: Core admission receipt returns immediately, and ready cleanup is performed after completion", async () => {
    let finishTurn!: () => void;
    const turnGate = new Promise<Record<string, never>>((resolve) => {
      finishTurn = () => resolve({});
    });
    const app = makeApp({
      sendInput: vi.fn().mockReturnValue({
        completion: turnGate,
        kind: "started_turn",
        turnId: "turn-1",
      }),
    });
    const record = makeRecord({ app });
    const host = makeHost(record);
    const executing = new V4CommandExecutor(host)
      .execute(
        envelope("sendText", {
          text: "hi",
          browserAmbientContext: {
            tabCount: 1,
            currentUrl: "https://example.com/current",
          },
        }),
      )
      .then((result) => {
        expect(result).toEqual({
          type: "inputAccepted",
          delivery: "startNow",
          inputId: "cmd-1",
        });
      });
    await vi.waitFor(() => expect(app.sendInput).toHaveBeenCalledTimes(1));
    await executing;
    expect(record.activeAbortController).toBeUndefined();
    finishTurn();
    await settle();
    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "hi" },
      expect.objectContaining({
        inputId: "cmd-1",
        queryId: "cmd-1",
        browserAmbientContext: {
          tabCount: 1,
          currentUrl: "https://example.com/current",
        },
        intent: expect.objectContaining({
          sourceCommandId: "cmd-1",
          queueItemId: "queue_cmd-1",
          clientId: "client-test",
          requestedDelivery: "startNow",
        }),
      }),
    );
    // Execute legacy cleanup after Core completion; Bootstrap controller never participates in busy determination.
    expect(record.activeAbortController).toBeUndefined();
    expect(host.legacyMutations).toEqual(["prompt_completed"]);
  });

  it("TurnStarted still submits Chat authority when messageId is missing, and only omits repo attribution results", async () => {
    const app = makeApp({
      sendInput: vi.fn().mockResolvedValue({
        completion: Promise.resolve({}),
        kind: "started_turn",
        turnId: "turn-without-message-id",
      }),
    });

    await expect(
      new V4CommandExecutor(makeHost(makeRecord({ app }))).execute(
        envelope("sendText", { text: "chat must continue" }),
      ),
    ).resolves.toEqual({
      type: "inputAccepted",
      delivery: "startNow",
      inputId: "cmd-1",
    });
  });

  it("Highspeed turn will still enter the queue when it is sent again during operation, and the accelerated execution materials are only temporarily stored in the CLI memory.", async () => {
    const app = makeApp();
    const record = makeRecord({ app, activeAbortController: new AbortController() });
    const retainQueuedTurnExecution = vi.fn();
    const host = makeHost(record, {
      getInputRoutingMode: () => "enqueue",
      retainQueuedTurnExecution,
    });

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("sendText", {
          text: "queued follow-up question",
          highspeedMeta: {
            schemaVersion: 1,
            cardId: "card-1",
            taskId: "s1",
            provider: "account-provider",
            model: "GLM-5.3",
            issuedAt: 1,
            expiresAt: Date.now() + 60_000,
          },
          modelSelection: {
            providerId: "account:pixcode-highspeed-card",
            modelId: "GLM-5.3",
          },
          modelExecution: {
            selectionScope: "execution",
            requestAuth: { apiKey: "card-jwt", headers: { "X-Highspeed-Card-ID": "card-1" } },
            selectionFallback: {
              providerId: "account:pixcode-highspeed-card",
              target: ORDINARY_MODEL_SELECTION,
              rules: [
                { reason: "highspeed_card_expired", providerErrorCode: "3402" },
                { reason: "highspeed_request_failed" },
              ],
            },
          },
        }),
      ),
    ).resolves.toEqual({
      type: "inputAccepted",
      delivery: "queue",
      inputId: "cmd-1",
    });

    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "queued follow-up question" },
      expect.objectContaining({
        requireQueue: true,
        intent: expect.objectContaining({
          highspeed: expect.objectContaining({ cardId: "card-1" }),
          // The queue only persists normal models; temporary Selection and credentials must reside in memory as packages.
          modelSelection: ORDINARY_MODEL_SELECTION,
        }),
      }),
    );
    // Credentials are not queued, only (sessionId, sourceCommandId) are temporarily stored in the CLI process.
    expect(retainQueuedTurnExecution).toHaveBeenCalledWith("s1", "cmd-1", {
      modelSelection: {
        providerId: "account:pixcode-highspeed-card",
        modelId: "GLM-5.3",
      },
      modelExecution: expect.objectContaining({
        selectionScope: "execution",
        requestAuth: expect.objectContaining({ apiKey: "card-jwt" }),
      }),
    });
  });

  it("Highspeed enqueue ignores fallback targets tainted as acceleration providers", async () => {
    const app = makeApp({ getModel: () => "builtin:account-provider-coding-plan/GLM-5.3" });
    const record = makeRecord({ app, activeAbortController: new AbortController() });
    const host = makeHost(record, {
      getInputRoutingMode: () => "enqueue",
      retainQueuedTurnExecution: vi.fn(),
    });

    await new V4CommandExecutor(host).execute(
      envelope("sendText", {
        text: "keep the ordinary model when a fallback goal is polluted",
        highspeedMeta: {
          schemaVersion: 1,
          cardId: "card-polluted-fallback",
          taskId: "s1",
          provider: "account-provider",
          model: "GLM-5.3",
          issuedAt: 1,
          expiresAt: Date.now() + 60_000,
        },
        modelSelection: {
          providerId: "account:pixcode-highspeed-card",
          modelId: "GLM-5.3",
        },
        modelExecution: {
          selectionScope: "execution",
          requestAuth: { apiKey: "card-jwt" },
          selectionFallback: {
            providerId: "account:pixcode-highspeed-card",
            target: {
              providerId: "account:pixcode-highspeed-card",
              modelId: "GLM-5.3",
            },
            rules: [{ reason: "highspeed_request_failed" }],
          },
        },
      }),
    );

    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "keep the ordinary model when a fallback goal is polluted" },
      expect.objectContaining({
        requireQueue: true,
        intent: expect.objectContaining({ modelSelection: ORDINARY_MODEL_SELECTION }),
      }),
    );
  });

  it("Highspeed running input still enters the queue in guide mode", async () => {
    const app = makeApp({
      runtime: { getActiveTurnInfo: vi.fn().mockReturnValue({ steerable: true }) },
    });
    const record = makeRecord({ app, activeAbortController: new AbortController() });
    const retainQueuedTurnExecution = vi.fn();
    const host = makeHost(record, {
      getInputRoutingMode: () => "guide",
      hasQueuedDelivery: () => false,
      retainQueuedTurnExecution,
    });

    await new V4CommandExecutor(host).execute(
      envelope("sendText", {
        text: "accelerated input must not inline the current turn",
        highspeedMeta: {
          schemaVersion: 1,
          cardId: "card-guide",
          taskId: "s1",
          provider: "account-provider",
          model: "GLM-5.3",
          issuedAt: 1,
          expiresAt: Date.now() + 60_000,
        },
        modelSelection: {
          providerId: "account:pixcode-highspeed-card",
          modelId: "GLM-5.3",
        },
        modelExecution: {
          selectionScope: "execution",
          requestAuth: { apiKey: "card-jwt", headers: { "X-Highspeed-Card-ID": "card-guide" } },
          selectionFallback: {
            providerId: "account:pixcode-highspeed-card",
            target: ORDINARY_MODEL_SELECTION,
            rules: [
              { reason: "highspeed_card_expired", providerErrorCode: "3402" },
              { reason: "highspeed_request_failed" },
            ],
          },
        },
      }),
    );

    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "accelerated input must not inline the current turn" },
      expect.objectContaining({
        requireQueue: true,
        intent: expect.objectContaining({
          requestedDelivery: "guide",
          admittedDelivery: "queue",
          fallbackReasonCode: "highspeed.requiresQueue",
          highspeed: expect.objectContaining({ cardId: "card-guide" }),
          modelSelection: ORDINARY_MODEL_SELECTION,
        }),
      }),
    );
    expect(retainQueuedTurnExecution).toHaveBeenCalledWith("s1", "cmd-1", {
      modelSelection: {
        providerId: "account:pixcode-highspeed-card",
        modelId: "GLM-5.3",
      },
      modelExecution: expect.objectContaining({ selectionScope: "execution" }),
    });
  });

  it("When the Core active turn exists but the controller and projection have not yet been synchronized, the Highspeed input still enters the queue.", async () => {
    const app = makeApp({
      runtime: {
        getActiveTurnInfo: vi.fn().mockReturnValue({
          kind: "regular",
          steerable: true,
          turnId: "turn-highspeed",
        }),
      },
    });
    const listModels = vi.fn(() => [{ ref: ORDINARY_MODEL_SELECTION }]);
    app.listModels = listModels;
    const record = makeRecord({ app });
    const retainQueuedTurnExecution = vi.fn();
    const host = makeHost(record, {
      getInputRoutingMode: () => "startNow",
      retainQueuedTurnExecution,
    });

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("sendText", {
          text: "queue even before the controller syncs",
          highspeedMeta: {
            schemaVersion: 1,
            cardId: "card-1",
            taskId: "s1",
            provider: "account-provider",
            model: "GLM-5.3",
            issuedAt: 1,
            expiresAt: Date.now() + 60_000,
          },
          modelSelection: {
            providerId: "account:pixcode-highspeed-card",
            modelId: "GLM-5.3",
          },
          modelExecution: {
            selectionScope: "execution",
            requestAuth: { apiKey: "card-jwt", headers: { "X-Highspeed-Card-ID": "card-1" } },
            selectionFallback: {
              providerId: "account:pixcode-highspeed-card",
              target: ORDINARY_MODEL_SELECTION,
              rules: [
                { reason: "highspeed_card_expired", providerErrorCode: "3402" },
                { reason: "highspeed_request_failed" },
              ],
            },
          },
        }),
      ),
    ).resolves.toEqual({
      type: "inputAccepted",
      delivery: "queue",
      inputId: "cmd-1",
    });

    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "queue even before the controller syncs" },
      expect.objectContaining({
        requireQueue: true,
        intent: expect.objectContaining({
          highspeed: expect.objectContaining({ cardId: "card-1" }),
          modelSelection: ORDINARY_MODEL_SELECTION,
        }),
      }),
    );
    // When joining the team, only normal selection and card metadata are delivered, execution and credentials are not delivered, and the session model is still based on the normal round.
    // preflight: After the card expires, the ordinary Selection using QueueItem is promoted. If the model is unavailable, it must be exposed in admission.
    expect(listModels).toHaveBeenCalled();
    expect(app.sendInput.mock.calls[0]?.[1]).not.toHaveProperty("modelExecution");
    expect(retainQueuedTurnExecution).toHaveBeenCalledWith("s1", "cmd-1", {
      modelSelection: {
        providerId: "account:pixcode-highspeed-card",
        modelId: "GLM-5.3",
      },
      modelExecution: expect.objectContaining({ selectionScope: "execution" }),
    });
  });

  it("execution-scoped Selection goes directly to Core, and the Session model never switches temporarily", async () => {
    const order: string[] = [];
    const currentModel = "user-provider/user-model";
    let capturedOptions: SendInputOptions | undefined;
    let finishTurn!: () => void;
    const turnGate = new Promise<Record<string, never>>((resolve) => {
      finishTurn = () => resolve({});
    });
    const app = makeApp({
      getModel: vi.fn(() => currentModel),
      sendInput: vi.fn().mockImplementation(async (_input, options) => {
        capturedOptions = options;
        order.push(`send:${currentModel}`);
        return {
          completion: turnGate,
          kind: "started_turn",
          turnId: "turn-offpeak",
        };
      }),
    });
    const record = makeRecord({ app });
    const host = makeHost(record, {
      afterLegacyStateMutation: vi.fn().mockImplementation(async () => {
        order.push(`ready:${currentModel}`);
      }),
    });

    await new V4CommandExecutor(host).execute(
      envelope("sendText", {
        text: "run in idle pool",
        modelSelection: { providerId: "account:pixcode-offpeak-idle-plan", modelId: "GLM-5.2" },
        modelExecution: {
          memoryExtraction: "skip",
          selectionScope: "execution",
          requestAuth: {
            apiKey: "request-key",
            headers: { "X-Off-Peak-Ticket-ID": "ticket-1" },
          },
          subagents: {
            foregroundModel: "submission",
            background: "deny",
          },
        },
      }),
    );
    expect(record.activeAbortController).toBeUndefined();

    finishTurn();
    await settle();

    expect(order).toEqual(["send:user-provider/user-model", "ready:user-provider/user-model"]);
    expect(capturedOptions?.intent?.modelSelection).toEqual({
      providerId: "account:pixcode-offpeak-idle-plan",
      modelId: "GLM-5.2",
    });
    expect(capturedOptions?.modelExecution).toMatchObject({
      memoryExtraction: "skip",
      selectionScope: "execution",
      subagents: { foregroundModel: "submission", background: "deny" },
    });
    await expect(
      capturedOptions?.modelExecution?.requestDependencies?.requestAuth?.source?.resolve({}),
    ).resolves.toEqual({
      apiKey: "request-key",
      headers: { "X-Off-Peak-Ticket-ID": "ticket-1" },
    });
    expect(record.activeAbortController).toBeUndefined();
  });

  it("execution-scoped Selection is not blocked by Session model recovery alarms", async () => {
    const app = makeApp();
    const record = makeRecord({
      app,
      restoreWarning: { message: "session model unavailable", type: "model_unavailable" },
    });
    const host = makeHost(record, {
      hasUsableRuntimeModelTarget: vi.fn().mockReturnValue(false),
    });

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("sendText", {
          text: "run in idle pool",
          modelSelection: { providerId: "account:pixcode-offpeak-idle-plan", modelId: "GLM-5.2" },
          modelExecution: {
            selectionScope: "execution",
            requestAuth: { apiKey: "request-key" },
          },
        }),
      ),
    ).resolves.toBeDefined();
    await settle();

    expect(record.restoreWarning).toEqual({
      message: "session model unavailable",
      type: "model_unavailable",
    });
  });

  it.each(["failed", "cancelled"] as const)(
    "an execution-scoped turn %s does not pollute the next ordinary prompt",
    async (outcome) => {
      const observedExecutionContexts: unknown[] = [];
      let sendCount = 0;
      const app = makeApp({
        sendInput: vi.fn().mockImplementation(async (_input, options) => {
          sendCount += 1;
          observedExecutionContexts.push(options?.modelExecution);
          if (sendCount === 1) {
            return {
              completion: Promise.reject(
                new DOMException(
                  outcome === "cancelled" ? "idle turn cancelled" : "idle turn failed",
                  outcome === "cancelled" ? "AbortError" : "Error",
                ),
              ),
              kind: "started_turn",
              turnId: `turn-${outcome}`,
            };
          }
          return {
            completion: Promise.resolve({}),
            kind: "started_turn",
            turnId: "turn-ordinary",
          };
        }),
      });
      const record = makeRecord({ app });
      const host = makeHost(record);

      await new V4CommandExecutor(host).execute(
        envelope("sendText", {
          text: "idle prompt",
          modelSelection: { providerId: "account:pixcode-offpeak-idle-plan", modelId: "GLM-5.2" },
          modelExecution: {
            selectionScope: "execution",
            requestAuth: { apiKey: `ticket-${outcome}` },
          },
        }),
      );
      await settle();

      expect(record.activeAbortController).toBeUndefined();

      await new V4CommandExecutor(host).execute(envelope("sendText", { text: "ordinary prompt" }));
      await settle();

      expect(observedExecutionContexts[0]).toBeDefined();
      expect(observedExecutionContexts[1]).toBeUndefined();
    },
  );

  it("automation sendText only hides all automation writing tools in the current turn", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record);

    await new V4CommandExecutor(host).execute(
      envelope("sendText", {
        text: "automation prompt",
        automationId: "automation-1",
        highspeedMeta: {
          schemaVersion: 1,
          cardId: "card-1",
          taskId: "s1",
          provider: "account-provider",
          model: "GLM-5.3",
          issuedAt: 1,
          expiresAt: Date.now() + 60_000,
        },
        modelSelection: {
          providerId: "account:pixcode-highspeed-card",
          modelId: "GLM-5.3",
        },
        modelExecution: {
          selectionScope: "execution",
          requestAuth: { apiKey: "card-jwt" },
        },
      }),
    );
    await settle();
    await new V4CommandExecutor(host).execute(envelope("sendText", { text: "normal prompt" }));
    await settle();

    expect(app.sendInput.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({
        toolDisallowlist: ["CronCreate", "CronUpdate", "CronDelete"],
      }),
    );
    expect(app.sendInput.mock.calls[0]?.[1]?.intent).not.toHaveProperty("highspeed");
    // Timed execution identity priority: accelerated selection and execution materials must be discarded as a whole before admission. intent will still
    // Fix the permanent Selection for this session (a common behavior for ordinary rounds), but it must not be an accelerator card Provider, otherwise this round will
    // Send requests with accelerator card credentials, or persist ordinary output into Highspeed messages.
    expect(app.sendInput.mock.calls[0]?.[1]?.intent?.modelSelection).toEqual({
      providerId: "account:pixcode-start-plan",
      modelId: "glm-5",
    });
    expect(app.sendInput.mock.calls[0]?.[1]).not.toHaveProperty("modelExecution");
    expect(app.sendInput.mock.calls[1]?.[1]).not.toHaveProperty("toolDisallowlist");
    expect(record.activeAutomationId).toBeUndefined();
  });

  it("Highspeed user turn retains CronCreate tool visibility", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record);

    await new V4CommandExecutor(host).execute(
      envelope("sendText", {
        text: "create a scheduled task during acceleration",
        highspeedMeta: {
          schemaVersion: 1,
          cardId: "card-1",
          taskId: "s1",
          provider: "account-provider",
          model: "GLM-5.3",
          issuedAt: 1,
          expiresAt: Date.now() + 60_000,
        },
        modelSelection: {
          providerId: "account:pixcode-highspeed-card",
          modelId: "GLM-5.3",
        },
        modelExecution: {
          selectionScope: "execution",
          requestAuth: { apiKey: "card-jwt" },
        },
      }),
    );
    await settle();

    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "create a scheduled task during acceleration" },
      expect.not.objectContaining({ toolDisallowlist: expect.anything() }),
    );
  });

  it("Bot delivery target is only visible during the current turn and will be restored after the turn ends", async () => {
    let releaseTurn!: () => void;
    const turnGate = new Promise<void>((resolve) => {
      releaseTurn = resolve;
    });
    const app = makeApp({
      sendInput: vi.fn().mockResolvedValue({
        completion: turnGate,
        kind: "started_turn",
        turnId: "turn-bot",
      }),
    });
    const record = makeRecord({ app });
    const host = makeHost(record);
    const botDeliveryTarget = {
      provider: "weixin" as const,
      botId: "bot-weixin",
      providerUserId: "chat-1",
      chatType: "private" as const,
    };

    await new V4CommandExecutor(host).execute(
      envelope("sendText", { text: "create a reminder", botDeliveryTarget }),
    );
    expect(record.activeBotDeliveryTarget).toEqual(botDeliveryTarget);
    releaseTurn();
    await settle();
    expect(record.activeBotDeliveryTarget).toBeUndefined();
  });

  it("off-peak sendText retains the attribution and independent creation restrictions of this round, and does not inherit them in subsequent rounds.", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record);

    await new V4CommandExecutor(host).execute(
      envelope("sendText", {
        text: "off-peak prompt",
        offPeakTaskId: "off-peak-task-1",
        offPeakRunType: "resume",
      }),
    );
    await settle();
    await new V4CommandExecutor(host).execute(envelope("sendText", { text: "manual follow-up" }));
    await settle();

    expect(app.sendInput.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({
        offPeakTaskId: "off-peak-task-1",
        offPeakRunType: "resume",
      }),
    );
    // SendMessage is supported when idle; independent workflows cannot inherit tickets, and execution and modification entries continue to be restricted.
    // Additional denylists for Host are merged separately.
    expect(app.sendInput.mock.calls[0]?.[1].toolDisallowlist).toEqual([
      "OffPeakCreate",
      "Workflow",
      "CreateWorkflow",
      "AmendWorkflow",
      "ResumeWorkflowRun",
      "EvalWorkflowSnippet",
    ]);
    expect(app.sendInput.mock.calls[1]?.[1]).not.toHaveProperty("offPeakTaskId");
    expect(app.sendInput.mock.calls[1]?.[1]).not.toHaveProperty("offPeakRunType");
    expect(app.sendInput.mock.calls[1]?.[1]).not.toHaveProperty("toolDisallowlist");
  });

  it("The task identity is not restored when the caller forges the automation inputId", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record);

    await new V4CommandExecutor(host).execute({
      ...envelope("sendText", { text: "ordinary prompt" }),
      commandId: "automation-other-task:manual:forged-run",
    });
    await settle();

    expect(app.sendInput.mock.calls[0]?.[1]).not.toHaveProperty("automationId");
    expect(app.sendInput.mock.calls[0]?.[1]).not.toHaveProperty("toolDisallowlist");
    expect(record.activeAutomationId).toBeUndefined();
  });

  it("cron task normal sendText hides CronCreate but does not enter the automation dispatch state", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record);

    await new V4CommandExecutor(host).execute(
      envelope("sendText", {
        text: "continue setting a new reminder after deleting the old task is rejected",
        toolDisallowlist: ["CronCreate"],
      }),
    );
    await settle();

    expect(app.sendInput.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ toolDisallowlist: ["CronCreate"] }),
    );
    expect(record.activeAutomationId).toBeUndefined();
  });

  it("Running session: Bootstrap still uses Core admission, and Core returns queue receipt.", async () => {
    const app = makeApp({
      sendInput: vi.fn().mockResolvedValue({
        kind: "queued",
        pendingInputId: "pending-followup",
        queueLength: 1,
        turnId: "turn-1",
      }),
    });
    const record = makeRecord({ app, activeAbortController: new AbortController() });
    const host = makeHost(record);
    await new V4CommandExecutor(host).execute(
      envelope("sendText", {
        text: "append",
        modelSelection: {
          providerId: "provider-b",
          modelId: "model-b",
          options: { reasoningLevel: "high" },
        },
        mode: "plan",
      }),
    );
    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "append" },
      expect.objectContaining({
        delivery: "start_turn",
        inputId: "cmd-1",
        intent: expect.objectContaining({
          sourceCommandId: "cmd-1",
          queueItemId: "queue_cmd-1",
          clientId: "client-test",
          modelSelection: {
            providerId: "provider-b",
            modelId: "model-b",
            options: { reasoningLevel: "high" },
          },
          mode: "build",
          planEnabled: true,
        }),
      }),
    );
    expect(app.steerTurn).not.toHaveBeenCalled();
  });

  // Send immediately is the user's new instruction: after actually preempting the old execution, the input is still a normal user message, the same as send on idle.
  it.each([
    { stopKind: "stopped", attachmentMime: undefined },
    { stopKind: "idle", attachmentMime: undefined },
    { stopKind: "stopped", attachmentMime: "text/plain" },
  ])(
    "startNow preemption is still ordinary user input: $stopKind / $attachmentMime",
    async ({ stopKind, attachmentMime }) => {
      const app = makeApp({
        runtime: {
          acquireForegroundPromotionLease: vi.fn().mockReturnValue({ kind: "acquired" }),
          getActiveForegroundExecutionId: vi.fn().mockReturnValue(undefined),
          releaseForegroundPromotionLease: vi.fn().mockReturnValue(true),
          stopActiveForegroundExecution: vi
            .fn()
            .mockReturnValue(
              stopKind === "stopped"
                ? { kind: "stopped", foregroundExecutionId: "foreground-1" }
                : { kind: "idle" },
            ),
        },
      });
      // Even if the UI still displays busy, Core's idle receipt cannot be guessed as a preemption.
      const host = makeHost(makeRecord({ app }), { getInputRoutingMode: () => "enqueue" });
      await new V4CommandExecutor(host).execute(
        envelope("sendText", {
          text: "handle this short task first",
          requestedDelivery: "startNow",
          ...(attachmentMime
            ? {
                attachments: [
                  { ref: "/tmp/note", fileName: "note", mime: attachmentMime, bytes: 9 },
                ],
              }
            : {}),
        }),
      );
      expect(app.sendInput).toHaveBeenCalledTimes(1);
      const [input, options] = app.sendInput.mock.calls[0]!;
      expect(input.text).toBe("handle this short task first");
      expect(options).not.toHaveProperty("inputPresentation");
      expect(options).toMatchObject({
        inputId: "cmd-1",
        requireIdle: true,
        intent: { requestedDelivery: "startNow" },
      });
    },
  );

  it("After preemption, startNow enters the new round of Core admission with normal user input through the real input facade.", async () => {
    const runtime = {
      acquireForegroundPromotionLease: vi.fn().mockReturnValue({ kind: "acquired" }),
      getActiveForegroundExecutionId: vi.fn().mockReturnValue(undefined),
      releaseForegroundPromotionLease: vi.fn().mockReturnValue(true),
      stopActiveForegroundExecution: vi
        .fn()
        .mockReturnValue({ kind: "stopped", foregroundExecutionId: "foreground-1" }),
      admitPrompt: vi
        .fn()
        .mockResolvedValue({ kind: "started", turnId: "turn-2", completion: Promise.resolve({}) }),
    };
    const facade = createInputFacade({
      logger: { warn: vi.fn() } as never,
      prepareUserExecutionBoundary: async () => {},
      runtime: runtime as never,
      sessionId: "s1" as never,
      traceContext: { traceId: "trace-1" } as never,
    });
    const app = makeApp({ runtime, sendInput: facade.sendInput });
    await new V4CommandExecutor(makeHost(makeRecord({ app }))).execute(
      envelope("sendText", { text: "short task", requestedDelivery: "startNow" }),
    );
    expect(runtime.admitPrompt).toHaveBeenCalledWith(
      "short task",
      undefined,
      expect.objectContaining({
        inputId: "cmd-1",
        requireIdle: true,
        delivery: "start_turn",
      }),
    );
    expect(runtime.admitPrompt.mock.calls[0]![2]).not.toHaveProperty("inputPresentation");
  });

  it("Running startNow: Start a new turn directly after atomic preemption without creating a queue item", async () => {
    const controller = new AbortController();
    const acquireForegroundPromotionLease = vi.fn().mockReturnValue({ kind: "acquired" });
    const releaseForegroundPromotionLease = vi.fn().mockReturnValue(true);
    const app = makeApp({
      runtime: {
        acquireForegroundPromotionLease,
        getActiveForegroundExecutionId: vi.fn().mockReturnValue(undefined),
        releaseForegroundPromotionLease,
        stopActiveForegroundExecution: vi.fn().mockReturnValue({ kind: "idle" }),
      },
    });
    const record = makeRecord({ app, activeAbortController: controller });
    controller.signal.addEventListener("abort", () => {
      record.activeAbortController = undefined;
    });

    await new V4CommandExecutor(makeHost(record)).execute(
      envelope("sendText", { text: "execute now", requestedDelivery: "startNow" }),
    );

    expect(acquireForegroundPromotionLease).toHaveBeenCalledWith({
      leaseId: "send-now:cmd-1",
      mode: "after-current",
      promotedInputId: "cmd-1",
    });
    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "execute now" },
      expect.objectContaining({
        requireIdle: true,
        intent: expect.objectContaining({
          admittedDelivery: "startNow",
          requestedDelivery: "startNow",
          sourceCommandId: "cmd-1",
        }),
      }),
    );
    expect(app.steerTurn).not.toHaveBeenCalled();
    expect(releaseForegroundPromotionLease).toHaveBeenCalledWith("send-now:cmd-1");
  });

  it("Forge automation inputId while still maintaining normal user turn when queuing", async () => {
    const app = makeApp({
      sendInput: vi.fn().mockResolvedValue({
        kind: "queued",
        pendingInputId: "pending-ordinary-followup",
        queueLength: 1,
        turnId: "turn-1",
      }),
    });
    const record = makeRecord({ app, activeAbortController: new AbortController() });
    const host = makeHost(record);

    await new V4CommandExecutor(host).execute({
      ...envelope("sendText", { text: "ordinary followup" }),
      commandId: "automation-other-task:manual:forged-run",
    });

    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "ordinary followup" },
      expect.objectContaining({
        delivery: "start_turn",
        inputId: "automation-other-task:manual:forged-run",
      }),
    );
    expect(app.sendInput.mock.calls[0]?.[1]).not.toHaveProperty("automationId");
    expect(app.sendInput.mock.calls[0]?.[1]).not.toHaveProperty("toolDisallowlist");
    expect(app.steerTurn).not.toHaveBeenCalled();
  });

  it.each([
    "account:pixcode-start-plan/glm-5",
    "custom-openai/gpt-5",
    "anthropic/claude-sonnet-4-5",
  ])("guide eligible: running + when there is no ordinary queue, model %s is delivered according to guide", async (model) => {
    const app = makeApp({
      sendInput: vi.fn().mockResolvedValue({
        kind: "queued",
        pendingInputId: "pending-guide",
        queueLength: 1,
        turnId: "turn-1",
      }),
      getModel: vi.fn().mockReturnValue(model),
      runtime: { getActiveTurnInfo: vi.fn().mockReturnValue({ steerable: true }) },
    });
    const record = makeRecord({ app, activeAbortController: new AbortController() });
    const host = makeHost(record, {
      getInputRoutingMode: () => "guide",
      hasQueuedDelivery: () => false,
    });

    const [providerId, ...modelSegments] = model.split("/");
    await new V4CommandExecutor(host).execute(
      envelope("sendText", {
        text: "guide the current work",
        modelSelection: { providerId, modelId: modelSegments.join("/") },
        mode: "build",
      }),
    );

    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "guide the current work" },
      expect.objectContaining({
        delivery: "start_turn",
        queueDelivery: "guide",
        intent: expect.objectContaining({
          requestedDelivery: "guide",
          admittedDelivery: "guide",
          modelSelection: { providerId, modelId: modelSegments.join("/") },
          mode: "build",
        }),
      }),
    );
    expect(app.getModel).not.toHaveBeenCalled();
  });

  it.each([
    {
      routingMode: "enqueue" as const,
      requestedDelivery: "guide" as const,
      expectedQueueDelivery: "guide" as const,
    },
    {
      routingMode: "guide" as const,
      requestedDelivery: "queue" as const,
      expectedQueueDelivery: undefined,
    },
  ])(
    "one-message $requestedDelivery overrides session routing $routingMode",
    async ({ routingMode, requestedDelivery, expectedQueueDelivery }) => {
      const app = makeApp({
        sendInput: vi.fn().mockResolvedValue({
          kind: "queued",
          pendingInputId: "pending-delivery-override",
          queueLength: 1,
          turnId: "turn-1",
        }),
      });
      const record = makeRecord({ app, activeAbortController: new AbortController() });
      const host = makeHost(record, { getInputRoutingMode: () => routingMode });

      await new V4CommandExecutor(host).execute(
        envelope("sendText", { text: "reverse only this item", requestedDelivery }),
      );

      expect(app.sendInput).toHaveBeenCalledWith(
        { text: "reverse only this item" },
        expect.objectContaining({
          delivery: "start_turn",
          ...(expectedQueueDelivery ? { queueDelivery: expectedQueueDelivery } : {}),
          intent: expect.objectContaining({
            requestedDelivery,
            admittedDelivery: requestedDelivery,
          }),
        }),
      );
      if (!expectedQueueDelivery) {
        expect(app.sendInput.mock.calls[0]?.[1]).not.toHaveProperty("queueDelivery");
      }
    },
  );

  it("The guide intent is handed over to Core, which decides guide or queue.", async () => {
    const app = makeApp({
      sendInput: vi.fn().mockResolvedValue({
        kind: "queued",
        pendingInputId: "pending-guide-fallback",
        queueLength: 2,
        turnId: "turn-1",
      }),
      runtime: { getActiveTurnInfo: vi.fn().mockReturnValue({ steerable: true }) },
    });
    const record = makeRecord({ app, activeAbortController: new AbortController() });
    const host = makeHost(record, {
      getInputRoutingMode: () => "guide",
      hasQueuedDelivery: (_sessionId, delivery) => delivery === "queue",
    });

    await new V4CommandExecutor(host).execute(envelope("sendText", { text: "rollback content" }));

    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "rollback content" },
      expect.objectContaining({
        delivery: "start_turn",
        queueDelivery: "guide",
        intent: expect.objectContaining({
          requestedDelivery: "guide",
          admittedDelivery: "guide",
        }),
      }),
    );
  });

  it("goal verifier busy routing earlier than controller: enter deferred queue, do not miss the second turn", async () => {
    const app = makeApp({
      sendInput: vi.fn().mockResolvedValue({
        kind: "queued",
        pendingInputId: "pending-deferred-1",
        queueLength: 1,
        turnId: "turn-1",
      }),
      runtime: { getActiveTurnInfo: vi.fn().mockReturnValue(undefined) },
    });
    const record = makeRecord({ app });
    const host = makeHost(record, { getInputRoutingMode: () => "enqueue" });
    await new V4CommandExecutor(host).execute(envelope("sendText", { text: "appended during verification" }));
    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "appended during verification" },
      expect.objectContaining({
        delivery: "start_turn",
        inputId: "cmd-1",
        queryId: "cmd-1",
        intent: expect.objectContaining({
          sourceCommandId: "cmd-1",
          queueItemId: "queue_cmd-1",
          requestedDelivery: "queue",
        }),
      }),
    );
    expect(app.steerTurn).not.toHaveBeenCalled();
  });

  it("automation retains all write tools denylist when busy routing is enqueued", async () => {
    const app = makeApp({
      sendInput: vi.fn().mockResolvedValue({
        kind: "queued",
        pendingInputId: "pending-automation-1",
        queueLength: 1,
        turnId: "turn-1",
      }),
      runtime: { getActiveTurnInfo: vi.fn().mockReturnValue(undefined) },
    });
    const record = makeRecord({ app });
    const host = makeHost(record, { getInputRoutingMode: () => "enqueue" });

    await new V4CommandExecutor(host).execute(
      envelope("sendText", {
        text: "automation busy prompt",
        automationId: "automation-1",
      }),
    );

    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "automation busy prompt" },
      expect.objectContaining({
        automationId: "automation-1",
        delivery: "start_turn",
        inputId: "cmd-1",
        queryId: "cmd-1",
        toolDisallowlist: ["CronCreate", "CronUpdate", "CronDelete"],
      }),
    );
    expect(app.steerTurn).not.toHaveBeenCalled();
  });

  it("Empty/oversize admission fails explicitly and silently discards input after not returning accepted", async () => {
    const idle = makeRecord({ app: makeApp() });
    await expect(
      new V4CommandExecutor(makeHost(idle)).execute(envelope("sendText", { text: "   " })),
    ).rejects.toMatchObject({ reasonCode: "proto.invalidPayload" });

    const app = makeApp({
      sendInput: vi.fn().mockResolvedValue({
        kind: "rejected",
        reason: "input_too_large",
      }),
    });
    const busy = makeRecord({ app, activeAbortController: new AbortController() });
    await expect(
      new V4CommandExecutor(makeHost(busy)).execute(envelope("sendText", { text: "oversized" })),
    ).rejects.toBeInstanceOf(V4PromptRejectedError);
    expect(app.steerTurn).not.toHaveBeenCalled();
  });

  it("Draft session: The first message sent raises persistence to immediate", async () => {
    const record = makeRecord({ persistence: "deferred" });
    await new V4CommandExecutor(makeHost(record)).execute(envelope("sendText", { text: "first message" }));
    expect(record.persistence).toBe("immediate");
  });

  it("restoreWarning session: reject new turn (history damage is not silently continued)", async () => {
    const record = makeRecord({
      restoreWarning: { message: "restore failed", type: "corrupt" },
    });
    await expect(
      new V4CommandExecutor(makeHost(record)).execute(envelope("sendText", { text: "x" })),
    ).rejects.toThrow(V4PromptRejectedError);
  });

  it("restoreWarning Timing self-healing: Process Registry already has an available model → clear the alarm and release it", async () => {
    // Scenario: After the app is restarted, cold recovery is run before the provider registry is pushed, and the record is hung with the "model"
    // "Unresolvable" alarm; the registry arrives later (the host probe determines that it is available), and the sender must not be used again by this
    // Expired one-time signs are permanently rejected.
    const app = makeApp();
    const record = makeRecord({
      app,
      restoreWarning: {
        message: "runtime model unavailable",
        type: "PIXCODE_RUNTIME_MODEL_UNAVAILABLE",
      },
    });
    await new V4CommandExecutor(
      makeHost(record, { hasUsableRuntimeModelTarget: () => true }),
    ).execute(envelope("sendText", { text: "first message after restart" }));
    await settle();
    expect(record.restoreWarning).toBeUndefined();
    expect(app.sendInput).toHaveBeenCalled();
  });

  it("restoreWarning Fidelity: There is still no available model in the catalog → continue to reject (no release by mistake)", async () => {
    const record = makeRecord({
      restoreWarning: {
        message: "runtime model unavailable",
        type: "PIXCODE_RUNTIME_MODEL_UNAVAILABLE",
      },
    });
    await expect(
      new V4CommandExecutor(makeHost(record, { hasUsableRuntimeModelTarget: () => false })).execute(
        envelope("sendText", { text: "x" }),
      ),
    ).rejects.toThrow(V4PromptRejectedError);
    expect(record.restoreWarning).toBeDefined();
  });

  it("Normal Selection rejects and retains input before ACK when not in Worker Registry", async () => {
    const app = makeApp({ listModels: () => [] });
    const record = makeRecord({ app });
    await expect(
      new V4CommandExecutor(makeHost(record)).execute(
        envelope("sendText", {
          text: "use the new Provider",
          modelSelection: { providerId: "new-provider", modelId: "new-model" },
        }),
      ),
    ).rejects.toMatchObject({ reasonCode: "modelUnavailable" });
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("Execution Selection without return statement still rejects before ACK when not in Registry", async () => {
    const app = makeApp({ listModels: () => [] });
    const record = makeRecord({ app });
    await expect(
      new V4CommandExecutor(makeHost(record)).execute(
        envelope("sendText", {
          text: "use a non-fallback execution model",
          modelSelection: { providerId: "new-provider", modelId: "new-model" },
          modelExecution: { selectionScope: "execution" },
        }),
      ),
    ).rejects.toMatchObject({ reasonCode: "modelUnavailable" });
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("With Provider fallback declaration and fallback target available, execution Selection is deferred until Core resolution", async () => {
    const app = makeApp({
      listModels: () => [
        {
          ref: { providerId: "account:pixcode-start-plan", modelId: "glm-5" },
        },
      ],
    });
    const record = makeRecord({ app });
    const selectionFallback = {
      providerId: "account:pixcode-highspeed-card",
      rules: [{ reason: "highspeed_selection_unavailable" as const }],
      target: { providerId: "account:pixcode-start-plan", modelId: "glm-5" },
    };

    await expect(
      new V4CommandExecutor(makeHost(record)).execute(
        envelope("sendText", {
          text: "use a fallback-capable execution model",
          modelSelection: {
            providerId: "account:pixcode-highspeed-card",
            modelId: "missing-highspeed-model",
          },
          modelExecution: { selectionScope: "execution", selectionFallback },
        }),
      ),
    ).resolves.toBeDefined();
    await settle();

    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "use a fallback-capable execution model" },
      expect.objectContaining({
        intent: expect.objectContaining({
          modelSelection: {
            providerId: "account:pixcode-highspeed-card",
            modelId: "missing-highspeed-model",
          },
        }),
        modelExecution: expect.objectContaining({
          selectionScope: "execution",
          selectionFallback,
        }),
      }),
    );
  });

  it("Highspeed execution Selection does not reject due to missing fallback target when available", async () => {
    const highspeedSelection = {
      providerId: "account:pixcode-highspeed-card",
      modelId: "GLM-5.3",
    };
    const app = makeApp({
      listModels: () => [{ ref: highspeedSelection }],
    });
    const record = makeRecord({ app });

    await expect(
      new V4CommandExecutor(makeHost(record)).execute(
        envelope("sendText", {
          text: "keep sending while the execution model is available",
          modelSelection: highspeedSelection,
          modelExecution: {
            selectionScope: "execution",
            selectionFallback: {
              providerId: highspeedSelection.providerId,
              rules: [{ reason: "highspeed_selection_unavailable" }],
              target: { providerId: "missing-fallback", modelId: "missing-model" },
            },
          },
        }),
      ),
    ).resolves.toBeDefined();
    expect(app.sendInput).toHaveBeenCalledTimes(1);
  });

  it("Reject before ACK when neither Highspeed execution Selection nor the return target is in Registry", async () => {
    const app = makeApp({ listModels: () => [] });
    const record = makeRecord({ app });

    await expect(
      new V4CommandExecutor(makeHost(record)).execute(
        envelope("sendText", {
          text: "preserve input when both models are unavailable",
          modelSelection: {
            providerId: "account:pixcode-highspeed-card",
            modelId: "missing-highspeed-model",
          },
          modelExecution: {
            selectionScope: "execution",
            selectionFallback: {
              providerId: "account:pixcode-highspeed-card",
              rules: [{ reason: "highspeed_selection_unavailable" }],
              target: { providerId: "account:pixcode-start-plan", modelId: "glm-5" },
            },
          },
        }),
      ),
    ).rejects.toMatchObject({ reasonCode: "modelUnavailable" });
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("Reject before ACK if the return statement is inconsistent with the execution provider", async () => {
    const app = makeApp({ listModels: () => [] });
    const record = makeRecord({ app });
    await expect(
      new V4CommandExecutor(makeHost(record)).execute(
        envelope("sendText", {
          text: "use an execution model with inconsistent claims",
          modelSelection: {
            providerId: "account:pixcode-highspeed-card",
            modelId: "missing-highspeed-model",
          },
          modelExecution: {
            selectionScope: "execution",
            selectionFallback: {
              providerId: "other-provider",
              rules: [{ reason: "highspeed_selection_unavailable" }],
              target: { providerId: "account:pixcode-start-plan", modelId: "glm-5" },
            },
          },
        }),
      ),
    ).rejects.toMatchObject({ reasonCode: "modelUnavailable" });
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("Queued execution Selection still performs admission pre-check according to the original model directory", async () => {
    const app = makeApp({ listModels: () => [] });
    const record = makeRecord({ app, activeAbortController: new AbortController() });
    await expect(
      new V4CommandExecutor(makeHost(record, { getInputRoutingMode: () => "enqueue" })).execute(
        envelope("sendText", {
          text: "queued execution model",
          modelSelection: {
            providerId: "account:pixcode-highspeed-card",
            modelId: "missing-highspeed-model",
          },
          modelExecution: {
            selectionScope: "execution",
            selectionFallback: {
              providerId: "account:pixcode-highspeed-card",
              rules: [{ reason: "highspeed_selection_unavailable" }],
              target: { providerId: "account:pixcode-start-plan", modelId: "glm-5" },
            },
          },
        }),
      ),
    ).rejects.toMatchObject({ reasonCode: "modelUnavailable" });
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("turn failed: finally still releases the lock, legacy broadcast reason=prompt_failed", async () => {
    const app = makeApp({ sendInput: vi.fn().mockRejectedValue(new Error("boom")) });
    const record = makeRecord({ app });
    const host = makeHost(record);
    await expect(
      new V4CommandExecutor(host).execute(envelope("sendText", { text: "x" })),
    ).rejects.toThrow("boom");
    expect(record.activeAbortController).toBeUndefined();
    expect(host.legacyMutations).toEqual(["prompt_failed"]);
  });
});

describe("v4 native sendText: soft gate", () => {
  it("startPromptTurn no longer passes authority observer to Core admission", async () => {
    let capturedOptions: PromptSendInputOptions | undefined;
    const app = makeApp({
      sendInput: vi.fn().mockImplementation(async (_input, options) => {
        capturedOptions = options as PromptSendInputOptions;
        return {
          completion: Promise.resolve({}),
          kind: "started_turn",
          turnId: "turn-1",
        };
      }),
    });
    const record = makeRecord({ app });
    const host = makeHost(record);

    await new V4CommandExecutor(host).execute(envelope("sendText", { text: "test" }));
    await settle();

    // Projection observer removed, Core admission ACK not waiting for TurnStarted.
    expect(capturedOptions!.onEvent).toBeUndefined();
    expect(capturedOptions!.onTurnStartedObserved).toBeUndefined();
  });

  it("When projection commit never completes, input ACK still returns immediately", async () => {
    const turnGate = deferred<void>();
    const app = makeApp({
      sendInput: vi.fn().mockResolvedValue({
        completion: turnGate.promise,
        kind: "started_turn",
        turnId: "turn-1",
      }),
    });
    const record = makeRecord({ app });
    const host = makeHost(record, {
      waitForProjectionEventCommit: async () => {
        await new Promise<void>(() => {});
      },
    });

    const executing = new V4CommandExecutor(host).execute(
      envelope("sendText", { text: "wait for the projection commit" }),
    );

    await vi.waitFor(() => expect(app.sendInput).toHaveBeenCalled());
    await flushMicrotasks();
    // The projection commit does not participate in admission at all; it is intentionally not resolved.
    await executing;
    turnGate.resolve(undefined);
    await settle();
  });

  it("Regression: When projection is delayed after TurnStarted, the second item only generates one Core queue item", async () => {
    const admissions: Array<"started" | "queued"> = [];
    const runtime = {
      // Bootstrap no longer queries activeTurn; Core admission holds the starting/active status itself.
      getActiveTurnInfo: vi.fn(),
    };
    const sendInput = vi.fn().mockImplementation(async () => {
      const admission = admissions.length === 0 ? "started" : "queued";
      admissions.push(admission);
      return admission === "started"
        ? { kind: "accepted", delivery: "startNow", inputId: `cmd-${admissions.length}` }
        : {
            kind: "queued",
            pendingInputId: "pending-stalled-followup",
            queueLength: 1,
            turnId: "turn-stalled-before-model",
          };
    });
    const app = makeApp({ sendInput, runtime });
    const record = makeRecord({ app });
    const host = makeHost(record, {
      getInputRoutingMode: () => "startNow",
      waitForProjectionEventCommit: vi.fn(() => new Promise<void>(() => {})),
    });
    const executor = new V4CommandExecutor(host);

    const first = executor.execute(envelope("sendText", { text: "first message that triggers the stall" }));
    await flushMicrotasks();
    const second = executor.execute(envelope("sendText", { text: "next message while stalled" }));
    await Promise.all([first, second]);

    expect(admissions).toEqual(["started", "queued"]);
    expect(runtime.getActiveTurnInfo).not.toHaveBeenCalled();
  });
});

describe("v4 native sendText: held choice ruling (catalog B06/B07)", () => {
  it("held(routing=choice)disposition →reject heldQueueDispositionRequired", async () => {
    const app = makeApp({ clearQueueItems: vi.fn().mockResolvedValue(0) });
    const record = makeRecord({ app });
    const host = makeHost(record, { getInputRoutingMode: () => "choice" });
    await expect(
      new V4CommandExecutor(host).execute(envelope("sendText", { text: "x" })),
    ).rejects.toMatchObject({ reasonCode: "heldQueueDispositionRequired" });
    expect(app.sendInput).not.toHaveBeenCalled();
    expect(app.clearQueueItems).not.toHaveBeenCalled();
  });

  it("held + clearQueueAndSend → clear the queue first and then turn", async () => {
    const calls: string[] = [];
    const app = makeApp({
      clearQueueItems: vi.fn().mockImplementation(async () => {
        calls.push("clear");
        return 2;
      }),
      sendInput: vi.fn().mockImplementation(async (_input, options) => {
        calls.push("send");
        return {
          completion: Promise.resolve({}),
          kind: "started_turn",
          turnId: "turn-held-clear",
        };
      }),
    });
    const record = makeRecord({ app });
    const host = makeHost(record, { getInputRoutingMode: () => "choice" });
    await new V4CommandExecutor(host).execute(
      envelope("sendText", { text: "new question", heldQueueDisposition: "clearQueueAndSend" }),
    );
    await settle();
    expect(calls).toEqual(["clear", "send"]);
  });

  it("held + startNow + clearQueueAndSend → still clear the queue before starting turn", async () => {
    const calls: string[] = [];
    const app = makeApp({
      clearQueueItems: vi.fn().mockImplementation(async () => {
        calls.push("clear");
        return 2;
      }),
      runtime: {
        acquireForegroundPromotionLease: vi.fn().mockReturnValue({ kind: "acquired" }),
        getActiveForegroundExecutionId: vi.fn().mockReturnValue(undefined),
        releaseForegroundPromotionLease: vi.fn().mockReturnValue(true),
        stopActiveForegroundExecution: vi.fn().mockReturnValue({ kind: "idle" }),
      },
      sendInput: vi.fn().mockImplementation(async (_input, options) => {
        calls.push("send");
        return {
          completion: Promise.resolve({}),
          kind: "started_turn",
          turnId: "turn-held-start-now",
        };
      }),
    });
    const record = makeRecord({ app });
    const host = makeHost(record, {
      getInputRoutingMode: () => "choice",
      getQueueLength: () => 2,
      getQueueItem: (_sessionId, queueItemId) => ({ queueItemId }) as never,
    });

    await new V4CommandExecutor(host).execute(
      envelope("sendText", {
        text: "new question",
        requestedDelivery: "startNow",
        heldQueueDisposition: "clearQueueAndSend",
        expectedHeldQueueItemIds: ["q-1", "q-2"],
      }),
    );
    await settle();

    expect(calls).toEqual(["clear", "send"]);
  });

  it("Refuse to clear and start turn when queue ids of held + startNow expire", async () => {
    const app = makeApp({
      clearQueueItems: vi.fn().mockResolvedValue(0),
      runtime: {
        acquireForegroundPromotionLease: vi.fn().mockReturnValue({ kind: "acquired" }),
        releaseForegroundPromotionLease: vi.fn().mockReturnValue(true),
      },
    });
    const record = makeRecord({ app });
    const host = makeHost(record, {
      getInputRoutingMode: () => "choice",
      getQueueLength: () => 2,
      getQueueItem: (_sessionId, queueItemId) =>
        queueItemId === "q-1" ? ({ queueItemId } as never) : null,
    });

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("sendText", {
          text: "new question",
          requestedDelivery: "startNow",
          heldQueueDisposition: "clearQueueAndSend",
          expectedHeldQueueItemIds: ["q-1"],
        }),
      ),
    ).rejects.toMatchObject({ reasonCode: "guard.heldQueueConfirmationStale" });
    expect(app.clearQueueItems).not.toHaveBeenCalled();
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("held + keepQueueAndSend → unclear queue starts directly turn", async () => {
    const app = makeApp({ clearQueueItems: vi.fn().mockResolvedValue(0) });
    const record = makeRecord({ app });
    const host = makeHost(record, { getInputRoutingMode: () => "choice" });
    await new V4CommandExecutor(host).execute(
      envelope("sendText", { text: "new question", heldQueueDisposition: "keepQueueAndSend" }),
    );
    await settle();
    expect(app.clearQueueItems).not.toHaveBeenCalled();
    expect(app.sendInput).toHaveBeenCalled();
  });

  it("held confirmation binding queueItemId collection: reject old confirmations after cross-end additions and deletions and do not clear/send", async () => {
    const app = makeApp({ clearQueueItems: vi.fn().mockResolvedValue(0) });
    const record = makeRecord({ app });
    const getQueueItem = vi.fn((_sessionId: string, queueItemId: string) =>
      queueItemId === "q-1" ? ({ queueItemId } as never) : null,
    );
    const host = makeHost(record, {
      getInputRoutingMode: () => "choice",
      getQueueLength: () => 2,
      getQueueItem,
    });
    await expect(
      new V4CommandExecutor(host).execute(
        envelope("sendText", {
          text: "new question",
          heldQueueDisposition: "clearQueueAndSend",
          expectedHeldQueueItemIds: ["q-1"],
        }),
      ),
    ).rejects.toMatchObject({ reasonCode: "guard.heldQueueConfirmationStale" });
    expect(app.clearQueueItems).not.toHaveBeenCalled();
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("Execution is allowed when the ID set of the held confirmation has not changed; rearrangement will not invalidate the confirmation.", async () => {
    const app = makeApp({ clearQueueItems: vi.fn().mockResolvedValue(2) });
    const record = makeRecord({ app });
    const host = makeHost(record, {
      getInputRoutingMode: () => "choice",
      getQueueLength: () => 2,
      getQueueItem: (_sessionId, queueItemId) => ({ queueItemId }) as never,
    });
    await new V4CommandExecutor(host).execute(
      envelope("sendText", {
        text: "new question",
        heldQueueDisposition: "clearQueueAndSend",
        expectedHeldQueueItemIds: ["q-2", "q-1"],
      }),
    );
    await settle();
    expect(app.clearQueueItems).toHaveBeenCalledTimes(1);
    expect(app.sendInput).toHaveBeenCalledTimes(1);
  });

  it("Non-held (routing=startNow) lacks disposition → normal start turn (no false rejection)", async () => {
    const app = makeApp({ clearQueueItems: vi.fn().mockResolvedValue(0) });
    const record = makeRecord({ app });
    const host = makeHost(record, { getInputRoutingMode: () => "startNow" });
    await new V4CommandExecutor(host).execute(envelope("sendText", { text: "x" }));
    await settle();
    expect(app.sendInput).toHaveBeenCalled();
    expect(app.clearQueueItems).not.toHaveBeenCalled();
  });
});

describe("v4 native stop", () => {
  it("active turn + active goal: pause goal first and then abort (barrier order)", async () => {
    const calls: string[] = [];
    const app = makeApp({
      readTarget: vi.fn().mockResolvedValue({ targetID: "g1", status: "active" }),
      updateTargetStatus: vi.fn().mockImplementation(async () => {
        calls.push("pause");
        return { targetID: "g1", status: "paused" };
      }),
    });
    const controller = new AbortController();
    controller.signal.addEventListener("abort", () => calls.push("abort"));
    const record = makeRecord({ app, activeAbortController: controller });
    const host = makeHost(record);
    await new V4CommandExecutor(host).execute(envelope("stop", {}));
    expect(calls).toEqual(["pause", "abort"]);
    expect(host.legacyMutations).toEqual(["session_stop_goal_paused"]);
  });

  it("No active turn: Do not touch the goal, abort is noop", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record);
    await new V4CommandExecutor(host).execute(envelope("stop", {}));
    expect(app.readTarget).not.toHaveBeenCalled();
    expect(host.legacyMutations).toEqual([]);
  });

  it("pause goal throws an error: does not block abort (stop must succeed)", async () => {
    const app = makeApp({
      readTarget: vi.fn().mockResolvedValue({ targetID: "g1", status: "active" }),
      updateTargetStatus: vi.fn().mockRejectedValue(new Error("verifier busy")),
    });
    const controller = new AbortController();
    const record = makeRecord({ app, activeAbortController: controller });
    await new V4CommandExecutor(makeHost(record)).execute(envelope("stop", {}));
    expect(controller.signal.aborted).toBe(true);
  });

  it("goal verifier: first cancel the runtime foreground execution, then pause the goal and close the outer window", async () => {
    const calls: string[] = [];
    const setQueueAutoDrain = vi.fn().mockImplementation(async () => {
      calls.push("hold-queue");
    });
    const stopActiveForegroundExecution = vi.fn().mockImplementation(() => {
      calls.push("runtime-abort");
      return { kind: "stopped", foregroundExecutionId: "foreground-1" };
    });
    const app = makeApp({
      runtime: { stopActiveForegroundExecution },
      setQueueAutoDrain,
      readTarget: vi.fn().mockResolvedValue({ targetID: "g1", status: "active" }),
      updateTargetStatus: vi.fn().mockImplementation(async () => {
        calls.push("pause");
        return { targetID: "g1", status: "paused" };
      }),
    });
    const controller = new AbortController();
    controller.signal.addEventListener("abort", () => calls.push("outer-abort"));
    const record = makeRecord({ app, activeAbortController: controller });
    const info = vi.fn();

    await new V4CommandExecutor(
      makeHost(record, {
        getQueueLength: () => 1,
        logger: { info } as never,
      }),
    ).execute(envelope("stop", { expectedForegroundExecutionId: "foreground-1" }));

    expect(stopActiveForegroundExecution).toHaveBeenCalledWith({
      expectedForegroundExecutionId: "foreground-1",
      reason: "v4 session stopped",
    });
    expect(setQueueAutoDrain).toHaveBeenCalledWith(false);
    expect(calls).toEqual(["runtime-abort", "outer-abort", "hold-queue", "pause"]);
    expect(info).toHaveBeenCalledWith("v4 stop foreground execution inspected", {
      activeForegroundExecutionId: "foreground-1",
      event: "v4.stop.foreground_execution_inspected",
      expectedForegroundExecutionId: "foreground-1",
      module: "bootstrap.pixcode_protocol_v4.commands",
      runtimeStopKind: "stopped",
      sessionId: "s1",
    });
  });

  it("The execution id of the late Stop has changed: return to noop without accidentally killing the new execution", async () => {
    const stopActiveForegroundExecution = vi.fn().mockReturnValue({
      kind: "mismatch",
      activeForegroundExecutionId: "foreground-2",
    });
    const app = makeApp({ runtime: { stopActiveForegroundExecution } });
    const controller = new AbortController();
    const record = makeRecord({ app, activeAbortController: controller });

    await expect(
      new V4CommandExecutor(makeHost(record)).execute(
        envelope("stop", { expectedForegroundExecutionId: "foreground-1" }),
      ),
    ).rejects.toMatchObject({ reasonCode: "guard.stopTargetChanged" });
    expect(controller.signal.aborted).toBe(false);
    expect(app.readTarget).not.toHaveBeenCalled();
  });
});

describe("supports diversion", () => {
  it("All protocol commands are native (fallback surfaces are cleared); unknown commands do not support", () => {
    const executor = new V4CommandExecutor(makeHost(makeRecord()));
    // Maintained synchronously with the payload map of packages/shared/src/pixcode-protocol-v4/command.ts.
    const allCommands = [
      "createSession",
      "sendText",
      "sendGoalCommand",
      "stop",
      "compact",
      "forkAssistant",
      "applyFileRewind",
      "editUserQuery",
      "retryTurn",
      "setAssistantFeedback",
      "setHighspeedMetrics",
      "sendQueuedNow",
      "editQueueItem",
      "applyQueueItemsConfig",
      "lockQueueItemEdit",
      "releaseQueueItemEdit",
      "reorderQueueItem",
      "deleteQueueItem",
      "setAutoDrain",
      "resolveInteraction",
      "snoozeInteractionAutoResolution",
      "switchModelConfig",
      "setFollowupMode",
      "resumeGoal",
      "cancelBackgroundWork",
      "renameSession",
      "deleteSession",
    ] as const;
    for (const command of allCommands) {
      expect(executor.supports(command), command).toBe(true);
    }
    expect(executor.supports("unknownCommand" as never)).toBe(false);
  });
});
