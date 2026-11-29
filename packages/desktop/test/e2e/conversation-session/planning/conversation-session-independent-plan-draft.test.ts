import {
  TID_CHAT_MODE_SELECT_TRIGGER,
  TID_CHAT_MODE_SELECT_ITEM,
  TID_V4_COMPOSER_INPUT,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  switchV4Mode,
  getV4ModelConfig,
} from "#e2e/helpers/v4-conversation";
import { getUpstreamRequestRecordCount } from "#e2e/helpers/conversation-session-network";

describe("Todo151 independent plan draft", () => {
  after(async () => {
    await clearAppData();
  });
  it("PLAN151-01: Plan is independent of permissions. The whole button only clears the mark and does not trigger a request.", async () => {
    try {
      await prepareV4ConversationE2E();
    } catch (error) {
      // New users may enter the career boot first; only the boot that has been confirmed to be visible will be processed, and other initialization failures will not be swallowed.
      const onboarding = $('[data-testid="onboarding-page"]');
      if (!(await onboarding.isDisplayed())) throw error;
      for (let step = 0; step < 3 && (await onboarding.isDisplayed()); step++) {
        const previous = await onboarding.getText();
        const buttons = await onboarding.$$("button");
        for (const button of buttons) {
          // The Chinese alternative below matches the zh-CN locale resource.
          if (/^(Skip|跳过)$/.test(await button.getText())) {
            await button.click();
            break;
          }
        }
        await browser.waitUntil(async () =>
          browser.execute((previousText) => {
            const page = document.querySelector('[data-testid="onboarding-page"]');
            return !page || (page as HTMLElement).innerText !== previousText;
          }, previous),
        );
      }
      await prepareV4ConversationE2E();
    }
    await switchV4Mode("yolo");
    const before = await getUpstreamRequestRecordCount();
    await $(`[data-testid="${TID_CHAT_MODE_SELECT_TRIGGER}"]`).click();
    const plan = $(`[data-testid="${testId(TID_CHAT_MODE_SELECT_ITEM, "plan")}"]`);
    await plan.waitForDisplayed();
    expect(await plan.getText()).toMatch(/编辑前先出计划。|Plan before editing\./);
    expect(await plan.getAttribute("role")).toBe("menuitemcheckbox");
    await plan.click();
    const marker = $('[data-testid="v4-composer-plan-marker"]');
    await marker.waitForDisplayed();
    expect((await getV4ModelConfig()).mode).toBe("yolo");
    // The draft update ends before the menu closing animation; after the old menu is uninstalled, open the permission menu again.
    await plan.waitForExist({ reverse: true });
    await $(`[data-testid="${TID_CHAT_MODE_SELECT_TRIGGER}"]`).click();
    await plan.waitForDisplayed();
    expect(await plan.getAttribute("aria-checked")).toBe("true");
    await plan.click();
    await marker.waitForExist({ reverse: true });
    expect((await getV4ModelConfig()).mode).toBe("yolo");
    expect(await getUpstreamRequestRecordCount()).toBe(before);
    await plan.waitForExist({ reverse: true });
    await $(`[data-testid="${TID_CHAT_MODE_SELECT_TRIGGER}"]`).click();
    await plan.waitForDisplayed();
    expect(await plan.getAttribute("aria-checked")).toBe("false");
    await plan.click();
    await marker.waitForDisplayed();
    await plan.waitForExist({ reverse: true });
    // Edit has been removed from the New Permissions menu; verifying Plan with optional Confirm Before Changes is independent of Permissions.
    await switchV4Mode("build");
    expect((await getV4ModelConfig()).mode).toBe("build");
    expect(await marker.isDisplayed()).toBe(true);
    const button = marker.$("button");
    const divider = marker.$('[role="separator"]');
    expect(await divider.getSize("height")).toBe(12);
    expect(await button.getSize("height")).toBe(
      await $(`[data-testid="${TID_CHAT_MODE_SELECT_TRIGGER}"]`).getSize("height"),
    );
    // Leave the Tooltip safe area of ​​the adjacent menu first to prevent WebDriver from staying in the transition area of ​​the old prompt in a single jump.
    await $(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`).moveTo();
    await browser.waitUntil(async () =>
      browser.execute(() => !document.querySelector('[data-slot="tooltip-content"]')),
    );
    expect(await button.$("svg.lucide-lightbulb").isDisplayed()).toBe(true);
    expect(await button.$("svg.lucide-x").isDisplayed()).toBe(false);
    await button.moveTo();
    // Radix's role=tooltip is accessibility copy; asserts the content layer that the user actually sees.
    await browser.waitUntil(
      async () => {
        for (const tooltip of await $$('[data-slot="tooltip-content"]')) {
          if (
            (await tooltip.isDisplayed()) &&
            /取消下一次提交的计划模式|Remove Plan from the next submission/.test(
              await tooltip.getText(),
            )
          )
            return true;
        }
        return false;
      },
      { timeoutMsg: "Plan close hint was not shown" },
    );
    expect(await button.$("svg.lucide-lightbulb").isDisplayed()).toBe(false);
    expect(await button.$("svg.lucide-x").isDisplayed()).toBe(true);
    for (const width of [1280, 980, 740, 520, 390]) {
      await browser.electron.execute(async (electron, viewportWidth) => {
        const target = electron.BrowserWindow.getAllWindows().find(
          (window) => !window.isDestroyed() && window.isVisible(),
        )!;
        if (!target.webContents.debugger.isAttached()) target.webContents.debugger.attach("1.3");
        await target.webContents.debugger.sendCommand("Emulation.setDeviceMetricsOverride", {
          width: viewportWidth,
          height: 844,
          deviceScaleFactor: 1,
          mobile: false,
        });
      }, width);
      for (const theme of ["pixcode-light", "pixcode-dark"]) {
        await browser.execute((value) => {
          (
            window as unknown as { __testActions: { setTheme(theme: string): void } }
          ).__testActions.setTheme(value);
        }, theme);
        await browser.waitUntil(async () =>
          browser.execute((expected) => window.innerWidth === expected, width),
        );
        await marker.waitForDisplayed();
        expect(await divider.getSize("height")).toBe(12);
        const modeButton = $(`[data-testid="${TID_CHAT_MODE_SELECT_TRIGGER}"]`);
        if (width === 390) {
          expect(await button.$("span").isDisplayed()).toBe(false);
          expect(await button.getSize()).toEqual({ width: 28, height: 28 });
          expect(await modeButton.getSize()).toEqual({ width: 28, height: 28 });
        } else if (width === 1280) {
          expect(await button.$("span").isDisplayed()).toBe(true);
          expect(await button.getSize("width")).toBeGreaterThan(28);
        }
        const groupsSeparated = await browser.execute(() => {
          const left = document
            .querySelector("[data-composer-leading-content]")!
            .getBoundingClientRect();
          const right = document
            .querySelector("[data-composer-trailing-actions]")!
            .getBoundingClientRect();
          return right.left >= left.right + 11 && Math.abs(right.bottom - left.bottom) <= 1;
        });
        expect(groupsSeparated).toBe(true);
        await browser.saveScreenshot(`.e2e-artifacts/plan-marker-${width}-${theme}.png`);
      }
    }
    await browser.electron.execute(async (electron) => {
      const target = electron.BrowserWindow.getAllWindows().find(
        (window) => !window.isDestroyed() && window.isVisible(),
      )!;
      await target.webContents.debugger.sendCommand("Emulation.clearDeviceMetricsOverride");
    });
    // The clickable text area must also be closed to avoid returning to a style where only the trailing cross is clickable.
    await button.$("span").click();
    await marker.waitForExist({ reverse: true });
    expect((await getV4ModelConfig()).mode).toBe("build");
    expect(await getUpstreamRequestRecordCount()).toBe(before);
  });
});
