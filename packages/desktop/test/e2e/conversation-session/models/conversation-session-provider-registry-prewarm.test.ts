import { clearAppData, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { getV4ComposerDraftScopeSnapshot } from "#e2e/helpers/conversation-session-store";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  assertUpstreamRequestCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import type { E2ENetworkCaptureRecord } from "#e2e/helpers/network-capture-proxy";
import {
  refreshSeededOpenAIProvidersThroughSettings,
  seedCustomOpenAIChatCompletionsProvider,
} from "#e2e/helpers/custom-openai-provider";
import {
  restartIntoWorkspacePreservingProfile,
  waitForSelectedModel,
} from "#e2e/helpers/model-provider-restart";
import { startConversationModelProviderReplayServer } from "#e2e/helpers/model-provider-replay";
import {
  E2E_REPLY_TOKEN,
  getV4ModelConfig,
  prepareV4ConversationE2E,
  sendV4Prompt,
  setV4ComposerText,
  waitForV4ComposerText,
  switchV4Model,
  waitForV4ComposerSelectionReady,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const PROVIDER_ID = "e2e-provider-registry-prewarm";
const PROVIDER_NAME = "Provider Registry Prewarm E2E";
const MODEL_ID = "GLM-5.2";
let modelProviderReplayServer: Awaited<
  ReturnType<typeof startConversationModelProviderReplayServer>
> | null = null;

describe("Draft warm-up process provider registry readiness barrier E2E", () => {
  before(async () => {
    modelProviderReplayServer = await startConversationModelProviderReplayServer(
      "conversation-session-provider-registry-prewarm",
    );
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await modelProviderReplayServer?.stop();
    modelProviderReplayServer = null;
  });

  it("I64/P0-18: Cold start draft createSession should wait for process registry to be ready", async function () {
    this.timeout(300000);

    await prepareV4ConversationE2E({ skipProvider: true });
    await seedCustomOpenAIChatCompletionsProvider({
      modelId: MODEL_ID,
      providerId: PROVIDER_ID,
      providerName: PROVIDER_NAME,
    });
    await refreshSeededOpenAIProvidersThroughSettings([PROVIDER_NAME]);
    // Cold recovery helper restores default project; selection must be written to drafts of the same project, global draft directories cannot be mixed.
    await startDraftFromProject(DEFAULT_WORKSPACE);
    // Recent seed cannot overwrite the initialized persistent draft; save the next startup configuration through the real selector.
    await switchV4Model(PROVIDER_ID, MODEL_ID, "");

    // Merely changing the option will not persist the draft; the non-empty body is the prefix of the current cold recovery contract.
    await setV4ComposerText("E2E_PROVIDER_REGISTRY_PREWARM_DRAFT");
    // Reason for repair: The text of Composer is dropped to the disk with anti-shake in 350ms. Restarting immediately after input will cause the draft to be lost (the text will be empty after cold recovery).
    // Wait for the observable fact that the draft is actually written to the persistent storage before restarting.
    await browser.waitUntil(
      async () =>
        (await getV4ComposerDraftScopeSnapshot(DEFAULT_WORKSPACE, null)).text ===
        "E2E_PROVIDER_REGISTRY_PREWARM_DRAFT",
      { timeout: 10000, timeoutMsg: "project draft body was not persisted" },
    );
    await restartIntoWorkspacePreservingProfile();
    await waitForV4ComposerText(
      "E2E_PROVIDER_REGISTRY_PREWARM_DRAFT",
      "cold recovery did not retain the project draft",
    );
    await waitForV4ComposerSelectionReady(60000);

    const config = await getV4ModelConfig();
    expect(config).toMatchObject({
      model: MODEL_ID,
      provider: PROVIDER_ID,
      source: "composer",
    });
    await waitForSelectedModel(PROVIDER_ID, MODEL_ID);
    // Preheating and menu modifications do not update Recent; here the selected Provider is verified with the restored draft and first real request.

    const runId = Date.now();
    const marker = `E2E_PROVIDER_REGISTRY_PREWARM_${runId}`;
    const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(prompt);
    const capture = await waitForUpstreamNetworkCapture(marker);
    assertUpstreamRequestCapture(capture, {
      expectedText: prompt,
      model: MODEL_ID,
    });
    assertRequestUsesConfiguredProviderEndpoint(capture);
    await waitForV4TimelineContaining(E2E_REPLY_TOKEN);
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "provider registry cold-start first turn did not complete",
      90000,
    );
  });
});

function assertRequestUsesConfiguredProviderEndpoint(record: E2ENetworkCaptureRecord) {
  const expectedBaseURL = modelProviderReplayServer?.baseUrl.trim().replace(/\/+$/u, "");
  if (!expectedBaseURL) {
    throw new Error("provider registry prewarm replay server is not initialized yet");
  }
  if (record.url !== expectedBaseURL && !record.url.startsWith(`${expectedBaseURL}/`)) {
    throw new Error(
      `the first cold-start request did not hit the configured custom Provider Endpoint: ${JSON.stringify(
        {
          expectedBaseURL,
          requestUrl: record.url,
        },
      )}`,
    );
  }
}
