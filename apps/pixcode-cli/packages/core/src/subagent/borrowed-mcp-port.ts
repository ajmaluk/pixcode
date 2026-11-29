import { toMcpToolName } from "../mcp/name.js";
import type { McpConnectionSnapshot, McpPort, McpWaitForServerOptions } from "@pixcode/contracts";
import { SUBAGENT_COMPUTER_USE_UNAVAILABLE_MESSAGE } from "./computer-use-policy.js";

export interface BorrowedSubagentMcpAccess {
  port: McpPort;
  snapshot: McpConnectionSnapshot;
}

const BORROWED_MCP_PORT = Symbol("pixcode.borrowedMcpPort");

/**
 * The child's MCP ownership is determined by the port itself: a borrowed port is read-only from the parent connection, and does not subscribe to the configuration, converge, or close the connection.
 * Before the repair, ownership was an optional parameter and owned by default. The missed child entry would resubmit the inherited configuration to the parent connection.
 */
export function isBorrowedMcpPort(port: McpPort | undefined): boolean {
  return port !== undefined && BORROWED_MCP_PORT in port;
}

export function createBorrowedSubagentMcpAccess(
  parentPort: McpPort,
  parentStartupSnapshot: McpConnectionSnapshot,
  scopedServerNames?: readonly string[],
  deniedServerNames?: ReadonlySet<string>,
): BorrowedSubagentMcpAccess {
  const scope = scopedServerNames === undefined ? undefined : new Set(scopedServerNames);
  const isDenied = (serverName: string): boolean => deniedServerNames?.has(serverName) === true;
  const isInScope = (serverName: string): boolean =>
    (scope === undefined || scope.has(serverName)) && !isDenied(serverName);
  const statuses = Object.fromEntries(
    Object.entries(parentStartupSnapshot.statuses).filter(([serverName]) => isInScope(serverName)),
  );
  const connectedServerNames = new Set(
    Object.entries(statuses)
      .filter(([, status]) => status.status === "connected")
      .map(([serverName]) => serverName),
  );
  const snapshot: McpConnectionSnapshot = {
    statuses,
    tools: parentStartupSnapshot.tools.filter(
      (descriptor) =>
        isInScope(descriptor.serverName) && connectedServerNames.has(descriptor.serverName),
    ),
  };
  const toolNames = new Set(snapshot.tools.map(toMcpToolName));
  const sources = new Map(
    [...connectedServerNames].map((name) => [
      name,
      parentPort.appConnectionSnapshot?.(name)?.identity,
    ]),
  );
  const currentConnection = (name: string) => parentPort.appConnectionSnapshot?.(name) ?? null;
  const sourceIsCurrent = (name: string) => {
    const identity = sources.get(name);
    const current = currentConnection(name);
    // There may be no live client in the pending recovery stage; the borrowed directory will only be moved out after the source change is confirmed.
    return identity === undefined || current === null || current.identity === identity;
  };
  const rejectLifecycleMutation = (): never => {
    // The child borrows the parent adapter and does not own the MCP connection life cycle.
    throw new Error("Subagent MCP port cannot mutate parent connection lifecycle");
  };

  const port: McpPort = {
    // The borrowing range is fixed, but the execution metadata must use the live snapshot of the parent connection, and the startup definition cannot be used to pretend to be the current definition.
    getToolSnapshot: () =>
      Object.fromEntries(
        Object.entries(parentPort.getToolSnapshot())
          .filter(([name]) => connectedServerNames.has(name) && sourceIsCurrent(name))
          .map(([name, row]) => [
            name,
            {
              ...row,
              ...(row.tools
                ? { tools: row.tools.filter((tool) => toolNames.has(toMcpToolName(tool))) }
                : {}),
            },
          ]),
      ),
    ...(parentPort.onSnapshotChanged
      ? { onSnapshotChanged: parentPort.onSnapshotChanged.bind(parentPort) }
      : {}),
    ...(parentPort.appConnectionSnapshot
      ? {
          appConnectionSnapshot: (name: string) =>
            connectedServerNames.has(name) && sourceIsCurrent(name)
              ? currentConnection(name)
              : null,
        }
      : {}),
    ...(parentPort.waitForServer
      ? {
          waitForServer: async (name: string, options: McpWaitForServerOptions) => {
            if (!connectedServerNames.has(name) || !sourceIsCurrent(name))
              return { timedOut: false };
            return parentPort.waitForServer!(name, options);
          },
        }
      : {}),
    async callTool(request, options) {
      if (isDenied(request.serverName)) {
        throw new Error(SUBAGENT_COMPUTER_USE_UNAVAILABLE_MESSAGE);
      }
      if (!connectedServerNames.has(request.serverName)) {
        throw new Error(`Subagent MCP server is outside visible scope: ${request.serverName}`);
      }
      // After changing the source, the old range is no longer available; reconnection with the same configuration is late-bound by the parent connection, and the target of execution admission has been reviewed.
      if (!sourceIsCurrent(request.serverName)) throw new Error("Subagent MCP connection changed");
      return parentPort.callTool(request, options);
    },
    async close() {
      // The child does not propagate close to the parent adapter when it ends.
    },
    async connectConfiguredServers() {
      return rejectLifecycleMutation();
    },
    async connectServer() {
      return rejectLifecycleMutation();
    },
    async disconnectServer() {
      return rejectLifecycleMutation();
    },
    async listTools() {
      return [...snapshot.tools];
    },
    async status() {
      return { ...snapshot.statuses };
    },
  };
  return { snapshot, port: Object.assign(port, { [BORROWED_MCP_PORT]: true }) };
}
