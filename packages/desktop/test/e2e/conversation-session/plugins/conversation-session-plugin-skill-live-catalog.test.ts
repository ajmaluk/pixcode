// Run: pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec ./test/e2e/conversation-session/plugins/conversation-session-plugin-skill-live-catalog.test.ts
// Contract: docs/skills-live-catalog.md. The open session follows the skill directory changes: only one line is appended to the new skill.
// After the plug-in is deactivated, its skill can no longer be loaded, the sent list will not be rewritten, and no deletion notification will be sent.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import { PLUGIN_MCP_PLUGIN_ID } from "#e2e/helpers/plugin-mcp-skill";
import {
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestEvidence,
  waitForUpstreamRequestContaining,
} from "#e2e/helpers/conversation-session-network";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { ensureToolCrossProductFullAccessMode } from "#e2e/helpers/conversation-session-tool-cross-product";

const FIRST_MARKER = "E2E_SKILL_LIVE_FIRST";
const SECOND_MARKER = "E2E_SKILL_LIVE_SECOND";
const THIRD_MARKER = "E2E_SKILL_LIVE_THIRD";
const FIRST_REPLY = "skill-live-first-ok";
const SECOND_REPLY = "skill-live-second-ok";
const THIRD_REPLY = "skill-live-third-ok";
const LOAD_LIVE_TOOL_ID = "toolu_e2e_skill_live_load";
const LOAD_PLUGIN_TOOL_ID = "toolu_e2e_skill_live_plugin";
const LIVE_SKILL_NAME = "e2e-live-skill";
const LIVE_SKILL_LINE = `- ${LIVE_SKILL_NAME}: E2E live catalog skill marker`;
// The body tag only appears in SKILL.md and tool_result, and does not participate in provider matching.
const LIVE_SKILL_BODY = "skill-live-body-marker";
const PLUGIN_SKILL_NAME = "e2e-plugin-mcp-ping:plugin-mcp-ping";
const PLUGIN_SKILL_LINE = `- ${PLUGIN_SKILL_NAME}: E2E workspace Plugin skill marker`;

describe("Skill live catalog in an open session E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("appends a new workspace skill and stops loading a disabled plugin skill", async function () {
    this.timeout(300000);

    await prepareV4ConversationE2E();
    await ensureToolCrossProductFullAccessMode();
    await sendV4Prompt(`${FIRST_MARKER}: Do not call tools; reply with exactly ${FIRST_REPLY}.`);
    await waitForUpstreamRequestContaining(FIRST_MARKER, 60000);
    await waitForV4AssistantMessageContaining(FIRST_REPLY);
    const first = await lastMainRequest(FIRST_MARKER);
    expect(countOf(first, PLUGIN_SKILL_LINE)).toBe(1);
    expect(countOf(first, LIVE_SKILL_LINE)).toBe(0);

    // In the same session: first disable the workspace plug-in, and then create a new workspace skill. Every time you re-read it, it’s the full amount.
    // The time you read about the new skill, you must have also read about the deactivation configuration.
    await disableWorkspacePlugin();
    await writeWorkspaceSkill();

    await sendV4Prompt(
      `${SECOND_MARKER}: Call Skill with ${LIVE_SKILL_NAME}, then reply with exactly ${SECOND_REPLY}.`,
    );
    await waitForV4AssistantMessageContaining(SECOND_REPLY);
    // When the skill tool misses, it is immediately reread in full: the skill just written is not affected by the debounce window.
    const loaded = await getLatestUpstreamToolResultByToolCallId(LOAD_LIVE_TOOL_ID);
    expect(loaded?.content).toContain(LIVE_SKILL_BODY);
    const second = await lastMainRequest(SECOND_MARKER);
    // The new skill will append a row; the sent list will not be rewritten, and the deactivated plug-in skill will not be notified of deletion.
    expect(countOf(second, LIVE_SKILL_LINE)).toBe(1);
    expect(countOf(second, PLUGIN_SKILL_LINE)).toBe(1);

    await sendV4Prompt(
      `${THIRD_MARKER}: Call Skill with ${PLUGIN_SKILL_NAME}, then reply with exactly ${THIRD_REPLY}.`,
    );
    await waitForV4AssistantMessageContaining(THIRD_REPLY);
    const refused = await getLatestUpstreamToolResultByToolCallId(LOAD_PLUGIN_TOOL_ID);
    // The skill that cannot be found is returned by the Skill handler and the executor wrapper (00-tool-change-chain.md "Tool Error Packaging and Text").
    expect(refused?.content).toContain(`<tool_use_error>Unknown skill: ${PLUGIN_SKILL_NAME}`);
    const third = await lastMainRequest(THIRD_MARKER);
    // Subsequent requests will not be repeated.
    expect(countOf(third, LIVE_SKILL_LINE)).toBe(1);
  });
});

async function disableWorkspacePlugin(): Promise<void> {
  const { workspace } = getE2EAppDataPaths();
  const configPath = join(workspace, ".pixcode", "config.json");
  const config = JSON.parse(await readFile(configPath, "utf8")) as {
    plugins?: { enabledPlugins?: Record<string, boolean> };
  };
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        ...config,
        plugins: {
          ...config.plugins,
          enabledPlugins: { ...config.plugins?.enabledPlugins, [PLUGIN_MCP_PLUGIN_ID]: false },
        },
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
}

async function writeWorkspaceSkill(): Promise<void> {
  const { workspace } = getE2EAppDataPaths();
  const directory = join(workspace, ".pixcode", "skills", LIVE_SKILL_NAME);
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "SKILL.md"),
    `---\nname: ${LIVE_SKILL_NAME}\ndescription: E2E live catalog skill marker\n---\n\n${LIVE_SKILL_BODY}\n`,
    "utf8",
  );
}

/** The last main request of this round (without header sidecar); it carries the complete history so far. */
async function lastMainRequest(marker: string): Promise<unknown> {
  const records = await getUpstreamRequestEvidence({ includes: [marker] });
  const record = records.at(-1);
  expect(record).toBeDefined();
  return record?.requestJson;
}

function countOf(requestJson: unknown, text: string): number {
  return JSON.stringify(requestJson).split(text).length - 1;
}
