import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_SECTION_NAV,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import { stageE2EAppOutput } from "#e2e/helpers/e2e-app-output-stage";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import {
  startElectronWindowRecording,
  type ElectronWindowRecordingSession,
} from "#e2e/helpers/electron-window-recorder";
import {
  openRemoteDevicesSettings,
  waitForDeviceStatus,
} from "#e2e/helpers/remote-project-actions";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  sendSSHFollowTurn,
  waitForRendererAfterColdRestart,
  type SSHLifecycleProvider,
  type SSHLifecycleTask,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  runSSHCommand,
  waitForRemoteTab,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { selectV4TaskById } from "#e2e/helpers/v4-conversation";

const MARKER = "E2E_RELEASE_3163_UPGRADE";
const BASELINE_COMMIT = "a82dd43e";
const desktopRoot = resolve(import.meta.dirname, "../../../..");
const currentRoot = resolve(desktopRoot, "../..");
const artifactDir = resolve(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "release-3163-upgrade");

async function archiveHash(
  root: string,
  targetArch: "arm64" | "x64",
  version: string,
): Promise<string> {
  const digest = createHash("sha256");
  const archive = join(
    root,
    `packages/desktop/mock-cdn/releases/${version}/pixcode-server-linux-${targetArch}.tar.gz`,
  );
  for await (const chunk of createReadStream(archive)) digest.update(chunk);
  return digest.digest("hex");
}

async function replaceRunApplication(root: string): Promise<void> {
  const runId = process.env.PIXCODE_E2E_RUN_ID;
  if (!runId) throw new Error("Missing isolated runId");
  // Only replace this running copy within the barrier where the old Electron has completely exited, retaining the same HOME and browser data.
  for (const [source, destination] of [
    [join(root, "packages/desktop/out"), join(desktopRoot, ".e2e-cache", runId, "app")],
    [join(root, "packages/desktop/mock-cdn"), join(desktopRoot, ".e2e-cache", runId, "mock-cdn")],
  ]) {
    await rm(destination!, { recursive: true, force: true });
    await stageE2EAppOutput(source!, destination!);
  }
}

async function readRelease(config: SSHConnectionConfig): Promise<Record<string, unknown>> {
  const result = await runSSHCommand(config, 'cat "$HOME/.pixcode/server/current.json"');
  expect(result.code).toBe(0);
  return JSON.parse(result.stdout);
}

async function setStartupReconnectForNextBoot(enabled: boolean): Promise<void> {
  const file = join(getE2EAppDataPaths().appDataDir, "setting.json");
  const settings = JSON.parse(await readFile(file, "utf8"));
  await writeFile(
    file,
    JSON.stringify({ ...settings, remoteStartupAutoReconnectEnabled: enabled }),
  );
}

async function continueOriginalTask(task: SSHLifecycleTask): Promise<SSHLifecycleTask> {
  await selectV4TaskById(task.taskId, 60_000);
  const tab = await waitForRemoteTab({
    caseMarker: MARKER,
    expectedIdentity: task.identity,
    expectedPath: task.workspacePath,
    timeoutMs: 120_000,
  });
  expect(tab.remoteSessionId).toBeTruthy();
  const currentTask = { ...task, remoteSessionId: tab.remoteSessionId! };
  // The helper checks the new reply and the original history in the model request at the same time, and the success assertion cannot be satisfied by the old reply.
  await sendSSHFollowTurn(currentTask, MARKER);
  return currentTask;
}

describe("REL3163-UPGRADE-01: Desktop upgrade from real tag to staging", () => {
  let provider: SSHLifecycleProvider | undefined;
  let recording: ElectronWindowRecordingSession | undefined;
  const facts: Record<string, unknown> = {};

  after(async () => {
    if (recording) {
      facts.lastRecording = await recording.stop().catch((error) => ({ error: String(error) }));
    }
    await mkdir(artifactDir, { recursive: true });
    await writeFile(join(artifactDir, "facts.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The two remote sessions created by the real old version can be continued after package replacement and upgrade and cold start again.", async function () {
    this.timeout(30 * 60_000);
    const baselineRoot = process.env.PIXCODE_E2E_BASELINE_ROOT;
    if (!baselineRoot)
      throw new Error("PIXCODE_E2E_BASELINE_ROOT must point to a real v3.16.3 build");
    const baselineMeta = JSON.parse(
      await readFile(join(baselineRoot, "packages/desktop/out/metadata/build-meta.json"), "utf8"),
    );
    expect(baselineMeta.buildCommitId).toBe(BASELINE_COMMIT);
    facts.baselineBuild = baselineMeta;
    const stagingMeta = JSON.parse(
      await readFile(join(currentRoot, "packages/desktop/out/metadata/build-meta.json"), "utf8"),
    );
    facts.stagingBuild = stagingMeta;
    const expectedVersion = process.env.PIXCODE_E2E_EXPECTED_RELEASE_VERSION;
    if (expectedVersion) {
      expect(stagingMeta.appVersion).toBe(expectedVersion);
      expect(stagingMeta.minCompatibleVersion).toBe(expectedVersion);
    }
    const prepared = await prepareSSHLifecycle(MARKER);
    provider = prepared.provider;
    const architecture = (await runSSHCommand(prepared.config, "uname -m")).stdout.trim();
    if (architecture !== "aarch64" && architecture !== "x86_64") {
      throw new Error(`Unsupported Docker target architecture: ${architecture}`);
    }
    const targetArch = architecture === "aarch64" ? "arm64" : "x64";
    const [oldHash, newHash] = await Promise.all([
      archiveHash(baselineRoot, targetArch, baselineMeta.appVersion),
      archiveHash(currentRoot, targetArch, stagingMeta.appVersion),
    ]);
    expect(oldHash).not.toBe(newHash);
    facts.archiveHashes = { oldHash, newHash };
    await mkdir(artifactDir, { recursive: true });

    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: () => replaceRunApplication(baselineRoot),
    });
    await waitForRendererAfterColdRestart(MARKER);
    // The business build comes from real tags; the same E2E Electron is used in both phases, and this evidence cannot be used as installer upgrade verification.
    facts.electronRuntime = await browser.electron.execute(() => process.versions.electron);
    facts.desktopArtifactScope = "tag source build in the shared E2E Electron runtime";
    recording = await startElectronWindowRecording({
      outputPath: join(artifactDir, "tag-before.webm"),
    });
    const tasks: SSHLifecycleTask[] = [];
    for (const [index, label] of (["A", "B"] as const).entries()) {
      tasks.push(
        await connectSSHWorkspaceAndSendFirstTurn({
          caseMarker: MARKER,
          config: prepared.config,
          provider,
          label,
          workspacePath: prepared.config.workspacePaths[index]!,
        }),
      );
    }
    const oldRelease = await readRelease(prepared.config);
    expect(oldRelease.archiveSha256).toBe(oldHash);
    facts.oldRelease = oldRelease;
    facts.oldTasks = tasks;
    await browser.saveScreenshot(join(artifactDir, "tag-two-projects.png"));
    await openRemoteDevicesSettings();
    expect(await $("[data-source-server-row]").isExisting()).toBe(false);
    expect(
      await $(`[data-testid="${testId(TID_SETTINGS_SECTION_NAV, "dataSync")}"]`).isExisting(),
    ).toBe(false);
    await browser.saveScreenshot(join(artifactDir, "tag-device-settings.png"));
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
    facts.beforeVideo = await recording.stop();
    recording = undefined;

    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: async () => {
        await replaceRunApplication(currentRoot);
        if (process.env.PIXCODE_E2E_CHECK_OLD_LIFECYCLE === "1")
          await setStartupReconnectForNextBoot(false);
      },
    });
    await waitForRendererAfterColdRestart(MARKER);
    if (process.env.PIXCODE_E2E_CHECK_OLD_LIFECYCLE === "1") {
      // Legacy offline records have not yet gone through the new connection handshake and cannot therefore pass lifecycle commands that are not supported by the legacy CLI.
      const oldSource = parseRemoteWorkspaceIdentity(tasks[0]!.identity)?.sourceServerId;
      if (!oldSource) throw new Error("Legacy offline record is missing the Source identity");
      await openRemoteDevicesSettings();
      await waitForDeviceStatus(oldSource, "offline", MARKER, 60_000);
      facts.oldOfflineStateConfirmed = true;
      // The Chinese selector label below matches the zh-CN locale resource.
      await $(`[data-source-server-card="${oldSource}"] button[aria-label="更多"]`).click();
      await $('[role="menu"]').waitForDisplayed();
      const actions = await browser.execute(() =>
        [
          ...document.querySelectorAll<HTMLElement>(
            '[role="menu"] [data-source-server-lifecycle-action]',
          ),
        ]
          .filter((item) =>
            ["restart", "stop"].includes(item.dataset.sourceServerLifecycleAction ?? ""),
          )
          .map((item) => ({
            action: item.dataset.sourceServerLifecycleAction,
            disabled:
              item.getAttribute("data-disabled") !== null ||
              item.getAttribute("aria-disabled") === "true",
          })),
      );
      facts.oldOfflineLifecycleActions = actions;
      facts.oldOfflineLifecycleSafe = actions.every((item) => item.disabled);
      await browser.saveScreenshot(join(artifactDir, "old-offline-lifecycle-gate.png"));
      await browser.keys("Escape");
      await reloadElectronSessionPreservingBrowserProfile(browser, {
        afterElectronProcessExit: () => setStartupReconnectForNextBoot(true),
      });
      await waitForRendererAfterColdRestart(MARKER);
    }
    recording = await startElectronWindowRecording({
      outputPath: join(artifactDir, "staging-upgrade.webm"),
    });
    const sourceId = parseRemoteWorkspaceIdentity(tasks[0]!.identity)?.sourceServerId;
    if (!sourceId) throw new Error("Legacy project is missing a stable Source identity");
    await openRemoteDevicesSettings();
    expect(
      await $(`[data-testid="${testId(TID_SETTINGS_SECTION_NAV, "dataSync")}"]`).isExisting(),
    ).toBe(true);
    const card = `[data-source-server-card="${sourceId}"]`;
    // For old archives that are the same version as the development build but have a different SHA, a cold start should stop at "Update Required"; it cannot be asked to be online first.
    // Follow the main update operation provided by the product and bypass version access without reinstalling.
    await waitForDeviceStatus(sourceId, "pending", MARKER, 120_000);
    await browser.saveScreenshot(join(artifactDir, "staging-update-required.png"));
    expect((await readRelease(prepared.config)).archiveSha256).toBe(oldHash);
    const update = $(card).$("button=更新远端");
    await update.waitForEnabled({ timeout: 30_000 });
    await update.click();
    await waitForDeviceStatus(sourceId, "online", MARKER, 300_000);
    // Online may temporarily still be from an old snapshot, and the final archive identity must prove that a real package replacement has been completed.
    await browser.waitUntil(
      async () => (await readRelease(prepared.config)).archiveSha256 === newHash,
      {
        timeout: 300_000,
        timeoutMsg: "Remote did not switch to the real staging archive",
      },
    );
    facts.newRelease = await readRelease(prepared.config);
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
    const upgraded = [];
    for (const task of tasks) upgraded.push(await continueOriginalTask(task));
    facts.upgradedTasks = upgraded;
    await browser.saveScreenshot(join(artifactDir, "staging-original-history.png"));
    facts.upgradeVideo = await recording.stop();
    recording = undefined;

    await reloadElectronSessionPreservingBrowserProfile(browser);
    await waitForRendererAfterColdRestart(MARKER);
    for (const task of upgraded) await continueOriginalTask(task);
    await browser.saveScreenshot(join(artifactDir, "staging-cold-restore.png"));
    expect((await readRelease(prepared.config)).archiveSha256).toBe(newHash);
    facts.coldRestore = "both original task IDs and histories continued";
    if (process.env.PIXCODE_E2E_CHECK_OLD_LIFECYCLE === "1")
      expect(facts.oldOfflineLifecycleSafe).toBe(true);
  });
});
