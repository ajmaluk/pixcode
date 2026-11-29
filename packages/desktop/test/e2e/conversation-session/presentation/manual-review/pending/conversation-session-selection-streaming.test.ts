import { join } from "node:path";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import {
  clickSelectionAction,
  dragSelectMainTimelineRange,
  dragSelectMainTimelineText,
  readMainComposerSelectionChip,
  readMainTimelineAnnotationMarks,
  typeSelectionComment,
} from "#e2e/helpers/conversation-selection-comment";
import {
  countUpstreamRequests,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import { ensureReadonlyToolFixtureFile } from "#e2e/helpers/conversation-session-readonly-tool";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

const artifacts = () => process.env.PIXCODE_E2E_ARTIFACT_DIR!;
const HISTORY_PARA = "E2E_SCS_HISTORY_PARA";
const LIVE_PARA = "E2E_SCS_LIVE_PARA";
const COMMENT = "E2E_SCS_COMMENT";
const CROSS_START = "E2E_SCS_CROSS_START";
const CROSS_END = "E2E_SCS_CROSS_END";
const MIX_START = "E2E_SCS_MIX_START";
const MIX_END = "E2E_SCS_MIX_END";
const MATH_START = "E2E_SCS_MATH_START";
const MATH_END = "E2E_SCS_MATH_END";
const line = (index: number) => `E2E_SCS_LINE_${String(index).padStart(2, "0")}`;

interface SelectionProbeEvent {
  at: number;
  type: string;
  detail?: string;
}

/** Record the runtime events that will affect the selection during the output process: timeline scrolling, selection changes, the node where the selection is located is replaced, and floating layers are added or deleted. */
async function installSelectionProbe(): Promise<void> {
  await browser.execute(() => {
    const target = window as typeof window & { __scsProbe?: SelectionProbeEvent[] };
    if (target.__scsProbe) return;
    const events: SelectionProbeEvent[] = [];
    target.__scsProbe = events;
    const push = (type: string, detail?: string) => {
      if (events.length < 400) events.push({ at: Math.round(performance.now()), type, detail });
    };
    document.addEventListener(
      "scroll",
      (event) => {
        const element = event.target instanceof HTMLElement ? event.target : null;
        push(
          "scroll",
          `${element?.dataset.testid ?? element?.className.slice(0, 40)}@${element?.scrollTop}`,
        );
      },
      { capture: true, passive: true },
    );
    document.addEventListener("selectionchange", () => {
      const selection = window.getSelection();
      push(
        "selectionchange",
        selection?.isCollapsed ? "collapsed" : `len=${selection?.toString().length}`,
      );
    });
    window.addEventListener("resize", () => push("resize"));
    new MutationObserver((records) => {
      const anchor = window.getSelection()?.anchorNode ?? null;
      for (const record of records) {
        for (const node of record.removedNodes) {
          if (
            node instanceof HTMLElement &&
            node.hasAttribute("data-conversation-selection-tooltip")
          )
            push("tooltip-removed");
          else if (anchor && node.contains(anchor)) push("anchor-removed", node.nodeName);
          else if (node instanceof HTMLElement && node.querySelector("[data-row-id]"))
            push("row-container-removed", node.className.slice(0, 60));
        }
        for (const node of record.addedNodes) {
          if (
            node instanceof HTMLElement &&
            node.hasAttribute("data-conversation-selection-tooltip")
          )
            push("tooltip-added");
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
}

async function readSelectionProbe(): Promise<SelectionProbeEvent[]> {
  return browser.execute(
    () => (window as typeof window & { __scsProbe?: SelectionProbeEvent[] }).__scsProbe ?? [],
  );
}

/**
 * Current selection text; the distance from the bottom edge of the floating layer to the top edge of the selection (close to 8px when the floating layer is above the selection) and the horizontal deviation between the two centers,
 * It is null when there is no floating layer; and whether the selection is still within the visible range of the timeline.
 */
async function readSelectionState(): Promise<{
  text: string;
  tooltipGap: number | null;
  tooltipOffset: number | null;
  visible: boolean;
}> {
  return browser.execute(() => {
    const selection = window.getSelection();
    const tooltip = document.querySelector("[data-conversation-selection-tooltip]");
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    const rect = range?.getBoundingClientRect() ?? null;
    const box = tooltip?.getBoundingClientRect() ?? null;
    const timeline = document.querySelector('[data-testid="v4-timeline"]')?.getBoundingClientRect();
    return {
      text: selection?.toString() ?? "",
      tooltipGap: box && rect ? Math.round(rect.top - box.bottom) : null,
      tooltipOffset:
        box && rect
          ? Math.round(Math.abs(box.left + box.width / 2 - (rect.left + rect.width / 2)))
          : null,
      visible: Boolean(
        rect && timeline && rect.bottom > timeline.top && rect.top < timeline.bottom,
      ),
    };
  });
}

/** The floating layer is facing the selection: about 8px above the selection, centered horizontally. */
function tooltipFollowsSelection(state: {
  tooltipGap: number | null;
  tooltipOffset: number | null;
}) {
  return (
    state.tooltipGap !== null &&
    Math.abs(state.tooltipGap) <= 24 &&
    state.tooltipOffset !== null &&
    state.tooltipOffset <= 6
  );
}

/** Scroll the real wheel on the timeline (positive numbers down). */
async function wheelTimeline(deltaY: number): Promise<void> {
  await browser.performActions([
    {
      type: "wheel",
      id: "scs-wheel",
      actions: [{ type: "scroll", x: 700, y: 400, deltaX: 0, deltaY, duration: 50 }],
    },
  ]);
  await browser.releaseActions();
}

/** Use the product shortcut key to open and close the right panel (macOS ⌥⌘B, other platforms Ctrl+Alt+B), and wait for the timeline width to change. */
async function toggleSidePane(): Promise<void> {
  const width = () =>
    browser.execute(
      () =>
        document.querySelector('[data-testid="v4-timeline"]')?.getBoundingClientRect().width ?? 0,
    );
  const before = await width();
  await browser.execute(() => {
    const mac = navigator.platform.startsWith("Mac");
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "b",
        code: "KeyB",
        altKey: true,
        metaKey: mac,
        ctrlKey: !mac,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await browser.waitUntil(async () => Math.abs((await width()) - before) > 40, {
    timeout: 10000,
    timeoutMsg: "Timeline width did not change after toggling the right pane",
  });
  // There is a transition animation when the panel is expanded, and the width is stable.
  let last = -1;
  await browser.waitUntil(
    async () => {
      const current = await width();
      const stable = current === last;
      last = current;
      return stable;
    },
    { timeout: 5000, interval: 150 },
  );
}

interface Box {
  left: number;
  top: number;
  bottom: number;
  width: number;
}

/** Geometry of text comment marks: underline of each paragraph, numbering bubble, position of code block and text column. */
/** Scroll the first code block in the timeline horizontally to the specified position and return the actual scrollLeft. */
async function scrollCodeBlock(left: number): Promise<number> {
  return browser.execute((target) => {
    const shadow = document.querySelector(
      '[data-v4-timeline-message-layer="true"] diffs-container',
    )?.shadowRoot;
    for (const element of shadow?.querySelectorAll<HTMLElement>("*") ?? []) {
      if (element.scrollWidth <= element.clientWidth + 10) continue;
      element.scrollLeft = target;
      if (target === 0 || element.scrollLeft > 0) return element.scrollLeft;
    }
    return -1;
  }, left);
}

async function readAnnotationGeometry(): Promise<{
  lines: Box[];
  number: Box;
  codeBlockTop: number;
  codeBlockBottom: number;
  codeBlockWidth: number;
  columnWidth: number;
}> {
  return browser.execute(() => {
    const box = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return {
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        bottom: Math.round(rect.bottom),
        width: Math.round(rect.width),
      };
    };
    const overlay = document.querySelector("[data-conversation-annotation-marks]");
    const code = document.querySelector("[data-row-id] diffs-container");
    const number = overlay?.querySelector("[data-annotation-number-variant]");
    if (!overlay || !code || !number) throw new Error("Missing annotation mark or code block");
    // The code body is in the Shadow DOM; look up to find the code block shell with rounded corners.
    const block = code.closest(".rounded-xl") ?? code;
    return {
      lines: Array.from(overlay.querySelectorAll("[data-annotation-mark] > div")).map(box),
      number: box(number),
      codeBlockTop: box(block).top,
      codeBlockBottom: box(block).bottom,
      codeBlockWidth: box(block).width,
      columnWidth: box(code.closest("[data-row-id]")!).width,
    };
  });
}

describe("Selection annotation · Manual review during answer output", () => {
  after(async () => {
    await clearAppData();
  });

  it("SCM07-09, SCM11-13: mark position across code blocks, Markdown shuffling and formulas; performance of overlay with scrolling, sidebar, and switching sessions; frame selection during answer output, and overlay maintained until comment is completed", async function () {
    this.timeout(240000);
    await prepareV4ConversationE2E();
    await pinE2ELocale("zh-CN");
    await ensureReadonlyToolFixtureFile();

    await sendV4Prompt("E2E_SCS_SEED: answer briefly");
    await waitForV4AssistantMessageContaining(HISTORY_PARA, 60000);
    await waitForV4ConversationState(
      (state) => state.state === "idle" && state.activeInputId === null,
      "First round answer did not finish",
      60000,
    );

    // SCM08: The selection starts from a paragraph of text, spans an entire paragraph of text and a code block, and ends in the middle of the next paragraph of text.
    await dragSelectMainTimelineRange(CROSS_START, CROSS_END);
    await clickSelectionAction("comment");
    await $("[data-conversation-selection-comment-input]").waitForDisplayed({ timeout: 5000 });
    await browser.saveScreenshot(join(artifacts(), "scm08-cross-block-pending.png"));
    const pending = await readAnnotationGeometry();
    // The text has been underlined to indicate the original text, and the input card will no longer display the original text repeatedly.
    expect(await $("[data-conversation-selection-comment-editor]").getText()).not.toContain(
      CROSS_END,
    );
    await browser.keys("Enter");
    await $("[data-conversation-selection-comment-editor]").waitForDisplayed({ reverse: true });
    await browser.waitUntil(
      async () =>
        JSON.stringify((await readMainTimelineAnnotationMarks()).map((mark) => mark.variant)) ===
        JSON.stringify(["quote"]),
      {
        timeout: 10000,
        timeoutMsg:
          "Hollow number did not appear in the body after saving the cross-block annotation",
      },
    );
    await browser.saveScreenshot(join(artifacts(), "scm08-cross-block-saved.png"));
    const saved = await readAnnotationGeometry();
    for (const [label, geometry] of [
      ["while typing", pending],
      ["after save", saved],
    ] as const) {
      const last = geometry.lines.at(-1);
      const inCode = (line: Box) =>
        line.top >= geometry.codeBlockTop && line.bottom <= geometry.codeBlockBottom;
      const problems = [
        // One line for each of the three paragraphs of text, and one line for each of the three lines of code with words in the crossed code block (blank lines are not drawn), cut in the code block
        // Within the width; the code block language label does not draw a line, and the entire selected paragraph does not have more than one line to fill the entire line.
        geometry.lines.length === 6 ? null : "Underline is not 6 segments",
        geometry.lines.every((line) => line.width < geometry.columnWidth * 0.6 || inCode(line))
          ? null
          : "An underline stretches across the whole line",
        geometry.lines.filter(inCode).length === 3
          ? null
          : "The code block should have exactly three lines",
        geometry.lines.filter(inCode).every((line) => line.width <= geometry.codeBlockWidth)
          ? null
          : "Lines in the code block extend past the block",
        // The corner label is placed at the top right of the last line: no more than 5px into the text line, and a size of 18px.
        last && geometry.number.bottom - last.top <= 5 && geometry.number.width === 18
          ? null
          : "The marker overlaps the text line or has the wrong size",
      ].filter(Boolean);
      if (problems.length > 0) {
        throw new Error(
          `${label} mark position is wrong (${problems.join("; ")}): ${JSON.stringify(geometry)}`,
        );
      }
    }
    await browser.execute(() => window.getSelection()?.removeAllRanges());

    // After the code block is scrolled horizontally, the underline is recalculated: the scroll container is in the Shadow DOM, and the scroll event cannot be transmitted outside.
    // The first line is very long and is still within the visible range after scrolling; the last two lines are very short and should not be left after scrolling to the left, and will be restored after scrolling back.
    const scrolled = await scrollCodeBlock(400);
    expect(scrolled).toBeGreaterThan(100);
    await browser.waitUntil(
      async () => {
        const geometry = await readAnnotationGeometry();
        return (
          geometry.lines.filter(
            (line) => line.top >= geometry.codeBlockTop && line.bottom <= geometry.codeBlockBottom,
          ).length === 1
        );
      },
      {
        timeout: 3000,
        timeoutMsg:
          "Underlines remained on code lines scrolled out of view after horizontal code-block scrolling",
      },
    );
    await browser.saveScreenshot(join(artifacts(), "scm08-code-scrolled.png"));
    await scrollCodeBlock(0);
    await browser.waitUntil(
      async () => {
        const geometry = await readAnnotationGeometry();
        return (
          geometry.lines.filter(
            (line) => line.top >= geometry.codeBlockTop && line.bottom <= geometry.codeBlockBottom,
          ).length === 3
        );
      },
      {
        timeout: 3000,
        timeoutMsg: "Code-line underlines did not return after scrolling the code block back",
      },
    );

    // SCM09: Selection covers bold, inline code, ordered lists, and word-wrapped list items.
    await dragSelectMainTimelineRange(MIX_START, MIX_END);
    await clickSelectionAction("comment");
    await $("[data-conversation-selection-comment-input]").waitForDisplayed({ timeout: 5000 });
    await browser.keys("Enter");
    await $("[data-conversation-selection-comment-editor]").waitForDisplayed({ reverse: true });
    await browser.waitUntil(async () => (await readMainTimelineAnnotationMarks()).length === 2, {
      timeout: 10000,
      timeoutMsg: "Number 2 did not appear in the body after saving the mixed Markdown annotation",
    });
    await browser.saveScreenshot(join(artifacts(), "scm09-markdown-mix-saved.png"));
    const mix = await browser.execute(
      (startText, endText) => {
        const overlay = document.querySelector("[data-conversation-annotation-marks]")!;
        const marks = Array.from(overlay.querySelectorAll("[data-annotation-mark]")).at(-1)!;
        const lines = Array.from(marks.querySelectorAll(":scope > div")).map((line) => {
          const rect = line.getBoundingClientRect();
          return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
        });
        // Expectation: Count visual lines according to the rectangle of the selected text itself, each line from the first word to the last word.
        const row = Array.from(document.querySelectorAll<HTMLElement>("[data-row-id]")).find(
          (candidate) => candidate.textContent?.includes(startText),
        )!;
        const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
        const rows: { left: number; right: number; top: number; bottom: number }[] = [];
        let inside = false;
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const value = node.textContent ?? "";
          const from = value.indexOf(startText);
          const to = value.indexOf(endText);
          if (!inside && from < 0) continue;
          inside = true;
          const range = document.createRange();
          range.setStart(node, from >= 0 ? from : 0);
          range.setEnd(node, to >= 0 ? to + endText.length : value.length);
          for (const rect of range.getClientRects()) {
            if (rect.width < 0.5) continue;
            const middle = (rect.top + rect.bottom) / 2;
            const hit = rows.find((item) => middle > item.top && middle < item.bottom);
            if (hit) {
              hit.left = Math.min(hit.left, rect.left);
              hit.right = Math.max(hit.right, rect.right);
            } else {
              rows.push({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom });
            }
          }
          if (to >= 0) break;
        }
        return { lines, rows };
      },
      MIX_START,
      MIX_END,
    );
    const round = (value: number) => Math.round(value);
    const mixProblems = [
      // No lines, no double lines: exactly one line per visual line.
      mix.lines.length === mix.rows.length
        ? null
        : `Underline has ${mix.lines.length} segments; text has ${mix.rows.length} rows`,
      // There is no shortage of lines: each line is drawn to the last word in the line; the left end starts from the first selected word,
      // The first line of the list items (lines 2, 3, and 5) should also be serialized to the left and aligned with the left end of the 4th line after the line break.
      ...mix.rows.map((row, index) => {
        const line = mix.lines.find(
          (item) =>
            (row.top + row.bottom) / 2 > item.top && (row.top + row.bottom) / 2 < item.bottom,
        );
        if (!line) return `Line ${index + 1} has no underline`;
        const expectedLeft = [1, 2, 4].includes(index) ? mix.rows[3]!.left : row.left;
        return Math.abs(line.left - expectedLeft) <= 1.5 && Math.abs(line.right - row.right) <= 1.5
          ? null
          : `Line ${index + 1} underline spans ${round(line.left)}-${round(line.right)}, expected ${round(expectedLeft)}-${round(row.right)}`;
      }),
    ].filter(Boolean);
    if (mixProblems.length > 0) {
      throw new Error(
        `Mixed Markdown underline is wrong (${mixProblems.join("; ")}): ${JSON.stringify(mix)}`,
      );
    }

    // SCM11: The selection contains inline formulas and independent formulas. Each formula counts as a paragraph as a whole and cannot be broken into a bunch of small lines.
    await dragSelectMainTimelineRange(MATH_START, MATH_END);
    await clickSelectionAction("comment");
    await $("[data-conversation-selection-comment-input]").waitForDisplayed({ timeout: 5000 });
    await browser.keys("Enter");
    await $("[data-conversation-selection-comment-editor]").waitForDisplayed({ reverse: true });
    await browser.waitUntil(async () => (await readMainTimelineAnnotationMarks()).length === 3, {
      timeout: 10000,
      timeoutMsg: "Number 3 did not appear in the body after saving the formula annotation",
    });
    await browser.saveScreenshot(join(artifacts(), "scm11-math-saved.png"));
    const mathLines = await browser.execute(() => {
      const overlay = document.querySelector("[data-conversation-annotation-marks]")!;
      const marks = Array.from(overlay.querySelectorAll("[data-annotation-mark]")).at(-1)!;
      return Array.from(marks.querySelectorAll(":scope > div")).map((line) => {
        const rect = line.getBoundingClientRect();
        return {
          top: Math.round(rect.top),
          bottom: Math.round(rect.bottom),
          width: Math.round(rect.width),
        };
      });
    });
    // A line with an inline formula, a stand-alone formula, a line after a formula: exactly three lines, non-overlapping.
    const mathOverlap = mathLines.some((line, index) =>
      mathLines.some(
        (other, otherIndex) =>
          otherIndex > index && other.top < line.bottom && line.top < other.bottom,
      ),
    );
    // The line for a stand-alone formula (item 2) is only as wide as the formula and does not fill the entire line.
    if (
      mathLines.length !== 3 ||
      mathOverlap ||
      mathLines.some((line) => line.width < 20) ||
      mathLines[1]!.width > 400
    ) {
      throw new Error(`Underline at the formula is wrong: ${JSON.stringify(mathLines)}`);
    }
    await browser.execute(() => window.getSelection()?.removeAllRanges());

    // SCM12: The position and disappearance of the floating layer after frame selection.
    await dragSelectMainTimelineText(HISTORY_PARA);
    expect(tooltipFollowsSelection(await readSelectionState())).toBe(true);
    // ① Scroll to the selection and leave the visible range: the floating layer is hidden, but the selection is still there; roll back and the floating layer reappears and aligns with the selection.
    await browser.waitUntil(
      async () => {
        if (!(await readSelectionState()).visible) return true;
        await wheelTimeline(240);
        return false;
      },
      { timeout: 15000, timeoutMsg: "The wheel did not scroll the selection out of the viewport" },
    );
    await browser.waitUntil(async () => (await readSelectionState()).tooltipGap === null, {
      timeout: 5000,
      timeoutMsg: "The overlay did not hide after the selection scrolled out of the viewport",
    });
    expect((await readSelectionState()).text).toBe(HISTORY_PARA);
    await browser.waitUntil(
      async () => {
        const state = await readSelectionState();
        if (state.visible && tooltipFollowsSelection(state)) return true;
        if (!state.visible) await wheelTimeline(-240);
        return false;
      },
      {
        timeout: 15000,
        timeoutMsg: "The overlay did not realign with the selection after scrolling back into view",
      },
    );
    await browser.saveScreenshot(join(artifacts(), "scm12-scrolled-back.png"));
    // SCM13: Press Esc to turn off the overlay. The selection is still there, but subsequent scrolling cannot bounce the floating layer back.
    // (Pressing Esc during answer output will stop generation, so use the scroll wheel to verify the same rule after the answer is complete.)
    await browser.keys("Escape");
    await $("[data-conversation-selection-tooltip]").waitForExist({ reverse: true, timeout: 3000 });
    for (const delta of [120, -120, 80, -80]) {
      await wheelTimeline(delta);
      await browser.pause(200);
      const state = await readSelectionState();
      if (state.tooltipGap !== null) {
        throw new Error(
          `The overlay dismissed with Esc reappeared after scrolling: ${JSON.stringify(state)}`,
        );
      }
      expect(state.text).toBe(HISTORY_PARA);
    }
    // After re-selecting, the floating layer will still appear as usual.
    await dragSelectMainTimelineText(HISTORY_PARA);
    expect(tooltipFollowsSelection(await readSelectionState())).toBe(true);
    // ② Open the right panel, the timeline becomes narrower and the text is rearranged: while the selection is still there, the floating layer must follow the new position and cannot stop in place.
    await toggleSidePane();
    await browser.waitUntil(
      async () => {
        const state = await readSelectionState();
        return state.text === "" ? state.tooltipGap === null : tooltipFollowsSelection(state);
      },
      {
        timeout: 5000,
        timeoutMsg: `The overlay did not follow the selection after opening the right pane: ${JSON.stringify(await readSelectionState())}`,
      },
    );
    await browser.saveScreenshot(join(artifacts(), "scm12-side-pane-open.png"));
    await toggleSidePane();
    // ③ Switch to another session and then switch back: the floating layer will not be brought to the new session, and the old floating layer will not be retained after switching back.
    const sessionId = (await getV4PaneSnapshot()).sessionId!;
    await dragSelectMainTimelineText(HISTORY_PARA);
    await startNewV4Draft();
    expect(await $("[data-conversation-selection-tooltip]").isExisting()).toBe(false);
    await selectV4TaskById(sessionId);
    await waitForV4AssistantMessageContaining(HISTORY_PARA, 30000);
    const afterSwitch = await readSelectionState();
    expect(
      afterSwitch.text === ""
        ? afterSwitch.tooltipGap === null
        : tooltipFollowsSelection(afterSwitch),
    ).toBe(true);
    await browser.execute(() => window.getSelection()?.removeAllRanges());
    // The three comments are still in composer.
    expect((await readMainComposerSelectionChip()).count).toBe(3);

    // SCM07: Cross-block comments are issued along with this question; the answer is output in multiple steps, during which the comments are framed and completed.
    await sendV4Prompt("E2E_SCS_STREAM: run the scripted steps");
    // The body text of the crossed code block is sent to the model along with the reference (originally the code in the Shadow DOM was not in the selection text).
    await waitForUpstreamRequest(
      // The code follows the text above it and is not inserted elsewhere.
      {
        lastUserMessageIncludes: [
          "E2E_SCS_STREAM",
          CROSS_END,
          // Quotes are embedded in the message text as JSON, with newlines being the two characters that are escaped.
          "The middle paragraph will be selected as a whole.\\n\\n```\\nDesktop (Mac)",
          // The code body is preserved verbatim: consecutive empty lines in the template string cannot be compressed.
          "0123456789\\nconst value = `A\\n\\n\\nB`;\\n```",
        ],
      },
      "The cross-block annotation source did not include the code block body",
      30000,
    );
    // Formulas go into quotes as TeX source (inline $…$, standalone $$…$$), rather than the character-by-character MathML fragment given by the browser.
    // The quote is the JSON embedded in the message text, and the backslash in TeX is the escaped two characters.
    await waitForUpstreamRequest(
      {
        lastUserMessageIncludes: [
          "E2E_SCS_STREAM",
          "This line has the inline formulas $E = mc^2$ and $\\\\sum_{i=1}^{n} i = \\\\frac{n(n+1)}{2}$, followed by a display formula:",
          "$$\\\\int_0^1 x^2 \\\\, dx = \\\\frac{1}{3}$$",
          MATH_END,
        ],
      },
      "The formula did not enter the quoted source as TeX source",
      30000,
    );
    expect(await countUpstreamRequests({ lastUserMessageIncludes: ["E2E_SCS_STREAM", "𝐸"] })).toBe(
      0,
    );
    // Wait until the second paragraph of text appears and then frame-select the first paragraph: the word-by-word gradual display of the first paragraph has ended, the text nodes are stable, and real drag selection is reliable.
    await waitForV4AssistantMessageContaining("E2E_SCS_SECOND_PARA", 60000);
    await installSelectionProbe();

    // The output continues: followed by tool calls, thought blocks, tool line groupings, and about 15 seconds of flowing text (with following scrolling).
    // Frame-select the first paragraph of text that has been output in this round without scrolling the timeline.
    await dragSelectMainTimelineText(LIVE_PARA, { scroll: false });
    await browser.saveScreenshot(join(artifacts(), "scm07-streaming-selection-menu.png"));
    await waitForV4AssistantMessageContaining(line(6), 30000);
    const afterStreaming = await readSelectionState();
    await browser.saveScreenshot(join(artifacts(), "scm07-streaming-selection-after.png"));
    if (afterStreaming.text !== LIVE_PARA || !tooltipFollowsSelection(afterStreaming)) {
      throw new Error(
        `Selection was lost during output, or the overlay disappeared/did not follow the selection: ${JSON.stringify(afterStreaming)}\nprobe=${JSON.stringify(
          await readSelectionProbe(),
        )}`,
      );
    }

    // Complete comments when output continues: input is not interrupted, and solid numbers appear in the text after saving.
    await clickSelectionAction("comment");
    await typeSelectionComment(COMMENT);
    // During the input period, the answers will continue to be output and the timeline will continue to scroll: the input cards must follow the dotted line marks in the text and cannot stay in place.
    const lineBeforeFollow = await browser.execute(
      () =>
        document
          .querySelector('[data-annotation-mark="__pending__"] > div')
          ?.getBoundingClientRect().top ?? null,
    );
    await browser.waitUntil(
      async () => {
        const follow = await browser.execute(() => {
          const line = document
            .querySelector('[data-annotation-mark="__pending__"] > div')
            ?.getBoundingClientRect();
          const editor = document
            .querySelector("[data-conversation-selection-comment-editor]")
            ?.getBoundingClientRect();
          if (!line || !editor) return null;
          return {
            lineTop: line.top,
            // When the card is above the mark, look at the distance from the bottom edge of the card to the top edge of the mark; when it is below, look at the distance from the top edge of the card to the bottom edge of the mark.
            gap: Math.min(Math.abs(line.top - editor.bottom), Math.abs(editor.top - line.bottom)),
          };
        });
        // Wait until the marker has moved at least 40px and then check to make sure it remains aligned after scrolling.
        return (
          follow !== null &&
          lineBeforeFollow !== null &&
          Math.abs(follow.lineTop - lineBeforeFollow) >= 40 &&
          follow.gap <= 24
        );
      },
      {
        timeout: 15000,
        timeoutMsg: "The input card did not follow the mark in the body during output",
      },
    );
    expect(await $("[data-conversation-selection-comment-input]").getValue()).toBe(COMMENT);
    await browser.saveScreenshot(join(artifacts(), "scm07-editor-follows.png"));
    await browser.keys("Enter");
    await $("[data-conversation-selection-comment-editor]").waitForDisplayed({ reverse: true });
    try {
      await browser.waitUntil(
        async () =>
          // The comments for SCM08 and SCM09 have been sent with this round of questions (turning to gray sent mark). Here is the new item 1.
          (await readMainComposerSelectionChip()).count === 1 &&
          (await readMainTimelineAnnotationMarks()).some(
            (mark) => mark.number === 1 && mark.variant === "comment",
          ),
        { timeout: 10000 },
      );
    } catch {
      await browser.saveScreenshot(join(artifacts(), "scm07-save-failed.png"));
      throw new Error(
        `The annotation saved during output did not appear in the composer and body: ${JSON.stringify(
          {
            chip: await readMainComposerSelectionChip(),
            marks: await readMainTimelineAnnotationMarks(),
          },
        )}`,
      );
    }
    await waitForV4AssistantMessageContaining("E2E_SCS_STREAM_DONE", 60000);
    expect((await readMainComposerSelectionChip()).count).toBe(1);

    // SCM13: After clicking "Ask question in assisted conversation", the right panel opens and the timeline narrows. The floating layer has been closed by this click.
    // It cannot reappear on the original selection due to changes in container size.
    await dragSelectMainTimelineText("E2E_SCS_STREAM_DONE");
    const widthBeforeAsk = await browser.execute(
      () =>
        document.querySelector('[data-testid="v4-timeline"]')?.getBoundingClientRect().width ?? 0,
    );
    await clickSelectionAction("ask-in-side-chat");
    await browser.waitUntil(
      async () =>
        Math.abs(
          (await browser.execute(
            () =>
              document.querySelector('[data-testid="v4-timeline"]')?.getBoundingClientRect()
                .width ?? 0,
          )) - widthBeforeAsk,
        ) > 40,
      {
        timeout: 15000,
        timeoutMsg: "The right pane did not open after choosing to ask in a side conversation",
      },
    );
    const askedAt = Date.now();
    while (Date.now() - askedAt < 1500) {
      if (await $("[data-conversation-selection-tooltip]").isExisting()) {
        throw new Error(
          "The selection overlay reappeared on the main timeline after choosing to ask in a side conversation",
        );
      }
      await browser.pause(120);
    }
    await browser.saveScreenshot(join(artifacts(), "scm13-ask-in-side-chat.png"));
  });
});
