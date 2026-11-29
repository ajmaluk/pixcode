import { join } from "node:path";
import { writeFile } from "node:fs/promises";
import {
  PlatformChannels,
  ServiceChannels,
  type SourceServerManagementSnapshot,
  buildServerRemoteWorkspaceIdentity,
  remoteHostIdFromWorkspaceIdentity,
} from "@pixcode/shared";
import {
  TID_TASK_SETTINGS_BUTTON,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_SECTION_NAV,
  TID_COMPOSER_WORKSPACE_TRIGGER,
  TID_COMPOSER_REMOTE_CONNECTION,
  TID_REMOTE_KIND_DOCKER,
  TID_VIRTUAL_PROJECT_CREATE_TASK,
  testId,
} from "@pixcode/shared/test-ids";
import type { RemoteProjectDirectory, ProjectTree, VirtualProject } from "@pixcode/services";
import { clearAppData, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import { expandRemoteDeviceRowsNeedingAttention } from "#e2e/helpers/remote-project-actions";
import {
  prepareV4ConversationE2E,
  setV4ComposerText,
  getV4ComposerText,
  pasteV4ComposerFileAttachment,
  getV4ComposerAttachments,
  selectV4TaskById,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  installHandoffRpcProbe,
  callHandoffHost,
  restoreHandoffProbes,
} from "#e2e/helpers/remote-project-handoff-probe";
import {
  readSSHRuntimeConfig,
  fillSSHPasswordSettings,
  clickLastEnabledSSHDialogButton,
  waitForRemoteTab,
  waitForSSHDirectoryStep,
  runSSHCommand,
} from "#e2e/helpers/ssh-remote-p0";

import {
  createSSHLifecycleProvider,
  SSH_LIFECYCLE_MODEL_ID,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";

const marker = "E2E_BACKGROUND_CONNECTION";
type Handler = (...args: unknown[]) => Promise<unknown>;
declare global {
  interface Window {
    __backgroundSourceReads?: {
      requests: { bytes: Uint8Array; port: MessagePort }[];
      restore(): void;
    };
  }
  var __backgroundConnectionProbe:
    | { held: boolean; code?: string; calls: number; release(): void; restore(): void }
    | undefined;
}
// The reason why the use case is unstable: When you click "New Task" on the project row and the mouse is parked on the row, the project hover card that pops up after 300ms will be covered.
// Composer's project selector, subsequent clicks are intercepted under high load (element click intercepted). After clicking, remove the mouse and wait for the card to close.
async function leaveProjectRow() {
  await browser.action("pointer").move({ x: 0, y: 0, origin: "viewport" }).perform();
  await $('[data-testid="project-identity-details"]').waitForExist({
    reverse: true,
    timeout: 5000,
  });
}

/** Withhold real Source query requests and verify explicit continuation of synchronous bans before qualifying IO. */
async function holdSourceReads() {
  await browser.execute((channel) => {
    const original = MessagePort.prototype.postMessage;
    const requests: { bytes: Uint8Array; port: MessagePort }[] = [];
    window.__backgroundSourceReads = {
      requests,
      restore() {
        MessagePort.prototype.postMessage = original;
        for (const request of requests) original.call(request.port, request.bytes);
        delete window.__backgroundSourceReads;
      },
    };
    MessagePort.prototype.postMessage = function (message: unknown, options?: unknown) {
      const text = message instanceof Uint8Array ? new TextDecoder().decode(message) : "";
      if (text.includes(channel) && text.includes("getSnapshot")) {
        requests.push({ bytes: message as Uint8Array, port: this });
        return;
      }
      Reflect.apply(original, this, options === undefined ? [message] : [message, options]);
    };
  }, ServiceChannels.SourceServerManagement);
}
async function releaseSourceReads() {
  await browser.execute(() => window.__backgroundSourceReads?.restore());
}
const snapshot = () =>
  callHandoffHost<SourceServerManagementSnapshot>(
    ServiceChannels.SourceServerManagement,
    "getSnapshot",
  );
const directory = () =>
  callHandoffHost<RemoteProjectDirectory>(ServiceChannels.RemoteProjects, "readDirectory");

/** Only the real platform connection result is held; SSH/Docker and Host status still run according to the real link. */
async function holdConnection() {
  await browser.electron.execute((electron, channel) => {
    globalThis.__backgroundConnectionProbe?.restore();
    const handlers = (electron.ipcMain as unknown as { _invokeHandlers: Map<string, Handler> })
      ._invokeHandlers;
    const original = handlers.get(channel);
    if (!original) throw new Error("Remote connection handler is unavailable");
    let release!: () => void;
    const barrier = new Promise<void>((resolve) => {
      release = resolve;
    });
    const probe = {
      held: false,
      calls: 0,
      code: undefined as string | undefined,
      release,
      restore() {
        release();
        handlers.set(channel, original);
        delete globalThis.__backgroundConnectionProbe;
      },
    };
    handlers.set(channel, async (...args) => {
      probe.calls++;
      let value: unknown;
      let failure: unknown;
      try {
        value = await original(...args);
      } catch (cause) {
        failure = cause;
      }
      const response = value as { success?: boolean; reasonCode?: string } | undefined;
      probe.code =
        (failure as { code?: string } | undefined)?.code ??
        (response?.success === false ? (response.reasonCode ?? "connect-failed") : undefined);
      probe.held = true;
      await barrier;
      if (failure) throw failure;
      return value;
    });
    globalThis.__backgroundConnectionProbe = probe;
  }, PlatformChannels.ConnectRemote);
}
async function waitHeld() {
  await browser.waitUntil(
    () => browser.electron.execute(() => Boolean(globalThis.__backgroundConnectionProbe?.held)),
    { timeout: 120_000 },
  );
  return browser.electron.execute(() => globalThis.__backgroundConnectionProbe?.code);
}
async function releaseConnection() {
  await browser.electron.execute(() => globalThis.__backgroundConnectionProbe?.release());
}
async function restoreConnection() {
  await browser.electron.execute(() => globalThis.__backgroundConnectionProbe?.restore());
}
async function background() {
  await $('[data-testid="ssh-dialog"]')
    // The CJK selector text and labels below match the zh-CN locale resource; keep them byte-identical.
    .$('.//button[contains(.,"后台") or contains(.,"Background") or contains(.,"收起")]')
    .click();
  await $('[data-testid="ssh-dialog"]').waitForExist({ reverse: true });
}
async function settings() {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "remoteDevices"));
}
async function back() {
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
}
async function openConnectionEntry() {
  await $("[data-settings-content-frame]")
    .$('.//button[normalize-space(.)="新建连接" or normalize-space(.)="New connection"]')
    .click();
}
async function newConnection() {
  await openConnectionEntry();
  await $('[data-testid="ssh-host-input"]').waitForDisplayed();
}
async function readyProgress() {
  const card = $('[data-testid="remote-connection-minimized"]');
  await browser.waitUntil(
    async () => {
      // RDUX-13: The background connection progress block of the identified device is in the expansion area; only the row of the device that prompts "needs processing" is expanded.
      await expandRemoteDeviceRowsNeedingAttention();
      const text = (await card.isExisting()) ? await card.getText() : "";
      return text.includes("连接已完成") || text.includes("Connection complete");
    },
    { timeout: 90_000 },
  );
  expect(await $$('[data-testid="remote-connection-minimized"]').length).toBe(1);
  return card;
}
async function continueReady() {
  await (await readyProgress()).click();
}
async function assertUninterrupted(text: string, attachments = false) {
  // Explicit continuation will display the verification progress; after successful return, wait for the exit animation of the original Dialog, so as not to misjudge uninstallation as grabbing focus.
  await $('[data-testid="ssh-dialog"]').waitForExist({ reverse: true });
  expect(await $('[data-testid="source-server-boundary-dialog"]').isExisting()).toBe(false);
  expect(await $('[data-testid="virtual-project-name"]').isDisplayed()).toBe(false);
  expect(await getV4ComposerText()).toBe(text);
  if (attachments)
    expect(await getV4ComposerAttachments()).toEqual([
      expect.objectContaining({
        uploadStatus: "ready",
        text: expect.stringContaining(`${marker}.txt`),
      }),
    ]);
}
async function openProjectForm(sourceId?: string) {
  await $('[data-testid="project-section"]').moveTo();
  await $('[data-testid="virtual-project-add"]').click();
  await $('[data-testid="virtual-project-name"]').setValue(marker);
  if (sourceId) {
    await $('[data-testid="virtual-project-device"]').click();
    await $(`[role="option"][data-device-id="remote:server:${sourceId}"]`).click();
  }
}
async function closeProjectForm() {
  await $('[data-testid="virtual-project-name"]').waitForDisplayed();
  await browser.keys("Escape");
  await $('[data-testid="virtual-project-name"]').waitForExist({ reverse: true });
}
async function settle() {
  await browser.executeAsync((done) => {
    void Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ).then(() => requestAnimationFrame(() => done()));
  });
}

describe(marker, () => {
  let provider: SSHLifecycleProvider | undefined;
  afterEach(async function () {
    if (this.currentTest?.state === "failed") {
      await browser.saveScreenshot(
        join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "background-failure.png"),
      );
      const details = $('//summary[contains(.,"组件堆栈")]');
      if (await details.isExisting()) await details.click();
      await writeFile(
        join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "background-failure.txt"),
        await $("body").getText(),
      );
    }
    await restoreConnection();
    await releaseSourceReads();
  });
  after(async () => {
    await provider?.tunnel.close();
    await restoreHandoffProbes();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });
  it("RDUX15-19/20 four origins preserve navigation and resume the exact project intent", async function () {
    this.timeout(20 * 60_000);
    const config = readSSHRuntimeConfig(marker);
    await prepareV4ConversationE2E({ skipProvider: true });
    provider = await createSSHLifecycleProvider(config, marker);
    await selectUpstreamProviderModelById(SSH_LIFECYCLE_MODEL_ID, {
      providerId: provider.id,
      providerName: provider.name,
    });
    await selectUpstreamThoughtLevelValue("disabled");
    await installHandoffRpcProbe();
    await browser.execute(() =>
      (
        window as Window & { __testActions?: { setLocale(value: string): void } }
      ).__testActions?.setLocale("zh-CN"),
    );
    await openProjectForm();
    await $('[data-testid="virtual-project-name"]').setValue(`${marker}_LOCAL`);
    await $('[data-testid="virtual-project-save"]').click();
    const localRow = $(`[data-project-name="${marker}_LOCAL"]`);
    await localRow.waitForDisplayed();
    await localRow.moveTo();
    await localRow.$(`[data-testid="${TID_VIRTUAL_PROJECT_CREATE_TASK}"]`).click();
    await leaveProjectRow();
    await browser.waitUntil(async () =>
      Boolean(
        (await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree")).projects.find(
          (project) => project.name === `${marker}_LOCAL`,
        )?.roots.length,
      ),
    );
    const localProject = (
      await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree")
    ).projects.find((project) => project.name === `${marker}_LOCAL`)!;
    const localPath = localProject.roots[0]!.rootPath;
    const created = await callHandoffHost<{ session: { sessionId: string } }>(
      ServiceChannels.PixCodeAgent,
      "createSession",
      [
        {
          workspacePath: localPath,
          projectId: localProject.id,
          persistence: "immediate",
          importedHistory: {
            source: "claudeCode",
            title: marker,
            messages: [
              { role: "user", content: marker },
              { role: "assistant", content: "Original task remains local" },
            ],
          },
        },
      ],
    );
    const taskId = created.session.sessionId;
    await callHandoffHost(ServiceChannels.PixCodeTask, "resumeTask", [
      { taskId, workspacePath: localPath },
    ]);
    const toggle = localRow.$('[data-testid="virtual-project-toggle"]');
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await selectV4TaskById(taskId);
    await localRow.moveTo();
    await localRow.$(`[data-testid="${TID_VIRTUAL_PROJECT_CREATE_TASK}"]`).click();
    await leaveProjectRow();
    const text = `${marker} retained local draft`;
    await setV4ComposerText(text);
    await pasteV4ComposerFileAttachment(`${marker}.txt`, {
      base64: "YXR0YWNobWVudCBzdGF5cyBsb2NhbA==",
      mimeType: "text/plain",
    });
    await browser.waitUntil(
      async () => (await getV4ComposerAttachments())[0]?.uploadStatus === "ready",
    );
    await settings();
    await newConnection();
    await fillSSHPasswordSettings(config);
    await holdConnection();
    await clickLastEnabledSSHDialogButton(marker);
    await background();
    await back();
    const code = await waitHeld();
    await releaseConnection();
    await assertUninterrupted(text, true);
    await settings();
    if (code === "source-server-install-required") {
      const card = $('[data-testid="remote-connection-minimized"]');
      await card.waitForDisplayed();
      await browser.waitUntil(
        async () =>
          (await card.getText()).includes("处理") || (await card.getText()).includes("等待"),
      );
      await card.click();
      await holdConnection();
      await $('[data-testid="ssh-dialog"]').$('.//button[normalize-space(.)="安装并继续"]').click();
      await background();
      await back();
      expect(await waitHeld()).toBeUndefined();
      await releaseConnection();
      await assertUninterrupted(text, true);
      await settings();
    } else expect(code).toBeUndefined();
    // The normal setting entrance must also consume the completed background process and cannot just display an empty connection progress page.
    await readyProgress();
    await openConnectionEntry();
    expect(await waitForSSHDirectoryStep(marker)).toBe("closed");
    await $('[data-testid="remote-connection-minimized"]').waitForExist({ reverse: true });
    const sourceId = (await snapshot()).servers[0]!.sourceServerId;
    expect((await directory()).entries).toHaveLength(0);
    const originalTask = (
      await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree")
    ).tasks.find((task) => task.taskId === taskId);
    expect(originalTask?.hostId).toBe("local");
    expect(originalTask?.projectId).toBe(localProject.id);
    expect(originalTask?.workspacePath).toBe(localPath);
    await $(`[data-source-server-card="${sourceId}"]`).waitForDisplayed();

    // Reopen from the same ordinary entrance while the result is still in transit. After release, it must be completed by the front desk and cannot wait for a hidden continuation.
    await newConnection();
    await fillSSHPasswordSettings(config);
    await holdConnection();
    await clickLastEnabledSSHDialogButton(marker);
    await background();
    expect(await waitHeld()).toBeUndefined();
    await openConnectionEntry();
    await $('[data-testid="ssh-dialog"]').waitForDisplayed();
    await releaseConnection();
    await $('[data-testid="ssh-dialog"]').waitForExist({ reverse: true });
    await $('[data-testid="remote-connection-minimized"]').waitForExist({ reverse: true });
    expect(
      await browser.electron.execute(() => globalThis.__backgroundConnectionProbe?.calls),
    ).toBe(1);
    expect((await directory()).entries).toHaveLength(0);
    expect((await snapshot()).servers.map((server) => server.sourceServerId)).toContain(sourceId);
    for (const close of await $$('#pixcode-toast-host button[aria-label="关闭"]'))
      await close.click();
    await back();

    // New project: The original form maintains the same owner behind the settings; completion and continuation are not automatically saved.
    await openProjectForm();
    await $('[data-testid="virtual-project-device"]').click();
    await $('//*[@role="option" and contains(.,"添加远程设备")]').click();
    await fillSSHPasswordSettings(config);
    await holdConnection();
    await clickLastEnabledSSHDialogButton(marker);
    await background();
    await back();
    expect(await waitHeld()).toBeUndefined();
    await releaseConnection();
    await assertUninterrupted(text, true);
    const noticeContinue = $('//div[@id="pixcode-toast-host"]//button[normalize-space(.)="继续"]');
    await noticeContinue.waitForDisplayed({ timeout: 90_000 });
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "background-completion-notice.png"),
    );
    await noticeContinue.click();
    await $('[data-testid="virtual-project-name"]').waitForDisplayed();
    expect(await $('[data-testid="virtual-project-name"]').getValue()).toBe(marker);
    expect((await directory()).entries).toHaveLength(0);
    await closeProjectForm();

    // Unconfiguring the background will not allow the hidden item pop-up window to reappear in the settings.
    await openProjectForm();
    await $('[data-testid="virtual-project-device"]').click();
    await $('//*[@role="option" and contains(.,"添加远程设备")]').click();
    await background();
    await $("[data-background-connection]").$('.//button[normalize-space(.)="取消此连接"]').click();
    expect(await $('[data-testid="virtual-project-name"]').isDisplayed()).toBe(false);
    expect(await $("[data-settings-content-frame]").isDisplayed()).toBe(true);
    await back();
    expect(await $('[data-testid="virtual-project-name"]').getValue()).toBe(marker);
    await closeProjectForm();

    // Same offline device: Selected directories and existing projects must retain different follow-up actions.
    for (const action of ["virtual-project-browse", "virtual-project-existing"]) {
      await callHandoffHost(ServiceChannels.SourceServerManagement, "disconnectSource", [sourceId]);
      await openProjectForm(sourceId);
      await browser.waitUntil(async () =>
        (await $('[data-testid="virtual-project-device"]').getText()).includes("离线"),
      );
      await holdConnection();
      await $(`[data-testid="${action}"]`).click();
      await $('[data-testid="ssh-dialog"]').waitForDisplayed();
      // Existing device connections must remain on the original project page; only the same flow will be closed in the background.
      expect(await $("[data-settings-content-frame]").isDisplayed()).toBe(false);
      await background();
      expect(await $("[data-settings-content-frame]").isDisplayed()).toBe(false);
      expect(await waitHeld()).toBeUndefined();
      await releaseConnection();
      await assertUninterrupted(text, true);
      await settings();
      await continueReady();
      if (action === "virtual-project-existing") {
        await $('[data-testid="remote-project-back"]').waitForDisplayed();
        expect(await $('[data-testid="virtual-project-directory-browser"]').isExisting()).toBe(
          false,
        );
        await $('[data-testid="remote-project-back"]').click();
      } else {
        const browserPanel = $('[data-testid="virtual-project-directory-browser"]');
        await browserPanel.waitForDisplayed();
        await browserPanel.$('.//button[normalize-space(.)="取消"]').click();
      }
      await $('[data-testid="virtual-project-name"]').waitForDisplayed();
      expect(await $('[data-testid="virtual-project-name"]').getValue()).toBe(marker);
      expect((await directory()).entries).toHaveLength(0);
      await closeProjectForm();
    }

    // Chat source: The original draft is not locked in the background, and only a notification is given when it is completed; to continue explicitly, you must confirm the directory and then manually publish it.
    const hostId = remoteHostIdFromWorkspaceIdentity(
      buildServerRemoteWorkspaceIdentity({ serverId: sourceId, workspacePath: "/" }),
    )!;
    const remotePath = `${config.workspacePaths[0]!}/background-folder-${Date.now()}`;
    expect(
      (await runSSHCommand(config, "mkdir -p -- '" + remotePath.replaceAll("'", "'\\''") + "'"))
        .code,
    ).toBe(0);
    const existing = await callHandoffHost<VirtualProject>(ServiceChannels.Project, "saveProject", [
      { hostId, roots: [remotePath], name: marker + " remote existing" },
    ]);
    const beforeRemote = await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree", [
      { hostId },
    ]);
    const beforeLocal = await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree", [
      { hostId: "local" },
    ]);
    await $(`[data-testid="${TID_COMPOSER_WORKSPACE_TRIGGER}"]`).click();
    await $(`[data-testid="${TID_COMPOSER_REMOTE_CONNECTION}"]`).click();
    await fillSSHPasswordSettings(config);
    await holdConnection();
    await clickLastEnabledSSHDialogButton(marker);
    await background();
    await back();
    await assertUninterrupted(text, true);
    expect(await $('[data-testid="v4-composer-send"]').isEnabled()).toBe(true);
    expect(await waitHeld()).toBeUndefined();
    await releaseConnection();
    await assertUninterrupted(text, true);
    expect(await $('[data-testid="chat-remote-folder"]').isExisting()).toBe(false);
    await settings();
    await continueReady();
    const picker = $('[data-testid="chat-remote-folder"]');
    await picker.waitForDisplayed();
    expect(await getV4ComposerText()).toBe(text);
    expect(await $('[data-testid="v4-composer-send"]').isEnabled()).toBe(false);
    await browser.execute(() =>
      document
        .querySelector<HTMLButtonElement>('[data-testid="v4-composer-send"]')
        ?.form?.requestSubmit(),
    );
    expect(
      (
        await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree", [
          { hostId: "local" },
        ])
      ).tasks,
    ).toEqual(beforeLocal.tasks);
    // The first continue cancellation only restores the original target, the Source and other used connections still exist.
    await browser.keys("Escape");
    await picker.waitForExist({ reverse: true });
    await assertUninterrupted(text, true);
    expect(await $('[data-testid="chat-restored-target"]').getText()).toContain(localProject.name);
    expect(
      (await snapshot()).states.some(
        (state) => state.sourceServerId === sourceId && state.state === "online",
      ),
    ).toBe(true);
    expect((await directory()).entries).toHaveLength(0);

    // The original draft that has been abandoned cannot be restored by the old background, nor can new tasks be locked.
    await $(`[data-testid="${TID_COMPOSER_WORKSPACE_TRIGGER}"]`).click();
    await $(`[data-testid="${TID_COMPOSER_REMOTE_CONNECTION}"]`).click();
    await fillSSHPasswordSettings(config);
    await holdConnection();
    await clickLastEnabledSSHDialogButton(marker);
    await background();
    await back();
    await selectV4TaskById(taskId);
    expect(await waitHeld()).toBeUndefined();
    await releaseConnection();
    await settings();
    await continueReady();
    await $('[data-testid="remote-connection-minimized"]').waitForExist({ reverse: true });
    expect(await picker.isExisting()).toBe(false);
    expect(await $("[data-settings-content-frame]").isDisplayed()).toBe(true);
    await back();
    await localRow.moveTo();
    await localRow.$(`[data-testid="${TID_VIRTUAL_PROJECT_CREATE_TASK}"]`).click();
    await leaveProjectRow();
    await setV4ComposerText(text);
    await $(`[data-testid="${TID_COMPOSER_WORKSPACE_TRIGGER}"]`).click();
    await $(`[data-testid="${TID_COMPOSER_REMOTE_CONNECTION}"]`).click();
    await fillSSHPasswordSettings(config);
    await holdConnection();
    await clickLastEnabledSSHDialogButton(marker);
    await background();
    await back();
    expect(await waitHeld()).toBeUndefined();
    await releaseConnection();
    await assertUninterrupted(text);
    const continueNotice = $(
      '(//div[@id="pixcode-toast-host"]//button[normalize-space(.)="继续"])[last()]',
    );
    await continueNotice.waitForDisplayed({ timeout: 90_000 });
    await holdSourceReads();
    await continueNotice.click();
    await browser.waitUntil(() =>
      browser.execute(() => Boolean(window.__backgroundSourceReads?.requests.length)),
    );
    expect(await $('[data-testid="v4-composer-send"]').isEnabled()).toBe(false);
    await $('[data-testid="ssh-dialog"]').waitForDisplayed();
    // The foreground focus belongs to the connection pop-up window, and pressing Enter directly will legally trigger "Collapse"; an event is directed to the original input box to verify the submission of access control.
    await browser.execute(() => {
      document.querySelector('[data-testid="v4-composer-input"]')?.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          code: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      );
      document
        .querySelector<HTMLButtonElement>('[data-testid="v4-composer-send"]')
        ?.form?.requestSubmit();
    });
    expect(await $('[data-testid="ssh-dialog"]').isDisplayed()).toBe(true);
    expect(
      (
        await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree", [
          { hostId: "local" },
        ])
      ).tasks,
    ).toEqual(beforeLocal.tasks);
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "background-resume-validation-pending.png"),
    );
    await releaseSourceReads();
    await picker.waitForDisplayed();
    await picker.$("input").setValue(remotePath);
    await picker.$('button[type="submit"]').click();
    const confirmFolder = picker.$('[data-testid="directory-browser-confirm"]');
    await confirmFolder.waitForEnabled();
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "background-explicit-folder.png"),
    );
    await confirmFolder.click();
    const identity = buildServerRemoteWorkspaceIdentity({
      serverId: sourceId,
      workspacePath: remotePath,
    });
    await waitForRemoteTab({
      caseMarker: marker,
      expectedPath: remotePath,
      expectedIdentity: identity,
    });
    await picker.waitForExist({ reverse: true });
    expect(await $(`[data-testid="${TID_COMPOSER_WORKSPACE_TRIGGER}"]`).getText()).toContain(
      existing.name,
    );
    await selectUpstreamProviderModelById(SSH_LIFECYCLE_MODEL_ID, {
      providerId: provider.id,
      providerName: provider.name,
    });
    await selectUpstreamThoughtLevelValue("disabled");
    await sendV4PromptAndWaitAccepted(
      marker + " remote first message",
      marker,
      "the first send after continuing in the background must be submitted to the remote project",
    );
    await waitForV4AssistantMessageContaining("SSH_P0_TASK_LIFECYCLE_REPLY");
    const afterRemote = await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree", [
      { hostId },
    ]);
    const sent = afterRemote.tasks.find((task) => task.projectId === existing.id)!;
    expect(sent).toMatchObject({
      hostId,
      projectId: existing.id,
      workspacePath: remotePath,
      workspaceIdentity: identity,
    });
    expect(afterRemote.projects.map((project) => project.id).sort()).toEqual(
      beforeRemote.projects.map((project) => project.id).sort(),
    );
    expect(
      (await directory()).entries.filter(
        (entry) => entry.projectId === existing.id && entry.hostId === hostId,
      ),
    ).toHaveLength(1);
    expect(
      (
        await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree", [
          { hostId: "local" },
        ])
      ).tasks,
    ).toEqual(beforeLocal.tasks);
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "background-remote-first-submission.json"),
      JSON.stringify({ project: existing, task: sent }, null, 2),
    );
    await localRow.moveTo();
    await localRow.$(`[data-testid="${TID_VIRTUAL_PROJECT_CREATE_TASK}"]`).click();
    await leaveProjectRow();
    await assertUninterrupted(text, true);

    await settings();
    // Background errors remain in the settings without pop-up windows; views are not resent, and cancellation does not restore the old project/chat interface.
    await newConnection();
    // Fill in the target first and then the password: modify the username to clear credentials according to product rules; different usernames prevent reuse of online authentication.
    await fillSSHPasswordSettings({
      ...config,
      username: `${config.username}-missing`,
      password: `${config.password}-wrong`,
    });
    await holdConnection();
    await clickLastEnabledSSHDialogButton(marker);
    await background();
    await back();
    expect(await waitHeld()).toBeTruthy();
    await releaseConnection();
    await assertUninterrupted(text, true);
    await settings();
    const failed = $('[data-testid="remote-connection-minimized"]');
    await browser.waitUntil(async () => (await failed.getText()).includes("失败"));
    for (const locale of ["zh-CN", "en-US"])
      for (const theme of ["light", "dark"]) {
        await browser.execute(
          (language, color) => {
            const actions = (
              window as Window & {
                __testActions?: { setLocale(value: string): void; setTheme(value: string): void };
              }
            ).__testActions;
            actions?.setLocale(language);
            actions?.setTheme(color);
          },
          locale,
          theme,
        );
        await browser.electron.execute((electron) =>
          electron.BrowserWindow.getAllWindows()
            .find((window) => window.isVisible())
            ?.setSize(480, 900),
        );
        await settle();
        await browser.saveScreenshot(
          join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, `background-${locale}-${theme}.png`),
        );
        expect(await failed.isDisplayed()).toBe(true);
      }
    await failed.click();
    expect(
      await browser.electron.execute(() => globalThis.__backgroundConnectionProbe?.calls),
    ).toBe(1);
    await browser.keys("Escape");
    expect(await $('[data-testid="remote-connection-minimized"]').isExisting()).toBe(false);
    await back();
    // Docker uses an independent remote environment; serial acceptance of the same Host as the previous source.
    const container = process.env.PIXCODE_E2E_SSH_CONTAINER;
    if (!container) throw new Error("Dedicated Docker container is required");
    await browser.electron.execute((electron) =>
      electron.BrowserWindow.getAllWindows()
        .find((window) => window.isVisible())
        ?.setSize(1440, 900),
    );
    await browser.execute(() =>
      (
        window as Window & { __testActions?: { setLocale(value: string): void } }
      ).__testActions?.setLocale("zh-CN"),
    );
    await setV4ComposerText("Docker background draft");
    await settings();
    await newConnection();
    await clickTestIdByDom(TID_REMOTE_KIND_DOCKER);
    await $('[data-testid="ssh-dialog"]')
      .$('.//button[normalize-space(.)="选择运行中的容器"]')
      .click();
    await $('[data-testid="docker-container-select"]').click();
    // The reason why the use case is unstable: The container list comes from the local docker ps. When multiple runners are running concurrently, it takes more than the default 5 seconds to return.
    // Clicking directly will report that the entry cannot be found (the entry in the last frame of the video has already appeared). Explicitly wait for the list to load.
    const containerItem = $(
      `//*[@cmdk-item and .//*[normalize-space(.)=${JSON.stringify(container)}]]`,
    );
    await containerItem.waitForDisplayed({ timeout: 30_000 });
    await containerItem.click();
    await holdConnection();
    await clickLastEnabledSSHDialogButton(marker);
    await background();
    await back();
    let dockerCode = await waitHeld();
    await releaseConnection();
    await assertUninterrupted("Docker background draft");
    await settings();
    if (dockerCode === "source-server-install-required") {
      await $('[data-testid="remote-connection-minimized"]').click();
      await holdConnection();
      await $('[data-testid="ssh-dialog"]').$('.//button[normalize-space(.)="安装并继续"]').click();
      await background();
      await back();
      dockerCode = await waitHeld();
      await releaseConnection();
      await assertUninterrupted("Docker background draft");
      await settings();
    }
    expect(dockerCode).toBeUndefined();
    await continueReady();
    await $('[data-testid="remote-connection-minimized"]').waitForExist({ reverse: true });
    expect(
      (await snapshot()).profiles.some(
        (profile) => profile.transport === "docker" && profile.sourceServerId,
      ),
    ).toBe(true);
    expect((await directory()).entries).toHaveLength(1);
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "background-docker-complete.png"),
    );
  });
});
