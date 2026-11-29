import { TID_SETTINGS_BACK_BUTTON } from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { createCustomOpenAIChatCompletionsProvider } from "#e2e/helpers/custom-openai-provider";
import { startConversationModelProviderReplayServer } from "#e2e/helpers/model-provider-replay";
import {
  assertUpstreamRequestCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
  getSelectedUpstreamModelLabel,
  getUpstreamProviderModelValues,
  selectUpstreamProviderModelById,
} from "#e2e/helpers/upstream-provider";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_NAME = "conversation-session-active-model-context";
const MODEL_ID = "glm-5.2";
let replay: Awaited<ReturnType<typeof startConversationModelProviderReplayServer>>;

describe("Todo 68: The first request for continuous switching of models with the same name", () => {
  before(async () => {
    replay = await startConversationModelProviderReplayServer(CASE_NAME);
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await replay?.stop();
  });

  it("In the same Session A → B → C → A, the Context and the request do not lag behind by one round", async function () {
    this.timeout(360000);
    await prepareV4ConversationE2E({ skipProvider: true });
    const providers = [];
    for (const label of ["A", "B", "C"]) {
      const baseURL = `${replay.baseUrl}/active-model-${label.toLowerCase()}`;
      const provider = await createCustomOpenAIChatCompletionsProvider({
        baseURL,
        modelId: MODEL_ID,
        providerName: `Active Model ${label}`,
      });
      providers.push({ provider, baseURL });
      await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
      await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    }

    let sessionId: string | null = null;
    for (const [step, providerIndex] of [0, 1, 2, 0].entries()) {
      const { provider, baseURL } = providers[providerIndex]!;
      await selectUpstreamProviderModelById(MODEL_ID, {
        providerId: provider.id,
        providerName: provider.name,
        includePlainModelFallback: false,
      }).catch(async (error: unknown) => {
        await browser.saveScreenshot(".e2e-artifacts/todo68-selection-failure.png");
        const diagnostic = await browser.execute(() => {
          const trigger = document.querySelector<HTMLButtonElement>(
            '[data-testid="chat-model-select-trigger"]',
          );
          const rect = trigger?.getBoundingClientRect();
          return {
            disabled: trigger?.disabled,
            trigger: trigger?.outerHTML,
            covering: rect
              ? document
                  .elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
                  ?.outerHTML.slice(0, 1500)
              : null,
            text: document.body.innerText.slice(-3000),
          };
        });
        throw new Error(`${String(error)}; ${JSON.stringify(diagnostic)}`, { cause: error });
      });
      const selected = await getSelectedUpstreamModelLabel();
      expect(
        getUpstreamProviderModelValues(MODEL_ID, {
          providerId: provider.id,
          includePlainModelFallback: false,
        }),
      ).toContain(selected.currentValue);

      const marker = `E2E_ACTIVE_MODEL_CONTEXT_STEP_${step}`;
      const prompt = `${marker}: Reply with active-model-context-ok.`;
      await sendV4Prompt(prompt);
      await waitForV4ComposerText("", "composer input was not cleared after sending");
      await waitForV4UserMessageContaining(marker);
      const record = await waitForUpstreamNetworkCapture(marker);
      assertUpstreamRequestCapture(record, { expectedText: prompt, model: MODEL_ID });
      expect(new URL(record.url).pathname).toBe(`${new URL(baseURL).pathname}/chat/completions`);
      expect(record.statusCode).toBe(200);

      // The model identity is a historical announcement: when changing the model, an additional announcement will be added, and the previous announcement will remain in the history and will not be overwritten.
      // Only the last model identity checked is the current model; the providerId of the historical assistant should not be overwritten or excluded.
      const body = record.requestJson as { messages: Array<{ role: string; content: unknown }> };
      const identities = Array.from(
        body.messages
          .map((message) => JSON.stringify(message.content))
          .join("\n")
          .matchAll(/powered by the model named ([^\s"\\]+)/gu),
        // The model ID itself can have a period (glm-5.2); the period at the end of the sentence is removed alone.
        (match) => match[1]!.replace(/\.$/u, ""),
      );
      expect(identities.at(-1)).toBe(`${provider.id}/${MODEL_ID}`);
      const state = await waitForV4ConversationState(
        (snapshot) =>
          snapshot.state === "idle" && snapshot.queueCount === 0 && Boolean(snapshot.sessionId),
        "session did not return to idle after the model reply",
        60000,
      );
      if (sessionId) expect(state.sessionId).toBe(sessionId);
      sessionId = state.sessionId;
      if (step > 0) {
        await browser.waitUntil(
          async () => {
            const latest = await browser.execute(
              () =>
                Array.from(
                  document.querySelectorAll<HTMLElement>('[data-marker-type="modelChange"]'),
                ).at(-1)?.innerText ?? "",
            );
            // The model with the same name must confirm the right side of the arrow and cannot pass it by mistake because the old Provider appears on the from side.
            const target = latest.split("→").at(-1) ?? "";
            return target.includes(provider.name) && target.includes(MODEL_ID);
          },
          { timeout: 15000, timeoutMsg: "switch marker did not show the target provider" },
        );
      }
    }
  });
});
