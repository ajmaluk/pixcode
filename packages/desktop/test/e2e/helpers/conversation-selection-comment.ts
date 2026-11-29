import { TID_V4_SESSION_PANE, testId } from "@pixcode/shared/test-ids";

const MAIN_PANE = testId(TID_V4_SESSION_PANE, "workspace-main");

/** Read the first and last coordinates of the target text in the main timeline; priority is given to text nodes that match the entire paragraph such as table cells. */
function locateTimelineText(paneTestId: string, targetText: string, scroll: boolean) {
  const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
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
  if (!found) throw new Error(`Main timeline has no selection text: ${targetText}`);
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
}

/**
 * Drag the real pointer to select the main timeline text and wait for the selection floating layer to appear.
 * The target is not scrolled when scroll=false: scrolling during the answer output process will cause the timeline to exit "Follow to the End" and change the scene being tested.
 */
export async function dragSelectMainTimelineText(
  text: string,
  options: { scroll?: boolean } = {},
): Promise<void> {
  if (options.scroll !== false) await browser.execute(locateTimelineText, MAIN_PANE, text, true);
  // The timeline will scroll when the answer is output, and the text may have moved between positioning the coordinates and pressing the mouse; if it is not selected, reposition it and drag it again.
  let actual = "";
  let position = { x1: 0, y1: 0, x2: 0, y2: 0 };
  for (let attempt = 0; attempt < 5; attempt += 1) {
    // The previous action may retain the selection; dragging over the old selection becomes HTML drag-and-drop rather than redrawing the words.
    await browser.execute(() => window.getSelection()?.removeAllRanges());
    position = await browser.execute(locateTimelineText, MAIN_PANE, text, false);
    await browser.performActions([
      {
        type: "pointer",
        id: "selection-comment-drag",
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
    actual = await browser.execute(() => window.getSelection()?.toString() ?? "");
    if (actual === text) break;
  }
  if (actual !== text) {
    throw new Error(
      `Real drag selection did not select the target text: ${text}; actual selection=${JSON.stringify(actual)} position=${JSON.stringify(position)}`,
    );
  }
  await $("[data-conversation-selection-tooltip]").waitForDisplayed({ timeout: 5000 });
}

/** Drag the real pointer from the first word of startText to the last word of endText (can span paragraphs and code blocks), and wait for the selection floating layer to appear. */
export async function dragSelectMainTimelineRange(
  startText: string,
  endText: string,
): Promise<void> {
  await browser.execute(() => window.getSelection()?.removeAllRanges());
  await browser.execute(locateTimelineText, MAIN_PANE, startText, true);
  const start = await browser.execute(locateTimelineText, MAIN_PANE, startText, false);
  const end = await browser.execute(locateTimelineText, MAIN_PANE, endText, false);
  await browser.performActions([
    {
      type: "pointer",
      id: "selection-comment-drag",
      parameters: { pointerType: "mouse" },
      actions: [
        { type: "pointerMove", x: start.x1, y: start.y1, duration: 0 },
        { type: "pointerDown", button: 0 },
        { type: "pointerMove", x: end.x2, y: end.y2, duration: 300 },
        { type: "pointerUp", button: 0 },
      ],
    },
  ]);
  await browser.releaseActions();
  await browser.waitUntil(
    () =>
      browser.execute(
        (first, last) => {
          const selected = window.getSelection()?.toString() ?? "";
          return selected.startsWith(first) && selected.endsWith(last);
        },
        startText,
        endText,
      ),
    {
      timeout: 5000,
      timeoutMsg: `Real drag selection did not select the range: ${startText} → ${endText}`,
    },
  );
  await $("[data-conversation-selection-tooltip]").waitForDisplayed({ timeout: 5000 });
}

/** Overlay may be remounted in selectionchange/rAF; check and click are combined into an atomic script and retried as a whole. */
export async function clickSelectionAction(
  action: "comment" | "add-to-task" | "ask-in-side-chat",
): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute((nextAction) => {
        const button = document.querySelector<HTMLButtonElement>(
          `[data-conversation-selection-action="${nextAction}"]`,
        );
        if (!button || button.disabled) return false;
        button.click();
        return true;
      }, action),
    { timeout: 30000, timeoutMsg: `Text-selection action is unavailable: ${action}` },
  );
}

/** Use the real keyboard to input comments in the comment floating layer. */
export async function typeSelectionComment(comment: string): Promise<void> {
  const input = await $("[data-conversation-selection-comment-input]");
  await input.waitForDisplayed({ timeout: 5000 });
  await browser.waitUntil(
    () =>
      browser.execute(
        () =>
          document.activeElement?.hasAttribute("data-conversation-selection-comment-input") ===
          true,
      ),
    { timeout: 5000, timeoutMsg: "Annotation input did not receive focus automatically" },
  );
  await browser.keys(comment.split(""));
  await browser.waitUntil(async () => (await input.getValue()) === comment, {
    timeout: 5000,
    timeoutMsg: "Annotation input was cleared while typing or the overlay was closed",
  });
}

/** The reference chip status of the main composer: the number of references and aria-label (including the number of annotations). */
export async function readMainComposerSelectionChip(): Promise<{
  count: number | null;
  label: string | null;
}> {
  return browser.execute((paneTestId) => {
    const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
    const chips = Array.from(
      pane?.querySelectorAll<HTMLElement>("[data-conversation-selection-reference-count]") ?? [],
    ).filter((chip) => !chip.closest("[data-row-id]"));
    const chip = chips.at(-1);
    if (!chip) return { count: null, label: null };
    return {
      count: Number(chip.dataset.conversationSelectionReferenceCount),
      label: chip.getAttribute("aria-label"),
    };
  }, MAIN_PANE);
}

/** Note number marks in the main timeline body (including sent gray marks), sorted by number. */
export async function readMainTimelineAnnotationMarks(): Promise<
  { number: number; variant: string }[]
> {
  return browser.execute((paneTestId) => {
    const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
    return Array.from(
      pane?.querySelectorAll<HTMLElement>(
        "[data-conversation-annotation-marks] [data-annotation-number-variant]",
      ) ?? [],
    )
      .map((mark) => ({
        number: Number(mark.textContent),
        variant: mark.dataset.annotationNumberVariant ?? "",
      }))
      .sort((a, b) => a.number - b.number || a.variant.localeCompare(b.variant));
  }, MAIN_PANE);
}

/** Click the nth comment bubble in the text and wait for the editing floating layer to appear. */
export async function openMainTimelineAnnotation(number: number): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (paneTestId, target) => {
          const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
          const button = pane?.querySelector<HTMLButtonElement>(
            `[data-annotation-mark-number="${target}"]`,
          );
          if (!button) return false;
          button.click();
          return true;
        },
        MAIN_PANE,
        number,
      ),
    { timeout: 10000, timeoutMsg: `Body has no annotation marker number ${number}` },
  );
  await $('[data-conversation-selection-comment-mode="edit"]').waitForDisplayed({ timeout: 5000 });
}
