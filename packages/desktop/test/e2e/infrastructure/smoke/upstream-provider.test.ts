import { UPSTREAM_MODEL, UPSTREAM_THOUGHT_LEVEL } from "#e2e/helpers/upstream-provider";
import {
  assertUpstreamRequestCapture,
  assertUpstreamThoughtLevelCapture,
  readUpstreamUsageFromCapture,
  waitForContextUsageFromCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";

const UPSTREAM_REPLY_TOKEN =
  process.env.E2E_PROVIDER_EXPECT_REPLY_TEXT?.trim() || "upstream-e2e-ok";
const UPSTREAM_REQUEST_PROMPT =
  process.env.E2E_PROVIDER_PROMPT?.trim() ||
  `Reply with exactly "${UPSTREAM_REPLY_TOKEN}" and no other text.`;

describe("Desktop Upstream Provider E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("It should be possible to configure upstream on the settings page and use the new model to send messages", async function () {
    this.timeout(120000);
    // Reason for repair: after beforeSession resets HOME, the login state will be preset according to the current case; click the welcome page unconditionally
    // This will cause real smoke to falsely report that the login button is missing when running at full capacity. The unified preparation process only logs in when the welcome page actually exists.
    await prepareV4ConversationE2E();

    // Reason for fix: legacy chat-input has been replaced by V4 composer; real provider smoke must go
    // The current product sends the entry, otherwise it will falsely report that the old DOM does not exist before the request is sent.
    await sendV4Prompt(UPSTREAM_REQUEST_PROMPT);

    const captureRecord = await waitForUpstreamNetworkCapture(UPSTREAM_REQUEST_PROMPT);
    assertUpstreamRequestCapture(captureRecord, {
      expectedText: UPSTREAM_REQUEST_PROMPT,
      model: UPSTREAM_MODEL,
    });
    if (UPSTREAM_THOUGHT_LEVEL) {
      assertUpstreamThoughtLevelCapture(captureRecord, UPSTREAM_THOUGHT_LEVEL);
    }
    await waitForV4AssistantMessageContaining(UPSTREAM_REPLY_TOKEN, 90000);
    await waitForContextUsageFromCapture(readUpstreamUsageFromCapture(captureRecord));
  });
});
