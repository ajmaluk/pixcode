// L2: v4 native session management command group (renameSession / deleteSession) - verify semantic fidelity:
// rename direct drive core runtime.setCustomSessionTitle (titleSource=custom stickiness returns to core),
// delete = CLI closes the running instance after soft deletion, through the host.deleteSession transition hook.
// 08-phasing M4 completes the defined L2 layer (command → core call → state advancement, without going through the old protocol code).
import { describe, expect, it, vi } from "vitest";
import { SessionEventType } from "@pixcode/contracts";
import type { CommandEnvelope } from "@pixcode/shared/pixcode-protocol-v4";
import { V4CommandExecutor } from "../src/pixcode-protocol-v4/commands/executor.js";
import { V4SessionNotFoundError } from "../src/pixcode-protocol-v4/commands/record-access.js";
import type {
  V4CommandCoreHost,
  V4SessionRecordView,
} from "../src/pixcode-protocol-v4/commands/types.js";

const TRACE = { traceId: "trace-1", sessionId: "s1" };

function makeApp(overrides: Record<string, unknown> = {}) {
  return {
    sessionId: "s1",
    getModel: () => "provider-a/model-a",
    getMode: () => "build",
    close: vi.fn().mockResolvedValue(undefined),
    runtime: {
      setCustomSessionTitle: vi.fn().mockResolvedValue(undefined),
    },
    ...overrides,
  };
}

function makeRecord(
  overrides: Partial<V4SessionRecordView> & { app?: ReturnType<typeof makeApp> } = {},
): V4SessionRecordView {
  return {
    app: (overrides.app ?? makeApp()) as unknown as V4SessionRecordView["app"],
    traceContext: TRACE,
    workspace: { workspacePath: "/w" },
    persistence: "immediate",
    ...overrides,
  } as V4SessionRecordView;
}

function makeHost(
  record: V4SessionRecordView,
  hostOverrides: Partial<V4CommandCoreHost> = {},
): V4CommandCoreHost {
  return {
    getRecord: (id) => (id === "s1" ? record : undefined),
    waitForProjectionEventCommit: async () => {},
    ...hostOverrides,
  };
}

function envelope(type: string, payload: unknown, sessionId = "s1"): CommandEnvelope {
  return {
    type,
    payload,
    sessionId,
    commandId: "cmd-1",
    baseRevision: 0,
  } as unknown as CommandEnvelope;
}

describe("v4 native renameSession", () => {
  it("Positive path: direct drive runtime.setCustomSessionTitle, transparent transmission of title + session root traceContext", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    await new V4CommandExecutor(makeHost(record)).execute(
      envelope("renameSession", { title: "new title" }),
    );
    expect(app.runtime.setCustomSessionTitle).toHaveBeenCalledTimes(1);
    expect(app.runtime.setCustomSessionTitle).toHaveBeenCalledWith({
      title: "new title",
      // Semantic fidelity: traceContext = record transparently transmitted session root trace and must not be restarted midway.
      traceContext: TRACE,
    });
  });

  it("session does not exist: rejected (V4SessionNotFoundError)", async () => {
    const record = makeRecord();
    await expect(
      new V4CommandExecutor(makeHost(record)).execute(
        envelope("renameSession", { title: "x" }, "missing"),
      ),
    ).rejects.toThrow(V4SessionNotFoundError);
    expect(
      (record.app as unknown as ReturnType<typeof makeApp>).runtime.setCustomSessionTitle,
    ).not.toHaveBeenCalled();
  });
});

describe("v4 native deleteSession", () => {
  it("Positive path: semantics = deleteSession, closed via host.deleteSession hook", async () => {
    const record = makeRecord();
    const deleteSession = vi.fn().mockResolvedValue(undefined);
    await new V4CommandExecutor(makeHost(record, { deleteSession })).execute(
      envelope("deleteSession", {}),
    );
    expect(deleteSession).toHaveBeenCalledTimes(1);
    expect(deleteSession).toHaveBeenCalledWith("s1");
  });

  it("session does not exist: reject, and do not touch the deleteSession hook", async () => {
    const record = makeRecord();
    const deleteSession = vi.fn().mockResolvedValue(undefined);
    await expect(
      new V4CommandExecutor(makeHost(record, { deleteSession })).execute(
        envelope("deleteSession", {}, "missing"),
      ),
    ).rejects.toThrow(V4SessionNotFoundError);
    expect(deleteSession).not.toHaveBeenCalled();
  });

  it("deleteSession hook missing: explicit failure (closed cannot be downgraded silently)", async () => {
    const record = makeRecord();
    await expect(
      new V4CommandExecutor(makeHost(record)).execute(envelope("deleteSession", {})),
    ).rejects.toThrow(/deleteSession/);
  });
});

describe("v4 native createSession", () => {
  function makeCreateHost(record: V4SessionRecordView) {
    const createSessionRecord = vi.fn().mockImplementation(async () => {
      // Hook contract: record is created and registered (deferred draft), sessionId is returned.
      return { sessionId: "s1" };
    });
    const host = makeHost(record, { createSessionRecord });
    return { host, createSessionRecord };
  }

  it("Transparently transmit the session ID and additional directories reserved by the Host before creation", async () => {
    const record = makeRecord({ persistence: "deferred" });
    const { host, createSessionRecord } = makeCreateHost(record);
    await new V4CommandExecutor(host).execute(
      envelope(
        "createSession",
        { workspaceId: "/w", sessionId: "reserved", additionalDirectories: ["/b"] },
        "draft",
      ),
    );
    expect(createSessionRecord).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: "reserved", additionalDirectories: ["/b"] }),
    );
  });

  it("Managed worktree: transparently transmit cwd, record the first round of disk placement such as worktreeCreation (docs/git/worktree.md §6.6.4)", async () => {
    const recordPendingWorktreeCreation = vi.fn();
    const app = makeApp({
      runtime: { setCustomSessionTitle: vi.fn(), recordPendingWorktreeCreation },
    });
    const record = makeRecord({ app, persistence: "deferred" });
    const { host, createSessionRecord } = makeCreateHost(record);
    const worktreeCreation = {
      path: "/wt/3f2a/project",
      sha: "9e6d2f72d4",
      ref: "origin/main",
      output: "HEAD is now at 9e6d2f7\n",
    };
    await new V4CommandExecutor(host).execute(
      envelope(
        "createSession",
        { workspaceId: "/w", cwd: "/wt/3f2a/project", worktreeCreation },
        "draft",
      ),
    );
    expect(createSessionRecord).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: "/w", cwd: "/wt/3f2a/project" }),
    );
    expect(recordPendingWorktreeCreation).toHaveBeenCalledWith(worktreeCreation);
  });

  it("worktreeCreation missing cwd: reject before creating record", async () => {
    const record = makeRecord({ persistence: "deferred" });
    const { host, createSessionRecord } = makeCreateHost(record);
    await expect(
      new V4CommandExecutor(host).execute(
        envelope(
          "createSession",
          {
            workspaceId: "/w",
            worktreeCreation: { path: "/wt", sha: "abc", ref: null, output: "" },
          },
          "draft",
        ),
      ),
    ).rejects.toThrow(/worktreeCreation requires cwd/);
    expect(createSessionRecord).not.toHaveBeenCalled();
  });

  it("No firstInput: only create draft record (deferred), no turn", async () => {
    const app = makeApp({ sendInput: vi.fn() });
    const record = makeRecord({ app, persistence: "deferred" });
    const { host, createSessionRecord } = makeCreateHost(record);

    const result = await new V4CommandExecutor(host).execute(
      envelope("createSession", { workspaceId: "/w" }, "draft"),
    );
    expect(createSessionRecord).toHaveBeenCalledWith({ workspaceId: "/w" });
    expect(result).toEqual({ type: "createSession", sessionId: "s1" });
    // Draft semantics: No first input does not improve persistence and does not trigger core input.
    expect(record.persistence).toBe("deferred");
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("requests isolated permission persistence before returning a group session", async () => {
    const record = makeRecord({ app: makeApp(), persistence: "deferred" });
    const { host, createSessionRecord } = makeCreateHost(record);
    await new V4CommandExecutor(host).execute(
      envelope("createSession", { workspaceId: "/w", permissionScope: "session" }, "group-draft"),
    );
    expect(createSessionRecord).toHaveBeenCalledWith({
      workspaceId: "/w",
      permissionScope: "session",
    });
  });

  it("Transparently transmit MCP runtime configuration when creating draft record", async () => {
    const record = makeRecord({ app: makeApp(), persistence: "deferred" });
    const { host, createSessionRecord } = makeCreateHost(record);
    const mcpServers = [{ name: "docs", command: "node", args: ["server.js"], env: [] }];

    await new V4CommandExecutor(host).execute(
      envelope("createSession", { workspaceId: "/w", mcpServers }, "draft-mcp"),
    );

    expect(createSessionRecord).toHaveBeenCalledWith({ workspaceId: "/w", mcpServers });
  });

  it("Guarded configuration failure will clean new drafts and not execute the first input", async () => {
    const sendInput = vi.fn();
    const deleteSession = vi.fn(async () => {});
    const app = makeApp({
      sendInput,
      runtime: {
        getSessionModelSelection: () => {
          throw new Error("config unavailable");
        },
      },
    });
    const record = makeRecord({ app, persistence: "deferred" });
    const { host } = makeCreateHost(record);
    host.deleteSession = deleteSession;
    await expect(
      new V4CommandExecutor(host).execute(
        envelope(
          "createSession",
          {
            workspaceId: "/w",
            config: { mode: "guarded" },
            firstInput: { text: "do work", mode: "guarded" },
          },
          "draft",
        ),
      ),
    ).rejects.toThrow("config unavailable");
    expect(deleteSession).toHaveBeenCalledWith("s1");
    expect(sendInput).not.toHaveBeenCalled();
  });

  it("Transparently transmit the Off-Peak tool surface flag when creating a draft record (D49: v4 is the actual creation path of a new session on the desktop)", async () => {
    const record = makeRecord({ app: makeApp(), persistence: "deferred" });
    const { host, createSessionRecord } = makeCreateHost(record);

    await new V4CommandExecutor(host).execute(
      envelope("createSession", { workspaceId: "/w", offPeakToolEnabled: true }, "draft-offpeak"),
    );

    expect(createSessionRecord).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: "/w", offPeakToolEnabled: true }),
    );
  });

  it("With firstInput: Submit via native prompt turn (draft promotion + inputId=commandId anchor)", async () => {
    const app = makeApp({
      sendInput: vi.fn().mockImplementation(async (_input, options) => {
        options?.onTurnStartedObserved?.({
          id: "event-started",
          type: SessionEventType.TurnStarted,
          payload: { messageId: "msg-event-started" },
        });
        return {};
      }),
    });
    const record = makeRecord({ app, persistence: "deferred" });
    const admitInputCommand = vi.fn().mockResolvedValue({ sourceCommandId: "cmd-1" });
    const cancelInputCommand = vi.fn().mockResolvedValue(undefined);
    const { host } = makeCreateHost(record);
    host.admitInputCommand = admitInputCommand;
    host.cancelInputCommand = cancelInputCommand;

    const command = envelope(
      "createSession",
      {
        workspaceId: "/w",
        firstInput: {
          text: "first message",
          modelSelection: {
            providerId: "provider-a",
            modelId: "model-a",
            options: { reasoningLevel: "high" },
          },
          mode: "build",
          planEnabled: true,
        },
      },
      "draft",
    );
    const result = await new V4CommandExecutor(host).execute(command);
    expect(result).toEqual({
      type: "createSession",
      sessionId: "s1",
      input: {
        delivery: "startNow",
        inputId: "cmd-1",
      },
    });
    expect(admitInputCommand).toHaveBeenCalledWith(
      command,
      "s1",
      expect.objectContaining({ queueItemId: "queue_cmd-1" }),
    );
    // Same write path as sendText: draft improves semantics for free.
    expect(record.persistence).toBe("immediate");
    expect(app.sendInput).toHaveBeenCalledWith(
      { text: "first message" },
      expect.objectContaining({
        inputId: "cmd-1",
        queryId: "cmd-1",
        intent: expect.objectContaining({
          modelSelection: {
            providerId: "provider-a",
            modelId: "model-a",
            options: { reasoningLevel: "high" },
          },
          mode: "build",
          planEnabled: true,
        }),
      }),
    );
    expect(admitInputCommand.mock.invocationCallOrder[0]).toBeLessThan(
      app.sendInput.mock.invocationCallOrder[0]!,
    );
    expect(cancelInputCommand).not.toHaveBeenCalled();
  });

  it("firstInput rejects before creating record when both body and attachments are empty", async () => {
    const app = makeApp({ sendInput: vi.fn() });
    const record = makeRecord({ app, persistence: "deferred" });
    const { host, createSessionRecord } = makeCreateHost(record);

    await expect(
      new V4CommandExecutor(host).execute(
        envelope(
          "createSession",
          { workspaceId: "/w", firstInput: { text: "  ", attachments: [] } },
          "draft",
        ),
      ),
    ).rejects.toMatchObject({ reasonCode: "proto.invalidPayload" });
    expect(createSessionRecord).not.toHaveBeenCalled();
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("FirstInput failed to start: keep the original error and close durable admission as canceled", async () => {
    // The initial model is not in the Worker Registry: shared model access with sendText, rejected with modelUnavailable before Core modeling.
    const app = makeApp({ sendInput: vi.fn(), listModels: () => [] });
    const record = makeRecord({ app, persistence: "deferred" });
    const admitInputCommand = vi.fn().mockResolvedValue({ sourceCommandId: "cmd-1" });
    const cancelInputCommand = vi.fn().mockRejectedValue(new Error("ledger unavailable"));
    const warn = vi.fn();
    const { host } = makeCreateHost(record);
    host.admitInputCommand = admitInputCommand;
    host.cancelInputCommand = cancelInputCommand;
    host.logger = { warn };

    await expect(
      new V4CommandExecutor(host).execute(
        envelope("createSession", { workspaceId: "/w", firstInput: { text: "first input" } }, "draft"),
      ),
    ).rejects.toMatchObject({ reasonCode: "modelUnavailable" });
    expect(cancelInputCommand).toHaveBeenCalledWith(
      "s1",
      "queue_cmd-1",
      "fault.command.inputRejected",
    );
    expect(warn).toHaveBeenCalledWith(
      "v4 createSession first input cancellation failed",
      expect.objectContaining({
        inputError: expect.stringContaining("does not exist in Provider Registry"),
        queueItemId: "queue_cmd-1",
      }),
    );
    expect(record.persistence).toBe("deferred");
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("Record creation failed: the error is thrown as it is (the record has been self-cleaned and semi-initialized in the hook)", async () => {
    const record = makeRecord();
    const host = makeHost(record, {
      createSessionRecord: vi.fn().mockRejectedValue(new Error("model seed failed")),
    });
    await expect(
      new V4CommandExecutor(host).execute(
        envelope("createSession", { workspaceId: "/w" }, "draft"),
      ),
    ).rejects.toThrow("model seed failed");
  });

  it("Missing hook: incomplete binder wiring fails directly (no silent downgrade)", async () => {
    await expect(
      new V4CommandExecutor(makeHost(makeRecord())).execute(
        envelope("createSession", { workspaceId: "/w" }, "draft"),
      ),
    ).rejects.toThrow(/createSessionRecord/);
  });
});
