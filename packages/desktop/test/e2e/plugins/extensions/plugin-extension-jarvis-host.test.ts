// PLM-EXT-JARVISHOST: Host capabilities required by Jarvis (docs/plugins/extension-host.md §18.1, §18.4 Jarvis step 1).
// Isolation HOME: Pure JS fixture extension e2e-ext-jarvis-host (test/e2e/fixtures/fs/plugins/plugin-extension-jarvis-host/)
// Loaded via plugins.dirs. Send the message to replay (common.json and plugin-extension-jarvis-host-1 of plugin-extension-jarvis-host.json).
//   a App scope of H5 view: Open the view of scope "app" from nav.primary; switch to another session in the same workspace and switch back again. The instance id remains unchanged;
//     Global "New Task" enters another workspace, and then switches back to the workspace of the original session. The instance id remains unchanged, and there is only one label for this view on the page.
//     Creating a new task will go into a new virtual workspace (another sidebar, the label is not there), so the second session goes through Host's createSession (import history,
//     (without adjusting the model) in the same workspace, and then switch from the task list.
//   b H6 ctx.extension.dataPath: equal to the CLI plug-in data directory (<E2E HOME>/.pixcode/cli/plugins/data/<plugin id>), which has been created before activation.
//   c H9 models.list: Lists the models of the E2E provider, and the label is the model id.
//   d H11 Navigation unread mark: 3 when activated; changed to 120 (displayed 99+), "dot", cleared by the view tool.
//   e H12 grants.request: The view tool asks the host to pop up the authorization dialog box; after canceling, it returns to the empty position, and after confirmation, it returns to sessions.read, and the request does not pop up again.
//   f H8 notifications.show: Main's Notification.show is changed to records, and the window focus is changed to controlled readings (real notifications are not played on the test machine).
//     In order: the window is focused → focused; "Task Notification" in settings is turned off → disabled; the details page is turned off → muted; all are released → pop-up.
//     The title is prefixed with the plug-in name; followed by the second → rate-limited; the click of the notification that triggers the recording → opens the view of the plug-in.
// Runtime evidence: Main log ([extension-host] / [extensions] prefix and fixture written E2E_JARVISHOST_*), view tab and page DOM.
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { ServiceChannels } from "@pixcode/shared";
import {
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_EXTENSION_GRANT_DIALOG,
  TID_EXTENSION_PERMISSIONS,
  TID_EXTENSION_PERMISSIONS_ACTION,
  TID_EXTENSION_PERMISSIONS_NOTIFICATIONS,
  TID_NAV_PRIMARY_ITEM,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_NEW_BUTTON,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  setCurrentElectronRendererContentSize,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import { callHandoffHost, installHandoffRpcProbe } from "#e2e/helpers/remote-project-handoff-probe";
import {
  UPSTREAM_MODEL,
  UPSTREAM_PROVIDER_ID,
  UPSTREAM_SECONDARY_MODEL,
} from "#e2e/helpers/upstream-provider";
import {
  createExtensionLog,
  evaluateInViewPage,
  openLauncher,
  readActiveSidePaneTab,
  reloadExtensionsFromCommandCenter,
  waitForViewPage,
  waitForViewPane,
  writePluginDirsConfig,
} from "#e2e/helpers/extension-host-views";
import {
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import {
  capturePluginManualReview,
  openInstalledPluginSettingsDetail,
  openPluginManagementSettings,
  requirePluginManualReview,
  setPluginPresentation,
} from "#e2e/helpers/plugin-management-lifecycle";

const CASE_ID = "PLM-EXT-JARVISHOST";
// WDIO uses packages/desktop as cwd; parse according to cwd, and the path remains unchanged after upgrading and moving spec.
const FIXTURE_ROOT = resolve(
  process.cwd(),
  "test/e2e/fixtures/fs/plugins/plugin-extension-jarvis-host",
);
const PLUGIN = "e2e-ext-jarvis-host";
const PLUGIN_ID = `${PLUGIN}@inline`;
const HOME_VIEW = `${PLUGIN_ID}/home`;
const NAV_ITEM = `${PLUGIN_ID}/home`;
const PROMPT = `E2E_EXT_JARVIS_HOST: Reply with exactly "upstream-e2e-ok" and no other text.`;

/** Current workspace path (Renderer's label store). */
async function readActiveWorkspacePath(): Promise<string | null> {
  return browser.execute(
    () =>
      (
        window as Window & {
          __pixcodeTabStoreE2E?: { getState(): { activeWorkspacePath?: string | null } };
        }
      ).__pixcodeTabStoreE2E?.getState().activeWorkspacePath ?? null,
  );
}

const evidence: Record<string, unknown> = {};
const log = createExtensionLog();

function fixtureHome(): string {
  return join(getE2EAppDataPaths().homeDir, "fixtures", "extension-jarvis-host");
}

/** The extension process pid written when the fixture is activated (status file next to the plugin directory). */
async function readFixturePid(): Promise<number | null> {
  return readFile(join(fixtureHome(), "e2e-ext-jarvis-host-state.json"), "utf8").then(
    (text) => Number((JSON.parse(text) as { pid?: number }).pid) || null,
    () => null,
  );
}

/** previous and count of the most recent row E2E_JARVISHOST_DATA. */
function parseDataLine(line: string): { previous: number; count: number } {
  return {
    previous: Number(/previous=(\d+)/.exec(line)?.[1]),
    count: Number(/count=(\d+)/.exec(line)?.[1]),
  };
}

async function seedFixture(): Promise<void> {
  const target = fixtureHome();
  await mkdir(target, { recursive: true });
  await cp(join(FIXTURE_ROOT, PLUGIN), join(target, PLUGIN), { recursive: true, force: true });
  await writePluginDirsConfig([join(target, PLUGIN)], [PLUGIN_ID]);
}

async function clickNavItem(itemId: string): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (itemTestId, id) => {
          const element = document.querySelector<HTMLElement>(
            `[data-testid="${itemTestId}"][data-extension-item="${id}"]`,
          );
          if (!element) return false;
          element.click();
          return true;
        },
        TID_NAV_PRIMARY_ITEM,
        itemId,
      ),
    { timeout: 30000, interval: 300, timeoutMsg: `nav item ${itemId} should be clickable` },
  );
}

interface NavBadgeReading {
  badge: string;
  label: string;
  text: string;
  hasDot: boolean;
}

async function readNavBadge(itemId: string): Promise<NavBadgeReading | null> {
  return browser.execute(
    (itemTestId, id) => {
      const element = document.querySelector<HTMLElement>(
        `[data-testid="${itemTestId}"][data-extension-item="${id}"]`,
      );
      if (!element) return null;
      return {
        badge: element.dataset.extensionBadge ?? "",
        label: element.getAttribute("aria-label") ?? "",
        text: element.textContent ?? "",
        hasDot: Boolean(element.querySelector(".bg-icon-blue")),
      };
    },
    TID_NAV_PRIMARY_ITEM,
    itemId,
  );
}

async function waitForNavBadge(
  itemId: string,
  predicate: (reading: NavBadgeReading) => boolean,
  message: string,
): Promise<NavBadgeReading> {
  let reading: NavBadgeReading | null = null;
  await browser.waitUntil(
    async () => {
      reading = await readNavBadge(itemId);
      return Boolean(reading && predicate(reading));
    },
    { timeout: 30000, interval: 300, timeoutMsg: `${message}: ${JSON.stringify(reading)}` },
  );
  return reading!;
}

/**
 * Adjust the view tool in the view page (the page is adjusted by window.pixcode, the same path as the plug-in page).
 * When wait is false, the result will not be waited for: grants.request will wait until the dialog box is closed before returning.
 */
async function callViewTool(
  sandboxId: string,
  name: string,
  args: unknown,
  wait = true,
): Promise<void> {
  const call = `window.pixcode.callTool(${JSON.stringify(name)}, ${JSON.stringify(args)})`;
  await evaluateInViewPage(sandboxId, wait ? `${call}.then(() => true)` : `(void ${call}, true)`);
}

/** Content layer of ConfirmDialog (by testId). */
async function readDialog(dialogTestId: string): Promise<string | null> {
  return browser.execute((id) => {
    const dialog = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    return dialog ? (dialog.innerText ?? "") : null;
  }, dialogTestId);
}

async function waitForDialog(dialogTestId: string, message: string): Promise<string> {
  let text: string | null = null;
  await browser.waitUntil(
    async () => {
      text = await readDialog(dialogTestId);
      return Boolean(text);
    },
    { timeout: 15000, interval: 200, timeoutMsg: message },
  );
  return text!;
}

async function closeDialog(dialogTestId: string, confirm: boolean): Promise<void> {
  if (confirm) {
    await browser.execute(
      (id, confirmTestId) => {
        document
          .querySelector<HTMLElement>(`[data-testid="${id}"] [data-testid="${confirmTestId}"]`)
          ?.click();
      },
      dialogTestId,
      TID_CONFIRM_DIALOG_CONFIRM,
    );
  } else {
    await browser.keys("Escape");
  }
  await browser.waitUntil(async () => (await readDialog(dialogTestId)) === null, {
    timeout: 15000,
    timeoutMsg: `${dialogTestId} should close`,
  });
}

// —— H8: Notification records and focus readings in Main ——

interface RecordedNotification {
  title: string;
  body: string;
  silent: boolean;
}

/** Change Main's Notification.show to record, and change the window focus reading to controlled (use the real value when focused is null). */
async function installMainNotificationProbe(): Promise<void> {
  await browser.electron.execute((electron) => {
    const scope = globalThis as typeof globalThis & {
      __e2eExtNotifications?: Array<InstanceType<typeof electron.Notification>>;
      __e2eFocusOverride?: boolean | null;
      __e2eRestoreNotificationProbe?: () => void;
    };
    if (scope.__e2eRestoreNotificationProbe) return;
    scope.__e2eExtNotifications = [];
    scope.__e2eFocusOverride = null;
    const notificationProto = electron.Notification.prototype;
    const windowProto = electron.BrowserWindow.prototype;
    const originalShow = notificationProto.show;
    const originalFocused = windowProto.isFocused;
    notificationProto.show = function () {
      scope.__e2eExtNotifications!.push(this);
    };
    windowProto.isFocused = function () {
      return scope.__e2eFocusOverride ?? originalFocused.call(this);
    };
    scope.__e2eRestoreNotificationProbe = () => {
      notificationProto.show = originalShow;
      windowProto.isFocused = originalFocused;
      delete scope.__e2eRestoreNotificationProbe;
    };
  });
}

async function setMainFocus(focused: boolean | null): Promise<void> {
  await browser.electron.execute((_electron, value) => {
    (globalThis as typeof globalThis & { __e2eFocusOverride?: boolean | null }).__e2eFocusOverride =
      value;
  }, focused);
}

async function readRecordedNotifications(): Promise<RecordedNotification[]> {
  return browser.electron.execute(() =>
    (
      (
        globalThis as typeof globalThis & {
          __e2eExtNotifications?: Array<{ title: string; body: string; silent: boolean }>;
        }
      ).__e2eExtNotifications ?? []
    ).map((item) => ({ title: item.title, body: item.body, silent: item.silent })),
  );
}

async function clickRecordedNotification(index: number): Promise<void> {
  await browser.electron.execute((_electron, at) => {
    (
      globalThis as typeof globalThis & {
        __e2eExtNotifications?: Array<{ emit(event: string): void }>;
      }
    ).__e2eExtNotifications?.[at]?.emit("click");
  }, index);
}

async function restoreMainNotificationProbe(): Promise<void> {
  await browser.electron
    .execute(() => {
      (
        globalThis as typeof globalThis & { __e2eRestoreNotificationProbe?: () => void }
      ).__e2eRestoreNotificationProbe?.();
    })
    .catch(() => undefined);
}

/** Open a section of the settings page. */
async function openSettingsSection(section: string): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15000,
    timeoutMsg: "the settings button should be visible",
  });
  await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 15000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, section), {
    timeout: 15000,
    timeoutMsg: `settings should expose the ${section} section`,
  });
}

async function closeSettings(): Promise<void> {
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15000,
    timeoutMsg: "the settings back button should be visible",
  });
}

/** The switch in the "Task Notification" row of the settings page (global system notification switch): Set to checked. */
async function setTaskNotificationSwitch(checked: boolean): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute((wanted) => {
        const label = Array.from(document.querySelectorAll<HTMLElement>("body *")).find(
          (element) =>
            element.childElementCount === 0 &&
            // zh-CN locale copy: plugin badge and dialog copy is asserted against the pinned zh-CN locale.
            /^(任务通知|Task notifications)$/.test(element.textContent?.trim() ?? ""),
        );
        let row: HTMLElement | null = label ?? null;
        let control: HTMLElement | null = null;
        while (row && !control) {
          control = row.querySelector<HTMLElement>('[role="switch"]');
          row = row.parentElement;
        }
        if (!control) return false;
        if ((control.getAttribute("aria-checked") === "true") !== wanted) control.click();
        return (control.getAttribute("aria-checked") === "true") === wanted;
      }, checked),
    {
      timeout: 15000,
      interval: 300,
      timeoutMsg: `the task notification switch should be ${checked}`,
    },
  );
}

async function readNotificationsSwitch(pluginId: string): Promise<boolean | null> {
  return browser.execute(
    (switchTestId, id) => {
      const element = document.querySelector<HTMLElement>(
        `[data-testid="${switchTestId}"][data-plugin-id="${id}"]`,
      );
      return element ? element.getAttribute("aria-checked") === "true" : null;
    },
    TID_EXTENSION_PERMISSIONS_NOTIFICATIONS,
    pluginId,
  );
}

async function readPermissionActions(pluginId: string): Promise<string[]> {
  return browser.execute(
    (sectionTestId, actionTestId, id) =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          `[data-testid="${sectionTestId}"][data-plugin-id="${id}"] [data-testid="${actionTestId}"]`,
        ),
      ).map((row) => row.dataset.capability ?? ""),
    TID_EXTENSION_PERMISSIONS,
    TID_EXTENSION_PERMISSIONS_ACTION,
    pluginId,
  );
}

describe("PLM-EXT-JARVISHOST Host capabilities required by Jarvis", () => {
  after(async () => {
    await writeFile(
      join(
        process.env.PIXCODE_E2E_ARTIFACT_DIR ?? process.cwd(),
        "plm-ext-jarvishost-evidence.json",
      ),
      JSON.stringify(evidence, null, 2),
    ).catch(() => undefined);
    await restoreMainNotificationProbe();
    await clearAppData();
  });

  it("App scope views, data directories and model lists", async function () {
    this.timeout(600000);
    requirePluginManualReview();
    expect(process.env.E2E_PROVIDER_CAPTURE_MODE).toBe("replay");
    await seedFixture();
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: () => log.mark(),
    });
    await prepareV4ConversationE2E();
    await setCurrentElectronRendererContentSize(1400, 900);
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });
    await log.waitFor(
      (line) => line.includes(`[${PLUGIN_ID}] activated in`),
      "the fixture extension should activate",
      60000,
    );

    // (b) H6: The data directory comes from the plugins/list of the CLI and already exists before activation.
    const dataLine = await log.waitFor(
      (line) => line.includes("E2E_JARVISHOST_DATAPATH "),
      "the fixture should report its data path",
    );
    const reported = JSON.parse(
      dataLine.slice(dataLine.indexOf("{", dataLine.indexOf("E2E_JARVISHOST_DATAPATH"))),
    ) as {
      dataPath: string;
      isDirectory: boolean;
    };
    evidence.dataPath = reported;
    expect(reported.dataPath).toBe(
      join(getE2EAppDataPaths().homeDir, ".pixcode", "cli", "plugins", "data", PLUGIN_ID),
    );
    expect(reported.isDirectory).toBe(true);

    // (c) H9: The configured model is in the same view as the input box model selector.
    const modelsLine = await log.waitFor(
      (line) => line.includes("E2E_JARVISHOST_MODELS "),
      "the fixture should report models.list",
      60000,
    );
    expect(modelsLine).toContain("E2E_JARVISHOST_MODELS ok ");
    const okMarker = "E2E_JARVISHOST_MODELS ok ";
    const models = JSON.parse(
      modelsLine.slice(modelsLine.indexOf(okMarker) + okMarker.length),
    ) as Array<{
      id: string;
      providerId: string;
      modelId: string;
      label: string;
      providerName: string;
    }>;
    evidence.models = models;
    expect(models.length).toBeGreaterThan(0);
    expect(models.map((model) => model.id)).toContain(`${UPSTREAM_PROVIDER_ID}/${UPSTREAM_MODEL}`);
    // The configured second model is also in the list (previously only asserted by the sample plug-in use case PLM-JARVIS-2).
    expect(models.map((model) => model.id)).toContain(
      `${UPSTREAM_PROVIDER_ID}/${UPSTREAM_SECONDARY_MODEL}`,
    );
    for (const model of models) {
      expect(model.id).toBe(`${model.providerId}/${model.modelId}`);
      expect(model.label).toBe(model.modelId);
      expect(model.providerName.length).toBeGreaterThan(0);
    }

    // (a) H5: First send a message to establish a formal session, and then open the App scope view from the navigation.
    await sendV4Prompt(PROMPT);
    const session = await waitForV4Pane(
      (snapshot) => Boolean(snapshot.sessionId && snapshot.sessionId !== "draft"),
      "the draft should become a session after the first send",
      60000,
    );
    const sessionId = session.sessionId ?? "";
    evidence.sessionId = sessionId;
    await waitForV4AssistantMessageContaining("deepseek-e2e-ok");
    await clickNavItem(NAV_ITEM);
    const pane = await waitForViewPane(
      HOME_VIEW,
      (item) => item.phase === "running" && item.displayed,
      "the app-scoped view should be running",
    );
    evidence.appPane = pane;
    expect(pane.scope).toBe("app");
    const page = await waitForViewPage(
      HOME_VIEW,
      (item) => item.dataset.ready === "1",
      "the app-scoped view page should render",
    );
    evidence.appPage = page.dataset;
    expect(page.dataset.scope).toBe("app");
    expect(page.dataset.instance).toBe(pane.instance);
    const opened = await log.waitFor(
      (line) => line.includes(`E2E_JARVISHOST_VIEW_OPEN instance=${pane.instance}`),
      "onDidOpen should run for the app-scoped view",
    );
    expect(opened).toContain("scope=app session=none");
    await capturePluginManualReview(CASE_ID, "app-view-zh-CN-pixcode-light");

    // The second session in the same workspace: Importing the historical session, the model is not adjusted; switching from the task list, the focus session changes, and the instance is not rebuilt.
    await installHandoffRpcProbe();
    const workspace = await browser.execute(() => {
      const tabs = (
        window as Window & {
          __pixcodeTabStoreE2E?: {
            getState(): {
              activeWorkspacePath: string | null;
              activeWorkspaceIdentity: string | null;
            };
          };
        }
      ).__pixcodeTabStoreE2E!.getState();
      return { path: tabs.activeWorkspacePath!, identity: tabs.activeWorkspaceIdentity };
    });
    const created = await callHandoffHost<{ session: { sessionId: string } }>(
      ServiceChannels.PixCodeAgent,
      "createSession",
      [
        {
          workspacePath: workspace.path,
          ...(workspace.identity ? { workspaceIdentity: workspace.identity } : {}),
          persistence: "immediate",
          importedHistory: {
            source: "claudeCode",
            title: "E2E_JARVISHOST_SECOND_SESSION",
            messages: [
              { role: "user", content: "E2E_JARVISHOST_SECOND_SESSION" },
              { role: "assistant", content: "second session for the app-scoped view check" },
            ],
          },
        },
      ],
    );
    const secondSessionId = created.session.sessionId;
    evidence.secondSessionId = secondSessionId;
    await callHandoffHost(ServiceChannels.PixCodeTask, "resumeTask", [
      { taskId: secondSessionId, workspacePath: workspace.path },
    ]);
    await selectV4TaskById(secondSessionId, 30000);
    await browser.pause(1500);
    const afterSecond = await waitForViewPane(
      HOME_VIEW,
      (item) => item.phase === "running",
      "the app-scoped view should stay after switching to another session",
    );
    evidence.afterSecond = afterSecond;
    expect(afterSecond.instance).toBe(pane.instance);
    // Switch back to the original session: the instance remains unchanged.
    await selectV4TaskById(sessionId);
    await waitForV4Pane((snapshot) => snapshot.sessionId === sessionId, "back to the session");
    await browser.pause(1500);
    const afterSwitch = await waitForViewPane(
      HOME_VIEW,
      (item) => item.phase === "running",
      "the app-scoped view should stay after switching sessions",
    );
    evidence.afterSwitch = afterSwitch;
    expect(afterSwitch.instance).toBe(pane.instance);
    // Switch workspaces (§18.1 H5 "Reserved across workspaces"): The global "New Task" enters a new virtual workspace, the label is moved there, and the instance is not rebuilt;
    // When you switch back to the original session from the task list (return to the original workspace), the instance remains unchanged.
    await clickTestIdByDom(TID_TASK_NEW_BUTTON, {
      timeout: 15000,
      timeoutMsg: "the global new task button should be visible",
    });
    let otherWorkspace = "";
    await browser.waitUntil(
      async () => {
        otherWorkspace = (await readActiveWorkspacePath()) ?? "";
        return Boolean(otherWorkspace) && otherWorkspace !== workspace.path;
      },
      { timeout: 30000, timeoutMsg: "the global new task should enter another workspace" },
    );
    evidence.otherWorkspace = otherWorkspace;
    await browser.pause(1500);
    const afterWorkspace = await waitForViewPane(
      HOME_VIEW,
      (item) => item.phase === "running",
      "the app-scoped view should move to the other workspace",
    );
    evidence.afterWorkspace = afterWorkspace;
    expect(afterWorkspace.instance).toBe(pane.instance);
    await selectV4TaskById(sessionId);
    await browser.waitUntil(async () => (await readActiveWorkspacePath()) === workspace.path, {
      timeout: 30000,
      timeoutMsg: "selecting the first session should return to its workspace",
    });
    await waitForV4Pane((snapshot) => snapshot.sessionId === sessionId, "back to the session");
    await browser.pause(1500);
    const afterWorkspaceBack = await waitForViewPane(
      HOME_VIEW,
      (item) => item.phase === "running" && item.displayed,
      "the app-scoped view should come back with the first workspace",
    );
    evidence.afterWorkspaceBack = afterWorkspaceBack;
    expect(afterWorkspaceBack.instance).toBe(pane.instance);
    // Labels are only in the sidebar of the current workspace: there is only one label for this view on the page.
    const paneCount = await browser.execute(
      (viewId) => document.querySelectorAll(`[data-extension-view-id="${viewId}"]`).length,
      HOME_VIEW,
    );
    evidence.paneCountAfterWorkspaceBack = paneCount;
    expect(paneCount).toBe(1);
    const opens = (await log.lines()).filter((line) => line.includes("E2E_JARVISHOST_VIEW_OPEN"));
    evidence.viewOpens = opens;
    expect(opens).toHaveLength(1);
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 1400,
      height: 900,
    });
    await capturePluginManualReview(CASE_ID, "app-view-en-US-pixcode-dark");
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });

    // (d) H11: Unread mark for navigation entries. Extensions set to 3 when activated.
    const initialBadge = await waitForNavBadge(
      NAV_ITEM,
      (reading) => reading.badge === "3",
      "the nav item should show the badge set on activation",
    );
    evidence.initialBadge = initialBadge;
    expect(initialBadge.text).toContain("3");
    expect(initialBadge.label).toContain("3 条未读");
    const sandbox = afterSwitch.sandbox ?? "";
    await callViewTool(sandbox, "setBadge", { badge: 120 });
    const cappedBadge = await waitForNavBadge(
      NAV_ITEM,
      (reading) => reading.badge === "120",
      "the nav badge should update to 120",
    );
    expect(cappedBadge.text).toContain("99+");
    await callViewTool(sandbox, "setBadge", { badge: "dot" });
    const dotBadge = await waitForNavBadge(
      NAV_ITEM,
      (reading) => reading.badge === "dot",
      "the nav badge should become a dot",
    );
    evidence.dotBadge = dotBadge;
    expect(dotBadge.hasDot).toBe(true);
    expect(dotBadge.label).toContain("有新内容");
    await capturePluginManualReview(CASE_ID, "nav-badge-dot-zh-CN-pixcode-light");
    await callViewTool(sandbox, "setBadge", { badge: 5 });
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 1400,
      height: 900,
    });
    const englishBadge = await waitForNavBadge(
      NAV_ITEM,
      (reading) => reading.badge === "5" && reading.label.includes("5 unread"),
      "the nav badge should be localized",
    );
    evidence.englishBadge = englishBadge;
    await capturePluginManualReview(CASE_ID, "nav-badge-count-en-US-pixcode-dark");
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });
    await callViewTool(sandbox, "setBadge", { badge: null });
    const cleared = await waitForNavBadge(
      NAV_ITEM,
      (reading) => reading.badge === "",
      "the nav badge should clear",
    );
    expect(cleared.hasDot).toBe(false);
    expect(cleared.label).not.toContain("·");

    // (e) H12: The view asks the host to open the authorization dialog box. Cancellation is not an error and returns to a neutral position.
    const grantLines = async () =>
      (await log.lines()).filter((line) => line.includes("E2E_JARVISHOST_GRANTS "));
    await callViewTool(sandbox, "requestGrants", {}, false);
    const dialogText = await waitForDialog(
      TID_EXTENSION_GRANT_DIALOG,
      "grants.request should open the consent dialog",
    );
    evidence.grantDialog = dialogText;
    expect(dialogText).toContain(`允许「${PLUGIN}」读取会话？`);
    await capturePluginManualReview(CASE_ID, "grants-request-dialog-zh-CN-pixcode-light");
    await closeDialog(TID_EXTENSION_GRANT_DIALOG, false);
    await browser.waitUntil(async () => (await grantLines()).length === 1, {
      timeout: 15000,
      timeoutMsg: "grants.request should return after cancelling",
    });
    expect((await grantLines())[0]).toContain("E2E_JARVISHOST_GRANTS ok granted=");
    expect((await grantLines())[0]).not.toContain("sessions.read");
    // Confirm: Return to sessions.read.
    await callViewTool(sandbox, "requestGrants", {}, false);
    await waitForDialog(TID_EXTENSION_GRANT_DIALOG, "grants.request should ask again");
    await closeDialog(TID_EXTENSION_GRANT_DIALOG, true);
    await browser.waitUntil(async () => (await grantLines()).length === 2, {
      timeout: 15000,
      timeoutMsg: "grants.request should return after granting",
    });
    expect((await grantLines())[1]).toContain("E2E_JARVISHOST_GRANTS ok granted=sessions.read");
    // Granted: Return directly without popping up the dialog box.
    await callViewTool(sandbox, "requestGrants", {});
    await browser.waitUntil(async () => (await grantLines()).length === 3, {
      timeout: 15000,
      timeoutMsg: "grants.request should return at once when already granted",
    });
    expect((await grantLines())[2]).toContain("E2E_JARVISHOST_GRANTS ok granted=sessions.read");
    expect(await readDialog(TID_EXTENSION_GRANT_DIALOG)).toBeNull();
    evidence.grantResults = await grantLines();
    evidence.grantRelayLog = (await log.lines()).filter((line) => line.includes("grants.request"));
    expect(dialogText).toContain("系统通知");
    expect((await grantLines())[1]).toContain("granted=sessions.read,notifications");

    // (f) H8: System notification. Each time notifications.show is called via the view tool notify, the results in the log are read.
    await installMainNotificationProbe();
    const notifyResults = async () =>
      (await log.lines()).filter((line) => line.includes("E2E_JARVISHOST_NOTIFY "));
    const notify = async (args: Record<string, unknown>) => {
      const before = (await notifyResults()).length;
      const current = await waitForViewPane(
        HOME_VIEW,
        (item) => item.phase === "running" && Boolean(item.sandbox),
        "the view should be running before notify",
      );
      await waitForViewPage(HOME_VIEW, (item) => item.dataset.ready === "1", "view page ready");
      await callViewTool(current.sandbox ?? "", "notify", args);
      await browser.waitUntil(async () => (await notifyResults()).length > before, {
        timeout: 15000,
        timeoutMsg: "notifications.show should return",
      });
      return (await notifyResults()).at(-1)!;
    };
    // The window has focus: does not pop up.
    await setMainFocus(true);
    expect(await notify({})).toContain(
      'E2E_JARVISHOST_NOTIFY ok {"shown":false,"reason":"focused"}',
    );
    await setMainFocus(false);
    // Turn off "Task Notifications" in settings: don't play.
    await openSettingsSection("general");
    await setTaskNotificationSwitch(false);
    await closeSettings();
    expect(await notify({})).toContain(
      'E2E_JARVISHOST_NOTIFY ok {"shown":false,"reason":"disabled"}',
    );
    await openSettingsSection("general");
    await setTaskNotificationSwitch(true);
    await closeSettings();
    // The details page switch (on by default) is turned off: no pop-up, only one line for recent operations.
    await openPluginManagementSettings();
    await openInstalledPluginSettingsDetail(PLUGIN_ID);
    await browser.waitUntil(async () => (await readNotificationsSwitch(PLUGIN_ID)) === true, {
      timeout: 15000,
      timeoutMsg: "the notifications switch should default to on",
    });
    await capturePluginManualReview(CASE_ID, "notifications-switch-zh-CN-pixcode-light");
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 1400,
      height: 900,
    });
    await capturePluginManualReview(CASE_ID, "notifications-switch-en-US-pixcode-dark");
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });
    await browser.execute(
      (switchTestId, id) =>
        document
          .querySelector<HTMLElement>(`[data-testid="${switchTestId}"][data-plugin-id="${id}"]`)
          ?.click(),
      TID_EXTENSION_PERMISSIONS_NOTIFICATIONS,
      PLUGIN_ID,
    );
    await browser.waitUntil(async () => (await readNotificationsSwitch(PLUGIN_ID)) === false, {
      timeout: 15000,
      timeoutMsg: "the notifications switch should turn off",
    });
    await browser.waitUntil(
      async () => (await readPermissionActions(PLUGIN_ID)).includes("grants.notifications.off"),
      { timeout: 15000, timeoutMsg: "recent actions should show the switch change" },
    );
    await closeSettings();
    expect(await notify({})).toContain('E2E_JARVISHOST_NOTIFY ok {"shown":false,"reason":"muted"}');
    await openPluginManagementSettings();
    await openInstalledPluginSettingsDetail(PLUGIN_ID);
    await browser.execute(
      (switchTestId, id) =>
        document
          .querySelector<HTMLElement>(`[data-testid="${switchTestId}"][data-plugin-id="${id}"]`)
          ?.click(),
      TID_EXTENSION_PERMISSIONS_NOTIFICATIONS,
      PLUGIN_ID,
    );
    await browser.waitUntil(async () => (await readNotificationsSwitch(PLUGIN_ID)) === true, {
      timeout: 15000,
      timeoutMsg: "the notifications switch should turn back on",
    });
    await closeSettings();
    // Release both: pop up; the title is prefixed by the host plus the plug-in name, mute.
    expect(await notify({ view: "home" })).toContain('E2E_JARVISHOST_NOTIFY ok {"shown":true}');
    const recorded = await readRecordedNotifications();
    evidence.recordedNotifications = recorded;
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      title: `${PLUGIN}：E2E title`,
      body: "E2E body",
      silent: true,
    });
    // Followed by the second article: limit the current and not play.
    expect(await notify({})).toContain(
      'E2E_JARVISHOST_NOTIFY ok {"shown":false,"reason":"rate-limited"}',
    );
    expect(await readRecordedNotifications()).toHaveLength(1);
    // Click on the notification: Open the view declared by the plug-in (first switch to the startup page to prove that it was clicked to open).
    await openLauncher();
    const beforeClick = await readActiveSidePaneTab();
    evidence.activeTabBeforeClick = beforeClick;
    expect(beforeClick).not.toBe(`extension-view:${HOME_VIEW}`);
    await clickRecordedNotification(0);
    await browser.waitUntil(
      async () => (await readActiveSidePaneTab()) === `extension-view:${HOME_VIEW}`,
      { timeout: 15000, timeoutMsg: "clicking the notification should open the plugin view" },
    );
    evidence.notificationClickLog = await log.waitFor(
      (line) => line.includes("[extension-slots] notification click"),
      "the renderer should log the notification click",
    );
    expect(String(evidence.notificationClickLog)).toContain('"opened":true');
    evidence.notifyResults = await notifyResults();
    evidence.notificationLogs = (await log.lines()).filter(
      (line) => line.includes("notifications.show") || line.includes("show-extension-notification"),
    );
    // The log does not have a title or text.
    expect(JSON.stringify(evidence.notificationLogs)).not.toContain("E2E title");
    expect(JSON.stringify(evidence.notificationLogs)).not.toContain("E2E body");
    await setMainFocus(null);
  });

  // The following host behavior was previously asserted only by the sample plug-in use case PLM-JARVIS-1, 2 (Jarvis is an App-scoped view, stores data, requests full access).
  it("App scope view after upgrade, data directory after App restart, full access requested through grants.request", async function () {
    this.timeout(600000);
    requirePluginManualReview();

    // (h) Kill the extension process: the App scope view is rebuilt according to the new generation (new instance id), and the page is ready again.
    await clickNavItem(NAV_ITEM);
    const before = await waitForViewPane(
      HOME_VIEW,
      (item) => item.phase === "running" && item.displayed,
      "the app-scoped view should be open before the kill",
    );
    const pid = await readFixturePid();
    expect(pid).toBeGreaterThan(0);
    process.kill(pid!, "SIGKILL");
    const rebuilt = await waitForViewPane(
      HOME_VIEW,
      (item) => Number(item.gen) > Number(before.gen) && item.phase === "running",
      "the app-scoped view should be rebuilt by the new generation",
      90000,
    );
    evidence.appViewAfterKill = { before, rebuilt };
    expect(rebuilt.scope).toBe("app");
    expect(rebuilt.instance).not.toBe(before.instance);
    await waitForViewPage(
      HOME_VIEW,
      (page) => page.dataset.ready === "1",
      "the rebuilt app-scoped view page should be ready",
    );
    await capturePluginManualReview(CASE_ID, "app-view-after-kill-zh-CN-pixcode-light");

    // (i) H6: After restarting the App, the last data written in the dataPath is still there (the previous read during activation is equal to the count before restarting).
    const beforeRestart = parseDataLine(
      (await log.lines()).filter((line) => line.includes("E2E_JARVISHOST_DATA ")).at(-1) ?? "",
    );
    evidence.dataBeforeRestart = beforeRestart;
    expect(beforeRestart.count).toBeGreaterThanOrEqual(2);
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: () => log.mark(),
    });
    await prepareV4ConversationE2E();
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });
    const afterRestartLine = await log.waitFor(
      (line) => line.includes("E2E_JARVISHOST_DATA "),
      "the fixture should read its data after the App restarts",
      90000,
    );
    evidence.dataAfterRestart = afterRestartLine;
    expect(parseDataLine(afterRestartLine)).toEqual({
      previous: beforeRestart.count,
      count: beforeRestart.count + 1,
    });

    // (j) H12 + full access: Change the list to apply for sessions.fullAccess and "reload the extension" and then return to pending authorization; the view is
    // grants.request Ask the host to open the authorization dialog box and write a separate line for full access in the text; the file returned after confirmation includes full access.
    const manifestPath = join(fixtureHome(), PLUGIN, ".pixcode-plugin", "plugin.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
      extension: { grants: string[] };
    };
    manifest.extension.grants = ["sessions.fullAccess", "notifications"];
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const beforeReload = (await log.lines()).length;
    await reloadExtensionsFromCommandCenter();
    await browser.waitUntil(
      async () =>
        (await log.lines())
          .slice(beforeReload)
          .some((line) => line.includes(`[${PLUGIN_ID}] activated in`)),
      { timeout: 90000, interval: 500, timeoutMsg: "the fixture should activate after reloading" },
    );
    await clickNavItem(NAV_ITEM);
    const view = await waitForViewPane(
      HOME_VIEW,
      (item) => item.phase === "running" && item.displayed && Boolean(item.sandbox),
      "the view should be running after reloading",
      60000,
    );
    await waitForViewPage(HOME_VIEW, (page) => page.dataset.ready === "1", "view page ready");
    const grantLines = async () =>
      (await log.lines())
        .slice(beforeReload)
        .filter((line) => line.includes("E2E_JARVISHOST_GRANTS "));
    await callViewTool(view.sandbox ?? "", "requestGrants", {}, false);
    const fullDialog = await waitForDialog(
      TID_EXTENSION_GRANT_DIALOG,
      "grants.request should ask for full access",
    );
    evidence.fullAccessGrantDialog = fullDialog;
    expect(fullDialog).toContain(`允许「${PLUGIN}」读取和操作会话？`);
    expect(fullDialog).toContain("完全访问：插件可以把它项目里的会话切到完全访问");
    expect(fullDialog).toContain("系统通知");
    await capturePluginManualReview(CASE_ID, "grants-request-full-access-zh-CN-pixcode-light");
    await closeDialog(TID_EXTENSION_GRANT_DIALOG, true);
    await browser.waitUntil(async () => (await grantLines()).length === 1, {
      timeout: 15000,
      timeoutMsg: "grants.request should return after granting full access",
    });
    evidence.fullAccessGrantResult = (await grantLines())[0];
    expect((await grantLines())[0]).toContain(
      "E2E_JARVISHOST_GRANTS ok granted=sessions.fullAccess,notifications",
    );
  });
});
