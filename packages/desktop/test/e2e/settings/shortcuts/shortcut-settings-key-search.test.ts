import {
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  setCurrentElectronRendererContentSize,
  restoreElectronRendererContentSize,
  clickTestIdByDom,
  waitForDefaultWorkspaceReady,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { sel } from "#e2e/helpers/selectors";

/**
 * Shortcut key "Search by key combination" E2E (spec docs/desktop/shortcut-settings-spec.md §8/§10):
 * Armed state capture combination → Physically equivalent caliber filter command list → Clear to restore full power → No-hit empty state → Escape exits the armed state.
 */
describe("Shortcut keys Search E2E by key combination", () => {
  before(async () => {
    await waitForDefaultWorkspaceReady(30_000);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30_000);
    await openShortcutSettings();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SC-11: After arming, press the key combination to filter out the physically equivalent binding commands; restore the full amount after clearing", async function () {
    this.timeout(90_000);

    // Default binding CmdOrCtrl+k (openCommandCenter): After arming, press platform main modifier +K to hit.
    // After the recorder platform is normalized, the captured string is the same as the default string CmdOrCtrl+k - equivalent normalized path (win explicit
    // Mutual check of Ctrl default vs CmdOrCtrl products) is covered in single test, where end-to-end filtering behavior is verified.
    await clickTestIdByDom("settings-shortcut-key-search", {
      timeout: 15_000,
      timeoutMsg: "The search-by-shortcut button did not appear at the right end of the search box",
    });
    expect(await $(sel("settings-shortcut-key-search")).getAttribute("aria-pressed")).toBe("true");

    await dispatchShortcut("k", "KeyK");
    // Capture logo appears; list is filtered to commands bound to that combination (openCommandCenter is in, toggleSidebar is not)
    await $(sel("settings-shortcut-key-search-clear")).waitForDisplayed({ timeout: 10_000 });
    await $(sel("settings-shortcut-row-openCommandCenter")).waitForDisplayed({ timeout: 10_000 });
    expect(await $(sel("settings-shortcut-row-toggleSidebar")).isExisting()).toBe(false);

    // Restore the full list after clearing key filtering
    await clickTestIdByDom("settings-shortcut-key-search-clear", {
      timeout: 10_000,
      timeoutMsg: "The clear-captured-combination button did not appear",
    });
    await $(sel("settings-shortcut-row-toggleSidebar")).waitForDisplayed({ timeout: 10_000 });
    expect(await $(sel("settings-shortcut-row-openCommandCenter")).isExisting()).toBe(true);
  });

  it("SC-12: No-hit combination displays an empty state; Escape exits the armed state and no longer swallows keys.", async function () {
    this.timeout(60_000);

    await clickTestIdByDom("settings-shortcut-key-search", {
      timeout: 10_000,
      timeoutMsg: "The search-by-shortcut button did not appear at the right end of the search box",
    });
    // CmdOrCtrl+Shift+9 is not bound to any command → empty copy
    await dispatchShortcut("9", "Digit9", { shiftKey: true });
    await $(sel("settings-shortcut-search-empty")).waitForDisplayed({ timeout: 10_000 });
    expect(await $(sel("settings-shortcut-row-openCommandCenter")).isExisting()).toBe(false);

    // Clear the empty filter, re-arm and press Escape to exit (aria-pressed reset, list still exists)
    await clickTestIdByDom("settings-shortcut-key-search-clear", {
      timeout: 10_000,
      timeoutMsg: "The clear-captured-combination button did not appear",
    });
    await $(sel("settings-shortcut-row-openCommandCenter")).waitForDisplayed({ timeout: 10_000 });
    await clickTestIdByDom("settings-shortcut-key-search", { timeout: 10_000 });
    expect(await $(sel("settings-shortcut-key-search")).getAttribute("aria-pressed")).toBe("true");
    await dispatchKey("Escape", "Escape", {});
    await browser.pause(300);
    expect(await $(sel("settings-shortcut-key-search")).getAttribute("aria-pressed")).toBe("false");
    // The command line remains intact after exiting the armed state (Escape only exits capture, but does not leave filtering/listing)
    expect(await $(sel("settings-shortcut-row-openCommandCenter")).isDisplayed()).toBe(true);
  });
  it("SC-13: Dark and light themes with narrow screens keeping controls and long key combinations visible", async function () {
    this.timeout(90_000);
    const originalSize = await setCurrentElectronRendererContentSize(1100, 800);
    const originalMinimum = await browser.electron.execute((electron, windowId) => {
      const window = electron.BrowserWindow.fromId(windowId)!;
      const minimum = window.getMinimumSize();
      // Test the independent window to release the minimum width of the desktop and verify the shared settings component of the mobile phone width; restore at the end.
      window.setMinimumSize(0, 0);
      return minimum;
    }, originalSize.windowId);
    try {
      for (const theme of ["light", "dark"]) {
        await browser.execute((value) => {
          const actions = (
            window as typeof window & { __testActions?: { setTheme?: (theme: string) => void } }
          ).__testActions;
          if (!actions?.setTheme) throw new Error("missing setTheme action");
          actions.setTheme(value);
        }, theme);
        for (const width of [1100, 390]) {
          await setCurrentElectronRendererContentSize(width, 800);
          const search = await $(sel("settings-shortcut-search-input"));
          await search.waitForDisplayed();
          await browser.waitUntil(
            async () =>
              browser.execute(() => {
                const page = document.querySelector('[data-testid="settings-shortcuts-section"]')!;
                return page.scrollWidth <= page.clientWidth + 1;
              }),
            { timeout: 5000, timeoutMsg: "Shortcuts page overflows horizontally" },
          );
          const geometry = await browser.execute(() => {
            const input = document.querySelector('[data-testid="settings-shortcut-search-input"]')!;
            const row = document.querySelector(
              '[data-testid="settings-shortcut-row-toggleSidebar"]',
            )!;
            const edit = row.querySelector(
              '[data-testid="settings-shortcut-edit-toggleSidebar-0"]',
            )!;
            const clear = row.querySelector(
              '[data-testid="settings-shortcut-clear-toggleSidebar"]',
            )!;
            const style = getComputedStyle(input);
            return {
              keycaps: [...row.querySelectorAll("kbd")].map((keycap) => {
                const style = getComputedStyle(keycap);
                return {
                  background: style.backgroundColor,
                  height: keycap.getBoundingClientRect().height,
                  radius: style.borderRadius,
                };
              }),
              height: input.getBoundingClientRect().height,
              font: style.fontFamily,
              edit: edit.getBoundingClientRect().width,
              clear: clear.getBoundingClientRect().width,
              contained: [
                ...document.querySelectorAll('[data-testid^="settings-shortcut-row-"]'),
              ].every((commandRow) => {
                const bounds = commandRow.getBoundingClientRect();
                return [...commandRow.querySelectorAll("button, kbd")].every((el) => {
                  const r = el.getBoundingClientRect();
                  return r.left >= bounds.left && r.right <= bounds.right;
                });
              }),
            };
          });
          expect(geometry.keycaps.length).toBeGreaterThan(0);
          for (const keycap of geometry.keycaps) {
            expect(keycap.background).not.toBe("rgba(0, 0, 0, 0)");
            expect(keycap.height).toBe(16);
            expect(keycap.radius).toBe("6px");
          }
          expect(geometry.height).toBe(36);
          expect(geometry.font).not.toContain("mono");
          expect(geometry.edit).toBe(geometry.clear);
          expect(geometry.contained).toBe(true);
          await browser.saveScreenshot(`.e2e-artifacts/shortcut-settings-${theme}-${width}.png`);
        }
      }
    } finally {
      await browser.electron.execute(
        (electron, windowId, minimum) => {
          electron.BrowserWindow.fromId(windowId)?.setMinimumSize(minimum[0] ?? 0, minimum[1] ?? 0);
        },
        originalSize.windowId,
        originalMinimum,
      );
      await restoreElectronRendererContentSize(originalSize);
      await browser.execute(() =>
        (
          window as typeof window & { __testActions?: { setTheme?: (theme: string) => void } }
        ).__testActions?.setTheme?.("light"),
      );
    }
  });

  it("SC-14: Clear save to continue editing and restore defaults", async function () {
    this.timeout(60_000);
    await $(sel("settings-shortcut-clear-toggleSidebar")).click();
    await $(sel("settings-shortcut-bind-toggleSidebar-unassigned")).waitForDisplayed({
      timeout: 15000,
    });
    await browser.waitUntil(
      async () => $(sel("settings-shortcut-bind-toggleSidebar-unassigned")).isEnabled(),
      { timeout: 15000 },
    );
    await $(sel("settings-shortcut-bind-toggleSidebar-unassigned")).click();
    await dispatchKey("Backspace", "Backspace", {});
    await $(sel("settings-shortcut-bind-toggleSidebar-0")).waitForDisplayed({ timeout: 15000 });
    await browser.waitUntil(
      async () => $(sel("settings-shortcut-clear-toggleSidebar")).isEnabled(),
      { timeout: 15000 },
    );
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

/** Press the main modifier key of the platform (mac=Meta, other=Ctrl) to send the synthesized keydown to the window (capture listener can receive it). */
async function dispatchShortcut(key: string, code: string, opts: { shiftKey?: boolean } = {}) {
  const isMac = await browser.execute(() => /Mac|iPhone|iPad/.test(navigator.userAgent));
  await dispatchKey(key, code, {
    metaKey: isMac,
    ctrlKey: !isMac,
    shiftKey: opts.shiftKey ?? false,
  });
}

async function dispatchKey(
  key: string,
  code: string,
  modifiers: { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean },
) {
  await browser.execute(
    (eventKey, eventCode, metaKey, ctrlKey, shiftKey) => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: eventKey,
          code: eventCode,
          metaKey,
          ctrlKey,
          shiftKey,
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
  );
}
