// L2: v4 native goal/compact command group (compact/sendGoalCommand/pauseGoal/resumeGoal)——
// Verify that the state machine barrier transported from the old server-operations compactSession/goalSession is true at the native layer:
// Compact is the lock life cycle of idempotent deduplication, active/goal enqueue, repeated set convergence replace, and goal continuation.
import { describe, expect, it, vi } from "vitest";
import type { CommandEnvelope } from "@pixcode/shared/pixcode-protocol-v4";
import { V4CommandExecutor } from "../src/pixcode-protocol-v4/commands/executor.js";
import type {
  V4CommandCoreHost,
  V4SessionRecordView,
} from "../src/pixcode-protocol-v4/commands/types.js";

function makeApp(overrides: Record<string, unknown> = {}) {
  return {
    sessionId: "s1",
    runtime: {
      getActiveTurnInfo: vi.fn().mockReturnValue(undefined),
      setExecutionState: vi.fn().mockResolvedValue(undefined),
    },
    getModel: vi.fn().mockReturnValue("primary-provider/default-model"),
    getThoughtLevel: vi.fn().mockReturnValue("high"),
    getMode: vi.fn().mockReturnValue("auto"),
    submitPrompt: vi.fn().mockResolvedValue({}),
    steerTurn: vi.fn().mockResolvedValue({ kind: "queued" }),
    setQueueAutoDrain: vi.fn().mockResolvedValue(undefined),
    readTarget: vi.fn().mockResolvedValue(null),
    setTarget: vi.fn().mockImplementation(async (input: { objective: string }) => ({
      targetID: "g1",
      objective: input.objective,
      status: "active",
    })),
    updateTargetStatus: vi
      .fn()
      .mockResolvedValue({ targetID: "g1", objective: "old goal", status: "active" }),
    continueActiveTarget: vi.fn().mockResolvedValue(null),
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
    ...overrides,
    legacyMutations,
  };
}

function envelope(type: string, payload: unknown): CommandEnvelope {
  return {
    type,
    payload,
    sessionId: "s1",
    commandId: "cmd-1",
    baseRevision: 0,
  } as unknown as CommandEnvelope;
}

async function settle() {
  // The background turn is a microtask chain started by void, and two rounds of flush ensure that finally is executed.
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
}

describe("v4 native compact", () => {
  it.each([false, true])("compact commits the fixed B: busy=%s", async (busy) => {
    const modelSelection = { providerId: "provider-b", modelId: "model-b" };
    const app = makeApp();
    const record = makeRecord({
      app,
      ...(busy ? { activeAbortController: new AbortController() } : {}),
    });
    await new V4CommandExecutor(makeHost(record)).execute(envelope("compact", { modelSelection }));
    const call = (busy ? app.steerTurn : app.submitPrompt).mock.calls[0];
    expect(call?.[0]).toBe("/compact");
    expect(call?.[1]).toMatchObject({
      intent: { kind: "compact", sourceCommandId: "cmd-1", modelSelection },
    });
    expect(call?.[1]?.intent).not.toHaveProperty("mode");
    expect(call?.[1]?.intent).not.toHaveProperty("planEnabled");
    await settle();
  });

  it("The old compact fixed A when receiving and switched to C before starting in the background without rewriting the request.", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const executing = new V4CommandExecutor(makeHost(record)).execute(envelope("compact", {}));
    // Selection is fixed when receiving structuredClone; model changes before background submitPrompt cannot be written back into the request.
    app.getModel.mockReturnValue("provider-c/model-c");
    await executing;
    await settle();
    expect(app.submitPrompt).toHaveBeenCalledWith(
      "/compact",
      expect.objectContaining({
        intent: expect.objectContaining({
          modelSelection: {
            providerId: "primary-provider",
            modelId: "default-model",
          },
        }),
      }),
    );
    await settle();
  });

  it("When the compact Selection is not in the Worker Registry, it will be rejected before acceptance and will not enter Core modeling.", async () => {
    // The root cause of the bug: After the expiration of the experience package, the Provider was removed from the shelves, and the queued/direct /compact still entered the Core according to the session resident selection.
    // Ends with a TurnError of "Provider does not exist in Provider Registry". Now shares the same access as sendText.
    const app = makeApp({ listModels: () => [] });
    const record = makeRecord({ app });
    await expect(
      new V4CommandExecutor(makeHost(record)).execute(
        envelope("compact", {
          modelSelection: { providerId: "account:pixcode-start-plan", modelId: "glm-5" },
        }),
      ),
    ).rejects.toMatchObject({ reasonCode: "modelUnavailable" });
    expect(app.submitPrompt).not.toHaveBeenCalled();
    expect(app.steerTurn).not.toHaveBeenCalled();
    expect(record.activeAbortController).toBeUndefined();
  });

  it("Compact Selection is released in Worker Registry", async () => {
    const app = makeApp({
      listModels: () => [{ ref: { providerId: "primary-provider", modelId: "default-model" } }],
    });
    const record = makeRecord({ app });
    await new V4CommandExecutor(makeHost(record)).execute(envelope("compact", {}));
    await settle();
    expect(app.submitPrompt).toHaveBeenCalledWith("/compact", expect.anything());
  });

  it("Positive path: background submitPrompt('/compact') + lock + ready boundary release", async () => {
    let finishCompact!: () => void;
    const compactGate = new Promise<Record<string, never>>((resolve) => {
      finishCompact = () => resolve({});
    });
    const app = makeApp({ submitPrompt: vi.fn().mockReturnValue(compactGate) });
    const record = makeRecord({ app });
    const host = makeHost(record);
    host.recordPersistentCommandFact = vi.fn().mockResolvedValue(undefined);
    await new V4CommandExecutor(host).execute(envelope("compact", {}));
    // Submit and return: execute has returned, compact is still suspended → Stop. The available lock must be in place.
    expect(record.activeAbortController).toBeDefined();
    expect(app.submitPrompt).toHaveBeenCalledWith(
      "/compact",
      expect.objectContaining({ inputId: "cmd-1" }),
    );
    finishCompact();
    await settle();
    // ready boundary: Compact releases the lock first and then broadcasts legacy.
    expect(record.activeAbortController).toBeUndefined();
    expect(host.recordPersistentCommandFact).toHaveBeenCalledWith(
      "s1",
      "timeline",
      expect.objectContaining({ commandId: "cmd-1", status: "accepted" }),
      { lifecycleStatus: "success" },
    );
    expect(host.legacyMutations).toEqual(["session_compacted"]);
  });

  it("After releasing the active lock, the residency lease is still held until the state mutation is completed.", async () => {
    let finishCompact!: () => void;
    let finishMutation!: () => void;
    let mutationStarted!: () => void;
    const compactGate = new Promise<Record<string, never>>((resolve) => {
      finishCompact = () => resolve({});
    });
    const mutationGate = new Promise<void>((resolve) => {
      finishMutation = resolve;
    });
    const mutationStartedGate = new Promise<void>((resolve) => {
      mutationStarted = resolve;
    });
    const record = makeRecord({
      app: makeApp({ submitPrompt: vi.fn().mockReturnValue(compactGate) }),
    });
    const host = makeHost(record, {
      afterLegacyStateMutation: async () => {
        mutationStarted();
        await mutationGate;
      },
    });

    await new V4CommandExecutor(host).execute(envelope("compact", {}));
    expect(record.residencyFinalizationCount).toBe(1);
    finishCompact();
    await mutationStartedGate;

    expect(record.activeAbortController).toBeUndefined();
    expect(record.residencyFinalizationCount).toBe(1);
    finishMutation();
    await settle();
    expect(record.residencyFinalizationCount).toBe(0);
  });

  it("compact in progress: explicitly rejected (not submitted again)", async () => {
    const app = makeApp({
      runtime: {
        getActiveTurnInfo: vi
          .fn()
          .mockReturnValue({ kind: "compact", queueLength: 0, steerable: false }),
      },
    });
    const controller = new AbortController();
    const record = makeRecord({ app, activeAbortController: controller });
    const host = makeHost(record);
    await expect(
      new V4CommandExecutor(host).execute(envelope("compact", {})),
    ).rejects.toMatchObject({ reasonCode: "compactOperationLock" });
    expect(app.submitPrompt).not.toHaveBeenCalled();
    // An explicit deny must not touch the lock of an in-progress compact.
    expect(record.activeAbortController).toBe(controller);
  });

  it("Other active turns: /compact is enqueued with typed maintenance intent and is not submitted immediately", async () => {
    const app = makeApp({
      runtime: {
        getActiveTurnInfo: vi
          .fn()
          .mockReturnValue({ kind: "primaryTurn", queueLength: 0, steerable: true }),
      },
    });
    const record = makeRecord({ app, activeAbortController: new AbortController() });
    await new V4CommandExecutor(makeHost(record)).execute(envelope("compact", {}));
    expect(app.steerTurn).toHaveBeenCalledWith(
      "/compact",
      expect.objectContaining({
        commandKind: "compact",
        delivery: "queue",
        inputId: "cmd-1",
        intent: expect.objectContaining({
          kind: "compact",
          text: "/compact",
          requestedDelivery: "queue",
        }),
      }),
    );
    expect(app.submitPrompt).not.toHaveBeenCalled();
  });

  it("goal verifier busy routing: enter deferred FIFO even if there is no steerable active turn", async () => {
    const modelSelection = { providerId: "provider-b", modelId: "model-b" };
    const enqueueDeferredInput = vi.fn().mockResolvedValue({ kind: "queued" });
    const app = makeApp({ enqueueDeferredInput });
    const record = makeRecord({ app });
    await new V4CommandExecutor(
      makeHost(record, { getInputRoutingMode: vi.fn().mockReturnValue("enqueue") }),
    ).execute(envelope("compact", { modelSelection }));
    expect(enqueueDeferredInput).toHaveBeenCalledWith(
      "/compact",
      expect.objectContaining({
        commandKind: "compact",
        delivery: "queue",
        intent: expect.objectContaining({ modelSelection }),
      }),
    );
    expect(app.submitPrompt).not.toHaveBeenCalled();
  });

  it("Already queued compact: compactOperationLock rejected to avoid repeated maintenance intent within FIFO", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    await expect(
      new V4CommandExecutor(
        makeHost(record, { hasQueueItemKind: vi.fn().mockReturnValue(true) }),
      ).execute(envelope("compact", {})),
    ).rejects.toMatchObject({ reasonCode: "compactOperationLock" });
    expect(app.steerTurn).not.toHaveBeenCalled();
    expect(app.submitPrompt).not.toHaveBeenCalled();
  });

  it("Repeated submission before background compact registration runtime active turn: synchronization operation lock is still rejected", async () => {
    let finishCompact!: () => void;
    const compactGate = new Promise<Record<string, never>>((resolve) => {
      finishCompact = () => resolve({});
    });
    const app = makeApp({ submitPrompt: vi.fn().mockReturnValue(compactGate) });
    const record = makeRecord({ app });
    const host = makeHost(record);
    await new V4CommandExecutor(host).execute(envelope("compact", {}));
    await expect(
      new V4CommandExecutor(host).execute({
        ...envelope("compact", {}),
        commandId: "cmd-2",
      }),
    ).rejects.toMatchObject({ reasonCode: "compactOperationLock" });
    finishCompact();
    await settle();
  });

  it("Compact failed: finally the lock is still released, reason=session_compact_failed", async () => {
    const app = makeApp({
      submitPrompt: vi.fn().mockRejectedValue(new Error("boom")),
    });
    const record = makeRecord({ app });
    const host = makeHost(record);
    await new V4CommandExecutor(host).execute(envelope("compact", {}));
    await settle();
    expect(record.activeAbortController).toBeUndefined();
    expect(host.legacyMutations).toEqual(["session_compact_failed"]);
  });

  it("queued compact fails and there is still input behind it: turn off autoDrain and keep FIFO failure barrier", async () => {
    const app = makeApp({
      submitPrompt: vi.fn().mockRejectedValue(new Error("boom")),
    });
    const record = makeRecord({ app });
    const host = makeHost(record, { getQueueLength: vi.fn().mockReturnValue(1) });
    await new V4CommandExecutor(host).execute(envelope("compact", {}));
    await settle();
    expect(app.setQueueAutoDrain).toHaveBeenCalledWith(false);
    expect(host.legacyMutations).toEqual(["session_compact_failed"]);
  });
});

describe("v4 native sendGoalCommand", () => {
  it("set positive path: setTarget(active) + background continuation + lock life cycle", async () => {
    let finishContinuation!: () => void;
    const continuationGate = new Promise<null>((resolve) => {
      finishContinuation = () => resolve(null);
    });
    const app = makeApp({
      continueActiveTarget: vi.fn().mockReturnValue(continuationGate),
    });
    const record = makeRecord({ app });
    const host = makeHost(record);
    await new V4CommandExecutor(host).execute(
      envelope("sendGoalCommand", {
        text: "  complete the login page  ",
        displayText: "/TaRgEt replace complete the login page",
        modelSelection: {
          providerId: "alternate-provider",
          modelId: "goal-model",
          options: { reasoningLevel: "max" },
        },
        mode: "yolo",
      }),
    );
    // The object library is the trimmed text, and the state is directly active.
    expect(app.setTarget).toHaveBeenCalledWith(
      expect.objectContaining({
        displayText: "/TaRgEt replace complete the login page",
        objective: "complete the login page",
        status: "active",
        intent: expect.objectContaining({
          sourceCommandId: "cmd-1",
          modelSelection: {
            providerId: "alternate-provider",
            modelId: "goal-model",
            options: { reasoningLevel: "max" },
          },
          mode: "yolo",
        }),
      }),
    );
    // The lock is held during continuation (continuous /goal will be rejected by active turn barrier).
    expect(record.activeAbortController).toBeDefined();
    expect(host.legacyMutations).toEqual(["goal_set"]);
    finishContinuation();
    await settle();
    expect(app.continueActiveTarget).toHaveBeenCalledWith(
      expect.objectContaining({
        inputId: "cmd-1",
        intent: expect.objectContaining({
          modelSelection: {
            providerId: "alternate-provider",
            modelId: "goal-model",
            options: { reasoningLevel: "max" },
          },
          mode: "yolo",
        }),
      }),
    );
    // Release the lock at the end of the continuation (bug fixed in the old implementation: lock occupation will cause continuous /goal to misjudge active turns).
    expect(record.activeAbortController).toBeUndefined();
    expect(host.legacyMutations).toEqual(["goal_set", "goal_continuation_completed"]);
  });

  it("When the Selection of set is not in the Worker Registry, it will be rejected before writing the target, the target will not be changed, and the run will not continue.", async () => {
    // Root cause of the bug: There is no model access for target continuation. After the Provider is removed from the shelves, /goal first writes the target and then fails to model in Core.
    const app = makeApp({ listModels: () => [] });
    const record = makeRecord({ app });
    await expect(
      new V4CommandExecutor(makeHost(record)).execute(
        envelope("sendGoalCommand", {
          text: "new goal",
          modelSelection: { providerId: "account:pixcode-start-plan", modelId: "glm-5" },
        }),
      ),
    ).rejects.toMatchObject({ reasonCode: "modelUnavailable" });
    expect(app.setTarget).not.toHaveBeenCalled();
    expect(app.continueActiveTarget).not.toHaveBeenCalled();
    expect(record.activeAbortController).toBeUndefined();
  });

  it("Repeat set: existing target converges replace semantics (reason=goal_replaced)", async () => {
    const app = makeApp({
      readTarget: vi
        .fn()
        .mockResolvedValue({ targetID: "g0", objective: "old goal", status: "active" }),
    });
    const record = makeRecord({ app });
    const host = makeHost(record);
    await new V4CommandExecutor(host).execute(envelope("sendGoalCommand", { text: "new goal" }));
    await settle();
    // The user is not required to clear/replace first: directly overwrite and write the new target.
    expect(app.setTarget).toHaveBeenCalledWith(
      expect.objectContaining({
        displayText: "/goal new goal",
        objective: "new goal",
        status: "active",
        intent: expect.objectContaining({ sourceCommandId: "cmd-1" }),
      }),
    );
    expect(host.legacyMutations[0]).toBe("goal_replaced");
  });

  it("Active turn exists: joining the team is goal command, and does not write target immediately", async () => {
    const app = makeApp();
    const record = makeRecord({ app, activeAbortController: new AbortController() });
    await new V4CommandExecutor(makeHost(record)).execute(
      envelope("sendGoalCommand", {
        text: "x",
        displayText: "/target x",
        modelSelection: { providerId: "queued-provider", modelId: "queued-model" },
        mode: "edit",
      }),
    );
    expect(app.steerTurn).toHaveBeenCalledWith(
      "/target x",
      expect.objectContaining({
        commandKind: "sendGoalCommand",
        inputId: "cmd-1",
        queryId: "cmd-1",
        intent: expect.objectContaining({
          kind: "sendGoalCommand",
          text: "x",
          modelSelection: { providerId: "queued-provider", modelId: "queued-model" },
          mode: "edit",
        }),
      }),
    );
    expect(app.setTarget).not.toHaveBeenCalled();
  });

  it("goal verifier routing earlier than controller:/goal still enters deferred FIFO", async () => {
    const enqueueDeferredInput = vi.fn().mockResolvedValue({ kind: "queued" });
    const app = makeApp({
      enqueueDeferredInput,
      runtime: { getActiveTurnInfo: vi.fn().mockReturnValue(undefined) },
    });
    const record = makeRecord({ app });
    await new V4CommandExecutor(
      makeHost(record, { getInputRoutingMode: vi.fn().mockReturnValue("enqueue") }),
    ).execute(envelope("sendGoalCommand", { text: "continue the goal after verification" }));
    expect(enqueueDeferredInput).toHaveBeenCalledWith(
      "/goal continue the goal after verification",
      expect.objectContaining({ commandKind: "sendGoalCommand", delivery: "queue" }),
    );
    expect(app.setTarget).not.toHaveBeenCalled();
    expect(app.continueActiveTarget).not.toHaveBeenCalled();
  });

  it("active turn queue rejection: explicit failure, not pretending to be accepted", async () => {
    const app = makeApp({
      steerTurn: vi.fn().mockResolvedValue({ kind: "rejected", reason: "input_too_large" }),
    });
    const record = makeRecord({ app, activeAbortController: new AbortController() });
    await expect(
      new V4CommandExecutor(makeHost(record)).execute(
        envelope("sendGoalCommand", { text: "oversized goal" }),
      ),
    ).rejects.toMatchObject({ reasonCode: "proto.payloadTooLarge" });
    expect(app.setTarget).not.toHaveBeenCalled();
  });

  it("Plan and Goal are mutually exclusive: refuse to be opened at the same time without dropping the target first", async () => {
    const app = makeApp({ getMode: vi.fn().mockReturnValue("plan") });
    const record = makeRecord({ app });
    const host = makeHost(record);
    await expect(
      new V4CommandExecutor(host).execute(envelope("sendGoalCommand", { text: "goal" })),
    ).rejects.toMatchObject({ reasonCode: "guard.planGoalMutuallyExclusive" });
    await settle();
    expect(app.setTarget).not.toHaveBeenCalled();
    expect(app.continueActiveTarget).not.toHaveBeenCalled();
    expect(record.activeAbortController).toBeUndefined();
    expect(host.legacyMutations).toEqual([]);
  });
});

describe("v4 native resumeGoal", () => {
  it("Paused targets cannot be restored to active in Plan", async () => {
    const app = makeApp({
      runtime: { getPlanEnabled: () => true },
      readTarget: vi.fn().mockResolvedValue({ targetID: "g1", status: "paused" }),
    });
    await expect(
      new V4CommandExecutor(makeHost(makeRecord({ app }))).execute(envelope("resumeGoal", {})),
    ).rejects.toMatchObject({ reasonCode: "guard.planGoalMutuallyExclusive" });
    expect(app.updateTargetStatus).not.toHaveBeenCalled();
    expect(app.continueActiveTarget).not.toHaveBeenCalled();
  });
  it("When the session resident model is not in the Worker Registry, it refuses to be restored and does not change the target state.", async () => {
    const app = makeApp({
      listModels: () => [],
      runtime: {
        getActiveTurnInfo: vi.fn().mockReturnValue(undefined),
        getSessionModelSelection: () => ({
          providerId: "account:pixcode-start-plan",
          modelId: "glm-5",
        }),
      },
    });
    await expect(
      new V4CommandExecutor(makeHost(makeRecord({ app }))).execute(envelope("resumeGoal", {})),
    ).rejects.toMatchObject({ reasonCode: "modelUnavailable" });
    expect(app.updateTargetStatus).not.toHaveBeenCalled();
    expect(app.continueActiveTarget).not.toHaveBeenCalled();
  });

  it("Positive path: updateTargetStatus(active) + continue running in the background", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record);
    await new V4CommandExecutor(host).execute(envelope("resumeGoal", {}));
    await settle();
    expect(app.updateTargetStatus).toHaveBeenCalledWith("active");
    expect(app.continueActiveTarget).toHaveBeenCalledWith(
      expect.objectContaining({ inputId: "cmd-1" }),
    );
    expect(record.activeAbortController).toBeUndefined();
    expect(host.legacyMutations).toContain("goal_resumed");
    expect(host.legacyMutations).toContain("goal_continuation_completed");
  });

  it("No target: idempotent success (no error thrown, no continuation, no broadcast)", async () => {
    const app = makeApp({ updateTargetStatus: vi.fn().mockResolvedValue(null) });
    const record = makeRecord({ app });
    const host = makeHost(record);
    await expect(
      new V4CommandExecutor(host).execute(envelope("resumeGoal", {})),
    ).resolves.toBeUndefined();
    expect(app.continueActiveTarget).not.toHaveBeenCalled();
    expect(host.legacyMutations).toEqual([]);
  });
});

describe("v4 native pauseGoal", () => {
  it("If there is no active work, the target will be paused independently, and stop queue semantics will not be triggered.", async () => {
    const app = makeApp({
      readTarget: vi
        .fn()
        .mockResolvedValue({ targetID: "g1", objective: "old goal", status: "active" }),
      updateTargetStatus: vi
        .fn()
        .mockResolvedValue({ targetID: "g1", objective: "old goal", status: "paused" }),
    });
    const record = makeRecord({ app });
    const host = makeHost(record);

    await new V4CommandExecutor(host).execute(envelope("pauseGoal", {}));

    expect(app.updateTargetStatus).toHaveBeenCalledWith("paused");
    expect(app.setQueueAutoDrain).not.toHaveBeenCalled();
    expect(app.continueActiveTarget).not.toHaveBeenCalled();
    expect(host.legacyMutations).toEqual(["goal_paused"]);
  });

  it("First settle the paused target, and then terminate the current goal work", async () => {
    const controller = new AbortController();
    const app = makeApp({
      readTarget: vi
        .fn()
        .mockResolvedValue({ targetID: "g1", objective: "old goal", status: "active" }),
      updateTargetStatus: vi.fn().mockImplementation(async () => {
        expect(controller.signal.aborted).toBe(false);
        return { targetID: "g1", objective: "old goal", status: "paused" };
      }),
    });
    const record = makeRecord({ app, activeAbortController: controller });

    await new V4CommandExecutor(makeHost(record)).execute(envelope("pauseGoal", {}));

    expect(controller.signal.aborted).toBe(true);
  });

  it("Idempotent noop without active target", async () => {
    const app = makeApp();
    const host = makeHost(makeRecord({ app }));

    await expect(
      new V4CommandExecutor(host).execute(envelope("pauseGoal", {})),
    ).resolves.toBeUndefined();
    expect(app.updateTargetStatus).not.toHaveBeenCalled();
    expect(host.legacyMutations).toEqual([]);
  });
});

describe("supports shunt (goal/compact group)", () => {
  it("pauseGoal is native", () => {
    const executor = new V4CommandExecutor(makeHost(makeRecord()));
    expect(executor.supports("pauseGoal")).toBe(true);
  });
});
