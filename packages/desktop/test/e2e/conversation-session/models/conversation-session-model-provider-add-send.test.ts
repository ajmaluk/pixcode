import { readFile } from "node:fs/promises";
import {
  TID_CHAT_MODEL_SELECT_TRIGGER,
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
  getE2EAppDataPaths,
  readModelProviders,
  waitForWorkspaceApp,
  type E2EModelProviderSnapshot,
} from "#e2e/helpers/desktop-app";
import {
  assertUpstreamRequestCapture,
  assertUpstreamThoughtLevelCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import { resolveSeededReplayBaseUrl } from "#e2e/helpers/custom-openai-provider-store";
import { createAndConfigurePersonalProvider } from "#e2e/helpers/personal-provider-settings";
import {
  getUpstreamApiKey,
  getUpstreamProviderModelValues,
  getSelectedUpstreamModelLabel,
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import { sel } from "#e2e/helpers/selectors";
import { waitForProviderConfigPolling } from "#e2e/helpers/provider-config-polling";
import {
  E2E_REPLY_TOKEN,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ComposerText,
  waitForV4ConversationState,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";

// Template's model member ID is different from that of the universal replay Provider and cannot be borrowed from UPSTREAM_MODEL.
const TEMPLATE_MODEL = "deepseek-flash";
const CATALOG_MAX_OUTPUT_TOKENS = 384_000;
const EDITED_MAX_OUTPUT_TOKENS = 64_000;
const EXPECTED_THOUGHT_LEVEL = "high";
const paths = getE2EAppDataPaths();

describe("The new model supplier is added to the session area settings page for the first time E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("I08: After the settings page creates a Provider from Template, the chat box should retain the instance identity and be first launched", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);

    const runId = Date.now();
    const providerName = `Upstream E2E Added ${runId}`;
    const provider = await createCustomUpstreamProvider(providerName);

    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15000,
      timeoutMsg: "settings page back button did not appear",
    });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);

    await selectUpstreamProviderModelById(TEMPLATE_MODEL, {
      includePlainModelFallback: false,
      providerId: provider.id,
      providerName,
    });
    await assertSelectedAddedProviderModel(provider);
    // Reason for the bug: The old case directly asserts high, but does not perform the corresponding user operation, and the result will change with the model's default value.
    // Cases that assert the thinking level must first explicitly select the target gear and cannot rely on the product's default configuration.
    await selectUpstreamThoughtLevelValue(EXPECTED_THOUGHT_LEVEL);

    const marker = `E2E_MODEL_PROVIDER_ADD_SEND_${runId}`;
    const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the first send with a new provider",
    );
    await waitForV4UserMessageContaining(marker);

    const captureRecord = await waitForUpstreamNetworkCapture(marker);
    assertUpstreamRequestCapture(captureRecord, {
      expectedText: prompt,
      model: TEMPLATE_MODEL,
    });
    assertUpstreamThoughtLevelCapture(captureRecord, EXPECTED_THOUGHT_LEVEL);
    expect(readRequestNumber(captureRecord.requestJson, "max_completion_tokens")).toBe(
      EDITED_MAX_OUTPUT_TOKENS,
    );

    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "first turn with a new provider did not return to idle",
      90000,
    );
  });
});

async function createCustomUpstreamProvider(providerName: string) {
  // Reason for repair: The env written by the WDIO coordinator after starting the replay server is not guaranteed to be fully concurrent.
  // Worker inheritance is stable; the shared resolver will also read the runtime file of this round to avoid passing a single run and failing all.
  const baseURL = await resolveSeededReplayBaseUrl();
  if (!baseURL) {
    throw new Error(
      "no replay provider Base URL found for this round; cannot add a provider through the settings page",
    );
  }

  await openModelProviderSettings();
  const firstProvider = await createAndConfigureTemplateProvider({
    baseURL,
    providerName: `${providerName} First`,
  });
  const provider = await createAndConfigureTemplateProvider({ baseURL, providerName });
  expect(provider.id).not.toBe(firstProvider.id);

  // Provider Template already has its own model members; only edit the model Overlay of the target instance to prove the same
  // The two Personal Providers created by Template maintain independent identities and independent configurations.
  await editModelMaxOutputTokens(CATALOG_MAX_OUTPUT_TOKENS, EDITED_MAX_OUTPUT_TOKENS);
  await restoreModelDefaults(EDITED_MAX_OUTPUT_TOKENS, CATALOG_MAX_OUTPUT_TOKENS);
  await editModelMaxOutputTokens(CATALOG_MAX_OUTPUT_TOKENS, EDITED_MAX_OUTPUT_TOKENS);
  expect(
    await hasPersonalMaxOutputOverride(firstProvider.id, TEMPLATE_MODEL, EDITED_MAX_OUTPUT_TOKENS),
  ).toBe(false);

  const savedProvider = await waitForCreatedProvider(
    providerName,
    baseURL,
    TEMPLATE_MODEL,
    EDITED_MAX_OUTPUT_TOKENS,
  );
  await waitForProviderConfigPolling();
  return savedProvider;
}

async function createAndConfigureTemplateProvider({
  baseURL,
  providerName,
}: {
  baseURL: string;
  providerName: string;
}) {
  await createAndConfigurePersonalProvider({
    apiFormat: "openai-chat-completions",
    apiKey: getUpstreamApiKey(),
    baseURL,
    providerName,
    templateId: "deepseek",
  });
  const provider = await waitForProviderByName(providerName, baseURL);
  // Root cause of the bug: After the Template is created, the polling notification of the configuration warehouse may still submit the next revision.
  // Allow the existing 2-second propagation window when creating or immediately editing models to prevent E2E from misinterpreting asynchronous closing as a product conflict.
  await waitForProviderConfigPolling();
  return provider;
}

async function waitForProviderByName(providerName: string, baseURL: string) {
  let provider: E2EModelProviderSnapshot | undefined;
  await browser.waitUntil(
    async () => {
      provider = (await readModelProviders()).find((candidate) => candidate.name === providerName);
      return Boolean(
        provider &&
        provider.apiKey.trim() === getUpstreamApiKey() &&
        provider.apiFormat === "openai-chat-completions" &&
        hasEndpoint(provider, baseURL),
      );
    },
    {
      timeout: 15_000,
      timeoutMsg: `Template Provider was not saved to Personal Config: ${providerName}`,
    },
  );
  if (!provider) throw new Error(`Template Provider still missing after waiting: ${providerName}`);
  return provider;
}

async function openModelProviderSettings() {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15000,
    timeoutMsg: "settings entry button not found",
  });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"), {
    timeout: 15000,
    timeoutMsg: "model provider section entry did not appear on the settings page",
  });
}

async function setMaxOutputTokensValue(value: number) {
  const inputIndex = await browser.execute(() => {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    return Array.from(dialog?.querySelectorAll<HTMLInputElement>("input") ?? []).findIndex(
      (input) =>
        // The CJK alternatives and labels below match the zh-CN locale resource; keep them byte-identical.
        /^(最大输出 Token|Max output tokens)$/i.test(input.getAttribute("aria-label") ?? ""),
    );
  });
  if (inputIndex < 0) {
    throw new Error("model metadata dialog has no Max output tokens input");
  }
  const inputs = await $$('[role="dialog"] input');
  const input = inputs[inputIndex];
  if (!input || !(await input.isEnabled())) {
    throw new Error(`Max output tokens cannot be entered: ${input ? "disabled" : "missing-input"}`);
  }
  // Use real keyboard input like model ID. Directly changing the DOM value will change visually, but it won’t
  // Reliably update React draft that incorrectly continues to inherit Catalog defaults when saving.
  await input.setValue(String(value));
  await browser.waitUntil(async () => (await input.getValue()) === String(value), {
    timeout: 5000,
    timeoutMsg: `Max output tokens was not updated to ${value}`,
  });
}

async function clickModelMetadataSave() {
  const saveButtonIndex = await browser.execute(() => {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    return Array.from(dialog?.querySelectorAll<HTMLButtonElement>("button") ?? []).findIndex(
      (button) => {
        const text = button.innerText.replace(/\s+/g, " ").trim();
        return text === "保存" || text.startsWith("Save");
      },
    );
  });
  const buttons = await $$('[role="dialog"] button');
  const saveButton = buttons[saveButtonIndex];
  if (!saveButton || !(await saveButton.isEnabled())) {
    throw new Error("model metadata dialog has no clickable save button");
  }
  await saveButton.click();
  try {
    await browser.waitUntil(
      () => browser.execute(() => !document.querySelector<HTMLElement>('[role="dialog"]')),
      {
        timeout: 10000,
        timeoutMsg: "model metadata dialog did not close after saving",
      },
    );
  } catch (error) {
    const dialogText = await browser.execute(
      () => document.querySelector<HTMLElement>('[role="dialog"]')?.innerText ?? "",
    );
    throw new Error(`failed to save the model metadata dialog: ${dialogText}`, { cause: error });
  }
}

async function readModelMetadataDialogSnapshot() {
  return browser.execute(() => {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const inputs = Array.from(dialog?.querySelectorAll<HTMLInputElement>("input") ?? []);
    const maxOutputTokensInput = inputs.find((input) =>
      /^(最大输出 Token|Max output tokens)$/i.test(input.getAttribute("aria-label") ?? ""),
    );
    const contextWindowInput = inputs.find((input) => {
      const label = input.parentElement?.querySelector("label")?.textContent?.trim() ?? "";
      return /^(上下文窗口|Context window)$/i.test(label);
    });
    const saveButton = Array.from(dialog?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
      (button) => {
        const text = button.innerText.replace(/\s+/g, " ").trim();
        return text === "保存" || text.startsWith("Save");
      },
    );
    return {
      contextWindowPlaceholder: contextWindowInput?.placeholder ?? null,
      contextWindowValue: contextWindowInput?.value ?? null,
      hasDialog: Boolean(dialog),
      // The success banner also uses role=status; here only aria-busy in parsing is judged, and cannot be
      // "The recommended configuration has been matched for the model" is misjudged as continuous loading.
      loadingVisible: maxOutputTokensInput?.getAttribute("aria-busy") === "true",
      maxOutputTokensDisabled: maxOutputTokensInput?.disabled ?? null,
      maxOutputTokensPlaceholder: maxOutputTokensInput?.placeholder ?? null,
      maxOutputTokensValue: maxOutputTokensInput?.value ?? null,
      saveDisabled: saveButton?.disabled ?? null,
    };
  });
}

async function editModelMaxOutputTokens(currentValue: number, nextValue: number) {
  await openFirstModelMetadataDialog();

  const snapshot = await readModelMetadataDialogSnapshot();
  expect(snapshot.maxOutputTokensValue).toBe("");
  expect(snapshot.maxOutputTokensPlaceholder).toBe(String(currentValue));
  expect(snapshot.maxOutputTokensDisabled).toBe(false);
  expect(snapshot.loadingVisible).toBe(false);

  await setMaxOutputTokensValue(nextValue);
  await clickModelMetadataSave();
}

async function restoreModelDefaults(currentValue: number, inheritedValue: number) {
  await openFirstModelMetadataDialog();
  expect((await readModelMetadataDialogSnapshot()).maxOutputTokensValue).toBe(String(currentValue));
  // Todo 141 Rename the restore operation to Reset Form; still verify that the entire draft restores inherited values ​​and saves.
  const restored = await browser.execute(() => {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const button = Array.from(dialog?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
      (candidate) => /^(重置表单|Reset form)$/i.test(candidate.innerText.trim()),
    );
    if (!button || button.disabled) return false;
    button.click();
    return true;
  });
  if (!restored) throw new Error("Template model has no usable reset-form button");
  await browser.waitUntil(
    async () => {
      const snapshot = await readModelMetadataDialogSnapshot();
      return (
        snapshot.maxOutputTokensValue === "" &&
        snapshot.maxOutputTokensPlaceholder === String(inheritedValue)
      );
    },
    {
      timeout: 10_000,
      timeoutMsg: "form was not restored to the Provider Template inherited values after reset",
    },
  );
  await clickModelMetadataSave();
}

async function openFirstModelMetadataDialog() {
  await browser.waitUntil(
    async () =>
      browser.execute(() =>
        Boolean(
          document.querySelector<HTMLButtonElement>(
            'button[aria-label="编辑模型配置"], button[aria-label="Edit model settings"]',
          ),
        ),
      ),
    {
      timeout: 15000,
      timeoutMsg: "model edit button did not appear after saving the new provider",
    },
  );
  await browser.execute(() => {
    document
      .querySelector<HTMLButtonElement>(
        'button[aria-label="编辑模型配置"], button[aria-label="Edit model settings"]',
      )
      ?.click();
  });
  await browser.waitUntil(
    () => browser.execute(() => Boolean(document.querySelector<HTMLElement>('[role="dialog"]'))),
    {
      timeout: 10000,
      timeoutMsg: "edit model metadata dialog did not appear",
    },
  );
  const visibleInputModalities = await browser.execute(() =>
    Array.from(
      document.querySelectorAll<HTMLElement>('[role="dialog"] [data-model-input-modality]'),
    ).map((element) => element.dataset.modelInputModality),
  );
  expect(visibleInputModalities).toEqual(["text", "image", "video", "pdf"]);
}

async function waitForCreatedProvider(
  providerName: string,
  baseURL: string,
  modelId: string,
  maxOutputTokens: number,
) {
  let latestProviders: E2EModelProviderSnapshot[] = [];
  try {
    await browser.waitUntil(
      async () => {
        latestProviders = await readModelProviders();
        const provider = latestProviders.find((candidate) => candidate.name === providerName);
        return Boolean(
          provider &&
          provider.apiKey.trim() === getUpstreamApiKey() &&
          hasEndpoint(provider, baseURL) &&
          (await hasPersonalMaxOutputOverride(provider.id, modelId, maxOutputTokens)),
        );
      },
      {
        timeout: 10000,
        timeoutMsg: `new provider was not saved to local config: ${providerName}`,
      },
    );
  } catch (error) {
    throw new Error(
      `new provider persistence result did not match expectations: ${JSON.stringify(
        latestProviders.map((provider) => ({
          id: provider.id,
          name: provider.name,
          personalModelIds: provider.models.map((model) => model.id),
        })),
      )}`,
      { cause: error },
    );
  }

  const provider = latestProviders.find((candidate) => candidate.name === providerName);
  if (!provider) {
    throw new Error(`new provider still missing after waiting: ${providerName}`);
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

async function hasPersonalMaxOutputOverride(
  providerId: string,
  modelId: string,
  maxOutputTokens: number,
) {
  try {
    const parsed = JSON.parse(await readFile(paths.configFile, "utf-8")) as {
      config?: { modelConfigRules?: { providerModelRules?: unknown } };
    };
    // The current configuration file places sparse rules in config, and the old root-level structure will read the saved Overlay as missing.
    const rules = parsed.config?.modelConfigRules?.providerModelRules;
    if (!Array.isArray(rules)) return false;
    return rules.some((rule) => {
      if (!rule || typeof rule !== "object" || Array.isArray(rule)) return false;
      const candidate = rule as Record<string, unknown>;
      const config = candidate.config;
      if (!config || typeof config !== "object" || Array.isArray(config)) return false;
      const optionSpecs = (config as Record<string, unknown>).optionSpecs;
      if (!optionSpecs || typeof optionSpecs !== "object" || Array.isArray(optionSpecs)) {
        return false;
      }
      const maxSpec = (optionSpecs as Record<string, unknown>).maxOutputTokens;
      return (
        // The serialization layer uses the providerModelRules array to express the scope and no longer saves duplicate type fields.
        candidate.providerId === providerId &&
        candidate.modelId === modelId &&
        Boolean(
          maxSpec &&
          typeof maxSpec === "object" &&
          !Array.isArray(maxSpec) &&
          (maxSpec as Record<string, unknown>).max === maxOutputTokens,
        )
      );
    });
  } catch {
    return false;
  }
}

function readRequestNumber(body: unknown, key: string): number | undefined {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return undefined;
  }
  const value = (body as Record<string, unknown>)[key];
  return typeof value === "number" ? value : undefined;
}

async function assertSelectedAddedProviderModel(provider: E2EModelProviderSnapshot) {
  const label = await getSelectedUpstreamModelLabel();
  const acceptedValues = getUpstreamProviderModelValues(TEMPLATE_MODEL, {
    includePlainModelFallback: false,
    providerId: provider.id,
  });
  if (!acceptedValues.includes(label.currentValue)) {
    throw new Error(
      `chat toolbar current model did not retain the new provider identity: ${JSON.stringify({
        acceptedValues,
        label,
        providerId: provider.id,
      })}`,
    );
  }
  await $(sel(TID_CHAT_MODEL_SELECT_TRIGGER)).waitForDisplayed({ timeout: 15000 });
}
