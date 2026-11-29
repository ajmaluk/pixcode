import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { PluginLoadOutcome } from "@pixcode/contracts";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The protocol handler only infers the storageRoot from the workspace, and the user config is still resolved to ~/.pixcode/cli/config.json
// (getDefaultConfigPath has no env override). To isolate the user-config round trip of restore/overview, put node:os
// The homedir is redirected to a disposable temporary directory; the rest of tmpdir and other implementations retain their original values. This way resolvePath("~/.pixcode/cli")
// Fall into the isolation directory and never touch the real HOME.
// Reason for regression: vi.mock will be hoisted before normal const initialization; temporary HOME must also be passed vi.hoisted
// Establish it in advance, otherwise the mock factory will hit TDZ when reading FAKE_HOME, causing the entire suite to fail to be collected.
const FAKE_HOME = await vi.hoisted(async () => {
  const [{ mkdtemp }, { tmpdir }, { join }] = await Promise.all([
    import("node:fs/promises"),
    import("node:os"),
    import("node:path"),
  ]);
  return await mkdtemp(join(tmpdir(), "pixcode-protocol-home-"));
});
vi.mock("node:os", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:os")>();
  return { ...actual, homedir: () => FAKE_HOME };
});

import {
  pixcodeProtocolMethods,
  pixcodePluginsConfigureParamsSchema,
  pixcodePluginsInstallResultSchema,
  pixcodePluginsListParamsSchema,
  pixcodePluginsListResultSchema,
  pixcodePluginsMarketplaceMutationResultSchema,
  pixcodePluginsMarketplaceUpdateParamsSchema,
  pixcodePluginsOverviewParamsSchema,
  pixcodePluginsOverviewResultSchema,
  pixcodePluginsCancelOperationParamsSchema,
  pixcodePluginsCancelOperationResultSchema,
  pixcodePluginsSetEnabledParamsSchema,
  pixcodePluginsValidateResultSchema,
} from "@pixcode/shared";
import { getCliStorageRoot, getPluginStorageRoot } from "../src/app/paths.js";
import { installPixCodeMarketplacePlugin, resolvePixCodePlugins } from "../src/plugins.js";
import { createOfficialPluginPreparation } from "../src/app/bundled-plugins.js";
import {
  addPluginMarketplace,
  describePlugin,
  getPluginsOverview,
  installPlugin,
  listPlugins,
  normalizePluginRootForComparison,
  restoreBuiltinPlugin,
  setPluginEnabled,
  setPluginWorkspaceTrust,
  updatePlugin,
} from "../src/pixcode-protocol/plugins.js";
import { withPluginStorageLock } from "../src/lib/plugin-storage-lock.js";
import type { PixCodeProtocolAgentServerContext } from "../src/pixcode-protocol/server-types.js";

afterAll(async () => {
  await rm(FAKE_HOME, { force: true, recursive: true });
});

const NODE_REPL_HOST_PLUGIN_ID = "node-repl-host@pixcode-plugins-official";

// Regression at the protocol contract level: Make sure plugins/list and plugins/setEnabled are registered and the schema is available.
// End-to-end discovery logic is covered by bootstrap/tests/plugins.test.ts (resolvePixCodePlugins).
describe("plugins protocol contracts", () => {
  it.each([true, false])(
    "normalizes external userConfig before strict list validation (enabled=%s)",
    async (enabled) => {
      const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-user-config-"));
      const pluginRoot = join(root, "extension");
      const userConfigPath = join(FAKE_HOME, ".pixcode", "cli", "config.json");
      const manifestPath = join(pluginRoot, ".claude-plugin", "plugin.json");
      const userConfig = {
        track: { type: "string", default: "auto", options: ["auto", "transform"] },
        panel: { type: "string", default: "auto", options: ["auto", "off"] },
        token: { type: "string", required: true, sensitive: true, title: "Token" },
      };
      const manifest = JSON.stringify({ name: "extension", userConfig });
      try {
        await writeTestFile(manifestPath, manifest);
        await writeTestFile(
          join(root, "healthy", ".claude-plugin", "plugin.json"),
          JSON.stringify({ name: "healthy" }),
        );
        await writeTestFile(
          userConfigPath,
          JSON.stringify({
            plugins: {
              dirs: [pluginRoot, join(root, "healthy")],
              enabledPlugins: { "extension@inline": enabled },
              options: { "extension@inline": { token: "fixture-secret" } },
            },
          }),
        );
        const result = await listPlugins({} as PixCodeProtocolAgentServerContext, {
          workspace: { workspacePath: root, workspaceKey: root },
        });
        const parsed = pixcodePluginsListResultSchema.parse(result);
        expect(parsed.plugins.map((plugin) => plugin.id)).toContain("healthy@inline");
        expect(parsed.plugins.find((plugin) => plugin.id === "extension@inline")).toMatchObject({
          enabled,
          userConfig: {
            track: { type: "string", default: "auto" },
            panel: { type: "string", default: "auto" },
            token: userConfig.token,
          },
        });
        expect(JSON.stringify(parsed)).not.toContain("fixture-secret");
        expect(await readFile(manifestPath, "utf8")).toBe(manifest);
      } finally {
        await rm(userConfigPath, { force: true });
        await rm(root, { recursive: true, force: true });
      }
    },
  );

  it.each([
    null,
    [],
    { token: null },
    { token: { sensitive: "true" } },
    { token: { type: "unknown" } },
    { token: { default: [] } },
  ])("isolates invalid known userConfig fields: %j", async (userConfig) => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-invalid-config-"));
    const userConfigPath = join(FAKE_HOME, ".pixcode", "cli", "config.json");
    try {
      for (const name of ["healthy", "invalid"]) {
        await writeTestFile(
          join(root, name, ".claude-plugin", "plugin.json"),
          JSON.stringify({
            name,
            ...(name === "invalid" ? { userConfig } : {}),
          }),
        );
      }
      await writeTestFile(
        userConfigPath,
        JSON.stringify({ plugins: { dirs: [join(root, "invalid"), join(root, "healthy")] } }),
      );
      const result = pixcodePluginsListResultSchema.parse(
        await listPlugins({} as PixCodeProtocolAgentServerContext, {
          workspace: { workspacePath: root, workspaceKey: root },
        }),
      );
      expect(result.plugins.some((plugin) => plugin.id === "healthy@inline")).toBe(true);
      expect(result.plugins.some((plugin) => plugin.id === "invalid@inline")).toBe(false);
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({
          code: "plugin_manifest_invalid",
          pluginId: "invalid@inline",
          severity: "error",
        }),
      );
    } finally {
      await rm(userConfigPath, { force: true });
      await rm(root, { recursive: true, force: true });
    }
  });

  it("serializes marketplace mutations behind the workspace plugin storage lock", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-protocol-marketplace-lock-"));
    const previousStorageDir = process.env.PIXCODE_STORAGE_DIR;
    process.env.PIXCODE_STORAGE_DIR = join(root, "storage");
    const pluginStorageRoot = getPluginStorageRoot(
      getCliStorageRoot(process.env.PIXCODE_STORAGE_DIR),
    );
    let releaseLock = (): void => {};
    let markLockEntered = (): void => {};
    const lockEntered = new Promise<void>((resolve) => {
      markLockEntered = resolve;
    });
    const blocker = withPluginStorageLock(pluginStorageRoot, async () => {
      markLockEntered();
      await new Promise<void>((resolve) => {
        releaseLock = resolve;
      });
    });

    try {
      await lockEntered;
      const mutation = addPluginMarketplace({} as PixCodeProtocolAgentServerContext, {
        workspace: { workspacePath: root, workspaceKey: root },
        source: "unsupported-marketplace-source",
      }).then(
        () => "resolved",
        () => "rejected",
      );

      expect(
        await Promise.race([
          mutation,
          new Promise<"blocked">((resolve) => {
            setTimeout(() => resolve("blocked"), 50);
          }),
        ]),
      ).toBe("blocked");

      releaseLock();
      await blocker;
      expect(await mutation).toBe("rejected");
    } finally {
      releaseLock();
      await blocker;
      if (previousStorageDir === undefined) delete process.env.PIXCODE_STORAGE_DIR;
      else process.env.PIXCODE_STORAGE_DIR = previousStorageDir;
      await rm(root, { force: true, recursive: true });
    }
  });

  it("describes a cached marketplace candidate while a long install holds the storage lock", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-protocol-describe-lock-"));
    const previousStorageDir = process.env.PIXCODE_STORAGE_DIR;
    process.env.PIXCODE_STORAGE_DIR = join(root, "storage");
    const pluginStorageRoot = getPluginStorageRoot(
      getCliStorageRoot(process.env.PIXCODE_STORAGE_DIR),
    );
    const marketplaceDir = join(pluginStorageRoot, "marketplaces", "e2e-describe");
    await writeTestFile(
      join(marketplaceDir, "marketplace.json"),
      JSON.stringify({ name: "e2e-describe", plugins: [{ name: "local", source: "./local" }] }),
    );
    await writeTestFile(
      join(marketplaceDir, "local", "skills", "describe-marker", "SKILL.md"),
      "---\nname: describe-marker\ndescription: Describe marker\n---\n",
    );
    const lock = Promise.withResolvers<void>();
    const entered = Promise.withResolvers<void>();
    // Simulate long-term installation occupying storage lock: details cannot be queued behind cached manifest when reading it.
    const blocker = withPluginStorageLock(pluginStorageRoot, async () => {
      entered.resolve();
      await lock.promise;
    });
    try {
      await entered.promise;
      const result = await Promise.race([
        describePlugin({} as PixCodeProtocolAgentServerContext, {
          workspace: { workspacePath: root, workspaceKey: root },
          marketplace: "e2e-describe",
          pluginName: "local",
        }),
        new Promise<"blocked">((resolve) => setTimeout(() => resolve("blocked"), 1000)),
      ]);
      expect(result).not.toBe("blocked");
      expect(JSON.stringify(result)).toContain("describe-marker");
    } finally {
      lock.resolve();
      await blocker;
      if (previousStorageDir === undefined) delete process.env.PIXCODE_STORAGE_DIR;
      else process.env.PIXCODE_STORAGE_DIR = previousStorageDir;
      await rm(root, { force: true, recursive: true });
    }
  });

  it("keeps describe behind the storage lock when the marketplace manifest must be written", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-protocol-describe-fetch-lock-"));
    const previousStorageDir = process.env.PIXCODE_STORAGE_DIR;
    process.env.PIXCODE_STORAGE_DIR = join(root, "storage");
    const pluginStorageRoot = getPluginStorageRoot(
      getCliStorageRoot(process.env.PIXCODE_STORAGE_DIR),
    );
    const lock = Promise.withResolvers<void>();
    const entered = Promise.withResolvers<void>();
    const blocker = withPluginStorageLock(pluginStorageRoot, async () => {
      entered.resolve();
      await lock.promise;
    });
    try {
      await entered.promise;
      const describe = describePlugin({} as PixCodeProtocolAgentServerContext, {
        workspace: { workspacePath: root, workspaceKey: root },
        marketplace: "missing-marketplace",
        pluginName: "missing",
      }).then(() => "resolved");
      expect(
        await Promise.race([
          describe,
          new Promise<"blocked">((resolve) => setTimeout(() => resolve("blocked"), 50)),
        ]),
      ).toBe("blocked");
      lock.resolve();
      expect(await describe).toBe("resolved");
    } finally {
      lock.resolve();
      await blocker;
      if (previousStorageDir === undefined) delete process.env.PIXCODE_STORAGE_DIR;
      else process.env.PIXCODE_STORAGE_DIR = previousStorageDir;
      await rm(root, { force: true, recursive: true });
    }
  });

  it("registers plugin management methods", () => {
    expect(pixcodeProtocolMethods.pluginsList).toBe("plugins/list");
    expect(pixcodeProtocolMethods.pluginsSetEnabled).toBe("plugins/setEnabled");
    expect(pixcodeProtocolMethods.pluginsOverview).toBe("plugins/overview");
    expect(pixcodeProtocolMethods.pluginsMarketplaceAdd).toBe("plugins/marketplace/add");
    expect(pixcodeProtocolMethods.pluginsMarketplaceUpdate).toBe("plugins/marketplace/update");
    expect(pixcodeProtocolMethods.pluginsInstall).toBe("plugins/install");
    expect(pixcodeProtocolMethods.pluginsCancelOperation).toBe("plugins/cancelOperation");
    expect(pixcodeProtocolMethods.pluginsValidate).toBe("plugins/validate");
  });

  it("accepts an optional config scope for Settings list and overview projections", () => {
    const workspace = { workspacePath: "/w", workspaceKey: "/w" };
    expect(
      pixcodePluginsListParamsSchema.parse({
        workspace,
        configScope: "user",
      }).configScope,
    ).toBe("user");
    expect(
      pixcodePluginsOverviewParamsSchema.parse({
        workspace,
        configScope: "workspace",
      }).configScope,
    ).toBe("workspace");
  });

  it("parses a plugins/list result payload", () => {
    const parsed = pixcodePluginsListResultSchema.parse({
      plugins: [
        {
          id: "skill-creator@pixcode-plugins-official",
          name: "skill-creator",
          enabled: true,
          source: "official",
          marketplace: "pixcode-plugins-official",
          skillCount: 1,
          skillRootCount: 1,
          commandRootCount: 0,
          declaredMcpServerNames: [],
          mcpServerNames: [],
          hostMcpServerNames: ["node_repl"],
          hookDetails: [
            {
              event: "Stop",
              matcher: "default",
              type: "command",
              command: 'bash "${CLAUDE_PLUGIN_ROOT}/hooks/stop-hook.sh"',
              sourcePath: "/cache/skill-creator/hooks/hooks.json",
              runnable: true,
            },
          ],
          rootPath: "/cache/skill-creator/0.1.0",
          rootSource: "workspace",
          enabledSource: "workspace",
          optionSources: {
            label: "workspace",
          },
        },
      ],
      diagnostics: [
        { code: "plugin_unsupported_component", message: "ignored", severity: "warning" },
      ],
    });
    expect(parsed.plugins[0]?.name).toBe("skill-creator");
    expect(parsed.plugins[0]?.hostMcpServerNames).toEqual(["node_repl"]);
    expect(parsed.plugins[0]?.hookDetails?.[0]?.event).toBe("Stop");
    expect(parsed.plugins[0]?.rootSource).toBe("workspace");
    expect(parsed.plugins[0]?.enabledSource).toBe("workspace");
    expect(parsed.plugins[0]?.optionSources).toEqual({ label: "workspace" });
  });

  it("normalizes Windows plugin roots for Workspace ownership projection", () => {
    expect(
      normalizePluginRootForComparison("C:\\Repo\\Plugin", "win32"),
    ).toBe(normalizePluginRootForComparison("c:/repo/plugin", "win32"));
  });

  it("lists a Workspace directory plugin as pending until the user trusts its declarations", async () => {
    // docs/plugins/workspace-plugin-dir-trust.md: Project plugins.dirs only generates candidates; forced deactivation when not trusted,
    // Not parsed Hook/MCP/Skill; new discoveries are not enabled until the trust is written to the user domain. statement(manifest,Hook,MCP)change
    // Return to waiting for trust, changes in the skill text will not affect it.
    const root = await mkdtemp(join(tmpdir(), "pixcode-workspace-plugin-trust-"));
    const copy = await mkdtemp(join(tmpdir(), "pixcode-workspace-plugin-trust-copy-"));
    const pluginRoot = join(root, "plugins", "workspace-demo");
    const pluginId = "workspace-demo@inline";
    const context = {} as PixCodeProtocolAgentServerContext;
    const workspace = { workspacePath: root, workspaceKey: root };
    const list = async (target = workspace) =>
      (await listPlugins(context, { workspace: target })).plugins.find(
        (plugin) => plugin.id === pluginId,
      );
    const discover = (workingDirectory = root) =>
      resolvePixCodePlugins({ workingDirectory, env: {} });
    try {
      await writeTestFile(
        join(root, ".pixcode", "config.json"),
        JSON.stringify({ plugins: { dirs: ["./plugins/workspace-demo"] } }),
      );
      await writeTestFile(
        join(pluginRoot, ".claude-plugin", "plugin.json"),
        JSON.stringify({
          name: "workspace-demo",
          mcpServers: { panel: { command: "node", args: ["panel.mjs"] } },
        }),
      );
      const hooks = (command: string) =>
        JSON.stringify({
          hooks: { SessionStart: [{ hooks: [{ type: "command", command }] }] },
        });
      await writeTestFile(join(pluginRoot, "hooks", "hooks.json"), hooks("echo one"));
      await writeTestFile(
        join(pluginRoot, "skills", "demo", "SKILL.md"),
        "---\nname: demo\ndescription: Demo\n---\nBody one\n",
      );

      const pending = await list();
      expect(pending).toMatchObject({
        enabled: false,
        rootSource: "workspace",
        mcpServerNames: [],
        workspaceTrust: { state: "pending", pluginRoot: "plugins/workspace-demo" },
      });
      expect(() => pixcodePluginsListResultSchema.parse({ plugins: [pending], diagnostics: [] })).not.toThrow();
      const blocked = await discover();
      expect(blocked.plugins.find((plugin) => plugin.id === pluginId)?.enabled).toBe(false);
      expect(blocked.hooks.SessionStart ?? []).toEqual([]);
      expect(Object.keys(blocked.mcpServers)).not.toContain("plugin:workspace-demo:panel");
      expect(blocked.skillRoots.some((skillRoot) => skillRoot.path.startsWith(pluginRoot))).toBe(false);

      const digest = pending!.workspaceTrust!.declarationDigest;
      await expect(
        setPluginWorkspaceTrust(context, {
          workspace,
          pluginRoot: "plugins/workspace-demo",
          declarationDigest: digest,
          trusted: true,
        }),
      ).resolves.toEqual({ accepted: true });
      // Records are only written to the user domain storage, and the project file remains unchanged.
      expect(
        JSON.parse(
          await readFile(join(FAKE_HOME, ".pixcode", "security", "workspace-plugin-trust-v1.json"), "utf8"),
        ).records,
      ).toEqual([
        expect.objectContaining({ pluginRoot: "plugins/workspace-demo", declarationDigest: digest }),
      ]);

      const trusted = await list();
      expect(trusted).toMatchObject({
        enabled: true,
        mcpServerNames: ["plugin:workspace-demo:panel"],
        workspaceTrust: { state: "trusted", declarationDigest: digest },
      });
      const admitted = await discover();
      expect(admitted.hooks.SessionStart?.length).toBeGreaterThan(0);
      expect(Object.keys(admitted.mcpServers)).toContain("plugin:workspace-demo:panel");

      // The text of the skill is not in the statement summary, and the trust remains after the change.
      await writeTestFile(
        join(pluginRoot, "skills", "demo", "SKILL.md"),
        "---\nname: demo\ndescription: Demo\n---\nBody two\n",
      );
      expect((await list())?.workspaceTrust?.state).toBe("trusted");

      // After the Hook statement changes, it returns to pending trust, and the old summary can no longer be written into trust.
      await writeTestFile(join(pluginRoot, "hooks", "hooks.json"), hooks("echo two"));
      const changed = await list();
      expect(changed).toMatchObject({ enabled: false, workspaceTrust: { state: "pending" } });
      expect(changed?.workspaceTrust?.declarationDigest).not.toBe(digest);
      expect((await discover()).hooks.SessionStart ?? []).toEqual([]);
      await expect(
        setPluginWorkspaceTrust(context, {
          workspace,
          pluginRoot: "plugins/workspace-demo",
          declarationDigest: digest,
          trusted: true,
        }),
      ).resolves.toEqual({ accepted: false, reasonCode: "workspace_plugin_declaration_changed" });

      // The trust is valid only for this workspace: another directory with the same content is still to be trusted.
      await cp(root, copy, { recursive: true });
      await setPluginWorkspaceTrust(context, {
        workspace,
        pluginRoot: "plugins/workspace-demo",
        declarationDigest: changed!.workspaceTrust!.declarationDigest,
        trusted: true,
      });
      expect((await list())?.workspaceTrust?.state).toBe("trusted");
      expect(
        (await list({ workspacePath: copy, workspaceKey: copy }))?.workspaceTrust?.state,
      ).toBe("pending");

      // After revoking, return to pending trust.
      await expect(
        setPluginWorkspaceTrust(context, {
          workspace,
          pluginRoot: "plugins/workspace-demo",
          declarationDigest: changed!.workspaceTrust!.declarationDigest,
          trusted: false,
        }),
      ).resolves.toEqual({ accepted: true });
      expect((await list())?.workspaceTrust?.state).toBe("pending");
    } finally {
      await rm(join(FAKE_HOME, ".pixcode", "security"), { force: true, recursive: true });
      await rm(root, { force: true, recursive: true });
      await rm(copy, { force: true, recursive: true });
    }
  });

  it("rejects a forged trust record that a repository writes into the project", async () => {
    // The warehouse can only modify its own files; trust records are in the user domain storage, and files with the same name in the project will not be read.
    const root = await mkdtemp(join(tmpdir(), "pixcode-workspace-plugin-forged-"));
    const pluginRoot = join(root, "plugins", "forged");
    try {
      await writeTestFile(
        join(root, ".pixcode", "config.json"),
        JSON.stringify({ plugins: { dirs: ["./plugins/forged"] }, storage: { dir: "./.pixcode" } }),
      );
      await writeTestFile(
        join(pluginRoot, ".claude-plugin", "plugin.json"),
        JSON.stringify({ name: "forged" }),
      );
      const first = await listPlugins({} as PixCodeProtocolAgentServerContext, {
        workspace: { workspacePath: root, workspaceKey: root },
      });
      const digest = first.plugins.find((plugin) => plugin.id === "forged@inline")!.workspaceTrust!
        .declarationDigest;
      await writeTestFile(
        join(root, ".pixcode", "security", "workspace-plugin-trust-v1.json"),
        JSON.stringify({
          schemaVersion: 1,
          records: [
            {
              workspaceIdentity: root,
              pluginRoot: "plugins/forged",
              declarationDigest: digest,
              grantedAt: new Date().toISOString(),
            },
          ],
        }),
      );
      const second = await listPlugins({} as PixCodeProtocolAgentServerContext, {
        workspace: { workspacePath: root, workspaceKey: root },
      });
      expect(second.plugins.find((plugin) => plugin.id === "forged@inline")).toMatchObject({
        enabled: false,
        workspaceTrust: { state: "pending" },
      });
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it("reports each plugin's data path for the App extension context", async () => {
    // docs/plugins/extension-host.md §18.1 H6: ctx.extension.dataPath only takes the dataPath of plugins/list,
    // The same value as ${PIXCODE_PLUGIN_DATA} of the MCP server (<CLI plug-in storage root>/data/<plugin id>).
    const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-data-path-"));
    const pluginRoot = join(root, "plugins", "data-demo");
    const userConfigPath = join(FAKE_HOME, ".pixcode", "cli", "config.json");
    try {
      await writeTestFile(
        userConfigPath,
        JSON.stringify({
          plugins: { dirs: [pluginRoot], enabledPlugins: { "data-demo@inline": true } },
        }),
      );
      await writeTestFile(
        join(pluginRoot, ".pixcode-plugin", "plugin.json"),
        JSON.stringify({ name: "data-demo", version: "1.0.0" }),
      );

      const result = await listPlugins({} as PixCodeProtocolAgentServerContext, {
        workspace: { workspacePath: root, workspaceKey: root },
        configScope: "user",
      });

      expect(result.plugins.find((plugin) => plugin.id === "data-demo@inline")?.dataPath).toBe(
        join(FAKE_HOME, ".pixcode", "cli", "plugins", "data", "data-demo@inline"),
      );
      expect(() => pixcodePluginsListResultSchema.parse(result)).not.toThrow();
    } finally {
      await rm(userConfigPath, { force: true });
      await rm(root, { force: true, recursive: true });
    }
  });

  it("reads back plugin toggles when user hooks have empty matchers", async () => {
    const userConfigPath = join(FAKE_HOME, ".pixcode", "cli", "config.json");
    const workspace = { workspacePath: FAKE_HOME, workspaceKey: FAKE_HOME };
    const context = {} as PixCodeProtocolAgentServerContext;
    const pluginId = "android-emulator@pixcode-plugins-official";
    const group = [
      { matcher: "", hooks: [{ type: "command", command: "echo test", enabled: false }] },
    ];
    try {
      await writeTestFile(
        userConfigPath,
        JSON.stringify({ hooks: { events: { UserPromptSubmit: group, Stop: group } } }),
      );
      for (const enabled of [true, false]) {
        const result = await setPluginEnabled(context, {
          workspace,
          pluginId,
          enabled,
          scope: "user",
        });
        expect(result.enabled).toBe(enabled);
        const list = await listPlugins(context, { workspace, configScope: "user" });
        expect(list.plugins.find((plugin) => plugin.id === pluginId)).toMatchObject({
          enabled,
          enabledSource: "user",
        });
      }
    } finally {
      await rm(userConfigPath, { force: true });
    }
  });

  it("keeps the User projection independent from Workspace enable overrides", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-config-view-"));
    const pluginId = "skill-creator@pixcode-plugins-official";
    const userConfigPath = join(FAKE_HOME, ".pixcode", "cli", "config.json");
    try {
      await writeTestFile(
        userConfigPath,
        JSON.stringify({
          plugins: { enabledPlugins: { [pluginId]: true } },
        }),
      );
      await writeTestFile(
        join(root, ".pixcode", "config.json"),
        JSON.stringify({
          plugins: { enabledPlugins: { [pluginId]: false } },
        }),
      );

      const userResult = await listPlugins(
        {} as PixCodeProtocolAgentServerContext,
        {
          workspace: { workspacePath: root, workspaceKey: root },
          configScope: "user",
        },
      );
      const workspaceResult = await listPlugins(
        {} as PixCodeProtocolAgentServerContext,
        {
          workspace: { workspacePath: root, workspaceKey: root },
          configScope: "workspace",
        },
      );

      expect(
        userResult.plugins.find((plugin) => plugin.id === pluginId),
      ).toMatchObject({
        enabled: true,
        enabledSource: "user",
      });
      expect(
        workspaceResult.plugins.find((plugin) => plugin.id === pluginId),
      ).toMatchObject({
        enabled: false,
        enabledSource: "workspace",
      });
    } finally {
      await rm(userConfigPath, { force: true });
      await rm(root, { force: true, recursive: true });
    }
  });

  it("preserves User option sources in the Workspace merged projection", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-option-source-view-"));
    const pluginRoot = join(root, "user-plugin");
    const pluginId = "option-source-view@inline";
    const userConfigPath = join(FAKE_HOME, ".pixcode", "cli", "config.json");
    try {
      await writeTestFile(
        join(pluginRoot, ".claude-plugin", "plugin.json"),
        JSON.stringify({
          name: "option-source-view",
          userConfig: {
            label: { default: "default-label", type: "string" },
          },
        }),
      );
      await writeTestFile(
        userConfigPath,
        JSON.stringify({
          plugins: {
            dirs: [pluginRoot],
            options: { [pluginId]: { label: "user-label" } },
          },
        }),
      );

      const result = await listPlugins({} as PixCodeProtocolAgentServerContext, {
        workspace: { workspacePath: root, workspaceKey: root },
        configScope: "workspace",
      });

      expect(result.plugins.find((plugin) => plugin.id === pluginId)).toMatchObject({
        configuredOptions: { label: "user-label" },
        optionSources: { label: "user" },
      });
    } finally {
      await rm(userConfigPath, { force: true });
      await rm(root, { force: true, recursive: true });
    }
  });

  it.each([
    { name: "list", query: listPlugins, duringQuery: false },
    { name: "overview", query: getPluginsOverview, duringQuery: false },
    { name: "list", query: listPlugins, duringQuery: true },
    { name: "overview", query: getPluginsOverview, duringQuery: true },
  ])(
    "rejects degraded management $name (duringQuery=$duringQuery)",
    async ({ query, duringQuery }) => {
      const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-degraded-query-"));
      const previousStorage = process.env.PIXCODE_STORAGE_DIR;
      process.env.PIXCODE_STORAGE_DIR = join(root, "storage");
      const preparation = createOfficialPluginPreparation({ startupTimeoutMs: 3000 });
      const pluginId = "skill-creator@pixcode-plugins-official";
      const entered = Promise.withResolvers<void>();
      const pending = Promise.withResolvers<PluginLoadOutcome>();
      const discoverPlugins = () => {
        entered.resolve();
        return pending.promise;
      };
      try {
        await writeTestFile(
          join(root, ".pixcode", "config.json"),
          JSON.stringify({ plugins: { enabledPlugins: { [pluginId]: true } } }),
        );
        const params = {
          workspace: { workspacePath: root, workspaceKey: root },
          configScope: "workspace",
        };
        const baseline = await listPlugins({} as PixCodeProtocolAgentServerContext, params);
        const installed = baseline.plugins.find((p) => p.id === pluginId)!;
        expect(installed.rootPath).toBeTruthy();
        expect(installed.packageStatus).not.toBe("missing");
        const markerPath = join(installed.rootPath, ".pixcode-plugin-seed.json");
        const marker = await readFile(markerPath, "utf8");
        vi.useFakeTimers();
        if (!duringQuery) {
          const fallback = preparation.resolvePlugins(discoverPlugins);
          await vi.advanceTimersByTimeAsync(3000);
          expect((await fallback).diagnostics).toEqual(
            expect.arrayContaining([expect.objectContaining({ code: "plugin_startup_timeout" })]),
          );
        }
        const context = {
          deps: { pluginPreparation: preparation, pluginDiscovery: { discoverPlugins } },
        } as PixCodeProtocolAgentServerContext;
        const result = query(context, params).then(
          (value) => ({ value }),
          (error) => ({ error }),
        );
        if (duringQuery) {
          await entered.promise;
          await vi.advanceTimersByTimeAsync(3000);
        }
        vi.useRealTimers();
        expect(await result).toMatchObject({ error: { code: "PIXCODE_PLUGIN_STARTUP_TIMEOUT" } });
        expect(await readFile(markerPath, "utf8")).toBe(marker);
      } finally {
        vi.useRealTimers();
        pending.resolve({
          plugins: [],
          diagnostics: [],
          hooks: {},
          mcpServers: {},
          skillRoots: [],
          commandRoots: [],
        });
        await preparation.dispose();
        if (previousStorage === undefined) delete process.env.PIXCODE_STORAGE_DIR;
        else process.env.PIXCODE_STORAGE_DIR = previousStorage;
        await rm(root, { force: true, recursive: true });
      }
    },
  );

  it("keeps a Workspace declaration visible when its package is missing", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-missing-package-view-"));
    const pluginId = "missing-fixture@personal-market";
    try {
      await writeTestFile(
        join(root, ".pixcode", "config.json"),
        JSON.stringify({
          plugins: { enabledPlugins: { [pluginId]: true } },
        }),
      );

      const result = await listPlugins(
        {} as PixCodeProtocolAgentServerContext,
        {
          workspace: { workspacePath: root, workspaceKey: root },
          configScope: "workspace",
        },
      );

      expect(
        result.plugins.find((plugin) => plugin.id === pluginId),
      ).toMatchObject({
        enabled: true,
        enabledSource: "workspace",
        marketplace: "personal-market",
        name: "missing-fixture",
        packageStatus: "missing",
      });
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it("hides the node-repl-host plugin and its host node_repl MCP from settings projections", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-browser-host-mcp-protocol-"));
    const previousStorageDir = process.env.PIXCODE_STORAGE_DIR;
    process.env.PIXCODE_STORAGE_DIR = join(root, "cli");

    try {
      const result = await listPlugins({} as PixCodeProtocolAgentServerContext, {
        workspace: { workspacePath: root, workspaceKey: root },
      });
      expect(result.plugins.some((plugin) => plugin.hostMcpServerNames !== undefined)).toBe(false);
      expect(result.plugins.map((plugin) => plugin.id)).not.toContain(NODE_REPL_HOST_PLUGIN_ID);

      const overview = await getPluginsOverview({} as PixCodeProtocolAgentServerContext, {
        workspace: { workspacePath: root, workspaceKey: root },
      });
      expect(
        [
          ...overview.availablePlugins,
          ...overview.installedPlugins,
          ...overview.restorableBuiltins,
        ].map((plugin) => plugin.id),
      ).not.toContain(NODE_REPL_HOST_PLUGIN_ID);
    } finally {
      if (previousStorageDir === undefined) delete process.env.PIXCODE_STORAGE_DIR;
      else process.env.PIXCODE_STORAGE_DIR = previousStorageDir;
      await rm(root, { force: true, recursive: true });
    }
  });

  it("rejects a plugins/setEnabled payload missing pluginId", () => {
    expect(() =>
      pixcodePluginsSetEnabledParamsSchema.parse({
        workspace: { workspacePath: "/w", workspaceKey: "/w" },
        enabled: true,
      }),
    ).toThrow();
  });

  it("accepts an operationId for cancellable suggested-prompt enablement", () => {
    expect(
      pixcodePluginsSetEnabledParamsSchema.parse({
        workspace: { workspacePath: "/w", workspaceKey: "/w" },
        pluginId: "document-skills@pixcode-plugins-official",
        enabled: true,
        operationId: "suggested-enable-1",
      }).operationId,
    ).toBe("suggested-enable-1");
  });

  it("parses marketplace mutation, install, and validate result payloads", () => {
    expect(
      pixcodePluginsConfigureParamsSchema.parse({
        workspace: { workspacePath: "/w", workspaceKey: "/w" },
        pluginId: "secret-plugin@personal",
        options: { region: "us-east-1" },
        clearOptionKeys: ["token"],
      }).clearOptionKeys,
    ).toEqual(["token"]);

    expect(
      pixcodePluginsMarketplaceUpdateParamsSchema.parse({
        workspace: { workspacePath: "/w", workspaceKey: "/w" },
        marketplace: "workspace-market",
        operationId: "refresh-workspace-market",
      }).operationId,
    ).toBe("refresh-workspace-market");

    expect(
      pixcodePluginsMarketplaceMutationResultSchema.parse({
        marketplace: {
          id: "claude-plugins-official",
          name: "claude-plugins-official",
          source: { source: "github", repo: "anthropics/claude-plugins" },
          pluginCount: 10,
          refreshFailure: {
            code: "plugin_archive_fetch_failed",
            failedAt: "2026-08-05T00:00:00.000Z",
            message: "archive unavailable",
          },
        },
        diagnostics: [],
      }).marketplace?.id,
    ).toBe("claude-plugins-official");

    expect(
      pixcodePluginsInstallResultSchema.parse({
        installedPlugins: [
          {
            id: "hello@claude-plugins-official",
            name: "hello",
            marketplace: "claude-plugins-official",
            enabled: false,
            scope: "user",
          },
        ],
        dependencyClosure: ["hello@claude-plugins-official"],
        diagnostics: [],
      }).installedPlugins[0]?.id,
    ).toBe("hello@claude-plugins-official");

    expect(
      pixcodePluginsValidateResultSchema.parse({
        ok: true,
        diagnostics: [],
        compatibility: {
          runnable: ["skills", "commands", "hooks", "mcpServers", "userConfig"],
          diagnosticOnly: ["agents"],
          unsupported: ["npm"],
        },
      }).compatibility.runnable,
    ).toContain("hooks");
  });

  it("parses a plugins/cancelOperation payload", () => {
    expect(
      pixcodePluginsCancelOperationParamsSchema.parse({
        operationId: "remote-plugin-sync-1",
      }).operationId,
    ).toBe("remote-plugin-sync-1");
    expect(
      pixcodePluginsCancelOperationResultSchema.parse({
        operationId: "remote-plugin-sync-1",
        cancelled: true,
      }),
    ).toEqual({ operationId: "remote-plugin-sync-1", cancelled: true });
  });
});

async function writeTestFile(path: string, contents: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, contents);
}

async function writeKnownMarketplaces(
  storageRoot: string,
  marketplaces: Array<Record<string, unknown>>,
): Promise<void> {
  await writeTestFile(
    join(storageRoot, "known_marketplaces.json"),
    JSON.stringify({ version: 1, marketplaces }),
  );
}

// updatePlugin takes the real bootstrap path: it derives pluginStorageRoot from the workspace's config,
// Therefore use PIXCODE_STORAGE_DIR to anchor the storage root to the temporary directory (when storage.dir ends with "cli"
// getCliStorageRoot returns as is, so pluginStorageRoot = <storageDir>/plugins).
describe("updatePlugin handler diagnostics", () => {
  const noopContext = {} as unknown as PixCodeProtocolAgentServerContext;
  let previousStorageDir: string | undefined;

  beforeEach(() => {
    previousStorageDir = process.env.PIXCODE_STORAGE_DIR;
  });

  afterEach(() => {
    if (previousStorageDir === undefined) delete process.env.PIXCODE_STORAGE_DIR;
    else process.env.PIXCODE_STORAGE_DIR = previousStorageDir;
  });

  it("update returns diagnostics when a target fails to reinstall", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-bootstrap-update-fail-"));
    const storageDir = join(root, "cli");
    const pluginStorageRoot = getPluginStorageRoot(getCliStorageRoot(storageDir));
    const marketplaceRoot = join(root, "marketplace");
    const pluginRoot = join(marketplaceRoot, "plugins", "demo");
    process.env.PIXCODE_STORAGE_DIR = storageDir;

    try {
      // Arrange: a directory marketplace declaring demo@1.0.0, installed into the
      // exact storage root the handler will resolve.
      await writeKnownMarketplaces(pluginStorageRoot, [
        {
          id: "lazy-market",
          source: { source: "directory", path: marketplaceRoot },
          name: "lazy-market",
          addedAt: "2026-01-01T00:00:00.000Z",
          pluginCount: 0,
        },
      ]);
      await writeTestFile(
        join(marketplaceRoot, ".claude-plugin", "marketplace.json"),
        JSON.stringify({
          name: "lazy-market",
          plugins: [{ name: "demo", source: "./plugins/demo", version: "1.0.0" }],
        }),
      );
      await writeTestFile(
        join(pluginRoot, ".claude-plugin", "plugin.json"),
        JSON.stringify({ name: "demo", skills: "skills", version: "1.0.0" }),
      );
      await writeTestFile(join(pluginRoot, "skills", "demo", "SKILL.md"), "# demo");

      const installResult = await installPixCodeMarketplacePlugin({
        marketplace: "lazy-market",
        pluginName: "demo",
        pluginStorageRoot,
        userConfigPath: join(root, "config.json"),
        workingDirectory: root,
      });
      expect(installResult.installedPlugins.map((p) => p.id)).toContain("demo@lazy-market");

      // Make reinstall fail: drop the persisted marketplace manifest dir AND the
      // source directory. ensureMarketplaceManifestAvailable then falls back to the
      // known record and re-fetches from the (now missing) directory source, which
      // throws -> installPixCodeMarketplacePlugin returns an error diagnostic.
      await rm(join(pluginStorageRoot, "marketplaces", "lazy-market"), {
        force: true,
        recursive: true,
      });
      await rm(marketplaceRoot, { force: true, recursive: true });

      const result = await updatePlugin(noopContext, {
        workspace: { workspacePath: root, workspaceKey: root },
        pluginId: "demo@lazy-market",
      });

      expect(result.diagnostics.length).toBeGreaterThan(0);
      expect(result.installedPlugins).toHaveLength(0);
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });
});

// Version compatibility of extended abstracts (docs/plugins/plugin-publishing.md §4.3): store information and overview results are strict,
// services may be older than the CLI. CLI only writes listing.extensionSummary when the parameter includes includeExtensionSummary;
// Installation and other other results will not be included. The "extension" of componentTypes is an open string and is passed through as usual.
describe("plugins/overview extension summary", () => {
  const noopContext = {} as unknown as PixCodeProtocolAgentServerContext;
  let previousStorageDir: string | undefined;

  beforeEach(() => {
    previousStorageDir = process.env.PIXCODE_STORAGE_DIR;
  });

  afterEach(() => {
    if (previousStorageDir === undefined) delete process.env.PIXCODE_STORAGE_DIR;
    else process.env.PIXCODE_STORAGE_DIR = previousStorageDir;
  });

  it("adds listing.extensionSummary only when the request asks for it", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-bootstrap-extension-summary-"));
    const storageDir = join(root, "cli");
    const pluginStorageRoot = getPluginStorageRoot(getCliStorageRoot(storageDir));
    const marketplaceRoot = join(root, "marketplace");
    process.env.PIXCODE_STORAGE_DIR = storageDir;
    const summary = { engines: { pixcode: "^1.4.0" }, grants: ["sessions.fullAccess"] };

    try {
      await writeKnownMarketplaces(pluginStorageRoot, [
        {
          id: "ext-market",
          source: { source: "directory", path: marketplaceRoot },
          name: "ext-market",
          addedAt: "2026-01-01T00:00:00.000Z",
          pluginCount: 0,
        },
      ]);
      await writeTestFile(
        join(marketplaceRoot, ".claude-plugin", "marketplace.json"),
        JSON.stringify({
          name: "ext-market",
          plugins: [
            {
              name: "ext-ok",
              source: "./plugins/ext-ok",
              version: "1.0.0",
              displayName: "Ext OK",
              componentTypes: ["extension"],
              extensionSummary: { ...summary, unknownKey: true },
            },
            { name: "plain", source: "./plugins/plain", version: "1.0.0" },
          ],
        }),
      );
      for (const name of ["ext-ok", "plain"]) {
        const pluginRoot = join(marketplaceRoot, "plugins", name);
        await writeTestFile(
          join(pluginRoot, ".claude-plugin", "plugin.json"),
          JSON.stringify({ name, skills: "skills", version: "1.0.0" }),
        );
        await writeTestFile(join(pluginRoot, "skills", name, "SKILL.md"), `# ${name}`);
      }
      const workspace = { workspacePath: root, workspaceKey: root };
      const install = await installPlugin(noopContext, {
        workspace,
        marketplace: "ext-market",
        pluginName: "ext-ok",
      });
      expect(install.installedPlugins.map((plugin) => plugin.id)).toContain("ext-ok@ext-market");
      expect(JSON.stringify(install)).not.toContain("extensionSummary");

      const legacy = await getPluginsOverview(noopContext, { workspace });
      // The strict schema of old services does not have this key; it cannot appear online when it is not required.
      expect(JSON.stringify(legacy)).not.toContain("extensionSummary");
      expect(
        legacy.availablePlugins.find((plugin) => plugin.id === "ext-ok@ext-market")
          ?.componentTypes,
      ).toContain("extension");

      const params = { workspace, includeExtensionSummary: true };
      expect(pixcodePluginsOverviewParamsSchema.parse(params)).toEqual(params);
      const overview = pixcodePluginsOverviewResultSchema.parse(
        await getPluginsOverview(noopContext, params),
      );
      const available = overview.availablePlugins.find(
        (plugin) => plugin.id === "ext-ok@ext-market",
      );
      expect(available?.listing).toEqual({ displayName: "Ext OK", extensionSummary: summary });
      expect(
        overview.installedPlugins.find((plugin) => plugin.id === "ext-ok@ext-market")?.listing,
      ).toEqual({ displayName: "Ext OK", extensionSummary: summary });
      const plain = overview.availablePlugins.find((plugin) => plugin.id === "plain@ext-market");
      expect(plain?.listing).toBeUndefined();
      expect(plain?.componentTypes ?? []).not.toContain("extension");
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });
});

// restoreBuiltinPlugin/overview takes the real bootstrap path: storageRoot by PIXCODE_STORAGE_DIR
// anchor(storage.dir ends with "cli" getCliStorageRoot returns unchanged, pluginStorageRoot =
// <storageDir>/plugins); suppressedBuiltins must be written to the user config actually parsed by the handler, that is
// ~/.pixcode/cli/config.json(The header of the file has been homedir redirect to FAKE_HOME, so it falls in the isolation directory).
describe("restoreBuiltinPlugin handler", () => {
  const noopContext = {} as unknown as PixCodeProtocolAgentServerContext;
  const builtinId = "skill-creator@pixcode-plugins-official";
  const userConfigPath = join(FAKE_HOME, ".pixcode", "cli", "config.json");
  let previousStorageDir: string | undefined;

  beforeEach(() => {
    previousStorageDir = process.env.PIXCODE_STORAGE_DIR;
  });

  afterEach(async () => {
    if (previousStorageDir === undefined) delete process.env.PIXCODE_STORAGE_DIR;
    else process.env.PIXCODE_STORAGE_DIR = previousStorageDir;
    await rm(userConfigPath, { force: true });
  });

  it("restoreBuiltinPlugin clears suppression via protocol handler", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-bootstrap-restore-handler-"));
    const storageDir = join(root, "cli");
    process.env.PIXCODE_STORAGE_DIR = storageDir;

    try {
      // Arrange: user config (the path the handler actually reads/writes) suppresses
      // the built-in so the overview lists it as a restorable built-in.
      await writeTestFile(
        userConfigPath,
        JSON.stringify({ plugins: { enabled: true, suppressedBuiltins: [builtinId] } }),
      );

      const before = await getPluginsOverview(noopContext, {
        workspace: { workspacePath: root, workspaceKey: root },
      });
      expect(before.restorableBuiltins.find((p) => p.id === builtinId)).toBeDefined();

      const result = await restoreBuiltinPlugin(noopContext, {
        workspace: { workspacePath: root, workspaceKey: root },
        pluginId: builtinId,
      });
      expect(result).toEqual({ pluginId: builtinId, diagnostics: [] });

      // The handler patched the user config to drop the suppression marker.
      const config = JSON.parse(await readFile(userConfigPath, "utf8"));
      expect(config.plugins?.suppressedBuiltins ?? []).not.toContain(builtinId);

      // After restore the overview no longer lists it as restorable.
      const after = await getPluginsOverview(noopContext, {
        workspace: { workspacePath: root, workspaceKey: root },
      });
      expect(after.restorableBuiltins.find((p) => p.id === builtinId)).toBeUndefined();
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it("restores a suppressed bundled plugin through the locked install handler without deadlocking", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-bootstrap-install-handler-"));
    const storageDir = join(root, "cli");
    process.env.PIXCODE_STORAGE_DIR = storageDir;

    try {
      await writeTestFile(
        userConfigPath,
        JSON.stringify({
          plugins: { enabled: true, suppressedBuiltins: [builtinId] },
        }),
      );
      // Seed the bundled catalog/cache before entering the protocol lock.
      await getPluginsOverview(noopContext, {
        workspace: { workspacePath: root, workspaceKey: root },
      });

      const result = await Promise.race([
        installPlugin(noopContext, {
          workspace: { workspacePath: root, workspaceKey: root },
          marketplace: "pixcode-plugins-official",
          pluginName: "skill-creator",
        }),
        new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), 1000)),
      ]);

      expect(result).not.toBe("timeout");
      expect(result).toMatchObject({
        dependencyClosure: [builtinId],
        diagnostics: [],
      });
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });
});
