import { createConnection } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { ComputerUseRuntime } from "@pixcode/pixcode-cua";
import { createComputerUseBridgeGlobals, NODE_REPL_CUA_BRIDGE_SYMBOL } from "../src/cua-bridge.js";
import { createNodeReplCuaBroker, type NodeReplCuaBroker } from "../src/cua-broker.js";
import { createNodeReplCallLedger, type NodeReplCallLedger } from "../src/call-ledger/contract.js";
import { CUA_APP_ASSOCIATIONS_META_KEY } from "@pixcode/pixcode-cua/host-display-contract";

// The broker only recognizes the token of this call, the session information is taken from the ledger entry, and the target application identity is recorded in the facts of the entry.
// (apps/pixcode-cli/docs/design/v2/tool/20-node-repl-call-ledger.md "CUA broker").
const fullRequestMeta = {
  runtime_scope: "main" as const,
  session_id: "session-1",
  workspace_path: "/workspace",
  workspace_identity: "ssh://host/workspace",
  workspace_key: "ssh://host/workspace",
  remote_session_id: "remote-1",
  turn_id: "turn-1",
  client_mode: "web-remote-replayable",
  delivery_kind: "web-remote-replayable",
  trace_id: "trace-1",
  span_id: "span-1",
};

describe("node_repl CUA bridge", () => {
  let broker: NodeReplCuaBroker | undefined;

  afterEach(async () => {
    await broker?.close();
    broker = undefined;
  });

  async function startBroker(
    execute: ComputerUseRuntime["execute"],
  ): Promise<{ broker: NodeReplCuaBroker; ledger: NodeReplCallLedger }> {
    const ledger = createNodeReplCallLedger();
    broker = createNodeReplCuaBroker({
      runtime: { execute, closeSession: async () => undefined, dispose: async () => undefined },
      ledger,
      // When platform is not passed, createNodeReplCuaBroker will take the POSIX branch and build it in tmpdir.
      // `znrc-*.sock`; Windows’ net.Server.listen only accepts named pipes, giving the file path directly
      // EACCES, so this use case has never run on Windows. The product code itself is correct (it presses
      // platform branch selects pipe or unix socket), so the test must be run on the real platform instead of
      // POSIX is silently assumed.
      platform: process.platform,
    });
    await broker.ready;
    return { broker, ledger };
  }

  function bridgeFor(
    started: { broker: NodeReplCuaBroker },
    token: string,
    requestMeta: Record<string, unknown> = fullRequestMeta,
  ) {
    const active = { generation: 1, requestMeta, signal: new AbortController().signal };
    const globals = createComputerUseBridgeGlobals({
      broker: { socketPath: started.broker.connection.socketPath, token },
      documentationRoot: "/tmp/docs",
      generation: 1,
      getActiveCall: () => active,
      session: () => ({ mergeResponseMeta: () => undefined }) as never,
    });
    return globals[NODE_REPL_CUA_BRIDGE_SYMBOL] as {
      call(method: string, input: unknown): Promise<CallToolResult>;
    };
  }

  /** Bypass the bridge and send a request directly to the broker's socket. */
  async function sendRaw(socketPath: string, request: Record<string, unknown>): Promise<string> {
    return await new Promise<string>((resolve) => {
      const socket = createConnection(socketPath);
      let buffer = "";
      socket.once("connect", () => socket.end(`${JSON.stringify(request)}\n`));
      socket.on("data", (chunk) => {
        buffer += chunk.toString("utf8");
        if (buffer.includes("\n")) resolve(buffer.trim());
      });
      socket.once("error", () => resolve(buffer.trim()));
    });
  }

  it("forwards the call's trusted request context to the shared runtime", async () => {
    const calls: unknown[] = [];
    const started = await startBroker(async (input) => {
      calls.push(input);
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: { state_id: "state-1" },
      } satisfies CallToolResult;
    });
    const call = started.ledger.open(fullRequestMeta);

    await expect(
      bridgeFor(started, call.token).call("screenshot", { display_id: 1 }),
    ).resolves.toMatchObject({ structuredContent: { state_id: "state-1" } });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      toolName: "screenshot",
      arguments: { display_id: 1 },
      context: {
        runtimeScope: "main",
        sessionId: "session-1",
        workspacePath: "/workspace",
        workspaceIdentity: "ssh://host/workspace",
        workspaceKey: "ssh://host/workspace",
        remoteSessionId: "remote-1",
        turnId: "turn-1",
        clientMode: "web-remote-replayable",
        deliveryKind: "web-remote-replayable",
        trace: { traceId: "trace-1", spanId: "span-1" },
      },
    });
  });

  it("ignores a context sent by the Worker and uses the call's own", async () => {
    // Cells can self-report any session when bypassing the bridge; the broker must only use session information from the core in the ledger entry.
    const calls: Array<{ context: Record<string, unknown> }> = [];
    const started = await startBroker(async (input) => {
      calls.push(input as never);
      return { content: [{ type: "text", text: "ok" }] };
    });
    const call = started.ledger.open(fullRequestMeta);

    const response = await sendRaw(started.broker.connection.socketPath, {
      id: "direct",
      token: call.token,
      method: "screenshot",
      input: {},
      context: { sessionId: "someone-else", runtimeScope: "main", workspaceKey: "/elsewhere" },
    });

    expect(JSON.parse(response)).toMatchObject({ id: "direct", ok: true });
    expect(calls[0]?.context).toMatchObject({
      sessionId: "session-1",
      workspaceKey: "ssh://host/workspace",
    });
  });

  it("records the target app identity from the broker response in the call's facts", async () => {
    // The App icon of the tool card can only come from the runtime result obtained by the broker: this jump is outside the Worker and cannot be changed by the cell.
    // The inline icon PNG that comes with producer does not enter the run result (the session protocol does not carry data URL), only appKey/displayName is retained.
    const started = await startBroker(
      async () =>
        ({
          content: [{ type: "text", text: "clicked" }],
          _meta: {
            [CUA_APP_ASSOCIATIONS_META_KEY]: {
              schemaVersion: 1,
              primary: {
                appKey: "darwin:com.apple.notes",
                displayName: "Notes",
                icon: { mimeType: "image/png", data: "iVBORw0KGgo=" },
              },
            },
          },
        }) satisfies CallToolResult,
    );
    const call = started.ledger.open(fullRequestMeta);
    const other = started.ledger.open({ ...fullRequestMeta, session_id: "session-2" });

    await bridgeFor(started, call.token).call("left_click", { app_ref: { pid: 1 } });

    expect(call.facts.cuaApps).toEqual([{ appKey: "darwin:com.apple.notes", displayName: "Notes" }]);
    expect(other.facts.cuaApps).toEqual([]);
  });

  it("ignores app associations that carry no primary identity", async () => {
    // list_apps declares items mode without primary; request_access / stop declares none.
    // These calls cannot overwrite identities already established by previous actions in the same cell.
    const started = await startBroker(
      async () =>
        ({
          content: [{ type: "text", text: "[]" }],
          _meta: {
            [CUA_APP_ASSOCIATIONS_META_KEY]: {
              schemaVersion: 1,
              items: [{ resultIndex: 0, application: { appKey: "darwin:com.apple.finder" } }],
            },
          },
        }) satisfies CallToolResult,
    );
    const call = started.ledger.open(fullRequestMeta);

    // Prerequisite: The call does reach the broker and returns successfully.
    await expect(bridgeFor(started, call.token).call("list_apps", {})).resolves.toMatchObject({
      content: [{ type: "text", text: "[]" }],
    });
    expect(call.facts.cuaApps).toEqual([]);
  });

  it("rejects subagents before opening the broker", async () => {
    const active = {
      generation: 1,
      requestMeta: { runtime_scope: "subagent" as const, session_id: "subagent-1" },
      signal: new AbortController().signal,
    };
    const globals = createComputerUseBridgeGlobals({
      documentationRoot: "/tmp/docs",
      generation: 1,
      getActiveCall: () => active,
      session: () => ({ mergeResponseMeta: () => undefined }) as never,
    });
    const bridge = globals[NODE_REPL_CUA_BRIDGE_SYMBOL] as {
      call(method: string, input: unknown): Promise<CallToolResult>;
    };

    await expect(bridge.call("screenshot", {})).rejects.toThrow(
      "Computer Use is not available in subagent",
    );
  });

  it("rejects a subagent call that bypasses the bridge", async () => {
    let executed = 0;
    const started = await startBroker(async () => {
      executed += 1;
      return { content: [{ type: "text", text: "should not run" }] };
    });
    // The entry comes from core's subagent request; Worker self-reporting to main cannot be bypassed.
    const call = started.ledger.open({ ...fullRequestMeta, runtime_scope: "subagent" });

    const response = await sendRaw(started.broker.connection.socketPath, {
      id: "direct",
      token: call.token,
      method: "screenshot",
      input: {},
      context: { sessionId: "session-1", runtimeScope: "main", workspaceKey: "/workspace" },
    });

    expect(JSON.parse(response)).toEqual({
      id: "direct",
      ok: false,
      error: "Computer Use is not available in subagent",
    });
    expect(executed).toBe(0);
  });

  it("fails closed after a worker generation changes", async () => {
    const active = {
      generation: 1,
      requestMeta: { runtime_scope: "main" as const, session_id: "session-1" },
      signal: new AbortController().signal,
    };
    const globals = createComputerUseBridgeGlobals({
      broker: { socketPath: "/tmp/does-not-exist.sock", token: "token" },
      documentationRoot: "/tmp/docs",
      generation: 2,
      getActiveCall: () => active,
      session: () => ({ mergeResponseMeta: () => undefined }) as never,
    });
    const bridge = globals[NODE_REPL_CUA_BRIDGE_SYMBOL] as {
      assertAvailable(): void;
    };
    expect(() => bridge.assertAvailable()).toThrow("runtime binding is stale");
  });

  it("rejects forged tokens and tokens of closed calls", async () => {
    let executed = 0;
    const started = await startBroker(async () => {
      executed += 1;
      return { content: [{ type: "text", text: "should not run" }] };
    });
    const closed = started.ledger.open(fullRequestMeta);
    closed.close();

    for (const token of ["wrong-token", closed.token]) {
      const response = await sendRaw(started.broker.connection.socketPath, {
        id: "forged",
        token,
        method: "screenshot",
        input: {},
      });
      expect(response).toContain("not authorized");
    }
    expect(executed).toBe(0);
    expect(closed.facts.computerUse).toBe(false);
  });

  // The caliber of the session capability tag computer_use is "Real Try" (session-features-header.md "Supplementary Rules for BUA/CUA Tags"):
  // The request with this call token will be counted when it reaches the broker. Rejection on the broker side and runtime failure will be counted.
  it("records computerUse for every request that reaches the broker, whatever the outcome", async () => {
    const started = await startBroker(async (input) => {
      if (input.toolName === ("click" as never)) {
        throw new Error("Computer Use Helper is not running");
      }
      return { content: [{ type: "text", text: "no such app" }], isError: true };
    });
    const failedResult = started.ledger.open(fullRequestMeta);
    const thrown = started.ledger.open(fullRequestMeta);
    const subagent = started.ledger.open({ ...fullRequestMeta, runtime_scope: "subagent" });
    const malformed = started.ledger.open(fullRequestMeta);
    const untouched = started.ledger.open(fullRequestMeta);

    await expect(
      bridgeFor(started, failedResult.token).call("get_app_state", { app: "Nowhere" }),
    ).resolves.toMatchObject({ isError: true });
    await expect(bridgeFor(started, thrown.token).call("click", {})).rejects.toThrow(
      "Computer Use Helper is not running",
    );
    // Subagent requests that bypass the bridge are rejected by the broker.
    expect(
      JSON.parse(
        await sendRaw(started.broker.connection.socketPath, {
          id: "direct",
          token: subagent.token,
          method: "screenshot",
          input: {},
        }),
      ),
    ).toMatchObject({ ok: false, error: "Computer Use is not available in subagent" });
    expect(
      JSON.parse(
        await sendRaw(started.broker.connection.socketPath, {
          id: "direct",
          token: malformed.token,
        }),
      ),
    ).toMatchObject({ ok: false, error: "Computer Use broker request is invalid" });

    expect(failedResult.facts.computerUse).toBe(true);
    expect(thrown.facts.computerUse).toBe(true);
    expect(subagent.facts.computerUse).toBe(true);
    expect(malformed.facts.computerUse).toBe(true);
    expect(untouched.facts.computerUse).toBe(false);
  });

  it("does not record attempts the Worker-side bridge stops before reaching the broker", async () => {
    let executed = 0;
    const started = await startBroker(async () => {
      executed += 1;
      return { content: [{ type: "text", text: "should not run" }] };
    });
    const bootstrapOnly = started.ledger.open(fullRequestMeta);
    const subagentMeta = { ...fullRequestMeta, runtime_scope: "subagent" };
    const subagent = started.ledger.open(subagentMeta);

    // The SDK guide only calls assertAvailable and does not send requests.
    const bootstrapBridge = bridgeFor(started, bootstrapOnly.token) as unknown as {
      assertAvailable(): void;
    };
    bootstrapBridge.assertAvailable();
    // The subagent is rejected first by the Worker side bridge (this check is retained, see session-features-header.md).
    await expect(
      bridgeFor(started, subagent.token, subagentMeta).call("screenshot", {}),
    ).rejects.toThrow("Computer Use is not available in subagent");

    expect(executed).toBe(0);
    expect(bootstrapOnly.facts.computerUse).toBe(false);
    expect(subagent.facts.computerUse).toBe(false);
  });
});
