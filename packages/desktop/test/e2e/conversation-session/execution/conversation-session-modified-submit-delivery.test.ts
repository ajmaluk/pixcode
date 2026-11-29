import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  TID_V4_COMPOSER_INPUT,
  TID_V4_STOP,
  testId,
} from "@pixcode/shared/test-ids";
import { Key } from "webdriverio";
import {
  INCOMING_MESSAGE_MODES,
  prepareIncomingMessageCapability,
} from "#e2e/helpers/incoming-message-capability";
import { assertAppendOnly, assertPlainUserInput } from "#e2e/helpers/incoming-message-evidence";
import {
  E2E_READONLY_TOOL_FILE_CONTENT,
  ensureReadonlyToolFixtureFile,
} from "#e2e/helpers/conversation-session-readonly-tool";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  readSettings,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import {
  countUpstreamRequestsContaining,
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
  expectNoUpstreamRequestForTextWithin,
  waitForUpstreamRequestContaining,
} from "#e2e/helpers/conversation-session-network";
import { getQueueItems, waitForQueueContaining } from "#e2e/helpers/conversation-session-queue";
import {
  clickV4Stop,
  getV4ConversationState,
  getV4Messages,
  prepareV4ConversationE2E,
  sendV4Prompt,
  setV4ComposerText,
  startNewV4Draft,
  waitForV4ComposerText,
  waitForV4ConversationState,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { sel } from "#e2e/helpers/selectors";

const TEST_TIMEOUT_MS = 180000;
const primaryModifierKey = process.platform === "darwin" ? Key.Command : Key.Control;

describe("Session area modifier key single delivery E2E", () => {
  before(async function () {
    this.timeout(TEST_TIMEOUT_MS);
    await prepareV4ConversationE2E();
    expect((await readSettings()).pixcodeInteractionBehavior).toBe("queue");
  });

  beforeEach(async function () {
    this.timeout(TEST_TIMEOUT_MS);
    await startNewV4Draft();
  });

  afterEach(async () => {
    await stopIfBusy();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  for (const { label, mcs } of INCOMING_MESSAGE_MODES) {
    it(`M06k ${label}: while running with no output yet, Cmd/Ctrl+Enter preempts directly without going through QueueItem`, async function () {
      this.timeout(TEST_TIMEOUT_MS);
      await prepareIncomingMessageCapability(mcs, "queue");
      const runId = Date.now();
      const baseMarker = `E2E_MODIFIED_KEY_BASE_${runId}`;
      await startPreOutputTurn(baseMarker);
      const marker = `E2E_MODIFIED_KEY_SELECTED_${runId}`;
      await setV4ComposerText(marker);

      await submitWithModifiedEnter();

      await waitForV4ComposerText(
        "",
        "Composer did not clear immediately after the pre-output shortcut submission",
        3000,
      );
      expect((await getQueueItems()).some((item) => item.content.includes(marker))).toBe(false);
      await waitForUpstreamRequestContaining(marker, 45000);
      await waitForV4UserMessageContaining(marker);
      expect((await getQueueItems()).some((item) => item.content.includes(marker))).toBe(false);
      expect(await countUpstreamRequestsContaining(marker)).toBe(1);
      // The preempted base prompt has not been output yet: new messages are still queued behind it, in chronological order of human input.
      const [evidence] = await getUpstreamRequestEvidence({
        includes: [marker],
        excludes: ["Generate a concise title"],
      });
      const wire = JSON.stringify((evidence!.requestJson as { messages: unknown[] }).messages);
      expect(wire.indexOf(baseMarker)).toBeGreaterThanOrEqual(0);
      expect(wire.indexOf(marker)).toBeGreaterThan(wire.indexOf(baseMarker));
    });
  }

  for (const { label, mcs } of INCOMING_MESSAGE_MODES) {
    it(`M06k ${label}: after tool results Cmd/Ctrl+Enter preempts; the new message is plain user text and does not rewrite already-sent tool results`, async function () {
      this.timeout(TEST_TIMEOUT_MS);
      await prepareIncomingMessageCapability(mcs, "queue");
      await ensureReadonlyToolFixtureFile();
      const runId = Date.now();
      const baseMarker = `E2E_MODIFIED_TOOL_BASE_${runId}`;
      const marker = `E2E_MODIFIED_TOOL_SELECTED_${runId}`;
      await sendV4Prompt(`${baseMarker}: Read the readonly fixture and keep working.`);
      await waitForUpstreamRequest(
        { includes: [baseMarker, E2E_READONLY_TOOL_FILE_CONTENT] },
        "No complete Read result before preemption",
        30000,
      );
      await waitForV4ConversationState(
        (snapshot) => snapshot.state === "streaming",
        "Did not stay running after Read",
        15000,
      );
      await setV4ComposerText(marker);
      await submitWithModifiedEnter();
      await waitForV4ComposerText("", "Immediate send did not clear the composer", 3000);
      await waitForUpstreamRequestContaining(marker, 45000);
      await waitForV4UserMessageContaining(marker);
      const evidence = await getUpstreamRequestEvidence({
        includes: [marker],
        excludes: ["Generate a concise title"],
      });
      expect(evidence).toHaveLength(1);
      const wire = await assertPlainUserInput(evidence[0]!.requestJson, {
        body: marker,
        evidenceLabel: `send-now-tool-${label}`,
      });
      expect(JSON.stringify(wire.messages.slice(0, wire.index + 1))).toContain(
        '"type":"tool_result"',
      );
      const [heldRequest] = await getUpstreamRequestEvidence({
        includes: [baseMarker, E2E_READONLY_TOOL_FILE_CONTENT],
        excludes: [marker, "Generate a concise title"],
      });
      expect(heldRequest).toBeDefined();
      // The tool_result issued by the preempted request is retained as it is, and the new request is only appended at the end.
      // The token budget reminder is turned off by default, and there is no reminder in the request that will be moved with the new round.
      assertAppendOnly(heldRequest!.requestJson, evidence[0]!.requestJson);
      expect((await getQueueItems()).some((item) => item.content.includes(marker))).toBe(false);
      const userRows = (await getV4Messages("user")).filter((message) =>
        message.text.includes(marker),
      );
      expect(userRows).toHaveLength(1);
      expect(
        await $(`[data-row-id="${userRows[0]!.id}"] [data-v4-user-input-bubble]`).getText(),
      ).toBe(marker);
    });
  }

  it("M06n: Cmd/Ctrl+Enter under guide running only enters the future queue in reverse direction", async () => {
    // Bug reason: beforeEach's global new creation determines cwd according to the current navigation, and falls in an independent directory when run alone;
    // After returning to the settings page, waiting for the fixture project will time out ("the main interface does not switch to the workspace"). First go back to the fixture project draft.
    await prepareV4ConversationE2E();
    await setInteractionBehavior("guide");
    await startNewV4Draft();
    const runId = Date.now();
    await startPreOutputTurn(`E2E_MODIFIED_GUIDE_BASE_${runId}`);
    const marker = `E2E_MODIFIED_GUIDE_QUEUE_${runId}`;
    await setV4ComposerText(marker);

    await submitWithModifiedEnter();

    await waitForV4ComposerText(
      "",
      "Composer did not clear immediately after guide was queued in reverse",
      3000,
    );
    await waitForQueueContaining(marker);
    expect((await getQueueItems()).filter((item) => item.content.includes(marker))).toHaveLength(1);
    await expectNoUpstreamRequestForTextWithin(marker, 1500);
    expect((await readSettings()).pixcodeInteractionBehavior).toBe("guide");
  });
});

async function submitWithModifiedEnter() {
  // Lexical is contenteditable; the generic DOM click helper does not establish real WebDriver keyboard focus,
  // Will cause Cmd/Ctrl+Enter to be sent to the old activeElement, resulting in a false failure of "Product not cleared".
  await $(sel(TID_V4_COMPOSER_INPUT)).click();
  // Use a trusted W3C key action to ensure that the platform's primary modifier key is still pressed when Enter fires.
  await browser
    .action("key")
    .down(primaryModifierKey)
    .down(Key.Enter)
    .up(Key.Enter)
    .up(primaryModifierKey)
    .perform();
}

async function startPreOutputTurn(marker: string) {
  await sendV4Prompt(`E2E_HOLD_STREAM ${marker}`);
  await waitForUpstreamRequestContaining(marker, 30000);
  await waitForV4ConversationState(
    (snapshot) => snapshot.state === "streaming",
    `Baseline turn did not enter the pre-output running window: ${marker}`,
    15000,
  );
  await $(sel(TID_V4_STOP)).waitForDisplayed({
    timeout: 15000,
    timeoutMsg: `Baseline turn is streaming but the composer is not preemptable yet: ${marker}`,
  });
}

async function setInteractionBehavior(behavior: "queue" | "guide") {
  if ((await readSettings()).pixcodeInteractionBehavior === behavior) return;
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "agentBehavior"));
  await browser.waitUntil(
    async () =>
      browser.execute(() => {
        const trigger = Array.from(
          document.querySelectorAll<HTMLElement>('[role="combobox"]'),
        ).find((element) =>
          // The Chinese alternatives below match the zh-CN locale resource.
          ["引导", "Guide", "队列", "Queue"].some((label) => element.innerText.includes(label)),
        );
        if (!trigger) return false;
        trigger.click();
        return true;
      }),
    { timeout: 15000, timeoutMsg: "Could not find the interaction behavior Select" },
  );
  await browser.waitUntil(
    async () =>
      browser.execute(
        (labels) => {
          const option = Array.from(
            document.querySelectorAll<HTMLElement>('[role="option"], [data-radix-collection-item]'),
          ).find((element) => labels.includes(element.innerText.trim()));
          if (!option) return false;
          option.click();
          return true;
        },
        behavior === "guide" ? ["引导", "Guide"] : ["队列", "Queue"],
      ),
    { timeout: 15000, timeoutMsg: `Could not find the interaction behavior ${behavior} option` },
  );
  await browser.waitUntil(
    async () => (await readSettings()).pixcodeInteractionBehavior === behavior,
    {
      timeout: 15000,
      timeoutMsg: `Interaction behavior was not saved as ${behavior}`,
    },
  );
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
}

async function stopIfBusy() {
  const snapshot = await getV4ConversationState().catch(() => null);
  if (snapshot?.state !== "streaming") return;
  await clickV4Stop().catch(() => undefined);
  await waitForV4ConversationState(
    (state) => state.state !== "streaming",
    "The session did not stop while cleaning up the modifier delivery case",
    30000,
  ).catch(() => undefined);
}
