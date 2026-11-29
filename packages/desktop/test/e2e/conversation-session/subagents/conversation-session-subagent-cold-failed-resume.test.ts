import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import {
  TID_CHAT_TOOL_CALL_BLOCK,
  TID_TASK_ITEM,
  TID_V4_ROW,
  TID_V4_SUBAGENT_OPEN_SIDE_PANE,
  testId,
} from "@pixcode/shared/test-ids";
import { releaseControlledReplay, waitForControlledReplay } from "#e2e/helpers/controlled-replay";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import { waitForUpstreamRequest } from "#e2e/helpers/conversation-session-network";
import {
  expandAssistantHistoriesWithContent,
  waitForFoldedToolCallBlockByToolCallId,
  waitForToolCallBlockByToolCallId,
} from "#e2e/helpers/conversation-session-tool";
import { ensureToolCrossProductFullAccessMode } from "#e2e/helpers/conversation-session-tool-cross-product";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart";
import {
  getV4ComposerBackgroundWorkCounts,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const PARENT = "E2E_SAT32_PARENT";
const PARENT_AFTER_FAILURE = "E2E_SAT32_PARENT_AFTER_FAILURE";
const RESUME = "E2E_SAT32_RESUME";
const CHILD_DONE = "E2E_SAT32_CHILD_DONE";
const RESUME_ACK = "E2E_SAT32_RESUME_ACK";
const NOTIFICATION_DONE = "E2E_SAT32_NOTIFICATION_DONE";
const AGENT_CALL = "toolu_e2e_sat32_agent";
const SEND_MESSAGE_CALL = "toolu_e2e_sat32_send_message";
const CHILD_RESUMED_FIXTURE = "subagent-cold-failed-resume-child-resumed";
const paths = getE2EAppDataPaths();

interface ChildEntry {
  childSessionId: string;
  inAgentCard: boolean;
}

// Regression 2026-11-10: The App restarts after the front-end Agent fails, the registry is empty, and SendMessage cannot find the target;
// After retrieval, App cold loading cannot read the agentId of the failed Agent, and the subsequent run starts a new line in the SendMessage round.
describe("SAT32 Failed front-end Agent continues after cold recovery", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SAT32: After the App restarts, SendMessage fails to connect to the Agent, and there is still only the original Agent card.", async function () {
    this.timeout(300000);
    await prepareV4ConversationE2E();
    await ensureToolCrossProductFullAccessMode();

    await sendV4PromptAndWaitAccepted(
      `${PARENT}: call Agent exactly once in the foreground, then finish.`,
      PARENT,
      "SAT32 first-turn user message did not enter the timeline",
      90000,
    );
    await waitForV4AssistantMessageContaining(PARENT_AFTER_FAILURE, 90000);
    await waitForV4Pane((state) => !state.canStop, "SAT32 first turn did not settle", 30000);
    await waitForUpstreamRequest(
      { includes: [PARENT, AGENT_CALL, "agentId: agent_"] },
      "the sync failure result did not hand the agentId to the parent model",
      30000,
    );
    expect((await waitForToolCallBlockByToolCallId(AGENT_CALL, 30000)).status).toBe("failed");
    const parentId = (await getV4PaneSnapshot()).sessionId;
    if (!parentId) throw new Error("missing parent session");
    const [childId] = readChildIds(parentId);
    if (!childId) throw new Error("the failed Agent did not persist subagent_child");
    expect(
      await waitForChildEntries([childId], "live failure card has no child session entry"),
    ).toEqual([{ childSessionId: childId, inAgentCard: true }]);

    // Really restart the CLI: the registry is cleared and the parent timeline can only be cold loaded from transcript.
    await restartIntoWorkspacePreservingProfile();
    const parent = $(`[data-testid="${testId(TID_TASK_ITEM, parentId)}"]`);
    await parent.waitForDisplayed({ timeout: 30000 });
    await parent.click();
    await waitForV4AssistantMessageContaining(PARENT_AFTER_FAILURE, 30000);
    // Repair point: Cold loading restores the identity and child session entry of the failed card from the structured agentId / childSessionId on the part.
    expect(
      await waitForChildEntries(
        [childId],
        "failure card has no child session entry after cold load",
      ),
    ).toEqual([{ childSessionId: childId, inAgentCard: true }]);

    await sendV4PromptAndWaitAccepted(
      `${RESUME}: call SendMessage exactly once for the failed agent, then finish.`,
      RESUME,
      "SAT32 continuation user message did not enter the timeline",
      90000,
    );
    await waitForV4AssistantMessageContaining(RESUME_ACK, 90000);
    // The card will be read as soon as it appears. You have to wait until the parent turn closes it with text and the card is included in the work record before reading the final state.
    expect((await waitForFoldedToolCallBlockByToolCallId(SEND_MESSAGE_CALL, 30000)).status).toBe(
      "completed",
    );

    // Continuation in progress: child's output stops midway (controlled flow). The continued SubagentSpawned is in the same batch of projections as the background task.
    // Wait for the running Agent to appear in Composer, and then check that it is hung on the original card and that there is no new naked subagent line.
    await waitForControlledReplay(CHILD_RESUMED_FIXTURE);
    await browser.waitUntil(
      async () => (await getV4ComposerBackgroundWorkCounts())?.subagentCount === 1,
      {
        timeout: 30000,
        timeoutMsg: "the continuation Agent did not appear as a running background task",
      },
    );
    expect(
      await waitForChildEntries(
        [childId],
        "continuation in-progress child session entry is not unique",
      ),
    ).toEqual([{ childSessionId: childId, inAgentCard: true }]);
    expect(await readBareSubagentRowTexts()).toEqual([]);
    await releaseControlledReplay(CHILD_RESUMED_FIXTURE);

    await waitForV4AssistantMessageContaining(NOTIFICATION_DONE, 120000);
    await waitForV4Pane(
      (state) => !state.canStop,
      "SAT32 completion notification turn did not settle",
      30000,
    );
    await waitForUpstreamRequest(
      { includes: [RESUME, CHILD_DONE, "<task-notification>", "<status>completed</status>"] },
      "the completion notification of the continuation run did not return to the parent model",
      30000,
    );

    // Repair point: The continued operation returns to the original Agent card, and does not start a new naked subagent line in the SendMessage round.
    expect(
      await waitForChildEntries([childId], "child session entry is not unique after continuation"),
    ).toEqual([{ childSessionId: childId, inAgentCard: true }]);
    expect(await readBareSubagentRowTexts()).toEqual([]);
    expect(readChildIds(parentId)).toEqual([childId]);
  });
});

function readChildIds(parentId: string): string[] {
  const db = new DatabaseSync(join(paths.storageRoot, "cli", "db", "db.sqlite"), {
    readOnly: true,
  });
  try {
    const rows = db
      .prepare("SELECT id FROM session WHERE parent_id = ? AND task_type = 'subagent_child'")
      .all(parentId) as { id: string }[];
    return rows.map((row) => row.id);
  } finally {
    db.close();
  }
}

/** All sub-session entries on the page and whether they are in the original Agent card. */
async function readChildEntries(): Promise<ChildEntry[]> {
  await expandAssistantHistoriesWithContent();
  return browser.execute(
    (prefix, agentCardTestId) =>
      Array.from(document.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}-"]`)).map(
        (element) => ({
          childSessionId: (element.getAttribute("data-testid") ?? "").slice(prefix.length + 1),
          inAgentCard: element.closest(`[data-testid="${agentCardTestId}"]`) !== null,
        }),
      ),
    TID_V4_SUBAGENT_OPEN_SIDE_PANE,
    testId(TID_CHAT_TOOL_CALL_BLOCK, AGENT_CALL),
  );
}

async function waitForChildEntries(
  childIds: readonly string[],
  timeoutMsg: string,
): Promise<ChildEntry[]> {
  let entries: ChildEntry[] = [];
  await browser
    .waitUntil(
      async () => {
        entries = await readChildEntries();
        return (
          entries.length === childIds.length &&
          entries.every((entry, index) => entry.childSessionId === childIds[index])
        );
      },
      { timeout: 30000, timeoutMsg },
    )
    .catch(() => undefined);
  return entries;
}

/**
 * no and Agent card matched subagent Row only renders `<type> · <state>` summary.
 * The status takes the value of SubagentRow.status (running / success / failed / canceled):
 * Originally written as completed, the completed naked row display `· success`, no match is found, this check will always pass.
 */
async function readBareSubagentRowTexts(): Promise<string[]> {
  await expandAssistantHistoriesWithContent();
  return browser.execute(
    (rowPrefix) =>
      Array.from(document.querySelectorAll<HTMLElement>(`[data-testid^="${rowPrefix}-"]`))
        .map((element) => (element.textContent ?? "").trim())
        .filter((text) => /^\S+ · (running|success|failed|cancelled)\b/u.test(text)),
    TID_V4_ROW,
  );
}
