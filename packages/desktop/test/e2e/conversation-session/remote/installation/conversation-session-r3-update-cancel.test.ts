import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  parseRemoteWorkspaceIdentity,
  type SourceServerManagementSnapshot,
  type SourceServerOperationLog,
} from "@pixcode/shared";
import {
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import {
  clearAppData,
  clickTestIdByDom,
  readSettings,
  seedSettings,
} from "#e2e/helpers/desktop-app";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import {
  startRemoteAssetHttpProxy,
  type RemoteAssetHttpProxy,
} from "#e2e/helpers/remote-asset-http-proxy";
import {
  disconnectRemoteSource,
  requestRemoteProjectConnection,
} from "#e2e/helpers/remote-project-actions";
import {
  callSourceManagement,
  installSourceManagementRpc,
  readSourceManagementCall,
  restoreSourceManagementRpc,
  startSourceManagementCall,
  waitForSourceManagementRpcReady,
} from "#e2e/helpers/source-server-update-inflight";
import {
  clickLastEnabledSSHDialogButton,
  fillSSHPasswordSettings,
  openSSHRemoteDialog,
  readSSHRuntimeConfig,
  runSSHCommand,
  selectSSHRemoteDirectory,
  waitForRemoteTab,
  waitForSSHDirectoryStep,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// Consistent with TEST_CDN_SPEC_MARKERS of harness/remote/remote-wdio-env.mjs: native cache directories are isolated by this mark.
const CASE_MARKER = "E2E_R3_UPDATE_CANCEL";
const FAKE_CDN_HOST = "remote-assets.e2e.invalid";
// Return to packages/desktop from the remote/installation scenario directory.
const DESKTOP_ROOT = resolve(import.meta.dirname, "../../../../..");
const MOCK_CDN_ROOT = join(DESKTOP_ROOT, "mock-cdn");
const PROXY_NO_PROXY = [
  "localhost",
  "127.0.0.1",
  "::1",
  ".aminer.cn",
  ".anthropic.com",
  ".z.ai",
  ".codegeex.cn",
  ".z.ai",
  ".pixcode-ai.com",
  "js.stripe.com",
].join(",");
// An archive of ~90MB takes over a minute at 1 MiB/s, long enough to observe the native phase and hit cancel.
const SLOW_ARCHIVE_BYTES_PER_SECOND = 1024 * 1024;
// 03/04 You also need to wait for the remote disconnection to be detected before sending the second update; press 256 KiB/s for about six minutes to ensure that these steps fall within the local phase.
const HELD_ARCHIVE_BYTES_PER_SECOND = 256 * 1024;
// RDUX-13-LOG-01: The remote end outputs a text progress every second. About 90MB at 640 KiB/s for about 140 seconds,
// The number of samples exceeding Host's 100-line window can be accumulated before the download is complete.
const REMOTE_ARCHIVE_BYTES_PER_SECOND = 640 * 1024;
const REMOTE_PROGRESS_OVER_WINDOW_MS = 115_000;
const REMOTE_STAGE_PHASES = new Set([
  "preflight",
  "upload",
  "extract",
  "verify-archive",
  "verify",
  "restart",
  "install",
]);
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-update-cancel",
);

/** The number of bytes in runtime/package.json of the current release and sha256; the number of bytes after damage is 0. */
async function readRemotePackageJson(config: SSHConnectionConfig): Promise<string> {
  const result = await runSSHCommand(
    config,
    [
      'R="$HOME/.pixcode/server"',
      'id=$(sed -n \'s/^[[:space:]]*"releaseId"[[:space:]]*:[[:space:]]*"\\([^"]*\\)".*/\\1/p\' "$R/current.json" | head -n 1)',
      'echo "$(wc -c < "$R/releases/$id/runtime/package.json" | tr -d " ") $(sha256sum "$R/releases/$id/runtime/package.json" | cut -d " " -f 1)"',
    ].join("; "),
  );
  return result.stdout.trim();
}

/** Same as R3A-BLD-12: after stopping the server, cut the package.json of the current release to be empty, and `serve --daemon` will inevitably fail. */
async function damageCurrentRelease(config: SSHConnectionConfig): Promise<void> {
  await runSSHCommand(
    config,
    [
      'R="$HOME/.pixcode/server"',
      '"$R/bin/pixcode" stop --wait --server-root "$R" --json >/dev/null 2>&1 || true',
      'id=$(sed -n \'s/^[[:space:]]*"releaseId"[[:space:]]*:[[:space:]]*"\\([^"]*\\)".*/\\1/p\' "$R/current.json" | head -n 1)',
      ': > "$R/releases/$id/runtime/package.json"',
    ].join("; "),
    { timeoutMs: 60_000 },
  );
}

/** Only stop the remote service and do not change release: the online connection will be closed and the next connection will be re-opened by `serve --daemon`. */
async function stopRemoteService(config: SSHConnectionConfig): Promise<void> {
  await runSSHCommand(
    config,
    [
      'R="$HOME/.pixcode/server"',
      '"$R/bin/pixcode" stop --wait --server-root "$R" --json >/dev/null 2>&1 || true',
    ].join("; "),
    { timeoutMs: 60_000 },
  );
}

/** When done is polled or times out, the last value read is returned; no error is thrown, so that the phenomenon before repair can be written into the workpiece first and then asserted. */
async function pollFor<T>(
  read: () => T | Promise<T>,
  done: (value: T) => boolean,
  timeoutMs: number,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (done(value) || Date.now() > deadline) return value;
    await browser.pause(200);
  }
}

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

async function startWizardReinstall(): Promise<void> {
  const reinstall = $('[data-testid="ssh-dialog"] [data-source-server-reinstall]');
  await reinstall.waitForDisplayed({
    timeout: 120_000,
    timeoutMsg: `${CASE_MARKER}: Wizard failure page is missing reinstall`,
  });
  await reinstall.click();
  await $('[role="dialog"][data-confirm-intent="source-server-reinstall"]').waitForDisplayed({
    timeout: 15_000,
    timeoutMsg: `${CASE_MARKER}: No reinstall confirmation appeared`,
  });
  await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM, { timeout: 15_000 });
}

async function readWizardButtons() {
  return browser.execute(() =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'),
    ).map((button) => ({ text: button.innerText.trim(), disabled: button.disabled })),
  );
}

/**
 * Read the latest local download percentage in the connection log; expand the log list first when it is collapsed. Reinstall scenario last failed in startup phase, phase rail
 * Stop on the failure, and the download progress only appears in the log (stage track projection is an existing behavior and is not within the scope of this use case).
 */
async function readDownloadProgress(): Promise<number | null> {
  return browser.execute(() => {
    const dialog = document.querySelector('[data-testid="ssh-dialog"]');
    if (!dialog) return null;
    const container = dialog.querySelector('[data-testid="remote-connection-log"]');
    if (!container) {
      Array.from(dialog.querySelectorAll<HTMLButtonElement>("button"))
        .find((button) => /^(连接日志|Connection log)/u.test(button.innerText.trim()))
        ?.click();
      return null;
    }
    const matches = Array.from(
      (container.textContent ?? "").matchAll(
        /\[source-server:download\] download progress: (\d+(?:\.\d+)?)%/gu,
      ),
    );
    const last = matches.at(-1);
    if (matches.length > 1)
      throw new Error("One download occupied multiple lines in the wizard log");
    return last ? Number(last[1]) : null;
  });
}

async function readProfileState(profileId: string) {
  const snapshot = await callSourceManagement<SourceServerManagementSnapshot>("getSnapshot");
  return snapshot.states.find((state) => state.profileId === profileId);
}

async function readOperationLogs(profileId: string): Promise<SourceServerOperationLog[]> {
  return callSourceManagement<SourceServerOperationLog[]>("getRecentOperationLogs", [profileId]);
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

/** Screenshots of dark and light themes for manual review of local download progress and available "cancel connection"; light color will be restored after completion. */
async function captureThemeScreenshots(name: string): Promise<void> {
  await mkdir(artifactDir, { recursive: true });
  for (const theme of ["light", "dark"] as const) {
    await setTheme(theme);
    await browser.saveScreenshot(resolve(artifactDir, `${name}-${theme}.png`));
  }
  await setTheme("light");
}

const isCancelButton = (text: string) => /^(取消连接|Cancel connection)$/u.test(text);

/** Open the remote device in the settings page, expand the first device, and wait for the update log to appear. */
async function openDeviceUpdateLog(): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "remoteDevices"));
  const toggle = $("[data-source-server-card] [data-source-server-toggle]");
  await toggle.waitForDisplayed();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await $("[data-source-server-card] [data-source-server-log]").waitForDisplayed();
}

/** Lines in the device update log containing download progress. */
async function readDeviceDownloadRows(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(
      document.querySelectorAll("[data-source-server-card] [data-source-server-log] > div"),
    )
      .map((row) => row.textContent ?? "")
      .filter((text) => text.includes("download progress:")),
  );
}

/** The plain text progress output by the remote download script: with resource identification, without structured progress. */
const isRemoteTextProgress = (entry: SourceServerOperationLog) =>
  entry.phase === "download" &&
  entry.progress === undefined &&
  entry.message.startsWith("download progress: [");

describe(`${CASE_MARKER}: the local update phase shows download progress and can be canceled`, () => {
  let proxy: RemoteAssetHttpProxy | null = null;
  const cacheDir = resolveE2ERuntimePath(CASE_MARKER, "cache");
  const facts: Record<string, unknown> = { timeline: [] as string[] };
  const mark = async (label: string) => {
    (facts.timeline as string[]).push(`${new Date().toISOString()} ${label}`);
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "update-cancel.json"), JSON.stringify(facts, null, 2));
  };
  // 01/02 The online device after reinstallation is completed for reuse in 03/04 (same Electron session and Host RPC port).
  let context:
    | {
        config: SSHConnectionConfig;
        profileId: string;
        identity: string;
        workspacePath: string;
        versionCacheDir: string;
      }
    | undefined;
  const requireContext = () => {
    if (!context)
      throw new Error(
        `${CASE_MARKER}: Tests 01/02 did not complete; no reinstalled online device is available`,
      );
    return context;
  };

  /** Wait for updates to be downloaded locally: the snapshot is updating + updateCancelable, and there is an ongoing archive transfer on the test CDN. */
  const waitForLocalDownload = async (profileId: string, transfersBefore: number) => {
    let state: Awaited<ReturnType<typeof readProfileState>>;
    await browser.waitUntil(
      async () => {
        state = await readProfileState(profileId);
        const transfer = proxy!.transfers.at(-1);
        return (
          state?.state === "updating" &&
          state.updateCancelable === true &&
          proxy!.transfers.length > transfersBefore &&
          transfer !== undefined &&
          transfer.sentBytes > 0 &&
          !transfer.completed &&
          !transfer.aborted
        );
      },
      {
        timeout: 120_000,
        interval: 500,
        timeoutMsg: `${CASE_MARKER}: Update did not enter the local download phase`,
      },
    );
    return state!;
  };

  after(async () => {
    try {
      facts.transfers = proxy?.transfers ?? [];
      await mkdir(artifactDir, { recursive: true });
      await browser.saveScreenshot(resolve(artifactDir, "update-cancel-final.png")).catch(() => {});
      await writeFile(resolve(artifactDir, "update-cancel.json"), JSON.stringify(facts, null, 2));
      await restoreSourceManagementRpc().catch(() => undefined);
      await clearAppData();
    } finally {
      await proxy?.close();
      await rm(cacheDir, { recursive: true, force: true });
    }
  });

  it("R3-UPDATE-CANCEL-01/02 The local download shows progress, can be canceled and does not write to the remote end; the remote stage cannot be canceled, and reinstallation is completed after retrying", async function () {
    this.timeout(25 * 60_000);
    // Modifying process.env by the worker cannot affect the created Electron; the three items must be injected by the runner before WDIO is started.
    expect(process.env.PIXCODE_DEV_REMOTE_ASSET_USE_CDN).toBe("1");
    expect(process.env.PIXCODE_REMOTE_ASSET_CDN_BASE_URL).toBe(`http://${FAKE_CDN_HOST}`);
    expect(process.env.PIXCODE_REMOTE_ASSET_CACHE_DIR).toBe(cacheDir);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const [workspacePath] = config.workspacePaths;
    const { version } = JSON.parse(
      await readFile(resolve(DESKTOP_ROOT, "../../package.json"), "utf8"),
    ) as { version: string };
    const versionCacheDir = join(cacheDir, "source-server", version);

    proxy = await startRemoteAssetHttpProxy({
      expectedHost: FAKE_CDN_HOST,
      mockCdnRoot: MOCK_CDN_ROOT,
    });
    await rm(cacheDir, { recursive: true, force: true });
    // Bug reason: When the old App is still starting, the Host will write the settings in the memory back to the file; the agent will be overwritten while it survives.
    // After reloading, the proxy is direct, and the test CDN cannot be connected during the first installation (2 out of 4 runs on this machine). The seed is written after the old process exits.
    const { proxyUrl } = proxy;
    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: async () => {
        await seedSettings({ httpProxy: proxyUrl, httpProxyNoProxy: PROXY_NO_PROXY });
      },
    });
    await prepareV4ConversationE2E({ skipProvider: true });
    await installSourceManagementRpc();

    // First Connect: Clean Target Tested CDN Installation (Unlimited).
    await openSSHRemoteDialog(CASE_MARKER);
    await fillSSHPasswordSettings(config);
    await clickLastEnabledSSHDialogButton(CASE_MARKER);
    expect(await waitForSSHDirectoryStep(CASE_MARKER)).toBe("directory");
    const profileId = (await readSettings()).connectionProfiles?.find(
      (profile) =>
        profile.target.kind === "ssh" &&
        profile.target.host === config.host &&
        profile.target.port === config.port,
    )?.profileId;
    if (!profileId) throw new Error(`${CASE_MARKER}: Missing route after the first connection`);
    await waitForSourceManagementRpcReady(CASE_MARKER);
    // Reusing the same resolver for the first installation: At this time, the device log shows the connection of the installation, and there should be local download progress.
    // Must be read before opening the project: opening the project will connect again (reuse the online connection) and replace the device log.
    const installLogs = await readOperationLogs(profileId);
    facts.installDownloadLogs = installLogs.filter((entry) => entry.phase === "download");
    expect(
      installLogs.some(
        (entry) => entry.phase === "download" && entry.message.startsWith("download progress:"),
      ),
    ).toBe(true);
    await selectSSHRemoteDirectory(workspacePath, CASE_MARKER);
    const tab = await waitForRemoteTab({ caseMarker: CASE_MARKER, expectedPath: workspacePath });
    const identity = tab.workspaceIdentity!;
    const sourceServerId = parseRemoteWorkspaceIdentity(identity)?.sourceServerId;
    if (!sourceServerId)
      throw new Error(`${CASE_MARKER}: Missing device identity after the first connection`);
    const installedPackage = await readRemotePackageJson(config);
    expect(installedPackage).not.toMatch(/^0 /u);
    facts.installed = { tab, profileId, installedPackage };
    await mark("installed");

    // R3-UPDATE-CANCEL-01: Corrupted release → Clear the local cache and limit the speed → Reinstall the wizard failure page.
    await disconnectRemoteSource(sourceServerId, CASE_MARKER, { workspaceIdentities: [identity] });
    await damageCurrentRelease(config);
    expect(await readRemotePackageJson(config)).toMatch(/^0 /u);
    await rm(cacheDir, { recursive: true, force: true });
    proxy.setArchiveBytesPerSecond(SLOW_ARCHIVE_BYTES_PER_SECOND);
    await requestRemoteProjectConnection(identity, CASE_MARKER);
    await clickFailedBannerReconnect();
    await startWizardReinstall();
    await mark("reinstall-started");

    await browser.waitUntil(async () => ((await readDownloadProgress()) ?? 0) > 0, {
      timeout: 120_000,
      interval: 500,
      timeoutMsg: `${CASE_MARKER}: Wizard log showed no download progress during the local download`,
    });
    const initialProgress = (await readDownloadProgress())!;
    await browser.waitUntil(async () => ((await readDownloadProgress()) ?? 0) > initialProgress, {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Download progress was not updated in the existing line`,
    });
    const localState = await readProfileState(profileId);
    const localButtons = await readWizardButtons();
    const localLogs = await readOperationLogs(profileId);
    facts.localStage = { state: localState, buttons: localButtons, logs: localLogs };
    await captureThemeScreenshots("local-download");
    expect(localState).toMatchObject({ state: "updating", updateCancelable: true });
    expect(
      localLogs.some(
        (entry) => entry.phase === "download" && entry.message.startsWith("download progress:"),
      ),
    ).toBe(true);
    const cancelButtons = localButtons.filter((button) => isCancelButton(button.text));
    expect(cancelButtons.length).toBeGreaterThan(0);
    expect(cancelButtons.every((button) => !button.disabled)).toBe(true);
    expect(
      localButtons.find((button) => /^(返回配置|Back to configuration)$/u.test(button.text))
        ?.disabled,
    ).toBe(true);
    await mark("local-stage-observed");

    const canceledAt = Date.now();
    const clicked = await browser.execute(() => {
      const button = Array.from(
        document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'),
      )
        .reverse()
        .find((item) => /^(取消连接|Cancel connection)$/u.test(item.innerText.trim()));
      if (!button || button.disabled) return false;
      button.click();
      return true;
    });
    expect(clicked).toBe(true);
    // Cancellation must abort the native request immediately, rather than waiting for the download to end or a network timeout.
    await browser.waitUntil(() => Promise.resolve(proxy!.transfers.at(-1)?.aborted === true), {
      timeout: 15_000,
      interval: 200,
      timeoutMsg: `${CASE_MARKER}: The test CDN archive request was not aborted after cancel`,
    });
    await browser.waitUntil(async () => (await readProfileState(profileId))?.state !== "updating", {
      timeout: 15_000,
      interval: 500,
      timeoutMsg: `${CASE_MARKER}: Device was still updating after cancel`,
    });
    facts.cancelLatencyMs = Date.now() - canceledAt;
    const canceledState = await readProfileState(profileId);
    const canceledLogs = await readOperationLogs(profileId);
    const transfer = proxy.transfers.at(-1)!;
    facts.canceled = { state: canceledState, logs: canceledLogs, transfer };
    expect(transfer.sentBytes).toBeLessThan(transfer.totalBytes);
    expect(canceledState?.updateCancelable).toBeUndefined();
    expect(canceledState?.errorCode).toBeUndefined();
    expect(canceledLogs.at(-1)).toMatchObject({ operation: "update", level: "info" });
    expect(canceledLogs.at(-1)?.message).toMatch(/cancel/iu);
    const leftovers = await readdir(versionCacheDir).catch(() => [] as string[]);
    facts.cacheAfterCancel = leftovers;
    expect(leftovers.filter((name) => name.endsWith(".tmp"))).toEqual([]);
    // The local phase did not write to the remote end: release is still in a corrupted state.
    expect(await readRemotePackageJson(config)).toMatch(/^0 /u);
    await browser.waitUntil(
      async () =>
        (await readWizardButtons()).some(
          (button) => /^(重试|Retry)$/u.test(button.text) && !button.disabled,
        ),
      {
        timeout: 15_000,
        timeoutMsg: `${CASE_MARKER}: Wizard did not enter a retryable canceled state after cancel`,
      },
    );
    await mark("canceled");

    // R3-UPDATE-CANCEL-02: Retry after lifting the speed limit and reinstall again; the remote phase cannot be canceled.
    proxy.setArchiveBytesPerSecond(null);
    await browser.execute(() => {
      Array.from(document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'))
        .find((item) => /^(重试|Retry)$/u.test(item.innerText.trim()) && !item.disabled)
        ?.click();
    });
    await startWizardReinstall();
    let remoteStage: Record<string, unknown> | undefined;
    await browser.waitUntil(
      async () => {
        const [logs, state] = await Promise.all([
          readOperationLogs(profileId),
          readProfileState(profileId),
        ]);
        const phase = logs.at(-1)?.phase;
        if (state?.state !== "updating" || !phase || !REMOTE_STAGE_PHASES.has(phase)) return false;
        remoteStage = { phase, state, buttons: await readWizardButtons() };
        return true;
      },
      {
        timeout: 180_000,
        interval: 200,
        timeoutMsg: `${CASE_MARKER}: Update was not observed entering the remote phase`,
      },
    );
    facts.remoteStage = remoteStage;
    expect((remoteStage!.state as { updateCancelable?: boolean }).updateCancelable).toBeUndefined();
    const remoteButtons = remoteStage!.buttons as Array<{ text: string; disabled: boolean }>;
    expect(remoteButtons.filter((button) => isCancelButton(button.text)).length).toBeGreaterThan(0);
    expect(
      remoteButtons.filter((button) => isCancelButton(button.text)).every((b) => b.disabled),
    ).toBe(true);
    await mark("remote-stage-observed");

    const reconnected = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: identity,
      expectedPath: workspacePath,
      timeoutMs: 5 * 60_000,
    });
    expect(reconnected.remoteSessionId).toBeTruthy();
    expect(await readRemotePackageJson(config)).toBe(installedPackage);
    facts.reconnected = reconnected;
    await mark("reinstalled");
    context = { config, profileId, identity, workspacePath, versionCacheDir };
  });

  // CR-02: During the local download of the update of the online device, the old online connection was closed (the update was expected to be disconnected, and only the connection failed). Failed projection before repair
  // The updateCancelable is lost when updating is rewritten, and the Host can actually still be canceled; after the repair, this field is only derived from the update flight.
  it("R3-UPDATE-CANCEL-03 The old connection is closed during the local download of the online device, and the snapshot can still be canceled; cancellation immediately aborts and returns online", async function () {
    this.timeout(10 * 60_000);
    const { config, profileId, identity, workspacePath, versionCacheDir } = requireContext();
    expect((await readProfileState(profileId))?.state).toBe("online");
    await rm(cacheDir, { recursive: true, force: true });
    proxy!.setArchiveBytesPerSecond(HELD_ARCHIVE_BYTES_PER_SECOND);
    const transfersBefore = proxy!.transfers.length;
    // Simulate device card "update": initiate an update to an online device via Host RPC without going through the wizard.
    const updateKey = await startSourceManagementCall("updateSource", [{ profileId }]);
    const downloading = await waitForLocalDownload(profileId, transfersBefore);
    const transfer = proxy!.transfers.at(-1)!;
    await mark("03-local-download");

    // Stop the remote service and let the online connection close; the host treats it as an expected disconnection of the update, invalidates the connection and rewrites the updating.
    await stopRemoteService(config);
    const afterClose = await pollFor(
      () => readProfileState(profileId),
      (state) => (state?.updatedAt ?? 0) > (downloading?.updatedAt ?? 0),
      60_000,
    );
    facts.closeDuringDownload03 = { downloading, afterClose, transfer: { ...transfer } };
    await mark("03-closed-during-download");

    // First cancel and wait for closure, and then assert: Although the snapshot before repair has lost fields, the Host can still cancel; 04 The device needs to be restored online.
    const canceledAt = Date.now();
    const cancel = await callSourceManagement<{ canceled: boolean }>("cancelSourceUpdate", [
      profileId,
    ]);
    const aborted = await pollFor(() => transfer.aborted, Boolean, 15_000);
    const abortLatencyMs = Date.now() - canceledAt;
    const update = await pollFor(() => readSourceManagementCall(updateKey), Boolean, 30_000);
    const recovered = await pollFor(
      () => readProfileState(profileId),
      (state) => state?.state === "online",
      120_000,
    );
    const leftovers = await readdir(versionCacheDir).catch(() => [] as string[]);
    facts.canceled03 = {
      cancel,
      abortLatencyMs,
      transfer: { ...transfer },
      update,
      recovered,
      leftovers,
    };
    await mark("03-canceled");

    expect(afterClose?.updatedAt).toBeGreaterThan(downloading?.updatedAt ?? 0);
    expect(afterClose).toMatchObject({ state: "updating", updateCancelable: true });
    expect(cancel.canceled).toBe(true);
    expect(aborted).toBe(true);
    expect(transfer.sentBytes).toBeLessThan(transfer.totalBytes);
    expect(update).toMatchObject({ ok: false, code: "remote-connection-canceled" });
    expect(leftovers.filter((name) => name.endsWith(".tmp"))).toEqual([]);
    // Cancellation is not disconnection: the recovery intention is still there, the host restarts the remote service and returns online, and the original project is reconnected.
    expect(recovered).toMatchObject({ state: "online" });
    expect(recovered?.updateCancelable).toBeUndefined();
    expect(recovered?.errorCode).toBeUndefined();
    const reconnected = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: identity,
      expectedPath: workspacePath,
      timeoutMs: 3 * 60_000,
    });
    expect(reconnected.remoteSessionId).toBeTruthy();
    await mark("03-recovered");
  });

  // CR-01: Two consecutive updates on the same line. Hosts are allowed to coexist before the repair, and the updating written last time will be recorded as the state before the update.
  // It may remain stuck in "Updating" after cancellation; after repair, it is rejected for the second time before writing the operation log, and it can be updated again only after the previous one is closed.
  it("R3-UPDATE-CANCEL-04 When the same line has already been updated, the second update is rejected; after cancellation, it returns online and can be updated again.", async function () {
    this.timeout(10 * 60_000);
    const { profileId, versionCacheDir } = requireContext();
    expect((await readProfileState(profileId))?.state).toBe("online");
    await rm(cacheDir, { recursive: true, force: true });
    proxy!.setArchiveBytesPerSecond(HELD_ARCHIVE_BYTES_PER_SECOND);
    const transfersBefore = proxy!.transfers.length;
    const firstKey = await startSourceManagementCall("updateSource", [{ profileId }]);
    await waitForLocalDownload(profileId, transfersBefore);
    // Simulate two entries and send each one once before the updating snapshot arrives: bypass the UI button and disable it, and send it again directly via Host RPC.
    const secondKey = await startSourceManagementCall("updateSource", [{ profileId }]);
    const second = await pollFor(() => readSourceManagementCall(secondKey), Boolean, 15_000);
    facts.second04 = second ?? "pending after 15s";
    await mark("04-second-update-sent");

    const cancel = await callSourceManagement<{ canceled: boolean }>("cancelSourceUpdate", [
      profileId,
    ]);
    const first = await pollFor(() => readSourceManagementCall(firstKey), Boolean, 30_000);
    const secondSettled =
      second ?? (await pollFor(() => readSourceManagementCall(secondKey), Boolean, 30_000));
    // The device cannot be stuck in "Updating" after both requests have been accepted.
    const settled = await pollFor(
      () => readProfileState(profileId),
      (state) => state?.state !== "updating",
      20_000,
    );
    // The proxy side only marks aborted when the socket is closed, and waits for it to settle before taking a snapshot.
    await pollFor(
      () => proxy!.transfers.slice(transfersBefore).every((item) => item.aborted),
      Boolean,
      15_000,
    );
    const transfers = proxy!.transfers.slice(transfersBefore).map((item) => ({ ...item }));
    const logs = await readOperationLogs(profileId);
    facts.settled04 = {
      cancel,
      first,
      second: secondSettled,
      settled,
      transfers,
      lastLog: logs.at(-1),
    };
    await mark("04-settled");

    expect(second).toMatchObject({ ok: false, code: "source-server-operation-in-progress" });
    expect(cancel.canceled).toBe(true);
    expect(first).toMatchObject({ ok: false, code: "remote-connection-canceled" });
    expect(settled).toMatchObject({ state: "online" });
    expect(settled?.updateCancelable).toBeUndefined();
    expect(settled?.errorCode).toBeUndefined();
    // Rejected updates are not downloaded and do not replace device action logs.
    expect(transfers.length).toBe(1);
    expect(transfers.every((item) => item.aborted)).toBe(true);
    expect(logs.at(-1)).toMatchObject({ operation: "update", level: "info" });

    // The same line can be updated again after the previous closure: the mutual exclusion only lasts until the previous one ends.
    const retryBefore = proxy!.transfers.length;
    const thirdKey = await startSourceManagementCall("updateSource", [{ profileId }]);
    await waitForLocalDownload(profileId, retryBefore);
    const thirdCancel = await callSourceManagement<{ canceled: boolean }>("cancelSourceUpdate", [
      profileId,
    ]);
    const third = await pollFor(() => readSourceManagementCall(thirdKey), Boolean, 30_000);
    const final = await pollFor(
      () => readProfileState(profileId),
      (state) => state?.state === "online",
      30_000,
    );
    const leftovers = await readdir(versionCacheDir).catch(() => [] as string[]);
    facts.third04 = { thirdCancel, third, final, leftovers };
    await mark("04-third-update-canceled");
    expect(thirdCancel.canceled).toBe(true);
    expect(third).toMatchObject({ ok: false, code: "remote-connection-canceled" });
    expect(final).toMatchObject({ state: "online" });
    expect(leftovers.filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });

  // RDUX-13-LOG-01: The remote download is completed by wget in the container, and the progress is the plain text line (without progress) output by the remote script every second.
  // Before the repair, Host only merged the progress with progress, and these lines were appended to the 100-line window one by one: the device page refreshed, and the download took more than 100 seconds.
  // The start log of the same update is also squeezed out. After the fix, pressing the transfer key when writing to Host only retains the latest row.
  it("RDUX-13-LOG-01 The plain text progress of remote download only occupies one line in the Host log and device page, and log retention is started.", async function () {
    this.timeout(12 * 60_000);
    const { config, profileId } = requireContext();
    expect((await readProfileState(profileId))?.state).toBe("online");
    const profile = (await readSettings()).connectionProfiles?.find(
      (item) => item.profileId === profileId,
    );
    if (profile?.target.kind !== "ssh") throw new Error(`${CASE_MARKER}: Missing SSH route`);
    const {
      passwordCredentialKey: _passwordKey,
      privateKeyPassphraseCredentialKey: _passphraseKey,
      ...target
    } = profile.target;
    const saveTarget = (next: typeof target) =>
      callSourceManagement("updateProfile", [
        {
          profileId,
          // It is consistent with the default name of the edit line pop-up window and does not change the line name.
          profileDisplayName: profile.displayName ?? profile.transport,
          sshAuthMethod: "password",
          target: { ...next, password: config.password },
        },
      ]);
    // The container accesses the test CDN proxy on the host loopback via host.docker.internal; the remote wget reads ~/.wgetrc and uses the proxy.
    const containerProxyUrl = `http://host.docker.internal:${new URL(proxy!.proxyUrl).port}/`;
    await runSSHCommand(
      config,
      `printf 'use_proxy = on\\nhttp_proxy = %s\\n' '${containerProxyUrl}' > "$HOME/.wgetrc"`,
    );
    proxy!.setArchiveBytesPerSecond(REMOTE_ARCHIVE_BYTES_PER_SECOND);
    await saveTarget({ ...target, assetInstallMode: "remote-download" });
    try {
      const transfersBefore = proxy!.transfers.length;
      const updateKey = await startSourceManagementCall("updateSource", [{ profileId }]);
      const first = await pollFor(
        () => readOperationLogs(profileId),
        (logs) => logs.some(isRemoteTextProgress),
        180_000,
      );
      const firstSampleAt = Date.now();
      const firstSample = first.find(isRemoteTextProgress)?.message;
      facts.remoteFirst = first;
      await mark("log-01-remote-progress");
      expect(firstSample).toBeTruthy();

      // After the second sample arrives, Host still has only one row; before the fix, there were two rows.
      const second = await pollFor(
        () => readOperationLogs(profileId),
        (logs) => {
          const rows = logs.filter(isRemoteTextProgress);
          return rows.length > 1 || rows[0]?.message !== firstSample;
        },
        30_000,
      );
      facts.remoteSecond = second;
      // The text progress comes from the remote download of the tested CDN, not the local download; the agent does not register the transfer until it has finished reading the archive, and needs to wait.
      const remoteTransfer = await pollFor(
        () => proxy!.transfers.length > transfersBefore,
        Boolean,
        30_000,
      );
      expect(remoteTransfer).toBe(true);
      expect(second.filter(isRemoteTextProgress)).toHaveLength(1);
      expect(second.find(isRemoteTextProgress)?.message).not.toBe(firstSample);

      // The device page directly displays the Host query results: there is still only one row after the progress is refreshed.
      await openDeviceUpdateLog();
      await browser.waitUntil(async () => (await readDeviceDownloadRows()).length > 0, {
        timeout: 15_000,
        timeoutMsg: `${CASE_MARKER}: Device update log did not show remote download progress`,
      });
      const initialRows = (await readDeviceDownloadRows()).join("\n");
      await browser.waitUntil(
        async () => (await readDeviceDownloadRows()).join("\n") !== initialRows,
        {
          timeout: 15_000,
          timeoutMsg: `${CASE_MARKER}: Remote download progress in the device update log did not refresh`,
        },
      );
      const deviceRows = await readDeviceDownloadRows();
      facts.remoteDeviceRows = deviceRows;
      expect(deviceRows).toHaveLength(1);
      await captureThemeScreenshots("device-remote-download-single-line");

      // When the number of samples exceeds the Host's 100-line window and the download has not ended, the start log of the same update is still there.
      await browser.pause(Math.max(0, firstSampleAt + REMOTE_PROGRESS_OVER_WINDOW_MS - Date.now()));
      const late = await readOperationLogs(profileId);
      facts.remoteLate = late;
      await mark("log-01-remote-progress-over-window");
      const lateRows = late.filter(isRemoteTextProgress);
      expect(lateRows).toHaveLength(1);
      expect(Number(/ (\d+(?:\.\d+)?)%/u.exec(lateRows[0]!.message)?.[1])).toBeLessThan(100);
      expect(late[0]).toMatchObject({ operation: "update", message: "Checking the remote device" });

      // The remote phase cannot be canceled: when the update is completed, there will still be only one line of progress after it is completed.
      const update = await pollFor(() => readSourceManagementCall(updateKey), Boolean, 5 * 60_000);
      const online = await pollFor(
        () => readProfileState(profileId),
        (state) => state?.state === "online",
        120_000,
      );
      const finalLogs = await readOperationLogs(profileId);
      facts.remoteFinal = { update, online, logs: finalLogs };
      await mark("log-01-remote-update-completed");
      expect(update).toMatchObject({ ok: true });
      expect(online).toMatchObject({ state: "online" });
      expect(finalLogs.filter(isRemoteTextProgress)).toHaveLength(1);
      expect(finalLogs[0]).toMatchObject({ message: "Checking the remote device" });
      expect(finalLogs.at(-1)).toMatchObject({ phase: "ready" });
    } finally {
      proxy!.setArchiveBytesPerSecond(null);
      await runSSHCommand(config, 'rm -f "$HOME/.wgetrc"').catch(() => undefined);
      await saveTarget(target).catch(() => undefined);
    }
  });
});
