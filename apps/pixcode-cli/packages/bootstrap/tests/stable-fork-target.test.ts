import { describe, expect, it, vi } from "vitest";
import type { MessageWithParts, SessionGoal, SessionStorePort } from "@pixcode/contracts";
import { getConversationModelOnlyTurnTriggerSource } from "@pixcode/shared";
import { ProductProjection } from "../src/pixcode-protocol-v4/product-projection.js";
import { synthesizeEventsFromMessages } from "../src/pixcode-protocol-v4/transcript-hydration.js";
import { resolveStableForkTargetFromTranscript } from "../src/pixcode-protocol-v4/stable-fork-target.js";

function message(info: Record<string, unknown>): MessageWithParts {
  return { info: { sessionID: "s1", ...info }, parts: [] } as unknown as MessageWithParts;
}

function store(target: SessionGoal | null = null): SessionStorePort {
  return {
    readTarget: vi.fn().mockResolvedValue(target),
    saveMessage: vi.fn(),
    sessionEntries: vi.fn().mockResolvedValue([]),
  } as unknown as SessionStorePort;
}

const candidate = {
  productTurnId: "product-1",
  transcriptTurnId: "runtime-1",
  startMessageId: "user-1",
  boundaryMessageId: "assistant-2",
};

describe("resolveStableForkTargetFromTranscript", () => {
  it.each([
    ["background_task", "task_notification_steer"],
    ["subagent_message", "subagent_reply_steer"],
  ])("FX14: %s intra-round notification cold recovery retains original round and persistent fork anchor", async (source, inputPresentation) => {
    const messages = [
      message({ id: "user-1", role: "user", time: { created: 1 } }),
      message({
        id: "assistant-1",
        role: "assistant",
        parentID: "user-1",
        time: { created: 2, completed: 3 },
      }),
      message({
        id: "notification",
        role: "user",
        time: { created: 4 },
        source,
        synthetic: true,
        visibility: "model-only",
        metadata: { inputPresentation },
      }),
      message({
        id: "assistant-2",
        role: "assistant",
        parentID: "user-1",
        time: { created: 5, completed: 6 },
        anchor: {
          turnId: "runtime-1",
          productTurnId: "user-1",
          orderedMessageIds: ["user-1", "assistant-1", "notification", "assistant-2"],
          boundaryMessageId: "assistant-2",
          goalBoundary: { kind: "none" },
        },
      }),
    ];
    for (const entry of messages) {
      entry.parts = [
        {
          id: `${entry.info.id}-text`,
          sessionID: "s1",
          messageID: entry.info.id,
          type: "text",
          text: entry.info.id,
        },
      ] as MessageWithParts["parts"];
    }
    const projection = new ProductProjection("s1", "cold");
    projection.beginHydrationReplay();
    for (const event of synthesizeEventsFromMessages(messages, { sessionId: "s1" })) {
      projection.applyHydrationEvent(event);
    }
    projection.completeHydrationReplay();
    const rows = projection.getSnapshot().rows.window;
    expect(rows.filter((row) => row.kind === "userInput")).toHaveLength(1);
    expect(rows.filter((row) => row.kind === "turnHeader")).toHaveLength(1);
    const assistant = rows.find((row) => row.kind === "assistantText" && row.actions?.canFork);
    expect(assistant?.productTurnId).toBe("user-1");
    const resolved = projection.resolveStableForkCandidate(assistant!.rowId);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) throw new Error(resolved.reasonCode);
    expect(resolved.candidate.boundaryMessageId).toBe("assistant-2");
    const sessionStore = store();
    await expect(
      resolveStableForkTargetFromTranscript({
        candidate: resolved.candidate,
        messages,
        store: sessionStore,
      }),
    ).resolves.toMatchObject({
      ok: true,
      target: {
        productTurnId: "user-1",
        orderedMessageIds: messages.map((entry) => entry.info.id),
      },
    });
    expect(sessionStore.saveMessage).not.toHaveBeenCalled();
  });

  it.each([
    ["task_notification_steer", "background_task", null],
    ["subagent_reply_steer", "subagent_message", null],
    ["task_notification", "background_task", "background_task"],
    ["subagent_reply", "subagent_message", "subagent_message"],
    [undefined, "background_task", "background_task"],
    ["future-presentation", "background_task", "background_task"],
    [undefined, "goal-continuation", "goal-continuation"],
  ])("FX14: Wheel boundary compatibility for persistent marker %s", (inputPresentation, source, expected) => {
    const info = { role: "user", synthetic: true, visibility: "model-only", source };
    const metadata = { inputPresentation };
    expect(getConversationModelOnlyTurnTriggerSource({ info: { ...info, metadata } })).toBe(
      expected,
    );
    expect(
      getConversationModelOnlyTurnTriggerSource({ info, parts: [{ type: "text", metadata }] }),
    ).toBe(expected);
  });

  it("FX14: The message tag takes precedence over the part, and the legacy notification text within a round cannot be opened in another round.", () => {
    expect(
      getConversationModelOnlyTurnTriggerSource({
        info: {
          role: "user",
          synthetic: true,
          visibility: "model-only",
          metadata: { inputPresentation: "task_notification_steer" },
        },
        parts: [{ type: "text", text: "<task-notification>done</task-notification>" }],
      }),
    ).toBeNull();
    expect(
      getConversationModelOnlyTurnTriggerSource({
        info: {
          role: "user",
          source: "background_task",
          metadata: { inputPresentation: "task_notification" },
        },
        parts: [{ type: "text", metadata: { inputPresentation: "task_notification_steer" } }],
      }),
    ).toBe("background_task");
  });

  it("E10/FX08: fallback press user→tool→final assistant raw in order to fix logical turn and add anchor", async () => {
    const sessionStore = store();
    const messages = [
      message({ id: "user-1", role: "user", anchor: { turnId: "runtime-1" } }),
      message({ id: "assistant-1", role: "assistant", parentID: "user-1" }),
      message({ id: "tool-1", role: "user", synthetic: true }),
      message({
        id: "assistant-2",
        role: "assistant",
        parentID: "user-1",
        anchor: { turnId: "runtime-1" },
      }),
      message({ id: "user-2", role: "user" }),
    ];

    await expect(
      resolveStableForkTargetFromTranscript({ candidate, messages, store: sessionStore }),
    ).resolves.toEqual({
      ok: true,
      target: {
        productTurnId: "product-1",
        transcriptTurnId: "runtime-1",
        orderedMessageIds: ["user-1", "assistant-1", "tool-1", "assistant-2"],
        boundaryMessageId: "assistant-2",
      },
      goalBoundary: { kind: "none" },
    });
    expect(sessionStore.saveMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "assistant-2",
        anchor: expect.objectContaining({
          productTurnId: "product-1",
          boundaryMessageId: "assistant-2",
          orderedMessageIds: ["user-1", "assistant-1", "tool-1", "assistant-2"],
          goalBoundary: { kind: "none" },
        }),
      }),
    );
  });

  it("Persistent anchors are given priority; ambiguous is rejected when the boundary is damaged or the fallback contains a second real user.", async () => {
    const sessionStore = store();
    const persisted = [
      message({ id: "user-1", role: "user" }),
      message({
        id: "assistant-2",
        role: "assistant",
        parentID: "user-1",
        anchor: {
          turnId: "runtime-1",
          productTurnId: "product-1",
          orderedMessageIds: ["user-1", "assistant-2"],
          boundaryMessageId: "assistant-2",
        },
      }),
    ];
    await expect(
      resolveStableForkTargetFromTranscript({
        candidate,
        messages: persisted,
        store: sessionStore,
      }),
    ).resolves.toMatchObject({ ok: true, goalBoundary: { kind: "none" } });
    expect(sessionStore.saveMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        anchor: expect.objectContaining({ goalBoundary: { kind: "none" } }),
      }),
    );
    vi.mocked(sessionStore.saveMessage).mockClear();

    const ambiguous = [
      message({ id: "user-1", role: "user" }),
      message({ id: "user-x", role: "user" }),
      message({ id: "assistant-2", role: "assistant", parentID: "user-1" }),
    ];
    await expect(
      resolveStableForkTargetFromTranscript({
        candidate,
        messages: ambiguous,
        store: sessionStore,
      }),
    ).resolves.toEqual({ ok: false, reasonCode: "guard.forkTargetAmbiguous" });
  });

  it("New data can be filled in by candidate productTurnId and a persistent goal snapshot is returned", async () => {
    const sessionStore = store();
    const goal: SessionGoal = {
      sessionID: "s1" as never,
      targetID: "target-1",
      objective: "goal at fork",
      summaryTitle: null,
      status: "active",
      tokenBudget: null,
      tokensUsed: 8,
      timeUsedSeconds: 2,
      time: { created: 1, updated: 2 },
    };
    const messages = [
      message({ id: "user-1", role: "user" }),
      message({
        id: "assistant-2",
        role: "assistant",
        parentID: "user-1",
        anchor: {
          turnId: "runtime-1",
          orderedMessageIds: ["user-1", "assistant-2"],
          boundaryMessageId: "assistant-2",
          goalBoundary: {
            kind: "snapshot",
            target: goal,
            verificationEntryIds: ["verify-1"],
          },
        },
      }),
    ];

    await expect(
      resolveStableForkTargetFromTranscript({ candidate, messages, store: sessionStore }),
    ).resolves.toEqual({
      ok: true,
      target: {
        productTurnId: "product-1",
        transcriptTurnId: "runtime-1",
        orderedMessageIds: ["user-1", "assistant-2"],
        boundaryMessageId: "assistant-2",
      },
      goalBoundary: {
        kind: "snapshot",
        target: goal,
        verificationEntryIds: ["verify-1"],
      },
    });
    expect(sessionStore.saveMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        anchor: expect.objectContaining({ productTurnId: "product-1" }),
      }),
    );
  });

  it("The legacy boundary refuses to pretend to be a fork point snapshot when the parent currently still has a goal.", async () => {
    const currentGoal = {
      sessionID: "s1",
      targetID: "target-current",
      objective: "future goal",
      summaryTitle: null,
      status: "complete",
      tokenBudget: null,
      tokensUsed: 20,
      timeUsedSeconds: 10,
      time: { created: 1, updated: 20 },
    } as SessionGoal;
    const messages = [
      message({ id: "user-1", role: "user" }),
      message({ id: "assistant-2", role: "assistant", parentID: "user-1" }),
    ];

    await expect(
      resolveStableForkTargetFromTranscript({ candidate, messages, store: store(currentGoal) }),
    ).resolves.toEqual({ ok: false, reasonCode: "guard.forkTargetAmbiguous" });
  });
});
