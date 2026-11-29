import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { TID_CONFIRM_DIALOG_CONFIRM, TID_SETTINGS_BACK_BUTTON } from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import { getToastMessages } from "#e2e/helpers/conversation-session-toast";
import {
  connectRemoteSourceFromSettings,
  disconnectRemoteSource,
  expandRemoteDeviceRow,
  openRemoteDevicesSettings,
  requestRemoteProjectConnection,
  waitForDeviceStatus,
} from "#e2e/helpers/remote-project-actions";
import {
  connectSSHWorkspace,
  readHostProcesses,
  readSSHRuntimeConfig,
  runSSHCommand,
  waitForRemoteTab,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_REINSTALL_DAMAGED_RELEASE";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-reinstall-damaged-release",
);
// To reinstall, you need to upload the complete archive and then start the remote service; the local Docker remote end is usually completed within one minute, leaving enough margin.
const REINSTALL_TIMEOUT_MS = 5 * 60_000;

interface RemoteReleaseSnapshot {
  releaseId: string;
  /** The number of bytes and sha256 of runtime/package.json of the current release. */
  packageJson: string;
  /** All entries under releases/ (including hidden .damaged-* / .incoming-*). */
  entries: string[];
}

async function readRemoteRelease(config: SSHConnectionConfig): Promise<RemoteReleaseSnapshot> {
  const result = await runSSHCommand(
    config,
    [
      'R="$HOME/.pixcode/server"',
      'id=$(sed -n \'s/^[[:space:]]*"releaseId"[[:space:]]*:[[:space:]]*"\\([^"]*\\)".*/\\1/p\' "$R/current.json" | head -n 1)',
      'echo "release=$id"',
      'echo "package=$(wc -c < "$R/releases/$id/runtime/package.json" | tr -d " ") $(sha256sum "$R/releases/$id/runtime/package.json" | cut -d " " -f 1)"',
      'echo "entries=$(ls -A "$R/releases" | tr "\\n" " ")"',
    ].join("; "),
  );
  const line = (key: string) =>
    result.stdout
      .split("\n")
      .find((value) => value.startsWith(`${key}=`))
      ?.slice(key.length + 1)
      .trim() ?? "";
  return {
    releaseId: line("release"),
    packageJson: line("package"),
    entries: line("entries").split(/\s+/u).filter(Boolean).sort(),
  };
}

/**
 * Recurrence A2: Stop the remote service after disconnecting the local machine, and then cut the runtime/package.json of the current release into an empty file.
 * Afterwards, `serve --daemon` will report ERR_INVALID_PACKAGE_CONFIG when Node determines the entry format.
 */
async function damageCurrentRelease(config: SSHConnectionConfig): Promise<string> {
  const result = await runSSHCommand(
    config,
    [
      'R="$HOME/.pixcode/server"',
      '"$R/bin/pixcode" stop --wait --server-root "$R" --json >/dev/null 2>&1 || true',
      'id=$(sed -n \'s/^[[:space:]]*"releaseId"[[:space:]]*:[[:space:]]*"\\([^"]*\\)".*/\\1/p\' "$R/current.json" | head -n 1)',
      ': > "$R/releases/$id/runtime/package.json"',
      // Directly execute the same startup command as Desktop to confirm that the damage can reproduce the accident signature.
      '"$R/bin/pixcode" serve --daemon --json --server-root "$R" 2>&1 | grep -c ERR_INVALID_PACKAGE_CONFIG',
    ].join("; "),
    { timeoutMs: 60_000 },
  );
  return result.stdout.trim();
}

/** Click "Reconnect" after entering "Connection Failed" in the session banner; the failed device will open the wizard with the original fault from this entrance. */
async function clickFailedBannerReconnect(): Promise<void> {
  const banner = $('[data-testid="remote-conversation-banner"][data-connection-state="failed"]');
  await banner.waitForDisplayed({
    timeout: 120_000,
    timeoutMsg: `${CASE_MARKER}: Conversation banner did not enter the connection-failed state`,
  });
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const button = Array.from(
          document.querySelectorAll<HTMLButtonElement>(
            '[data-testid="remote-conversation-banner"] button',
          ),
        ).find(
          (item) => ["重新连接", "Reconnect"].includes(item.innerText.trim()) && !item.disabled,
        );
        button?.click();
        return Boolean(button);
      }),
    { timeout: 15_000, timeoutMsg: `${CASE_MARKER}: Banner has no enabled reconnect action` },
  );
}

async function setTheme(theme: "light" | "dark"): Promise<void> {
  await browser.execute((color) => {
    (
      window as Window & { __testActions?: { setTheme(theme: string): void } }
    ).__testActions?.setTheme(color);
  }, theme);
  await browser.executeAsync((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => done())),
  );
}

/** Screenshots of dark and light themes for manual review of the legibility of new entries in the error panel and menu; return to light color after completion. */
async function captureThemeScreenshots(name: string): Promise<void> {
  const root = process.env.PIXCODE_E2E_ARTIFACT_DIR?.trim();
  if (!root) return;
  const dir = resolve(root, "r3-reinstall-damaged-release");
  await mkdir(dir, { recursive: true });
  for (const theme of ["light", "dark"] as const) {
    await setTheme(theme);
    await browser.saveScreenshot(resolve(dir, `${name}-${theme}.png`));
  }
  await setTheme("light");
}

function wizardReinstallButton() {
  return $('[data-testid="ssh-dialog"] [data-source-server-reinstall]');
}

/** The right side of the wizard footer in the failed final state is "Close"; after closing, the device row retains the connection failure, and the error bar is visible after expansion. */
async function closeConnectionWizard(): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const button = Array.from(
          document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'),
        ).find((item) => ["关闭", "Close"].includes(item.innerText.trim()) && !item.disabled);
        button?.click();
        return Boolean(button);
      }),
    { timeout: 15_000, timeoutMsg: `${CASE_MARKER}: Wizard has no enabled close button` },
  );
  await $('[data-testid="ssh-dialog"]').waitForDisplayed({ reverse: true, timeout: 15_000 });
}

function reinstallDialog() {
  return $('[role="dialog"][data-confirm-intent="source-server-reinstall"]');
}

async function confirmReinstall(facts: Record<string, unknown>, key: string): Promise<void> {
  await reinstallDialog().waitForDisplayed({
    timeout: 15_000,
    timeoutMsg: `${CASE_MARKER}: No reinstall confirmation appeared`,
  });
  facts[key] = await reinstallDialog().getText();
  await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM, { timeout: 15_000 });
}

function expectRepaired(before: RemoteReleaseSnapshot, after: RemoteReleaseSnapshot): void {
  // Reinstalling the same archive: the releaseId remains unchanged, package.json is restored to its original content, and no isolation directory or semi-finished product is left.
  expect(after.releaseId).toBe(before.releaseId);
  expect(after.packageJson).toBe(before.packageJson);
  expect(after.entries.filter((entry) => entry.startsWith("."))).toEqual([]);
}

describe(`${CASE_MARKER}: reinstall the remote service after the remote release is damaged`, () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-BLD-12 device card error bar and connection wizard failure page can be reinstalled and the connection restored (RDRI-01)", async function () {
    this.timeout(25 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    const hosts = await readHostProcesses();
    const [workspacePath] = config.workspacePaths;
    const facts: Record<string, unknown> = {};

    const project = await connectSSHWorkspace({ config, caseMarker: CASE_MARKER, workspacePath });
    const identity = project.workspaceIdentity!;
    const sourceId = parseRemoteWorkspaceIdentity(identity)?.sourceServerId;
    if (!sourceId) throw new Error(`${CASE_MARKER}: First connection is missing device identity`);
    const installed = await readRemoteRelease(config);
    expect(installed.releaseId).not.toBe("");
    expect(installed.packageJson).not.toMatch(/^0 /u);
    facts.installed = installed;

    // 1. Device card: disconnected → the remote end is damaged → the setting page connection failed. If the connection fails on the settings page, the connection wizard will open. First confirm the wizard failure page.
    //    It also provides an entrance, then closes the wizard, expands the device row and reinstalls from the error bar.
    await disconnectRemoteSource(sourceId, CASE_MARKER, { workspaceIdentities: [identity] });
    facts.firstDamage = await damageCurrentRelease(config);
    expect(facts.firstDamage).not.toBe("0");
    await connectRemoteSourceFromSettings(sourceId, CASE_MARKER);
    await wizardReinstallButton().waitForDisplayed({
      timeout: 120_000,
      timeoutMsg: `${CASE_MARKER}: Wizard was missing reinstall after the settings-page connection failed`,
    });
    facts.settingsWizardError = await $('[data-testid="ssh-error"]').getText();
    await captureThemeScreenshots("wizard-failure");
    await closeConnectionWizard();
    await waitForDeviceStatus(sourceId, "failed", CASE_MARKER, 30_000);
    const card = `[data-source-server-card="${sourceId}"]`;
    // The "More" menu is always available.
    await $(`${card} button[aria-label="更多"]`).click();
    const menuItem = $('[role="menu"] [data-source-server-lifecycle-action="reinstall"]');
    await menuItem.waitForDisplayed({
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Menu is missing reinstall`,
    });
    expect(await menuItem.getAttribute("data-disabled")).toBeNull();
    await captureThemeScreenshots("device-card-menu");
    await browser.keys("Escape");
    // RDUX-13: The failed device is not automatically expanded, and the error bar is in the expansion area.
    await expandRemoteDeviceRow(sourceId, CASE_MARKER);
    const inline = $(`${card} [data-source-server-reinstall]`);
    await inline.waitForDisplayed({
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Error bar is missing reinstall`,
    });
    await captureThemeScreenshots("device-card-error");
    await inline.click();
    await confirmReinstall(facts, "deviceCardConfirm");
    await waitForDeviceStatus(sourceId, "online", CASE_MARKER, REINSTALL_TIMEOUT_MS);
    let toasts: string[] = [];
    await browser.waitUntil(
      async () => {
        toasts = await getToastMessages();
        return toasts.some(
          (message) => message.includes("已重新安装") || message.includes("was reinstalled"),
        );
      },
      {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: No reinstall-completion toast; latest=${JSON.stringify(toasts)}`,
      },
    );
    const afterCard = await readRemoteRelease(config);
    expectRepaired(installed, afterCard);
    facts.afterDeviceCard = afterCard;

    // 2. Connection wizard failure page: After it is damaged again, enter the wizard from the sidebar item "Connection" and the failure page is "Reinstall Remote Service".
    // The device card step stops at the settings page; disconnecting the entrance will open the settings automatically, and return to the workspace first.
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
    await disconnectRemoteSource(sourceId, CASE_MARKER, { workspaceIdentities: [identity] });
    facts.secondDamage = await damageCurrentRelease(config);
    expect(facts.secondDamage).not.toBe("0");
    // For unconnected items, click "Connect" to dial in the background, and the failure will only be displayed in the item line and session banner; when the item has failed to connect,
    // The banner "Reconnect" opens the wizard failure page with the original fault.
    await requestRemoteProjectConnection(identity, CASE_MARKER);
    await clickFailedBannerReconnect();
    await wizardReinstallButton().waitForDisplayed({
      timeout: 120_000,
      timeoutMsg: `${CASE_MARKER}: Wizard failure page is missing reinstall`,
    });
    facts.wizardError = await $('[data-testid="ssh-error"]').getText();
    await wizardReinstallButton().click();
    await confirmReinstall(facts, "wizardConfirm");
    // After the reinstallation is successful, the wizard continues to connect to the original project.
    await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: identity,
      expectedPath: workspacePath,
      timeoutMs: REINSTALL_TIMEOUT_MS,
    });
    const afterWizard = await readRemoteRelease(config);
    expectRepaired(installed, afterWizard);
    facts.afterWizard = afterWizard;

    await openRemoteDevicesSettings();
    await waitForDeviceStatus(sourceId, "online", CASE_MARKER);
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
    expect(await readHostProcesses()).toEqual(hosts);

    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "reinstall-damaged-release.json"),
      JSON.stringify(facts, null, 2),
    );
  });
});
