import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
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
  execInRemoteContainer,
  readRemoteContainerFile,
  readRemoteDockerContainer,
  remoteContainerPathExists,
  writeRemoteContainerFile,
} from "#e2e/helpers/remote-docker-target";
import {
  connectSSHWorkspace,
  prepareSSHConnectionPage,
  readSSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// DSYNC-07: Settings → Data Synchronization → Device → Push inline plug-in (docs/remote/data-sync.md "plug-in").
// The remote end is the local machine Docker runner(or server queue) provides the real Linux Container; used for remote assertions docker exec read container ~/.pixcode.
const CASE_MARKER = "E2E_DSYNC_07_PLUGIN_PUSH";
const PLUGIN_NAME = "e2e-dsync-plugin";
const PLUGIN_KEY = `${PLUGIN_NAME}@inline`;
const REMOTE_PLUGIN_DIR = `/home/dev/.pixcode/plugins/${PLUGIN_NAME}`;
const REMOTE_CONFIG = "/home/dev/.pixcode/cli/config.json";
const REMOTE_DATA_MARKER = `${CASE_MARKER}_REMOTE_DATA`;
const BIG_PLUGIN_NAME = "e2e-dsync-big-plugin";
const BIG_PLUGIN_KEY = `${BIG_PLUGIN_NAME}@inline`;
const REMOTE_BIG_PLUGIN_DIR = `/home/dev/.pixcode/plugins/${BIG_PLUGIN_NAME}`;
// 32MiB random content: If RPC expands the archive into a JSON number array (about 3.6 times), it will exceed the remote WebSocket single message limit of 100MiB;
// Transfers ~43MiB in base64 (~4/3x).
const BIG_PLUGIN_PAYLOAD_BYTES = 32 * 1024 * 1024;

function localPluginDir(): string {
  return join(getE2EAppDataPaths().homeDir, ".pixcode", "plugins", PLUGIN_NAME);
}

async function writeLocalPlugin(version: string): Promise<void> {
  const dir = localPluginDir();
  await mkdir(join(dir, ".pixcode-plugin"), { recursive: true });
  await writeFile(
    join(dir, ".pixcode-plugin", "plugin.json"),
    `${JSON.stringify({ name: PLUGIN_NAME, version, description: "data sync e2e plugin" }, null, 2)}\n`,
  );
  await mkdir(join(dir, "skills", "dsync-hello"), { recursive: true });
  await writeFile(
    join(dir, "skills", "dsync-hello", "SKILL.md"),
    `---\nname: dsync-hello\ndescription: ${CASE_MARKER} ${version}\n---\nHello ${version}\n`,
  );
  // The local data/ is running data and should not be pushed to the remote end.
  await mkdir(join(dir, "data"), { recursive: true });
  await writeFile(join(dir, "data", "local.json"), `{"marker":"${CASE_MARKER}_LOCAL_DATA"}\n`);
}

/** Register the plugin directory to plugins.dirs in the local config.json (retain existing fields). */
async function registerLocalPlugin(pluginDir = localPluginDir()): Promise<void> {
  const configPath = join(getE2EAppDataPaths().homeDir, ".pixcode", "cli", "config.json");
  let config: Record<string, unknown> = {};
  try {
    config = JSON.parse(await readFile(configPath, "utf-8")) as Record<string, unknown>;
  } catch {
    config = {};
  }
  const plugins = (config.plugins ?? {}) as Record<string, unknown>;
  const dirs = Array.isArray(plugins.dirs) ? (plugins.dirs as string[]) : [];
  await mkdir(join(configPath, ".."), { recursive: true });
  await writeFile(
    configPath,
    `${JSON.stringify({ ...config, plugins: { ...plugins, dirs: [...dirs, pluginDir] } }, null, 2)}\n`,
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
    timeout: 60_000,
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

async function pushPluginsAndWait(): Promise<void> {
  await clickTestIdByDom("remote-sync-push", {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Push plugin button is unavailable`,
  });
  // The "sync again" button label below is zh-CN locale copy.
  await browser.waitUntil(async () => (await readButtonText("remote-sync-push")) === "再次同步", {
    timeout: 120_000,
    timeoutMsg: `${CASE_MARKER}: Push plugin did not complete`,
  });
}

async function openPluginsTab(): Promise<void> {
  await clickTestIdByDom("remote-sync-device-action", { timeout: 30_000 });
  await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
  await clickTestIdByDom("remote-sync-tab-plugins", {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Sync dialog has no plugin category`,
  });
}

async function readRemoteConfig(container: string): Promise<{ plugins?: { dirs?: string[] } }> {
  return JSON.parse(await readRemoteContainerFile(container, REMOTE_CONFIG)) as {
    plugins?: { dirs?: string[] };
  };
}

describe(`${CASE_MARKER}: data sync page pushes inline plugins`, () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DSYNC-07-01/02 New plug-ins are written to the remote end and registered in plugins.dirs; after the local version is updated, the remote end is updated in place and data/ remains unchanged.", async function () {
    this.timeout(20 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const container = readRemoteDockerContainer(CASE_MARKER);
    const workspacePath = config.workspacePaths[0];

    await writeLocalPlugin("1.0.0");
    await registerLocalPlugin();

    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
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

    // DSYNC-07-01: Only inline plug-ins that exist on the local machine display "Push" and are checked by default; after pushing, both the remote directory and plugins.dirs are written.
    await openPluginsTab();
    const newRow = await waitForRowStatus(PLUGIN_KEY, "push", "New plugin did not show as 'Push'");
    expect(newRow.checked).toBe("true");
    await pushPluginsAndWait();
    await waitForRowStatus(PLUGIN_KEY, "synced", "Plugin did not become 'Synced' after push");
    expect(
      await readRemoteContainerFile(container, `${REMOTE_PLUGIN_DIR}/.pixcode-plugin/plugin.json`),
    ).toContain('"version": "1.0.0"');
    expect(
      await readRemoteContainerFile(container, `${REMOTE_PLUGIN_DIR}/skills/dsync-hello/SKILL.md`),
    ).toContain("Hello 1.0.0");
    expect(await remoteContainerPathExists(container, `${REMOTE_PLUGIN_DIR}/data`)).toBe(false);
    expect((await readRemoteConfig(container)).plugins?.dirs).toContain(REMOTE_PLUGIN_DIR);

    // DSYNC-07-02: The remote plug-in has its own data/; after the local version is upgraded, "1.0.0 → 1.1.0 · Update" is displayed. After pushing, it is updated in place, and data/ remains unchanged.
    await writeRemoteContainerFile(
      container,
      `${REMOTE_PLUGIN_DIR}/data/state.json`,
      `{"marker":"${REMOTE_DATA_MARKER}"}\n`,
    );
    await writeLocalPlugin("1.1.0");
    await clickTestIdByDom("remote-sync-tab-overview");
    await clickTestIdByDom("remote-sync-close");
    await openPluginsTab();
    const updateRow = await waitForRowStatus(
      PLUGIN_KEY,
      "update",
      "New local version did not show as 'Update'",
    );
    expect(updateRow.checked).toBe("true");
    expect(updateRow.text).toContain("1.0.0");
    expect(updateRow.text).toContain("1.1.0");
    await pushPluginsAndWait();
    await waitForRowStatus(PLUGIN_KEY, "synced", "Plugin did not become 'Synced' after update");
    expect(
      await readRemoteContainerFile(container, `${REMOTE_PLUGIN_DIR}/.pixcode-plugin/plugin.json`),
    ).toContain('"version": "1.1.0"');
    expect(
      await readRemoteContainerFile(container, `${REMOTE_PLUGIN_DIR}/skills/dsync-hello/SKILL.md`),
    ).toContain("Hello 1.1.0");
    expect(
      await readRemoteContainerFile(container, `${REMOTE_PLUGIN_DIR}/data/state.json`),
    ).toContain(REMOTE_DATA_MARKER);
    // Update the directory without duplicate registration.
    expect(
      (await readRemoteConfig(container)).plugins?.dirs?.filter((dir) => dir === REMOTE_PLUGIN_DIR),
    ).toHaveLength(1);
  });

  it("DSYNC-07-03 The inline plug-in of about 32MB was pushed successfully, and the complete content was received at the remote end.", async function () {
    this.timeout(15 * 60_000);
    const container = readRemoteDockerContainer(CASE_MARKER);
    // Continuation of DSYNC-07-01/02: The pop-up window stops at the plug-in category.
    await clickTestIdByDom("remote-sync-tab-overview");
    await clickTestIdByDom("remote-sync-close");

    const dir = join(getE2EAppDataPaths().homeDir, ".pixcode", "plugins", BIG_PLUGIN_NAME);
    await mkdir(join(dir, ".pixcode-plugin"), { recursive: true });
    await writeFile(
      join(dir, ".pixcode-plugin", "plugin.json"),
      `${JSON.stringify({ name: BIG_PLUGIN_NAME, version: "1.0.0", description: "large data sync e2e plugin" }, null, 2)}\n`,
    );
    await writeFile(join(dir, "payload.bin"), randomBytes(BIG_PLUGIN_PAYLOAD_BYTES));
    await registerLocalPlugin(dir);

    await openPluginsTab();
    const bigRow = await waitForRowStatus(
      BIG_PLUGIN_KEY,
      "push",
      "Large plugin did not show as 'Push'",
    );
    expect(bigRow.checked).toBe("true");
    await clickTestIdByDom("remote-sync-push", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Push plugin button is unavailable`,
    });
    await browser
      .waitUntil(async () => (await readRowState(BIG_PLUGIN_KEY))?.status === "synced", {
        timeout: 5 * 60_000,
        interval: 1_000,
      })
      .catch(async (error: unknown) => {
        const state = await readRowState(BIG_PLUGIN_KEY);
        const pushError = await browser.execute(
          () => document.querySelector('[data-testid="remote-sync-push-error"]')?.textContent ?? "",
        );
        throw new Error(
          `${CASE_MARKER}: Large plugin did not become 'Synced' after push; row=${JSON.stringify(state)}; category error=${pushError}`,
          { cause: error },
        );
      });
    const remoteSize = (
      await execInRemoteContainer(container, [
        "stat",
        "-c",
        "%s",
        `${REMOTE_BIG_PLUGIN_DIR}/payload.bin`,
      ])
    ).stdout.trim();
    expect(Number(remoteSize)).toBe(BIG_PLUGIN_PAYLOAD_BYTES);
    expect((await readRemoteConfig(container)).plugins?.dirs).toContain(REMOTE_BIG_PLUGIN_DIR);
    await clickTestIdByDom("remote-sync-tab-overview");
    await clickTestIdByDom("remote-sync-close");
  });
});
