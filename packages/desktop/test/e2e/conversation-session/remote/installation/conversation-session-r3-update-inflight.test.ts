import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity, type SourceServerManagementSnapshot } from "@pixcode/shared";
import { clearAppData, readSettings, waitForDefaultWorkspaceReady } from "#e2e/helpers/desktop-app";
import {
  disconnectRemoteSource,
  openRemoteDevicesSettings,
  requestRemoteProjectConnection,
} from "#e2e/helpers/remote-project-actions";
import {
  execInRemoteContainer,
  readRemoteDockerContainer,
} from "#e2e/helpers/remote-docker-target";
import { prepareSourceServerUpdateArchive } from "#e2e/helpers/source-server-update-fixture";
import {
  callSourceManagement,
  connectDuringNextSourceUpdate,
  holdConfirmIdentityChange,
  installSourceManagementRpc,
  readHeldConfirmIdentityChangeCount,
  readSourceManagementCall,
  readUpdateInflightEvidence,
  releaseConfirmIdentityChange,
  restoreSourceManagementRpc,
  restoreUpdateInflightProbe,
  startSourceManagementCall,
  waitForSourceManagementRpcReady,
} from "#e2e/helpers/source-server-update-inflight";
import {
  connectSSHWorkspace,
  readSSHRuntimeConfig,
  waitForRemoteTab,
} from "#e2e/helpers/ssh-remote-p0";

const CASE_MARKER = "E2E_R3_UPDATE_INFLIGHT";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-update-inflight",
);

async function readRemoteCurrentSha(container: string): Promise<string> {
  const { stdout } = await execInRemoteContainer(container, [
    "sh",
    "-c",
    'cat "$HOME/.pixcode/server/current.json"',
  ]);
  return /"archiveSha256":\s*"([0-9a-f]{64})"/u.exec(stdout)?.[1] ?? "";
}

async function readRemoteCurrentShaOrNull(container: string): Promise<string | null> {
  // The moment the remote installation switches current.json, the intermediate state may be read; in the polling, it is processed as "not yet completed".
  return readRemoteCurrentSha(container).catch(() => null);
}

async function readWizardButtons() {
  return browser.execute(() =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'),
    ).map((button) => ({ text: button.innerText.trim(), disabled: button.disabled })),
  );
}

/** Expand the target device row in the settings page and return its background connection card text; return null if there is no card. */
async function readDeviceBackgroundCard(sourceServerId: string): Promise<string | null> {
  return browser.execute((id) => {
    const row = document.querySelector(`[data-source-server-card="${id}"]`);
    row?.querySelector<HTMLElement>('[data-source-server-toggle][aria-expanded="false"]')?.click();
    return (
      row?.querySelector<HTMLElement>('[data-testid="remote-connection-minimized"]')?.innerText ??
      null
    );
  }, sourceServerId);
}

/** Background connection card text anywhere on the page; should be empty after closing the undo intent. */
async function readAllBackgroundCards(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(
      document.querySelectorAll<HTMLElement>('[data-testid="remote-connection-minimized"]'),
    ).map((card) => card.innerText),
  );
}

/** The full text of the wizard (including sr-only subtitles), used to determine whether the waiting point is said to be a connection failure. */
async function readDialogText(): Promise<string> {
  return browser.execute(
    () => document.querySelector('[data-testid="ssh-dialog"]')?.textContent ?? "",
  );
}

/** The connection screen changes the title area to sr-only, and the subtitle is still the aria description of the dialog box; press aria-describedby to read. */
async function readDialogDescription(): Promise<string | null> {
  return browser.execute(() => {
    const dialog = document.querySelector('[data-testid="ssh-dialog"]')?.closest('[role="dialog"]');
    const id = dialog?.getAttribute("aria-describedby");
    return id ? (document.getElementById(id)?.textContent ?? null) : null;
  });
}

async function clickEnabledDialogButton(pattern: RegExp): Promise<boolean> {
  return browser.execute(
    (source, flags) => {
      const matcher = new RegExp(source, flags);
      const button = Array.from(
        document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'),
      ).find((item) => matcher.test(item.innerText.trim()) && !item.disabled);
      button?.click();
      return Boolean(button);
    },
    pattern.source,
    pattern.flags,
  );
}

async function readStates(): Promise<SourceServerManagementSnapshot["states"]> {
  return (await callSourceManagement<SourceServerManagementSnapshot>("getSnapshot")).states;
}

/** There is no RPC when clicking "Connect" in the project menu occasionally (recorded by R3-UPDATE-INFLIGHT-01); make up for it when there is no wizard for 20 seconds. */
async function openProjectConnectionWizard(identity: string): Promise<number> {
  let clicks = 1;
  let lastClickAt = Date.now();
  await requestRemoteProjectConnection(identity, CASE_MARKER);
  await browser.waitUntil(
    async () => {
      if (await $('[data-testid="ssh-dialog"]').isExisting()) return true;
      if (Date.now() - lastClickAt > 20_000) {
        clicks += 1;
        await requestRemoteProjectConnection(identity, CASE_MARKER);
        lastClickAt = Date.now();
      }
      return false;
    },
    {
      timeout: 120_000,
      interval: 500,
      timeoutMsg: `${CASE_MARKER}: Original project connection did not open the wizard`,
    },
  );
  return clicks;
}

interface InflightContext {
  container: string;
  identity: string;
  sourceServerId: string;
  profileId: string;
  workspacePath: string;
  remoteSessionId: string;
}

describe(`${CASE_MARKER}: connecting during an update does not overwrite the update, and the wizard preserves the original intent`, () => {
  const facts: Record<string, unknown> = { timeline: [] as string[] };
  let context: InflightContext | undefined;
  const requireContext = () => {
    if (!context)
      throw new Error(
        `${CASE_MARKER}: Previous test did not complete; device and project context is missing`,
      );
    return context;
  };
  const mark = async (label: string) => {
    (facts.timeline as string[]).push(`${new Date().toISOString()} ${label}`);
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "update-inflight.json"), JSON.stringify(facts, null, 2));
  };

  after(async () => {
    facts.finalEvidence = await readUpdateInflightEvidence().catch(() => null);
    await restoreSourceManagementRpc().catch(() => undefined);
    await restoreUpdateInflightProbe().catch(() => undefined);
    await mkdir(artifactDir, { recursive: true });
    await browser.saveScreenshot(resolve(artifactDir, "update-inflight-final.png")).catch(() => {});
    await writeFile(resolve(artifactDir, "update-inflight.json"), JSON.stringify(facts, null, 2));
    await clearAppData();
  });

  it("R3-UPDATE-INFLIGHT-01/02 Another entrance connection was refused during the update; return to configuration disable, close the same as collapse, continue the original project after the update", async function () {
    this.timeout(20 * 60_000);
    await waitForDefaultWorkspaceReady(30_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const container = readRemoteDockerContainer(CASE_MARKER);
    const [workspacePath] = config.workspacePaths;
    const tab = await connectSSHWorkspace({ caseMarker: CASE_MARKER, config, workspacePath });
    const identity = tab.workspaceIdentity;
    const sourceServerId = identity
      ? parseRemoteWorkspaceIdentity(identity)?.sourceServerId
      : undefined;
    const profileId = (await readSettings()).connectionProfiles?.find(
      (profile) => profile.sourceServerId === sourceServerId,
    )?.profileId;
    if (!identity || !sourceServerId || !profileId)
      throw new Error(
        `${CASE_MARKER}: Missing Source identity or route after the first connection`,
      );
    const shaBefore = await readRemoteCurrentSha(container);
    // Same version, different SHA: The development content addressing needs to be updated, and the same wizard automatic update chain is used as the production version is incompatible.
    const repack = await prepareSourceServerUpdateArchive(shaBefore, CASE_MARKER);
    expect(repack.newSha).not.toBe(shaBefore);
    facts.before = { tab, profileId, sha: shaBefore, repack };

    await disconnectRemoteSource(sourceServerId, CASE_MARKER, { workspaceIdentities: [identity] });
    await connectDuringNextSourceUpdate({
      sourceServerId,
      profileId,
      target: {
        kind: "ssh",
        host: config.host,
        port: config.port,
        username: config.username,
        password: config.password,
        assetInstallMode: "local-download-upload",
      },
    });
    await requestRemoteProjectConnection(identity, CASE_MARKER);
    // During the second real run, it was observed that there was no RPC after clicking "Connect" in the project menu (the reason was not identified and has nothing to do with this use case).
    // If the wizard is not opened within 20 seconds, click again according to user behavior and record the number of times. It will not be counted as the passing condition of this use case.
    let projectConnectClicks = 1;
    let lastProjectConnectAt = Date.now();
    await browser.waitUntil(
      async () => {
        if ((await readUpdateInflightEvidence()).updatingSeen) return true;
        if (
          Date.now() - lastProjectConnectAt > 20_000 &&
          !(await $('[data-testid="ssh-dialog"]').isExisting())
        ) {
          projectConnectClicks += 1;
          await requestRemoteProjectConnection(identity, CASE_MARKER);
          lastProjectConnectAt = Date.now();
        }
        return false;
      },
      {
        timeout: 180_000,
        interval: 200,
        timeoutMsg: `${CASE_MARKER}: Original project connection did not trigger the wizard auto-update`,
      },
    );
    facts.projectConnectClicks = projectConnectClicks;
    await mark("update-started");

    // R3-UPDATE-INFLIGHT-02: The return configuration is unavailable when the update is in progress, and it will only be closed when it is closed.
    const buttonsDuringUpdate = await readWizardButtons();
    facts.buttonsDuringUpdate = buttonsDuringUpdate;
    const back = buttonsDuringUpdate.find((button) =>
      /^(返回配置|Back to configuration)$/u.test(button.text),
    );
    expect(back).toBeDefined();
    expect(back?.disabled).toBe(true);
    const closed = await browser.execute(() => {
      const button = Array.from(
        document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'),
      ).find((item) => /^(关闭|Close)$/u.test(item.innerText.trim()) && !item.disabled);
      button?.click();
      return Boolean(button);
    });
    expect(closed).toBe(true);
    await $('[data-testid="ssh-dialog"]').waitForExist({
      reverse: true,
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Dialog remained after closing during the update`,
    });
    // The background card is only displayed in the device row of the settings page; the presence of the card indicates that the process is closed rather than closed and canceled.
    await openRemoteDevicesSettings();
    await browser.waitUntil(() => readDeviceBackgroundCard(sourceServerId).then(Boolean), {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Closing during the update did not collapse into a background connection`,
    });
    facts.backgroundCardDuringUpdate = await readDeviceBackgroundCard(sourceServerId);
    // Cards whose updates are in progress are displayed as in progress, and the "Upgrade Required" error that triggered the update cannot be used to display the connection failure.
    expect(facts.backgroundCardDuringUpdate).toMatch(/正在连接|Connecting/u);
    expect(facts.backgroundCardDuringUpdate).not.toMatch(/失败|failed/iu);
    await mark("closed-as-minimized");

    // R3-UPDATE-INFLIGHT-01: Concurrent connections were refused, the update log was not replaced, and the update has not yet been completed.
    await browser.waitUntil(
      async () => Boolean((await readUpdateInflightEvidence()).operationLogs),
      {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: Concurrent connection did not return or log reading did not finish`,
      },
    );
    const duringUpdate = await readUpdateInflightEvidence();
    facts.duringUpdate = {
      connectResult: duringUpdate.connectResult,
      operationLogs: duringUpdate.operationLogs,
    };
    expect(duringUpdate.connectResult).toMatchObject({
      success: false,
      reasonCode: "source-server-update-in-progress",
    });
    expect(duringUpdate.operationLogs?.length).toBeGreaterThan(0);
    expect(duringUpdate.operationLogs?.every((entry) => entry.operation === "update")).toBe(true);
    expect(duringUpdate.operationLogs?.some((entry) => entry.phase === "ready")).toBe(false);
    await mark("concurrent-connect-rejected");

    await browser.waitUntil(
      async () => (await readRemoteCurrentShaOrNull(container)) === repack.newSha,
      {
        timeout: 600_000,
        interval: 2000,
        timeoutMsg: `${CASE_MARKER}: Update did not switch to the new release`,
      },
    );
    await mark("sha-switched");

    // Collapse Keep original intent: The updated connection is completed in the background and the original project is opened when the user continues.
    await browser.waitUntil(
      async () => {
        const text = await readDeviceBackgroundCard(sourceServerId);
        if (!text || !/(连接已完成|Connection complete)/u.test(text)) return false;
        return browser.execute((id) => {
          const card = document.querySelector<HTMLButtonElement>(
            `[data-source-server-card="${id}"] [data-testid="remote-connection-minimized"]`,
          );
          card?.click();
          return Boolean(card);
        }, sourceServerId);
      },
      {
        timeout: 240_000,
        interval: 1000,
        timeoutMsg: `${CASE_MARKER}: No background completion hint after the update`,
      },
    );
    const reconnected = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: identity,
      expectedPath: workspacePath,
      requireActive: false,
      timeoutMs: 180_000,
    });
    expect(reconnected.remoteSessionId).toBeTruthy();
    expect(reconnected.remoteSessionId).not.toBe(tab.remoteSessionId);
    facts.reconnected = reconnected;

    const finalEvidence = await readUpdateInflightEvidence();
    const states = finalEvidence.states.filter((state) => state.profileId === profileId);
    facts.states = states;
    const firstUpdating = states.findIndex((state) => state.state === "updating");
    expect(firstUpdating).toBeGreaterThanOrEqual(0);
    expect(states.slice(firstUpdating).some((state) => state.state === "needs-upgrade")).toBe(
      false,
    );
    await mark("original-intent-continued");
    context = {
      container,
      identity,
      sourceServerId,
      profileId,
      workspacePath,
      remoteSessionId: reconnected.remoteSessionId!,
    };
  });

  it("R3-UPDATE-INFLIGHT-03 The update initiated by other portals is in progress. The original project connection displays a waiting point. After being folded, the card does not display failure.", async function () {
    this.timeout(20 * 60_000);
    const current = requireContext();
    const { container, identity, sourceServerId, profileId, workspacePath } = current;
    const shaBefore = await readRemoteCurrentSha(container);
    const repack = await prepareSourceServerUpdateArchive(shaBefore, `${CASE_MARKER}_03`);
    expect(repack.newSha).not.toBe(shaBefore);
    await installSourceManagementRpc();
    await disconnectRemoteSource(sourceServerId, CASE_MARKER, { workspaceIdentities: [identity] });
    await waitForSourceManagementRpcReady(CASE_MARKER);

    // Simulates a settings page "update", an update prompt, or an update initiated by another window: it is not owned by the wizard, who can only wait for it to complete.
    const updateKey = await startSourceManagementCall("updateSource", [{ profileId }]);
    await browser.waitUntil(
      async () =>
        (await readStates()).some(
          (state) => state.profileId === profileId && state.state === "updating",
        ),
      {
        timeout: 60_000,
        interval: 500,
        timeoutMsg: `${CASE_MARKER}: Update outside the wizard did not start`,
      },
    );
    await mark("03-update-started");

    facts.projectConnectClicks03 = await openProjectConnectionWizard(identity);
    await browser.waitUntil(
      async () =>
        /远程设备正在更新远端服务|The remote device is updating its remote service/u.test(
          await readDialogText(),
        ),
      {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: Wizard did not show the 'remote service is updating' wait point`,
      },
    );
    facts.waitingDialog03 = await readDialogText();
    const waitingDescription = await readDialogDescription();
    facts.waitingDescription03 = waitingDescription;
    const waitingButtons = await readWizardButtons();
    facts.waitingButtons03 = waitingButtons;
    expect(
      waitingButtons.some((button) => /^(重试|Retry)$/u.test(button.text) && !button.disabled),
    ).toBe(true);

    expect(await clickEnabledDialogButton(/^(在后台继续|Continue in background)$/u)).toBe(true);
    await $('[data-testid="ssh-dialog"]').waitForExist({
      reverse: true,
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Dialog remained after the wait point collapsed`,
    });
    await openRemoteDevicesSettings();
    await browser.waitUntil(() => readDeviceBackgroundCard(sourceServerId).then(Boolean), {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: No background card after the wait point collapsed`,
    });
    const waitingCard = await readDeviceBackgroundCard(sourceServerId);
    facts.backgroundCard03 = waitingCard;
    await mark("03-minimized-waiting");
    // The waiting point is not a connection failure: the subtitle and the connection screen consistently display "Updating the remote service", and the folded card does not display a failure.
    // The two phenomena are first recorded in the workpiece and then asserted. The evidence before repair will not be lost due to the failure of the first one.
    expect(waitingDescription).toMatch(/^(正在更新远端服务|Updating the remote server)$/u);
    expect(waitingCard).not.toMatch(/失败|failed/iu);
    expect(waitingCard).toMatch(/等待确认或补充信息|Waiting for confirmation or information/u);

    await browser.waitUntil(async () => Boolean(await readSourceManagementCall(updateKey)), {
      timeout: 600_000,
      interval: 2000,
      timeoutMsg: `${CASE_MARKER}: Update outside the wizard did not complete`,
    });
    const updateResult = await readSourceManagementCall(updateKey);
    facts.update03 = updateResult?.ok ? "ok" : updateResult;
    expect(updateResult?.ok).toBe(true);
    expect(await readRemoteCurrentSha(container)).toBe(repack.newSha);
    await mark("03-update-finished");

    // After the update is completed, the user restores the card and tries again, and the original project intent is still completed by this wizard.
    const resumed = await browser.execute((id) => {
      const card = document.querySelector<HTMLButtonElement>(
        `[data-source-server-card="${id}"] [data-testid="remote-connection-minimized"]`,
      );
      card?.click();
      return Boolean(card);
    }, sourceServerId);
    expect(resumed).toBe(true);
    await browser.waitUntil(() => clickEnabledDialogButton(/^(重试|Retry)$/u), {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Restored wizard has no enabled retry`,
    });
    const reconnected = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: identity,
      expectedPath: workspacePath,
      requireActive: false,
      timeoutMs: 180_000,
    });
    expect(reconnected.remoteSessionId).toBeTruthy();
    expect(reconnected.remoteSessionId).not.toBe(current.remoteSessionId);
    current.remoteSessionId = reconnected.remoteSessionId!;
    await mark("03-original-intent-continued");
  });

  it("R3-UPDATE-INFLIGHT-04 Confirming the device identity while closing the wizard still cancels the intention and does not close it", async function () {
    this.timeout(10 * 60_000);
    const { container, identity, sourceServerId } = requireContext();
    await disconnectRemoteSource(sourceServerId, CASE_MARKER, { workspaceIdentities: [identity] });
    // Change the remote installation identity: stop the daemon and rewrite the installationId. The next handshake will get the new sourceServerId.
    const rewrite = await execInRemoteContainer(container, [
      "sh",
      "-c",
      'set -e; R="$HOME/.pixcode/server"; ' +
        '"$R/bin/pixcode" stop --wait --server-root "$R" --json >/dev/null 2>&1 || true; ' +
        "NEW=$(cat /proc/sys/kernel/random/uuid); " +
        'sed -i -E "s/(\\"installationId\\"[[:space:]]*:[[:space:]]*\\")[0-9a-f-]{36}/\\1$NEW/" "$R/install.json"; ' +
        'grep -q "$NEW" "$R/install.json"; echo "$NEW"',
    ]);
    facts.rewrittenInstallationId04 = rewrite.stdout.trim();
    await installSourceManagementRpc();
    await holdConfirmIdentityChange();

    facts.projectConnectClicks04 = await openProjectConnectionWizard(identity);
    await browser.waitUntil(
      () => clickEnabledDialogButton(/^(作为新设备使用|Use as a new device)$/u),
      {
        timeout: 120_000,
        interval: 500,
        timeoutMsg: `${CASE_MARKER}: Wizard did not show identity confirmation`,
      },
    );
    await browser.waitUntil(async () => (await readHeldConfirmIdentityChangeCount()) > 0, {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Identity confirmation request was not sent`,
    });
    // Changing the main button to the ongoing "Cancel Connection" indicates that React has been re-rendered during confirmation; only after clicking close can the real confirmation state be detected.
    await browser.waitUntil(
      async () =>
        !(await readWizardButtons()).some((button) =>
          /^(作为新设备使用|Use as a new device)$/u.test(button.text),
        ),
      { timeout: 15_000, timeoutMsg: `${CASE_MARKER}: Wizard did not enter the confirming state` },
    );
    facts.buttonsDuringIdentityConfirm04 = await readWizardButtons();
    expect(await clickEnabledDialogButton(/^(关闭|Close)$/u)).toBe(true);
    await $('[data-testid="ssh-dialog"]').waitForExist({
      reverse: true,
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Dialog remained after closing during identity confirmation`,
    });
    await openRemoteDevicesSettings();
    // The first call is only responsible for expanding the device row; the expanded progress block will not appear until the next rendering.
    await readDeviceBackgroundCard(sourceServerId);
    await browser.pause(1000);
    facts.cardsAfterClose04 = await readAllBackgroundCards();
    expect(facts.cardsAfterClose04).toEqual([]);
    await mark("04-closed-during-identity-confirm");

    // Late release confirmation: The host re-binds the line to the new device and goes online as usual, and the guide cannot use this to restore the canceled intention.
    await releaseConfirmIdentityChange();
    await browser.waitUntil(
      async () =>
        (await readStates()).some(
          (state) =>
            state.state === "online" &&
            state.sourceServerId !== undefined &&
            state.sourceServerId !== sourceServerId,
        ),
      {
        timeout: 120_000,
        interval: 1000,
        timeoutMsg: `${CASE_MARKER}: Late identity confirmation did not complete`,
      },
    );
    await mark("04-identity-confirm-settled");
    await browser.pause(8000);
    facts.cardsAfterConfirm04 = await readAllBackgroundCards();
    expect(facts.cardsAfterConfirm04).toEqual([]);
    expect(await $('[data-testid="ssh-dialog"]').isExisting()).toBe(false);
    await mark("04-intent-stayed-cancelled");
  });
});
