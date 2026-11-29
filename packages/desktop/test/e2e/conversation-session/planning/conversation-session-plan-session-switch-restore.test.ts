import { getLatestUpstreamToolResultByToolCallId } from "#e2e/helpers/conversation-session-network";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import {
  getV4ConversationState,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4ConversationState,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { waitForUpstreamRequest } from "#e2e/helpers/conversation-session-network";
import {
  waitForToolCallBlockByToolCallId,
  waitForToolCallBlockContaining,
} from "#e2e/helpers/conversation-session-tool";

const PROMPT_MARKER = "E2E_PLAN_SESSION_SWITCH_RESTORE";
const ENTER_MARKER = "E2E_PLAN_SESSION_SWITCH_ENTER";
const EXIT_MARKER = "E2E_PLAN_SESSION_SWITCH_EXIT";
const PLAN_MARKER = "E2E_PLAN_SESSION_SWITCH_RESTORED_BODY";
const EXIT_TOOL_CALL_ID = "toolu_e2e_plan_session_switch_exit";

describe("conversation session ExitPlanMode session switch restore", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After completing the ExitPlanMode parameter during the switch, the complete plan will be displayed without stopping when switching back.", async function () {
    this.timeout(90_000);
    await prepareV4ConversationE2E();

    const prompt = [
      `${PROMPT_MARKER}: enter plan mode and request approval.`,
      `${ENTER_MARKER}: call EnterPlanMode first.`,
      `${EXIT_MARKER}: then call ExitPlanMode with the proposed plan and include ${PLAN_MARKER}.`,
    ].join(" ");

    await sendV4Prompt(prompt);
    await waitForV4UserMessageContaining(PROMPT_MARKER);
    await waitForUpstreamRequest(
      {
        includes: [PROMPT_MARKER, ENTER_MARKER, EXIT_MARKER],
        excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
      },
      "plan session switch initial request",
      60_000,
    );
    // EnterPlanMode is a hidden control tool; enter planning mode with real results to prove it.
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_e2e_plan_session_switch_enter"))
          ?.isError === false,
      { timeout: 60000, timeoutMsg: "EnterPlanMode did not execute successfully" },
    );
    await waitForUpstreamRequest(
      {
        includes: [EXIT_MARKER, "toolu_e2e_plan_session_switch_enter"],
        excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
      },
      "plan session switch ExitPlanMode request",
      60_000,
    );

    const sourceSnapshot = await getV4ConversationState();
    const sourceTaskId = sourceSnapshot.taskId;
    if (!sourceTaskId) {
      throw new Error(
        `ExitPlanMode streaming preview is missing taskId: ${JSON.stringify(sourceSnapshot)}`,
      );
    }
    // Real SSE waits for test release after partial tool input; does not inject preview into removed renderer message store.
    const streamingPreview = await waitForToolCallBlockByToolCallId(EXIT_TOOL_CALL_ID, 30_000);
    expect(streamingPreview.text).not.toContain(PLAN_MARKER);

    await startNewV4Draft();
    expect((await getV4ConversationState()).taskId).not.toBe(sourceTaskId);
    await releaseControlledReplay(
      "upstream-conversation-plan-session-switch-exit-controlled-stream",
    );
    // Use the background tool input disk as a barrier to prove that the complete parameters have been reached before switching back, and it is time-consuming to guess without responding.
    await browser.waitUntil(() => hasCompletedExitPlanInput(sourceTaskId), {
      timeout: 30000,
      timeoutMsg: "The full background ExitPlanMode arguments were not persisted",
    });

    await selectV4TaskById(sourceTaskId);
    const restoredSnapshot = await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === sourceTaskId && snapshot.state === "streaming",
      "After switching back, the original task did not return to the running state waiting for plan approval",
      30_000,
    );
    const restoredPlan = await waitForToolCallBlockContaining(PLAN_MARKER, 30_000);

    expect(restoredSnapshot.stopRequested).toBe(false);
    expect(restoredPlan.toolCallId).toBe(EXIT_TOOL_CALL_ID);
    expect(restoredPlan.toolName).toBe("ExitPlanMode");
    expect(restoredPlan.text).toContain(PLAN_MARKER);
    expect(restoredPlan.text).not.toContain("Unknown");
    await waitForPlanApprovalDialog(30_000);

    // Cleaning up turns still awaiting approval; core assertion completed before stop.
    await browser.keys("Escape");
    await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === sourceTaskId && snapshot.state !== "streaming",
      "Task did not leave the running state after denying the plan approval",
      30_000,
    );
  });
});

async function waitForPlanApprovalDialog(timeoutMs: number) {
  await browser.waitUntil(
    async () => {
      const body = await $("[data-elicitation-dialog-body='true']");
      if (!(await body.isExisting())) {
        return false;
      }
      const bodyText = await body.getText();
      // The Chinese alternatives below match the zh-CN locale resource.
      return ["Approve", "批准", "Implementation plan", "实施计划"].some((text) =>
        bodyText.includes(text),
      );
    },
    {
      timeout: timeoutMs,
      timeoutMsg: "The ExitPlanMode plan approval dialog did not appear",
    },
  );
}

function hasCompletedExitPlanInput(taskId: string): boolean {
  const db = new DatabaseSync(join(getE2EAppDataPaths().storageRoot, "cli/db/db.sqlite"), {
    readOnly: true,
  });
  try {
    const row = db
      .prepare(
        "SELECT data FROM part WHERE session_id = ? AND json_extract(data, '$.type') = 'tool' AND json_extract(data, '$.callID') = ?",
      )
      .get(taskId, EXIT_TOOL_CALL_ID) as { data: string } | undefined;
    if (!row) return false;
    const part = JSON.parse(row.data) as { tool?: string; state?: { input?: { plan?: string } } };
    return part.tool === "ExitPlanMode" && Boolean(part.state?.input?.plan?.includes(PLAN_MARKER));
  } finally {
    db.close();
  }
}
