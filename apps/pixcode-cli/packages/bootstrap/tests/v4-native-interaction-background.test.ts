// L2: Permission/background command group (resolveInteraction/cancelBackgroundWork) + broker racing wiring.
// 08-phasing M4 completes the defined L2 layer:
// - resolveInteraction positive path (registration table hits delivery) + late arrival idempotent (no error is thrown if it misses);
// - cancelBackgroundWork positive path (direct drive core optional capability) + capability does not support structured errors;
// - broker race: v4 response comes first → dangling reverse RPC is canceled and the mapping result is returned; RPC comes first → register and log out;
//   The allowAlways mapping of permission must carry permissionUpdates (persistence rules are not lost).
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CommandEnvelope } from "@pixcode/shared/pixcode-protocol-v4";
import {
  PROTOCOL_V4_LIMITS,
  WORKFLOW_ARTIFACT_LIMITS,
  WORKFLOW_RUN_EVENTS_PAGE_LIMITS,
  WORKFLOW_WORKSPACE_LIMITS,
} from "@pixcode/shared/pixcode-protocol-v4";
import type {
  DynamicWorkflowRunArtifact,
  DynamicWorkflowRunArtifactItem,
  DynamicWorkflowRunArtifactItemsResult,
  DynamicWorkflowRunEvent,
  DynamicWorkflowRunEventsResult,
  DynamicWorkflowRunSessionSummary,
  SessionEvent,
  DynamicWorkflowRunWorkspaceNode,
  DynamicWorkflowRunWorkspaceNodeResult,
} from "@pixcode/contracts";
import { SessionEventType } from "@pixcode/contracts";
import { V4CommandExecutor } from "../src/pixcode-protocol-v4/commands/executor.js";
import { ConversationV4Gateway } from "../src/pixcode-protocol-v4/v4-gateway.js";
import { V4CapabilityUnsupportedError } from "../src/pixcode-protocol-v4/commands/handlers/interaction-background.js";
import { V4InteractionRegistry } from "../src/pixcode-protocol-v4/interaction-registry.js";
import { createProtocolInteractionBroker } from "../src/pixcode-protocol/interaction-broker.js";
import { PERMISSION_DENIED_BY_USER_CONTENT } from "../src/permission-options.js";
import type { PixCodeProtocolAgentServerContext } from "../src/pixcode-protocol/server-types.js";
import type {
  V4CommandCoreHost,
  V4SessionRecordView,
} from "../src/pixcode-protocol-v4/commands/types.js";

function envelope(type: string, payload: unknown): CommandEnvelope {
  return {
    type,
    payload,
    sessionId: "s1",
    commandId: "cmd-1",
    baseRevision: 0,
  } as unknown as CommandEnvelope;
}

function makeHost(overrides: Partial<V4CommandCoreHost> = {}): V4CommandCoreHost {
  return {
    getRecord: () => undefined,
    ...overrides,
  };
}

/**
 * A minimum primitive event that is sufficient for the gateway to register a session as detached live
 * (The live channel of dwf actor/subagent: the real runtime lives elsewhere, and the host has no record).
 */
function detachedLiveEvent(sessionId: string): SessionEvent {
  return {
    id: "event-detached-1",
    sessionId,
    type: SessionEventType.SessionCreated,
    timestamp: new Date(0),
    traceId: "trace-detached",
    sequenceNumber: 1,
    payload: { mode: "default", contextWindow: 200_000 },
  } as unknown as SessionEvent;
}

describe("v4 native resolveInteraction", () => {
  it("Positive path: the registration table is hit, and the response is delivered to the waiting deferred.", async () => {
    const registry = new V4InteractionRegistry();
    const resolve = vi.fn();
    registry.register("perm_1", resolve);
    const host = makeHost({ interactions: registry });

    await new V4CommandExecutor(host).execute(
      envelope("resolveInteraction", {
        interactionId: "perm_1",
        answer: { optionId: "allowOnce" },
      }),
    );

    expect(resolve).toHaveBeenCalledWith({ optionId: "allowOnce" });
    // Removed immediately after delivery: Second response with the same ID will be treated as a miss.
    expect(registry.has("perm_1")).toBe(false);
  });

  it("Late arrival idempotent: no error is thrown when missing (answered/unknown id), and the message is closed successfully silently", async () => {
    const host = makeHost({ interactions: new V4InteractionRegistry() });
    await expect(
      new V4CommandExecutor(host).execute(
        envelope("resolveInteraction", {
          interactionId: "perm_gone",
          answer: { optionId: "deny" },
        }),
      ),
    ).resolves.toBeUndefined();
  });

  it("Registry is not injected (test fixture form): also closed as miss idempotent", async () => {
    await expect(
      new V4CommandExecutor(makeHost()).execute(
        envelope("resolveInteraction", {
          interactionId: "perm_x",
          answer: {},
        }),
      ),
    ).resolves.toBeUndefined();
  });

  it("snoozeInteractionAutoResolution idempotent suspension via the same registry", async () => {
    const registry = new V4InteractionRegistry();
    const updates = vi.fn();
    const unregister = registry.register("ask-snooze", vi.fn(), {
      kind: "askUserQuestion",
      sessionId: "s1",
      onAutoResolutionUpdated: updates,
    });
    const host = makeHost({ interactions: registry });

    await new V4CommandExecutor(host).execute(
      envelope("snoozeInteractionAutoResolution", {
        interactionId: "ask-snooze",
      }),
    );
    await expect(
      new V4CommandExecutor(host).execute(
        envelope("snoozeInteractionAutoResolution", {
          interactionId: "ask-snooze",
        }),
      ),
    ).resolves.toBeUndefined();

    expect(updates).toHaveBeenLastCalledWith(expect.objectContaining({ state: "snoozed" }));
    unregister();
  });
});

describe("V4InteractionRegistry", () => {
  it("Unregister function is idempotent and clean; re-register overwrites the old callback (reannounce points to the latest wait)", () => {
    const registry = new V4InteractionRegistry();
    const first = vi.fn();
    const second = vi.fn();
    const unregisterFirst = registry.register("i1", first);
    registry.register("i1", second);

    expect(registry.resolve("i1", { optionId: "deny" })).toBe(true);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith({ optionId: "deny" });

    // The late arrival of the old logout function does not affect it (the entry has been removed by resolve).
    unregisterFirst();
    expect(registry.resolve("i1", { optionId: "deny" })).toBe(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("only starts the five-minute window for the head interaction", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-13T00:00:00.000Z"));
    const registry = new V4InteractionRegistry();
    const permissionResolve = vi.fn();
    const askResolve = vi.fn();
    const updates = vi.fn();

    registry.register("permission-first", permissionResolve, {
      kind: "other",
      sessionId: "s1",
    });
    registry.register("ask-second", askResolve, {
      kind: "askUserQuestion",
      sessionId: "s1",
      onAutoResolutionUpdated: updates,
    });

    expect(updates).not.toHaveBeenCalled();
    registry.resolve("permission-first", { optionId: "allowOnce" });
    expect(updates).toHaveBeenLastCalledWith({
      state: "hiddenGrace",
      startedAt: Date.parse("2026-07-13T00:00:00.000Z"),
      visibleAt: Date.parse("2026-07-13T00:01:00.000Z"),
      deadlineAt: Date.parse("2026-07-13T00:05:00.000Z"),
    });

    await vi.advanceTimersByTimeAsync(60_000);
    expect(updates).toHaveBeenLastCalledWith({
      state: "visibleCountdown",
      startedAt: Date.parse("2026-07-13T00:00:00.000Z"),
      visibleAt: Date.parse("2026-07-13T00:01:00.000Z"),
      deadlineAt: Date.parse("2026-07-13T00:05:00.000Z"),
    });
    await vi.advanceTimersByTimeAsync(240_000);
    expect(askResolve).toHaveBeenCalledOnce();
    expect(askResolve).toHaveBeenCalledWith({
      action: "accept",
      content: { answers: {} },
    });
  });

  it("permanently snoozes the active ask interaction and treats repeats as noop", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-13T00:00:00.000Z"));
    const registry = new V4InteractionRegistry();
    const resolve = vi.fn();
    const updates = vi.fn();
    registry.register("ask", resolve, {
      kind: "askUserQuestion",
      sessionId: "s1",
      onAutoResolutionUpdated: updates,
    });

    await vi.advanceTimersByTimeAsync(299_000);
    await expect(registry.snoozeAutoResolution("ask")).resolves.toBe(true);
    await expect(registry.snoozeAutoResolution("ask")).resolves.toBe(false);
    expect(updates).toHaveBeenLastCalledWith({
      state: "snoozed",
      startedAt: Date.parse("2026-07-13T00:00:00.000Z"),
      snoozedAt: Date.parse("2026-07-13T00:04:59.000Z"),
    });

    await vi.advanceTimersByTimeAsync(60_000);
    expect(resolve).not.toHaveBeenCalled();
    expect(registry.has("ask")).toBe(true);
  });

  it("re-registers against the original absolute deadline instead of restarting five minutes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-13T00:00:00.000Z"));
    const registry = new V4InteractionRegistry();
    const firstResolve = vi.fn();
    registry.register("ask-restore", firstResolve, {
      kind: "askUserQuestion",
      sessionId: "s1",
    });
    await vi.advanceTimersByTimeAsync(180_000);

    const restoredResolve = vi.fn();
    registry.register("ask-restore", restoredResolve, {
      kind: "askUserQuestion",
      sessionId: "s1",
    });
    await vi.advanceTimersByTimeAsync(119_999);
    expect(restoredResolve).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(firstResolve).not.toHaveBeenCalled();
    expect(restoredResolve).toHaveBeenCalledWith({
      action: "accept",
      content: { answers: {} },
    });
  });

  it("restores a persisted snooze without recreating a deadline", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-13T00:04:00.000Z"));
    const registry = new V4InteractionRegistry();
    const resolve = vi.fn();
    const updates = vi.fn();
    registry.register("ask-snoozed-restore", resolve, {
      kind: "askUserQuestion",
      sessionId: "s1",
      initialAutoResolution: {
        state: "snoozed",
        startedAt: Date.parse("2026-07-13T00:00:00.000Z"),
        snoozedAt: Date.parse("2026-07-13T00:00:30.000Z"),
      },
      onAutoResolutionUpdated: updates,
    });

    expect(updates).toHaveBeenCalledWith(expect.objectContaining({ state: "snoozed" }));
    await vi.advanceTimersByTimeAsync(600_000);
    expect(resolve).not.toHaveBeenCalled();
  });

  it("gives each queued AskUserQuestion a full window only after it reaches the head", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-13T00:00:00.000Z"));
    const registry = new V4InteractionRegistry();
    const firstResolve = vi.fn();
    const secondResolve = vi.fn();
    const secondUpdates = vi.fn();
    registry.register("ask-first", firstResolve, {
      kind: "askUserQuestion",
      sessionId: "s1",
    });
    registry.register("ask-second", secondResolve, {
      kind: "askUserQuestion",
      sessionId: "s1",
      onAutoResolutionUpdated: secondUpdates,
    });

    await vi.advanceTimersByTimeAsync(299_000);
    expect(secondUpdates).not.toHaveBeenCalled();
    registry.resolve("ask-first", {
      action: "accept",
      content: { answers: { q: "a" } },
    });
    expect(secondUpdates).toHaveBeenCalledWith(
      expect.objectContaining({
        state: "hiddenGrace",
        startedAt: Date.parse("2026-07-13T00:04:59.000Z"),
        deadlineAt: Date.parse("2026-07-13T00:09:59.000Z"),
      }),
    );

    await vi.advanceTimersByTimeAsync(299_999);
    expect(secondResolve).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(secondResolve).toHaveBeenCalledWith({
      action: "accept",
      content: { answers: {} },
    });
  });

  it("clears auto-resolution timers when the owning turn unregisters", async () => {
    vi.useFakeTimers();
    const registry = new V4InteractionRegistry();
    const resolve = vi.fn();
    const unregister = registry.register("ask-stopped", resolve, {
      kind: "askUserQuestion",
      sessionId: "s1",
    });

    unregister();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(resolve).not.toHaveBeenCalled();
    expect(registry.has("ask-stopped")).toBe(false);
  });

  it("keeps newly registered AskUserQuestion pending while auto-resolution is disabled", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-13T00:00:00.000Z"));
    const registry = new V4InteractionRegistry();
    const askResolve = vi.fn();
    const askUpdates = vi.fn();
    const permissionResolve = vi.fn();

    await expect(registry.setAskUserQuestionAutoResolutionEnabled(false)).resolves.toBe(0);
    registry.register("ask-disabled", askResolve, {
      kind: "askUserQuestion",
      sessionId: "s1",
      onAutoResolutionUpdated: askUpdates,
    });
    registry.register("permission", permissionResolve, {
      kind: "other",
      sessionId: "s2",
    });

    await vi.advanceTimersByTimeAsync(600_000);
    expect(askResolve).not.toHaveBeenCalled();
    expect(askUpdates).not.toHaveBeenCalled();
    expect(registry.has("ask-disabled")).toBe(true);
    expect(registry.resolve("permission", { optionId: "allowOnce" })).toBe(true);
    expect(permissionResolve).toHaveBeenCalledWith({ optionId: "allowOnce" });
  });

  it("supports an injected runtime clock window for desktop GUI candidates", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-13T00:00:00.000Z"));
    const registry = new V4InteractionRegistry({
      hiddenGraceMs: 10,
      autoResolutionMs: 50,
    });
    const resolve = vi.fn();
    registry.register("ask-fast-clock", resolve, {
      kind: "askUserQuestion",
      sessionId: "s1",
    });

    await vi.advanceTimersByTimeAsync(49);
    expect(resolve).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(resolve).toHaveBeenCalledOnce();
  });

  it("does not let a stale session startup preference override an explicit setting command", async () => {
    vi.useFakeTimers();
    const registry = new V4InteractionRegistry();
    await registry.setAskUserQuestionAutoResolutionEnabled(false);
    await registry.initializeAskUserQuestionAutoResolutionEnabled(true);
    const resolve = vi.fn();
    registry.register("ask-after-stale-startup", resolve, {
      kind: "askUserQuestion",
      sessionId: "s1",
    });

    await vi.advanceTimersByTimeAsync(600_000);
    expect(resolve).not.toHaveBeenCalled();
  });

  it("disabling snoozes the active AskUserQuestion and permanently disqualifies queued ones", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-13T00:00:00.000Z"));
    const registry = new V4InteractionRegistry();
    const firstResolve = vi.fn();
    const firstUpdates = vi.fn().mockResolvedValue(undefined);
    const secondResolve = vi.fn();
    const secondUpdates = vi.fn().mockResolvedValue(undefined);
    const otherSessionResolve = vi.fn();
    const otherSessionUpdates = vi.fn().mockResolvedValue(undefined);

    registry.register("ask-first", firstResolve, {
      kind: "askUserQuestion",
      sessionId: "s1",
      onAutoResolutionUpdated: firstUpdates,
    });
    registry.register("ask-second", secondResolve, {
      kind: "askUserQuestion",
      sessionId: "s1",
      onAutoResolutionUpdated: secondUpdates,
    });
    registry.register("ask-other-session", otherSessionResolve, {
      kind: "askUserQuestion",
      sessionId: "s3",
      onAutoResolutionUpdated: otherSessionUpdates,
    });
    await vi.advanceTimersByTimeAsync(59_000);

    await expect(registry.setAskUserQuestionAutoResolutionEnabled(false)).resolves.toBe(2);
    expect(firstUpdates).toHaveBeenLastCalledWith({
      state: "snoozed",
      startedAt: Date.parse("2026-07-13T00:00:00.000Z"),
      snoozedAt: Date.parse("2026-07-13T00:00:59.000Z"),
    });
    expect(otherSessionUpdates).toHaveBeenLastCalledWith(
      expect.objectContaining({
        state: "snoozed",
        snoozedAt: Date.parse("2026-07-13T00:00:59.000Z"),
      }),
    );

    await expect(registry.setAskUserQuestionAutoResolutionEnabled(false)).resolves.toBe(0);
    await expect(registry.setAskUserQuestionAutoResolutionEnabled(true)).resolves.toBe(0);
    registry.resolve("ask-first", {
      action: "accept",
      content: { answers: { first: "answered" } },
    });
    await vi.advanceTimersByTimeAsync(600_000);
    expect(secondUpdates).not.toHaveBeenCalled();
    expect(secondResolve).not.toHaveBeenCalled();
    expect(otherSessionResolve).not.toHaveBeenCalled();

    const newResolve = vi.fn();
    registry.register("ask-new", newResolve, {
      kind: "askUserQuestion",
      sessionId: "s2",
    });
    await vi.advanceTimersByTimeAsync(300_000);
    expect(newResolve).toHaveBeenCalledWith({
      action: "accept",
      content: { answers: {} },
    });
  });

  it("disabling at the last second wins before the deadline callback and awaits persistence", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-13T00:00:00.000Z"));
    const registry = new V4InteractionRegistry();
    const resolve = vi.fn();
    let releasePersistence: (() => void) | undefined;
    const persisted = new Promise<void>((resolvePersistence) => {
      releasePersistence = resolvePersistence;
    });
    const updates = vi.fn(() => persisted);

    registry.register("ask-last-second", resolve, {
      kind: "askUserQuestion",
      sessionId: "s1",
      onAutoResolutionUpdated: updates,
    });
    await vi.advanceTimersByTimeAsync(299_999);

    let acknowledged = false;
    const disabling = registry.setAskUserQuestionAutoResolutionEnabled(false).then((count) => {
      acknowledged = true;
      return count;
    });
    await Promise.resolve();
    expect(acknowledged).toBe(false);

    releasePersistence?.();
    await expect(disabling).resolves.toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(resolve).not.toHaveBeenCalled();
    expect(registry.has("ask-last-second")).toBe(true);
  });
});

describe("v4 native Workspace Hook review commands", () => {
  const target = {
    sessionId: "s1",
    workspaceIdentity: "workspace:1",
    bundleDigest: "a".repeat(64),
    reviewFlowId: "flow-1",
    generation: 1,
    interactionId: "interaction-1",
  };

  function record(app: Record<string, unknown>): V4SessionRecordView {
    return {
      app: { sessionId: "s1", ...app },
      traceContext: {} as never,
      workspace: { workspacePath: "/w" },
      persistence: "immediate",
    } as unknown as V4SessionRecordView;
  }

  it("The three commands only call the restricted Workspace Hook API of record.app", async () => {
    const respondWorkspaceHookReview = vi
      .fn()
      .mockResolvedValue({ accepted: true, reviewItemIds: ["item-1"] });
    const toggleWorkspaceHookReviewItem = vi
      .fn()
      .mockResolvedValue({ accepted: true, reviewItemIds: ["item-1"] });
    const revokeWorkspaceHookTrust = vi
      .fn()
      .mockResolvedValue({ accepted: true, reviewItemIds: ["item-1"] });
    const value = record({
      respondWorkspaceHookReview,
      toggleWorkspaceHookReviewItem,
      revokeWorkspaceHookTrust,
    });
    const executor = new V4CommandExecutor(makeHost({ getRecord: () => value }));

    await executor.execute(
      envelope("respondWorkspaceHookReview", {
        ...target,
        decision: { action: "trust_selected", reviewItemIds: ["item-1"] },
      }),
    );
    await executor.execute(
      envelope("toggleWorkspaceHookReviewItem", {
        ...target,
        reviewItemId: "item-1",
        enabled: false,
      }),
    );
    await executor.execute(
      envelope("revokeWorkspaceHookTrust", {
        ...target,
        reviewItemIds: ["item-1"],
      }),
    );
    await executor.execute(
      envelope("revokeWorkspaceHookTrust", {
        sessionId: "s1",
        workspaceIdentity: "workspace:1",
        bundleDigest: "a".repeat(64),
        hookDeclarationDigests: ["b".repeat(64)],
      }),
    );

    expect(respondWorkspaceHookReview).toHaveBeenCalledWith({
      ...target,
      decision: { action: "trust_selected", reviewItemIds: ["item-1"] },
    });
    expect(toggleWorkspaceHookReviewItem).toHaveBeenCalledWith({
      ...target,
      reviewItemId: "item-1",
      enabled: false,
    });
    expect(revokeWorkspaceHookTrust).toHaveBeenCalledWith({
      ...target,
      reviewItemIds: ["item-1"],
    });
    expect(revokeWorkspaceHookTrust).toHaveBeenCalledWith({
      sessionId: "s1",
      workspaceIdentity: "workspace:1",
      bundleDigest: "a".repeat(64),
      hookDeclarationDigests: ["b".repeat(64)],
    });
  });

  it("Both payload/envelope session mismatch and Runtime rejection remain stable reasonCode", async () => {
    const value = record({
      respondWorkspaceHookReview: vi.fn().mockResolvedValue({
        accepted: false,
        reasonCode: "workspace_hooks_review_superseded",
      }),
    });
    const executor = new V4CommandExecutor(makeHost({ getRecord: () => value }));

    await expect(
      executor.execute(
        envelope("respondWorkspaceHookReview", {
          ...target,
          sessionId: "other",
          decision: { action: "trust_selected", reviewItemIds: ["item-1"] },
        }),
      ),
    ).rejects.toMatchObject({
      reasonCode: "workspace_hooks_snapshot_mismatch",
    });
    await expect(
      executor.execute(
        envelope("respondWorkspaceHookReview", {
          ...target,
          decision: { action: "trust_selected", reviewItemIds: ["item-1"] },
        }),
      ),
    ).rejects.toMatchObject({
      reasonCode: "workspace_hooks_review_superseded",
    });
  });

  it("requestWorkspaceHookReview calls record.app.requestWorkspaceHookReview", async () => {
    const requestWorkspaceHookReview = vi
      .fn()
      .mockResolvedValue({ accepted: true, reviewItemIds: [] });
    const value = record({ requestWorkspaceHookReview });
    const executor = new V4CommandExecutor(makeHost({ getRecord: () => value }));

    await executor.execute(
      envelope("requestWorkspaceHookReview", {
        sessionId: "s1",
        workspaceIdentity: "workspace:1",
        bundleDigest: "a".repeat(64),
      }),
    );

    expect(requestWorkspaceHookReview).toHaveBeenCalledWith({
      workspaceIdentity: "workspace:1",
      bundleDigest: "a".repeat(64),
    });
  });

  it("requestWorkspaceHookReview rejection remains stable reasonCode", async () => {
    const value = record({
      requestWorkspaceHookReview: vi.fn().mockResolvedValue({
        accepted: false,
        reasonCode: "workspace_hooks_snapshot_mismatch",
      }),
    });
    const executor = new V4CommandExecutor(makeHost({ getRecord: () => value }));

    await expect(
      executor.execute(
        envelope("requestWorkspaceHookReview", {
          sessionId: "s1",
          workspaceIdentity: "workspace:1",
          bundleDigest: "a".repeat(64),
        }),
      ),
    ).rejects.toMatchObject({
      reasonCode: "workspace_hooks_snapshot_mismatch",
    });
  });

  it("requestWorkspaceHookReview rejected when payload/envelope session is inconsistent", async () => {
    const requestWorkspaceHookReview = vi
      .fn()
      .mockResolvedValue({ accepted: true, reviewItemIds: [] });
    const value = record({ requestWorkspaceHookReview });
    const executor = new V4CommandExecutor(makeHost({ getRecord: () => value }));

    await expect(
      executor.execute(
        envelope("requestWorkspaceHookReview", {
          sessionId: "other",
          workspaceIdentity: "workspace:1",
          bundleDigest: "a".repeat(64),
        }),
      ),
    ).rejects.toMatchObject({
      reasonCode: "workspace_hooks_snapshot_mismatch",
    });
    expect(requestWorkspaceHookReview).not.toHaveBeenCalled();
  });
});

describe("v4 native stopSubagent", () => {
  function record(app: Record<string, unknown>): V4SessionRecordView {
    return {
      app,
      workspace: { workspacePath: "/w" },
      persistence: "immediate",
    } as unknown as V4SessionRecordView;
  }

  it("uses the parent session runtime and rejects a stale execution token", async () => {
    const stopBackgroundTask = vi
      .fn()
      .mockResolvedValue({ ok: false, reason: "background_task_not_running", taskId: "agent-1" });
    const parent = record({ sessionId: "s1", runtime: { stopBackgroundTask } });
    const other = record({ sessionId: "s2", runtime: { stopBackgroundTask: vi.fn() } });
    const host = makeHost({
      getRecord: (id) => (id === "s1" ? parent : id === "s2" ? other : undefined),
    });
    const execute = new V4CommandExecutor(host).execute(
      envelope("stopSubagent", { taskId: "agent-1", executionId: "old-execution" }),
    );
    await expect(execute).rejects.toMatchObject({
      reasonCode: expect.stringContaining("not_running"),
    });
    expect(stopBackgroundTask).toHaveBeenCalledWith(
      "agent-1",
      expect.objectContaining({ expectedExecutionId: "old-execution", strict: true }),
    );
  });
});

describe("v4 native cancelBackgroundWork", () => {
  function makeRecord(app: Record<string, unknown>): V4SessionRecordView {
    return {
      app,
      workspace: { workspacePath: "/w" },
      persistence: "immediate",
    } as unknown as V4SessionRecordView;
  }

  it("Positive path: workId ≡ taskId passed directly to core (this binding is guaranteed when called by app)", async () => {
    const cancelBackgroundTask = vi.fn().mockResolvedValue(undefined);
    const record = makeRecord({ sessionId: "s1", cancelBackgroundTask });
    const host = makeHost({
      getRecord: (id) => (id === "s1" ? record : undefined),
    });

    await new V4CommandExecutor(host).execute(
      envelope("cancelBackgroundWork", { workId: "task-9" }),
    );
    expect(cancelBackgroundTask).toHaveBeenCalledWith("task-9");
  });

  it("Capability not supported: runtime none cancelBackgroundTask → structured reasonCode error", async () => {
    const record = makeRecord({ sessionId: "s1" });
    const host = makeHost({
      getRecord: (id) => (id === "s1" ? record : undefined),
    });

    const run = new V4CommandExecutor(host).execute(
      envelope("cancelBackgroundWork", { workId: "task-9" }),
    );
    await expect(run).rejects.toThrow(V4CapabilityUnsupportedError);
    await expect(run).rejects.toMatchObject({
      reasonCode: "fault.command.capabilityUnsupported",
    });
  });

  // Reason for repair (2026-09-15): When core returns "Nothing was canceled", the old handler is still accepted, and the UI does not respond when clicked.
  it.each([
    ["background_task_not_found", "not_found"],
    ["background_task_not_running", "not_running"],
    ["background_task_cancel_not_supported", "cancel_not_supported"],
  ])(
    "core returns reason %s → fault.command.backgroundWorkCancelRejected.%s",
    async (reason, suffix) => {
      const cancelBackgroundTask = vi
        .fn()
        .mockResolvedValue({ cancelled: false, reason, status: "lost", taskId: "dwfrun-stale" });
      const record = makeRecord({ sessionId: "s1", cancelBackgroundTask });
      const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

      const run = new V4CommandExecutor(host).execute(
        envelope("cancelBackgroundWork", { workId: "dwfrun-stale" }),
      );
      await expect(run).rejects.toMatchObject({
        reasonCode: `fault.command.backgroundWorkCancelRejected.${suffix}`,
      });
    },
  );

  it("Really canceled (no reason) → accepted", async () => {
    const cancelBackgroundTask = vi
      .fn()
      .mockResolvedValue({ cancelled: true, status: "cancelled", taskId: "task-9" });
    const record = makeRecord({ sessionId: "s1", cancelBackgroundTask });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

    await expect(
      new V4CommandExecutor(host).execute(envelope("cancelBackgroundWork", { workId: "task-9" })),
    ).resolves.toBeUndefined();
  });

  // Cancel only one path (spec's Invariants): send this command to both the details page button and the backgroundWorks panel.
  // There is no second cancel RPC. Here we use the **real** AgentRuntime to go through the entire chain, proving that workId is all the way through
  // DynamicWorkflowRunPort.cancel without any identity mapping table (workId ≡ taskId ≡ runId).
  it("dwf run: workId all the way to DynamicWorkflowRunPort.cancel", async () => {
    const { AgentRuntime, InMemoryRuntimeTaskRegistry } = await import("@pixcode/core");
    const { createSessionId } = await import("@pixcode/contracts");
    const { createInMemorySessionEventStore } = await import("@pixcode/adapters/storage");

    const cancelled: string[] = [];
    const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
    runtimeTaskRegistry.register({
      agentId: "dwfrun-v4",
      agentType: "local_dynamic_workflow",
      description: "workflow run",
      isBackgrounded: true,
      startedAt: new Date(0),
      status: "running",
      taskId: "dwfrun-v4",
      taskType: "local_dynamic_workflow",
      type: "local_dynamic_workflow",
    } as never);

    const runtime = new AgentRuntime(createSessionId("v4-dwf-cancel"), { mode: "build" }, {
      dynamicWorkflowRunPort: {
        async submit() {
          throw new Error("submit should not be called");
        },
        async getTask(taskId: string) {
          return {
            taskId,
            runId: taskId,
            startedAt: new Date(0),
            status: cancelled.includes(taskId) ? "cancelled" : "running",
          };
        },
        async waitForTask(taskId: string) {
          return { taskId, runId: taskId, startedAt: new Date(0), status: "cancelled" };
        },
        async cancel(runId: string) {
          cancelled.push(runId);
          return true;
        },
        async listEvents() {
          return [];
        },
      },
      eventStore: createInMemorySessionEventStore(),
      runtimeTaskRegistry,
    } as never);

    const record = makeRecord({
      sessionId: "s1",
      cancelBackgroundTask: (taskId: string) => runtime.cancelBackgroundTask(taskId),
    });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

    await new V4CommandExecutor(host).execute(
      envelope("cancelBackgroundWork", { workId: "dwfrun-v4" }),
    );

    expect(cancelled).toEqual(["dwfrun-v4"]);
  });
});

// ── broker racing wiring (interaction-broker × V4InteractionRegistry)──────────────

/** requestClient fake implementation: hang until signal abort (emulates dangling reverse RPC), or acknowledgment by script. */
function makeBrokerContext(options?: {
  respond?: (method: string) => Promise<unknown>;
  sessionEntries?: () => Promise<unknown[]>;
}) {
  const registry = new V4InteractionRegistry();
  const requestClient = vi.fn(
    (method: string, _params: unknown, _schema: unknown, reqOptions?: { signal?: AbortSignal }) => {
      if (options?.respond) {
        return options.respond(method);
      }
      return new Promise((_resolve, reject) => {
        reqOptions?.signal?.addEventListener("abort", () =>
          reject(new Error("client request aborted")),
        );
      });
    },
  );
  const context = {
    deps: {
      sessionStore: options?.sessionEntries
        ? { sessionEntries: options.sessionEntries }
        : undefined,
    },
    requestClient,
    v4Interactions: registry,
  } as unknown as PixCodeProtocolAgentServerContext;
  return {
    broker: createProtocolInteractionBroker(context),
    registry,
    requestClient,
  };
}

function permissionRequest(overrides: Record<string, unknown> = {}) {
  return {
    requestId: "perm_race",
    sessionId: "s1",
    traceId: "t1",
    toolCallId: "tc1",
    toolName: "Bash",
    input: { command: "ls" },
    mode: "default",
    ruleId: "r1",
    reason: "approval needed",
    riskLevel: "medium",
    requestedAt: new Date(),
    ...overrides,
    // Structural alignment @pixcode/contracts PermissionBrokerRequest (with relaxed assertions for brand type fields).
  } as never;
}

describe("broker × v4 racing", () => {
  it("v4 allowOnce comes first: cancel dangling RPC, mapped to allow", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(permissionRequest());
    // Wait for the broker to complete registration (requestClient has been called and is already registered).
    await new Promise((r) => setTimeout(r, 0));

    expect(registry.has("perm_race")).toBe(true);
    registry.resolve("perm_race", { optionId: "allowOnce" });

    const result = await pending;
    expect(result.decision).toBe("allow");
    // finally logged out: the registry is clean.
    expect(registry.has("perm_race")).toBe(false);
  });

  it("v4 allowAlways comes first: carries permissionUpdates (persistence rules are not lost)", async () => {
    const { broker, registry } = makeBrokerContext();
    const suggestedPermissionUpdates = [
      {
        behavior: "allow",
        rules: [{ ruleContent: "pnpm run lint:*", toolName: "Bash" }],
        type: "addRules",
      },
    ];
    const pending = broker.requestPermission(permissionRequest({ suggestedPermissionUpdates }));
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("perm_race", {
      optionId: "allowAlways",
      freeText: "this text must not change the project-level allow",
    });
    const result = await pending;
    expect(result.decision).toBe("allow");
    expect(result.permissionUpdates).toEqual(suggestedPermissionUpdates);
  });

  it("v4 deny/unknown optionId comes first: drop deny (permission semantics would rather deny than release)", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(permissionRequest());
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("perm_race", { optionId: "mystery" });
    await expect(pending).resolves.toMatchObject({
      decision: "deny",
      reason: PERMISSION_DENIED_BY_USER_CONTENT,
    });
  });

  it("v4 deny/unknown optionId carries feedback: still drop deny and retain feedback", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(permissionRequest());
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("perm_race", { optionId: "mystery", freeText: "please explain the read-only alternative first" });
    await expect(pending).resolves.toMatchObject({
      decision: "deny",
      preserveReasonFormatting: true,
      reason:
        "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed. To tell you how to proceed, the user said:\nplease explain the read-only alternative first",
    });
  });

  it("v4 lacks optionId carrying feedback: still fail-closed is deny", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(permissionRequest());
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("perm_race", { freeText: "please explain the read-only alternative first" });
    await expect(pending).resolves.toMatchObject({
      decision: "deny",
      reason:
        "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed. To tell you how to proceed, the user said:\nplease explain the read-only alternative first",
    });
  });

  it("v4 deny carries feedback: feedback goes into the same deny tool_result copywriting", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(permissionRequest());
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("perm_race", {
      optionId: "deny",
      freeText: "please explain the read-only alternative first",
    });

    await expect(pending).resolves.toMatchObject({
      decision: "deny",
      preserveReasonFormatting: true,
      reason:
        "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed. To tell you how to proceed, the user said:\nplease explain the read-only alternative first",
    });
  });

  it("v4 deny blank feedback: fall back to stable rejection copywriting", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(permissionRequest());
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("perm_race", { optionId: "deny", freeText: "  \n\t" });

    await expect(pending).resolves.toMatchObject({
      decision: "deny",
      reason:
        "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.",
    });
  });

  it("v4 allow carries feedback: keep allow response, do not mistake feedback for deny", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(permissionRequest());
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("perm_race", {
      optionId: "allowOnce",
      freeText: "this text must not change allow",
    });

    await expect(pending).resolves.toMatchObject({
      decision: "allow",
      reason: "Approved once",
    });
  });

  it("legacy RPC comes first: v4 registrations are finally deregistered (late v4 responses are miss-idempotent)", async () => {
    const { broker, registry } = makeBrokerContext({
      respond: async () => ({ decision: "allow" }),
    });
    const result = await broker.requestPermission(permissionRequest());
    expect(result.decision).toBe("allow");
    expect(registry.has("perm_race")).toBe(false);
    expect(registry.resolve("perm_race", { optionId: "deny" })).toBe(false);
  });

  it("legacy RPC Deny uses stable rejection text when reason is missing", async () => {
    const { broker } = makeBrokerContext({
      respond: async () => ({ decision: "deny" }),
    });

    await expect(broker.requestPermission(permissionRequest())).resolves.toMatchObject({
      decision: "deny",
      reason:
        "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.",
    });
  });

  it("Outer signal cancellation: thrown as is (not mistakenly swallowed as v4 response)", async () => {
    const { broker } = makeBrokerContext();
    const outer = new AbortController();
    const pending = broker.requestPermission(permissionRequest(), {
      signal: outer.signal,
    });
    await new Promise((r) => setTimeout(r, 0));
    outer.abort();
    await expect(pending).rejects.toThrow("client request aborted");
  });

  it("AskUserQuestion: v4 freeText first come → accept single question answer slot", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({
        requestId: "ask_race",
        toolName: "AskUserQuestion",
        input: {
          questions: [
            {
              header: "Flavor",
              question: "Which kind?",
              multiSelect: false,
              options: [
                { label: "A", description: "a" },
                { label: "B", description: "b" },
              ],
            },
          ],
        },
      }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("ask_race", { freeText: "Flavor B" });
    const result = await pending;
    // accept + content.answer → decision=modify, the answer is merged into modifiedInput.answers.
    expect(result.decision).toBe("modify");
    expect(result.modifiedInput).toMatchObject({
      answers: { "Which kind?": "Flavor B" },
    });
  });

  it("AskUserQuestion: Automatically submit empty answers and continue after five minutes of no operation", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-13T00:00:00.000Z"));
    try {
      const { broker } = makeBrokerContext();
      const pending = broker.requestPermission(
        permissionRequest({
          requestId: "ask_timeout",
          toolName: "AskUserQuestion",
          input: {
            questions: [
              {
                header: "Flavor",
                question: "Which kind?",
                multiSelect: false,
                options: [
                  { label: "A", description: "a" },
                  { label: "B", description: "b" },
                ],
              },
            ],
          },
        }),
      );
      await vi.advanceTimersByTimeAsync(300_000);

      await expect(pending).resolves.toMatchObject({
        decision: "modify",
        modifiedInput: { answers: {} },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("AskUserQuestion: Process recovery follows the persistent absolute deadline and does not regain five minutes", async () => {
    vi.useFakeTimers();
    const startedAt = Date.parse("2026-07-13T00:00:00.000Z");
    vi.setSystemTime(new Date(startedAt + 180_000));
    try {
      const { broker, registry } = makeBrokerContext({
        sessionEntries: async () => [
          {
            id: "user-input-auto-resolution:ask-restored",
            sessionID: "s1",
            type: "runtime/user_input_auto_resolution",
            time: { created: startedAt, updated: startedAt + 60_000 },
            data: {
              interactionId: "ask-restored",
              toolCallId: "tc1",
              autoResolution: {
                state: "visibleCountdown",
                startedAt,
                visibleAt: startedAt + 60_000,
                deadlineAt: startedAt + 300_000,
              },
            },
          },
        ],
      });
      const pending = broker.requestPermission(
        permissionRequest({
          requestId: "ask-restored",
          toolName: "AskUserQuestion",
          input: {
            questions: [
              {
                header: "Flavor",
                question: "Which kind?",
                multiSelect: false,
                options: [
                  { label: "A", description: "a" },
                  { label: "B", description: "b" },
                ],
              },
            ],
          },
        }),
      );
      for (let attempt = 0; attempt < 20 && !registry.has("ask-restored"); attempt += 1) {
        await Promise.resolve();
      }
      expect(registry.has("ask-restored")).toBe(true);
      await vi.advanceTimersByTimeAsync(119_999);
      expect(registry.has("ask-restored")).toBe(true);

      await vi.advanceTimersByTimeAsync(1);
      await expect(pending).resolves.toMatchObject({
        decision: "modify",
        modifiedInput: { answers: {} },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("AskUserQuestion: v4 action/content comes first → Lossless direct transmission of answers to multiple questions (M5 ③-2 additive)", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({
        requestId: "ask_multi",
        toolName: "AskUserQuestion",
        input: {
          questions: [
            {
              header: "Flavor",
              question: "Which kind?",
              multiSelect: false,
              options: [
                { label: "A", description: "a" },
                { label: "B", description: "b" },
              ],
            },
            {
              header: "Quantity",
              question: "How many?",
              multiSelect: false,
              options: [
                { label: "1", description: "one" },
                { label: "2", description: "two" },
              ],
            },
          ],
        },
      }),
    );
    await new Promise((r) => setTimeout(r, 0));

    // host adapter respondElicitation convergence path: action=accept + content.answers Direct transmission of multiple questions.
    registry.resolve("ask_multi", {
      action: "accept",
      content: { answers: { "Which kind?": "B", "How many?": "2" } },
    });
    const result = await pending;
    expect(result.decision).toBe("modify");
    expect(result.modifiedInput).toMatchObject({
      answers: { "Which kind?": "B", "How many?": "2" },
    });
  });

  it("AskUserQuestion: Discard blank answers submitted by old clients", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({
        requestId: "ask_partial_blank",
        toolName: "AskUserQuestion",
        input: {
          questions: [
            {
              header: "Flavor",
              question: "Which kind?",
              multiSelect: false,
              options: [
                { label: "A", description: "a" },
                { label: "B", description: "b" },
              ],
            },
            {
              header: "Quantity",
              question: "How many?",
              multiSelect: false,
              options: [
                { label: "1", description: "one" },
                { label: "2", description: "two" },
              ],
            },
          ],
        },
      }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("ask_partial_blank", {
      action: "accept",
      content: { answers: { "Which kind?": " B ", "How many?": "   " } },
    });
    await expect(pending).resolves.toMatchObject({
      decision: "modify",
      modifiedInput: { answers: { "Which kind?": "B" } },
    });
  });

  it("AskUserQuestion: v4 action=decline first → reject (no longer fall back optionId path)", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({
        requestId: "ask_decline",
        toolName: "AskUserQuestion",
        input: {
          questions: [
            {
              header: "Flavor",
              question: "Which kind?",
              multiSelect: false,
              options: [{ label: "A", description: "a" }],
            },
          ],
        },
      }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("ask_decline", { action: "decline" });
    await expect(pending).resolves.toMatchObject({ decision: "deny" });
  });

  it("ExitPlanMode: v4 action=accept + content.answer=approve → approve (allow)", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({ requestId: "plan_action", toolName: "ExitPlanMode" }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("plan_action", {
      action: "accept",
      content: { answer: "approve" },
    });
    await expect(pending).resolves.toMatchObject({ decision: "allow" });
  });

  it("ExitPlanMode: v4 action=accept + content feedback → plan feedback (deny + plan_approval_feedback)", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({
        requestId: "plan_action_fb",
        toolName: "ExitPlanMode",
      }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("plan_action_fb", {
      action: "accept",
      content: { answer: "add tests before implementing" },
    });
    await expect(pending).resolves.toMatchObject({
      decision: "deny",
      reason: "add tests before implementing",
      reasonSource: "plan_approval_feedback",
    });
  });

  it("ExitPlanMode: v4 allowOnce first come → approve (allow)", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({ requestId: "plan_race", toolName: "ExitPlanMode" }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("plan_race", { optionId: "allowOnce" });
    await expect(pending).resolves.toMatchObject({ decision: "allow" });
  });

  it("ExitPlanMode: v4 freeText comes first → plan feedback (deny + plan_approval_feedback)", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({ requestId: "plan_fb", toolName: "ExitPlanMode" }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("plan_fb", { freeText: "add tests before implementing" });
    await expect(pending).resolves.toMatchObject({
      decision: "deny",
      reason: "add tests before implementing",
      reasonSource: "plan_approval_feedback",
    });
  });

  // ── Confirmation-free session (docs/dynamic-workflow/launch.md "Always allow in this session")──
  // Session semantics are synthesized on the response side: option response on wire cannot bring permissionUpdates (strict schema),
  // The broker accurately hits allow_session and hands sessionPermissionUpdates to core (pure memory, no project rules).

  it("CreateWorkflow: v4 allowSession → allow + sessionPermissionUpdates, no project-level permissionUpdates", async () => {
    const { broker, registry, requestClient } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({
        requestId: "wf_session",
        toolName: "CreateWorkflow",
        input: { script: "return 1;" },
        optionsPolicy: "session-always-allow",
      }),
    );
    await new Promise((r) => setTimeout(r, 0));

    // The option list of v3 reverse RPC does not deliver session options: the old desktop returns the original response text and does not recognize the session semantics.
    const v3Params = requestClient.mock.calls[0]?.[1] as { options: { kind: string }[] };
    expect(v3Params.options.map((option) => option.kind)).toEqual(["allow_once", "deny"]);

    registry.resolve("wf_session", { optionId: "allowSession" });
    const result = await pending;
    expect(result).toMatchObject({
      decision: "allow",
      sessionPermissionUpdates: [
        { behavior: "allow", rules: [{ toolName: "CreateWorkflow" }], type: "addRules" },
      ],
    });
    expect(result).not.toHaveProperty("permissionUpdates");
  });

  it("Non-session policy tool forgery allowSession → unknown optionId press deny to hide the truth", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({ requestId: "wf_session_spoof", toolName: "Bash" }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("wf_session_spoof", { optionId: "allowSession" });
    const result = await pending;
    expect(result.decision).toBe("deny");
    expect(result).not.toHaveProperty("sessionPermissionUpdates");
  });

  // ── workflow Refine（docs/dynamic-workflow/launch.md「Refine」）──
  // The Refine option is only projected and synthesized in v4, and the broker presses toolName+optionId+freeText before exact matching.

  it("CreateWorkflow：v4 workflowRefine + freeText → deny + workflow_refine_feedback", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({
        requestId: "wf_refine",
        toolName: "CreateWorkflow",
        input: { script: "return 1;" },
      }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("wf_refine", { optionId: "workflowRefine", freeText: " run only three finders " });
    await expect(pending).resolves.toMatchObject({
      decision: "deny",
      // Protocol boundary trim peripheral blank, normalized to AskUserQuestion response.
      reason: "run only three finders",
      reasonSource: "workflow_refine_feedback",
    });
  });

  it("CreateWorkflow：workflowRefine no freeText → normal deny cover, no reasonSource", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({
        requestId: "wf_refine_blank",
        toolName: "CreateWorkflow",
        input: { script: "return 1;" },
      }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("wf_refine_blank", { optionId: "workflowRefine", freeText: "   " });
    const result = await pending;
    expect(result.decision).toBe("deny");
    expect(result.reasonSource).toBeUndefined();
  });

  it("Non-CreateWorkflow tool forges workflowRefine → ordinary deny, no reasonSource", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({ requestId: "wf_refine_spoof", toolName: "Bash" }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("wf_refine_spoof", { optionId: "workflowRefine", freeText: "forged feedback" });
    const result = await pending;
    expect(result.decision).toBe("deny");
    expect(result.reasonSource).toBeUndefined();
  });

  it("CreateWorkflow: allowOnce semantics are not affected by the Refine special case", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({
        requestId: "wf_allow",
        toolName: "CreateWorkflow",
        input: { script: "return 1;" },
      }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("wf_allow", { optionId: "allowOnce" });
    await expect(pending).resolves.toMatchObject({ decision: "allow" });
  });

  it("SaveWorkflow fake workflowRefine → normal deny, no reasonSource", async () => {
    // There is no "change and save again" action on the save window, and the projection side does not give it this option; even if someone forges it,
    // The channel for feedback upgrades is only open to CreateWorkflow.
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({
        requestId: "wf_refine_save",
        toolName: "SaveWorkflow",
        input: {
          name: "release-check",
          description: "run a pre-release check on this repository",
          script: "return 1;",
          path: "/repo/.pixcode/workflows/release-check.dwf.ts",
          overwrite: true,
          scope: "project",
        },
      }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("wf_refine_save", { optionId: "workflowRefine", freeText: "change it to not overwrite" });
    const result = await pending;
    expect(result.decision).toBe("deny");
    expect(result.reasonSource).toBeUndefined();
  });

  // ── Confirm the adjusted settings in the window (docs/dynamic-workflow/launch.md "Adjusting the settings in the window")──
  // Only two workflow tools' Release responses read content; Reject and Refine never make adjustments.

  it("CreateWorkflow: allowOnce + content → allow + inputAdjustments (leave only the two recognized keys)", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({
        requestId: "wf_adjust",
        toolName: "CreateWorkflow",
        input: { script: "return 1;" },
      }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("wf_adjust", {
      optionId: "allowOnce",
      content: { subagent_model: "openai/gpt-5", max_concurrency: null, extra: "dropped" },
    });
    const result = await pending;
    expect(result.decision).toBe("allow");
    expect(result.inputAdjustments).toEqual({
      subagent_model: "openai/gpt-5",
      max_concurrency: null,
    });
  });

  it("AmendWorkflow: allowSession + content → Session authorization and adjustment are established at the same time", async () => {
    const { broker, registry } = makeBrokerContext();
    const pending = broker.requestPermission(
      permissionRequest({
        requestId: "wf_adjust_session",
        toolName: "AmendWorkflow",
        input: { run_id: "dwfrun-prev", script: "return 1;" },
        optionsPolicy: "session-always-allow",
      }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("wf_adjust_session", {
      optionId: "allowSession",
      content: { max_concurrency: 3 },
    });
    await expect(pending).resolves.toMatchObject({
      decision: "allow",
      inputAdjustments: { max_concurrency: 3 },
      sessionPermissionUpdates: [
        { behavior: "allow", rules: [{ toolName: "AmendWorkflow" }], type: "addRules" },
      ],
    });
  });

  it("Refuse to use Refine with content and no adjustments will be made", async () => {
    const { broker, registry } = makeBrokerContext();
    const denied = broker.requestPermission(
      permissionRequest({ requestId: "wf_adjust_deny", toolName: "CreateWorkflow" }),
    );
    const refined = broker.requestPermission(
      permissionRequest({ requestId: "wf_adjust_refine", toolName: "CreateWorkflow" }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("wf_adjust_deny", { optionId: "deny", content: { max_concurrency: 3 } });
    registry.resolve("wf_adjust_refine", {
      optionId: "workflowRefine",
      freeText: "run fewer",
      content: { max_concurrency: 3 },
    });
    expect(await denied).not.toHaveProperty("inputAdjustments");
    expect(await refined).not.toHaveProperty("inputAdjustments");
  });

  it("The allow with content of other tools will not be adjusted; the entire content with incorrect shape will be invalid.", async () => {
    const { broker, registry } = makeBrokerContext();
    const bash = broker.requestPermission(
      permissionRequest({ requestId: "wf_adjust_bash", toolName: "Bash" }),
    );
    const malformed = broker.requestPermission(
      permissionRequest({ requestId: "wf_adjust_bad", toolName: "CreateWorkflow" }),
    );
    await new Promise((r) => setTimeout(r, 0));

    registry.resolve("wf_adjust_bash", { optionId: "allowOnce", content: { max_concurrency: 3 } });
    registry.resolve("wf_adjust_bad", { optionId: "allowOnce", content: { max_concurrency: 0 } });
    const bashResult = await bash;
    const malformedResult = await malformed;
    expect(bashResult.decision).toBe("allow");
    expect(bashResult).not.toHaveProperty("inputAdjustments");
    expect(malformedResult.decision).toBe("allow");
    expect(malformedResult).not.toHaveProperty("inputAdjustments");
  });
});

// ── dwf event log query（docs/dynamic-workflow/presentation.md「The run pane」）──
// The shape is deliberately of the same family as rows/range and plans (read-only, stateless, timeout retransmission safe), but not v4 command:
// The ACK result of command is the closed "change result" judgment combination of commandResultSchema.
// The one-page read-only event does not belong to that vocabulary, and the baseRevision/idempotent mechanism will be memorized in vain.
describe("v4 conversation workflowRunEvents query", () => {
  function makeGateway(
    listDynamicWorkflowRunEvents?: (
      sessionId: string,
      input: { runId: string; afterSequence?: number; limit?: number; maxBytes?: number },
    ) => Promise<DynamicWorkflowRunEventsResult>,
  ) {
    return new ConversationV4Gateway({
      sessionExists: (sessionId) => sessionId === "s1",
      emitWireFrame: () => {},
      executeCommand: async () => undefined,
      ...(listDynamicWorkflowRunEvents ? { listDynamicWorkflowRunEvents } : {}),
    });
  }

  const event = (sequence: number): DynamicWorkflowRunEvent => ({
    sequence,
    type: "node-settled",
    payload: { instance: { siteId: "ask#1", ordinal: sequence }, outcome: "ok" },
  });

  it("The cursor, limit and byte upper bound are transparently transmitted to the port (paging is at the storage layer, not slicing at the RPC layer)", async () => {
    const listEvents = vi.fn(async () => ({ events: [event(5), event(6)], hasMore: false }));
    const result = await makeGateway(listEvents).workflowRunEvents({
      sessionId: "s1",
      runId: "dwfrun-1",
      afterSequence: 4,
      limit: 2,
    });

    // The upper bound of bytes is always the upper limit of the protocol: the renderer cannot be relaxed, and the hasMore of the page is determined by the storage layer.
    expect(listEvents).toHaveBeenCalledWith("s1", {
      runId: "dwfrun-1",
      afterSequence: 4,
      limit: 2,
      maxBytes: WORKFLOW_RUN_EVENTS_PAGE_LIMITS.maxBytes,
    });
    expect(result.events.map((item) => item.sequence)).toEqual([5, 6]);
    expect(result.hasMore).toBe(false);
  });

  it("If limit is not given, it will be taken according to the protocol upper limit (500 items); hasMore will be taken as it is based on the determination of the storage layer.", async () => {
    // The page may end prematurely due to bytes: the storage layer says there is still more, but there is still - even if the page is far from full limit.
    const listEvents = vi.fn(async () => ({ events: [event(1)], hasMore: true }));
    const result = await makeGateway(listEvents).workflowRunEvents({
      sessionId: "s1",
      runId: "dwfrun-1",
    });

    expect(listEvents).toHaveBeenCalledWith("s1", {
      runId: "dwfrun-1",
      limit: WORKFLOW_RUN_EVENTS_PAGE_LIMITS.maxEvents,
      maxBytes: WORKFLOW_RUN_EVENTS_PAGE_LIMITS.maxBytes,
    });
    expect(result).toEqual({ events: [event(1)], hasMore: true });
  });

  it("Requests with cursor return the host empty page as is", async () => {
    const result = await makeGateway(async () => ({
      events: [],
      hasMore: false,
    })).workflowRunEvents({
      sessionId: "s1",
      runId: "dwfrun-1",
      afterSequence: 9_999,
    });
    expect(result).toEqual({ events: [], hasMore: false });
  });

  it("Capability Absent → Structured capabilities do not support errors instead of silently empty pages", async () => {
    // "No event" and "This session does not have this capability" must be distinguished by the renderer:
    // The latter means that the dwf journal is not available (the run service is not constructed at all).
    const run = makeGateway().workflowRunEvents({ sessionId: "s1", runId: "dwfrun-1" });
    await expect(run).rejects.toThrow(V4CapabilityUnsupportedError);
    await expect(run).rejects.toMatchObject({
      reasonCode: "fault.command.capabilityUnsupported",
    });
  });

  it("Unknown parameters are rejected by strict schema", async () => {
    await expect(
      makeGateway(async () => ({ events: [], hasMore: false })).workflowRunEvents({
        sessionId: "s1",
        runId: "dwfrun-1",
        cwd: "/repo",
      }),
    ).rejects.toThrow();
  });

  it("Cold session: Pull up the host record first and then read the journal (otherwise the event log will remain empty after restarting)", async () => {
    // The same prefix as the enumeration query, see apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md
    // "Cold conversation prep for journal reading". Here is the second call point - you need to bring both, if you miss one,
    // "The details page is opened, but the log can never be read."
    const calls: string[] = [];
    let registered = false;
    const gateway = new ConversationV4Gateway({
      sessionExists: () => registered,
      emitWireFrame: () => {},
      executeCommand: async () => undefined,
      listDynamicWorkflowRunEvents: async () => {
        calls.push("list");
        return { events: [event(1)], hasMore: false };
      },
      resumePersistedSession: async () => {
        calls.push("resume");
        registered = true;
        return { status: "resumed" };
      },
    });

    const result = await gateway.workflowRunEvents({ sessionId: "s1", runId: "dwfrun-1" });
    expect(calls).toEqual(["resume", "list"]);
    expect(result.events.map((item) => item.sequence)).toEqual([1]);
  });

  it("detached live session (running dwf actor): journal read never recovers from second runtime", async () => {
    // Bug root cause (tested on 2026-08-24): The nested SessionPane of actor transcript once had the actor session id
    // Enter this query, and the cold session prefix only looks at sessionExists - the detached live session deliberately does not have a host record.
    // So a ghost runtime is materialized for a **running** session (double-write event log, live broadcast freezing).
    // The prefix must use the same liveness judgment as subscribe: detached live is also considered live and resume is skipped.
    const calls: string[] = [];
    const gateway = new ConversationV4Gateway({
      sessionExists: () => false,
      emitWireFrame: () => {},
      executeCommand: async () => undefined,
      listDynamicWorkflowRunEvents: async () => {
        calls.push("list");
        return { events: [], hasMore: false };
      },
      resumePersistedSession: async () => {
        calls.push("resume");
        return { status: "resumed" };
      },
    });
    gateway.ingestDetachedLiveSession("s-actor", detachedLiveEvent("s-actor"));

    const result = await gateway.workflowRunEvents({ sessionId: "s-actor", runId: "dwfrun-1" });
    expect(calls).toEqual(["list"]);
    expect(result).toEqual({ events: [], hasMore: false });
  });
});

// ── dwf run enumeration query (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Cancel and resume")──
// After restarting journal-backed, it is found that the workflowRuns projection is memory-only and is empty after restarting.
// The availability of the tool card join and Resume buttons can only be restored from this query.
describe("v4 conversation workflowRuns query", () => {
  function makeGateway(
    listDynamicWorkflowRuns?: (
      sessionId: string,
      input: { limit?: number },
    ) => Promise<DynamicWorkflowRunSessionSummary[]>,
  ) {
    return new ConversationV4Gateway({
      sessionExists: (sessionId) => sessionId === "s1",
      emitWireFrame: () => {},
      executeCommand: async () => undefined,
      ...(listDynamicWorkflowRuns ? { listDynamicWorkflowRuns } : {}),
    });
  }

  const summary: DynamicWorkflowRunSessionSummary = {
    runId: "dwfrun-1",
    toolCallId: "call-1",
    status: "stopped",
    stopReason: "user",
    resumable: true,
  };

  it("limit is transparently transmitted to the capability surface; resumable is calculated by CLI and returned as it is.", async () => {
    const listRuns = vi.fn(async () => [summary]);
    const result = await makeGateway(listRuns).workflowRuns({ sessionId: "s1", limit: 8 });

    expect(listRuns).toHaveBeenCalledWith("s1", { limit: 8 });
    expect(result.runs).toEqual([summary]);
  });

  it("Capability Absent → Structured capabilities do not support errors instead of silently empty lists", async () => {
    const run = makeGateway().workflowRuns({ sessionId: "s1" });
    await expect(run).rejects.toThrow(V4CapabilityUnsupportedError);
    await expect(run).rejects.toMatchObject({
      reasonCode: "fault.command.capabilityUnsupported",
    });
  });

  it("Unknown parameters are rejected by strict schema", async () => {
    await expect(
      makeGateway(async () => []).workflowRuns({ sessionId: "s1", cwd: "/repo" }),
    ).rejects.toThrow();
  });

  it("The result key set is exactly {runs} (.strict(): if you add fields in the future, it will be red here first)", async () => {
    const result = await makeGateway(async () => []).workflowRuns({ sessionId: "s1" });
    expect(Object.keys(result)).toEqual(["runs"]);
  });

  // ── Cold session pre-processing (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Resume by replay")──
  // Bug root cause: This query finds the host record via sessionId, but historical sessions are only activated by the **subscription** path;
  // In the renderer, it is found that the query effect is declared before the lease/subscription effect, and the CLI strictly processes the request serially.
  // Therefore, when the historical session is opened after restarting, it must be landed before the subscription, and it must get the sessionNotFound——Tool Card.
  // When join returns, the entire block disappears, and the card returns to the compiled state of "edited but not run".
  function makeColdGateway(options: {
    listDynamicWorkflowRuns?: (
      sessionId: string,
      input: { limit?: number },
    ) => Promise<DynamicWorkflowRunSessionSummary[]>;
    registered?: boolean;
    trace: string[];
  }) {
    let registered = options.registered ?? false;
    return new ConversationV4Gateway({
      sessionExists: () => registered,
      emitWireFrame: () => {},
      executeCommand: async () => undefined,
      ...(options.listDynamicWorkflowRuns
        ? { listDynamicWorkflowRuns: options.listDynamicWorkflowRuns }
        : {}),
      resumePersistedSession: async () => {
        options.trace.push("resume");
        registered = true;
        return { status: "resumed" };
      },
    });
  }

  it("Cold session: First pull up the host record, and then check the capabilities (the order is whether this query can be used)", async () => {
    const trace: string[] = [];
    const gateway = makeColdGateway({
      trace,
      listDynamicWorkflowRuns: async () => {
        trace.push("list");
        return [summary];
      },
    });

    const result = await gateway.workflowRuns({ sessionId: "s1" });
    expect(trace).toEqual(["resume", "list"]);
    expect(result.runs).toEqual([summary]);
  });

  it("The session is already registered: no repeated activation (reading a page of run should not easily start the second runtime)", async () => {
    const trace: string[] = [];
    const gateway = makeColdGateway({
      trace,
      registered: true,
      listDynamicWorkflowRuns: async () => {
        trace.push("list");
        return [summary];
      },
    });

    await gateway.workflowRuns({ sessionId: "s1" });
    expect(trace).toEqual(["list"]);
  });

  it("Capability absence still precedes resume short-circuiting: stable fact is not worth activating a runtime first", async () => {
    const trace: string[] = [];
    const gateway = makeColdGateway({ trace });

    await expect(gateway.workflowRuns({ sessionId: "s1" })).rejects.toThrow(
      V4CapabilityUnsupportedError,
    );
    expect(trace).toEqual([]);
  });

  it("detached live session (running dwf actor): enumeration query also does not cold resume second runtime", async () => {
    // The same reason as the detached test of the event log query: the two journal reading pages share the same prefix.
    // Any missing detached check will ghost the runtime for the live session.
    const trace: string[] = [];
    const gateway = makeColdGateway({
      trace,
      listDynamicWorkflowRuns: async () => {
        trace.push("list");
        return [];
      },
    });
    gateway.ingestDetachedLiveSession("s1", detachedLiveEvent("s1"));

    const result = await gateway.workflowRuns({ sessionId: "s1" });
    expect(trace).toEqual(["list"]);
    expect(result.runs).toEqual([]);
  });
});

// ──Three queries for dwf user interface products (docs/dynamic-workflow/authoring.md "How the user sees them")──
// ⚠ Terminology: artifact = the output of a script published to **users** via `artifact.*`, not the top-level return value of run
// (The engine’s internal name for the latter). spec's "terminology" list is the only point of ambiguity.
//
// Three are in the same family as workflowRunEvents: read-only, stateless, timeout retransmission safe, and also have cold session prefix.
// The **authorization of ArtifactRead is on the host port side** (run belongs to this session ∧ journal has completed line of this version ⇒
// Then take the uri on the line and go to the store to read); the gateway only does parameter verification and chunking, and deliberately does not hold the second criterion-one judgment in each of the two places.
// Sooner or later the same id will be interpreted differently on two layers.
describe("v4 conversation workflowRunArtifacts query", () => {
  function makeGateway(
    listDynamicWorkflowRunArtifacts?: (
      sessionId: string,
      input: { runId: string },
    ) => Promise<readonly DynamicWorkflowRunArtifact[] | undefined>,
  ) {
    return new ConversationV4Gateway({
      sessionExists: (sessionId) => sessionId === "s1",
      emitWireFrame: () => {},
      executeCommand: async () => undefined,
      ...(listDynamicWorkflowRunArtifacts ? { listDynamicWorkflowRunArtifacts } : {}),
    });
  }

  const artifact: DynamicWorkflowRunArtifact = {
    id: "book",
    kind: "file",
    title: "The Book of Attention",
    contentType: "application/pdf",
    sourcePath: "out/book.pdf",
    version: 2,
    versions: [
      { version: 1, bytes: 10, publishedAt: 1 },
      { version: 2, bytes: 20, publishedAt: 2 },
    ],
    itemCount: 0,
  };

  it("The list is transparently transmitted as it is (all versions + itemCount, bytes are never on this query)", async () => {
    const list = vi.fn(async () => [artifact]);
    const result = await makeGateway(list).workflowRunArtifacts({
      sessionId: "s1",
      runId: "dwfrun-1",
    });
    expect(list).toHaveBeenCalledWith("s1", { runId: "dwfrun-1" });
    expect(result).toEqual({ artifacts: [artifact] });
  });

  it("Unknown run (port returns undefined) gets an empty list instead of reporting an error", async () => {
    // A run that has been deprecated/never existed has no artifacts, this is a fact and not a bug.
    const result = await makeGateway(async () => undefined).workflowRunArtifacts({
      sessionId: "s1",
      runId: "dwfrun-gone",
    });
    expect(result).toEqual({ artifacts: [] });
  });

  it("Capability Absent → Structured capabilities do not support errors instead of silently empty lists", async () => {
    const run = makeGateway().workflowRunArtifacts({ sessionId: "s1", runId: "dwfrun-1" });
    await expect(run).rejects.toThrow(V4CapabilityUnsupportedError);
    await expect(run).rejects.toMatchObject({
      reasonCode: "fault.command.capabilityUnsupported",
    });
  });

  it("Unknown parameters are rejected by strict schema", async () => {
    await expect(
      makeGateway(async () => []).workflowRunArtifacts({
        sessionId: "s1",
        runId: "dwfrun-1",
        limit: 5,
      }),
    ).rejects.toThrow();
  });

  it("Cold session: Pull up the host record first and then read the journal (otherwise the side panel will remain empty after cold recovery)", async () => {
    const calls: string[] = [];
    let registered = false;
    const gateway = new ConversationV4Gateway({
      sessionExists: () => registered,
      emitWireFrame: () => {},
      executeCommand: async () => undefined,
      listDynamicWorkflowRunArtifacts: async () => {
        calls.push("list");
        return [artifact];
      },
      resumePersistedSession: async () => {
        calls.push("resume");
        registered = true;
        return { status: "resumed" };
      },
    });
    await gateway.workflowRunArtifacts({ sessionId: "s1", runId: "dwfrun-1" });
    expect(calls).toEqual(["resume", "list"]);
  });
});

describe("v4 conversation workflowRunArtifactData query", () => {
  function makeGateway(
    listDynamicWorkflowRunArtifactItems?: (
      sessionId: string,
      input: {
        runId: string;
        artifactId: string;
        afterSequence?: number;
        limit: number;
        maxBytes: number;
      },
    ) => Promise<DynamicWorkflowRunArtifactItemsResult>,
  ) {
    return new ConversationV4Gateway({
      sessionExists: (sessionId) => sessionId === "s1",
      emitWireFrame: () => {},
      executeCommand: async () => undefined,
      ...(listDynamicWorkflowRunArtifactItems ? { listDynamicWorkflowRunArtifactItems } : {}),
    });
  }

  const item = (sequence: number): DynamicWorkflowRunArtifactItem => ({
    sequence,
    siteId: "report#1",
    ordinal: sequence,
    item: { round: sequence, ms: 40 - sequence },
  });
  const empty = async () => ({ items: [], hasMore: false });
  const maxBytes = WORKFLOW_ARTIFACT_LIMITS.maxPageBytes;

  it("limit defaults to 200, explicit 500; the byte upper bound is always the upper limit of the protocol", async () => {
    const list = vi.fn(empty);
    const gateway = makeGateway(list);
    await gateway.workflowRunArtifactData({ sessionId: "s1", runId: "r", artifactId: "perf" });
    expect(list).toHaveBeenLastCalledWith("s1", {
      runId: "r",
      artifactId: "perf",
      limit: 200,
      maxBytes,
    });

    await gateway.workflowRunArtifactData({
      sessionId: "s1",
      runId: "r",
      artifactId: "perf",
      limit: 500,
    });
    expect(list).toHaveBeenLastCalledWith("s1", {
      runId: "r",
      artifactId: "perf",
      limit: 500,
      maxBytes,
    });
  });

  it("Cursor transparently transmits; hasMore takes the judgment of the storage layer as it is (the page may end early due to bytes)", async () => {
    const list = vi.fn(async () => ({ items: [item(5)], hasMore: true }));
    const result = await makeGateway(list).workflowRunArtifactData({
      sessionId: "s1",
      runId: "r",
      artifactId: "perf",
      afterSequence: 4,
      limit: 2,
    });
    expect(list).toHaveBeenCalledWith("s1", {
      runId: "r",
      artifactId: "perf",
      afterSequence: 4,
      limit: 2,
      maxBytes,
    });
    expect(result.items.map((entry) => entry.sequence)).toEqual([5]);
    expect(result.hasMore).toBe(true);
  });

  it("The original value of the item is transparently transmitted (no preview serialization is performed - the Kanban board needs to obtain the number according to the field path)", async () => {
    const result = await makeGateway(async () => ({
      items: [item(7)],
      hasMore: false,
    })).workflowRunArtifactData({
      sessionId: "s1",
      runId: "r",
      artifactId: "perf",
    });
    expect(result.items[0]?.item).toEqual({ round: 7, ms: 33 });
    expect(result.hasMore).toBe(false);
  });

  it("Capability Absent → Structured Capability Not Supported Error", async () => {
    await expect(
      makeGateway().workflowRunArtifactData({ sessionId: "s1", runId: "r", artifactId: "perf" }),
    ).rejects.toThrow(V4CapabilityUnsupportedError);
  });

  it("Limit exceeds the limit and is rejected by strict schema (clamping only takes effect on default and legal values)", async () => {
    await expect(
      makeGateway(empty).workflowRunArtifactData({
        sessionId: "s1",
        runId: "r",
        artifactId: "perf",
        limit: 501,
      }),
    ).rejects.toThrow();
  });
});

describe("v4 conversation workflowRunArtifactRead query", () => {
  function makeGateway(
    readDynamicWorkflowRunArtifact?: (
      sessionId: string,
      input: { runId: string; artifactId: string; version: number },
    ) => Promise<{ bytes: Uint8Array; contentType: string } | undefined>,
  ) {
    return new ConversationV4Gateway({
      sessionExists: (sessionId) => sessionId === "s1",
      emitWireFrame: () => {},
      executeCommand: async () => undefined,
      ...(readDynamicWorkflowRunArtifact ? { readDynamicWorkflowRunArtifact } : {}),
    });
  }

  const bytes = new Uint8Array(Array.from({ length: 10 }, (_value, index) => index));
  const readOk = async () => ({ bytes, contentType: "application/pdf" });

  it("Divide into blocks according to offset/limit, nextOffset points to the next block, and is null when read to the end.", async () => {
    const gateway = makeGateway(readOk);
    const first = await gateway.workflowRunArtifactRead({
      sessionId: "s1",
      runId: "r",
      artifactId: "book",
      version: 1,
      offset: 0,
      limit: 4,
    });
    expect(Buffer.from(first.dataBase64, "base64")).toEqual(Buffer.from([0, 1, 2, 3]));
    expect(first).toMatchObject({ mediaType: "application/pdf", totalBytes: 10, nextOffset: 4 });

    const last = await gateway.workflowRunArtifactRead({
      sessionId: "s1",
      runId: "r",
      artifactId: "book",
      version: 1,
      offset: 8,
      limit: 4,
    });
    expect(Buffer.from(last.dataBase64, "base64")).toEqual(Buffer.from([8, 9]));
    expect(last.nextOffset).toBeNull();
  });

  it("offset crosses the boundary and gets an empty block + nextOffset null (the same form as reading to the end, not an error)", async () => {
    const result = await makeGateway(readOk).workflowRunArtifactRead({
      sessionId: "s1",
      runId: "r",
      artifactId: "book",
      version: 1,
      offset: 9_999,
      limit: 4,
    });
    expect(result.dataBase64).toBe("");
    expect(result).toMatchObject({ totalBytes: 10, nextOffset: null });
  });

  it("Authorization negative example: Host rejection (not your run / unknown version / a kanban board) ⇒ notFound, the three are indistinguishable", async () => {
    // The port normalizes all three rejections to undefined, and the gateway returns the same fault accordingly. Distinguishing them will only tell one
    // The overriding caller guessed which half of it was correct - the same discipline of attachmentRead that bugfix.
    const gateway = makeGateway(async () => undefined);
    await expect(
      gateway.workflowRunArtifactRead({
        sessionId: "s1",
        runId: "r",
        artifactId: "book",
        version: 3,
        offset: 0,
        limit: 4,
      }),
    ).rejects.toThrow(/fault\.workflowRunArtifactRead\.notFound/);
  });

  it("Negative example of authorization: The gateway** does not read the store** by itself - the version and identity are only passed through the host port, and the parameters are downloaded as they are.", async () => {
    const read = vi.fn(readOk);
    await makeGateway(read).workflowRunArtifactRead({
      sessionId: "s1",
      runId: "dwfrun-1",
      artifactId: "book",
      version: 2,
      offset: 0,
      limit: 4,
    });
    // Go down with sessionId: Step 2 of the authorization chain (the parentSessionId of run must be equal to it) is on the port side.
    expect(read).toHaveBeenCalledWith("s1", {
      runId: "dwfrun-1",
      artifactId: "book",
      version: 2,
    });
  });

  it("Capability Absent → Structured Capability Not Supported Error", async () => {
    await expect(
      makeGateway().workflowRunArtifactRead({
        sessionId: "s1",
        runId: "r",
        artifactId: "book",
        version: 1,
        offset: 0,
        limit: 4,
      }),
    ).rejects.toThrow(V4CapabilityUnsupportedError);
  });

  it("limit exceeds 512 KiB block boundaries rejected by strict schema (existing proof of host→CLI ≤ 1 MiB per request)", async () => {
    await expect(
      makeGateway(readOk).workflowRunArtifactRead({
        sessionId: "s1",
        runId: "r",
        artifactId: "book",
        version: 1,
        offset: 0,
        limit: PROTOCOL_V4_LIMITS.attachmentChunkMaxBytes + 1,
      }),
    ).rejects.toThrow();
  });

  // ──Cache for chunked reads (efficiency defects discovered during the implementation review on 2026-09-04)────────────────────────
  // The port's readArtifact returns **whole** bytes, and this query is chunked: without caching, a 20 MiB
  // If the PDF is divided into 40 blocks of 512 KiB, the entire file will be read from the store 40 times (800 MiB I/O), and each block will require
  // Go through the journal authorization chain again. Reuse the attachmentRead table (TTL / byte budget / oldest first).
  describe("Cache of entire bytes", () => {
    function makeCachingGateway(now: () => number) {
      const read = vi.fn(async () => ({ bytes, contentType: "application/pdf" }));
      const gateway = new ConversationV4Gateway(
        {
          sessionExists: (sessionId) => sessionId === "s1",
          emitWireFrame: () => {},
          executeCommand: async () => undefined,
          readDynamicWorkflowRunArtifact: read,
        },
        { now },
      );
      return { gateway, read };
    }

    const chunk = (offset: number) => ({
      sessionId: "s1",
      runId: "r",
      artifactId: "book",
      version: 1,
      offset,
      limit: 4,
    });

    it("The entire block sequence is read from the host only once (this lack is N blocks read N times the entire file)", async () => {
      const { gateway, read } = makeCachingGateway(() => 1_000);
      const first = await gateway.workflowRunArtifactRead(chunk(0));
      const second = await gateway.workflowRunArtifactRead(chunk(4));
      const third = await gateway.workflowRunArtifactRead(chunk(8));

      expect(read).toHaveBeenCalledTimes(1);
      // Caching does not change the chunking result: the three chunks spell back the original bytes.
      expect(
        Buffer.concat([first, second, third].map((page) => Buffer.from(page.dataBase64, "base64"))),
      ).toEqual(Buffer.from(bytes));
      expect(third.nextOffset).toBeNull();
    });

    it("Multiple blocks fetched concurrently share the same on-the-fly read (the promise is cached, not the result)", async () => {
      const { gateway, read } = makeCachingGateway(() => 1_000);
      await Promise.all([0, 4, 8].map((offset) => gateway.workflowRunArtifactRead(chunk(offset))));
      expect(read).toHaveBeenCalledTimes(1);
    });

    it("Read the host again after TTL expires", async () => {
      let clock = 1_000;
      const { gateway, read } = makeCachingGateway(() => clock);
      await gateway.workflowRunArtifactRead(chunk(0));
      expect(read).toHaveBeenCalledTimes(1);

      clock += PROTOCOL_V4_LIMITS.attachmentReadCacheTtlMs + 1;
      await gateway.workflowRunArtifactRead(chunk(4));
      expect(read).toHaveBeenCalledTimes(2);
    });

    it("version/product/run are each a different key - the cache is not reused across these identities", async () => {
      const { gateway, read } = makeCachingGateway(() => 1_000);
      await gateway.workflowRunArtifactRead(chunk(0));
      await gateway.workflowRunArtifactRead({ ...chunk(0), version: 2 });
      await gateway.workflowRunArtifactRead({ ...chunk(0), artifactId: "other" });
      await gateway.workflowRunArtifactRead({ ...chunk(0), runId: "r2" });
      expect(read).toHaveBeenCalledTimes(4);
    });

    it("Rejection will not be negatively cached: ask the host again for the next request (there is a race window between publishing and reading)", async () => {
      let artifactExists = false;
      const read = vi.fn(async () =>
        artifactExists ? { bytes, contentType: "application/pdf" } : undefined,
      );
      const gateway = new ConversationV4Gateway(
        {
          sessionExists: (sessionId) => sessionId === "s1",
          emitWireFrame: () => {},
          executeCommand: async () => undefined,
          readDynamicWorkflowRunArtifact: read,
        },
        { now: () => 1_000 },
      );

      await expect(gateway.workflowRunArtifactRead(chunk(0))).rejects.toThrow(
        /fault\.workflowRunArtifactRead\.notFound/,
      );
      artifactExists = true;
      // If undefined is cached, notFound will continue to be reported within 30 seconds this time.
      await expect(gateway.workflowRunArtifactRead(chunk(0))).resolves.toMatchObject({
        totalBytes: 10,
      });
      expect(read).toHaveBeenCalledTimes(2);
    });
  });

  it("Cold session: Pull up the host record first and then read the bytes", async () => {
    const calls: string[] = [];
    let registered = false;
    const gateway = new ConversationV4Gateway({
      sessionExists: () => registered,
      emitWireFrame: () => {},
      executeCommand: async () => undefined,
      readDynamicWorkflowRunArtifact: async () => {
        calls.push("read");
        return { bytes, contentType: "application/pdf" };
      },
      resumePersistedSession: async () => {
        calls.push("resume");
        registered = true;
        return { status: "resumed" };
      },
    });
    await gateway.workflowRunArtifactRead({
      sessionId: "s1",
      runId: "r",
      artifactId: "book",
      version: 1,
      offset: 0,
      limit: 4,
    });
    expect(calls).toEqual(["resume", "read"]);
  });
});

describe("v4 native resumeWorkflowRun", () => {
  function makeRecord(app: Record<string, unknown>): V4SessionRecordView {
    return {
      app,
      workspace: { workspacePath: "/w" },
      persistence: "immediate",
    } as unknown as V4SessionRecordView;
  }

  it("Positive path: workId ≡ runId directly transfers the app capability, with an optional name (this is guaranteed to be bound by the app call)", async () => {
    const resumeWorkflowRun = vi
      .fn()
      .mockResolvedValue({ ok: true, runId: "dwfrun-1", toolCallId: "call-1" });
    const record = makeRecord({ sessionId: "s1", resumeWorkflowRun });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

    await new V4CommandExecutor(host).execute(
      envelope("resumeWorkflowRun", { workId: "dwfrun-1", name: "Nightly audit" }),
    );
    expect(resumeWorkflowRun).toHaveBeenCalledWith({ workId: "dwfrun-1", name: "Nightly audit" });
  });

  it("The undefined key is not completed when name is absent.", async () => {
    const resumeWorkflowRun = vi.fn().mockResolvedValue({ ok: true, runId: "dwfrun-1" });
    const record = makeRecord({ sessionId: "s1", resumeWorkflowRun });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

    await new V4CommandExecutor(host).execute(
      envelope("resumeWorkflowRun", { workId: "dwfrun-1" }),
    );
    expect(resumeWorkflowRun).toHaveBeenCalledWith({ workId: "dwfrun-1" });
  });

  it("Capability not supported: app None resumeWorkflowRun → structured reasonCode error", async () => {
    const record = makeRecord({ sessionId: "s1" });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

    const run = new V4CommandExecutor(host).execute(
      envelope("resumeWorkflowRun", { workId: "dwfrun-1" }),
    );
    await expect(run).rejects.toThrow(V4CapabilityUnsupportedError);
    await expect(run).rejects.toMatchObject({
      reasonCode: "fault.command.capabilityUnsupported",
    });
  });

  // Business rejection is neither capacity absence nor execution failure: the five reasons are one by one with stable reasonCode upwards.
  // The UI is divided according to the vocabulary (not relying on error text for process judgment).
  it("The business is rejected with fault.command.workflowRunResumeRejected.<reason>", async () => {
    const resumeWorkflowRun = vi.fn().mockResolvedValue({ ok: false, reason: "not_resumable" });
    const record = makeRecord({ sessionId: "s1", resumeWorkflowRun });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

    const run = new V4CommandExecutor(host).execute(
      envelope("resumeWorkflowRun", { workId: "dwfrun-1" }),
    );
    await expect(run).rejects.toMatchObject({
      reasonCode: "fault.command.workflowRunResumeRejected.not_resumable",
    });
  });

  // compile_failed (old run after facade refactoring): The bounded diagnostics of the port are collected into ack.message via error.message.
  it("The diagnosis of compile_failed goes up with the message", async () => {
    const resumeWorkflowRun = vi
      .fn()
      .mockResolvedValue({ ok: false, reason: "compile_failed", message: "L2:C7 old facade" });
    const record = makeRecord({ sessionId: "s1", resumeWorkflowRun });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

    const run = new V4CommandExecutor(host).execute(
      envelope("resumeWorkflowRun", { workId: "dwfrun-1" }),
    );
    await expect(run).rejects.toMatchObject({
      reasonCode: "fault.command.workflowRunResumeRejected.compile_failed",
      message: "L2:C7 old facade",
    });
  });
});

// The hub directly launches the saved workflow (docs/dynamic-workflow/launch.md): the same family as the resume family
// interaction-background handler. There are three levels: ability absence, business rejection (reason + human-readable message), and successful result.
describe("v4 native startSavedWorkflow", () => {
  function makeRecord(app: Record<string, unknown>): V4SessionRecordView {
    return {
      app,
      workspace: { workspacePath: "/w" },
      persistence: "immediate",
    } as unknown as V4SessionRecordView;
  }

  it("Positive path: payload directly transfers app capabilities, and returns { type, runId, toolCallId } result if successful.", async () => {
    const startSavedWorkflow = vi
      .fn()
      .mockResolvedValue({ ok: true, runId: "dwfrun-9", toolCallId: "launch-abc" });
    const record = makeRecord({ sessionId: "s1", startSavedWorkflow });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

    const result = await new V4CommandExecutor(host).execute(
      envelope("startSavedWorkflow", {
        name: "deep-research",
        scope: "global",
        args: { topic: "adaptive concurrency" },
      }),
    );
    expect(startSavedWorkflow).toHaveBeenCalledWith({
      name: "deep-research",
      scope: "global",
      args: { topic: "adaptive concurrency" },
    });
    expect(result).toEqual({
      type: "startSavedWorkflow",
      runId: "dwfrun-9",
      toolCallId: "launch-abc",
    });
  });

  it("Scope / args does not complete undefined keys in their absence", async () => {
    const startSavedWorkflow = vi
      .fn()
      .mockResolvedValue({ ok: true, runId: "dwfrun-9", toolCallId: "launch-abc" });
    const record = makeRecord({ sessionId: "s1", startSavedWorkflow });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

    await new V4CommandExecutor(host).execute(envelope("startSavedWorkflow", { name: "tidy" }));
    expect(startSavedWorkflow).toHaveBeenCalledWith({ name: "tidy" });
  });

  it("Capability not supported: app None startSavedWorkflow → capabilityUnsupported (GUI is displayed as is and empty sessions are recycled)", async () => {
    const record = makeRecord({ sessionId: "s1" });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

    const run = new V4CommandExecutor(host).execute(
      envelope("startSavedWorkflow", { name: "deep-research" }),
    );
    await expect(run).rejects.toThrow(V4CapabilityUnsupportedError);
    await expect(run).rejects.toMatchObject({
      reasonCode: "fault.command.capabilityUnsupported",
    });
  });

  // Business rejection: reason → stable fault code (UI vocabulary diversion), message → error.message (gateway receives ack.message).
  it("The business rejection is uploaded with fault.command.savedWorkflowStartRejected.<reason> and carries a human-readable message", async () => {
    const startSavedWorkflow = vi.fn().mockResolvedValue({
      ok: false,
      reason: "compile_failed",
      message: "script.ts(3,10): expected ';'",
    });
    const record = makeRecord({ sessionId: "s1", startSavedWorkflow });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

    const run = new V4CommandExecutor(host).execute(
      envelope("startSavedWorkflow", { name: "broken" }),
    );
    await expect(run).rejects.toMatchObject({
      reasonCode: "fault.command.savedWorkflowStartRejected.compile_failed",
      message: "script.ts(3,10): expected ';'",
    });
  });

  it("When rejecting no message, give a readable explanation (no naked reason)", async () => {
    const startSavedWorkflow = vi.fn().mockResolvedValue({ ok: false, reason: "session_busy" });
    const record = makeRecord({ sessionId: "s1", startSavedWorkflow });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

    const run = new V4CommandExecutor(host).execute(envelope("startSavedWorkflow", { name: "x" }));
    await expect(run).rejects.toMatchObject({
      reasonCode: "fault.command.savedWorkflowStartRejected.session_busy",
      message: "saved workflow start rejected: session_busy",
    });
  });
});

// GUI "configuration" (docs/dynamic-workflow/launch.md "Changing a run's settings from the GUI"): with the resume family
// The interaction-background handler of the same family. The three-state is passed down as it is, rejected to stabilize the fault code upstream, and successfully returned to the connection key of the new run.
describe("v4 native amendWorkflowRunSettings", () => {
  function makeRecord(app: Record<string, unknown>): V4SessionRecordView {
    return {
      app,
      workspace: { workspacePath: "/w" },
      persistence: "immediate",
    } as unknown as V4SessionRecordView;
  }

  it("Positive path: workId → runId, null is uploaded as is, and successfully returns { type, runId, toolCallId, supersededRunId }", async () => {
    const amendWorkflowRunSettings = vi.fn().mockResolvedValue({
      ok: true,
      runId: "dwfrun-b",
      toolCallId: "settings-abc",
      supersededRunId: "dwfrun-a",
    });
    const record = makeRecord({ sessionId: "s1", amendWorkflowRunSettings });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

    const result = await new V4CommandExecutor(host).execute(
      envelope("amendWorkflowRunSettings", {
        workId: "dwfrun-a",
        subagentModel: null,
        maxConcurrency: 4,
      }),
    );
    expect(amendWorkflowRunSettings).toHaveBeenCalledWith({
      runId: "dwfrun-a",
      subagentModel: null,
      maxConcurrency: 4,
    });
    expect(result).toEqual({
      type: "amendWorkflowRunSettings",
      runId: "dwfrun-b",
      toolCallId: "settings-abc",
      supersededRunId: "dwfrun-a",
    });
  });

  it("Omitted settings do not complete the undefined key; when the predecessor has been resolved, the result does not have supersededRunId", async () => {
    const amendWorkflowRunSettings = vi
      .fn()
      .mockResolvedValue({ ok: true, runId: "dwfrun-b", toolCallId: "settings-abc" });
    const record = makeRecord({ sessionId: "s1", amendWorkflowRunSettings });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

    const result = await new V4CommandExecutor(host).execute(
      envelope("amendWorkflowRunSettings", { workId: "dwfrun-a", maxConcurrency: 2 }),
    );
    expect(amendWorkflowRunSettings).toHaveBeenCalledWith({ runId: "dwfrun-a", maxConcurrency: 2 });
    expect(result).toEqual({
      type: "amendWorkflowRunSettings",
      runId: "dwfrun-b",
      toolCallId: "settings-abc",
    });
  });

  it("Capability not supported: app None amendWorkflowRunSettings → capabilityUnsupported", async () => {
    const record = makeRecord({ sessionId: "s1" });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });

    const run = new V4CommandExecutor(host).execute(
      envelope("amendWorkflowRunSettings", { workId: "dwfrun-a", maxConcurrency: 2 }),
    );
    await expect(run).rejects.toThrow(V4CapabilityUnsupportedError);
  });

  it("The business refuses to go upstream with fault.command.workflowRunSettingsRejected.<reason>, and the message is accompanied or given.", async () => {
    const amendWorkflowRunSettings = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: "compile_failed", message: "L1:C7 bad" })
      .mockResolvedValueOnce({ ok: false, reason: "unchanged" });
    const record = makeRecord({ sessionId: "s1", amendWorkflowRunSettings });
    const host = makeHost({ getRecord: (id) => (id === "s1" ? record : undefined) });
    const executor = new V4CommandExecutor(host);

    await expect(
      executor.execute(envelope("amendWorkflowRunSettings", { workId: "a", maxConcurrency: 2 })),
    ).rejects.toMatchObject({
      reasonCode: "fault.command.workflowRunSettingsRejected.compile_failed",
      message: "L1:C7 bad",
    });
    await expect(
      executor.execute(envelope("amendWorkflowRunSettings", { workId: "a", maxConcurrency: 2 })),
    ).rejects.toMatchObject({
      reasonCode: "fault.command.workflowRunSettingsRejected.unchanged",
      message: "workflow run settings rejected: unchanged",
    });
  });
});

// ── Two reading surfaces of the workspace transcript (docs/dynamic-workflow/transcript-and-notifications.md)──
// According to the product's ①/③: empty list = it is actually not a fault; the authorization of the text is all on the host side, and the gateway only checks parameters and clamps maxBytes.
describe("v4 conversation workflowRunWorkspace query", () => {
  function makeGateway(
    listDynamicWorkflowRunWorkspaceNodes?: (
      sessionId: string,
      input: { runId: string },
    ) => Promise<readonly DynamicWorkflowRunWorkspaceNode[] | undefined>,
  ) {
    return new ConversationV4Gateway({
      sessionExists: (sessionId) => sessionId === "s1",
      emitWireFrame: () => {},
      executeCommand: async () => undefined,
      ...(listDynamicWorkflowRunWorkspaceNodes ? { listDynamicWorkflowRunWorkspaceNodes } : {}),
    });
  }

  const node: DynamicWorkflowRunWorkspaceNode = {
    siteId: "world-read#1",
    ordinal: 1,
    kind: "world-run",
    op: "run",
    args: ["pnpm", ["test"]],
    status: "completed",
    summary: { resultBytes: 40, exitCode: 0, stdoutBytes: 3, stderrBytes: 0 },
    createdAt: 1,
    updatedAt: 2,
  };

  it("Transmit the list as it is (without the text)", async () => {
    const list = vi.fn(async () => [node]);
    const result = await makeGateway(list).workflowRunWorkspace({
      sessionId: "s1",
      runId: "dwfrun-1",
    });
    expect(list).toHaveBeenCalledWith("s1", { runId: "dwfrun-1" });
    expect(result).toEqual({ nodes: [node] });
  });

  it("Host rejection (unknown run / not your run) gets an empty list instead of an error - the two are indistinguishable", async () => {
    const result = await makeGateway(async () => undefined).workflowRunWorkspace({
      sessionId: "s1",
      runId: "dwfrun-gone",
    });
    expect(result).toEqual({ nodes: [] });
  });

  it("Exceeding maxNodes truncated", async () => {
    const many = Array.from({ length: WORKFLOW_WORKSPACE_LIMITS.maxNodes + 5 }, (_v, i) => ({
      ...node,
      ordinal: i + 1,
    }));
    const result = await makeGateway(async () => many).workflowRunWorkspace({
      sessionId: "s1",
      runId: "dwfrun-1",
    });
    expect(result.nodes).toHaveLength(WORKFLOW_WORKSPACE_LIMITS.maxNodes);
    expect(result.truncated).toBe(true);
  });

  it("Capability Absent → Structured Capability Not Supported Error", async () => {
    const run = makeGateway().workflowRunWorkspace({ sessionId: "s1", runId: "dwfrun-1" });
    await expect(run).rejects.toThrow(V4CapabilityUnsupportedError);
  });

  it("Cold session: Pull up the host record first and then read the journal", async () => {
    const calls: string[] = [];
    let registered = false;
    const gateway = new ConversationV4Gateway({
      sessionExists: () => registered,
      emitWireFrame: () => {},
      executeCommand: async () => undefined,
      listDynamicWorkflowRunWorkspaceNodes: async () => {
        calls.push("list");
        return [node];
      },
      resumePersistedSession: async () => {
        calls.push("resume");
        registered = true;
        return { status: "resumed" };
      },
    });
    await gateway.workflowRunWorkspace({ sessionId: "s1", runId: "dwfrun-1" });
    expect(calls).toEqual(["resume", "list"]);
  });
});

describe("v4 conversation workflowRunNodeResult query", () => {
  function makeGateway(
    readDynamicWorkflowRunNodeResult?: (
      sessionId: string,
      input: { runId: string; siteId: string; ordinal: number; maxBytes: number },
    ) => Promise<DynamicWorkflowRunWorkspaceNodeResult | undefined>,
  ) {
    return new ConversationV4Gateway({
      sessionExists: (sessionId) => sessionId === "s1",
      emitWireFrame: () => {},
      executeCommand: async () => undefined,
      ...(readDynamicWorkflowRunNodeResult ? { readDynamicWorkflowRunNodeResult } : {}),
    });
  }

  const body: DynamicWorkflowRunWorkspaceNodeResult = {
    status: "completed",
    result: { exitCode: 0, stdout: "ok\n", stderr: "" },
    truncated: false,
    totalBytes: 40,
  };

  it("maxBytes Default resultMaxBytes, the smaller legal value is downloaded unchanged", async () => {
    const read = vi.fn(async () => body);
    const gateway = makeGateway(read);
    await gateway.workflowRunNodeResult({
      sessionId: "s1",
      runId: "r",
      siteId: "world-read#1",
      ordinal: 1,
    });
    expect(read).toHaveBeenLastCalledWith("s1", {
      runId: "r",
      siteId: "world-read#1",
      ordinal: 1,
      maxBytes: WORKFLOW_WORKSPACE_LIMITS.resultMaxBytes,
    });
    await gateway.workflowRunNodeResult({
      sessionId: "s1",
      runId: "r",
      siteId: "world-read#1",
      ordinal: 1,
      maxBytes: 1024,
    });
    expect(read).toHaveBeenLastCalledWith("s1", expect.objectContaining({ maxBytes: 1024 }));
  });

  it("Host rejected (no such node / not your run / not world line) ⇒ notFound, the three are indistinguishable", async () => {
    await expect(
      makeGateway(async () => undefined).workflowRunNodeResult({
        sessionId: "s1",
        runId: "r",
        siteId: "ask#1",
        ordinal: 1,
      }),
    ).rejects.toThrow(/fault\.workflowRunNodeResult\.notFound/);
  });

  it("Unknown parameters are rejected by strict schema; absence of capabilities is a structural error", async () => {
    await expect(
      makeGateway(async () => body).workflowRunNodeResult({
        sessionId: "s1",
        runId: "r",
        siteId: "world-read#1",
        ordinal: 1,
        version: 2,
      }),
    ).rejects.toThrow();
    await expect(
      makeGateway().workflowRunNodeResult({
        sessionId: "s1",
        runId: "r",
        siteId: "world-read#1",
        ordinal: 1,
      }),
    ).rejects.toThrow(V4CapabilityUnsupportedError);
  });
});
