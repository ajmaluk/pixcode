// M4 access control: cancelBackgroundWork (v4 background work panel canceled).
// Evidence layer L3: The first round of models returns run_in_background's Bash tool_use → approve permissions → background bash startup
// → BackgroundTaskStarted event → reducer populates backgroundWorks → background work panel displays running →
// Click Cancel → cancelBackgroundWork command → v4-bridge cancelBackgroundTask → The process is killed →
// BackgroundTaskCompleted(cancelled) → Panel status canceled. Prove the full link of background work.
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  approveV4Permission,
  clickV4BackgroundWorkCancel,
  describeV4BackgroundFailureState,
  getV4ComposerBackgroundWorkCounts,
  getLatestV4CommandAck,
  getV4BackgroundWorks,
  openV4ComposerRunningBackgroundWorks,
  prepareV4ConversationE2E,
  sendV4Prompt,
  setV4ElectronWindowSize,
  waitForV4PermissionDialog,
} from "#e2e/helpers/v4-conversation";

describe("v4 M4 access control: cancelBackgroundWork", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Background bash starts → panel displays running → canceled → canceled", async function () {
    this.timeout(120000);
    await prepareV4ConversationE2E();
    // Share the content height that can be accommodated with narrow screens, and only change the width breakpoint to be measured to avoid truncation of the host screen.
    await setV4ElectronWindowSize(1280, 800);

    // Bash tool_use that triggers run_in_background in the first round. If a permission pop-up window appears, approve it (best-effort).
    await sendV4Prompt("E2E_V4_BGWORK start a background task");
    try {
      await waitForV4PermissionDialog(15000);
      await approveV4Permission();
    } catch {
      // No permission pop-up window appears (bash may be allowed by default) - just wait for the background work panel.
    }

    // The Composer entry first exposes the typed running count of the current session.
    try {
      await browser.waitUntil(
        async () => {
          const counts = await getV4ComposerBackgroundWorkCounts();
          return (
            counts?.bashCount === 1 &&
            counts.subagentCount === 0 &&
            counts.totalCount === 1 &&
            counts.typedVisible &&
            !counts.compactVisible
          );
        },
        { timeout: 60000, timeoutMsg: "Composer did not show the running Bash typed count" },
      );
    } catch (error) {
      throw new Error(
        `Composer did not show the running Bash typed count: ${await describeV4BackgroundFailureState()}`,
        { cause: error },
      );
    }

    // The narrow screen shrinks according to the actual text width, and the copy of a single Activity is no longer fixedly hidden.
    await setV4ElectronWindowSize(480, 800);
    await browser.waitUntil(
      async () => {
        const counts = await getV4ComposerBackgroundWorkCounts();
        return counts?.totalCount === 1 && counts.bashCount === 1;
      },
      { timeout: 15000, timeoutMsg: "narrow Composer lost the Activity total" },
    );
    await openV4ComposerRunningBackgroundWorks(60000);
    const narrowLayout = await browser.execute(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      timelineClass:
        document.querySelector<HTMLElement>('[data-v4-timeline-content-column="true"]')
          ?.className ?? "",
    }));
    expect(narrowLayout.scrollWidth).toBeLessThanOrEqual(narrowLayout.clientWidth + 1);
    expect(narrowLayout.timelineClass).not.toContain("-translate-x-[10.75rem]");

    let workId = "";
    await browser.waitUntil(
      async () => {
        const works = await getV4BackgroundWorks();
        const running = works.find((w) => w.status === "running");
        if (running) {
          workId = running.workId;
          return true;
        }
        return false;
      },
      { timeout: 60000, timeoutMsg: "background work panel did not show a running item" },
    );
    expect(workId).toBeTruthy();

    // Cancel the background job → command accepted/noop, running item disappears from the active panel.
    const clicked = await clickV4BackgroundWorkCancel(workId);
    expect(clicked).toBe(true);
    await browser.waitUntil(
      async () => {
        const works = await getV4BackgroundWorks();
        return !works.some((work) => work.workId === workId);
      },
      {
        timeout: 60000,
        timeoutMsg: "the running background item did not disappear after cancellation",
      },
    );
    const ack = await getLatestV4CommandAck("cancelBackgroundWork");
    expect(["accepted", "noop"]).toContain(ack?.status);
    await browser.waitUntil(async () => (await getV4ComposerBackgroundWorkCounts()) === null, {
      timeout: 30000,
      timeoutMsg: "the Composer entry still exists after the last running task settled",
    });
  });
});
