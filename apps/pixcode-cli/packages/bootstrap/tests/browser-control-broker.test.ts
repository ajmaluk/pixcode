import { describe, expect, it, vi } from "vitest";
import { pixcodeProtocolMethods } from "@pixcode/shared";
import { createProtocolBrowserControlBroker } from "../src/pixcode-protocol/browser-control-broker.js";
import type { PixCodeProtocolAgentServerContext } from "../src/pixcode-protocol/server-types.js";

const IAB_DESCRIPTOR = {
  id: "iab-runtime-1",
  generation: 1,
  type: "iab" as const,
  name: "PixCode In-app Browser",
  capabilities: {
    browser: [{ id: "visibility", description: "Browser visibility control" }],
    tab: [{ id: "cdp", description: "Controlled CDP commands" }],
  },
};

function createContext(
  requestClient: ReturnType<typeof vi.fn>,
  options: {
    deliveryKind?: "desktop-continuous" | "web-remote-replayable";
    remoteSessionId?: string;
    sessionId?: string;
    workspaceIdentity?: string;
    workspaceKey?: string;
    workspacePath?: string;
  } = {},
): PixCodeProtocolAgentServerContext {
  const sessionId = options.sessionId ?? "sess-1";
  const workspacePath = options.workspacePath ?? "/repo";
  return {
    requestClient,
    sessions: new Map([
      [
        sessionId,
        {
          deliveryKind: options.deliveryKind,
          workspace: {
            workspaceKey: options.workspaceKey ?? workspacePath,
            workspacePath,
            ...(options.workspaceIdentity ? { workspaceIdentity: options.workspaceIdentity } : {}),
            ...(options.remoteSessionId ? { remoteSessionId: options.remoteSessionId } : {}),
          },
        },
      ],
    ]),
  } as unknown as PixCodeProtocolAgentServerContext;
}

describe("createProtocolBrowserControlBroker", () => {
  it("list sends the complete remote workspace context and unpacks the descriptor array", async () => {
    const requestClient = vi.fn(async () => ({ browsers: [IAB_DESCRIPTOR] }));
    const context = createContext(requestClient, {
      deliveryKind: "web-remote-replayable",
      remoteSessionId: "remote-session-1",
      workspaceIdentity: "ssh://host/repo",
      remoteSessionId: "remote-session-1",
      // Even if the old workspaceKey in the record is wrong, it must be recalculated according to the unified formula.
      workspaceKey: "legacy-path-only-key",
      workspacePath: "/repo",
    });
    const broker = createProtocolBrowserControlBroker(context);
    const abortController = new AbortController();

    const result = await broker.list({
      sessionId: "sess-1",
      turnId: "turn-1",
      signal: abortController.signal,
    });

    expect(result).toEqual([IAB_DESCRIPTOR]);
    expect(requestClient).toHaveBeenCalledTimes(1);
    const [method, params, , requestOptions] = requestClient.mock.calls[0];
    expect(method).toBe(pixcodeProtocolMethods.interactionBrowserList);
    expect(params).toMatchObject({
      sessionId: "sess-1",
      turnId: "turn-1",
      workspaceKey: "ssh://host/repo",
      workspacePath: "/repo",
      workspaceIdentity: "ssh://host/repo",
      clientMode: "web-remote-replayable",
      sessionContext: "live",
    });
    expect((params as { requestId: string }).requestId).toBeTruthy();
    expect(requestOptions).toMatchObject({ signal: abortController.signal });
  });

  it("execute runs through browserId, turnId, command, signal and trace", async () => {
    const requestClient = vi.fn(async () => ({
      ok: true,
      image: { base64: "iVBOR", mimeType: "image/png" as const },
      elapsedMs: 7,
    }));
    const context = createContext(requestClient);
    const broker = createProtocolBrowserControlBroker(context);
    const abortController = new AbortController();

    const result = await broker.execute({
      browserId: "iab-runtime-1",
      browserGeneration: 1,
      sessionId: "sess-1",
      command: { method: "screenshot" },
      traceContext: {
        traceId: "trace-1" as never,
        turnId: "turn-from-trace" as never,
      },
      signal: abortController.signal,
    });

    const [method, params, , requestOptions] = requestClient.mock.calls[0];
    expect(method).toBe(pixcodeProtocolMethods.interactionBrowserExecute);
    expect(params).toMatchObject({
      browserId: "iab-runtime-1",
      browserGeneration: 1,
      sessionId: "sess-1",
      turnId: "turn-from-trace",
      workspaceKey: "/repo",
      workspacePath: "/repo",
      clientMode: "desktop-continuous",
      sessionContext: "live",
      command: { method: "screenshot" },
    });
    expect(requestOptions).toMatchObject({
      signal: abortController.signal,
      trace: { traceId: "trace-1" },
    });
    expect(result.ok).toBe(true);
    expect(result.image?.base64).toBe("iVBOR");
  });

  it("execute keeps the navigate command as it is and gives priority to explicit turnId", async () => {
    const requestClient = vi.fn(async () => ({ ok: true, elapsedMs: 1 }));
    const context = createContext(requestClient);
    const broker = createProtocolBrowserControlBroker(context);
    await broker.execute({
      browserId: "iab-runtime-1",
      browserGeneration: 1,
      sessionId: "sess-1",
      turnId: "explicit-turn",
      traceContext: {
        traceId: "trace-1" as never,
        turnId: "trace-turn" as never,
      },
      command: { method: "navigate", url: "https://x" },
    });
    const [, params] = requestClient.mock.calls[0];
    expect((params as { turnId: string }).turnId).toBe("explicit-turn");
    expect((params as { command: unknown }).command).toEqual({
      method: "navigate",
      url: "https://x",
    });
  });

  it("Do not send requests without isolation context to the client when the session does not exist", async () => {
    const requestClient = vi.fn();
    const context = {
      requestClient,
      sessions: new Map(),
    } as unknown as PixCodeProtocolAgentServerContext;
    const broker = createProtocolBrowserControlBroker(context);

    await expect(broker.list({ sessionId: "missing-session" })).rejects.toThrow(
      "Session is not active: missing-session",
    );
    expect(requestClient).not.toHaveBeenCalled();
  });

  it("AbortSignal sends backend cancelRequest instead of just canceling agent waiting", async () => {
    const requestClient = vi.fn(
      async (
        _method: string,
        params: { command?: { method?: string } },
        _schema: unknown,
        options?: { signal?: AbortSignal },
      ) => {
        if (params.command?.method === "cancelRequest") return { ok: true, elapsedMs: 0 };
        return await new Promise((_resolve, reject) => {
          options?.signal?.addEventListener("abort", () => reject(new Error("aborted")), {
            once: true,
          });
        });
      },
    );
    const broker = createProtocolBrowserControlBroker(createContext(requestClient));
    const controller = new AbortController();
    const pending = broker.execute({
      browserId: "iab-runtime-1",
      browserGeneration: 1,
      sessionId: "sess-1",
      command: { method: "getState" },
      signal: controller.signal,
    });
    await vi.waitFor(() => expect(requestClient).toHaveBeenCalledTimes(1));
    const originalParams = requestClient.mock.calls[0]![1] as { requestId: string };
    controller.abort();
    await expect(pending).rejects.toThrow("aborted");
    await vi.waitFor(() => expect(requestClient).toHaveBeenCalledTimes(2));
    expect(requestClient.mock.calls[1]![1]).toMatchObject({
      browserId: "iab-runtime-1",
      browserGeneration: 1,
      command: { method: "cancelRequest", requestId: originalParams.requestId },
    });
  });

  it("turnEnded/closeSession is only sent to the generation actually used by the session", async () => {
    const requestClient = vi.fn(async () => ({ ok: true, elapsedMs: 0 }));
    const broker = createProtocolBrowserControlBroker(createContext(requestClient));
    await broker.execute({
      browserId: "iab-runtime-1",
      browserGeneration: 9,
      sessionId: "sess-1",
      turnId: "turn-1",
      command: { method: "getState" },
    });
    await broker.turnEnded?.({ sessionId: "sess-1", turnId: "turn-1" });
    await broker.closeSession?.({ sessionId: "sess-1" });

    expect(
      requestClient.mock.calls.map(
        (call) => (call[1] as { command: { method: string } }).command.method,
      ),
    ).toEqual(["getState", "turnEnded", "closeSession"]);
    expect(requestClient.mock.calls.slice(1).map((call) => call[1])).toEqual([
      expect.objectContaining({
        browserGeneration: 9,
        command: { method: "turnEnded", turnId: "turn-1" },
      }),
      expect.objectContaining({ browserGeneration: 9, command: { method: "closeSession" } }),
    ]);
  });

  // Root cause (2026-09-30): The sessionId of dwf actor is not a client session, requireSession is thrown directly
  // `Session is not active: sess_dwf-…`, every agent.browsers.* of the actor fails.
  describe("forChildSession（dwf actor）", () => {
    const CHILD = "sess_dwf-dwfrun-1-actor_1_1";

    it("The child session uses its own sessionId to issue tab ownership, and the workspace and clientMode take the parent session.", async () => {
      const requestClient = vi.fn(async () => ({ browsers: [IAB_DESCRIPTOR] }));
      const context = createContext(requestClient, {
        deliveryKind: "web-remote-replayable",
        remoteSessionId: "remote-session-1",
        workspaceIdentity: "ssh://host/repo",
        workspacePath: "/repo",
      });
      const broker = createProtocolBrowserControlBroker(context);
      const child = broker.forChildSession?.({
        childSessionId: CHILD,
        parentSessionId: "sess-1",
      });
      expect(child).toBeDefined();

      await child!.list({ sessionId: CHILD, turnId: "turn-a" });

      expect(requestClient.mock.calls[0]![1]).toMatchObject({
        sessionId: CHILD,
        turnId: "turn-a",
        workspaceKey: "ssh://host/repo",
        workspacePath: "/repo",
        workspaceIdentity: "ssh://host/repo",
        remoteSessionId: "remote-session-1",
        clientMode: "web-remote-replayable",
      });
    });

    it("The registration is visible to another broker instance in the same context (node_repl traffic goes through the process-level instance)", async () => {
      const requestClient = vi.fn(async () => ({ browsers: [IAB_DESCRIPTOR] }));
      const context = createContext(requestClient);
      const appBroker = createProtocolBrowserControlBroker(context);
      const processBroker = createProtocolBrowserControlBroker(context);
      appBroker.forChildSession?.({ childSessionId: CHILD, parentSessionId: "sess-1" });

      await processBroker.list({ sessionId: CHILD });

      expect(requestClient.mock.calls[0]![1]).toMatchObject({ sessionId: CHILD });
    });

    it("Unregistered child sessions are still rejected, parent sessions are not guessed by id shape", async () => {
      const requestClient = vi.fn();
      const broker = createProtocolBrowserControlBroker(createContext(requestClient));

      await expect(broker.list({ sessionId: CHILD })).rejects.toThrow(
        `Session is not active: ${CHILD}`,
      );
      expect(requestClient).not.toHaveBeenCalled();
    });

    it("When the parent session is no longer available, the child session request fails and is not downgraded to a non-isolated context.", async () => {
      const requestClient = vi.fn();
      const context = createContext(requestClient);
      const broker = createProtocolBrowserControlBroker(context);
      const child = broker.forChildSession!({ childSessionId: CHILD, parentSessionId: "sess-1" });
      context.sessions.delete("sess-1");

      await expect(child.list({ sessionId: CHILD })).rejects.toThrow(
        "Session is not active: sess-1",
      );
      expect(requestClient).not.toHaveBeenCalled();
    });

    it("closeSession with closeTabs is sent to the browser used by the child session, and then deregistered", async () => {
      const requestClient = vi.fn(async () => ({ ok: true, elapsedMs: 0 }));
      const context = createContext(requestClient);
      const appBroker = createProtocolBrowserControlBroker(context);
      const processBroker = createProtocolBrowserControlBroker(context);
      const child = appBroker.forChildSession!({
        childSessionId: CHILD,
        parentSessionId: "sess-1",
      });
      // The actor's browser commands reach the process-level instance through node_repl, and the life cycle reaches the subport of the actor runtime.
      await processBroker.execute({
        browserId: "iab-runtime-1",
        browserGeneration: 4,
        sessionId: CHILD,
        turnId: "turn-a",
        command: { method: "newTab" },
      });
      await child.turnEnded?.({ sessionId: CHILD, turnId: "turn-a" });
      await child.closeSession?.({ sessionId: CHILD });

      expect(requestClient.mock.calls.slice(1).map((call) => call[1])).toEqual([
        expect.objectContaining({
          sessionId: CHILD,
          browserGeneration: 4,
          command: { method: "turnEnded", turnId: "turn-a" },
        }),
        expect.objectContaining({
          sessionId: CHILD,
          browserGeneration: 4,
          command: { method: "closeSession", closeTabs: true },
        }),
      ]);
      await expect(processBroker.list({ sessionId: CHILD })).rejects.toThrow(
        `Session is not active: ${CHILD}`,
      );
    });

    it("tabOwner parent (core Agent sub-agent): delivers the parent session sessionId and shares the tab with the conversation", async () => {
      const requestClient = vi.fn(async () => ({ browsers: [IAB_DESCRIPTOR] }));
      const context = createContext(requestClient, {
        deliveryKind: "web-remote-replayable",
        remoteSessionId: "remote-session-1",
        workspaceIdentity: "ssh://host/repo",
        workspacePath: "/repo",
      });
      const appBroker = createProtocolBrowserControlBroker(context);
      const processBroker = createProtocolBrowserControlBroker(context);
      appBroker.forChildSession!({
        childSessionId: CHILD,
        parentSessionId: "sess-1",
        tabOwner: "parent",
      });

      await processBroker.list({ sessionId: CHILD, turnId: "turn-a" });

      expect(requestClient.mock.calls[0]![1]).toMatchObject({
        sessionId: "sess-1",
        turnId: "turn-a",
        workspaceKey: "ssh://host/repo",
        remoteSessionId: "remote-session-1",
        clientMode: "web-remote-replayable",
      });
    });

    it("tabOwner parent: The child port life cycle is not sent to the desktop. The tab is handed over to the parent session for closure. After the revocation, the request will be rejected.", async () => {
      const requestClient = vi.fn(async () => ({ ok: true, elapsedMs: 0 }));
      const context = createContext(requestClient);
      const appBroker = createProtocolBrowserControlBroker(context);
      const processBroker = createProtocolBrowserControlBroker(context);
      const child = appBroker.forChildSession!({
        childSessionId: CHILD,
        parentSessionId: "sess-1",
        tabOwner: "parent",
      });
      await processBroker.execute({
        browserId: "iab-runtime-1",
        browserGeneration: 4,
        sessionId: CHILD,
        turnId: "turn-a",
        command: { method: "newTab" },
      });
      await child.turnEnded?.({ sessionId: CHILD, turnId: "turn-a" });
      await child.closeSession?.({ sessionId: CHILD });

      expect(requestClient).toHaveBeenCalledTimes(1);
      expect(requestClient.mock.calls[0]![1]).toMatchObject({ sessionId: "sess-1" });
      await expect(processBroker.list({ sessionId: CHILD })).rejects.toThrow(
        `Session is not active: ${CHILD}`,
      );

      await appBroker.turnEnded?.({ sessionId: "sess-1", turnId: "turn-p" });
      expect(requestClient.mock.calls[1]![1]).toMatchObject({
        sessionId: "sess-1",
        browserGeneration: 4,
        command: { method: "turnEnded", turnId: "turn-p" },
      });
    });

    it("Main session closeSession without closeTabs: you can come back to claim the same conversation afterward", async () => {
      const requestClient = vi.fn(async () => ({ ok: true, elapsedMs: 0 }));
      const broker = createProtocolBrowserControlBroker(createContext(requestClient));
      await broker.execute({
        browserId: "iab-runtime-1",
        browserGeneration: 4,
        sessionId: "sess-1",
        command: { method: "getState" },
      });
      await broker.closeSession?.({ sessionId: "sess-1" });

      expect(requestClient.mock.calls[1]![1]).toMatchObject({
        command: { method: "closeSession" },
      });
      expect(
        (requestClient.mock.calls[1]![1] as { command: Record<string, unknown> }).command,
      ).not.toHaveProperty("closeTabs");
    });
  });

  // Root cause (2026-09-30): The server creates an instance for node_repl broker and each app runtime, and the connection memory is stored separately.
  // One copy; node_repl's execute is recorded in the process-level instance, and runtime's turnEnded/closeSession is recorded in the app instance.
  // So it never reaches the desktop.
  it("Two instances of the same context share connection memory, and the life cycle can be sent to the browser used by the other instance.", async () => {
    const requestClient = vi.fn(async () => ({ ok: true, elapsedMs: 0 }));
    const context = createContext(requestClient);
    const processBroker = createProtocolBrowserControlBroker(context);
    const appBroker = createProtocolBrowserControlBroker(context);
    await processBroker.execute({
      browserId: "iab-runtime-1",
      browserGeneration: 2,
      sessionId: "sess-1",
      turnId: "turn-1",
      command: { method: "getState" },
    });
    await appBroker.turnEnded?.({ sessionId: "sess-1", turnId: "turn-1" });
    await appBroker.closeSession?.({ sessionId: "sess-1" });

    expect(
      requestClient.mock.calls.map(
        (call) => (call[1] as { command: { method: string } }).command.method,
      ),
    ).toEqual(["getState", "turnEnded", "closeSession"]);
  });
});

describe("Browser control resources are released after the runtime exits", () => {
  function setup() {
    const requestClient = vi.fn(async (..._args: unknown[]) => ({ ok: true, elapsedMs: 0 }));
    const context = createContext(requestClient, {
      workspaceIdentity: "ssh://example.com/repo",
      remoteSessionId: "remote-1",
      deliveryKind: "web-remote-replayable",
    });
    const isReady = vi.fn(() => true);
    context.sessionLifecycle = { isReady } as unknown as NonNullable<
      typeof context.sessionLifecycle
    >;
    const broker = createProtocolBrowserControlBroker(context);
    const use = (sessionId = "sess-1", browserId = "browser-1") =>
      broker.execute({
        sessionId,
        browserId,
        browserGeneration: 3,
        command: { method: "getState" },
      });
    const stop = () => {
      isReady.mockReturnValue(false);
      context.sessions.delete("sess-1");
    };
    return { requestClient, context, broker, use, stop };
  }

  it("stopping and after the active record is removed, the complete old route is still sent at the end of the round and closed; new requests are still rejected", async () => {
    const s = setup();
    await s.use();
    s.stop();
    await expect(s.broker.list({ sessionId: "sess-1" })).rejects.toThrow(
      "Session runtime is not ready",
    );
    await expect(s.use()).rejects.toThrow("Session runtime is not ready");
    await s.broker.turnEnded!({ sessionId: "sess-1", turnId: "turn-old" });
    await s.broker.closeSession!({ sessionId: "sess-1" });
    expect(s.requestClient.mock.calls.slice(1).map((call) => call[1])).toEqual([
      expect.objectContaining({
        sessionId: "sess-1",
        workspaceKey: "ssh://example.com/repo",
        remoteSessionId: "remote-1",
        clientMode: "web-remote-replayable",
        browserGeneration: 3,
        command: { method: "turnEnded", turnId: "turn-old" },
      }),
      expect.objectContaining({
        sessionId: "sess-1",
        workspaceKey: "ssh://example.com/repo",
        remoteSessionId: "remote-1",
        command: { method: "closeSession" },
      }),
    ]);
    s.requestClient.mockClear();
    await s.broker.closeSession!({ sessionId: "sess-1" });
    expect(s.requestClient).not.toHaveBeenCalled();
  });

  it("Cancel requests in transit and reuse the original route and target requestId, without querying the closed runtime", async () => {
    const s = setup();
    const controller = new AbortController();
    s.requestClient.mockImplementation(async (...args: unknown[]) => {
      const params = args[1] as { command: { method: string } };
      if (params.command.method === "cancelRequest") return { ok: true, elapsedMs: 0 };
      return await new Promise((_resolve, reject) => {
        controller.signal.addEventListener("abort", () => reject(new Error("cancelled")), {
          once: true,
        });
      });
    });
    const pending = s.broker.execute({
      sessionId: "sess-1",
      browserId: "browser-1",
      browserGeneration: 3,
      command: { method: "getState" },
      signal: controller.signal,
    });
    const outcome = expect(pending).rejects.toThrow("cancelled");
    const original = s.requestClient.mock.calls[0]![1] as { requestId: string };
    s.stop();
    controller.abort();
    await outcome;
    expect(s.requestClient).toHaveBeenCalledTimes(2);
    const cancel = s.requestClient.mock.calls[1]![1] as { requestId: string };
    expect(cancel).toMatchObject({
      workspaceKey: "ssh://example.com/repo",
      remoteSessionId: "remote-1",
      command: { method: "cancelRequest", requestId: original.requestId },
    });
    expect(cancel.requestId).not.toBe(original.requestId);
  });

  it.each(["reject", "result"])(
    "multi-target %s failures must be reported, successful items are removed, and retry cleans up only failed items",
    async (kind) => {
      const s = setup();
      await s.use();
      await s.use("sess-1", "browser-2");
      s.stop();
      const pending = Promise.withResolvers<{ ok: boolean; elapsedMs: number }>();
      s.requestClient.mockImplementation(async (...args: unknown[]) => {
        const params = args[1] as { browserId: string };
        if (params.browserId === "browser-2") return pending.promise;
        if (kind === "reject") throw new Error("close transport failed");
        return {
          ok: false,
          error: { code: "execution_error", message: "close backend failed" },
          elapsedMs: 0,
        };
      });
      let finished = false;
      const closing = s.broker.closeSession!({ sessionId: "sess-1" });
      void closing.then(
        () => {
          finished = true;
        },
        () => {
          finished = true;
        },
      );
      await Promise.resolve();
      expect(finished).toBe(false);
      const rejected = expect(closing).rejects.toThrow();
      pending.resolve({ ok: true, elapsedMs: 0 });
      await rejected;
      s.requestClient.mockClear();
      s.requestClient.mockResolvedValue({ ok: true, elapsedMs: 0 });
      await s.broker.closeSession!({ sessionId: "sess-1" });
      expect(s.requestClient).toHaveBeenCalledTimes(1);
      expect(s.requestClient.mock.calls[0]![1]).toMatchObject({ browserId: "browser-1" });
    },
  );

  it("Independent child sessions can still be cleaned up after the parent record is removed; after failure, the record is retained for final shutdown and retry.", async () => {
    const s = setup();
    const child = s.broker.forChildSession!({ childSessionId: "child", parentSessionId: "sess-1" });
    await s.use("child");
    s.stop();
    s.requestClient.mockRejectedValueOnce(new Error("close failed"));
    await expect(child.closeSession!({ sessionId: "child" })).rejects.toThrow();
    s.requestClient.mockClear();
    await child.closeSession!({ sessionId: "child" });
    expect(s.requestClient).toHaveBeenCalledTimes(1);
    expect(s.requestClient.mock.calls[0]![1]).toMatchObject({
      sessionId: "child",
      workspaceKey: "ssh://example.com/repo",
      command: { method: "closeSession", closeTabs: true },
    });
  });

  it("Closing the child that shares the parent tab does not clean up the parent resources, and the parent still uses the original route when closing the page.", async () => {
    const s = setup();
    const child = s.broker.forChildSession!({
      childSessionId: "child",
      parentSessionId: "sess-1",
      tabOwner: "parent",
    });
    await s.use("child");
    s.stop();
    s.requestClient.mockClear();
    await child.closeSession!({ sessionId: "child" });
    expect(s.requestClient).not.toHaveBeenCalled();
    await s.broker.closeSession!({ sessionId: "sess-1" });
    expect(s.requestClient.mock.calls[0]![1]).toMatchObject({
      sessionId: "sess-1",
      command: { method: "closeSession" },
    });
  });

  it("Newly registered connections under the same key will not be deleted after the old closure is completed.", async () => {
    const s = setup();
    await s.use();
    const pending = Promise.withResolvers<{ ok: boolean; elapsedMs: number }>();
    s.requestClient.mockImplementationOnce(() => pending.promise);
    const closing = s.broker.closeSession!({ sessionId: "sess-1" });
    await s.use();
    pending.resolve({ ok: true, elapsedMs: 0 });
    await closing;
    s.requestClient.mockClear();
    await s.broker.closeSession!({ sessionId: "sess-1" });
    expect(s.requestClient).toHaveBeenCalledTimes(1);
  });

  it("Late closure of the old child will not revoke the binding of the new child under the same parent session", async () => {
    const s = setup();
    const old = s.broker.forChildSession!({
      childSessionId: "child",
      parentSessionId: "sess-1",
      tabOwner: "parent",
    });
    s.broker.forChildSession!({
      childSessionId: "child",
      parentSessionId: "sess-1",
      tabOwner: "parent",
    });
    await old.closeSession!({ sessionId: "child" });
    await s.use("child");
    expect(s.requestClient.mock.calls[0]![1]).toMatchObject({ sessionId: "sess-1" });
  });
});

describe("Browser control scope with owner confirmation", () => {
  function scopedBackend() {
    const calls: Array<Record<string, any>> = [];
    const respond = vi.fn(async (params: any) => ({
      ok: true,
      elapsedMs: 0,
      ...(params.command.method === "openScope"
        ? { scope: { id: params.controlScopeId, state: "open" } }
        : {}),
      ...(params.command.method === "releaseScope"
        ? { scope: { id: params.controlScopeId, state: "released" } }
        : {}),
    }));
    const context = createContext(
      vi.fn(async (method, params) => {
        if (method === pixcodeProtocolMethods.interactionBrowserList)
          return {
            browsers: [{ ...IAB_DESCRIPTOR, metadata: { controlScopes: "1" } }],
          };
        calls.push(params);
        return respond(params);
      }),
    );
    const broker = createProtocolBrowserControlBroker(context);
    const use = () =>
      broker.execute({
        sessionId: "sess-1",
        browserId: IAB_DESCRIPTOR.id,
        browserGeneration: 1,
        command: { method: "getState" },
      });
    return { context, broker, calls, respond, use };
  }

  it("If the creation result is unknown, the concurrent business will be retried with the same ID. Once confirmed, it will not be created again.", async () => {
    const s = scopedBackend();
    await s.broker.list({ sessionId: "sess-1" });
    s.respond.mockRejectedValueOnce(new Error("response lost"));
    await expect(s.use()).rejects.toThrow("response lost");
    await Promise.all([s.use(), s.use()]);
    await s.use();
    await s.broker.closeSession!({ sessionId: "sess-1" });
    expect(s.calls.map((c) => c.command.method)).toEqual([
      "openScope",
      "openScope",
      "getState",
      "getState",
      "getState",
      "releaseScope",
    ]);
    expect(new Set(s.calls.map((c) => c.controlScopeId)).size).toBe(1);
  });

  it("After creating an unknown, close the priority. If you are late and try again, you will not execute the business or create another scope.", async () => {
    const s = scopedBackend();
    await s.broker.list({ sessionId: "sess-1" });
    s.respond.mockRejectedValueOnce(new Error("response lost"));
    await expect(s.use()).rejects.toThrow();
    const opened = Promise.withResolvers<any>();
    s.respond.mockImplementationOnce(() => opened.promise);
    const retry = s.use().catch((error: Error) => error);
    const close = s.broker.closeSession!({ sessionId: "sess-1" });
    await expect(s.use()).rejects.toThrow("closing");
    const id = s.calls[0]!.controlScopeId;
    opened.resolve({ ok: true, elapsedMs: 0, scope: { id, state: "open" } });
    expect(await retry).toMatchObject({ message: "Browser control scope is closing" });
    await close;
    expect(s.calls.map((c) => c.command.method)).toEqual([
      "openScope",
      "openScope",
      "releaseScope",
    ]);
    expect(new Set(s.calls.map((c) => c.controlScopeId)).size).toBe(1);
  });

  it("Concurrent first execution of shared establishment; closing only releases confirmed instance scope", async () => {
    const s = scopedBackend();
    await s.broker.list({ sessionId: "sess-1" });
    await Promise.all([s.use(), s.use()]);
    s.context.sessions.clear();
    await s.broker.closeSession!({ sessionId: "sess-1" });
    await s.broker.closeSession!({ sessionId: "sess-1" });
    expect(s.calls.map((c) => c.command.method)).toEqual([
      "openScope",
      "getState",
      "getState",
      "releaseScope",
    ]);
    expect(new Set(s.calls.map((c) => c.controlScopeId)).size).toBe(1);
  });

  it("Establishing an explicit deny leaves no cleanup burden and no browser actions are performed", async () => {
    const s = scopedBackend();
    await s.broker.list({ sessionId: "sess-1" });
    s.respond.mockImplementation(
      async (p) =>
        ({
          ok: false,
          elapsedMs: 0,
          scope: { id: p.controlScopeId, state: "rejected" },
          error: { code: "backend_unavailable", message: "no executor" },
        }) as any,
    );
    await expect(s.use()).rejects.toThrow();
    await s.broker.closeSession!({ sessionId: "sess-1" });
    expect(s.calls.map((c) => c.command.method)).toEqual(["openScope"]);
  });

  it("If the establishment response is lost, the release responsibility remains; the owner will delete it only after it is clearly absent.", async () => {
    const s = scopedBackend();
    await s.broker.list({ sessionId: "sess-1" });
    s.respond.mockRejectedValueOnce(new Error("response lost"));
    await expect(s.use()).rejects.toThrow("response lost");
    s.respond.mockImplementation(async (p) => ({
      ok: true,
      elapsedMs: 0,
      scope: { id: p.controlScopeId, state: "absent" },
    }));
    await s.broker.closeSession!({ sessionId: "sess-1" });
    await s.broker.closeSession!({ sessionId: "sess-1" });
    expect(s.calls.map((c) => c.command.method)).toEqual(["openScope", "releaseScope"]);
  });

  it("Switching client routes within the same task does not cover resources, and the scope after restarting does not reuse the old ID.", async () => {
    const s = scopedBackend();
    await s.broker.list({ sessionId: "sess-1" });
    await s.use();
    s.context.sessions.get("sess-1")!.deliveryKind = "web-remote-replayable";
    await s.use();
    await s.broker.closeSession!({ sessionId: "sess-1" });
    const released = s.calls.filter((c) => c.command.method === "releaseScope");
    expect(released).toHaveLength(2);
    expect(new Set(released.map((c) => c.controlScopeId)).size).toBe(2);
    await s.use();
    expect(released.map((c) => c.controlScopeId)).not.toContain(s.calls.at(-1)!.controlScopeId);
  });

  it("Old closing receipts must not delete records without owner confirmation", async () => {
    const s = scopedBackend();
    await s.broker.list({ sessionId: "sess-1" });
    await s.use();
    s.respond.mockResolvedValueOnce({ ok: true, elapsedMs: 0 });
    await expect(s.broker.closeSession!({ sessionId: "sess-1" })).rejects.toThrow();
    await s.broker.closeSession!({ sessionId: "sess-1" });
    expect(s.calls.filter((c) => c.command.method === "releaseScope")).toHaveLength(2);
  });

  it("Release failure retains responsibility, success cannot be inferred from backend_unavailable/sideEffect", async () => {
    const s = scopedBackend();
    await s.broker.list({ sessionId: "sess-1" });
    await s.use();
    s.respond.mockResolvedValueOnce({
      ok: false,
      elapsedMs: 0,
      error: { code: "backend_unavailable", message: "bridge gone", sideEffect: "none" },
    } as any);
    await expect(s.broker.closeSession!({ sessionId: "sess-1" })).rejects.toThrow();
    await s.broker.closeSession!({ sessionId: "sess-1" });
    expect(s.calls.filter((c) => c.command.method === "releaseScope")).toHaveLength(2);
  });
});
