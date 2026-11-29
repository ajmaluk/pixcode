import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { PixCodePluginInfo } from "@pixcode/shared";
import { clearAppData, getE2EAppDataPaths, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import {
  addMarketplaceSourceThroughAgent,
  getPluginList,
  getPluginOverview,
  installMarketplacePluginThroughAgent,
  requirePluginManualReview,
  updateMarketplaceThroughAgent,
} from "#e2e/helpers/plugin-management-lifecycle";

const CLAUDE_MARKETPLACE_ID = "claude-plugins-official";
const CLAUDE_HTTP_PLUGIN_NAME = "aikido";
const CLAUDE_HTTP_PLUGIN_ID = `${CLAUDE_HTTP_PLUGIN_NAME}@${CLAUDE_MARKETPLACE_ID}`;
const NON_GITHUB_GIT_PROBE = "https://gitlab.example.invalid/e2e/no-git-plugin.git";
const REAL_HTTP_INSTALL_TIMEOUT_MS = 600_000;

describe("PLM-LC-011 Desktop real Claude plugin HTTP install without Git", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Refresh Claude Marketplace via GitHub Archive and install real plugins when Git is unavailable", async function () {
    this.timeout(REAL_HTTP_INSTALL_TIMEOUT_MS);
    requirePluginManualReview();
    // WebDriver's executeAsync defaults to 30 seconds; the real public network download is completed by the Agent, and the Renderer bridge only
    // Waiting for RPC results, the test threshold must cover the 180-second single request limit of the production HTTP client.
    await browser.setTimeout({ script: REAL_HTTP_INSTALL_TIMEOUT_MS });

    // The global empty draft does not mount the workspace App, so the old test action does not exist; enter the project draft first.
    await waitForWorkspaceApp(getE2EAppDataPaths().workspace, 45000);
    await startDraftFromProject(getE2EAppDataPaths().workspace);
    const gitBinary = await browser.electron.execute(() => process.env.PIXCODE_GIT_BINARY ?? "");
    expect(gitBinary).toContain("missing-bin");
    expect(existsSync(gitBinary)).toBe(false);

    // The first step is to rely on non-GitHub sources of Git: only when the Agent actually gets the missing binary will it return
    // plugin_git_unavailable. In this way, subsequent success cannot be misjudged as Archive success by Git installed on the development machine.
    let probeFailure = "";
    try {
      await addMarketplaceSourceThroughAgent(NON_GITHUB_GIT_PROBE);
    } catch (error) {
      // The mutation's error diagnostic will be promoted to an exception by the RPC boundary; here verify what the user actually sees
      // The executable prompt also proves that the subsequent successful Archive is not secretly using Git on the development machine.
      probeFailure = error instanceof Error ? error.message : String(error);
    }
    expect(probeFailure).toContain("git is unavailable on this Agent Host");

    // Take the real service link of Renderer test bridge -> Host -> Agent Protocol. Public network archive is capturing packets
    // It can take several minutes under proxy, so the rendering noise of the 278 store cards and third-party icons is not superimposed.
    const refresh = await updateMarketplaceThroughAgent(CLAUDE_MARKETPLACE_ID);
    expect(refresh.diagnostics).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ severity: "error" })]),
    );

    const before = await getPluginOverview();
    expect(before.marketplaces.find((item) => item.id === CLAUDE_MARKETPLACE_ID)).toMatchObject({
      id: CLAUDE_MARKETPLACE_ID,
    });
    expect(
      before.availablePlugins.find((plugin) => plugin.id === CLAUDE_HTTP_PLUGIN_ID),
    ).toMatchObject({
      installed: false,
      marketplace: CLAUDE_MARKETPLACE_ID,
      name: CLAUDE_HTTP_PLUGIN_NAME,
    });

    const install = await installMarketplacePluginThroughAgent(
      CLAUDE_HTTP_PLUGIN_NAME,
      CLAUDE_MARKETPLACE_ID,
    );
    expect(install.diagnostics).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ severity: "error" })]),
    );
    expect(install.installedPlugins).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: CLAUDE_HTTP_PLUGIN_ID })]),
    );

    const pluginStorageRoot = join(getE2EAppDataPaths().storageRoot, "cli", "plugins");
    const installed = readInstalledRecord(pluginStorageRoot);
    expect(installed.source).toMatchObject({
      source: "url",
      url: "https://github.com/AikidoSec/aikido-claude-plugin.git",
    });
    expect(installed.source?.sha ?? "").toMatch(/^[a-f0-9]{40}$/u);
    expect(existsSync(join(installed.installPath, ".claude-plugin", "plugin.json"))).toBe(true);

    const marketplaceRoot = join(pluginStorageRoot, "marketplaces", CLAUDE_MARKETPLACE_ID);
    // `git clone` will carry `.git`; GitHub Archive will not. Both caches have no evidence that `.git` is out-of-process.
    expect(existsSync(join(marketplaceRoot, ".git"))).toBe(false);
    expect(existsSync(join(installed.installPath, ".git"))).toBe(false);

    const plugin = (await getPluginList()).plugins.find(
      (item) => item.id === CLAUDE_HTTP_PLUGIN_ID,
    );
    expect(plugin).toMatchObject({
      enabled: true,
      rootPath: installed.installPath,
      version: installed.version,
    });
    expect(componentNames(plugin, "mcp")).not.toHaveLength(0);
  });
});

function readInstalledRecord(pluginStorageRoot: string): {
  installPath: string;
  source?: { sha?: string; source?: string; url?: string };
  version: string;
} {
  const state = JSON.parse(
    readFileSync(join(pluginStorageRoot, "installed_plugins.json"), "utf-8"),
  ) as {
    plugins?: Array<{
      id?: string;
      installPath?: string;
      source?: { sha?: string; source?: string; url?: string };
      version?: string;
    }>;
  };
  const record = state.plugins?.find((plugin) => plugin.id === CLAUDE_HTTP_PLUGIN_ID);
  if (!record?.installPath || !record.version) {
    throw new Error(`Installed record missing for ${CLAUDE_HTTP_PLUGIN_ID}`);
  }
  return {
    installPath: record.installPath,
    ...(record.source ? { source: record.source } : {}),
    version: record.version,
  };
}

function componentNames(plugin: PixCodePluginInfo | undefined, kind: "mcp"): string[] {
  return (
    plugin?.components?.find((group) => group.kind === kind)?.items.map((item) => item.name) ?? []
  );
}
