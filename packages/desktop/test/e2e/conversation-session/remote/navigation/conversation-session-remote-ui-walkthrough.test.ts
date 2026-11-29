import { startProjectPointerDrag } from "#e2e/helpers/project-sidebar";
import { createStallableTcpProxy } from "#e2e/helpers/ssh-stallable-proxy";
import { requestRemoteProjectConnection } from "#e2e/helpers/remote-project-actions";
/* eslint-disable max-lines -- Walkthrough spec strings together all the states of the wizard, sidebar, and settings in the order of the real user. If they are separated, the continuity of the screenshot numbers will be lost. */
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer, connect, type Server, type Socket } from "node:net";
import { resolve } from "node:path";
import { promisify } from "node:util";
import {
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_VIRTUAL_PROJECT_ADD,
  TID_REMOTE_KIND_DOCKER,
  TID_REMOTE_KIND_SSH,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_SECTION_NAV,
  TID_SSH_AUTH_PASSWORD,
  TID_SSH_AUTH_PRIVATE_KEY,
  TID_SSH_DIALOG,
  TID_SSH_ERROR,
  TID_SSH_SUCCESS,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  hoverTestIdByWebDriver,
  DEFAULT_WORKSPACE,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { startElectronWindowRecording } from "#e2e/helpers/electron-window-recorder";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import {
  selectTaskOrganizeMode,
  openWorkspaceDraftFromSidebar,
} from "#e2e/helpers/workspace-agent-warmup";
import {
  clickLastEnabledSSHDialogButton,
  fillSSHPasswordSettings,
  prepareSSHConnectionPage,
  readSSHRuntimeConfig,
  openRemoteConnectionSelection,
  connectSSHWorkspace,
  waitForRemoteTab,
  waitForSSHDirectoryStep,
  waitForSSHError,
} from "#e2e/helpers/ssh-remote-p0";

/**
 * Remote connection UI walkthrough: not an assertion use case, but walking through the wizard, sidebar, etc. in user order on a real SSH container
 * Set all visible states of the page, output numbered screenshots (light/dark), full screen recording and an index.json directory.
 * The assertion only retains "the process has indeed reached this state" to avoid interruption of walkthroughs due to fine-tuning of copywriting.
 */
const MARKER = "E2E_REMOTE_UI_WALKTHROUGH";
const artifact = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/remote-ui-walkthrough",
);
const dialog = `[data-testid="${TID_SSH_DIALOG}"]`;
const run = promisify(execFile);

interface CaptureEntry {
  error?: string;
  files: string[];
  step: string;
  title: string;
}
const index: CaptureEntry[] = [];
let sequence = 0;
const nextStep = () => String(++sequence).padStart(2, "0");

async function settle() {
  await browser.executeAsync((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 120))),
  );
}

async function setTheme(theme: "light" | "dark") {
  await browser.execute((value) => {
    const actions = (window as Window & { __testActions?: { setTheme(value: string): void } })
      .__testActions;
    if (!actions) throw new Error("Missing theme test actions");
    actions.setTheme(value);
  }, theme);
}

/** Take a light-color and dark-color screenshot in the same state; switch back to light color after taking the screenshot, so that the main line of the screen recording remains light-color. */
async function capture(name: string, title: string) {
  const step = nextStep();
  const files: string[] = [];
  for (const theme of ["light", "dark"] as const) {
    await setTheme(theme);
    await settle();
    const file = `${step}-${name}-${theme}.png`;
    await browser.saveScreenshot(resolve(artifact, file));
    files.push(file);
  }
  await setTheme("light");
  await settle();
  index.push({ step, title, files });
}

/** Connect ongoing real-time frames: Continuously shoot at fixed intervals until conditions are met, retaining the process instead of just the results. */
async function captureFrames(
  name: string,
  title: string,
  until: () => Promise<boolean>,
  options: { intervalMs?: number; timeoutMs: number },
) {
  const step = nextStep();
  const files: string[] = [];
  const started = Date.now();
  let satisfied = false;
  while (Date.now() - started < options.timeoutMs) {
    const file = `${step}-${name}-f${String(files.length + 1).padStart(3, "0")}.png`;
    await browser.saveScreenshot(resolve(artifact, file));
    files.push(file);
    if (await until()) {
      satisfied = true;
      break;
    }
    await browser.pause(options.intervalMs ?? 600);
  }
  index.push({ step, title: `${title} (${files.length} frames)`, files });
  if (!satisfied) throw new Error(`${MARKER}: ${title} did not reach the target state`);
}

// Walkthrough interactions use zh-CN UI labels; this suite runs with the zh-CN locale.
async function openDeviceMenu() {
  await $('[data-source-server-card] button[aria-label="更多"]').click();
  await $('[role="menu"]').waitForDisplayed();
}

async function clickButton(label: string | RegExp, root = dialog) {
  const pattern = label instanceof RegExp ? label.source : null;
  await browser.waitUntil(
    () =>
      browser.execute(
        (scope, text, source) => {
          const matcher = source ? new RegExp(source, "u") : null;
          // The menu items are divs with role=menuiitem, not buttons; they are matched by clickable items.
          const button = Array.from(
            document
              .querySelector(scope)
              ?.querySelectorAll<HTMLElement>('button, [role="menuitem"]') ?? [],
          ).find((item) => {
            const disabled =
              (item as HTMLButtonElement).disabled ||
              item.getAttribute("aria-disabled") === "true" ||
              item.hasAttribute("data-disabled");
            if (!item.getClientRects().length || disabled) return false;
            const content = item.textContent?.trim() ?? "";
            const aria = item.getAttribute("aria-label") ?? "";
            // Only exact matching is performed on strings: "Connect" cannot be mistaken for "Edit Connection", and "Cancel" cannot be mistaken for "Cancel Connection".
            return matcher
              ? matcher.test(content) || matcher.test(aria)
              : content === text || aria === text;
          });
          if (!button) return false;
          button.click();
          return true;
        },
        root,
        typeof label === "string" ? label : null,
        pattern,
      ),
    { timeout: 30_000, timeoutMsg: `${MARKER}: Could not find button ${String(label)} (${root})` },
  );
}

async function hasButton(label: string, root = dialog) {
  return browser.execute(
    (scope, text) =>
      Array.from(
        document.querySelector(scope)?.querySelectorAll<HTMLElement>('button, [role="menuitem"]') ??
          [],
      ).some(
        (item) =>
          item.getClientRects().length > 0 &&
          (item.textContent?.trim() === text || item.getAttribute("aria-label") === text),
      ),
    root,
    label,
  );
}

async function openProjectAddMenu() {
  await selectTaskOrganizeMode(["项目", "Project"]);
  await hoverTestIdByWebDriver("project-section");
  await clickTestIdByDom(TID_VIRTUAL_PROJECT_ADD);
  await $('[role="dialog"]').waitForDisplayed();
}

async function openSelection() {
  await openRemoteConnectionSelection();
}

async function closeDialog() {
  if (await $(dialog).isExisting()) {
    await clickButton("关闭");
    await $(dialog).waitForExist({ reverse: true, timeout: 10_000 });
  }
}

async function openSettingsRemoteDevices() {
  if (!(await $('[data-testid="settings-page"]').isDisplayed())) {
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
  }
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "remoteDevices"));
  await $("[data-settings-content-frame]").waitForDisplayed();
}

async function backToWorkspace() {
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
  await $("[data-settings-content-frame]").waitForExist({ reverse: true, timeout: 10_000 });
}

async function rowState(identity: string) {
  return browser.execute(
    (key) =>
      document.querySelector<HTMLElement>(`[data-project-workspace-identity="${key}"]`)?.dataset
        .connectionState ?? null,
    identity,
  );
}

async function openProjectActions(identity: string) {
  const row = $(`[data-project-workspace-identity="${identity}"]`);
  await row.$('[data-testid="virtual-project-toggle"]').moveTo();
  await row.$('[data-testid="virtual-project-menu"]').click();
  await $('[role="menu"]').waitForDisplayed();
}

async function closePopover() {
  await browser.keys("Escape");
  await browser.pause(300);
}

/** After a paragraph fails, the interface is returned to the workspace, so that subsequent paragraphs can continue to take screenshots. */
async function recover() {
  await browser.keys("Escape");
  await browser.pause(300);
  if (await $(dialog).isExisting()) {
    if (await hasButton("稍后选择")) await clickButton("稍后选择").catch(() => undefined);
    await closeDialog().catch(() => undefined);
  }
  if (await $("[data-settings-content-frame]").isExisting()) {
    await backToWorkspace().catch(() => undefined);
  }
}

/** Walkthrough paragraphs are independent of each other: if a paragraph fails, only one failed entry will be recorded and a screenshot will be taken, without interrupting the entire walkthrough. */
async function segment(key: string, title: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (error) {
    const detail = String(error instanceof Error ? error.message : error).slice(0, 300);
    const step = nextStep();
    const file = `${step}-FAILED-${key}.png`;
    await browser.saveScreenshot(resolve(artifact, file)).catch(() => undefined);
    index.push({
      step,
      title: `[segment failed] ${title}: ${detail}`,
      error: detail,
      files: [file],
    });
    await recover().catch(() => undefined);
  }
}

/** Find a local port that currently has no listener and use it to create "unable to connect to host". */
async function closedPort() {
  const listener = createServer();
  await new Promise<void>((done) => listener.listen(0, "127.0.0.1", done));
  const address = listener.address();
  if (!address || typeof address === "string") throw new Error("Missing unused port");
  await new Promise<void>((done, reject) =>
    listener.close((error) => (error ? reject(error) : done())),
  );
  return address.port;
}

/** A stub that only accepts TCP and does not return SSH banner, used to stably stay in the "connection". */
async function startStallServer() {
  const sockets = new Set<Socket>();
  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => undefined);
    socket.on("close", () => sockets.delete(socket));
  });
  await new Promise<void>((yes, no) => {
    server.once("error", no);
    server.listen(0, "127.0.0.1", yes);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing stall port");
  return {
    port: address.port,
    sockets,
    async close() {
      for (const socket of sockets) socket.destroy();
      if (server.listening) await new Promise<void>((yes) => server.close(() => yes()));
    },
  };
}

/** Only the target container with the r3-server label that is exclusive to this use case is allowed to be operated, and the shared development container is never touched. */
async function ownedContainer(): Promise<string | null> {
  const name = process.env.PIXCODE_E2E_SSH_CONTAINER?.trim();
  if (!name || !/^pixcode-r3-server-[a-z0-9-]+$/u.test(name)) return null;
  try {
    const { stdout } = await run("docker", [
      "inspect",
      "--format",
      '{{index .Config.Labels "pixcode.e2e.run"}}',
      name,
    ]);
    return stdout.trim() === "r3-server" ? name : null;
  } catch {
    return null;
  }
}

async function waitForTcpPort(host: string, port: number, timeoutMs: number) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const ok = await new Promise<boolean>((done) => {
      const socket = connect({ host, port });
      socket.setTimeout(1500);
      socket.once("connect", () => {
        socket.destroy();
        done(true);
      });
      socket.once("error", () => done(false));
      socket.once("timeout", () => {
        socket.destroy();
        done(false);
      });
    });
    if (ok) return;
    await new Promise((tick) => setTimeout(tick, 1000));
  }
  throw new Error(`${MARKER}: ${host}:${port} was not reachable again within ${timeoutMs}ms`);
}

describe(`${MARKER}: remote connection UI walkthrough`, () => {
  let transportProxy: Awaited<ReturnType<typeof createStallableTcpProxy>> | undefined;
  after(async () => {
    await transportProxy?.close();
    transportProxy = undefined;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("RDUX-WALKTHROUGH intercepts all the status of the wizard, sidebar, and settings in user order and records the screen", async function () {
    this.timeout(30 * 60_000);
    await mkdir(artifact, { recursive: true });
    const direct = readSSHRuntimeConfig(MARKER);
    // Docker's dynamic publishing port will change after stop/start; the stable listening port is exclusively occupied by the agent, and the application line remains unchanged.
    const endpoint = { host: direct.host, port: direct.port };
    const backendPorts = [endpoint.port];
    transportProxy = await createStallableTcpProxy(endpoint);
    const config = { ...direct, host: "127.0.0.1", port: transportProxy.port };
    const workspacePath = config.workspacePaths[0]!;
    await prepareSSHConnectionPage(MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    // Do not refresh: waitForWorkspaceApp stayed on the local machine for 2 minutes after refreshing and was not ready, and the walkthrough does not rely on sidebar width persistence.
    await browser.execute(() => {
      (
        window as Window & { __testActions?: { setLocale(value: "zh-CN"): void } }
      ).__testActions?.setLocale("zh-CN");
    });
    await openWorkspaceDraftFromSidebar(DEFAULT_WORKSPACE);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 60_000);
    await browser.electron.execute((electron) => {
      const window = electron.BrowserWindow.getAllWindows().find((item) => !item.isDestroyed());
      window?.setMinimumSize(360, 600);
      window?.setSize(1400, 1000);
    });
    await setTheme("light");
    await settle();
    // The pointer stops at the corner to avoid hovering the entrance from affecting the screenshot.
    await browser.performActions([
      {
        type: "pointer",
        id: "park",
        parameters: { pointerType: "mouse" },
        actions: [{ type: "pointerMove", x: 2, y: 2, duration: 0 }],
      },
    ]);

    const recording = await startElectronWindowRecording({
      browser,
      frameIntervalMs: 500,
      outputPath: resolve(artifact, "remote-ui-walkthrough.webm"),
      encodeTimeoutMs: 5 * 60_000,
      stopTimeoutMs: 5 * 60_000,
    });
    const stall = await startStallServer();
    const container = await ownedContainer();
    let containerStopped = false;

    try {
      // ---------- Settings: Add and connect feedback by type ----------
      await openProjectAddMenu();
      await capture(
        "project-add-menu",
        "Sidebar Add project: choose the local machine or a remote device",
      );
      await browser.keys("Escape");
      await openSelection();
      await $(`${dialog} [data-testid="ssh-host-input"]`).waitForDisplayed();
      await capture("selection-empty", "Settings new: default SSH category form");

      await clickTestIdByDom(TID_REMOTE_KIND_DOCKER);
      await $(`${dialog} [data-testid="docker-container-input"]`).waitForDisplayed();
      await capture("docker-manual-form", "Form for manually entering a Docker container");
      await clickTestIdByDom(TID_REMOTE_KIND_SSH);
      await $(`${dialog} [data-testid="ssh-host-input"]`).waitForDisplayed();
      await capture("ssh-form-empty", "New SSH connection: empty form");
      await fillSSHPasswordSettings(config);
      await clickTestIdByDom(TID_SSH_AUTH_PRIVATE_KEY);
      await settle();
      await capture("ssh-form-private-key", "SSH form: switch to private-key authentication");
      await clickTestIdByDom(TID_SSH_AUTH_PASSWORD);
      await fillSSHPasswordSettings(config);
      await clickButton("高级选项");
      await settle();
      await capture(
        "ssh-form-filled-advanced",
        "SSH form: filled in, advanced options expanded (resource download defaults to download locally, then upload)",
      );

      await clickLastEnabledSSHDialogButton(MARKER);
      const installVisible = () => hasButton("安装并继续");
      const boundary = $('[data-testid="source-server-boundary-dialog"]');
      await captureFrames(
        "connecting-first",
        "Wizard screen 2: first connection, timeline advances until installation confirmation is required",
        async () =>
          (await installVisible()) ||
          (await boundary.isDisplayed()) ||
          !(await $(dialog).isExisting()),
        { timeoutMs: 120_000, intervalMs: 500 },
      );
      if (await installVisible()) {
        await capture(
          "install-confirm",
          "First connection: confirmation card for installing PixCode Server on the new device",
        );
        await clickButton(/^连接日志/u);
        await settle();
        await capture(
          "install-confirm-log-expanded",
          "Installation confirmation with the connection log expanded",
        );
        await clickButton("安装并继续");
        await captureFrames(
          "installing",
          "Live progress for installing and starting PixCode Server",
          async () => (await boundary.isDisplayed()) || !(await $(dialog).isExisting()),
          { timeoutMs: 240_000, intervalMs: 700 },
        );
      }
      // The first introduction of the new version must be truly confirmed; the old walkthrough only waits for the wizard to disappear, which will falsely report the completed installation as a timeout.
      await boundary.waitForDisplayed();
      await capture(
        "boundary-introduction",
        "First remote connection: introduction page waiting for explicit confirmation",
      );
      await boundary.$(`[data-testid="${TID_CONFIRM_DIALOG_CONFIRM}"]`).click();
      await boundary.waitForDisplayed({ reverse: true });
      expect(await waitForSSHDirectoryStep(MARKER)).toBe("closed");
      await capture(
        "device-first-added",
        "Settings: device added and focused without opening a directory",
      );
      await backToWorkspace();
      await connectSSHWorkspace({ config, workspacePath, caseMarker: MARKER });
      const tab = await waitForRemoteTab({ caseMarker: MARKER, expectedPath: workspacePath });
      const identity = tab.workspaceIdentity!;
      await browser.waitUntil(async () => (await rowState(identity)) === "online", {
        timeout: 30_000,
      });
      await settle();
      await capture(
        "workspace-online",
        "Remote project opened: sidebar project row (connected) with an empty conversation",
      );

      // ---------- Sidebar ----------
      await openProjectActions(identity);
      await capture(
        "sidebar-details-online",
        "Sidebar online-project actions: add project / edit / pin / delete / remove entry",
      );
      await closePopover();
      const row = $(`[data-project-workspace-identity="${identity}"]`);
      await row.$('[data-testid="virtual-project-toggle"]').moveTo();
      await row.$('button[aria-label="更多"]').click();
      await $('[role="menu"]').waitForDisplayed();
      await capture("sidebar-more-menu", "Sidebar project row More menu");
      await closePopover();
      await openProjectAddMenu();
      await capture("project-add-menu-devices", "Add project entry: choose the owning device");
      await browser.keys("Escape");
      await browser.keys("Escape");

      await openSettingsRemoteDevices();
      // RDUX-13: Edit and disconnect in device row "More" menu.
      await openDeviceMenu();
      await clickButton("编辑", '[role="menu"]');
      const editor = '[role="dialog"][data-slot="dialog-content"]';
      await $(editor).waitForDisplayed();
      await capture("edit-connection-dialog", "Settings-page edit-connection dialog");
      await clickButton("取消", editor);
      await $(editor).waitForExist({ reverse: true });

      // ---------- Settings: Repeatedly add online target reuse devices ----------
      await openSelection();
      await capture(
        "add-with-saved-device",
        "With existing devices, new still goes straight to the default SSH category form",
      );
      expect(await $(`${dialog} input[type="search"]`).isExisting()).toBe(false);
      await fillSSHPasswordSettings(config);
      await clickLastEnabledSSHDialogButton(MARKER);
      expect(await waitForSSHDirectoryStep(MARKER)).toBe("closed");
      await settle();
      await capture(
        "manual-reuse",
        "Manually enter an online target: reuse the connection and stay in settings",
      );

      // ---------- Setting page ----------
      await openSettingsRemoteDevices();
      await $("[data-source-server-card]").waitForDisplayed();
      await capture(
        "settings-card-online",
        "Settings - Remote devices: device row (connected) and connection preferences",
      );
      // Recent logs are in the device row expansion area.
      const toggle = $("[data-source-server-card] [data-source-server-toggle]");
      if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
      await $("[data-source-server-card] [data-source-server-log-toggle]").click();
      await $("[data-source-server-log-timestamp]").waitForDisplayed();
      await capture("settings-card-logs", "Device card: expand recent logs");
      await $('[data-source-server-card] button[aria-label="更多"]').click();
      await $("[data-device-info]").waitForDisplayed();
      await capture(
        "settings-card-more-menu",
        "Device card More menu: device info / show in sidebar / copy device ID / remove device",
      );
      await clickButton("移除设备", '[role="menu"]');
      await $('[role="dialog"]').waitForDisplayed();
      await capture(
        "settings-remove-confirm",
        "Remove-device confirmation (press Esc to cancel after the screenshot)",
      );
      // The cancel button of the confirmation box has the esc shortcut key suffix. Just press Esc to close it and never click confirm.
      await browser.keys("Escape");
      await $('[role="dialog"]').waitForExist({ reverse: true });
      await openDeviceMenu();
      await clickButton("编辑", '[role="menu"]');
      await $(editor).waitForDisplayed();
      await capture("settings-edit-dialog", "Device card Edit dialog");
      await clickButton("取消", editor);
      await $(editor).waitForExist({ reverse: true });
      await openDeviceMenu();
      // Disconnect menu items with task continuation prompts and match by prefix.
      await clickButton(/^断开/u, '[role="menu"]');
      await $(
        '[data-source-server-card] [data-remote-connection-status="offline"]',
      ).waitForDisplayed({ timeout: 30_000 });
      await settle();
      await capture(
        "settings-card-offline",
        "Device card (disconnected): last online and the Connect action",
      );

      // ---------- Conversation and sidebar after disconnection ----------
      await backToWorkspace();
      await browser.waitUntil(async () => (await rowState(identity)) === "offline", {
        timeout: 30_000,
      });
      await settle();
      await capture(
        "conversation-disconnected",
        "After disconnect: sidebar project row (disconnected) and the conversation disconnected placeholder",
      );
      await openProjectActions(identity);
      await capture("sidebar-details-offline", "Sidebar offline-project actions: connect / remove");
      await clickButton("连接", '[role="menu"]');
      await captureFrames(
        "reconnecting",
        "Reconnect from the sidebar: connecting until back online",
        async () => (await rowState(identity)) === "online",
        { timeoutMs: 120_000, intervalMs: 600 },
      );
      if (await $(dialog).isExisting()) {
        if (await $(`${dialog} [data-testid="${TID_SSH_SUCCESS}"]`).isExisting()) {
          await clickButton("稍后选择");
        }
        await closeDialog();
      }
      await settle();
      await capture("workspace-reconnected", "Reconnect complete: project back online");

      // ---------- Failure status: Unable to connect/Authentication failed ----------
      await segment("unreachable", "unreachable-host failure state", async () => {
        await openSelection();
        await clickTestIdByDom(TID_REMOTE_KIND_SSH);
        await fillSSHPasswordSettings({ ...config, host: "127.0.0.1", port: await closedPort() });
        await clickLastEnabledSSHDialogButton(MARKER);
        await waitForSSHError(MARKER, 90_000);
        await settle();
        await capture(
          "failed-unreachable",
          "Connection failed: host unreachable (error card plus suggested actions)",
        );
        await closeDialog();
      });
      await segment("auth", "SSH authentication failure state", async () => {
        // When the same user@host:port is online, the wizard will directly reuse the connection, and the password will not be verified at all;
        // Changing a username that does not exist can actually trigger SSH authentication failure.
        await openSelection();
        await clickTestIdByDom(TID_REMOTE_KIND_SSH);
        await fillSSHPasswordSettings({
          ...config,
          username: `${config.username}-nobody`,
          password: `${config.password}-wrong`,
        });
        await clickLastEnabledSSHDialogButton(MARKER);
        await waitForSSHError(MARKER, 120_000);
        await settle();
        await capture(
          "failed-auth",
          "Connection failed: SSH authentication failed (should offer change password or private key)",
        );
        if (await hasButton("修改密码或私钥")) {
          await clickButton("修改密码或私钥");
          await $(`${dialog} [data-testid="ssh-host-input"]`).waitForDisplayed();
          await settle();
          await capture(
            "failed-auth-edit",
            "Click change password or private key to return to the form",
          );
        }
        await closeDialog();
      });

      // ---------- Cancel and continue in background ----------
      await segment("cancel", "cancel while connecting", async () => {
        await openSelection();
        await clickTestIdByDom(TID_REMOTE_KIND_SSH);
        await fillSSHPasswordSettings({ ...config, host: "127.0.0.1", port: stall.port });
        await clickLastEnabledSSHDialogButton(MARKER);
        await browser.waitUntil(() => stall.sockets.size > 0, { timeout: 30_000 });
        await settle();
        await capture(
          "connecting-pending",
          "Connecting (peer not responding): can cancel or continue in the background",
        );
        await clickButton("取消连接");
        await browser
          .waitUntil(async () => (await $(dialog).getText()).includes("已取消"), {
            timeout: 30_000,
          })
          .catch(() => undefined);
        await settle();
        await capture("cancelled", "Canceled: target retained and retry available");
        await closeDialog();
        for (const socket of stall.sockets) socket.destroy();
      });

      await segment("minimized", "continue in background and background failure", async () => {
        await openSelection();
        await clickTestIdByDom(TID_REMOTE_KIND_SSH);
        await fillSSHPasswordSettings({ ...config, host: "127.0.0.1", port: stall.port });
        await clickLastEnabledSSHDialogButton(MARKER);
        await browser.waitUntil(() => stall.sockets.size > 0, { timeout: 30_000 });
        await clickButton(/在后台继续|收起/u);
        // The background progress has been taken over by the settings page; the real takeover position is limited to prevent the global card with the same name from covering the old sidebar to indicate false positives.
        const background = $(
          '[data-settings-content-frame] [data-testid="remote-connection-minimized"]',
        );
        await background.waitForDisplayed();
        await settle();
        await capture(
          "minimized-connecting",
          "Continue in background: settings shows progress for the unfinished connection",
        );
        for (const socket of stall.sockets) socket.destroy();
        await browser.waitUntil(async () => /失败|failed/iu.test(await background.getText()), {
          timeout: 90_000,
        });
        await $(dialog).waitForDisplayed({ reverse: true, timeout: 5_000 });
        await settle();
        await capture(
          "minimized-failed",
          "Background connection failed: the settings progress item keeps the failure and does not pop back automatically",
        );
        await background.click();
        await $(`${dialog} [data-testid="${TID_SSH_ERROR}"]`).waitForDisplayed();
        await settle();
        await capture("reopened-failed", "Click the card to restore the wizard: failure details");
        await closeDialog();
      });

      await segment("unfinished", "unfinished connections on the settings page", async () => {
        await openSettingsRemoteDevices();
        const unfinished = $("[data-unfinished-connections]");
        if (await unfinished.isExisting()) {
          await $("[data-unfinished-connections] summary").click();
          await settle();
          await capture(
            "settings-unfinished",
            "Settings - Unfinished connections (a failed new target does not create a device card)",
          );
          await clickButton("清理全部", "[data-unfinished-connections]");
          await $('[role="dialog"]').waitForDisplayed();
          await capture(
            "settings-clear-all-confirm",
            "Clear-all confirmation (press Esc to cancel after the screenshot)",
          );
          await browser.keys("Escape");
          await $('[role="dialog"]').waitForExist({ reverse: true });
        }
        await backToWorkspace();
      });

      // ---------- Real offline: stop the dedicated container and observe automatic recovery and failure ----------
      if (container) {
        await segment(
          "container",
          "disconnect and recovery after stopping the remote container",
          async () => {
            transportProxy!.setRejectNewConnections(true);
            await run("docker", ["stop", container]);
            containerStopped = true;
            await captureFrames(
              "connection-lost",
              "After the remote is stopped: the sidebar project moves from connected to auto-recovering / needs attention / connection failed",
              async () =>
                ["failed", "pending", "offline"].includes((await rowState(identity)) ?? ""),
              { timeoutMs: 180_000, intervalMs: 1_000 },
            );
            await settle();
            await capture(
              "sidebar-after-loss",
              `Sidebar project row after disconnection (state: ${await rowState(identity)})`,
            );
            await openProjectActions(identity);
            await capture("sidebar-details-after-loss", "Project action menu after disconnection");
            await closePopover();
            await run("docker", ["start", container]);
            containerStopped = false;
            const published = await run("docker", ["port", container, "22/tcp"]);
            const port = Number(/^127\.0\.0\.1:(\d+)$/mu.exec(published.stdout)?.[1]);
            if (!Number.isInteger(port) || port < 1 || port > 65535)
              throw new Error("Missing loopback SSH port after the dedicated container restarted");
            endpoint.port = port;
            backendPorts.push(port);
            await waitForTcpPort(endpoint.host, endpoint.port, 60_000);
            transportProxy!.setRejectNewConnections(false);
            if ((await rowState(identity)) !== "online") {
              await requestRemoteProjectConnection(identity, MARKER);
            }
            // If the current connection process requires retry, continue to the user-visible entrance.
            if ((await $(dialog).isExisting()) && (await hasButton("重试"))) {
              await settle();
              await capture(
                "recovering-failed-detail",
                "After the remote recovers, click the failed project: see the previous failure details and Retry first",
              );
              await clickButton("重试");
            }
            await captureFrames(
              "recovering",
              "After the remote recovers, click the project: reconnect until online",
              async () => (await rowState(identity)) === "online",
              { timeoutMs: 180_000, intervalMs: 800 },
            );
            if (await $(dialog).isExisting()) {
              if (await $(`${dialog} [data-testid="${TID_SSH_SUCCESS}"]`).isExisting()) {
                await clickButton("稍后选择");
              }
              await closeDialog();
            }
            await settle();
            await capture("workspace-recovered", "Project back online after remote recovery");
          },
        );
      }

      // ---------- Drag and drop preview ----------
      await segment("drag", "drag preview", async () => {
        const dragSelector = `[data-project-workspace-identity="${identity}"] [data-testid="virtual-project-toggle"]`;
        const position = await startProjectPointerDrag(dragSelector);
        await browser.waitUntil(
          () =>
            browser.execute(
              (selector, top) =>
                Math.abs(document.querySelector(selector)!.getBoundingClientRect().top - top) >= 6,
              dragSelector,
              position.top,
            ),
          { timeout: 5000, timeoutMsg: "Project drag produced no visible displacement" },
        );
        await $(
          `[data-project-workspace-identity="${identity}"] [data-testid="project-device"]`,
        ).waitForDisplayed();
        const step = nextStep();
        await browser.saveScreenshot(resolve(artifact, `${step}-drag-device-light.png`));
        index.push({
          step,
          title: "Drag project: the moved project row keeps its device label",
          files: [`${step}-drag-device-light.png`],
        });
        await browser.keys("Escape");
        await browser.releaseActions();
      });
    } finally {
      if (container && containerStopped)
        await run("docker", ["start", container]).catch(() => undefined);
      await stall.close();
      const video = await recording.stop({ tailDurationMs: 1_000 }).catch((error: unknown) => ({
        videoPath: null,
        error: String(error),
      }));
      if (!video.videoPath)
        index.push({
          step: nextStep(),
          title: "Full-session recording failed",
          files: [],
          error: "error" in video ? video.error : "No video generated",
        });
      await writeFile(
        resolve(artifact, "index.json"),
        JSON.stringify(
          {
            marker: MARKER,
            capturedAt: new Date().toISOString(),
            target: `${config.username}@${config.host}:${config.port}`,
            backendPorts,
            video,
            captures: index,
          },
          null,
          2,
        ),
      );
    }
    // If a passage fails, evidence collection can continue, but unfinished interactions cannot be summarized as PASS.
    expect(index.filter((entry) => entry.error !== undefined).map((entry) => entry.title)).toEqual(
      [],
    );
  });
});
