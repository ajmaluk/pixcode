import { join } from "node:path";
import { PlatformChannels } from "@pixcode/shared";
import {
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_LOGIN_MENU_ITEM,
  TID_LOGIN_REGION_SWITCH,
  TID_LOGIN_TRIGGER,
  TID_LOGIN_USE_API_KEY_BUTTON,
  TID_LOGOUT_BUTTON,
  TID_OAUTH_LOGIN_BUTTON,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, waitForTestIdByDom } from "#e2e/helpers/desktop-app";
import { dismissOccupationOnboarding } from "#e2e/helpers/occupation-onboarding";
import { startElectronWindowRecording } from "#e2e/helpers/electron-window-recorder";

// The login portal that appears after exiting and before restarting; mutually exclusive with the startup screen.
const LOGIN_ENTRY_TEST_IDS = [
  TID_OAUTH_LOGIN_BUTTON,
  TID_LOGIN_USE_API_KEY_BUTTON,
  TID_LOGIN_TRIGGER,
];
const STARTUP_LOADING_TEST_ID = "root-startup-loading";

type LogoutGateState = {
  commands: string[];
  rejectRelaunch?: (error: Error) => void;
  original?: (...args: unknown[]) => unknown;
};

describe("AUTH-LOGOUT-GATE Log out to the login gate before restarting", () => {
  after(async () => {
    await restoreDesktopCommandHandler();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After confirming the exit, the login entrance will not be exposed until the restart. It will be restored after the restart fails.", async function () {
    this.timeout(180_000);
    const baseUrl = process.env.PIXCODE_E2E_OAUTH_RACE_URL;
    if (!baseUrl) throw new Error("Missing synthetic OAuth control-plane fixture");
    const openExternal = await browser.electron.mock("shell", "openExternal");
    await openExternal.mockResolvedValue(undefined);

    // Screen recording for manual review: only enabled when PIXCODE_E2E_RECORD_LOGOUT_GATE=1, and stays on key screens without affecting regular operations.
    const recording =
      process.env.PIXCODE_E2E_RECORD_LOGOUT_GATE === "1"
        ? await startElectronWindowRecording({
            browser,
            outputPath: join(
              process.env.PIXCODE_E2E_ARTIFACT_DIR!,
              "logout-relaunch-login-gate.webm",
            ),
            frameIntervalMs: 100,
          })
        : undefined;
    const holdForRecording = () => (recording ? browser.pause(2_000) : Promise.resolve());
    try {
      // 1. Real UI login in China, completed by real Host polling.
      await fetch(`${baseUrl}/__e2e/cn-ready`, { method: "POST" });
      await openLoginEntry();
      const region = await browser.$(`[data-testid="${TID_LOGIN_REGION_SWITCH}"]`);
      // zh-CN locale copy: the region switch label must match the localized text.
      if ((await region.getText()).includes("中国")) await region.click();
      await clickTestIdByDom(TID_OAUTH_LOGIN_BUTTON);
      await browser.waitUntil(
        async () =>
          (await (await fetch(`${baseUrl}/__e2e/status`)).json()).activeProvider === "zai_cn",
        { timeout: 10_000, timeoutMsg: "Login did not initiate the China-region init" },
      );
      await browser.waitUntil(
        async () => {
          await dismissOccupationOnboarding().catch(() => undefined);
          return (
            !(await isAnyVisible([TID_OAUTH_LOGIN_BUTTON, TID_LOGIN_USE_API_KEY_BUTTON])) &&
            (await isAnyVisible([TID_LOGIN_TRIGGER]))
          );
        },
        { timeout: 30_000, timeoutMsg: "Did not return to the workspace after login completed" },
      );
      // The structure error returned by the fixture interface will cause the workspace to partially collapse (e.find was reported because client/scenes returned the object in vain);
      // Screen recording and assertions should be based on the normal workspace. Wait for the scenes request in the recommended area to return and render two frames before checking again.
      await browser.waitUntil(
        async () =>
          (await (await fetch(`${baseUrl}/__e2e/status`)).json()).clientScenesRequests > 0,
        { timeout: 10_000, timeoutMsg: "Workspace did not request client/scenes" },
      );
      await browser.executeAsync((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      );
      expect(await hasSectionErrorBoundary()).toBe(false);
      await holdForRecording();

      // 2. Truncate real restart: RelaunchApp hangs until the test actively fails it; other commands are executed as usual.
      await browser.electron.execute((electron, channel) => {
        const handlers = (
          electron.ipcMain as unknown as {
            _invokeHandlers: Map<string, (...args: unknown[]) => unknown>;
          }
        )._invokeHandlers;
        const state: LogoutGateState = { commands: [], original: handlers.get(channel) };
        (globalThis as typeof globalThis & { __logoutGate?: LogoutGateState }).__logoutGate = state;
        electron.ipcMain.removeHandler(channel);
        electron.ipcMain.handle(channel, (event, command: string, ...rest: unknown[]) => {
          state.commands.push(command);
          if (command === "relaunchApp") {
            return new Promise((_resolve, reject) => {
              state.rejectRelaunch = reject;
            });
          }
          return state.original?.(event, command, ...rest);
        });
      }, PlatformChannels.ExecuteDesktopCommand);

      // 3. Frame-by-frame sampling: Any login entry appearing in any frame after confirming the exit will be recorded as a failure.
      await browser.execute(
        (ids, loadingId) => {
          const sampler = { sawLoginEntry: false, sawLoading: false, running: true };
          (window as unknown as { __logoutGateSampler: typeof sampler }).__logoutGateSampler =
            sampler;
          const visible = (id: string) =>
            Array.from(document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)).some(
              (element) => element.getBoundingClientRect().height > 0,
            );
          const tick = () => {
            if (!sampler.running) return;
            if (ids.some(visible)) sampler.sawLoginEntry = true;
            if (visible(loadingId)) sampler.sawLoading = true;
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        },
        [TID_OAUTH_LOGIN_BUTTON, TID_LOGIN_USE_API_KEY_BUTTON],
        STARTUP_LOADING_TEST_ID,
      );

      for (const trigger of await browser.$$(`[data-testid="${TID_LOGIN_TRIGGER}"]`)) {
        if (await trigger.isDisplayed()) {
          await trigger.click();
          break;
        }
      }
      await browser.$(`[data-testid="${TID_LOGOUT_BUTTON}"]`).click();
      await browser.$(`[data-testid="${TID_CONFIRM_DIALOG_CONFIRM}"]`).waitForDisplayed();
      await browser.$(`[data-testid="${TID_CONFIRM_DIALOG_CONFIRM}"]`).click();

      await browser.waitUntil(async () => (await readGateCommands()).includes("relaunchApp"), {
        timeout: 30_000,
        timeoutMsg: "RelaunchApp was not emitted after confirming quit",
      });
      await holdForRecording();
      // Wait two more frames to overwrite the rendering after the restart command was issued.
      await browser.executeAsync((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      );
      const sampled = await browser.execute(() => {
        const sampler = (
          window as unknown as {
            __logoutGateSampler: { sawLoginEntry: boolean; sawLoading: boolean; running: boolean };
          }
        ).__logoutGateSampler;
        sampler.running = false;
        return { sawLoginEntry: sampler.sawLoginEntry, sawLoading: sampler.sawLoading };
      });
      expect(sampled).toEqual({ sawLoginEntry: false, sawLoading: true });
      expect(await isAnyVisible(LOGIN_ENTRY_TEST_IDS)).toBe(false);
      expect(await isAnyVisible([STARTUP_LOADING_TEST_ID])).toBe(true);
      const commands = await readGateCommands();
      expect(commands.slice(commands.indexOf("clearCodingPlanWebviewStorage"))).toEqual([
        "clearCodingPlanWebviewStorage",
        "relaunchApp",
      ]);

      // 4. The restart command fails: the blocking state is lifted and the login portal is available again.
      await browser.electron.execute(() => {
        (
          globalThis as typeof globalThis & { __logoutGate?: LogoutGateState }
        ).__logoutGate?.rejectRelaunch?.(new Error("e2e relaunch failure"));
      });
      await browser.waitUntil(
        async () =>
          !(await isAnyVisible([STARTUP_LOADING_TEST_ID])) &&
          (await isAnyVisible(LOGIN_ENTRY_TEST_IDS)),
        {
          timeout: 10_000,
          timeoutMsg:
            "Still stuck on the splash screen after a failed relaunch, or the login entry is missing",
        },
      );
      await holdForRecording();
    } finally {
      await recording?.stop({ tailDurationMs: 1_000 });
    }
  });
});

async function openLoginEntry() {
  await browser.waitUntil(
    async () => {
      await dismissOccupationOnboarding().catch(() => undefined);
      return isAnyVisible([TID_OAUTH_LOGIN_BUTTON, TID_LOGIN_TRIGGER]);
    },
    { timeout: 60_000, timeoutMsg: "No login entry after startup" },
  );
  if (!(await isAnyVisible([TID_OAUTH_LOGIN_BUTTON]))) {
    for (const trigger of await browser.$$(`[data-testid="${TID_LOGIN_TRIGGER}"]`)) {
      if (await trigger.isDisplayed()) {
        await trigger.click();
        break;
      }
    }
    await clickTestIdByDom(TID_LOGIN_MENU_ITEM);
  }
  await waitForTestIdByDom(TID_OAUTH_LOGIN_BUTTON);
}

async function hasSectionErrorBoundary(): Promise<boolean> {
  return browser.execute(() =>
    /这块界面出了点问题|This section ran into a problem/u.test(document.body.innerText),
  );
}

async function isAnyVisible(ids: string[]): Promise<boolean> {
  return browser.execute(
    (testIds) =>
      testIds.some((id) =>
        Array.from(document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)).some(
          (element) => element.getBoundingClientRect().height > 0,
        ),
      ),
    ids,
  );
}

async function readGateCommands(): Promise<string[]> {
  return browser.electron.execute(
    () =>
      (globalThis as typeof globalThis & { __logoutGate?: LogoutGateState }).__logoutGate
        ?.commands ?? [],
  );
}

async function restoreDesktopCommandHandler() {
  await browser.electron.execute((electron, channel) => {
    const state = (globalThis as typeof globalThis & { __logoutGate?: LogoutGateState })
      .__logoutGate;
    if (!state?.original) return;
    electron.ipcMain.removeHandler(channel);
    electron.ipcMain.handle(
      channel,
      state.original as Parameters<typeof electron.ipcMain.handle>[1],
    );
    delete (globalThis as typeof globalThis & { __logoutGate?: LogoutGateState }).__logoutGate;
  }, PlatformChannels.ExecuteDesktopCommand);
}
