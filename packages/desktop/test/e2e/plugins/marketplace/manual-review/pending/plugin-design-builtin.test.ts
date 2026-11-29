import type { Server } from "node:http";
import {
  TID_BROWSER_DESIGN_TOOLBAR,
  TID_BROWSER_ELEMENT_PICKER_BUTTON,
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_SIDE_PANE_TOGGLE,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import { openFirstBrowserTab, readBrowserTabIds } from "#e2e/helpers/browser-side-pane";
import {
  closeFixtureServer,
  guestEval,
  navigateBrowser,
  selectGuestElement,
  startFixtureServer,
  waitForElementTokens,
} from "#e2e/helpers/browser-design-mode";
import {
  capturePluginManualReview,
  clickPluginControl,
  getPluginList,
  openPluginSettings,
  requirePluginManualReview,
  setPluginEnabledThroughUi,
  setPluginPresentation,
  waitForPluginCard,
  waitForPluginControl,
} from "#e2e/helpers/plugin-management-lifecycle";

const DESIGN_ID = "design@pixcode-plugins-official";
const DIALOG = '[data-testid="browser-design-plugin-required"]';
let server: Server | null = null;
let origin = "";

describe("PLM-DESIGN-001 Design is closed by default and selected element installation guide", () => {
  before(async () => {
    ({ server, origin } = await startFixtureServer((_request, response) => {
      response.setHeader("content-type", "text/html; charset=utf-8");
      response.end(
        '<!doctype html><html data-pixcode-design><title>E2E Design gate</title><body><button id="target">E2E_DESIGN_TARGET</button></body></html>',
      );
    }));
  });
  after(async () => {
    await closeFixtureServer(server);
    await clearAppData();
  });

  it("When it is not enabled, it prompts and does not click. Cancel without jumping. After confirming to enter the Design details and enable it, you can click it.", async function () {
    this.timeout(240_000);
    requirePluginManualReview();
    await prepareV4ConversationE2E();
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1280,
      height: 900,
    });
    const design = (await getPluginList()).plugins.find((plugin) => plugin.id === DESIGN_ID);
    expect(design?.enabled).toBe(false);
    await openFirstBrowserTab();
    const [tabId] = await readBrowserTabIds();
    if (!tabId) throw new Error("Missing Browser tab");
    await navigateBrowser(origin, "E2E Design gate", origin);
    await clickTestIdByDom(TID_BROWSER_ELEMENT_PICKER_BUTTON);
    await $(DIALOG).waitForDisplayed();
    expect(
      await $(`[data-testid="${TID_BROWSER_ELEMENT_PICKER_BUTTON}"]`).getAttribute("aria-pressed"),
    ).toBe("false");
    expect(await $(`[data-testid="${TID_BROWSER_DESIGN_TOOLBAR}"]`).isExisting()).toBe(false);
    await capturePluginManualReview("PLM-DESIGN-001", "design-required-dialog-zh-light");
    await browser.keys("Escape");
    await $(DIALOG).waitForDisplayed({ reverse: true });
    expect(
      await $(`[data-testid="${TID_BROWSER_ELEMENT_PICKER_BUTTON}"]`).getAttribute("aria-pressed"),
    ).toBe("false");
    await clickTestIdByDom(TID_BROWSER_ELEMENT_PICKER_BUTTON);
    await $(DIALOG).waitForDisplayed();
    await guestEval(origin, 'history.pushState({}, "", "/next")');
    await $(DIALOG).waitForDisplayed({ reverse: true });
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 1280,
      height: 900,
    });
    await clickTestIdByDom(TID_BROWSER_ELEMENT_PICKER_BUTTON);
    await $(DIALOG).waitForDisplayed();
    await capturePluginManualReview("PLM-DESIGN-001", "design-required-dialog-en-dark");
    await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM);
    await waitForPluginControl("plugin-store-detail", { pluginId: DESIGN_ID }, 60_000);
    await capturePluginManualReview("PLM-DESIGN-001", "design-install-page");
    expect((await getPluginList()).plugins.find((plugin) => plugin.id === DESIGN_ID)?.enabled).toBe(
      false,
    );
    await setPluginEnabledThroughUi(DESIGN_ID, true);
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await prepareV4ConversationE2E({ skipProvider: true });
    if (!(await $(`[data-side-pane-tab-id="${tabId}"]`).isDisplayed())) {
      await clickTestIdByDom(TID_SIDE_PANE_TOGGLE);
    }
    // The tab page contains a close button; no coordinate click is required during the expansion animation, and the positioned tab is directly activated to avoid hitting the sub-button.
    const activated = await browser.execute((id) => {
      const tab = document.querySelector<HTMLElement>(`[data-side-pane-tab-id="${id}"]`);
      tab?.click();
      return Boolean(tab);
    }, tabId);
    expect(activated).toBe(true);
    await $(`[data-testid="${TID_BROWSER_DESIGN_TOOLBAR}"]`).waitForDisplayed({ timeout: 30_000 });
    await selectGuestElement(origin, "#target");
    await waitForElementTokens(
      1,
      "Selection should produce an element reference after enabling Design",
    );
    expect(await $(DIALOG).isExisting()).toBe(false);
    await capturePluginManualReview("PLM-DESIGN-001", "design-enabled-selection");

    await openPluginSettings();
    await waitForPluginCard(DESIGN_ID, 60_000);
    await clickPluginControl("plugin-store-card", { pluginId: DESIGN_ID });
    await setPluginEnabledThroughUi(DESIGN_ID, false);
    await browser.waitUntil(
      async () => (await guestEval(origin, "typeof window.__pixcodeDesignRuntime")) === "undefined",
      {
        timeout: 10_000,
        timeoutMsg: "The design runtime on the original page should unmount after disabling",
      },
    );
  });
});
