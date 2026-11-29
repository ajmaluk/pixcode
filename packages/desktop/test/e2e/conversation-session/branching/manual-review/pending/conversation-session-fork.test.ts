import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { TID_V4_FORK } from "@pixcode/shared/test-ids";
import { clearAppData, DEFAULT_WORKSPACE, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import {
  waitForUpstreamNetworkCapture,
  waitForUpstreamNetworkRequestStarted,
} from "#e2e/helpers/upstream-capture";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  assertVisibleV4UserMessagesNotContaining,
  getV4ConversationState,
  getV4Messages,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
  waitForLatestV4CommandAck,
} from "#e2e/helpers/v4-conversation";
import { forkV4AssistantContaining as clickForkButtonForAssistantContaining } from "#e2e/helpers/v4-message-actions";
import { getV4MessageAction, waitForV4MessageAction } from "#e2e/helpers/v4-message-actions";
import { editV4UserMessageContaining as editUserMessageContaining } from "#e2e/helpers/v4-message-actions";

import {
  getQueueItems,
  waitForQueueContaining,
  waitForQueueCount,
} from "#e2e/helpers/conversation-session-queue";

import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";

describe("Session area Fork E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The completed assistant message should allow forking and switching to the forked session", async function () {
    this.timeout(150000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    // Reason for fix: FK/E01 only verifies the fork boundary of the completed assistant.
    // Mixing the Read tool here will trigger auto compact, causing the basic fork case to be disturbed by compact stability.
    const prompt = buildReplyPrompt(`E2E_FORK_SOURCE_${runId}`);
    await sendV4Prompt(prompt);
    await waitForV4ComposerText("", "Input was not cleared after the first send");
    await waitForV4UserMessageContaining(prompt);
    const sourceSnapshot = await waitForV4ConversationState(
      (snapshot) => Boolean(snapshot.sessionId || snapshot.taskId),
      "Chat view did not fill in the session/task id after the first send",
      30000,
    );
    await waitForUpstreamNetworkCapture(`E2E_FORK_SOURCE_${runId}`);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.state === "idle" && isRuntimeCompleted(snapshot) && snapshot.queueCount === 0,
      "Session did not return to idle before fork",
      90000,
    );

    const userForkButton = await getV4MessageAction("user", "fork", prompt);
    expect(userForkButton?.exists).not.toBe(true);

    const forkButton = await waitForV4MessageAction("assistant", "fork", E2E_REPLY_TOKEN);
    expect(forkButton.exists).toBe(true);
    expect(forkButton.disabled || forkButton.ariaDisabled).toBe(false);

    await clickForkButtonForAssistantContaining(E2E_REPLY_TOKEN);
    const forkedSnapshot = await waitForV4ConversationState(
      (snapshot) =>
        Boolean(snapshot.sessionId || snapshot.taskId) &&
        (snapshot.sessionId || snapshot.taskId) !==
          (sourceSnapshot.sessionId || sourceSnapshot.taskId),
      "Clicking fork did not switch to the new session/task",
      30000,
    );

    expect(forkedSnapshot.queueCount).toBe(0);
    expect(forkedSnapshot.sessionId || forkedSnapshot.taskId).not.toBe(
      sourceSnapshot.sessionId || sourceSnapshot.taskId,
    );
    await waitForV4UserMessageContaining(prompt);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);

    const finalSnapshot = await getV4ConversationState();
    expect(finalSnapshot.sessionId || finalSnapshot.taskId).toBe(
      forkedSnapshot.sessionId || forkedSnapshot.taskId,
    );
  });

  it("When the parent session has a goal and the fork is completed, the assistant should inherit the goal but not copy the queue.", async function () {
    this.timeout(240000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const goalMarker = `E2E_FORK_GOAL_${runId}`;
    const goalObjective = `${goalMarker}: keep this marker on forked child session target.`;

    const seedMarker = `E2E_FORK_GOAL_SEED_${runId}`;
    const seedPrompt = buildReplyPrompt(seedMarker);
    await sendV4Prompt(seedPrompt);
    await waitForV4ComposerText("", "Input was not cleared after sending the goal fork seed");
    await waitForV4UserMessageContaining(seedPrompt);
    await waitForUpstreamNetworkCapture(seedMarker);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    const seededSnapshot = await waitForV4ConversationState(
      (snapshot) =>
        Boolean(snapshot.sessionId || snapshot.taskId) &&
        snapshot.state === "idle" &&
        isRuntimeCompleted(snapshot) &&
        snapshot.queueCount === 0,
      "After the goal fork seed completed, the pane did not enter an idle state where a target can be set",
      90000,
    );
    const sourceSessionId = getSnapshotSessionId(seededSnapshot);
    expect(sourceSessionId).toBeTruthy();
    // V4 is held by a CLI snapshot; old renderer store injection does not enter the real fork state.
    // Write the fixture after the process exits the barrier, and then cold start reading to avoid exiting persistence and overwriting the new target.
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: () =>
        setSessionTargetForE2E(sourceSessionId ?? "", goalObjective, "paused"),
    });
    await selectV4TaskById(sourceSessionId ?? "");
    await assertVisibleV4UserMessagesNotContaining(goalMarker);

    const sourceMarker = `E2E_FORK_GOAL_SOURCE_${runId}`;
    const sourcePrompt = buildReplyPrompt(sourceMarker);
    await sendV4Prompt(sourcePrompt);
    await waitForV4ComposerText("", "Input was not cleared after sending the goal fork source");
    await waitForV4UserMessageContaining(sourcePrompt);
    await waitForUpstreamNetworkCapture(sourceMarker);
    const sourceAssistantMessageId = await waitForAssistantMessageIdAfterUser(
      sourceMarker,
      E2E_REPLY_TOKEN,
    );
    await waitForV4ConversationState(
      (snapshot) =>
        getSnapshotSessionId(snapshot) === sourceSessionId &&
        snapshot.state === "idle" &&
        isRuntimeCompleted(snapshot) &&
        snapshot.queueCount === 0 &&
        snapshot.targetObjective?.includes(goalMarker) === true &&
        snapshot.targetStatus === "paused",
      "Renderer did not sync the parent target after the fork goal source completed",
      90000,
    );

    const queuedMarker = `E2E_FORK_GOAL_HELD_QUEUE_${runId}`;
    const queuedPrompt = `${queuedMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    const runningMarker = `E2E_FORK_GOAL_RUNNING_${runId}`;
    await sendV4Prompt(buildReplyPrompt(runningMarker));
    // Here you need to keep the running state to establish the real queue; waiting for the response to end will exhaust the controlled flow window.
    await waitForUpstreamNetworkRequestStarted(runningMarker);
    await waitForV4ConversationState(
      // V4's Stop projection is running with the captured request proof; the old store's activeInputId is no longer in sync.
      (snapshot) => snapshot.state === "streaming",
      "The main turn was not actually running before creating the parent queue",
      30000,
    );
    await sendV4Prompt(queuedPrompt);
    await waitForQueueContaining(queuedMarker);
    const parentQueue = await waitForQueueCount(1);
    const parentQueueItemId = parentQueue[0]?.id;
    expect(parentQueueItemId).toBeTruthy();
    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) =>
        getSnapshotSessionId(snapshot) === sourceSessionId &&
        snapshot.state === "idle" &&
        snapshot.activeInputId === null &&
        snapshot.queueCount === 1 &&
        !snapshot.stopRequested &&
        snapshot.targetObjective?.includes(goalMarker) === true &&
        snapshot.targetStatus === "paused",
      "Parent session did not retain its target and held queue after stopping",
      30000,
    );
    const parentTargetBeforeFork = readSessionTargetForE2E(sourceSessionId ?? "");
    expect(parentTargetBeforeFork?.objective).toContain(goalMarker);
    expect(parentTargetBeforeFork?.status).toBe("paused");

    const forkButton = await waitForForkButtonForAssistantMessageId(sourceAssistantMessageId);
    expect(forkButton.exists).toBe(true);
    expect(forkButton.disabled || forkButton.ariaDisabled).toBe(false);

    await clickForkButtonForAssistantMessageId(sourceAssistantMessageId);
    const forkedSnapshot = await waitForV4ConversationState(
      (snapshot) =>
        Boolean(snapshot.sessionId || snapshot.taskId) &&
        (snapshot.sessionId || snapshot.taskId) !== sourceSessionId &&
        snapshot.queueCount === 0 &&
        snapshot.targetObjective?.includes(goalMarker) === true &&
        snapshot.targetStatus === "paused",
      "After forking the goal parent session, the child did not inherit the target or its queue was not empty",
      30000,
    );

    expect(forkedSnapshot.sessionId || forkedSnapshot.taskId).not.toBe(sourceSessionId);
    expect(forkedSnapshot.queueCount).toBe(0);
    expect(await getQueueItems()).toHaveLength(0);
    expect(forkedSnapshot.targetObjective).toContain(goalMarker);
    expect(forkedSnapshot.targetStatus).toBe("paused");

    await selectV4TaskById(sourceSessionId ?? "");
    await waitForV4ConversationState(
      (snapshot) =>
        getSnapshotSessionId(snapshot) === sourceSessionId &&
        snapshot.targetObjective?.includes(goalMarker) === true &&
        snapshot.targetStatus === "paused",
      "Goal target was not retained after switching back to the parent session",
      30000,
    );
    const restoredParentQueue = await waitForQueueCount(1);
    expect(restoredParentQueue[0]?.id).toBe(parentQueueItemId);
    expect(restoredParentQueue[0]?.content).toContain(queuedMarker);
  });

  it("The assistant fork after editing is rerun should only copy the edited active branch.", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const originalMarker = `E2E_FORK_EDIT_OLD_${runId}`;
    const originalPrompt = buildReplyPrompt(originalMarker);
    await sendV4Prompt(originalPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending the fork edit original message",
    );
    await waitForV4UserMessageContaining(originalPrompt);
    const originalSourceSnapshot = await waitForV4ConversationState(
      (snapshot) => Boolean(snapshot.sessionId || snapshot.taskId),
      "Source session was not bound after sending the fork edit original message",
      30000,
    );
    const sourceSessionId = getSnapshotSessionId(originalSourceSnapshot);
    expect(sourceSessionId).toBeTruthy();
    await waitForUpstreamNetworkCapture(originalMarker);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) =>
        getSnapshotSessionId(snapshot) === sourceSessionId &&
        snapshot.state === "idle" &&
        isRuntimeCompleted(snapshot) &&
        snapshot.queueCount === 0,
      "Did not return to idle after the fork edit original message completed",
      90000,
    );
    await waitForV4UserMessageContaining(originalPrompt);

    const editedMarker = `E2E_FORK_EDIT_ACTIVE_${runId}`;
    const editedPrompt = buildReplyPrompt(editedMarker);
    await editUserMessageContaining(originalMarker, editedPrompt);
    // At the failure site, submit has been clicked and the RPC has returned, but there is no Provider request; the reason for command rejection is retained first.
    // Avoid only waiting for the network and falsely reporting admission failure as a missing model response and not re-issuing the editing command.
    const editAck = await waitForLatestV4CommandAck("editUserQuery");
    if (editAck.status !== "accepted") {
      throw new Error(`Fork edit submission was not accepted: ${JSON.stringify(editAck)}`);
    }
    await waitForUpstreamNetworkCapture(editedMarker);
    await waitForV4UserMessageContaining(editedPrompt);
    await waitForV4ConversationState(
      (snapshot) =>
        getSnapshotSessionId(snapshot) === sourceSessionId &&
        snapshot.state === "idle" &&
        isRuntimeCompleted(snapshot) &&
        snapshot.queueCount === 0 &&
        Boolean(snapshot.sessionId || snapshot.taskId),
      "Did not return to a forkable state after the fork edit rerun completed",
      90000,
    );
    await waitForVisibleUserMessagesNotContaining(originalMarker);

    const assistantMessageId = await waitForAssistantMessageIdAfterUser(
      editedMarker,
      E2E_REPLY_TOKEN,
    );

    await clickForkButtonForAssistantMessageId(assistantMessageId);
    const forkedSnapshot = await waitForV4ConversationState(
      (snapshot) =>
        Boolean(snapshot.sessionId || snapshot.taskId) &&
        getSnapshotSessionId(snapshot) !== sourceSessionId &&
        snapshot.queueCount === 0,
      "Fork after edit did not switch to a child session with an empty queue",
      30000,
    );

    expect(getSnapshotSessionId(forkedSnapshot)).not.toBe(sourceSessionId);
    await waitForV4UserMessageContaining(editedPrompt);
    await assertVisibleV4UserMessagesNotContaining(originalMarker);
    expect((await getV4Messages()).map((message) => message.text).join("\n")).toContain(
      editedMarker,
    );
  });
});

type ChatSnapshot = Awaited<ReturnType<typeof getV4ConversationState>>;

function getSnapshotSessionId(snapshot: ChatSnapshot): string | null {
  return snapshot.sessionId || snapshot.taskId;
}

function isRuntimeCompleted(snapshot: ChatSnapshot): boolean {
  return snapshot.state === "idle";
}

async function setSessionTargetForE2E(
  sessionId: string,
  objective: string,
  status: "active" | "paused" | "budget_limited" | "complete",
) {
  const dbPath = join(homedir(), ".pixcode", "cli", "db", "db.sqlite");
  const db = new DatabaseSync(dbPath);
  const now = Date.now();
  const targetId = `target_e2e_${randomUUID()}`;
  try {
    // Reason for repair: FK/E07 only requires the pre-state "parent session already has a target".
    // Sending /goal via chat input creates an additional visible user query, polluting the fork history boundary.
    // Active target cannot be written here; the UI will regard active target as the target in automatic continuation.
    // A normal source prompt will enter the future queue instead of initiating the parent session active turn.
    db.prepare(
      `
      insert into session_target (
        session_id, target_id, objective, summary_title, status, token_budget, tokens_used, time_used_seconds, time_created, time_updated
      ) values (?, ?, ?, null, ?, null, 0, 0, ?, ?)
      on conflict(session_id) do update set
        target_id = excluded.target_id,
        objective = excluded.objective,
        summary_title = excluded.summary_title,
        status = excluded.status,
        token_budget = excluded.token_budget,
        tokens_used = excluded.tokens_used,
        time_used_seconds = excluded.time_used_seconds,
        active_input_id = null,
        active_run_started_at = null,
        active_run_last_seen_at = null,
        time_created = excluded.time_created,
        time_updated = excluded.time_updated
      `,
    ).run(sessionId, targetId, objective, status, now, now);
    db.prepare("update session set time_updated = max(time_updated, ?) where id = ?").run(
      now,
      sessionId,
    );
  } finally {
    db.close();
  }
}

function readSessionTargetForE2E(sessionId: string): { objective: string; status: string } | null {
  const dbPath = join(homedir(), ".pixcode", "cli", "db", "db.sqlite");
  const db = new DatabaseSync(dbPath);
  try {
    return (
      (db
        .prepare("select objective, status from session_target where session_id = ?")
        .get(sessionId) as { objective: string; status: string } | undefined) ?? null
    );
  } finally {
    db.close();
  }
}

function buildReplyPrompt(marker: string): string {
  return `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
}

async function waitForAssistantMessageIdAfterUser(
  userMarker: string,
  assistantText: string,
): Promise<string> {
  let latestMessages: Awaited<ReturnType<typeof getV4Messages>> = [];
  let matchedId: string | null = null;
  await browser.waitUntil(
    async () => {
      latestMessages = await getV4Messages();
      const userIndex = findLastMessageIndex(latestMessages, "user", userMarker);
      if (userIndex < 0) {
        return false;
      }
      const assistant = latestMessages
        .slice(userIndex + 1)
        .find(
          (message) =>
            message.role === "assistant" &&
            message.text.includes(assistantText) &&
            Boolean(message.id),
        );
      matchedId = assistant?.id ?? null;
      if (!matchedId) return false;
      const action = await getForkButtonForAssistantMessageId(matchedId);
      return action.exists && !action.disabled && !action.ariaDisabled;
    },
    {
      timeout: 90000,
      timeoutMsg: `No assistant message containing ${assistantText} was found after ${userMarker}; latest=${JSON.stringify(
        latestMessages,
      )}`,
    },
  );
  if (!matchedId) {
    throw new Error(`Assistant message id is missing: ${userMarker}`);
  }
  return matchedId;
}

async function waitForVisibleUserMessagesNotContaining(text: string) {
  let latestMessages: Awaited<ReturnType<typeof getV4Messages>> = [];
  await browser.waitUntil(
    async () => {
      latestMessages = await getV4Messages("user");
      return !latestMessages.some((message) => message.text.includes(text));
    },
    {
      timeout: 30000,
      timeoutMsg: `Visible user message still contains ${text}; latest=${JSON.stringify(latestMessages)}`,
    },
  );
}

function findLastMessageIndex(
  messages: Awaited<ReturnType<typeof getV4Messages>>,
  role: string,
  text: string,
) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role === role && message.text.includes(text)) {
      return index;
    }
  }
  return -1;
}

async function waitForForkButtonForAssistantMessageId(messageId: string) {
  let latestSummary = "null";
  await browser.waitUntil(
    async () => {
      const latest = await getForkButtonForAssistantMessageId(messageId);
      latestSummary = JSON.stringify(latest);
      return latest.exists && !latest.disabled && !latest.ariaDisabled;
    },
    {
      timeout: 30000,
      timeoutMsg: `Assistant message did not show a usable fork button: ${messageId}; latest=${JSON.stringify(
        latestSummary,
      )}`,
    },
  );
  const button = await getForkButtonForAssistantMessageId(messageId);
  if (!button.exists || button.disabled || button.ariaDisabled) {
    throw new Error(
      `Assistant fork button was still unavailable after waiting: ${messageId}; latest=${JSON.stringify(button)}`,
    );
  }
  return button;
}

function getForkButtonForAssistantMessageId(messageId: string): Promise<{
  ariaDisabled: boolean;
  disabled: boolean;
  exists: boolean;
  testId: string;
}> {
  return browser.execute(
    (forkButtonPrefix, targetMessageId) => {
      // V4 uses canonical rowId with v4-fork buttons; old msg_* and data-message-id miss completed messages.
      const button = document.querySelector<HTMLButtonElement>(
        `[data-testid="v4-session-pane-workspace-main"] [data-testid="${forkButtonPrefix}-${targetMessageId}"]`,
      );
      return {
        ariaDisabled: button?.getAttribute("aria-disabled") === "true",
        disabled: button?.disabled ?? false,
        exists: Boolean(button),
        testId: button?.getAttribute("data-testid") ?? `${forkButtonPrefix}-${targetMessageId}`,
      };
    },
    TID_V4_FORK,
    messageId,
  );
}

async function clickForkButtonForAssistantMessageId(messageId: string) {
  const button = await waitForForkButtonForAssistantMessageId(messageId);
  await clickTestIdByDom(button.testId, {
    timeout: 15000,
    timeoutMsg: `Assistant fork button is not clickable: ${messageId}`,
  });
}
