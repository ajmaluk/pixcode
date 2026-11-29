import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_LOGIN_TRIGGER,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_SIDE_PANE_TOGGLE,
  TID_TASK_SETTINGS_BUTTON,
  TID_TERMINAL_TOGGLE,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// MODE-01/02/03: Only operates the application UI and local PTY, and does not send model requests.
describe("Office and Programming Mode M1", () => {
  let telemetryFetch: Awaited<ReturnType<typeof browser.electron.mock>>;
  before(async () => {
    await prepareV4ConversationE2E({ skipProvider: true });
    await switchMode("coding");
    telemetryFetch = await browser.electron.mock("net", "fetch");
    await telemetryFetch.mockResolvedValue({ ok: true, status: 204 });
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("MODE-01 settings page and avatar menu share preferences, retained after refreshing", async () => {
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
    await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).waitForDisplayed();
    // The interface mode has been moved to general settings and renamed office. The old appearance/general assertion cannot enter the interaction under test.
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "general"));
    // zh-CN locale copy: mode selectors, onboarding actions, and menu labels are asserted against the zh-CN UI.
    const select = '[role="combobox"][aria-label="界面模式"]';
    await $(select).waitForDisplayed();
    await $(select).click();
    await clickText('[role="option"]', "办公模式");
    await waitForMode("office");
    await assertSwitches([
      { event_region: "app.setting", previous_ui_mode: "code", ui_mode: "work" },
    ]);
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
    await switchMode("coding");
    await switchMode("coding"); // Reselecting the same value does not generate a switching event.
    await browser.refresh();
    await $(`[data-testid="${TID_LOGIN_TRIGGER}"]`).waitForDisplayed({ timeout: 30000 });
    await waitForMode("coding");
    expect(await $(`[data-testid="${TID_TERMINAL_TOGGLE}"]`).isExisting()).toBe(true);
    const switches = [
      { event_region: "app.setting", previous_ui_mode: "code", ui_mode: "work" },
      { event_region: "app.profile", previous_ui_mode: "work", ui_mode: "code" },
    ];
    await assertSwitches(switches); // Refresh recovery preferences without back-reporting.

    const openModePage = async () => {
      await browser.keys([process.platform === "darwin" ? "Meta" : "Control", "Shift", "o"]);
      await $('[data-testid="onboarding-page"]').waitForDisplayed();
      await clickText('[data-testid="onboarding-page"] button', "下一步");
      await clickText('[data-testid="onboarding-page"] button[aria-pressed] span', "办公模式");
    };
    await openModePage();
    await browser.keys("Escape");
    await $('[data-testid="onboarding-page"]').waitForExist({ reverse: true });
    await waitForMode("coding");
    await assertSwitches(switches); // Card drafting and closing do not change the actual interface mode.

    await openModePage();
    await clickText('[data-testid="onboarding-page"] button', "下一步");
    await assertSwitches(switches);
    // Skipping the preference page follows the existing semantics: the interface mode selected on the previous page is still applied.
    await clickText('[data-testid="onboarding-page"] button', "跳过");
    await $('[data-testid="onboarding-page"]').waitForExist({ reverse: true });
    await waitForMode("office");
    const appliedSwitches = [
      ...switches,
      { event_region: "app.onboarding", previous_ui_mode: "code", ui_mode: "work" },
    ];
    await assertSwitches(appliedSwitches);

    const toggleByShortcut = () =>
      browser.keys([process.platform === "darwin" ? "Meta" : "Control", "Shift", "u"]);
    // Although the shortcut keys are handled by the resident boot component, they are not the three UI entries and cannot be mistakenly attributed to app.onboarding.
    await toggleByShortcut();
    await waitForMode("coding");
    await assertSwitches(appliedSwitches);
    await openModePage();
    await toggleByShortcut();
    await waitForMode("office");
    await clickText('[data-testid="onboarding-page"] button', "下一步");
    await clickText('[data-testid="onboarding-page"] button', "跳过");
    await $('[data-testid="onboarding-page"]').waitForExist({ reverse: true });
    await assertSwitches(appliedSwitches); // The shortcut key has been applied to the mode, and the same value is submitted without supplementary reporting.
    await switchMode("coding");
    await assertSwitches([
      ...appliedSwitches,
      { event_region: "app.profile", previous_ui_mode: "work", ui_mode: "code" },
    ]);
  });

  it("MODE-02/03 Hide newly created entries and keep open review, terminal and PTY", async () => {
    await switchMode("office");
    await clickTestIdByDom(TID_SIDE_PANE_TOGGLE);
    await $('[data-side-pane-open-tab-item="browser"]').waitForDisplayed();
    expect(await $('[data-side-pane-open-tab-item="review"]').isExisting()).toBe(false);
    expect(await $('[data-side-pane-open-tab-item="terminal"]').isExisting()).toBe(false);
    expect(await $(`[data-testid="${TID_TERMINAL_TOGGLE}"]`).isExisting()).toBe(false);

    await switchMode("coding");
    await $('[data-side-pane-open-tab-item="review"]').click();
    await $('[data-side-pane-tab-id="git"]').waitForDisplayed();
    await $("[data-side-pane-add-tab-trigger]").click();
    await $('[data-state="active"] [data-side-pane-open-tab-item="terminal"]').click();
    await $('[data-side-pane-tab-id^="terminal:"]').waitForDisplayed();
    await clickTestIdByDom(TID_TERMINAL_TOGGLE);
    await browser.waitUntil(async () => (await terminalHeight()) > 50);
    const before = await readTabs();
    const terminalId = before.find((tab) => tab.id.startsWith("terminal:"))!.id;

    await switchMode("office");
    expect(await readTabs()).toEqual(before);
    expect(await terminalHeight()).toBeGreaterThan(50);
    expect(await $(`[data-testid="${TID_TERMINAL_TOGGLE}"]`).isExisting()).toBe(false);
    expect(await $('button[aria-label="新建终端"]').isExisting()).toBe(false);
    await $("[data-side-pane-add-tab-trigger]").click();
    expect(
      await $('[data-state="active"] [data-side-pane-open-tab-item="terminal"]').isExisting(),
    ).toBe(false);
    expect(await visibleTexts('[role="menuitem"]')).not.toContain("审查");
    await $(`[data-side-pane-tab-id="${terminalId}"]`).click();

    const terminalInput = $("[data-workspace-side-frame] .xterm-helper-textarea");
    await terminalInput.waitForExist();
    // During cold start, textarea appears before terminal.create is completed; wait for the shell prompt before typing to avoid commands being discarded.
    await browser.waitUntil(async () =>
      browser.execute(() =>
        [...document.querySelectorAll("[data-workspace-side-frame] .xterm-rows > div")].some(
          (row) => /[%$#>]\s*$/.test(row.textContent ?? ""),
        ),
      ),
    );
    // The input textarea of ​​xterm is at a negative z-index and cannot be used as a real click target; focus is verified after clicking on a visible terminal.
    await $("[data-workspace-side-frame] .xterm-screen").click();
    await browser.waitUntil(async () => terminalInput.isFocused());
    await browser.keys("printf 'MODE_%s\\n' PTY_ALIVE");
    await browser.keys("Enter");
    try {
      await browser.waitUntil(async () =>
        browser.execute(() =>
          [...document.querySelectorAll("[data-workspace-side-frame] .xterm-rows > div")].some(
            (row) => row.textContent?.trim() === "MODE_PTY_ALIVE",
          ),
        ),
      );
    } finally {
      const artifactDir = join(process.cwd(), ".e2e-artifacts", "general-coding-mode");
      await mkdir(artifactDir, { recursive: true });
      await browser.saveScreenshot(join(artifactDir, "general-mode-pty.png"));
    }

    await browser.execute(() =>
      document.querySelector<HTMLElement>('[data-side-pane-tab-id="git"]')!.click(),
    );
    await browser.waitUntil(
      async () => (await readTabs()).find((tab) => tab.id === "git")?.active === true,
    );
    await switchMode("coding");
    await switchMode("office");
    expect((await readTabs()).find((tab) => tab.id === "git")?.active).toBe(true);
    expect((await readTabs()).map((tab) => tab.id)).toContain(terminalId);

    await browser.execute((id) => {
      const tab = [...document.querySelectorAll<HTMLElement>("[data-side-pane-tab-id]")].find(
        (item) => item.dataset.sidePaneTabId === id,
      );
      tab?.querySelector<HTMLButtonElement>("button")?.click();
    }, terminalId);
    await browser.waitUntil(async () => !(await readTabs()).some((tab) => tab.id === terminalId));
    expect((await readTabs()).find((tab) => tab.id === "git")?.active).toBe(true);
  });

  async function readSwitches(): Promise<Array<Record<string, string>>> {
    await telemetryFetch.update();
    return telemetryFetch.mock.calls.flatMap((call) => {
      const [url, init] = call as [unknown, { body?: string } | undefined];
      if (!String(url).includes("/event/report") || !init?.body) return [];
      const event = JSON.parse(init.body);
      if (event.element_name !== "ui_mode_switch") return [];
      return [
        {
          ...event.event_extra_detail,
          event_region: event.event_region,
          event_type: event.event_type,
        },
      ];
    });
  }

  async function assertSwitches(expected: Array<Record<string, string>>) {
    await browser.waitUntil(async () => (await readSwitches()).length >= expected.length, {
      timeout: 15000,
      timeoutMsg: "ui_mode_switch did not reach the final reporting boundary",
    });
    expect(await readSwitches()).toEqual(expected.map((event) => ({ ...event, event_type: "ck" })));
  }
});

async function switchMode(mode: "office" | "coding") {
  // The old menu layer remains during Radix's exit animation; wait for it to unload to avoid the next click being treated as closing the old layer.
  await browser.waitUntil(
    async () => !(await $('[data-slot="dropdown-menu-content"]').isExisting()),
  );
  await $(`[data-testid="${TID_LOGIN_TRIGGER}"]`).waitForDisplayed();
  await $(`[data-testid="${TID_LOGIN_TRIGGER}"]`).click();
  await clickText('[role="menuitem"]', "界面模式");
  await clickText('[role="menuitemradio"]', mode === "office" ? "办公模式" : "编程模式");
  await browser.keys("Escape");
  await waitForMode(mode);
  await browser.waitUntil(
    async () =>
      (await $(`[data-testid="${TID_LOGIN_TRIGGER}"]`).getAttribute("aria-expanded")) === "false",
  );
}

async function clickText(selector: string, text: string) {
  try {
    await browser.waitUntil(
      async () =>
        browser.execute(
          (query, label) => {
            const element = [...document.querySelectorAll<HTMLElement>(query)].find(
              (item) =>
                item.getBoundingClientRect().width > 0 && item.textContent?.trim() === label,
            );
            if (!element) return false;
            element.click();
            return true;
          },
          selector,
          text,
        ),
      { timeout: 10000, timeoutMsg: `Not found: ${text}` },
    );
  } catch (error) {
    const diagnostic = await browser.execute(() => ({
      trigger: document.querySelector('[data-testid="login-trigger"]')?.outerHTML,
      menus: [...document.querySelectorAll('[role*="menu"]')].map((item) => ({
        role: item.getAttribute("role"),
        text: item.textContent,
        state: item.getAttribute("data-state"),
        rect: item.getBoundingClientRect().toJSON(),
      })),
      bodyPointerEvents: document.body.style.pointerEvents,
    }));
    throw new Error(`${String(error)}; UI=${JSON.stringify(diagnostic)}`);
  }
}

async function waitForMode(mode: string) {
  await browser.waitUntil(async () =>
    browser.execute(
      (expected) => localStorage.getItem("pixcode-interface-mode") === expected,
      mode,
    ),
  );
}

async function readTabs() {
  return browser.execute(() =>
    [...document.querySelectorAll<HTMLElement>("[data-side-pane-tab-id]")].map((tab) => ({
      id: tab.dataset.sidePaneTabId!,
      active: tab.dataset.state === "active",
    })),
  );
}

async function terminalHeight() {
  return browser.execute(
    () =>
      document.querySelector("[data-workspace-terminal-frame]")?.getBoundingClientRect().height ??
      0,
  );
}

async function visibleTexts(selector: string) {
  return browser.execute(
    (query) =>
      [...document.querySelectorAll<HTMLElement>(query)]
        .filter((item) => item.getBoundingClientRect().width > 0)
        .map((item) => item.textContent?.trim()),
    selector,
  );
}
