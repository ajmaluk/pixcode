import { expect, it, vi } from "vitest";
import type { PixCodeProtocolAgentServerContext } from "../src/pixcode-protocol/server-types.js";
import { mcpUiInstances } from "../src/pixcode-protocol/mcp-ui/instances.js";
import { openMcpUiInstance } from "../src/pixcode-protocol/mcp-ui/protocol.js";

const params = {
  workspace: { workspacePath: "/Users/dev/w", workspaceKey: "/Users/dev/w" },
  sessionId: "s",
  pluginId: "p",
  serverName: "m",
  scopeId: "v",
  resourceUri: "ui://app",
  ownerWebContentsId: 1,
};

function createContext(reconnected: { identity: string; generation: number } | null) {
  let source: { identity: string; generation: number } | null = null;
  const reconnectMcpAppConnection = vi.fn(async () => {
    source = reconnected;
  });
  const record = {
    app: {
      getMcpAppConnectionSnapshot: () => source,
      // Existing connection tasks wait first; in this example, the connection has stopped at failed, and the wait returns an empty snapshot immediately.
      waitForMcpAppConnection: async () => source,
      reconnectMcpAppConnection,
      onMcpAppConnectionInvalidated: () => () => {},
      unsubscribeMcpResourcesForUi: async () => {},
    },
    traceContext: { traceId: "trace" },
  };
  // Before opening, it must go through the readiness check of the session life cycle; when there is no persistent storage, it will be judged to be ready based on the resident session.
  const context = {
    deps: {},
    sessions: new Map([[params.sessionId, record]]),
  } as unknown as PixCodeProtocolAgentServerContext;
  return { context, reconnectMcpAppConnection };
}

// Before the repair, an error was reported directly when the connection was unavailable; after stdio crashed, the connection stopped at failed, and the user could not recover even if he clicked retry.
it("reconnects once before opening an App whose connection is unavailable", async () => {
  const { context, reconnectMcpAppConnection } = createContext({ identity: "c", generation: 2 });
  const lease = await openMcpUiInstance(context, params);
  expect(reconnectMcpAppConnection).toHaveBeenCalledExactlyOnceWith("m");
  mcpUiInstances.close(lease);
});

it("reports the unavailable connection when reconnecting does not restore it", async () => {
  const { context, reconnectMcpAppConnection } = createContext(null);
  await expect(openMcpUiInstance(context, params)).rejects.toMatchObject({
    code: -32001,
    message: "MCP App connection is unavailable",
  });
  expect(reconnectMcpAppConnection).toHaveBeenCalledOnce();
});
