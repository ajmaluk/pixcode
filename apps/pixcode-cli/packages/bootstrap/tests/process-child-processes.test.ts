import { describe, expect, it } from "vitest";
import { listChildProcesses } from "../src/pixcode-protocol/process-child-processes.js";

describe("process/childProcesses", () => {
  it("Check the plug-in name to the official host MCP, and transmit the rest as they are.", () => {
    expect(
      listChildProcesses([
        { pid: 11, serverName: "node_repl", mcpSource: "builtin" },
        {
          pid: 12,
          serverName: "plugin:computer-use:computer-use",
          mcpSource: "builtin",
          pluginName: "computer-use",
        },
        { pid: 13, serverName: "plugin:acme:tools", mcpSource: "plugin", pluginName: "acme" },
        { pid: 14, serverName: "my-server", mcpSource: "custom" },
      ]),
    ).toEqual({
      processes: [
        { pid: 11, serverName: "node_repl", mcpSource: "builtin", pluginName: "browser-use" },
        {
          pid: 12,
          serverName: "plugin:computer-use:computer-use",
          mcpSource: "builtin",
          pluginName: "computer-use",
        },
        { pid: 13, serverName: "plugin:acme:tools", mcpSource: "plugin", pluginName: "acme" },
        { pid: 14, serverName: "my-server", mcpSource: "custom" },
      ],
    });
  });
});
