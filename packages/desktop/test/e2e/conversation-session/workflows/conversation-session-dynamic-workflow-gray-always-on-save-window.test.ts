import { access } from "node:fs/promises";
import { join } from "node:path";
import { clearAppData, DEFAULT_WORKSPACE, pinE2ELocale } from "#e2e/helpers/desktop-app";
import { readDynamicWorkflowGrayMockStatus } from "#e2e/helpers/dynamic-workflow-gray";
import {
  denyV4PermissionWithFeedback,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4PermissionDialogInComposerDock,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

// Save the long content of the confirmation window (docs/dynamic-workflow/launch.md "`SaveWorkflow`" step 4): the window upper limit is the same as the question and answer window,
// Above the options is the **only** vertical scrolling area, with options and confirmations pinned below; instructions are folded to 4 lines, actual parameters are folded to 8 lines, and script defaults
// Collapse and expand only make the same scroll area longer. The save window is only opened by calling SaveWorkflow on the model, so the synthesis playback is done: once
// tool_use for extra long payloads.
//
// The file name contains `gray-always-on`: Configure the mock gateway to issue alwaysOn according to the file name, and the workflow tool will be in the tool set.
// (Same as …-gray-always-on-user-choice).
// Really load the dynamic-workflows Skill first, and then call SaveWorkflow; otherwise the tool will reject it before approval.
// The real height, wheel direction, and sticky meter are verified by Electron playback.
const MARKER = "E2E_DWF_SAVE_WINDOW_BOUNDS";
const FINAL_MARKER = "E2E_DWF_SAVE_WINDOW_BOUNDS_DONE";
const SAVED_FILE = join(
  DEFAULT_WORKSPACE,
  ".pixcode",
  "workflows",
  "release-check-overlong.dwf.ts",
);
const PANEL = '[data-permission-dialog-bounded="true"]';
const SCROLL_AREA = '[data-permission-dialog-scroll="true"]';
// Same value as component: min(72dvh, 42rem), root font size 16px.
const PANEL_CAP_REM_PX = 672;
const ARGS_PREVIEW_ROWS = 8;
const ARGS_TOTAL = 40;
/** The content area height of the short screen use case: less than 36rem (576px), the save confirmation window should be returned to the entire window by one scroll area. */
const SHORT_VIEWPORT_PX = 480;

interface SaveWindowState {
  viewportHeight: number;
  panelTop: number;
  panelBottom: number;
  areaTop: number;
  areaScrollTop: number;
  areaClientHeight: number;
  areaScrollHeight: number;
  /** All elements in the window with overflowing content and vertical scrollability: the design requires only the scroll area itself. */
  verticalScrollers: string[];
  /** scrollTop of all scrollable elements outside the window: scroll wheel gestures cannot leak into the conversation timeline. */
  outsideScrollTops: number[];
  argRows: number;
  clampToggles: number;
  argsHeaderTop: number | null;
  /** Make sure that the top element at the center point of the button is itself: not cropped, not covered, and within the viewport. */
  confirmHit: boolean;
}

async function readSaveWindowState(): Promise<SaveWindowState | null> {
  return browser.execute(
    (panelSelector: string, areaSelector: string) => {
      const panel = document.querySelector<HTMLElement>(panelSelector);
      const area = document.querySelector<HTMLElement>(areaSelector);
      const confirm = Array.from(document.querySelectorAll("button")).find((button) =>
        ["Confirm", "确认"].includes(button.getAttribute("aria-label") ?? ""),
      );
      if (!panel || !area || !confirm) return null;
      const scrollsVertically = (element: Element) => {
        const overflowY = getComputedStyle(element).overflowY;
        return (
          (overflowY === "auto" || overflowY === "scroll") &&
          element.scrollHeight > element.clientHeight + 1
        );
      };
      const verticalScrollers = [panel, ...Array.from(panel.querySelectorAll("*"))]
        .filter(scrollsVertically)
        .map((element) =>
          element === area
            ? "scroll-area"
            : element === panel
              ? "panel"
              : `${element.tagName}.${String(element.className)}`,
        );
      const outsideScrollTops = Array.from(document.querySelectorAll<HTMLElement>("*"))
        .filter((element) => !panel.contains(element) && scrollsVertically(element))
        .map((element) => element.scrollTop);
      const confirmRect = confirm.getBoundingClientRect();
      const hit = document.elementFromPoint(
        confirmRect.left + confirmRect.width / 2,
        confirmRect.top + confirmRect.height / 2,
      );
      const header = panel.querySelector('[data-workflow-save-args="true"] th');
      const panelRect = panel.getBoundingClientRect();
      return {
        viewportHeight: window.innerHeight,
        panelTop: panelRect.top,
        panelBottom: panelRect.bottom,
        areaTop: area.getBoundingClientRect().top,
        areaScrollTop: area.scrollTop,
        areaClientHeight: area.clientHeight,
        areaScrollHeight: area.scrollHeight,
        verticalScrollers,
        outsideScrollTops,
        argRows: panel.querySelectorAll("[data-workflow-save-arg]").length,
        clampToggles: panel.querySelectorAll('[data-workflow-save-clamp-toggle="true"]').length,
        argsHeaderTop: header ? header.getBoundingClientRect().top : null,
        confirmHit: hit === confirm || confirm.contains(hit),
      };
    },
    PANEL,
    SCROLL_AREA,
  );
}

async function wheelOverScrollArea(deltaY: number) {
  await browser
    .action("wheel")
    .scroll({ origin: await $(SCROLL_AREA), deltaY, duration: 0 })
    .perform();
}

describe("Dynamic workflow · Save long content of confirmation window", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DWS-01 super long description + 40 actual parameters + long script: a scroll area, options nailed to the bottom, long content folded and keyboard accessible, the scroll wheel only moves the scroll area, and the entire window of a short screen scrolls", async function () {
    this.timeout(240000);

    expect((await readDynamicWorkflowGrayMockStatus()).scenario).toBe("alwaysOn");

    await sendV4Prompt(`${MARKER} save the workflow we just ran`);
    await waitForV4PermissionDialogInComposerDock();

    // 1) Window: no more than min (72% viewport, 42rem), the entire window is within the viewport, and can be obtained by clicking the confirmation button; only the scroll area can be scrolled vertically.
    let state: SaveWindowState | null = null;
    await browser.waitUntil(
      async () => {
        state = await readSaveWindowState();
        return state !== null && state.confirmHit;
      },
      {
        timeout: 30000,
        timeoutMsg:
          "the save confirmation window did not render the height-limited layout, or the confirm button was pushed out of the viewport",
      },
    );
    const initial = state as unknown as SaveWindowState;
    expect(initial.panelTop).toBeGreaterThanOrEqual(0);
    expect(initial.panelBottom).toBeLessThanOrEqual(initial.viewportHeight);
    expect(initial.panelBottom - initial.panelTop).toBeLessThanOrEqual(
      Math.min(initial.viewportHeight * 0.72, PANEL_CAP_REM_PX) + 1,
    );
    expect(initial.verticalScrollers).toEqual(["scroll-area"]);

    // 2) Folding: Description and whenToUse each have "expand", and only the first 8 lines of actual parameters are displayed.
    expect(initial.clampToggles).toBe(2);
    expect(initial.argRows).toBe(ARGS_PREVIEW_ROWS);

    // 3) Keyboard: The focus is on the first option; Shift+Tab leaves the option loop and falls to the last control (script switch) in the scroll area.
    //    Go to "Show All" again and press Enter to expand all actual parameters.
    const readFocus = () =>
      browser.execute((areaSelector: string) => {
        const active = document.activeElement;
        return {
          inArea: Boolean(active?.closest(areaSelector)),
          isOption: active?.getAttribute("role") === "option",
          text: active?.textContent?.trim() ?? "",
        };
      }, SCROLL_AREA);
    await browser.waitUntil(async () => (await readFocus()).isOption, {
      timeout: 5000,
      timeoutMsg: "focus was not on an option after the save confirmation window opened",
    });
    await browser.keys(["Shift", "Tab"]);
    const onScript = await readFocus();
    expect(onScript.inArea).toBe(true);
    expect(onScript.text).toContain("显示完整脚本");
    await browser.keys(["Shift", "Tab"]);
    const onShowAll = await readFocus();
    expect(onShowAll.inArea).toBe(true);
    expect(onShowAll.text).toContain(`显示全部 ${ARGS_TOTAL} 个参数`);
    await browser.keys(["Enter"]);

    // 4) Expand the script again: there is still only one vertical scrolling area, the window does not change in height, and the confirmation can still be clicked.
    const scriptToggle = await $("button*=显示完整脚本");
    await scriptToggle.click();
    // The script expansion animation in the failure log causes the scrollHeight to continue growing from 2589 to 2604, making the old end point invalid.
    // Wait until the real expansion animation of the corresponding content is completed before measuring the size. Fixed pause or relaxed scroll isolation assertions cannot be used.
    await browser.waitUntil(
      () =>
        browser.execute((areaSelector: string) => {
          const content = document.querySelector(
            `${areaSelector} [data-slot="collapsible-content"][data-state="open"]`,
          );
          return (
            Boolean(content) &&
            content!
              .getAnimations({ subtree: true })
              .every((animation) => animation.playState === "finished")
          );
        }, SCROLL_AREA),
      {
        timeout: 15000,
        timeoutMsg: "the script expand animation did not finish; cannot measure the scroll end",
      },
    );
    await browser.waitUntil(
      async () => {
        state = await readSaveWindowState();
        return state !== null && state.argRows === ARGS_TOTAL;
      },
      {
        timeout: 15000,
        timeoutMsg: "arguments were not all expanded after pressing Enter on Show all",
      },
    );
    const expanded = state as unknown as SaveWindowState;
    expect(expanded.verticalScrollers).toEqual(["scroll-area"]);
    expect(expanded.panelBottom - expanded.panelTop).toBeLessThanOrEqual(
      Math.min(expanded.viewportHeight * 0.72, PANEL_CAP_REM_PX) + 1,
    );
    expect(expanded.confirmHit).toBe(true);

    // 5) Scroll wheel: Starting from the top, the pointer rolls once on the scroll area. The scroll area moves according to the scroll amount, and the scroll container outside the window remains motionless.
    await browser.execute((areaSelector: string) => {
      const area = document.querySelector(areaSelector);
      if (area) area.scrollTop = 0;
    }, SCROLL_AREA);
    const before = await readSaveWindowState();
    await wheelOverScrollArea(600);
    await browser.waitUntil(async () => ((await readSaveWindowState())?.areaScrollTop ?? 0) > 0, {
      timeout: 5000,
      timeoutMsg: "the wheel did not scroll the save confirmation window scroll area",
    });
    const afterWheel = await readSaveWindowState();
    expect(afterWheel?.outsideScrollTops).toEqual(before?.outsideScrollTops);

    // 6) Sticky meter head: Roll the actual parameter table to the middle, and the meter head sticks to the upper edge of the rolling area.
    await browser.execute((areaSelector: string) => {
      const area = document.querySelector(areaSelector);
      const row = area?.querySelector('[data-workflow-save-arg="arg20"]');
      if (area && row) {
        area.scrollTop += row.getBoundingClientRect().top - area.getBoundingClientRect().top;
      }
    }, SCROLL_AREA);
    const midTable = await readSaveWindowState();
    expect(midTable?.argsHeaderTop).not.toBeNull();
    expect(Math.abs((midTable?.argsHeaderTop ?? 0) - (midTable?.areaTop ?? 0))).toBeLessThanOrEqual(
      1,
    );

    // 7) Scroll to the end and then scroll again: the gesture stops in the scroll area and is not linked to the conversation timeline.
    await browser.execute((areaSelector: string) => {
      const area = document.querySelector(areaSelector);
      if (area) area.scrollTop = area.scrollHeight;
    }, SCROLL_AREA);
    const atEnd = await readSaveWindowState();
    await wheelOverScrollArea(600);
    const pastEnd = await readSaveWindowState();
    expect(pastEnd?.areaScrollTop).toBe(atEnd?.areaScrollTop);
    expect(pastEnd?.outsideScrollTops).toEqual(atEnd?.outsideScrollTops);

    // 8) Short screen: the content area drops below 36rem, the options, feedback and confirmation of the bottom may be higher than the upper limit, and the entire window returns to the only scroll area.
    //    The options scroll with the content; scroll to the bottom and click the confirmation button. Then restore to original size.
    const originalSize = await browser.electron.execute((electron, shortHeight: number) => {
      const win = electron.BrowserWindow.getAllWindows().find((w) => w.isVisible())!;
      // getContentSize is always [width, height]; the type of Electron is only written as number[].
      const [width, height] = win.getContentSize() as [number, number];
      win.setMinimumSize(320, 400);
      win.setContentSize(width, shortHeight);
      return { width, height };
    }, SHORT_VIEWPORT_PX);
    await browser.waitUntil(
      async () => (await browser.execute(() => window.innerHeight)) === SHORT_VIEWPORT_PX,
      { timeout: 10000, timeoutMsg: "the window did not shrink to the short-screen height" },
    );
    const short = await readSaveWindowState();
    expect(short?.verticalScrollers).toEqual(["panel"]);
    expect((short?.panelBottom ?? 0) - (short?.panelTop ?? 0)).toBeLessThanOrEqual(
      SHORT_VIEWPORT_PX * 0.72 + 1,
    );
    await browser.execute((panelSelector: string) => {
      const panel = document.querySelector(panelSelector);
      if (panel) panel.scrollTop = panel.scrollHeight;
    }, PANEL);
    expect((await readSaveWindowState())?.confirmHit).toBe(true);
    await browser.electron.execute((electron, size: { width: number; height: number }) => {
      const win = electron.BrowserWindow.getAllWindows().find((w) => w.isVisible())!;
      win.setContentSize(size.width, size.height);
    }, originalSize);
    await browser.waitUntil(
      async () => (await browser.execute(() => window.innerHeight)) === originalSize.height,
      { timeout: 10000, timeoutMsg: "the window did not restore its original size" },
    );

    // 9) Reject: Don’t write the disk, turn to close.
    await denyV4PermissionWithFeedback("do not save for now");
    await waitForV4TimelineContaining(FINAL_MARKER, 60000);
    await expect(access(SAVED_FILE)).rejects.toThrow();
  });
});
