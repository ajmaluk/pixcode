// AAB01–AAB02 Subagent always runs in the background switch (docs/conversation-session-case-catalog.md "Subagent always runs in the background").
// For specifications, see apps/pixcode-cli/docs/design/v2/tool/07-subagent.md "Current Implementation of PixCode".
// The switch is enabled by default and is only read when creating a runtime; wdio.conf.ts is turned off for other use cases and is not written for this use case, leaving the product default.
// Wdio determines whether to write based on the worker, so this use case must occupy a worker exclusively: when it is in the same group as other specs, they will be run as enabled, and the playback will not match.
// Assert reads the upstream request body and Composer's background work count. The background block of the Agent card is not read: When the Agent has sub-sessions in the V4 timeline,
// Click the card to open the sub-conversation on the right and do not expand it within the row (agentSummaryAction of ConversationAgentToolCallRow).
import {
  TID_SETTINGS_AGENT_ALWAYS_BACKGROUND_SWITCH,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, readSettings } from "#e2e/helpers/desktop-app";
import { getUpstreamRequestEvidence } from "#e2e/helpers/conversation-session-network";
import {
  getV4ComposerBackgroundWorkCounts,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

type Block = Record<string, unknown> & { type?: string };
type Message = { role: string; content: unknown };
type Tool = { name?: string; description?: string; input_schema?: { properties?: object } };
type Request = { messages: Message[]; tools?: Tool[] };

const LAUNCH = "Async agent launched successfully.";
const ALWAYS_BACKGROUND_LINE =
  "- Subagents run in the background; you'll be notified when one completes.";
const OPTIONAL_BACKGROUND_LINE = "`run_in_background: true` runs the agent asynchronously";
const A_AGENTS = ["toolu_aab_a_plain", "toolu_aab_a_legacy"] as const;
const B_AGENT = "toolu_aab_b_plain";

describe("AAB sub-agent always runs in the background switch", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("AAB01–AAB02: By default, they start in the background when turned on; after turning off, new tasks return to the optional foreground, and running tasks remain unchanged.", async function () {
    this.timeout(600_000);
    await prepareV4ConversationE2E();

    // AAB01: wdio does not write this key; when the app starts, it will write true back to setting.json by default, so it only asserts and does not close.
    expect((await readSettings()).agentAlwaysBackgroundEnabled).not.toBe(false);
    await openSettings();
    expect(await readSwitch()).toBe(true);
    await closeSettings();

    // One call without run_in_background, one with legacy false; both start in the background, A's start wheel ends first.
    await sendV4Prompt("E2E_AAB_A1 Launch two helpers.");
    // When the startup receipt returns, the background task has been registered and Composer displays two background subagents. Place before the closing text: subagent's
    // The fixture delay (8 / 10 seconds) is calculated from the time the request arrives. If you wait until the last round of the parent session, the available window will be eaten up.
    await browser.waitUntil(
      async () => (await getV4ComposerBackgroundWorkCounts())?.subagentCount === 2,
      { timeout: 15_000, timeoutMsg: "Composer did not show two running background subagents" },
    );
    await waitForV4TimelineContaining("AAB_A_LAUNCHED", 120_000);
    const [a1, a2] = await requestsByFixture(["aab-a1", "aab-a2"]);
    expect(agentSchemaKeys(a1!)).not.toContain("run_in_background");
    expect(agentTool(a1!).description).toContain(ALWAYS_BACKGROUND_LINE);
    expect(agentTool(a1!).description).not.toContain(OPTIONAL_BACKGROUND_LINE);
    for (const toolCallId of A_AGENTS) {
      expect(toolResultText(a2!, toolCallId).startsWith(LAUNCH)).toBe(true);
    }

    // After the child agent is completed, the notification starts a new round of the parent session; the two notifications may be divided into two rounds, or they may be combined into one round.
    await browser.waitUntil(
      async () => {
        const text = (await recordsByFixture("aab-a-notify")).map(lastUserText).join("\n");
        return A_AGENTS.every((id) => text.includes(`<tool-use-id>${id}</tool-use-id>`));
      },
      {
        timeout: 120_000,
        timeoutMsg: "both background Agents did not send back <task-notification>",
      },
    );
    const taskA = await idleSessionId("A notification turn did not finish");

    // AAB02: Turn off the switch and do not restart. The running A remains open; then the newly created B returns to the optional run_in_background.
    await openSettings();
    await setSwitch(false);
    await closeSettings(taskA);
    await sendV4Prompt("E2E_AAB_A3 Say done.");
    await waitForV4TimelineContaining("AAB_A3_DONE", 120_000);
    await idleSessionId("A second turn did not finish");
    const [a3] = await requestsByFixture(["aab-a3"]);
    expect(agentSchemaKeys(a3!)).not.toContain("run_in_background");

    // The draft is created after the switch is turned off and will not be read until it is turned off.
    await prepareV4ConversationE2E({ skipProvider: true });
    await sendV4Prompt("E2E_AAB_B1 Run one helper.");
    await waitForV4TimelineContaining("AAB_B_DONE", 120_000);
    await idleSessionId("B first turn did not finish");
    const [b1, b2] = await requestsByFixture(["aab-b1", "aab-b2"]);
    expect(agentSchemaKeys(b1!)).toContain("run_in_background");
    expect(agentTool(b1!).description).toContain(OPTIONAL_BACKGROUND_LINE);
    expect(agentTool(b1!).description).not.toContain(ALWAYS_BACKGROUND_LINE);
    const foregroundResult = toolResultText(b2!, B_AGENT);
    expect(foregroundResult).toContain("E2E_AAB_CHILD_B_DONE");
    expect(foregroundResult).not.toContain(LAUNCH);
    // The foreground subagent has ended this round, and B has no running background work left.
    expect(await getV4ComposerBackgroundWorkCounts()).toBeNull();
  });
});

async function idleSessionId(timeoutMsg: string): Promise<string> {
  const snapshot = await waitForV4Pane(
    (current) => Boolean(current.sessionId && current.sessionId !== "draft") && !current.canStop,
    timeoutMsg,
    120_000,
  );
  return snapshot.sessionId!;
}

async function openSettings() {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "settings entry button not found",
  });
  await browser.waitUntil(
    async () =>
      browser.execute(
        (pageTestId) => Boolean(document.querySelector(`[data-testid="${pageTestId}"]`)),
        TID_SETTINGS_PAGE,
      ),
    { timeout: 15_000, timeoutMsg: "settings page did not open" },
  );
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "agentBehavior"), {
    timeout: 15_000,
    timeoutMsg: "settings page has no Behavior and Tools section entry",
  });
  await browser.waitUntil(async () => (await readSwitch()) !== null, {
    timeout: 15_000,
    timeoutMsg: "Behavior and Tools settings have no subagent background toggle",
  });
}

async function closeSettings(expectedSessionId?: string) {
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "settings page back button did not appear",
  });
  await waitForV4Pane(
    (snapshot) =>
      expectedSessionId ? snapshot.sessionId === expectedSessionId : snapshot.sessionId !== null,
    expectedSessionId
      ? `did not restore Session ${expectedSessionId} after returning to the workspace`
      : "failed to return to the workspace",
    30_000,
  );
}

async function setSwitch(enabled: boolean) {
  if ((await readSwitch()) !== enabled) {
    await clickTestIdByDom(TID_SETTINGS_AGENT_ALWAYS_BACKGROUND_SWITCH, {
      timeout: 15_000,
      timeoutMsg: "subagent background toggle is not clickable",
    });
  }
  await browser.waitUntil(
    async () =>
      (await readSwitch()) === enabled &&
      (await readSettings()).agentAlwaysBackgroundEnabled === enabled,
    {
      timeout: 15_000,
      timeoutMsg: `subagent background setting was not saved as ${String(enabled)}`,
    },
  );
}

function readSwitch(): Promise<boolean | null> {
  return browser.execute((switchTestId) => {
    const control = document.querySelector<HTMLElement>(`[data-testid="${switchTestId}"]`);
    if (!control) return null;
    return (
      control.getAttribute("aria-checked") === "true" ||
      control.getAttribute("data-state") === "checked"
    );
  }, TID_SETTINGS_AGENT_ALWAYS_BACKGROUND_SWITCH);
}

async function recordsByFixture(fixtureId: string): Promise<Request[]> {
  const records = await getUpstreamRequestEvidence({});
  return records
    .filter((record) => record.fixtureId === fixtureId)
    .map((record) => record.requestJson as Request);
}

/** Get upstream requests by fixture id; get the first match for each fixture. */
async function requestsByFixture(ids: string[]): Promise<Request[]> {
  const records = await getUpstreamRequestEvidence({});
  return ids.map((fixtureId) => {
    const request = records.find((item) => item.fixtureId === fixtureId)?.requestJson as
      | Request
      | undefined;
    if (!request || !Array.isArray(request.messages))
      throw new Error(`${fixtureId} has no upstream request`);
    return request;
  });
}

function agentTool(request: Request): Tool {
  const tool = request.tools?.find((item) => item.name === "Agent");
  if (!tool) throw new Error("the request tools do not include Agent");
  return tool;
}

function agentSchemaKeys(request: Request): string[] {
  return Object.keys(agentTool(request).input_schema?.properties ?? {});
}

function toolResultText(request: Request, toolUseId: string): string {
  for (const message of request.messages) {
    if (!Array.isArray(message.content)) continue;
    for (const block of message.content as Block[]) {
      if (block.type === "tool_result" && block.tool_use_id === toolUseId) {
        return blocksText(block.content);
      }
    }
  }
  throw new Error(`the request has no tool_result for ${toolUseId}`);
}

function lastUserText(request: Request): string {
  const last = request.messages.findLast((message) => message.role === "user");
  return last ? blocksText(last.content) : "";
}

function blocksText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return (content as Block[])
    .map((block) =>
      block.type === "tool_result" ? blocksText(block.content) : String(block.text ?? ""),
    )
    .join("");
}
