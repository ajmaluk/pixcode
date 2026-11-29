import { skipOccupationOnboardingIfPresent } from "#e2e/helpers/occupation-onboarding";
import { ModelConfig, ProviderConfig } from "@pixcode/provider";
import { NodePersonalProviderConfigRepository } from "@pixcode/provider-node";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import { refreshSeededOpenAIProvidersThroughSettings } from "#e2e/helpers/custom-openai-provider";
import {
  UPSTREAM_MODEL,
  UPSTREAM_SECONDARY_MODEL,
  UPSTREAM_PROVIDER_ID,
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  E2E_ACCOUNT_PLAN_PROVIDER_ID,
  E2E_PLAN_TURBO_MODEL,
  restartIntoWorkspace,
  restartIntoWorkspacePreservingProfile,
  seedTurboAgentStartupModel,
  seedAccountProviderOAuthCredential,
  seedAccountProviderConnectionSelection,
  seedGlobalAgentReasoningLevel,
  seedPersistedModelSelection,
  waitForDraftThoughtLevelState,
  waitForLastSelectedAgentConfig,
  waitForPlanModelIoRequest,
  waitForSelectedModel,
} from "#e2e/helpers/model-provider-restart";
import {
  E2E_REPLY_TOKEN,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("Model Provider Turbo Restart Recovery E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  before(async () => {
    await skipOccupationOnboardingIfPresent();
  });

  beforeEach(async () => {
    await prepareV4ConversationE2E({ skipProvider: true });
  });

  for (const binary of [false, true]) {
    it(`${binary ? "binary" : "sole enabled"} effort status presentation`, async function () {
      this.timeout(180000);
      await seedPersistedModelSelection({
        providerId: UPSTREAM_PROVIDER_ID,
        modelId: UPSTREAM_MODEL,
        reasoningLevel: "enabled",
      });
      await restartIntoWorkspace({
        afterElectronProcessExit: async () => {
          const repository = new NodePersonalProviderConfigRepository({
            filePath: getE2EAppDataPaths().configFile,
            pollingIntervalMs: false,
          });
          try {
            await repository.update((current) => ({
              ...current,
              models: current.models.setExact(
                UPSTREAM_PROVIDER_ID,
                UPSTREAM_MODEL,
                ModelConfig.fromData({
                  enabled: true,
                  optionSpecs: {
                    reasoningLevel: { values: binary ? ["disabled", "enabled"] : ["enabled"] },
                  },
                }),
              ),
            }));
          } finally {
            repository.dispose();
          }
          await seedGlobalAgentReasoningLevel("enabled");
        },
      });
      await selectUpstreamProviderModelById(UPSTREAM_SECONDARY_MODEL);
      await selectUpstreamProviderModelById(UPSTREAM_MODEL);
      await waitForSelectedModel(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL);
      const trigger = $('[data-testid="chat-model-select-trigger"]');
      await trigger.click();
      if (binary) {
        const slider = $('[data-testid="composer-thought-slider"]');
        await slider.waitForDisplayed();
        expect(await slider.getAttribute("max")).toBe("1");
        await slider.click();
        await browser.keys("Home");
        await browser.waitUntil(async () => (await slider.getValue()) === "0");
        // The CJK alternatives below match the zh-CN locale resource; keep them byte-identical.
        expect(await slider.getAttribute("aria-valuetext")).toMatch(/Off|关闭/);
        await browser.keys("End");
        await browser.waitUntil(async () => (await slider.getValue()) === "1");
        expect(await slider.getAttribute("aria-valuetext")).toMatch(/On|开启/);
      } else {
        await $('[data-testid="composer-thought-value"]').waitForDisplayed();
        expect(await $('[data-testid="composer-thought-value"]').getText()).toMatch(/On|开启/);
        expect(await $('[data-testid="composer-thought-slider"]').isExisting()).toBe(false);
        expect(await $('[data-testid="composer-effort-shortcut"]').isExisting()).toBe(false);
      }
      expect(await $('[data-testid="composer-thought-switch"]').isExisting()).toBe(false);
      await browser.keys("Escape");
      await browser.waitUntil(
        async () => (await trigger.getAttribute("aria-expanded")) === "false",
      );
      await waitForSelectedModel(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL);
    });
  }

  it("I35/MP-T01: Turbo off maintains two-state thinking ability after restarting", async function () {
    this.timeout(180000);
    await restartWithTurboProviderFixture();
    await selectTurboBeforeRestart("disabled");
    await restartIntoWorkspacePreservingProfile();
    await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_TURBO_MODEL);
    await waitForDraftThoughtLevelState({ current: "disabled", values: ["disabled", "enabled"] });
  });

  it("I36/MP-T02: Turbo enabled. After restarting, the model and thinking gear will be maintained for the first time.", async function () {
    this.timeout(180000);
    await restartWithTurboProviderFixture();
    await selectTurboBeforeRestart("enabled");
    await restartIntoWorkspacePreservingProfile();
    await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_TURBO_MODEL);
    await waitForDraftThoughtLevelState({ current: "enabled", values: ["disabled", "enabled"] });
    const marker = "E2E_MODEL_PROVIDER_RESTART_T02";
    const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(prompt);
    await waitForV4TimelineContaining(E2E_REPLY_TOKEN);
    const request = await waitForPlanModelIoRequest(marker);
    expect(request?.model).toBe(E2E_PLAN_TURBO_MODEL);
    expect(request?.thinking?.type).toBe("enabled");
  });

  it("I37/MP-T03: The model remains stable during Turbo two-state continuous switching", async function () {
    this.timeout(180000);
    await prepareTurboDraft("disabled");
    for (const thoughtLevel of ["enabled", "disabled"] as const) {
      const trigger = $('[data-testid="chat-model-select-trigger"]');
      await trigger.click();
      const slider = $('[data-testid="composer-thought-slider"]');
      await slider.waitForDisplayed();
      expect(await $('[data-testid="composer-thought-switch"]').isExisting()).toBe(false);
      expect(await $('[data-testid="composer-thought-endpoints"]').isExisting()).toBe(false);
      await slider.click();
      await browser.keys(thoughtLevel === "enabled" ? "End" : "Home");
      await browser.waitUntil(
        async () => (await slider.getValue()) === (thoughtLevel === "enabled" ? "1" : "0"),
      );
      expect(await trigger.getAttribute("aria-expanded")).toBe("true");
      await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_TURBO_MODEL);
      await waitForDraftThoughtLevelState({
        current: thoughtLevel,
        values: ["disabled", "enabled"],
      });
      await browser.performActions([
        {
          type: "pointer",
          id: "effort-outside",
          parameters: { pointerType: "mouse" },
          actions: [
            { type: "pointerMove", duration: 0, x: 4, y: 100 },
            { type: "pointerDown", button: 0 },
            { type: "pointerUp", button: 0 },
          ],
        },
      ]);
      await browser.releaseActions();
      await browser.waitUntil(
        async () => (await trigger.getAttribute("aria-expanded")) === "false",
      );
    }
  });
});

async function prepareTurboDraft(thoughtLevel: "disabled" | "enabled") {
  await restartWithTurboProviderFixture();
  // I37 only verifies continuous binary switching of the current deferred draft; cold start recovery is covered by I35/I36.
  // The old preparation process additionally restarts the App and multiplies the DOMStorage/SQLite cold start race error into this case.
  await selectTurboDraft(thoughtLevel);
}

async function restartWithTurboProviderFixture() {
  // Bug root cause: The running Host/Agent will write the loaded old provider snapshot back to the disk during the exit phase;
  // If direct seed occurs during the process lifetime, Turbo will be overwritten by the old snapshot before the next cold start.
  // Unify writing within the exit barrier of the Electron process tree, making the new process the only reader/writer.
  await restartIntoWorkspace({
    afterElectronProcessExit: async () => {
      await seedAccountProviderConnectionSelection({
        kind: "team-coding-plan",
        productId: "product-team-a",
        organizationId: "org-team-a",
        projectId: "proj-team-a",
      });
      await seedAccountProviderOAuthCredential();
      // Turbo is no longer in the default model directory of the current account; it is explicitly added to the isolation configuration and enabled, and does not rely on the online default directory.
      const repository = new NodePersonalProviderConfigRepository({
        filePath: getE2EAppDataPaths().configFile,
        pollingIntervalMs: false,
      });
      try {
        await repository.update((current) => ({
          ...current,
          providers: current.providers.setRule({
            providerId: E2E_ACCOUNT_PLAN_PROVIDER_ID,
            config: (
              current.providers.get(E2E_ACCOUNT_PLAN_PROVIDER_ID) ?? new ProviderConfig()
            ).overlay(new ProviderConfig({ personalModelIds: [E2E_PLAN_TURBO_MODEL] })),
          }),
          models: current.models.setExact(
            E2E_ACCOUNT_PLAN_PROVIDER_ID,
            E2E_PLAN_TURBO_MODEL,
            (
              current.models.getExact(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_TURBO_MODEL) ??
              new ModelConfig()
            ).overlay(new ModelConfig({ enabled: true })),
          ),
        }));
      } finally {
        repository.dispose();
      }
    },
  });
}

async function selectTurboBeforeRestart(thoughtLevel: "disabled" | "enabled") {
  await selectTurboDraft(thoughtLevel);
  // Replay dynamic provider does not officially have the complete relationship data of the Coding Plan built-in, and the Agent log will record it.
  // session.model_selection.persist_failed(FK), so the missing side effects of the fixture cannot be
  // As a precondition for recovery case. After confirming the real UI/Agent state, complete the renderer atomic preference tuple.
  // Let this case focus on verifying whether the persistent state is consumed correctly on the next startup.
  await seedPersistedModelSelection({
    modelId: E2E_PLAN_TURBO_MODEL,
    providerId: E2E_ACCOUNT_PLAN_PROVIDER_ID,
    reasoningLevel: thoughtLevel,
  });
  await waitForLastSelectedAgentConfig({
    model: E2E_PLAN_TURBO_MODEL,
    thoughtLevel,
  });
  // The actual user switching will synchronously write the Agent's global reasoningLevel; E2E's dynamic provider
  // The session store does not guarantee that this side effect is preserved across Agent processes, so the status is completed after the schema is ready.
  await seedGlobalAgentReasoningLevel(thoughtLevel);
  await seedTurboAgentStartupModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_TURBO_MODEL);
}

async function selectTurboDraft(thoughtLevel: "disabled" | "enabled") {
  // Reason for repair: Directly writing localStorage only forges the renderer preference and does not trigger the real selection action pair
  // Synchronization of deferred session / Agent state; the old workspace model will reversely overwrite this preference after restart.
  // Real toolbar interaction is used here to make the front state exactly the same as the user's manual selection of Turbo + thinking gear.
  // The built-in Coding Plan displays the fixed name of the product on the settings page, and the fixture name cannot be used to determine the refresh completion;
  // Opening the provider partition itself has triggered getAll(). After returning to the workspace, wait for the toolbar catalog to converge.
  await refreshSeededOpenAIProvidersThroughSettings([]);
  await selectUpstreamProviderModelById(E2E_PLAN_TURBO_MODEL, {
    providerId: E2E_ACCOUNT_PLAN_PROVIDER_ID,
    providerName: "account provider Coding Plan E2E",
    providerGroupKey: JSON.stringify([
      "account-provider",
      "team-coding-plan",
      "product-team-a",
      "org-team-a",
      "proj-team-a",
    ]),
    includePlainModelFallback: false,
  });
  // After Turbo switching, the UI will first project the default gear; if the target is exactly equal to the projection value, the general helper will
  // "Already selected" is returned directly and no reasoning_effort update is actually issued. First switch to the opposite gear and then
  // Switch back to the target and ensure that both disabled/enabled cases establish persistent state generated by real user interaction.
  await selectUpstreamThoughtLevelValue(thoughtLevel === "enabled" ? "disabled" : "enabled");
  await selectUpstreamThoughtLevelValue(thoughtLevel);
  await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_TURBO_MODEL);
  await waitForDraftThoughtLevelState({
    current: thoughtLevel,
    values: ["disabled", "enabled"],
  });
}
