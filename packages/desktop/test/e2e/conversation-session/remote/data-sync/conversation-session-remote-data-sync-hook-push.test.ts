import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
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

// DSYNC-11: Settings → Data Sync → Devices → Push Hook (docs/remote/data-sync.md "Hook").
// Only synchronize the hooks of the local ~/.pixcode/cli/config.json; merge them into remote events[events] when writing, matcher the same group,
// Existing hooks and other configurations on the remote end are retained as they are, and root-level enabled is only turned on but not turned off. Remote assertion uses docker exec to read config.json in the container.
const CASE_MARKER = "E2E_DSYNC_11_HOOK_PUSH";
const REMOTE_CLI_CONFIG = "/home/dev/.pixcode/cli/config.json";
const PUSHED_HOOK = {
  type: "command",
  command: `echo ${CASE_MARKER} post-bash`,
  timeout: 30,
  statusMessage: "E2E hook",
};
const REMOTE_EXISTING_BASH = { type: "command", command: `echo ${CASE_MARKER} remote-bash` };
const REMOTE_EXISTING_EDIT = { type: "command", command: `echo ${CASE_MARKER} remote-edit` };
const REMOTE_PRE_TOOL = { type: "command", command: `echo ${CASE_MARKER} remote-pre` };

type HookConfigFile = Record<string, unknown> & {
  hooks?: Record<string, unknown> & { enabled?: boolean; events?: Record<string, unknown> };
};

/** The key of the hook line is the normalized hash: the line is found by the full command shown within the line. */
async function readHookRow(command: string) {
  return await browser.execute((text) => {
    const row = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-testid^="remote-sync-row-"]'),
    ].find((candidate) => candidate.textContent?.includes(text));
    return row
      ? {
          key: row.dataset.syncKey ?? null,
          status: row.dataset.syncStatus ?? null,
          checked: row.getAttribute("aria-checked"),
          text: row.textContent ?? "",
        }
      : null;
  }, command);
}

async function waitForHookRowStatus(command: string, status: string, timeoutMsg: string) {
  await browser.waitUntil(async () => (await readHookRow(command))?.status === status, {
    timeout: 60_000,
    timeoutMsg: `${CASE_MARKER}: ${timeoutMsg}`,
  });
  return (await readHookRow(command))!;
}

/** Read and rewrite native config.json: only write hooks and retain other E2E preset configurations. */
async function writeLocalHooks(homeDir: string) {
  const configPath = join(homeDir, ".pixcode", "cli", "config.json");
  let config: Record<string, unknown> = {};
  try {
    config = JSON.parse(await readFile(configPath, "utf-8")) as Record<string, unknown>;
  } catch {
    config = {};
  }
  await mkdir(dirname(configPath), { recursive: true });
  await writeFile(
    configPath,
    JSON.stringify(
      {
        ...config,
        hooks: {
          enabled: true,
          events: { PostToolUse: [{ matcher: "Bash", hooks: [PUSHED_HOOK] }] },
        },
      },
      null,
      2,
    ),
  );
}

/** Read and modify remote config.json: retain the fields written during the connection process, and preset the remote's own hooks (root-level shutdown). */
async function seedRemoteHooks(container: string): Promise<HookConfigFile> {
  const existing = (await remoteContainerPathExists(container, REMOTE_CLI_CONFIG))
    ? (JSON.parse(await readRemoteContainerFile(container, REMOTE_CLI_CONFIG)) as HookConfigFile)
    : {};
  const seeded: HookConfigFile = {
    ...existing,
    hooks: {
      enabled: false,
      timeoutMs: 45_000,
      events: {
        PostToolUse: [
          { matcher: "Edit", hooks: [REMOTE_EXISTING_EDIT] },
          { matcher: "Bash", hooks: [REMOTE_EXISTING_BASH] },
        ],
        PreToolUse: [{ hooks: [REMOTE_PRE_TOOL] }],
      },
    },
  };
  await writeRemoteContainerFile(container, REMOTE_CLI_CONFIG, JSON.stringify(seeded, null, 2));
  return seeded;
}

describe(`${CASE_MARKER}: data sync page pushes hooks`, () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DSYNC-11-01 pushes a PostToolUse hook and merges it into the same matcher group at the remote end. The original hook and configuration at the remote end are retained, and the root-level switch is turned on.", async function () {
    this.timeout(20 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const container = readRemoteDockerContainer(CASE_MARKER);
    const workspacePath = config.workspacePaths[0];
    const { homeDir } = getE2EAppDataPaths();

    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    await connectSSHWorkspace({ caseMarker: CASE_MARKER, config, workspacePath });
    await writeLocalHooks(homeDir);
    const seeded = await seedRemoteHooks(container);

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
    await clickTestIdByDom("remote-sync-device-action");
    await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });

    // There is a row of hooks in the overview; on the category page, the hook is "Push" and is checked by default. Events, matchers and complete commands are displayed in the row.
    await waitForTestIdByDom("remote-sync-overview-hooks", {
      timeout: 60_000,
      timeoutMsg: `${CASE_MARKER}: Overview has no hooks row`,
    });
    await clickTestIdByDom("remote-sync-tab-hooks");
    const row = await waitForHookRowStatus(
      PUSHED_HOOK.command,
      "push",
      "Hook did not show as 'Push'",
    );
    expect(row.checked).toBe("true");
    expect(row.text).toContain("PostToolUse · Bash");
    expect(row.text).toContain(PUSHED_HOOK.command);

    await clickTestIdByDom("remote-sync-push", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Push hook button is unavailable`,
    });
    await waitForHookRowStatus(
      PUSHED_HOOK.command,
      "synced",
      "Hook did not become 'Synced' after push",
    );

    const remoteConfig = JSON.parse(
      await readRemoteContainerFile(container, REMOTE_CLI_CONFIG),
    ) as HookConfigFile;
    // Leave other configuration fields as is.
    const { hooks: _seededHooks, ...seededRest } = seeded;
    const { hooks: remoteHooks, ...remoteRest } = remoteConfig;
    expect(remoteRest).toEqual(seededRest);
    expect(remoteHooks).toEqual({
      enabled: true,
      timeoutMs: 45_000,
      events: {
        PostToolUse: [
          { matcher: "Edit", hooks: [REMOTE_EXISTING_EDIT] },
          { matcher: "Bash", hooks: [REMOTE_EXISTING_BASH, PUSHED_HOOK] },
        ],
        PreToolUse: [{ hooks: [REMOTE_PRE_TOOL] }],
      },
    });
  });
});
