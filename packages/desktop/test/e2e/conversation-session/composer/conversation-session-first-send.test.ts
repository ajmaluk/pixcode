import { clearAppData } from "#e2e/helpers/desktop-app";
import { waitForUpstreamNetworkCapture } from "#e2e/helpers/upstream-capture";
import {
  E2E_REPLY_TOKEN,
  getV4ConversationState,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  buildReadonlyToolPrompt,
  ensureReadonlyToolFixtureFile,
} from "#e2e/helpers/conversation-session-readonly-tool";

describe("Session area initialization and completion status E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The initial session should be created, and continuing to send after completion should enter the next round.", async function () {
    this.timeout(150000);

    await prepareV4ConversationE2E();
    // Reason: Old aggregate helper implicitly created read-only files; V4 use case explicitly preserves tool execution prepend.
    await ensureReadonlyToolFixtureFile();

    const runId = Date.now();
    const firstPrompt = buildReadonlyToolPrompt(`E2E_FIRST_SEND_${runId}`);
    await sendV4Prompt(firstPrompt);
    await waitForV4ComposerText("", "Input was not cleared after the first send");
    await waitForV4UserMessageContaining(firstPrompt);
    const firstSnapshot = await waitForV4ConversationState(
      (snapshot) => Boolean(snapshot.sessionId || snapshot.taskId),
      "Chat view did not fill in the session/task id after the first send",
      30000,
    );
    expect(firstSnapshot.sessionId).toBeTruthy();
    expect(firstSnapshot.queueCount).toBe(0);
    await waitForUpstreamNetworkCapture(`E2E_FIRST_SEND_${runId}`);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "Chat view did not return to idle after the first turn completed",
      90000,
    );

    const secondPrompt = `E2E_SECOND_TURN_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(secondPrompt);
    await waitForV4ComposerText("", "Input was not cleared after the second send");
    await waitForV4UserMessageContaining(secondPrompt);
    await waitForUpstreamNetworkCapture(`E2E_SECOND_TURN_${runId}`);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);

    const finalSnapshot = await getV4ConversationState();
    expect(finalSnapshot.sessionId || finalSnapshot.taskId).toBe(
      firstSnapshot.sessionId || firstSnapshot.taskId,
    );
    expect(finalSnapshot.queueCount).toBe(0);
  });
});
