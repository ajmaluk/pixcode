import { openWorkspaceDraftFromSidebar } from "#e2e/helpers/workspace-agent-warmup";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import {
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, readSettings } from "#e2e/helpers/desktop-app";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import {
  disconnectRemoteSource,
  expandRemoteDeviceRow,
  requestRemoteProjectConnection,
} from "#e2e/helpers/remote-project-actions";
import { waitForRendererAfterColdRestart } from "#e2e/helpers/ssh-remote-lifecycle";
import {
  connectSSHWorkspace,
  readSSHRuntimeConfig,
  runSSHCommand,
  waitForRemoteTab,
} from "#e2e/helpers/ssh-remote-p0";
import {
  prepareVersionPolicyArchive,
  uploadSSHFixtureFile,
} from "#e2e/helpers/ssh-version-policy-fixture";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import {
  holdWizardSourceSnapshot,
  readSnapshotFaultUpdateCalls,
  rejectWizardSourceSnapshot,
  restoreSnapshotFault,
} from "#e2e/helpers/source-server-snapshot-fault";

const MARKER = "E2E_SSH_VERSION_POLICY";
const scenario = process.env.R3_VERSION_POLICY_CASE ?? "manual-required";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/ssh-version-policy",
);

/** Only click buttons in the error panel of the wizard to avoid accidentally clicking the action with the same name in the settings page or banner. */
async function clickWizardErrorAction(label: RegExp, timeoutMsg: string) {
  await browser.waitUntil(
    () =>
      browser.execute(
        (source, flags) => {
          const pattern = new RegExp(source, flags);
          const button = Array.from(
            document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-error"] button'),
          ).find((item) => pattern.test(item.innerText.trim()) && !item.disabled);
          button?.click();
          return Boolean(button);
        },
        label.source,
        label.flags,
      ),
    { timeout: 120_000, timeoutMsg },
  );
}

describe(`${MARKER}: version compatibility policy`, () => {
  let runtimeConfig: ReturnType<typeof readSSHRuntimeConfig> | undefined;
  const facts: Record<string, unknown> = {
    scenario,
    fixture: "synthetic-version-metadata-current-runtime",
  };
  after(async () => {
    await restoreSnapshotFault();
    if (runtimeConfig) {
      const current = await runSSHCommand(
        runtimeConfig,
        'cat "$HOME/.pixcode/server/current.json"',
      );
      if (current.code === 0) facts.finalInstalledVersion = JSON.parse(current.stdout).version;
    }
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "version-policy.json"), JSON.stringify(facts, null, 2));
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });
  it(`SSH-GUIDE-VERSION ${scenario}: the current version policy matches the available actions`, async function () {
    this.timeout(15 * 60_000);
    if (
      ![
        "manual-required",
        "snapshot-failure-required",
        "automatic-required",
        "optional",
        "controller-required",
        "controller-downgrade",
        "downgraded-confirm",
      ].includes(scenario)
    )
      throw new Error("Unknown compatibility scenario");
    const config = readSSHRuntimeConfig(MARKER);
    runtimeConfig = config;
    await prepareV4ConversationE2E({ skipProvider: true });
    const a = await connectSSHWorkspace({
      caseMarker: MARKER,
      config,
      workspacePath: config.workspacePaths[0],
    });
    const b = await connectSSHWorkspace({
      caseMarker: MARKER,
      config,
      workspacePath: config.workspacePaths[1],
    });
    const sourceId = parseRemoteWorkspaceIdentity(a.workspaceIdentity!)?.sourceServerId;
    if (!sourceId) throw new Error("Missing device identity");
    const before = JSON.parse(
      (await runSSHCommand(config, 'cat "$HOME/.pixcode/server/current.json"')).stdout,
    );
    facts.originalInstalledVersion = before.version;
    await disconnectRemoteSource(sourceId, MARKER);
    // The remote end is newer than the Desktop: only prompts to upgrade the Desktop, or the user explicitly switches back to the Desktop version.
    const controllerNewer =
      scenario === "controller-required" || scenario === "controller-downgrade";
    const requiredOld =
      (scenario.endsWith("required") && !controllerNewer) || scenario === "downgraded-confirm";
    // The fixed "new version" becomes the same version as the warehouse is upgraded, and the optional prompt will not appear at all; the relationship is constructed from the actual first-installed version.
    const installedVersion = String(before.version).match(/^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/u);
    if (!installedVersion)
      throw new Error(`Cannot construct a version boundary: ${String(before.version)}`);
    const nextVersion = `${installedVersion[1]}.${Number(installedVersion[2]) + 1}.0`;
    const version = requiredOld ? "3.14.0" : nextVersion;
    const minimum = controllerNewer ? nextVersion : requiredOld ? "3.14.0" : String(before.version);
    const archive = await prepareVersionPolicyArchive({
      installedSha: before.archiveSha256,
      version,
      minimum,
    });
    const fixtureRoot = `${config.workspacePaths[0]}/.pixcode-e2e/version-policy`;
    const remoteArchive = `${fixtureRoot}/version.tar.gz`;
    expect((await runSSHCommand(config, `mkdir -p '${fixtureRoot}'`)).code).toBe(0);
    await uploadSSHFixtureFile(config, archive, remoteArchive);
    // Constructing the old remote end is a downgrade, and the CLI requires explicit authorization; a downgrade mark will be written after authorization.
    const installed = await runSSHCommand(
      config,
      `"$HOME/.pixcode/server/bin/pixcode" update --from-archive '${remoteArchive}' --force${requiredOld ? " --allow-downgrade" : ""} --json`,
      { timeoutMs: 120_000 },
    );
    facts.syntheticInstallResult = {
      code: installed.code,
      stdout: installed.stdout,
      stderr: installed.stderr,
    };
    expect(installed.code).toBe(0);
    // Server lifecycle logs may be written to stdout before results; follow the last line of the JSON contract from the real SSH CLI verification script.
    expect(JSON.parse(installed.stdout.trim().split("\n").at(-1)!).applied).toBe(true);
    const synthetic = JSON.parse(
      (await runSSHCommand(config, 'cat "$HOME/.pixcode/server/current.json"')).stdout,
    );
    expect(synthetic.version).toBe(version);
    facts.syntheticVersion = { version, minimum, archiveSha256: synthetic.archiveSha256 };
    const readDowngradeMarker = async () => {
      const marker = await runSSHCommand(config, 'cat "$HOME/.pixcode/server/downgrade.json"');
      return marker.code === 0
        ? (JSON.parse(marker.stdout) as { releaseId?: string; fromVersion?: string })
        : null;
    };
    if (scenario === "downgraded-confirm") {
      // The remote end that was explicitly switched back by the old version of Desktop: Marks it as belonging to the current release and records the replaced version.
      expect(await readDowngradeMarker()).toEqual({
        releaseId: synthetic.releaseId,
        fromVersion: before.version,
      });
    } else if (requiredOld) {
      // Other old version scenarios represent remote sites that have never been upgraded and cannot be marked for downgrade, otherwise the wizard will not automatically update.
      expect(
        (await runSSHCommand(config, 'rm -f "$HOME/.pixcode/server/downgrade.json"')).code,
      ).toBe(0);
    }

    if (scenario === "automatic-required") {
      await reloadElectronSessionPreservingBrowserProfile(browser);
      await waitForRendererAfterColdRestart(MARKER);
      await browser.waitUntil(
        async () =>
          /需要处理|Needs attention/iu.test(await browser.execute(() => document.body.innerText)),
        { timeout: 120_000 },
      );
      expect(await $('[data-testid="ssh-dialog"]').isExisting()).toBe(false);
      expect(
        JSON.parse((await runSSHCommand(config, 'cat "$HOME/.pixcode/server/current.json"')).stdout)
          .version,
      ).toBe(version);
      await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
      await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "remoteDevices"));
      await browser.waitUntil(
        () =>
          browser.execute(() => {
            const button = Array.from(
              document.querySelectorAll<HTMLButtonElement>("[data-settings-content-frame] button"),
            ).find(
              (item) =>
                /^(立即更新|更新|更新远端|Update now|Update|Update server)$/iu.test(
                  item.innerText.trim(),
                ) && !item.disabled,
            );
            button?.click();
            return Boolean(button);
          }),
        { timeout: 15_000, timeoutMsg: `${MARKER}: Settings page has no required-update entry` },
      );
      await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
    } else {
      if (scenario === "snapshot-failure-required") await holdWizardSourceSnapshot();
      await requestRemoteProjectConnection(b.workspaceIdentity!, MARKER);
    }

    if (scenario === "snapshot-failure-required") {
      const failure = `${MARKER}: snapshot temporarily unavailable`;
      const rejectedReads = await rejectWizardSourceSnapshot(failure);
      expect(await readSnapshotFaultUpdateCalls()).toBe(0);
      const actions = await browser.execute(() =>
        Array.from(document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-error"] button'))
          .filter((button) => !button.disabled)
          .map((button) => button.innerText.trim()),
      );
      expect(actions.some((label) => /^(更新远端|Update server)$/iu.test(label))).toBe(false);
      await mkdir(artifactDir, { recursive: true });
      await browser.saveScreenshot(resolve(artifactDir, "snapshot-failure.png"));
      const retried = await browser.execute(() => {
        const button = Array.from(
          document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-error"] button'),
        ).find((item) => /^(重试|Retry)$/iu.test(item.innerText.trim()) && !item.disabled);
        button?.click();
        return Boolean(button);
      });
      expect(retried).toBe(true);
      facts.snapshotFailure = { message: failure, rejectedReads, actions, retried };
    }

    if (scenario === "controller-downgrade") {
      const label = new RegExp(
        `^(将远端切换到|Switch remote to) ${String(before.version).replaceAll(".", "\\.")}$`,
        "iu",
      );
      await clickWizardErrorAction(
        label,
        `${MARKER}: Wizard did not offer the secondary action to switch the remote`,
      );
      // Switching to the remote end must be confirmed twice; the remote end maintains the original release before confirmation.
      await $(`[data-testid="${TID_CONFIRM_DIALOG_CONFIRM}"]`).waitForDisplayed({
        timeout: 30_000,
      });
      expect(
        JSON.parse((await runSSHCommand(config, 'cat "$HOME/.pixcode/server/current.json"')).stdout)
          .archiveSha256,
      ).toBe(synthetic.archiveSha256);
      await mkdir(artifactDir, { recursive: true });
      await browser.saveScreenshot(resolve(artifactDir, "controller-downgrade-confirm.png"));
      await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM);
    }
    if (scenario === "downgraded-confirm") {
      await browser.waitUntil(
        async () =>
          new RegExp(`(从|from) ${String(before.version).replaceAll(".", "\\.")}`, "iu").test(
            await $('[data-testid="ssh-error"]')
              .getText()
              .catch(() => ""),
          ),
        {
          timeout: 120_000,
          timeoutMsg: `${MARKER}: Wizard did not explain that the remote was switched back`,
        },
      );
      // The remote end that is switched back must not be automatically upgraded while waiting for confirmation.
      expect(
        JSON.parse((await runSSHCommand(config, 'cat "$HOME/.pixcode/server/current.json"')).stdout)
          .version,
      ).toBe(version);
      await mkdir(artifactDir, { recursive: true });
      await browser.saveScreenshot(resolve(artifactDir, "downgraded-confirm-wait.png"));
      facts.downgradedWaitedForConfirmation = true;
      await clickWizardErrorAction(
        /^(更新远端|Update remote device)$/iu,
        `${MARKER}: Wizard did not offer the entry to confirm the remote update`,
      );
    }

    if (scenario === "controller-required") {
      // The current banner guides users to view details; only scanning the home page when it is not expanded will miss the real reason for the upgrade.
      const banner = $('[data-testid="remote-conversation-banner"]');
      await browser.waitUntil(
        async () => /需要处理|Needs attention/iu.test(await banner.getText()),
        {
          timeout: 120_000,
          timeoutMsg: `${MARKER}: Desktop version gate did not show an action entry`,
        },
      );
      // Manual reconnection will retain the version blocking wizard; the mask in the video intercepts background banner clicks and is closed first according to the user path.
      await browser.keys("Escape");
      await $('[data-testid="ssh-dialog"]').waitForExist({ reverse: true });
      await banner
        .$('.//button[normalize-space(.)="详细信息" or normalize-space(.)="Details"]')
        .click();
      const details = $('[role="dialog"]');
      await details.waitForDisplayed();
      const technical = details.$("details > summary");
      if (await technical.isDisplayed()) await technical.click();
      await browser.waitUntil(
        async () => {
          const text = await details.getText();
          facts.controllerGuidance = text;
          return /更新桌面端|升级.*(?:本机|桌面)|(?:本机|桌面).*升级|(?:update|upgrade).*desktop|desktop.*(?:update|upgrade)/iu.test(
            text,
          );
        },
        {
          timeout: 30_000,
          timeoutMsg: `${MARKER}: Details did not explain that the desktop app must be upgraded`,
        },
      );
      expect(
        JSON.parse((await runSSHCommand(config, 'cat "$HOME/.pixcode/server/current.json"')).stdout)
          .archiveSha256,
      ).toBe(synthetic.archiveSha256);
      facts.remoteNotDowngraded = true;
    } else {
      const restoredB = await waitForRemoteTab({
        caseMarker: MARKER,
        expectedIdentity: b.workspaceIdentity!,
        expectedPath: b.workspacePath!,
        requireActive: false,
        timeoutMs: 180_000,
      });
      if (scenario === "automatic-required") {
        // F5: Cold start only restores activity B, A still retains the project entrance, and opens it on demand through the real entrance after updating.
        await openWorkspaceDraftFromSidebar(a.workspacePath!);
      }
      const restoredA = await waitForRemoteTab({
        caseMarker: MARKER,
        expectedIdentity: a.workspaceIdentity!,
        expectedPath: a.workspacePath!,
        requireActive: false,
      });
      // Manual upgrade of the original project does not require additional updates; press F5 to verify that the background cold start branch will be automatically restored and A will be opened on demand.
      expect(restoredB.remoteSessionId).not.toBe(b.remoteSessionId);
      expect(restoredA.remoteSessionId).not.toBe(a.remoteSessionId);
      facts.restoredProjects = [restoredA, restoredB];
      if (scenario === "snapshot-failure-required") {
        facts.snapshotRetryUpdateCalls = await readSnapshotFaultUpdateCalls();
        expect(facts.snapshotRetryUpdateCalls).toBe(1);
      }
      const current = JSON.parse(
        (await runSSHCommand(config, 'cat "$HOME/.pixcode/server/current.json"')).stdout,
      );
      // The current build is 3.15.1; the upgrade target should be back to the actual first-installed version of this round, and historical patch numbers cannot be hard-coded.
      expect(current.version).toBe(scenario === "optional" ? version : before.version);
      const marker = await readDowngradeMarker();
      if (scenario === "controller-downgrade") {
        // After switching back to the local version, the mark points to the current release and the replaced new version is recorded.
        expect(marker).toEqual({ releaseId: current.releaseId, fromVersion: nextVersion });
      } else if (scenario === "downgraded-confirm") {
        // After the upgrade, the mark belongs to the old release and will naturally become invalid.
        expect(marker?.releaseId).not.toBe(current.releaseId);
      }
      facts.downgradeMarker = marker;
      if (scenario === "optional") {
        expect(await $('[data-testid="ssh-dialog"]').isExisting()).toBe(false);
        // The host does not need to exist when the toast is not sent; only the actual text is read, and the automatic update prompt is still rejected.
        const toastText = await browser.execute(
          () => document.querySelector("#pixcode-toast-host")?.textContent ?? "",
        );
        expect(toastText).not.toMatch(/更新|update/iu);
        await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
        await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "remoteDevices"));
        // RDUX-13: Collapsed rows prompt optional updates with neutral auxiliary information, the status is still connected; there is no status point for setting navigation.
        const rowMeta = $(`[data-source-server-card="${sourceId}"] [data-device-row-meta]`);
        await browser.waitUntil(
          async () => /可更新到|Update to v/iu.test(await rowMeta.getText()),
          {
            timeout: 30_000,
            timeoutMsg: `${MARKER}: Collapsed row did not show the optional update hint`,
          },
        );
        facts.optionalRowHint = await rowMeta.getText();
        expect(await $("[data-remote-navigation-status]").isExisting()).toBe(false);
        // Optional update banner in device row expansion area.
        await expandRemoteDeviceRow(sourceId, MARKER);
        // The compatibility status is read asynchronously after the settings page is mounted; the appearance of the card does not mean that the update projection has arrived.
        await browser.waitUntil(
          async () => {
            const text = await $(`[data-source-server-card="${sourceId}"]`).getText();
            facts.optionalPanelText = text;
            return /更新|update/iu.test(text);
          },
          {
            timeout: 30_000,
            timeoutMsg: `${MARKER}: A compatible new version did not show a deferrable update hint`,
          },
        );
        const deferred = await browser.execute((id) => {
          const card = document.querySelector(`[data-source-server-card="${id}"]`);
          const button = Array.from(card?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
            (item) => /^(稍后|Later)$/iu.test(item.innerText.trim()) && !item.disabled,
          );
          button?.click();
          return Boolean(button);
        }, sourceId);
        expect(deferred).toBe(true);
        const hasLater = () =>
          browser.execute(
            (id) =>
              Array.from(
                document
                  .querySelector(`[data-source-server-card="${id}"]`)
                  ?.querySelectorAll<HTMLButtonElement>("button") ?? [],
              ).some((item) => /^(稍后|Later)$/iu.test(item.innerText.trim())),
            sourceId,
          );
        await browser.waitUntil(async () => !(await hasLater()), { timeout: 15_000 });
        await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
        await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
        await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "remoteDevices"));
        // After the panel is re-hanged, the device row is re-folded; after expansion, confirm that the later status is still retained, and the pass cannot be misjudged due to re-folding.
        // Also hides inline hints later.
        expect(await rowMeta.getText()).not.toMatch(/可更新到|Update to v/iu);
        await expandRemoteDeviceRow(sourceId, MARKER);
        expect(await hasLater()).toBe(false);
        facts.optionalDeferredAcrossPanelRemount = true;
      }
      facts.projectsRestored = true;
    }
    expect(
      (await readSettings()).sourceServers?.some((server) => server.sourceServerId === sourceId),
    ).toBe(true);
    await browser.saveScreenshot(resolve(artifactDir, `${scenario}.png`));
  });
});
