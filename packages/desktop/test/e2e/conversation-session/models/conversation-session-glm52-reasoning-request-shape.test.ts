import { TID_CHAT_MODEL_SELECT_TRIGGER, TID_SETTINGS_BACK_BUTTON } from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  waitForWorkspaceApp,
  type E2EModelProviderSnapshot,
} from "#e2e/helpers/desktop-app";
import {
  assertUpstreamRequestCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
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
import { createCustomOpenAIChatCompletionsProvider } from "#e2e/helpers/custom-openai-provider";
import { startConversationModelProviderReplayServer } from "#e2e/helpers/model-provider-replay";
import { sel } from "#e2e/helpers/selectors";

const GLM52_MODEL = "GLM-5.2";
const GLM52_PROVIDER_NAME_PREFIX = "GLM 5.2 E2E";
const GLM52_MAX_LEVEL = "max";
const GLM52_DISABLED_LEVEL = "disabled";
let modelProviderReplayServer: Awaited<
  ReturnType<typeof startConversationModelProviderReplayServer>
> | null = null;

describe("Conversation area GLM-5.2 Thinking about gear request field E2E", () => {
  before(async () => {
    modelProviderReplayServer = await startConversationModelProviderReplayServer(
      "conversation-session-glm52-reasoning-request-shape",
    );
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await modelProviderReplayServer?.stop();
    modelProviderReplayServer = null;
  });

  it("I14: GLM-5.2 max/disabled should generate the corresponding OpenAI-compatible request field", async function () {
    this.timeout(240000);

    await prepareV4ConversationE2E({ skipProvider: true });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);

    const runId = Date.now();
    const providerName = `${GLM52_PROVIDER_NAME_PREFIX} ${runId}`;
    const provider = await createCustomOpenAIChatCompletionsProvider({
      modelId: GLM52_MODEL,
      providerName,
    });

    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15000,
      timeoutMsg: "settings page back button did not appear",
    });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);

    await selectUpstreamProviderModelById(GLM52_MODEL, {
      includePlainModelFallback: false,
      providerId: provider.id,
      providerName,
    });
    await assertSelectedGlm52Model(provider);

    await selectUpstreamThoughtLevelValue(GLM52_MAX_LEVEL);
    await assertSelectedThoughtLevel(GLM52_MAX_LEVEL);

    const maxMarker = `E2E_GLM52_REASONING_MAX_${runId}`;
    const maxPrompt = `${maxMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(maxPrompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the first GLM-5.2 max send",
    );
    await waitForV4UserMessageContaining(maxMarker);

    const maxRecord = await waitForUpstreamNetworkCapture(maxMarker);
    assertUpstreamRequestCapture(maxRecord, {
      expectedText: maxPrompt,
      model: GLM52_MODEL,
    });
    assertGlm52MaxRequest(maxRecord.requestJson);

    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "first GLM-5.2 max turn did not return to idle",
      90000,
    );

    await selectUpstreamThoughtLevelValue(GLM52_DISABLED_LEVEL);
    await assertSelectedThoughtLevel(GLM52_DISABLED_LEVEL);

    const noThinkMarker = `E2E_GLM52_REASONING_NOTHINK_${runId}`;
    const noThinkPrompt = `${noThinkMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(noThinkPrompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the GLM-5.2 nothink send",
    );
    await waitForV4UserMessageContaining(noThinkMarker);

    const noThinkRecord = await waitForUpstreamNetworkCapture(noThinkMarker);
    assertUpstreamRequestCapture(noThinkRecord, {
      expectedText: noThinkPrompt,
      model: GLM52_MODEL,
    });
    assertGlm52NoThinkRequest(noThinkRecord.requestJson);

    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "second GLM-5.2 nothink turn did not return to idle",
      90000,
    );
  });
});

async function assertSelectedGlm52Model(provider: E2EModelProviderSnapshot) {
  const label = await getSelectedUpstreamModelLabel();
  const acceptedValues = getUpstreamProviderModelValues(GLM52_MODEL, {
    includePlainModelFallback: false,
    providerId: provider.id,
  });
  if (!acceptedValues.includes(label.currentValue)) {
    throw new Error(
      `chat toolbar current model did not retain the GLM provider identity: ${JSON.stringify({
        acceptedValues,
        label,
        providerId: provider.id,
      })}`,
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
      `GLM-5.2 current thought level is not ${expectedLevel}: ${JSON.stringify({
        candidates,
        thoughtLabel,
      })}`,
    );
  }
}

// The current universal Chat Completions map the explicit expansion switch and effort, disabling extra_body.
function assertGlm52MaxRequest(requestJson: unknown) {
  expect(readNestedString(requestJson, ["reasoning_effort"])).toBe(GLM52_MAX_LEVEL);
  expect(readNestedValue(requestJson, ["chat_template_kwargs"])).toBeUndefined();
  expect(readNestedValue(requestJson, ["thinking"])).toEqual({ type: "enabled" });
  expect(readNestedValue(requestJson, ["enable_thinking"])).toBe(true);
  expect(readNestedValue(requestJson, ["reasoning"])).toEqual({ effort: "max" });
  expect(readNestedValue(requestJson, ["extra_body"])).toBeUndefined();
}

function assertGlm52NoThinkRequest(requestJson: unknown) {
  expect(readNestedString(requestJson, ["reasoning_effort"])).toBe("none");
  expect(readNestedValue(requestJson, ["chat_template_kwargs"])).toBeUndefined();
  expect(readNestedValue(requestJson, ["thinking"])).toEqual({ type: "disabled" });
  expect(readNestedValue(requestJson, ["enable_thinking"])).toBe(false);
  expect(readNestedValue(requestJson, ["reasoning"])).toEqual({ effort: "none" });
  expect(readNestedValue(requestJson, ["extra_body"])).toBeUndefined();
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
