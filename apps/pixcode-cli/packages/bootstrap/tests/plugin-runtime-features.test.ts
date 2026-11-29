import { describe, expect, it } from "vitest";
import type { PluginLoadOutcome, PluginMetadata } from "@pixcode/contracts";
import { resolvePluginRuntimeFeatures } from "../src/app/plugin-runtime-features.js";
import { resolveBuiltInNodeReplMcpServers } from "../src/app/built-in-node-repl.js";

function plugin(id: string, enabled: boolean, rootPath = "/tmp/plugin"): PluginMetadata {
  const [name = id, marketplace = "test"] = id.split("@");
  return {
    commandRootCount: 0,
    components: [],
    dataPath: "/tmp/plugin-data",
    declaredMcpServerNames: [],
    enabled,
    hookDetails: [],
    id,
    manifestPath: `${rootPath}/.pixcode-plugin/plugin.json`,
    marketplace,
    mcpServerNames: [],
    name,
    rootPath,
    skillCount: 0,
    skillRootCount: 0,
    source: "official",
  };
}

function outcome(plugins: PluginMetadata[]): Pick<PluginLoadOutcome, "plugins"> {
  return { plugins };
}

describe("resolvePluginRuntimeFeatures", () => {
  it("enables browser-use without exposing the legacy core node_repl tools", () => {
    expect(
      resolvePluginRuntimeFeatures(outcome([plugin("browser-use@pixcode-plugins-official", true)])),
    ).toEqual({
      browserUse: true,
      browserDocumentationRoot: "/tmp/plugin/docs",
    });
  });

  it("exposes only the stateless modern node_repl runtime, served from the host root", () => {
    const enabledServers = resolveBuiltInNodeReplMcpServers({
      pluginOutcome: outcome([
        plugin("node-repl-host@pixcode-plugins-official", true, "/tmp/host"),
        plugin("browser-use@pixcode-plugins-official", true),
      ]),
      workingDirectory: "/workspace",
    });
    expect(enabledServers.node_repl).toMatchObject({
      command: process.execPath,
      cwd: "/workspace",
      env: { ELECTRON_RUN_AS_NODE: "1", PIXCODE_PLUGIN_ROOT: "/tmp/plugin" },
      timeoutMs: 600_000,
      isolation: "workspace",
      protocolVersion: "2026-07-28",
      // The built-in source determines that the adapter will automatically restart the process after it exits unexpectedly (docs/mcp-stateless-node-repl.md).
      source: { kind: "builtin" },
      type: "stdio",
    });
    // The product comes from the host's own root, no longer from the browser-use root.
    expect(
      enabledServers.node_repl?.type === "stdio"
        ? enabledServers.node_repl.args?.at(-1)
        : undefined,
    ).toBe("/tmp/host/dist/mcp/server.js");
    expect(enabledServers.browser_use).toBeUndefined();
  });

  it("does not register node_repl when the shared host is missing", () => {
    // If the host is missing, you can only safely not register it: there is no host to run, and you will never fall back to the old product in a plug-in package.
    expect(
      resolveBuiltInNodeReplMcpServers({
        pluginOutcome: outcome([plugin("browser-use@pixcode-plugins-official", true)]),
        workingDirectory: "/workspace",
      }),
    ).toEqual({});
  });

  it("serves Computer Use without the Browser Use package", () => {
    // Regression (2026-09-11): The host product used to be fetched only from the rootPath of browser-use, when the browser-use package was missing.
    // Even if CUA is enabled, the host cannot be obtained. After the three packages are independent, the two capabilities are symmetrical.
    const servers = resolveBuiltInNodeReplMcpServers({
      pluginOutcome: outcome([
        plugin("node-repl-host@pixcode-plugins-official", true, "/tmp/host"),
        plugin("computer-use@pixcode-plugins-official", true, "/tmp/cua-plugin"),
      ]),
      workingDirectory: "/workspace",
    });
    expect(servers.node_repl).toMatchObject({
      env: { PIXCODE_CUA_PLUGIN_ROOT: "/tmp/cua-plugin" },
      type: "stdio",
    });
    // Its root is not injected when browser-use is not present, so the host knows which half of the browser is unavailable.
    expect(
      servers.node_repl?.type === "stdio" ? servers.node_repl.env?.PIXCODE_PLUGIN_ROOT : undefined,
    ).toBeUndefined();
  });

  it("enables the CUA SDK without registering core node_repl tools", () => {
    expect(
      resolvePluginRuntimeFeatures(outcome([plugin("computer-use@pixcode-plugins-official", true)])),
    ).toEqual({ computerUse: true });
  });

  // Regression: After browser-use is closed, node_repl is still registered, and the host still launches the stdio child process.
  // Three high-privilege tools such as mcp__node_repl__js are still included in the model tool pool (online log evidence:
  // When runtimeFeatureBrowserUse=false and user MCP is configured as 0, mcp.startup still serverCount=1 / toolCount=3).
  // The root cause is that only "browser-use package exists" is judged here, and plugin.enabled is missed;
  // The same pluginOutcome is judged as enabled in resolvePluginRuntimeFeatures, and the semantics of the two paths diverge.
  it("does not register node_repl when the browser-use plugin is disabled", () => {
    expect(
      resolveBuiltInNodeReplMcpServers({
        pluginOutcome: outcome([
          plugin("node-repl-host@pixcode-plugins-official", true, "/tmp/host"),
          plugin("browser-use@pixcode-plugins-official", false),
        ]),
        workingDirectory: "/workspace",
      }),
    ).toEqual({});
  });

  it("keeps the shared host and CUA runtime roots separate", () => {
    const servers = resolveBuiltInNodeReplMcpServers({
      pluginOutcome: outcome([
        plugin("node-repl-host@pixcode-plugins-official", true, "/tmp/host"),
        plugin("browser-use@pixcode-plugins-official", false, "/tmp/browser-plugin"),
        plugin("computer-use@pixcode-plugins-official", true, "/tmp/cua-plugin"),
      ]),
      workingDirectory: "/workspace",
    });

    // browser-use is disabled: only the root of CUA is injected, the two realms are independent.
    expect(servers.node_repl).toMatchObject({
      env: { PIXCODE_CUA_PLUGIN_ROOT: "/tmp/cua-plugin" },
      type: "stdio",
    });
    expect(
      servers.node_repl?.type === "stdio" ? servers.node_repl.env?.PIXCODE_PLUGIN_ROOT : undefined,
    ).toBeUndefined();
  });

  it("does not register node_repl when the browser-use plugin is absent", () => {
    expect(
      resolveBuiltInNodeReplMcpServers({
        pluginOutcome: outcome([plugin("browser@third-party", true)]),
        workingDirectory: "/workspace",
      }),
    ).toEqual({});
  });

  it("keeps browser-use disabled for disabled or non-official plugins", () => {
    expect(
      resolvePluginRuntimeFeatures(outcome([plugin("browser-use@pixcode-plugins-official", false)])),
    ).toEqual({});
    expect(resolvePluginRuntimeFeatures(outcome([plugin("browser@third-party", true)]))).toEqual(
      {},
    );
  });
});
