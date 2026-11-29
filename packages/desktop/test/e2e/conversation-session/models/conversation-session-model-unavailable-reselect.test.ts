import {
  TID_CHAT_ERROR_BANNER,
  TID_SETTINGS_BACK_BUTTON,
  TID_V4_COMPOSER_SEND,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  pinE2ELocale,
  readModelProviders,
  waitForWorkspaceApp,
  type E2EModelProviderSnapshot,
} from "#e2e/helpers/desktop-app";
import {
  createCustomOpenAIChatCompletionsProvider,
  refreshSeededOpenAIProvidersThroughSettings,
} from "#e2e/helpers/custom-openai-provider";
import { removeCustomProviderFromPersonalConfig } from "#e2e/helpers/custom-openai-provider-store";
import { startConversationModelProviderReplayServer } from "#e2e/helpers/model-provider-replay";
import {
  getSelectedUpstreamModelLabel,
  getUpstreamProviderModelValues,
  selectUpstreamProviderModelById,
  waitForUpstreamModelSelected,
} from "#e2e/helpers/upstream-provider";
import {
  E2E_REPLY_TOKEN,
  getV4ConversationState,
  prepareV4ConversationE2E,
  sendV4Prompt,
  setV4ComposerText,
  waitForV4AssistantMessageContaining,
  waitForV4ComposerText,
  waitForV4ConversationState,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";

// Scenario: The Provider to which the session resident model belongs is removed from the Registry (corresponding to expiration of the experience package/account switching).
// Expectation: The interface displays a "The currently used model is no longer available" banner and the sending is blocked; after reselecting an available model, the banner disappears and sending can continue.
// If the Provider is removed from the shelves, you can delete the custom Provider + refresh the settings page to simulate it, and it does not rely on the account package interface.
const CASE_NAME = "conversation-session-model-unavailable-reselect";
const MODEL_ID = "glm-5.2";
// The CJK banner copy below matches the zh-CN locale resource; keep it byte-identical.
const UNAVAILABLE_BANNER_TEXT = "当前使用的模型已不可用";
// Consistent with the 400 response body of case-local fixtures; used to distinguish historical projection error banners from model invalidation banners.
const PRIOR_ERROR_BANNER_TEXT = "synthetic prior failure before provider removal";
const DISMISS_BANNER_LABEL = "关闭错误提示";

let replay: Awaited<ReturnType<typeof startConversationModelProviderReplayServer>>;

describe("After the session model is removed from the Registry, you are prompted to reselect E2E.", () => {
  before(async () => {
    replay = await startConversationModelProviderReplayServer(CASE_NAME);
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await replay?.stop();
  });

  it("MUR01: After the Provider is removed from the shelves, it first displays the model invalid banner and prevents sending; the banners can be closed individually, and closing is only bound to the selection; sending is resumed after reselection.", async function () {
    this.timeout(360000);
    const runId = Date.now();
    await prepareV4ConversationE2E({ skipProvider: true });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    await pinE2ELocale("zh-CN");

    const stale = await createProvider("Stale Plan", `model-unavailable-stale-${runId}`, runId);
    const fallback = await createProvider(
      "Fallback Plan",
      `model-unavailable-fallback-${runId}`,
      runId,
    );
    const recovery = await createProvider(
      "Recovery Plan",
      `model-unavailable-recovery-${runId}`,
      runId,
    );

    // 1. Establish a session with the Provider that will be discontinued soon.
    await selectProviderModel(stale);
    const primaryMarker = `E2E_MODEL_UNAVAILABLE_PRIMARY_${runId}`;
    await sendV4Prompt(buildPrompt(primaryMarker));
    await waitForV4ComposerText("", "composer input was not cleared after the first send");
    await waitForV4UserMessageContaining(primaryMarker);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    const sessionId = await waitForIdleSession("first send did not complete");

    // 1b. Before delisting, leave a historical projection error (control.lastError) that cannot be retried with 400 and do not close it.
    //     Corresponding regression: After turning off the model failure banner, the historical projection error banner could no longer be turned off (closing the branch judged the original state).
    const priorErrorMarker = `E2E_MODEL_UNAVAILABLE_PRIOR_ERROR_${runId}`;
    await sendV4Prompt(buildPrompt(priorErrorMarker));
    await waitForV4UserMessageContaining(priorErrorMarker);
    await waitForBannerText(
      PRIOR_ERROR_BANNER_TEXT,
      "projected error banner did not show after the 400 terminal state",
    );
    await waitForIdleSession("session did not settle after the 400 terminal state");

    // 2. Delete the Provider from Personal Config and refresh the Registry via the settings page to return to the same session.
    await removeCustomProviderFromPersonalConfig(stale.id);
    await refreshSeededOpenAIProvidersThroughSettings([fallback.name, recovery.name]);
    await waitForV4ConversationState(
      (snapshot) => snapshot.sessionId === sessionId && snapshot.state === "idle",
      "did not return to the original session after refreshing Registry",
      30000,
    );

    // 3. The model invalid banner is displayed before the historical projection error; the send button is still blocked after entering the text (the submission access control and the banner have the same origin).
    await waitForBannerText(
      UNAVAILABLE_BANNER_TEXT,
      "model invalidated banner did not show after the Provider was delisted",
    );
    expect(await bannerContains(PRIOR_ERROR_BANNER_TEXT)).toBe(false);
    await setV4ComposerText(`E2E_MODEL_UNAVAILABLE_BLOCKED_${runId}`);
    await browser.waitUntil(async () => (await readSendButtonState()) === "disabled", {
      timeout: 15000,
      timeoutMsg: "send button is still clickable after the model became invalid",
    });

    // 3b. Close the model failure banner → it is the turn of the historical projection error banner; it must also be closed; after both are closed, there is no banner and sending is still disabled.
    await dismissBanner();
    await waitForBannerText(
      PRIOR_ERROR_BANNER_TEXT,
      "history projected error banner was not queued after closing the model invalidated banner",
    );
    expect(await bannerContains(UNAVAILABLE_BANNER_TEXT)).toBe(false);
    await dismissBanner();
    await browser.waitUntil(async () => (await countBanners()) === 0, {
      timeout: 15000,
      timeoutMsg:
        "history projected error banner cannot be dismissed after closing the model invalidated banner",
    });
    expect(await readSendButtonState()).toBe("disabled");

    // 3c. Ordinary directory refresh (revision change) under the same invalid selection shall not cause the closed banner to pop up again.
    await refreshSeededOpenAIProvidersThroughSettings([fallback.name, recovery.name]);
    await waitForV4ConversationState(
      (snapshot) => snapshot.sessionId === sessionId && snapshot.state === "idle",
      "did not return to the original session after a normal refresh",
      30000,
    );
    expect(await countBanners()).toBe(0);

    // 4. Reselect a provider that is still available: no more banners will pop up, send recovery, and actually complete the round.
    await selectProviderModel(fallback);
    await browser.waitUntil(async () => (await countBanners()) === 0, {
      timeout: 15000,
      timeoutMsg: "a banner popped up again after reselecting an available model",
    });
    await browser.waitUntil(async () => (await readSendButtonState()) === "enabled", {
      timeout: 15000,
      timeoutMsg: "send button is still unavailable after reselecting an available model",
    });
    const recoveredMarker = `E2E_MODEL_UNAVAILABLE_RECOVERED_${runId}`;
    await setV4ComposerText("");
    await sendV4Prompt(buildPrompt(recoveredMarker));
    await waitForV4UserMessageContaining(recoveredMarker);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForIdleSession("send after reselection did not complete");

    // 5. Turn off the record and only bind the option that was turned off: after changing B, B will also be removed from the shelves, the banner must reappear, and sending will be disabled again.
    //    Corresponding regression: the fingerprint once only contained the cause of the failure, B’s banner was swallowed up by A’s closing record, and silent blocking reappeared.
    await removeCustomProviderFromPersonalConfig(fallback.id);
    await refreshSeededOpenAIProvidersThroughSettings([recovery.name]);
    await waitForV4ConversationState(
      (snapshot) => snapshot.sessionId === sessionId && snapshot.state === "idle",
      "did not return to the original session after the second Provider was delisted",
      30000,
    );
    await waitForBannerText(
      UNAVAILABLE_BANNER_TEXT,
      "when the reselected Provider was delisted again, the invalidated banner was swallowed by the earlier dismissal record",
    );
    await browser.waitUntil(async () => (await readSendButtonState()) === "disabled", {
      timeout: 15000,
      timeoutMsg: "send button is still clickable after the second Provider was delisted",
    });

    // 6. Re-select an available provider again: the banner disappears, sending resumes and the round is actually completed.
    await selectProviderModel(recovery);
    await browser.waitUntil(async () => (await countBanners()) === 0, {
      timeout: 15000,
      timeoutMsg: "banner did not disappear after the second reselection of an available model",
    });
    const finalMarker = `E2E_MODEL_UNAVAILABLE_FINAL_${runId}`;
    await sendV4Prompt(buildPrompt(finalMarker));
    await waitForV4UserMessageContaining(finalMarker);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForIdleSession("send after the second reselection did not complete");
  });
});

async function createProvider(label: string, basePath: string, runId: number) {
  const baseURL = `${replay.baseUrl.replace(/\/+$/, "")}/${basePath}`;
  const provider = await createCustomOpenAIChatCompletionsProvider({
    baseURL,
    modelId: MODEL_ID,
    providerName: `${label} E2E ${runId}`,
  });
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15000,
    timeoutMsg: "settings page back button did not appear",
  });
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
  return provider;
}

async function selectProviderModel(provider: E2EModelProviderSnapshot) {
  await selectUpstreamProviderModelById(MODEL_ID, {
    includePlainModelFallback: false,
    providerId: provider.id,
    providerName: provider.name,
  });
  await waitForUpstreamModelSelected(MODEL_ID, {
    includePlainModelFallback: false,
    providerId: provider.id,
  });
  const label = await getSelectedUpstreamModelLabel();
  const accepted = getUpstreamProviderModelValues(MODEL_ID, {
    includePlainModelFallback: false,
    providerId: provider.id,
  });
  if (!accepted.includes(label.currentValue)) {
    throw new Error(`did not select ${provider.name}: ${JSON.stringify({ accepted, label })}`);
  }
}

function buildPrompt(marker: string) {
  return `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
}

async function waitForIdleSession(timeoutMsg: string) {
  const snapshot = await waitForV4ConversationState(
    (candidate) =>
      candidate.state === "idle" && candidate.queueCount === 0 && Boolean(candidate.sessionId),
    timeoutMsg,
    90000,
  );
  if (!snapshot.sessionId) throw new Error(`${timeoutMsg}: sessionId missing`);
  return snapshot.sessionId;
}

/** v4 sends the actual available state of the button; when the button does not exist, it returns missing to avoid misjudgment of "not rendered" as any state. */
async function readSendButtonState() {
  return browser.execute((sendTestId) => {
    const button = document.querySelector<HTMLButtonElement>(`[data-testid="${sendTestId}"]`);
    if (!button) return "missing" as const;
    return button.disabled || button.getAttribute("aria-disabled") === "true"
      ? ("disabled" as const)
      : ("enabled" as const);
  }, TID_V4_COMPOSER_SEND);
}

async function countBanners() {
  return browser.execute(
    (bannerTestId) => document.querySelectorAll(`[data-testid="${bannerTestId}"]`).length,
    TID_CHAT_ERROR_BANNER,
  );
}

/** Click the close button of the current banner (aria-label is fixed to Chinese, preceded by pinE2ELocale("zh-CN")). */
async function dismissBanner() {
  const clicked = await browser.execute(
    (bannerTestId, label) => {
      const banner = document.querySelector<HTMLElement>(`[data-testid="${bannerTestId}"]`);
      const button = banner?.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
      if (!button || button.disabled) return false;
      button.click();
      return true;
    },
    TID_CHAT_ERROR_BANNER,
    DISMISS_BANNER_LABEL,
  );
  if (!clicked) throw new Error("error banner has no clickable close button");
}

async function bannerContains(text: string) {
  return browser.execute(
    (bannerTestId, expected) =>
      Array.from(document.querySelectorAll<HTMLElement>(`[data-testid="${bannerTestId}"]`)).some(
        (node) => (node.innerText ?? "").includes(expected),
      ),
    TID_CHAT_ERROR_BANNER,
    text,
  );
}

async function waitForBannerText(text: string, timeoutMsg: string) {
  try {
    await browser.waitUntil(() => bannerContains(text), { timeout: 30000, timeoutMsg });
  } catch (error) {
    // Bring running state evidence when it fails: the current model of the toolbar, the banner text, and the remaining Providers in Personal Config.
    const diagnostic = await browser.execute(() => ({
      banners: Array.from(
        document.querySelectorAll<HTMLElement>('[data-testid="chat-error-banner"]'),
      ).map((node) => node.innerText.slice(0, 300)),
      modelTrigger: document
        .querySelector<HTMLElement>('[data-testid="chat-model-select-trigger"]')
        ?.outerHTML.slice(0, 600),
      sendButton: document
        .querySelector<HTMLButtonElement>('[data-testid="v4-composer-send"]')
        ?.outerHTML.slice(0, 300),
    }));
    const providers = (await readModelProviders()).map((provider) => ({
      id: provider.id,
      name: provider.name,
      models: provider.models.map((model) => (typeof model === "string" ? model : model.id)),
    }));
    const conversation = await getV4ConversationState();
    throw new Error(`${timeoutMsg}; ${JSON.stringify({ conversation, diagnostic, providers })}`, {
      cause: error,
    });
  }
}
