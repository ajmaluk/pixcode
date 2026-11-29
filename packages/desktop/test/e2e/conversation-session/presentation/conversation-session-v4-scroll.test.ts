// M5④ Access control: long session virtual scrolling (timeline dynamic height measurement + bottom anchoring + return to bottom).
// Evidence layer L3: 14 completed turns to construct stable multi-turn history and verify
// ① Bottom anchor follow - after the flow is completed, the last line can be seen without manual scrolling;
// ② The top history is reachable - the earliest row after scrollTop=0 is visible in the DOM (the virtual window is backfilled correctly);
// ③ Scroll up is not pulled back by the flow - during turn2 slow flow, the user stays at the top, and scrollTop is not pulled back to the bottom incrementally;
// ④ Return to the bottom button - appears after canceling the following, click to resume following and stick to the bottom.
// ⑤ Fast scrolling edge - both dark and light themes are cropped by the fixed viewport, leaving no message below the input box.
// The original L1 anchored state machine single test has been retired; this spec only proves the above product scenarios and does not represent complete state space coverage.
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { skipOccupationOnboardingIfPresent } from "#e2e/helpers/occupation-onboarding";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  clickV4TimelineBackToBottom,
  getV4TimelineScrollState,
  prepareV4ConversationE2E,
  scrollV4TimelineToTop,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const artifactDir = resolve(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/scroll-edges");

describe("v4 M5④ Access Control: Long Session Virtual Rolling", () => {
  const HISTORY_TURNS = 14;
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("50+ row history: bottom anchored follow → top reachable → streaming without pulling back → return to bottom", async () => {
    await skipOccupationOnboardingIfPresent();
    await prepareV4ConversationE2E();

    for (let index = 1; index <= HISTORY_TURNS; index += 1) {
      const marker = String(index).padStart(3, "0");
      await sendV4Prompt(`E2E_V4_SCROLL_HISTORY_${marker} long conversation history`);
      await browser.waitUntil(
        async () => {
          const state = await getV4TimelineScrollState();
          // The render unit will be created when the user row arrives; if you only wait for the number of units, the last
          // The assistant/timeline row will enter the assertion before it is materialized, and will read 41/42 under the default CI serial load.
          return state.renderUnitCount >= index && state.windowRowCount >= index * 3;
        },
        { timeout: 30000, timeoutMsg: `Scroll history turn ${index} did not finish` },
      );
    }

    const anchored = await getV4TimelineScrollState();
    const sessionA = await waitForV4Pane(
      (snapshot) => snapshot.sessionId !== null,
      "Long conversation was not bound to a session id",
    );
    if (!sessionA.sessionId) throw new Error("Long conversation session id is missing");
    // Reason for repair: This case verifies logical turn virtualization; provider can turn a single logical
    // turn projects to more raw rows, and binding exactly 3 rows/turn will falsely report a valid projection as a scroll failure.
    expect(anchored.windowRowCount).toBeGreaterThanOrEqual(HISTORY_TURNS * 3);
    expect(anchored.renderUnitCount).toBe(HISTORY_TURNS);
    expect(anchored.following).toBe("true");
    // Virtualization takes effect: the number of rows mounted in the DOM is less than the number of rows in the projection window (long sessions do not fully render).
    expect(anchored.mountedRenderUnitCount).toBeLessThan(anchored.renderUnitCount);
    // Content is always far above the viewport (scrollable history does exist).
    expect(anchored.scrollHeight).toBeGreaterThan(anchored.clientHeight * 2);

    // SRM11: Use the native wheel to verify the clipping boundary during fast scrolling, and cannot only sample after the scroll callback closes.
    for (const theme of ["pixcode-light", "pixcode-dark"]) {
      await browser.execute((value) => {
        const actions = (window as Window & { __testActions?: { setTheme(theme: string): void } })
          .__testActions;
        if (!actions) throw new Error("theme actions missing");
        actions.setTheme(value);
      }, theme);
      await startScrollEdgeTrace();
      for (const deltaY of [-240, -320, -420, 260, -380, 300]) {
        await browser
          .action("wheel")
          .scroll({ origin: await $('[data-v4-timeline-scroll="true"]'), deltaY, duration: 0 })
          .perform();
      }
      await browser.waitUntil(async () => (await getV4TimelineScrollState()).hasBackToBottom, {
        timeout: 10000,
        timeoutMsg: "A real wheel event did not scroll away from the bottom",
      });
      await mkdir(artifactDir, { recursive: true });
      await browser.saveScreenshot(join(artifactDir, `scroll-edges-${theme}.png`));
      await clickV4TimelineBackToBottom();
      const frames = await browser.execute(() =>
        (window as ScrollEdgeTraceWindow).__finishScrollEdgeTrace!(),
      );
      await writeFile(
        join(artifactDir, `scroll-edges-${theme}.json`),
        JSON.stringify(frames, null, 2),
      );
      expect(frames.length).toBeGreaterThan(2);
      expect(new Set(frames.map((frame) => Math.round(frame.scrollTop))).size).toBeGreaterThan(1);
      for (const frame of frames) {
        expect(frame.mask).toBe("none");
        expect(Math.abs(frame.bottomGap - 16)).toBeLessThanOrEqual(1);
        expect(Math.abs(frame.dockBottomOffset)).toBeLessThanOrEqual(1);
        expect(frame.messageInGap).toBe(false);
      }
    }

    // ── The top history is reachable: the earliest row after scrolling to the top enters the DOM ──
    await scrollV4TimelineToTop();
    await waitForV4TimelineContaining("E2E_V4_SCROLL_HISTORY_001", 15000);
    await browser.waitUntil(
      async () => {
        const state = await getV4TimelineScrollState();
        return state.following === "false" && state.hasBackToBottom;
      },
      {
        timeout: 10000,
        timeoutMsg: "Scrolling up did not release follow mode or show the back-to-bottom button",
      },
    );

    const savedHistoricalPosition = await getV4TimelineScrollState();
    await startNewV4Draft();
    await selectV4TaskById(sessionA.sessionId);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === sessionA.sessionId,
      "Session was not restored after switching back to the long conversation",
    );
    await browser.waitUntil(
      async () => {
        const restored = await getV4TimelineScrollState();
        return (
          restored.following === "false" &&
          restored.hasBackToBottom &&
          Math.abs(restored.scrollTop - savedHistoricalPosition.scrollTop) <= 4
        );
      },
      {
        timeout: 15000,
        timeoutMsg:
          "Reading position away from the bottom was not restored after switching back to the long conversation",
      },
    );

    // ── turn2: Stop at the top during slow flow, and the streaming increment cannot be pulled back ──
    await clickV4TimelineBackToBottom();
    await sendV4Prompt("E2E_V4_SCROLL_TURN2 keep streaming");
    await waitForV4TimelineContaining("V4_SCROLL_TURN2_STREAMING", 45000);
    await waitForV4Pane((s) => s.canStop, "Stop button did not appear during turn2 streaming");

    await scrollV4TimelineToTop();
    await waitForV4TimelineContaining("E2E_V4_SCROLL_HISTORY_001", 15000);
    // Multiple samples within the window while streaming is still in progress: scrollTop must stop near the top (not be incrementally pulled back).
    for (let sample = 0; sample < 4; sample += 1) {
      await browser.pause(700);
      const during = await getV4TimelineScrollState();
      expect(during.scrollTop).toBeLessThan(200);
      expect(during.following).toBe("false");
    }
    // turn2 is still streaming when the sampling window ends (proof that the above sampling occurred during streaming).
    const midStream = await waitForV4Pane(
      () => true,
      "Failed to read pane state during streaming",
      5000,
    );
    expect(midStream.canStop).toBe(true);

    // ── Return to the bottom: resume following, and the finished text will be automatically visible ──
    await clickV4TimelineBackToBottom();
    const beforeBackgroundOutput = await waitForV4Pane(
      (snapshot) => snapshot.timelineText.includes("turn2 streaming fragment"),
      "No comparable turn2 streaming fragment before switching away",
    );
    const beforeBackgroundFragmentCount =
      beforeBackgroundOutput.timelineText.match(/turn2 streaming fragment/g)?.length ?? 0;
    await startNewV4Draft();
    await browser.pause(1200);
    await selectV4TaskById(sessionA.sessionId);
    const afterBackgroundOutput = await waitForV4Pane((snapshot) => {
      const fragmentCount = snapshot.timelineText.match(/turn2 streaming fragment/g)?.length ?? 0;
      // Reason for repair: E2E’s session projection keep-warm is only 1 second; after 1.2 seconds of switching
      // When switching back, the data-session-id will take effect before the new lease/snapshot. Just wait for the session id to be
      // Returns 0 for transition frames where timeline rows are still empty, falsely indicating that background streaming is lost. Waiting for the target here at the same time
      // The timeline is restored and the fragments do grow, maintaining the background output of SRM03 + sucking back the original semantics.
      return (
        snapshot.sessionId === sessionA.sessionId && fragmentCount > beforeBackgroundFragmentCount
      );
    }, "Projection did not recover new fragments after switching back during background streaming");
    const afterBackgroundFragmentCount =
      afterBackgroundOutput.timelineText.match(/turn2 streaming fragment/g)?.length ?? 0;
    expect(afterBackgroundFragmentCount).toBeGreaterThan(beforeBackgroundFragmentCount);
    await browser.waitUntil(
      async () => {
        const restored = await getV4TimelineScrollState();
        const distanceToBottom = Math.max(
          0,
          restored.scrollHeight - restored.clientHeight - restored.scrollTop,
        );
        return restored.following === "true" && distanceToBottom <= 48;
      },
      {
        timeout: 15000,
        timeoutMsg: "Bottom-pinned session did not land at the latest bottom after switching back",
      },
    );
    await waitForV4TimelineContaining("V4_SCROLL_TURN2_DONE", 60000);
    await waitForV4Pane((s) => !s.canStop, "turn2 did not return to idle", 45000);
    const final = await getV4TimelineScrollState();
    expect(final.following).toBe("true");
    expect(final.hasBackToBottom).toBe(false);
  });
});

interface ScrollEdgeFrame {
  scrollTop: number;
  mask: string;
  bottomGap: number;
  dockBottomOffset: number;
  messageInGap: boolean;
}

type ScrollEdgeTraceWindow = Window & { __finishScrollEdgeTrace?: () => ScrollEdgeFrame[] };

async function startScrollEdgeTrace() {
  await browser.execute(() => {
    const scroll = document.querySelector<HTMLElement>('[data-v4-timeline-scroll="true"]');
    const message = scroll?.querySelector<HTMLElement>('[data-v4-timeline-message-layer="true"]');
    const dock = scroll?.querySelector<HTMLElement>('[data-v4-composer-dock="true"]');
    if (!scroll || !message || !dock) throw new Error("timeline edge elements missing");
    const frames: ScrollEdgeFrame[] = [];
    let frameId = 0;
    const capture = () => {
      const rect = scroll.getBoundingClientRect();
      const root = scroll.parentElement!.getBoundingClientRect();
      frames.push({
        scrollTop: scroll.scrollTop,
        mask: getComputedStyle(message).maskImage,
        bottomGap: root.bottom - rect.bottom,
        dockBottomOffset: rect.bottom - dock.getBoundingClientRect().bottom,
        messageInGap: document
          .elementsFromPoint(rect.x + rect.width / 2, root.bottom - 8)
          .some((element) => message.contains(element)),
      });
      frameId = requestAnimationFrame(capture);
    };
    capture();
    (window as ScrollEdgeTraceWindow).__finishScrollEdgeTrace = () => {
      cancelAnimationFrame(frameId);
      delete (window as ScrollEdgeTraceWindow).__finishScrollEdgeTrace;
      return frames;
    };
  });
}
