import {
  TID_MODEL_PROVIDER_ADD_MODEL_BUTTON,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clickTestIdByDom,
  readModelProviders,
  resolveE2EProviderRuntimeBaseUrl,
  waitForWorkspaceApp,
  type E2EModelProviderSnapshot,
} from "./desktop-app.js";
import {
  resolveSeededReplayBaseUrl,
  seedCustomOpenAIChatCompletionsProvider,
  seedCustomAnthropicMessagesProvider,
  type SeedCustomOpenAIProviderOptions,
} from "./custom-openai-provider-store.js";
import { getUpstreamApiKey } from "./upstream-provider.js";
import { reloadElectronSessionSafely } from "./e2e-electron-reload.js";
import { sel } from "./selectors.js";
import { createAndConfigurePersonalProvider } from "./personal-provider-settings.js";
import { saveProviderModelMetadataDialog } from "./provider-model-metadata-dialog.js";

export { seedCustomOpenAIChatCompletionsProvider, saveProviderModelMetadataDialog };
export { seedCustomAnthropicMessagesProvider };

interface CreateCustomOpenAIProviderOptions {
  apiFormat?: "openai-chat-completions" | "anthropic-messages";
  baseURL?: string;
  modelId: string;
  providerName: string;
}

export async function restartWithSeededOpenAIProviders(
  providers: readonly SeedCustomOpenAIProviderOptions[],
) {
  const seededProviders: E2EModelProviderSnapshot[] = [];
  await reloadElectronSessionSafely(browser, {
    afterElectronProcessExit: async () => {
      // Bug root cause: A running Host may refresh Personal Config during test writing.
      // Each spec has an independent HOME, but in the same HOME you still have to wait for the old Electron/Host/Agent to exit completely.
      // Then atomically build a unique Personal Provider Config that is read the next time it is started.
      for (const provider of providers) {
        seededProviders.push(await seedCustomOpenAIChatCompletionsProvider(provider));
      }
    },
  });
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30_000);
  return seededProviders;
}

export async function createCustomOpenAIChatCompletionsProvider({
  apiFormat: explicitApiFormat,
  baseURL: explicitBaseURL,
  modelId,
  providerName,
}: CreateCustomOpenAIProviderOptions) {
  const baseURL = explicitBaseURL?.trim() || (await resolveSeededReplayBaseUrl());
  if (!baseURL) {
    throw new Error(
      "Could not find the seeded replay provider Base URL; cannot add an OpenAI-compatible provider",
    );
  }

  await openModelProviderSettings();
  await createAndConfigurePersonalProvider({
    apiFormat: explicitApiFormat ?? "openai-chat-completions",
    apiKey: getUpstreamApiKey(),
    baseURL,
    providerName,
  });

  await clickTestIdByDom(TID_MODEL_PROVIDER_ADD_MODEL_BUTTON, {
    timeout: 15000,
    timeoutMsg: "Add model button for the new provider did not appear",
  });
  await addModelThroughMetadataDialog(modelId);

  return waitForCreatedOpenAIProvider(providerName, baseURL, modelId, explicitApiFormat);
}

export async function refreshSeededOpenAIProvidersThroughSettings(
  providerNames: readonly string[],
  options: { workspacePath?: string | null } = {},
) {
  // Root cause: The global draft can be in the uncategorized directory, and the setting return will not jump to the fixed PixCodeProject; the old helper therefore waits for 30 seconds in vain.
  // The navigation owner at the time of the call is recorded, and the call that explicitly specifies the return target still maintains the original semantics.
  const workspacePath =
    options.workspacePath ||
    (await browser.execute(
      () =>
        (
          window as Window & {
            __pixcodeTabStoreE2E?: { getState?: () => { activeWorkspacePath?: string | null } };
          }
        ).__pixcodeTabStoreE2E?.getState?.().activeWorkspacePath ?? null,
    )) ||
    DEFAULT_WORKSPACE;
  await openModelProviderSettings();
  await browser.waitUntil(
    async () =>
      browser.execute(() => {
        const button = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
          (candidate) => {
            const label = candidate.getAttribute("aria-label")?.trim() ?? "";
            // zh-CN locale copy: the button label matcher accepts the localized zh-CN text.
            return label === "Refresh" || label === "刷新";
          },
        );
        if (!button || button.disabled || button.getAttribute("aria-busy") === "true") {
          return false;
        }
        button.click();
        return true;
      }),
    {
      timeout: 30000,
      timeoutMsg: "Model providers refresh button in settings did not become clickable",
    },
  );
  await browser.waitUntil(
    async () =>
      browser.execute((expectedNames) => {
        const bodyText = document.body?.innerText ?? "";
        return expectedNames.every((name) => bodyText.includes(name));
      }, providerNames),
    {
      timeout: 30000,
      timeoutMsg: `Settings page did not refresh in the directly seeded provider: ${providerNames.join(", ")}`,
    },
  );
  // Reason for repair: direct seed modifies the Personal Config file; after the process Registry has been hydrated,
  // Simply entering the settings page will only reuse the current View. The real refresh button must be used to trigger Config/Registry rereading.
  // You cannot rely on the chance of page loading timing.
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15000,
    timeoutMsg: "Settings page back button did not appear",
  });
  await waitForWorkspaceApp(workspacePath, 30000);
}

async function openModelProviderSettings() {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15000,
    timeoutMsg: "Settings entry button was not found",
  });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"), {
    timeout: 15000,
    timeoutMsg: "Settings page did not show the model providers section entry",
  });
}

async function addModelThroughMetadataDialog(modelId: string) {
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
        return Boolean(dialog?.querySelector("input"));
      }),
    {
      timeout: 15000,
      timeoutMsg: "Model metadata dialog for the new provider did not appear",
    },
  );

  const inputIndex = await browser.execute(() => {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    if (!dialog) {
      return -1;
    }
    const inputs = Array.from(dialog.querySelectorAll<HTMLInputElement>("input"));
    return inputs.findIndex((input) => {
      const label = input.parentElement?.querySelector("label")?.textContent?.trim() ?? "";
      const placeholder = input.getAttribute("placeholder") ?? "";
      return [label, placeholder].some((text) => /^(模型 ID|Model ID)$/i.test(text.trim()));
    });
  });
  if (inputIndex < 0) {
    throw new Error("Model metadata dialog for the new provider has no Model ID input");
  }

  const inputs = await $$('[role="dialog"] input');
  const modelInput = inputs[inputIndex];
  if (!modelInput) {
    throw new Error(
      `Model metadata input index for the new provider became invalid: ${inputIndex}`,
    );
  }
  await modelInput.waitForDisplayed({ timeout: 5000 });
  await modelInput.setValue(modelId);
  await browser.waitUntil(async () => (await modelInput.getValue()) === modelId, {
    timeout: 5000,
    timeoutMsg: `New provider model ID was not written to the input: ${modelId}`,
  });

  await saveProviderModelMetadataDialog("provider");
}

async function waitForCreatedOpenAIProvider(
  providerName: string,
  baseURL: string,
  modelId: string,
  apiFormat: CreateCustomOpenAIProviderOptions["apiFormat"] = "openai-chat-completions",
) {
  let latestProviders: E2EModelProviderSnapshot[] = [];
  await browser.waitUntil(
    async () => {
      latestProviders = await readModelProviders();
      const provider = latestProviders.find((candidate) => candidate.name === providerName);
      return Boolean(
        provider &&
        provider.apiFormat === apiFormat &&
        provider.defaultKind ===
          (apiFormat === "anthropic-messages" ? "anthropic" : "openai-compatible") &&
        provider.apiKey.trim() === getUpstreamApiKey() &&
        hasEndpoint(provider, baseURL) &&
        resolveE2EProviderRuntimeBaseUrl(provider) === baseURL &&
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
