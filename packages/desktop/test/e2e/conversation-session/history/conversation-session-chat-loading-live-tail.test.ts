import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

interface ChatLoadingLayoutSample {
  backToBottomVisible: boolean;
  bottomGap: number;
  clientHeight: number;
  dockTop: number | null;
  following: boolean;
  hasLiveTail: boolean;
  historyOpen: boolean | null;
  liveHeight: number | null;
  loadingTop: number | null;
  loadingVisible: boolean;
  loadingAligned: boolean;
  workingHistoryVisible: boolean;
  scrollHeight: number;
  scrollTop: number;
  slotTop: number | null;
  time: number;
}

interface ChatLoadingLayoutProbe {
  animationFrameId: number | null;
  liveTailObserver: ResizeObserver | null;
  mutationObserver: MutationObserver | null;
  resizeAnimationFrameIds: number[];
  resizeSamples: ChatLoadingLayoutSample[];
  running: boolean;
  samples: ChatLoadingLayoutSample[];
}

interface ChatLoadingLayoutProbeResult {
  resizeSamples: ChatLoadingLayoutSample[];
  samples: ChatLoadingLayoutSample[];
}

interface AssistantHistoryToggleSample {
  backToBottomVisible: boolean;
  bottomGap: number;
  contentDisplay: string;
  contentHeight: number;
  contentHidden: boolean;
  following: boolean;
  historyOpen: boolean;
  nextTop: number | null;
  scrollTop: number;
  time: number;
  triggerTop: number;
}

interface AssistantHistoryToggleProbe {
  error?: string;
  samples: AssistantHistoryToggleSample[];
  targetOpen: boolean;
}

declare global {
  interface Window {
    __pixcodeChatLoadingLayoutProbe?: ChatLoadingLayoutProbe;
  }
}

const LAYOUT_EPSILON_PX = 1.5;
const TOGGLE_POSITION_EPSILON_PX = 2;
const REAL_LINE_GROWTH_PX = 8;

describe("CHL05/CHL07/CHL08/P08 ChatLoading, final state and manual folding and scrolling rights", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("There is no conflict between the growth of long text, the final state of folding and the user's active departure from the bottom.", async function () {
    this.timeout(220000);

    await prepareV4ConversationE2E();
    await installChatLoadingLayoutProbe();
    await sendV4Prompt(
      "E2E_CHAT_LOADING_REAL_LINES FOLLOWING output a sufficiently long complete explanation; do not rely only on the number of line breaks",
    );

    await waitForV4TimelineContaining("CHAT_LOADING_LINE_36", 45000);
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "The session did not return to idle after the segmented streaming reply ended",
      30000,
    );
    const followingTerminal = await waitForTerminalScrollState("following");

    const followingProbeResult = await stopChatLoadingLayoutProbe();
    const followingReport = analyzeChatLoadingLayout(followingProbeResult);
    // There is ChatLoading in the runtime and the old process title cannot be displayed simultaneously with the second Working.
    expect(followingProbeResult.samples.some((sample) => sample.workingHistoryVisible)).toBe(false);
    expect(
      followingProbeResult.samples
        .filter((sample) => sample.loadingVisible)
        .every((sample) => sample.loadingAligned),
    ).toBe(true);

    if (
      followingReport.loadingVisibleSamples <= 0 ||
      followingReport.overflowGrowthCount < 8 ||
      followingReport.flickers.length > 0 ||
      followingTerminal.bottomGap > 48 ||
      followingTerminal.following !== true ||
      followingTerminal.historyOpen !== false
    ) {
      throw new Error(
        `CHL05/CHL07 follow-state sampling failed: ${JSON.stringify({ followingReport, followingTerminal })}`,
      );
    }
    await assertAssistantHistoryToggleStability("following");

    await installChatLoadingLayoutProbe();
    await sendV4Prompt(
      "E2E_CHAT_LOADING_REAL_LINES DETACHED continue outputting a sufficiently long complete explanation so it still exceeds one screen after natural line breaks",
    );
    await waitForLiveTailContaining("CHAT_LOADING_LINE_31");
    const detachedBeforeTerminal = await detachTimelineWithUpwardWheel();
    if (detachedBeforeTerminal.following !== false || detachedBeforeTerminal.bottomGap <= 48) {
      throw new Error(
        `CHL08 the user scrolling up did not first enter the detached state: ${JSON.stringify(detachedBeforeTerminal)}`,
      );
    }

    await waitForV4TimelineContaining("CHAT_LOADING_LINE_36", 45000);
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "The session did not return to idle after the streaming reply ended with the user detached",
      30000,
    );
    const detachedTerminal = await waitForTerminalScrollState("detached");
    const detachedProbeResult = await stopChatLoadingLayoutProbe();
    const detachedReport = analyzeTerminalScrollOwnership(detachedProbeResult);

    if (
      detachedTerminal.following !== false ||
      detachedTerminal.bottomGap <= 48 ||
      detachedTerminal.historyOpen !== false ||
      detachedReport.terminalDetachedSamples <= 0 ||
      detachedReport.forcedFollowingSamples.length > 0
    ) {
      throw new Error(
        `CHL08 detached terminal-state sampling failed: ${JSON.stringify({ detachedReport, detachedTerminal })}`,
      );
    }
    await positionLatestHistoryTriggerForDetachedToggle();
    await assertAssistantHistoryToggleStability("detached");
  });
});

interface TimelineScrollState {
  backToBottomVisible: boolean;
  bottomGap: number;
  following: boolean;
  hasLiveTail: boolean;
  historyOpen: boolean | null;
  historyCollapsed: boolean;
  scrollHeight: number;
  scrollTop: number;
}

async function readTimelineScrollState(): Promise<TimelineScrollState | null> {
  return browser.execute(() => {
    const timeline = document.querySelector<HTMLElement>('[data-testid="v4-timeline"]');
    if (!timeline) return null;
    const historyStateElements = Array.from(
      document.querySelectorAll<HTMLElement>("[data-history-open]"),
    );
    const historyState = historyStateElements.at(-1)?.dataset.historyOpen;
    const historyContent = historyStateElements
      .at(-1)
      ?.closest('[data-slot="collapsible"]')
      ?.querySelector<HTMLElement>('[data-slot="collapsible-content"]');
    return {
      backToBottomVisible: Boolean(document.querySelector('[data-testid="v4-timeline-bottom"]')),
      bottomGap: Math.max(0, timeline.scrollHeight - timeline.clientHeight - timeline.scrollTop),
      following: timeline.dataset.following === "true",
      hasLiveTail: Boolean(document.querySelector('[data-v4-running-live-tail="true"]')),
      historyCollapsed: Boolean(
        historyContent &&
        (historyContent.hidden || window.getComputedStyle(historyContent).display === "none"),
      ),
      historyOpen: historyState === "true" ? true : historyState === "false" ? false : null,
      scrollHeight: timeline.scrollHeight,
      scrollTop: timeline.scrollTop,
    };
  });
}

async function waitForLiveTailContaining(marker: string): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute((expectedMarker) => {
        const liveTail = document.querySelector<HTMLElement>('[data-v4-running-live-tail="true"]');
        return liveTail?.textContent?.includes(expectedMarker) === true;
      }, marker),
    {
      timeout: 45000,
      interval: 100,
      timeoutMsg: `running live tail did not show marker: ${marker}`,
    },
  );
}

async function waitForTerminalScrollState(
  expected: "following" | "detached",
): Promise<TimelineScrollState> {
  await browser.waitUntil(
    async () => {
      const state = await readTimelineScrollState();
      // After the original component is retained in the final state, the closing animation may still not end when open=false; wait until it is actually hidden first.
      // Then accept manual expansion to avoid misjudgment of closing the last frame and expanding the first frame as a single animation reverse.
      if (!state || state.hasLiveTail || state.historyOpen !== false || !state.historyCollapsed)
        return false;
      return expected === "following"
        ? state.following && state.bottomGap <= 48 && !state.backToBottomVisible
        : !state.following && state.bottomGap > 48 && state.backToBottomVisible;
    },
    {
      timeout: 15000,
      interval: 100,
      timeoutMsg: `terminal ${expected} scroll state did not stabilize`,
    },
  );
  const state = await readTimelineScrollState();
  if (!state) throw new Error("Could not read the timeline after the terminal state stabilized");
  return state;
}

async function detachTimelineWithUpwardWheel(): Promise<TimelineScrollState> {
  await browser.execute(() => {
    const timeline = document.querySelector<HTMLElement>('[data-testid="v4-timeline"]');
    if (!timeline) throw new Error("Could not find the v4 timeline");
    // First trigger the real wheel capture semantics, and then change the browser scroll position; this can override the scroll event
    // User intent race state that has not yet been dispatched and terminal commit has arrived.
    timeline.dispatchEvent(
      new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaY: -600,
      }),
    );
    timeline.scrollTop = Math.max(0, timeline.scrollTop - 600);
    timeline.dispatchEvent(new Event("scroll"));
  });
  await browser.waitUntil(
    async () => {
      const state = await readTimelineScrollState();
      return Boolean(state && !state.following && state.bottomGap > 48);
    },
    {
      timeout: 5000,
      interval: 50,
      timeoutMsg: "The timeline did not enter detached after an upward wheel",
    },
  );
  const state = await readTimelineScrollState();
  if (!state) throw new Error("Could not read the timeline after an upward wheel");
  return state;
}

async function positionLatestHistoryTriggerForDetachedToggle(): Promise<void> {
  const positioned = await browser.execute(() => {
    const timeline = document.querySelector<HTMLElement>('[data-testid="v4-timeline"]');
    const trigger = Array.from(
      document.querySelectorAll<HTMLElement>('[data-testid^="chat-assistant-history-trigger-"]'),
    ).at(-1);
    if (!timeline || !trigger) return false;

    const timelineRect = timeline.getBoundingClientRect();
    const triggerRect = trigger.getBoundingClientRect();
    const targetTop = timelineRect.top + Math.min(120, timeline.clientHeight / 4);
    const nextScrollTop = Math.max(0, timeline.scrollTop + triggerRect.top - targetTop);
    timeline.dispatchEvent(
      new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaY: nextScrollTop - timeline.scrollTop,
      }),
    );
    timeline.scrollTop = nextScrollTop;
    timeline.dispatchEvent(new Event("scroll"));
    return true;
  });
  if (!positioned) {
    throw new Error('P08 could not position the latest "Worked" trigger in the detached viewport');
  }

  await browser.waitUntil(
    async () =>
      browser.execute(() => {
        const timeline = document.querySelector<HTMLElement>('[data-testid="v4-timeline"]');
        const trigger = Array.from(
          document.querySelectorAll<HTMLElement>(
            '[data-testid^="chat-assistant-history-trigger-"]',
          ),
        ).at(-1);
        if (!timeline || !trigger || timeline.dataset.following !== "false") {
          return false;
        }
        const timelineRect = timeline.getBoundingClientRect();
        const triggerRect = trigger.getBoundingClientRect();
        return triggerRect.top >= timelineRect.top && triggerRect.bottom <= timelineRect.bottom;
      }),
    {
      timeout: 5000,
      interval: 50,
      timeoutMsg: "P08 detached trigger did not stably enter the visible viewport",
    },
  );
}

async function assertAssistantHistoryToggleStability(
  ownership: "following" | "detached",
): Promise<void> {
  const opening = await probeLatestAssistantHistoryToggle(true);
  assertAssistantHistoryToggleProbe(opening, ownership);
  const closing = await probeLatestAssistantHistoryToggle(false);
  assertAssistantHistoryToggleProbe(closing, ownership);
}

function probeLatestAssistantHistoryToggle(
  targetOpen: boolean,
): Promise<AssistantHistoryToggleProbe> {
  return browser.executeAsync((shouldOpen, done) => {
    const timeline = document.querySelector<HTMLElement>('[data-testid="v4-timeline"]');
    const trigger = Array.from(
      document.querySelectorAll<HTMLElement>('[data-testid^="chat-assistant-history-trigger-"]'),
    ).at(-1);
    const collapsible = trigger?.closest<HTMLElement>('[data-slot="collapsible"]');
    const content = collapsible?.querySelector<HTMLElement>('[data-slot="collapsible-content"]');
    const next = content?.nextElementSibling as HTMLElement | null;
    if (!timeline || !trigger || !content || !next) {
      done({
        error: "toggle-elements-missing",
        samples: [],
        targetOpen: shouldOpen,
      });
      return;
    }

    const samples: AssistantHistoryToggleSample[] = [];
    const readSample = (): AssistantHistoryToggleSample => {
      const contentStyle = window.getComputedStyle(content);
      return {
        backToBottomVisible: Boolean(document.querySelector('[data-testid="v4-timeline-bottom"]')),
        bottomGap: Math.max(0, timeline.scrollHeight - timeline.clientHeight - timeline.scrollTop),
        contentDisplay: contentStyle.display,
        contentHeight: content.getBoundingClientRect().height,
        contentHidden: content.hasAttribute("hidden"),
        following: timeline.dataset.following === "true",
        historyOpen: trigger.dataset.historyOpen === "true",
        nextTop: next.getBoundingClientRect().top,
        scrollTop: timeline.scrollTop,
        time: performance.now(),
        triggerTop: trigger.getBoundingClientRect().top,
      };
    };

    samples.push(readSample());
    if ((trigger.dataset.historyOpen === "true") === shouldOpen) {
      done({
        error: "toggle-already-at-target",
        samples,
        targetOpen: shouldOpen,
      });
      return;
    }

    trigger.click();
    const startedAt = performance.now();
    const sampleAnimation = () => {
      const current = readSample();
      samples.push(current);
      const elapsed = performance.now() - startedAt;
      const settled = shouldOpen
        ? current.historyOpen &&
          !current.contentHidden &&
          current.contentDisplay !== "none" &&
          current.contentHeight > 0
        : !current.historyOpen && (current.contentHidden || current.contentDisplay === "none");
      if (elapsed >= 450 && settled) {
        done({ samples, targetOpen: shouldOpen });
        return;
      }
      if (elapsed >= 1200) {
        done({
          error: "toggle-animation-not-settled",
          samples,
          targetOpen: shouldOpen,
        });
        return;
      }
      requestAnimationFrame(sampleAnimation);
    };
    requestAnimationFrame(sampleAnimation);
  }, targetOpen) as Promise<AssistantHistoryToggleProbe>;
}

function assertAssistantHistoryToggleProbe(
  probe: AssistantHistoryToggleProbe,
  ownership: "following" | "detached",
): void {
  if (probe.error || probe.samples.length < 10) {
    throw new Error(`P08 collapse sampling is incomplete: ${JSON.stringify({ ownership, probe })}`);
  }
  const samples = probe.samples;
  const finalSample = samples.at(-1)!;
  if (finalSample.historyOpen !== probe.targetOpen) {
    throw new Error(
      `P08 collapse terminal state is incorrect: ${JSON.stringify({ ownership, probe })}`,
    );
  }

  assertMonotonicToggleValues(
    samples.map((sample) => sample.contentHeight),
    probe.targetOpen ? "increasing" : "decreasing",
    "contentHeight",
    ownership,
  );

  const nextContentTops = samples.flatMap((sample) =>
    sample.nextTop === null ? [] : [sample.nextTop + sample.scrollTop],
  );
  assertMonotonicToggleValues(
    nextContentTops,
    probe.targetOpen ? "increasing" : "decreasing",
    "nextContentTop",
    ownership,
  );
  if (ownership === "following") {
    const invalidOwnership = samples.filter(
      (sample) => !sample.following || sample.bottomGap > 48 || sample.backToBottomVisible,
    );
    if (invalidOwnership.length > 0) {
      throw new Error(
        `P08 manual collapse in the follow state caused a scroll race: ${JSON.stringify({ invalidOwnership, probe })}`,
      );
    }
  } else {
    const invalidOwnership = samples.filter(
      (sample) => sample.following || sample.bottomGap <= 48 || !sample.backToBottomVisible,
    );
    const scrollTopRange =
      Math.max(...samples.map((sample) => sample.scrollTop)) -
      Math.min(...samples.map((sample) => sample.scrollTop));
    const triggerTopRange =
      Math.max(...samples.map((sample) => sample.triggerTop)) -
      Math.min(...samples.map((sample) => sample.triggerTop));
    if (
      invalidOwnership.length > 0 ||
      scrollTopRange > TOGGLE_POSITION_EPSILON_PX ||
      triggerTopRange > TOGGLE_POSITION_EPSILON_PX
    ) {
      throw new Error(
        `P08 manual collapse in the detached state changed the reading position: ${JSON.stringify({ invalidOwnership, scrollTopRange, triggerTopRange, probe })}`,
      );
    }
  }

  if (!probe.targetOpen) {
    const firstHiddenIndex = samples.findIndex(
      (sample) => sample.contentHidden || sample.contentDisplay === "none",
    );
    const lastVisible = firstHiddenIndex <= 0 ? undefined : samples[firstHiddenIndex - 1];
    const firstHidden = firstHiddenIndex < 0 ? undefined : samples[firstHiddenIndex];
    const finalGapJump =
      lastVisible?.nextTop === null ||
      lastVisible?.nextTop === undefined ||
      firstHidden?.nextTop === null ||
      firstHidden?.nextTop === undefined
        ? Number.POSITIVE_INFINITY
        : Math.abs(firstHidden.nextTop - lastVisible.nextTop);
    if (finalGapJump > TOGGLE_POSITION_EPSILON_PX) {
      throw new Error(
        `P08 tail spacing still jumps around collapse: ${JSON.stringify({ finalGapJump, ownership, probe })}`,
      );
    }
  }
}

function assertMonotonicToggleValues(
  values: readonly number[],
  direction: "increasing" | "decreasing",
  label: string,
  ownership: "following" | "detached",
): void {
  const reversals = values.flatMap((value, index) => {
    const previous = values[index - 1];
    if (previous === undefined) return [];
    const reversed =
      direction === "increasing"
        ? value + LAYOUT_EPSILON_PX < previous
        : value - LAYOUT_EPSILON_PX > previous;
    return reversed ? [{ index, previous, value }] : [];
  });
  if (reversals.length > 0) {
    throw new Error(
      `P08 ${ownership} ${label} animation direction reversed: ${JSON.stringify(reversals)}`,
    );
  }
}

async function installChatLoadingLayoutProbe() {
  await browser.execute(() => {
    const existing = window.__pixcodeChatLoadingLayoutProbe;
    if (existing?.animationFrameId !== null && existing?.animationFrameId !== undefined) {
      window.cancelAnimationFrame(existing.animationFrameId);
    }

    const probe: ChatLoadingLayoutProbe = {
      animationFrameId: null,
      liveTailObserver: null,
      mutationObserver: null,
      resizeAnimationFrameIds: [],
      resizeSamples: [],
      running: true,
      samples: [],
    };
    window.__pixcodeChatLoadingLayoutProbe = probe;

    const readSample = (): ChatLoadingLayoutSample | null => {
      const timeline = document.querySelector<HTMLElement>('[data-testid="v4-timeline"]');
      if (!timeline) return null;
      const liveTail = document.querySelector<HTMLElement>('[data-v4-running-live-tail="true"]');
      const slot = document.querySelector<HTMLElement>('[data-pixcode-chat-loading-slot="true"]');
      const loading = document.querySelector<HTMLElement>('[data-testid="chat-loading"]');
      const dock = document.querySelector<HTMLElement>('[data-v4-composer-dock="true"]');
      const historyStateElements = Array.from(
        document.querySelectorAll<HTMLElement>("[data-history-open]"),
      );
      const historyState = historyStateElements.at(-1)?.dataset.historyOpen;
      const liveRect = liveTail?.getBoundingClientRect();
      const slotRect = slot?.getBoundingClientRect();
      const loadingRect = loading?.getBoundingClientRect();
      const iconRect = loading?.querySelector("[data-chat-loading-icon]")?.getBoundingClientRect();
      // Loading has been changed to SVG sphere, and the old lattice class name has been removed; continue to verify icon centering and text spacing.
      const glyphRect = loading
        ?.querySelector("[data-chat-loading-icon] svg")
        ?.getBoundingClientRect();
      const labelRect = loading
        ?.querySelector("[data-chat-loading-icon] + span")
        ?.getBoundingClientRect();
      const dockRect = dock?.getBoundingClientRect();
      const bottomGap = Math.max(
        0,
        timeline.scrollHeight - timeline.clientHeight - timeline.scrollTop,
      );
      return {
        backToBottomVisible: Boolean(document.querySelector('[data-testid="v4-timeline-bottom"]')),
        bottomGap,
        clientHeight: timeline.clientHeight,
        dockTop: dockRect?.top ?? null,
        following: timeline.dataset.following === "true",
        hasLiveTail: liveTail !== null,
        historyOpen: historyState === "true" ? true : historyState === "false" ? false : null,
        liveHeight: liveRect?.height ?? null,
        loadingTop: loadingRect?.top ?? null,
        loadingVisible: Boolean(
          loading &&
          loadingRect &&
          loadingRect.width > 0 &&
          loadingRect.height > 0 &&
          window.getComputedStyle(loading).display !== "none" &&
          window.getComputedStyle(loading).visibility !== "hidden",
        ),
        workingHistoryVisible: Array.from(
          document.querySelectorAll<HTMLElement>(
            '[data-testid^="chat-assistant-history-trigger-"]',
          ),
        ).some((trigger) => {
          const rect = trigger.getBoundingClientRect();
          return (
            // The Chinese alternative below matches the zh-CN locale resource.
            /^(Working|工作中)/u.test(trigger.innerText.trim()) && rect.width > 0 && rect.height > 0
          );
        }),
        loadingAligned: Boolean(
          iconRect &&
          glyphRect &&
          labelRect &&
          loadingRect &&
          iconRect.width === 16 &&
          iconRect.height === 16 &&
          Math.abs(labelRect.left - iconRect.right - 8) < 0.1 &&
          Math.abs(labelRect.left - loadingRect.left - 24) < 0.1 &&
          Math.abs(glyphRect.left + glyphRect.width / 2 - iconRect.left - 8) < 0.1 &&
          Math.abs(glyphRect.top + glyphRect.height / 2 - iconRect.top - 8) < 0.1,
        ),
        scrollHeight: timeline.scrollHeight,
        scrollTop: timeline.scrollTop,
        slotTop: slotRect?.top ?? null,
        time: performance.now(),
      };
    };

    const sampleAfterPaint = () => {
      if (!probe.running) return;
      probe.animationFrameId = window.requestAnimationFrame(() => {
        const sample = readSample();
        if (sample) probe.samples.push(sample);
        sampleAfterPaint();
      });
    };

    let observedLiveTail: HTMLElement | null = null;
    const attachLiveTailObserver = () => {
      const liveTail = document.querySelector<HTMLElement>('[data-v4-running-live-tail="true"]');
      if (liveTail === observedLiveTail) return;
      probe.liveTailObserver?.disconnect();
      probe.liveTailObserver = null;
      observedLiveTail = liveTail;
      if (!liveTail) return;
      probe.liveTailObserver = new ResizeObserver(() => {
        const animationFrameId = window.requestAnimationFrame(() => {
          probe.resizeAnimationFrameIds = probe.resizeAnimationFrameIds.filter(
            (id) => id !== animationFrameId,
          );
          const sample = readSample();
          if (sample) probe.resizeSamples.push(sample);
        });
        probe.resizeAnimationFrameIds.push(animationFrameId);
      });
      probe.liveTailObserver.observe(liveTail);
    };

    probe.mutationObserver = new MutationObserver(attachLiveTailObserver);
    probe.mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
    attachLiveTailObserver();
    sampleAfterPaint();
  });
}

async function stopChatLoadingLayoutProbe(): Promise<ChatLoadingLayoutProbeResult> {
  return browser.execute(() => {
    const probe = window.__pixcodeChatLoadingLayoutProbe;
    if (!probe) return { resizeSamples: [], samples: [] };
    probe.running = false;
    if (probe.animationFrameId !== null) {
      window.cancelAnimationFrame(probe.animationFrameId);
    }
    probe.liveTailObserver?.disconnect();
    probe.mutationObserver?.disconnect();
    for (const animationFrameId of probe.resizeAnimationFrameIds) {
      window.cancelAnimationFrame(animationFrameId);
    }
    const compactSamples = probe.samples.filter((sample, index, samples) => {
      const previous = samples[index - 1];
      if (!previous) return true;
      return (
        sample.following !== previous.following ||
        sample.hasLiveTail !== previous.hasLiveTail ||
        sample.historyOpen !== previous.historyOpen ||
        sample.backToBottomVisible !== previous.backToBottomVisible ||
        sample.bottomGap !== previous.bottomGap ||
        sample.liveHeight !== previous.liveHeight ||
        sample.loadingVisible !== previous.loadingVisible ||
        sample.scrollHeight !== previous.scrollHeight ||
        sample.scrollTop !== previous.scrollTop ||
        sample.slotTop !== previous.slotTop
      );
    });
    return { resizeSamples: probe.resizeSamples, samples: compactSamples };
  });
}

function analyzeChatLoadingLayout({ resizeSamples, samples }: ChatLoadingLayoutProbeResult) {
  const flickers: Array<{
    at: number;
    growthPx: number;
    slotJumpPx: number;
  }> = [];
  const growths: Array<{
    at: number;
    bottomGapBeforePx: number;
    following: boolean;
    growthPx: number;
    overflowing: boolean;
    scrollDeltaPx: number;
    slotDeltaPx: number | null;
  }> = [];
  let overflowGrowthCount = 0;
  let pinnedSlotTop: number | null = null;

  for (let index = 1; index < resizeSamples.length; index += 1) {
    const previous = resizeSamples[index - 1];
    const current = resizeSamples[index];
    if (!previous || !current || previous.liveHeight === null || current.liveHeight === null) {
      continue;
    }
    const growthPx = current.liveHeight - previous.liveHeight;
    if (growthPx >= REAL_LINE_GROWTH_PX) {
      growths.push({
        at: current.time,
        bottomGapBeforePx: Math.max(
          0,
          previous.scrollHeight - previous.clientHeight - previous.scrollTop,
        ),
        following: previous.following,
        growthPx,
        overflowing: previous.scrollHeight > previous.clientHeight + REAL_LINE_GROWTH_PX,
        scrollDeltaPx: current.scrollTop - previous.scrollTop,
        slotDeltaPx:
          previous.slotTop === null || current.slotTop === null
            ? null
            : current.slotTop - previous.slotTop,
      });
    }
    const wasPinnedAndOverflowing =
      previous.following &&
      previous.scrollHeight > previous.clientHeight + REAL_LINE_GROWTH_PX &&
      previous.scrollHeight - previous.clientHeight - previous.scrollTop <= 48;
    if (!wasPinnedAndOverflowing) {
      pinnedSlotTop = null;
      continue;
    }
    if (growthPx < REAL_LINE_GROWTH_PX) continue;
    overflowGrowthCount += 1;
    if (previous.slotTop === null || current.slotTop === null) continue;

    if (pinnedSlotTop === null) {
      // Reason for fix: The first ResizeObserver sample switched from unoverflow to overflow may still carry
      // scrollTop 8px transition offset before compensation. Use the compensated current to establish the bottom baseline,
      // Subsequent samples are used to detect the true "move down and then return" to avoid judging normal boundary switching as flickering.
      pinnedSlotTop = current.slotTop;
      continue;
    }
    const slotJumpPx = current.slotTop - pinnedSlotTop;
    if (slotJumpPx <= LAYOUT_EPSILON_PX) continue;
    flickers.push({
      at: current.time,
      growthPx,
      slotJumpPx,
    });
  }

  return {
    flickers,
    growths,
    loadingVisibleSamples: samples.filter((sample) => sample.loadingVisible).length,
    overflowGrowthCount,
  };
}

function analyzeTerminalScrollOwnership({ samples }: ChatLoadingLayoutProbeResult) {
  const detachedStart = samples.findIndex((sample) => !sample.following && sample.bottomGap > 48);
  // Reason for repair: After the second round of probes is installed and before the start of the second message, the correct one from the previous round will be collected first.
  // FOLLOWING final state; CHL08's ownership window can only be calculated from the first user's departure from the bottom in this round.
  const ownershipSamples = detachedStart < 0 ? [] : samples.slice(detachedStart);
  const terminalSamples = ownershipSamples.filter(
    (sample) => !sample.hasLiveTail && sample.historyOpen === false,
  );
  return {
    terminalDetachedSamples: terminalSamples.filter(
      (sample) => !sample.following && sample.bottomGap > 48,
    ).length,
    forcedFollowingSamples: terminalSamples.filter(
      (sample) => sample.following || sample.bottomGap <= 48,
    ),
  };
}
