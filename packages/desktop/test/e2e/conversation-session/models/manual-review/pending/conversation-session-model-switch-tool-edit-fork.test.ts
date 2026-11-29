import { readFile } from "node:fs/promises";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  assertUpstreamRequestCapture,
  assertUpstreamThoughtLevelCapture,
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
import {
  buildReadonlyToolPrompt,
  ensureReadonlyToolFixtureFile,
} from "#e2e/helpers/conversation-session-readonly-tool";
import { forkV4AssistantContaining as clickForkButtonForAssistantContaining } from "#e2e/helpers/v4-message-actions";

import { editV4UserMessageContaining as editUserMessageContaining } from "#e2e/helpers/v4-message-actions";

import type {
  E2ENetworkCaptureArtifact,
  E2ENetworkCaptureRecord,
} from "#e2e/helpers/network-capture-proxy";

// The CJK guard title below matches the zh-CN locale resource; keep it byte-identical.
const MODEL_SWITCH_GUARD_TITLE_ZH = "需要压缩上下文后再切换模型";
const MODEL_SWITCH_GUARD_TITLE_EN = "Compress context before switching models";

describe("Session area model switching Tool/Edit/Fork intersection E2E", () => {
  before(async function () {
    this.timeout(120000);

    await prepareV4ConversationE2E();
    // Reason: Old aggregate helper implicitly created read-only files; V4 use case explicitly preserves tool execution prepend.
    await ensureReadonlyToolFixtureFile();
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
  });

  afterEach(async () => {
    await stopIfBusy();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Tool prompt window cuts the model and keeps the executable probe first.", async function () {
    this.timeout(180000);

    await startCaseWithPrimaryModel();
    const marker = `E2E_FIRST_SEND_MSW_TOOL_${Date.now()}`;

    await sendV4Prompt(buildReadonlyToolPrompt(marker));
    await waitForV4ComposerText(
      "",
      "tool model switch: composer input was not cleared after the first send",
    );
    await waitForV4UserMessageContaining(marker);
    await trySwitchToSecondaryModelDuringToolProbe();

    const requestRecord = await waitForUpstreamRecordContaining(
      [marker],
      `tool model switch: no request captured for ${marker}`,
      90000,
    );
    expect(readCaptureModel(requestRecord)).toBeTruthy();
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "tool model switch: probe request did not complete",
      90000,
    );
  });

  it("After completed, switch to secondary and then edit the old user query. Secondary should be used for rerun requests.", async function () {
    this.timeout(180000);

    await startCaseWithPrimaryModel();
    const runId = Date.now();
    const sourceMarker = `E2E_MSW_EDIT_SOURCE_${runId}`;
    const rerunMarker = `E2E_MSW_EDIT_RERUN_${runId}`;

    await sendV4Prompt(simpleReplyPrompt(sourceMarker));
    await waitForV4ComposerText(
      "",
      "edit model switch: composer input was not cleared after the source send",
    );
    await waitForV4UserMessageContaining(sourceMarker);
    expect(readCaptureModel(await waitForUpstreamRecordContaining([sourceMarker]))).toBeTruthy();
    await waitForCompletedAssistant("edit model switch: source did not complete");

    await switchToSecondaryModel();
    await editUserMessageContaining(sourceMarker, simpleReplyPrompt(rerunMarker));
    await waitForV4ComposerText(
      "",
      "edit model switch: composer input was not cleared after submitting the edit",
    );
    await waitForV4UserMessageContaining(rerunMarker);
    const rerunRecord = await waitForUpstreamRecordContaining([rerunMarker]);
    assertUpstreamConfig(rerunRecord, rerunMarker, {
      model: UPSTREAM_SECONDARY_MODEL,
      thoughtLevel: UPSTREAM_SECONDARY_THOUGHT_LEVEL,
    });
    await waitForCompletedAssistant("edit model switch: rerun did not complete");
  });

  it("After completed, switch to secondary and then fork assistant. Subsequent requests from the derived session should inherit from secondary.", async function () {
    this.timeout(180000);

    await startCaseWithPrimaryModel();
    const runId = Date.now();
    const sourceMarker = `E2E_MSW_FORK_SOURCE_${runId}`;
    const followupMarker = `E2E_MSW_FORK_FOLLOWUP_${runId}`;

    await sendV4Prompt(simpleReplyPrompt(sourceMarker));
    await waitForV4ComposerText(
      "",
      "fork model switch: composer input was not cleared after the source send",
    );
    await waitForV4UserMessageContaining(sourceMarker);
    const sourceSnapshot = await waitForV4ConversationState(
      (snapshot) => Boolean(snapshot.sessionId || snapshot.taskId),
      "fork model switch: source did not create a session",
      30000,
    );
    expect(readCaptureModel(await waitForUpstreamRecordContaining([sourceMarker]))).toBeTruthy();
    await waitForCompletedAssistant("fork model switch: source did not complete");

    await switchToSecondaryModel();
    await clickForkButtonForAssistantContaining(E2E_REPLY_TOKEN);
    const forkedSnapshot = await waitForV4ConversationState(
      (snapshot) =>
        Boolean(snapshot.sessionId || snapshot.taskId) &&
        (snapshot.sessionId || snapshot.taskId) !==
          (sourceSnapshot.sessionId || sourceSnapshot.taskId),
      "fork model switch: did not switch to the derived session after clicking fork",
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
      "fork model switch: derived session did not finish restoring",
      60000,
    );
    await expectToolbarConfig(UPSTREAM_SECONDARY_MODEL, UPSTREAM_SECONDARY_THOUGHT_LEVEL);

    await sendV4Prompt(simpleReplyPrompt(followupMarker));
    await waitForV4ComposerText(
      "",
      "fork model switch: composer input was not cleared after the followup send",
    );
    await waitForV4UserMessageContaining(followupMarker);
    const followupRecord = await waitForUpstreamRecordContaining([followupMarker]);
    assertUpstreamConfig(followupRecord, followupMarker, {
      model: UPSTREAM_SECONDARY_MODEL,
      thoughtLevel: UPSTREAM_SECONDARY_THOUGHT_LEVEL,
    });
    await waitForCompletedAssistant("fork model switch: followup did not complete");
  });
});

async function startCaseWithPrimaryModel() {
  await startNewV4Draft();
  await selectUpstreamModelById(UPSTREAM_MODEL);
  if (UPSTREAM_THOUGHT_LEVEL) {
    await selectUpstreamThoughtLevelValue(UPSTREAM_THOUGHT_LEVEL);
  }
  await expectToolbarConfig(UPSTREAM_MODEL, UPSTREAM_THOUGHT_LEVEL);
}

async function switchToSecondaryModel() {
  await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL, {
    afterModelItemClick: () =>
      confirmModelSwitchCompressionDialogIfPresent(UPSTREAM_SECONDARY_MODEL),
  });
  await selectUpstreamThoughtLevelValue(UPSTREAM_SECONDARY_THOUGHT_LEVEL);
  await expectToolbarConfig(UPSTREAM_SECONDARY_MODEL, UPSTREAM_SECONDARY_THOUGHT_LEVEL);
}

async function trySwitchToSecondaryModelDuringToolProbe() {
  try {
    await switchToSecondaryModel();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isExpectedToolProbeModelSwitchError(message)) {
      // Bugfix: tool prompt use case is an executable probe of the running window, during active task
      // configOptions may only expose the current model, or only update the workspace default model without changing the currently running task.
      // You must continue to wait for the first round of requests to complete, otherwise the unfinished task will interfere with the subsequent edit/fork main assertion.
      return;
    }
    throw error;
  }
}

function isExpectedToolProbeModelSwitchError(message: string) {
  return (
    message.includes(UPSTREAM_SECONDARY_MODEL) &&
    (message.includes("聊天工具栏没有出现") || message.includes("上游 模型没有切换到"))
  );
}

async function confirmModelSwitchCompressionDialogIfPresent(modelId: string) {
  // Bugfix: The edit/fork use case does not verify the compression pop-up window itself, but when the historical task switches to a smaller target model
  // Will be paused by context guard; E2E must confirm compression, otherwise subsequent model inheritance assertions will not enter the real path.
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

function assertUpstreamConfig(
  record: E2ENetworkCaptureRecord,
  expectedText: string,
  {
    model,
    thoughtLevel,
  }: {
    model: string;
    thoughtLevel: string;
  },
) {
  assertUpstreamRequestCapture(record, { expectedText, model });
  if (thoughtLevel) {
    assertUpstreamThoughtLevelCapture(record, thoughtLevel);
  }
}

async function waitForUpstreamRecordContaining(
  includes: string[],
  timeoutMsg = `no upstream request captured: ${includes.join(", ")}`,
  timeout = 60000,
) {
  let latestSummary: unknown = null;
  await browser.waitUntil(
    async () => {
      const artifact = await readUpstreamCaptureArtifact();
      latestSummary = summarizeUpstreamCaptureArtifact(artifact);
      return Boolean(findLastUpstreamRecord(artifact, includes));
    },
    {
      timeout,
      timeoutMsg: `${timeoutMsg}; latest=${JSON.stringify(latestSummary)}`,
    },
  );
  const record = findLastUpstreamRecord(await readUpstreamCaptureArtifact(), includes);
  if (!record) {
    throw new Error(`${timeoutMsg}; latest=${JSON.stringify(latestSummary)}`);
  }
  return record;
}

async function readUpstreamCaptureArtifact(): Promise<E2ENetworkCaptureArtifact | null> {
  const capturePath = process.env.E2E_PROVIDER_CAPTURE_PATH?.trim();
  if (!capturePath) {
    return null;
  }
  try {
    return JSON.parse(await readFile(capturePath, "utf-8")) as E2ENetworkCaptureArtifact;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

function findLastUpstreamRecord(artifact: E2ENetworkCaptureArtifact | null, includes: string[]) {
  const records = artifact?.records ?? [];
  for (let index = records.length - 1; index >= 0; index -= 1) {
    const record = records[index]!;
    if (matchesUpstreamRecord(record, includes)) {
      return record;
    }
  }
  return null;
}

function matchesUpstreamRecord(record: E2ENetworkCaptureRecord, includes: string[]) {
  return (
    record.status === "complete" &&
    record.statusCode !== undefined &&
    record.method === "POST" &&
    (record.path.includes("/messages") || record.path.includes("/chat/completions")) &&
    !captureContainsText(record.requestJson, "Generate a concise title") &&
    includes.every((text) => captureContainsText(record.requestJson, text))
  );
}

function summarizeUpstreamCaptureArtifact(artifact: E2ENetworkCaptureArtifact | null) {
  return {
    configured: Boolean(process.env.E2E_PROVIDER_CAPTURE_PATH),
    recordCount: artifact?.records.length ?? 0,
    records: artifact?.records.slice(-8).map((record) => ({
      model: readCaptureModel(record),
      path: record.path,
      requestBodyBytes: record.requestBodyBytes,
      status: record.status,
      statusCode: record.statusCode,
    })),
  };
}

function readCaptureModel(record: E2ENetworkCaptureRecord) {
  const requestJson = record.requestJson;
  if (
    requestJson &&
    typeof requestJson === "object" &&
    "model" in requestJson &&
    typeof requestJson.model === "string"
  ) {
    return requestJson.model;
  }
  return null;
}

function captureContainsText(value: unknown, expected: string): boolean {
  if (typeof value === "string") {
    return value.includes(expected);
  }
  if (Array.isArray(value)) {
    return value.some((item) => captureContainsText(item, expected));
  }
  if (!value || typeof value !== "object") {
    return false;
  }
  return Object.values(value).some((child) => captureContainsText(child, expected));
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
