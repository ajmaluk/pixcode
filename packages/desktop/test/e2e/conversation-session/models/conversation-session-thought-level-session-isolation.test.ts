import { TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import { clearAppData, setInputValueByTestIdDom } from "#e2e/helpers/desktop-app";
import {
  assertUpstreamRequestCapture,
  assertUpstreamThoughtLevelCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import { UPSTREAM_MODEL, UPSTREAM_PROVIDER_ID } from "#e2e/helpers/upstream-provider";
import {
  getV4ModelConfig,
  getV4ComposerText,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  switchV4Model,
  waitForV4ComposerSelectionReady,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import { isV4TurnCompleted } from "#e2e/helpers/v4-turn-completion";

// Reason for fix: formal admission prohibits relying on the entire set of legacy conversation-session helpers;
// This case only needs to stabilize the reply text, so keep the constants inside the case to avoid reintroducing the old test stack.
const A_SEED_REPLY = "I55_A_SEED_DONE";
const B_SEED_REPLY = "I55_B_SEED_DONE";
const B_FOLLOW_REPLY = "I55_B_FOLLOW_DONE";
const A_FOLLOW_REPLY = "I55_A_FOLLOW_DONE";
const INITIAL_THOUGHT_LEVEL = "high";
const SESSION_A_THOUGHT_LEVEL = "max";

describe("Deep Thoughts on Session Area Session Isolation E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("I55: After only modifying A's thinking depth, B's thinking depth should not change.", async function () {
    this.timeout(260000);

    // Reason for repair: V4 vertical cut has deleted legacy `chat-input` and ChatView state projection; continue to call
    // `prepareConversationE2E()` will time out before the business step and generate misleading CDP errors during the teardown phase.
    await prepareV4ConversationE2E();

    // Reason for fix: Provider initialization only writes the high preference, and there is no guarantee that the V4 draft has absorbed this configuration;
    // Direct initialization may inherit the max of the previous round, resulting in false positives when the use case constructs the I55 pre-state.
    // Here, the catalog's confirmed A/B=high pre-state is explicitly established, and the action to be tested still only has the subsequent A→max.
    // Bug root cause: draft DOM will appear first, and the prewarm binding in the pane may still be created; at this time, switch to the configuration immediately
    // And click send, it will hit the binding replacement. The UI has optimistic input but the Agent cannot receive sendText.
    await waitForV4ComposerSelectionReady();
    await selectSharedModelAndThought(INITIAL_THOUGHT_LEVEL);
    const runId = Date.now();
    const promptASeed = buildPrompt(`E2E_THOUGHT_LEVEL_SESSION_ISOLATION_A_SEED_${runId}`);
    const sessionA = await sendPromptAndAssertThought(
      promptASeed,
      INITIAL_THOUGHT_LEVEL,
      A_SEED_REPLY,
      "A first turn did not complete",
    );

    await startNewV4Draft();
    await waitForV4ComposerSelectionReady();
    await selectSharedModelAndThought(INITIAL_THOUGHT_LEVEL);
    const promptBSeed = buildPrompt(`E2E_THOUGHT_LEVEL_SESSION_ISOLATION_B_SEED_${runId}`);
    const sessionB = await sendPromptAndAssertThought(
      promptBSeed,
      INITIAL_THOUGHT_LEVEL,
      B_SEED_REPLY,
      "B first turn did not complete",
    );
    expect(sessionB).not.toBe(sessionA);

    await selectV4TaskById(sessionA);
    await assertSelectedSharedModelAndThought(INITIAL_THOUGHT_LEVEL);
    // Empty Composer does not persist the selection change; the isolation scene needs to retain a non-empty draft to verify A's selection recovery.
    const promptAFollow = buildPrompt(`E2E_THOUGHT_LEVEL_SESSION_ISOLATION_A_FOLLOW_${runId}`);
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, promptAFollow);
    await selectSharedModelAndThought(SESSION_A_THOUGHT_LEVEL);

    await selectV4TaskById(sessionB);
    await assertSelectedSharedModelAndThought(INITIAL_THOUGHT_LEVEL);
    const promptBFollow = buildPrompt(`E2E_THOUGHT_LEVEL_SESSION_ISOLATION_B_FOLLOW_${runId}`);
    await sendPromptAndAssertThought(
      promptBFollow,
      INITIAL_THOUGHT_LEVEL,
      B_FOLLOW_REPLY,
      "B follow-up did not complete",
    );

    await selectV4TaskById(sessionA);
    await assertSelectedSharedModelAndThought(SESSION_A_THOUGHT_LEVEL);
    expect(await getV4ComposerText()).toBe(promptAFollow);
    await sendPromptAndAssertThought(
      promptAFollow,
      SESSION_A_THOUGHT_LEVEL,
      A_FOLLOW_REPLY,
      "A follow-up did not complete",
    );
  });
});

function buildPrompt(marker: string) {
  return `${marker}: Return the deterministic fixture reply for this marker.`;
}

async function selectSharedModelAndThought(thoughtLevel: string) {
  await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL, thoughtLevel);
  await assertSelectedSharedModelAndThought(thoughtLevel);
}

async function sendPromptAndAssertThought(
  prompt: string,
  thoughtLevel: string,
  expectedAssistantReply: string,
  timeoutMsg: string,
) {
  const marker = prompt.split(":")[0] ?? prompt;
  await sendV4Prompt(prompt);
  const record = await waitForUpstreamNetworkCapture(marker);
  assertUpstreamRequestCapture(record, {
    expectedText: prompt,
    model: UPSTREAM_MODEL,
  });
  assertUpstreamThoughtLevelCapture(record, thoughtLevel);
  return waitForCompletedSession(expectedAssistantReply, timeoutMsg);
}

async function assertSelectedSharedModelAndThought(thoughtLevel: string) {
  let latest = await getV4ModelConfig();
  await browser.waitUntil(
    async () => {
      latest = await getV4ModelConfig();
      return (
        latest.provider === UPSTREAM_PROVIDER_ID &&
        latest.model === UPSTREAM_MODEL &&
        latest.thought === thoughtLevel
      );
    },
    {
      timeout: 30000,
      timeoutMsg: `v4 model config is not the expected value: ${JSON.stringify({
        expected: {
          model: UPSTREAM_MODEL,
          provider: UPSTREAM_PROVIDER_ID,
          thought: thoughtLevel,
        },
        latest,
      })}`,
    },
  );
}

async function waitForCompletedSession(expectedAssistantReply: string, timeoutMsg: string) {
  const snapshot = await waitForV4Pane(
    (candidate) => isV4TurnCompleted(candidate, expectedAssistantReply),
    timeoutMsg,
    90000,
  );
  if (!snapshot.sessionId || snapshot.sessionId === "draft") {
    throw new Error(`${timeoutMsg}: sessionId missing`);
  }
  return snapshot.sessionId;
}
