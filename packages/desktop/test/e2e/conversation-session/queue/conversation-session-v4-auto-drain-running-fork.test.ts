// PV4-03/PV4-08 pending: When Q0 is running, first put Q1/Q2 into the CLI FIFO; Q1 auto-drain
// Forming stable A1, Q2 then forks A1 exactly while still running.
import { TID_V4_FORK, TID_V4_ROW } from "@pixcode/shared/test-ids";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { waitForUpstreamNetworkRequestStarted } from "#e2e/helpers/upstream-capture";
import {
  clickFirstV4Fork,
  clickV4Stop,
  getV4PaneSnapshot,
  getV4QueueItems,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4QueueCount,
} from "#e2e/helpers/v4-conversation";

const Q0_MARKER = "E2E_V4_AUTODRAIN_FORK_Q0";
const A0_MARKER = "E2E_V4_AUTODRAIN_FORK_A0";
const Q1_MARKER = "E2E_V4_AUTODRAIN_FORK_Q1";
const A1_MARKER = "E2E_V4_AUTODRAIN_FORK_A1";
const Q2_MARKER = "E2E_V4_AUTODRAIN_FORK_Q2";
const A2_PARTIAL_MARKER = "E2E_V4_AUTODRAIN_FORK_A2_PARTIAL";

describe("PV4-08 auto-drain stable assistant running fork", () => {
  let runningParentSessionId: string | null = null;

  afterEach(async () => {
    if (runningParentSessionId) {
      await selectV4TaskById(runningParentSessionId).catch(() => undefined);
    }
    await stopCurrentTurnIfNeeded();
    runningParentSessionId = null;
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After Q1 auto-drains into A1, Q2 forks A1 when running, the parent continues and the child prefix is ​​fixed.", async function () {
    this.timeout(180000);
    await prepareV4ConversationE2E();

    const runId = Date.now();
    const q0 = `${Q0_MARKER}_${runId}: hold the first turn while Q1 and Q2 queue.`;
    const q1 = `${Q1_MARKER}_${runId}: auto-drain this input and reply with ${A1_MARKER}.`;
    const q2 = `${Q2_MARKER}_${runId}: keep streaming while A1 is forked.`;

    await sendV4Prompt(q0);
    const parent = await waitForV4Pane(
      (snapshot) =>
        snapshot.canStop &&
        snapshot.sessionId !== null &&
        snapshot.sessionId !== "draft" &&
        snapshot.timelineText.includes(A0_MARKER),
      "Q0 did not enter the controlled running window",
      30000,
    );
    runningParentSessionId = parent.sessionId;

    await sendV4Prompt(q1);
    await waitForV4QueueCount(1, 30000);
    await sendV4Prompt(q2);
    await waitForV4QueueCount(2, 30000);
    expect((await getV4QueueItems()).map((item) => item.text).join("\n")).toContain(Q1_MARKER);
    expect((await getV4QueueItems()).map((item) => item.text).join("\n")).toContain(Q2_MARKER);
    // Q0 is released only after the queue has received two inputs; does not rely on a fixed 30 second window.
    await releaseControlledReplay("v4-auto-drain-fork-q0-controlled");

    // After Q0 is completed, Q1 and Q2 must be automatically drained according to the CLI admission FIFO. Assert that A1 is stable,
    // Q2 has been promoted from queue to active turn to prove that the fork target is not an ordinary direct-send history.
    await waitForUpstreamNetworkRequestStarted(Q2_MARKER);
    const q2Running = await waitForV4Pane(
      (snapshot) =>
        snapshot.canStop &&
        snapshot.timelineText.includes(Q1_MARKER) &&
        snapshot.timelineText.includes(A1_MARKER) &&
        snapshot.timelineText.includes(Q2_MARKER) &&
        // The request starts before the Renderer receives the first delta; it must wait for the actual partial reply to appear before forking.
        snapshot.timelineText.includes(A2_PARTIAL_MARKER),
      "Q1/A1 did not finish auto-drain, or Q2 did not continue into running",
      60000,
    );
    expect(await getV4QueueItems()).toHaveLength(0);
    expect(q2Running.timelineText).toContain(A2_PARTIAL_MARKER);

    await waitForForkActionOnRow(A1_MARKER);
    expect(await clickForkActionOnRow(A1_MARKER)).toBe(true);
    const child = await waitForV4Pane(
      (snapshot) =>
        snapshot.sessionId !== null &&
        snapshot.sessionId !== "draft" &&
        snapshot.sessionId !== runningParentSessionId &&
        snapshot.timelineText.includes(A1_MARKER),
      "Forking A1 while Q2 was running did not create a child",
      30000,
    );

    // The child is fixed at the stable logical boundary of A1: Q0/A0 and Q1/A1 all exist;
    // Q2 user/partial, parent active work and future state cannot cross the boundary.
    expect(child.timelineText).toContain(Q0_MARKER);
    expect(child.timelineText).toContain(A0_MARKER);
    expect(child.timelineText).toContain(Q1_MARKER);
    expect(child.timelineText).toContain(A1_MARKER);
    expect(child.timelineText).not.toContain(Q2_MARKER);
    expect(child.timelineText).not.toContain(A2_PARTIAL_MARKER);
    expect(await getV4QueueItems()).toHaveLength(0);

    if (!runningParentSessionId) throw new Error("Parent sessionId was not recorded before fork");
    await selectV4TaskById(runningParentSessionId);
    const parentStillRunning = await waitForV4Pane(
      (snapshot) =>
        snapshot.sessionId === runningParentSessionId &&
        snapshot.canStop &&
        snapshot.timelineText.includes(Q2_MARKER),
      "Parent Q2 did not keep running after forking A1",
      15000,
    );
    expect(parentStillRunning.timelineText).toContain(A2_PARTIAL_MARKER);

    // The UI will generate a new commandId every time it is clicked, and "retry with the same commandId" cannot be constructed. The idempotent boundary
    // The fixed commandId must be injected by the protocol/native probe; this pending case does not need to be overwritten by double-clicking.
    await clickV4Stop();
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "auto-drain running fork cleanup stop did not complete",
      30000,
    );
  });
});

async function waitForForkActionOnRow(marker: string) {
  await browser.waitUntil(async () => hasForkActionOnRow(marker), {
    timeout: 30000,
    timeoutMsg: `Stable assistant row has no authoritative canFork action: ${marker}`,
  });
}

async function hasForkActionOnRow(marker: string) {
  return browser.execute(
    (expectedMarker, rowPrefix, forkPrefix) => {
      const rows = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-testid^="${rowPrefix}-"]`),
      );
      return rows.some((candidate) => {
        if (!candidate.innerText.includes(expectedMarker)) return false;
        const rowId = candidate.dataset.rowId;
        return Boolean(rowId && document.querySelector(`[data-testid="${forkPrefix}-${rowId}"]`));
      });
    },
    marker,
    TID_V4_ROW,
    TID_V4_FORK,
  );
}

async function clickForkActionOnRow(marker: string) {
  const rowId = await browser.execute(
    (expectedMarker, rowPrefix, forkPrefix) => {
      const rows = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-testid^="${rowPrefix}-"]`),
      );
      const row = rows.find((candidate) => {
        if (!candidate.innerText.includes(expectedMarker)) return false;
        const rowId = candidate.dataset.rowId;
        return Boolean(rowId && document.querySelector(`[data-testid="${forkPrefix}-${rowId}"]`));
      });
      const rowId = row?.dataset.rowId;
      return rowId ?? null;
    },
    marker,
    TID_V4_ROW,
    TID_V4_FORK,
  );
  // Just clicking the trigger stops at the destination menu; reusing the native click and "Current Directory" selection still forks A1 exactly.
  return rowId ? clickFirstV4Fork(rowId) : false;
}

async function stopCurrentTurnIfNeeded() {
  const snapshot = await getV4PaneSnapshot().catch(() => null);
  if (!snapshot?.canStop) return;
  await clickV4Stop();
  await waitForV4Pane(
    (next) => !next.canStop,
    "auto-drain running fork cleanup did not exit streaming",
    30000,
  );
}
