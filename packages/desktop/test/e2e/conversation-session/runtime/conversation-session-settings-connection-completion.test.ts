import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity, ServiceChannels } from "@pixcode/shared";
import {
  TID_DOCKER_CONTAINER_INPUT,
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_REMOTE_KIND_DOCKER,
  TID_REMOTE_KIND_SSH,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_SECTION_NAV,
  TID_SSH_DIALOG,
  TID_SSH_HOST_INPUT,
  TID_SSH_PASSWORD_INPUT,
  TID_SSH_CONFIG_ALIAS_CHIP,
  TID_SSH_CONFIG_IMPORT,
  TID_REMOTE_NEW_CONNECTION_PREVIEW,
  TID_SSH_PORT_INPUT,
  TID_SSH_USERNAME_INPUT,
  TID_DOCKER_CONTAINER_SELECT,
  TID_SSH_SUCCESS,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  installHandoffRpcProbe,
  callHandoffHost,
  restoreHandoffProbes,
} from "#e2e/helpers/remote-project-handoff-probe";
import type { RemoteProjectDirectory } from "@pixcode/services";
import { clearAppData, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import {
  requestRemoteProjectConnection,
  selectRemoteDeviceMenuItem,
} from "#e2e/helpers/remote-project-actions";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import {
  clickLastEnabledSSHDialogButton,
  fillSSHPasswordSettings,
  readSSHRuntimeConfig,
  createFirstConnectionStallingSSHProxy,
  connectSSHWorkspace,
  waitForRemoteTab,
  waitForSSHError,
  waitForSSHDirectoryStep,
} from "#e2e/helpers/ssh-remote-p0";

const marker = "E2E_SETTINGS_CONNECTION_COMPLETION";

async function dialogTop() {
  return browser.execute(
    () =>
      document
        .querySelector('[data-testid="ssh-dialog"]')
        ?.closest('[role="dialog"]')
        ?.getBoundingClientRect().top ?? null,
  );
}

/** Simulate pasting with a real ClipboardEvent, overriding the host box's onPaste split (RDUX-27). */
async function pasteIntoHost(text: string) {
  return browser.execute(
    (hostTestId, value) => {
      const host = document.querySelector<HTMLInputElement>(`[data-testid="${hostTestId}"]`)!;
      host.focus();
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", value);
      const event = new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true });
      host.dispatchEvent(event);
      return event.defaultPrevented;
    },
    TID_SSH_HOST_INPUT,
    text,
  );
}

async function measureAddingForm() {
  return browser.execute(() => {
    const submit = document
      .querySelector('[data-testid="ssh-dialog"] button[type="submit"]')
      ?.getBoundingClientRect();
    const dialogElement = document
      .querySelector('[data-testid="ssh-dialog"]')
      ?.closest('[role="dialog"]');
    const dialog = dialogElement?.getBoundingClientRect();
    const scroll = document.querySelector('[data-testid="remote-connection-settings-scroll"]');
    return {
      viewport: { width: innerWidth, height: innerHeight },
      dialog: dialog?.toJSON(),
      transition: dialogElement
        ? {
            property: getComputedStyle(dialogElement).transitionProperty,
            duration: getComputedStyle(dialogElement).transitionDuration,
            animations: dialogElement.getAnimations({ subtree: true }).map((animation) => ({
              playState: animation.playState,
              duration: animation.effect?.getComputedTiming().duration,
              iterations: animation.effect?.getComputedTiming().iterations,
            })),
          }
        : null,
      submit: submit?.toJSON(),
      scroll: scroll
        ? {
            bounds: scroll.getBoundingClientRect().toJSON(),
            contentHeight: scroll.scrollHeight,
            clientHeight: scroll.clientHeight,
          }
        : null,
      visible: Boolean(
        submit && submit.width > 0 && submit.right <= innerWidth && submit.bottom <= innerHeight,
      ),
    };
  });
}

async function captureAddingForms(kind: string) {
  const artifacts = resolve(process.env.PIXCODE_E2E_ARTIFACT_DIR!);
  await mkdir(artifacts, { recursive: true });
  for (const locale of ["zh-CN", "en-US"]) {
    for (const theme of ["light", "dark"]) {
      await browser.execute(
        (language, color) => {
          const actions = (
            window as Window & {
              __testActions?: {
                setLocale(locale: string): void;
                setTheme(theme: string): void;
              };
            }
          ).__testActions;
          actions?.setLocale(language);
          actions?.setTheme(color);
        },
        locale,
        theme,
      );
      for (const width of [1440, 480]) {
        await browser.electron.execute((electron, size) => {
          electron.BrowserWindow.getAllWindows()
            .find((window) => window.isVisible())
            ?.setSize(size, 900);
        }, width);
        const beforeLayout = await measureAddingForm();
        // Wait for the resize layout frame without timeout guessing that the DOM has been updated.
        await browser.executeAsync((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        );
        // The size transition may be longer than two frames, waiting for the browser animation completion event, and the intermediate width cannot be regarded as a stable layout.
        await browser.executeAsync((done) => {
          const dialog = document
            .querySelector('[data-testid="ssh-dialog"]')
            ?.closest('[role="dialog"]');
          const animations = (dialog?.getAnimations({ subtree: true }) ?? []).filter(
            (animation) =>
              animation.playState === "running" &&
              animation.effect?.getComputedTiming().iterations !== Infinity,
          );
          void Promise.all(
            animations.map((animation) => animation.finished.catch(() => undefined)),
          ).then(() => requestAnimationFrame(() => done()));
        });
        const afterLayout = await measureAddingForm();
        await browser.saveScreenshot(
          resolve(artifacts, `adding-${kind}-${locale}-${theme}-${width}.png`),
        );
        await writeFile(
          resolve(artifacts, `adding-${kind}-${locale}-${theme}-${width}.json`),
          JSON.stringify({ beforeLayout, afterLayout }),
        );
        expect(afterLayout.visible).toBe(true);
      }
    }
  }
  await browser.electron.execute((electron) => {
    electron.BrowserWindow.getAllWindows()
      .find((window) => window.isVisible())
      ?.setSize(1440, 900);
  });
  await browser.execute(() =>
    (
      window as Window & { __testActions?: { setLocale(locale: string): void } }
    ).__testActions?.setLocale("zh-CN"),
  );
}
const settingsContent = "[data-settings-content-frame]";

/** RDUX-13: Disconnect the device row in the "More" menu; take the only device row when not specified. */
async function disconnectDevice(sourceId?: string) {
  const id =
    sourceId ?? (await $("[data-source-server-card]").getAttribute("data-source-server-card"));
  if (!id) throw new Error(`${marker}: missing device row`);
  // The Chinese selector and button labels below match the zh-CN locale resource.
  await selectRemoteDeviceMenuItem(id, ["断开", "Disconnect"], marker);
}

async function clickButton(label: string, scope = settingsContent) {
  const button = $(scope).$(`.//button[normalize-space(.)=${JSON.stringify(label)}]`);
  await button.waitForClickable({ timeout: 20_000 });
  await button.click();
}

async function counts() {
  const localProjects = await callHandoffHost<unknown[]>(ServiceChannels.Project, "readProjects");
  const directory = await callHandoffHost<RemoteProjectDirectory>(
    ServiceChannels.RemoteProjects,
    "readDirectory",
  );
  const workspaceScopes = await browser.execute(() => {
    const store = (
      window as Window & {
        __pixcodeTabStoreE2E?: {
          getState(): {
            tabs: Array<{ type: string; workspacePath?: string; workspaceIdentity?: string }>;
          };
        };
      }
    ).__pixcodeTabStoreE2E;
    if (!store) throw new Error("E2E tab store unavailable");
    return store
      .getState()
      .tabs.filter((tab) => tab.type === "workspace" && tab.workspacePath)
      .map((tab) => ({
        workspacePath: tab.workspacePath!,
        workspaceIdentity: tab.workspaceIdentity,
      }));
  });
  const tasks = await callHandoffHost<{ total: number }>(
    ServiceChannels.WindowController,
    "listTaskList",
    [{ kind: "timeline", workspaceScopes, sortBy: "updated" }],
  );
  return { projects: localProjects.length + directory.entries.length, tasks: tasks.total };
}

async function openSettings() {
  await ensureSettingsSidebar();
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "remoteDevices"));
}

async function ensureSettingsSidebar() {
  if (!(await $(`[data-testid="${TID_TASK_SETTINGS_BUTTON}"]`).isDisplayed())) {
    // Narrow screen screenshots will collapse the sidebar of the workspace, restore the window width and not automatically expand; restore the entrance through real buttons.
    await $('button[aria-label="Toggle sidebar"], button[aria-label="切换侧边栏"]').click();
  }
  await $(`[data-testid="${TID_TASK_SETTINGS_BUTTON}"]`).waitForDisplayed();
}

async function expectDeviceCompletion(before: Awaited<ReturnType<typeof counts>>, devices = 1) {
  expect(await waitForSSHDirectoryStep(marker)).toBe("closed");
  await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).waitForDisplayed();
  await $("[data-source-server-card] [data-remote-connection-status=online]").waitForExist({
    timeout: 30_000,
  });
  expect(await $$('[data-testid="virtual-project-name"]').length).toBe(0);
  expect(await $$(`[data-testid="${TID_SSH_SUCCESS}"]`).length).toBe(0);
  expect(await $$("[data-source-server-card]").length).toBe(devices);
  // RDUX-13: Navigate to the device row after completion: focus is on the device name button and the row is expanded and highlighted.
  expect(
    await browser.execute(() => {
      const toggle = document.activeElement;
      return (
        toggle?.matches("[data-source-server-card] [data-source-server-toggle]") === true &&
        toggle.getAttribute("aria-expanded") === "true" &&
        toggle.closest("[data-source-server-card]")?.hasAttribute("data-highlighted") === true
      );
    }),
  ).toBe(true);
  // Unload the project tree on the settings page; return to the sidebar and check the number of persistent projects and tasks through the real Host service.
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
  await ensureSettingsSidebar();
  const after = await counts();
  expect(after).toEqual(before);
  await openSettings();
  return after;
}

let settingsE2EPrepared = false;
/** Only prepare the App once for the same spec; you can also complete the preparation by yourself when filtering and running a certain scenario separately. */
async function prepareSettingsE2E() {
  if (settingsE2EPrepared) return;
  await prepareV4ConversationE2E({ skipProvider: true });
  await browser.execute(() => {
    (
      window as Window & { __testActions?: { setLocale(locale: string): void } }
    ).__testActions?.setLocale("zh-CN");
  });
  await installHandoffRpcProbe();
  settingsE2EPrepared = true;
}

/** The edit connection pop-up window is positioned with the "Save Changes" button to avoid confusion with the missile window. */
const editConnectionDialog = '//div[@role="dialog"][.//button[normalize-space(.)="保存更改"]]';

async function replaceInputValue(selector: string, value: string) {
  const input = $(selector);
  await input.click();
  await browser.keys([process.platform === "darwin" ? "Meta" : "Control", "a"]);
  await browser.keys("Backspace");
  if (value) await input.addValue(value);
}

describe(`${marker}: connection setup completes independently inside Settings`, () => {
  after(async () => {
    await restoreHandoffProbes();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("RDUX15-10/18/21 SSH addition, normal reconnection and online reuse, Docker addition to maintain settings and number of projects", async function () {
    this.timeout(15 * 60_000);
    const config = readSSHRuntimeConfig(marker);
    const container = process.env.PIXCODE_E2E_SSH_CONTAINER;
    if (!container) throw new Error(`${marker}: PIXCODE_E2E_SSH_CONTAINER required`);
    const home = process.env.PIXCODE_E2E_HOME_DIR;
    if (!home) throw new Error("isolated E2E home required");
    await mkdir(resolve(home, ".ssh"), { recursive: true });
    await writeFile(
      resolve(home, ".ssh", "config"),
      [
        "Host e2e-device-addition",
        `  HostName ${config.host}`,
        `  Port ${config.port}`,
        `  User ${config.username}`,
        "",
      ].join("\n"),
    );
    await prepareSettingsE2E();
    const before = await counts();
    await openSettings();
    await clickButton("新建连接");
    // Setup New is the default SSH form directly; the consolidated list of saved devices must not appear first.
    await $(
      `[data-testid="${TID_SSH_DIALOG}"] [data-testid="${TID_SSH_HOST_INPUT}"]`,
    ).waitForDisplayed();
    // RDUX-27: There are no step bars and explanatory sentences in the setting entry. The focus is on the host and the target placeholder is displayed in the header.
    expect(await browser.execute(() => document.activeElement?.getAttribute("data-testid"))).toBe(
      TID_SSH_HOST_INPUT,
    );
    expect(await $(`[data-testid="${TID_SSH_DIALOG}"] nav`).isExisting()).toBe(false);
    expect(await $(`[data-testid="${TID_REMOTE_NEW_CONNECTION_PREVIEW}"]`).getText()).toBe(
      "user@host:22",
    );
    // Empty form submission: The error is below the field, the focus returns to the host, and no connection is initiated.
    await $('[data-testid="ssh-dialog"] button[type="submit"]').click();
    await browser.waitUntil(
      async () =>
        (await $(`[data-testid="${TID_SSH_HOST_INPUT}"]`).getAttribute("aria-invalid")) === "true",
      { timeout: 5_000, timeoutMsg: `${marker}: host was not marked as invalid` },
    );
    const hostErrorId = await $(`[data-testid="${TID_SSH_HOST_INPUT}"]`).getAttribute(
      "aria-describedby",
    );
    expect(await $(`[id="${hostErrorId}"]`).getText()).toBe("请输入主机");
    expect(await browser.execute(() => document.activeElement?.getAttribute("data-testid"))).toBe(
      TID_SSH_HOST_INPUT,
    );
    expect(await $$("[data-source-server-card]").length).toBe(0);
    expect(await $(`[data-testid="${TID_REMOTE_KIND_SSH}"]`).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(await $(`[data-testid="${TID_REMOTE_KIND_DOCKER}"]`).isDisplayed()).toBe(true);
    // Category switching uses real Tab/Enter; focus is visible and selection does not trigger a connection.
    for (const kindId of [TID_REMOTE_KIND_DOCKER, TID_REMOTE_KIND_SSH]) {
      for (let step = 0; step < 30; step += 1) {
        if (
          await browser.execute(
            (id) => document.activeElement?.getAttribute("data-testid") === id,
            kindId,
          )
        )
          break;
        await browser.keys("Tab");
      }
      expect(
        await browser.execute(
          (id) => document.activeElement?.getAttribute("data-testid") === id,
          kindId,
        ),
      ).toBe(true);
      // The global style has disabled focus outline (2bb283f474), here it is changed to confirm that the keyboard is in the visible focus state.
      // The segmented control uses a background to indicate focus in this state.
      expect(await browser.execute(() => document.activeElement!.matches(":focus-visible"))).toBe(
        true,
      );
      await browser.keys("Enter");
      expect(await $(`[data-testid="${kindId}"]`).getAttribute("aria-pressed")).toBe("true");
      expect(await $$("[data-source-server-card]").length).toBe(0);
    }
    expect(await $('[data-testid="remote-kind-wsl"]').isExisting()).toBe(
      process.platform === "win32",
    );
    await $(`[data-testid="${TID_SSH_CONFIG_IMPORT}"]`).waitForEnabled({ timeout: 30_000 });
    await $(`[data-testid="${TID_SSH_CONFIG_IMPORT}"]`).click();
    const alias = $("//*[@cmdk-item and .//*[normalize-space(.)='e2e-device-addition']]");
    // Candidates are still found through the real local SSH config; no dialing is done when selected.
    await alias.waitForDisplayed();
    await alias.click();
    expect(await $(`[data-testid="${TID_SSH_HOST_INPUT}"]`).getValue()).toBe(config.host);
    expect(await $(`[data-testid="${TID_SSH_CONFIG_ALIAS_CHIP}"]`).getText()).toContain(
      "已关联 Host e2e-device-addition",
    );
    expect(await $(`[data-testid="${TID_REMOTE_NEW_CONNECTION_PREVIEW}"]`).getText()).toBe(
      `${config.username}@${config.host}:${config.port}`,
    );
    // config Host does not provide a private key. After importing, the focus moves to the first empty required field: password.
    expect(await browser.execute(() => document.activeElement?.getAttribute("data-testid"))).toBe(
      TID_SSH_PASSWORD_INPUT,
    );
    expect(await $$("[data-source-server-card]").length).toBe(0);
    // Switching the authentication method will change the height of the form, but the upper edge of the pop-up window will remain unchanged.
    const topBeforeAuthSwitch = await dialogTop();
    await $('[data-testid="ssh-auth-private-key"]').click();
    expect(await dialogTop()).toBe(topBeforeAuthSwitch);
    await $('[data-testid="ssh-auth-password"]').click();
    expect(await dialogTop()).toBe(topBeforeAuthSwitch);
    await captureAddingForms("ssh");
    await $(`[data-testid="${TID_SSH_PASSWORD_INPUT}"]`).setValue(`${config.password}-wrong`);
    await clickLastEnabledSSHDialogButton(marker);
    await waitForSSHError(marker, 90_000);
    expect(await $$("[data-source-server-card]").length).toBe(0);
    // Authentication failure cannot claim that the credentials have been saved; correct the same form and try again along the original connection flow.
    expect(await $('[data-testid="ssh-error"]').getText()).not.toContain("凭据已保存");
    await clickButton("返回配置", '[data-testid="ssh-dialog"]');
    await $(`[data-testid="${TID_SSH_PASSWORD_INPUT}"]`).setValue(config.password);
    expect(await $('[data-testid="ssh-dialog"] button[type="submit"]').getText()).toBe(
      "添加并连接",
    );
    await clickLastEnabledSSHDialogButton(marker);
    const afterSSH = await expectDeviceCompletion(before);

    // Ordinary disconnection/reconnection must reuse the saved Profile and cannot automatically open the directory or project editor.
    await disconnectDevice();
    await $("[data-source-server-card] [data-remote-connection-status=offline]").waitForExist();
    await clickButton("连接");
    const afterReconnect = await expectDeviceCompletion(before);

    // Alias ​​and manual filling can form different profiles; the second line uses real credentials to identify the same Source and does not add new devices.
    await clickButton("新建连接");
    await clickTestIdByDom(TID_REMOTE_KIND_SSH);
    // Paste user@host:port out three fields at a time (RDUX-27); unmatched text is pasted as-is.
    expect(await pasteIntoHost(`${config.username}@${config.host}:${config.port}`)).toBe(true);
    expect(await $(`[data-testid="${TID_SSH_HOST_INPUT}"]`).getValue()).toBe(config.host);
    expect(await $(`[data-testid="${TID_SSH_USERNAME_INPUT}"]`).getValue()).toBe(config.username);
    expect(await $(`[data-testid="${TID_SSH_PORT_INPUT}"]`).getValue()).toBe(String(config.port));
    expect(await $(`[data-testid="${TID_SSH_DIALOG}"]`).getText()).toContain(
      `已识别 ${config.username}@${config.host}:${config.port}`,
    );
    expect(await browser.execute(() => document.activeElement?.getAttribute("data-testid"))).toBe(
      TID_SSH_PASSWORD_INPUT,
    );
    expect(await pasteIntoHost(config.host)).toBe(false);
    await fillSSHPasswordSettings(config);
    await clickLastEnabledSSHDialogButton(marker);
    await expectDeviceCompletion(before);
    // The same hand-filled line that has been identified is reused again, no new password is used for authentication, and no new devices or projects can be added.
    await clickButton("新建连接");
    await fillSSHPasswordSettings({ ...config, password: "unused-reuse-password" });
    await clickLastEnabledSSHDialogButton(marker);
    const afterReuse = await expectDeviceCompletion(before);

    // Docker enters root by default and is an independent data environment from SSH's dev; both devices are left in settings management.
    await clickButton("新建连接");
    await clickTestIdByDom(TID_REMOTE_KIND_DOCKER);
    await clickButton("选择运行中的容器", '[data-testid="ssh-dialog"]');
    // Docker type switching uses type coloring; the description section has been removed and the restriction prompt is placed below the selector.
    expect(await $(`[data-testid="${TID_REMOTE_KIND_DOCKER}"]`).getAttribute("class")).toContain(
      "bg-remote-docker-surface",
    );
    expect(await $(`[data-testid="${TID_SSH_DIALOG}"]`).getText()).not.toContain(
      "连接本机 Docker 容器。",
    );
    await $(`[data-testid="${TID_DOCKER_CONTAINER_SELECT}"]`).click();
    const dockerOption = $(
      `//*[@cmdk-item and .//*[normalize-space(.)=${JSON.stringify(container)}]]`,
    );
    await dockerOption.waitForDisplayed();
    await dockerOption.click();
    expect(await $$("[data-source-server-card]").length).toBe(1);
    await captureAddingForms("docker");
    await clickLastEnabledSSHDialogButton(marker);
    const afterDocker = await expectDeviceCompletion(before, 2);
    await clickButton("新建连接");
    await clickTestIdByDom(TID_REMOTE_KIND_DOCKER);
    await $(`[data-testid="${TID_DOCKER_CONTAINER_INPUT}"]`).setValue(container);
    await clickLastEnabledSSHDialogButton(marker);
    await expectDeviceCompletion(before, 2);

    const stalled = await createFirstConnectionStallingSSHProxy(config, marker);
    try {
      await clickButton("新建连接");
      await clickTestIdByDom(TID_REMOTE_KIND_SSH);
      await fillSSHPasswordSettings({ ...config, host: "127.0.0.1", port: stalled.port });
      await clickLastEnabledSSHDialogButton(marker);
      await stalled.firstConnectionAccepted;
      await browser.keys("Escape");
      await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM);
      await stalled.waitForFirstConnectionClosed();
      await $(`[data-testid="${TID_SSH_DIALOG}"]`).waitForExist({ reverse: true });
      await $("[data-source-server-card] [data-remote-connection-status=online]").waitForExist();
      expect(await $$("[data-source-server-card]").length).toBe(2);
      await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
      expect(await counts()).toEqual(before);
      await openSettings();
    } finally {
      await stalled.close();
    }

    await $("[data-source-server-card]").moveTo();
    await browser.waitUntil(
      async () => !(await $("body").getText()).includes("已直接使用现有连接"),
      { timeout: 15_000, timeoutMsg: "The reuse hint did not dismiss" },
    );
    const artifacts = resolve(process.env.PIXCODE_E2E_ARTIFACT_DIR!);
    await mkdir(artifacts, { recursive: true });
    for (const locale of ["zh-CN", "en-US"]) {
      for (const theme of ["light", "dark"]) {
        await browser.execute(
          (language, color) => {
            const actions = (
              window as Window & {
                __testActions?: { setLocale(locale: string): void; setTheme(theme: string): void };
              }
            ).__testActions;
            actions?.setLocale(language);
            actions?.setTheme(color);
          },
          locale,
          theme,
        );
        for (const width of [1440, 480]) {
          await browser.electron.execute((electron, size) => {
            electron.BrowserWindow.getAllWindows()
              .find((window) => window.isVisible())
              ?.setSize(size, 900);
          }, width);
          await browser.saveScreenshot(
            resolve(artifacts, `settings-${locale}-${theme}-${width}.png`),
          );
        }
      }
    }
    await writeFile(
      resolve(artifacts, "settings-completion-facts.json"),
      JSON.stringify(
        {
          before,
          afterSSH,
          afterReconnect,
          afterDocker,
          afterReuse,
          transports: ["ssh", "docker"],
          dialogClosed: !(await $(`[data-testid="${TID_SSH_DIALOG}"]`).isExisting()),
        },
        null,
        2,
      ),
    );
  });

  it("RDUX15-22 sidebar clearly connects to the original project and retains the original identity and number of projects after reconnection", async function () {
    this.timeout(10 * 60_000);
    const config = readSSHRuntimeConfig(marker);
    await browser.electron.execute((electron) =>
      electron.BrowserWindow.getAllWindows()
        .find((window) => window.isVisible())
        ?.setSize(1440, 900),
    );
    await browser.execute(() =>
      (
        window as Window & { __testActions?: { setLocale(locale: string): void } }
      ).__testActions?.setLocale("zh-CN"),
    );
    // When the previous scenario fails, the form is first released through the actual closing operation to avoid cascading pre-failures from covering up the results of this scenario.
    if (await $(`[data-testid="${TID_SSH_DIALOG}"]`).isExisting()) {
      await clickButton("关闭", '[data-testid="ssh-dialog"]');
      if (await $(`[data-testid="${TID_CONFIRM_DIALOG_CONFIRM}"]`).isExisting()) {
        await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM);
      }
      await $(`[data-testid="${TID_SSH_DIALOG}"]`).waitForExist({ reverse: true });
    }
    if (await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).isExisting()) {
      await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
    }
    await ensureSettingsSidebar();
    const original = await connectSSHWorkspace({
      config,
      workspacePath: config.workspacePaths[0],
      caseMarker: marker,
    });
    const before = await counts();
    await openSettings();
    // Devices are sorted by recent use, there may be multiple devices; disconnected by Source to which the original project belongs.
    const originalSourceId = parseRemoteWorkspaceIdentity(
      original.workspaceIdentity!,
    )?.sourceServerId;
    if (!originalSourceId)
      throw new Error(`${marker}: missing the original project device identity`);
    await disconnectDevice(originalSourceId);
    await $(
      `[data-source-server-card="${originalSourceId}"] [data-remote-connection-status=offline]`,
    ).waitForExist();
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
    await requestRemoteProjectConnection(original.workspaceIdentity!, marker);
    await waitForSSHDirectoryStep(marker);
    const restored = await waitForRemoteTab({
      caseMarker: marker,
      expectedIdentity: original.workspaceIdentity!,
      expectedPath: config.workspacePaths[0],
    });
    expect(restored.workspaceIdentity).toBe(original.workspaceIdentity);
    expect(await $$("[data-testid=virtual-project-name]").length).toBe(0);
    expect(await counts()).toEqual(before);
  });
  it("RDUX27-1 Modify the host entry: when the verification fails, the focus falls on the field that actually made the error", async function () {
    this.timeout(10 * 60_000);
    const config = readSSHRuntimeConfig(marker);
    await prepareSettingsE2E();
    if (await $(`[data-testid="${TID_SSH_DIALOG}"]`).isExisting()) {
      await clickButton("关闭", '[data-testid="ssh-dialog"]');
      if (await $(`[data-testid="${TID_CONFIRM_DIALOG_CONFIRM}"]`).isExisting()) {
        await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM);
      }
      await $(`[data-testid="${TID_SSH_DIALOG}"]`).waitForExist({ reverse: true });
    }
    if (!(await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).isExisting())) await openSettings();
    // Fill in the real SSH line by hand; reuse it if the same line already exists, which does not affect this scenario.
    await clickButton("新建连接");
    await fillSSHPasswordSettings(config);
    await clickLastEnabledSSHDialogButton(marker);
    // When connecting to a new container for the first time, installation confirmation will be processed by the shared helper and completed in the settings (the pop-up window will be closed).
    expect(await waitForSSHDirectoryStep(marker)).toBe("closed");
    const card = $(
      `//*[@data-source-server-card][.//*[@data-remote-connection-status]][contains(normalize-space(.), ${JSON.stringify(config.host)})]`,
    );
    await card.waitForExist({ timeout: 30_000 });
    const cardSourceId = await card.getAttribute("data-source-server-card");
    if (!cardSourceId) throw new Error(`${marker}: missing device row`);
    await disconnectDevice(cardSourceId);
    await card.$('[data-remote-connection-status="offline"]').waitForExist({ timeout: 30_000 });

    // The host is changed to an unresolvable .invalid domain name. After the connection, the real ENOTFOUND will give the "modify host" operation.
    const missingHost = "pixcode-e2e-missing.invalid";
    await selectRemoteDeviceMenuItem(cardSourceId, ["编辑", "Edit"], marker);
    await $(editConnectionDialog).waitForDisplayed();
    await replaceInputValue(
      `${editConnectionDialog}//*[@data-testid="${TID_SSH_HOST_INPUT}"]`,
      missingHost,
    );
    await $(editConnectionDialog).$('.//button[normalize-space(.)="保存更改"]').click();
    await $(editConnectionDialog).waitForExist({ reverse: true });
    const missingCard = $(
      `//*[@data-source-server-card][contains(normalize-space(.), ${JSON.stringify(missingHost)})]`,
    );
    await missingCard.waitForExist({ timeout: 30_000 });
    await missingCard.$('.//button[normalize-space(.)="连接"]').click();
    const editHost = missingCard.$('.//button[normalize-space(.)="修改主机"]');
    // Setting up the internal connection will open the wizard and display the failure; after closing the wizard, return to the card and use the card's "Modify Host" to enter the editing pop-up window.
    await $(`[data-testid="${TID_SSH_DIALOG}"]`).waitForExist({ timeout: 30_000 });
    await $(`[data-testid="${TID_SSH_DIALOG}"]`)
      .$('.//*[contains(normalize-space(.), "找不到主机")]')
      .waitForExist({ timeout: 120_000 });
    await clickButton("关闭", '[data-testid="ssh-dialog"]');
    if (await $(`[data-testid="${TID_CONFIRM_DIALOG_CONFIRM}"]`).isExisting()) {
      await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM);
    }
    await $(`[data-testid="${TID_SSH_DIALOG}"]`).waitForExist({ reverse: true });
    await editHost.waitForClickable({ timeout: 30_000 });
    await editHost.click();
    await $(editConnectionDialog).waitForDisplayed();

    // The entrance marks the host as pending modification; the username is the real verification error this time, and the focus must be given to the username.
    const username = `${editConnectionDialog}//*[@data-testid="${TID_SSH_USERNAME_INPUT}"]`;
    await replaceInputValue(username, "");
    await $(editConnectionDialog).$('.//button[normalize-space(.)="保存更改"]').click();
    await browser.waitUntil(
      async () => (await $(username).getAttribute("aria-invalid")) === "true",
      { timeout: 5_000, timeoutMsg: `${marker}: username was not marked as invalid` },
    );
    const usernameErrorId = await $(username).getAttribute("aria-describedby");
    expect(await $(`[id="${usernameErrorId}"]`).getText()).toBe("请输入用户名");
    expect(await browser.execute(() => document.activeElement?.getAttribute("data-testid"))).toBe(
      TID_SSH_USERNAME_INPUT,
    );
    await browser.saveScreenshot(
      resolve(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "edit-host-validation-focus.png"),
    );

    // Restore the real line and close the pop-up window after successful saving.
    await replaceInputValue(username, config.username);
    await replaceInputValue(
      `${editConnectionDialog}//*[@data-testid="${TID_SSH_HOST_INPUT}"]`,
      config.host,
    );
    await $(editConnectionDialog).$('.//button[normalize-space(.)="保存更改"]').click();
    await $(editConnectionDialog).waitForExist({ reverse: true });
  });
});
