import { countUpstreamRequests } from "#e2e/helpers/conversation-session-network";
import {
  TID_MODEL_PROVIDER_NAV_ITEM,
  TID_V4_COMPOSER_SEND,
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
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import {
  assertUpstreamRequestCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
  UPSTREAM_ALTERNATE_MODEL,
  UPSTREAM_ALTERNATE_PROVIDER_ID,
  UPSTREAM_MODEL,
  UPSTREAM_PROVIDER_ID,
  selectUpstreamProviderModelById,
} from "#e2e/helpers/upstream-provider";
import {
  readLastSelectedAgentConfig,
  restartIntoWorkspacePreservingProfile,
  seedPersistedModelSelection,
  seedReplayProvider,
  waitForSelectedModel,
} from "#e2e/helpers/model-provider-restart";
import { sel } from "#e2e/helpers/selectors";
import {
  E2E_REPLY_TOKEN,
  prepareV4ConversationE2E,
  sendV4Prompt,
  setV4ComposerText,
  getV4ComposerText,
  startNewV4Draft,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("Preserve selection when model is unavailable E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("I56/MAF-01: idle session blocks sending after disabling Provider, and restores after clear selection", async function () {
    this.timeout(180000);
    await prepareV4ConversationE2E({ skipProvider: true });
    await seedReplayProvider({
      // Replay uses the Messages protocol and cannot request another route with the default Chat Completions seed.
      apiFormat: "anthropic-messages",
      id: UPSTREAM_PROVIDER_ID,
      // Reason for repair: The string model only declares the disabled gear, and the max preference planted below will be rejected during cold start.
      // The draft has no legal slot, and the send button for seed messages has been unavailable. The source model declares gears consistent with the preference.
      models: [{ id: UPSTREAM_MODEL, reasoningLevel: { values: ["high", "max"], map: "{}" } }],
      name: "Upstream Fallback Source",
    });
    await seedReplayProvider({
      // Replay uses the Messages protocol and cannot request another route with the default Chat Completions seed.
      apiFormat: "anthropic-messages",
      id: UPSTREAM_ALTERNATE_PROVIDER_ID,
      models: [UPSTREAM_ALTERNATE_MODEL],
      name: "Upstream Fallback Target",
    });
    await seedPersistedModelSelection({
      modelId: UPSTREAM_MODEL,
      providerId: UPSTREAM_PROVIDER_ID,
      reasoningLevel: "max",
    });
    // A complete restart must preserve the browser profile; restoring only the model preferences will lose the API Key login mode.
    await restartIntoWorkspacePreservingProfile();
    await waitForSelectedModel(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL);

    const seedMarker = `E2E_MODEL_FALLBACK_SEED_${Date.now()}`;
    await sendV4Prompt(`${seedMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`);
    await waitForV4TimelineContaining(E2E_REPLY_TOKEN);

    await assertDisabledSelectionAndSelectTarget("Upstream Fallback Target");

    const marker = `E2E_MODEL_FALLBACK_TARGET_${Date.now()}`;
    const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(prompt);
    const capture = await waitForUpstreamNetworkCapture(marker);
    assertUpstreamRequestCapture(capture, {
      expectedText: prompt,
      model: UPSTREAM_ALTERNATE_MODEL,
    });
    await waitForV4TimelineContaining(E2E_REPLY_TOKEN);
  });

  it("I61/MAF-02: After disabling the Provider in a draft, the selection is retained, and the next draft will inherit it after explicitly changing the selection.", async function () {
    this.timeout(180000);
    await prepareV4ConversationE2E({ skipProvider: true });
    await seedReplayProvider({
      // Replay uses the Messages protocol and cannot request another route with the default Chat Completions seed.
      apiFormat: "anthropic-messages",
      id: UPSTREAM_PROVIDER_ID,
      models: [UPSTREAM_MODEL],
      name: "Upstream Draft Fallback Source",
    });
    await seedReplayProvider({
      // Replay uses the Messages protocol and cannot request another route with the default Chat Completions seed.
      apiFormat: "anthropic-messages",
      id: UPSTREAM_ALTERNATE_PROVIDER_ID,
      models: [UPSTREAM_ALTERNATE_MODEL],
      name: "Upstream Draft Fallback Target",
    });
    await seedPersistedModelSelection({
      modelId: UPSTREAM_MODEL,
      providerId: UPSTREAM_PROVIDER_ID,
      reasoningLevel: "max",
    });
    // A complete restart must preserve the browser profile; restoring only the model preferences will lose the API Key login mode.
    await restartIntoWorkspacePreservingProfile();
    await waitForSelectedModel(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL);

    await assertDisabledSelectionAndSelectTarget("Upstream Draft Fallback Target");

    const marker = `E2E_MODEL_FALLBACK_DRAFT_TARGET_${Date.now()}`;
    const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(prompt);
    const capture = await waitForUpstreamNetworkCapture(marker);
    assertUpstreamRequestCapture(capture, {
      expectedText: prompt,
      model: UPSTREAM_ALTERNATE_MODEL,
    });
    await waitForV4TimelineContaining(E2E_REPLY_TOKEN);

    await startNewV4Draft();
    await waitForSelectedModel(UPSTREAM_ALTERNATE_PROVIDER_ID, UPSTREAM_ALTERNATE_MODEL);
  });
});

async function disableProvider(providerId: string) {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 15000 });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"), {
    timeout: 15000,
  });
  await clickTestIdByDom(testId(TID_MODEL_PROVIDER_NAV_ITEM, `custom:${providerId}`), {
    timeout: 30000,
    timeoutMsg: `model provider navigation did not appear: ${providerId}`,
  });
  // Provider start and stop has been changed to a stateful switch, and the old text button positioning no longer corresponds to the actual setting entrance.
  const toggle = $('[data-testid="model-provider-enabled-switch"]');
  await toggle.waitForClickable({ timeout: 15000 });
  expect(await toggle.getAttribute("aria-checked")).toBe("true");
  await toggle.click();
  await browser.waitUntil(async () => (await toggle.getAttribute("aria-checked")) === "false", {
    timeout: 15000,
    timeoutMsg: `model provider was not disabled: ${providerId}`,
  });
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15000 });
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
}

async function assertDisabledSelectionAndSelectTarget(providerName: string) {
  const marker = `E2E_MODEL_UNAVAILABLE_UNSENT_${Date.now()}`;
  await setV4ComposerText(marker);
  await disableProvider(UPSTREAM_PROVIDER_ID);
  // Old use cases treated silent fallback as success. The current contract retains the user's selection, and will only be resumed if the selection is explicitly changed.
  await browser.waitUntil(async () => !(await $(sel(TID_V4_COMPOSER_SEND)).isEnabled()), {
    timeout: 15000,
    timeoutMsg: "send button is still enabled after disabling the current Provider",
  });
  expect(await getV4ComposerText()).toBe(marker);
  expect((await readLastSelectedAgentConfig())?.model).toContain(UPSTREAM_MODEL);
  expect(await countUpstreamRequests({ includes: [marker] })).toBe(0);
  await selectUpstreamProviderModelById(UPSTREAM_ALTERNATE_MODEL, {
    providerId: UPSTREAM_ALTERNATE_PROVIDER_ID,
    providerName,
  });
  await waitForSelectedModel(UPSTREAM_ALTERNATE_PROVIDER_ID, UPSTREAM_ALTERNATE_MODEL);
  expect(await getV4ComposerText()).toBe(marker);
  await $(sel(TID_V4_COMPOSER_SEND)).waitForEnabled({ timeout: 15000 });
}
