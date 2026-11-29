import { openWorkspaceDraftFromSidebar } from "#e2e/helpers/workspace-agent-warmup";
import { decodeCustomModelValue } from "@pixcode/shared";
import {
  TID_CHAT_ERROR_BANNER,
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_MODEL_PROVIDER_API_KEY_INPUT,
  TID_MODEL_PROVIDER_ADD_PROVIDER_BUTTON,
  TID_MODEL_PROVIDER_TEMPLATE_ITEM,
  TID_MODEL_PROVIDER_NAV_ITEM,
  TID_LOGIN_API_KEY_SKIP_BUTTON,
  TID_LOGIN_USE_API_KEY_BUTTON,
  TID_SETTINGS_SECTION_NAV,
  TID_SETTINGS_BACK_BUTTON,
  TID_TASK_ITEM,
  TID_V4_COMPOSER_INPUT,
  TID_V4_COMPOSER_SEND,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  readModelProvider,
  readModelProviders,
  setInputValueByTestIdDom,
  waitForDefaultWorkspaceReady,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import {
  PROVIDER_READINESS_HISTORY_ASSISTANT_TEXT,
  PROVIDER_READINESS_HISTORY_SESSION_ID,
  PROVIDER_READINESS_HISTORY_TITLE,
  PROVIDER_READINESS_HISTORY_USER_TEXT,
} from "#e2e/helpers/provider-readiness-history-fixture";
import {
  selectV4TaskById,
  waitForV4ComposerText,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import {
  countAgentProcessRows,
  isMainRendererUrl,
  isResourceManagerUrl,
  openResourceManager,
  switchToElectronRendererTarget,
  waitForAgentProcessCount,
  waitForResourceManagerReady,
} from "#e2e/helpers/resource-manager";

const E2E_PROVIDER_API_KEY = "e2e-login-api-key";

describe("Provider/model readiness only accesses model execution", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("I23/I24: Empty configuration only starts the only read-only Agent, saves the API Key provider and then reuses and hydrates the draft model.", async function () {
    this.timeout(120000);

    await waitForTestIdByDom(TID_LOGIN_USE_API_KEY_BUTTON, {
      timeout: 30000,
      timeoutMsg:
        "Cold start with empty auth/provider did not show the API key configuration entry",
    });
    await clickTestIdByDom(TID_LOGIN_USE_API_KEY_BUTTON);
    await clickTestIdByDom(TID_LOGIN_API_KEY_SKIP_BUTTON, {
      timeout: 15000,
      timeoutMsg: "The API key login page has no usable skip-for-now entry",
    });
    await waitForDefaultWorkspaceReady(30000);
    await waitForModelConfigMissingBanner();

    // Reason for fix: Just looking at Process Monitor can only prove that the CLI is started, but cannot prove that the user actually got the history.
    // The fixture presets tasks-index membership and CLI session at the same time: the former is responsible for the sidebar row, and the latter must
    // Opens and displays the text via a real sessions-index/conversation read-only subscription.
    await waitForProviderReadinessHistory();
    await selectV4TaskById(PROVIDER_READINESS_HISTORY_SESSION_ID);
    await waitForV4TimelineContaining(PROVIDER_READINESS_HISTORY_USER_TEXT);
    await waitForV4TimelineContaining(PROVIDER_READINESS_HISTORY_ASSISTANT_TEXT);
    // The only read-only Agent requires the same project and cannot be created in an independent virtual directory.
    await openWorkspaceDraftFromSidebar(DEFAULT_WORKSPACE);
    await waitForModelConfigMissingBanner();

    const blockedDraft = "This draft must be preserved and must not enter a pending command";
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, blockedDraft, {
      timeout: 15000,
      timeoutMsg: "The missing-model draft page has no editable composer",
    });
    // The current model access control is prohibited at the button level; waiting for clickability will time out in the correct rejection state.
    expect(await $(`[data-testid="${TID_V4_COMPOSER_SEND}"]`).isEnabled()).toBe(false);
    await waitForV4ComposerText(
      blockedDraft,
      "The missing-model gate did not preserve the composer text",
    );
    expect(
      await browser.execute(() => window.localStorage.getItem("pixcode-v4-pending-commands:v1")),
    ).toBeNull();
    await waitForModelConfigMissingBanner();

    await openResourceManager();
    await switchToElectronRendererTarget(isResourceManagerUrl);
    await waitForResourceManagerReady();
    // Reason for fix: sessions-index is the source of truth for activities and details. If the provider is not ready, it will be completely disabled.
    // The workspace CLI is started, and the text cannot be read even if there is a task-index row; only read-only topics are allowed here.
    // Write paths are still denied by gate control.
    await waitForAgentProcessCount(1, { workspaceNameSuffix: "-pixcodeproject" });

    await switchToElectronRendererTarget(isMainRendererUrl);
    await clickModelSettingsFromMissingBanner();
    const providerId = await createApiKeyProviderFromTemplate();
    await setInputValueByTestIdDom(TID_MODEL_PROVIDER_API_KEY_INPUT, E2E_PROVIDER_API_KEY, {
      timeout: 15000,
      timeoutMsg: "The missing-model banner did not open the API key provider configuration",
    });
    // The API Key is automatically saved when out of focus, and you cannot wait for the draft that is still being edited to be placed on the disk.
    await browser.execute(
      (id) => document.querySelector<HTMLInputElement>(`[data-testid="${id}"]`)?.blur(),
      TID_MODEL_PROVIDER_API_KEY_INPUT,
    );
    const provider = await waitForSavedApiKeyProvider(providerId);
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15000,
      timeoutMsg: "Model provider settings page has no back entry",
    });
    await waitForDefaultWorkspaceReady(30000);

    // Template model members inherit from Registry and are not copied into Personal's personalModelIds.
    // Verify the instance identity and non-empty model selected by the real Composer. Do not treat the Personal empty model list as unsaved.
    await waitForHydratedDraftModel(provider.id);
    await waitForModelConfigMissingBannerCleared();
    // Reason for repair: Model label and banner restoration cannot prove that the submission access control has been lifted; check the original text and button at the same time,
    // Prevent the settings page from being lost in drafts or being disabled even after complete configuration. This status is read-only and does not generate model requests.
    await waitForV4ComposerText(
      blockedDraft,
      "The composer lost its text after saving the provider and returning",
    );
    await browser.waitUntil(() => $(`[data-testid="${TID_V4_COMPOSER_SEND}"]`).isEnabled(), {
      timeout: 15_000,
      timeoutMsg: "The send button is still unavailable after the provider model hydrates",
    });
    expect(
      await browser.execute(() => window.localStorage.getItem("pixcode-v4-pending-commands:v1")),
    ).toBeNull();

    await switchToElectronRendererTarget(isResourceManagerUrl);
    await waitForAgentProcessCount(1, { workspaceNameSuffix: "-pixcodeproject" });

    // Reason for repair: read-only sessions-index has started workspace CLI; provider ready only improves write capabilities.
    // There can still only be one Agent within the stable window to prevent read→write upgrades from repeatedly creating processes.
    await browser.pause(1500);
    expect(await countAgentProcessRows({ workspaceNameSuffix: "-pixcodeproject" })).toBe(1);
  });
});

async function waitForProviderReadinessHistory() {
  const itemTestId = testId(TID_TASK_ITEM, PROVIDER_READINESS_HISTORY_SESSION_ID);
  await waitForTestIdByDom(itemTestId, {
    timeout: 30000,
    timeoutMsg:
      "The seeded tasks-index history row did not appear in the sidebar while the provider was not ready",
  });
  const title = await browser.execute((targetTestId) => {
    return document
      .querySelector<HTMLElement>(`[data-testid="${targetTestId}"]`)
      ?.innerText.replace(/\s+/g, " ")
      .trim();
  }, itemTestId);
  expect(title).toContain(PROVIDER_READINESS_HISTORY_TITLE);
}

async function clickModelSettingsFromMissingBanner() {
  await browser.waitUntil(
    () =>
      browser.execute((bannerTestId) => {
        const banner = document.querySelector<HTMLElement>(`[data-testid="${bannerTestId}"]`);
        const button = Array.from(banner?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
          (candidate) => candidate.querySelector("svg.lucide-settings"),
        );
        if (!button || button.disabled) return false;
        button.click();
        return true;
      }, TID_CHAT_ERROR_BANNER),
    {
      timeout: 15000,
      interval: 100,
      timeoutMsg: "The missing-model banner has no usable model configuration entry",
    },
  );
}

async function createApiKeyProviderFromTemplate(): Promise<string> {
  // API Keys have been moved from the Family connection menu to Template; new Personal identities must be tracked each time they are created.
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"));
  const existingIds = new Set((await readModelProviders()).map((provider) => provider.id));
  await clickTestIdByDom(TID_MODEL_PROVIDER_ADD_PROVIDER_BUTTON);
  await clickTestIdByDom(testId(TID_MODEL_PROVIDER_TEMPLATE_ITEM, "openai"));
  let providerId = "";
  await browser.waitUntil(
    async () => {
      providerId =
        (await readModelProviders()).find((provider) => !existingIds.has(provider.id))?.id ?? "";
      return Boolean(providerId);
    },
    { timeout: 15_000, timeoutMsg: "OpenAI template did not create a Personal Provider" },
  );
  await clickTestIdByDom(testId(TID_MODEL_PROVIDER_NAV_ITEM, `custom:${providerId}`));
  return providerId;
}

async function waitForSavedApiKeyProvider(providerId: string) {
  let latest = await readModelProvider(providerId);
  await browser.waitUntil(
    async () => {
      latest = await readModelProvider(providerId);
      const provider = latest;
      return provider?.apiKey === E2E_PROVIDER_API_KEY;
    },
    {
      timeout: 15000,
      interval: 250,
      timeoutMsg: "After API key login, no structurally usable OpenAI provider/model was saved",
    },
  );
  if (!latest) {
    throw new Error("No OpenAI provider was read after API key login");
  }
  return latest;
}

async function waitForHydratedDraftModel(providerId: string) {
  await browser.waitUntil(
    async () => {
      const value = await browser.execute(
        (id) =>
          document.querySelector<HTMLElement>(`[data-testid="${id}"]`)?.dataset.modelCurrentValue ??
          "",
        TID_CHAT_MODEL_SELECT_TRIGGER,
      );
      // The main input box still uses shared custom: encoding; the provider/model format in the protocol cannot be used as a UI value.
      const selected = decodeCustomModelValue(value);
      return selected?.providerId === providerId && Boolean(selected.modelName);
    },
    {
      timeout: 30_000,
      interval: 250,
      timeoutMsg: `The waiting workspace did not hydrate models for Personal Provider ${providerId}`,
    },
  );
}

async function waitForModelConfigMissingBanner() {
  await waitForTestIdByDom(TID_CHAT_ERROR_BANNER, {
    timeout: 15000,
    timeoutMsg:
      "The draft home without a configured model did not show the modelConfigMissing banner",
  });
  const errorCode = await browser.execute((testId) => {
    return document
      .querySelector<HTMLElement>(`[data-testid="${testId}"]`)
      ?.getAttribute("data-error-code");
  }, TID_CHAT_ERROR_BANNER);
  expect(errorCode).toBe("model_config_missing");
}

async function waitForModelConfigMissingBannerCleared() {
  await browser.waitUntil(
    () =>
      browser.execute(
        (testId) => !document.querySelector(`[data-testid="${testId}"]`),
        TID_CHAT_ERROR_BANNER,
      ),
    {
      timeout: 15000,
      interval: 250,
      timeoutMsg: "The modelConfigMissing banner was not cleared after the draft model hydrated",
    },
  );
}
