import { mkdir, writeFile } from "node:fs/promises";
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
} from "#e2e/helpers/remote-docker-target";
import {
  connectSSHWorkspace,
  prepareSSHConnectionPage,
  readSSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// DSYNC-06: Settings → Data Synchronization → Device → Push MCP Server (docs/remote/data-sync.md "MCP Server").
// The remote end is a real Linux container provided by the local Docker runner (or server queue); the remote end asserts using docker exec to read the config.json in the container.
const CASE_MARKER = "E2E_DSYNC_06_MCP_PUSH";
const STDIO_SERVER = "E2E-Dsync-Stdio";
const STDIO_KEY = STDIO_SERVER.toLowerCase();
const FILESYSTEM_SERVER = "filesystem";
const REMOTE_HOME = "/home/dev";
const REMOTE_CONFIG = `${REMOTE_HOME}/.pixcode/cli/config.json`;

async function writeLocalMcpServers(home: string): Promise<void> {
  const dir = join(home, ".pixcode", "cli");
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, "config.json"),
    `${JSON.stringify(
      {
        mcp: {
          servers: {
            // Non-filesystem classes: args/env/cwd are written to the remote as-is.
            [STDIO_SERVER]: {
              command: "node",
              args: ["-e", "process.exit(0)", join(home, "tool.js")],
              env: { E2E_TOKEN: CASE_MARKER },
            },
            // Filesystem class: The local home in args is rewritten as the remote home; the deactivated status of the local machine is carried over with the new creation.
            [FILESYSTEM_SERVER]: {
              command: "npx",
              args: ["-y", "@modelcontextprotocol/server-filesystem", join(home, "projects")],
              enabled: false,
            },
          },
        },
      },
      null,
      2,
    )}\n`,
  );
}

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

async function readButtonText(buttonTestId: string): Promise<string> {
  return await browser.execute(
    (id) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? "",
    buttonTestId,
  );
}

describe(`${CASE_MARKER}: data sync page pushes MCP servers`, () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DSYNC-06-01 pushes stdio MCP and filesystem MCP: the remote configuration is written as it is, and the filesystem path is rewritten as the remote home", async function () {
    this.timeout(20 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const container = readRemoteDockerContainer(CASE_MARKER);
    const workspacePath = config.workspacePaths[0];
    const localHome = getE2EAppDataPaths().homeDir;

    await writeLocalMcpServers(localHome);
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
    await clickTestIdByDom("remote-sync-device-action");
    await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });

    // There is an MCP row in the overview; when you enter the category page, both items are "Push" and checked by default, and the name retains its original case.
    await waitForTestIdByDom("remote-sync-overview-mcp", { timeout: 30_000 });
    await clickTestIdByDom("remote-sync-tab-mcp");
    const stdioRow = await waitForRowStatus(STDIO_KEY, "push", "stdio MCP did not show as 'Push'");
    expect(stdioRow.checked).toBe("true");
    expect(stdioRow.text).toContain(STDIO_SERVER);
    const fsRow = await waitForRowStatus(
      FILESYSTEM_SERVER,
      "push",
      "filesystem MCP did not show as 'Push'",
    );
    expect(fsRow.checked).toBe("true");

    await clickTestIdByDom("remote-sync-push", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Push MCP button is unavailable`,
    });
    // The "sync again" button label below is zh-CN locale copy.
    await browser.waitUntil(async () => (await readButtonText("remote-sync-push")) === "再次同步", {
      timeout: 120_000,
      timeoutMsg: `${CASE_MARKER}: Push MCP did not complete`,
    });
    // Re-compare after pushing: After the path is rewritten, both ends are consistent, and the filesystem MCP will not be judged as a difference due to different homes.
    await waitForRowStatus(STDIO_KEY, "synced", "stdio MCP did not become 'Synced' after push");
    await waitForRowStatus(
      FILESYSTEM_SERVER,
      "synced",
      "filesystem MCP did not become 'Synced' after push",
    );

    const remote = JSON.parse(await readRemoteContainerFile(container, REMOTE_CONFIG)) as {
      mcp?: { servers?: Record<string, Record<string, unknown>> };
    };
    expect(remote.mcp?.servers?.[STDIO_SERVER]).toEqual({
      command: "node",
      args: ["-e", "process.exit(0)", join(localHome, "tool.js")],
      env: { E2E_TOKEN: CASE_MARKER },
    });
    expect(remote.mcp?.servers?.[FILESYSTEM_SERVER]).toEqual({
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-filesystem", `${REMOTE_HOME}/projects`],
      enabled: false,
    });
    const mode = await execInRemoteContainer(container, ["stat", "-c", "%a", REMOTE_CONFIG]);
    expect(mode.stdout.trim()).toBe("600");
  });
});
