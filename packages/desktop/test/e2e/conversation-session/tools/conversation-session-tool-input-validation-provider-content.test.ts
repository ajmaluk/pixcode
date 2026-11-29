import { clearAppData, waitForDefaultWorkspaceReady } from "#e2e/helpers/desktop-app";
import { waitForUpstreamNetworkCapture } from "#e2e/helpers/upstream-capture";
import { reloadElectronSessionSafely } from "#e2e/helpers/e2e-electron-reload";
import {
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import {
  beginConversationTelemetryCapture,
  readAllEventReportRequests,
  type ConversationTelemetryCaptureHandle,
  type ConversationTelemetryReport,
} from "#e2e/helpers/conversation-telemetry-parity-capture";

const PROMPT_MARKER = "E2E_TOOL_INPUT_VALIDATION_PROVIDER_CONTENT";
const COLD_PROMPT_MARKER = "E2E_TOOL_INPUT_VALIDATION_COLD_REPLAY";
const RAW_INPUT_MARKER = "E2E_TOOL_INPUT_VALIDATION_RAW_INPUT";
const RAW_INPUT = `not-json-${RAW_INPUT_MARKER}`;
const LIVE_DONE = "E2E_TOOL_INPUT_VALIDATION_LIVE_OK";
const COLD_DONE = "E2E_TOOL_INPUT_VALIDATION_COLD_OK";
const TOOL_CALL_ID = "toolu_e2e_tool_input_validation";
const TOOL_NAME = "AskUserQuestion";
const LEGACY_VALIDATION_CONTENT = "Tool input failed inputSchema validation";
// When the input parameter JSON cannot be parsed, no longer press {} to report missing parameters; the error text contains a preview of the original string (no more than 200 code elements).
const MISSING_PARAMETER_CONTENT = "The required parameter `questions` is missing";
const VALIDATION_CONTENT = [
  "<tool_use_error>InputValidationError: AskUserQuestion was called with input that could not be parsed as JSON.",
  `You sent (first ${RAW_INPUT.length} of ${RAW_INPUT.length} bytes): ${RAW_INPUT}`,
  "Common causes: unescaped backslashes in file paths (use / or \\\\), unescaped control characters, or truncated output. Retry with valid JSON.</tool_use_error>",
].join("\n");

describe("Z02 tool input verification provider content E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The exact error tool result of malformed arguments is consistent in live and cold replay", async function () {
    this.timeout(240000);
    await prepareV4ConversationE2E();
    const telemetry = await beginConversationTelemetryCapture();
    const baseline = toolStepsOf(await readAllEventReportRequests(telemetry)).length;

    const runId = Date.now();
    const prompt = `${PROMPT_MARKER}_${runId}: trigger the malformed tool input fixture.`;
    await sendV4Prompt(prompt);

    const liveContinuation = await waitForUpstreamNetworkCapture(VALIDATION_CONTENT);
    expect(liveContinuation.statusCode).toBe(200);
    assertValidationHistory(liveContinuation.requestJson);
    await waitForV4TimelineContaining(LIVE_DONE, 60000);

    const completed = await waitForV4Pane(
      (snapshot) =>
        snapshot.sessionId !== null &&
        snapshot.sessionId !== "draft" &&
        !snapshot.canStop &&
        snapshot.timelineText.includes(LIVE_DONE),
      "malformed tool input continuation did not complete",
      60000,
    );
    const sessionId = completed.sessionId;
    if (!sessionId || sessionId === "draft") {
      throw new Error(
        `malformed tool input case is missing a real sessionId: ${sessionId ?? "null"}`,
      );
    }
    await assertToolFailureTelemetry(telemetry, baseline);

    // Bug regression boundary: renderer refresh may still reuse CLI memory; must wait for old Electron,
    // Only when the Host and Agent process trees exit completely can it be proved that the provider content comes from the persistence history.
    await reloadElectronSessionSafely(browser);
    await waitForDefaultWorkspaceReady(60000);
    // After the complete process is restarted, the task index may be later than the workspace ready; here only the recovery boundary is extended,
    // Do not add retry or downgrade paths to live/provider assertions.
    await selectV4TaskById(sessionId, 60000);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === sessionId && !snapshot.canStop,
      `Session ${sessionId} was not restored after the CLI cold restart`,
      60000,
    );

    const coldPrompt = `${COLD_PROMPT_MARKER}_${runId}: reply with exactly ${COLD_DONE}.`;
    await sendV4Prompt(coldPrompt);
    const coldRequest = await waitForUpstreamNetworkCapture(coldPrompt);
    expect(coldRequest.statusCode).toBe(200);
    assertValidationHistory(coldRequest.requestJson);
    await waitForV4AssistantMessageContaining(COLD_DONE, 60000);
    await waitForV4Pane(
      (snapshot) =>
        snapshot.sessionId === sessionId &&
        !snapshot.canStop &&
        snapshot.timelineText.includes(COLD_DONE),
      "cold follow-up did not complete",
      60000,
    );
  });
});

function assertValidationHistory(requestJson: unknown) {
  const serialized = JSON.stringify(requestJson);
  // The original string appears only once in tool_result's preview; tool_use.input is still {} (exact assertion below).
  expect(serialized.split(RAW_INPUT_MARKER)).toHaveLength(2);
  expect(serialized).not.toContain(LEGACY_VALIDATION_CONTENT);
  expect(serialized).not.toContain(MISSING_PARAMETER_CONTENT);

  const messages = readRecordArray(readRecord(requestJson).messages);
  const contentBlocks = messages.flatMap((message, messageIndex) =>
    readContentBlocks(message).map((block) => ({
      block,
      message,
      messageIndex,
    })),
  );
  const toolUses = contentBlocks.filter(
    ({ block }) => block.type === "tool_use" && block.id === TOOL_CALL_ID,
  );
  const toolResults = contentBlocks.filter(
    ({ block }) => block.type === "tool_result" && block.tool_use_id === TOOL_CALL_ID,
  );

  expect(toolUses).toHaveLength(1);
  expect(toolResults).toHaveLength(1);

  const toolUse = toolUses[0]!;
  const toolResult = toolResults[0]!;
  expect(toolUse.messageIndex).toBeGreaterThanOrEqual(0);
  expect(toolResult.messageIndex).toBe(toolUse.messageIndex + 1);
  expect(toolUse.message.role).toBe("assistant");
  expect(toolResult.message.role).toBe("user");

  const expectedToolUse = {
    type: "tool_use",
    id: TOOL_CALL_ID,
    name: TOOL_NAME,
    input: {},
  };
  const expectedToolResult = {
    type: "tool_result",
    tool_use_id: TOOL_CALL_ID,
    is_error: true,
    content: VALIDATION_CONTENT,
  };

  // thinking is an independent reasoning projection; this case only allows it to coexist with the sole target tool_use,
  // Other text or tool blocks should still fail the precise provider message contract.
  expect(
    readContentBlocks(toolUse.message)
      .filter((block) => block.type !== "thinking")
      .map(withoutCacheControl),
  ).toEqual([expectedToolUse]);
  expect(readContentBlocks(toolResult.message).map(withoutCacheControl)).toEqual([
    expectedToolResult,
  ]);
}

function toolStepsOf(reports: ConversationTelemetryReport[]) {
  return reports.filter(
    (r) =>
      r.element_name === "agent_step" &&
      (r.event_extra_detail as Record<string, string> | undefined)?.tool_call_id === TOOL_CALL_ID,
  );
}

/**
 * Tool failure reason code: CLI schema verification failure is ToolExecutionFailed (not InvalidInput), tool step
 * With error_code=tool_execution_failed, error_type maintains the old caliber; neither the original error text nor the original parameters given by the model appear.
 * In the report. Only look at the increment after the start of this use case.
 */
async function assertToolFailureTelemetry(
  telemetry: ConversationTelemetryCaptureHandle,
  baseline: number,
) {
  let reports: ConversationTelemetryReport[] = [];
  await browser.waitUntil(
    async () => {
      reports = await readAllEventReportRequests(telemetry);
      return toolStepsOf(reports).length > baseline;
    },
    { timeout: 30000, timeoutMsg: `${TOOL_CALL_ID} did not report agent_step` },
  );
  const steps = toolStepsOf(reports);
  expect(steps).toHaveLength(baseline + 1);
  expect(steps[baseline]!.event_extra_detail).toMatchObject({
    tool_name: TOOL_NAME,
    status: "fail",
    error_type: "TOOL_EXEC_ERROR",
    error_code: "tool_execution_failed",
    error_msg: "[redacted]",
  });
  const serialized = JSON.stringify(reports);
  expect(serialized).not.toContain("InputValidationError");
  expect(serialized).not.toContain(RAW_INPUT_MARKER);
}

function readRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Expected object, got ${JSON.stringify(value)}`);
  }
  return value as Record<string, unknown>;
}

function readRecordArray(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    throw new Error(`Expected array, got ${JSON.stringify(value)}`);
  }
  return value.map(readRecord);
}

function readContentBlocks(message: Record<string, unknown>) {
  return readRecordArray(message.content);
}

function withoutCacheControl(block: Record<string, unknown>) {
  const result = { ...block };
  delete result.cache_control;
  return result;
}
