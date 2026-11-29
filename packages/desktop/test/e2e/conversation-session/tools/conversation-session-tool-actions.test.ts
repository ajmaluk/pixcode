import { mkdir, rm, writeFile } from "node:fs/promises";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { resolveE2ERuntimePath, resolveE2EToolPath } from "#e2e/helpers/e2e-runtime-paths";
import {
  E2E_REPLY_TOKEN,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  expandAssistantHistoriesWithContent,
  waitForToolCallBlockByToolName,
} from "#e2e/helpers/conversation-session-tool";

const TOOL_ACTION_RUNTIME_ROOT = resolveE2ERuntimePath("conversation-session-tool-actions");
const TOOL_FILE_PATH = resolveE2EToolPath(
  "conversation-session-tool-actions",
  "tool-action-guard.txt",
);

describe("Session Area Tool Action Guard E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await rm(TOOL_ACTION_RUNTIME_ROOT, { force: true, recursive: true });
    await clearAppData();
  });

  it("Tool call block should not provide edit or fork entry", async function () {
    this.timeout(160000);

    const runId = Date.now();
    await mkdir(TOOL_ACTION_RUNTIME_ROOT, { recursive: true });
    await writeFile(TOOL_FILE_PATH, `E2E_TOOL_FILE_CONTENT_${runId}\n`, "utf-8");

    await prepareV4ConversationE2E();

    const prompt = `E2E_TOOL_ACTION_GUARD_${runId}: Read ${TOOL_FILE_PATH}, then reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(prompt);
    await waitForV4ComposerText("", "Input was not cleared after the tool action guard first send");
    await waitForV4UserMessageContaining(`E2E_TOOL_ACTION_GUARD_${runId}`);

    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "Session did not return to idle after the tool action guard completed",
      90000,
    );
    // V4 separates the tool history from the final body; old assistant containers cannot be found by body.
    await expandAssistantHistoriesWithContent();

    const toolBlock = await waitForToolCallBlockByToolName("Read");
    expect(toolBlock.exists).toBe(true);
    // Reason for repair: The online provider will dynamically generate toolCallId, and the Read tool may also be used by the UI
    // Aggregated into blocks with explore suffix; the stable contract of tool action guard is the tool block itself
    // Do not expose message-level edit/fork entries and cannot rely on fixed IDs.
    expect(toolBlock.toolCallId).toBeTruthy();
    expect(toolBlock.toolName).toBe("Read");
    expect(toolBlock.status).toBe("completed");
    expect(toolBlock.hasEditAction).toBe(false);
    expect(toolBlock.hasForkAction).toBe(false);
  });
});
