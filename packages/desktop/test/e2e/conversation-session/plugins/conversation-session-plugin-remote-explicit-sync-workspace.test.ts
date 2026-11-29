import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import { join, posix } from "node:path";
import {
  TID_WORKSPACE_HEADER,
  TID_WORKSPACE_MORE_BUTTON,
  TID_WORKSPACE_PATH,
} from "@pixcode/shared/test-ids";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import {
  addMarketplaceSourceThroughAgent,
  createPluginLifecycleFixture,
  getPluginOverview,
  getPluginList,
  installMarketplacePluginThroughAgent,
  PLUGIN_LIFECYCLE_ID,
  PLUGIN_LIFECYCLE_MARKETPLACE_ID,
  PLUGIN_LIFECYCLE_MCP_TOOL_NAME,
  PLUGIN_LIFECYCLE_NAME,
  PLUGIN_LIFECYCLE_RUNTIME_MARKER,
  pluginStoragePath,
} from "#e2e/helpers/plugin-management-lifecycle";
import {
  getUpstreamRequestRecordCount,
  getUpstreamRequestToolNames,
  getLatestUpstreamToolResultByToolCallId,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import { waitForToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  createSSHLifecycleProvider,
  SSH_LIFECYCLE_MODEL_ID,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  readSingleSSHWorkspaceRuntimeConfig,
  runSSHCommand,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import {
  prepareV4ConversationE2E,
  approveV4Permission,
  hasV4PermissionDialog,
  getV4ConfigProjection,
  switchV4Mode,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_WPL_011_REMOTE_EXPLICIT_SYNC";
const RUNTIME_MARKER = `${PLUGIN_LIFECYCLE_RUNTIME_MARKER}_1.0.0`;
const RUNTIME_PROMPT = `${CASE_MARKER}_RUNTIME_PROMPT`;
const RUNTIME_REPLY = "WPL_011_REMOTE_EXPLICIT_SYNC_REPLY";

async function selectFullAccessMode(): Promise<void> {
  // V4 menus do not use the old select-item/option; wait for the configuration projection of the current workspace after actual selection.
  await switchV4Mode("yolo");
  await browser.waitUntil(async () => (await getV4ConfigProjection()).mode === "yolo", {
    timeout: 15_000,
    timeoutMsg: `${CASE_MARKER}: full-access mode was not written to the current draft config`,
  });
}

describe("WPL-011 remote Workspace Plugin explicit sync E2E", () => {
  let provider: SSHLifecycleProvider | null = null;
  let target: SSHConnectionConfig | null = null;
  let workspacePath = "";

  after(async () => {
    await provider?.tunnel.close().catch(() => undefined);
    if (target && workspacePath) {
      await cleanupRemoteWorkspace(target, workspacePath).catch(() => undefined);
    }
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("does not copy a local package on connect, then materializes it only through Sync Plugin", async function () {
    this.timeout(45 * 60_000);

    const remote = readSingleSSHWorkspaceRuntimeConfig(CASE_MARKER);
    target = remote;
    workspacePath = remote.workspacePath;
    await seedRemoteWorkspace(target, workspacePath);

    await prepareV4ConversationE2E({ skipProvider: true });
    await selectFullAccessMode();

    const fixture = await createPluginLifecycleFixture("1.0.0");
    await addMarketplaceSourceThroughAgent(fixture.marketplaceRoot);
    await installMarketplacePluginThroughAgent(
      PLUGIN_LIFECYCLE_NAME,
      PLUGIN_LIFECYCLE_MARKETPLACE_ID,
    );
    const localOverview = await getPluginOverview();
    expect(localOverview.installedPlugins).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: PLUGIN_LIFECYCLE_ID,
          scope: "user",
          version: "1.0.0",
        }),
      ]),
    );

    const localConfigPath = join(getE2EAppDataPaths().storageRoot, "cli", "config.json");
    const localInstalledPath = pluginStoragePath("installed_plugins.json");
    const localConfigBefore = await readFile(localConfigPath, "utf8");
    const localInstalledBefore = await readFile(localInstalledPath, "utf8");
    const workspaceConfigBefore = await readRemoteFile(
      target,
      posix.join(workspacePath, ".pixcode", "config.json"),
    );

    provider = await createSSHLifecycleProvider(target, CASE_MARKER);
    const task = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: target,
      label: "A",
      provider,
      workspacePath,
    });

    expect(
      await getUpstreamRequestToolNames({
        lastUserMessageIncludes: [task.firstPrompt],
      }),
    ).not.toContain(PLUGIN_LIFECYCLE_MCP_TOOL_NAME);
    expect(await readRemotePluginStorageState(target)).toEqual({
      cacheContainsPlugin: false,
      installedContainsPlugin: false,
      marketplaceContainsPlugin: false,
    });
    const missingRemotePlugin = (await getPluginList(workspacePath, task.identity)).plugins.find(
      (plugin) => plugin.id === PLUGIN_LIFECYCLE_ID,
    );
    expect(missingRemotePlugin).toMatchObject({
      enabled: true,
      enabledSource: "workspace",
      id: PLUGIN_LIFECYCLE_ID,
      packageStatus: "missing",
      source: "missing",
    });
    expect(await readRemoteFile(target, posix.join(workspacePath, ".pixcode", "config.json"))).toBe(
      workspaceConfigBefore,
    );

    // Ticket 14: Header "Synchronization Plug-in" opens the data synchronization pop-up window and locates the plug-in category of the device where the current workspace is located.
    await openRemotePluginSyncDialog(workspacePath);
    await waitForDataSyncDialogOnPlugins();
    await waitForRemotePluginCandidate(PLUGIN_LIFECYCLE_ID.toLowerCase());
    await startRemotePluginSync();
    await waitForRemotePluginSyncComplete(PLUGIN_LIFECYCLE_ID.toLowerCase());

    await browser.waitUntil(
      async () => {
        const state = await readRemotePluginStorageState(target!);
        return (
          state.cacheContainsPlugin &&
          state.installedContainsPlugin &&
          state.marketplaceContainsPlugin
        );
      },
      {
        timeout: 180_000,
        timeoutMsg: `${CASE_MARKER}: remote package/cache was not materialized after explicit sync`,
      },
    );
    expect(await readRemoteFile(target, posix.join(workspacePath, ".pixcode", "config.json"))).toBe(
      workspaceConfigBefore,
    );
    expect(await readFile(localConfigPath, "utf8")).toBe(localConfigBefore);
    expect(await readFile(localInstalledPath, "utf8")).toBe(localInstalledBefore);

    await browser.waitUntil(
      async () =>
        (await getPluginList(workspacePath, task.identity)).plugins.some(
          (plugin) =>
            plugin.id === PLUGIN_LIFECYCLE_ID &&
            plugin.enabled &&
            plugin.enabledSource === "workspace",
        ),
      {
        timeout: 120_000,
        timeoutMsg: `${CASE_MARKER}: remote Plugin list was not refreshed to Workspace enabled`,
      },
    );

    // Verification after explicit synchronization must create a new session in the same remote project; global new will incorrectly execute locally installed plug-ins.
    // The result pop-up window is retained after synchronization is completed; when it is not closed, the real sidebar click is intercepted by the mask.
    const syncDialog = $('[data-testid="remote-sync-dialog"]');
    // There is no "Close" button at the bottom of the category page. Use the close button in the upper right corner of the pop-up window.
    await syncDialog.$('[data-slot="dialog-close"]').click();
    await syncDialog.waitForExist({ reverse: true });
    await startDraftFromProject(workspacePath, { workspaceIdentity: task.identity });
    await selectUpstreamProviderModelById(SSH_LIFECYCLE_MODEL_ID, {
      providerId: provider.id,
      providerName: provider.name,
      includePlainModelFallback: false,
    });
    await selectUpstreamThoughtLevelValue("disabled");
    const requestStart = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      `${RUNTIME_PROMPT}: Call ${PLUGIN_LIFECYCLE_MCP_TOOL_NAME} exactly once, then reply with exactly ${RUNTIME_REPLY}.`,
      RUNTIME_PROMPT,
      `${CASE_MARKER}: remote new-Session prompt after explicit sync was not accepted`,
    );
    await waitForUpstreamRequest(
      {
        includes: [RUNTIME_MARKER],
        lastUserMessageIncludes: [RUNTIME_PROMPT],
      },
      `${CASE_MARKER}: remote new Session after explicit sync did not expose Plugin MCP`,
      120_000,
      { afterIndex: requestStart - 1 },
    );
    expect(
      await getUpstreamRequestToolNames({
        lastUserMessageIncludes: [RUNTIME_PROMPT],
      }),
    ).toContain(PLUGIN_LIFECYCLE_MCP_TOOL_NAME);
    await waitForToolCallBlockByToolName(PLUGIN_LIFECYCLE_MCP_TOOL_NAME, 120_000);
    // The presence of tool-call does not mean that the tool has been executed; the remote default mode may not display the permission request until later.
    // Continuously observe the real tool_result, only respond to the current request once during this period, and do not treat the tool block as a completion barrier.
    let permissionApproved = false;
    await browser.waitUntil(
      async () => {
        if (!permissionApproved && (await hasV4PermissionDialog())) {
          expect(await approveV4Permission()).toBe(true);
          permissionApproved = true;
        }
        return (await getLatestUpstreamToolResultByToolCallId("call_wpl_011_plugin")) !== null;
      },
      {
        timeout: 120_000,
        timeoutMsg: `${CASE_MARKER}: Plugin MCP did not return a real tool_result`,
      },
    );
    await waitForV4AssistantMessageContaining(RUNTIME_REPLY, 120_000);
    const toolResult = await getLatestUpstreamToolResultByToolCallId("call_wpl_011_plugin");
    expect(toolResult?.isError).toBe(false);
    expect(toolResult?.content.trim()).toBe(RUNTIME_MARKER);
  });
});

// This case will rm -rf the remote workspace, so only one agreed path is allowed to be reset, and any path is not accepted. default value
// /root/workspace is the only root target that has been run in history; the Linux e2e server uses the dev user, through
// PIXCODE_E2E_WPL011_WORKSPACE specifies a directory private to this machine (cannot point to a shared workspace root).
const ALLOWED_REMOTE_WORKSPACE =
  process.env.PIXCODE_E2E_WPL011_WORKSPACE?.trim() || "/root/workspace";

async function seedRemoteWorkspace(
  target: SSHConnectionConfig,
  workspacePath: string,
): Promise<void> {
  if (workspacePath !== ALLOWED_REMOTE_WORKSPACE) {
    throw new Error(`${CASE_MARKER}: refusing to reset unexpected remote path ${workspacePath}`);
  }
  const config = {
    plugins: {
      enabledPlugins: {
        [PLUGIN_LIFECYCLE_ID]: true,
      },
    },
  };
  const command = [
    "set -eu",
    // The remote user does not have to be root (dev on the server), and the configuration directory must be expanded through $HOME.
    `rm -rf -- "$HOME/.pixcode" ${quoteShell(workspacePath)}`,
    `mkdir -p -- ${quoteShell(posix.join(workspacePath, ".pixcode"))}`,
    writeBase64Command(
      posix.join(workspacePath, ".pixcode", "config.json"),
      `${JSON.stringify(config, null, 2)}\n`,
    ),
  ].join(" && ");
  const result = await runSSHCommand(target, command);
  expect(result.code).toBe(0);
  expect(result.stderr).toBe("");
}

async function cleanupRemoteWorkspace(
  target: SSHConnectionConfig,
  workspacePath: string,
): Promise<void> {
  if (workspacePath !== ALLOWED_REMOTE_WORKSPACE) {
    throw new Error(`${CASE_MARKER}: refusing to clean unexpected remote path ${workspacePath}`);
  }
  await runSSHCommand(target, `rm -rf -- ${quoteShell(workspacePath)}`);
}

async function readRemotePluginStorageState(target: SSHConnectionConfig): Promise<{
  cacheContainsPlugin: boolean;
  installedContainsPlugin: boolean;
  marketplaceContainsPlugin: boolean;
}> {
  const command = [
    "installed=false",
    `if test -f "$HOME/.pixcode/cli/plugins/installed_plugins.json" && grep -Fq -- ${quoteShell(PLUGIN_LIFECYCLE_ID)} "$HOME/.pixcode/cli/plugins/installed_plugins.json"; then installed=true; fi`,
    "cached=false",
    `if test -d "$HOME/.pixcode/cli/plugins/cache" && find "$HOME/.pixcode/cli/plugins/cache" -path ${quoteShell(`*${PLUGIN_LIFECYCLE_NAME}*`)} -print -quit | grep -q .; then cached=true; fi`,
    "marketplace=false",
    `if test -f "$HOME/.pixcode/cli/plugins/known_marketplaces.json" && grep -Fq -- ${quoteShell(PLUGIN_LIFECYCLE_MARKETPLACE_ID)} "$HOME/.pixcode/cli/plugins/known_marketplaces.json"; then marketplace=true; fi`,
    "printf '%s\\n' \"$installed $cached $marketplace\"",
  ].join("; ");
  const result = await runSSHCommand(target, command);
  expect(result.code).toBe(0);
  const [installed, cached, marketplace] = result.stdout.trim().split(/\s+/u);
  return {
    cacheContainsPlugin: cached === "true",
    installedContainsPlugin: installed === "true",
    marketplaceContainsPlugin: marketplace === "true",
  };
}

async function readRemoteFile(target: SSHConnectionConfig, path: string): Promise<string> {
  const result = await runSSHCommand(target, `cat -- ${quoteShell(path)}`);
  expect(result.code).toBe(0);
  return result.stdout;
}

async function openRemotePluginSyncDialog(workspacePath: string): Promise<void> {
  // This step is a series of "Find the header of the target workspace" → "Open more menus" → "Click Sync Plugin".
  // If any of the three links is not established, only a timeout will be reported. Two lessons learned were written into the implementation:
  // 1. timeoutMsg is a template string, which is evaluated when waitUntil is called. The visible=[] printed before is
  //    Initial value before probing, not field fact - diagnostics must be collected after timeout.
  // 2. If the menu is only clicked once in the first round, once that click does not take effect (Radix trigger has toggle semantics)
  //    The next 30 seconds are spent waiting for a menu that never appears. Focus as needed each round so it can heal itself.
  type MenuProbe = {
    stage:
      | "header-missing"
      | "more-missing"
      | "more-disabled"
      | "menu-closed"
      | "item-missing"
      | "clicked";
    headers: Array<{ visible: boolean; pathAbs: string | null; hasMoreButton: boolean }>;
    moreState: string | null;
    menuCount: number;
    visibleItems: string[];
  };
  let probe: MenuProbe = {
    stage: "header-missing",
    headers: [],
    moreState: null,
    menuCount: 0,
    visibleItems: [],
  };
  await browser
    .waitUntil(
      async () => {
        probe = await browser.execute(
          (headerTestId, moreTestId, pathTestId, expectedPath) => {
            const headers = Array.from(
              document.querySelectorAll<HTMLElement>(`[data-testid="${headerTestId}"]`),
            );
            const facts = headers.map((candidate) => {
              const path = candidate.querySelector<HTMLElement>(`[data-testid="${pathTestId}"]`);
              return {
                visible: candidate.getClientRects().length > 0,
                pathAbs: path?.dataset.workspaceAbsPath ?? null,
                hasMoreButton: Boolean(
                  candidate.querySelector<HTMLButtonElement>(`[data-testid="${moreTestId}"]`),
                ),
              };
            });
            const menus = Array.from(
              document.querySelectorAll<HTMLElement>('[role="menu"]'),
            ).filter((menu) => menu.getClientRects().length > 0);
            const visibleItems = Array.from(
              document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
            )
              .filter((candidate) => candidate.getClientRects().length > 0)
              .map((candidate) => candidate.innerText.trim());
            const header = headers.find((candidate) => {
              if (candidate.getClientRects().length === 0) return false;
              const path = candidate.querySelector<HTMLElement>(`[data-testid="${pathTestId}"]`);
              // Reason for repair: The button has no DOM title after the header context is changed to tooltip.
              // Only data-workspace-abs-path also stably carries workspace absolute paths.
              return path?.dataset.workspaceAbsPath?.startsWith(expectedPath) ?? false;
            });
            const base = { headers: facts, menuCount: menus.length, visibleItems };
            if (!header) return { ...base, stage: "header-missing" as const, moreState: null };
            const button = header.querySelector<HTMLButtonElement>(`[data-testid="${moreTestId}"]`);
            if (!button) return { ...base, stage: "more-missing" as const, moreState: null };
            const moreState = button.dataset.state ?? button.getAttribute("aria-expanded") ?? null;
            if (button.disabled) return { ...base, stage: "more-disabled" as const, moreState };
            if (menus.length === 0) {
              // Radix DropdownMenuTrigger relies on pointerdown to open; click dispatch alone is not enough.
              button.dispatchEvent(
                new PointerEvent("pointerdown", {
                  bubbles: true,
                  cancelable: true,
                  button: 0,
                  pointerId: 1,
                  pointerType: "mouse",
                }),
              );
              button.dispatchEvent(
                new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
              );
              button.click();
              return { ...base, stage: "menu-closed" as const, moreState };
            }
            const item = Array.from(
              document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
            ).find(
              (candidate) =>
                candidate.getClientRects().length > 0 &&
                candidate.dataset.testid === "data-sync-entry-plugins" &&
                candidate.getAttribute("aria-disabled") !== "true",
            );
            if (!item) return { ...base, stage: "item-missing" as const, moreState };
            item.click();
            return { ...base, stage: "clicked" as const, moreState };
          },
          TID_WORKSPACE_HEADER,
          TID_WORKSPACE_MORE_BUTTON,
          TID_WORKSPACE_PATH,
          workspacePath,
        );
        return probe.stage === "clicked";
      },
      { timeout: 60_000, interval: 500 },
    )
    .catch((error: unknown) => {
      throw new Error(
        `${CASE_MARKER}: could not open "Sync Plugin" from the remote task header (expected=${workspacePath}); state: ${JSON.stringify(probe)}`,
        { cause: error },
      );
    });
}

async function waitForDataSyncDialogOnPlugins(): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const dialog = document.querySelector('[data-testid="remote-sync-dialog"]');
        const tab = document.querySelector('[data-testid="remote-sync-tab-plugins"]');
        const device = document.querySelector('[data-testid="remote-sync-dialog-device"]');
        return Boolean(
          dialog && device?.textContent?.trim() && tab?.getAttribute("aria-current") === "page",
        );
      }),
    {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Header "Sync plugins" did not open the plugins category of the data sync dialog`,
    },
  );
}

async function readRemotePluginRow(rowKey: string) {
  return await browser.execute((rowTestId) => {
    const row = document.querySelector<HTMLElement>(`[data-testid="${rowTestId}"]`);
    return row
      ? { status: row.dataset.syncStatus ?? null, checked: row.getAttribute("aria-checked") }
      : null;
  }, `remote-sync-row-${rowKey}`);
}

async function waitForRemotePluginCandidate(rowKey: string): Promise<void> {
  await browser.waitUntil(
    async () => {
      const row = await readRemotePluginRow(rowKey);
      return row?.status === "push" && row.checked === "true";
    },
    {
      timeout: 120_000,
      timeoutMsg: `${CASE_MARKER}: data sync dialog did not show ${rowKey} as "Push" checked by default`,
    },
  );
}

async function startRemotePluginSync(): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const button = document.querySelector<HTMLButtonElement>(
          '[data-testid="remote-sync-push"]',
        );
        if (!button || button.disabled) return false;
        button.click();
        return true;
      }),
    {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Push button in the plugins category is not clickable`,
    },
  );
}

async function waitForRemotePluginSyncComplete(rowKey: string): Promise<void> {
  await browser.waitUntil(async () => (await readRemotePluginRow(rowKey))?.status === "synced", {
    timeout: 240_000,
    timeoutMsg: `${CASE_MARKER}: ${rowKey} did not become "Synced" after pushing`,
  });
  const failed = await browser.execute(() =>
    Boolean(document.querySelector('[data-testid^="remote-sync-row-error-"]')),
  );
  expect(failed).toBe(false);
}

function writeBase64Command(path: string, content: string): string {
  const encoded = Buffer.from(content, "utf8").toString("base64");
  return `printf '%s' ${quoteShell(encoded)} | base64 -d > ${quoteShell(path)}`;
}

function quoteShell(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}
