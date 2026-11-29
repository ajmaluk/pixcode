import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  readSettings,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import {
  E2E_REPLY_TOKEN,
  assertVisibleV4UserMessagesNotContaining,
  clickV4Stop,
  getV4ConversationState,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4ConversationState,
  waitForV4ComposerText,
} from "#e2e/helpers/v4-conversation";
import {
  buildReadonlyToolPrompt,
  ensureReadonlyToolFixtureFile,
} from "#e2e/helpers/conversation-session-readonly-tool";
import { countUpstreamRequestsContaining } from "#e2e/helpers/conversation-session-network";
import {
  getQueueItems,
  waitForQueueContaining,
  waitForQueueOrderContaining,
} from "#e2e/helpers/conversation-session-queue";
import { listToolCallBlocks } from "#e2e/helpers/conversation-session-tool";
import { waitForToastContaining } from "#e2e/helpers/conversation-session-toast";
import { sel } from "#e2e/helpers/selectors";

const TEST_TIMEOUT_MS = 120000;
const COMPACT_REQUEST_SENTINEL = "CRITICAL: Respond with TEXT ONLY";
const COMPACT_QUEUED_TOAST_TEXTS = [
  "Compaction queued and will run in order.",
  // The Chinese copy below matches the zh-CN locale resource.
  "已加入队列，将按顺序压缩上下文。",
];

describe("Conversation Area Turn Steering E2E", () => {
  before(async function () {
    this.timeout(TEST_TIMEOUT_MS);
    await prepareV4ConversationE2E();
    // Reason: Old aggregate helper implicitly created read-only files; V4 use case explicitly preserves tool execution prepend.
    await ensureReadonlyToolFixtureFile();
    await ensureQueueInteractionBehavior();
  });

  afterEach(async () => {
    await stopIfBusy();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When sending ordinary text in the first round of tool calls, it enters the future queue and retains the tool block.", async function () {
    this.timeout(TEST_TIMEOUT_MS);

    await startNewV4Draft();
    const runId = Date.now();
    const basePrompt = buildReadonlyToolPrompt(`E2E_TURN_STEER_TOOL_TEXT_${runId}`);
    const guidedMarker = `E2E_TURN_STEER_TEXT_AFTER_TOOL_${runId}`;
    const guidedPrompt = `E2E_SLOW_STREAM ${guidedMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;

    await sendV4Prompt(basePrompt);
    await waitForV4ComposerText(
      "",
      "turn steer: input was not cleared after the first tool prompt",
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "turn steer: first tool prompt did not enter streaming",
      30000,
    );
    await waitForToolBlock();

    await sendV4Prompt(guidedPrompt);
    await waitForV4ComposerText(
      "",
      "turn steer: input was not cleared after plain follow-up input",
    );

    const queue = await waitForQueueItemContaining(guidedMarker);
    expect(queue.kind).toBe("text");
    expect(await listToolCallBlocks()).not.toHaveLength(0);
  });

  it("Enter the future queue when sending /goal in the first round of running", async function () {
    this.timeout(TEST_TIMEOUT_MS);

    await startNewV4Draft();
    const runId = Date.now();
    const basePrompt = `E2E_SLOW_STREAM E2E_TURN_STEER_GOAL_BASE_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    const goalPrompt = `/goal E2E_SLOW_STREAM E2E_TURN_STEER_GOAL_${runId}: observe the current session without modifying files.`;

    await sendV4Prompt(basePrompt);
    await waitForV4ComposerText("", "turn steer: input was not cleared after the goal base prompt");
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "turn steer: goal base prompt did not enter streaming",
      30000,
    );

    await sendV4Prompt(goalPrompt);
    await waitForV4ComposerText("", "turn steer: input was not cleared after running /goal");

    const queue = await waitForQueueItemContaining(`E2E_TURN_STEER_GOAL_${runId}`);
    expect(queue.kind).toBe("goal");
  });

  it("In the first round of running, when text, /goal, and /compact are cross-sent, they are queued according to the unified FIFO.", async function () {
    this.timeout(TEST_TIMEOUT_MS);

    await startNewV4Draft();
    const runId = Date.now();
    const basePrompt = `E2E_SLOW_STREAM E2E_TURN_STEER_MIXED_BASE_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    const textPrompt = `E2E_SLOW_STREAM E2E_TURN_STEER_MIXED_TEXT_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    const goalPrompt = `/goal E2E_SLOW_STREAM E2E_TURN_STEER_MIXED_GOAL_${runId}: observe the current session without modifying files.`;

    await sendV4Prompt(basePrompt);
    await waitForV4ComposerText(
      "",
      "turn steer: input was not cleared after the mixed base prompt",
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "turn steer: mixed base prompt did not enter streaming",
      30000,
    );

    await sendV4Prompt(textPrompt);
    await waitForV4ComposerText("", "turn steer: input was not cleared after the mixed text");
    let queue = await waitForQueueOrderContaining([`E2E_TURN_STEER_MIXED_TEXT_${runId}`]);
    expect(queue.map((item) => item.kind)).toEqual(["text"]);

    await sendV4Prompt(goalPrompt);
    await waitForV4ComposerText("", "turn steer: input was not cleared after the mixed /goal");
    queue = await waitForQueueOrderContaining([
      `E2E_TURN_STEER_MIXED_TEXT_${runId}`,
      `E2E_TURN_STEER_MIXED_GOAL_${runId}`,
    ]);
    expect(queue.map((item) => item.kind)).toEqual(["text", "goal"]);

    const compactRequestsBefore = await countUpstreamRequestsContaining(COMPACT_REQUEST_SENTINEL);
    await sendV4Prompt("/compact");
    await waitForV4ComposerText("", "turn steer: input was not cleared after the mixed /compact");
    await waitForToastContaining(
      COMPACT_QUEUED_TOAST_TEXTS,
      "turn steer: running /compact did not show the queued toast",
    );
    queue = await waitForQueueOrderContaining([
      `E2E_TURN_STEER_MIXED_TEXT_${runId}`,
      `E2E_TURN_STEER_MIXED_GOAL_${runId}`,
      "/compact",
    ]);
    expect(queue.map((item) => item.kind)).toEqual(["text", "goal", "compact"]);
    await assertVisibleV4UserMessagesNotContaining("/compact");
    expect(await countUpstreamRequestsContaining(COMPACT_REQUEST_SENTINEL)).toBe(
      compactRequestsBefore,
    );
  });
});

async function waitForToolBlock() {
  await browser.waitUntil(async () => (await listToolCallBlocks()).length > 0, {
    timeout: 30000,
    timeoutMsg: "turn steer: no tool block was observed",
  });
}

async function ensureQueueInteractionBehavior() {
  if ((await readSettings()).pixcodeInteractionBehavior === "queue") {
    return;
  }

  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15000,
    timeoutMsg: "turn steer: could not find the settings entry button",
  });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "agentBehavior"), {
    timeout: 15000,
    timeoutMsg: "turn steer: settings page did not show the general section entry",
  });

  // Reason for fix: The file name of this spec will hit the guide seed of WDIO, but M01-M05
  // What is locked is the queue mode product semantics; after becoming a regular member, you must switch back to the queue through the settings page.
  // Avoid mixing guide/turn-steer's M06 behavior into normal queue assertions.
  await clickInteractionBehaviorSelect();
  await clickInteractionBehaviorQueueOption();

  await browser.waitUntil(
    async () => (await readSettings()).pixcodeInteractionBehavior === "queue",
    {
      timeout: 15000,
      timeoutMsg: "turn steer: interaction behavior was not saved as queue",
    },
  );
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15000,
    timeoutMsg: "turn steer: settings page back button did not appear",
  });
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
}

async function clickInteractionBehaviorSelect() {
  await browser.waitUntil(
    async () =>
      browser.execute(() => {
        const triggers = Array.from(document.querySelectorAll<HTMLElement>('[role="combobox"]'));
        const trigger = triggers.find((element) =>
          ["引导", "Guide", "队列", "Queue"].some((label) =>
            (element.innerText || element.textContent || "").includes(label),
          ),
        );
        if (!trigger) {
          return false;
        }
        trigger.scrollIntoView({ block: "center", inline: "nearest" });
        trigger.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            button: 0,
            buttons: 1,
            cancelable: true,
            pointerId: 1,
            pointerType: "mouse",
          }),
        );
        trigger.click();
        return true;
      }),
    {
      timeout: 15000,
      timeoutMsg: "turn steer: could not find the interaction behavior Select",
    },
  );
}

async function clickInteractionBehaviorQueueOption() {
  await browser.waitUntil(
    async () =>
      browser.execute(() => {
        const options = Array.from(
          document.querySelectorAll<HTMLElement>('[role="option"], [data-radix-collection-item]'),
        );
        const option = options.find((element) =>
          ["队列", "Queue"].includes((element.innerText || element.textContent || "").trim()),
        );
        if (!option) {
          return false;
        }
        option.scrollIntoView({ block: "center", inline: "nearest" });
        option.click();
        return true;
      }),
    {
      timeout: 15000,
      timeoutMsg: "turn steer: could not find the interaction behavior queue option",
    },
  );
}

async function waitForQueueItemContaining(text: string) {
  await waitForQueueContaining(text);
  const queue = await getQueueItems();
  const item = queue.find((candidate) => candidate.content.includes(text));
  if (!item) {
    throw new Error(
      `turn steer: could not find ${text} after waiting in the queue; latest=${JSON.stringify(queue)}`,
    );
  }
  return item;
}

async function stopIfBusy() {
  const snapshot = await getV4ConversationState().catch(() => null);
  if (snapshot?.state !== "streaming") {
    return;
  }
  await clickV4Stop().catch(() => undefined);
  await waitForV4ConversationState(
    (candidate) => candidate.state !== "streaming",
    "turn steer did not exit streaming during cleanup",
    30000,
  ).catch(() => undefined);
  await getQueueItems().catch(() => []);
}
