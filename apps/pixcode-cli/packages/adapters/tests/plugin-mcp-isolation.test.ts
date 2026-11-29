import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE } from "@pixcode/contracts";
import { describe, expect, it } from "vitest";
import { createNodePluginAdapter } from "../src/plugins/index.js";

const PLUGIN_NAME = "isolation-plugin";
const SERVERS = {
  shared: { type: "stdio", command: "node", isolation: "workspace" },
  perSession: { type: "stdio", command: "node", isolation: "session" },
  invalid: { type: "stdio", command: "node", isolation: "machine" },
  omitted: { type: "stdio", command: "node" },
};

// Only the official market plug-in can declare the workspace shared server (document plug-in view panel spec §8);
// Declarations from other plugins are ignored, maintaining session isolation.
describe.each([
  {
    source: "official",
    expected: {
      shared: "workspace",
      perSession: "session",
      invalid: undefined,
      omitted: undefined,
    },
  },
  {
    source: "inline",
    expected: { shared: undefined, perSession: undefined, invalid: undefined, omitted: undefined },
  },
] as const)("plugin MCP isolation from an $source plugin", ({ source, expected }) => {
  it("passes isolation through only for official plugins", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-isolation-"));
    const pluginRoot = join(root, PLUGIN_NAME);
    try {
      await mkdir(join(pluginRoot, ".pixcode-plugin"), { recursive: true });
      await writeFile(
        join(pluginRoot, ".pixcode-plugin", "plugin.json"),
        JSON.stringify({ name: PLUGIN_NAME, mcpServers: SERVERS }),
      );
      const storageRoot = join(root, "storage");
      const official = source === "official";
      const outcome = await createNodePluginAdapter({ storageRoot }).discoverPlugins({
        config: {
          dirs: official ? [] : [pluginRoot],
          enabled: true,
          enabledPlugins: official
            ? { [`${PLUGIN_NAME}@${PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE}`]: true }
            : {},
          options: {},
          suppressedBuiltins: [],
        },
        env: {},
        ...(official ? { officialPluginRoots: [pluginRoot] } : {}),
        storageRoot,
        workingDirectory: root,
      });
      expect(outcome.diagnostics).toEqual([]);
      for (const [name, isolation] of Object.entries(expected)) {
        const config = outcome.mcpServers[`plugin:${PLUGIN_NAME}:${name}`];
        expect(config, name).toBeDefined();
        expect(config?.isolation, name).toBe(isolation);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
