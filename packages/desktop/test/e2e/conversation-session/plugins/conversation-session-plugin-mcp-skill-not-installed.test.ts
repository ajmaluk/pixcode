// Status A: The plug-in MCP skill does not have a baseline installed.
// Proof: When the user has never imported/installed the e2e-plugin-mcp-ping plug-in, the agent will not
// `mcp__plugin_e2e-plugin-mcp-ping_ping__ping` writes the model request tools array, and the model cannot adjust it.
// E2E home will be cleared before wdio starts; plugin installation records will not be written in this state.
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  E2E_REPLY_TOKEN,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { getToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";
import { waitForUpstreamRequestContaining } from "#e2e/helpers/conversation-session-network";
import {
  PLUGIN_MCP_TOOL_NAME,
  captureArtifactAdvertisesToolName,
  findUpstreamRequestContaining,
} from "#e2e/helpers/plugin-mcp-skill";

const NOT_INSTALLED_TIMEOUT_MS = 180000;

describe("Session area Plug-in MCP Skill life cycle E2E / Baseline not installed", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When the plugin is not installed: the requested tools array does not contain mcp__plugin_e2e-plugin-mcp-ping_ping__ping, and the tool block does not appear in chat.", async function () {
    this.timeout(NOT_INSTALLED_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await startNewV4Draft();

    const runId = Date.now();
    const marker = `E2E_PLUGIN_MCP_PING_NOT_INSTALLED_${runId}`;
    const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;

    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the not-installed baseline first send",
    );
    await waitForV4UserMessageContaining(prompt);
    await waitForUpstreamRequestContaining(marker, 60000);

    const requestRecord = await findUpstreamRequestContaining(marker, 60000);
    expect(requestRecord).not.toBeNull();
    if (!requestRecord) return;
    // Strong evidence: The plugin MCP tool cannot be included in the tools array of the model request.
    expect(captureArtifactAdvertisesToolName(requestRecord.requestJson, PLUGIN_MCP_TOOL_NAME)).toBe(
      false,
    );

    // Soft evidence: There is no tool-call block (normal text round) of the tool on the chat side.
    const block = await getToolCallBlockByToolName(PLUGIN_MCP_TOOL_NAME);
    expect(block).toBeNull();

    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "Not-installed baseline did not return to idle after completion",
      90000,
    );
  });
});
