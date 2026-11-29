import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  assertUpstreamRequestCapture,
  assertUpstreamThoughtLevelCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
  UPSTREAM_MODEL,
  UPSTREAM_SECONDARY_MODEL,
  UPSTREAM_SECONDARY_THOUGHT_LEVEL,
  UPSTREAM_THOUGHT_LEVEL,
  ensureUpstreamModelForE2E,
  getUpstreamThoughtLevelLabels,
  getSelectedUpstreamModelLabel,
  getSelectedUpstreamThoughtLevelLabel,
  selectUpstreamModelById,
  selectUpstreamThoughtLevelValue,
  waitForUpstreamModelSelected,
} from "#e2e/helpers/upstream-provider";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  getV4ConversationState,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { forkV4AssistantContaining as clickForkButtonForAssistantContaining } from "#e2e/helpers/v4-message-actions";
import { editV4UserMessageContaining as editUserMessageContaining } from "#e2e/helpers/v4-message-actions";

const MODEL_SWITCH_EDIT_FORK_TIMEOUT_MS = 180000;
// The CJK guard title below matches the zh-CN locale resource; keep it byte-identical.
const MODEL_SWITCH_GUARD_TITLE_ZH = "需要压缩上下文后再切换模型";
const MODEL_SWITCH_GUARD_TITLE_EN = "Compress context before switching models";

describe("Model switching after session area completed Edit/Fork E2E", () => {
  before(async function () {
    this.timeout(MODEL_SWITCH_EDIT_FORK_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
  });

  afterEach(async () => {
    await stopIfBusy();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After completed, switch to secondary and then edit/fork. Subsequent requests should use secondary configuration.", async function () {
    this.timeout(MODEL_SWITCH_EDIT_FORK_TIMEOUT_MS);

    const runId = Date.now();

    await startNewTaskWithPrimaryConfig();
    const editSourceMarker = `E2E_MODEL_SWITCH_EDIT_SOURCE_${runId}`;
    const editRerunMarker = `E2E_MODEL_SWITCH_EDIT_RERUN_${runId}`;
    await sendV4Prompt(simpleReplyPrompt(editSourceMarker));
    await waitForV4ComposerText(
      "",
      "model switch edit: composer input was not cleared after the source send",
    );
    await waitForV4UserMessageContaining(editSourceMarker);
    assertPrimaryConfig(await waitForUpstreamNetworkCapture(editSourceMarker), editSourceMarker);
    await waitForCompletedAssistant("model switch edit: source did not complete");

    await switchToSecondaryConfig();
    await editUserMessageContaining(editSourceMarker, simpleReplyPrompt(editRerunMarker));
    await waitForV4ComposerText(
      "",
      "model switch edit: composer input was not cleared after submitting the rerun",
    );
    await waitForV4UserMessageContaining(editRerunMarker);
    assertSecondaryConfig(await waitForUpstreamNetworkCapture(editRerunMarker), editRerunMarker);
    await waitForCompletedAssistant("model switch edit: rerun did not complete");

    await startNewTaskWithPrimaryConfig();
    const forkSourceMarker = `E2E_MODEL_SWITCH_FORK_SOURCE_${runId}`;
    const forkFollowupMarker = `E2E_MODEL_SWITCH_FORK_FOLLOWUP_${runId}`;
    await sendV4Prompt(simpleReplyPrompt(forkSourceMarker));
    await waitForV4ComposerText(
      "",
      "model switch fork: composer input was not cleared after the source send",
    );
    await waitForV4UserMessageContaining(forkSourceMarker);
    const sourceSnapshot = await waitForV4ConversationState(
      (snapshot) => Boolean(snapshot.sessionId || snapshot.taskId),
      "model switch fork: source did not create a session",
      30000,
    );
    assertPrimaryConfig(await waitForUpstreamNetworkCapture(forkSourceMarker), forkSourceMarker);
    await waitForCompletedAssistant("model switch fork: source did not complete");

    await switchToSecondaryConfig();
    await clickForkButtonForAssistantContaining(E2E_REPLY_TOKEN);
    const sourceSessionId = sourceSnapshot.sessionId || sourceSnapshot.taskId;
    const forkedSnapshot = await waitForV4ConversationState(
      (snapshot) =>
        Boolean(snapshot.sessionId || snapshot.taskId) &&
        (snapshot.sessionId || snapshot.taskId) !== sourceSessionId,
      "model switch fork: did not switch to the derived session after clicking fork",
      30000,
    );
    expect(forkedSnapshot.queueCount).toBe(0);
    const forkedSessionId = forkedSnapshot.sessionId || forkedSnapshot.taskId;
    expect(forkedSessionId).toBeTruthy();
    await waitForV4ConversationState(
      (snapshot) =>
        (snapshot.sessionId || snapshot.taskId) === forkedSessionId &&
        snapshot.state === "idle" &&
        snapshot.runtimeStatus !== "restoring",
      "model switch fork: derived session did not finish restoring",
      60000,
    );
    await expectToolbarConfig(UPSTREAM_SECONDARY_MODEL, UPSTREAM_SECONDARY_THOUGHT_LEVEL);

    await sendV4Prompt(simpleReplyPrompt(forkFollowupMarker));
    await waitForV4ComposerText(
      "",
      "model switch fork: composer input was not cleared after the followup send",
    );
    await waitForV4UserMessageContaining(forkFollowupMarker);
    assertSecondaryConfig(
      await waitForUpstreamNetworkCapture(forkFollowupMarker),
      forkFollowupMarker,
    );
    await waitForCompletedAssistant("model switch fork: followup did not complete");
  });
});

async function startNewTaskWithPrimaryConfig() {
  await startNewV4Draft();
  await selectUpstreamModelById(UPSTREAM_MODEL);
  if (UPSTREAM_THOUGHT_LEVEL) {
    await selectUpstreamThoughtLevelValue(UPSTREAM_THOUGHT_LEVEL);
  }
  await expectToolbarConfig(UPSTREAM_MODEL, UPSTREAM_THOUGHT_LEVEL);
}

async function switchToSecondaryConfig() {
  await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL, {
    afterModelItemClick: () =>
      confirmModelSwitchCompressionDialogIfPresent(UPSTREAM_SECONDARY_MODEL),
  });
  await selectUpstreamThoughtLevelValue(UPSTREAM_SECONDARY_THOUGHT_LEVEL);
  await expectToolbarConfig(UPSTREAM_SECONDARY_MODEL, UPSTREAM_SECONDARY_THOUGHT_LEVEL);
}

async function confirmModelSwitchCompressionDialogIfPresent(modelId: string) {
  // Bugfix: completed guard will pop up asynchronously when the history is switched to the small context model; P0-10 does not verify the guard itself.
  // But the confirmation must be taken over, otherwise the "latest model configuration" assertion of edit/fork will stop in the pending switch state.
  const hasDialog = await waitForModelSwitchCompressionDialog(250).catch(() => false);
  if (!hasDialog) {
    return false;
  }

  await confirmModelSwitchCompressionDialog();
  await waitForV4ConversationState(
    (snapshot) => !snapshot.modelSwitchPending,
    `model ${modelId} guard pending state did not end after compression and switch`,
    120000,
  );
  await waitForUpstreamModelSelected(modelId);
  return true;
}

async function confirmModelSwitchCompressionDialog() {
  await waitForModelSwitchCompressionDialog(15000);

  const clicked = await browser.execute(() => {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]') ?? document.body;
    const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button"));
    const confirmButton = buttons.find((button) => {
      const text = button.innerText.replace(/\s+/g, " ").trim();
      return (
        text === "压缩" ||
        text === "继续" ||
        text === "Compress" ||
        text === "Continue" ||
        text.includes("压缩")
      );
    });
    confirmButton?.click();
    return Boolean(confirmButton);
  });
  expect(clicked).toBe(true);
}

async function waitForModelSwitchCompressionDialog(timeout: number) {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (titleZh, titleEn) => {
          const bodyText = document.body.innerText;
          return bodyText.includes(titleZh) || bodyText.includes(titleEn);
        },
        MODEL_SWITCH_GUARD_TITLE_ZH,
        MODEL_SWITCH_GUARD_TITLE_EN,
      ),
    {
      timeout,
      timeoutMsg: "context-compression confirmation dialog before the model switch did not appear",
    },
  );
  return true;
}

function simpleReplyPrompt(marker: string) {
  return `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
}

async function waitForCompletedAssistant(timeoutMsg: string) {
  await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
  await waitForV4ConversationState(
    (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
    timeoutMsg,
    90000,
  );
}

async function expectToolbarConfig(model: string, thoughtLevel: string) {
  const modelLabel = await getSelectedUpstreamModelLabel();
  const acceptedModelValues = [`e2e-upstream/${model}`, `custom:e2e-upstream:${model}`, model];
  if (modelLabel.currentValue) {
    expect(acceptedModelValues).toContain(modelLabel.currentValue);
  } else {
    expect(Object.values(modelLabel).join("\n")).toContain(model);
  }

  if (!thoughtLevel) {
    return;
  }

  const thoughtLabel = await getSelectedUpstreamThoughtLevelLabel();
  const labelCandidates = Object.values(thoughtLabel)
    .map((value) => value.replace(/\s+/g, " ").trim().toLowerCase())
    .filter(Boolean);
  const expectedLabels = [thoughtLevel, ...getUpstreamThoughtLevelLabels(thoughtLevel)].map(
    (label) => label.replace(/\s+/g, " ").trim().toLowerCase(),
  );
  const matchedThoughtLevel = labelCandidates.some((label) =>
    expectedLabels.some(
      (expectedLabel) => label === expectedLabel || label.includes(expectedLabel),
    ),
  );
  if (!matchedThoughtLevel) {
    throw new Error(
      `thought level did not exactly match ${thoughtLevel}: ${JSON.stringify({
        expectedLabels,
        thoughtLabel,
      })}`,
    );
  }
}

function assertPrimaryConfig(
  record: Awaited<ReturnType<typeof waitForUpstreamNetworkCapture>>,
  expectedText: string,
) {
  assertUpstreamRequestCapture(record, {
    expectedText,
    model: UPSTREAM_MODEL,
  });
  if (UPSTREAM_THOUGHT_LEVEL) {
    assertUpstreamThoughtLevelCapture(record, UPSTREAM_THOUGHT_LEVEL);
  }
}

function assertSecondaryConfig(
  record: Awaited<ReturnType<typeof waitForUpstreamNetworkCapture>>,
  expectedText: string,
) {
  assertUpstreamRequestCapture(record, {
    expectedText,
    model: UPSTREAM_SECONDARY_MODEL,
  });
  assertUpstreamThoughtLevelCapture(record, UPSTREAM_SECONDARY_THOUGHT_LEVEL);
}

async function stopIfBusy() {
  const snapshot = await getV4ConversationState().catch(() => null);
  if (snapshot?.state !== "streaming") {
    return;
  }
  await clickV4Stop().catch(() => undefined);
  await waitForV4ConversationState(
    (candidate) => candidate.state !== "streaming",
    "did not exit streaming after the afterEach stop",
    30000,
  ).catch(() => undefined);
}
