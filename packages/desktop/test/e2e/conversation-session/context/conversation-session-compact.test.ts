import { clearAppData } from "#e2e/helpers/desktop-app";
import { UPSTREAM_MODEL } from "#e2e/helpers/upstream-provider";
import {
  assertUpstreamRequestCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
  buildReadonlyToolPrompt,
  ensureReadonlyToolFixtureFile,
} from "#e2e/helpers/conversation-session-readonly-tool";
import {
  assertVisibleV4UserMessagesNotContaining,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4ComposerText,
  waitForV4CompactMarker,
  waitForV4Pane,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";

const REPLY = "upstream-e2e-ok";
const COMPACT_REQUEST = "CRITICAL: Respond with TEXT ONLY";

describe("Session Area Compact E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Manually /compact displays the completed bar and initiates a streaming summary request", async function () {
    this.timeout(150000);
    await prepareV4ConversationE2E();
    await ensureReadonlyToolFixtureFile();
    // The old use case uses the removed Chat DOM and assumes non-streaming digests. The current V4 entry and digest protocols are streaming;
    // Two rounds of true read history ensure that the compaction has a preserved tail-round and cannot treat legitimate noops as successful compactions.
    for (const index of [1, 2]) {
      await sendV4Prompt(buildReadonlyToolPrompt(`E2E_COMPACT_INITIAL_${index}`));
      await waitForV4ComposerText("", "Input was not cleared after sending");
      await waitForV4UserMessageContaining(`E2E_COMPACT_INITIAL_${index}`);
      await waitForV4Pane(
        (pane) => !pane.canStop && pane.timelineText.includes(REPLY),
        "Read-only tool precondition turn did not complete",
        60000,
      );
    }
    await sendV4Prompt("/compact");
    await waitForV4ComposerText("", "Input was not cleared after sending /compact");
    const request = await waitForUpstreamNetworkCapture(COMPACT_REQUEST);
    assertUpstreamRequestCapture(request, { expectedText: COMPACT_REQUEST, model: UPSTREAM_MODEL });
    expect(request.requestJson).toMatchObject({ stream: true });
    expect(JSON.stringify(request.requestJson)).toContain(REPLY);
    // V4 uses the timeline row to identify the compression results and no longer projects the operationId of the old Chat.
    await waitForV4CompactMarker({ origin: "manual", status: "success" });
    await assertVisibleV4UserMessagesNotContaining("/compact");
  });
});
