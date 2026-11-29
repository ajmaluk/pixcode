import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import {
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_MODEL_PROVIDER_ADD_MODEL_BUTTON,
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
  readModelProviders,
  resolveE2EProviderRuntimeBaseUrl,
  waitForWorkspaceApp,
  type E2EModelProviderSnapshot,
} from "#e2e/helpers/desktop-app";
import { saveProviderModelMetadataDialog } from "#e2e/helpers/custom-openai-provider";
import {
  assertUpstreamRequestCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
  getUpstreamApiKey,
  getUpstreamProviderModelValues,
  getSelectedUpstreamModelLabel,
  getSelectedUpstreamThoughtLevelLabel,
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
import { startConversationModelProviderReplayServer } from "#e2e/helpers/model-provider-replay";
import { createAndConfigurePersonalProvider } from "#e2e/helpers/personal-provider-settings";
import { sel } from "#e2e/helpers/selectors";

const UPSTREAM_V4_MODEL = "deepseek-v4-flash";
const UPSTREAM_V4_PROVIDER_NAME_PREFIX = "DeepSeek V4 OpenAI E2E";
const UPSTREAM_V4_HIGH_LEVEL = "high";
const UPSTREAM_V4_MAX_LEVEL = "max";
const E2E_PROVIDER_RUNTIME_FILE = resolve(
  process.env.PIXCODE_E2E_NETWORK_CAPTURE_DIR?.trim() ||
    resolve(homedir(), "..", ".e2e-network-capture"),
  "upstream-runtime.json",
);
let modelProviderReplayServer: Awaited<
  ReturnType<typeof startConversationModelProviderReplayServer>
> | null = null;

describe("Conversation area DeepSeek V4 thinking gear request field E2E", () => {
  before(async () => {
    modelProviderReplayServer = await startConversationModelProviderReplayServer(
      "conversation-session-deepseek-v4-reasoning-request-shape",
    );
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await modelProviderReplayServer?.stop();
    modelProviderReplayServer = null;
  });

  it("I15: DeepSeek V4’s default max/session high should generate the corresponding OpenAI-compatible request field", async function () {
    this.timeout(240000);

    await prepareV4ConversationE2E({ skipProvider: true });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);

    const runId = Date.now();
    const providerName = `${UPSTREAM_V4_PROVIDER_NAME_PREFIX} ${runId}`;
    const provider = await createCustomUpstreamV4Provider(providerName);

    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15000,
      timeoutMsg: "settings page back button did not appear",
    });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);

    await selectUpstreamProviderModelById(UPSTREAM_V4_MODEL, {
      includePlainModelFallback: false,
      providerId: provider.id,
      providerName,
    });
    await assertSelectedUpstreamV4Model(provider);

    // The current custom provider form of main only saves the model ID; the DeepSeek V4 level is determined by Agent
    // resolver completes. The draft first verifies the default max, and then cuts high through authoritative projection after entering the session.
    const maxMarker = `E2E_UPSTREAM_V4_REASONING_MAX_${runId}`;
    const maxPrompt = `${maxMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(maxPrompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the first DeepSeek V4 max send",
    );
    await waitForV4UserMessageContaining(maxMarker);

    const maxRecord = await waitForUpstreamNetworkCapture(maxMarker);
    assertUpstreamRequestCapture(maxRecord, {
      expectedText: maxPrompt,
      model: UPSTREAM_V4_MODEL,
    });
    assertUpstreamV4Request(maxRecord, UPSTREAM_V4_MAX_LEVEL);

    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "first DeepSeek V4 max turn did not return to idle",
      90000,
    );

    await selectUpstreamThoughtLevelValue(UPSTREAM_V4_HIGH_LEVEL);
    await assertSelectedThoughtLevel(UPSTREAM_V4_HIGH_LEVEL);

    const highMarker = `E2E_UPSTREAM_V4_REASONING_HIGH_${runId}`;
    const highPrompt = `${highMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(highPrompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the DeepSeek V4 high send",
    );
    await waitForV4UserMessageContaining(highMarker);

    const highRecord = await waitForUpstreamNetworkCapture(highMarker);
    assertUpstreamRequestCapture(highRecord, {
      expectedText: highPrompt,
      model: UPSTREAM_V4_MODEL,
    });
    assertUpstreamV4Request(highRecord, UPSTREAM_V4_HIGH_LEVEL);

    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "second DeepSeek V4 high turn did not return to idle",
      90000,
    );
  });
});

async function createCustomUpstreamV4Provider(providerName: string) {
  const baseURL = await resolveSeededReplayBaseUrl();
  if (!baseURL) {
    throw new Error(
      "no seeded replay provider Base URL found; cannot add the DeepSeek V4 provider",
    );
  }

  await openModelProviderSettings();
  await createAndConfigurePersonalProvider({
    apiFormat: "openai-chat-completions",
    apiKey: getUpstreamApiKey(),
    baseURL,
    providerName,
  });

  await clickTestIdByDom(TID_MODEL_PROVIDER_ADD_MODEL_BUTTON, {
    timeout: 15000,
    timeoutMsg: "add-model button for the new DeepSeek V4 provider did not appear",
  });
  await addModelThroughMetadataDialog(UPSTREAM_V4_MODEL);

  return waitForCreatedUpstreamV4Provider(providerName, baseURL);
}

async function resolveSeededReplayBaseUrl() {
  const envBaseURL = process.env.E2E_PROVIDER_RUNTIME_BASE_URL?.trim();
  if (envBaseURL) {
    return envBaseURL;
  }

  const runtimeBaseURL = await readReplayRootBaseUrlFromRuntimeFile();
  if (runtimeBaseURL) {
    return runtimeBaseURL;
  }

  const providers = await readModelProviders();
  const replayProvider = providers.find(
    (provider) => provider.apiKey.trim() === getUpstreamApiKey(),
  );
  const providerBaseURL = replayProvider?.endpoints.baseURL?.trim();
  if (providerBaseURL) {
    return providerBaseURL;
  }

  return "";
}

async function readReplayRootBaseUrlFromRuntimeFile() {
  try {
    const json = JSON.parse(await readFile(E2E_PROVIDER_RUNTIME_FILE, "utf-8")) as {
      baseUrl?: string;
    };
    return normalizeReplayRootBaseUrl(json.baseUrl ?? "");
  } catch {
    return "";
  }
}

function normalizeReplayRootBaseUrl(baseURL: string) {
  const trimmed = baseURL.trim().replace(/\/+$/, "");
  if (!trimmed) {
    return "";
  }
  return trimmed.endsWith("/anthropic") ? trimmed.slice(0, -"/anthropic".length) : trimmed;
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

async function addModelThroughMetadataDialog(modelId: string) {
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
        return Boolean(dialog?.querySelector("input"));
      }),
    {
      timeout: 15000,
      timeoutMsg: "model metadata dialog for the new DeepSeek V4 provider did not appear",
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
      // The CJK alternative matches the zh-CN locale resource; keep it byte-identical.
      return [label, placeholder].some((text) => /^(模型 ID|Model ID)$/i.test(text.trim()));
    });
  });
  if (inputIndex < 0) {
    throw new Error("model metadata dialog for the new DeepSeek V4 provider has no Model ID input");
  }

  const inputs = await $$('[role="dialog"] input');
  const modelInput = inputs[inputIndex];
  if (!modelInput) {
    throw new Error(
      `model metadata input index became invalid for the new DeepSeek V4 provider: ${inputIndex}`,
    );
  }
  await modelInput.waitForDisplayed({ timeout: 5000 });
  await modelInput.setValue(modelId);
  await browser.waitUntil(async () => (await modelInput.getValue()) === modelId, {
    timeout: 5000,
    timeoutMsg: `Model ID was not written into the input for the new DeepSeek V4 provider: ${modelId}`,
  });

  await saveProviderModelMetadataDialog("DeepSeek V4 provider");
}

async function waitForCreatedUpstreamV4Provider(providerName: string, baseURL: string) {
  let latestProviders: E2EModelProviderSnapshot[] = [];
  await browser.waitUntil(
    async () => {
      latestProviders = await readModelProviders();
      const provider = latestProviders.find((candidate) => candidate.name === providerName);
      return Boolean(
        provider &&
        provider.apiFormat === "openai-chat-completions" &&
        provider.defaultKind === "openai-compatible" &&
        provider.apiKey.trim() === getUpstreamApiKey() &&
        hasEndpoint(provider, baseURL) &&
        resolveE2EProviderRuntimeBaseUrl(provider) === baseURL &&
        hasModel(provider, UPSTREAM_V4_MODEL),
      );
    },
    {
      timeout: 30000,
      timeoutMsg: `new DeepSeek V4 provider was not saved to local config: ${providerName}`,
    },
  );

  const provider = latestProviders.find((candidate) => candidate.name === providerName);
  if (!provider) {
    throw new Error(`new DeepSeek V4 provider still missing after waiting: ${providerName}`);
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

async function assertSelectedUpstreamV4Model(provider: E2EModelProviderSnapshot) {
  const label = await getSelectedUpstreamModelLabel();
  const acceptedValues = getUpstreamProviderModelValues(UPSTREAM_V4_MODEL, {
    includePlainModelFallback: false,
    providerId: provider.id,
  });
  if (!acceptedValues.includes(label.currentValue)) {
    throw new Error(
      `chat toolbar current model did not retain the DeepSeek V4 provider identity: ${JSON.stringify(
        {
          acceptedValues,
          label,
          providerId: provider.id,
        },
      )}`,
    );
  }
  await $(sel(TID_CHAT_MODEL_SELECT_TRIGGER)).waitForDisplayed({ timeout: 15000 });
}

async function assertSelectedThoughtLevel(expectedLevel: string) {
  const thoughtLabel = await getSelectedUpstreamThoughtLevelLabel();
  const candidates = [
    thoughtLabel.currentValue,
    thoughtLabel.ariaLabel,
    thoughtLabel.text,
    thoughtLabel.title,
  ].map((value) => value.replace(/\s+/g, " ").trim().toLowerCase());
  if (!candidates.some((candidate) => candidate === expectedLevel)) {
    throw new Error(
      `DeepSeek V4 current thought level is not ${expectedLevel}: ${JSON.stringify({
        candidates,
        thoughtLabel,
      })}`,
    );
  }
}

function assertUpstreamV4Request(
  record: Awaited<ReturnType<typeof waitForUpstreamNetworkCapture>>,
  expectedLevel: string,
) {
  expect(record.path).toContain("/chat/completions");
  expect(readNestedString(record.requestJson, ["reasoning_effort"])).toBe(expectedLevel);
  expect(readNestedString(record.requestJson, ["thinking", "type"])).toBe("enabled");
  expect(readNestedValue(record.requestJson, ["chat_template_kwargs"])).toBeUndefined();
  expect(readNestedValue(record.requestJson, ["extra_body"])).toBeUndefined();
}

function readNestedString(value: unknown, path: string[]) {
  const result = readNestedValue(value, path);
  return typeof result === "string" ? result : null;
}

function readNestedValue(value: unknown, path: string[]) {
  let current: unknown = value;
  for (const key of path) {
    if (!current || typeof current !== "object" || Array.isArray(current)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}
