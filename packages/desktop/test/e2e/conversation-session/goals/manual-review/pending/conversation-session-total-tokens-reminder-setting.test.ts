// TT11–TT13 token budget reminder setting switch (docs/conversation-session-case-catalog.md "token budget reminder").
// For specifications, see apps/pixcode-cli/docs/design/v2/loop/meta-user-context.md "Total-tokens reminder".
// The switch is only read when creating or cold restoring the runtime: running tasks keep the original value, new tasks and cold recovery read the latest value; cold recovery system
// The original bytes of the snapshot are sent, and the countdown reminder is collected according to the current value. Sessions written when cold recovery is turned on after shutdown are covered by core tests and TT09.
// Assert that the upstream request body is read.
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_SETTINGS_TOTAL_TOKENS_REMINDER_SWITCH,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  DEFAULT_WORKSPACE,
  readSettings,
} from "#e2e/helpers/desktop-app";
import { getUpstreamRequestEvidence } from "#e2e/helpers/conversation-session-network";
import { ensureReadonlyToolFixtureFile } from "#e2e/helpers/conversation-session-readonly-tool";
import { armDraftRegenerationResendOnce } from "#e2e/helpers/draft-regeneration-resend";
import {
  prepareIncomingMessageCapability,
  switchIncomingMessageCapability,
} from "#e2e/helpers/incoming-message-capability";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import {
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

type Block = Record<string, unknown> & { type?: string };
type Message = { role: string; content: unknown };
type Request = { messages: Message[]; system?: unknown };

const TAG = "<total_tokens>";
const LINE = "<total_tokens>15000000 tokens left</total_tokens>";
// When turned off, the default system dynamic section ends with the `# Memory, notes and feedback` section; when turned on, it is followed by the budget line.
const SYSTEM_END = "work from the context, not intermediate files.";

describe("TT token budget reminder setting switch", () => {
  before(async () => {
    await ensureReadonlyToolFixtureFile();
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("TT11–TT13: New tasks take effect after opening. Switching during running does not affect existing tasks. Cold recovery is based on snapshot and current value.", async function () {
    this.timeout(600_000);
    await prepareV4ConversationE2E({ skipProvider: true });

    // TT11: Closed by default; restart completely after opening, so that subsequent drafts will be created after opening (previously created drafts retain the old values, the same as ToolSearch).
    // New tasks with budget lines and countdown reminders.
    await openSettings();
    expect(await readSwitch()).toBe(false);
    expect((await readSettings()).totalTokensReminderEnabled).not.toBe(true);
    await setSwitch(true);
    await closeSettings();
    await prepareIncomingMessageCapability(false);
    await runTurn("E2E_TT_K1 Read the readonly fixture.", "TT_K1_DONE");
    const taskA = await idleSessionId("A first turn did not complete");
    const [k1, k2] = await requestsByFixture(["tt-k1", "tt-k2"]);
    expect(systemText(k1!).endsWith(`${SYSTEM_END}\n\n${LINE}`)).toBe(true);
    expect(messagesText(k1!)).toContain(LINE);
    // Countdown after tool batch: 15000000 - (1000 + 5).
    expect(messagesText(k2!)).toContain("<total_tokens>14998995 tokens left</total_tokens>");

    // TT12: Off switch. The runtime of A is still in memory and continues to use the opened value; the new task B reads and closes.
    await openSettings();
    await setSwitch(false);
    await closeSettings(taskA);
    await runTurn("E2E_TT_K3 Read it once more.", "TT_K3_DONE");
    await newTask();
    await runTurn("E2E_TT_K5 hello.", "TT_K5_DONE");
    const taskB = await idleSessionId("B first turn did not complete");
    const [k3, k4, k5] = await requestsByFixture(["tt-k3", "tt-k4", "tt-k5"]);
    expect(systemText(k3!)).toBe(systemText(k1!));
    // The new round starts from the last response of the previous round (1102); after tool batch used = 2005 - 1102.
    expect(countTag(k3!)).toBe(3);
    expect(messagesText(k4!)).toContain("<total_tokens>14999097 tokens left</total_tokens>");
    expect(countTag(k4!)).toBe(4);
    expect(systemText(k5!).endsWith(SYSTEM_END)).toBe(true);
    expect(systemText(k5!)).not.toContain(TAG);
    expect(messagesText(k5!)).not.toContain(TAG);

    // TT13: Complete reboot after turning on the switch, B cold recovery. system has no budget line according to the snapshot, and a new round of collection countdown reminder.
    await openSettings();
    await setSwitch(true);
    await closeSettings(taskB);
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE);
    await selectV4TaskById(taskB, 30_000);
    await waitForV4TimelineContaining("TT_K5_DONE");
    await runTurn("E2E_TT_K6 hello after restart.", "TT_K6_DONE");
    const [k6] = await requestsByFixture(["tt-k6"]);
    expect(systemText(k6!)).toBe(systemText(k5!));
    expect(messagesText(k6!)).toContain(LINE);
    expect(countTag(k6!)).toBe(1);
  });
});

async function newTask() {
  // The current pane is A with content, and the preparation helper will create a new draft from the project; the draft is created after turning off the switch.
  await prepareV4ConversationE2E({ skipProvider: true });
  await switchIncomingMessageCapability(false);
  // Cutting the model will cause the draft to be updated; the next time you send it, if the update fails, follow the product prompts and resend it.
  armDraftRegenerationResendOnce();
}

async function runTurn(prompt: string, done: string) {
  await sendV4Prompt(prompt);
  await waitForV4TimelineContaining(done, 120_000);
  await idleSessionId(`${prompt.split(" ")[0]} did not complete`);
}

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
    timeoutMsg: "Could not find the settings entry button",
  });
  await browser.waitUntil(
    async () =>
      browser.execute(
        (pageTestId) => Boolean(document.querySelector(`[data-testid="${pageTestId}"]`)),
        TID_SETTINGS_PAGE,
      ),
    { timeout: 15_000, timeoutMsg: "Settings page did not open" },
  );
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "agentBehavior"), {
    timeout: 15_000,
    timeoutMsg: "Settings page has no behavior and tools section entry",
  });
  await browser.waitUntil(async () => (await readSwitch()) !== null, {
    timeout: 15_000,
    timeoutMsg: "Behavior and tools settings has no token budget reminder toggle",
  });
}

async function closeSettings(expectedSessionId?: string) {
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "Settings page back button did not appear",
  });
  await waitForV4Pane(
    (snapshot) =>
      expectedSessionId ? snapshot.sessionId === expectedSessionId : snapshot.sessionId !== null,
    expectedSessionId
      ? `Session ${expectedSessionId} was not restored after returning to the workspace`
      : "Failed to return to the workspace",
    30_000,
  );
}

async function setSwitch(enabled: boolean) {
  if ((await readSwitch()) !== enabled) {
    await clickTestIdByDom(TID_SETTINGS_TOTAL_TOKENS_REMINDER_SWITCH, {
      timeout: 15_000,
      timeoutMsg: "Token budget reminder toggle is not clickable",
    });
  }
  await browser.waitUntil(
    async () =>
      (await readSwitch()) === enabled &&
      ((await readSettings()).totalTokensReminderEnabled === true) === enabled,
    {
      timeout: 15_000,
      timeoutMsg: `Token budget reminder setting was not saved as ${String(enabled)}`,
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
  }, TID_SETTINGS_TOTAL_TOKENS_REMINDER_SWITCH);
}

/** Get upstream requests by fixture id; each fixture is matched only once. */
async function requestsByFixture(ids: string[]): Promise<Request[]> {
  const records = await getUpstreamRequestEvidence({});
  return ids.map((fixtureId) => {
    const record = records.find((item) => item.fixtureId === fixtureId);
    const request = record?.requestJson as Request | undefined;
    if (!request || !Array.isArray(request.messages))
      throw new Error(`${fixtureId} had no upstream request`);
    return request;
  });
}

function countTag(request: Request): number {
  return messagesText(request).split(TAG).length - 1;
}

function systemText(request: Request): string {
  if (Array.isArray(request.system)) {
    return (request.system as Block[]).map((block) => String(block.text ?? "")).join("\u0000");
  }
  return typeof request.system === "string" ? request.system : "";
}

/** The entire text of messages, including blocks within tool_result. */
function messagesText(request: Request): string {
  return request.messages.map((message) => blocksText(message.content)).join("\n");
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
