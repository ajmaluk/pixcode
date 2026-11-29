import { clearAppData, waitForDefaultWorkspaceReady } from "#e2e/helpers/desktop-app";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { assertPlainUserInput } from "#e2e/helpers/incoming-message-evidence";
import {
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
  waitForUpstreamRequestContaining,
} from "#e2e/helpers/conversation-session-network";
import {
  clickFirstQueueSendNow,
  waitForQueueOrderContaining,
} from "#e2e/helpers/conversation-session-queue";
import { waitForToolCallBlockByToolCallId } from "#e2e/helpers/conversation-session-tool";
import {
  clickV4Stop,
  getV4ComposerBackgroundWorkCounts,
  getV4ConversationState,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ComposerText,
  waitForV4ConversationState,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";

// M07n: When the front-end Agent is running and the queue item "Send Immediately" is clicked, the sub-agent goes to the background and continues to run without canceling the old round.
// fixture See fixtures/upstream/conversation-session/conversation-session-running-send-now-subagent.json.

const M07N_TIMEOUT_MS = 240000;
const PARENT_MARKER = "E2E_SEND_NOW_SUBAGENT_PARENT";
const PARENT_DONE = "E2E_SEND_NOW_SUBAGENT_PARENT_DONE";
const CHILD_PROMPT_PREFIX = "E2E_SEND_NOW_SUBAGENT_CHILD: work slowly";
const CHILD_RESULT = "E2E_SEND_NOW_SUBAGENT_CHILD_RESULT";
const QUEUED_PROMPT = "E2E_SEND_NOW_SUBAGENT_QUEUED: reply after the send-now.";
const QUEUED_REPLY = "E2E_SEND_NOW_SUBAGENT_QUEUED_REPLY";
const TOOL_CALL_ID = "toolu_e2e_send_now_subagent_agent";
/** Controlled flow fixture of sub-agent reply: test assertion is counted before release. */
const CHILD_FIXTURE_ID = "running-send-now-subagent-child-held";
const ASYNC_LAUNCHED_TEXT = "Async agent launched successfully";
const USER_STOPPED_TOOL_RESULT_PREFIX = "The user doesn't want to proceed with this tool use.";
const INTERRUPT_MARKER_PREFIX = "[Request interrupted by user";

describe("When the session area is sent immediately, the foreground subagent switches to the background E2E", () => {
  before(async function () {
    this.timeout(M07N_TIMEOUT_MS);
    await prepareV4ConversationE2E();
  });

  afterEach(async () => {
    const snapshot = await getV4ConversationState().catch(() => null);
    if (snapshot?.state === "streaming") await clickV4Stop().catch(() => undefined);
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("M07n: The foreground Agent is sent immediately when it is running, and the Agent transfers to the background. After completion, the notification returns to the parent model.", async function () {
    this.timeout(M07N_TIMEOUT_MS);

    await sendV4Prompt(`${PARENT_MARKER}: launch one foreground Agent and wait for it.`);
    await waitForV4ComposerText("", "Input was not cleared after sending the M07n parent message");
    await waitForToolCallBlockByToolCallId(TOOL_CALL_ID, 60000);
    // The sub-agent request has arrived at the replay server, and the reply is suspended by the controlled flow: at this time, the parent wheel stops waiting for the foreground Agent.
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [CHILD_PROMPT_PREFIX] },
      "M07n subagent request did not reach the replay server",
      60000,
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "M07n parent session did not stay running while the foreground Agent was running",
      15000,
    );

    await sendV4Prompt(QUEUED_PROMPT);
    await waitForV4ComposerText("", "Input was not cleared after sending the M07n queued message");
    const queued = await waitForQueueOrderContaining(
      ["E2E_SEND_NOW_SUBAGENT_QUEUED"],
      "M07n no text queue was formed before clicking Send now",
    );
    const sentNow = await clickFirstQueueSendNow();
    expect(sentNow.id).toBe(queued[0]?.id);

    await waitForUpstreamRequestContaining("E2E_SEND_NOW_SUBAGENT_QUEUED:", 30000);
    await waitForV4UserMessageContaining("E2E_SEND_NOW_SUBAGENT_QUEUED");
    await waitForV4AssistantMessageContaining(QUEUED_REPLY, 30000);

    // New round of request: The result of Agent is successful async_launched, not stop text, and no interruption mark;
    // The clicked message is the normal user text after this batch of tool_result. There is already <task-notification> in the tool description.
    // Therefore, the first request containing the clicked message is taken in the order of requests, and the notification is not excluded according to the text.
    const [queuedRequest] = await getUpstreamRequestEvidence({
      includes: ["E2E_SEND_NOW_SUBAGENT_QUEUED:"],
      excludes: ["Generate a concise title"],
    });
    expect(queuedRequest).toBeDefined();
    const queuedRequestText = JSON.stringify(queuedRequest!.requestJson);
    expect(queuedRequestText).toContain(TOOL_CALL_ID);
    expect(queuedRequestText).toContain(ASYNC_LAUNCHED_TEXT);
    expect(queuedRequestText).not.toContain(USER_STOPPED_TOOL_RESULT_PREFIX);
    expect(queuedRequestText).not.toContain(INTERRUPT_MARKER_PREFIX);
    await assertPlainUserInput(queuedRequest!.requestJson, {
      body: QUEUED_PROMPT,
      evidenceLabel: "send-now-subagent",
    });

    // The parent session is idle and the child agent is still running in the background (the running child agent count of the Activity capsule); the Agent card is started successfully, not stopped.
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 0,
      "M07n parent session did not return to idle after the clicked message received its reply",
      30000,
    );
    expect(await readRunningSubagentCount()).toBe(1);
    expect((await waitForToolCallBlockByToolCallId(TOOL_CALL_ID, 10000)).status).toBe("completed");

    // Reason for fix: It turns out that the subagent reply has a fixed delay of 20 seconds. On slow machines, it may complete before the above count assertion, and the count becomes 0.
    // Change to controlled flow: the subagent is released only after the counting assertion is completed, and the assertion no longer relies on the clock.
    await releaseControlledReplay(CHILD_FIXTURE_ID);

    // After the sub-agent is released, the result is returned: completed notification and returned to the parent model.
    await waitForUpstreamRequest(
      {
        includes: [
          PARENT_MARKER,
          CHILD_RESULT,
          `<tool-use-id>${TOOL_CALL_ID}</tool-use-id>`,
          "<status>completed</status>",
        ],
        lastUserMessageIncludes: ["<task-notification>", "<status>completed</status>"],
      },
      "M07n background subagent completion notification did not enter the parent model request",
      60000,
    );
    await waitForV4AssistantMessageContaining(PARENT_DONE, 60000);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming",
      "M07n completion notification turn did not return to idle",
      30000,
    );
    await browser.waitUntil(async () => (await readRunningSubagentCount()) === 0, {
      timeout: 30000,
      timeoutMsg: "M07n Activity pill still shows a running subagent after the subagent completed",
    });
    expect((await waitForToolCallBlockByToolCallId(TOOL_CALL_ID, 10000)).status).toBe("completed");

    // Cold recovery: Rebuild the "foreground Agent → async_launched → background completion" set of events from the persistent record after restarting the application.
    // Restart the subagent only after it is completed; restarting during operation will end the agent process, and the test will become crash recovery.
    const sessionId = (await getV4ConversationState()).taskId!;
    await browser.reloadSession();
    await waitForDefaultWorkspaceReady(60_000);
    await selectV4TaskById(sessionId);
    await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === sessionId,
      "M07n cold restore did not return to the original session",
      30_000,
    );
    await waitForV4UserMessageContaining("E2E_SEND_NOW_SUBAGENT_QUEUED");
    await waitForV4AssistantMessageContaining(QUEUED_REPLY, 30000);
    await waitForV4AssistantMessageContaining(PARENT_DONE, 30000);
    expect((await waitForToolCallBlockByToolCallId(TOOL_CALL_ID, 30000)).status).toBe("completed");
    expect(await readRunningSubagentCount()).toBe(0);
  });
});

// Reason for repair: The original data-running-agent-count of the status panel in the upper right corner was read; staging 0876b488d3 retired the panel.
// The count is always 0. Change the reading of the running sub-agent count of the Composer Activity capsule. When there is no running item, the capsule does not count and is recorded as 0.
async function readRunningSubagentCount(): Promise<number> {
  return (await getV4ComposerBackgroundWorkCounts())?.subagentCount ?? 0;
}
