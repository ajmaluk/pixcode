import { expect, it } from "vitest";
// The built-in server exceeds the upper limit of automatic restart: the directory reserved by the adapter is still in view, and admission reconnection will be performed next time.
import type { McpServerToolSnapshot } from "@pixcode/contracts";
import type { AgentRuntimeInternal } from "../../src/runtime/internal.js";
import { createRuntime, mcpStatus, stdioServer, tool } from "../mcp-runtime-fixture.js";

function readTools(snapshot: Record<string, McpServerToolSnapshot>): string[] {
  const { runtime } = createRuntime({
    label: "builtin-restart-limit",
    snapshot,
    servers: { node_repl: stdioServer() },
  });
  try {
    return (runtime as unknown as AgentRuntimeInternal)
      .mcpSession!.read()
      .tools.map((item) => item.toolName);
  } finally {
    runtime.beginShutdown();
  }
}

it("keeps the catalog the adapter retained after an unexpected disconnect", () => {
  // Before fixing, the view only listed connected/connecting and needs-auth tools: after exceeding the restart limit, the tool left the view.
  // The model is no longer called, and the reconnection to perform admission cannot be reached.
  expect(
    readTools({
      node_repl: {
        status: mcpStatus("failed", { failureKind: "unexpected_disconnect" }),
        tools: [tool("node_repl", "js")],
        toolsVersion: "1",
      },
    }),
  ).toEqual(["js"]);
});

it("does not list stale tools of an explicitly disconnected server", () => {
  expect(
    readTools({
      node_repl: { status: mcpStatus("disconnected"), tools: [tool("node_repl", "js")] },
    }),
  ).toEqual([]);
});
