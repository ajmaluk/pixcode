// L2: fork/edit/retry command group (the last group of M4).
// Semantic points (08-phasing M4 completes the defined L2 layer):
// - rowId→messageId translation is a native decision: cannot be translated reject (never silently disclose latestCheckpoint);
// - editUserQuery = core branch cut + native prompt turn to resend new text;
// - retryTurn = the original text is parsed before rewind (transcript no longer has the message after truncation) + truncate + resend;
//   If the original text cannot be parsed, it will be rejected directly and will not be truncated;
// - When running latest real user query, first stop active turn, then rewind + rerun;
// - Historical user queries are directly rejected without interrupting the current active turn;
// - retry only allows the last assistant reply in the entire timeline, and historical replies are directly rejected;
// - forkAssistant goes conversation-only fork after passing stable resolver, and the result has forkedSessionId.
import { describe, expect, it, vi } from "vitest";
import { RewindStrategy, SessionEventType } from "@pixcode/contracts";
import type { CommandEnvelope } from "@pixcode/shared/pixcode-protocol-v4";
import { V4CommandExecutor } from "../src/pixcode-protocol-v4/commands/executor.js";
import {
  V4EditTargetNotLatestError,
  V4RetryTargetNotLatestError,
  V4RowTranslationError,
} from "../src/pixcode-protocol-v4/commands/handlers/fork-edit-retry.js";
import type {
  V4CommandCoreHost,
  V4SessionRecordView,
} from "../src/pixcode-protocol-v4/commands/types.js";

function makeApp(overrides: Record<string, unknown> = {}) {
  const runtimeOverrides =
    typeof overrides.runtime === "object" && overrides.runtime !== null ? overrides.runtime : {};
  return {
    sessionId: "s1",
    sendInput: vi.fn().mockImplementation(async (_input, options) => {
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
    submitPrompt: vi.fn().mockResolvedValue({}),
    steerTurn: vi.fn().mockResolvedValue({}),
    readTarget: vi.fn().mockResolvedValue(null),
    updateTargetStatus: vi.fn().mockResolvedValue(null),
    ...overrides,
    runtime: {
      rewindConversationToMessage: vi.fn().mockResolvedValue({
        strategy: RewindStrategy.ActiveChain,
      }),
      ...runtimeOverrides,
    },
  };
}

function makeRecord(
  overrides: Partial<V4SessionRecordView> & { app?: ReturnType<typeof makeApp> } = {},
): V4SessionRecordView {
  return {
    app: (overrides.app ?? makeApp()) as unknown as V4SessionRecordView["app"],
    traceContext: { traceId: "trace-1", sessionId: "s1" } as never,
    workspace: { workspacePath: "/w" },
    persistence: "immediate",
    ...overrides,
  } as V4SessionRecordView;
}

function makeHost(
  record: V4SessionRecordView,
  overrides: Partial<V4CommandCoreHost> = {},
): V4CommandCoreHost {
  const host: V4CommandCoreHost = {
    getRecord: (id) => (id === "s1" ? record : undefined),
    isLatestEditableUserRow: () => true,
    isLatestRetryAssistantRow: () => true,
    waitForProjectionEventCommit: async () => {},
    ...overrides,
  };
  host.resolveRowActionTarget ??= (_sessionId, target, action) => {
    if (action === "editUserQuery") {
      if (host.isLatestEditableUserRow?.("s1", target.rowId) !== true) {
        return {
          ok: false,
          status: "rejected",
          reasonCode: "guard.actionUnavailable",
        };
      }
      const transcriptMessageId = host.getTurnRewindAnchor?.("s1", target.rowId);
      if (!transcriptMessageId) {
        return {
          ok: false,
          status: "rejected",
          reasonCode: "guard.actionUnavailable",
        };
      }
      return {
        ok: true,
        action,
        row: {} as never,
        editTarget: {
          entityId: target.entityId,
          productTurnId: `turn-${target.rowId}`,
          transcriptMessageId,
          coveredByStableCompact: false,
          intent: { kind: "sendText", text: "original question" },
        },
      };
    }
    if (action === "retryTurn") {
      const messageId = host.getMessageIdForRow?.("s1", target.rowId);
      if (host.isLatestRetryAssistantRow?.("s1", target.rowId) !== true || !messageId) {
        return {
          ok: false,
          status: "rejected",
          reasonCode: "guard.actionUnavailable",
        };
      }
      return {
        ok: true,
        action,
        row: {} as never,
        messageId,
        editTarget: {
          entityId: `user-${target.entityId}`,
          productTurnId: `turn-${target.rowId}`,
          transcriptMessageId: `user-${messageId}`,
          coveredByStableCompact: false,
          intent: { kind: "sendText", text: "original question" },
        },
      };
    }
    if (action === "applyFileRewind") {
      return {
        ok: true,
        action,
        row: {
          turnId: host.getTurnIdForRow?.("s1", target.rowId) ?? `turn-${target.rowId}`,
        } as never,
        messageIds: host.getMessageIdsForTurnRow?.("s1", target.rowId) ?? [],
      };
    }
    return {
      ok: true,
      action,
      row: {} as never,
      messageId: `msg-${target.rowId}`,
    };
  };
  return host;
}

function envelope(type: string, payload: unknown): CommandEnvelope {
  return {
    type,
    payload,
    sessionId: "s1",
    commandId: "cmd-1",
    baseRevision: 0,
    baseLogEpoch: "epoch-1",
    clientId: "client-new",
  } as unknown as CommandEnvelope;
}

async function settle() {
  // The native prompt turn is a microtask chain started by void, and two rounds of flush ensure that the finally execution is completed.
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
}

/**
 * Acceleration wheel protocol prototype: Selection points to the hidden accelerator card built-in Provider (endpoints/capabilities are determined by Provider Config
 * Provided), only the card JWT and card ID are issued with modelExecution as the dynamic authentication for this execution.
 */
const ORDINARY_MODEL_SELECTION = {
  providerId: "builtin:account-provider-coding-plan",
  modelId: "GLM-5.3",
};

const HIGHSPEED_MODEL_SELECTION = {
  providerId: "account:pixcode-highspeed-card",
  modelId: "GLM-5.3",
};

const HIGHSPEED_MODEL_EXECUTION = {
  selectionScope: "execution" as const,
  requestAuth: {
    apiKey: "card-edit-jwt",
    headers: { Authorization: "Bearer card-edit-jwt", "X-Highspeed-Card-ID": "card-edit" },
  },
  selectionFallback: {
    providerId: "account:pixcode-highspeed-card",
    target: ORDINARY_MODEL_SELECTION,
    rules: [
      { reason: "highspeed_card_expired" as const, providerErrorCode: "3402" },
      { reason: "highspeed_request_failed" as const },
    ],
  },
};

const originalEditAttachments = [
  {
    ref: "/work/first.txt",
    fileName: "first.txt",
    mime: "text/plain",
    bytes: 12,
  },
  {
    ref: "/work/second.txt",
    fileName: "second.txt",
    mime: "text/plain",
    bytes: 24,
  },
];

function attachmentEditTarget() {
  return {
    ok: true as const,
    action: "editUserQuery" as const,
    row: { rowId: 7, turnId: "turn-7" } as never,
    editTarget: {
      entityId: "entity-7",
      productTurnId: "turn-7",
      transcriptMessageId: "msg-user",
      coveredByStableCompact: false,
      intent: {
        kind: "sendText" as const,
        text: "original question",
        attachments: originalEditAttachments,
      },
    },
  };
}

describe("v4 native editUserQuery", () => {
  it("Positive path: rewind truncates (same as turn assistant anchor point) and then resends new text in native turn", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const info = vi.fn();
    const host = makeHost(record, {
      getTurnRewindAnchor: (sessionId, rowId) =>
        sessionId === "s1" && rowId === 7 ? "msg-a" : null,
      logger: { info },
    });

    await new V4CommandExecutor(host).execute(
      envelope("editUserQuery", {
        target: { rowId: 7, entityId: "entity-7" },
        newText: "edited question",
      }),
    );
    await settle();

    expect(app.runtime.rewindConversationToMessage).toHaveBeenCalledWith(
      expect.objectContaining({ targetMessageId: "msg-a" }),
    );
    // Re-send the native prompt turn (sendInput), inputId=commandId authoritative anchor.
    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "edited question" },
      expect.objectContaining({ inputId: "cmd-1" }),
    );
    // Order: truncate first and then resend.
    expect(app.runtime.rewindConversationToMessage.mock.invocationCallOrder[0]).toBeLessThan(
      app.sendInput.mock.invocationCallOrder[0],
    );
    expect(info).toHaveBeenCalledWith(
      "v4 editUserQuery completed",
      expect.objectContaining({
        attachmentCount: 0,
        clientId: "client-new",
        commandId: "cmd-1",
        event: "conversation.command.edit_user_query.completed",
        intentKind: "sendText",
        sessionId: "s1",
        status: "completed",
        targetEntityId: "entity-7",
        targetRowId: 7,
        traceId: "trace-1",
        workspaceMode: "preserve",
      }),
    );
    const editLogFields = info.mock.calls.find(
      ([message]) => message === "v4 editUserQuery completed",
    )?.[1];
    expect(editLogFields).not.toHaveProperty("newText");
    expect(editLogFields).not.toHaveProperty("text");
  });

  it("The newly prepared Highspeed Selection and execution materials will be used when editing and re-posting.", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const highspeedMeta = {
      schemaVersion: 1 as const,
      cardId: "card-edit",
      taskId: "s1",
      provider: "account-provider",
      model: "GLM-5.3",
      issuedAt: 1,
      expiresAt: Date.now() + 60_000,
    };
    const host = makeHost(record, { getTurnRewindAnchor: () => "msg-user" });

    await new V4CommandExecutor(host).execute(
      envelope("editUserQuery", {
        target: { rowId: 7, entityId: "entity-7" },
        newText: "edited question",
        highspeedMeta,
        modelSelection: HIGHSPEED_MODEL_SELECTION,
        modelExecution: HIGHSPEED_MODEL_EXECUTION,
      }),
    );
    await settle();

    // Selection can be projected (you need to enter the intent to let the transcript know when it is restored that this round has gone to speed up the Provider).
    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "edited question" },
      expect.objectContaining({
        intent: expect.objectContaining({
          highspeed: highspeedMeta,
          modelSelection: HIGHSPEED_MODEL_SELECTION,
        }),
      }),
    );
    const options = app.sendInput.mock.calls[0]?.[1];
    expect(options.modelExecution.selectionScope).toBe("execution");
    expect(options.modelExecution.selectionFallback).toEqual(
      HIGHSPEED_MODEL_EXECUTION.selectionFallback,
    );
    // Card JWT can only be lazily parsed as a dependency for this round of execution and must not enter a persistent intent.
    await expect(
      options.modelExecution.requestDependencies.requestAuth.source.resolve(),
    ).resolves.toEqual(HIGHSPEED_MODEL_EXECUTION.requestAuth);
    expect(options.intent).not.toHaveProperty("modelExecution");
  });

  it("Edit resend is still allowed when the Highspeed execution model is available but the return target is missing", async () => {
    const fallbackTarget = {
      providerId: "account:pixcode-start-plan",
      modelId: "GLM-5.3",
    };
    const app = makeApp({
      listModels: () => [{ ref: HIGHSPEED_MODEL_SELECTION }],
    });
    const record = makeRecord({ app });
    const host = makeHost(record, { getTurnRewindAnchor: () => "msg-user" });

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("editUserQuery", {
          target: { rowId: 7, entityId: "entity-7" },
          newText: "the execution model is still available",
          highspeedMeta: {
            schemaVersion: 1 as const,
            cardId: "card-edit",
            taskId: "s1",
            provider: "account-provider",
            model: "GLM-5.3",
            issuedAt: 1,
            expiresAt: Date.now() + 60_000,
          },
          modelSelection: HIGHSPEED_MODEL_SELECTION,
          modelExecution: {
            ...HIGHSPEED_MODEL_EXECUTION,
            selectionFallback: {
              ...HIGHSPEED_MODEL_EXECUTION.selectionFallback,
              target: fallbackTarget,
            },
          },
        }),
      ),
    ).resolves.toBeDefined();

    expect(app.runtime.rewindConversationToMessage).toHaveBeenCalledTimes(1);
    expect(app.sendInput).toHaveBeenCalledTimes(1);
  });

  it("After the editing preflight passes, the Registry changes are still submitted as replacement input.", async () => {
    const listModels = vi
      .fn()
      .mockReturnValueOnce([{ ref: HIGHSPEED_MODEL_SELECTION }])
      .mockReturnValue([]);
    const app = makeApp({ listModels });
    const record = makeRecord({ app });
    const host = makeHost(record, { getTurnRewindAnchor: () => "msg-user" });

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("editUserQuery", {
          target: { rowId: 7, entityId: "entity-7" },
          newText: "edit content that must survive a directory change",
          highspeedMeta: {
            schemaVersion: 1 as const,
            cardId: "card-edit-race",
            taskId: "s1",
            provider: "account-provider",
            model: "GLM-5.3",
            issuedAt: 1,
            expiresAt: Date.now() + 60_000,
          },
          modelSelection: HIGHSPEED_MODEL_SELECTION,
          modelExecution: {
            ...HIGHSPEED_MODEL_EXECUTION,
            selectionFallback: {
              ...HIGHSPEED_MODEL_EXECUTION.selectionFallback,
              target: { providerId: "user-provider", modelId: "user-model" },
            },
          },
        }),
      ),
    ).resolves.toBeDefined();

    // The directory is only read once before the destructive operation; it is accepted by Core after the branch cut and authoritative input is logged on failure to create it.
    expect(listModels).toHaveBeenCalledTimes(1);
    expect(app.runtime.rewindConversationToMessage).toHaveBeenCalledTimes(1);
    expect(app.sendInput).toHaveBeenCalledTimes(1);
  });

  it("Highspeed rejects edits before history and file rollback when both execution model and rollback target are missing", async () => {
    const previewWorkspaceFileRewind = vi.fn().mockResolvedValue({
      canApply: true,
      safeFiles: [{ action: "restore", operationCount: 1, path: "/w/a.ts", toolNames: ["Edit"] }],
      unsafeFiles: [],
      ignoredFiles: [],
    });
    const applyWorkspaceFileRewind = vi.fn().mockImplementation(async (options) => {
      await options.commitAfterApply();
      return {
        applied: true,
        response: "ok",
        preview: await previewWorkspaceFileRewind(),
      };
    });
    const app = makeApp({
      listModels: () => [],
      runtime: { previewWorkspaceFileRewind, applyWorkspaceFileRewind },
    });
    const record = makeRecord({ app });
    const host = makeHost(record, { getTurnRewindAnchor: () => "msg-user" });

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("editUserQuery", {
          target: { rowId: 7, entityId: "entity-7" },
          newText: "edit content that must not be lost",
          workspaceMode: "rewind",
          highspeedMeta: {
            schemaVersion: 1 as const,
            cardId: "card-edit",
            taskId: "s1",
            provider: "account-provider",
            model: "GLM-5.3",
            issuedAt: 1,
            expiresAt: Date.now() + 60_000,
          },
          modelSelection: HIGHSPEED_MODEL_SELECTION,
          modelExecution: {
            ...HIGHSPEED_MODEL_EXECUTION,
            selectionFallback: {
              ...HIGHSPEED_MODEL_EXECUTION.selectionFallback,
              target: {
                providerId: "account:pixcode-start-plan",
                modelId: "GLM-5.3",
              },
            },
          },
        }),
      ),
    ).rejects.toMatchObject({ reasonCode: "modelUnavailable" });

    // Model admission is a prerequisite for destructive editing; there is no branch cut on failure and no file side effects.
    expect(previewWorkspaceFileRewind).not.toHaveBeenCalled();
    expect(applyWorkspaceFileRewind).not.toHaveBeenCalled();
    expect(app.runtime.rewindConversationToMessage).not.toHaveBeenCalled();
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("Edit resends with expired cards will return to session-resident selections, and unauthenticated accelerated selections will not be retained.", async () => {
    // CR-01 Return: The edited round is the Highspeed round, and account:*-highspeed-card is left in the canonical intent;
    // There is no valid new card this time (expired). The old implementation just does not pass modelExecution but continues to use the Selection. Core will use
    // ModelRequestAuthMissing failed, and the Selection was fixed into the new intent, polluting subsequent normal sending.
    const setModel = vi.fn();
    const app = makeApp({ getModel: () => "builtin:account-provider-coding-plan/GLM-5.3", setModel });
    const record = makeRecord({ app });
    const host = makeHost(record, {
      resolveRowActionTarget: () => ({
        ok: true,
        action: "editUserQuery",
        row: {} as never,
        editTarget: {
          entityId: "entity-7",
          productTurnId: "turn-7",
          transcriptMessageId: "msg-user",
          coveredByStableCompact: false,
          intent: {
            kind: "sendText",
            text: "original question",
            modelSelection: HIGHSPEED_MODEL_SELECTION,
          },
        },
      }),
    });

    await new V4CommandExecutor(host).execute(
      envelope("editUserQuery", {
        target: { rowId: 7, entityId: "entity-7" },
        newText: "edited question",
        highspeedMeta: {
          schemaVersion: 1 as const,
          cardId: "card-edit",
          taskId: "s1",
          provider: "account-provider",
          model: "GLM-5.3",
          issuedAt: 1,
          expiresAt: Date.now() - 1,
        },
        modelSelection: HIGHSPEED_MODEL_SELECTION,
        modelExecution: HIGHSPEED_MODEL_EXECUTION,
      }),
    );
    await settle();

    const options = app.sendInput.mock.calls[0]?.[1];
    expect(options.intent.modelSelection).toEqual({
      providerId: "builtin:account-provider-coding-plan",
      modelId: "GLM-5.3",
    });
    expect(options.intent).not.toHaveProperty("highspeed");
    expect(options).not.toHaveProperty("modelExecution");
    // Only the intent of this round is changed, and the session resident model is not changed.
    expect(setModel).not.toHaveBeenCalled();
  });

  it("Highspeed admission retains the edited text and queues it when encountering a closing race condition", async () => {
    const pollutedFallbackExecution = {
      ...HIGHSPEED_MODEL_EXECUTION,
      selectionFallback: {
        ...HIGHSPEED_MODEL_EXECUTION.selectionFallback,
        target: HIGHSPEED_MODEL_SELECTION,
      },
    };
    const app = makeApp({
      getModel: () => "builtin:account-provider-coding-plan/GLM-5.3",
      sendInput: vi.fn().mockImplementation(async (_input, options) => {
        if (options?.requireQueue) {
          return { kind: "queued", queueItemId: "queue-edited" };
        }
        return { kind: "rejected", reason: "turn_not_steerable" };
      }),
    });
    const record = makeRecord({ app });
    const highspeedMeta = {
      schemaVersion: 1 as const,
      cardId: "card-edit",
      taskId: "s1",
      provider: "account-provider",
      model: "GLM-5.3",
      issuedAt: 1,
      expiresAt: Date.now() + 60_000,
    };
    const host = makeHost(record, {
      getTurnRewindAnchor: () => "msg-user",
      retainQueuedTurnExecution: vi.fn(),
      deleteQueuedTurnExecution: vi.fn(),
    });

    await new V4CommandExecutor(host).execute(
      envelope("editUserQuery", {
        target: { rowId: 7, entityId: "entity-7" },
        newText: "new question under the race",
        highspeedMeta,
        modelSelection: HIGHSPEED_MODEL_SELECTION,
        modelExecution: pollutedFallbackExecution,
      }),
    );

    expect(app.runtime.rewindConversationToMessage).toHaveBeenCalledWith(
      expect.objectContaining({ targetMessageId: "msg-user" }),
    );
    expect(app.sendInput).toHaveBeenNthCalledWith(
      1,
      { text: "new question under the race" },
      expect.objectContaining({
        modelExecution: expect.objectContaining({ selectionScope: "execution" }),
      }),
    );
    // The enqueue path cannot hand credentials to turn (there is no turn yet), only Selection + card metadata is projected.
    expect(app.sendInput).toHaveBeenNthCalledWith(
      2,
      { text: "new question under the race" },
      expect.objectContaining({
        requireQueue: true,
        intent: expect.objectContaining({
          highspeed: highspeedMeta,
          modelSelection: ORDINARY_MODEL_SELECTION,
        }),
      }),
    );
    expect(app.sendInput.mock.calls[1]?.[1]).not.toHaveProperty("modelExecution");
    // The credentials are temporarily stored in the memory by the host according to the commandId, and then frozen into the execution context when the queue item is promoted.
    expect(host.retainQueuedTurnExecution).toHaveBeenCalledWith("s1", "cmd-1", {
      modelSelection: HIGHSPEED_MODEL_SELECTION,
      modelExecution: pollutedFallbackExecution,
    });
  });

  it("attachments are stable by default and canonical original refs", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record, { resolveRowActionTarget: attachmentEditTarget });

    await new V4CommandExecutor(host).execute(
      envelope("editUserQuery", {
        target: { rowId: 7, entityId: "entity-7" },
        newText: "change only the body",
      }),
    );
    await settle();

    expect(app.sendInput).toHaveBeenCalledWith(
      {
        text: "change only the body",
        attachments: [
          expect.objectContaining({ path: "/work/first.txt" }),
          expect.objectContaining({ path: "/work/second.txt" }),
        ],
      },
      expect.objectContaining({
        intent: expect.objectContaining({ attachmentRefs: originalEditAttachments }),
      }),
    );
  });

  it("Attachments only edit replaces the original refs with the new array and keeps the remaining order", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record, { resolveRowActionTarget: attachmentEditTarget });

    await new V4CommandExecutor(host).execute(
      envelope("editUserQuery", {
        target: { rowId: 7, entityId: "entity-7" },
        newText: "",
        attachments: [originalEditAttachments[1]],
      }),
    );
    await settle();

    expect(app.sendInput).toHaveBeenCalledWith(
      {
        text: "",
        attachments: [expect.objectContaining({ path: "/work/second.txt" })],
      },
      expect.objectContaining({
        intent: expect.objectContaining({ attachmentRefs: [originalEditAttachments[1]] }),
      }),
    );
  });

  it("Explicit [] clears original refs instead of restoring canonical attachments", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record, { resolveRowActionTarget: attachmentEditTarget });

    await new V4CommandExecutor(host).execute(
      envelope("editUserQuery", {
        target: { rowId: 7, entityId: "entity-7" },
        newText: "preserve the body",
        attachments: [],
      }),
    );
    await settle();

    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "preserve the body" },
      expect.objectContaining({
        intent: expect.objectContaining({ attachmentRefs: [] }),
      }),
    );
  });

  it("Reject before branch cut when both body and explicit attachment arrays are empty", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record, { resolveRowActionTarget: attachmentEditTarget });

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("editUserQuery", {
          target: { rowId: 7, entityId: "entity-7" },
          newText: "   ",
          attachments: [],
        }),
      ),
    ).rejects.toMatchObject({ reasonCode: "proto.invalidPayload" });
    expect(app.runtime.rewindConversationToMessage).not.toHaveBeenCalled();
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("workspaceMode=rewind: The safe file is restored first, then the branch cut is submitted and the original session is resent.", async () => {
    const previewWorkspaceFileRewind = vi.fn().mockResolvedValue({
      canApply: true,
      safeFiles: [{ action: "restore", operationCount: 1, path: "/w/a.ts", toolNames: ["Edit"] }],
      unsafeFiles: [],
      ignoredFiles: [],
    });
    const applyWorkspaceFileRewind = vi.fn().mockImplementation(async (options) => {
      await options.commitAfterApply();
      return {
        applied: true,
        response: "ok",
        preview: await previewWorkspaceFileRewind(),
      };
    });
    const app = makeApp({ runtime: { previewWorkspaceFileRewind, applyWorkspaceFileRewind } });
    const record = makeRecord({ app });
    const host = makeHost(record, {
      getMessageIdsForTurnRow: () => ["msg-user", "msg-assistant"],
      resolveRowActionTarget: () => ({
        ok: true,
        action: "editUserQuery",
        row: { rowId: 7, turnId: "turn-7" } as never,
        editTarget: {
          entityId: "entity-7",
          productTurnId: "turn-7",
          transcriptMessageId: "msg-user",
          coveredByStableCompact: true,
          intent: { kind: "sendText", text: "old" },
        },
      }),
    });

    const result = await new V4CommandExecutor(host).execute(
      envelope("editUserQuery", {
        target: { rowId: 7, entityId: "entity-7" },
        newText: "edited",
        workspaceMode: "rewind",
      }),
    );

    expect(previewWorkspaceFileRewind).toHaveBeenCalledWith(
      expect.objectContaining({ targetMessageIds: ["msg-user", "msg-assistant"] }),
    );
    expect(applyWorkspaceFileRewind).toHaveBeenCalledWith(
      expect.objectContaining({ commitAfterApply: expect.any(Function) }),
    );
    expect(app.runtime.rewindConversationToMessage).toHaveBeenCalledWith(
      expect.objectContaining({ targetMessageId: "msg-user" }),
    );
    expect(result).toEqual({ type: "editUserQuery", disposition: "rewind", sessionId: "s1" });
  });

  it("workspaceMode=rewind: unsafe/ignored structured blocked, does not cut off dialogue and does not send model requests", async () => {
    const preview = {
      canApply: false,
      safeFiles: [],
      unsafeFiles: [
        {
          operationCount: 1,
          path: "/w/a.ts",
          reason: "external_modified",
          toolNames: ["Edit"],
        },
      ],
      ignoredFiles: [],
    } as const;
    const previewWorkspaceFileRewind = vi.fn().mockResolvedValue(preview);
    const applyWorkspaceFileRewind = vi.fn();
    const app = makeApp({ runtime: { previewWorkspaceFileRewind, applyWorkspaceFileRewind } });
    const record = makeRecord({ app });
    const cancelInputCommand = vi.fn().mockResolvedValue(undefined);
    const host = makeHost(record, {
      cancelInputCommand,
      resolveRowActionTarget: () => ({
        ok: true,
        action: "editUserQuery",
        row: { rowId: 7, turnId: "turn-7" } as never,
        editTarget: {
          entityId: "entity-7",
          productTurnId: "turn-7",
          transcriptMessageId: "msg-user",
          coveredByStableCompact: false,
          intent: { kind: "sendText", text: "old" },
        },
      }),
    });

    const result = await new V4CommandExecutor(host).execute(
      envelope("editUserQuery", {
        target: { rowId: 7, entityId: "entity-7" },
        newText: "edited",
        workspaceMode: "rewind",
      }),
    );

    expect(result).toEqual({
      type: "editUserQuery",
      disposition: "blocked",
      sessionId: "s1",
      reasonCode: "guard.workspaceRewindUnsafeFiles",
      preview,
    });
    expect(cancelInputCommand).toHaveBeenCalledWith(
      "s1",
      "queue_cmd-1",
      "guard.workspaceRewindUnsafeFiles",
    );
    expect(app.runtime.rewindConversationToMessage).not.toHaveBeenCalled();
    expect(app.sendInput).not.toHaveBeenCalled();
    expect(applyWorkspaceFileRewind).not.toHaveBeenCalled();
  });

  it("The anchor point cannot be translated: reject, not silently telling the truth", async () => {
    const record = makeRecord();
    const info = vi.fn();
    const host = makeHost(record, {
      getTurnRewindAnchor: () => null,
      logger: { info },
      resolveUserMessageIdForRow: async () => null,
    });
    await expect(
      new V4CommandExecutor(host).execute(
        envelope("editUserQuery", {
          target: { rowId: 99, entityId: "entity-99" },
          newText: "x",
        }),
      ),
    ).rejects.toThrow(V4EditTargetNotLatestError);
    expect(info).not.toHaveBeenCalledWith("v4 editUserQuery completed", expect.anything());
  });

  it("running latest query：abort → idle → rewind → rerun", async () => {
    const calls: string[] = [];
    const app = makeApp({
      runtime: {
        rewindConversationToMessage: vi.fn().mockImplementation(async () => {
          calls.push("rewind");
          return { strategy: RewindStrategy.ActiveChain };
        }),
        getActiveTurnInfo: vi
          .fn()
          .mockReturnValueOnce({ turnId: "turn-old" })
          .mockReturnValue(undefined),
      },
      sendInput: vi.fn().mockImplementation(async (_input, options) => {
        calls.push("rerun");
        options?.onTurnStartedObserved?.({
          id: "event-started",
          type: SessionEventType.TurnStarted,
          payload: { messageId: "msg-event-started" },
        });
        return {};
      }),
    });
    const controller = new AbortController();
    controller.signal.addEventListener("abort", () => {
      calls.push("abort");
      setTimeout(() => {
        calls.push("idle");
        record.activeAbortController = undefined;
      }, 0);
    });
    const record = makeRecord({ app, activeAbortController: controller });
    const host = makeHost(record, {
      getTurnRewindAnchor: () => "msg-a",
      isLatestEditableUserRow: () => true,
    });

    await new V4CommandExecutor(host).execute(
      envelope("editUserQuery", {
        target: { rowId: 7, entityId: "entity-7" },
        newText: "edited question",
      }),
    );
    await settle();

    expect(calls).toEqual(["abort", "idle", "rewind", "rerun"]);
    expect(app.runtime.rewindConversationToMessage).toHaveBeenCalledWith(
      expect.objectContaining({ targetMessageId: "msg-a" }),
    );
  });

  it("runtime-only active turn: even without Bootstrap controller, you must first stop and then rewind", async () => {
    const calls: string[] = [];
    const app = makeApp({
      runtime: {
        getActiveTurnInfo: vi
          .fn()
          .mockReturnValueOnce({ turnId: "turn-old" })
          .mockReturnValue(undefined),
        stopActiveForegroundExecution: vi.fn().mockImplementation(() => {
          calls.push("stop");
          return { kind: "stopped", foregroundExecutionId: "foreground-old" };
        }),
        rewindConversationToMessage: vi.fn().mockImplementation(async () => {
          calls.push("rewind");
          return { strategy: RewindStrategy.ActiveChain };
        }),
      },
      sendInput: vi.fn().mockImplementation(async () => {
        calls.push("rerun");
        return {};
      }),
    });
    const record = makeRecord({ app });
    const host = makeHost(record, { getTurnRewindAnchor: () => "msg-a" });

    await new V4CommandExecutor(host).execute(
      envelope("editUserQuery", {
        target: { rowId: 7, entityId: "entity-7" },
        newText: "runtime-only edit",
      }),
    );

    expect(calls).toEqual(["stop", "rewind", "rerun"]);
    expect(app.runtime.stopActiveForegroundExecution).toHaveBeenCalledWith(
      expect.objectContaining({ reason: "v4 editUserQuery preempts active turn" }),
    );
  });

  it("Running history user query: reject directly without stopping the current turn", async () => {
    const calls: string[] = [];
    const controller = new AbortController();
    controller.signal.addEventListener("abort", () => {
      calls.push("abort");
    });
    const record = makeRecord({ activeAbortController: controller });
    const host = makeHost(record, {
      getTurnRewindAnchor: () => "msg-a",
      isLatestEditableUserRow: () => false,
    });

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("editUserQuery", {
          target: { rowId: 7, entityId: "entity-7" },
          newText: "x",
        }),
      ),
    ).rejects.toThrow(V4EditTargetNotLatestError);
    expect(calls).toEqual([]);
    expect(record.activeAbortController).toBe(controller);
  });
});

describe("v4 native retryTurn", () => {
  it("Task3: Rebuild the complete intent and provenance from the canonical cause with the new commandId", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const attachment = {
      ref: "/work/spec.md",
      fileName: "spec.md",
      mime: "text/markdown",
      bytes: 12,
    };
    const host = makeHost(record, {
      resolveRowActionTarget: () => ({
        ok: true,
        action: "retryTurn",
        row: {} as never,
        messageId: "msg-assistant",
        editTarget: {
          entityId: "msg-user",
          productTurnId: "turn-product",
          transcriptMessageId: "msg-user",
          coveredByStableCompact: false,
          intent: {
            kind: "sendText",
            text: "original canonical text",
            sourceCommandId: "cmd-original",
            clientId: "client-original",
            queueItemId: "queue-original",
            requestedDelivery: "guide",
            admittedDelivery: "queue",
            fallbackReasonCode: "guide.attachmentsUnsupported",
            modelSelection: {
              providerId: "original-provider",
              modelId: "original-model",
              options: { reasoningLevel: "high" },
            },
            mode: "edit",
            attachments: [attachment],
          },
        },
      }),
    });

    await new V4CommandExecutor(host).execute(
      envelope("retryTurn", {
        target: { rowId: 5, entityId: "msg-assistant" },
      }),
    );
    await settle();

    expect(app.runtime.rewindConversationToMessage).toHaveBeenCalledWith(
      expect.objectContaining({ targetMessageId: "msg-user" }),
    );
    expect(app.sendInput).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "original canonical text",
        attachments: [expect.objectContaining({ path: "/work/spec.md" })],
      }),
      expect.objectContaining({
        inputId: "cmd-1",
        intent: expect.objectContaining({
          sourceCommandId: "cmd-1",
          kind: "sendText",
          text: "original canonical text",
          requestedDelivery: "guide",
          admittedDelivery: "queue",
          fallbackReasonCode: "guide.attachmentsUnsupported",
          modelSelection: {
            providerId: "original-provider",
            modelId: "original-model",
            options: { reasoningLevel: "high" },
          },
          mode: "edit",
          provenance: {
            sourceCommandId: "cmd-original",
            queueItemId: "queue-original",
            clientId: "client-original",
          },
        }),
      }),
    );
  });

  it("There is no new execution material during the retry Highspeed round, and the session is returned to the resident Selection without changing the session model.", async () => {
    // CR-01 Return: retry copies historical Selection from canonical intent; Highspeed wheel Selection is
    // account:*-highspeed-card, this retry does not have any execution materials and must be explicitly rewritten back to the session resident Selection.
    const setModel = vi.fn();
    const app = makeApp({ getModel: () => "builtin:account-provider-coding-plan/GLM-5.3", setModel });
    const record = makeRecord({ app });
    const host = makeHost(record, {
      resolveRowActionTarget: () => ({
        ok: true,
        action: "retryTurn",
        row: {} as never,
        messageId: "msg-assistant",
        editTarget: {
          entityId: "msg-user",
          productTurnId: "turn-product",
          transcriptMessageId: "msg-user",
          coveredByStableCompact: false,
          intent: {
            kind: "sendText",
            text: "accelerated prompt",
            sourceCommandId: "cmd-original",
            modelSelection: HIGHSPEED_MODEL_SELECTION,
          },
        },
      }),
    });

    await new V4CommandExecutor(host).execute(
      envelope("retryTurn", { target: { rowId: 5, entityId: "msg-assistant" } }),
    );
    await settle();

    const options = app.sendInput.mock.calls[0]?.[1];
    expect(options.intent.modelSelection).toEqual({
      providerId: "builtin:account-provider-coding-plan",
      modelId: "GLM-5.3",
    });
    expect(options.intent).not.toHaveProperty("highspeed");
    expect(options).not.toHaveProperty("modelExecution");
    expect(setModel).not.toHaveBeenCalled();
  });

  it("retry-of-retry retains the initial provenance and is not overwritten by the queue/client of intermediate retry", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record, {
      resolveRowActionTarget: () => ({
        ok: true,
        action: "retryTurn",
        row: {} as never,
        messageId: "msg-retry-assistant",
        editTarget: {
          entityId: "msg-retry-user",
          productTurnId: "turn-retry",
          transcriptMessageId: "msg-retry-user",
          coveredByStableCompact: false,
          intent: {
            kind: "sendText",
            text: "retry canonical text",
            sourceCommandId: "cmd-middle-retry",
            queueItemId: "queue-middle-retry",
            clientId: "client-middle-retry",
            provenance: {
              sourceCommandId: "cmd-original",
              queueItemId: "queue-original",
              clientId: "client-original",
            },
          },
        },
      }),
    });

    await new V4CommandExecutor(host).execute(
      envelope("retryTurn", {
        target: { rowId: 8, entityId: "msg-retry-assistant" },
      }),
    );
    await settle();

    expect(app.sendInput).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        intent: expect.objectContaining({
          sourceCommandId: "cmd-1",
          provenance: {
            sourceCommandId: "cmd-original",
            queueItemId: "queue-original",
            clientId: "client-original",
          },
        }),
      }),
    );
  });

  it("goal retry preserves sendGoalCommand kind", async () => {
    const app = makeApp({
      getMode: vi.fn().mockReturnValue("plan"),
      setTarget: vi.fn().mockResolvedValue({
        targetID: "g1",
        objective: "goal",
        status: "active",
      }),
    });
    const record = makeRecord({ app });
    const host = makeHost(record, {
      resolveRowActionTarget: () => ({
        ok: true,
        action: "retryTurn",
        row: {} as never,
        messageId: "msg-goal-assistant",
        editTarget: {
          entityId: "msg-goal-user",
          productTurnId: "turn-goal",
          transcriptMessageId: "msg-goal-user",
          coveredByStableCompact: false,
          intent: {
            kind: "sendGoalCommand",
            text: "goal",
            sourceCommandId: "cmd-goal-original",
          },
        },
      }),
    });

    await new V4CommandExecutor(host).execute(
      envelope("retryTurn", {
        target: { rowId: 6, entityId: "msg-goal-assistant" },
      }),
    );

    expect(app.setTarget).toHaveBeenCalledWith(
      expect.objectContaining({
        objective: "goal",
        intent: expect.objectContaining({
          kind: "sendGoalCommand",
          sourceCommandId: "cmd-1",
        }),
      }),
    );
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("Retry rejection before branch cut when model is unavailable", async () => {
    const app = makeApp({ listModels: () => [] });
    const record = makeRecord({ app });
    const host = makeHost(record, {
      getMessageIdForRow: () => "msg-assistant",
      resolveRowActionTarget: () => ({
        ok: true,
        action: "retryTurn",
        row: {} as never,
        messageId: "msg-assistant",
        editTarget: {
          entityId: "user-entity-7",
          productTurnId: "turn-7",
          transcriptMessageId: "msg-user",
          coveredByStableCompact: false,
          intent: {
            kind: "sendText",
            text: "original question",
            modelSelection: { providerId: "missing-provider", modelId: "missing-model" },
          },
        },
      }),
    });

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("retryTurn", { target: { rowId: 7, entityId: "entity-7" } }),
      ),
    ).rejects.toMatchObject({ reasonCode: "modelUnavailable" });

    expect(app.runtime.rewindConversationToMessage).not.toHaveBeenCalled();
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("After the retry preflight passes, the Registry changes are still submitted as replacement input.", async () => {
    const selection = { providerId: "user-provider", modelId: "user-model" };
    const listModels = vi
      .fn()
      .mockReturnValueOnce([{ ref: selection }])
      .mockReturnValue([]);
    const app = makeApp({ listModels });
    const record = makeRecord({ app });
    const host = makeHost(record, {
      resolveRowActionTarget: () => ({
        ok: true,
        action: "retryTurn",
        row: {} as never,
        messageId: "msg-assistant",
        editTarget: {
          entityId: "user-entity-7",
          productTurnId: "turn-7",
          transcriptMessageId: "msg-user",
          coveredByStableCompact: false,
          intent: { kind: "sendText", text: "retry content that must be preserved", modelSelection: selection },
        },
      }),
    });

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("retryTurn", { target: { rowId: 7, entityId: "entity-7" } }),
      ),
    ).resolves.toBeUndefined();

    expect(listModels).toHaveBeenCalledTimes(1);
    expect(app.runtime.rewindConversationToMessage).toHaveBeenCalledTimes(1);
    expect(app.sendInput).toHaveBeenCalledTimes(1);
  });

  it("The original text given by canonical resolver is resent after rewind", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const resolveOrder: string[] = [];
    const host = makeHost(record, {
      getMessageIdForRow: (_s, rowId) => (rowId === 5 ? "msg-b" : null),
      resolveTurnUserPrompt: async (_s, messageId) => {
        resolveOrder.push("resolve");
        return messageId === "msg-b" ? "original question" : null;
      },
    });
    app.runtime.rewindConversationToMessage.mockImplementation(async () => {
      resolveOrder.push("rewind");
      return { strategy: RewindStrategy.ActiveChain };
    });

    await new V4CommandExecutor(host).execute(
      envelope("retryTurn", { target: { rowId: 5, entityId: "entity-5" } }),
    );
    await settle();

    // The canonical intent has been given by the projection resolver before truncation, and the raw transcript text is no longer read back.
    expect(resolveOrder).toEqual(["rewind"]);
    expect(app.runtime.rewindConversationToMessage).toHaveBeenCalledWith(
      expect.objectContaining({ targetMessageId: "user-msg-b" }),
    );
    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "original question" },
      expect.objectContaining({ inputId: "cmd-1" }),
    );
  });

  it("canonical cause cannot be parsed: directly rejected without truncation", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record, {
      resolveRowActionTarget: () => ({
        ok: false,
        status: "rejected",
        reasonCode: "guard.actionUnavailable",
      }),
    });

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("retryTurn", { target: { rowId: 5, entityId: "entity-5" } }),
      ),
    ).rejects.toThrow(V4RetryTargetNotLatestError);
    expect(app.runtime.rewindConversationToMessage).not.toHaveBeenCalled();
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("The handler does not reject activeAbortController twice, but enters the execution path after resolver authorization.", async () => {
    const record = makeRecord({ activeAbortController: new AbortController() });
    const host = makeHost(record, { getMessageIdForRow: () => "msg-b" });
    await expect(
      new V4CommandExecutor(host).execute(
        envelope("retryTurn", { target: { rowId: 5, entityId: "entity-5" } }),
      ),
    ).resolves.toBeUndefined();
    expect(record.app.runtime.rewindConversationToMessage).toHaveBeenCalledWith(
      expect.objectContaining({ targetMessageId: "user-msg-b" }),
    );
    expect(record.app.sendInput).toHaveBeenCalled();
  });

  it("Non-last round of assistant retry is directly rejected without parsing the original text or rewinding it.", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const resolveTurnUserPrompt = vi.fn().mockResolvedValue("history question");
    const host = makeHost(record, {
      getMessageIdForRow: () => "msg-old",
      isLatestRetryAssistantRow: () => false,
      resolveTurnUserPrompt,
    } as Partial<V4CommandCoreHost>);

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("retryTurn", { target: { rowId: 5, entityId: "entity-5" } }),
      ),
    ).rejects.toThrow(V4RetryTargetNotLatestError);
    expect(resolveTurnUserPrompt).not.toHaveBeenCalled();
    expect(app.runtime.rewindConversationToMessage).not.toHaveBeenCalled();
    expect(app.sendInput).not.toHaveBeenCalled();
  });
});

describe("v4 Task3 canonical edit disposition", () => {
  it("After goal edit rewind, the goal command is still executed and destination ACK is returned.", async () => {
    const app = makeApp({
      getMode: vi.fn().mockReturnValue("plan"),
      setTarget: vi.fn().mockResolvedValue({
        targetID: "g1",
        objective: "new goal",
        status: "active",
      }),
    });
    const record = makeRecord({ app });
    const host = makeHost(record, {
      resolveRowActionTarget: () => ({
        ok: true,
        action: "editUserQuery",
        row: {} as never,
        editTarget: {
          entityId: "msg-goal",
          productTurnId: "turn-goal",
          transcriptMessageId: "msg-goal",
          coveredByStableCompact: false,
          intent: {
            kind: "sendGoalCommand",
            text: "old goal",
            sourceCommandId: "cmd-old-goal",
          },
        },
      }),
    });

    const result = await new V4CommandExecutor(host).execute(
      envelope("editUserQuery", {
        target: { rowId: 7, entityId: "msg-goal" },
        newText: "new goal",
      }),
    );

    expect(app.runtime.rewindConversationToMessage).toHaveBeenCalledWith(
      expect.objectContaining({ targetMessageId: "msg-goal" }),
    );
    expect(app.setTarget).toHaveBeenCalledWith(
      expect.objectContaining({
        objective: "new goal",
        intent: expect.objectContaining({
          kind: "sendGoalCommand",
          sourceCommandId: "cmd-1",
        }),
      }),
    );
    expect(app.sendInput).not.toHaveBeenCalled();
    expect(result).toEqual({
      type: "editUserQuery",
      disposition: "rewind",
      sessionId: "s1",
    });
  });

  it("compact-covered latest edit rewinds in the original session and never starts a child", async () => {
    const parentApp = makeApp();
    const childApp = makeApp({ sessionId: "s-child" });
    const parent = makeRecord({ app: parentApp });
    const child = makeRecord({ app: childApp });
    const records = new Map([
      ["s1", parent],
      ["s-child", child],
    ]);
    const forkConversationBeforeInput = vi.fn().mockResolvedValue({
      forkedSessionId: "s-child",
    });
    const host = makeHost(parent, {
      getRecord: (sessionId) => records.get(sessionId),
      forkConversationBeforeInput,
      resolveRowActionTarget: () => ({
        ok: true,
        action: "editUserQuery",
        row: {} as never,
        editTarget: {
          entityId: "msg-user",
          productTurnId: "turn-product",
          transcriptMessageId: "msg-user",
          coveredByStableCompact: true,
          intent: {
            kind: "sendText",
            text: "old text",
            sourceCommandId: "cmd-old",
          },
        },
      }),
    });

    const result = await new V4CommandExecutor(host).execute(
      envelope("editUserQuery", {
        target: { rowId: 7, entityId: "msg-user" },
        newText: "edited in parent",
      }),
    );
    await settle();

    expect(forkConversationBeforeInput).not.toHaveBeenCalled();
    expect(parentApp.runtime.rewindConversationToMessage).toHaveBeenCalledWith(
      expect.objectContaining({ targetMessageId: "msg-user" }),
    );
    expect(parentApp.sendInput).toHaveBeenCalledWith(
      { text: "edited in parent" },
      expect.objectContaining({ inputId: "cmd-1" }),
    );
    expect(childApp.sendInput).not.toHaveBeenCalled();
    expect(result).toEqual({
      type: "editUserQuery",
      disposition: "rewind",
      sessionId: "s1",
    });
  });

  it("compact edit ignores legacy child failure hooks", async () => {
    const parent = makeRecord({ app: makeApp() });
    const childApp = makeApp({ sessionId: "s-child" });
    const child = makeRecord({
      app: childApp,
      restoreWarning: { message: "model unavailable", type: "model" },
    });
    const recordForkStartFailure = vi.fn().mockResolvedValue(undefined);
    const host = makeHost(parent, {
      getRecord: (sessionId) => (sessionId === "s1" ? parent : child),
      forkConversationBeforeInput: vi.fn().mockResolvedValue({ forkedSessionId: "s-child" }),
      recordForkStartFailure,
      resolveRowActionTarget: () => ({
        ok: true,
        action: "editUserQuery",
        row: {} as never,
        editTarget: {
          entityId: "msg-user",
          productTurnId: "turn-product",
          transcriptMessageId: "msg-user",
          coveredByStableCompact: true,
          intent: { kind: "sendText", text: "old", sourceCommandId: "cmd-old" },
        },
      }),
    });

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("editUserQuery", {
          target: { rowId: 7, entityId: "msg-user" },
          newText: "edited",
        }),
      ),
    ).resolves.toEqual({
      type: "editUserQuery",
      disposition: "rewind",
      sessionId: "s1",
    });
    expect(parent.app.sendInput).toHaveBeenCalled();
    expect(childApp.sendInput).not.toHaveBeenCalled();
    expect(recordForkStartFailure).not.toHaveBeenCalled();
  });
});

describe("v4 native forkAssistant", () => {
  const stableTarget = {
    productTurnId: "turn-product-1",
    transcriptTurnId: "turn-runtime-1",
    orderedMessageIds: ["msg-user", "msg-tool", "msg-c"],
    boundaryMessageId: "msg-c",
  };
  const goalBoundary = { kind: "none" as const };

  it("PV4-08: The analysis is stable when running, logical turn, and then conversation-only fork.", async () => {
    const record = makeRecord();
    record.activeAbortController = new AbortController();
    const info = vi.fn();
    const resolveStableForkTarget = vi
      .fn()
      .mockResolvedValue({ ok: true, target: stableTarget, goalBoundary });
    const forkStableConversation = vi.fn().mockResolvedValue({ forkedSessionId: "s-fork" });
    const host = makeHost(record, {
      resolveStableForkTarget,
      forkStableConversation,
      logger: { info },
    });

    const result = await new V4CommandExecutor(host).execute(
      envelope("forkAssistant", { target: { rowId: 3, entityId: "entity-3" } }),
    );
    expect(resolveStableForkTarget).toHaveBeenCalledWith("s1", 3);
    expect(forkStableConversation).toHaveBeenCalledWith("s1", {
      target: stableTarget,
      goalBoundary,
      sourceCommandId: "cmd-1",
      revisionAtDecision: 0,
    });
    expect(result).toEqual({ type: "forkAssistant", sessionId: "s-fork" });
    expect(info).toHaveBeenCalledWith(
      "v4 forkAssistant completed",
      expect.objectContaining({
        childSessionId: "s-fork",
        clientId: "client-new",
        commandId: "cmd-1",
        event: "conversation.command.fork_assistant.completed",
        parentSessionId: "s1",
        revisionAtDecision: 0,
        sessionId: "s1",
        status: "completed",
        targetBoundaryMessageId: "msg-c",
        targetEntityId: "entity-3",
        targetRowId: 3,
        traceId: "trace-1",
      }),
    );
  });

  it("With targetCwd: transparently passed to the host fork as is, ACK points to the child returned by the host", async () => {
    const record = makeRecord();
    const forkStableConversation = vi.fn().mockResolvedValue({ forkedSessionId: "ses_wt_child" });
    const host = makeHost(record, {
      resolveStableForkTarget: vi
        .fn()
        .mockResolvedValue({ ok: true, target: stableTarget, goalBoundary }),
      forkStableConversation,
    });
    const targetCwd = {
      cwd: "/Users/dev/.pixcode/worktrees/3f2a/project",
      childSessionId: "ses_wt_child",
      worktreeCreation: {
        path: "/Users/dev/.pixcode/worktrees/3f2a/project",
        sha: "9e6d2f72d4",
        ref: null,
        output: "",
      },
    };

    const result = await new V4CommandExecutor(host).execute(
      envelope("forkAssistant", {
        target: { rowId: 3, entityId: "entity-3" },
        targetCwd,
      }),
    );
    expect(forkStableConversation).toHaveBeenCalledWith("s1", {
      target: stableTarget,
      goalBoundary,
      sourceCommandId: "cmd-1",
      revisionAtDecision: 0,
      targetCwd,
    });
    expect(result).toEqual({ type: "forkAssistant", sessionId: "ses_wt_child" });
  });

  it("Without targetCwd: The targetCwd key does not appear in the host parameters", async () => {
    const record = makeRecord();
    const forkStableConversation = vi.fn().mockResolvedValue({ forkedSessionId: "s-fork" });
    const host = makeHost(record, {
      resolveStableForkTarget: vi
        .fn()
        .mockResolvedValue({ ok: true, target: stableTarget, goalBoundary }),
      forkStableConversation,
    });
    await new V4CommandExecutor(host).execute(
      envelope("forkAssistant", { target: { rowId: 3, entityId: "entity-3" } }),
    );
    expect(forkStableConversation.mock.calls[0]?.[1]).not.toHaveProperty("targetCwd");
  });

  it("When the target is streaming/interrupted/intermediate segment, it is rejected by stable resolver reasonCode", async () => {
    const record = makeRecord();
    const info = vi.fn();
    const forkStableConversation = vi.fn();
    const host = makeHost(record, {
      logger: { info },
      resolveStableForkTarget: async () => ({
        ok: false,
        reasonCode: "guard.forkTargetNotStable",
      }),
      forkStableConversation,
    });
    await expect(
      new V4CommandExecutor(host).execute(
        envelope("forkAssistant", {
          target: { rowId: 3, entityId: "entity-3" },
        }),
      ),
    ).rejects.toMatchObject({ reasonCode: "guard.forkTargetNotStable" });
    expect(forkStableConversation).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalledWith("v4 forkAssistant completed", expect.anything());
  });

  it("Do not fall back to legacy bridge with ensureNoActiveTurn when stable fork capability is missing", async () => {
    const record = makeRecord();
    const host = makeHost(record, {
      resolveStableForkTarget: async () => ({ ok: true, target: stableTarget, goalBoundary }),
    });
    await expect(
      new V4CommandExecutor(host).execute(
        envelope("forkAssistant", {
          target: { rowId: 3, entityId: "entity-3" },
        }),
      ),
    ).rejects.toThrow("forkStableConversation");
  });
});

describe("v4 native applyFileRewind", () => {
  it("After rowId is parsed to the same turn messageIds, only workspace file rewind is executed.", async () => {
    const app = makeApp({
      runtime: {
        applyWorkspaceFileRewind: vi.fn().mockResolvedValue({
          applied: true,
          response: "Rewound 2 files from summary checkpoints.",
          preview: {
            canApply: true,
            safeFiles: [
              {
                action: "restore",
                operationCount: 1,
                path: "/work/src/a.ts",
                toolNames: ["Edit"],
              },
            ],
            unsafeFiles: [],
            ignoredFiles: [],
          },
        }),
      },
    });
    const record = makeRecord({ app });
    const host = makeHost(record, {
      getMessageIdsForTurnRow: (sessionId, rowId) =>
        sessionId === "s1" && rowId === 3 ? ["msg-a1", "msg-a2"] : [],
    });

    const result = await new V4CommandExecutor(host).execute(
      envelope("applyFileRewind", {
        target: { rowId: 3, entityId: "entity-3" },
      }),
    );

    expect(app.runtime.applyWorkspaceFileRewind).toHaveBeenCalledWith({
      targetMessageIds: ["msg-a1", "msg-a2"],
      targetTurnId: "turn-3",
    });
    expect(app.submitPrompt).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      type: "applyFileRewind",
      applied: true,
      response: "Rewound 2 files from summary checkpoints.",
    });
  });

  it("handler does not press activeAbortController and refuses resolver for the second time to revoke the authorized file.", async () => {
    const app = makeApp({
      runtime: {
        applyWorkspaceFileRewind: vi.fn().mockResolvedValue({
          applied: false,
          response: "no changes",
          preview: { canApply: false, safeFiles: [], unsafeFiles: [], ignoredFiles: [] },
        }),
      },
    });
    const record = makeRecord({
      app,
      activeAbortController: new AbortController(),
    });
    const host = makeHost(record, {
      getMessageIdsForTurnRow: () => ["msg-a1"],
    });

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("applyFileRewind", {
          target: { rowId: 3, entityId: "entity-3" },
        }),
      ),
    ).resolves.toMatchObject({ type: "applyFileRewind" });
    expect(app.runtime.applyWorkspaceFileRewind).toHaveBeenCalledTimes(1);
  });
});

it("history edit retains the original Gen UI snapshot with the changed text", async () => {
  const app = makeApp();
  const target = attachmentEditTarget();
  const genUiContext = [{ path: "/project/page.html", state: "ORIGINAL_STATE" }];
  const host = makeHost(makeRecord({ app }), {
    resolveRowActionTarget: () => ({
      ...target,
      editTarget: {
        ...target.editTarget,
        intent: { kind: "sendText", text: "Original", genUiContext },
      },
    }),
  });
  await new V4CommandExecutor(host).execute(
    envelope("editUserQuery", {
      target: { rowId: 7, entityId: "entity-7" },
      newText: "Changed",
    }),
  );
  await settle();
  expect(app.sendInput).toHaveBeenCalledWith(
    { text: "Changed" },
    expect.objectContaining({
      intent: expect.objectContaining({ genUiContext }),
    }),
  );
});
