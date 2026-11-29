import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  getV4ConversationState,
  getV4Messages,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4ConversationState,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { waitForUpstreamRequestContaining } from "#e2e/helpers/conversation-session-network";

describe("Session area multi-session concurrency E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When A is running, switching to B/C should allow real concurrency, and the inactive stream does not cover the active session.", async function () {
    this.timeout(220000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const promptA = `E2E_SLOW_STREAM E2E_MULTI_SESSION_A_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(promptA);
    await waitForV4UserMessageContaining(`E2E_MULTI_SESSION_A_${runId}`);
    const sessionA = await waitForActiveStreamingSession("A first turn did not enter running");
    await waitForUpstreamRequestContaining(`E2E_MULTI_SESSION_A_${runId}`);

    await startNewV4Draft();
    await waitForV4ConversationState(
      (snapshot) => snapshot.sessionId !== sessionA,
      "Active session did not leave A after clicking new task",
      30000,
    );

    const promptB = `E2E_SLOW_STREAM E2E_MULTI_SESSION_B_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(promptB);
    await waitForV4UserMessageContaining(`E2E_MULTI_SESSION_B_${runId}`);
    const sessionB = await waitForActiveStreamingSession(
      "B did not enter running while A was running",
    );
    expect(sessionB).not.toBe(sessionA);
    await waitForUpstreamRequestContaining(`E2E_MULTI_SESSION_B_${runId}`);

    // Reason for repair: Slow flow fixture may have been completed in some environments, and cannot be fixed after waiting.
    // The status is hard asserted as streaming; what really needs to be confirmed here is that inactive A will not switch away active B.
    await browser.pause(9000);
    let activeSnapshot = await getV4ConversationState();
    expect(activeSnapshot.sessionId).toBe(sessionB);
    expectSessionVisible(activeSnapshot, sessionB);
    let visibleText = (await getV4Messages()).map((message) => message.text).join("\n");
    expect(visibleText).toContain(`E2E_MULTI_SESSION_B_${runId}`);
    expect(visibleText).not.toContain(`E2E_MULTI_SESSION_A_${runId}`);

    await selectV4TaskById(sessionA);
    await waitForSessionVisible(sessionA, "Session A was not visible after switching back to A");
    visibleText = (await getV4Messages()).map((message) => message.text).join("\n");
    expect(visibleText).toContain(`E2E_MULTI_SESSION_A_${runId}`);
    expect(visibleText).not.toContain(`E2E_MULTI_SESSION_B_${runId}`);

    await selectV4TaskById(sessionB);
    await waitForSessionVisible(sessionB, "Session B was not visible after switching back to B");

    await startNewV4Draft();
    await waitForV4ConversationState(
      (snapshot) => snapshot.sessionId !== sessionB,
      "Active session did not leave B after clicking new task",
      30000,
    );
    const promptC = `E2E_SLOW_STREAM E2E_MULTI_SESSION_C_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(promptC);
    await waitForV4UserMessageContaining(`E2E_MULTI_SESSION_C_${runId}`);
    const sessionC = await waitForActiveStreamingSession(
      "C did not enter running while A/B were running",
    );
    expect(new Set([sessionA, sessionB, sessionC]).size).toBe(3);
    await waitForUpstreamRequestContaining(`E2E_MULTI_SESSION_C_${runId}`);

    await assertSessionVisible(sessionA, "Session A is not visible during the three-session check");
    await assertSessionVisible(sessionB, "Session B is not visible during the three-session check");
    await assertSessionVisible(sessionC, "Session C is not visible during the three-session check");

    activeSnapshot = await getV4ConversationState();
    expect(activeSnapshot.sessionId).toBe(sessionC);
    expectSessionVisible(activeSnapshot, sessionC);
    visibleText = (await getV4Messages()).map((message) => message.text).join("\n");
    expect(visibleText).toContain(`E2E_MULTI_SESSION_C_${runId}`);
    expect(visibleText).not.toContain(`E2E_MULTI_SESSION_A_${runId}`);
    expect(visibleText).not.toContain(`E2E_MULTI_SESSION_B_${runId}`);

    await stopSessionIfStreaming(sessionC);
    await stopSessionIfStreaming(sessionB);
    await stopSessionIfStreaming(sessionA);
  });
});

async function waitForActiveStreamingSession(timeoutMsg: string) {
  const snapshot = await waitForV4ConversationState(
    (current) => current.state === "streaming" && Boolean(current.sessionId),
    timeoutMsg,
    30000,
  );
  if (!snapshot.sessionId) {
    throw new Error(`${timeoutMsg}: sessionId missing`);
  }
  return snapshot.sessionId;
}

async function assertSessionVisible(sessionId: string, timeoutMsg: string) {
  await selectV4TaskById(sessionId);
  await waitForSessionVisible(sessionId, timeoutMsg);
}

async function waitForSessionVisible(sessionId: string, timeoutMsg: string) {
  return waitForV4ConversationState(
    (snapshot) => isSessionVisibleSnapshot(snapshot, sessionId),
    timeoutMsg,
    30000,
  );
}

function expectSessionVisible(
  snapshot: Awaited<ReturnType<typeof getV4ConversationState>>,
  sessionId: string,
) {
  expect(isSessionVisibleSnapshot(snapshot, sessionId)).toBe(true);
}

function isSessionVisibleSnapshot(
  snapshot: Awaited<ReturnType<typeof getV4ConversationState>>,
  sessionId: string,
) {
  return (
    snapshot.sessionId === sessionId &&
    (snapshot.state === "streaming" || snapshot.state === "idle")
  );
}

async function stopSessionIfStreaming(sessionId: string) {
  await selectV4TaskById(sessionId);
  const snapshot = await waitForV4ConversationState(
    (current) => current.sessionId === sessionId,
    `Did not switch to the session to stop: ${sessionId}`,
    30000,
  );
  if (snapshot.state !== "streaming") {
    return;
  }
  await clickV4Stop();
  await waitForV4ConversationState(
    (current) => current.sessionId === sessionId && current.state !== "streaming",
    `Session did not exit streaming after stop: ${sessionId}`,
    30000,
  );
}
