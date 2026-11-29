import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  clickSelectionAction,
  typeSelectionComment,
} from "#e2e/helpers/conversation-selection-comment";
import {
  TID_PROMPT_SUGGESTION_PANEL,
  TID_SIDE_PANE_TOGGLE,
  TID_V4_COMPOSER_INPUT,
  TID_V4_COMPOSER_SEND,
  TID_V4_SESSION_PANE,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, DEFAULT_WORKSPACE, pinE2ELocale } from "#e2e/helpers/desktop-app";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4ConversationState,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";

const PARENT_MARKER = "E2E_SSC_PARENT_SELECTION_MARKER";
const MAIN_DRAFT = "E2E_SSC_MAIN_DRAFT_KEEP";
const SIDE_DRAFT = "E2E_SSC_SIDE_DRAFT_KEEP";
const SIDE_COMMENT_SEED = "Reply with exactly E2E_SSC_SIDE_COMMENT_SEED";
const SIDE_COMMENT_TARGET = "E2E_SSC_SIDE_COMMENT_TARGET";
const SIDE_COMMENT_RUNNING = "E2E_SSC_SIDE_COMMENT_RUNNING";
const SIDE_LIVE_PARA = "E2E_SSC_SIDE_LIVE_PARA";
const SIDE_COMMENT_NOTE = "E2E side note";
const SIDE_COMMENT_DISCARD = "E2E discard me";

describe("Frame selection text sub-screen session manual review", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SSC01/02/08/14/15/17/19/25/26/27/28/29/30/31: Hide history, multi-open, close isolation, active routing and /side command", async function () {
    this.timeout(180000);
    await prepareV4ConversationE2E();
    // The use case asserts the Chinese auxiliary tab title; the first frame follows the system language, and the language must be fixed first before creating the child.
    await pinE2ELocale("zh-CN");
    await sendV4Prompt(`Reply with exactly ${PARENT_MARKER}`);
    await waitForSelectableMainTimelineText(PARENT_MARKER, 60000);
    const parent = await waitForV4Pane(
      (snapshot) => Boolean(snapshot.sessionId && snapshot.sessionId !== "draft"),
      "SSC parent session was not established",
    );

    await setComposerText(testId(TID_V4_SESSION_PANE, "workspace-main"), MAIN_DRAFT);
    await selectMainTimelineText(PARENT_MARKER);
    // The current CLI has merged the old "Add to current task" into the comment; leaving it blank will still only add the original text and not overwrite the main draft.
    await clickSelectionAction("comment");
    const commentInput = $("[data-conversation-selection-comment-input]");
    await commentInput.waitForDisplayed({ timeout: 5000 });
    expect(await commentInput.getValue()).toBe("");
    await $("[data-conversation-selection-comment-save]").click();
    await $("[data-conversation-selection-comment-editor]").waitForDisplayed({ reverse: true });
    await expectComposerState(testId(TID_V4_SESSION_PANE, "workspace-main"), MAIN_DRAFT, 1);

    await selectMainTimelineText(PARENT_MARKER);
    await clickSelectionAction("ask-in-side-chat");
    const firstSide = await waitForSelectionSidePane();
    expect(firstSide.childSessionId).not.toBe(parent.sessionId);
    await expectComposerState(firstSide.paneTestId, "", 1);
    const inheritedHistoryVisible = await browser.execute(
      (paneTestId, marker) => {
        const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
        return pane?.innerText.includes(marker) ?? false;
      },
      firstSide.paneTestId,
      PARENT_MARKER,
    );
    expect(inheritedHistoryVisible).toBe(false);

    await setComposerText(firstSide.paneTestId, SIDE_DRAFT);
    await selectMainTimelineText("E2E_SSC_PARENT");
    await clickSelectionAction("ask-in-side-chat");
    const reusedSide = await waitForSelectionSidePane();
    expect(reusedSide.childSessionId).toBe(firstSide.childSessionId);
    await expectComposerState(reusedSide.paneTestId, SIDE_DRAFT, 2);

    await clickComposerSend(testId(TID_V4_SESSION_PANE, "workspace-main"));
    // Reason for fix: The timeline container also contains Composer, and old drafts would satisfy the "done" check before the request is issued.
    // Wait for the unique answer of this round first, and then turn off the secondary screen to avoid the new message projection from moving the text when dragging and selecting.
    await waitForV4AssistantMessageContaining("E2E_SSC_MAIN_DRAFT_DONE", 30000);
    await waitForV4ConversationState(
      (state) => state.state === "idle" && state.activeInputId === null,
      "Additional parent-session input did not complete",
    );
    const afterParentAdvance = await waitForSelectionSidePane();
    expect(afterParentAdvance.childSessionId).toBe(firstSide.childSessionId);
    await expectComposerState(afterParentAdvance.paneTestId, SIDE_DRAFT, 2);

    await closeSelectionSideTab();
    await browser.waitUntil(
      async () =>
        browser.execute(
          () => !document.querySelector('[data-side-pane-tab-id^="selection-side-chat:"]'),
        ),
      { timeout: 30000, timeoutMsg: "Selection side tab still exists after closing" },
    );

    // Closing the last tab will collapse the right panel; the width animation continues to trigger the timeline scroll, and scroll will close the selection floating layer.
    // Wait until the actual panel shrinks to zero width before drawing words. The disappearance of the tab DOM cannot be regarded as the layout being stable.
    await browser.waitUntil(
      () =>
        browser.execute(() => {
          const panel = document.querySelector('[data-workspace-side-frame="true"]')?.parentElement;
          return !panel || panel.getBoundingClientRect().width === 0;
        }),
      { timeout: 10000, timeoutMsg: "Panel did not collapse after closing the last side tab" },
    );
    await selectMainTimelineText(PARENT_MARKER);
    await clickSelectionAction("ask-in-side-chat");
    const recreatedSide = await waitForSelectionSidePane();
    expect(recreatedSide.childSessionId).not.toBe(firstSide.childSessionId);

    await clickAddSelectionSideConversation();
    await waitForSelectionSidePanes(2);
    await clickAddSelectionSideConversation();
    const threeSides = await waitForSelectionSidePanes(3);
    expect(new Set(threeSides.map((side) => side.childSessionId)).size).toBe(3);
    // Side-pane titles below match the zh-CN locale resource.
    expect(threeSides.map((side) => side.title)).toEqual([
      "辅助对话 1",
      "辅助对话 2",
      "辅助对话 3",
    ]);

    await activateSidePaneTab(recreatedSide.tabId);
    await selectMainTimelineText("E2E_SSC_PARENT");
    await clickSelectionAction("ask-in-side-chat");
    await expectComposerState(recreatedSide.paneTestId, "", 2);
    for (const side of threeSides.filter(
      (candidate) => candidate.childSessionId !== recreatedSide.childSessionId,
    )) {
      await expectNoSelectionReferences(side.paneTestId);
    }

    const siblingSides = threeSides.filter(
      (candidate) => candidate.childSessionId !== recreatedSide.childSessionId,
    );
    const sideToClose = siblingSides[0];
    const survivingSibling = siblingSides[1];
    if (!sideToClose || !survivingSibling) {
      throw new Error("multi-open sibling side panes missing");
    }
    // The input box of a hidden tab cannot be interacted with; first perform the actual switching, and then verify that closing another tab will not lose the draft.
    await activateSidePaneTab(survivingSibling.tabId);
    await setComposerText(survivingSibling.paneTestId, "E2E_SSC_SIBLING_DRAFT");
    await closeSelectionSideTab(sideToClose.tabId);
    const remainingSides = await waitForSelectionSidePanes(2);
    expect(
      remainingSides.some((candidate) => candidate.childSessionId === sideToClose.childSessionId),
    ).toBe(false);
    await expectComposerText(survivingSibling.paneTestId, "E2E_SSC_SIBLING_DRAFT");
    await expectNoSelectionReferences(survivingSibling.paneTestId);

    await clickAddSidePaneItem("terminal");
    await waitForActiveSidePaneTab("terminal:");
    await selectMainTimelineText(PARENT_MARKER);
    await clickSelectionAction("ask-in-side-chat");
    const afterNoActiveAuxiliary = await waitForSelectionSidePanes(3);
    const remainingChildIds = new Set(remainingSides.map((side) => side.childSessionId));
    const createdForSelection = afterNoActiveAuxiliary.find(
      (side) => !remainingChildIds.has(side.childSessionId),
    );
    expect(createdForSelection).toBeDefined();
    if (!createdForSelection) {
      throw new Error("selection did not create a new auxiliary child");
    }
    await expectComposerState(createdForSelection.paneTestId, "", 1);

    // SSC28: When /side and /btw App layer commands are selected, a new auxiliary tab will be opened and the command token in the input will be removed.
    const mainPaneTestId = testId(TID_V4_SESSION_PANE, "workspace-main");
    const sidesBeforeSlashCommand = await waitForSelectionSidePanes(3);
    const knownChildIds = new Set(sidesBeforeSlashCommand.map((side) => side.childSessionId));
    await typeIntoComposerByKeyboard(mainPaneTestId, "/side");
    await clickSlashSuggestionOption("app-slash:side");
    const afterSideCommand = await waitForSelectionSidePanes(4);
    const sideCommandChild = afterSideCommand.find(
      (side) => !knownChildIds.has(side.childSessionId),
    );
    expect(sideCommandChild).toBeDefined();
    await expectComposerPlainText(mainPaneTestId, "");

    await typeIntoComposerByKeyboard(mainPaneTestId, "/btw");
    await clickSlashSuggestionOption("app-slash:btw");
    await waitForSelectionSidePanes(5);
    await expectComposerPlainText(mainPaneTestId, "");

    // SSC30: `/side` with parameters directly creates the child and submits the parameters as the first normal input.
    const childrenBeforeArgument = await waitForSelectionSidePanes(5);
    const childrenBeforeArgumentIds = new Set(
      childrenBeforeArgument.map((side) => side.childSessionId),
    );
    await setComposerText(mainPaneTestId, "/side E2E_SSC_SIDE_ARGUMENT_IDLE");
    await clickComposerSend(mainPaneTestId);
    const idleArgumentChildren = await waitForSelectionSidePanes(6);
    const idleArgumentChild = idleArgumentChildren.find(
      (side) => !childrenBeforeArgumentIds.has(side.childSessionId),
    );
    expect(idleArgumentChild).toBeDefined();
    if (!idleArgumentChild) throw new Error("/side with arguments did not create a child");
    await waitForSelectionSidePaneContaining(
      idleArgumentChild.paneTestId,
      "E2E_SSC_SIDE_ARGUMENT_IDLE",
    );
    await expectComposerPlainText(mainPaneTestId, "");

    // SSC31: `/btw <text>` is sent immediately after the parent session starts a new turn. The parameter command only starts the child.
    // Do not change the parent session's current turn to queue/guide.
    await setComposerText(mainPaneTestId, "Reply with exactly E2E_SSC_RUNNING_PARENT");
    await clickComposerSend(mainPaneTestId);
    await waitForV4ConversationState(
      // The V4 running state comes from the visible Stop projection and does not rely on the activeInputId image of the old store.
      (state) => state.state === "streaming",
      "SSC31 parent turn is not actually running",
    );
    const childrenBeforeRunningArgument = await waitForSelectionSidePanes(6);
    const childrenBeforeRunningArgumentIds = new Set(
      childrenBeforeRunningArgument.map((side) => side.childSessionId),
    );
    await setComposerText(mainPaneTestId, "/btw E2E_SSC_SIDE_ARGUMENT_RUNNING");
    await clickComposerSend(mainPaneTestId);
    const runningArgumentChildren = await waitForSelectionSidePanes(7);
    const runningArgumentChild = runningArgumentChildren.find(
      (side) => !childrenBeforeRunningArgumentIds.has(side.childSessionId),
    );
    expect(runningArgumentChild).toBeDefined();
    if (!runningArgumentChild)
      throw new Error("/btw with arguments while running did not create a child");
    await waitForSelectionSidePaneContaining(
      runningArgumentChild.paneTestId,
      "E2E_SSC_SIDE_ARGUMENT_RUNNING",
    );
    await expectComposerPlainText(mainPaneTestId, "");

    // SSC29: The `/` panel of the composer of the auxiliary dialogue itself does not provide /side and /btw, and the CLI command display is not affected.
    const activeSideAfterBtw = await waitForActiveSelectionSidePane();
    await typeIntoComposerByKeyboard(activeSideAfterBtw.paneTestId, "/");
    await expectSlashPanelWithoutSideCommands();
    await dismissSlashPanel(activeSideAfterBtw.paneTestId);

    // SSC29: /side and /btw are not provided in draft state (session is not created).
    await openNewTaskDraft();
    await typeIntoComposerByKeyboard(mainPaneTestId, "/");
    await expectSlashPanelWithoutSideCommands();
    await dismissSlashPanel(mainPaneTestId);
  });

  it("SSC37/38/39/40/41/42: The auxiliary dialogue timeline reuses the main dialogue selection annotation and writes it to the auxiliary composer", async function () {
    this.timeout(240000);
    await prepareV4ConversationE2E({ resetDraftBeforeProvider: true });
    await pinE2ELocale("zh-CN");
    const mainPaneTestId = testId(TID_V4_SESSION_PANE, "workspace-main");
    // The auxiliary composer left in the previous use case is still mounted; the single point Lexical bridge may not be on the main input box, and real keyboard input is used instead.
    await setComposerText(mainPaneTestId, `Reply with exactly ${PARENT_MARKER}`);
    await clickComposerSend(mainPaneTestId);
    await waitForSelectableMainTimelineText(PARENT_MARKER, 60000);
    await waitForV4ConversationState(
      (state) => state.state === "idle" && state.activeInputId === null,
      "SSC37 parent session did not complete",
    );

    const sideA = await openBareSideChat(mainPaneTestId);
    await setComposerText(sideA.paneTestId, SIDE_COMMENT_SEED);
    await clickComposerSend(sideA.paneTestId);
    await waitForSelectableMainTimelineText(SIDE_COMMENT_TARGET, 60000, sideA.paneTestId);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "SSC37 side chat did not complete",
      30000,
      sideA.tabId,
    );

    // SSC37: Auxiliary timeline selection → The floating layer only has “Comments” → After saving, only the auxiliary composer and auxiliary text drawing numbers will be entered.
    await selectMainTimelineText(SIDE_COMMENT_TARGET, sideA.paneTestId);
    expect(await readSelectionMenuActions()).toEqual(["comment"]);
    await clickSelectionAction("comment");
    await typeSelectionComment(SIDE_COMMENT_NOTE);
    await $("[data-conversation-selection-comment-save]").click();
    await $("[data-conversation-selection-comment-editor]").waitForDisplayed({ reverse: true });
    await waitForPaneAnnotations(sideA.paneTestId, 1);
    expect(await readPaneComposerReferenceCount(mainPaneTestId)).toBeNull();
    expect(await readPaneAnnotationMarkCount(mainPaneTestId)).toBe(0);

    // SSC42 + SSC39: Collapse and then expand the sidebar, the focus does not automatically return to the auxiliary input box; the saved comments and numbers are still there.
    await toggleSidePane(sideA.paneTestId, "collapse");
    await toggleSidePane(sideA.paneTestId, "expand");
    expect(await isFocusInsideComposer(sideA.paneTestId)).toBe(false);
    await waitForPaneAnnotations(sideA.paneTestId, 1);

    // SSC38: Collapse the sidebar during comment input → discard the input; do not reload after expansion.
    await selectMainTimelineText(SIDE_COMMENT_TARGET, sideA.paneTestId);
    await clickSelectionAction("comment");
    await typeSelectionComment(SIDE_COMMENT_DISCARD);
    await toggleSidePane(sideA.paneTestId, "collapse");
    await expectNoSelectionOverlay();
    await toggleSidePane(sideA.paneTestId, "expand");
    await expectNoSelectionOverlayStays();
    await waitForPaneAnnotations(sideA.paneTestId, 1);

    // SSC39: Another auxiliary tab's composer does not have this comment.
    const sideB = await openBareSideChat(mainPaneTestId);
    expect(await readPaneComposerReferenceCount(sideB.paneTestId)).toBeNull();
    expect(await readPaneAnnotationMarkCount(sideB.paneTestId)).toBe(0);

    // SSC38: Switch to another auxiliary tab during input → discard the original tab input; switch back without restarting. SSC39: Comments are still there after switching back.
    await activateSidePaneTab(sideA.tabId);
    await waitForActiveSidePaneTab(sideA.tabId);
    await selectMainTimelineText(SIDE_COMMENT_TARGET, sideA.paneTestId);
    await clickSelectionAction("comment");
    await typeSelectionComment(SIDE_COMMENT_DISCARD);
    await activateSidePaneTab(sideB.tabId);
    await waitForActiveSidePaneTab(sideB.tabId);
    await expectNoSelectionOverlay();
    await activateSidePaneTab(sideA.tabId);
    await waitForActiveSidePaneTab(sideA.tabId);
    await expectNoSelectionOverlayStays();
    await waitForPaneAnnotations(sideA.paneTestId, 1);
    expect(await readPaneComposerReferenceCount(sideB.paneTestId)).toBeNull();

    // SSC40: Click the main dialogue in the middle of the auxiliary input → input is discarded; the main dialogue "Ask a question in the auxiliary dialogue" enters the current auxiliary tab as usual.
    await selectMainTimelineText(SIDE_COMMENT_TARGET, sideA.paneTestId);
    await clickSelectionAction("comment");
    await typeSelectionComment(SIDE_COMMENT_DISCARD);
    await $(`[data-testid="${mainPaneTestId}"] [data-testid="${TID_V4_COMPOSER_INPUT}"]`).click();
    await expectNoSelectionOverlay();
    await selectMainTimelineText(PARENT_MARKER);
    expect(await readSelectionMenuActions()).toContain("ask-in-side-chat");
    await clickSelectionAction("ask-in-side-chat");
    await waitForPaneComposerReferenceCount(sideA.paneTestId, 2);
    expect(await readPaneComposerReferenceCount(sideB.paneTestId)).toBeNull();
    expect(await readPaneComposerReferenceCount(mainPaneTestId)).toBeNull();

    // SSC41: Box selection in auxiliary dialog output; Esc only closes the floating layer and does not stop the auxiliary dialog; comments can be saved in the output.
    await setComposerText(sideA.paneTestId, SIDE_COMMENT_RUNNING);
    await clickComposerSend(sideA.paneTestId);
    await waitForV4Pane(
      (pane) => pane.canStop && pane.timelineText.includes("ssc-side-live-2"),
      "SSC41 side chat did not start streaming output",
      30000,
      sideA.tabId,
    );
    // The paragraph being output is gradually appearing word by word, and the text nodes are unstable; select the first paragraph that has been output (the second paragraph has appeared).
    await waitForSelectableMainTimelineText(SIDE_LIVE_PARA, 30000, sideA.paneTestId);
    await selectMainTimelineText(SIDE_LIVE_PARA, sideA.paneTestId);
    expect(await readSelectionMenuActions()).toEqual(["comment"]);
    await browser.keys("Escape");
    await expectNoSelectionOverlay();
    const beforeEscape = (await getV4PaneSnapshot(sideA.tabId)).timelineText.length;
    // The stop command takes effect asynchronously: first cross two increment intervals, and then confirm that it can still be stopped and the text continues to grow, excluding "stop has been issued but has not yet landed".
    await browser.pause(3200);
    const afterEscape = await getV4PaneSnapshot(sideA.tabId);
    expect(afterEscape.canStop).toBe(true);
    expect(afterEscape.timelineText.length).toBeGreaterThan(beforeEscape + 10);
    await selectMainTimelineText(SIDE_LIVE_PARA, sideA.paneTestId);
    await clickSelectionAction("comment");
    await typeSelectionComment(SIDE_COMMENT_NOTE);
    await $("[data-conversation-selection-comment-save]").click();
    await $("[data-conversation-selection-comment-editor]").waitForDisplayed({ reverse: true });
    await waitForPaneComposerReferenceCount(sideA.paneTestId, 1);
    // When composer is waiting to send comments, the stop button will be replaced by a send button, and canStop no longer represents the running state; instead, it depends on whether the text continues to be output.
    const afterSave = (await getV4PaneSnapshot(sideA.tabId)).timelineText.length;
    await waitForV4Pane(
      (pane) => pane.timelineText.length > afterSave + 10,
      "SSC41 side chat did not continue outputting after the annotation was saved",
      15000,
      sideA.tabId,
    );

    // SSC38: Close the tab when the menu is displayed, and the floating layer disappears with the tab.
    await selectMainTimelineText(SIDE_LIVE_PARA, sideA.paneTestId);
    await closeSelectionSideTab(sideA.tabId);
    await expectNoSelectionOverlay();
  });
});

async function selectMainTimelineText(
  text: string,
  paneTestId = testId(TID_V4_SESSION_PANE, "workspace-main"),
): Promise<void> {
  await browser.execute(() => {
    const state = window as Window & { __selectionTrace?: { events: unknown[]; stop(): void } };
    state.__selectionTrace?.stop();
    const events: unknown[] = [];
    const types = ["mousedown", "mouseup", "selectionchange", "scroll", "resize", "focusin"];
    const listener = (event: Event) => {
      const selection = window.getSelection();
      events.push({
        type: event.type,
        time: performance.now(),
        text: selection?.toString(),
        target: (event.target as Element)?.getAttribute?.("data-testid"),
        anchor: selection?.anchorNode?.parentElement
          ?.closest("[data-row-id]")
          ?.getAttribute("data-row-id"),
        focused: document.activeElement?.getAttribute("data-testid"),
        tooltip: Boolean(document.querySelector("[data-conversation-selection-tooltip]")),
      });
    };
    for (const type of types) window.addEventListener(type, listener, true);
    state.__selectionTrace = {
      events,
      stop: () => {
        for (const type of types) window.removeEventListener(type, listener, true);
      },
    };
  });
  // The last reference action may retain the selection; dragging over the old selection becomes HTML drag-and-drop rather than redrawing the words.
  await browser.execute(() => window.getSelection()?.removeAllRanges());
  // The old helper directly changes the DOM Range and retries mouseup; it bypasses native selection and pane focus updates.
  // Here only text coordinates are read, interaction is done by real pointer drag; scrolling precedes pointerdown.
  const locator = (id: string, targetText: string, scroll: boolean) => {
    const pane = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    if (!pane) throw new Error("Missing main pane");
    const walker = document.createTreeWalker(pane, NodeFilter.SHOW_TEXT);
    let found: { node: Node; offset: number } | null = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const value = node.textContent ?? "";
      const offset = value.indexOf(targetText);
      if (offset < 0 || !node.parentElement?.closest("[data-row-id]")) continue;
      found ??= { node, offset };
      if (value.trim() === targetText) {
        found = { node, offset };
        break;
      }
    }
    if (!found) throw new Error(`Main timeline is missing the selected text: ${targetText}`);
    if (scroll) found.node.parentElement?.scrollIntoView({ block: "center", behavior: "instant" });
    const range = document.createRange();
    range.setStart(found.node, found.offset);
    range.setEnd(found.node, found.offset + 1);
    const first = range.getBoundingClientRect();
    range.setStart(found.node, found.offset + targetText.length - 1);
    range.setEnd(found.node, found.offset + targetText.length);
    const last = range.getBoundingClientRect();
    return {
      x1: Math.ceil(first.left),
      y1: Math.round(first.top + first.height / 2),
      x2: Math.floor(last.right),
      y2: Math.round(last.top + last.height / 2),
    };
  };
  const readLayoutTransitions = (id: string): string[] => {
    const pane = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    if (!pane) return ["missing-pane"];
    return document.getAnimations().flatMap((animation) => {
      if (!(animation instanceof CSSTransition) || animation.playState !== "running") return [];
      if (!["width", "max-width", "height", "transform"].includes(animation.transitionProperty))
        return [];
      const target = (animation.effect as KeyframeEffect | null)?.target;
      return target instanceof Element && (pane.contains(target) || target.contains(pane))
        ? [animation.transitionProperty]
        : [];
    });
  };
  // After the auxiliary panel is retracted, the main column will also make a width transition across the breakpoint; dynamic height measurement will scroll the text another 59px.
  // Wait until the actual layout transition is completed before taking the coordinates to avoid dragging adjacent rows with old coordinates.
  await browser.waitUntil(
    async () => (await browser.execute(readLayoutTransitions, paneTestId)).length === 0,
    {
      timeout: 10000,
      timeoutMsg:
        "Main timeline layout transition has not finished; cannot start native text selection",
    },
  );
  await browser.execute(locator, paneTestId, text, true);
  const position = await browser.execute(locator, paneTestId, text, false);
  expect(await browser.execute(readLayoutTransitions, paneTestId)).toEqual([]);
  await browser.performActions([
    {
      type: "pointer",
      id: "selection-drag",
      parameters: { pointerType: "mouse" },
      actions: [
        { type: "pointerMove", x: position.x1, y: position.y1, duration: 0 },
        { type: "pointerDown", button: 0 },
        { type: "pointerMove", x: position.x2, y: position.y2, duration: 200 },
        { type: "pointerUp", button: 0 },
      ],
    },
  ]);
  await browser.releaseActions();
  try {
    await browser.waitUntil(
      () => browser.execute((expected) => window.getSelection()?.toString() === expected, text),
      { timeout: 5000, timeoutMsg: `Real drag selection did not select the target text: ${text}` },
    );
    await $("[data-conversation-selection-tooltip]").waitForDisplayed({ timeout: 5000 });
  } catch (error) {
    const events = await browser.execute(
      () =>
        (window as Window & { __selectionTrace?: { events: unknown[] } }).__selectionTrace?.events,
    );
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "selection-events.json"),
      JSON.stringify(
        {
          text,
          position,
          currentPosition: await browser.execute(locator, paneTestId, text, false),
          events,
        },
        null,
        2,
      ),
    );
    throw error;
  } finally {
    await browser.execute(() =>
      (window as Window & { __selectionTrace?: { stop(): void } }).__selectionTrace?.stop(),
    );
  }
}

async function waitForSelectableMainTimelineText(
  text: string,
  timeout: number,
  paneTestId = testId(TID_V4_SESSION_PANE, "workspace-main"),
): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (paneTestId, targetText) => {
          const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
          if (!pane) return false;
          const walker = document.createTreeWalker(pane, NodeFilter.SHOW_TEXT);
          let node = walker.nextNode();
          while (node) {
            if (
              node.textContent?.trim() === targetText &&
              node.parentElement?.closest("[data-row-id]")
            ) {
              return true;
            }
            node = walker.nextNode();
          }
          return false;
        },
        paneTestId,
        text,
      ),
    {
      timeout,
      timeoutMsg: `Selectable text did not appear in the timeline: ${text}`,
    },
  );
}

async function waitForSelectionSidePane(): Promise<{
  childSessionId: string;
  paneTestId: string;
  tabId: string;
}> {
  let result: { childSessionId: string; paneTestId: string; tabId: string } | null = null;
  await browser.waitUntil(
    async () => {
      result = await browser.execute((panePrefix) => {
        const tab = document.querySelector<HTMLElement>(
          '[data-side-pane-tab-id^="selection-side-chat:"]',
        );
        const tabId = tab?.dataset.sidePaneTabId;
        if (!tabId) return null;
        const paneTestId = `${panePrefix}-${tabId}`;
        const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
        const childSessionId = pane?.dataset.sessionId;
        return childSessionId ? { childSessionId, paneTestId, tabId } : null;
      }, TID_V4_SESSION_PANE);
      return result !== null;
    },
    { timeout: 30000, timeoutMsg: "Selection side pane did not open" },
  );
  if (!result) throw new Error("selection side pane result missing");
  return result;
}

async function waitForSelectionSidePanes(expectedCount: number): Promise<
  Array<{
    childSessionId: string;
    paneTestId: string;
    tabId: string;
    title: string;
  }>
> {
  let result: Array<{
    childSessionId: string;
    paneTestId: string;
    tabId: string;
    title: string;
  }> = [];
  await browser.waitUntil(
    async () => {
      result = await browser.execute(
        (panePrefix) =>
          Array.from(
            document.querySelectorAll<HTMLElement>(
              '[data-side-pane-tab-id^="selection-side-chat:"]',
            ),
          ).flatMap((tab) => {
            const tabId = tab.dataset.sidePaneTabId;
            if (!tabId) return [];
            const paneTestId = `${panePrefix}-${tabId}`;
            const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
            const childSessionId = pane?.dataset.sessionId;
            return childSessionId
              ? [{ childSessionId, paneTestId, tabId, title: tab.innerText.trim() }]
              : [];
          }),
        TID_V4_SESSION_PANE,
      );
      return result.length === expectedCount;
    },
    {
      timeout: 30000,
      timeoutMsg: `Selection side pane count is not ${expectedCount}`,
    },
  );
  return result;
}

async function clickAddSelectionSideConversation(): Promise<void> {
  await clickAddSidePaneItem("selection-side-conversation");
}

async function clickAddSidePaneItem(
  itemId: "selection-side-conversation" | "terminal",
): Promise<void> {
  // Reason for fix: Radix DropdownMenu trigger relies on pointerdown gesture, element.click()
  // Or a separate WebDriver click is unstable under Electron; the same caliber as e2ecase-regression,
  // Dispatch the complete sequence of pointer/mouse/click events to activate triggers and menu items.
  const dispatchActivationScript = (selector: string) => {
    const target = document.querySelector<HTMLElement>(selector);
    if (!target) return false;
    target.scrollIntoView({ block: "center", inline: "nearest" });
    target.focus();
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
      const event = type.startsWith("pointer")
        ? new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            button: 0,
            pointerId: 1,
            pointerType: "mouse",
            isPrimary: true,
          })
        : new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 });
      target.dispatchEvent(event);
    }
    return true;
  };
  await browser.waitUntil(
    async () => browser.execute(dispatchActivationScript, "[data-side-pane-add-trigger]"),
    { timeout: 15000, timeoutMsg: "Side Pane new-tab button does not exist" },
  );
  const itemSelector = `[data-state="active"] [data-side-pane-open-tab-item="${itemId}"]`;
  await browser.waitUntil(
    async () =>
      browser.execute((selector) => Boolean(document.querySelector(selector)), itemSelector),
    { timeout: 15000, timeoutMsg: `${itemId} new-item menu did not open` },
  );
  const clicked = await browser.execute(dispatchActivationScript, itemSelector);
  expect(clicked).toBe(true);
}

async function waitForActiveSidePaneTab(idPrefix: string): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute((nextIdPrefix) => {
        const activeTab = document.querySelector<HTMLElement>(
          '[data-side-pane-tab-id][data-state="active"]',
        );
        return activeTab?.dataset.sidePaneTabId?.startsWith(nextIdPrefix) ?? false;
      }, idPrefix),
    {
      timeout: 30000,
      timeoutMsg: `Side Pane active tab is not ${idPrefix}`,
    },
  );
}

async function activateSidePaneTab(tabId: string): Promise<void> {
  const clicked = await browser.execute((targetTabId) => {
    const tab = document.querySelector<HTMLElement>(
      `[data-side-pane-tab-id="${CSS.escape(targetTabId)}"]`,
    );
    tab?.click();
    return Boolean(tab);
  }, tabId);
  expect(clicked).toBe(true);
}

async function setComposerText(paneTestId: string, text: string): Promise<void> {
  // When multiple panes share a testid, the single-click Lexical bridge may not be on the target input; input through the real keyboard.
  await clearComposerByKeyboard(paneTestId);
  await browser.keys(text.split(""));
  await expectComposerPlainText(paneTestId, text);
}

async function expectComposerState(
  paneTestId: string,
  text: string,
  referenceCount: number,
): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (nextPaneTestId, inputTestId, expectedText, expectedReferenceCount) => {
          const pane = document.querySelector<HTMLElement>(`[data-testid="${nextPaneTestId}"]`);
          const input = pane?.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
          return (
            (input?.textContent ?? "").trim() === expectedText &&
            pane?.querySelector(
              `[data-conversation-selection-reference-count="${expectedReferenceCount}"]`,
            ) !== null
          );
        },
        paneTestId,
        TID_V4_COMPOSER_INPUT,
        text,
        referenceCount,
      ),
    {
      timeout: 15000,
      timeoutMsg: `Composer draft or reference count did not match: ${paneTestId}`,
    },
  );
}

async function expectNoSelectionReferences(paneTestId: string): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute((nextPaneTestId) => {
        const pane = document.querySelector<HTMLElement>(`[data-testid="${nextPaneTestId}"]`);
        return (
          pane !== null &&
          pane.querySelector("[data-conversation-selection-reference-count]") === null
        );
      }, paneTestId),
    {
      timeout: 15000,
      timeoutMsg: `A non-target side chat received the selection reference: ${paneTestId}`,
    },
  );
}

async function expectComposerText(paneTestId: string, text: string): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (nextPaneTestId, inputTestId, expectedText) => {
          const pane = document.querySelector<HTMLElement>(`[data-testid="${nextPaneTestId}"]`);
          const input = pane?.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
          return (
            (
              input as
                | (HTMLElement & {
                    __pixcodeLexicalInputE2E?: { getText: () => string };
                  })
                | undefined
            )?.__pixcodeLexicalInputE2E?.getText() === expectedText
          );
        },
        paneTestId,
        TID_V4_COMPOSER_INPUT,
        text,
      ),
    {
      timeout: 15000,
      timeoutMsg: `Composer draft did not match: ${paneTestId}`,
    },
  );
}

async function clickComposerSend(paneTestId: string): Promise<void> {
  const clicked = await browser.execute(
    (nextPaneTestId, sendTestId) => {
      const pane = document.querySelector<HTMLElement>(`[data-testid="${nextPaneTestId}"]`);
      const button = pane?.querySelector<HTMLButtonElement>(`[data-testid="${sendTestId}"]`);
      if (!button || button.disabled) return false;
      button.click();
      return true;
    },
    paneTestId,
    TID_V4_COMPOSER_SEND,
  );
  expect(clicked).toBe(true);
}

async function waitForActiveSelectionSidePane(): Promise<{
  childSessionId: string;
  paneTestId: string;
  tabId: string;
}> {
  let result: { childSessionId: string; paneTestId: string; tabId: string } | null = null;
  await browser.waitUntil(
    async () => {
      result = await browser.execute((panePrefix) => {
        const tab = document.querySelector<HTMLElement>(
          '[data-side-pane-tab-id^="selection-side-chat:"][data-state="active"]',
        );
        const tabId = tab?.dataset.sidePaneTabId;
        if (!tabId) return null;
        const paneTestId = `${panePrefix}-${tabId}`;
        const childSessionId = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`)
          ?.dataset.sessionId;
        return childSessionId ? { childSessionId, paneTestId, tabId } : null;
      }, TID_V4_SESSION_PANE);
      return result !== null;
    },
    { timeout: 30000, timeoutMsg: "No active selection side pane" },
  );
  if (!result) throw new Error("active selection side pane missing");
  return result;
}

async function waitForSelectionSidePaneContaining(
  paneTestId: string,
  marker: string,
): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (nextPaneTestId, nextMarker) =>
          document
            .querySelector<HTMLElement>(`[data-testid="${nextPaneTestId}"]`)
            ?.innerText.includes(nextMarker) ?? false,
        paneTestId,
        marker,
      ),
    { timeout: 60000, timeoutMsg: `Selection side pane did not show ${marker}` },
  );
}

/** The slash panel is triggered by real keyboard events, and waits for the visible text to converge after typing once. */
async function typeIntoComposerByKeyboard(paneTestId: string, text: string): Promise<void> {
  await setComposerText(paneTestId, text);
}

/** Clearing that does not rely on bridge: select all + Backspace (real key sequence, Lexical handles normally). */
async function clearComposerByKeyboard(paneTestId: string): Promise<void> {
  const inputSelector = `[data-testid="${paneTestId}"] [data-testid="${TID_V4_COMPOSER_INPUT}"]`;
  const input = $(inputSelector);
  await input.waitForClickable({ timeout: 15000 });
  await input.click();
  const modifier = process.platform === "darwin" ? "Meta" : "Control";
  await browser.keys([modifier, "a"]);
  await browser.keys("Backspace");
  await browser.waitUntil(
    async () =>
      browser.execute(
        (selector) =>
          (document.querySelector<HTMLElement>(selector)?.textContent ?? "").trim() === "",
        inputSelector,
      ),
    { timeout: 10000, timeoutMsg: `Failed to clear the composer: ${paneTestId}` },
  );
}

/** Does not rely on bridge's composer text assertion (bridge may fall off in multi-composer scenarios). */
async function expectComposerPlainText(paneTestId: string, text: string): Promise<void> {
  const inputSelector = `[data-testid="${paneTestId}"] [data-testid="${TID_V4_COMPOSER_INPUT}"]`;
  await browser.waitUntil(
    async () =>
      browser.execute(
        (selector, expectedText) =>
          (document.querySelector<HTMLElement>(selector)?.textContent ?? "").trim() ===
          expectedText,
        inputSelector,
        text,
      ),
    { timeout: 15000, timeoutMsg: `Composer text did not match: ${paneTestId}` },
  );
}

async function clickSlashSuggestionOption(optionId: string): Promise<void> {
  // Reason for repair: The panel may be closed instantly due to the editor being out of focus (new auxiliary tab autofocus); "Check first and then click" twice
  // The round trip option will disappear. Here the search and mousedown are combined into a single atomic script and retried as a whole.
  // MentionPanel option fires onSelect in onMouseDown, element.click() doesn't hit.
  await browser.waitUntil(
    async () =>
      browser.execute((nextOptionId) => {
        const option = document.querySelector<HTMLButtonElement>(
          `[data-option-id="${CSS.escape(nextOptionId)}"]`,
        );
        if (!option) return false;
        option.dispatchEvent(
          new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
        );
        return true;
      }, optionId),
    { timeout: 15000, timeoutMsg: `Slash panel did not show option: ${optionId}` },
  );
}

async function expectSlashPanelWithoutSideCommands(): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (panelTestId) => Boolean(document.querySelector(`[data-testid="${panelTestId}"]`)),
        TID_PROMPT_SUGGESTION_PANEL,
      ),
    { timeout: 15000, timeoutMsg: "Slash panel did not open" },
  );
  // SSC29 only restricts auxiliary dialogue entries; legitimate App commands added later such as /plan are not prohibited.
  const appCommands = await browser.execute(() =>
    [...document.querySelectorAll('[data-option-id^="app-slash:"]')].map((node) =>
      node.getAttribute("data-option-id"),
    ),
  );
  expect(appCommands).not.toContain("app-slash:side");
  expect(appCommands).not.toContain("app-slash:btw");
}

async function dismissSlashPanel(paneTestId: string): Promise<void> {
  await browser.keys("Escape");
  await clearComposerByKeyboard(paneTestId);
}

async function openNewTaskDraft(): Promise<void> {
  await startDraftFromProject(DEFAULT_WORKSPACE);
  await waitForV4ConversationState(
    (state) => state.sessionId === null && state.taskId === null,
    "Project did not enter an empty draft state",
  );
}

async function closeSelectionSideTab(tabId?: string): Promise<void> {
  const clicked = await browser.execute((targetTabId) => {
    const tab = document.querySelector<HTMLElement>(
      targetTabId
        ? `[data-side-pane-tab-id="${CSS.escape(targetTabId)}"]`
        : '[data-side-pane-tab-id^="selection-side-chat:"]',
    );
    const button = tab?.querySelector<HTMLButtonElement>("button");
    button?.click();
    return Boolean(button);
  }, tabId);
  expect(clicked).toBe(true);
}

/** Use bare `/btw` to create and activate an empty auxiliary dialog; identify new tabs by tab id difference, and are not affected by hidden tabs of other parent tasks. */
async function openBareSideChat(
  mainPaneTestId: string,
): Promise<{ paneTestId: string; tabId: string }> {
  const previousTabIds = await readSelectionSideTabIds();
  await typeIntoComposerByKeyboard(mainPaneTestId, "/btw");
  await clickSlashSuggestionOption("app-slash:btw");
  let tabId = "";
  await browser.waitUntil(
    async () => {
      tabId = (await readSelectionSideTabIds()).find((id) => !previousTabIds.includes(id)) ?? "";
      return Boolean(tabId);
    },
    { timeout: 30000, timeoutMsg: "Bare /btw did not create a new side tab" },
  );
  await waitForV4Pane((pane) => Boolean(pane.sessionId), "Side chat is not ready", 30000, tabId);
  await waitForActiveSidePaneTab(tabId);
  return { paneTestId: testId(TID_V4_SESSION_PANE, tabId), tabId };
}

async function readSelectionSideTabIds(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(
      document.querySelectorAll<HTMLElement>('[data-side-pane-tab-id^="selection-side-chat:"]'),
      (tab) => tab.dataset.sidePaneTabId ?? "",
    ).filter(Boolean),
  );
}

/** Action buttons in the floating layer of the current selection, in DOM order. */
async function readSelectionMenuActions(): Promise<string[]> {
  await $("[data-conversation-selection-tooltip]").waitForDisplayed({ timeout: 5000 });
  return browser.execute(() =>
    Array.from(
      document.querySelectorAll<HTMLElement>(
        "[data-conversation-selection-tooltip] [data-conversation-selection-action]",
      ),
      (button) => button.dataset.conversationSelectionAction ?? "",
    ),
  );
}

/** The number of references in composer; exclude chips on the timeline history user row. */
async function readPaneComposerReferenceCount(paneTestId: string): Promise<number | null> {
  return browser.execute((nextPaneTestId) => {
    const pane = document.querySelector<HTMLElement>(`[data-testid="${nextPaneTestId}"]`);
    const chip = Array.from(
      pane?.querySelectorAll<HTMLElement>("[data-conversation-selection-reference-count]") ?? [],
    )
      .filter((candidate) => !candidate.closest("[data-row-id]"))
      .at(-1);
    return chip ? Number(chip.dataset.conversationSelectionReferenceCount) : null;
  }, paneTestId);
}

async function waitForPaneComposerReferenceCount(paneTestId: string, count: number): Promise<void> {
  await browser.waitUntil(
    async () => (await readPaneComposerReferenceCount(paneTestId)) === count,
    { timeout: 15000, timeoutMsg: `Composer annotation count is not ${count}: ${paneTestId}` },
  );
}

async function readPaneAnnotationMarkCount(paneTestId: string): Promise<number> {
  return browser.execute(
    (nextPaneTestId) =>
      document
        .querySelector<HTMLElement>(`[data-testid="${nextPaneTestId}"]`)
        ?.querySelectorAll("[data-conversation-annotation-marks] [data-annotation-number-variant]")
        .length ?? 0,
    paneTestId,
  );
}

/** composer has count comments, and the pane text draws the same number of numbered markers. */
async function waitForPaneAnnotations(paneTestId: string, count: number): Promise<void> {
  await waitForPaneComposerReferenceCount(paneTestId, count);
  await browser.waitUntil(async () => (await readPaneAnnotationMarkCount(paneTestId)) === count, {
    timeout: 15000,
    timeoutMsg: `Body annotation number count is not ${count}: ${paneTestId}`,
  });
}

async function expectNoSelectionOverlay(): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(
        () =>
          !document.querySelector("[data-conversation-selection-tooltip]") &&
          !document.querySelector("[data-conversation-selection-comment-editor]"),
      ),
    { timeout: 5000, timeoutMsg: "Selection popover or annotation input did not close" },
  );
}

/** The floating layer cannot pop up again after it is restored to visibility: confirm it is closed first, and then observe for a while that it is still closed. */
async function expectNoSelectionOverlayStays(): Promise<void> {
  await expectNoSelectionOverlay();
  // The floating layer is scheduled by rAF to recheck the selection; the observation window covers multiple frames with the sidebar expansion animation.
  await browser.pause(1000);
  await expectNoSelectionOverlay();
}

async function toggleSidePane(paneTestId: string, target: "collapse" | "expand"): Promise<void> {
  await $(`[data-testid="${TID_SIDE_PANE_TOGGLE}"]`).click();
  await $(
    `[data-testid="${paneTestId}"] [data-testid="${TID_V4_COMPOSER_INPUT}"]`,
  ).waitForDisplayed({ reverse: target === "collapse", timeout: 15000 });
  if (target === "collapse") return;
  // The expansion width of the sidebar is driven by animation (not all CSS transitions), and the coordinates will be dragged while the text is still moving horizontally;
  // Wait until two consecutive samples of the pane position are consistent before continuing to delineate words.
  let previous = "";
  await browser.waitUntil(
    async () => {
      const rect = await browser.execute((nextPaneTestId) => {
        const box = document
          .querySelector<HTMLElement>(`[data-testid="${nextPaneTestId}"]`)
          ?.getBoundingClientRect();
        return box ? `${box.left}:${box.width}` : "";
      }, paneTestId);
      const stable = rect !== "" && rect === previous;
      previous = rect;
      return stable;
    },
    {
      timeout: 10000,
      interval: 200,
      timeoutMsg: `Layout did not stabilize after expanding the sidebar: ${paneTestId}`,
    },
  );
}

async function isFocusInsideComposer(paneTestId: string): Promise<boolean> {
  return browser.execute(
    (nextPaneTestId, inputTestId) => {
      const input = document.querySelector<HTMLElement>(
        `[data-testid="${nextPaneTestId}"] [data-testid="${inputTestId}"]`,
      );
      return Boolean(input && document.activeElement && input.contains(document.activeElement));
    },
    paneTestId,
    TID_V4_COMPOSER_INPUT,
  );
}
