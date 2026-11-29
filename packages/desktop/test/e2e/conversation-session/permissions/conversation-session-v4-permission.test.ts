// M4 access control: v4 forward command resolveInteraction closes reverse permission request (catalog Q group/permission).
// Evidence layer L3: Write tool triggers permission pop-up window in default mode → V4InteractionDialogs rendering →
// Approved → resolveInteraction command passed v4-bridge → interaction-broker race deferred closed →
// Tool execution → tool_result repurchase → final state text. Prove that the meeting point of reverse RPC and forward command is connected.
import { access, mkdir, rm } from "node:fs/promises";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { resolveE2ERuntimePath, resolveE2EToolPath } from "#e2e/helpers/e2e-runtime-paths";
import { selectTaskById } from "#e2e/helpers/conversation-session";
import {
  approveV4Permission,
  denyV4PermissionWithFeedback,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  startNewV4Draft,
  sendV4Prompt,
  waitForV4PermissionDialogInComposerDock,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import { getLatestUpstreamToolResultByToolCallId } from "#e2e/helpers/conversation-session-network";
import {
  beginConversationTelemetryCapture,
  readAllEventReportRequests,
  type ConversationTelemetryCaptureHandle,
  type ConversationTelemetryReport,
} from "#e2e/helpers/conversation-telemetry-parity-capture";

const V4_PERMISSION_CASE = "conversation-session-v4-permission";
const V4_PERMISSION_DIR = resolveE2ERuntimePath(V4_PERMISSION_CASE);
const V4_PERMISSION_OUTPUT_PATH = resolveE2EToolPath(V4_PERMISSION_CASE, "write-output.txt");
const V4_PERMISSION_ALLOW_FEEDBACK_OUTPUT_PATH = resolveE2EToolPath(
  V4_PERMISSION_CASE,
  "allow-feedback-output.txt",
);
const V4_PERMISSION_DENY_OUTPUT_PATH = resolveE2EToolPath(V4_PERMISSION_CASE, "deny-output.txt");
const V4_PERMISSION_DENY_BLANK_OUTPUT_PATH = resolveE2EToolPath(
  V4_PERMISSION_CASE,
  "deny-blank-output.txt",
);
const V4_PERMISSION_ALLOW_FEEDBACK = "This note must be ignored when allowing the tool.";
const V4_PERMISSION_DENY_FEEDBACK =
  "Do not write the file; explain that the requested change needs clarification first. " +
  "Additional context: " +
  "x".repeat(600);
const V4_PERMISSION_DENY_BASE_CONTENT =
  "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

describe("v4 M4 access control: resolveInteraction closes access permission request", () => {
  before(async () => {
    await rm(V4_PERMISSION_DIR, { recursive: true, force: true });
    await mkdir(V4_PERMISSION_DIR, { recursive: true });
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await rm(V4_PERMISSION_DIR, { recursive: true, force: true });
  });

  it("In the default mode, the Write tool triggers a permission pop-up window. After approval, the tool executes and outputs the final text.", async () => {
    await prepareV4ConversationE2E();
    await ensurePermissionTelemetryCapture();
    const baseline = await countPermissionResults("toolu_v4_permission_write");

    await sendV4Prompt(`E2E_V4_PERMISSION_WRITE please write to file ${V4_PERMISSION_OUTPUT_PATH}`);

    // Reverse permission request → V4InteractionDialogs renders the PermissionDialog.
    // Bugfix: The v4 permission waiting state is that the bottom dock blocks interaction and should not return to the outer full-width bottom card of the SessionPane.
    const dockState = await waitForV4PermissionDialogInComposerDock();
    // Pending permissions are only displayed on the bottom card and will not be repeatedly prompted at the top.
    await expect($('[data-testid="v4-pending-interaction-top-notice"]')).not.toExist();
    expect(dockState.inDock).toBe(true);
    expect(dockState.composerHidden).toBe(true);
    expect(dockState.interactionBeforeComposer).toBe(true);
    expect(await readPermissionFeedbackTextareaSemantics()).toEqual({
      tagName: "TEXTAREA",
      rows: "1",
      autoSizing: true,
      maxRows: true,
      index: "5.",
      indexCenteredOnFirstLine: true,
      rowGaps: [4, 4, 4, 4],
    });

    // Forward resolveInteraction command closure
    const dismissed = await approveV4Permission();
    expect(dismissed).toBe(true);

    // Tool execution after approval → tool_result refeed → final state text
    await waitForV4TimelineContaining("V4_PERMISSION_DONE", 60000);

    // The user's selection on the pop-up window is reported once, and the message_id points to the current round of sending.
    const { result, reports } = await waitForPermissionResult(
      "toolu_v4_permission_write",
      baseline,
    );
    expect(detailOf(result)).toMatchObject({
      option: "allow_once",
      has_feedback: "0",
      tool_name: "Write",
      tool_call_id: "toolu_v4_permission_write",
      from_subagent: "0",
      ack: "accepted",
    });
    expect(Number(detailOf(result).wait_ms)).toBeGreaterThanOrEqual(0);
    expect(result.message_id).toBeTruthy();
    expect(
      reports.some((r) => r.element_name === "send_btn" && r.message_id === result.message_id),
    ).toBe(true);
  });

  it("Feedback filled in during approval is ignored and the tool is still executed as Allow once", async () => {
    await prepareV4ConversationE2E();
    await ensurePermissionTelemetryCapture();
    const baseline = await countPermissionResults("toolu_v4_permission_allow_feedback");

    await sendV4Prompt(
      `E2E_V4_PERMISSION_ALLOW_FEEDBACK please write to file ${V4_PERMISSION_ALLOW_FEEDBACK_OUTPUT_PATH}`,
    );
    await waitForV4PermissionDialogInComposerDock();

    expect(await approveV4Permission(V4_PERMISSION_ALLOW_FEEDBACK)).toBe(true);
    await waitForV4TimelineContaining("V4_PERMISSION_ALLOW_FEEDBACK_DONE", 60000);
    // Feedback filled in during approval will be ignored and does not count as written reasons.
    const { result } = await waitForPermissionResult(
      "toolu_v4_permission_allow_feedback",
      baseline,
    );
    expect(detailOf(result)).toMatchObject({ option: "allow_once", has_feedback: "0" });

    const allowedResult = await getLatestUpstreamToolResultByToolCallId(
      "toolu_v4_permission_allow_feedback",
    );
    expect(allowedResult?.isError).toBe(false);
    expect(allowedResult?.content).not.toContain(V4_PERMISSION_ALLOW_FEEDBACK);
    await expectFileExists(V4_PERMISSION_ALLOW_FEEDBACK_OUTPUT_PATH);
  });

  for (const submitWithEnter of [true, false]) {
    it(`Row 5: fill feedback and ${submitWithEnter ? "press Enter" : "confirm"}; the feedback enters the same provider-visible tool_result and the tool does not run`, async () => {
      await prepareV4ConversationE2E();
      await ensurePermissionTelemetryCapture();
      const baseline = await countPermissionResults("toolu_v4_permission_deny_feedback");

      await sendV4Prompt(
        `E2E_V4_PERMISSION_DENY_FEEDBACK please write to file ${V4_PERMISSION_DENY_OUTPUT_PATH}`,
      );
      await waitForV4PermissionDialogInComposerDock();

      const input = await $(
        // The Chinese selector label below matches the zh-CN locale resource.
        'textarea[aria-label="Optional feedback for the model when denying"],textarea[aria-label="拒绝时给模型的可选反馈"]',
      );
      const allow = await $('[data-permission-option-kind="allowOnce"]');
      const deny = await $('[data-permission-option-kind^="reject"]');
      await expect(allow).toBeFocused();
      await browser.keys("ArrowUp");
      await expect(input).toBeFocused();
      expect((await readPermissionFeedbackTextareaSemantics()).index).toBe("5.");
      expect(await deny.getAttribute("aria-selected")).toBe("false");
      await browser.keys("ArrowUp");
      await expect(deny).toBeFocused();
      expect(
        await browser.execute(() =>
          document
            .querySelector(
              // The Chinese selector label below matches the zh-CN locale resource.
              'textarea[aria-label="Optional feedback for the model when denying"],textarea[aria-label="拒绝时给模型的可选反馈"]',
            )
            ?.parentElement?.classList.contains("bg-selected"),
        ),
      ).toBe(false);
      await browser.keys("Tab");
      await expect(input).toBeFocused();
      await browser.keys(["Shift", "Tab"]);
      await expect(deny).toBeFocused();
      await browser.keys("ArrowDown");
      await expect(input).toBeFocused();

      expect(await denyV4PermissionWithFeedback(V4_PERMISSION_DENY_FEEDBACK, submitWithEnter)).toBe(
        true,
      );
      await waitForV4TimelineContaining("V4_PERMISSION_DENY_DONE", 60000);
      // The two parameterized use cases share the same tool_call_id, which is incremented by the number before the start of this use case.
      const { result } = await waitForPermissionResult(
        "toolu_v4_permission_deny_feedback",
        baseline,
      );
      expect(detailOf(result)).toMatchObject({
        option: "deny",
        has_feedback: "1",
        ack: "accepted",
      });
      expect(JSON.stringify(result)).not.toContain("Additional context");

      const deniedResult = await getLatestUpstreamToolResultByToolCallId(
        "toolu_v4_permission_deny_feedback",
      );
      expect(deniedResult?.isError).toBe(true);
      expect(deniedResult?.content).toBe(
        V4_PERMISSION_DENY_BASE_CONTENT +
          " To tell you how to proceed, the user said:\n" +
          V4_PERMISSION_DENY_FEEDBACK,
      );
      await expectFileMissing(V4_PERMISSION_DENY_OUTPUT_PATH);
    });
  }

  it("Only blank feedback when rejecting, provider-visible tool_result remains basic Deny copywriting", async () => {
    await prepareV4ConversationE2E();
    await ensurePermissionTelemetryCapture();
    const baseline = await countPermissionResults("toolu_v4_permission_deny_blank");

    await sendV4Prompt(
      `E2E_V4_PERMISSION_DENY_BLANK please write to file ${V4_PERMISSION_DENY_BLANK_OUTPUT_PATH}`,
    );
    await waitForV4PermissionDialogInComposerDock();

    // When the pop-up window hangs, switch to another task and then come back: wait_ms is calculated from the first time it appears, and will not be reset due to session switching or panel remounting.
    const sessionId = (await getV4PaneSnapshot()).sessionId!;
    await startNewV4Draft();
    await browser.pause(PERMISSION_AWAY_MS);
    await selectTaskById(sessionId);
    await waitForV4PermissionDialogInComposerDock();

    expect(await denyV4PermissionWithFeedback("   ")).toBe(true);
    await waitForV4TimelineContaining("V4_PERMISSION_DENY_BLANK_DONE", 60000);
    const { result } = await waitForPermissionResult("toolu_v4_permission_deny_blank", baseline);
    expect(detailOf(result)).toMatchObject({ option: "deny", has_feedback: "0", ack: "accepted" });
    expect(Number(detailOf(result).wait_ms)).toBeGreaterThanOrEqual(PERMISSION_AWAY_MS);

    const deniedResult = await getLatestUpstreamToolResultByToolCallId(
      "toolu_v4_permission_deny_blank",
    );
    expect(deniedResult?.isError).toBe(true);
    expect(deniedResult?.content).toBe(V4_PERMISSION_DENY_BASE_CONTENT);
    expect(deniedResult?.content).not.toContain("To tell you how to proceed");
    await expectFileMissing(V4_PERMISSION_DENY_BLANK_OUTPUT_PATH);
  });
});

async function expectFileExists(path: string) {
  const exists = await access(path)
    .then(() => true)
    .catch(() => false);
  expect(exists).toBe(true);
}

async function expectFileMissing(path: string) {
  const exists = await access(path)
    .then(() => true)
    .catch(() => false);
  expect(exists).toBe(false);
}

async function readPermissionFeedbackTextareaSemantics() {
  return browser.execute(() => {
    const textarea = document.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="Optional feedback for the model when denying"],textarea[aria-label="拒绝时给模型的可选反馈"]',
    );
    const style = textarea ? getComputedStyle(textarea) : null;
    const indexRect = textarea?.previousElementSibling?.getBoundingClientRect();
    // Reason: The feedback line once fell within the outer 12px group spacing; verify the actual position to avoid matching only the style name.
    const feedbackRow = textarea?.parentElement;
    // Reason: The toggle mode line consists of a button and the mode prompt below it; pressing the button will calculate the spacing of the prompt text (getting 26).
    // Measures the direct children of the listbox, i.e. the entire row as seen by the user, still validating the 4px grouping between rows.
    const rowRects = [
      ...Array.from(feedbackRow?.previousElementSibling?.children ?? []),
      ...(feedbackRow ? [feedbackRow] : []),
    ].map((row) => row.getBoundingClientRect());
    return {
      tagName: textarea?.tagName ?? null,
      rows: textarea?.getAttribute("rows") ?? null,
      autoSizing: textarea?.classList.contains("field-sizing-content") ?? false,
      maxRows: textarea?.classList.contains("max-h-[5lh]") ?? false,
      index: textarea?.previousElementSibling?.textContent ?? null,
      rowGaps: rowRects.slice(1).map((rect, index) => rect.top - rowRects[index]!.bottom),
      indexCenteredOnFirstLine: Boolean(
        textarea &&
        style &&
        indexRect &&
        Math.abs(
          indexRect.top +
            indexRect.height / 2 -
            (textarea.getBoundingClientRect().top +
              parseFloat(style.borderTopWidth) +
              parseFloat(style.paddingTop) +
              parseFloat(style.lineHeight) / 2),
        ) <= 0.5,
      ),
    };
  });
}

let permissionTelemetryCapture: ConversationTelemetryCaptureHandle | undefined;

/** The entire spec shares a single fetch of /event/report; each use case gets its own report based on tool_call_id. */
async function ensurePermissionTelemetryCapture() {
  permissionTelemetryCapture ??= await beginConversationTelemetryCapture();
}

function detailOf(report: ConversationTelemetryReport): Record<string, string> {
  return (report.event_extra_detail ?? {}) as Record<string, string>;
}

const PERMISSION_AWAY_MS = 3000;

function permissionResultsOf(reports: ConversationTelemetryReport[], toolCallId: string) {
  return reports.filter(
    (r) => r.element_name === "permission_prompt_result" && detailOf(r).tool_call_id === toolCallId,
  );
}

/** The number of existing items before the start of the use case; the assertion only looks at the increment of this use case and does not depend on whether other use cases run first. */
async function countPermissionResults(toolCallId: string) {
  if (!permissionTelemetryCapture) throw new Error("Permission telemetry capture was not started");
  const reports = await readAllEventReportRequests(permissionTelemetryCapture);
  return permissionResultsOf(reports, toolCallId).length;
}

/** When this use case happens to add a new report, return this one. */
async function waitForPermissionResult(toolCallId: string, baseline: number) {
  if (!permissionTelemetryCapture) throw new Error("Permission telemetry capture was not started");
  const capture = permissionTelemetryCapture;
  let reports: ConversationTelemetryReport[] = [];
  await browser.waitUntil(
    async () => {
      reports = await readAllEventReportRequests(capture);
      return permissionResultsOf(reports, toolCallId).length > baseline;
    },
    { timeout: 30000, timeoutMsg: `${toolCallId} did not report a new permission_prompt_result` },
  );
  const matches = permissionResultsOf(reports, toolCallId);
  expect(matches).toHaveLength(baseline + 1);
  return { result: matches[baseline]!, reports };
}
