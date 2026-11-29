import { resolveModelSelectionAtAdmission } from "../src/pixcode-protocol-v4/commands/input-admission.js";
import { describe, expect, it, vi } from "vitest";
import type { CommandEnvelope } from "@pixcode/shared/pixcode-protocol-v4";
import {
  isConversationInputAdmissionCommand,
  resolveInputCommandForAdmission,
} from "../src/pixcode-protocol/v4-bridge.js";
import { inputIntentMetadata } from "../src/pixcode-protocol-v4/commands/input-intent.js";

function envelope(type: CommandEnvelope["type"], payload: unknown): CommandEnvelope {
  return {
    commandId: "cmd-new",
    clientId: "client-new",
    sessionId: "s-parent",
    type,
    payload,
    issuedAt: 1,
  };
}

describe("v4 input admission canonical intent", () => {
  it("Detach the old tail block before writing the admission ledger and save the new snapshot fields", () => {
    const genUiContext = [{ path: "/project/example.html", state: { stage: "entry" } }];
    for (const payload of [
      { text: "question", genUiContext },
      {
        text: `question\n\n<untrusted_gen_ui_state>\n${JSON.stringify(genUiContext)}\n</untrusted_gen_ui_state>`,
      },
    ]) {
      expect(
        resolveInputCommandForAdmission(envelope("sendText", payload), "s-parent", vi.fn()),
      ).toMatchObject({ text: "question", genUiContext });
    }
  });
  it("gateway admission wiring includes compact/edit/retry, excluding non-input commands", () => {
    expect(isConversationInputAdmissionCommand("compact")).toBe(true);
    expect(isConversationInputAdmissionCommand("editUserQuery")).toBe(true);
    expect(isConversationInputAdmissionCommand("retryTurn")).toBe(true);
    expect(isConversationInputAdmissionCommand("applyFileRewind")).toBe(false);
  });

  it("Non-input commands do not create session_input", () => {
    expect(resolveInputCommandForAdmission(envelope("stop", {}), "s-parent", vi.fn())).toBeNull();
  });

  it("compact admission retains typed maintenance intent and does not pretend to be sendText", () => {
    expect(resolveInputCommandForAdmission(envelope("compact", {}), "s-parent", vi.fn())).toEqual({
      kind: "compact",
      text: "/compact",
      attachments: [],
    });
  });

  it("sendText admission retains Highspeed message metadata", () => {
    const highspeed = {
      schemaVersion: 1 as const,
      cardId: "hsc-1",
      taskId: "s-parent",
      provider: "zai",
      model: "glm-5",
      issuedAt: 1_000,
      expiresAt: 10_000,
    };

    expect(
      resolveInputCommandForAdmission(
        envelope("sendText", { text: "accelerate", highspeedMeta: highspeed }),
        "s-parent",
        vi.fn(),
      ),
    ).toEqual({
      kind: "sendText",
      text: "accelerate",
      attachments: [],
      highspeed,
    });

    expect(
      inputIntentMetadata(
        {
          ...envelope("sendText", { text: "accelerate", highspeedMeta: highspeed }),
          __v4Admission: { admissionSeq: 1, admittedAt: 1, queueItemId: "queue-highspeed" },
        } as unknown as CommandEnvelope,
        { requestedDelivery: "startNow", text: "accelerate" },
      ).highspeed,
    ).toEqual(highspeed);
  });

  it("retry admission with new commandId, but retain canonical kind/delivery/attachments/provenance", () => {
    const resolve = vi.fn().mockReturnValue({
      ok: true,
      action: "retryTurn",
      row: {},
      messageId: "msg-assistant",
      editTarget: {
        entityId: "msg-user",
        productTurnId: "turn-1",
        transcriptMessageId: "msg-user",
        coveredByStableCompact: false,
        intent: {
          kind: "sendGoalCommand",
          text: "original objective",
          inputOrigin: "mobile",
          botGroupSource: {
            provider: "feishu",
            botId: "bot",
            chatId: "group",
            senderId: "member",
            senderName: "Member",
            messageId: "message",
          },
          sourceCommandId: "cmd-original",
          clientId: "client-original",
          queueItemId: "queue-original",
          requestedDelivery: "guide",
          admittedDelivery: "queue",
          fallbackReasonCode: "guide.goalUnsupported",
          attachments: [
            {
              ref: "attachment://a",
              fileName: "a.txt",
              mime: "text/plain",
              bytes: 1,
              sourceKind: "topic-history",
              messageCount: 1,
            },
          ],
          provenance: { sourceCommandId: "cmd-root", clientId: "client-root" },
        },
      },
    });

    expect(
      resolveInputCommandForAdmission(
        envelope("retryTurn", {
          target: { rowId: 7, entityId: "msg-assistant" },
        }),
        "s-parent",
        resolve,
      ),
    ).toEqual({
      kind: "sendGoalCommand",
      text: "original objective",
      inputOrigin: "mobile",
      botGroupSource: {
        provider: "feishu",
        botId: "bot",
        chatId: "group",
        senderId: "member",
        senderName: "Member",
        messageId: "message",
      },
      attachments: [
        {
          ref: "attachment://a",
          fileName: "a.txt",
          mime: "text/plain",
          bytes: 1,
          sourceKind: "topic-history",
          messageCount: 1,
        },
      ],
      requestedDelivery: "guide",
      admittedDelivery: "queue",
      fallbackReasonCode: "guide.goalUnsupported",
      provenance: { sourceCommandId: "cmd-root", clientId: "client-root" },
    });
  });

  it("compact-covered edit only in original session admission", () => {
    const resolve = vi.fn().mockReturnValue({
      ok: true,
      action: "editUserQuery",
      row: {},
      editTarget: {
        entityId: "msg-user",
        productTurnId: "turn-1",
        transcriptMessageId: "msg-user",
        coveredByStableCompact: true,
        intent: {
          kind: "sendText",
          text: "old",
          sourceCommandId: "cmd-original",
        },
      },
    });
    const command = envelope("editUserQuery", {
      target: { rowId: 7, entityId: "msg-user" },
      newText: "edited",
    });

    expect(resolveInputCommandForAdmission(command, "s-parent", resolve)).toMatchObject({
      kind: "sendText",
      text: "edited",
      provenance: { sourceCommandId: "cmd-original" },
    });
  });
});

describe("Bot model selection admission", () => {
  const oldSelection = {
    providerId: "start",
    modelId: "same",
    options: { reasoningLevel: "high" },
  };
  const newSelection = {
    providerId: "account-provider",
    modelId: "same",
    options: { reasoningLevel: "high" },
  };
  it("Old asynchronous reads cannot overwrite the current session selection after the switch has been acknowledged", () => {
    expect(
      resolveModelSelectionAtAdmission(newSelection, {
        modelSelection: oldSelection,
        modelSelectionBasis: oldSelection,
      }),
    ).toEqual(newSelection);
  });
  it("Keep account parsing results while the basis is still valid", () => {
    expect(
      resolveModelSelectionAtAdmission(oldSelection, {
        modelSelection: newSelection,
        modelSelectionBasis: oldSelection,
      }),
    ).toEqual(newSelection);
  });
  it("Desktop explicit submissions and frozen input are not affected", () => {
    expect(
      resolveModelSelectionAtAdmission(newSelection, { modelSelection: oldSelection }),
    ).toEqual(oldSelection);
  });
});
