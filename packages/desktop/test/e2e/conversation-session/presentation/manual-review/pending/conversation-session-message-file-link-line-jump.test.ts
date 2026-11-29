import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TID_PREVIEW_PANE, TID_SIDE_PANE_TOGGLE } from "@pixcode/shared/test-ids";
import { clearAppData, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

// Specifications: docs/ui/preview-pane.md "File link with line number"; use cases MFL01 (single line), MFL02 (range and multi-segment).
const MARKER = "E2E_MESSAGE_FILE_LINK_LINE_JUMP";
const CASE_RELATIVE_ROOT = "file-link-line-jump-e2e";
const CASE_ROOT = join(DEFAULT_WORKSPACE, CASE_RELATIVE_ROOT);
const SAMPLE_FILE = join(CASE_ROOT, "sample.ts");
const SAMPLE_LINE_COUNT = 150;
const PREVIEW_PANE = `[data-testid="${TID_PREVIEW_PANE}"]`;
const SIDE_PANE_TOGGLE = `[data-testid="${TID_SIDE_PANE_TOGGLE}"]`;

/** The text link copy corresponds to the Markdown in the fixture one-to-one. */
const LINKS = {
  colonLine: "FLJ colon 42",
  hashLine: "FLJ hash 80",
  lineColumn: "FLJ line column 100",
  noLine: "FLJ no line",
  outOfRange: "FLJ out of range",
} as const;

/** MFL02 range and multi-section link copywriting correspond to Markdown in the fixture one-to-one. */
const RANGE_LINKS = {
  colonRange: "FLR colon 30-35",
  hashRange: "FLR hash L30-L35",
  hashRangeShortEnd: "FLR hash L30-35",
  hashTallRange: "FLR hash L60-L140",
  colonPastEnd: "FLR colon 140-999",
  colonMultiLine: "FLR colon 30,40",
  colonMultiRange: "FLR colon 30-35,40-42",
  colonReversed: "FLR reversed 35-30",
  colonAllOutOfRange: "FLR out of range 9999-10000",
} as const;

/** Scroll assertion for interval links: Center if the entire section can fit; put the starting line on top if it cannot fit; only require the entire paragraph to be visible when it is close to the end of the file. */
type RangeScrollExpectation = "center" | "top" | "visible";

interface PreviewRangeState {
  ready: boolean;
  scrollTop: number;
  clientHeight: number;
  lineHeight: number;
  /** The offset (in pixels) of the top of the first row and the bottom of the last row in the expected range relative to the top of the scroll container's visual area; null when the row does not exist. */
  spanTop: number | null;
  spanBottom: number | null;
  /** The background color of the code line is different from the line number of the ordinary line, that is, the line that is visually highlighted. */
  highlightedLines: number[];
  /** The "code background color | line number background color | line number text color" deduplication collection of the highlighted lines; there is only one type when the multi-segment and single-line highlighting visuals are consistent. */
  highlightStyles: string[];
  codeViewerTabCount: number;
  errorText: string;
}

interface PreviewLineState {
  ready: boolean;
  scrollTop: number;
  clientHeight: number;
  /** The offset (in pixels) of the center of the target row relative to the center of the scroll container's visual area; null if the target row does not exist. */
  centerOffset: number | null;
  lineHeight: number;
  selectedLines: number[];
  codeViewerTabCount: number;
  errorText: string;
}

describe("File link positioning with line number in message body", () => {
  after(async () => {
    await rm(CASE_ROOT, { recursive: true, force: true });
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("MFL01: Three ways of writing line numbers are centered and highlighted, the same file is clicked again to reposition, remounting does not jump back, no line number and the number of lines exceeded stops at the beginning.", async () => {
    await prepareSampleFile();
    await prepareV4ConversationE2E();
    await sendV4Prompt(`${MARKER}: reply with file links to ${CASE_RELATIVE_ROOT}/sample.ts.`);
    await waitForV4AssistantMessageContaining(`${MARKER}_DONE`, 90_000);
    await waitForV4Pane(
      (pane) => !pane.canStop && pane.timelineText.includes(`${MARKER}_DONE`),
      "Line-numbered file-link fixture reply did not finish",
      90_000,
    );

    // `a.ts:42`: When the preview is opened for the first time, line 42 is centered and highlighted.
    await clickBodyFileLink(LINKS.colonLine);
    await waitForFocusedLine(42);

    // One click only locates once: after the user manually scrolls to the end of the file, collapse and then expand the side panel to allow CodeViewer to remount.
    // The preview cannot be pulled back to line 42; the highlighting of line 42 remains.
    await scrollPreviewToBottom();
    await toggleSidePane();
    await waitForPreviewHidden();
    await toggleSidePane();
    await waitForNotRefocused(42);

    // Click the same `:42` link again: the new click relocates to line 42.
    await clickBodyFileLink(LINKS.colonLine);
    await waitForFocusedLine(42);

    // The preview is open, click on the same file `#L80`: reuse the same tab and jump to a new line.
    await clickBodyFileLink(LINKS.hashLine);
    await waitForFocusedLine(80);

    // `a.ts:100:5`: The column number is only parsed but not positioned. The effect is the same as `:100`.
    await clickBodyFileLink(LINKS.lineColumn);
    await waitForFocusedLine(100);

    // No line numbers: Display from the beginning without highlighting any lines.
    await clickBodyFileLink(LINKS.noLine);
    await waitForStaysAtTop("link without a line number");

    // The line number exceeds the number of lines in the file: first jump to a valid line, and when the number of lines is exceeded, it will return to the beginning instead of stopping at the old position.
    await clickBodyFileLink(LINKS.colonLine);
    await waitForFocusedLine(42);
    await clickBodyFileLink(LINKS.outOfRange);
    await waitForStaysAtTop("link beyond the line count");
  }).timeout(240_000);

  it("MFL02: Line number range and multiple paragraphs are highlighted. The entire paragraph can be placed in the center. If the starting line cannot be placed, the starting line will be placed on top. The excess part will be truncated or discarded.", async () => {
    await prepareSampleFile();
    await prepareV4ConversationE2E();
    await sendV4Prompt(`${MARKER}: reply with file links to ${CASE_RELATIVE_ROOT}/sample.ts.`);
    await waitForV4AssistantMessageContaining(`${MARKER}_DONE`, 90_000);
    await waitForV4Pane(
      (pane) => !pane.canStop && pane.timelineText.includes(`${MARKER}_DONE`),
      "Line-range file-link fixture reply did not finish",
      90_000,
    );

    // `a.ts:30-35`: When the preview is opened for the first time, the entire section of lines 30 to 35 is highlighted and centered.
    await clickBodyFileLink(RANGE_LINKS.colonRange);
    await waitForFocusedRange(range(30, 35), 30, 35, "center");

    // `#L60-L140` has 81 lines in total and exceeds the visible area: starting line 60 is at the top.
    await clickBodyFileLink(RANGE_LINKS.hashTallRange);
    await waitForFocusedRange(range(60, 140), 60, 140, "top");

    // `#L30-L35` has the same effect as `:30-35`; with a different position in between, proving that it is repositioned rather than stopping at the old position.
    await clickBodyFileLink(RANGE_LINKS.hashRange);
    await waitForFocusedRange(range(30, 35), 30, 35, "center");

    // `:140-999` The end line extends beyond the end of the file and is truncated to the last line 150.
    await clickBodyFileLink(RANGE_LINKS.colonPastEnd);
    await waitForFocusedRange(range(140, SAMPLE_LINE_COUNT), 140, SAMPLE_LINE_COUNT, "visible");

    // `#L30-35` (ending line without L) is the same as `#L30-L35`.
    await clickBodyFileLink(RANGE_LINKS.hashRangeShortEnd);
    await waitForFocusedRange(range(30, 35), 30, 35, "center");

    // `:30,40` Multiple paragraphs: Both lines are highlighted, and the whole is centered from the beginning of the first paragraph to the end of the last paragraph.
    await clickBodyFileLink(RANGE_LINKS.colonMultiLine);
    await waitForFocusedRange([30, 40], 30, 40, "center");

    // `:30-35,40-42` Multi-segment interval: all segments are highlighted, but 36~39 between segments are not highlighted.
    await clickBodyFileLink(RANGE_LINKS.colonMultiRange);
    await waitForFocusedRange([...range(30, 35), ...range(40, 42)], 30, 42, "center");

    // `:35-30` The end line is smaller than the starting line: it is processed as a single line starting line 35.
    await clickBodyFileLink(RANGE_LINKS.colonReversed);
    await waitForFocusedRange([35], 35, 35, "center");

    // `:9999-10000` All segments exceed the number of lines: stop at the beginning, no highlighting, no error.
    await clickBodyFileLink(RANGE_LINKS.colonAllOutOfRange);
    await waitForRangeStaysAtTop("range link whose segments all exceed the line count");
  }).timeout(240_000);
});

function range(start: number, end: number): number[] {
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

async function prepareSampleFile() {
  await rm(CASE_ROOT, { recursive: true, force: true });
  await mkdir(CASE_ROOT, { recursive: true });
  const lines = Array.from(
    { length: SAMPLE_LINE_COUNT },
    (_, index) =>
      `export const flj_line_${String(index + 1).padStart(3, "0")} = "FLJ_LINE_${index + 1}";`,
  );
  await writeFile(SAMPLE_FILE, `${lines.join("\n")}\n`, "utf8");
}

async function clickBodyFileLink(label: string) {
  // The session from the previous use case may still be hidden in the DOM, with links of the same name; just click on the currently visible one.
  let link: WebdriverIO.Element | undefined;
  await browser.waitUntil(
    async () => {
      for (const candidate of await browser.$$(`button=${label}`)) {
        if (await candidate.isDisplayed()) {
          link = candidate;
          return true;
        }
      }
      return false;
    },
    { timeout: 30_000, timeoutMsg: `No visible file link ${label}` },
  );
  if (!link) throw new Error(`No visible file link ${label}`);
  await link.waitForStable();
  await link.waitForClickable();
  await link.click();
}

async function readPreviewLineState(targetLine: number | null): Promise<PreviewLineState> {
  return browser.execute(
    (paneSelector, line) => {
      const empty = {
        ready: false,
        scrollTop: -1,
        clientHeight: 0,
        centerOffset: null,
        lineHeight: 0,
        selectedLines: [] as number[],
        codeViewerTabCount: 0,
        errorText: "",
      };
      const codeViewerTabCount = document.querySelectorAll(
        '[data-side-pane-tab-id^="code-viewer:"]',
      ).length;
      const pane = document.querySelector<HTMLElement>(paneSelector);
      if (!pane) return { ...empty, codeViewerTabCount };
      const errorText =
        pane.querySelector<HTMLElement>(".text-destructive, .text-warning")?.textContent ?? "";
      const container = pane.querySelector<HTMLElement>("div[data-language]");
      if (!container) return { ...empty, codeViewerTabCount, errorText };

      // CodeViewer's code lines are rendered in the Shadow DOM of @pierre/diffs and traversed with the same caliber as findCodeViewerLineElement.
      const roots: ParentNode[] = [container];
      for (let index = 0; index < roots.length; index += 1) {
        for (const element of roots[index]!.querySelectorAll<HTMLElement>("*")) {
          if (element.shadowRoot) roots.push(element.shadowRoot);
        }
      }
      const find = (selector: string) => {
        for (const root of roots) {
          const found = root.querySelector<HTMLElement>(selector);
          if (found) return found;
        }
        return null;
      };
      const selectedLines = new Set<number>();
      for (const root of roots) {
        for (const element of root.querySelectorAll<HTMLElement>(
          "[data-line][data-selected-line]",
        )) {
          selectedLines.add(Number(element.getAttribute("data-line")));
        }
      }
      const firstLine = find('[data-line="1"]');
      const target = line === null ? null : find(`[data-line="${line}"]`);
      const containerRect = container.getBoundingClientRect();
      const targetRect = target?.getBoundingClientRect();
      return {
        ready: Boolean(firstLine),
        scrollTop: container.scrollTop,
        clientHeight: container.clientHeight,
        centerOffset: targetRect
          ? targetRect.top +
            targetRect.height / 2 -
            (containerRect.top + container.clientHeight / 2)
          : null,
        lineHeight: targetRect?.height ?? firstLine?.getBoundingClientRect().height ?? 0,
        selectedLines: [...selectedLines].sort((left, right) => left - right),
        codeViewerTabCount,
        errorText: errorText.trim(),
      };
    },
    PREVIEW_PANE,
    targetLine,
  );
}

async function waitForFocusedLine(line: number) {
  let state: PreviewLineState | null = null;
  await browser
    .waitUntil(
      async () => {
        state = await readPreviewLineState(line);
        return (
          state.ready &&
          state.scrollTop > 0 &&
          state.centerOffset !== null &&
          // The deviation between the center of the target row and the center of the visual area does not exceed the height of two rows, that is, "in the middle of the visual area".
          Math.abs(state.centerOffset) <= Math.max(state.lineHeight * 2, 24) &&
          state.selectedLines.length === 1 &&
          state.selectedLines[0] === line
        );
      },
      { timeout: 20_000, interval: 200 },
    )
    .catch(() => {
      throw new Error(`Line ${line} was not centered and highlighted: ${JSON.stringify(state)}`);
    });
  // A preview tab is always reused for the same file.
  expect(state!.codeViewerTabCount).toBe(1);
  expect(state!.errorText).toBe("");
}

async function scrollPreviewToBottom() {
  await browser.execute((paneSelector) => {
    const container = document
      .querySelector<HTMLElement>(paneSelector)
      ?.querySelector<HTMLElement>("div[data-language]");
    if (!container) throw new Error("Preview scroll container does not exist");
    container.scrollTop = container.scrollHeight;
  }, PREVIEW_PANE);
  let state: PreviewLineState | null = null;
  await browser
    .waitUntil(
      async () => {
        state = await readPreviewLineState(SAMPLE_LINE_COUNT);
        // The last line falls in the lower half of the visual area, which means it has scrolled to the end.
        return (
          state.ready &&
          state.centerOffset !== null &&
          state.centerOffset > 0 &&
          state.centerOffset <= state.clientHeight / 2
        );
      },
      { timeout: 10_000, interval: 200 },
    )
    .catch(() => {
      throw new Error(`Preview did not scroll to the end of the file: ${JSON.stringify(state)}`);
    });
}

async function toggleSidePane() {
  let toggle: WebdriverIO.Element | undefined;
  await browser.waitUntil(
    async () => {
      for (const candidate of await browser.$$(SIDE_PANE_TOGGLE)) {
        if (await candidate.isDisplayed()) {
          toggle = candidate;
          return true;
        }
      }
      return false;
    },
    { timeout: 10_000, timeoutMsg: "No visible side pane toggle" },
  );
  if (!toggle) throw new Error("No visible side pane toggle");
  await toggle.click();
}

async function waitForPreviewHidden() {
  // The previewed code content is unloaded or invisible after folding; CodeViewer will be remounted when expanded.
  await browser.waitUntil(
    async () =>
      browser.execute((paneSelector) => {
        const container = document
          .querySelector<HTMLElement>(paneSelector)
          ?.querySelector<HTMLElement>("div[data-language]");
        return !container || container.getClientRects().length === 0;
      }, PREVIEW_PANE),
    {
      timeout: 10_000,
      interval: 200,
      timeoutMsg: "Preview was still visible after collapsing the side pane",
    },
  );
}

async function waitForNotRefocused(line: number) {
  let state: PreviewLineState | null = null;
  let stableSamples = 0;
  // Multiple consecutive samplings: The target row is not in the middle of the visual area and the highlight is still there, so it is considered that it has not been pulled back by the old positioning request.
  await browser
    .waitUntil(
      async () => {
        state = await readPreviewLineState(line);
        const refocused =
          state.centerOffset !== null &&
          Math.abs(state.centerOffset) <= Math.max(state.lineHeight * 2, 24);
        const ok =
          state.ready &&
          !refocused &&
          state.selectedLines.length === 1 &&
          state.selectedLines[0] === line;
        stableSamples = ok ? stableSamples + 1 : 0;
        return stableSamples >= 10;
      },
      { timeout: 20_000, interval: 150 },
    )
    .catch(() => {
      throw new Error(
        `Preview was pulled back to line ${line} or lost its highlight after remounting: ${JSON.stringify(state)}`,
      );
    });
  expect(state!.codeViewerTabCount).toBe(1);
  expect(state!.errorText).toBe("");
}

async function waitForStaysAtTop(label: string) {
  let state: PreviewLineState | null = null;
  let stableSamples = 0;
  // It will be considered passed if multiple consecutive samples are stopped at the beginning to prevent old positioning requests from rolling away the container after the content is rendered.
  await browser
    .waitUntil(
      async () => {
        state = await readPreviewLineState(null);
        const atTop = state.ready && state.scrollTop === 0 && state.selectedLines.length === 0;
        stableSamples = atTop ? stableSamples + 1 : 0;
        return stableSamples >= 8;
      },
      { timeout: 20_000, interval: 150 },
    )
    .catch(() => {
      throw new Error(`${label} did not stay at the start: ${JSON.stringify(state)}`);
    });
  expect(state!.codeViewerTabCount).toBe(1);
  expect(state!.errorText).toBe("");
}

async function readPreviewRangeState(
  spanStartLine: number | null,
  spanEndLine: number | null,
): Promise<PreviewRangeState> {
  return browser.execute(
    (paneSelector, startLine, endLine) => {
      const empty = {
        ready: false,
        scrollTop: -1,
        clientHeight: 0,
        lineHeight: 0,
        spanTop: null,
        spanBottom: null,
        highlightedLines: [] as number[],
        highlightStyles: [] as string[],
        codeViewerTabCount: 0,
        errorText: "",
      };
      // The session of the previous use case is still hidden in the DOM, and only the currently visible preview panel and tab are visible.
      const isVisible = (element: Element) => element.getClientRects().length > 0;
      const codeViewerTabCount = [
        ...document.querySelectorAll('[data-side-pane-tab-id^="code-viewer:"]'),
      ].filter(isVisible).length;
      const pane = [...document.querySelectorAll<HTMLElement>(paneSelector)].find(isVisible);
      if (!pane) return { ...empty, codeViewerTabCount };
      const errorText =
        pane.querySelector<HTMLElement>(".text-destructive, .text-warning")?.textContent ?? "";
      const container = pane.querySelector<HTMLElement>("div[data-language]");
      if (!container) return { ...empty, codeViewerTabCount, errorText };

      const roots: ParentNode[] = [container];
      for (let index = 0; index < roots.length; index += 1) {
        for (const element of roots[index]!.querySelectorAll<HTMLElement>("*")) {
          if (element.shadowRoot) roots.push(element.shadowRoot);
        }
      }
      const codeLines = new Map<number, HTMLElement>();
      const gutterLines = new Map<number, HTMLElement>();
      for (const root of roots) {
        for (const element of root.querySelectorAll<HTMLElement>("[data-line]")) {
          if (element.hasAttribute("data-column-number")) continue;
          codeLines.set(Number(element.getAttribute("data-line")), element);
        }
        for (const element of root.querySelectorAll<HTMLElement>("[data-column-number]")) {
          gutterLines.set(Number(element.getAttribute("data-column-number")), element);
        }
      }
      // Highlighting is determined based on real vision: the background color of row 1 (all use cases do not highlight it) is used as the benchmark for ordinary rows. If it is different from it, it is highlighted.
      // This covers both the @pierre/diffs native selected line and the extra paragraphs, and checks whether the two are visually consistent.
      const firstLineElement = codeLines.get(1);
      const normalBackground = firstLineElement
        ? getComputedStyle(firstLineElement).backgroundColor
        : "";
      const backgrounds = new Map<number, string>();
      for (const [line, element] of codeLines) {
        backgrounds.set(line, getComputedStyle(element).backgroundColor);
      }
      const highlightedLines: number[] = [];
      const highlightStyles = new Set<string>();
      for (const [line, background] of backgrounds) {
        if (background === normalBackground) continue;
        highlightedLines.push(line);
        const gutter = gutterLines.get(line);
        const gutterStyle = gutter ? getComputedStyle(gutter) : null;
        highlightStyles.add(
          `${background}|${gutterStyle?.backgroundColor ?? ""}|${gutterStyle?.color ?? ""}`,
        );
      }
      const containerTop = container.getBoundingClientRect().top;
      const startRect =
        startLine === null ? null : codeLines.get(startLine)?.getBoundingClientRect();
      const endRect = endLine === null ? null : codeLines.get(endLine)?.getBoundingClientRect();
      return {
        ready: codeLines.has(1),
        scrollTop: container.scrollTop,
        clientHeight: container.clientHeight,
        lineHeight: startRect?.height ?? codeLines.get(1)?.getBoundingClientRect().height ?? 0,
        spanTop: startRect ? startRect.top - containerTop : null,
        spanBottom: endRect ? endRect.bottom - containerTop : null,
        highlightedLines: highlightedLines.sort((left, right) => left - right),
        highlightStyles: [...highlightStyles],
        codeViewerTabCount,
        errorText: errorText.trim(),
      };
    },
    PREVIEW_PANE,
    spanStartLine,
    spanEndLine,
  );
}

function isRangeScrollSatisfied(state: PreviewRangeState, expectation: RangeScrollExpectation) {
  if (state.spanTop === null || state.spanBottom === null) return false;
  const tolerance = Math.max(state.lineHeight * 2, 24);
  if (expectation === "top") return Math.abs(state.spanTop) <= tolerance;
  if (expectation === "visible") {
    return state.spanTop >= 0 && state.spanBottom <= state.clientHeight + 1;
  }
  const spanCenter = (state.spanTop + state.spanBottom) / 2;
  return Math.abs(spanCenter - state.clientHeight / 2) <= tolerance;
}

async function waitForFocusedRange(
  expectedLines: number[],
  spanStartLine: number,
  spanEndLine: number,
  expectation: RangeScrollExpectation,
) {
  let state: PreviewRangeState | null = null;
  await browser
    .waitUntil(
      async () => {
        state = await readPreviewRangeState(spanStartLine, spanEndLine);
        return (
          state.ready &&
          state.scrollTop > 0 &&
          isRangeScrollSatisfied(state, expectation) &&
          // Every line within the range is highlighted, but nothing outside the range; the highlighting of all segments is visually consistent.
          state.highlightedLines.join(",") === expectedLines.join(",") &&
          state.highlightStyles.length === 1
        );
      },
      { timeout: 20_000, interval: 200 },
    )
    .catch(() => {
      throw new Error(
        `Lines ${spanStartLine}-${spanEndLine} were not positioned as ${expectation} and did not highlight ${expectedLines.join(",")}: ${JSON.stringify(state)}`,
      );
    });
  expect(state!.codeViewerTabCount).toBe(1);
  expect(state!.errorText).toBe("");
}

async function waitForRangeStaysAtTop(label: string) {
  let state: PreviewRangeState | null = null;
  let stableSamples = 0;
  await browser
    .waitUntil(
      async () => {
        state = await readPreviewRangeState(null, null);
        const atTop = state.ready && state.scrollTop === 0 && state.highlightedLines.length === 0;
        stableSamples = atTop ? stableSamples + 1 : 0;
        return stableSamples >= 8;
      },
      { timeout: 20_000, interval: 150 },
    )
    .catch(() => {
      throw new Error(`${label} did not stay at the start: ${JSON.stringify(state)}`);
    });
  expect(state!.codeViewerTabCount).toBe(1);
  expect(state!.errorText).toBe("");
}
