import {
  TID_CHAT_LOADING,
  TID_V4_SESSION_PANE,
  TID_V4_SUBAGENT_OPEN_SIDE_PANE,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { waitForUpstreamRequest } from "#e2e/helpers/conversation-session-network";
import { waitForToolCallBlockByToolCallId } from "#e2e/helpers/conversation-session-tool";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const PARENT_MARKER = "E2E_SUBAGENT_PROVIDER_RETRY_PARENT";
const PARENT_DONE = "E2E_SUBAGENT_PROVIDER_RETRY_PARENT_DONE";
const CHILD_MARKER = "E2E_SUBAGENT_PROVIDER_RETRY_CHILD";
const CHILD_DONE = "E2E_SUBAGENT_PROVIDER_RETRY_CHILD_DONE";
const TOOL_CALL_ID = "toolu_e2e_subagent_provider_retry_agent";
const MAIN_PANE_SELECTOR = `[data-testid="${testId(TID_V4_SESSION_PANE, "workspace-main")}"]`;
const CHILD_PANE_SELECTOR = '[data-session-id^="sess_subagent_"]';

describe("Main/Subagent provider retry timeline status E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SAT25: The first two retrys keep loading, and the count is only displayed on the third retry and disappears as the progress progresses.", async function () {
    this.timeout(240000);
    await prepareV4ConversationE2E();

    await sendV4Prompt(
      `${PARENT_MARKER}: launch one background Agent and finish after its completed task notification with ${PARENT_DONE}.`,
    );
    const mainEarlyRetryState = await waitForVisiblePane(
      MAIN_PANE_SELECTOR,
      (state) => state.hasGenericLoading && !hasRetryText(state.liveTailText),
      "Main first two retries were not shown as loading and did not hide the reconnect copy",
    );
    expect(mainEarlyRetryState.hasGenericLoading).toBe(true);

    const mainRetryState = await waitForVisiblePane(
      MAIN_PANE_SELECTOR,
      (state) => hasRetryAttemptText(state.liveTailText, 3) && !state.hasGenericLoading,
      "Main third retry did not replace the generic loading with the 3/10 status in the current turn",
    );
    expect(mainRetryState.hasGenericLoading).toBe(false);

    await waitForToolCallBlockByToolCallId(TOOL_CALL_ID, 60000);
    await waitForVisiblePane(
      MAIN_PANE_SELECTOR,
      (state) => !hasRetryText(state.text),
      "Main retry status was not cleared after valid tool progress arrived",
    );
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [CHILD_MARKER] },
      "subagent retry child first request did not reach the replay server",
      60000,
    );
    await openChildSidePane();

    const retryState = await waitForVisiblePane(
      CHILD_PANE_SELECTOR,
      (state) => state.hasGenericLoading && !hasRetryText(state.liveTailText),
      "child retries within the first two were not shown as loading and did not hide the reconnect copy",
    );
    expect(retryState.hasGenericLoading).toBe(true);

    await waitForVisiblePane(
      CHILD_PANE_SELECTOR,
      (state) => state.text.includes(CHILD_DONE) && !hasRetryText(state.text),
      "child retry status was not cleared after the response body made progress",
      60000,
    );
    // Bug reason: completion token appeared in user prompt and provider reply at the same time, aggregation timeline
    // The query is satisfied early by the input row; only observing the assistant row serves as a parent completion barrier.
    await waitForV4AssistantMessageContaining(PARENT_DONE, 90000);
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "did not return to idle after the subagent retry case completed",
      60000,
    );
  });
});

async function openChildSidePane() {
  const block = await waitForToolCallBlockByToolCallId(TOOL_CALL_ID, 30000);
  const action = await $(`[data-testid="${block.testId}"]`).$(
    `[data-testid^="${TID_V4_SUBAGENT_OPEN_SIDE_PANE}-"]`,
  );
  await action.waitForDisplayed({
    timeout: 15000,
    timeoutMsg: "running child has no right-side session entry",
  });
  await action.click();
}

interface VisiblePaneState {
  hasGenericLoading: boolean;
  liveTailText: string;
  text: string;
}

function hasRetryAttemptText(text: string, attempt: number): boolean {
  return (
    // The CJK reconnect copy below matches the zh-CN locale resource; keep it byte-identical.
    text.includes(`重新连接中... ${attempt}/10`) || text.includes(`Reconnecting... ${attempt}/10`)
  );
}

function hasRetryText(text: string): boolean {
  return text.includes("重新连接中...") || text.includes("Reconnecting...");
}

async function waitForVisiblePane(
  paneSelector: string,
  predicate: (state: VisiblePaneState) => boolean,
  timeoutMsg: string,
  timeout = 30000,
): Promise<VisiblePaneState> {
  let latest: VisiblePaneState = {
    hasGenericLoading: false,
    liveTailText: "",
    text: "",
  };
  await browser.waitUntil(
    async () => {
      latest = await browser.execute(
        (selector, loadingTestId) => {
          const pane = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
            (candidate) => candidate.getClientRects().length > 0,
          );
          const liveTail = pane?.querySelector<HTMLElement>('[data-v4-running-live-tail="true"]');
          return {
            hasGenericLoading: Boolean(liveTail?.querySelector(`[data-testid="${loadingTestId}"]`)),
            liveTailText: liveTail?.innerText ?? "",
            text: pane?.innerText ?? "",
          };
        },
        paneSelector,
        TID_CHAT_LOADING,
      );
      return predicate(latest);
    },
    { timeout, interval: 100, timeoutMsg },
  );
  return latest;
}
