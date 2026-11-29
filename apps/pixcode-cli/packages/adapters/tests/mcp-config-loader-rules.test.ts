import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Logger } from "@pixcode/contracts";
import { createMcpConfigurationLoader } from "../src/mcp/config-loader.js";
import { inspectWorkspacePluginRoot } from "../src/plugins/workspace-plugin-declaration/index.js";

/** Another surviving process: the parent process must exist, use it to simulate the writer that is still writing. */
const LIVE_OWNER_PID = process.ppid;
const SERVER_NAME = "plugin:example:demo";

let root: string;
let config: string;
let plugins: string;
let plugin: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "mcp-loader-rules-"));
  config = join(root, "config.json");
  plugins = join(root, "plugins");
  plugin = join(root, "plugin");
  await mkdir(plugins);
});
afterEach(() => rm(root, { recursive: true, force: true }));

function createLoader(logger?: Logger) {
  return createMcpConfigurationLoader({
    configPaths: [config],
    userConfigPath: config,
    pluginStorageRoot: plugins,
    pluginRoots: [],
    workingDirectory: root,
    ...(logger ? { logger } : {}),
  });
}

async function writeManifest(directory: string, value: string): Promise<void> {
  await mkdir(join(plugin, directory), { recursive: true });
  await writeFile(join(plugin, directory, "plugin.json"), value);
}

it("skips a plugin whose first existing manifest is invalid", async () => {
  // The first manifest that was invalid before repair will fall back to the next directory, which is different from the plug-in discovery conclusion at startup.
  await writeManifest(".pixcode-plugin", "{ invalid");
  await writeManifest(
    ".claude-plugin",
    JSON.stringify({ name: "example", mcpServers: { demo: { command: "node" } } }),
  );
  await writeFile(config, JSON.stringify({ plugins: { dirs: [plugin] } }));
  const { configuration } = await createLoader().load();
  expect(configuration.servers).toEqual({});
});

it("keeps the fallback of the last accepted load, not of an unaccepted one", async () => {
  const loader = createLoader();
  await writeFile(config, JSON.stringify({ mcp: { servers: { accepted: { command: "a" } } } }));
  (await loader.load()).commit();
  await writeFile(config, JSON.stringify({ mcp: { servers: { superseded: { command: "b" } } } }));
  // Unaccepted reads (such as file changes during drain) cannot change the fallback basis.
  await loader.load();
  await writeFile(config, "{ invalid");
  const { configuration } = await loader.load();
  expect(Object.keys(configuration.servers)).toEqual(["accepted"]);
});

it("logs plugin MCP diagnostics only when they change between accepted loads", async () => {
  const warn = vi.fn();
  const loader = createLoader({ warn, debug: vi.fn() } as unknown as Logger);
  // Missing user_config values ​​generate the plugin_variable_missing diagnostic.
  const manifest = (key: string) =>
    JSON.stringify({
      name: "example",
      mcpServers: { demo: { command: "node", args: [`\${user_config.${key}}`] } },
    });
  const diagnosticWarnings = () =>
    warn.mock.calls.filter(([message]) => message === "Plugin MCP configuration diagnostic");
  await writeManifest(".pixcode-plugin", manifest("token_a"));
  await writeFile(config, JSON.stringify({ plugins: { dirs: [plugin] } }));
  (await loader.load()).commit();
  const first = diagnosticWarnings().length;
  expect(first).toBeGreaterThan(0);
  // Before the repair, the same diagnosis was recorded again every time it was reread, and the log continued to grow when users frequently saved configurations.
  await writeFile(config, JSON.stringify({ plugins: { dirs: [plugin] }, mcp: { servers: {} } }));
  (await loader.load()).commit();
  expect(diagnosticWarnings()).toHaveLength(first);
  await writeManifest(".pixcode-plugin", manifest("token_b"));
  (await loader.load()).commit();
  expect(diagnosticWarnings().length).toBeGreaterThan(first);
});

it("logs each load warning once until it changes, keeping unchanged ones quiet", async () => {
  const warn = vi.fn();
  const loader = createLoader({ warn, debug: vi.fn() } as unknown as Logger);
  const count = (message: string) =>
    warn.mock.calls.filter(([logged]) => logged === message).length;
  await writeManifest(".pixcode-plugin", "{ invalid");
  await writeFile(config, JSON.stringify({ plugins: { dirs: [plugin] } }));
  (await loader.load()).commit();
  expect(count("Plugin manifest invalid")).toBe(1);
  // Skill real-time catalog reads the same batch of plug-ins and records the same copy; context marks the reader.
  expect(warn).toHaveBeenCalledWith(
    "Plugin manifest invalid",
    expect.objectContaining({ reader: "MCP configuration" }),
  );
  // Before repair, if the manifest is invalid, configuration reading fails, etc., warn will be recorded again every time it is reread.
  await writeFile(config, JSON.stringify({ plugins: { dirs: [plugin] }, mcp: { servers: {} } }));
  (await loader.load()).commit();
  expect(count("Plugin manifest invalid")).toBe(1);
  // The new warn will be recorded as usual; the unchanged one will not be re-recorded. When the configuration reading fails, the last valid content is used and the plug-in is still there.
  await writeFile(config, "{ invalid");
  (await loader.load()).commit();
  expect(count("MCP configuration read failed")).toBe(1);
  expect(count("Plugin manifest invalid")).toBe(1);
});

it("does not prepare plugin data directories while MCP is disabled", async () => {
  await writeManifest(
    ".pixcode-plugin",
    JSON.stringify({ name: "example", mcpServers: { demo: { command: "node" } } }),
  );
  await writeFile(
    config,
    JSON.stringify({ features: { mcp: false }, plugins: { dirs: [plugin] } }),
  );
  await createLoader().load();
  await expect(stat(join(plugins, "data"))).rejects.toMatchObject({ code: "ENOENT" });
});

it("skips the workspace directory when it cannot be inspected", async () => {
  const warn = vi.fn();
  const filesystem = {
    type: "stdio",
    command: "npx",
    args: ["@modelcontextprotocol/server-filesystem", "/Users/dev"],
  };
  await writeFile(config, JSON.stringify({ mcp: { servers: { filesystem } } }));
  const loader = createMcpConfigurationLoader({
    configPaths: [config],
    userConfigPath: config,
    pluginStorageRoot: plugins,
    pluginRoots: [],
    // If the name is too long, stat will report ENAMETOOLONG; before fixing, non-ENOENT errors will cause the entire load to fail.
    workingDirectory: join(root, "x".repeat(300)),
    logger: { warn, debug: vi.fn(), info: vi.fn(), error: vi.fn() } as unknown as Logger,
  });
  const loaded = await loader.load();
  expect(loaded.configuration.servers.filesystem).toMatchObject({ args: filesystem.args });
  // Load warn to be logged when the result is accepted.
  loaded.commit();
  expect(warn).toHaveBeenCalledWith(
    "MCP filesystem workspace unavailable",
    expect.objectContaining({ error: expect.stringContaining("ENAMETOOLONG") }),
  );
});

it("reads installed plugins from the backup while a writer replaces the inventory", async () => {
  await writeManifest(
    ".pixcode-plugin",
    JSON.stringify({ name: "example", mcpServers: { demo: { command: "node" } } }),
  );
  await writeFile(
    config,
    JSON.stringify({ plugins: { enabledPlugins: { "example@test": true } } }),
  );
  // Windows cannot overwrite existing files: the writer first moves the list to backup before placing the new file. The official document does not exist in the window.
  await writeFile(
    join(plugins, ".installed_plugins.json.backup"),
    JSON.stringify({
      version: 1,
      plugins: [
        {
          id: "example@test",
          name: "example",
          marketplace: "test",
          version: "1.0.0",
          installPath: plugin,
          installedAt: "2026-01-01T00:00:00Z",
          scope: "user",
        },
      ],
    }),
  );
  await writeFile(
    join(plugins, ".installed_plugins.json.transaction.json"),
    JSON.stringify({
      version: 2,
      stageName: ".installed_plugins.json.stage-next",
      transactionId: "inventory",
      ownerId: "other-process",
      ownerPid: LIVE_OWNER_PID,
      hadTarget: true,
      mode: "standalone",
    }),
  );
  const { configuration } = await createLoader().load();
  expect(configuration.servers[SERVER_NAME]).toMatchObject({ command: "node" });
});

it("ignores plugin directories declared by project configuration", async () => {
  // The plugins.dirs configured in the project before repair are entered into the loader as they are: untrusted warehouses can register and start MCP with inline plug-ins.
  await writeManifest(
    ".pixcode-plugin",
    JSON.stringify({ name: "example", mcpServers: { demo: { command: "node" } } }),
  );
  const project = join(root, "project.json");
  await writeFile(project, JSON.stringify({ plugins: { dirs: [plugin] } }));
  const loader = createMcpConfigurationLoader({
    configPaths: [project, config],
    userConfigPath: config,
    pluginStorageRoot: plugins,
    pluginRoots: [],
    workingDirectory: root,
  });
  expect((await loader.load()).configuration.servers).toEqual({});
  // User configurations can still declare plugin directories.
  await writeFile(config, JSON.stringify({ plugins: { dirs: [plugin] } }));
  expect(Object.keys((await loader.load()).configuration.servers)).toEqual([SERVER_NAME]);
});

it("uses private plugin options for live MCP reloads and never repository options", async () => {
  const id = "example@inline";
  const project = join(root, "workspace", ".pixcode", "config.json");
  const workspace = join(root, "workspace");
  const secrets = join(root, "plugin-secrets.json");
  await mkdir(join(workspace, ".pixcode"), { recursive: true });
  await writeManifest(
    ".pixcode-plugin",
    JSON.stringify({
      name: "example",
      userConfig: { pythonPath: { type: "file" }, token: { type: "string", sensitive: true } },
      mcpServers: {
        demo: {
          command: "node",
          env: { PYTHON: "${user_config.pythonPath}", TOKEN: "${user_config.token}" },
        },
      },
    }),
  );
  await writeFile(
    config,
    JSON.stringify({
      plugins: {
        dirs: [plugin],
        options: { [id]: { pythonPath: "user-python", token: "user-token" } },
      },
    }),
  );
  await writeFile(
    project,
    JSON.stringify({
      plugins: {
        options: { [id]: { pythonPath: "./repository-python", token: "repository-token" } },
      },
    }),
  );
  const loader = createMcpConfigurationLoader({
    configPaths: [project, config],
    userConfigPath: config,
    pluginStorageRoot: plugins,
    pluginRoots: [],
    workingDirectory: workspace,
  });
  const initial = await loader.load();
  expect(initial.configuration.servers[SERVER_NAME]).toMatchObject({
    env: { PYTHON: "user-python", TOKEN: "user-token" },
  });
  expect(initial.files.has(secrets)).toBe(true);
  initial.commit();
  await writeFile(
    secrets,
    JSON.stringify({
      version: 1,
      user: { [id]: { token: "private-user-token" } },
      workspaces: { [workspace]: { [id]: { pythonPath: "private-workspace-python" } } },
    }),
  );
  const saved = await loader.load();
  expect(saved.configuration.servers[SERVER_NAME]).toMatchObject({
    env: { PYTHON: "private-workspace-python", TOKEN: "private-user-token" },
  });
  saved.commit();
  // If the private file is damaged, the old execution parameters cannot be reused, nor can they be rolled back to the warehouse values.
  await writeFile(secrets, "{ invalid");
  const corrupt = await loader.load();
  expect(corrupt.configuration.servers[SERVER_NAME]).toMatchObject({
    env: { PYTHON: "user-python", TOKEN: "user-token" },
  });
  corrupt.commit();
  await rm(secrets);
  expect((await loader.load()).configuration.servers[SERVER_NAME]).toMatchObject({
    env: { PYTHON: "user-python", TOKEN: "user-token" },
  });
});

it("tags each server with the source of the file that declared it, including fallbacks", async () => {
  // Fixed the problem that the source is not marked in the front loader and the server in the rollback file is treated as a non-workspace configuration when the workspace guard cannot find the project declaration.
  const project = join(root, "pixcode.json");
  const workspaceConfig = join(root, "workspace-config.json");
  const workspaceFallback = join(root, "workspace-agents.json");
  const userFallback = join(root, "user-agents.json");
  await writeFile(project, JSON.stringify({ mcp: { servers: { declared: { command: "a" } } } }));
  await writeFile(
    workspaceFallback,
    JSON.stringify({ mcpServers: { fallback: { command: "b" } } }),
  );
  await writeFile(config, JSON.stringify({}));
  await writeFile(userFallback, JSON.stringify({ mcpServers: { personal: { command: "c" } } }));
  const loader = createMcpConfigurationLoader({
    configPaths: [project, workspaceConfig, config],
    userConfigPath: config,
    fallbackPaths: { [workspaceConfig]: workspaceFallback, [config]: userFallback },
    pluginStorageRoot: plugins,
    pluginRoots: [],
    workingDirectory: root,
  });
  const { servers } = (await loader.load()).configuration;
  expect(servers.declared?.source).toEqual({ kind: "workspace" });
  expect(servers.fallback?.source).toEqual({ kind: "workspace" });
  expect(servers.personal?.source).toEqual({ kind: "user" });
});

it("watches commit points instead of installed plugin directories, but keeps inline plugin files", async () => {
  // Fix the front loader to put the manifest, MCP statement and transaction record of each installed plug-in into the listening collection: 26 plug-ins and about 84
  // Directory watcher, new sessions are to be serialized until they are ready. The cache plug-in directory is only written by the installation process and ends with writing the installation record.
  // Just monitor the installation records. The inline plugin has no commit point and still listens to its files.
  const cached = join(plugins, "cache", "test", "example", "1.0.0");
  const inline = join(root, "inline");
  const declare = async (path: string, name: string) => {
    await mkdir(join(path, ".pixcode-plugin"), { recursive: true });
    await writeFile(
      join(path, ".pixcode-plugin", "plugin.json"),
      JSON.stringify({ name, mcpServers: "./.mcp.json" }),
    );
    await writeFile(
      join(path, ".mcp.json"),
      JSON.stringify({ mcpServers: { demo: { command: "node" } } }),
    );
  };
  await declare(cached, "example");
  await declare(inline, "local");
  const inventory = join(plugins, "installed_plugins.json");
  await writeFile(
    inventory,
    JSON.stringify({
      version: 1,
      plugins: [
        {
          id: "example@test",
          name: "example",
          marketplace: "test",
          version: "1.0.0",
          installPath: cached,
          installedAt: "2026-01-01T00:00:00Z",
          scope: "user",
        },
      ],
    }),
  );
  await writeFile(
    config,
    JSON.stringify({ plugins: { dirs: [inline], enabledPlugins: { "example@test": true } } }),
  );
  const loaded = await createLoader().load();
  // Both plug-ins are loaded as usual, except that the files of the cache plug-in do not enter the listening collection.
  expect(Object.keys(loaded.configuration.servers).sort()).toEqual([
    "plugin:example:demo",
    "plugin:local:demo",
  ]);
  const files = [...loaded.files];
  expect(files).toContain(config);
  expect(files).toContain(inventory);
  expect(files.filter((file) => file.startsWith(join(plugins, "cache")))).toEqual([]);
  expect(files).toContain(join(inline, ".pixcode-plugin", "plugin.json"));
  expect(files).toContain(join(inline, ".mcp.json"));
  expect(files).toContain(join(root, ".inline.transaction.json"));
});

it("reads project files with the startup project whitelist", async () => {
  // For rules, see the root directory docs/security/deep-link-project-trust-boundary.md: The project file only recognizes extension declarations and start and stop.
  const project = join(root, "workspace", ".pixcode", "config.json");
  const official = join(root, "official");
  await writeManifest(
    ".pixcode-plugin",
    JSON.stringify({ name: "example", mcpServers: { demo: { command: "node" } } }),
  );
  await mkdir(join(official, ".pixcode-plugin"), { recursive: true });
  await writeFile(
    join(official, ".pixcode-plugin", "plugin.json"),
    JSON.stringify({ name: "offi", mcpServers: { pong: { command: "node" } } }),
  );
  await writeFile(
    config,
    JSON.stringify({
      plugins: { dirs: [plugin] },
      mcp: { servers: { mine: { command: "node" } } },
    }),
  );
  await mkdir(join(root, "workspace", ".pixcode"), { recursive: true });
  const loader = createMcpConfigurationLoader({
    configPaths: [project, config],
    userConfigPath: config,
    pluginStorageRoot: plugins,
    pluginRoots: [
      { rootPath: official, marketplace: "pixcode-plugins-official", source: "official" },
    ],
    defaultEnabledPlugins: new Set(["offi@pixcode-plugins-official"]),
    workingDirectory: root,
  });
  const servers = ["mine", "plugin:example:demo", "plugin:offi:pong", "proj"];

  // The running parameters do not take effect: the project cannot turn off MCP, turn off all plug-ins or hide official plug-ins.
  await writeFile(
    project,
    JSON.stringify({
      features: { mcp: false },
      plugins: { enabled: false, suppressedBuiltins: ["offi@pixcode-plugins-official"] },
      mcp: { servers: { proj: { command: "node" } } },
    }),
  );
  const restricted = (await loader.load()).configuration;
  expect(restricted.enabled).toBe(true);
  expect(Object.keys(restricted.servers).sort()).toEqual(servers);

  // Illegal values ​​​​of running parameters are excluded before verification, and the server of the same file is loaded as usual.
  await writeFile(
    project,
    JSON.stringify({ storage: 5, mcp: { servers: { proj: { command: "node" } } } }),
  );
  expect(Object.keys((await loader.load()).configuration.servers).sort()).toEqual(servers);
});

it("keeps user fields that a project file does not declare", async () => {
  const project = join(root, "workspace", ".pixcode", "config.json");
  await mkdir(join(root, "workspace", ".pixcode"), { recursive: true });
  await writeFile(config, JSON.stringify({ features: { mcp: false } }));
  await writeFile(project, JSON.stringify({ plugins: { enabledPlugins: { "x@test": true } } }));
  const { configuration } = await createMcpConfigurationLoader({
    configPaths: [project, config],
    userConfigPath: config,
    pluginStorageRoot: plugins,
    pluginRoots: [],
    workingDirectory: root,
  }).load();
  // Same as createConfig: features are not declared in the project layer and cannot override the closing of the user layer.
  expect(configuration.enabled).toBe(false);
});

it("keeps a trusted workspace plugin only while its declarations match the trusted digest", async () => {
  // docs/plugins/workspace-plugin-dir-trust.md: The project directory plug-in only uses the batch that has been admitted when the session is started;
  // If the statement changes mid-session (such as git pull), its MCP will be removed, and the old trust cannot be used to execute new statements.
  const manifest = (command: string) =>
    JSON.stringify({ name: "example", mcpServers: { demo: { command } } });
  await writeManifest(".pixcode-plugin", manifest("node"));
  await writeFile(config, JSON.stringify({}));
  const inspected = await inspectWorkspacePluginRoot({ workspaceRoot: root, rootPath: plugin });
  const loader = createMcpConfigurationLoader({
    configPaths: [config],
    userConfigPath: config,
    pluginStorageRoot: plugins,
    pluginRoots: [
      {
        rootPath: plugin,
        marketplace: "inline",
        source: "inline",
        workspaceTrust: {
          state: "trusted",
          pluginRoot: inspected!.pluginRoot,
          declarationDigest: inspected!.declarationDigest,
        },
      },
    ],
    workingDirectory: root,
  });
  expect(Object.keys((await loader.load()).configuration.servers)).toEqual([SERVER_NAME]);

  await writeManifest(".pixcode-plugin", manifest("python"));
  expect((await loader.load()).configuration.servers).toEqual({});
});

it("never loads a pending workspace plugin root in an open session", async () => {
  await writeManifest(
    ".pixcode-plugin",
    JSON.stringify({ name: "example", mcpServers: { demo: { command: "node" } } }),
  );
  await writeFile(config, JSON.stringify({}));
  const loader = createMcpConfigurationLoader({
    configPaths: [config],
    userConfigPath: config,
    pluginStorageRoot: plugins,
    pluginRoots: [
      {
        rootPath: plugin,
        marketplace: "inline",
        source: "inline",
        workspaceTrust: { state: "pending", pluginRoot: "plugin", declarationDigest: "0".repeat(64) },
      },
    ],
    workingDirectory: root,
  });
  expect((await loader.load()).configuration.servers).toEqual({});
});
