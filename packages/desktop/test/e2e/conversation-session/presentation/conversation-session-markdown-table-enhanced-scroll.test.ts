import { TID_V4_TIMELINE } from "@pixcode/shared/test-ids";
import { DEFAULT_WORKSPACE, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import { restartWithSeededOpenAIProviders } from "#e2e/helpers/custom-openai-provider";
import {
  selectUpstreamProviderModelById,
  waitForUpstreamModelSelected,
} from "#e2e/helpers/upstream-provider";
import { startConversationModelProviderReplayServer } from "#e2e/helpers/model-provider-replay";
import {
  clickV4TimelineBackToBottom,
  getV4TimelineScrollState,
  prepareV4ConversationE2E,
  scrollV4TimelineToTop,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ComposerText,
  waitForV4ConversationState,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_NAME = "conversation-session-markdown-table-enhanced-scroll";
const MODEL_ID = "e2e-markdown-table-enhanced-scroll-model";
const PROVIDER_ID = "e2e-markdown-table-enhanced-scroll-provider";
const PROVIDER_NAME = "Markdown Table Enhanced Scroll E2E";
const CASE_MARKER = "E2E_MARKDOWN_TABLE_ENHANCED";
const SHORT_TABLE_MARKER = `${CASE_MARKER}_SHORT`;
const WIDE_TABLE_MARKER = `${CASE_MARKER}_WIDE`;
const TALL_TABLE_MARKER = `${CASE_MARKER}_TALL`;
const EXPAND_SCROLL_LABELS = ["展开表格滚动区域", "Expand table scroll area"];
const COLLAPSE_SCROLL_LABELS = ["收回表格滚动区域", "Collapse table scroll area"];

let modelProviderReplayServer: Awaited<
  ReturnType<typeof startConversationModelProviderReplayServer>
> | null = null;

interface MarkdownTableEnhancedSnapshot {
  exists: boolean;
  actionLabels: string[];
  bodyRowCount: number;
  canToggleExpandedScroll: boolean;
  contentMaxWidth: number;
  contentTransitionDuration: string;
  contentTransitionProperty: string;
  contentWidth: number;
  edgeShadowLeftVisible: boolean;
  edgeShadowRightVisible: boolean;
  frameHovered: boolean;
  hoverMediaMatches: boolean;
  frameWidth: number;
  tableWidth: number;
  thumbBackgroundColor: string;
  thumbHeight: number;
  thumbLeft: number;
  thumbWidth: number;
  trackBackdropFilter: string;
  trackBorderTopWidth: string;
  trackHeight: number;
  trackOuterOpacity: string;
  trackOuterPointerEvents: string;
  trackOuterSticky: boolean;
  trackOuterWidth: number;
  trackWidth: number;
  viewportClientWidth: number;
  viewportLeftOffset: number;
  viewportScrollLeft: number;
  viewportScrollWidth: number;
  virtualScrollMax: number;
  virtualScrollLeft: number;
}

interface StickyOverlapSnapshot {
  composerOverlap: boolean;
  scrollBottomOverlap: boolean;
  tableMiddleVisible: boolean;
  trackBottom: number;
  trackTop: number;
}

interface FractionalScrollbarStabilityProbe {
  followingStates: Array<string | null>;
  frameHeights: number[];
  timelineScrollHeights: number[];
  timelineScrollTops: number[];
  trackMountedSamples: boolean[];
  trackMounts: number;
  trackUnmounts: number;
}

describe("Session area Markdown Table Enhanced Scroll E2E", () => {
  before(async function () {
    this.timeout(240000);
    modelProviderReplayServer = await startConversationModelProviderReplayServer(CASE_NAME);
    await prepareMarkdownTableEnhancedReplayConversation();
    await renderEnhancedMarkdownTables();
  });

  after(async () => {
    await modelProviderReplayServer?.stop();
    modelProviderReplayServer = null;
  });

  it("Show switch only in tables that are extra wide and where enhanced scrolling is beneficial", async function () {
    this.timeout(60000);

    const shortTable = await waitForEnhancedSnapshot(
      SHORT_TABLE_MARKER,
      (snapshot) => snapshot.exists,
      "Short table did not render",
    );
    const wideTable = await waitForEnhancedSnapshot(
      WIDE_TABLE_MARKER,
      (snapshot) => snapshot.canToggleExpandedScroll,
      "Wide table did not show the enhanced scroll toggle",
    );

    expect(shortTable.canToggleExpandedScroll).toBe(false);
    expect(wideTable.tableWidth).toBeGreaterThan(wideTable.frameWidth + 1);
    expect(wideTable.canToggleExpandedScroll).toBe(true);
  });

  it("When enhanced scrolling is turned off by default, the virtual scroll groove remains within the frame width.", async function () {
    this.timeout(60000);

    await ensureExpandedScroll(WIDE_TABLE_MARKER, false);
    const snapshot = await waitForEnhancedSnapshot(
      WIDE_TABLE_MARKER,
      (candidate) => candidate.trackWidth > 0 && candidate.virtualScrollMax > 1,
      "Default mode did not render the virtual scrollbar",
    );

    expect(snapshot.viewportLeftOffset).toBe(0);
    expect(snapshot.viewportScrollLeft).toBe(0);
    expect(snapshot.contentWidth).toBeLessThanOrEqual(snapshot.frameWidth + 1);
    expect(snapshot.trackOuterWidth).toBeCloseTo(snapshot.frameWidth, 1);
    expect(snapshot.viewportScrollWidth).toBeGreaterThan(snapshot.viewportClientWidth);
  });

  it("Subpixel overflow does not repeatedly mount the scroll bar, nor does it disturb the timeline following state", async function () {
    this.timeout(90000);

    const initialTimeline = await getV4TimelineScrollState();
    if (initialTimeline.following !== "true" && initialTimeline.hasBackToBottom) {
      await clickV4TimelineBackToBottom();
    }
    await browser.waitUntil(async () => (await getV4TimelineScrollState()).following === "true", {
      timeout: 15000,
      timeoutMsg:
        "Timeline did not restore bottom following before constructing the sub-pixel overflow",
    });

    try {
      await setFractionalScrollbarBoundary(SHORT_TABLE_MARKER, true);
      await waitForEnhancedSnapshot(
        SHORT_TABLE_MARKER,
        (candidate) =>
          candidate.trackWidth > 0 &&
          candidate.virtualScrollMax > 1 &&
          candidate.virtualScrollMax < 2 &&
          Math.abs(candidate.trackOuterWidth - candidate.frameWidth) < 1,
        "Sub-pixel overflow did not stably render the virtual scrollbar",
      );
      await waitForStableFractionalScrollbarLayout(SHORT_TABLE_MARKER, "true");

      const followingProbe = await probeFractionalScrollbarStability(SHORT_TABLE_MARKER);
      expectStableFractionalScrollbarProbe(followingProbe, "true");

      await setFractionalScrollbarBoundary(SHORT_TABLE_MARKER, false);
      await scrollV4TimelineToTop();
      await browser.waitUntil(
        async () => {
          const state = await getV4TimelineScrollState();
          return state.following === "false" && state.hasBackToBottom;
        },
        {
          timeout: 15000,
          timeoutMsg:
            "Timeline did not enter non-following reading state after scrolling away from the bottom",
        },
      );

      await setFractionalScrollbarBoundary(SHORT_TABLE_MARKER, true);
      await waitForEnhancedSnapshot(
        SHORT_TABLE_MARKER,
        (candidate) => candidate.trackWidth > 0 && candidate.virtualScrollMax > 1,
        "Sub-pixel overflow did not render the virtual scrollbar in non-following state",
      );
      await waitForStableFractionalScrollbarLayout(SHORT_TABLE_MARKER, "false");
      const detachedProbe = await probeFractionalScrollbarStability(SHORT_TABLE_MARKER);
      expectStableFractionalScrollbarProbe(detachedProbe, "false");
      expect((await getV4TimelineScrollState()).hasBackToBottom).toBe(true);
    } finally {
      await setFractionalScrollbarBoundary(SHORT_TABLE_MARKER, false);
      const timeline = await getV4TimelineScrollState();
      if (timeline.following !== "true" && timeline.hasBackToBottom) {
        await clickV4TimelineBackToBottom();
      }
    }
  });

  it("Expanding and retracting enhanced scrolling only affects the current table instance", async function () {
    this.timeout(60000);

    await ensureExpandedScroll(WIDE_TABLE_MARKER, false);
    const before = await getEnhancedSnapshot(WIDE_TABLE_MARKER);
    await ensureExpandedScroll(WIDE_TABLE_MARKER, true);
    const expanded = await waitForEnhancedSnapshot(
      WIDE_TABLE_MARKER,
      (candidate) =>
        hasAnyLabel(candidate.actionLabels, COLLAPSE_SCROLL_LABELS) &&
        candidate.trackOuterWidth > before.trackOuterWidth + 1,
      "Wide table did not expand to the enhanced scroll width",
    );
    const tallTable = await getEnhancedSnapshot(TALL_TABLE_MARKER);

    expect(expanded.contentMaxWidth).toBeGreaterThan(before.contentMaxWidth);
    expect(expanded.trackOuterWidth).toBeGreaterThan(before.trackOuterWidth);
    expect(hasAnyLabel(tallTable.actionLabels, EXPAND_SCROLL_LABELS)).toBe(true);

    await dispatchMarkdownTableWheel(WIDE_TABLE_MARKER, expanded.virtualScrollMax);
    const scrolled = await waitForEnhancedSnapshot(
      WIDE_TABLE_MARKER,
      (candidate) => candidate.virtualScrollLeft > 0,
      "Enhanced scroll did not produce a virtual scroll position after expanding",
    );
    await ensureExpandedScroll(WIDE_TABLE_MARKER, false);
    const collapsed = await waitForEnhancedSnapshot(
      WIDE_TABLE_MARKER,
      (candidate) =>
        hasAnyLabel(candidate.actionLabels, EXPAND_SCROLL_LABELS) &&
        candidate.viewportLeftOffset === 0,
      "Enhanced scroll did not restore normal mode after collapsing",
    );

    expect(collapsed.viewportScrollLeft).toBeGreaterThan(0);
    expect(scrolled.virtualScrollLeft).toBeGreaterThan(0);
  });

  it("Borrowing to the left consumes translateX first, and then scrolls the inner viewport after reaching the upper limit.", async function () {
    this.timeout(60000);

    await ensureExpandedScroll(WIDE_TABLE_MARKER, true);
    await setMarkdownTableVirtualScrollLeft(WIDE_TABLE_MARKER, 0);
    // Reason for repair: The upper left borrowing limit of the current layout may be less than 80px, and a single large wheel will be in the same frame
    // Also consumes the borrow and scrolls the inner viewport; here only verifies the first phase borrow with a small delta.
    await dispatchMarkdownTableWheel(WIDE_TABLE_MARKER, 8);
    const borrowed = await waitForEnhancedSnapshot(
      WIDE_TABLE_MARKER,
      (candidate) => candidate.viewportLeftOffset > 0,
      "Enhanced scroll did not borrow space to the left first",
    );

    expect(borrowed.viewportScrollLeft).toBe(0);
    expect(borrowed.edgeShadowLeftVisible).toBe(false);
    expect(borrowed.edgeShadowRightVisible).toBe(true);
    expect(borrowed.thumbLeft).toBeGreaterThan(0);

    await dispatchMarkdownTableWheel(WIDE_TABLE_MARKER, borrowed.virtualScrollMax);
    const innerScrolled = await waitForEnhancedSnapshot(
      WIDE_TABLE_MARKER,
      (candidate) => candidate.viewportScrollLeft > 0,
      "Internal viewport did not keep scrolling after left borrowing reached its limit",
    );

    expect(innerScrolled.viewportLeftOffset).toBeGreaterThanOrEqual(borrowed.viewportLeftOffset);
    expect(innerScrolled.edgeShadowLeftVisible).toBe(true);
  });

  it("Virtual scroll bar hover display, thumb click does not trigger track jump", async function () {
    this.timeout(60000);

    await ensureExpandedScroll(WIDE_TABLE_MARKER, true);
    // Reason for fix: The previous use case may stop the system pointer on the table, and the initial snapshot will inherit the hover state when running continuously.
    await movePointerAwayFromMarkdownTableFrame();
    const hidden = await waitForEnhancedSnapshot(
      WIDE_TABLE_MARKER,
      (candidate) =>
        Number.parseFloat(candidate.trackOuterOpacity) < 0.1 &&
        candidate.trackOuterPointerEvents === "none",
      "Virtual scrollbar did not return to hidden after the pointer moved away",
    );
    expect(Number.parseFloat(hidden.trackOuterOpacity)).toBeLessThan(0.1);
    expect(hidden.trackOuterPointerEvents).toBe("none");

    await hoverMarkdownTableFrame(WIDE_TABLE_MARKER);
    if (!hidden.hoverMediaMatches) {
      const unsupportedHover = await getEnhancedSnapshot(WIDE_TABLE_MARKER);
      // Reason for fix: Windows ChromeDriver may be able to set the DOM to :hover, but the main pointer ability
      // Reported as hover:none; Tailwind hover variant remains hidden by media query at this time. The worker
      // Verify the hidden contract for hoverless devices, hover display and dragging continue to be overridden by hover-enabled workers.
      expect(unsupportedHover.frameHovered).toBe(true);
      expect(Number.parseFloat(unsupportedHover.trackOuterOpacity)).toBeLessThan(0.1);
      expect(unsupportedHover.trackOuterPointerEvents).toBe("none");
      return;
    }
    let stableVisibleSamples = 0;
    const visible = await waitForEnhancedSnapshot(
      WIDE_TABLE_MARKER,
      (candidate) => {
        const visibleAndInteractive =
          candidate.frameHovered &&
          Number.parseFloat(candidate.trackOuterOpacity) > 0.9 &&
          candidate.trackOuterPointerEvents !== "none";
        stableVisibleSamples = visibleAndInteractive ? stableVisibleSamples + 1 : 0;
        return stableVisibleSamples >= 2;
      },
      "Virtual scrollbar did not appear after hovering the table frame",
    );

    await setMarkdownTableVirtualScrollLeft(WIDE_TABLE_MARKER, 120);
    const beforeThumbClick = await getEnhancedSnapshot(WIDE_TABLE_MARKER);
    await clickMarkdownTableThumb(WIDE_TABLE_MARKER);
    const afterThumbClick = await getEnhancedSnapshot(WIDE_TABLE_MARKER);
    await dragMarkdownTableThumb(WIDE_TABLE_MARKER, 80);
    const afterThumbDrag = await waitForEnhancedSnapshot(
      WIDE_TABLE_MARKER,
      (candidate) =>
        candidate.virtualScrollLeft > afterThumbClick.virtualScrollLeft + 20 &&
        candidate.thumbLeft > afterThumbClick.thumbLeft + 4,
      "Virtual scroll position did not follow the drag direction after dragging the thumb",
    );

    expect(visible.trackWidth).toBeGreaterThan(0);
    expect(
      Math.abs(afterThumbClick.virtualScrollLeft - beforeThumbClick.virtualScrollLeft),
    ).toBeLessThan(2);
    expect(afterThumbDrag.virtualScrollLeft).toBeLessThan(
      afterThumbClick.virtualScrollLeft + afterThumbDrag.virtualScrollMax / 2,
    );
  });

  it("Only long tables are sticky, virtual scroll bar style and resize keep the contract", async function () {
    this.timeout(90000);

    // Reason for repair: The default E2E small window will make a 6-line wide table exceed 80% of the visual height, making it impossible to form a short/long comparison;
    // First fix the viewport high enough to ensure that this case verifies the table height threshold rather than the accidental size of the test window.
    await setElectronWindowSize(1800, 1000);
    await ensureExpandedScroll(WIDE_TABLE_MARKER, true);
    await ensureExpandedScroll(TALL_TABLE_MARKER, true);
    const short = await getEnhancedSnapshot(SHORT_TABLE_MARKER);
    const tall = await getEnhancedSnapshot(TALL_TABLE_MARKER);

    // Reason for repair: V4 virtual row uses transform, and the product uses relative + translateY to achieve bottom absorption;
    // The computed position is not the source of sticky semantics. First assert the explicit mode, and then use the scrolling geometry below to prove the actual bottoming.
    expect(short.trackOuterSticky).toBe(false);
    expect(tall.trackOuterSticky).toBe(true);
    expect(tall.trackBackdropFilter === "" || tall.trackBackdropFilter === "none").toBe(true);
    expect(tall.trackBorderTopWidth).toBe("0px");
    expect(tall.trackHeight).toBeCloseTo(14, 1);
    expect(tall.thumbHeight).toBeCloseTo(12, 1);
    expect(tall.thumbBackgroundColor).not.toBe("rgba(0, 0, 0, 0)");

    expect(await scrollTallTableToMiddle(TALL_TABLE_MARKER)).toBe(true);
    const overlap = await waitForStickyOverlapSnapshot(
      TALL_TABLE_MARKER,
      (candidate) => candidate.tableMiddleVisible && !candidate.composerOverlap,
      "Sticky scrollbar did not avoid the bottom dock after scrolling to the middle of the long table",
    );
    expect(overlap.scrollBottomOverlap).toBe(false);
    expect(overlap.trackBottom).toBeGreaterThan(overlap.trackTop);

    await setMarkdownTableVirtualScrollLeft(WIDE_TABLE_MARKER, 80);
    const borrowed = await waitForEnhancedSnapshot(
      WIDE_TABLE_MARKER,
      (candidate) => candidate.viewportLeftOffset > 0,
      "Did not enter left-borrowing state before resize",
    );
    expect(
      borrowed.contentTransitionDuration.split(",").every((duration) => duration.trim() === "0s"),
    ).toBe(true);
    expect(borrowed.contentTransitionProperty).not.toContain("transform");
    expect(borrowed.contentTransitionProperty).not.toContain("max-width");

    try {
      await forceMarkdownTableLayoutRootWidth(1180);
      const resized = await waitForEnhancedSnapshot(
        WIDE_TABLE_MARKER,
        (candidate) => Math.abs(candidate.trackOuterWidth - borrowed.trackOuterWidth) > 1,
        "Enhanced scroll width was not recomputed after root resize",
      );
      expect(resized.virtualScrollLeft).toBeLessThanOrEqual(resized.virtualScrollMax + 1);
    } finally {
      await forceMarkdownTableLayoutRootWidth(null);
    }

    await setElectronWindowSize(1800, 1000);
  });
});

async function prepareMarkdownTableEnhancedReplayConversation() {
  // Reason for fix: Enhanced scroll case relies on stable short table, extra wide short table and extra wide long table combinations.
  // Use case-local OpenAI-compatible replay provider to avoid real model output column width/row height drift.
  await prepareV4ConversationE2E({ skipProvider: true });
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
  // Reason for repair: The completion of saving the settings page does not mean that the active workspace registry has been refreshed; if it is sent immediately,
  // The runtime may still use the old model. After the process exits, configure the seed App+CLI and restart to eliminate the race condition.
  const [provider] = await restartWithSeededOpenAIProviders([
    {
      modelId: MODEL_ID,
      providerId: PROVIDER_ID,
      providerName: PROVIDER_NAME,
    },
  ]);
  if (!provider) throw new Error("Failed to seed the Markdown table enhanced replay provider");
  await prepareV4ConversationE2E({ skipProvider: true });
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
  await selectUpstreamProviderModelById(MODEL_ID, {
    includePlainModelFallback: false,
    providerId: provider.id,
    providerName: provider.name,
  });
  await waitForUpstreamModelSelected(MODEL_ID, {
    includePlainModelFallback: false,
    providerId: provider.id,
  });
}

function forceMarkdownTableLayoutRootWidth(width: number | null) {
  return browser.execute((nextWidth) => {
    // Reason for fix: V4 has removed the old chat-view test id, continuing to use it will make the resize contract only take effect in the old UI.
    // This aligns with the product's layout root selector while retaining the old UI fallback.
    const root = document.querySelector<HTMLElement>(
      '[data-markdown-table-layout-root="true"], [data-testid="chat-view"]',
    );
    if (!root) {
      throw new Error(
        "Could not find the Markdown table layout root; cannot trigger the enhanced scroll resize verification",
      );
    }
    if (nextWidth === null) {
      root.style.width = "";
      root.style.maxWidth = "";
      return;
    }
    root.style.width = `${nextWidth}px`;
    root.style.maxWidth = `${nextWidth}px`;
  }, width);
}

function setFractionalScrollbarBoundary(marker: string, enabled: boolean) {
  return browser.execute(
    (markerText, shouldEnable) => {
      const table =
        Array.from(
          document.querySelectorAll<HTMLTableElement>('table[data-streamdown="table"]'),
        ).find((candidate) =>
          (candidate.innerText || candidate.textContent || "").includes(markerText),
        ) ?? null;
      const frame = table?.closest<HTMLElement>("[data-markdown-table-frame]") ?? null;
      if (!table || !frame) {
        throw new Error(`Could not find the Markdown table for marker=${markerText}`);
      }

      if (!shouldEnable) {
        for (const property of ["width", "min-width", "max-width", "flex"]) {
          frame.style.removeProperty(property);
        }
        for (const property of ["width", "min-width", "max-width"]) {
          table.style.removeProperty(property);
        }
        return;
      }

      // Reason for repair: The real jitter occurs near the threshold where the table is about 1.26px wider than the floating point frame;
      // Fixing to the geometry value captured by CDP can stably reproduce the problem of integer CSS width and floating point measurement flipping each other.
      frame.style.setProperty("width", "490.3125px", "important");
      frame.style.setProperty("min-width", "490.3125px", "important");
      frame.style.setProperty("max-width", "490.3125px", "important");
      frame.style.setProperty("flex", "0 0 490.3125px", "important");
      table.style.setProperty("width", "491.5703125px", "important");
      table.style.setProperty("min-width", "491.5703125px", "important");
      table.style.setProperty("max-width", "491.5703125px", "important");
    },
    marker,
    enabled,
  );
}

function probeFractionalScrollbarStability(
  marker: string,
  durationMs = 1000,
): Promise<FractionalScrollbarStabilityProbe> {
  return browser.executeAsync(
    (markerText, probeDurationMs, timelineTestId, done) => {
      const table =
        Array.from(
          document.querySelectorAll<HTMLTableElement>('table[data-streamdown="table"]'),
        ).find((candidate) =>
          (candidate.innerText || candidate.textContent || "").includes(markerText),
        ) ?? null;
      const frame = table?.closest<HTMLElement>("[data-markdown-table-frame]") ?? null;
      const timeline = document.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
      const trackSelector = "[data-markdown-table-virtual-scroll-track]";
      if (!frame || !timeline) {
        done({
          followingStates: [],
          frameHeights: [],
          timelineScrollHeights: [],
          timelineScrollTops: [],
          trackMountedSamples: [],
          trackMounts: -1,
          trackUnmounts: -1,
        });
        return;
      }

      const result: FractionalScrollbarStabilityProbe = {
        followingStates: [],
        frameHeights: [],
        timelineScrollHeights: [],
        timelineScrollTops: [],
        trackMountedSamples: [],
        trackMounts: 0,
        trackUnmounts: 0,
      };
      const containsTrack = (node: Node) =>
        node instanceof Element &&
        (node.matches(trackSelector) || Boolean(node.querySelector(trackSelector)));
      const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          result.trackMounts += Array.from(mutation.addedNodes).filter(containsTrack).length;
          result.trackUnmounts += Array.from(mutation.removedNodes).filter(containsTrack).length;
        }
      });
      observer.observe(frame, { childList: true, subtree: true });

      const startedAt = performance.now();
      const sample = () => {
        result.frameHeights.push(frame.getBoundingClientRect().height);
        result.timelineScrollHeights.push(timeline.scrollHeight);
        result.timelineScrollTops.push(timeline.scrollTop);
        result.followingStates.push(timeline.getAttribute("data-following"));
        result.trackMountedSamples.push(Boolean(frame.querySelector(trackSelector)));

        if (performance.now() - startedAt >= probeDurationMs) {
          observer.disconnect();
          done(result);
          return;
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    },
    marker,
    durationMs,
    TID_V4_TIMELINE,
  );
}

function expectStableFractionalScrollbarProbe(
  probe: FractionalScrollbarStabilityProbe,
  expectedFollowing: "true" | "false",
) {
  const range = (values: number[]) => Math.max(...values) - Math.min(...values);

  expect(probe.trackMountedSamples.length).toBeGreaterThan(10);
  expect(probe.trackMountedSamples.every(Boolean)).toBe(true);
  expect(probe.trackMounts).toBe(0);
  expect(probe.trackUnmounts).toBe(0);
  expect(range(probe.frameHeights)).toBeLessThan(1);
  expect(range(probe.timelineScrollHeights)).toBeLessThan(1);
  expect(range(probe.timelineScrollTops)).toBeLessThan(1);
  expect([...new Set(probe.followingStates)]).toEqual([expectedFollowing]);
}

async function setElectronWindowSize(width: number, height: number) {
  const targetSize = await browser.electron.execute(
    (electron, nextWidth, nextHeight) => {
      const window = electron.BrowserWindow.getAllWindows().find(
        (candidate) => !candidate.isDestroyed() && candidate.isVisible(),
      );
      if (!window) {
        return false;
      }
      // Reason for repair: macOS/CI will automatically crop the BrowserWindow that exceeds the monitor working area; continue to wait for the request value
      // Will time out steadily. Use the workArea of ​​the monitor where the current window is located to calculate the actual target size acceptable to the operating system.
      const workArea = electron.screen.getDisplayMatching(window.getBounds()).workAreaSize;
      const targetWidth = Math.min(nextWidth, workArea.width);
      const targetHeight = Math.min(nextHeight, workArea.height);
      const bounds = window.getBounds();
      window.setBounds({
        ...bounds,
        height: targetHeight,
        width: targetWidth,
      });
      window.focus();
      return { height: targetHeight, width: targetWidth };
    },
    width,
    height,
  );
  if (!targetSize) {
    throw new Error("Could not find a resizable Electron window");
  }

  await browser.waitUntil(
    async () =>
      browser.execute(
        (expectedWidth, expectedHeight) =>
          Math.abs(window.innerWidth - expectedWidth) < 80 &&
          Math.abs(window.innerHeight - expectedHeight) < 120,
        targetSize.width,
        targetSize.height,
      ),
    {
      timeout: 10000,
      timeoutMsg: `Electron window size did not settle at ${targetSize.width}x${targetSize.height}`,
    },
  );
}

async function waitForStableFractionalScrollbarLayout(
  marker: string,
  expectedFollowing: "true" | "false",
) {
  let previousSignature: string | null = null;
  let stableSampleCount = 0;

  await browser.waitUntil(
    async () => {
      const snapshot = await browser.execute(
        (markerText, timelineTestId) => {
          const table = Array.from(
            document.querySelectorAll<HTMLTableElement>('table[data-streamdown="table"]'),
          ).find((candidate) =>
            (candidate.innerText || candidate.textContent || "").includes(markerText),
          );
          const frame = table?.closest<HTMLElement>("[data-markdown-table-frame]") ?? null;
          const timeline = document.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
          const trackMounted = Boolean(
            frame?.querySelector("[data-markdown-table-virtual-scroll-track]"),
          );
          if (!frame || !timeline || !trackMounted) return null;

          return {
            following: timeline.getAttribute("data-following"),
            frameHeight: Math.round(frame.getBoundingClientRect().height * 100) / 100,
            scrollHeight: timeline.scrollHeight,
            scrollTop: Math.round(timeline.scrollTop * 100) / 100,
          };
        },
        marker,
        TID_V4_TIMELINE,
      );
      if (!snapshot || snapshot.following !== expectedFollowing) {
        previousSignature = null;
        stableSampleCount = 0;
        return false;
      }

      const signature = JSON.stringify(snapshot);
      stableSampleCount = signature === previousSignature ? stableSampleCount + 1 : 0;
      previousSignature = signature;
      return stableSampleCount >= 3;
    },
    {
      interval: 100,
      timeout: 15000,
      timeoutMsg: `Sub-pixel overflow initial layout did not stabilize, following=${expectedFollowing}`,
    },
  );
}

async function renderEnhancedMarkdownTables() {
  await sendV4Prompt(
    `${CASE_MARKER}: Reply with only three Markdown tables, no explanation, and do not put them in code blocks. The first short table contains ${SHORT_TABLE_MARKER}; the second wide short table contains ${WIDE_TABLE_MARKER}; the third wide long table contains ${TALL_TABLE_MARKER} and ${TALL_TABLE_MARKER}_ROW_120.`,
  );
  // Reason for repair: The first submission in cold start must wait for the Agent to establish a session; the UI is only cleared after the command resolves.
  // Lexical. Fixed 10 seconds will cause early teardown when the message has been received by the Agent but the RPC has not yet received a receipt.
  await waitForV4ComposerText(
    "",
    "Composer was not cleared after the enhanced scroll prompt was sent",
    30000,
  );
  await waitForV4UserMessageContaining(CASE_MARKER);
  await waitForV4AssistantMessageContaining(SHORT_TABLE_MARKER);
  await waitForV4AssistantMessageContaining(WIDE_TABLE_MARKER);
  await waitForV4AssistantMessageContaining(`${TALL_TABLE_MARKER}_ROW_120`);
  await waitForV4ConversationState(
    (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
    "Session did not return to idle after the enhanced scroll tables completed",
    90000,
  );
}

async function waitForEnhancedSnapshot(
  marker: string,
  predicate: (snapshot: MarkdownTableEnhancedSnapshot) => boolean | Promise<boolean>,
  timeoutMsg: string,
  timeout = 30000,
) {
  let latest: MarkdownTableEnhancedSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getEnhancedSnapshot(marker);
        return predicate(latest);
      },
      { timeout, timeoutMsg },
    );
  } catch (error) {
    latest = await getEnhancedSnapshot(marker);
    throw new Error(`${timeoutMsg}; latest=${JSON.stringify(latest)}`, {
      cause: error,
    });
  }

  // Reason for fix: rereading after predicate hit may cross the transient boundary of hover/transition,
  // The caller should get the snapshot of the same frame that actually passed the decision, not the next frame state.
  return latest ?? getEnhancedSnapshot(marker);
}

function getEnhancedSnapshot(marker: string): Promise<MarkdownTableEnhancedSnapshot> {
  return browser.execute((markerText) => {
    const emptySnapshot: MarkdownTableEnhancedSnapshot = {
      exists: false,
      actionLabels: [],
      bodyRowCount: 0,
      canToggleExpandedScroll: false,
      contentMaxWidth: 0,
      contentTransitionDuration: "",
      contentTransitionProperty: "",
      contentWidth: 0,
      edgeShadowLeftVisible: false,
      edgeShadowRightVisible: false,
      frameHovered: false,
      hoverMediaMatches: window.matchMedia("(hover: hover)").matches,
      frameWidth: 0,
      tableWidth: 0,
      thumbBackgroundColor: "",
      thumbHeight: 0,
      thumbLeft: 0,
      thumbWidth: 0,
      trackBackdropFilter: "",
      trackBorderTopWidth: "",
      trackHeight: 0,
      trackOuterOpacity: "0",
      trackOuterPointerEvents: "none",
      trackOuterSticky: false,
      trackOuterWidth: 0,
      trackWidth: 0,
      viewportClientWidth: 0,
      viewportLeftOffset: 0,
      viewportScrollLeft: 0,
      viewportScrollWidth: 0,
      virtualScrollMax: 0,
      virtualScrollLeft: 0,
    };
    const table = findMarkdownTableByMarker(markerText);
    const viewport = table?.parentElement as HTMLDivElement | null;
    const contentFrame = viewport?.parentElement as HTMLDivElement | null;
    const contentLayer = contentFrame?.parentElement as HTMLDivElement | null;
    const frame = table?.closest<HTMLElement>("[data-markdown-table-frame]") ?? null;
    const track =
      frame?.querySelector<HTMLElement>("[data-markdown-table-virtual-scroll-track]") ?? null;
    const trackOuter = track?.parentElement as HTMLElement | null;
    const thumb = track?.firstElementChild as HTMLElement | null;
    const toolbar =
      frame?.parentElement?.querySelector<HTMLElement>("[data-markdown-table-toolbar]") ?? null;

    if (!table || !viewport || !contentLayer || !frame) {
      return emptySnapshot;
    }

    const frameRect = frame.getBoundingClientRect();
    const contentRect = contentLayer.getBoundingClientRect();
    const tableRect = table.getBoundingClientRect();
    const trackRect = track?.getBoundingClientRect();
    const trackOuterRect = trackOuter?.getBoundingClientRect();
    const thumbRect = thumb?.getBoundingClientRect();
    const contentStyle = window.getComputedStyle(contentLayer);
    const trackStyle = track ? window.getComputedStyle(track) : null;
    const trackOuterStyle = trackOuter ? window.getComputedStyle(trackOuter) : null;
    const thumbStyle = thumb ? window.getComputedStyle(thumb) : null;
    const actionLabels = Array.from(toolbar?.querySelectorAll<HTMLButtonElement>("button") ?? [])
      .map((button) => button.getAttribute("aria-label") ?? "")
      .filter(Boolean);
    const thumbLeft = thumbRect && trackRect ? thumbRect.left - trackRect.left : 0;
    const viewportLeftOffset = Math.max(0, Math.round(frameRect.left - contentRect.left));
    const trackWidth = trackRect?.width ?? 0;

    return {
      exists: true,
      actionLabels,
      bodyRowCount: table.querySelectorAll("tbody tr").length,
      canToggleExpandedScroll: actionLabels.some((label) =>
        /展开表格滚动区域|Expand table scroll area|收回表格滚动区域|Collapse table scroll area/u.test(
          label,
        ),
      ),
      contentMaxWidth: Number.parseFloat(contentStyle.maxWidth) || contentRect.width,
      contentTransitionDuration: contentStyle.transitionDuration,
      contentTransitionProperty: contentStyle.transitionProperty,
      contentWidth: contentRect.width,
      edgeShadowLeftVisible: Boolean(
        frame.querySelector('[data-markdown-table-edge-shadow="left"]'),
      ),
      edgeShadowRightVisible: Boolean(
        frame.querySelector('[data-markdown-table-edge-shadow="right"]'),
      ),
      frameHovered: frame.matches(":hover"),
      hoverMediaMatches: window.matchMedia("(hover: hover)").matches,
      frameWidth: frameRect.width,
      tableWidth: tableRect.width,
      thumbBackgroundColor: thumbStyle?.backgroundColor ?? "",
      thumbHeight: thumbRect?.height ?? 0,
      thumbLeft,
      thumbWidth: thumbRect?.width ?? 0,
      trackBackdropFilter: trackStyle?.backdropFilter ?? "",
      trackBorderTopWidth: trackStyle?.borderTopWidth ?? "",
      trackHeight: trackRect?.height ?? 0,
      trackOuterOpacity: trackOuterStyle?.opacity ?? "0",
      trackOuterPointerEvents: trackOuterStyle?.pointerEvents ?? "none",
      trackOuterSticky: frame.dataset.markdownTableVirtualScrollSticky === "true",
      trackOuterWidth: trackOuterRect?.width ?? 0,
      trackWidth,
      viewportClientWidth: viewport.clientWidth,
      viewportLeftOffset,
      viewportScrollLeft: viewport.scrollLeft,
      viewportScrollWidth: viewport.scrollWidth,
      virtualScrollMax: Math.max(0, tableRect.width - trackWidth),
      virtualScrollLeft: viewportLeftOffset + viewport.scrollLeft,
    };

    function findMarkdownTableByMarker(markerValue: string) {
      return (
        Array.from(
          document.querySelectorAll<HTMLTableElement>('table[data-streamdown="table"]'),
        ).find((candidate) =>
          (candidate.innerText || candidate.textContent || "").includes(markerValue),
        ) ?? null
      );
    }
  }, marker);
}

async function waitForStickyOverlapSnapshot(
  marker: string,
  predicate: (snapshot: StickyOverlapSnapshot) => boolean,
  timeoutMsg: string,
  timeout = 30000,
) {
  let latest: StickyOverlapSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getStickyOverlapSnapshot(marker);
        return predicate(latest);
      },
      { timeout, timeoutMsg },
    );
  } catch (error) {
    latest = await getStickyOverlapSnapshot(marker).catch(() => latest);
    throw new Error(`${timeoutMsg}; latest=${JSON.stringify(latest)}`, {
      cause: error,
    });
  }

  return getStickyOverlapSnapshot(marker);
}

function getStickyOverlapSnapshot(marker: string): Promise<StickyOverlapSnapshot> {
  return browser.execute((markerText) => {
    const table =
      Array.from(
        document.querySelectorAll<HTMLTableElement>('table[data-streamdown="table"]'),
      ).find((candidate) =>
        (candidate.innerText || candidate.textContent || "").includes(markerText),
      ) ?? null;
    const frame = table?.closest<HTMLElement>("[data-markdown-table-frame]") ?? null;
    const trackOuter =
      frame?.querySelector<HTMLElement>("[data-markdown-table-virtual-scroll-track]")
        ?.parentElement ?? null;
    const composerDock = document.querySelector<HTMLElement>('[data-chat-composer-region="true"]');
    const scrollBottomButton =
      Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((button) =>
        ["Scroll to bottom", "滚动到底部"].includes(button.getAttribute("aria-label") ?? ""),
      ) ?? null;
    const middleRow =
      Array.from(table?.querySelectorAll<HTMLTableRowElement>("tr") ?? []).find((row) =>
        (row.innerText || row.textContent || "").includes(`${markerText}_ROW_060`),
      ) ?? null;
    const trackRect = trackOuter?.getBoundingClientRect();
    const dockRect = composerDock?.getBoundingClientRect();
    const scrollButtonRect = scrollBottomButton?.getBoundingClientRect();
    const middleRowRect = middleRow?.getBoundingClientRect();

    return {
      composerOverlap: Boolean(trackRect && dockRect && intersects(trackRect, dockRect)),
      scrollBottomOverlap: Boolean(
        trackRect && scrollButtonRect && intersects(trackRect, scrollButtonRect),
      ),
      tableMiddleVisible: Boolean(
        middleRowRect && middleRowRect.top >= 0 && middleRowRect.bottom <= window.innerHeight,
      ),
      trackBottom: trackRect?.bottom ?? 0,
      trackTop: trackRect?.top ?? 0,
    };

    function intersects(first: DOMRect, second: DOMRect) {
      return (
        first.left < second.right &&
        first.right > second.left &&
        first.top < second.bottom &&
        first.bottom > second.top
      );
    }
  }, marker);
}

function scrollTallTableToMiddle(marker: string) {
  return browser.execute((markerText) => {
    const table =
      Array.from(
        document.querySelectorAll<HTMLTableElement>('table[data-streamdown="table"]'),
      ).find((candidate) =>
        (candidate.innerText || candidate.textContent || "").includes(markerText),
      ) ?? null;
    const middleRow =
      Array.from(table?.querySelectorAll<HTMLTableRowElement>("tr") ?? []).find((row) =>
        (row.innerText || row.textContent || "").includes(`${markerText}_ROW_060`),
      ) ?? null;
    middleRow?.scrollIntoView({ block: "center", inline: "nearest" });
    return Boolean(middleRow);
  }, marker);
}

async function ensureExpandedScroll(marker: string, enabled: boolean) {
  const snapshot = await getEnhancedSnapshot(marker);
  if (!snapshot.exists) {
    throw new Error(`Could not find the Markdown table for marker=${marker}`);
  }
  if (enabled && hasAnyLabel(snapshot.actionLabels, COLLAPSE_SCROLL_LABELS)) return;
  if (!enabled && hasAnyLabel(snapshot.actionLabels, EXPAND_SCROLL_LABELS)) return;

  const labels = enabled ? EXPAND_SCROLL_LABELS : COLLAPSE_SCROLL_LABELS;
  const clicked = await clickMarkdownTableButton(marker, labels);
  expect(clicked).toBe(true);
  await waitForEnhancedSnapshot(
    marker,
    (candidate) =>
      enabled
        ? hasAnyLabel(candidate.actionLabels, COLLAPSE_SCROLL_LABELS)
        : hasAnyLabel(candidate.actionLabels, EXPAND_SCROLL_LABELS),
    enabled
      ? "Enhanced scroll toggle did not switch to expanded state"
      : "Enhanced scroll toggle did not switch to collapsed state",
  );
}

async function clickMarkdownTableButton(marker: string, labels: string[]) {
  return browser.execute(
    (markerText, expectedLabels) => {
      const table =
        Array.from(
          document.querySelectorAll<HTMLTableElement>('table[data-streamdown="table"]'),
        ).find((candidate) =>
          (candidate.innerText || candidate.textContent || "").includes(markerText),
        ) ?? null;
      const frame = table?.closest<HTMLElement>("[data-markdown-table-frame]") ?? null;
      const toolbar =
        frame?.parentElement?.querySelector<HTMLElement>("[data-markdown-table-toolbar]") ?? null;
      const button =
        Array.from(toolbar?.querySelectorAll<HTMLButtonElement>("button") ?? []).find((candidate) =>
          expectedLabels.includes(candidate.getAttribute("aria-label") ?? ""),
        ) ?? null;
      button?.scrollIntoView({ block: "center", inline: "nearest" });
      if (!button) {
        return false;
      }
      // Reason for repair: During Windows full return, the toolbar will be rearranged briefly after scrolling/hover.
      // The pointer coordinate click may fall to the old position; here the button semantics are directly triggered, and subsequent scrolling interactions still use real events.
      button.click();
      return true;
    },
    marker,
    labels,
  );
}

async function movePointerAwayFromMarkdownTableFrame() {
  await browser.performActions([
    {
      id: "markdown-table-away-pointer",
      type: "pointer",
      parameters: { pointerType: "mouse" },
      actions: [{ type: "pointerMove", duration: 0, x: 8, y: 8 }],
    },
  ]);
  await browser.releaseActions();
}

function dispatchMarkdownTableWheel(marker: string, deltaX: number) {
  return browser.execute(
    (markerText, nextDeltaX) => {
      const table =
        Array.from(
          document.querySelectorAll<HTMLTableElement>('table[data-streamdown="table"]'),
        ).find((candidate) =>
          (candidate.innerText || candidate.textContent || "").includes(markerText),
        ) ?? null;
      const viewport = table?.parentElement;
      if (!viewport) return false;
      viewport.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaX: nextDeltaX,
        }),
      );
      return true;
    },
    marker,
    deltaX,
  );
}

function setMarkdownTableVirtualScrollLeft(marker: string, left: number) {
  return browser.execute(
    (markerText, scrollLeft) => {
      const table =
        Array.from(
          document.querySelectorAll<HTMLTableElement>('table[data-streamdown="table"]'),
        ).find((candidate) =>
          (candidate.innerText || candidate.textContent || "").includes(markerText),
        ) ?? null;
      const viewport = table?.parentElement;
      if (!viewport) return false;
      viewport.scrollLeft = 0;
      viewport.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaX: -1_000_000,
        }),
      );
      viewport.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaX: scrollLeft,
        }),
      );
      return true;
    },
    marker,
    left,
  );
}

async function hoverMarkdownTableFrame(marker: string) {
  let latest: MarkdownTableEnhancedSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        const frame = await findMarkdownTableFrameElement(marker);
        await frame.scrollIntoView({ block: "center", inline: "nearest" });
        // Reason for fix: Windows ChromeDriver uses viewport coordinates immediately after scrollIntoView
        // pointerMove may hit the old layout; element anchor moveTo will reposition based on the current frame geometry.
        await frame.moveTo();
        latest = await getEnhancedSnapshot(marker);
        return latest.frameHovered;
      },
      {
        timeout: 10000,
        timeoutMsg: `Markdown table frame for marker=${marker} did not enter hover state`,
      },
    );
  } catch (error) {
    latest = await getEnhancedSnapshot(marker).catch(() => latest);
    throw new Error(
      `Markdown table frame for marker=${marker} did not enter hover state; latest=${JSON.stringify(latest)}`,
      { cause: error },
    );
  }
}

async function findMarkdownTableFrameElement(marker: string) {
  const frames = await $$("[data-markdown-table-frame]");
  for (const frame of frames) {
    if ((await frame.getText()).includes(marker)) {
      return frame;
    }
  }
  throw new Error(`Could not find the markdown table frame for marker=${marker}`);
}

async function clickMarkdownTableThumb(marker: string) {
  const point = await readMarkdownTableThumbPoint(marker);
  await browser.performActions([
    {
      id: "markdown-table-thumb-pointer",
      type: "pointer",
      parameters: { pointerType: "mouse" },
      actions: [
        { type: "pointerMove", duration: 0, x: point.x, y: point.y },
        { type: "pointerDown", button: 0 },
        { type: "pause", duration: 20 },
        { type: "pointerUp", button: 0 },
      ],
    },
  ]);
  await browser.releaseActions();
}

async function dragMarkdownTableThumb(marker: string, deltaX: number) {
  const point = await readMarkdownTableThumbPoint(marker);
  await browser.performActions([
    {
      id: "markdown-table-thumb-drag-pointer",
      type: "pointer",
      parameters: { pointerType: "mouse" },
      actions: [
        { type: "pointerMove", duration: 0, x: point.x, y: point.y },
        { type: "pointerDown", button: 0 },
        { type: "pointerMove", duration: 120, x: point.x + deltaX, y: point.y },
        { type: "pause", duration: 20 },
        { type: "pointerUp", button: 0 },
      ],
    },
  ]);
  await browser.releaseActions();
}

function readMarkdownTableThumbPoint(marker: string) {
  return browser.execute((markerText) => {
    const table =
      Array.from(
        document.querySelectorAll<HTMLTableElement>('table[data-streamdown="table"]'),
      ).find((candidate) =>
        (candidate.innerText || candidate.textContent || "").includes(markerText),
      ) ?? null;
    const frame = table?.closest<HTMLElement>("[data-markdown-table-frame]") ?? null;
    frame?.scrollIntoView({ block: "center", inline: "nearest" });
    const thumb = frame?.querySelector<HTMLElement>(
      "[data-markdown-table-virtual-scroll-track] > div",
    );
    const rect = thumb?.getBoundingClientRect();
    if (!rect) {
      throw new Error(`Could not find the markdown table thumb for marker=${markerText}`);
    }
    return {
      x: Math.round(rect.left + rect.width / 2),
      y: Math.round(rect.top + rect.height / 2),
    };
  }, marker);
}

function hasAnyLabel(labels: string[], expectedLabels: string[]) {
  return labels.some((label) => expectedLabels.includes(label));
}
