// HLP02/M5④ Access control: Long history non-sensitive paging (top history is reachable + prepend does not jump).
// Evidence layer L3: 21 completed turns output >60 raw rows, beyond the snapshot tail window;
// Switch away and then switch back (keep-warm expires → new subscribe) to get the truncated snapshot and verify:
// ① Truncation is visible: data-window-row-count=60 < data-total-row-count, but "Loading Earlier" is not displayed;
// ② LoadOlder is automatically triggered when the user scrolls to earlier history → all history is reachable (the first turn is visible);
// ③ prepend anchoring does not jump: the first row of the viewport before the page is added still stays near the viewport after the page is added (does not bounce to the top/bottom).
// Complete coverage of merge/cursor semantics is in L1 (v4SessionDataLayer.test.ts loadOlder group +
// bootstrap conversation-topic-publisher rows/range golden group).
import { TID_V4_TIMELINE, TID_V4_TIMELINE_LOAD_OLDER } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  getV4PaneSnapshot,
  getV4TimelineScrollState,
  prepareV4ConversationE2E,
  scrollV4TimelineToTop,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4ComposerText,
  waitForV4ConversationState,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

/** SessionDataLayer keep-warm window (1s) + margin for E2E build. */
const KEEP_WARM_EXPIRY_MS = 2_000;

const HISTORY_TURNS = 21;
const SNAPSHOT_TAIL_RAW_ROWS = 60;
const PREPEND_ANCHOR_MAX_DELTA_PX = 48;

interface V4TimelineWindowObservation {
  firstVisibleOffsetTop: number | null;
  firstVisibleTurnId: string | null;
  renderUnitCount: number;
  totalRowCount: number;
  visibleTurnOffsets: Record<string, number>;
  windowRowCount: number;
}

function hasV4LoadOlderButton(): Promise<boolean> {
  return browser.execute(
    (loadOlderTestId) => Boolean(document.querySelector(`[data-testid="${loadOlderTestId}"]`)),
    TID_V4_TIMELINE_LOAD_OLDER,
  );
}

/**
 * Observe the timeline property changes from within the renderer before switching back to the session.
 *
 * Reason for repair: The cold snapshot of 60 rows may only last for tens of milliseconds until automatic prefetching is completed, and the next time when WDIO is fully concurrent
 * The execute round trip will directly read line 63. MutationObserver retains the real intermediate state to avoid loading the machine
 * As a product conclusion of whether rows.window is truncated.
 */
function startV4TimelineWindowObservation(): Promise<void> {
  return browser.execute((timelineTestId) => {
    interface BrowserObservationState {
      capture: () => void;
      frame: number | null;
      observer: MutationObserver;
      samples: V4TimelineWindowObservation[];
    }
    const target = window as typeof window & {
      __pixcodeV4TimelineWindowObservation?: BrowserObservationState;
    };
    target.__pixcodeV4TimelineWindowObservation?.observer.disconnect();

    const samples: V4TimelineWindowObservation[] = [];
    const capture = () => {
      const timeline = document.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
      if (!timeline) return;
      const timelineTop = timeline.getBoundingClientRect().top;
      const visibleTurnOffsets: Record<string, number> = {};
      for (const unit of timeline.querySelectorAll<HTMLElement>('[data-v4-turn-unit="true"]')) {
        const turnId = unit.dataset.turnId;
        if (!turnId) continue;
        const rect = unit.getBoundingClientRect();
        const offsetTop = rect.top - timelineTop;
        if (rect.bottom - timelineTop <= 0 || offsetTop >= timeline.clientHeight) continue;
        visibleTurnOffsets[turnId] = offsetTop;
      }
      const firstVisibleEntry =
        Object.entries(visibleTurnOffsets).sort((left, right) => left[1] - right[1])[0] ?? null;
      const sample: V4TimelineWindowObservation = {
        firstVisibleOffsetTop: firstVisibleEntry?.[1] ?? null,
        firstVisibleTurnId: firstVisibleEntry?.[0] ?? null,
        renderUnitCount: Number(timeline.dataset.renderUnitCount ?? 0),
        totalRowCount: Number(timeline.dataset.totalRowCount ?? 0),
        visibleTurnOffsets,
        windowRowCount: Number(timeline.dataset.windowRowCount ?? 0),
      };
      const previous = samples.at(-1);
      if (
        previous &&
        previous.windowRowCount === sample.windowRowCount &&
        previous.totalRowCount === sample.totalRowCount &&
        previous.firstVisibleTurnId === sample.firstVisibleTurnId &&
        Math.abs((previous.firstVisibleOffsetTop ?? 0) - (sample.firstVisibleOffsetTop ?? 0)) < 0.5
      ) {
        return;
      }
      samples.push(sample);
    };
    const observer = new MutationObserver(() => {
      capture();
      const state = target.__pixcodeV4TimelineWindowObservation;
      if (!state) return;
      if (state.frame !== null) cancelAnimationFrame(state.frame);
      state.frame = requestAnimationFrame(capture);
    });
    observer.observe(document.documentElement, {
      attributeFilter: ["data-render-unit-count", "data-total-row-count", "data-window-row-count"],
      attributes: true,
      childList: true,
      subtree: true,
    });
    target.__pixcodeV4TimelineWindowObservation = {
      capture,
      frame: null,
      observer,
      samples,
    };
    capture();
  }, TID_V4_TIMELINE);
}

async function stopV4TimelineWindowObservation(): Promise<V4TimelineWindowObservation[]> {
  return await browser.execute(async () => {
    const target = window as typeof window & {
      __pixcodeV4TimelineWindowObservation?: {
        capture: () => void;
        frame: number | null;
        observer: MutationObserver;
        samples: V4TimelineWindowObservation[];
      };
    };
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
    const state = target.__pixcodeV4TimelineWindowObservation;
    if (!state) return [];
    state.capture();
    state.observer.disconnect();
    if (state.frame !== null) cancelAnimationFrame(state.frame);
    delete target.__pixcodeV4TimelineWindowObservation;
    return state.samples;
  });
}

function getObservedPrependAnchorState(fullRawRows: number): Promise<{
  samples: V4TimelineWindowObservation[];
  stable: boolean;
}> {
  return browser.execute(
    (expectedFullRawRows, snapshotTailRawRows, historyTurns, maxDeltaPx) => {
      const target = window as typeof window & {
        __pixcodeV4TimelineWindowObservation?: {
          capture: () => void;
          samples: V4TimelineWindowObservation[];
        };
      };
      const state = target.__pixcodeV4TimelineWindowObservation;
      if (!state) return { samples: [], stable: false };
      state.capture();
      const truncatedIndex = state.samples.findIndex(
        (sample) =>
          sample.windowRowCount === snapshotTailRawRows &&
          sample.totalRowCount === expectedFullRawRows &&
          sample.renderUnitCount > 0 &&
          sample.renderUnitCount < historyTurns,
      );
      const prefetchedIndex = state.samples.findIndex(
        (sample, index) => index > truncatedIndex && sample.windowRowCount > snapshotTailRawRows,
      );
      if (truncatedIndex < 0 || prefetchedIndex <= truncatedIndex) {
        return { samples: state.samples.slice(-12), stable: false };
      }
      // In the same React commit, the virtual row DOM may be replaced first and then data-window-row-count refreshed;
      // So the last "60 lines" sample doesn't necessarily still belong to the old window. Press stable turnId during truncation phase
      // Pair with all samples in the padding phase to avoid using attribute/DOM transition frames as anchors.
      const stable = state.samples
        .slice(truncatedIndex, prefetchedIndex)
        .some((anchorBefore) =>
          state.samples
            .slice(prefetchedIndex)
            .some((prefetched) =>
              Object.entries(anchorBefore.visibleTurnOffsets).some(
                ([turnId, beforeOffset]) =>
                  prefetched.visibleTurnOffsets[turnId] !== undefined &&
                  Math.abs(prefetched.visibleTurnOffsets[turnId] - beforeOffset) < maxDeltaPx,
              ),
            ),
        );
      return { samples: state.samples.slice(-12), stable };
    },
    fullRawRows,
    SNAPSHOT_TAIL_RAW_ROWS,
    HISTORY_TURNS,
    PREPEND_ANCHOR_MAX_DELTA_PX,
  );
}

describe("v4 HLP02 Access Control: Long History Insensitive Paging (R-06)", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Truncating the tail window → automatically prefetching supplementary pages → the top is reachable and prepend does not jump", async function () {
    this.timeout(180000);
    await prepareV4ConversationE2E();

    // many completed turn yes live/cold stable persistence semantics; no longer rely solely on turn text-block segmentation.
    for (let index = 1; index <= HISTORY_TURNS; index += 1) {
      const marker = String(index).padStart(3, "0");
      await sendV4Prompt(`E2E_V4_OLDER_HISTORY_${marker} history turn`);
      await browser.waitUntil(
        async () => (await getV4TimelineScrollState()).renderUnitCount >= index,
        { timeout: 30000, timeoutMsg: `History turn ${index} did not finish projecting` },
      );
      // Reason for repair: When the number of rows reaches the threshold, it only proves that the projection has been appended, but not that of the previous round.
      // command/composer closing is complete; the next write round will be overwritten by a late clear commit.
      await waitForV4ConversationState(
        (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
        `History turn ${index} did not return to idle`,
        30_000,
      );
      await waitForV4ComposerText(
        "",
        `Composer was not cleared after history turn ${index}`,
        30_000,
      );
    }

    const sessionId = (await getV4PaneSnapshot()).sessionId as string;
    expect(sessionId).not.toBe("draft");

    // During live subscription, rows are appended in a streaming manner, client window = full volume; no truncation, no "earlier loading".
    const live = await getV4TimelineScrollState();
    // Reason for fix: The paging contract is bounded by logical turns and 60-row windows; the provider can
    // The same logical turn is projected into a different number of raw rows, and 3 rows/turn can no longer be hard-coded.
    const fullRawRows = live.totalRowCount;
    expect(fullRawRows).toBeGreaterThan(SNAPSHOT_TAIL_RAW_ROWS);
    expect(live.windowRowCount).toBe(live.totalRowCount);
    expect(live.renderUnitCount).toBe(HISTORY_TURNS);
    expect(await hasV4LoadOlderButton()).toBe(false);

    // ── Switch away + keep-warm expires → Switch back to get a new subscribe (snapshot tail window truncated) ──
    await startNewV4Draft();
    await browser.pause(KEEP_WARM_EXPIRY_MS);
    await startV4TimelineWindowObservation();
    await selectV4TaskById(sessionId);
    await waitForV4Pane(
      (s) => s.sessionId === sessionId && s.rowCount > 0,
      "Pane did not bind or receive a snapshot after switching back to the original session",
      30000,
    );

    // ① Cold snapshots must go through the 60/full truncation state. If the restored layout has entered the top prefetch area, the supplementary page may be in
    // WDIO is completed before the next sampling; the renderer observer will still retain the intermediate state.
    const stateAfterSubscribe = await getV4TimelineScrollState();
    expect(await hasV4LoadOlderButton()).toBe(false);

    if (stateAfterSubscribe.windowRowCount === SNAPSHOT_TAIL_RAW_ROWS) {
      // ── ② LoadOlder is automatically triggered when the user scrolls to earlier history ──
      // scrollV4TimelineToTop has internally waited for the virtualization window to be aligned (the scroll event will not be dispatched until the next frame.
      // The DOM before alignment is still the old bottom window, and sampling will get expired rows).
      await scrollV4TimelineToTop();

      await browser.waitUntil(
        async () => (await getV4TimelineScrollState()).windowRowCount > SNAPSHOT_TAIL_RAW_ROWS,
        {
          timeout: 30000,
          timeoutMsg:
            "loadOlder did not merge earlier rows into the window after scrolling to the top",
        },
      );
    } else {
      await browser.waitUntil(
        async () => (await getV4TimelineScrollState()).windowRowCount === fullRawRows,
        {
          timeout: 30000,
          timeoutMsg:
            "Automatic prefetch during restore did not merge earlier rows into the window",
        },
      );
    }

    // ③ prepend anchor does not jump: anchorBefore cannot be read after the scroll helper returns; supplementary pages are possible
    // Committed during the WDIO round trip, what is read at this time is the turn of the new prepend, which should be left in the viewport
    // above. Based on the stable turnId left by renderer observer in the truncation stage, the condition waits for DOM
    // Anchor points converge; transition frames whose attributes are the same as the virtual DOM commit are excluded by the pairing logic below.
    let observedAnchorState = await getObservedPrependAnchorState(fullRawRows);
    try {
      await browser.waitUntil(
        async () => {
          observedAnchorState = await getObservedPrependAnchorState(fullRawRows);
          return observedAnchorState.stable;
        },
        {
          timeout: 15_000,
          interval: 50,
          timeoutMsg:
            "The virtual list did not restore the pre-pagination viewport anchor after prepend",
        },
      );
    } catch (error) {
      throw new Error(`prepend anchor sampling: ${JSON.stringify(observedAnchorState.samples)}`, {
        cause: error,
      });
    }

    const observations = await stopV4TimelineWindowObservation();
    const truncatedIndex = observations.findIndex(
      (sample) =>
        sample.windowRowCount === SNAPSHOT_TAIL_RAW_ROWS &&
        sample.totalRowCount === fullRawRows &&
        sample.renderUnitCount > 0 &&
        sample.renderUnitCount < HISTORY_TURNS,
    );
    expect(truncatedIndex).toBeGreaterThanOrEqual(0);

    const prefetchedIndex = observations.findIndex(
      (sample, index) => index > truncatedIndex && sample.windowRowCount > SNAPSHOT_TAIL_RAW_ROWS,
    );
    expect(prefetchedIndex).toBeGreaterThan(truncatedIndex);

    // The entire history has been merged into: window = full order, and there is always no manual page fill button.
    const complete = await getV4TimelineScrollState();
    expect(complete.windowRowCount).toBe(complete.totalRowCount);
    expect(complete.renderUnitCount).toBe(HISTORY_TURNS);
    expect(await hasV4LoadOlderButton()).toBe(false);

    // Top reachable: The earliest turn after scrolling to the top enters the DOM (byte by byte is the same as the full replay prefix,
    // Server-side equivalence is endorsed by the bootstrap rows/range gold test, where user reachability is verified).
    await scrollV4TimelineToTop();
    await waitForV4TimelineContaining("E2E_V4_OLDER_HISTORY_001", 15000);
  });
});
