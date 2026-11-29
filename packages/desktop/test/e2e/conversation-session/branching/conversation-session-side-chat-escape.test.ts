import {
  TID_SIDE_PANE_TOGGLE,
  TID_V4_COMPOSER_INPUT,
  TID_V4_COMPOSER_SEND,
  TID_V4_SESSION_PANE,
  TID_V4_STOP,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const MAIN_PANE = "workspace-main";
const SEED = "E2E_SSC_ESCAPE_SEED";
const RUNNING = "E2E_SSC_ESCAPE_RUNNING";
const paneSelector = (paneId: string) => `[data-testid="${testId(TID_V4_SESSION_PANE, paneId)}"]`;
const inputSelector = (paneId: string) =>
  `${paneSelector(paneId)} [data-testid="${TID_V4_COMPOSER_INPUT}"]`;

async function send(paneId: string, marker: string): Promise<void> {
  const input = $(inputSelector(paneId));
  await input.waitForDisplayed();
  await browser.waitUntil(async () => (await input.getAttribute("contenteditable")) === "true");
  await input.click();
  await browser.keys(marker);
  await browser.waitUntil(async () => (await input.getText()).includes(marker));
  await $(`${paneSelector(paneId)} [data-testid="${TID_V4_COMPOSER_SEND}"]`).click();
  await waitForV4Pane(
    (pane) => pane.canStop && currentTurnText(pane.timelineText, marker).includes("ssc-live-1"),
    `${marker} did not start streaming output`,
    30000,
    paneId,
  );
}

function currentTurnText(timeline: string, marker: string): string {
  const index = timeline.lastIndexOf(marker);
  return index < 0 ? "" : timeline.slice(index + marker.length);
}

async function focusInput(paneId: string): Promise<void> {
  const input = $(inputSelector(paneId));
  await input.click();
  await expect(input).toBeFocused();
}

async function focusOutsidePanes(): Promise<void> {
  // The Tooltip of the panel switch will consume Esc; move the pointer and lose focus, verify that the page without floating layer has blank focus.
  await browser.action("pointer").move({ x: 5, y: 5 }).perform();
  await browser.execute(() => (document.activeElement as HTMLElement | null)?.blur());
  await browser.waitUntil(() =>
    browser.execute(
      () =>
        document.activeElement === document.body &&
        !document.querySelector('[data-slot="tooltip-content"]'),
    ),
  );
}

describe("Side chat Esc focus ownership", () => {
  let childPaneId = "";

  beforeEach(async function () {
    this.timeout(120000);
    await prepareV4ConversationE2E({ resetDraftBeforeProvider: true });
    await sendV4Prompt(SEED);
    await waitForV4Pane(
      (pane) => !pane.canStop && pane.timelineText.includes("ssc-seed-ready"),
      "Parent session did not finish initializing",
    );
    const previousTabIds = await browser.execute(() =>
      Array.from(
        document.querySelectorAll<HTMLElement>('[data-side-pane-tab-id^="selection-side-chat:"]'),
        (tab) => tab.dataset.sidePaneTabId,
      ),
    );
    await focusInput(MAIN_PANE);
    await browser.keys("/btw");
    const option = $('[data-option-id="app-slash:btw"]');
    await option.waitForDisplayed();
    await option.click();
    await browser.waitUntil(async () => {
      childPaneId = await browser.execute(
        (previous) =>
          Array.from(
            document.querySelectorAll<HTMLElement>(
              '[data-side-pane-tab-id^="selection-side-chat:"]',
            ),
          ).find((tab) => !previous.includes(tab.dataset.sidePaneTabId))?.dataset.sidePaneTabId ??
          "",
        previousTabIds,
      );
      return Boolean(childPaneId);
    });
    await waitForV4Pane(
      (pane) => Boolean(pane.sessionId),
      "Side chat is not ready",
      30000,
      childPaneId,
    );
  });

  afterEach(async () => {
    if (childPaneId && !(await $(inputSelector(childPaneId)).isDisplayed())) {
      await $(`[data-testid="${TID_SIDE_PANE_TOGGLE}"]`).click();
      await $(inputSelector(childPaneId)).waitForDisplayed();
    }
    for (const paneId of [MAIN_PANE, childPaneId].filter(Boolean)) {
      if ((await getV4PaneSnapshot(paneId)).canStop) {
        await $(`${paneSelector(paneId)} [data-testid="${TID_V4_STOP}"]`).click();
        await waitForV4Pane(
          (pane) => !pane.canStop,
          "Failed to clean up the running conversation",
          30000,
          paneId,
        );
      }
    }
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SSC36: After closing the right panel, Esc stops the main dialog by default, and hides the auxiliary dialog to continue running.", async function () {
    this.timeout(90000);
    const childMarker = `${RUNNING}_SSC36_CHILD`;
    const mainMarker = `${RUNNING}_SSC36_MAIN`;
    await send(childPaneId, childMarker);
    await send(MAIN_PANE, mainMarker);
    const toggle = $(`[data-testid="${TID_SIDE_PANE_TOGGLE}"]`);
    await focusOutsidePanes();
    await browser.keys("Escape");
    const beforeOpen = currentTurnText(
      (await getV4PaneSnapshot(MAIN_PANE)).timelineText,
      mainMarker,
    );
    await waitForV4Pane(
      (pane) =>
        pane.canStop &&
        currentTurnText(pane.timelineText, mainMarker).length > beforeOpen.length + 20,
      "Esc outside the conversation wrongly stopped the main conversation while the panel was open",
    );
    expect((await getV4PaneSnapshot(childPaneId)).canStop).toBe(true);

    await toggle.click();
    await $(inputSelector(childPaneId)).waitForDisplayed({ reverse: true });
    await focusOutsidePanes();
    await browser.keys("Escape");
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "Esc did not stop the main conversation after the right panel closed",
      15000,
    );

    await toggle.click();
    await $(inputSelector(childPaneId)).waitForDisplayed();
    const beforeClosed = currentTurnText(
      (await getV4PaneSnapshot(childPaneId)).timelineText,
      childMarker,
    );
    await waitForV4Pane(
      (pane) =>
        pane.canStop &&
        currentTurnText(pane.timelineText, childMarker).length > beforeClosed.length + 20,
      "Hidden side chat was wrongly stopped",
      15000,
      childPaneId,
    );
  });

  for (const scenario of [
    { id: "SSC34", stopChild: true },
    { id: "SSC35", stopChild: false },
  ]) {
    it(`${scenario.id}: Esc stops only the conversation that owns keyboard focus, and repeated presses do not leak through`, async function () {
      this.timeout(90000);
      const target = scenario.stopChild ? childPaneId : MAIN_PANE;
      const other = scenario.stopChild ? MAIN_PANE : childPaneId;
      const otherMarker = `${RUNNING}_${scenario.id}_OTHER`;
      // Start the non-target conversation first, ensuring that the old window listener will grab Esc first.
      await send(other, otherMarker);
      await send(target, `${RUNNING}_${scenario.id}_TARGET`);
      await focusInput(target);
      await browser.keys("Escape");
      await browser.waitUntil(
        async () =>
          !(await getV4PaneSnapshot(target)).canStop || !(await getV4PaneSnapshot(other)).canStop,
        { timeout: 15000, timeoutMsg: "Esc did not stop any conversation" },
      );
      expect((await getV4PaneSnapshot(target)).canStop).toBe(false);
      expect((await getV4PaneSnapshot(other)).canStop).toBe(true);

      // Focus remains on the stopped conversation; the second Esc cannot fall to another running listener.
      await expect($(inputSelector(target))).toBeFocused();
      await browser.keys("Escape");
      const before = currentTurnText((await getV4PaneSnapshot(other)).timelineText, otherMarker);
      await waitForV4Pane(
        (pane) =>
          pane.canStop &&
          currentTurnText(pane.timelineText, otherMarker).length > before.length + 20,
        "The other conversation was wrongly stopped or stopped receiving streaming text",
        15000,
        other,
      );

      await focusInput(other);
      await browser.keys("Escape");
      await waitForV4Pane(
        (pane) => !pane.canStop,
        "Esc did not stop the target conversation after focus switched",
        15000,
        other,
      );
      expect((await getV4PaneSnapshot(target)).canStop).toBe(false);
    });
  }
});
