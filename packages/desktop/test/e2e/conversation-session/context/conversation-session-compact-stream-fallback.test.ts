// SF is the transport wiring access control of catalog F08: compact must first send a stream request, and then fall back to non-stream after the first leg fails.
import { TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import { clearAppData, setInputValueByTestIdDom } from "#e2e/helpers/desktop-app";
import { waitForUpstreamNetworkCapture } from "#e2e/helpers/upstream-capture";
import { countUpstreamRequestsContainingAll } from "#e2e/helpers/conversation-session-network";
import {
  clickV4Send,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4CompactMarker,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const SEED_MARKER = "E2E_COMPACT_STREAM_FALLBACK_SEED";
const SEED_REPLY = "COMPACT_STREAM_FALLBACK_SEED_OK";
const COMPACT_PROMPT_MARKER = "CRITICAL: Respond with TEXT ONLY";

describe("SF compact stream-first fallback", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After the first leg of stream fails, it only rolls back to non-stream once and completes manual compact.", async function () {
    this.timeout(150000);
    await prepareV4ConversationE2E();

    await sendV4Prompt(`${SEED_MARKER} reply with the seed`);
    await waitForV4TimelineContaining(SEED_REPLY, 45000);
    await waitForV4Pane(
      (snapshot) =>
        !snapshot.canStop && snapshot.sessionId !== "draft" && snapshot.sessionId !== null,
      "compact fallback seed did not return to idle",
      45000,
    );

    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "/compact", {
      timeout: 15000,
      timeoutMsg: "compact fallback composer did not appear",
    });
    await clickV4Send();
    await waitForV4CompactMarker({ origin: "manual", status: "success" }, 90000);

    const compactRequestMarkers = [SEED_MARKER, SEED_REPLY, COMPACT_PROMPT_MARKER];
    await browser.waitUntil(
      async () => (await countUpstreamRequestsContainingAll(compactRequestMarkers)) === 2,
      {
        timeout: 30000,
        timeoutMsg: "compact did not form the two requests: stream failure → non-stream success",
      },
    );

    const fallbackCapture = await waitForUpstreamNetworkCapture(SEED_MARKER);
    expect(fallbackCapture.replay?.fixtureId).toBe("compact-stream-fallback-non-stream-success");
    expect(fallbackCapture.statusCode).toBe(200);
    expect((fallbackCapture.requestJson as { stream?: unknown }).stream).not.toBe(true);
  });
});
