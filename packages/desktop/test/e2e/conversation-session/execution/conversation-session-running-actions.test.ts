import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  buildReadonlyToolPrompt,
  ensureReadonlyToolFixtureFile,
} from "#e2e/helpers/conversation-session-readonly-tool";
import {
  clickFirstV4Fork,
  clickV4Stop,
  getV4PaneSnapshot,
  getV4QueueItems,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4Fork,
  waitForV4Pane,
  waitForV4QueueCount,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("PV4-08 running stable assistant fork E2E", () => {
  afterEach(async () => {
    await stopRunningTurnIfNeeded();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Running fork earlier stable assistant: parent continues and child does not copy active work/queue", async function () {
    this.timeout(150000);
    await prepareV4ConversationE2E();
    // Reason: Old aggregate helper implicitly created read-only files; V4 use case explicitly preserves tool execution prepend.
    await ensureReadonlyToolFixtureFile();

    const runId = Date.now();
    const completedMarker = `E2E_RUNNING_ACTIONS_COMPLETED_${runId}`;
    await sendV4Prompt(buildReadonlyToolPrompt(completedMarker));
    await waitForV4TimelineContaining(completedMarker, 60000);
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "running stable fork precondition turn did not complete",
      90000,
    );
    await waitForV4Fork();

    const parent = await getV4PaneSnapshot();
    const parentSessionId = parent.sessionId;
    expect(parentSessionId).toBeTruthy();
    expect(parentSessionId).not.toBe("draft");

    const activeMarker = `E2E_RUNNING_ACTIONS_ACTIVE_${runId}`;
    await sendV4Prompt(
      `E2E_SLOW_STREAM ${activeMarker}: Reply with exactly "upstream-e2e-ok" and no other text.`,
    );
    await waitForV4Pane(
      (snapshot) => snapshot.canStop,
      "Second turn did not enter controlled streaming",
      30000,
    );

    const queuedMarker = `E2E_RUNNING_ACTIONS_QUEUED_${runId}`;
    await sendV4Prompt(`${queuedMarker}: keep this input queued.`);
    await waitForV4QueueCount(1, 30000);

    // Product semantics have been changed to: running does not globally ban fork; earlier completedSuccess is final
    // row.actions.canFork of assistant is still true, and currently there is no entry for streaming partial.
    await waitForV4Fork();
    expect(await clickFirstV4Fork()).toBe(true);
    const child = await waitForV4Pane(
      (snapshot) =>
        snapshot.sessionId !== null &&
        snapshot.sessionId !== "draft" &&
        snapshot.sessionId !== parentSessionId &&
        snapshot.timelineText.includes(completedMarker),
      "running stable fork child did not finish stable history hydration",
      30000,
    );
    expect(child.timelineText).toContain(completedMarker);
    expect(child.timelineText).not.toContain(activeMarker);
    expect(child.timelineText).not.toContain(queuedMarker);
    expect(await getV4QueueItems()).toHaveLength(0);

    // When switching back to the parent session, active turn and queue are still there, which proves that the fork does not stop, transfer or consume the parent state.
    await selectV4TaskById(parentSessionId!);
    await waitForV4Pane(
      (snapshot) => snapshot.canStop,
      "Parent session did not keep running after forking the child",
      15000,
    );
    await waitForV4QueueCount(1, 15000);
    expect((await getV4QueueItems())[0]?.text).toContain(queuedMarker);

    await clickV4Stop();
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "running stable fork cleanup stop did not complete",
      30000,
    );
  });
});

async function stopRunningTurnIfNeeded() {
  const snapshot = await getV4PaneSnapshot();
  if (!snapshot.canStop) return;
  await clickV4Stop();
  await waitForV4Pane(
    (nextSnapshot) => !nextSnapshot.canStop,
    "Did not exit streaming after the running stable fork cleanup stop",
    30000,
  );
}
