import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { RemoteWorkspaceSessionEntry } from "@pixcode/shared";
import { PlatformChannels } from "@pixcode/shared";
import {
  clearAppData,
  getE2EAppDataPaths,
  pinE2ELocale,
  readSettings,
  seedSettings,
} from "#e2e/helpers/desktop-app";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { clickRemoteHostConnect, waitForProjectRow } from "#e2e/helpers/project-sidebar";
import {
  execInRemoteContainer,
  readRemoteDockerContainer,
} from "#e2e/helpers/remote-docker-target";
import {
  clickLastEnabledSSHDialogButton,
  fillSSHPasswordSettings,
  openSSHRemoteDialog,
  readSSHRuntimeConfig,
  selectSSHRemoteDirectory,
  waitForRemoteTab,
  waitForSSHDirectoryStep,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { waitForRendererAfterColdRestart } from "#e2e/helpers/ssh-remote-lifecycle";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// 3.16.2 Real SSH verification of tickets (native Docker runner):
// - Defect A (ZCT-2113085028132474880 / ZCT-2113021923315200000): 3.15 migrated password SSH project, the remote end is not installed
//   Source Server. The target given to the wizard at the project entrance does not contain credentials, and "SSH authentication failed" is reported after confirming the installation.
// - ZCT-2112984371086536704: The first time you need to install it, cancel it. The second time you click on the same item, you only see the expired "Connection failed".
//   No reconnection, no installation confirmation; "Install and Connect" on the wizard error panel actually retries without confirmation.
// - The first version of the previous article fixes that all failure records are ignored when the line is not recognized: after ordinary failure, each click will redial silently, and the wizard cannot be opened.
//   (Violates Project Navigation Specification §2.2 "Clicking again to enter the wizard...does not automatically dial again"). LIH-03 covers this regression.
// - CR-01: When a new reconnection fails and there is no error code, it is still regarded as an old record. LIH-04 Remove the code on the real authentication failure response to cover this omission.
// Migration shape: Delete the project library after the App exits, write the 3.15 remote workspace entries and saved passwords, and clear the Source Directory
// Migration version, the migration is completed by the current version on cold start (in the same way as the legacy-remote-credential-decrypt use case).
const MARKER = "E2E_SSH_LEGACY_INSTALL_HANDOFF";
const PROJECT_DIR = "legacy-install-project";
// Common failure of LIH-03: remote PAM logs each authentication attempt before rejecting authentication (not a waiting point).
const AUTH_ATTEMPTS_FILE = "/tmp/pixcode-e2e-auth-attempts";
const AUTH_ATTEMPT_SCRIPT = "/usr/local/bin/pixcode-e2e-auth-attempt";
const PAM_COUNT_LINE = `auth optional pam_exec.so quiet ${AUTH_ATTEMPT_SCRIPT}`;
const PAM_DENY_LINE = "auth requisite pam_deny.so";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/ssh-remote-legacy-install-handoff",
);

interface WizardState {
  open: boolean;
  installPanel: boolean;
  errorText: string | null;
  buttons: string[];
}

type LegacyConnectHandler = (...args: unknown[]) => Promise<unknown>;
declare global {
  var __legacyTabConnectProbe:
    | { calls: number; removedCodes: string[]; restore(): void }
    | undefined;
}

/** Keep the real SSH failure and only simulate the response of the old Host without reasonCode at the Main return boundary. */
async function installLegacyConnectProbe(stripCode: boolean): Promise<void> {
  await browser.electron.execute(
    (electron, channel, stripCode) => {
      const handlers = (
        electron.ipcMain as unknown as { _invokeHandlers: Map<string, LegacyConnectHandler> }
      )._invokeHandlers;
      const original = handlers.get(channel);
      if (!original) throw new Error("ConnectRemote handler unavailable");
      const probe = {
        calls: 0,
        removedCodes: [] as string[],
        restore() {
          handlers.set(channel, original);
          delete globalThis.__legacyTabConnectProbe;
        },
      };
      handlers.set(channel, async (...args) => {
        probe.calls++;
        const result = await original(...args);
        if (!stripCode || !result || typeof result !== "object" || !("reasonCode" in result))
          return result;
        if (typeof result.reasonCode === "string") probe.removedCodes.push(result.reasonCode);
        const uncoded: { reasonCode?: unknown } = { ...result };
        delete uncoded.reasonCode;
        return uncoded;
      });
      globalThis.__legacyTabConnectProbe = probe;
    },
    PlatformChannels.ConnectRemote,
    stripCode,
  );
}

const readLegacyConnectProbe = () =>
  browser.electron.execute(() => ({
    calls: globalThis.__legacyTabConnectProbe?.calls ?? 0,
    removedCodes: globalThis.__legacyTabConnectProbe?.removedCodes ?? [],
  }));

async function readWizardState(): Promise<WizardState> {
  return browser.execute(() => {
    const dialog = document.querySelector<HTMLElement>('[data-testid="ssh-dialog"]');
    const visibleButtons = Array.from(dialog?.querySelectorAll<HTMLButtonElement>("button") ?? [])
      .filter((button) => button.getClientRects().length > 0)
      .map((button) => button.textContent?.trim() ?? "");
    const error = dialog?.querySelector<HTMLElement>('[data-testid="ssh-error"]');
    return {
      open: Boolean(dialog && dialog.getClientRects().length > 0),
      installPanel: Boolean(dialog?.querySelector('[data-testid="remote-install-version"]')),
      errorText: error && error.getClientRects().length > 0 ? error.innerText.trim() : null,
      buttons: visibleButtons,
    };
  });
}

async function waitForWizard(
  predicate: (state: WizardState) => boolean,
  description: string,
  timeout = 90_000,
): Promise<WizardState> {
  let last: WizardState = { open: false, installPanel: false, errorText: null, buttons: [] };
  await browser.waitUntil(
    async () => {
      last = await readWizardState();
      return predicate(last);
    },
    {
      timeout,
      interval: 300,
      timeoutMsg: `${MARKER}: ${description} did not appear; latest state ${JSON.stringify(last)}`,
    },
  );
  return last;
}

/** Only click according to the text in the specified panel to avoid accidentally clicking the same name button in the footer or other panels. */
async function clickWizardButton(scope: "install" | "error", text: string): Promise<void> {
  const clicked = await browser.execute(
    (panel, label) => {
      const dialog = document.querySelector('[data-testid="ssh-dialog"]');
      const container =
        panel === "install"
          ? dialog?.querySelector('[data-testid="remote-install-version"]')?.closest("dl")
              ?.parentElement
          : dialog?.querySelector('[data-testid="ssh-error"]');
      const button = Array.from(
        container?.querySelectorAll<HTMLButtonElement>("button") ?? [],
      ).find(
        (candidate) =>
          candidate.getClientRects().length > 0 &&
          !candidate.disabled &&
          candidate.textContent?.trim() === label,
      );
      button?.click();
      return Boolean(button);
    },
    scope,
    text,
  );
  if (!clicked) throw new Error(`${MARKER}: ${scope} panel has no clickable '${text}'`);
}

/** The open project tab is recorded in lastActiveWorkspace (this field is the WSL ticket log), and the rest is in lastWorkspaceSession. */
async function readSessionEntry(workspacePath: string) {
  const settings = await readSettings();
  const isTarget = (entry: unknown): entry is RemoteWorkspaceSessionEntry =>
    Boolean(entry) &&
    (entry as RemoteWorkspaceSessionEntry).kind === "remote" &&
    (entry as RemoteWorkspaceSessionEntry).workspacePath === workspacePath;
  return isTarget(settings.lastActiveWorkspace)
    ? settings.lastActiveWorkspace
    : settings.lastWorkspaceSession?.find(isTarget);
}

describe(`${MARKER}: first installation of a migrated password SSH project`, () => {
  const facts: Record<string, unknown> = {};
  const { credentialsFile, homeDir } = getE2EAppDataPaths();
  const tasksIndexFile = join(homeDir, ".pixcode/v2/tasks-index.sqlite");
  let config: SSHConnectionConfig;
  let container: string;
  let workspacePath: string;
  let legacyIdentity: string;
  let legacyPasswordKey: string;
  let ciphertext: string | undefined;

  /** Remove the authentication rejection injected by LIH-03; it is a no-op when not injected. */
  async function restoreRemoteAuth(): Promise<void> {
    if (!container) return;
    await execInRemoteContainer(
      container,
      [
        "sh",
        "-c",
        `sed -i '\\|${PAM_COUNT_LINE}|d; \\|${PAM_DENY_LINE}|d' /etc/pam.d/sshd; rm -f ${AUTH_ATTEMPTS_FILE}`,
      ],
      { user: "0" },
    );
  }

  /** The number of authentication attempts recorded by the remote PAM; at least once per dial. */
  async function remoteAuthAttempts(): Promise<number> {
    const { stdout } = await execInRemoteContainer(
      container,
      ["sh", "-c", `cat ${AUTH_ATTEMPTS_FILE} 2>/dev/null | wc -l`],
      { user: "0" },
    );
    return Number(stdout.trim());
  }

  after(async () => {
    await browser.electron.execute(() => globalThis.__legacyTabConnectProbe?.restore());
    await restoreRemoteAuth().catch(() => undefined);
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "ssh-remote-legacy-install-handoff.json"),
      JSON.stringify(facts, null, 2),
    );
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  async function remoteInstallState(): Promise<string> {
    return (
      await execInRemoteContainer(container, [
        "sh",
        "-c",
        `test -e /home/${config.username}/.pixcode/server/bin/pixcode && echo installed || echo absent`,
      ])
    ).stdout.trim();
  }

  /** Let the current version save the password once with the local key to obtain the ciphertext that can be decrypted; the password is only saved after the connection is successful, so connect completely once first. */
  async function captureStoredPassword(): Promise<string> {
    await openSSHRemoteDialog(MARKER);
    await fillSSHPasswordSettings(config);
    await clickLastEnabledSSHDialogButton(MARKER);
    await waitForSSHDirectoryStep(MARKER, undefined, { allowBoundaryAcknowledgement: true });
    // Register the project on the remote end and simulate the existing project data on the remote end in 3.15; then only delete the Source Server installation directory.
    await selectSSHRemoteDirectory(workspacePath, MARKER);
    await waitForRemoteTab({ caseMarker: MARKER, expectedPath: workspacePath });
    const profile = (await readSettings()).connectionProfiles?.find(
      (item) =>
        item.target.kind === "ssh" &&
        item.target.host === config.host &&
        item.target.port === config.port,
    );
    const key = profile?.target.kind === "ssh" ? profile.target.passwordCredentialKey : undefined;
    const credentials = JSON.parse(await readFile(credentialsFile, "utf-8")) as Record<
      string,
      string
    >;
    const value = key ? credentials[key] : undefined;
    if (!value) throw new Error(`${MARKER}: Could not obtain the saved password ciphertext`);
    return value;
  }

  /**
   * Simulate 3.15 settings and enter 3.16 for the first time: the remote end returns to uninstalled, delete the project library, write the old remote entries and passwords, and clear the migrated version.
   * withRestoredTab writes to lastActiveWorkspace at the same time, and restores the old project tab (the shape of the WSL ticket) after a cold start.
   */
  async function seedLegacyUpgrade(label: string, withRestoredTab: boolean): Promise<string> {
    const legacyEntry = {
      kind: "remote" as const,
      workspacePath,
      workspaceIdentity: legacyIdentity,
      target: {
        kind: "ssh" as const,
        host: config.host,
        port: config.port,
        username: config.username,
        passwordCredentialKey: legacyPasswordKey,
      },
      lastOpenedAt: Date.now(),
      lastConnectionStatus: "connected" as const,
    };
    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: async () => {
        // Stop the Source Server left last time, delete only its installation directory, and retain the remote project data.
        await execInRemoteContainer(
          container,
          [
            "sh",
            "-c",
            `pkill -9 -u ${config.username} -f '.pixcode/server' || true; rm -rf /home/${config.username}/.pixcode/server`,
          ],
          { user: "0" },
        );
        for (const suffix of ["", "-wal", "-shm"]) {
          await rm(`${tasksIndexFile}${suffix}`, { force: true });
        }
        const current = await readSettings();
        await seedSettings({
          sourceServerDirectoryMigrationVersion: undefined,
          sourceServers: [],
          connectionProfiles: [],
          sourceServerWorkspaceHistory: [],
          remoteStartupAutoReconnectEnabled: false,
          lastWorkspaceSession: [
            ...(current.lastWorkspaceSession ?? []).filter((entry) => entry.kind !== "remote"),
            legacyEntry,
          ],
          lastActiveWorkspace: withRestoredTab ? legacyEntry : null,
        });
        const credentials = JSON.parse(await readFile(credentialsFile, "utf-8")) as Record<
          string,
          string
        >;
        credentials[legacyPasswordKey] = ciphertext!;
        await writeFile(credentialsFile, JSON.stringify(credentials), "utf-8");
      },
    });
    await waitForRendererAfterColdRestart(MARKER);
    expect(await remoteInstallState()).toBe("absent");
    await waitForProjectRow(workspacePath, {
      timeout: 60_000,
      timeoutMsg: `${MARKER}: Sidebar has no legacy remote project after migration`,
    });
    const migrated = (await readSettings()).connectionProfiles?.filter(
      (profile) => profile.target.kind === "ssh" && profile.target.port === config.port,
    );
    facts[`${label}.migratedProfiles`] = migrated?.map((profile) => ({
      profileId: profile.profileId,
      sourceServerId: profile.sourceServerId ?? null,
      hasPassword: profile.target.kind === "ssh" && Boolean(profile.target.passwordCredentialKey),
    }));
    // Prerequisite: The migrated line has a saved password, but does not have a sourceServerId. The entrance cannot find it based on sourceServerId.
    expect(migrated).toHaveLength(1);
    expect(migrated![0]!.sourceServerId).toBeUndefined();
    return migrated![0]!.profileId;
  }

  /**
   * Cancel and close the wizard when you need to install for the first time. After connecting for the second time, use "Install and Connect" on the error panel to complete the installation.
   * expectFailedRecord: The restored tab will be reconnected in place, and the failure record of the existing contract written only with localized copy will be written when the user clicks on it.
   * This is exactly the input that the second click in the work order was judged as "Connection failed"; this record is not written in the sidebar entry.
   */
  async function cancelThenInstall(
    label: string,
    migratedProfileId: string,
    expectFailedRecord: boolean,
  ): Promise<void> {
    await clickRemoteHostConnect(workspacePath);
    facts[`${label}.firstAttempt`] = await waitForWizard(
      (state) => state.installPanel,
      "installation confirmation for the first connection",
    );
    // Wizard button labels below are zh-CN locale copy; this suite runs with the zh-CN UI.
    await clickWizardButton("install", "取消");
    // After canceling the installation the wizard stops at "Cancelled" and the user then closes the wizard.
    await waitForWizard(
      (state) => !state.installPanel,
      "installation confirmation disappears after cancel",
      30_000,
    );
    await browser.keys("Escape");
    await waitForWizard((state) => !state.open, "close the wizard", 30_000);
    const entryAfterCancel = await readSessionEntry(workspacePath);
    facts[`${label}.entryAfterCancel`] = entryAfterCancel;
    expect(entryAfterCancel?.lastConnectionStatus).toBe(
      expectFailedRecord ? "failed" : "connected",
    );

    // Second time connecting to the same project: the Host should still be asked again and the installation confirmation should be displayed, not just the expired "Connection failed".
    await clickRemoteHostConnect(workspacePath);
    const second = await waitForWizard(
      (state) => state.installPanel || Boolean(state.errorText),
      "wizard for the second connection",
    );
    facts[`${label}.secondAttempt`] = second;
    expect(second.installPanel).toBe(true);

    // Click "Install and Connect" on the error panel: Perform installation confirmation and bring the migrated saved password.
    expect(second.buttons).toContain("安装并连接");
    await clickWizardButton("error", "安装并连接");
    let finalState: WizardState | undefined;
    await browser.waitUntil(
      async () => {
        finalState = await readWizardState();
        if (
          /SSH 认证失败|需要先确认安装/u.test(finalState.errorText ?? "") &&
          !finalState.installPanel
        )
          return true;
        const profile = (await readSettings()).connectionProfiles?.find(
          (item) => item.profileId === migratedProfileId,
        );
        return Boolean(profile?.sourceServerId);
      },
      {
        timeout: 8 * 60_000,
        interval: 1_000,
        timeoutMsg: `${MARKER}: ${label} device did not come online after installation; latest state ${JSON.stringify(finalState)}`,
      },
    );
    facts[`${label}.finalState`] = finalState;
    // Before repair: Confirm that the installation only uses none authentication, and "SSH authentication failed" will be reported; or the button will be pressed and retry without confirmation, and "Installation needs to be confirmed first" will be reported again.
    expect(finalState?.errorText ?? "").not.toMatch(/SSH 认证失败|需要先确认安装/u);
    expect(await remoteInstallState()).toBe("installed");
    // Use the migrated line (with a saved password) to connect to and identify the source, without creating a new line without credentials.
    expect(
      (await readSettings()).connectionProfiles?.filter(
        (item) => item.target.kind === "ssh" && item.target.port === config.port,
      ),
    ).toHaveLength(1);
    // Whether the original project can be opened depends on whether the remote end has a historical session of the old workspace; the new container does not, and only records the results without making assertions.
    await browser.pause(3_000);
    facts[`${label}.projectOpenOutcome`] = await readWizardState();
    await browser.keys("Escape");
  }

  it('LIH-01 Sidebar item (no tab): After canceling the installation, the installation confirmation is still displayed when connecting again; "Install and Connect" with the migrated saved password completes the installation and goes online', async function () {
    this.timeout(15 * 60_000);
    config = readSSHRuntimeConfig(MARKER);
    container = readRemoteDockerContainer(MARKER);
    workspacePath = `/home/${config.username}/${PROJECT_DIR}`;
    legacyIdentity = `remote:ssh:${config.host}:${config.port}:${config.username}:${workspacePath}`;
    legacyPasswordKey = `remote-workspace:${legacyIdentity}:password`;
    await execInRemoteContainer(container, ["mkdir", "-p", workspacePath], {
      user: config.username,
    });
    await prepareV4ConversationE2E({ skipProvider: true });
    // English authentication errors have been observed in the playback; in this example, by pressing the Chinese button and error contract acceptance, the language is fixed first and retained with the cold start.
    await pinE2ELocale("zh-CN");
    ciphertext = await captureStoredPassword();

    const profileId = await seedLegacyUpgrade("LIH-01", false);
    await cancelThenInstall("LIH-01", profileId, false);
  });

  it("LIH-02 Restored old project tab: The failure record left by the canceled installation does not block the second connection. The installation confirmation is still displayed and the installation is completed with the saved password.", async function () {
    this.timeout(15 * 60_000);
    if (!ciphertext) this.skip();
    const profileId = await seedLegacyUpgrade("LIH-02", true);
    await cancelThenInstall("LIH-02", profileId, true);
  });

  for (const { label, stripCode, expectedCode } of [
    { label: "LIH-03", stripCode: false, expectedCode: "remote-authentication-failed" },
    { label: "LIH-04", stripCode: true, expectedCode: "remote-connection-unknown" },
  ]) {
    it(`${label} restored legacy project tab normal reconnect fails (${stripCode ? "no code" : "with code"}): the second click opens the wizard to inspect the failure without dialing again`, async function () {
      this.timeout(10 * 60_000);
      if (!ciphertext) this.skip();
      await seedLegacyUpgrade(label, true);
      await execInRemoteContainer(
        container,
        ["sh", "-c", `cat > ${AUTH_ATTEMPT_SCRIPT} && chmod 755 ${AUTH_ATTEMPT_SCRIPT}`],
        { user: "0", input: `#!/bin/sh\necho attempt >> ${AUTH_ATTEMPTS_FILE}\n` },
      );
      // Insert to the front twice: first record the attempt, then reject; password and keyboard-interactive authentication both pass through this stack.
      await execInRemoteContainer(
        container,
        [
          "sh",
          "-c",
          `rm -f ${AUTH_ATTEMPTS_FILE}; sed -i '1i ${PAM_DENY_LINE}' /etc/pam.d/sshd; sed -i '1i ${PAM_COUNT_LINE}' /etc/pam.d/sshd`,
        ],
        { user: "0" },
      );
      try {
        await installLegacyConnectProbe(stripCode);
        // First click: If reconnection encounters a normal failure, no wizard will pop up; the failure record will contain an error code.
        await clickRemoteHostConnect(workspacePath);
        let entry: RemoteWorkspaceSessionEntry | undefined;
        await browser.waitUntil(
          async () => {
            entry = await readSessionEntry(workspacePath);
            return entry?.lastConnectionStatus === "failed";
          },
          {
            timeout: 90_000,
            interval: 500,
            timeoutMsg: `${MARKER}: The first reconnect did not write a failure record; latest record ${JSON.stringify(entry)}`,
          },
        );
        const attemptsAfterFirst = await remoteAuthAttempts();
        const firstProbe = await readLegacyConnectProbe();
        facts[`${label}.firstAttempt`] = {
          entry,
          probe: firstProbe,
          attempts: attemptsAfterFirst,
          wizard: await readWizardState(),
        };
        expect(entry?.lastConnectionErrorCode).toBe(expectedCode);
        expect(firstProbe.calls).toBe(1);
        expect(firstProbe.removedCodes).toEqual(stripCode ? ["remote-authentication-failed"] : []);
        expect(attemptsAfterFirst).toBeGreaterThan(0);
        expect((await readWizardState()).open).toBe(false);

        // Second click: Enter the wizard connection step to check the failure and not automatically dial again (before repair, every click will redial silently).
        await clickRemoteHostConnect(workspacePath);
        const second = await waitForWizard(
          (state) => state.open && Boolean(state.errorText),
          "failure wizard on the second click",
          30_000,
        );
        const logPanel = await $('[data-testid="remote-connection-log"]');
        await expect(logPanel).toBeDisplayed();
        const logs = await logPanel.getText();
        expect(logs).toMatch(/\[(INFO|WARN|ERROR|SUCCESS)\]/u);
        // Allow time for a dial-up and confirm that this click does not initiate another connection in the background.
        await browser.pause(5_000);
        const attemptsAfterSecond = await remoteAuthAttempts();
        const secondProbe = await readLegacyConnectProbe();
        facts[`${label}.secondAttempt`] = {
          wizard: second,
          logs,
          attempts: attemptsAfterSecond,
          probe: secondProbe,
        };
        expect(second.installPanel).toBe(false);
        expect(second.errorText ?? "").toMatch(/SSH 认证失败/u);
        expect(attemptsAfterSecond).toBe(attemptsAfterFirst);
        expect(secondProbe.calls).toBe(firstProbe.calls);
        await browser.keys("Escape");
      } finally {
        await browser.electron.execute(() => globalThis.__legacyTabConnectProbe?.restore());
        await restoreRemoteAuth();
      }
    });
  }
});
