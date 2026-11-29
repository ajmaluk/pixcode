import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { ServiceChannels, parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { clearAppData, readSettings } from "#e2e/helpers/desktop-app";
import { waitForRemoteDeviceLocated } from "#e2e/helpers/remote-project-actions";
import {
  callHandoffHost,
  installHandoffRpcProbe,
  restoreHandoffProbes,
} from "#e2e/helpers/remote-project-handoff-probe";
import { prepareSourceServerUpdateArchive } from "#e2e/helpers/source-server-update-fixture";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import { selectTaskOrganizeMode } from "#e2e/helpers/workspace-agent-warmup";
import {
  connectSSHWorkspace,
  prepareSSHConnectionPage,
  readSSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";

const CASE_MARKER = "E2E_REMOTE_SIDEBAR_PENDING";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/remote-sidebar-pending",
);
const run = promisify(execFile);

/** Read only the current release of the remote end; run docker exec, which does not occupy the SSH connection under test. */
async function setAppearance(locale: "zh-CN" | "en-US", theme: "light" | "dark") {
  await browser.execute(
    (lang, appearance) => {
      const actions = (
        window as Window & {
          __testActions?: {
            setLocale(value: "zh-CN" | "en-US"): void;
            setTheme(value: string): void;
          };
        }
      ).__testActions;
      if (!actions) throw new Error("Missing appearance actions");
      actions.setLocale(lang);
      actions.setTheme(appearance);
    },
    locale,
    theme,
  );
  await browser.executeAsync((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => done())),
  );
}

async function readRemoteCurrentSha(): Promise<string> {
  const container = process.env.PIXCODE_E2E_SSH_CONTAINER?.trim();
  if (!container) throw new Error(`${CASE_MARKER}: Missing PIXCODE_E2E_SSH_CONTAINER`);
  const { stdout } = await run(
    "docker",
    [
      "exec",
      "-u",
      process.env.PIXCODE_E2E_SSH_USERNAME?.trim() || "dev",
      container,
      "bash",
      "-lc",
      'grep -o \'"archiveSha256": *"[0-9a-f]*"\' "$HOME/.pixcode/server/current.json" | grep -o "[0-9a-f]\\{64\\}"',
    ],
    { timeout: 30_000 },
  );
  return stdout.trim();
}

describe(`${CASE_MARKER}: pending devices show the specific reason in the project row and details`, () => {
  afterEach(async () => {
    await browser.saveScreenshot(resolve(artifactDir, "last-state.png"));
  });
  after(async () => {
    await restoreHandoffProbes();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it('RDUX-SIDEBAR-PENDING needs-upgrade displays "needs to update", the device is stuck on the details entry positioning settings page and does not update automatically.', async function () {
    this.timeout(15 * 60_000);
    await mkdir(artifactDir, { recursive: true });
    const config = readSSHRuntimeConfig(CASE_MARKER);
    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    const tab = await connectSSHWorkspace({
      caseMarker: CASE_MARKER,
      config,
      workspacePath: config.workspacePaths[0]!,
    });
    const identity = tab.workspaceIdentity!;
    const sourceId = parseRemoteWorkspaceIdentity(identity)?.sourceServerId;
    if (!sourceId) throw new Error(`${CASE_MARKER}: Remote project is missing the Source identity`);
    const profileId = (await readSettings()).connectionProfiles?.find(
      (profile) => profile.sourceServerId === sourceId,
    )?.profileId;
    if (!profileId) throw new Error(`${CASE_MARKER}: Could not find the device route`);

    // Repackage this release so that the SHA installed on the remote end is inconsistent with the expectations on the desktop, and the startup reconnection stops at needs-upgrade.
    const shaBefore = await readRemoteCurrentSha();
    const repack = await prepareSourceServerUpdateArchive(shaBefore, CASE_MARKER);
    expect(repack.newSha).not.toBe(shaBefore);

    await installHandoffRpcProbe();
    await callHandoffHost(ServiceChannels.SourceServerManagement, "disconnectSource", [sourceId]);
    // Connect directly to the Host without going through the wizard; the wizard will automatically initiate the update and cannot observe the devices that are waiting for processing.
    await callHandoffHost(ServiceChannels.SourceServerManagement, "connectProfile", [
      profileId,
    ]).catch(() => undefined);

    await selectTaskOrganizeMode(["项目", "Project"]);
    const row = $(`[data-project-workspace-identity=${JSON.stringify(identity)}]`);
    const status = row.$('[data-testid="project-status-label"]');
    await browser.waitUntil(
      async () =>
        (await status.isExisting()) && /^(需要更新|Update required)$/u.test(await status.getText()),
      { timeout: 60_000, timeoutMsg: `${CASE_MARKER}: Project row did not show 'Update required'` },
    );
    expect(await status.getAttribute("class")).toContain("text-warning-surface-foreground");
    expect(await row.$('[data-remote-state-icon="cloud-alert"]').isExisting()).toBe(true);
    // The Host projection once lost the upgradeTarget, and when the desktop version was outdated, the details entry mistakenly displayed "Update Remote"; here, the projection is locked to bring out this field.
    const directory = await callHandoffHost<{ hosts: { id: string; upgradeTarget?: string }[] }>(
      ServiceChannels.RemoteProjects,
      "readDirectory",
    );
    expect(
      directory.hosts.find((host) => host.id === `remote:server:${sourceId}`)?.upgradeTarget,
    ).toBe("server");

    const details = $('[data-testid="remote-identity-details"]');
    for (const locale of ["zh-CN", "en-US"] as const) {
      for (const theme of ["light", "dark"] as const) {
        await setAppearance(locale, theme);
        // Status is key information in the row and must be displayed completely in the narrow side column, leaving space for the project name and device name.
        expect(
          await browser.execute(
            (el) => el.scrollWidth <= el.clientWidth,
            await status.getElement(),
          ),
        ).toBe(true);
        const outside = await browser.execute(() => ({ x: innerWidth - 24, y: 24 }));
        await browser.action("pointer").move(outside).perform();
        await details.waitForDisplayed({ reverse: true });
        await row.$('[data-testid="virtual-project-toggle"]').moveTo();
        await details.waitForDisplayed();
        await browser.saveScreenshot(resolve(artifactDir, `pending-${locale}-${theme}.png`));
      }
    }
    await setAppearance("zh-CN", "dark");
    const outside = await browser.execute(() => ({ x: innerWidth - 24, y: 24 }));
    await browser.action("pointer").move(outside).perform();
    await details.waitForDisplayed({ reverse: true });
    await row.$('[data-testid="virtual-project-toggle"]').moveTo();
    await details.waitForDisplayed();
    const detailsText = await details.getText();
    expect(detailsText).toMatch(/需要更新|Update required/u);
    expect(detailsText).not.toMatch(/需要处理|Needs attention/u);
    const buttons = await details.$$("button");
    expect(buttons).toHaveLength(1);
    const entry = details.$('[data-testid="remote-identity-device-settings"]');
    expect(await entry.getText()).toMatch(/更新远端|Update remote device/u);
    await browser.saveScreenshot(resolve(artifactDir, "pending-details.png"));

    await entry.click();
    await details.waitForDisplayed({ reverse: true });
    const card = $(`[data-source-server-card="${sourceId}"]`);
    await card.waitForDisplayed({ timeout: 15_000 });
    // RDUX-13: After positioning, only the target device row is expanded, and the focus is on the device name button and remains highlighted.
    await waitForRemoteDeviceLocated(sourceId, CASE_MARKER);
    expect(await card.getText()).toMatch(/更新远端|Update remote device/u);
    await browser.saveScreenshot(resolve(artifactDir, "device-settings.png"));
    // The portal is only responsible for positioning and cannot perform updates for the user.
    expect(await readRemoteCurrentSha()).toBe(shaBefore);
  });
});
