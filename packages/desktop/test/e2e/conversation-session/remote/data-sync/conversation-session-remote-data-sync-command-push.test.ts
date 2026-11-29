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
} from "#e2e/helpers/remote-docker-target";
import {
  connectSSHWorkspace,
  prepareSSHConnectionPage,
  readSSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// DSYNC-10: Settings → Data Sync → Device → Push Command (docs/remote/data-sync.md "Command").
// native source merge ~/.pixcode/commands and ~/.agents/commands, unified writing to the remote end ~/.pixcode/commands;
// Remote assertion uses docker exec to read files in the container and enable override of ~/.pixcode/cli/config.json.
const CASE_MARKER = "E2E_DSYNC_10_COMMAND_PUSH";
const NESTED_KEY = "/e2e-dsync/commit";
const AGENTS_KEY = "/e2e-dsync-review";
const REMOTE_COMMANDS = "/home/dev/.pixcode/commands";
const REMOTE_CLI_CONFIG = "/home/dev/.pixcode/cli/config.json";

const NESTED_CONTENT = [
  "---",
  "description: Write a commit message",
  `x-e2e-marker: ${CASE_MARKER} # keep comment`,
  "---",
  "Write a commit message for the staged diff.",
  "",
].join("\n");
const AGENTS_CONTENT = [
  "---",
  "description: Review the diff from the compat directory",
  "---",
  "Review the diff.",
  "",
].join("\n");

async function readRowState(key: string) {
  return await browser.execute((rowTestId) => {
    const row = document.querySelector<HTMLButtonElement>(`[data-testid="${rowTestId}"]`);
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

/** Read and rewrite native config.json: add only one command to disable overwriting and retain other E2E preset configurations. */
async function disableLocalCommand(homeDir: string, filePath: string) {
  const configPath = join(homeDir, ".pixcode", "cli", "config.json");
  let config: Record<string, unknown> = {};
  try {
    config = JSON.parse(await readFile(configPath, "utf-8")) as Record<string, unknown>;
  } catch {
    config = {};
  }
  const command = (config.command ?? {}) as Record<string, unknown>;
  await mkdir(dirname(configPath), { recursive: true });
  await writeFile(
    configPath,
    JSON.stringify({ ...config, command: { ...command, [filePath]: { enable: false } } }, null, 2),
  );
}

describe(`${CASE_MARKER}: data sync page pushes commands`, () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DSYNC-10-01 pushes disabled commands in subdirectories and commands from ~/.agents, remotely writes ~/.pixcode/commands and remains disabled", async function () {
    this.timeout(20 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const container = readRemoteDockerContainer(CASE_MARKER);
    const workspacePath = config.workspacePaths[0];
    const { homeDir } = getE2EAppDataPaths();

    const nestedPath = join(homeDir, ".pixcode", "commands", "e2e-dsync", "commit.md");
    const agentsPath = join(homeDir, ".agents", "commands", "e2e-dsync-review.md");
    await mkdir(dirname(nestedPath), { recursive: true });
    await writeFile(nestedPath, NESTED_CONTENT);
    await mkdir(dirname(agentsPath), { recursive: true });
    await writeFile(agentsPath, AGENTS_CONTENT);

    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    await connectSSHWorkspace({ caseMarker: CASE_MARKER, config, workspacePath });
    await disableLocalCommand(homeDir, nestedPath);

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

    // The overview has one command line; after entering the category page, both commands are "Push" and checked by default.
    await waitForTestIdByDom("remote-sync-overview-commands", {
      timeout: 60_000,
      timeoutMsg: `${CASE_MARKER}: Overview has no commands row`,
    });
    await clickTestIdByDom("remote-sync-tab-commands");
    const nestedRow = await waitForRowStatus(
      NESTED_KEY,
      "push",
      "Nested command did not show as 'Push'",
    );
    expect(nestedRow.checked).toBe("true");
    expect(nestedRow.text).toContain(NESTED_KEY);
    const agentsRow = await waitForRowStatus(
      AGENTS_KEY,
      "push",
      ".agents command did not show as 'Push'",
    );
    expect(agentsRow.checked).toBe("true");

    await clickTestIdByDom("remote-sync-push", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Push command button is unavailable`,
    });
    await waitForRowStatus(
      NESTED_KEY,
      "synced",
      "Nested command did not become 'Synced' after push",
    );
    await waitForRowStatus(
      AGENTS_KEY,
      "synced",
      ".agents command did not become 'Synced' after push",
    );

    const remoteNested = `${REMOTE_COMMANDS}/e2e-dsync/commit.md`;
    expect(await readRemoteContainerFile(container, remoteNested)).toBe(NESTED_CONTENT);
    expect(await readRemoteContainerFile(container, `${REMOTE_COMMANDS}/e2e-dsync-review.md`)).toBe(
      AGENTS_CONTENT,
    );
    // Disables overwriting conversion to remote absolute paths.
    const remoteConfig = JSON.parse(
      await readRemoteContainerFile(container, REMOTE_CLI_CONFIG),
    ) as { command?: Record<string, { enable?: boolean }> };
    expect(remoteConfig.command?.[remoteNested]).toEqual({ enable: false });
    expect(remoteConfig.command?.[`${REMOTE_COMMANDS}/e2e-dsync-review.md`]).toBeUndefined();
  });
});
