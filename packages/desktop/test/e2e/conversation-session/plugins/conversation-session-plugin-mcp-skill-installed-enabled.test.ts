// Status B: The plug-in MCP skill is installed and enabled.
// Proof: After importing/installing and enabling the e2e-plugin-mcp-ping plug-in, the agent will
// 1) Register the plugin MCP tool into the model request tools array;
// 2) allow the model to tune it during real dialogue rounds;
// 3) The corresponding tool-call block appears in chat.
// Before wdio is started, the installPath has been written in <E2E_HOME>/.pixcode/cli/plugins/installed_plugins.json
// record, and explicitly set config.json#plugins.enabledPlugins[id] to true.
// (The installation plugin has defaultEnabled=false, so it must be turned on explicitly to allow
// NodePluginAdapter.resolveEnabled returns true. )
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
import { waitForToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";
import { waitForUpstreamRequestContaining } from "#e2e/helpers/conversation-session-network";
import { ensureToolCrossProductFullAccessMode } from "#e2e/helpers/conversation-session-tool-cross-product";
import {
  PLUGIN_MCP_TOOL_NAME,
  captureArtifactAdvertisesToolName,
  findUpstreamRequestContaining,
} from "#e2e/helpers/plugin-mcp-skill";

const INSTALLED_ENABLED_TIMEOUT_MS = 180000;

describe("Session area Plug-in MCP Skill life cycle E2E / Installed and enabled", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When the plugin is installed and enabled: the request tools array contains mcp__plugin_e2e-plugin-mcp-ping_ping__ping, and the corresponding tool-call block appears in chat.", async function () {
    this.timeout(INSTALLED_ENABLED_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await startNewV4Draft();
    // The new draft has independent permission selection, which must be set on the target draft and cannot be inherited from the previous draft.
    await ensureToolCrossProductFullAccessMode();

    const runId = Date.now();
    const marker = `E2E_PLUGIN_MCP_PING_INSTALLED_ENABLED_${runId}`;
    const prompt = `${marker}: Call the ${PLUGIN_MCP_TOOL_NAME} tool exactly once with message "${marker}", then reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;

    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the installed-and-enabled case first send",
    );
    await waitForV4UserMessageContaining(prompt);
    await waitForUpstreamRequestContaining(marker, 60000);

    const requestRecord = await findUpstreamRequestContaining(marker, 60000);
    expect(requestRecord).not.toBeNull();
    if (!requestRecord) return;
    // Strong evidence: The plugin MCP tool must be in the tools array of the model request.
    expect(captureArtifactAdvertisesToolName(requestRecord.requestJson, PLUGIN_MCP_TOOL_NAME)).toBe(
      true,
    );

    // After quick completion, the tool card will collapse, and reuse will expand the waiter of the work record.
    const block = await waitForToolCallBlockByToolName(PLUGIN_MCP_TOOL_NAME, 60000);
    expect(block.exists).toBe(true);
    expect(block.toolName).toBe(PLUGIN_MCP_TOOL_NAME);

    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "Installed-and-enabled case did not return to idle after completion",
      90000,
    );
  });
});
