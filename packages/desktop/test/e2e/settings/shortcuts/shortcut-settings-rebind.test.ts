import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_SIDEBAR,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  waitForDefaultWorkspaceReady,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { sel } from "#e2e/helpers/selectors";

interface ShortcutSettingsShape {
  shortcutBindings?: Record<string, string[]>;
}

/**
 * Shortcut key settings E2E (spec docs/desktop/shortcut-settings-spec.md §10):
 * Record the new key position → place it on the disk → press the new key position on the main interface to take effect; conflicting combinations refuse to be saved and are marked red; keys in the IME combination do not trigger commands.
 */
describe("Shortcut key settings E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SC-01: After recording a new key position, place it on the disk. Press the new key position on the main interface to switch to the sidebar.", async function () {
    this.timeout(120_000);

    await waitForDefaultWorkspaceReady(30_000);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30_000);
    await openShortcutSettings();

    // Enter the toggleSidebar recording state, press the platform main modifier key + L
    await clickTestIdByDom("settings-shortcut-bind-toggleSidebar-0", {
      timeout: 15_000,
      timeoutMsg: "Shortcut list did not show the toggleSidebar row",
    });
    await dispatchShortcut("e", "KeyE");
    await browser.waitUntil(
      async () => {
        const settings = await readSettings();
        return settings.shortcutBindings?.toggleSidebar?.[0] === "CmdOrCtrl+e";
      },
      {
        timeout: 15_000,
        timeoutMsg: "The recorded new key binding was not written to setting.json",
      },
    );

    // Return to the main interface and press the new key to hide/reshow the sidebar.
    await backToWorkspace();
    await dispatchShortcut("e", "KeyE");
    await $(sel(TID_SIDEBAR)).waitForDisplayed({ reverse: true, timeout: 10_000 });
    await dispatchShortcut("e", "KeyE");
    await $(sel(TID_SIDEBAR)).waitForDisplayed({ timeout: 10_000 });
  });

  it("SC-02: Confirm twice after prompting for occupancy in the app; system reserved key is directly rejected and there is no confirmation entry", async function () {
    this.timeout(90_000);

    await openShortcutSettings();

    // Same as user scenario: search within task and change binding Ctrl+J - occupied by toggleTerminal by default.
    // (Do not move toggleSidebar: SC-03 depends on SC-01. It has been bound to Ctrl/Cmd+E)
    await clickTestIdByDom("settings-shortcut-bind-findInTask-0", {
      timeout: 15_000,
      timeoutMsg: "Shortcut list did not show the findInTask row",
    });
    await dispatchShortcut("j", "KeyJ");
    // The occupancy prompt is marked red + the "Still want to bind" confirmation button appears
    await $(sel("settings-shortcut-error-findInTask")).waitForDisplayed({ timeout: 10_000 });
    await $(sel("settings-shortcut-steal-findInTask")).waitForDisplayed({ timeout: 10_000 });

    // System reserved key (Ctrl+C): direct rejection, no secondary confirmation entry, no placement
    await dispatchShortcut("c", "KeyC");
    await browser.pause(300);
    const settingsAfterReserved = await readSettings();
    expect(settingsAfterReserved.shortcutBindings?.findInTask).toBeUndefined();

    // Return to the occupied group and confirm the tie-up for the second time
    await dispatchShortcut("j", "KeyJ");
    await $(sel("settings-shortcut-steal-findInTask")).waitForDisplayed({ timeout: 10_000 });
    await clickTestIdByDom("settings-shortcut-steal-findInTask", {
      timeout: 10_000,
      timeoutMsg: "The Bind anyway confirmation button did not appear",
    });

    // Grab and bind the disk: findInTask binds a new key, and the robbed toggleTerminal is cleared to "not set" (explicit empty array)
    await browser.waitUntil(
      async () => {
        const settings = await readSettings();
        return (
          settings.shortcutBindings?.findInTask?.[0] === "CmdOrCtrl+j" &&
          settings.shortcutBindings?.toggleTerminal?.length === 0
        );
      },
      {
        timeout: 15_000,
        timeoutMsg: "setting.json was not written as expected after confirming the forced rebind",
      },
    );

    // Escape cleans up possible remaining recording states
    await dispatchKey("Escape", "Escape", {});
  });

  it("SC-03: Keystrokes in IME combinations do not trigger shortcut commands", async function () {
    this.timeout(60_000);

    await backToWorkspace();
    await $(sel(TID_SIDEBAR)).waitForDisplayed({ timeout: 10_000 });

    // isComposing of Ctrl/Cmd+E should not hide the sidebar
    await dispatchShortcut("e", "KeyE", { isComposing: true });
    await browser.pause(800);
    expect(await $(sel(TID_SIDEBAR)).isDisplayed()).toBe(true);

    // Control: Ordinary events of the same form must be able to hide the sidebar (except that the dispatch method itself is invalid)
    await dispatchShortcut("e", "KeyE");
    await $(sel(TID_SIDEBAR)).waitForDisplayed({ reverse: true, timeout: 10_000 });
    await dispatchShortcut("e", "KeyE");
    await $(sel(TID_SIDEBAR)).waitForDisplayed({ timeout: 10_000 });
  });

  it("SC-10: Clear = unallocated, the original key is completely invalid and persistence does not fall back to the default", async function () {
    this.timeout(120_000);

    await openShortcutSettings();

    // After SC-01 toggleSidebar is tied to Cmd/Ctrl+E (with override entries); click trash = clear as unallocated
    await clickTestIdByDom("settings-shortcut-clear-toggleSidebar", {
      timeout: 15_000,
      timeoutMsg: "Shortcut list did not show the toggleSidebar clear button",
    });

    // The placement is an explicit empty array (no assignment semantics, no fallback to default binding)
    await browser.waitUntil(
      async () => {
        const settings = await readSettings();
        return settings.shortcutBindings?.toggleSidebar?.length === 0;
      },
      { timeout: 15_000, timeoutMsg: "Clearing did not write an explicit empty array" },
    );

    // kbd shows "unallocated" and the clear button is disabled because there is no key to clear.
    const kbdText = await $(sel("settings-shortcut-bind-toggleSidebar-unassigned")).getText();
    // zh-CN locale copy: the unassigned label matcher accepts the localized zh-CN text.
    expect(["未分配", "Unassigned"]).toContain(kbdText.trim());
    expect(await $(sel("settings-shortcut-clear-toggleSidebar")).isEnabled()).toBe(false);

    // Pressing the original key on the main interface no longer switches the sidebar (the effective table is empty and the command is completely invalid)
    await backToWorkspace();
    await $(sel(TID_SIDEBAR)).waitForDisplayed({ timeout: 10_000 });
    await dispatchShortcut("e", "KeyE");
    await browser.pause(800);
    expect(await $(sel(TID_SIDEBAR)).isDisplayed()).toBe(true);

    // Re-entering the settings page is still unallocated: overwriting the empty array persists and does not fall back to the default key position.
    await openShortcutSettings();
    const kbdTextAgain = await $(sel("settings-shortcut-bind-toggleSidebar-unassigned")).getText();
    expect(["未分配", "Unassigned"]).toContain(kbdTextAgain.trim());
  });
});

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

/** Press the main modifier key of the platform (mac=Meta, other=Ctrl) to send the synthesized keydown to the window (capture listener can receive it). */
async function dispatchShortcut(key: string, code: string, opts: { isComposing?: boolean } = {}) {
  const isMac = await browser.execute(() => /Mac|iPhone|iPad/.test(navigator.userAgent));
  await dispatchKey(key, code, {
    metaKey: isMac,
    ctrlKey: !isMac,
    isComposing: opts.isComposing ?? false,
  });
}

async function dispatchKey(
  key: string,
  code: string,
  modifiers: { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; isComposing?: boolean },
) {
  await browser.execute(
    (eventKey, eventCode, metaKey, ctrlKey, shiftKey, isComposing) => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: eventKey,
          code: eventCode,
          metaKey,
          ctrlKey,
          shiftKey,
          isComposing,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    key,
    code,
    modifiers.metaKey ?? false,
    modifiers.ctrlKey ?? false,
    modifiers.shiftKey ?? false,
    modifiers.isComposing ?? false,
  );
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
