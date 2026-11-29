import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  waitForUpstreamNetworkCapture,
  waitForUpstreamNetworkRequestStarted,
} from "#e2e/helpers/upstream-capture";
import { ensureToolCrossProductFullAccessMode } from "#e2e/helpers/conversation-session-tool-cross-product";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4ConversationState,
  waitForV4ComposerText,
} from "#e2e/helpers/v4-conversation";
import { waitForToolCallBlockByToolCallId } from "#e2e/helpers/conversation-session-tool";

describe("Session area Stop Empty Queue E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After stop queue=0 should exit the running, after which normal text should start the next round immediately", async function () {
    this.timeout(150000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const firstPrompt = `E2E_SLOW_STREAM E2E_STOP_EMPTY_RUNNING_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(firstPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the first send with an empty queue and stop",
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming" && snapshot.queueCount === 0,
      "First turn with an empty queue and stop did not enter streaming",
      30000,
    );
    await waitForUpstreamNetworkRequestStarted(`E2E_STOP_EMPTY_RUNNING_${runId}`);

    // V4's Stop control and queue/target projections are the current status sources; the old runtimeStatus is no longer written to.
    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 0,
      "Did not exit the running completed state after stopping with an empty queue",
      30000,
    );

    const nextPrompt = `E2E_STOP_EMPTY_NEXT_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(nextPrompt);
    await waitForV4ComposerText("", "Next send after the empty-queue stop did not clear the input");
    await waitForUpstreamNetworkCapture(`E2E_STOP_EMPTY_NEXT_${runId}`);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "Next turn after the empty-queue stop did not complete and keep queue=0",
      90000,
    );
  });

  it("Queue=0 after tool call stop during running, then normal text should start the next round immediately", async function () {
    this.timeout(150000);

    await prepareV4ConversationE2E();
    await ensureToolCrossProductFullAccessMode();

    const runId = Date.now();
    const toolPrompt = `E2E_STOP_EMPTY_TOOLCALL_RUNNING_${runId}: Start a long Bash tool call, then wait.`;
    await sendV4Prompt(toolPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the first send with a tool-call stop",
    );
    await waitForUpstreamNetworkRequestStarted(`E2E_STOP_EMPTY_TOOLCALL_RUNNING_${runId}`);
    await waitForToolCallBlockByToolCallId("toolu_e2e_stop_empty_toolcall_bash", 30000);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming" && snapshot.queueCount === 0,
      "First turn with a tool-call stop did not stay streaming with queue=0",
      30000,
    );

    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 0,
      "Did not exit the running completed state after the tool-call stop",
      30000,
    );

    const nextPrompt = `E2E_STOP_EMPTY_TOOLCALL_NEXT_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(nextPrompt);
    await waitForV4ComposerText("", "Next send after the tool-call stop did not clear the input");
    await waitForUpstreamNetworkCapture(`E2E_STOP_EMPTY_TOOLCALL_NEXT_${runId}`);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "Next turn after the tool-call stop did not complete and keep queue=0",
      90000,
    );
  });
});
