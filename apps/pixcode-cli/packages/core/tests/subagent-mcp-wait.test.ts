import { describe, expect, it, vi } from "vitest";
// The MCP waiting set before the child agent starts: the union of mcpServers and the server referenced by tools.
import {
  createSessionId,
  modelMessageContentToText,
  type McpServerToolSnapshot,
  type ModelRequest,
} from "@pixcode/contracts";
import { createSnapshotMcpPort, mcpStatus, stdioServer, tool } from "./mcp-runtime-fixture.js";
import { createTestAgentRuntime } from "./test-agent-runtime.js";
import { createTestSessionEventStore } from "./test-event-store.js";
import { createTestModelFactory } from "./test-runtime-model.js";

const CHILD_AGENT_NAME = "mcp-agent";
const CHILD_REPLY = "mcp-agent has started.";
const PARENT_FINAL_REPLY = "the parent agent received the result.";
const CHILD_SERVER_WAIT_MS = 30_000;
const MISSING_TOOL_ERROR = "Required MCP tool is not available in the parent MCP snapshot";

type WaitForServer = (name: string) => Promise<{ timedOut: boolean }>;

function requestToolNames(request: ModelRequest | undefined): string[] {
  return request?.tools?.map((entry) => entry.name) ?? [];
}

async function runChild(input: {
  label: string;
  servers: readonly string[];
  snapshot: Record<string, McpServerToolSnapshot>;
  tools: readonly string[];
  waitForServer: WaitForServer;
}) {
  const parentRequests: ModelRequest[] = [];
  const childRequests: ModelRequest[] = [];
  const runtime = createTestAgentRuntime(
    createSessionId(`subagent-mcp-wait-${input.label}`),
    {
      mcp: {
        enabled: true,
        servers: Object.fromEntries(input.servers.map((name) => [name, stdioServer()])),
      },
      mode: "build",
      workingDirectory: "/workspace/project",
      subagents: {
        profiles: [
          {
            name: CHILD_AGENT_NAME,
            description: "an agent that declares MCP tools only in tools.",
            source: "project",
            systemPrompt: "use the declared MCP tools.",
            tools: [...input.tools],
          },
        ],
      },
    },
    {
      eventStore: createTestSessionEventStore(),
      mcpPort: createSnapshotMcpPort(input.snapshot, { waitForServer: input.waitForServer }),
      mcpStartupPolicy: "background",
      modelFactory: createTestModelFactory({
        async generateText(request: ModelRequest) {
          if (!requestToolNames(request).includes("Agent")) {
            childRequests.push(request);
            return { finishReason: "stop", text: CHILD_REPLY, usage: {} };
          }
          parentRequests.push(request);
          if (parentRequests.length > 1) {
            return { finishReason: "stop", text: PARENT_FINAL_REPLY, usage: {} };
          }
          return {
            finishReason: "tool-calls",
            text: "",
            toolCalls: [
              {
                id: "call_mcp_agent",
                name: "Agent",
                input: {
                  description: "start the MCP subagent",
                  prompt: "call the declared MCP tools.",
                  subagent_type: CHILD_AGENT_NAME,
                },
              },
            ],
            usage: {},
          };
        },
      } as never),
    },
  );
  try {
    const result = await runtime.executeTurn("let mcp-agent run");
    const parentText = (parentRequests[1]?.messages ?? [])
      .map((message) => modelMessageContentToText(message.content))
      .join("\n");
    return { childRequests, parentText, result };
  } finally {
    runtime.beginShutdown();
  }
}

/** When the wait is over, change the server to connected and bring a search tool. */
function connectOnWait(snapshot: Record<string, McpServerToolSnapshot>) {
  return vi.fn<WaitForServer>(async (name) => {
    snapshot[name] = {
      status: mcpStatus("connected", { toolCount: 1 }),
      tools: [tool(name, "search")],
      toolsVersion: "2",
    };
    return { timedOut: false };
  });
}

describe("subagent MCP wait set", () => {
  it("starts a tools-only child after its referenced server finishes connecting", async () => {
    const snapshot: Record<string, McpServerToolSnapshot> = {
      "required-server": { status: mcpStatus("connecting") },
    };
    const waitForServer = connectOnWait(snapshot);

    // Just wait for mcpServers before repairing: the sub-agent that only writes tools will directly report that the tool is missing in the startup window.
    const run = await runChild({
      label: "tools-only",
      servers: ["required-server"],
      snapshot,
      tools: ["mcp__required-server__search"],
      waitForServer,
    });

    expect(waitForServer).toHaveBeenCalledExactlyOnceWith("required-server", {
      timeoutMs: CHILD_SERVER_WAIT_MS,
    });
    expect(run.parentText).not.toContain(MISSING_TOOL_ERROR);
    expect(run.childRequests).toHaveLength(1);
    expect(requestToolNames(run.childRequests[0])).toContain("mcp__required-server__search");
    expect(run.result.response).toBe(PARENT_FINAL_REPLY);
  });

  it("maps model-visible references back to configured names exactly", async () => {
    const snapshot: Record<string, McpServerToolSnapshot> = {
      "plugin:demo:git": { status: mcpStatus("connecting") },
      "plugin:demo:github": { status: mcpStatus("connecting") },
      gitlab: { status: mcpStatus("connecting") },
    };
    const waitForServer = connectOnWait(snapshot);

    // The model visible name plugin_demo_git is the prefix of plugin_demo_github; substring matching will wait for unrelated servers.
    const run = await runChild({
      label: "exact-names",
      servers: ["plugin:demo:git", "plugin:demo:github", "gitlab"],
      snapshot,
      tools: ["mcp__plugin_demo_git__search"],
      waitForServer,
    });

    expect(waitForServer).toHaveBeenCalledExactlyOnceWith("plugin:demo:git", {
      timeoutMs: CHILD_SERVER_WAIT_MS,
    });
    expect(run.childRequests).toHaveLength(1);
    expect(requestToolNames(run.childRequests[0])).toContain("mcp__plugin_demo_git__search");
  });

  it("does not wait for unrelated servers when tools use the MCP wildcard", async () => {
    const snapshot: Record<string, McpServerToolSnapshot> = {
      fast: {
        status: mcpStatus("connected", { toolCount: 1 }),
        tools: [tool("fast", "ping")],
        toolsVersion: "1",
      },
      slow: { status: mcpStatus("connecting") },
    };
    const waitForServer = connectOnWait(snapshot);

    const run = await runChild({
      label: "wildcard",
      servers: ["fast", "slow"],
      snapshot,
      tools: ["mcp__*"],
      waitForServer,
    });

    expect(waitForServer).not.toHaveBeenCalled();
    expect(run.childRequests).toHaveLength(1);
  });

  it("keeps the original error when a referenced server fails while waiting", async () => {
    const snapshot: Record<string, McpServerToolSnapshot> = {
      "required-server": { status: mcpStatus("connecting") },
    };
    const waitForServer = vi.fn<WaitForServer>(async (name) => {
      snapshot[name] = { status: mcpStatus("failed", { error: "spawn failed" }) };
      return { timedOut: false };
    });

    const run = await runChild({
      label: "failed",
      servers: ["required-server"],
      snapshot,
      tools: ["mcp__required-server__search"],
      waitForServer,
    });

    expect(waitForServer).toHaveBeenCalledOnce();
    expect(run.childRequests).toEqual([]);
    expect(run.parentText).toContain(MISSING_TOOL_ERROR);
    expect(run.parentText).toContain("mcp__required-server__search");
  });
});
