import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  UPSTREAM_MODEL,
  UPSTREAM_SECONDARY_MODEL,
  UPSTREAM_SECONDARY_THOUGHT_LEVEL,
  UPSTREAM_THOUGHT_LEVEL,
  selectUpstreamModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  assertUpstreamRequestCapture,
  assertUpstreamThoughtLevelCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
  buildReadonlyToolPrompt,
  ensureReadonlyToolFixtureFile,
} from "#e2e/helpers/conversation-session-readonly-tool";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4CompactMarker,
  waitForV4ComposerText,
  waitForV4Pane,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";

const MARKER = "E2E_MODEL_SWITCH_COMPACT_SEED";
const COMPACT_REQUEST = "CRITICAL: Respond with TEXT ONLY";

describe("Intersection of session area model switching and Compact E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After completed, select secondary and then /compact. The summary will use the new model when submitted.", async function () {
    this.timeout(180000);
    await prepareV4ConversationE2E();
    await ensureReadonlyToolFixtureFile();
    await selectUpstreamModelById(UPSTREAM_MODEL);
    await selectUpstreamThoughtLevelValue(UPSTREAM_THOUGHT_LEVEL);
    // Reason: The old case's one-round short text may be a legal noop, and the old non-stream/operationId is not part of V4.
    // Two rounds of real Read are used to preserve compressible history; both models use ordinary windows, and guard is verified by specialized use cases.
    for (const index of [1, 2]) {
      const marker = `${MARKER}_${index}`;
      await sendV4Prompt(buildReadonlyToolPrompt(marker));
      await waitForV4ComposerText("", "composer input was not cleared after preparing history");
      await waitForV4UserMessageContaining(marker);
      await waitForV4Pane(
        (pane) => !pane.canStop && pane.timelineText.includes("upstream-e2e-ok"),
        "read-only tool history did not complete",
        60000,
      );
    }
    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL);
    await selectUpstreamThoughtLevelValue(UPSTREAM_SECONDARY_THOUGHT_LEVEL);
    // Reason: The old compact lost the Composer selection, resulting in secondary being selected in the menu but the summary still uses the old model.
    // Without sending a normal message first, let the packet capture directly prove that compact itself carries and uses the new option.
    await sendV4Prompt("/compact");
    await waitForV4ComposerText("", "composer input was not cleared after /compact was sent");
    const request = await waitForUpstreamNetworkCapture(COMPACT_REQUEST);
    assertUpstreamRequestCapture(request, {
      expectedText: COMPACT_REQUEST,
      model: UPSTREAM_SECONDARY_MODEL,
    });
    assertUpstreamThoughtLevelCapture(request, UPSTREAM_SECONDARY_THOUGHT_LEVEL);
    expect(request.requestJson).toMatchObject({ stream: true });
    expect(request.responseHeaders["content-type"]).toContain("text/event-stream");
    expect(JSON.stringify(request.requestJson)).toContain(MARKER);
    await waitForV4CompactMarker({ origin: "manual", status: "success" });
  });
});
