import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import {
  addMarketplaceSourceThroughAgent,
  createPluginLifecycleFixture,
  installMarketplacePluginThroughAgent,
  PLUGIN_LIFECYCLE_ID,
  PLUGIN_LIFECYCLE_MARKETPLACE_ID,
  PLUGIN_LIFECYCLE_NAME,
  waitUntilPluginList,
} from "#e2e/helpers/plugin-management-lifecycle";
import {
  readRemoteContainerFile,
  readRemoteDockerContainer,
} from "#e2e/helpers/remote-docker-target";
import {
  connectSSHWorkspace,
  prepareSSHConnectionPage,
  readSSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// DSYNC-08: Settings → Data synchronization → Device → Push marketplace plug-in (docs/remote/data-sync.md "plug-in · marketplace plug-in").
// This machine installs the plug-in from Personal Source's local directory marketplace; when pushing, first mirror the marketplace list and plug-in source code to the remote end.
// again at the far end add + install. For remote assertion docker exec read container ~/.pixcode. Overwrite the old plug-in synchronization pop-up window WPL-011 scene.
const CASE_MARKER = "E2E_DSYNC_08_MARKETPLACE_PLUGIN_PUSH";
const ROW_KEY = PLUGIN_LIFECYCLE_ID.toLowerCase();
const REMOTE_PLUGIN_STORAGE = "/home/dev/.pixcode/cli/plugins";
const REMOTE_CONFIG = "/home/dev/.pixcode/cli/config.json";

/** This machine sets the plug-in to disabled (write the User config directly, and the CLI re-reads it every time it is requested), which is used to assert that the enabled status is consistent with the push. */
async function disableLocalPlugin(): Promise<void> {
  const configPath = join(getE2EAppDataPaths().storageRoot, "cli", "config.json");
  const config = JSON.parse(await readFile(configPath, "utf-8")) as Record<string, unknown>;
  const plugins = (config.plugins ?? {}) as Record<string, unknown>;
  const enabledPlugins = (plugins.enabledPlugins ?? {}) as Record<string, boolean>;
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        ...config,
        plugins: {
          ...plugins,
          enabledPlugins: { ...enabledPlugins, [PLUGIN_LIFECYCLE_ID]: false },
        },
      },
      null,
      2,
    )}\n`,
  );
}

async function readRowState(key: string) {
  return await browser.execute((rowTestId) => {
    const row = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-testid]")).find(
      (element) => element.dataset.testid === rowTestId,
    );
    return row
      ? {
          status: row.dataset.syncStatus ?? null,
          checked: row.getAttribute("aria-checked"),
          text: row.textContent ?? "",
        }
      : null;
  }, `remote-sync-row-${key}`);
}

async function waitForRowStatus(key: string, status: string, timeoutMsg: string) {
  await browser.waitUntil(async () => (await readRowState(key))?.status === status, {
    timeout: 120_000,
    timeoutMsg: `${CASE_MARKER}: ${timeoutMsg}`,
  });
  return (await readRowState(key))!;
}

async function readButtonText(buttonTestId: string): Promise<string> {
  return await browser.execute(
    (id) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? "",
    buttonTestId,
  );
}

async function readRemoteJson(container: string, path: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readRemoteContainerFile(container, path)) as Record<string, unknown>;
}

describe(`${CASE_MARKER}: data sync page pushes marketplace plugins`, () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DSYNC-08-01 The marketplace plug-in from the local directory is mirrored to the remote end and installed, and the enabled status is consistent with the local machine.", async function () {
    this.timeout(20 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const container = readRemoteDockerContainer(CASE_MARKER);
    const workspacePath = config.workspacePaths[0];

    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });

    // Native: Add a local directory marketplace, install one of the plugins, and deactivate it.
    const fixture = await createPluginLifecycleFixture("1.0.0");
    await addMarketplaceSourceThroughAgent(fixture.marketplaceRoot);
    await installMarketplacePluginThroughAgent(
      PLUGIN_LIFECYCLE_NAME,
      PLUGIN_LIFECYCLE_MARKETPLACE_ID,
    );
    await disableLocalPlugin();
    await waitUntilPluginList(
      (list) => list.plugins.some((plugin) => plugin.id === PLUGIN_LIFECYCLE_ID && !plugin.enabled),
      `${CASE_MARKER}: Local plugin did not become disabled`,
    );

    await connectSSHWorkspace({ caseMarker: CASE_MARKER, config, workspacePath });

    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 30_000 });
    await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 30_000 });
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "dataSync"), {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Settings page has no data sync section`,
    });
    await waitForTestIdByDom("remote-sync-device-list", {
      timeout: 60_000,
      timeoutMsg: `${CASE_MARKER}: Data sync page has no online devices`,
    });
    await clickTestIdByDom("remote-sync-device-action", { timeout: 30_000 });
    await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
    await clickTestIdByDom("remote-sync-tab-plugins", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Sync dialog has no plugin category`,
    });

    // Only marketplace plug-ins that exist on this machine display "Push" and are checked by default.
    const row = await waitForRowStatus(
      ROW_KEY,
      "push",
      "Marketplace plugin did not show as 'Push'",
    );
    expect(row.checked).toBe("true");
    expect(row.text).toContain(PLUGIN_LIFECYCLE_MARKETPLACE_ID);

    await clickTestIdByDom("remote-sync-push", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Push plugin button is unavailable`,
    });
    // The "sync again" button label below is zh-CN locale copy.
    await browser.waitUntil(async () => (await readButtonText("remote-sync-push")) === "再次同步", {
      timeout: 300_000,
      timeoutMsg: `${CASE_MARKER}: Push plugin did not complete`,
    });
    await waitForRowStatus(
      ROW_KEY,
      "synced",
      "Marketplace plugin did not become 'Synced' after push",
    );
    expect(
      await browser.execute(() =>
        document.querySelector('[data-testid^="remote-sync-row-error-"]'),
      ),
    ).toBeNull();

    // Remote: The marketplace source is a copy mirrored to ~/.pixcode/plugins/marketplace-sources, and the plugin is installed with User scope and disabled.
    const knownMarketplaces = await readRemoteContainerFile(
      container,
      `${REMOTE_PLUGIN_STORAGE}/known_marketplaces.json`,
    );
    expect(knownMarketplaces).toContain(PLUGIN_LIFECYCLE_MARKETPLACE_ID);
    expect(knownMarketplaces).toContain("/home/dev/.pixcode/plugins/marketplace-sources/");
    const installed = await readRemoteContainerFile(
      container,
      `${REMOTE_PLUGIN_STORAGE}/installed_plugins.json`,
    );
    expect(installed).toContain(PLUGIN_LIFECYCLE_ID);
    const remoteConfig = await readRemoteJson(container, REMOTE_CONFIG);
    const enabledPlugins = ((remoteConfig.plugins ?? {}) as Record<string, unknown>)
      .enabledPlugins as Record<string, boolean> | undefined;
    expect(enabledPlugins?.[PLUGIN_LIFECYCLE_ID]).toBe(false);
  });
});
