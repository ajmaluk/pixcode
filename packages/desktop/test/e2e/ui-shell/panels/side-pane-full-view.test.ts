import { join } from "node:path";
import {
  TID_SIDE_PANE_FULL_VIEW_BUBBLE,
  TID_SIDE_PANE_FULL_VIEW_CONVERSATION_TAB,
  TID_SIDE_PANE_FULL_VIEW_DRAWER,
  TID_SIDE_PANE_FULL_VIEW_EXPAND,
  TID_SIDE_PANE_FULL_VIEW_HANDLE,
  TID_SIDE_PANE_FULL_VIEW_HEADER,
  TID_SIDE_PANE_FULL_VIEW_HOST,
  TID_SIDE_PANE_FULL_VIEW_MENU_OPEN_CONVERSATION,
  TID_SIDE_PANE_FULL_VIEW_MINIMIZE,
  TID_SIDE_PANE_FULL_VIEW_RUNNING,
  TID_SIDE_PANE_FULL_VIEW_TOGGLE,
  TID_SIDE_PANE_TOGGLE,
  TID_COMPOSER_WORKSPACE_TRIGGER,
  TID_V4_COMPOSER_INPUT,
  TID_V4_COMPOSER_SEND,
  TID_V4_SESSION_PANE,
  TID_V4_TIMELINE,
  TID_WORKSPACE_HEADER,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// spec: docs/ui/side-pane-full-view.md; use case: docs/testing/side-pane-tabs-e2e-case-catalog.md (SPFV)
const SIDE_FRAME = '[data-workspace-side-frame="true"]';
const SLOT = `${SIDE_FRAME} [data-side-pane-content-slot]`;
const HOST = `[data-testid="${TID_SIDE_PANE_FULL_VIEW_HOST}"]`;
const MAIN_PANE = `[data-testid="${testId(TID_V4_SESSION_PANE, "workspace-main")}"]`;
const COMPOSER_INPUT = `${HOST} [data-testid="${TID_V4_COMPOSER_INPUT}"]`;
const COMPOSER_DOCK = `${HOST} [data-v4-composer-dock="true"]`;
const COMPOSER_SHELL = `${HOST} [data-composer-layout]`;
const COMPOSER_ACTION_MENU = `${HOST} [data-composer-action-menu] button`;
const COMPOSER_SEND = `${HOST} [data-testid="${TID_V4_COMPOSER_SEND}"]`;
const COMPOSER_PROJECT_TRIGGER = `${HOST} [data-testid="${TID_COMPOSER_WORKSPACE_TRIGGER}"]`;
const EDITOR_MARKER = "spfv-editor-instance";
const DRAWER = `[data-testid="${TID_SIDE_PANE_FULL_VIEW_DRAWER}"]`;
const EXPAND = `[data-testid="${TID_SIDE_PANE_FULL_VIEW_EXPAND}"]`;
const TAB = "[data-side-pane-tab-id]";
const PANE_MARKER = "spfv-single-instance";
const DRAFT_TEXT = "E2E_SPFV_FLOATING_DRAFT";
const MARGIN = 16;

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface HostMotionProbe {
  transitions: string[];
  firstFloatingFrame: Rect | null;
  stop: () => void;
}

describe("Side Pane Full View (SPFV)", () => {
  before(async () => {
    await prepareV4ConversationE2E({ skipProvider: true });
    // The run log confirms that the cold start, warm-up and backfill will resynchronize the panel scope; the full view use case first waits for the projection to be ready.
    await browser.waitUntil(
      () =>
        browser.execute(() => {
          const pane = document.querySelector('[data-session-id="draft"]');
          return (
            pane?.getAttribute("data-session-lifecycle") === "ready" &&
            Boolean(pane.getAttribute("data-projection-seq"))
          );
        }),
      { timeout: 30_000, timeoutMsg: "The draft projection for the full-view case is not ready" },
    );
    await browser.execute(() =>
      window.localStorage.removeItem("pixcode:side-pane-full-view:floating-anchor"),
    );
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SPFV-E2E-001 Enter, exit and do not remount session", async () => {
    await ensureSidePaneExpanded();
    await ensureTerminalTab();
    const before = await readLayoutWidths();
    await markMainPane();

    await clickFullViewToggle();
    await waitForHostMode("floating");
    const entered = await readLayoutWidths();
    // The full view retains the task list on the left and the button group in the upper left corner.
    expect(Math.abs(entered.sidebar - before.sidebar)).toBeLessThanOrEqual(2);
    expect(await $('[data-testid="desktop-top-nav-back"]').isExisting()).toBe(true);
    // The tab bar is the window drag area; when the dialogue tab is not no-drag, real mouse clicks will be regarded as dragging the window (CDP clicks cannot be measured).
    expect(
      await browser.execute(
        (tabId) =>
          getComputedStyle(document.querySelector(`[data-testid="${tabId}"]`)!).getPropertyValue(
            "-webkit-app-region",
          ),
        TID_SIDE_PANE_FULL_VIEW_CONVERSATION_TAB,
      ),
    ).toBe("no-drag");
    expect(await $(`[data-testid="${TID_WORKSPACE_HEADER}"]`).isExisting()).toBe(false);
    expect(entered.content - entered.sideFrame).toBeLessThanOrEqual(16);
    expect(
      await browser.execute(
        (conversationTabId, tabSelector) => {
          const conversationTab = document.querySelector(`[data-testid="${conversationTabId}"]`);
          const firstPaneTab = document.querySelector(tabSelector);
          return Boolean(
            conversationTab &&
            firstPaneTab &&
            conversationTab.compareDocumentPosition(firstPaneTab) &
              Node.DOCUMENT_POSITION_FOLLOWING,
          );
        },
        TID_SIDE_PANE_FULL_VIEW_CONVERSATION_TAB,
        TAB,
      ),
    ).toBe(true);

    // When the sidebar is retracted, the tab bar gives way to the button group in the upper left corner according to the rules of the WorkspaceHeader, and the conversation tab is not covered by the buttons.
    await realKeys(["Control", "b"]);
    await browser.waitUntil(async () => (await readLayoutWidths()).sidebar <= 8, {
      timeout: 5_000,
      timeoutMsg: "The side pane did not collapse after Cmd/Ctrl+B",
    });
    await browser.waitUntil(
      async () =>
        (await readRect(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_CONVERSATION_TAB}"]`)).left >
        (await readRect('[data-testid="desktop-top-nav-back"]')).right + 24,
      {
        timeout: 5_000,
        timeoutMsg:
          "The tab bar did not make room for the top-left button group after the side pane collapsed",
      },
    );
    await realKeys(["Control", "b"]);
    await browser.waitUntil(
      async () => Math.abs((await readLayoutWidths()).sidebar - before.sidebar) <= 2,
      { timeout: 5_000, timeoutMsg: "The side pane did not restore after Cmd/Ctrl+B" },
    );

    await realKeys(["Control", "Shift", "f"]);
    await waitForHostMode("normal");
    await browser.waitUntil(
      async () => Math.abs((await readLayoutWidths()).sidebar - before.sidebar) <= 2,
      {
        timeout: 5_000,
        timeoutMsg: "The left task list did not restore its original width after exiting full view",
      },
    );
    const exited = await readLayoutWidths();
    expect(Math.abs(exited.sidebar - before.sidebar)).toBeLessThanOrEqual(2);
    expect(Math.abs(exited.sideFrame - before.sideFrame)).toBeLessThanOrEqual(2);
    expect(await $(`[data-testid="${TID_WORKSPACE_HEADER}"]`).isExisting()).toBe(true);

    await clickFullViewToggle();
    await waitForHostMode("floating");
    expect(await readMainPaneMarker()).toBe(PANE_MARKER);
  });

  it("SPFV-E2E-002 Dialog tab full width, panel tab displays floating window", async () => {
    await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_CONVERSATION_TAB}"]`).click();
    await waitForHostMode("conversation");
    const slot = await readRect(SLOT);
    await browser.waitUntil(async () => rectsClose(await readRect(HOST), slot, 2), {
      timeout: 5_000,
      timeoutMsg:
        "The host did not fill the panel content area after the conversation tab became active",
    });
    expect(await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_HEADER}"]`).isExisting()).toBe(false);
    // The conversation tab maintains the normal two-line layout, and there is still a "Select Item" bar at the top of the draft.
    expect(await $(COMPOSER_SHELL).getAttribute("data-composer-layout")).toBe("stacked");
    expect(await $(COMPOSER_PROJECT_TRIGGER).isExisting()).toBe(true);
    await markComposerEditor();

    await startHostMotionProbe();
    await $(TAB).click();
    await waitForHostMode("floating");
    const motion = await finishHostMotionProbe();
    expect(motion.transitions).toEqual([]);
    if (!motion.firstFloatingFrame)
      throw new Error("Did not capture the first floating-window paint frame after switching tabs");
    expect(rectsClose(motion.firstFloatingFrame, await readRect(HOST), 1)).toBe(true);
    await browser.waitUntil(
      async () => {
        const host = await readRect(HOST);
        const currentSlot = await readRect(SLOT);
        return (
          Math.abs(currentSlot.right - MARGIN - host.right) <= 2 &&
          Math.abs(currentSlot.bottom - MARGIN - host.bottom) <= 2 &&
          host.height < 320
        );
      },
      { timeout: 5_000, timeoutMsg: "The floating window did not dock at the bottom right" },
    );
    // There is no outer layer in the collapsed state: the input area is the same width as the floating window, aligned with the bottom edge, and the drawer is hidden behind the input box.
    const host = await readRect(HOST);
    const dock = await readRect(COMPOSER_DOCK);
    expect(Math.abs(dock.width - host.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(dock.bottom - host.bottom)).toBeLessThanOrEqual(1);
    expect(await $(DRAWER).getAttribute("data-open")).toBe("false");
    // By default, the floating window has one line: [+] input area [control] [send] on the same line, and there is no draft item bar.
    expect(await $(COMPOSER_SHELL).getAttribute("data-composer-layout")).toBe("inline");
    expect(await $(COMPOSER_PROJECT_TRIGGER).isExisting()).toBe(false);
    await browser.waitUntil(async () => (await readRect(HOST)).height <= 64, {
      timeout: 5_000,
      timeoutMsg: "The single-line floating window did not collapse to one line",
    });
    const plus = await readRect(COMPOSER_ACTION_MENU);
    const input = await readRect(COMPOSER_INPUT);
    const send = await readRect(COMPOSER_SEND);
    expect(plus.right).toBeLessThanOrEqual(input.left);
    expect(input.right).toBeLessThanOrEqual(send.left);
    expect(Math.abs(centerY(plus) - centerY(send))).toBeLessThanOrEqual(2);
    expect(Math.abs(centerY(input) - centerY(send))).toBeLessThanOrEqual(2);
    expect(input.width).toBeGreaterThanOrEqual((await readRect(COMPOSER_SHELL)).width / 2 - 16);
    // Layout switching only changes the style, and the editor node is not remounted.
    expect(await readComposerEditorMarker()).toBe(EDITOR_MARKER);
  });

  it("SPFV-E2E-003 Action bar, minimize and restore share the same draft", async () => {
    await focusFloatingComposer();
    await waitForHeader(true);
    // The drawer slides out from behind the input box: the action bar only has buttons, and the drawer extends to the bottom edge of the input box, with no notches on either side.
    expect(await $(DRAWER).getAttribute("data-open")).toBe("true");
    expect(await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_HEADER}"] span`).isExisting()).toBe(
      false,
    );
    // Draft Idle: The action bar does not display running loading.
    expect(await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_RUNNING}"]`).isExisting()).toBe(false);
    await browser.waitUntil(
      async () =>
        Math.abs((await readRect(DRAWER)).bottom - (await readRect(COMPOSER_DOCK)).bottom) <= 1.5,
      {
        timeout: 5_000,
        timeoutMsg: "The drawer did not extend to the bottom edge of the composer",
      },
    );
    await browser.keys(DRAFT_TEXT);
    await waitForComposerText(COMPOSER_INPUT, DRAFT_TEXT);

    // The panel tab trigger does not grab the focus; clicking into the panel content area will cause the focus to leave the floating window.
    await clickSlotTopLeft();
    await waitForHeader(false);

    await focusFloatingComposer();
    await waitForHeader(true);
    await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_MINIMIZE}"]`).click();
    const bubble = await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_BUBBLE}"]`);
    await bubble.waitForDisplayed({ timeout: 5_000 });
    await browser.waitUntil(async () => (await readRect(HOST)).width <= 52, {
      timeout: 5_000,
      timeoutMsg: "The floating window did not collapse into a round button after minimizing",
    });

    // Restore animation frame-by-frame sampling: the height of the floating window and input area cannot be increased first and then retracted (regression: single-line input box folds during width transition).
    await browser.execute(
      (hostSelector, dockSelector) => {
        const samples: Array<{ host: number; dock: number }> = [];
        (window as unknown as { __spfvRestoreSamples: typeof samples }).__spfvRestoreSamples =
          samples;
        const probe = window as unknown as { __spfvRestoreComplete: boolean };
        probe.__spfvRestoreComplete = false;
        let start = 0;
        const tick = () => {
          const host = document.querySelector(hostSelector)?.getBoundingClientRect();
          const dock = document.querySelector(dockSelector)?.getBoundingClientRect();
          samples.push({ host: host?.height ?? 0, dock: dock?.height ?? 0 });
          if (performance.now() - start < 500) requestAnimationFrame(tick);
          else probe.__spfvRestoreComplete = true;
        };
        document.addEventListener(
          "pointerdown",
          () => {
            // The sampling window starts with the actual press, excluding WebDriver command round-trip time.
            start = performance.now();
            requestAnimationFrame(tick);
          },
          { capture: true, once: true },
        );
      },
      HOST,
      COMPOSER_DOCK,
    );
    await bubble.click();
    await bubble.waitForExist({ reverse: true, timeout: 5_000 });
    await waitForHeader(true);
    await browser.waitUntil(
      () =>
        browser.execute(
          (selector) => Boolean(document.activeElement?.closest(selector)),
          COMPOSER_INPUT,
        ),
      { timeout: 5_000, timeoutMsg: "The composer did not receive focus after restoring" },
    );
    await waitForComposerText(COMPOSER_INPUT, DRAFT_TEXT);
    // In the log, only 8 frames are obtained in 500ms; geometric regression should wait for the sampling to complete without using the host refresh rate as a precondition.
    await browser.waitUntil(
      async () =>
        await browser.execute(
          () => (window as unknown as { __spfvRestoreComplete: boolean }).__spfvRestoreComplete,
        ),
      { timeout: 5_000, timeoutMsg: "Restore animation sampling did not finish" },
    );
    await waitForHostTransitionsSettled();
    const finalHost = await readRect(HOST);
    const finalDock = await readRect(COMPOSER_DOCK);
    const restoreSamples = await browser.execute(
      () =>
        (window as unknown as { __spfvRestoreSamples: Array<{ host: number; dock: number }> })
          .__spfvRestoreSamples,
    );
    expect(restoreSamples.length).toBeGreaterThan(1);
    expect(Math.max(...restoreSamples.map((sample) => sample.host))).toBeLessThanOrEqual(
      finalHost.height + 1,
    );
    expect(Math.max(...restoreSamples.map((sample) => sample.dock))).toBeLessThanOrEqual(
      finalDock.height + 1,
    );

    await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_CONVERSATION_TAB}"]`).click();
    await waitForHostMode("conversation");
    await waitForComposerText(COMPOSER_INPUT, DRAFT_TEXT);
    expect(await readMainPaneMarker()).toBe(PANE_MARKER);
    await $(TAB).click();
    await waitForHostMode("floating");
  });

  it("SPFV-E2E-004 Drag and snap to the upper left and open the conversation through the menu", async () => {
    await focusFloatingComposer();
    await waitForHeader(true);
    const handle = await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_HANDLE}"]`);
    // Focus will still play the action bar expansion animation, and read the drag handle coordinates after it ends.
    await waitForHostTransitionsSettled();
    const handleRect = await readRect(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_HANDLE}"]`);
    const slot = await readRect(SLOT);
    await startHostMotionProbe();
    await browser
      .action("pointer", { parameters: { pointerType: "mouse" } })
      .move({ x: Math.round(handleRect.left + 8), y: Math.round(handleRect.top + 8) })
      .down({ button: 0 })
      .move({
        x: Math.round(handleRect.left + 20),
        y: Math.round(handleRect.top + 8),
        duration: 50,
      })
      .move({ x: Math.round(slot.left + 300), y: Math.round(slot.top + 40), duration: 200 })
      .up({ button: 0 })
      .perform();
    const snapMotion = await finishHostMotionProbe();
    expect(snapMotion.transitions).toContain("left");
    expect(snapMotion.transitions).toContain("top");
    await browser.waitUntil(
      async () => {
        const host = await readRect(HOST);
        const currentSlot = await readRect(SLOT);
        return (
          Math.abs(host.left - (currentSlot.left + MARGIN)) <= 2 &&
          Math.abs(host.top - (currentSlot.top + MARGIN)) <= 2
        );
      },
      {
        timeout: 5_000,
        timeoutMsg: "The floating window did not snap to the top-left corner after release",
      },
    );
    expect(
      await browser.execute(() =>
        window.localStorage.getItem("pixcode:side-pane-full-view:floating-anchor"),
      ),
    ).toBe("top-left");

    await focusFloatingComposer();
    await waitForHeader(true);
    await handle.click();
    const openConversation = await $(
      `[data-testid="${TID_SIDE_PANE_FULL_VIEW_MENU_OPEN_CONVERSATION}"]`,
    );
    await openConversation.waitForDisplayed({ timeout: 5_000 });
    await openConversation.click();
    await waitForHostMode("conversation");
    await $(TAB).click();
    await waitForHostMode("floating");
    // Return: The click of the menu portal bubbles along the React tree, and the floating window was cut into the expanded state.
    expect(await $(HOST).getAttribute("data-floating")).toBe("collapsed");
  });

  it("SPFV-E2E-005 Use the up/down buttons to expand and collapse the message stream", async () => {
    await focusFloatingComposer();
    await waitForHeader(true);
    await waitForHostTransitionsSettled();
    expect(await $(EXPAND).getAttribute("aria-expanded")).toBe("false");
    await startHostMotionProbe();
    await $(EXPAND).click();
    expect((await finishHostMotionProbe()).transitions).toContain("height");
    await browser.waitUntil(
      async () =>
        (await $(HOST).getAttribute("data-floating")) === "expanded" &&
        (await readRect(HOST)).height > 400,
      {
        timeout: 5_000,
        timeoutMsg: "The floating window did not expand after clicking the up button",
      },
    );
    expect(await $(EXPAND).getAttribute("aria-expanded")).toBe("true");
    const timeline = await readRect(`${HOST} [data-testid="${TID_V4_TIMELINE}"]`);
    expect(timeline.height).toBeGreaterThan(100);
    // The scroll container (including the scroll bar) ends above the input box and no longer extends behind the input box.
    expect(timeline.bottom).toBeLessThanOrEqual((await readRect(COMPOSER_DOCK)).top - 8);
    await saveThemeScreenshots("spfv-expanded");

    await startHostMotionProbe();
    await $(EXPAND).click();
    expect((await finishHostMotionProbe()).transitions).toContain("height");
    await browser.waitUntil(
      async () =>
        (await $(HOST).getAttribute("data-floating")) === "collapsed" &&
        (await readRect(HOST)).height < 360,
      {
        timeout: 5_000,
        timeoutMsg: "The floating window did not collapse after clicking the down button",
      },
    );
    await saveThemeScreenshots("spfv-collapsed-with-header");
    await clickSlotTopLeft();
    await waitForHeader(false);
    await saveThemeScreenshots("spfv-collapsed");
    await focusFloatingComposer();
    await waitForHeader(true);
    await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_MINIMIZE}"]`).click();
    await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_BUBBLE}"]`).waitForDisplayed({
      timeout: 5_000,
    });
    await saveThemeScreenshots("spfv-minimized");
    await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_BUBBLE}"]`).click();
    await waitForHeader(true);
  });

  // plug-in UI The page is not in the panel DOM Inside: it hangs in body The docking layer at the end (position:fixed,none z-index),
  // Place according to the coordinates of the tab placeholder element. Here, the docking layer is copied according to the same set of styles of pluginUiPagePlane.
  it("SPFV-E2E-009 The body-level plug-in page layer is not obscured by the panel frame of the full view", async () => {
    await waitForHostMode("floating");
    const slot = await readRect(SLOT);
    const hit = await browser.execute((rect) => {
      let parking = document.querySelector<HTMLElement>("[data-sandbox-page-parking]");
      if (!parking) {
        parking = document.createElement("div");
        parking.dataset.sandboxPageParking = "true";
        parking.style.cssText = "position:fixed;inset:0;pointer-events:none;overflow:visible";
        document.body.append(parking);
      }
      const page = document.createElement("div");
      page.dataset.e2eSpfvPluginPage = "true";
      Object.assign(page.style, {
        position: "fixed",
        inset: "auto",
        zIndex: "10",
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        pointerEvents: "auto",
      });
      parking.append(page);
      // Take the lower right area of ​​the slot and avoid the floating window adsorbed on the upper left.
      const element = document.elementFromPoint(
        rect.left + rect.width * 0.85,
        rect.top + rect.height * 0.7,
      );
      const result = element?.closest("[data-e2e-spfv-plugin-page]")
        ? "plugin-page"
        : (element?.closest("[data-testid]")?.getAttribute("data-testid") ??
          element?.tagName ??
          null);
      page.remove();
      return result;
    }, slot);
    expect(hit).toBe("plugin-page");
  });

  it("SPFV-E2E-006 Panel switch exits full view and does not return to full view when reopened", async () => {
    await $(`${SIDE_FRAME} [data-testid="${TID_SIDE_PANE_TOGGLE}"]`).click();
    await waitForHostMode("normal");
    // There is a transition animation when folding, and switching again before the animation ends will be swallowed; wait until the panel is actually folded before reopening it.
    await browser.waitUntil(
      () =>
        browser.execute((frameSelector) => {
          const panel = document.querySelector(frameSelector)?.parentElement;
          return !panel || panel.getBoundingClientRect().width < 10;
        }, SIDE_FRAME),
      { timeout: 5_000, timeoutMsg: "The panel did not collapse after clicking the panel toggle" },
    );
    await ensureSidePaneExpanded();
    await browser.pause(300);
    expect(await $(HOST).getAttribute("data-side-pane-full-view-host")).toBe("normal");
    expect(await $(`[data-testid="${TID_WORKSPACE_HEADER}"]`).isExisting()).toBe(true);
    expect(await readMainPaneMarker()).toBe(PANE_MARKER);
  });
});

/** Visual acceptance: Save a screenshot of the entire window to the artifact directory for each of the dark and light themes. */
async function saveThemeScreenshots(name: string) {
  const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR;
  if (!artifactDir) return;
  for (const theme of ["pixcode-light", "pixcode-dark"]) {
    await browser.execute((value) => {
      const actions = (
        window as typeof window & { __testActions?: { setTheme(theme: string): void } }
      ).__testActions;
      actions?.setTheme(value);
    }, theme);
    await browser.pause(300);
    await browser.saveScreenshot(join(artifactDir, `${name}-${theme}.png`));
  }
}

async function realKeys(keys: string[]) {
  const isMac = await browser.execute(() => /Mac|iPhone|iPad/.test(navigator.userAgent));
  const mapped = keys.map((key) => (key === "Control" && isMac ? "Command" : key));
  await browser.keys(mapped as never);
}

async function clickSlotTopLeft() {
  await waitForHostTransitionsSettled();
  // When the floating window is attached to the upper left corner, fixed slot + 60 will click into the floating window, and external clicks cannot be verified to be out of focus.
  // Use the real hit results to select the position inside the slot and outside the floating window, and retain the native pointer and blur link.
  const point = await browser.execute(
    (slotSelector, hostSelector) => {
      const slot = document.querySelector(slotSelector)!.getBoundingClientRect();
      const candidates = [
        { x: slot.left + 60, y: slot.top + 60 },
        { x: slot.right - 60, y: slot.bottom - 60 },
        { x: slot.right - 60, y: slot.top + 60 },
      ];
      const outside = candidates.find((point) => {
        const hit = document.elementFromPoint(point.x, point.y);
        return hit && !hit.closest(hostSelector);
      });
      if (!outside)
        throw new Error("Could not find a slot click position outside the floating window");
      return {
        x: Math.round(outside.x),
        y: Math.round(outside.y),
        originalInsideFloating: Boolean(
          document.elementFromPoint(candidates[0]!.x, candidates[0]!.y)?.closest(hostSelector),
        ),
      };
    },
    SLOT,
    HOST,
  );
  await browser
    .action("pointer", { parameters: { pointerType: "mouse" } })
    .move({ x: point.x, y: point.y })
    .down({ button: 0 })
    .up({ button: 0 })
    .perform();
}

async function clickFullViewToggle() {
  const toggle = await $(`${SIDE_FRAME} [data-testid="${TID_SIDE_PANE_FULL_VIEW_TOGGLE}"]`);
  await toggle.waitForClickable({ timeout: 10_000 });
  await toggle.click();
}

async function waitForHostMode(mode: "normal" | "conversation" | "floating") {
  await browser.waitUntil(
    async () => (await $(HOST).getAttribute("data-side-pane-full-view-host")) === mode,
    { timeout: 5_000, timeoutMsg: `The full-view host did not enter ${mode}` },
  );
}

async function waitForHeader(visible: boolean) {
  await browser.waitUntil(
    async () =>
      (await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_HEADER}"]`).isExisting()) === visible,
    { timeout: 5_000, timeoutMsg: `Floating-window action bar visibility should be ${visible}` },
  );
}

async function focusFloatingComposer() {
  const input = await $(COMPOSER_INPUT);
  await input.waitForDisplayed({ timeout: 5_000 });
  await input.click();
}

async function waitForComposerText(selector: string, expected: string) {
  await browser.waitUntil(
    async () =>
      (await browser.execute(
        (inputSelector) => document.querySelector(inputSelector)?.textContent ?? "",
        selector,
      )) === expected,
    { timeout: 5_000, timeoutMsg: `Composer text should be ${expected}` },
  );
}

async function markMainPane() {
  await browser.execute(
    (selector, marker) => {
      const pane = document.querySelector<HTMLElement>(selector);
      if (!pane) throw new Error("Missing the main SessionPane");
      pane.dataset.e2eSpfvMarker = marker;
    },
    MAIN_PANE,
    PANE_MARKER,
  );
}

function readMainPaneMarker() {
  return browser.execute(
    (selector) => document.querySelector<HTMLElement>(selector)?.dataset.e2eSpfvMarker ?? null,
    MAIN_PANE,
  );
}

async function markComposerEditor() {
  await browser.execute(
    (selector, marker) => {
      const editor = document.querySelector<HTMLElement>(selector);
      if (!editor) throw new Error("Missing the composer");
      editor.dataset.e2eSpfvMarker = marker;
    },
    COMPOSER_INPUT,
    EDITOR_MARKER,
  );
}

function readComposerEditorMarker() {
  return browser.execute(
    (selector) => document.querySelector<HTMLElement>(selector)?.dataset.e2eSpfvMarker ?? null,
    COMPOSER_INPUT,
  );
}

async function waitForHostTransitionsSettled() {
  await browser.waitUntil(
    () =>
      browser.execute(
        (selector) =>
          (document.querySelector(selector)?.getAnimations() ?? []).every(
            (animation) => animation.playState !== "running",
          ),
        HOST,
      ),
    { timeout: 5_000, timeoutMsg: "The full-view host geometry transition did not finish" },
  );
}

async function startHostMotionProbe() {
  await browser.execute((selector) => {
    const host = document.querySelector<HTMLElement>(selector);
    if (!host) throw new Error("Missing the full-view host");
    const probeWindow = window as typeof window & { __spfvMotionProbe?: HostMotionProbe };
    probeWindow.__spfvMotionProbe?.stop();
    let frame: number | undefined;
    const probe: HostMotionProbe = {
      transitions: [],
      firstFloatingFrame: null,
      stop: () => {
        host.removeEventListener("transitionrun", onTransition);
        observer.disconnect();
        if (frame !== undefined) cancelAnimationFrame(frame);
      },
    };
    const onTransition = (event: TransitionEvent) => {
      if (event.target === host) probe.transitions.push(event.propertyName);
    };
    // Listen before the actual click to avoid the WebDriver round trip having crossed the 150ms animation and only seeing the final state.
    const observer = new MutationObserver(() => {
      if (host.dataset.sidePaneFullViewHost !== "floating" || frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        const rect = host.getBoundingClientRect();
        probe.firstFloatingFrame = {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        };
      });
    });
    observer.observe(host, {
      attributes: true,
      attributeFilter: ["data-side-pane-full-view-host", "data-floating", "style"],
    });
    host.addEventListener("transitionrun", onTransition);
    probeWindow.__spfvMotionProbe = probe;
  }, HOST);
}

async function finishHostMotionProbe() {
  await waitForHostTransitionsSettled();
  return browser.execute(
    () =>
      new Promise<Omit<HostMotionProbe, "stop">>((resolve) => {
        requestAnimationFrame(() => {
          const probeWindow = window as typeof window & { __spfvMotionProbe?: HostMotionProbe };
          const probe = probeWindow.__spfvMotionProbe;
          if (!probe) throw new Error("Missing floating-window animation sampling");
          probe.stop();
          delete probeWindow.__spfvMotionProbe;
          resolve({ transitions: probe.transitions, firstFloatingFrame: probe.firstFloatingFrame });
        });
      }),
  );
}

function centerY(rect: Rect) {
  return rect.top + rect.height / 2;
}

function readRect(selector: string): Promise<Rect> {
  return browser.execute((target) => {
    const element = document.querySelector(target);
    if (!element) throw new Error(`Missing element ${target}`);
    const rect = element.getBoundingClientRect();
    return {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
    };
  }, selector);
}

function rectsClose(a: Rect, b: Rect, tolerance: number) {
  return (
    Math.abs(a.left - b.left) <= tolerance &&
    Math.abs(a.top - b.top) <= tolerance &&
    Math.abs(a.width - b.width) <= tolerance &&
    Math.abs(a.height - b.height) <= tolerance
  );
}

function readLayoutWidths() {
  return browser.execute((sideFrameSelector) => {
    const width = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect().width ?? 0;
    return {
      sidebar: width("#sidebar"),
      content: width("#content"),
      sideFrame: width(sideFrameSelector),
    };
  }, SIDE_FRAME);
}

async function ensureSidePaneExpanded() {
  const isExpanded = () =>
    browser.execute((frameSelector) => {
      const panel = document.querySelector(frameSelector)?.parentElement;
      return Boolean(
        panel &&
        panel.getBoundingClientRect().width > 100 &&
        getComputedStyle(panel).opacity === "1",
      );
    }, SIDE_FRAME);
  if (await isExpanded()) return;
  const toggle = await $(
    `[data-testid="${TID_WORKSPACE_HEADER}"] [data-testid="${TID_SIDE_PANE_TOGGLE}"]`,
  );
  await toggle.waitForClickable({ timeout: 10_000 });
  await toggle.click();
  await browser.waitUntil(isExpanded, {
    timeout: 10_000,
    timeoutMsg: "Side Pane did not actually expand",
  });
}

async function ensureTerminalTab() {
  if ((await $$(TAB).length) > 0) return;
  const launcher = await $('[data-side-pane-open-tab-item="terminal"]');
  await launcher.waitForClickable({ timeout: 10_000 });
  await launcher.click();
  await browser.waitUntil(async () => (await $$(TAB).length) === 1, {
    timeout: 10_000,
    timeoutMsg: "Terminal tab did not open",
  });
}
