import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  assertUpstreamRequestCapture,
  assertUpstreamThoughtLevelCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
  UPSTREAM_PROVIDER_ID,
  UPSTREAM_SECONDARY_MODEL,
  UPSTREAM_SECONDARY_THOUGHT_LEVEL,
  ensureUpstreamModelForE2E,
  getUpstreamProviderModelValues,
  getUpstreamThoughtLevelLabels,
  getSelectedUpstreamModelLabel,
  getSelectedUpstreamThoughtLevelLabel,
  selectUpstreamModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  E2E_REPLY_TOKEN,
  getV4Messages,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4ComposerText,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_READSTATE_MODEL_ISOLATION";

describe("Session area readState does not overwrite historical session model E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("I67: After the new draft is hydrated, switch back to the non-first model session, and continued requests will still use this session model.", async function () {
    this.timeout(220000);

    await prepareV4ConversationE2E();
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
    await waitForEmptyDraft();

    await selectSecondaryConfig();

    const runId = Date.now();
    const firstPrompt = buildPrompt(`${CASE_MARKER}_FIRST_${runId}`);
    await sendPromptAndAssertSecondaryConfig(firstPrompt, "readState isolation first turn");
    const sessionId = await waitForIdleSession("readState isolation first turn did not complete");

    await startNewV4Draft();
    await waitForEmptyDraft();

    await selectV4TaskById(sessionId);
    await waitForSessionVisible(
      sessionId,
      "did not return to idle after switching back to the old session",
    );
    await assertSelectedSecondaryConfig();

    const followPrompt = buildPrompt(`${CASE_MARKER}_FOLLOW_${runId}`);
    await sendPromptAndAssertSecondaryConfig(followPrompt, "readState isolation follow-up");
    await waitForIdleSession("readState isolation follow-up did not complete");
  });
});

function buildPrompt(marker: string) {
  return `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
}

async function selectSecondaryConfig() {
  await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL, {
    includePlainModelFallback: false,
    providerId: UPSTREAM_PROVIDER_ID,
  });
  await selectUpstreamThoughtLevelValue(UPSTREAM_SECONDARY_THOUGHT_LEVEL);
  await assertSelectedSecondaryConfig();
}

async function sendPromptAndAssertSecondaryConfig(prompt: string, label: string) {
  const marker = prompt.split(":")[0] ?? prompt;
  await sendV4Prompt(prompt);
  await waitForV4ComposerText("", `${label} composer input was not cleared after sending`);
  await waitForV4UserMessageContaining(marker);
  const record = await waitForUpstreamNetworkCapture(marker);
  assertUpstreamRequestCapture(record, {
    expectedText: prompt,
    model: UPSTREAM_SECONDARY_MODEL,
  });
  if (UPSTREAM_SECONDARY_THOUGHT_LEVEL) {
    assertUpstreamThoughtLevelCapture(record, UPSTREAM_SECONDARY_THOUGHT_LEVEL);
  }
}

async function assertSelectedSecondaryConfig() {
  const modelLabel = await getSelectedUpstreamModelLabel();
  const acceptedModelValues = getUpstreamProviderModelValues(UPSTREAM_SECONDARY_MODEL, {
    includePlainModelFallback: false,
    providerId: UPSTREAM_PROVIDER_ID,
  });
  const modelSelected =
    acceptedModelValues.includes(modelLabel.currentValue) ||
    modelLabel.text.includes(UPSTREAM_SECONDARY_MODEL) ||
    modelLabel.title.includes(UPSTREAM_SECONDARY_MODEL);
  if (!modelSelected) {
    throw new Error(
      `current model is not the secondary model of the readState isolation case: ${JSON.stringify({
        acceptedModelValues,
        model: UPSTREAM_SECONDARY_MODEL,
        modelLabel,
      })}`,
    );
  }

  if (!UPSTREAM_SECONDARY_THOUGHT_LEVEL) {
    return;
  }
  const thoughtLabel = await getSelectedUpstreamThoughtLevelLabel();
  const acceptedThoughtValues = [
    UPSTREAM_SECONDARY_THOUGHT_LEVEL,
    ...getUpstreamThoughtLevelLabels(UPSTREAM_SECONDARY_THOUGHT_LEVEL),
  ].map((value) => value.toLowerCase());
  const currentThoughtCandidates = [
    thoughtLabel.currentValue,
    thoughtLabel.ariaLabel,
    thoughtLabel.text,
    thoughtLabel.title,
  ].map((value) => value.replace(/\s+/g, " ").trim().toLowerCase());
  if (!currentThoughtCandidates.some((candidate) => acceptedThoughtValues.includes(candidate))) {
    throw new Error(
      `current thought level is not the secondary config of the readState isolation case: ${JSON.stringify(
        {
          acceptedThoughtValues,
          thoughtLabel,
        },
      )}`,
    );
  }
}

async function waitForEmptyDraft() {
  await waitForV4ConversationState(
    (snapshot) =>
      snapshot.state === "idle" &&
      (snapshot.sessionId === null || snapshot.sessionId === "draft") &&
      (snapshot.taskId === null || snapshot.taskId === "draft") &&
      snapshot.queueCount === 0 &&
      !snapshot.modelSwitchPending,
    "did not enter an empty draft state",
    30000,
  );
}

async function waitForSessionVisible(sessionId: string, timeoutMsg: string) {
  await waitForV4ConversationState(
    (snapshot) => snapshot.sessionId === sessionId && snapshot.state === "idle",
    timeoutMsg,
    30000,
  );
}

async function waitForIdleSession(timeoutMsg: string) {
  const snapshot = await waitForV4ConversationState(
    (candidate) =>
      candidate.state === "idle" &&
      candidate.queueCount === 0 &&
      Boolean(candidate.sessionId) &&
      candidate.sessionId !== "draft",
    timeoutMsg,
    90000,
  );
  if (!snapshot.sessionId || snapshot.sessionId === "draft") {
    throw new Error(`${timeoutMsg}: sessionId missing`);
  }
  return snapshot.sessionId;
}

async function waitForV4UserMessageContaining(marker: string) {
  await browser.waitUntil(
    async () => (await getV4Messages("user")).some((message) => message.text.includes(marker)),
    {
      timeout: 20000,
      timeoutMsg: `no user message containing ${marker} found`,
    },
  );
}
