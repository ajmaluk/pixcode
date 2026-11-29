/* eslint-disable max-lines -- 22 historical MR-GOAL numbers are retained in a centralized manner to facilitate reconciliation between catalog and official access control. */
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  countUpstreamRequestsContaining,
  expectNoUpstreamRequestForTextWithin,
  waitForUpstreamRequest,
  waitForUpstreamRequestContaining,
} from "#e2e/helpers/conversation-session-network";
import {
  clickFirstQueueSendNow,
  clickQueueEdit,
  clickQueueRemove,
  getQueueItems,
  waitForQueueContaining,
  waitForQueueCount,
  waitForQueueOrderContaining,
} from "#e2e/helpers/conversation-session-queue";
import { expandAssistantHistoriesWithContent } from "#e2e/helpers/conversation-session-tool";
import { getV4ComposerEditState, waitForV4ComposerEditClosed } from "#e2e/helpers/v4-composer-edit";
import {
  E2E_REPLY_TOKEN,
  assertVisibleV4UserMessagesNotContaining,
  clickV4Stop,
  editFirstV4UserQuery,
  dragV4QueueItemOnto,
  getV4Messages,
  getV4ConversationState,
  getV4ComposerText,
  getV4CompactMarkers,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  sendV4PausedQueueKeep,
  startNewV4Draft,
  type V4CompactMarkerSnapshot,
  waitForV4AssistantMessageContaining,
  waitForV4CompactMarker,
  waitForV4ComposerText,
  waitForV4ConversationState,
  waitForV4Edit,
  waitForV4Fork,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";

const COMPACT_REQUEST_SENTINEL = "CRITICAL: Respond with TEXT ONLY";
const CASE_TIMEOUT_MS = 180000;

describe("Conversation Area Goal Run Official E2E", () => {
  before(async () => {
    await prepareV4ConversationE2E();
  });

  afterEach(async () => {
    await stopCurrentWork();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("MR-GOAL-01 completed Set goal when there is no goal", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const marker = goalFastMarker(1);

    await sendGoal(marker);
    const snapshot = await waitForGoalObjective(marker);

    expect(snapshot.queueCount).toBe(0);
    expect(snapshot.targetStatus).toBe("active");
    await waitForV4UserMessageContaining(marker);
  });

  it("MR-GOAL-02 completed Update goal when there is already a goal", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const first = goalFastMarker(2, "OLD");
    const updated = goalSlowMarker(2, "NEW");

    await sendGoal(first);
    await waitForGoalComplete(first);
    await sendGoal(updated);
    const snapshot = await waitForGoalObjective(updated);

    expect(snapshot.targetObjective).not.toContain(first);
    expect(snapshot.queueCount).toBe(0);
  });

  it("MR-GOAL-03 When running without goal, send /goal to join the team", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const running = slowMarker(3);
    const goal = goalSlowMarker(3);

    await startSlowPrompt(running);
    await sendV4Prompt(goalPrompt(goal));
    const queue = await waitForQueueCount(1);

    expect(queue[0]?.kind).toBe("goal");
    expect(queue[0]?.content).toContain(goal);
    await expectNoUpstreamRequestForTextWithin(goal, 600);
  });

  it("MR-GOAL-04 When running an existing goal, send a new /goal to join the team", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const existing = goalFastMarker(4, "OLD");
    const running = slowMarker(4);
    const queued = goalSlowMarker(4, "NEW");

    await sendGoal(existing);
    await waitForGoalComplete(existing);
    await startSlowPrompt(running);
    await sendV4Prompt(goalPrompt(queued));
    const queue = await waitForQueueCount(1);

    expect(queue[0]?.kind).toBe("goal");
    expect(queue[0]?.content).toContain(queued);
    expect((await getV4ConversationState()).targetObjective).toContain(existing);
  });

  it("MR-GOAL-05 target paused after stop during goal running", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const goal = goalSlowMarker(5);

    await sendGoal(goal);
    await waitForGoalObjective(goal);
    await clickV4Stop();
    const snapshot = await waitForV4ConversationState(
      (candidate) =>
        candidate.state !== "streaming" && candidate.targetObjective?.includes(goal) === true,
      "MR-GOAL-05 goal work did not finish after Stop",
      30000,
    );

    expect(snapshot.targetStatus).toBe("paused");
  });

  it("MR-GOAL-06 Explicitly retain and start new /goal after interrupted held queue", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const running = slowMarker(6);
    const first = goalSlowMarker(6, "FIRST");
    const second = goalSlowMarker(6, "SECOND");

    await startSlowPrompt(running);
    await sendV4Prompt(goalPrompt(first));
    await waitForQueueCount(1);
    await clickV4Stop();
    await waitForHeldQueue(1);
    await sendV4PausedQueueKeep(goalPrompt(second));
    const snapshot = await waitForGoalObjective(second);
    const queue = await waitForQueueCount(1);

    expect(snapshot.targetObjective).toContain(second);
    expect(queue[0]?.kind).toBe("goal");
    expect(queue[0]?.content).toContain(first);
  });

  it("MR-GOAL-07 held goal queue can be edited, rearranged, and deleted", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const running = slowMarker(7);
    const first = goalSlowMarker(7, "FIRST");
    const second = goalSlowMarker(7, "SECOND");
    const third = goalSlowMarker(7, "THIRD");
    const edited = goalSlowMarker(7, "SECOND_EDITED");

    await startSlowPrompt(running);
    await sendV4Prompt(goalPrompt(first));
    await sendV4Prompt(goalPrompt(second));
    await sendV4Prompt(goalPrompt(third));
    await waitForQueueCount(3);
    const initial = await getQueueItems();
    const firstId = requireQueueId(initial[0]?.id, "first");
    const secondId = requireQueueId(initial[1]?.id, "second");
    const thirdId = requireQueueId(initial[2]?.id, "third");
    await dragV4QueueItemOnto(thirdId, firstId);
    await waitForQueueOrderContaining([third, first, second]);
    await clickV4Stop();
    await waitForHeldQueue(3);

    // The command ACK of the last enqueue can be projected to the queue before composer pending finally;
    // At this time the first edit click will be ignored by product guard. Wait for busy to stop and then try the real button action again.
    // And use composer to enter the editing state of the item as the success boundary (the queue item is frozen in place and will not be deleted).
    await browser.waitUntil(
      async () => {
        const state = await getV4ComposerEditState();
        if (state?.kind === "queueItem" && state.targetId === secondId) {
          return true;
        }
        await clickQueueEdit(secondId);
        return false;
      },
      {
        timeout: 30000,
        timeoutMsg: "MR-GOAL-07 goal queue item did not enter composer edit mode",
      },
    );
    await browser.waitUntil(async () => (await getV4ComposerText())?.includes(second) === true, {
      timeout: 30000,
      timeoutMsg: "MR-GOAL-07 edit mode did not load the original goal text",
    });
    // MR-GOAL-07 only covers held queue CRUD, not revision of active goal streaming
    // CAS does crossover. Items other than frozen items can still be deleted.
    await waitForHeldQueue(3);
    await waitForQueueOrderContaining([third, first, second]);
    await clickQueueRemove(firstId);
    const queueAfterDelete = await waitForQueueCount(2);

    expect(queueAfterDelete.map((item) => item.id)).toEqual([thirdId, secondId]);
    expect(queueAfterDelete.map((item) => item.kind)).toEqual(["goal", "goal"]);

    // In the editing state, the editQueueItem is sent and replaced in place without starting a new goal or pausing the queue for confirmation.
    await sendV4Prompt(goalPrompt(edited));
    await waitForV4ComposerEditClosed(
      "MR-GOAL-07 did not exit edit mode after submitting the goal edit",
      30000,
    );
    const queueAfterEditedGoal = await waitForQueueOrderContaining([third, edited]);

    expect(queueAfterEditedGoal.map((item) => item.id)).toEqual([thirdId, secondId]);
    expect(queueAfterEditedGoal.map((item) => item.kind)).toEqual(["goal", "goal"]);
    await expectNoUpstreamRequestForTextWithin(edited, 800);
  });

  it("Send /goal in MR-GOAL-08 manual compacting and only join the queue", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    await buildManualCompactHistory(8);
    const goal = goalSlowMarker(8);

    await sendV4Prompt("/compact");
    await waitForV4CompactMarker({ origin: "manual", status: "running" }, 30000);
    await sendV4Prompt(goalPrompt(goal));
    const queue = await waitForQueueCount(1);

    expect(queue[0]?.kind).toBe("goal");
    expect(queue[0]?.content).toContain(goal);
  });

  it("MR-GOAL-09 auto compact precedes queued goal", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const running = highUsageSlowMarker(9);
    const goal = goalFastMarker(9);
    const existingRows = await getAutoCompactRowIds();

    await startSlowPrompt(running);
    await sendV4Prompt(goalPrompt(goal));
    await waitForQueueContaining(goal);
    await waitForNewAutoCompactSuccess(existingRows);
    await waitForUpstreamRequestContaining(goal, 90000);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "MR-GOAL-09 queued goal was not consumed after auto compact",
      90000,
    );
  });

  it("MR-GOAL-10 When switching sessions, goal follows the current session", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const goal = goalSlowMarker(10, "A");
    await sendGoal(goal);
    const sessionA = await waitForGoalObjective(goal);
    await clickV4Stop();
    await waitForHeldQueue(0);

    await freshTask();
    const sessionB = await sendFastPrompt(fastMarker(10, "B"));
    requireTaskId(sessionA.taskId, "session A");
    requireTaskId(sessionB.taskId, "session B");

    await selectV4TaskById(sessionA.taskId as string);
    const restoredA = await waitForV4ConversationState(
      (snapshot) =>
        snapshot.taskId === sessionA.taskId && snapshot.targetObjective?.includes(goal) === true,
      "MR-GOAL-10 did not restore the paused goal of session A",
      30000,
    );
    expect(restoredA.targetStatus).toBe("paused");
    await selectV4TaskById(sessionB.taskId as string);
    const restoredB = await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === sessionB.taskId,
      "MR-GOAL-10 did not switch back to session B",
      30000,
    );
    expect(restoredB.targetObjective).toBeNull();
  });

  it("MR-GOAL-11 updated goal after queued goal send-now", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const oldGoal = goalFastMarker(11, "OLD");
    const running = slowMarker(11);
    const newGoal = goalSlowMarker(11, "NEW");

    await sendGoal(oldGoal);
    await waitForGoalComplete(oldGoal);
    await startSlowPrompt(running);
    await sendV4Prompt(goalPrompt(newGoal));
    await waitForQueueContaining(newGoal);
    await clickFirstQueueSendNow();
    // Reason for fix: Send Now will first project the new goal and then delete the queue item asynchronously. just wait
    // The objective will read that target has been updated but queueCount is still in a transient mixed state of 1.
    const snapshot = await waitForActiveGoalWithEmptyQueue(newGoal);

    expect(snapshot.queueCount).toBe(0);
    expect(snapshot.targetObjective).not.toContain(oldGoal);
  });

  it("MR-GOAL-12 The queue is retained after goal continuation stop and will not be consumed automatically.", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const goal = goalSlowMarker(12);
    const queued = fastMarker(12);

    await sendGoal(goal);
    await waitForGoalObjective(goal);
    await sendV4Prompt(simplePrompt(queued));
    await waitForQueueContaining(queued);
    const requestsBefore = await countUpstreamRequestsContaining(queued);
    await clickV4Stop();
    const snapshot = await waitForHeldQueue(1);

    expect(snapshot.targetStatus).toBe("paused");
    expect(await countUpstreamRequestsContaining(queued)).toBe(requestsBefore);
  });

  it("MR-GOAL-13 verifier is completion-blocking work", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const goal = goalVerifierSlowMarker(13);
    const queued = fastMarker(13);

    await sendGoal(goal);
    await waitForVerifierRequest(goal);
    await sendV4Prompt(simplePrompt(queued));
    const queue = await waitForQueueCount(1);

    expect(queue[0]?.kind).toBe("text");
    await expectNoUpstreamRequestForTextWithin(queued, 600);
    expect((await getV4ConversationState()).state).toBe("streaming");
  });

  it("In MR-GOAL-14 verifier, text/goal maintains FIFO, compact does not preempt", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const goal = goalVerifierSlowMarker(14, "ACTIVE");
    const textOne = fastMarker(14, "TEXT_ONE");
    const queuedGoal = goalFastMarker(14, "QUEUED");
    const textTwo = fastMarker(14, "TEXT_TWO");

    await sendGoal(goal);
    await waitForVerifierRequest(goal);
    await sendQueuedPromptAndWait(simplePrompt(textOne), textOne);
    await sendQueuedPromptAndWait(goalPrompt(queuedGoal), queuedGoal);
    const compactBefore = await countUpstreamRequestsContaining(COMPACT_REQUEST_SENTINEL);
    await sendQueuedPromptAndWait("/compact", "/compact");
    await sendQueuedPromptAndWait(simplePrompt(textTwo), textTwo);
    const queue = await waitForQueueOrderContaining([textOne, queuedGoal, "/compact", textTwo]);

    expect(queue.map((item) => item.kind)).toEqual(["text", "goal", "compact", "text"]);
    expect(await countUpstreamRequestsContaining(COMPACT_REQUEST_SENTINEL)).toBe(compactBefore);
    await assertVisibleV4UserMessagesNotContaining("/compact");
  });

  it("MR-GOAL-15 immediate consumption typed goal reserved goal intent", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const running = slowMarker(15);
    const goal = goalSlowMarker(15);

    await startSlowPrompt(running);
    await sendV4Prompt(goalPrompt(goal));
    await waitForQueueContaining(goal);
    await clickFirstQueueSendNow();
    const snapshot = await waitForActiveGoalWithEmptyQueue(goal);

    expect(snapshot.queueCount).toBe(0);
    expect(snapshot.targetStatus).toBe("active");
  });

  it("MR-GOAL-16 manual compact success after consumption queued goal", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    await buildManualCompactHistory(16);
    const goal = goalFastMarker(16);

    await sendV4Prompt("/compact");
    await waitForV4CompactMarker({ origin: "manual", status: "running" }, 30000);
    await sendV4Prompt(goalPrompt(goal));
    await waitForQueueContaining(goal);
    await waitForV4CompactMarker({ origin: "manual", status: "success" }, 90000);
    await waitForUpstreamRequestContaining(goal, 90000);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "MR-GOAL-16 queued goal was not consumed after compact success",
      90000,
    );
  });

  it("MR-GOAL-17 auto compact success after consumption queued goal", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const running = highUsageSlowMarker(17);
    const goal = goalFastMarker(17);
    const existingRows = await getAutoCompactRowIds();

    await startSlowPrompt(running);
    await sendV4Prompt(goalPrompt(goal));
    await waitForQueueContaining(goal);
    await waitForNewAutoCompactSuccess(existingRows);
    await waitForUpstreamRequestContaining(goal, 90000);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "MR-GOAL-17 queued goal was not consumed after auto compact success",
      90000,
    );
  });

  it("MR-GOAL-18 edit/fork/compact control restored after goal complete", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const seed = compactHistoryMarker(18, "SEED");
    const goal = goalFastMarker(18);

    await sendFastPrompt(seed);
    await sendGoal(goal);
    await waitForGoalComplete(goal);
    await expandAssistantHistoriesWithContent();
    // The /goal line of controlOnly does not support direct editing; what will be restored after completion is the existing ordinary query
    // edit and assistant fork controls. V4 rows are identified by rowId instead of legacy messageId,
    // The V4 action contract must be read to prevent the old message helper from falsely reporting existing buttons as null.
    await waitForV4Edit();
    await waitForV4Fork();

    await sendV4Prompt("/compact");
    await waitForV4CompactMarker({ origin: "manual", status: "success" }, 90000);
  });

  it("MR-GOAL-19 edit latest normal query keep existing goal scope", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const goal = goalFastMarker(19);
    const beforeEdit = fastMarker(19, "BEFORE_EDIT");
    const afterEdit = fastMarker(19, "AFTER_EDIT");

    await sendGoal(goal);
    await waitForGoalComplete(goal);
    await sendFastPrompt(beforeEdit);
    await editFirstV4UserQuery(simplePrompt(afterEdit));
    await waitForUpstreamRequestContaining(afterEdit, 45000);
    const existingGoal = await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.targetObjective?.includes(goal) === true,
      "MR-GOAL-19 existing goal scope was lost after editing a plain query",
      90000,
    );
    expect(existingGoal.targetObjective).toContain(goal);

    await freshTask();
    const noGoalBefore = fastMarker(19, "NO_GOAL_BEFORE");
    const noGoalAfter = fastMarker(19, "NO_GOAL_AFTER");
    await sendFastPrompt(noGoalBefore);
    await editFirstV4UserQuery(simplePrompt(noGoalAfter));
    await waitForUpstreamRequestContaining(noGoalAfter, 45000);
    expect(
      (
        await waitForV4ConversationState(
          (snapshot) => snapshot.state === "idle",
          "MR-GOAL-19 did not return to idle after a goal-less edit",
          90000,
        )
      ).targetObjective,
    ).toBeNull();
  });

  it("MR-GOAL-20 historical session goal/queue status is not consistent", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const goalA = goalSlowMarker(20, "A");
    const queueA = goalFastMarker(20, "A_QUEUE");
    await sendGoal(goalA);
    const sessionA = await waitForGoalObjective(goalA);
    await sendV4Prompt(goalPrompt(queueA));
    await waitForQueueContaining(queueA);
    requireTaskId(sessionA.taskId, "session A");

    await freshTask();
    const sessionB = await sendFastPrompt(fastMarker(20, "B"));
    requireTaskId(sessionB.taskId, "session B");
    expect(sessionB.targetObjective).toBeNull();
    expect(sessionB.queueCount).toBe(0);

    await selectV4TaskById(sessionA.taskId as string);
    const restoredA = await waitForV4ConversationState(
      (snapshot) =>
        snapshot.taskId === sessionA.taskId &&
        snapshot.targetObjective?.includes(goalA) === true &&
        snapshot.queueCount === 1,
      "MR-GOAL-20 session A goal/queue was not restored",
      30000,
    );
    expect(restoredA.targetObjective).toContain(goalA);
  });

  it("MR-GOAL-21 Normal queue send-now stops active goal output", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const goal = goalSlowMarker(21);
    const queued = fastMarker(21);
    const assistantRowIdsBeforeGoal = new Set(
      (await getV4Messages("assistant")).flatMap((message) =>
        message.id === null ? [] : [message.id],
      ),
    );

    await sendGoal(goal);
    await waitForGoalObjective(goal);
    await waitForNewGoalContinuationOutput(goal, assistantRowIdsBeforeGoal);
    await sendV4Prompt(simplePrompt(queued));
    await waitForQueueContaining(queued);
    await clickFirstQueueSendNow();
    await waitForUpstreamRequestContaining(queued, 90000);
    const snapshot = await waitForV4ConversationState(
      (candidate) => candidate.queueCount === 0,
      "MR-GOAL-21 the clicked text did not leave the queue after send-now",
      30000,
    );

    expect(snapshot.targetStatus).toBe("paused");
    await waitForV4UserMessageContaining(queued);
  });

  it("MR-GOAL-22 Normal queue send-now stop goal verifier", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await freshTask();
    const goal = goalVerifierSlowMarker(22);
    const queued = fastMarker(22);

    await sendGoal(goal);
    await waitForVerifierRequest(goal);
    await sendV4Prompt(simplePrompt(queued));
    await waitForQueueContaining(queued);
    const verifierBefore = await countUpstreamRequestsContaining(
      "Verify whether the active session goal",
    );
    await clickFirstQueueSendNow();
    await waitForUpstreamRequestContaining(queued, 90000);
    const snapshot = await waitForV4ConversationState(
      (candidate) => candidate.queueCount === 0,
      "MR-GOAL-22 the clicked text did not leave the queue after send-now",
      30000,
    );
    await browser.pause(500);

    expect(snapshot.targetStatus).toBe("paused");
    expect(await countUpstreamRequestsContaining("Verify whether the active session goal")).toBe(
      verifierBefore,
    );
  });
});

async function freshTask() {
  await startNewV4Draft();
  await waitForV4ConversationState(
    (snapshot) => snapshot.taskId === null && snapshot.queueCount === 0,
    "Did not enter an empty draft after creating a new task",
    15000,
  );
  // The entry point for the old MR-GOAL use case is completed session, not an empty draft. Send empty draft directly
  // /goal will only pre-build the session and cannot override the target/queue semantics on the completed task.
  return sendFastPrompt(fastMarker(0, "SETUP"));
}

async function sendFastPrompt(marker: string) {
  await sendV4Prompt(simplePrompt(marker));
  await waitForV4ComposerText("", `Input was not cleared after sending ${marker}`);
  await waitForUpstreamRequestContaining(marker, 30000);
  await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
  return waitForV4ConversationState(
    (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
    `${marker} did not complete`,
    60000,
  );
}

async function startSlowPrompt(marker: string) {
  await sendV4Prompt(simplePrompt(marker));
  await waitForV4ComposerText("", `Input was not cleared after sending ${marker}`);
  // Bug root cause: Just pressing bodyIncludes and waiting will hit the title request carrying the same user marker first.
  // Then the completed snapshot that has not yet entered the main turn is falsely reported as a running failure. Lock the last one here
  // user message, and exclude title/compact to ensure that admission corresponds to the controlled-stream fixture.
  await waitForV4UserMessageContaining(marker);
  await waitForUpstreamRequest(
    {
      excludes: ["Generate a concise title", COMPACT_REQUEST_SENTINEL],
      lastUserMessageIncludes: [marker],
    },
    `${marker} main-turn request did not start`,
    30000,
  );
  // Runtime evidence is obtained from the pending controlled-stream of the provider's main request; completed session
  // When resuming the next round, the renderer's task bridge will briefly retain the previous completed round before V4 delta.
  // This legacy diagnostic projection cannot be allowed to negate the actual main request that has been started. Each case follows
  // The queue/Stop assertion continues to verify busy admission rather than relaxing product results here.
}

async function sendGoal(marker: string) {
  await sendV4Prompt(goalPrompt(marker));
  await waitForV4ComposerText("", `Input was not cleared after sending ${marker} goal`);
  await waitForV4UserMessageContaining(marker);
}

async function sendQueuedPromptAndWait(prompt: string, marker: string) {
  await sendV4Prompt(prompt);
  // Reason for repair: After continuously clicking Send under Windows, the asynchronous composer clearing of the previous prompt may be overwritten.
  // The next content just written; each step must also confirm that the input has been cleared and that this marker has been accepted by the queue.
  await waitForV4ComposerText("", `Input was not cleared after queueing ${marker}`);
  return waitForQueueContaining(marker);
}

function waitForGoalObjective(marker: string) {
  return waitForV4ConversationState(
    (snapshot) =>
      snapshot.state === "streaming" && snapshot.targetObjective?.includes(marker) === true,
    `${marker} did not enter active goal work`,
    45000,
  );
}

async function waitForNewGoalContinuationOutput(
  marker: string,
  previousAssistantRowIds: ReadonlySet<string>,
) {
  await waitForUpstreamRequest(
    {
      excludes: [COMPACT_REQUEST_SENTINEL, "Verify whether the active session goal"],
      includes: [marker, "Continue working toward the active session goal"],
    },
    `${marker} goal continuation request did not start`,
    45000,
  );
  await browser.waitUntil(
    async () => {
      const messages = await getV4Messages("assistant");
      return messages.some(
        (message) =>
          message.id !== null &&
          !previousAssistantRowIds.has(message.id) &&
          message.text.includes("deep"),
      );
    },
    {
      timeout: 30000,
      // Bug root cause: Just wait for target=active to be earlier than the first delta of continuation; click immediately at this time
      // send-now may intersect with the delta's revision increment, CAS returns stale by specification, but in this case
      // False positive is stop failure. First lock the new assistant row before actually entering "active goal output".
      timeoutMsg: `${marker} first goal continuation output did not enter a new assistant row`,
    },
  );
}

function waitForActiveGoalWithEmptyQueue(marker: string) {
  let stableSamples = 0;
  return waitForV4ConversationState(
    (snapshot) => {
      // Reason for repair: Send Now will first update the store/goal projection and then asynchronously unload the queue DOM;
      // Just wait and the objective will read the hybrid snapshot on Windows where the goal is active and the old queue node still exists.
      const settled =
        snapshot.state === "streaming" &&
        snapshot.targetObjective?.includes(marker) === true &&
        snapshot.targetStatus === "active" &&
        snapshot.queueCount === 0;
      stableSamples = settled ? stableSamples + 1 : 0;
      return stableSamples >= 2;
    },
    `${marker} active goal and empty queue did not settle after Send Now`,
    45000,
  );
}

function waitForGoalComplete(marker: string) {
  return waitForV4ConversationState(
    (snapshot) =>
      snapshot.state === "idle" &&
      snapshot.targetObjective?.includes(marker) === true &&
      (snapshot.targetStatus === "complete" ||
        snapshot.targetStatus === "completed" ||
        snapshot.targetStatus === "verified"),
    `${marker} did not complete naturally through the verifier`,
    60000,
  );
}

async function waitForVerifierRequest(marker: string) {
  await waitForUpstreamRequest(
    {
      excludes: [COMPACT_REQUEST_SENTINEL],
      includes: [marker, "Verify whether the active session goal"],
    },
    `${marker} verifier request did not start`,
    60000,
  );
  return waitForV4ConversationState(
    (snapshot) =>
      snapshot.state === "streaming" && snapshot.targetObjective?.includes(marker) === true,
    `${marker} verifier did not stay in the completion-blocking state`,
    30000,
  );
}

function waitForHeldQueue(expectedCount: number) {
  return waitForV4ConversationState(
    (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === expectedCount,
    `Did not retain ${expectedCount} held queue items after Stop`,
    30000,
  );
}

async function buildManualCompactHistory(caseId: number) {
  await sendFastPrompt(compactHistoryMarker(caseId, "A"));
  await sendFastPrompt(compactHistoryMarker(caseId, "B"));
}

async function getAutoCompactRowIds() {
  await expandAssistantHistoriesWithContent();
  return new Set(
    (await getV4CompactMarkers())
      .filter((marker) => marker.origin === "auto" && marker.rowId !== null)
      .map((marker) => marker.rowId as number),
  );
}

async function waitForNewAutoCompactSuccess(
  existingRowIds: ReadonlySet<number>,
): Promise<V4CompactMarkerSnapshot> {
  let latestMarkers: V4CompactMarkerSnapshot[] = [];
  await browser.waitUntil(
    async () => {
      await expandAssistantHistoriesWithContent();
      latestMarkers = await getV4CompactMarkers();
      return latestMarkers.some(
        (marker) =>
          marker.origin === "auto" &&
          marker.status === "success" &&
          marker.rowId !== null &&
          !existingRowIds.has(marker.rowId),
      );
    },
    {
      timeout: 90000,
      timeoutMsg: `Did not observe a new auto/success marker: ${JSON.stringify(latestMarkers)}`,
    },
  );
  const marker = latestMarkers.find(
    (candidate) =>
      candidate.origin === "auto" &&
      candidate.status === "success" &&
      candidate.rowId !== null &&
      !existingRowIds.has(candidate.rowId),
  );
  if (!marker) {
    throw new Error("The new auto/success marker still does not exist after waiting");
  }
  return marker;
}

async function stopCurrentWork() {
  const snapshot = await getV4ConversationState().catch(() => null);
  if (snapshot?.state !== "streaming") {
    return;
  }
  await clickV4Stop().catch(() => undefined);
  await waitForV4ConversationState(
    (candidate) => candidate.state !== "streaming",
    "afterEach Stop did not end the current work",
    30000,
  ).catch(() => undefined);
}

function requireQueueId(value: string | undefined, label: string) {
  if (!value) {
    throw new Error(`${label} queue item is missing an id`);
  }
  return value;
}

function requireTaskId(value: string | null, label: string) {
  if (!value) {
    throw new Error(`${label} is missing taskId`);
  }
  return value;
}

function simplePrompt(marker: string) {
  return `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
}

function goalPrompt(marker: string) {
  return `/goal ${goalObjective(marker)}`;
}

function goalObjective(marker: string) {
  return `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
}

function fastMarker(caseId: number, suffix = "MAIN") {
  return `E2E_GR_FAST_${caseId}_${suffix}_${Date.now()}`;
}

function slowMarker(caseId: number, suffix = "MAIN") {
  return `E2E_GR_SLOW_${caseId}_${suffix}_${Date.now()}`;
}

function highUsageSlowMarker(caseId: number) {
  return `E2E_GR_HIGH_USAGE_SLOW_${caseId}_${Date.now()}`;
}

function goalFastMarker(caseId: number, suffix = "MAIN") {
  return `E2E_GR_GOAL_FAST_${caseId}_${suffix}_${Date.now()}`;
}

function goalSlowMarker(caseId: number, suffix = "MAIN") {
  return `E2E_GR_GOAL_SLOW_${caseId}_${suffix}_${Date.now()}`;
}

function goalVerifierSlowMarker(caseId: number, suffix = "MAIN") {
  return `E2E_GR_GOAL_VERIFY_SLOW_${caseId}_${suffix}_${Date.now()}`;
}

function compactHistoryMarker(caseId: number, suffix: string) {
  return `E2E_GR_COMPACT_HISTORY_${caseId}_${suffix}_${Date.now()}`;
}
