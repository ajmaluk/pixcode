import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_SIDEBAR,
  TID_TASK_SETTINGS_BUTTON,
  TID_V4_COMPOSER_INPUT,
  TID_V4_SESSION_PANE,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  quitElectronAppGracefully,
  waitForDefaultWorkspaceReady,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { sel } from "#e2e/helpers/selectors";

interface ShortcutSettingsShape {
  shortcutBindings?: Record<string, string[]>;
}

/**
 * Shortcut keys set real keys E2E: browser.keys() uses the CDP real input pipeline (different from synthesizing KeyboardEvent,
 * Including the real sequence of modifier key pressing sequence, key release, etc.), covering the three scenarios reported by users:
 * 1. Can pure Shift combination (without Ctrl/Cmd/Alt) be recorded and take effect (SC-04);
 * 2. After recording the conflict, without pressing Escape, directly press the second combination to see if it is available (SC-05);
 * 3. When receiving an IME combination noise event in the recording state, press event.code to check the physical key recording (SC-06, synthetic event simulation).
 */
describe("Shortcut keys to set real keys E2E", () => {
  before(async () => {
    // Clean baseline: clear out any remaining shortcutBindings coverage from the previous round (SC-05/SC-08 relies on default bindings to create conflicts)
    await quitElectronAppGracefully();
    await writeSettings({
      lastWorkspaceSession: [
        { kind: "local", workspacePath: DEFAULT_WORKSPACE, workspacePurpose: "project" },
      ],
      lastActiveTabIndex: 0,
      shortcutBindings: {},
    });
    await browser.reloadSession();
    await waitForDefaultWorkspaceReady(30_000);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30_000);
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SC-04: Record pure Shift combination (Shift+F) with real keystrokes and take effect", async function () {
    this.timeout(120_000);

    await openShortcutSettings();
    await clickTestIdByDom("settings-shortcut-bind-toggleSidebar-0", {
      timeout: 15_000,
      timeoutMsg: "Shortcut list did not show the toggleSidebar row",
    });

    await realKeys(["Shift", "F"]);
    await browser.waitUntil(
      async () => {
        const settings = await readSettings();
        return settings.shortcutBindings?.toggleSidebar?.[0] === "Shift+f";
      },
      {
        timeout: 15_000,
        timeoutMsg:
          "The pure-Shift combination was not written to setting.json (recording failed or was rejected)",
      },
    );

    // Real keys on the main interface: Shift+F should switch the sidebar
    await backToWorkspace();
    await realKeys(["Shift", "F"]);
    await $(sel(TID_SIDEBAR)).waitForDisplayed({ reverse: true, timeout: 10_000 });
    await realKeys(["Shift", "F"]);
    await $(sel(TID_SIDEBAR)).waitForDisplayed({ timeout: 10_000 });
  });

  it("SC-05: Do not press Escape after real key conflict, enter the second combination directly", async function () {
    this.timeout(120_000);

    await openShortcutSettings();
    await clickTestIdByDom("settings-shortcut-bind-findInTask-0", {
      timeout: 15_000,
      timeoutMsg: "Shortcut list did not show the findInTask row",
    });

    // The first group: Ctrl+J is occupied by toggleTerminal by default → marked in red
    await realKeys(["Control", "j"]);
    await $(sel("settings-shortcut-error-findInTask")).waitForDisplayed({ timeout: 10_000 });

    // Group 2: Enter Ctrl+E directly without pressing Escape → the recording should be successful and exit the recording state
    await realKeys(["Control", "e"]);
    await browser.waitUntil(
      async () => {
        const settings = await readSettings();
        return settings.shortcutBindings?.findInTask?.[0] === "CmdOrCtrl+e";
      },
      {
        timeout: 15_000,
        timeoutMsg:
          "After the conflict, typing a second combination directly was not written to setting.json (recording did not continue)",
      },
    );
    await $(sel("settings-shortcut-error-findInTask")).waitForDisplayed({
      reverse: true,
      timeout: 5_000,
    });
  });

  it("SC-06: IME combining event (isComposing) is received in recording state and still recorded according to event.code", async function () {
    this.timeout(90_000);

    await openShortcutSettings();
    await clickTestIdByDom("settings-shortcut-bind-toggleSidePane-0", {
      timeout: 15_000,
      timeoutMsg: "Shortcut list did not show the toggleSidePane row",
    });

    // When the Chinese IME focus falls on an editable element, Shift+G will be swallowed into combined input, and only the isComposing tag is left in the event;
    // Recording is an explicit intention, the kernel should press event.code to check the physical key to record Shift+g
    await dispatchKey("Process", "KeyG", { shiftKey: true, isComposing: true });
    await browser.waitUntil(
      async () => {
        const settings = await readSettings();
        return settings.shortcutBindings?.toggleSidePane?.[0] === "Shift+g";
      },
      {
        timeout: 15_000,
        timeoutMsg: "The IME composition event was not recorded as Shift+g from event.code",
      },
    );
  });

  it("SC-07: Pure Shift+printable keys do not trigger commands or swallow characters in editable targets (CR-02)", async function () {
    this.timeout(120_000);

    await openShortcutSettings();
    await clickTestIdByDom("settings-shortcut-bind-toggleSidePane-0", {
      timeout: 15_000,
      timeoutMsg: "Shortcut list did not show the toggleSidePane row",
    });
    await realKeys(["Shift", "G"]);
    await browser.waitUntil(
      async () => {
        const settings = await readSettings();
        return settings.shortcutBindings?.toggleSidePane?.[0] === "Shift+g";
      },
      { timeout: 15_000, timeoutMsg: "The pure-Shift combination was not written to setting.json" },
    );

    await backToWorkspace();
    // Focus into the chat input box (contenteditable): Press Shift+G and you should enter a capital G.
    // And must not trigger toggleSidePane (the side panel remains retracted) - otherwise the user cannot type capital letters
    await clickTestIdByDom(TID_V4_COMPOSER_INPUT, {
      timeout: 15_000,
      timeoutMsg: "Chat input was not found",
    });
    await realKeys(["Shift", "G"]);

    await browser.waitUntil(
      async () => {
        const text = await $(sel(TID_V4_COMPOSER_INPUT)).getText();
        return text.includes("G");
      },
      {
        timeout: 10_000,
        timeoutMsg: "The Shift+G character was swallowed by the shortcut in an editable target",
      },
    );
    expect(await $(sel(TID_V4_SESSION_PANE)).isDisplayed()).toBe(false);
  });

  it("SC-08: After binding the default key of the menu channel, the original accelerator is removed, and the key only triggers the new owner (CR-03)", async function () {
    this.timeout(120_000);

    await openShortcutSettings();
    await clickTestIdByDom("settings-shortcut-bind-findInTask-0", {
      timeout: 15_000,
      timeoutMsg: "Shortcut list did not show the findInTask row",
    });

    // Ctrl+N is occupied by newTask (menu channel) by default → marked red + "still needs to be bound" to grab the binding
    await realKeys(["Control", "n"]);
    await $(sel("settings-shortcut-error-findInTask")).waitForDisplayed({ timeout: 10_000 });
    await clickTestIdByDom("settings-shortcut-steal-findInTask");
    await browser.waitUntil(
      async () => {
        const settings = await readSettings();
        return (
          settings.shortcutBindings?.findInTask?.[0] === "CmdOrCtrl+n" &&
          settings.shortcutBindings?.newTask?.length === 0
        );
      },
      {
        timeout: 15_000,
        timeoutMsg:
          "After the forced rebind, findInTask was not bound to CmdOrCtrl+n or newTask was not cleared to an explicit empty array",
      },
    );

    await backToWorkspace();
    const countWorkspaceItems = async () =>
      await browser.execute(
        () => document.querySelectorAll('[data-testid^="workspace-item-"]').length,
      );
    const before = await countWorkspaceItems();

    // Before repair: main side ?? fallback resurrects newTask's default accelerator, Ctrl+N triggers at the same time
    // Menu newTask (new task) and renderer findInTask (find pop-up window); only the latter is triggered after repair
    await realKeys(["Control", "n"]);
    await browser.waitUntil(async () => await $('[role="dialog"]').isExisting(), {
      timeout: 10_000,
      timeoutMsg: "Ctrl+N did not open the findInTask search dialog",
    });
    await browser.keys(["Escape"]);
    expect(await countWorkspaceItems()).toBe(before);
  });

  it("SC-09: composer scope rebinding - bare Enter line feed is not sent, CmdOrCtrl+Enter is sent (spec §12)", async function () {
    this.timeout(180_000);

    // The settings page records composerSend as CmdOrCtrl+Enter (real keystroke recorder)
    await openShortcutSettings();
    await clickTestIdByDom("settings-shortcut-bind-composerSend-0", {
      timeout: 15_000,
      timeoutMsg: "Shortcut list did not show the composerSend row",
    });
    await realKeys(["Control", "Enter"]);
    await browser.waitUntil(
      async () => {
        const settings = await readSettings();
        return settings.shortcutBindings?.composerSend?.[0] === "CmdOrCtrl+Enter";
      },
      { timeout: 15_000, timeoutMsg: "composerSend was not recorded as CmdOrCtrl+Enter" },
    );
    // Placement ≠ renderer The effective table has been refreshed: SettingsChanged broadcast has a sub-second asynchronous window,
    // The key to return to the main interface immediately will enter the old key window and be sent by mistake (which caused this use case to fail occasionally); explicitly wait for the window to pass.
    await new Promise((resolve) => setTimeout(resolve, 2_000));

    await backToWorkspace();
    await clickTestIdByDom(TID_V4_COMPOSER_INPUT, {
      timeout: 15_000,
      timeoutMsg: "Chat input was not found",
    });
    // Bugfix: clickTestIdByDom is JS element.click() and does not transfer focus to contenteditable;
    // When the focus is not on composer, the keys input will fail (this use case once misjudged "naked Enter swallowing the draft"). Explicit focus.
    await browser.execute((inputTestId) => {
      (document.querySelector(`[data-testid="${inputTestId}"]`) as HTMLElement | null)?.focus();
    }, TID_V4_COMPOSER_INPUT);
    await browser.keys("sc9");

    // Naked Enter: composerSend has been changed and tied away → go back to new line and do not send (the draft is retained)
    await realKeys(["Enter"]);
    await browser.waitUntil(
      async () => {
        const text = await $(sel(TID_V4_COMPOSER_INPUT)).getText();
        return text.includes("sc9");
      },
      {
        timeout: 10_000,
        timeoutMsg: "After rebinding, a bare Enter either sent accidentally or swallowed the draft",
      },
    );

    // CmdOrCtrl+Enter: Send after hit change → clear draft
    await realKeys(["Control", "Enter"]);
    await browser.waitUntil(
      async () => {
        const draft = await $(sel(TID_V4_COMPOSER_INPUT)).getText();
        return !draft.includes("sc9");
      },
      {
        timeout: 15_000,
        timeoutMsg: "CmdOrCtrl+Enter did not trigger send (the draft was not cleared)",
      },
    );
  });

  it("SC-10: All restores have a second confirmation by default - cancel retaining overwrites and confirm clearing (spec §12.4)", async function () {
    this.timeout(120_000);

    await openShortcutSettings();
    // The coverage left by the previous use case is still there, and the button is available; the global confirmation pop-up window (ConfirmDialogHost) pops up after clicking it.
    await clickTestIdByDom("settings-shortcut-reset-all", {
      timeout: 15_000,
      timeoutMsg: "The Restore all defaults button was not found",
    });
    await $(sel("confirm-dialog-confirm")).waitForDisplayed({ timeout: 10_000 });

    // Cancel (Esc): Overwrite hold
    await browser.keys(["Escape"]);
    await $(sel("confirm-dialog-confirm")).waitForDisplayed({ reverse: true, timeout: 10_000 });
    const settingsAfterCancel = await readSettings();
    expect(Object.keys(settingsAfterCancel.shortcutBindings ?? {}).length).toBeGreaterThan(0);

    // Click again and confirm: shortcutBindings is cleared and all commands return to the default bindings.
    await clickTestIdByDom("settings-shortcut-reset-all", {
      timeout: 15_000,
      timeoutMsg:
        "The Restore all defaults button was not found after the confirmation dialog closed",
    });
    await clickTestIdByDom("confirm-dialog-confirm", {
      timeout: 10_000,
      timeoutMsg: "The restore-defaults confirmation dialog did not appear",
    });
    await browser.waitUntil(
      async () => {
        const settings = await readSettings();
        return Object.keys(settings.shortcutBindings ?? {}).length === 0;
      },
      { timeout: 15_000, timeoutMsg: "shortcutBindings was not cleared after confirmation" },
    );
  });

  it("SC-11: The three keys on the toolbar have been converted into configurable commands - the list is visible, and the binding is changed to the disk (spec §12.6)", async function () {
    this.timeout(120_000);

    await openShortcutSettings();
    // Three toolbar commands appear in the list (data-driven, with "global" scope annotation)
    for (const commandId of ["openModelMenu", "cycleSessionMode", "cycleThoughtLevel"]) {
      await clickTestIdByDom(`settings-shortcut-bind-${commandId}-0`, {
        timeout: 15_000,
        timeoutMsg: `Shortcut list did not show the ${commandId} row`,
      });
      // After entering the recording state, Escape cancels and keeps the loop continuing.
      await realKeys(["Escape"]);
    }

    // Change the binding of openModelMenu to Ctrl+Shift+Y: the recorder platform on win will output "CmdOrCtrl+Shift+y"
    // (Note that Ctrl+Y cannot be selected - redo "CmdOrCtrl+y" that will hit the blacklist after normalization will be rejected)
    await clickTestIdByDom("settings-shortcut-bind-openModelMenu-0", {
      timeout: 15_000,
      timeoutMsg: "The openModelMenu binding entry was not found",
    });
    await realKeys(["Control", "Shift", "y"]);
    await browser.waitUntil(
      async () => {
        const settings = await readSettings();
        return settings.shortcutBindings?.openModelMenu?.[0] === "CmdOrCtrl+Shift+y";
      },
      { timeout: 15_000, timeoutMsg: "openModelMenu was not recorded as CmdOrCtrl+Shift+y" },
    );
  });
});

/** Real keystrokes perceived by the platform's primary modifier keys (Command for macOS). */
async function realKeys(keys: string[]) {
  const isMac = await browser.execute(() => /Mac|iPhone|iPad/.test(navigator.userAgent));
  const mapped = keys.map((key) => (key === "Control" && isMac ? "Command" : key));
  await browser.keys(mapped as never);
}

/** Synthesize keydown straight window (SC-06 simulates IME noise event form). */
async function dispatchKey(
  key: string,
  code: string,
  modifiers: { shiftKey?: boolean; isComposing?: boolean },
) {
  await browser.execute(
    (eventKey, eventCode, shiftKey, isComposing) => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: eventKey,
          code: eventCode,
          shiftKey,
          isComposing,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    key,
    code,
    modifiers.shiftKey ?? false,
    modifiers.isComposing ?? false,
  );
}

async function openShortcutSettings() {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "Settings entry button was not found",
  });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15_000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "shortcuts"), {
    timeout: 15_000,
    timeoutMsg: "Settings page did not show the Shortcuts section entry",
  });
}

async function backToWorkspace() {
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "Settings page did not show the back button",
  });
}

async function writeSettings(patch: Record<string, unknown>) {
  const settingsFile = join(getE2EAppDataPaths().appDataDir, "setting.json");
  await mkdir(join(getE2EAppDataPaths().appDataDir), { recursive: true });
  const current = await readSettings();
  await writeFile(settingsFile, JSON.stringify({ ...current, ...patch }, null, 2), "utf-8");
}

async function readSettings(): Promise<ShortcutSettingsShape> {
  try {
    return JSON.parse(
      await readFile(join(getE2EAppDataPaths().appDataDir, "setting.json"), "utf-8"),
    ) as ShortcutSettingsShape;
  } catch {
    return {};
  }
}
