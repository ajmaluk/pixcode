import { clearAppData } from "#e2e/helpers/desktop-app";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import {
  assertUpstreamRequestCapture,
  assertUpstreamThoughtLevelCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
  countUpstreamRequests,
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  UPSTREAM_MODEL,
  UPSTREAM_SECONDARY_MODEL,
  UPSTREAM_SECONDARY_THOUGHT_LEVEL,
  UPSTREAM_THOUGHT_LEVEL,
  ensureUpstreamModelForE2E,
  selectUpstreamModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  getV4PaneSnapshot,
  getV4CompactMarkers,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4CompactMarker,
  waitForV4ComposerText,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

const ACTION = "E2E_AUTO_ACTIONS";
const COMPACT = "CRITICAL: Respond with TEXT ONLY";
const GATE = "upstream-auto-actions-compact-slow";

describe("The next time the session area sends the model to Auto Compact E2E", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
  });
  beforeEach(async () => {
    await startNewV4Draft();
    await selectConfig(UPSTREAM_MODEL, UPSTREAM_THOUGHT_LEVEL);
  });
  afterEach(async () => {
    if ((await getV4PaneSnapshot()).canStop) await clickV4Stop();
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("N05: Selecting a small window model does not trigger compression, and the next normal input uses the new model.", async function () {
    this.timeout(150000);
    const id = Date.now();
    await sendAndComplete(`${ACTION}_MODEL_SWITCH_GUARD_CONTEXT_${id}`);
    await selectConfig(UPSTREAM_SECONDARY_MODEL, UPSTREAM_SECONDARY_THOUGHT_LEVEL);
    await expectNoMenuCompact();
    const marker = `${ACTION}_PENDING_TEXT_NEXT_${id}`;
    await sendAndComplete(marker);
    await assertModel(marker, UPSTREAM_SECONDARY_MODEL, UPSTREAM_SECONDARY_THOUGHT_LEVEL);
  });

  it("N05: Change back to the original model before sending the message, cancel the selection to be sent and do not trigger compression", async function () {
    this.timeout(150000);
    const id = Date.now();
    await sendAndComplete(`${ACTION}_MODEL_SWITCH_CANCEL_CONTEXT_${id}`);
    await selectConfig(UPSTREAM_SECONDARY_MODEL, UPSTREAM_SECONDARY_THOUGHT_LEVEL);
    await expectNoMenuCompact();
    await selectConfig(UPSTREAM_MODEL, UPSTREAM_THOUGHT_LEVEL);
    await expectNoMenuCompact();
    const marker = `${ACTION}_PENDING_TEXT_CANCEL_${id}`;
    await sendAndComplete(marker);
    await assertModel(marker, UPSTREAM_MODEL, UPSTREAM_THOUGHT_LEVEL);
  });

  it("N06: Change the selected model during automatic compression, keep the original model for the submitted input, and use the new model for the next input", async function () {
    this.timeout(240000);
    const id = Date.now();
    // The current planner retains the latest round; only two rounds of history have compressible partitions, and noops cannot be counted as overwrites.
    for (const phase of ["WARMUP", "READY"]) {
      await sendAndComplete(`${ACTION}_CONTEXT_SEED_${phase}_${id}`);
    }
    const pending = `${ACTION}_PENDING_TEXT_ADMITTED_${id}`;
    await sendV4Prompt(prompt(pending));
    await waitForV4ComposerText("", "input before automatic compaction was not accepted");
    await waitForUpstreamRequest(
      { includes: [COMPACT, ACTION] },
      "no automatic compaction request was produced",
    );
    await waitForV4CompactMarker({ origin: "auto", status: "running" });
    // The real window in transit is maintained by the response latch, and is released only after the menu operation is completed, without relying on delay competition.
    await selectConfig(UPSTREAM_SECONDARY_MODEL, UPSTREAM_SECONDARY_THOUGHT_LEVEL);
    expect(await countUpstreamRequests({ includes: [COMPACT, ACTION] })).toBe(1);
    await releaseControlledReplay(GATE);
    const compact = await waitForUpstreamNetworkCapture(COMPACT);
    assertUpstreamRequestCapture(compact, { expectedText: COMPACT, model: UPSTREAM_MODEL });
    expect(compact.requestJson).toMatchObject({ stream: true });
    expect(compact.responseHeaders["content-type"]).toContain("text/event-stream");
    await waitForV4CompactMarker({ origin: "auto", status: "success" });
    await assertModel(pending, UPSTREAM_MODEL, UPSTREAM_THOUGHT_LEVEL);
    await waitForIdle();
    expect(await countUpstreamRequests({ includes: [COMPACT, ACTION] })).toBe(1);
    const next = `${ACTION}_PENDING_TEXT_AFTER_${id}`;
    await sendV4Prompt(prompt(next));
    await waitForV4ComposerText("", "new input after switching was not accepted");
    // Normal automatic compression can be triggered again after the new input is switched to another small window model; it must use the newly input model.
    // The old fixture hangs every time. If only the first digest is released, the legitimate second compression will be mistakenly reported as stuck.
    await browser.waitUntil(
      async () => (await countUpstreamRequests({ includes: [COMPACT, ACTION] })) === 2,
      {
        timeout: 30000,
        timeoutMsg:
          "new input did not trigger automatic compaction for the target small-window model",
      },
    );
    const summaries = await getUpstreamRequestEvidence({ includes: [COMPACT, ACTION] });
    expect(summaries[1]?.requestJson).toMatchObject({ model: UPSTREAM_SECONDARY_MODEL });
    await releaseControlledReplay(GATE);
    await assertModel(next, UPSTREAM_SECONDARY_MODEL, UPSTREAM_SECONDARY_THOUGHT_LEVEL);
    await waitForIdle();
    expect(await countUpstreamRequests({ includes: [COMPACT, ACTION] })).toBe(2);
  });
});

function prompt(marker: string) {
  return `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
}
async function selectConfig(model: string, thought: string) {
  await selectUpstreamModelById(model);
  await selectUpstreamThoughtLevelValue(thought);
}
async function waitForIdle() {
  await waitForV4ConversationState(
    (state) => state.state === "idle" && state.queueCount === 0,
    "did not return to idle after the input completed",
    90000,
  );
}
async function sendAndComplete(marker: string) {
  await sendV4Prompt(prompt(marker));
  await waitForV4ComposerText("", "plain input was not accepted");
  await waitForUpstreamNetworkCapture(marker);
  await waitForIdle();
}
async function assertModel(marker: string, model: string, thought: string) {
  await waitForUpstreamRequest(
    { lastUserMessageIncludes: [marker], excludes: [COMPACT] },
    "no actual main model request",
  );
  const record = await waitForUpstreamNetworkCapture(marker);
  assertUpstreamRequestCapture(record, { expectedText: marker, model });
  assertUpstreamThoughtLevelCapture(record, thought);
}
async function expectNoMenuCompact() {
  // The current contract only sets the next input intention, and there is no entry to select the model or confirm the compression.
  expect(await getV4CompactMarkers()).toHaveLength(0);
  expect(await countUpstreamRequests({ includes: [COMPACT, ACTION] })).toBe(0);
  expect(
    await browser.execute(
      () =>
        // The CJK literal below matches the zh-CN locale resource; keep it byte-identical.
        document.body.innerText.includes("需要压缩上下文后再切换模型") ||
        document.body.innerText.includes("Compress context before switching models"),
    ),
  ).toBe(false);
}
