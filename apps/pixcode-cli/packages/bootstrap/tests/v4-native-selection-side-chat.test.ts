import { describe, expect, it, vi } from "vitest";
import type { CommandEnvelope } from "@pixcode/shared/pixcode-protocol-v4";
import { startPromptTurn } from "../src/pixcode-protocol-v4/commands/prompt-turn.js";
import {
  V4CommandExecutor,
  V4SelectionSideChatRestrictedCommandError,
} from "../src/pixcode-protocol-v4/commands/executor.js";
import type {
  V4CommandCoreHost,
  V4SessionRecordView,
} from "../src/pixcode-protocol-v4/commands/types.js";

vi.mock("../src/pixcode-protocol-v4/commands/prompt-turn.js", () => ({
  startPromptTurn: vi.fn(),
}));

function record(taskType: V4SessionRecordView["taskType"] = "interactive"): V4SessionRecordView {
  return {
    app: { sessionId: "parent-1" } as V4SessionRecordView["app"],
    persistence: "immediate",
    taskType,
    workspace: { workspacePath: "/workspace" },
  } as V4SessionRecordView;
}

function envelope(type: CommandEnvelope["type"], payload: unknown = {}): CommandEnvelope {
  return {
    clientId: "client-1",
    commandId: `cmd-${type}`,
    issuedAt: 1,
    payload,
    sessionId: "parent-1",
    type,
  } as CommandEnvelope;
}

describe("v4 native selection side chat", () => {
  it("Creates a child from the envelope parent session and returns a structured ACK result", async () => {
    const parent = record();
    const createSelectionSideSession = vi.fn().mockResolvedValue({
      sessionId: "child-1",
    });
    const host: V4CommandCoreHost = {
      createSelectionSideSession,
      getRecord: (sessionId) => (sessionId === "parent-1" ? parent : undefined),
    };

    const result = await new V4CommandExecutor(host).execute(
      envelope("createSelectionSideSession"),
    );

    expect(createSelectionSideSession).toHaveBeenCalledWith("parent-1", {
      revisionAtDecision: 0,
      sourceCommandId: "cmd-createSelectionSideSession",
    });
    expect(result).toEqual({
      type: "createSelectionSideSession",
      sessionId: "child-1",
    });
  });

  it("When carrying firstInput, only the first round of normal input is started on the child.", async () => {
    const parent = record();
    const child = record();
    child.app.sessionId = "child-1";
    const createSelectionSideSession = vi.fn().mockResolvedValue({ sessionId: "child-1" });
    const admitInputCommand = vi.fn(async () => null);
    vi.mocked(startPromptTurn).mockResolvedValue({
      turnStarted: Promise.resolve(),
      admission: {
        completion: Promise.resolve({}),
        kind: "started_turn",
        turnId: "turn-1",
      },
      messageId: "message-1",
    });
    const host: V4CommandCoreHost = {
      createSelectionSideSession,
      admitInputCommand,
      getRecord: (sessionId) =>
        sessionId === "parent-1" ? parent : sessionId === "child-1" ? child : undefined,
    };

    const result = await new V4CommandExecutor(host).execute(
      envelope("createSelectionSideSession", { firstInput: { text: "hello" } }),
    );

    expect(startPromptTurn).toHaveBeenCalledWith(
      host,
      child,
      expect.objectContaining({
        content: "hello",
        inputId: "cmd-createSelectionSideSession",
        intent: expect.objectContaining({
          text: "hello",
          requestedDelivery: "startNow",
        }),
      }),
    );
    expect(admitInputCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: "parent-1",
        type: "createSelectionSideSession",
        payload: { firstInput: { text: "hello" } },
      }),
      "child-1",
      expect.objectContaining({ queueItemId: "queue_cmd-createSelectionSideSession" }),
    );
    expect(result).toEqual({
      type: "createSelectionSideSession",
      sessionId: "child-1",
      input: {
        delivery: "startNow",
        inputId: "cmd-createSelectionSideSession",
        messageId: "message-1",
      },
    });
  });

  it("The recommended model is passed in once when the child is created, and the parent session is not modified.", async () => {
    const parent = record();
    const child = record();
    child.app.sessionId = "child-1";
    const createSelectionSideSession = vi.fn().mockResolvedValue({ sessionId: "child-1" });
    const admitInputCommand = vi.fn(async () => null);
    vi.mocked(startPromptTurn).mockResolvedValue({
      turnStarted: Promise.resolve(),
      admission: {
        completion: Promise.resolve({}),
        kind: "started_turn",
        turnId: "turn-1",
      },
      messageId: "message-1",
    });
    const host: V4CommandCoreHost = {
      createSelectionSideSession,
      admitInputCommand,
      getRecord: (sessionId) =>
        sessionId === "parent-1" ? parent : sessionId === "child-1" ? child : undefined,
    };

    const result = await new V4CommandExecutor(host).execute(
      envelope("createSelectionSideSession", {
        firstInput: {
          text: "hello",
          modelSelection: {
            providerId: "account:pixcode-start-plan",
            modelId: "glm-5",
            options: { reasoningLevel: "high" },
          },
        },
      }),
    );

    expect(createSelectionSideSession).toHaveBeenCalledWith(
      "parent-1",
      expect.objectContaining({
        modelSelection: {
          providerId: "account:pixcode-start-plan",
          modelId: "glm-5",
          options: { reasoningLevel: "high" },
        },
      }),
    );
    expect(startPromptTurn).toHaveBeenCalledWith(
      host,
      child,
      expect.objectContaining({
        content: "hello",
        inputId: "cmd-createSelectionSideSession",
        intent: expect.objectContaining({
          text: "hello",
          requestedDelivery: "startNow",
        }),
      }),
    );
    expect(admitInputCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: "parent-1",
        type: "createSelectionSideSession",
        payload: {
          firstInput: {
            text: "hello",
            modelSelection: {
              providerId: "account:pixcode-start-plan",
              modelId: "glm-5",
              options: { reasoningLevel: "high" },
            },
          },
        },
      }),
      "child-1",
      expect.objectContaining({ queueItemId: "queue_cmd-createSelectionSideSession" }),
    );
    expect(result).toEqual({
      type: "createSelectionSideSession",
      sessionId: "child-1",
      input: {
        delivery: "startNow",
        inputId: "cmd-createSelectionSideSession",
        messageId: "message-1",
      },
    });
  });

  it.each([
    "sendGoalCommand",
    "resumeGoal",
    "editUserQuery",
    "retryTurn",
    "forkAssistant",
  ] as const)("selection_side_chat rejects restricted commands %s", async (command) => {
    const host: V4CommandCoreHost = {
      getRecord: () => record("selection_side_chat"),
    };

    await expect(
      new V4CommandExecutor(host).execute(envelope(command)),
    ).rejects.toMatchObject<V4SelectionSideChatRestrictedCommandError>({
      reasonCode: "guard.selectionSideChatRestrictedCommand",
    });
  });
});
