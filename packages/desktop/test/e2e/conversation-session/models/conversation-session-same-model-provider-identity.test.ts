import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  assertUpstreamRequestCapture,
  assertUpstreamThoughtLevelCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
  UPSTREAM_ALTERNATE_MODEL,
  UPSTREAM_ALTERNATE_PROVIDER_ID,
  UPSTREAM_ALTERNATE_PROVIDER_NAME,
  UPSTREAM_THOUGHT_LEVEL,
  getUpstreamProviderModelValues,
  getSelectedUpstreamModelLabel,
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  E2E_REPLY_TOKEN,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";

describe("Session area cross-provider model switching E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("I13: After selecting alternate provider, the request should use the model of alternate provider.", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();

    await selectUpstreamProviderModelById(UPSTREAM_ALTERNATE_MODEL, {
      includePlainModelFallback: false,
      providerId: UPSTREAM_ALTERNATE_PROVIDER_ID,
      providerName: UPSTREAM_ALTERNATE_PROVIDER_NAME,
    });
    // The target model may default to max; assertions requesting high must be preconditioned by real UI choices.
    if (UPSTREAM_THOUGHT_LEVEL) await selectUpstreamThoughtLevelValue(UPSTREAM_THOUGHT_LEVEL);
    await assertSelectedAlternateProviderModel();

    const runId = Date.now();
    const marker = `E2E_SAME_MODEL_PROVIDER_IDENTITY_${runId}`;
    const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the first send in the cross-provider model switch case",
    );
    await waitForV4UserMessageContaining(marker);
    await assertSelectedAlternateProviderModel();

    const record = await waitForUpstreamNetworkCapture(marker);
    assertUpstreamRequestCapture(record, {
      expectedText: prompt,
      model: UPSTREAM_ALTERNATE_MODEL,
    });
    if (UPSTREAM_THOUGHT_LEVEL) {
      assertUpstreamThoughtLevelCapture(record, UPSTREAM_THOUGHT_LEVEL);
    }

    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "cross-provider model switch case first turn did not return to idle",
      90000,
    );
  });
});

async function assertSelectedAlternateProviderModel() {
  const label = await getSelectedUpstreamModelLabel();
  // The Models tab of the merge menu only displays models; vendor identity is strictly verified by the composite currentValue below.
  expect(label.title).toBe(UPSTREAM_ALTERNATE_MODEL);
  const acceptedValues = getUpstreamProviderModelValues(UPSTREAM_ALTERNATE_MODEL, {
    includePlainModelFallback: false,
    providerId: UPSTREAM_ALTERNATE_PROVIDER_ID,
  });
  if (!acceptedValues.includes(label.currentValue)) {
    throw new Error(
      `current model did not retain the alternate provider identity and model: ${JSON.stringify({
        acceptedValues,
        label,
        model: UPSTREAM_ALTERNATE_MODEL,
        providerId: UPSTREAM_ALTERNATE_PROVIDER_ID,
      })}`,
    );
  }
}
