import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { TID_V4_RETRY } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  getUpstreamRequestRecordCount,
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  getV4ConversationState,
  getV4Messages,
  sendV4Prompt,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4Pane,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_TASK_FAULTS";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-task-faults",
);

async function readVisibleErrorText(): Promise<string> {
  return browser.execute(() => {
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[role="alert"], [data-testid*="error"], [data-error-indicator="true"]',
      ),
    ).filter((element) => element.getClientRects().length > 0);
    return candidates
      .map((element) => element.innerText.trim())
      .filter(Boolean)
      .join(" | ")
      .slice(0, 600);
  });
}

async function clickRetryIfPresent(): Promise<boolean> {
  return browser.execute((retryTestId) => {
    const button = Array.from(
      document.querySelectorAll<HTMLButtonElement>(`[data-testid="${retryTestId}"]`),
    ).find((item) => item.getClientRects().length && !item.disabled);
    if (!button) return false;
    button.click();
    return true;
  }, TID_V4_RETRY);
}

describe(`${CASE_MARKER}: error presentation, input retention, and retry recovery for remote model 429s and stream interruptions`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "task-faults.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-TASK-08 Remote request 429 / truncated stream: clear error, not false completed, not permanently running, retain input and history, recover after retry", async function () {
    this.timeout(30 * 60_000);
    const prepared = await prepareSSHLifecycle(CASE_MARKER, {
      apiType: "anthropic-messages",
      tunnelUsername: "tunnel",
    });
    provider = prepared.provider;
    const [workspaceA] = prepared.config.workspacePaths;
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    const historyBefore = (await getV4Messages()).length;

    // 429 must be injected truly and the network results verified; 401 cannot be used to replace current limiting coverage.
    const rateLimitStart = await getUpstreamRequestRecordCount();
    const rateLimitMarker = `${CASE_MARKER}_HTTP_429`;
    await sendV4PromptAndWaitAccepted(
      `${rateLimitMarker} please reply`,
      rateLimitMarker,
      `${CASE_MARKER}: Rate-limited round was not accepted`,
    );
    const rateLimitQuery = {
      lastUserMessageIncludes: [rateLimitMarker],
      excludes: ["Generate a concise title"],
    };
    await waitForUpstreamRequest(
      rateLimitQuery,
      `${CASE_MARKER}: Rate-limited request did not arrive`,
      60_000,
      {
        afterIndex: rateLimitStart - 1,
      },
    );
    let recoveredAutomatically = false;
    await browser.waitUntil(
      async () => {
        recoveredAutomatically = (await getV4Messages("assistant")).some((message) =>
          message.text.includes("R3_FAULTS_429_RECOVERED"),
        );
        return (
          recoveredAutomatically ||
          ((await getV4ConversationState()).state === "idle" &&
            /429|限流|rate.?limit/iu.test(await readVisibleErrorText()))
        );
      },
      {
        timeout: 90_000,
        timeoutMsg: `${CASE_MARKER}: 429 neither recovered nor produced a visible error`,
      },
    );
    if (!recoveredAutomatically) {
      const retried429 = await clickRetryIfPresent();
      if (!retried429)
        await sendV4PromptAndWaitAccepted(
          `${rateLimitMarker} please reply`,
          rateLimitMarker,
          `${CASE_MARKER}: Resend after rate limiting was not accepted`,
        );
      facts.rateLimitRecovery = retried429 ? "ui-retry" : "explicit-resend";
    } else {
      facts.rateLimitRecovery = "agent-auto-retry";
    }
    await waitForV4AssistantMessageContaining("R3_FAULTS_429_RECOVERED", 90_000);
    await waitForV4ConversationState(
      (state) => state.taskId === taskA.taskId && state.state === "idle",
      `${CASE_MARKER}: Rate-limit recovery did not complete`,
      60_000,
    );
    const rateLimitEvidence = await getUpstreamRequestEvidence(rateLimitQuery, {
      afterIndex: rateLimitStart - 1,
    });
    expect(rateLimitEvidence.map((record) => record.statusCode)).toEqual([429, 200]);
    expect(rateLimitEvidence.map((record) => record.fixtureId)).toEqual([
      "r3-faults-http-429-once",
      "r3-faults-http-429-recover",
    ]);
    facts.http429 = rateLimitEvidence.map(({ fixtureId, statusCode, status }) => ({
      fixtureId,
      statusCode,
      status,
    }));

    // 1. 401 authentication error (automatic retry is not possible): the error is clear, the status returns to non-running, and user input and history are retained.
    //    (429 was automatically retried and recovered by the Agent's model retry strategy in the first round of actual testing, which is a legal behavior and is recorded in facts.)
    const rateStart = await getUpstreamRequestRecordCount();
    const ratePrompt = `${CASE_MARKER}_RATE please reply`;
    await sendV4PromptAndWaitAccepted(
      ratePrompt,
      `${CASE_MARKER}_RATE`,
      `${CASE_MARKER}: Authentication-failure round was not accepted`,
    );
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_RATE`] },
      `${CASE_MARKER}: 429 request did not reach replay`,
      60_000,
      { afterIndex: rateStart - 1 },
    );
    await waitForV4Pane(
      (s) => !s.canStop,
      `${CASE_MARKER}: Still showed running after the 429`,
      90_000,
    );
    await browser.waitUntil(async () => /鉴权|认证|401|auth/iu.test(await readVisibleErrorText()), {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: 401 did not show a real authentication error`,
    });
    const rateState = await getV4ConversationState();
    const rateError = await readVisibleErrorText();
    facts.rateLimit = {
      state: rateState.state,
      runtimeStatus: rateState.runtimeStatus,
      visibleError: rateError,
    };
    expect(rateState.state).not.toBe("streaming");
    await waitForV4UserMessageContaining(`${CASE_MARKER}_RATE`);
    expect((await getV4Messages()).length).toBeGreaterThanOrEqual(historyBefore + 1);
    const timeline = await browser.execute(() => document.body?.innerText ?? "");
    expect(timeline).not.toContain("R3_FAULTS_RATE_RECOVERED");
    expect(
      rateError.length +
        (timeline.match(/鉴权|认证|401|失败|错误|error|unauthorized/iu)?.length ?? 0),
    ).toBeGreaterThan(0);

    // Retry: Prioritize the retry entry of the UI, otherwise resend the same input; the second hit restores the fixture.
    const retryStart = await getUpstreamRequestRecordCount();
    const retried = await clickRetryIfPresent();
    facts.rateRetryVia = retried ? "v4-retry" : "resend";
    if (!retried) await sendV4Prompt(ratePrompt);
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_RATE`] },
      `${CASE_MARKER}: Retry request did not reach replay`,
      60_000,
      { afterIndex: retryStart - 1 },
    );
    await waitForV4AssistantMessageContaining("R3_FAULTS_RATE_RECOVERED", 90_000);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle",
      `${CASE_MARKER}: Did not return to idle after retry`,
      60_000,
    );

    // 2. truncated stream: The connection is destroyed after part of the text, and cannot be falsely completed or permanently running.
    const truncStart = await getUpstreamRequestRecordCount();
    const truncPrompt = `${CASE_MARKER}_TRUNC please reply`;
    await sendV4PromptAndWaitAccepted(
      truncPrompt,
      `${CASE_MARKER}_TRUNC`,
      `${CASE_MARKER}: Truncated-stream round was not accepted`,
    );
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_TRUNC`] },
      `${CASE_MARKER}: truncated request did not reach replay`,
      60_000,
      { afterIndex: truncStart - 1 },
    );
    await waitForV4AssistantMessageContaining("R3_FAULTS_TRUNC_PARTIAL", 60_000);
    await waitForV4Pane(
      (s) => !s.canStop,
      `${CASE_MARKER}: Still showed running after the truncated stream`,
      120_000,
    );
    const truncQuery = {
      lastUserMessageIncludes: [`${CASE_MARKER}_TRUNC`],
      excludes: ["Generate a concise title"],
    };
    await browser.waitUntil(
      async () =>
        (await getUpstreamRequestEvidence(truncQuery, { afterIndex: truncStart - 1 })).some(
          (record) => record.fixtureId === "r3-faults-truncated-once" && record.status === "error",
        ),
      {
        timeout: 10_000,
        timeoutMsg: `${CASE_MARKER}: Replay did not actually destroy the response stream; business interruption behavior cannot be judged from this`,
      },
    );
    facts.truncatedInjection = (
      await getUpstreamRequestEvidence(truncQuery, { afterIndex: truncStart - 1 })
    ).map(({ fixtureId, status, statusCode }) => ({ fixtureId, status, statusCode }));
    facts.truncatedStateBeforeRecoveryCheck = await getV4ConversationState();
    await browser.waitUntil(
      async () => {
        const recovered = (await getV4Messages("assistant")).some((message) =>
          message.text.includes("R3_FAULTS_TRUNC_RECOVERED"),
        );
        return (
          recovered ||
          /中断|截断|interrupt|truncat|失败|错误|error|重试|retry/iu.test(
            await readVisibleErrorText(),
          )
        );
      },
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Truncated stream did not recover and produced no real error; completed cannot be faked`,
      },
    );
    const truncState = await getV4ConversationState();
    const truncError = await readVisibleErrorText();
    const truncTimeline = await browser.execute(() => document.body?.innerText ?? "");
    facts.truncated = {
      state: truncState.state,
      runtimeStatus: truncState.runtimeStatus,
      visibleError: truncError,
      partialTextShown: truncTimeline.includes("R3_FAULTS_TRUNC_PARTIAL"),
      recoveredTextShownBeforeRetry: truncTimeline.includes("R3_FAULTS_TRUNC_RECOVERED"),
    };
    await waitForV4UserMessageContaining(`${CASE_MARKER}_TRUNC`);
    // The truncated stream may be automatically restored by Agent network retries (legal), or it may stop with a clear error and wait for the user to retry; both are logged.
    if (!truncTimeline.includes("R3_FAULTS_TRUNC_RECOVERED")) {
      expect(
        truncError.length +
          (truncTimeline.match(/中断|interrupt|失败|错误|error|重试|retry/iu)?.length ?? 0),
      ).toBeGreaterThan(0);
      const retry2Start = await getUpstreamRequestRecordCount();
      const retried2 = await clickRetryIfPresent();
      facts.truncRetryVia = retried2 ? "v4-retry" : "resend";
      if (!retried2) await sendV4Prompt(truncPrompt);
      await waitForUpstreamRequest(
        { lastUserMessageIncludes: [`${CASE_MARKER}_TRUNC`] },
        `${CASE_MARKER}: truncated retry did not reach replay`,
        60_000,
        { afterIndex: retry2Start - 1 },
      );
    } else {
      facts.truncRetryVia = "agent-auto-retry";
    }
    await waitForV4AssistantMessageContaining("R3_FAULTS_TRUNC_RECOVERED", 90_000);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle",
      `${CASE_MARKER}: Did not return to idle after the truncated retry`,
      60_000,
    );
    // History retention: First launch, 429 input, and truncated input are all still in the same task.
    const userMessages = (await getV4Messages("user")).map((message) => message.text ?? "");
    facts.userMessages = userMessages.map((text) => text.slice(0, 40));
    expect(userMessages.some((text) => text.includes(taskA.firstPrompt))).toBe(true);
    expect(userMessages.some((text) => text.includes(`${CASE_MARKER}_RATE`))).toBe(true);
    expect(userMessages.some((text) => text.includes(`${CASE_MARKER}_TRUNC`))).toBe(true);
  });
});
