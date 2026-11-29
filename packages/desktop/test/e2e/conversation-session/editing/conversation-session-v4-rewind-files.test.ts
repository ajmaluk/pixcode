// PV4-21/PV4-22: File transaction and conflict downgrade for editUserQuery(workspaceMode=rewind).
// Evidence layer L3: real Read/Write checkpoint + three buttons in the row + Agent preview/apply +
// same-session branch cut. The conflict path also asserts that the file/conversation/provider request is unchanged during the blocked period.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TID_V4_FEEDBACK_LIKE } from "@pixcode/shared/test-ids";
import { clearAppData, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { countUpstreamRequestsContaining } from "#e2e/helpers/conversation-session-network";
import {
  approveV4Permission,
  beginFirstV4UserQueryEdit,
  clickV4EditConflictConversationOnly,
  clickV4EditWorkspaceReset,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  switchV4Mode,
  waitForV4Edit,
  waitForV4EditWorkspaceConflict,
  waitForLatestV4CommandAck,
  waitForV4Pane,
  waitForV4PermissionDialog,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import {
  beginConversationTelemetryCapture,
  readAllEventReportRequests,
  type ConversationTelemetryCaptureHandle,
  type ConversationTelemetryReport,
} from "#e2e/helpers/conversation-telemetry-parity-capture";

const CASE_ROOT = join(DEFAULT_WORKSPACE, "v4-rewind-files-e2e");
const SAFE_RELATIVE_PATH = "v4-rewind-files-e2e/safe.txt";
const CONFLICT_RELATIVE_PATH = "v4-rewind-files-e2e/conflict.txt";
const SAFE_PATH = join(DEFAULT_WORKSPACE, SAFE_RELATIVE_PATH);
const CONFLICT_PATH = join(DEFAULT_WORKSPACE, CONFLICT_RELATIVE_PATH);
// Two tool calls for the PV4-21 original wheel in fixtures/upstream/conversation-session/conversation-session-v4-rewind-files.json.
const SAFE_READ_TOOL_ID = "toolu_v4_rewind_files_safe_read";
const SAFE_WRITE_TOOL_ID = "toolu_v4_rewind_files_safe_write";

describe("PV4-21/PV4-22 conversation + file rewind", () => {
  afterEach(async () => {
    await rm(CASE_ROOT, { force: true, recursive: true });
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("PV4-21 safe checkpoint restores files in reverse order before submitting the same-session branch", async function () {
    this.timeout(150000);
    await prepareFileCase(SAFE_PATH);
    const capture = await beginConversationTelemetryCapture();

    await sendV4Prompt("E2E_V4_REWIND_FILE_SAFE please update safe.txt");
    await approvePendingFileWriteIfRequired();
    await waitForV4TimelineContaining("V4_REWIND_FILE_SAFE_ORIGINAL_REPLY", 90000);
    await waitForFileContent(SAFE_PATH, "safe-after\n");
    const originalSessionId = (await getV4PaneSnapshot()).sessionId;
    // Likes and points must be associated with the current round: like the original reply first, edit and repost, and then like the new reply (MR E source_message_id).
    await clickOnlyFeedbackLike();

    await waitForV4Edit();
    const rowId = await beginFirstV4UserQueryEdit(
      "E2E_V4_REWIND_FILE_SAFE_EDITED resend after file restore",
    );
    await clickV4EditWorkspaceReset(rowId);

    const rewindAck = await waitForLatestV4CommandAck("editUserQuery", 30000).catch(
      async (error) => {
        const fileState = await readFile(SAFE_PATH, "utf8").catch(() => "<missing>");
        throw new Error(
          `${error instanceof Error ? error.message : String(error)}; safe.txt=${JSON.stringify(fileState)}`,
        );
      },
    );
    expect(rewindAck.status).toBe("accepted");

    await waitForV4TimelineContaining("V4_REWIND_FILE_SAFE_EDITED_REPLY", 90000);
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "Safe combined rewind did not return to idle",
      60000,
    );
    expect(await readFile(SAFE_PATH, "utf8")).toBe("safe-before\n");
    const finalSnapshot = await getV4PaneSnapshot();
    expect(finalSnapshot.sessionId).toBe(originalSessionId);
    expect(finalSnapshot.timelineText).not.toContain("V4_REWIND_FILE_SAFE_ORIGINAL_REPLY");
    expect(finalSnapshot.timelineText).not.toContain("Conversation rewind applied");
    await clickOnlyFeedbackLike();
    // Click again to cancel: report reaction=none, also with the current round.
    await clickOnlyFeedbackLike(false);

    // The edit resend wheel has the same send_btn/completion (send_type=edit) as ordinary sending, and a rollback result is recorded.
    const { reports, rewinds } = await waitForEditTelemetry(capture, 1);
    const original = reports.find(
      (r) => r.element_name === "send_btn" && detail(r).send_type === "normal",
    );
    expect(rewinds[0]!.talk_id).toBe(original?.talk_id);
    expect(detail(rewinds[0]!)).toMatchObject({
      action: "edit_resend",
      workspace_mode: "rewind",
      result: "accepted",
      blocked_reason: "",
      target_message_id: original?.message_id,
      target_turn_state: "completedSuccess",
      discarded_turns: "1",
    });
    expectEditTurnReported(reports, String(rewinds[0]!.message_id));

    // The message_id of the feedback is the entityId of the assistant row; the source_message_id is the current round.
    // send_btn / message_completion message_id: The original reply corresponds to normal sending, and the new reply corresponds to the edit resend round.
    const { all, feedbacks } = await waitForFeedbackReports(capture, 3);
    expect(feedbacks).toHaveLength(3);
    expect(detail(feedbacks[0]!)).toMatchObject({
      reaction: "like",
      source_message_id: original?.message_id,
    });
    for (const [index, reaction] of [
      [1, "like"],
      [2, "none"],
    ] as const) {
      expect(detail(feedbacks[index]!)).toMatchObject({
        reaction,
        source_message_id: rewinds[0]!.message_id,
      });
      expect(feedbacks[index]!.message_id).toBe(feedbacks[1]!.message_id);
    }
    for (const feedback of feedbacks) {
      expect(feedback.talk_id).toBe(original?.talk_id);
      expect(feedback.message_id).toBeTruthy();
      expect(feedback.message_id).not.toBe(detail(feedback).source_message_id);
    }
    expect(feedbacks[0]!.message_id).not.toBe(feedbacks[1]!.message_id);
    // What the data side really wants is to find the analysis event of this round according to this ID: the completion of the original round and the two tool steps of Read and Write.
    // They must all be reported with the same message_id (check one by one according to the tool_call_id of the fixture, and the duplicate Read cannot be distinguished by just counting the number of entries);
    // The edit resend wheel fixture only returns text, it only checks send_btn/completion(expectEditTurnReported).
    const sourceId = detail(feedbacks[0]!).source_message_id;
    const turnEvents = (name: string) =>
      all.filter(
        (r) =>
          r.element_name === name && r.message_id === sourceId && r.talk_id === original?.talk_id,
      );
    expect(turnEvents("message_completion")).toHaveLength(1);
    const toolCallIds = turnEvents("agent_step")
      .filter((r) => detail(r).step_type === "tool_call")
      .map((r) => detail(r).tool_call_id);
    expect(toolCallIds).toEqual(expect.arrayContaining([SAFE_READ_TOOL_ID, SAFE_WRITE_TOOL_ID]));
  });

  it("PV4-22 external modified is blocked first, and the new commandId will only cut the dialogue after downgrading.", async function () {
    this.timeout(150000);
    await prepareFileCase(CONFLICT_PATH);
    const capture = await beginConversationTelemetryCapture();

    await sendV4Prompt("E2E_V4_REWIND_FILE_CONFLICT please update conflict.txt");
    await approvePendingFileWriteIfRequired();
    await waitForV4TimelineContaining("V4_REWIND_FILE_CONFLICT_ORIGINAL_REPLY", 90000);
    await waitForFileContent(CONFLICT_PATH, "conflict-after\n");
    await writeFile(CONFLICT_PATH, "external-wins\n", "utf8");

    const editedMarker = "E2E_V4_REWIND_FILE_CONFLICT_EDITED";
    const requestsBefore = await countUpstreamRequestsContaining(editedMarker);
    await waitForV4Edit();
    const rowId = await beginFirstV4UserQueryEdit(`${editedMarker} reset the conversation only`);
    await clickV4EditWorkspaceReset(rowId);
    await waitForV4EditWorkspaceConflict(60000);

    expect(await readFile(CONFLICT_PATH, "utf8")).toBe("external-wins\n");
    expect((await getV4PaneSnapshot()).timelineText).toContain(
      "V4_REWIND_FILE_CONFLICT_ORIGINAL_REPLY",
    );
    expect(await countUpstreamRequestsContaining(editedMarker)).toBe(requestsBefore);

    await clickV4EditConflictConversationOnly();
    await waitForV4TimelineContaining("V4_REWIND_FILE_CONFLICT_EDITED_REPLY", 90000);
    expect(await readFile(CONFLICT_PATH, "utf8")).toBe("external-wins\n");
    const finalSnapshot = await getV4PaneSnapshot();
    expect(finalSnapshot.timelineText).not.toContain("V4_REWIND_FILE_CONFLICT_ORIGINAL_REPLY");
    expect(await countUpstreamRequestsContaining(editedMarker)).toBe(requestsBefore + 1);

    // During the conflict, only blocked is recorded and send_btn is not generated; the downgraded "only reset conversation" is the real edit resend round.
    const { reports, rewinds } = await waitForEditTelemetry(capture, 2);
    expect(detail(rewinds[0]!)).toMatchObject({
      action: "edit_resend",
      workspace_mode: "rewind",
      result: "blocked",
    });
    expect(["unsafe_files", "apply_conflict"]).toContain(detail(rewinds[0]!).blocked_reason);
    expect(detail(rewinds[1]!)).toMatchObject({
      action: "edit_resend",
      workspace_mode: "preserve",
      result: "accepted",
      target_turn_state: "completedSuccess",
      target_message_id: detail(rewinds[0]!).target_message_id,
    });
    expect(
      reports.filter(
        (r) => r.element_name === "send_btn" && r.message_id === rewinds[0]!.message_id,
      ),
    ).toHaveLength(0);
    expectEditTurnReported(reports, String(rewinds[1]!.message_id));
  });
});

async function prepareFileCase(filePath: string) {
  await rm(CASE_ROOT, { force: true, recursive: true });
  await mkdir(CASE_ROOT, { recursive: true });
  await writeFile(filePath, filePath === SAFE_PATH ? "safe-before\n" : "conflict-before\n", "utf8");
  await prepareV4ConversationE2E();
  await switchV4Mode("yolo");
}

async function waitForFileContent(filePath: string, expected: string) {
  await browser.waitUntil(
    async () => (await readFile(filePath, "utf8").catch(() => "")) === expected,
    { timeout: 60000, timeoutMsg: `${filePath} did not settle to the expected content` },
  );
}

async function approvePendingFileWriteIfRequired() {
  try {
    await waitForV4PermissionDialog(15000);
    expect(await approveV4Permission()).toBe(true);
  } catch {
    // Yolo mode will be executed directly; authorization may also be explicitly requested in different permission registry states.
  }
}

function detail(report: ConversationTelemetryReport): Record<string, string> {
  return (report.event_extra_detail ?? {}) as Record<string, string>;
}

async function waitForEditTelemetry(
  capture: ConversationTelemetryCaptureHandle,
  rewindCount: number,
) {
  let reports: ConversationTelemetryReport[] = [];
  const editCompletions = () =>
    reports.filter(
      (r) => r.element_name === "message_completion" && detail(r).send_type === "edit",
    );
  await browser.waitUntil(
    async () => {
      reports = await readAllEventReportRequests(capture);
      return (
        reports.filter((r) => r.element_name === "conversation_rewind").length >= rewindCount &&
        editCompletions().length >= 1
      );
    },
    {
      timeout: 30000,
      timeoutMsg: "conversation_rewind / message_completion for the edited resend was not reported",
    },
  );
  return { reports, rewinds: reports.filter((r) => r.element_name === "conversation_rewind") };
}

function expectEditTurnReported(reports: ConversationTelemetryReport[], messageId: string) {
  const sends = reports.filter((r) => r.element_name === "send_btn" && r.message_id === messageId);
  expect(sends).toHaveLength(1);
  expect(detail(sends[0]!).send_type).toBe("edit");
  const completion = reports.find(
    (r) => r.element_name === "message_completion" && r.message_id === messageId,
  );
  expect(completion && detail(completion)).toMatchObject({ send_type: "edit", status: "success" });
}

/** There is only one reply available for feedback at the moment in the timeline: hover the wheel to reveal the action bar, click Like (or Cancel), and wait for the button status to change. */
async function clickOnlyFeedbackLike(expectPressed = true) {
  const selector = `[data-testid^="${TID_V4_FEEDBACK_LIKE}-"]`;
  await browser.waitUntil(async () => (await $$(selector).length) === 1, {
    timeout: 30000,
    timeoutMsg: "The timeline should contain exactly one like button",
  });
  const button = await $(selector);
  // The operation bar is usually transparent and only appears when the wheel is hovered; first scroll to the middle of the viewport and then hover to avoid clicking on the input box.
  await browser.execute((element) => element.scrollIntoView({ block: "center" }), button);
  await button.moveTo();
  await button.waitForClickable({ timeout: 10000 });
  await button.click();
  await browser.waitUntil(
    async () => (await button.getAttribute("aria-pressed")) === String(expectPressed),
    {
      timeout: 10000,
      timeoutMsg: `The like button aria-pressed did not become ${String(expectPressed)} after clicking`,
    },
  );
}

async function waitForFeedbackReports(capture: ConversationTelemetryCaptureHandle, count: number) {
  let all: ConversationTelemetryReport[] = [];
  const feedbacks = () => all.filter((r) => r.element_name === "assistant_message_feedback");
  await browser.waitUntil(
    async () => {
      all = await readAllEventReportRequests(capture);
      return feedbacks().length >= count;
    },
    { timeout: 30000, timeoutMsg: "assistant_message_feedback was not reported" },
  );
  return { all, feedbacks: feedbacks() };
}
