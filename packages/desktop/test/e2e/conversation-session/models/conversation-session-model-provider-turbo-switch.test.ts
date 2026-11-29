import { ModelConfig, ProviderConfig } from "@pixcode/provider";
import { NodePersonalProviderConfigRepository } from "@pixcode/provider-node";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import {
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  E2E_ACCOUNT_PLAN_PROVIDER_ID,
  E2E_PLAN_DEFAULT_MODEL,
  E2E_PLAN_TURBO_MODEL,
  restartIntoWorkspace,
  seedTurboAgentStartupModel,
  seedGlobalAgentReasoningLevel,
  seedAccountProviderOAuthCredential,
  seedAccountProviderConnectionSelection,
  seedPersistedModelSelection,
  waitForDraftThoughtLevelState,
  waitForSelectedModel,
  waitForV4DraftModelConfig,
} from "#e2e/helpers/model-provider-restart";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

describe("Model Provider Turbo cross-capability switching E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  beforeEach(async () => {
    await prepareV4ConversationE2E({ skipProvider: true });
  });

  it("I38/MP-T04: Late workspace return packets cannot pollute Turbo draft capabilities", async function () {
    this.timeout(180000);
    await prepareTurboDraft("disabled");
    await selectUpstreamThoughtLevelValue("enabled");
    await browser.pause(1500);
    await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_TURBO_MODEL);
    await waitForDraftThoughtLevelState({ current: "enabled", values: ["disabled", "enabled"] });
  });

  it("I39/MP-T05: GLM-5.2 Atom updates thinking ability when switching to Turbo", async function () {
    this.timeout(180000);
    await seedPersistedModelSelection({
      modelId: E2E_PLAN_DEFAULT_MODEL,
      providerId: E2E_ACCOUNT_PLAN_PROVIDER_ID,
      reasoningLevel: "high",
    });
    await restartWithTurboProviderFixture({ thoughtLevel: "high" });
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
    await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_TURBO_MODEL);
    // Bug root cause: V4 draft cross-model switch uses toolbar projection to display the true value, no longer optimistic
    // Configuration overwrites old pixcodeSessionStore.configOptions. Atomic switching should read V4 stable projection.
    await waitForV4DraftModelConfig({ model: E2E_PLAN_TURBO_MODEL, thought: "enabled" });
    await waitForDraftThoughtLevelState({ current: "enabled", values: ["disabled", "enabled"] });
  });

  it("I42/MP-T06: Turbo discards source model when switching to GLM-5.2 thought", async function () {
    this.timeout(180000);
    await seedPersistedModelSelection({
      modelId: E2E_PLAN_TURBO_MODEL,
      providerId: E2E_ACCOUNT_PLAN_PROVIDER_ID,
      reasoningLevel: "enabled",
    });
    await restartWithTurboProviderFixture({
      startupModel: E2E_PLAN_TURBO_MODEL,
      thoughtLevel: "enabled",
      // I39's old Agent still holds the SQLite writer; must wait for the full process tree to exit before isolating global preferences,
      // Otherwise, the late writeback in the exit phase will overwrite enabled with the high of the previous case.
    });
    await selectUpstreamProviderModelById(E2E_PLAN_DEFAULT_MODEL, {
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
    await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_DEFAULT_MODEL);
    await waitForV4DraftModelConfig({ model: E2E_PLAN_DEFAULT_MODEL, thought: "max" });
    await waitForDraftThoughtLevelState({
      current: "max",
      values: ["disabled", "high", "max"],
    });
  });
});

async function prepareTurboDraft(thoughtLevel: "disabled" | "enabled") {
  await seedPersistedModelSelection({
    modelId: E2E_PLAN_TURBO_MODEL,
    providerId: E2E_ACCOUNT_PLAN_PROVIDER_ID,
    reasoningLevel: thoughtLevel,
  });
  await restartWithTurboProviderFixture({
    startupModel: E2E_PLAN_TURBO_MODEL,
    thoughtLevel,
  });
  await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_TURBO_MODEL);
  await waitForDraftThoughtLevelState({ current: thoughtLevel, values: ["disabled", "enabled"] });
}

async function restartWithTurboProviderFixture(options: {
  startupModel?: string;
  thoughtLevel: "disabled" | "enabled" | "high";
}) {
  // Bug root cause: When the direct seed and the old Host/Agent exit writeback concurrently, the new provider directory will be
  // Old snapshots are overwritten. All disk fixtures are placed into the same barrier after the Electron process tree exits.
  await restartIntoWorkspace({
    afterElectronProcessExit: async () => {
      await seedAccountProviderConnectionSelection({
        kind: "team-coding-plan",
        productId: "product-team-a",
        organizationId: "org-team-a",
        projectId: "proj-team-a",
      });
      await seedAccountProviderOAuthCredential();
      // These two models have exited the account default directory; the ability to switch special self-declared members continues to use the real Built-in Option Spec.
      const repository = new NodePersonalProviderConfigRepository({
        filePath: getE2EAppDataPaths().configFile,
        pollingIntervalMs: false,
      });
      try {
        const models = [E2E_PLAN_DEFAULT_MODEL, E2E_PLAN_TURBO_MODEL];
        await repository.update((current) => ({
          ...current,
          providers: current.providers.setRule({
            providerId: E2E_ACCOUNT_PLAN_PROVIDER_ID,
            config: (
              current.providers.get(E2E_ACCOUNT_PLAN_PROVIDER_ID) ?? new ProviderConfig()
            ).overlay(new ProviderConfig({ personalModelIds: models })),
          }),
          models: models.reduce(
            (rules, modelId) =>
              rules.setExact(
                E2E_ACCOUNT_PLAN_PROVIDER_ID,
                modelId,
                (
                  rules.getExact(E2E_ACCOUNT_PLAN_PROVIDER_ID, modelId) ?? new ModelConfig()
                ).overlay(new ModelConfig({ enabled: true })),
              ),
            current.models,
          ),
        }));
      } finally {
        repository.dispose();
      }
      if (options.startupModel) {
        await seedTurboAgentStartupModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, options.startupModel);
      }
      await seedGlobalAgentReasoningLevel(options.thoughtLevel);
    },
  });
}
