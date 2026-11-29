/* eslint-disable max-lines -- Upstream E2E initialization includes three sections of probes: setting page, provider store, and model selection. Centralized maintenance facilitates failure diagnosis. */
import { selectCombinedComposerThoughtLevel } from "./composer-model-picker.js";
import { PIXCODE_AGENT_PROVIDER, encodeCustomModelValue } from "@pixcode/shared";
import {
  TID_CHAT_MODEL_SELECT_GROUP,
  TID_CHAT_MODEL_SELECT_ITEM,
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_CHAT_THOUGHT_LEVEL_SELECT_ITEM,
  TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER,
  TID_CHAT_VIEW,
  TID_MODEL_PROVIDER_ADD_MODEL_BUTTON,
  TID_MODEL_PROVIDER_API_KEY_INPUT,
  TID_MODEL_PROVIDER_MODEL_INPUT,
  TID_MODEL_PROVIDER_NAV_ITEM,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  TID_V4_MODEL_CONFIG,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clickTestIdByDom,
  getE2EAppDataPaths,
  readModelProvider,
  readModelProviders,
  setInputValueByTestIdDom,
  waitForDefaultWorkspaceReady,
  waitForTestIdByDom,
  waitForWorkspaceApp,
  type E2EModelProviderSnapshot,
} from "./desktop-app.js";
import { sel } from "./selectors.js";
import { createAndConfigurePersonalProvider } from "./personal-provider-settings.js";
import { saveProviderModelMetadataDialog } from "./provider-model-metadata-dialog.js";
import { resolveUpstreamModels } from "./upstream-recorded-models.js";

export const UPSTREAM_PROVIDER_ID = process.env.E2E_PROVIDER_ID?.trim() || "e2e-upstream";
export const UPSTREAM_PROVIDER_NAV_KEY = `custom:${UPSTREAM_PROVIDER_ID}`;
export const UPSTREAM_ALTERNATE_PROVIDER_ID =
  process.env.E2E_PROVIDER_ALTERNATE_PROVIDER_ID?.trim() || "e2e-upstream-alt";
export const UPSTREAM_ALTERNATE_PROVIDER_NAME =
  process.env.E2E_PROVIDER_ALTERNATE_PROVIDER_NAME?.trim() || "Upstream E2E Alt";
// The model name is controlled by E2E_PROVIDER_MODEL / E2E_PROVIDER_SECONDARY_MODEL. If not set, the recorded model of the playback fixture is used.
export const { model: UPSTREAM_MODEL, secondaryModel: UPSTREAM_SECONDARY_MODEL } =
  resolveUpstreamModels();
export const UPSTREAM_ALTERNATE_MODEL =
  process.env.E2E_PROVIDER_ALTERNATE_MODEL?.trim() || UPSTREAM_SECONDARY_MODEL;
export const UPSTREAM_PROVIDER_NAME = process.env.E2E_PROVIDER_NAME?.trim() || "Upstream";
export const UPSTREAM_THOUGHT_LEVEL = readUpstreamThoughtLevel();
export const UPSTREAM_SECONDARY_THOUGHT_LEVEL =
  process.env.E2E_PROVIDER_SECONDARY_THOUGHT_LEVEL?.trim() || "max";
const E2E_PROVIDER_REPLAY_API_KEY = "e2e-fixture-key";
const MODEL_SELECTION_RECENT_KEY_PREFIX = "pixcode-model-selection-recent-v1";
const UPSTREAM_THOUGHT_LEVEL_MAX_ATTEMPTS = 8;
const UPSTREAM_THOUGHT_LEVEL_LABELS_BY_VALUE: Record<string, string[]> = {
  // zh-CN locale copy: label alternatives accept the localized zh-CN text.
  high: ["High", "高"],
  disabled: ["Disabled", "关闭"],
  enabled: ["Enabled", "开启"],
  max: ["Max", "最高"],
};
export const UPSTREAM_MODEL_VALUES = getUpstreamModelValues(UPSTREAM_MODEL);

function readUpstreamThoughtLevel() {
  if (process.env.E2E_PROVIDER_THOUGHT_LEVEL !== undefined) {
    return process.env.E2E_PROVIDER_THOUGHT_LEVEL.trim();
  }
  return process.env.E2E_PROVIDER_PRESET?.trim() === "glmhighspeed" ? "" : "high";
}

export function getUpstreamApiKey() {
  if (process.env.E2E_PROVIDER_CAPTURE_MODE !== "capture") {
    return E2E_PROVIDER_REPLAY_API_KEY;
  }

  const apiKey = process.env.E2E_PROVIDER_API_KEY?.trim();
  if (!apiKey || apiKey === "xxx") {
    // Reason for repair: Only capture mode will access the real upstream; it cannot be used when capturing fixtures
    // placeholder, otherwise subsequent replay will solidify a failed response. Real recording can be switched to GLM highspeed
    // preset, but the test helper still reuses this set of historical env names to maintain compatibility with old cases.
    throw new Error("E2E_PROVIDER_HTTP_MODE=capture requires E2E_PROVIDER_API_KEY");
  }
  return apiKey;
}

interface EnsureUpstreamProviderOptions {
  /**
   * v4 Vertical Cut (M3): The old ChatInputToolbar has been removed and the model/think depth selection UI has not been rebuilt in the v4 pane.
   * At this time, it relies on the localStorage preference of seedUpstreamToolbarPreferences + CLI workspace catalog
   * Default model parsing, skipping all toolbar interaction steps. Removed this switch after returning the model selection UI to M4.
   */
  skipToolbarSelection?: boolean;
}

export async function ensureUpstreamProviderForE2E(options: EnsureUpstreamProviderOptions = {}) {
  const upstreamApiKey = getUpstreamApiKey();

  await waitForDefaultWorkspaceReady(30000);
  await seedUpstreamToolbarPreferences();
  if (await hasSeededUpstreamProvider(upstreamApiKey)) {
    if (!options.skipToolbarSelection) {
      await selectUpstreamModel();
      await selectUpstreamThoughtLevel();
    }
    return;
  }

  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15000,
    timeoutMsg: "Settings entry button was not found",
  });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });

  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"), {
    timeout: 15000,
    timeoutMsg: "Settings page did not show the model providers section entry",
  });

  if (!(await tryClickUpstreamProviderNavItem())) {
    const createdProvider = await createMissingUpstreamProvider();
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15000,
      timeoutMsg: "Settings page back button did not appear",
    });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    await selectUpstreamProviderModelById(UPSTREAM_MODEL, {
      includePlainModelFallback: false,
      providerId: createdProvider.id,
      providerName: createdProvider.name,
    });
    await selectUpstreamThoughtLevel();
    return;
  }
  await waitForModelProviderNavSelected(UPSTREAM_PROVIDER_NAV_KEY);

  await setInputValueByTestIdDom(TID_MODEL_PROVIDER_API_KEY_INPUT, upstreamApiKey, {
    timeout: 15000,
    timeoutMsg: `${UPSTREAM_PROVIDER_NAME} provider API key input did not appear`,
  });
  await waitForUpstreamProviderSaved(
    (provider) => provider.apiKey.trim().length > 0,
    `${UPSTREAM_PROVIDER_NAME} API key was not saved to e2e app data`,
  );

  const currentProvider = await readModelProvider(UPSTREAM_PROVIDER_ID);
  if (!currentProvider || !hasUpstreamModel(currentProvider, UPSTREAM_MODEL)) {
    await addUpstreamProviderModel(UPSTREAM_MODEL, currentProvider?.models.length ?? 0);
  }

  await waitForUpstreamProviderSaved(
    (provider) => hasUpstreamModel(provider, UPSTREAM_MODEL),
    `${UPSTREAM_PROVIDER_NAME} e2e model was not saved to the provider config`,
  );

  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15000,
    timeoutMsg: "Settings page back button did not appear",
  });
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);

  if (options.skipToolbarSelection) {
    return;
  }
  await selectUpstreamModel();
  if (UPSTREAM_THOUGHT_LEVEL) {
    await selectUpstreamThoughtLevel();
  }
}

async function hasSeededUpstreamProvider(apiKey: string) {
  const currentProvider = await readModelProvider(UPSTREAM_PROVIDER_ID);
  return Boolean(
    currentProvider &&
    currentProvider.enabled !== false &&
    currentProvider.apiKey.trim() === apiKey.trim() &&
    hasUpstreamModel(currentProvider, UPSTREAM_MODEL),
  );
}

async function tryClickUpstreamProviderNavItem() {
  const navTestId = testId(TID_MODEL_PROVIDER_NAV_ITEM, UPSTREAM_PROVIDER_NAV_KEY);
  return browser
    .waitUntil(
      async () => {
        const clicked = await browser.execute((currentTestId) => {
          const element = document.querySelector<HTMLElement>(`[data-testid="${currentTestId}"]`);
          if (
            !element ||
            (element instanceof HTMLButtonElement &&
              (element.disabled || element.getAttribute("aria-disabled") === "true"))
          ) {
            return false;
          }
          element.click();
          return true;
        }, navTestId);
        if (clicked) {
          return true;
        }
        await browser.pause(150);
        return false;
      },
      {
        timeout: 5000,
        timeoutMsg: `Settings page did not show the default ${UPSTREAM_PROVIDER_NAME} provider`,
      },
    )
    .then(() => true)
    .catch(() => false);
}

async function createMissingUpstreamProvider() {
  const baseURL = process.env.E2E_PROVIDER_RUNTIME_BASE_URL?.trim();
  if (!baseURL) {
    throw new Error(
      "E2E_PROVIDER_RUNTIME_BASE_URL is not configured; cannot add a replay provider through settings",
    );
  }

  await createAndConfigurePersonalProvider({
    apiKey: getUpstreamApiKey(),
    baseURL,
    providerName: UPSTREAM_PROVIDER_ID,
  });

  await clickTestIdByDom(TID_MODEL_PROVIDER_ADD_MODEL_BUTTON, {
    timeout: 15000,
    timeoutMsg: "Add model button for the new provider did not appear",
  });
  await addUpstreamProviderModelThroughMetadataDialog(UPSTREAM_MODEL);
  await waitForMetadataDialogClosed(
    "Model metadata dialog for the new provider did not close after saving",
  );

  return waitForCreatedProvider(UPSTREAM_PROVIDER_ID, baseURL, UPSTREAM_MODEL);
}

async function seedUpstreamToolbarPreferences() {
  await browser.execute(
    (workspacePath, keyPrefix, providerId, modelId, thoughtLevel, appProvider) => {
      window.localStorage.setItem(
        `${keyPrefix}:${workspacePath}`,
        JSON.stringify({
          providerId,
          modelId,
          ...(thoughtLevel.trim() ? { options: { reasoningLevel: thoughtLevel.trim() } } : {}),
        }),
      );
      window.localStorage.setItem("pixcode-last-agent-provider", appProvider);
    },
    DEFAULT_WORKSPACE,
    MODEL_SELECTION_RECENT_KEY_PREFIX,
    UPSTREAM_PROVIDER_ID,
    UPSTREAM_MODEL,
    UPSTREAM_THOUGHT_LEVEL,
    PIXCODE_AGENT_PROVIDER,
  );
}

export async function ensureUpstreamModelForE2E(modelId: string) {
  const currentProvider = await readModelProvider(UPSTREAM_PROVIDER_ID);
  if (currentProvider && hasUpstreamModel(currentProvider, modelId)) {
    return;
  }

  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15000,
    timeoutMsg: "Settings entry button was not found",
  });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });

  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"), {
    timeout: 15000,
    timeoutMsg: "Settings page did not show the model providers section entry",
  });
  await clickUpstreamProviderNavItem();
  await waitForModelProviderNavSelected(UPSTREAM_PROVIDER_NAV_KEY);

  const provider = await readModelProvider(UPSTREAM_PROVIDER_ID);
  await addUpstreamProviderModel(modelId, provider?.models.length ?? 0);

  await waitForUpstreamProviderSaved(
    (candidate) => hasUpstreamModel(candidate, modelId),
    `${UPSTREAM_PROVIDER_NAME} e2e model was not saved to the provider config: ${modelId}`,
  );

  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15000,
    timeoutMsg: "Settings page back button did not appear",
  });
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
}

function hasUpstreamModel(
  provider: NonNullable<Awaited<ReturnType<typeof readModelProvider>>>,
  modelId: string,
) {
  // Reason for repair: models of v2 provider store is an array of ModelProviderModelConfig objects.
  // The old helper only uses string includes, which will misjudge existing models as missing.
  return provider.models.some((model) =>
    typeof model === "string" ? model === modelId : model.id === modelId,
  );
}

async function addUpstreamProviderModel(modelId: string, nextModelIndex: number) {
  await clickTestIdByDom(TID_MODEL_PROVIDER_ADD_MODEL_BUTTON, {
    timeout: 15000,
    timeoutMsg: `${UPSTREAM_PROVIDER_NAME} provider Add model button did not appear`,
  });
  const modelInputTestId = testId(TID_MODEL_PROVIDER_MODEL_INPUT, String(nextModelIndex));
  const hasInlineInput = await waitForTestIdByDom(modelInputTestId, {
    timeout: 3000,
    timeoutMsg: `${UPSTREAM_PROVIDER_NAME} provider new model input did not appear`,
  })
    .then(() => true)
    .catch(() => false);

  if (hasInlineInput) {
    await setInputValueByTestIdDom(modelInputTestId, modelId, {
      timeout: 15000,
      timeoutMsg: `${UPSTREAM_PROVIDER_NAME} provider new model input did not appear`,
    });
    return;
  }

  // Reason for repair: The new model in the settings page has been changed from an inline blank line to a metadata pop-up window.
  // E2E helper needs to be compatible with both old and new forms, otherwise it will only fail when adding a second model/variant.
  await addUpstreamProviderModelThroughMetadataDialog(modelId);
}

async function addUpstreamProviderModelThroughMetadataDialog(modelId: string) {
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
        return Boolean(dialog?.querySelector("input"));
      }),
    {
      timeout: 15000,
      timeoutMsg: `${UPSTREAM_PROVIDER_NAME} provider new model metadata dialog did not appear`,
    },
  );

  const inputDiagnostics = await browser.execute(() => {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    if (!dialog) {
      return {
        inputCount: 0,
        reason: "dialog-missing",
        selectedInputIndex: -1,
      };
    }

    const inputs = Array.from(dialog.querySelectorAll<HTMLInputElement>("input"));
    const descriptors = inputs.map((input, index) => ({
      index,
      inputMode: input.getAttribute("inputmode") ?? "",
      label: input.parentElement?.querySelector("label")?.textContent?.trim() ?? "",
      placeholder: input.getAttribute("placeholder") ?? "",
      readOnly: input.readOnly,
      type: input.getAttribute("type") ?? "",
      value: input.value,
    }));
    const selectedInputIndex =
      descriptors.find((descriptor) =>
        [descriptor.label, descriptor.placeholder].some((text) =>
          /^(模型 ID|Model ID)$/i.test(text.trim()),
        ),
      )?.index ??
      descriptors.find((descriptor) => descriptor.inputMode !== "numeric" && !descriptor.readOnly)
        ?.index ??
      -1;
    return {
      descriptors,
      inputCount: inputs.length,
      reason: selectedInputIndex >= 0 ? "model-input-found" : "model-input-missing",
      selectedInputIndex,
    };
  });
  if (inputDiagnostics.selectedInputIndex < 0) {
    throw new Error(
      `${UPSTREAM_PROVIDER_NAME} provider new model metadata dialog has no Model ID input: ${JSON.stringify(
        inputDiagnostics,
      )}`,
    );
  }

  const inputs = await $$('[role="dialog"] input');
  const modelInput = inputs[inputDiagnostics.selectedInputIndex];
  if (!modelInput) {
    throw new Error(
      `${UPSTREAM_PROVIDER_NAME} provider new model metadata dialog input index became invalid: ${JSON.stringify(
        inputDiagnostics,
      )}`,
    );
  }
  await modelInput.waitForDisplayed({ timeout: 5000 });
  await modelInput.setValue(modelId);
  await browser.waitUntil(async () => (await modelInput.getValue()) === modelId, {
    timeout: 5000,
    timeoutMsg: `${UPSTREAM_PROVIDER_NAME} provider new model ID was not written to the input: ${modelId}`,
  });
  await saveProviderModelMetadataDialog(UPSTREAM_PROVIDER_NAME);
}

async function waitForMetadataDialogClosed(timeoutMsg: string) {
  await browser.waitUntil(
    () => browser.execute(() => !document.querySelector<HTMLElement>('[role="dialog"]')),
    {
      timeout: 10000,
      timeoutMsg,
    },
  );
}

async function waitForCreatedProvider(providerName: string, baseURL: string, modelId: string) {
  let latestProviders: E2EModelProviderSnapshot[] = [];
  await browser.waitUntil(
    async () => {
      latestProviders = await readModelProviders();
      const provider = latestProviders.find((candidate) => candidate.name === providerName);
      return Boolean(
        provider &&
        provider.apiKey.trim() === getUpstreamApiKey() &&
        hasEndpoint(provider, baseURL) &&
        hasModel(provider, modelId),
      );
    },
    {
      timeout: 30000,
      timeoutMsg: `New provider was not saved to the local config: ${providerName}`,
    },
  );

  const provider = latestProviders.find((candidate) => candidate.name === providerName);
  if (!provider) {
    throw new Error(`New provider still does not exist after waiting: ${providerName}`);
  }
  return provider;
}

function hasEndpoint(provider: E2EModelProviderSnapshot, baseURL: string) {
  return Object.values(provider.endpoints ?? {}).some((value) => {
    if (typeof value !== "string") {
      return false;
    }
    return value.trim() === baseURL;
  });
}

function hasModel(provider: E2EModelProviderSnapshot, modelId: string) {
  return provider.models.some((model) =>
    typeof model === "string" ? model === modelId : model.id === modelId,
  );
}

async function clickUpstreamProviderNavItem() {
  const navTestId = testId(TID_MODEL_PROVIDER_NAV_ITEM, UPSTREAM_PROVIDER_NAV_KEY);
  let latestReason = "not-started";
  try {
    await browser.waitUntil(
      async () => {
        const clicked = (await browser.execute((currentTestId) => {
          const element = document.querySelector<HTMLElement>(`[data-testid="${currentTestId}"]`);
          if (!element) {
            return { clicked: false, reason: "missing" };
          }
          if (
            element instanceof HTMLButtonElement &&
            (element.disabled || element.getAttribute("aria-disabled") === "true")
          ) {
            return { clicked: false, reason: "disabled" };
          }
          element.click();
          return { clicked: true, reason: "clicked" };
        }, navTestId)) as { clicked: boolean; reason: string };
        latestReason = clicked.reason;
        if (clicked.clicked) {
          return true;
        }

        // Reason for fix: The provider registry of the settings page comes from the host asynchronous snapshot.
        // e2e will reset HOME for every session. When you first enter the settings page, the left navigation may still be in the old section.
        // or loading. Periodically re-enter the model supplier page to avoid misreporting the initialization window as a business failure.
        await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"), {
          timeout: 2000,
          timeoutMsg: "Model providers section entry in settings is not clickable",
        }).catch(() => undefined);
        await browser.pause(250);
        return false;
      },
      {
        timeout: 45000,
        timeoutMsg: `Settings page did not show the default ${UPSTREAM_PROVIDER_NAME} provider`,
      },
    );
  } catch (error) {
    throw new Error(
      `Settings page did not show the default ${UPSTREAM_PROVIDER_NAME} provider: ${latestReason}\n${JSON.stringify(
        await collectProviderNavDiagnostics(navTestId),
        null,
        2,
      )}`,
      { cause: error },
    );
  }
}

async function collectProviderNavDiagnostics(navTestId: string) {
  const providers = await readModelProviders();
  const appDataPaths = getE2EAppDataPaths();
  const dom = await browser.execute(
    (providerNavPrefix, expectedNavTestId, settingsPageTestId) => {
      const navItems = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-testid^="${providerNavPrefix}-"]`),
      ).map((element) => ({
        ariaDisabled: element.getAttribute("aria-disabled"),
        ariaLabel: element.getAttribute("aria-label"),
        ariaSelected: element.getAttribute("aria-selected"),
        disabled: element instanceof HTMLButtonElement ? element.disabled : false,
        state: element.getAttribute("data-state"),
        testId: element.dataset.testid ?? "",
        text: element.innerText.trim(),
      }));
      return {
        bodyText: document.body?.innerText?.slice(0, 1600) ?? "",
        expectedExists: Boolean(document.querySelector(`[data-testid="${expectedNavTestId}"]`)),
        navItems,
        readyState: document.readyState,
        settingsVisible: Boolean(document.querySelector(`[data-testid="${settingsPageTestId}"]`)),
        testIds: Array.from(document.querySelectorAll<HTMLElement>("[data-testid]"))
          .slice(0, 120)
          .map((element) => element.dataset.testid ?? ""),
        url: window.location.href,
      };
    },
    TID_MODEL_PROVIDER_NAV_ITEM,
    navTestId,
    TID_SETTINGS_PAGE,
  );

  return {
    appDataPaths,
    dom,
    providers: providers.map((provider) => ({
      apiKeyLength: provider.apiKey.trim().length,
      enabled: provider.enabled,
      id: provider.id,
      modelCount: provider.models.length,
      models: provider.models.map((model) => (typeof model === "string" ? model : model.id)),
      name: provider.name,
      source: provider.source,
    })),
  };
}

async function waitForModelProviderNavSelected(navKey: string) {
  const navTestId = testId(TID_MODEL_PROVIDER_NAV_ITEM, navKey);
  await browser.waitUntil(
    async () =>
      browser.execute((currentTestId) => {
        const element = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
          (item) => item.dataset.testid === currentTestId,
        );
        // Reason for fix: The selected state of the model supplier navigation is the product state and should not rely on specific CSS classes.
        // The UI now exposes the stable protocol via aria-selected/data-state and E2E reads semantic fields.
        return (
          element?.getAttribute("aria-selected") === "true" ||
          element?.getAttribute("data-state") === "selected"
        );
      }, navTestId),
    {
      timeout: 15000,
      timeoutMsg: `Model provider navigation did not select ${navKey}`,
    },
  );
}

export async function selectUpstreamModel() {
  await selectUpstreamModelById(UPSTREAM_MODEL);
}

export async function selectUpstreamModelById(
  modelId: string,
  options: SelectUpstreamProviderModelOptions = {},
) {
  await selectRegistryProviderModelById(modelId, {
    ...options,
    providerId: UPSTREAM_PROVIDER_ID,
    providerName: UPSTREAM_PROVIDER_NAME,
  });
}

interface SelectUpstreamProviderModelOptions {
  /** The team row uses the complete connection identity; the ordinary Provider uses the registry key by default. */
  providerGroupKey?: string;
  afterModelItemClick?: () => Promise<boolean> | boolean;
  includePlainModelFallback?: boolean;
  providerId?: string;
  providerName?: string;
}

export async function selectRegistryProviderModelById(
  modelId: string,
  {
    afterModelItemClick,
    includePlainModelFallback = true,
    providerId = UPSTREAM_PROVIDER_ID,
    providerName = UPSTREAM_PROVIDER_NAME,
    providerGroupKey = `registry-provider:${providerId}`,
  }: SelectUpstreamProviderModelOptions = {},
) {
  const modelItemTestIds = getUpstreamProviderModelValues(modelId, {
    includePlainModelFallback,
    providerId,
  }).map((value) => testId(TID_CHAT_MODEL_SELECT_ITEM, value));
  const providerGroupTestIds = [testId(TID_CHAT_MODEL_SELECT_GROUP, providerGroupKey)];

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const trigger = $(sel(TID_CHAT_MODEL_SELECT_TRIGGER));
    await trigger.waitForClickable({ timeout: 30000 });
    if (
      !(await isUpstreamModelSelected(modelId, {
        includePlainModelFallback,
        providerId,
      }))
    ) {
      await trigger.click();
      try {
        await browser.waitUntil(
          async () =>
            // Bug reason: catalog hydration may set the target model to the current value after the menu is opened.
            // At this time, the product will unload the current menu item; both the selected item and the appearance of the menu item represent waiting for completion.
            (await isUpstreamModelSelected(modelId, {
              includePlainModelFallback,
              providerId,
            })) || openModelMenuUntilModelVisible(providerGroupTestIds, modelItemTestIds),
          {
            timeout: 45000,
            timeoutMsg: `Chat toolbar did not show ${providerName} e2e model option`,
          },
        );
      } catch (error) {
        throw new Error(
          `Chat toolbar did not show ${providerName} e2e model option: ${modelId}\n${JSON.stringify(
            await collectModelDropdownDiagnostics(modelItemTestIds, providerId),
            null,
            2,
          )}`,
          { cause: error },
        );
      }

      const clickedModelItem = await clickFirstExistingTestId(modelItemTestIds);
      if (!clickedModelItem) {
        if (
          await isUpstreamModelSelected(modelId, {
            includePlainModelFallback,
            providerId,
          })
        ) {
          await waitForModelSwitchIdle(
            `${providerName} model ${modelId} was selected but persistence did not complete`,
          );
          if (
            await isUpstreamModelSelected(modelId, {
              includePlainModelFallback,
              providerId,
            })
          ) {
            return;
          }
        }
        // Reason for fix: Radix Select drop-down items will be remounted with focus/scroll in the portal.
        // After the option has been confirmed to appear in the waiting stage, WebDriver may use selector scroll/click again to get an empty element.
        throw new Error(
          `${providerName} e2e model option still does not exist after waiting: ${modelId}\n${JSON.stringify(
            await collectModelDropdownDiagnostics(modelItemTestIds, providerId),
            null,
            2,
          )}`,
        );
      }

      if (afterModelItemClick && (await afterModelItemClick())) {
        return;
      }

      await waitForUpstreamModelSelected(modelId, {
        includePlainModelFallback,
        providerId,
      });
      if (
        (await trigger.getAttribute("data-composer-combined-model")) === "true" &&
        (await trigger.getAttribute("aria-expanded")) === "true"
      )
        await browser.keys("Escape");
    }

    await waitForModelSwitchIdle(
      `${providerName} model ${modelId} switch persistence did not complete`,
    );
    if (
      await isUpstreamModelSelected(modelId, {
        includePlainModelFallback,
        providerId,
      })
    ) {
      return;
    }
    await browser.pause(250);
  }

  throw new Error(
    `${providerName} model ${modelId} did not stay selected after persistence\n${JSON.stringify(
      await collectModelDropdownDiagnostics(modelItemTestIds, providerId),
      null,
      2,
    )}`,
  );
}

// Compatible with the test helper name of existing upstream scenarios; new scenarios across providers use the above uniformly
// Registry naming to avoid misunderstanding general model selection capabilities as upstream specialized logic.
export const selectUpstreamProviderModelById = selectRegistryProviderModelById;

export async function waitForUpstreamModelSelected(
  modelId: string,
  options: {
    includePlainModelFallback?: boolean;
    providerId?: string;
  } = {},
) {
  await browser.waitUntil(async () => isUpstreamModelSelected(modelId, options), {
    timeout: 15000,
    timeoutMsg: `The upstream model did not switch to ${modelId}`,
  });
}

async function isUpstreamModelSelected(
  modelId: string,
  {
    includePlainModelFallback = true,
    providerId = UPSTREAM_PROVIDER_ID,
  }: {
    includePlainModelFallback?: boolean;
    providerId?: string;
  } = {},
) {
  const expectedValues = getUpstreamProviderModelValues(modelId, {
    includePlainModelFallback,
    providerId,
  });
  return browser.execute(
    (triggerTestId, expectedModel, modelValues) => {
      const trigger = document.querySelector<HTMLElement>(`[data-testid="${triggerTestId}"]`);
      const rawCurrentValue = trigger?.dataset.modelCurrentValue;
      const currentValue = rawCurrentValue?.trim() ?? "";
      if (currentValue && modelValues.includes(currentValue)) {
        return true;
      }
      // Reason for fix: When the custom model is selected, the Radix secondary menu may only display the provider group.
      // The current model item is no longer stably mounted. E2E uses the current selection on the toolbar as the final semantics to avoid misjudgments.
      // Visible text is returned only if the component does not expose data-model-current-value at all; the property exists but is an empty string
      // A clear "unselected/current selection is invalid" placeholder state (ModelConfigSelect always renders this attribute), at this time
      // The trigger text will still display the invalid model id, and matching by text will misjudge "not selected" as "selected" and skip the click.
      return rawCurrentValue === undefined && (trigger?.innerText ?? "").includes(expectedModel);
    },
    TID_CHAT_MODEL_SELECT_TRIGGER,
    modelId,
    expectedValues,
  );
}

export function getSelectedUpstreamModelLabel() {
  return browser.execute((triggerTestId) => {
    const trigger = document.querySelector<HTMLElement>(`[data-testid="${triggerTestId}"]`);
    return {
      ariaLabel: trigger?.getAttribute("aria-label") ?? "",
      currentValue: trigger?.dataset.modelCurrentValue ?? "",
      text: trigger?.innerText.trim() ?? "",
      title: trigger?.querySelector<HTMLElement>("[title]")?.getAttribute("title") ?? "",
    };
  }, TID_CHAT_MODEL_SELECT_TRIGGER);
}

export async function waitForModelSwitchIdle(timeoutMsg = "Model switch did not complete") {
  await browser.waitUntil(
    () =>
      browser.execute((chatViewTestId) => {
        const chatView = document.querySelector<HTMLElement>(`[data-testid="${chatViewTestId}"]`);
        return chatView?.dataset.modelSwitchPending !== "true";
      }, TID_CHAT_VIEW),
    {
      timeout: 30000,
      timeoutMsg,
    },
  );
}

export async function selectUpstreamThoughtLevel() {
  if (!UPSTREAM_THOUGHT_LEVEL) {
    return;
  }

  await selectUpstreamThoughtLevelValue(UPSTREAM_THOUGHT_LEVEL);
}

export async function selectUpstreamThoughtLevelValue(thoughtLevel: string) {
  if (!thoughtLevel) {
    return;
  }

  if (await selectCombinedComposerThoughtLevel(thoughtLevel)) {
    await waitForUpstreamThoughtLevelSelectedValue(thoughtLevel);
    return;
  }
  await waitForTestIdByDom(TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER, {
    timeout: 45000,
    timeoutMsg: "Chat toolbar did not show upstream thought-level picker",
  });
  if (await isUpstreamThoughtLevelSelected(thoughtLevel)) {
    await waitForModelSwitchIdle(
      `upstream thought level ${thoughtLevel} was selected but persistence did not complete`,
    );
    return;
  }

  const itemTestId = testId(TID_CHAT_THOUGHT_LEVEL_SELECT_ITEM, thoughtLevel);

  for (let attempt = 0; attempt < UPSTREAM_THOUGHT_LEVEL_MAX_ATTEMPTS; attempt += 1) {
    await clickTestIdByDom(TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER, {
      timeout: 15000,
      timeoutMsg: "Chat toolbar thought-level picker is not clickable",
    });
    await browser.pause(150);

    if (await hasUpstreamThoughtLevelItem(itemTestId)) {
      await clickTestIdByDom(itemTestId, {
        timeout: 15000,
        timeoutMsg: `Chat toolbar ${thoughtLevel} thought-level option is not clickable`,
      });
      await waitForUpstreamThoughtLevelSelected(
        thoughtLevel,
        `The upstream thought level did not switch to ${thoughtLevel}`,
      );
      await waitForModelSwitchIdle(
        `upstream thought level ${thoughtLevel} switch persistence did not complete`,
      );
      return;
    }

    // Reason for repair: In the small width/specific toolbar form, the depth of thinking is a cycle button and will not be mounted.
    // Radix SelectItem. At this time, a click is a real user switching action.
    if (await isUpstreamThoughtLevelSelected(thoughtLevel)) {
      await waitForModelSwitchIdle(
        `upstream thought level ${thoughtLevel} switch persistence did not complete`,
      );
      return;
    }
  }

  throw new Error(
    `Chat toolbar could not switch to ${thoughtLevel} thought level\n${JSON.stringify(
      await collectThoughtLevelDiagnostics(itemTestId),
      null,
      2,
    )}`,
  );
}

export async function waitForUpstreamThoughtLevelSelectedValue(thoughtLevel: string) {
  await waitForUpstreamThoughtLevelSelected(
    thoughtLevel,
    `The upstream thought level did not switch to ${thoughtLevel}`,
  );
}

async function waitForUpstreamThoughtLevelSelected(thoughtLevel: string, timeoutMsg: string) {
  try {
    await browser.waitUntil(async () => isUpstreamThoughtLevelSelected(thoughtLevel), {
      timeout: 15000,
      timeoutMsg,
    });
  } catch (error) {
    throw new Error(
      `${timeoutMsg}\n${JSON.stringify(
        await collectThoughtLevelDiagnostics(
          testId(TID_CHAT_THOUGHT_LEVEL_SELECT_ITEM, thoughtLevel),
        ),
        null,
        2,
      )}`,
      { cause: error },
    );
  }
}

async function isUpstreamThoughtLevelSelected(thoughtLevel: string) {
  return browser.execute(
    (triggerTestId, modelConfigTestId, expectedValue, expectedLabels, defaultWorkspace) => {
      const normalize = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();
      const readCurrentThoughtLevel = () => {
        const e2eWindow = window as Window & {
          __pixcodeSessionStoreE2E?: {
            getState: () => {
              getWorkspaceState?: (
                workspacePath: string,
                workspaceIdentity?: string,
              ) => {
                activeTaskId?: string | null;
                configOptions?: Array<{
                  category?: string;
                  currentValue?: unknown;
                  id?: string;
                  type?: string;
                }> | null;
                taskConfigOptionsByTaskId?: Record<
                  string,
                  Array<{
                    category?: string;
                    currentValue?: unknown;
                    id?: string;
                    type?: string;
                  }>
                >;
              };
            };
          };
        };
        const workspaceState = e2eWindow.__pixcodeSessionStoreE2E
          ?.getState()
          .getWorkspaceState?.(defaultWorkspace);
        const readFromOptions = (
          options:
            | Array<{
                category?: string;
                currentValue?: unknown;
                id?: string;
                type?: string;
              }>
            | null
            | undefined,
        ) => {
          const option = (options ?? []).find(
            (candidate) =>
              (candidate.category ?? candidate.id) === "thought_level" &&
              candidate.type === "select",
          );
          return typeof option?.currentValue === "string" ? option.currentValue : "";
        };
        const activeTaskId = workspaceState?.activeTaskId ?? null;
        const taskValue =
          activeTaskId && workspaceState?.taskConfigOptionsByTaskId
            ? readFromOptions(workspaceState.taskConfigOptionsByTaskId[activeTaskId])
            : "";
        return taskValue || readFromOptions(workspaceState?.configOptions);
      };

      const v4CurrentValue = document
        .querySelector<HTMLElement>(`[data-testid="${modelConfigTestId}"]`)
        ?.dataset.thought?.trim();
      const currentValue = v4CurrentValue || readCurrentThoughtLevel();
      const trigger = document.querySelector<HTMLElement>(`[data-testid="${triggerTestId}"]`);
      const expected = [expectedValue, ...expectedLabels].map(normalize);
      if (currentValue) {
        // Reason for fix: The trigger text during Select opening/animation could contain multiple options at the same time.
        // The currentValue of the store is the real depth of thinking that will be read by the initial request.
        return expected.includes(normalize(currentValue));
      }

      const candidates = [
        trigger?.getAttribute("aria-label") ?? "",
        trigger?.innerText ?? "",
        trigger?.textContent ?? "",
      ].map(normalize);

      // Reason for repair: The product semantics is "the current thinking depth has selected high", not "a certain drop-down item exists".
      // The accessible label of trigger is read here and is compatible with the two UI forms of select and cycle.
      return candidates.some((value) => expected.includes(value));
    },
    TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER,
    TID_V4_MODEL_CONFIG,
    thoughtLevel,
    getUpstreamThoughtLevelLabels(thoughtLevel),
    DEFAULT_WORKSPACE,
  );
}

export function getSelectedUpstreamThoughtLevelLabel() {
  return browser.execute(
    (triggerTestId, modelConfigTestId, defaultWorkspace) => {
      const readCurrentValue = () => {
        const e2eWindow = window as Window & {
          __pixcodeSessionStoreE2E?: {
            getState: () => {
              getWorkspaceState?: (
                workspacePath: string,
                workspaceIdentity?: string,
              ) => {
                activeTaskId?: string | null;
                configOptions?: Array<{
                  category?: string;
                  currentValue?: unknown;
                  id?: string;
                  type?: string;
                }> | null;
                taskConfigOptionsByTaskId?: Record<
                  string,
                  Array<{
                    category?: string;
                    currentValue?: unknown;
                    id?: string;
                    type?: string;
                  }>
                >;
              };
            };
          };
        };
        const workspaceState = e2eWindow.__pixcodeSessionStoreE2E
          ?.getState()
          .getWorkspaceState?.(defaultWorkspace);
        const readFromOptions = (
          options:
            | Array<{
                category?: string;
                currentValue?: unknown;
                id?: string;
                type?: string;
              }>
            | null
            | undefined,
        ) => {
          const option = (options ?? []).find(
            (candidate) =>
              (candidate.category ?? candidate.id) === "thought_level" &&
              candidate.type === "select",
          );
          return typeof option?.currentValue === "string" ? option.currentValue : "";
        };
        const activeTaskId = workspaceState?.activeTaskId ?? null;
        const taskValue =
          activeTaskId && workspaceState?.taskConfigOptionsByTaskId
            ? readFromOptions(workspaceState.taskConfigOptionsByTaskId[activeTaskId])
            : "";
        return taskValue || readFromOptions(workspaceState?.configOptions);
      };

      const v4CurrentValue = document
        .querySelector<HTMLElement>(`[data-testid="${modelConfigTestId}"]`)
        ?.dataset.thought?.trim();
      const trigger = document.querySelector<HTMLElement>(`[data-testid="${triggerTestId}"]`);
      return {
        ariaLabel: trigger?.getAttribute("aria-label") ?? "",
        // Reason for repair: After V4 projection has been confirmed to switch, the legacy store may still retain the previous level;
        // The diagnostic helper must use the same authoritative source of truth as the actual selection helper.
        currentValue: v4CurrentValue || readCurrentValue(),
        text: trigger?.innerText.trim() ?? "",
        title: trigger?.getAttribute("title") ?? "",
      };
    },
    TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER,
    TID_V4_MODEL_CONFIG,
    DEFAULT_WORKSPACE,
  );
}

function getUpstreamModelValues(modelId: string) {
  return getUpstreamProviderModelValues(modelId);
}

export function getUpstreamProviderModelValues(
  modelId: string,
  {
    includePlainModelFallback = true,
    providerId = UPSTREAM_PROVIDER_ID,
  }: {
    includePlainModelFallback?: boolean;
    providerId?: string;
  } = {},
) {
  const values = [`${providerId}/${modelId}`, encodeCustomModelValue(providerId, modelId)];
  if (includePlainModelFallback) {
    values.push(modelId);
  }
  return values;
}

export function getUpstreamThoughtLevelLabels(thoughtLevel: string) {
  return UPSTREAM_THOUGHT_LEVEL_LABELS_BY_VALUE[thoughtLevel] ?? [];
}

async function hasUpstreamThoughtLevelItem(itemTestId: string) {
  return browser.execute((currentTestId) => {
    return Boolean(document.querySelector(`[data-testid="${currentTestId}"]`));
  }, itemTestId);
}

async function waitForUpstreamProviderSaved(
  predicate: (provider: NonNullable<Awaited<ReturnType<typeof readModelProvider>>>) => boolean,
  timeoutMsg: string,
) {
  await browser.waitUntil(
    async () => {
      const provider = await readModelProvider(UPSTREAM_PROVIDER_ID);
      return Boolean(provider && predicate(provider));
    },
    {
      timeout: 15000,
      timeoutMsg,
    },
  );
}

/** When the main model menu is open, expand the real Provider submenu for candidate and selection state assertions. */
export async function openComposerProviderList() {
  const trigger = $('[data-testid="composer-provider-trigger"]');
  await trigger.waitForClickable({ timeout: 15000 });
  if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
  await $("[data-composer-provider-list]").waitForDisplayed({ timeout: 15000 });
}

async function openModelMenuUntilModelVisible(
  providerGroupTestIds: string[],
  modelItemTestIds: string[],
) {
  // Reason for repair: The model menu has two forms: it may be grouped by provider in wide screen, and it will be in narrow screen/specific status.
  // Expand directly to a list of model items. The semantics of the use case is "the user can select the target model" and cannot be forced to a certain menu level.
  if (await hasAnyExactTestId(modelItemTestIds)) {
    return true;
  }
  const combinedProvider = $('[data-testid="composer-provider-trigger"]');
  if (
    (await combinedProvider.isExisting()) &&
    (await combinedProvider.getAttribute("aria-expanded")) !== "true"
  ) {
    await combinedProvider.click();
  }
  for (const providerGroupTestId of providerGroupTestIds) {
    if (!(await hasExactTestId(providerGroupTestId))) {
      continue;
    }
    await openModelProviderGroup(providerGroupTestId);
    if (await hasAnyExactTestId(modelItemTestIds)) {
      return true;
    }
  }
  return false;
}

async function hasAnyExactTestId(testIds: string[]) {
  return browser.execute((currentTestIds) => {
    const existing = new Set(
      Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).map(
        (element) => element.dataset.testid ?? "",
      ),
    );
    return currentTestIds.some((currentTestId) => existing.has(currentTestId));
  }, testIds);
}

async function hasExactTestId(currentTestId: string) {
  return browser.execute((expectedTestId) => {
    return Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).some(
      (element) => element.dataset.testid === expectedTestId,
    );
  }, currentTestId);
}

async function openModelProviderGroup(providerGroupTestId: string) {
  await waitForTestIdByDom(providerGroupTestId, {
    timeout: 15000,
    timeoutMsg: "Chat toolbar did not show upstream provider group",
  });
  // Reason for repair: The custom provider model is in the second-level menu. You cannot just open the first-level model menu and wait for the model item.
  // Here, the provider submenu is triggered first, and then the model item test id is used to determine whether it is selectable.
  await browser.execute((currentTestId) => {
    const element = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
      (item) => item.dataset.testid === currentTestId,
    );
    if (!element) {
      return;
    }
    element.focus();
    for (const eventName of ["pointerenter", "mouseenter", "mousemove"] as const) {
      element.dispatchEvent(
        new MouseEvent(eventName, {
          bubbles: true,
          cancelable: true,
          view: window,
        }),
      );
    }
    element.click();
  }, providerGroupTestId);
}

async function clickFirstExistingTestId(testIds: string[]) {
  return browser.execute((currentTestIds) => {
    for (const currentTestId of currentTestIds) {
      const element = document.querySelector<HTMLElement>(`[data-testid="${currentTestId}"]`);
      if (element) {
        element.click();
        return {
          testId: currentTestId,
          text: element.innerText.trim(),
        };
      }
    }
    return null;
  }, testIds);
}

async function collectModelDropdownDiagnostics(
  attemptedTestIds: string[],
  providerId = UPSTREAM_PROVIDER_ID,
) {
  const provider = await readModelProvider(providerId);
  const dom = await browser.execute(
    (modelItemPrefix, triggerTestId, defaultWorkspace) => {
      const trigger = document.querySelector<HTMLElement>(`[data-testid="${triggerTestId}"]`);
      const items = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-testid^="${modelItemPrefix}"]`),
      ).map((element) => ({
        testId: element.dataset.testid ?? "",
        text: element.innerText.trim(),
        value: element.getAttribute("value"),
        selected: element.getAttribute("data-model-option-selected"),
        locked: element.getAttribute("data-model-option-locked"),
      }));
      const e2eWindow = window as Window & {
        __pixcodeSessionStoreE2E?: {
          getState: () => {
            getWorkspaceState?: (
              workspacePath: string,
              workspaceIdentity?: string,
            ) => {
              activeTaskId?: string | null;
              configOptions?: Array<{
                category?: string;
                currentValue?: unknown;
                id?: string;
                options?: Array<{ value?: string; name?: string }>;
                type?: string;
              }> | null;
              configOptionsStatus?: string;
              draftSessionId?: string | null;
              isGhostSupplier?: boolean;
              modelSwitchPending?: boolean;
              modelSwitchRequestId?: string | null;
              modelSwitchStage?: string;
              selectedProvider?: string;
              selectedSupplierKey?: string;
              supplierMismatchReason?: string | null;
              taskConfigOptionsByTaskId?: Record<
                string,
                Array<{
                  category?: string;
                  currentValue?: unknown;
                  id?: string;
                  options?: Array<{ value?: string; name?: string }>;
                  type?: string;
                }>
              >;
            };
            workspaces?: Record<string, unknown>;
          };
        };
      };
      const storeState = e2eWindow.__pixcodeSessionStoreE2E?.getState();
      const workspaceState = storeState?.getWorkspaceState?.(defaultWorkspace);
      const selectSummary = (
        options:
          | Array<{
              category?: string;
              currentValue?: unknown;
              id?: string;
              options?: Array<{ value?: string; name?: string }>;
              type?: string;
            }>
          | null
          | undefined,
      ) =>
        (options ?? [])
          .filter((option) =>
            ["model", "mode", "thought_level"].includes(option.category ?? option.id ?? ""),
          )
          .map((option) => ({
            category: option.category ?? null,
            currentValue:
              typeof option.currentValue === "string"
                ? option.currentValue
                : (option.currentValue ?? null),
            id: option.id ?? null,
            optionValues: (option.options ?? []).map((candidate) => candidate.value ?? ""),
            type: option.type ?? null,
          }));
      const activeTaskId = workspaceState?.activeTaskId ?? null;
      const taskConfigOptions =
        activeTaskId && workspaceState?.taskConfigOptionsByTaskId
          ? (workspaceState.taskConfigOptionsByTaskId[activeTaskId] ?? null)
          : null;

      return {
        bodyText: document.body?.innerText?.slice(0, 1200) ?? "",
        itemCount: items.length,
        items,
        store: workspaceState
          ? {
              activeTaskId,
              configOptions: selectSummary(workspaceState.configOptions),
              configOptionsStatus: workspaceState.configOptionsStatus ?? null,
              draftSessionId: workspaceState.draftSessionId ?? null,
              isGhostSupplier: workspaceState.isGhostSupplier ?? null,
              modelSwitchPending: workspaceState.modelSwitchPending ?? null,
              modelSwitchRequestId: workspaceState.modelSwitchRequestId ?? null,
              modelSwitchStage: workspaceState.modelSwitchStage ?? null,
              selectedProvider: workspaceState.selectedProvider ?? null,
              selectedSupplierKey: workspaceState.selectedSupplierKey ?? null,
              supplierMismatchReason: workspaceState.supplierMismatchReason ?? null,
              taskConfigOptions: selectSummary(taskConfigOptions),
              workspaceKeys: Object.keys(storeState?.workspaces ?? {}),
            }
          : {
              available: Boolean(storeState),
              reason: storeState ? "workspace-state-missing" : "store-bridge-missing",
              workspaceKeys: Object.keys(storeState?.workspaces ?? {}),
            },
        triggerText: trigger?.innerText.trim() ?? "",
        url: window.location.href,
      };
    },
    TID_CHAT_MODEL_SELECT_ITEM,
    TID_CHAT_MODEL_SELECT_TRIGGER,
    DEFAULT_WORKSPACE,
  );

  return {
    attemptedTestIds,
    dom,
    provider: provider
      ? {
          id: provider.id,
          name: provider.name,
          apiKeyLength: provider.apiKey.trim().length,
          enabled: provider.enabled,
          endpoints: provider.endpoints,
          models: provider.models,
          source: provider.source,
        }
      : null,
  };
}

async function collectThoughtLevelDiagnostics(attemptedTestId: string) {
  return browser.execute(
    (itemPrefix, triggerTestId, expectedItemTestId) => {
      const trigger = document.querySelector<HTMLElement>(`[data-testid="${triggerTestId}"]`);
      const items = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-testid^="${itemPrefix}"]`),
      ).map((element) => ({
        ariaDisabled: element.getAttribute("aria-disabled"),
        testId: element.dataset.testid ?? "",
        text: element.innerText.trim(),
        value: element.getAttribute("value"),
      }));

      return {
        attemptedTestId: expectedItemTestId,
        bodyText: document.body?.innerText?.slice(0, 1200) ?? "",
        itemCount: items.length,
        items,
        triggerAriaLabel: trigger?.getAttribute("aria-label") ?? "",
        triggerText: trigger?.innerText.trim() ?? "",
        url: window.location.href,
      };
    },
    TID_CHAT_THOUGHT_LEVEL_SELECT_ITEM,
    TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER,
    attemptedTestId,
  );
}
