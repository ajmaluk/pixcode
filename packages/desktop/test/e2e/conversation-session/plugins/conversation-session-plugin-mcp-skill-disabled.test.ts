// Status C: The plug-in MCP skill is installed but disabled.
// Proof: Import e2e-plugin-mcp-ping into installed_plugins.json and then pass
// config.json#plugins.enabledPlugins[id]=false is turned off, the agent will not
// `mcp__plugin_e2e-plugin-mcp-ping_ping__ping` is registered in the model request tools array, and the model cannot adjust it.
// Soft evidence: There is no tool-call block (normal text round) of the tool on the chat side.
// Before wdio is started, the installPath has been written in <E2E_HOME>/.pixcode/cli/plugins/installed_plugins.json
// record, and explicitly set config.json#plugins.enabledPlugins[id] to false.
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

const DISABLED_TIMEOUT_MS = 180000;

describe("Session area Plug-in MCP Skill life cycle E2E / Installed but disabled", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When the plugin is installed but disabled: the requested tools array does not contain mcp__plugin_e2e-plugin-mcp-ping_ping__ping, and the tool block does not appear in chat.", async function () {
    this.timeout(DISABLED_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await startNewV4Draft();

    const runId = Date.now();
    const marker = `E2E_PLUGIN_MCP_PING_DISABLED_${runId}`;
    const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;

    await sendV4Prompt(prompt);
    await waitForV4ComposerText("", "Input was not cleared after the disabled-case first send");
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
      "Disabled case did not return to idle after completion",
      90000,
    );
  });
});
