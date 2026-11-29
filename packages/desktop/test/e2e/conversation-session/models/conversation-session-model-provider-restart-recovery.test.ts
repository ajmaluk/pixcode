import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TID_V4_COMPOSER_INPUT, TID_V4_COMPOSER_SEND } from "@pixcode/shared/test-ids";
import {
  clearAppData,
  setInputValueByTestIdDom,
  getE2EAppDataPaths,
  readSettings,
} from "#e2e/helpers/desktop-app";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import {
  assertUpstreamRequestCapture,
  waitForUpstreamNetworkCapture,
  waitForUpstreamNetworkRequestStarted,
} from "#e2e/helpers/upstream-capture";
import {
  UPSTREAM_MODEL,
  UPSTREAM_PROVIDER_ID,
  selectRegistryProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  E2E_ACCOUNT_PLAN_PROVIDER_ID,
  E2E_ACCOUNT_START_PROVIDER_ID,
  E2E_PLAN_NON_DEFAULT_MODEL,
  restartIntoWorkspace,
  seedAccountProviderOAuthCredential,
  seedAccountProviderConnectionSelection,
  seedPersistedModelSelection,
  seedReplayProvider,
  waitForSelectedModel,
} from "#e2e/helpers/model-provider-restart";
import {
  E2E_REPLY_TOKEN,
  getV4ModelConfig,
  prepareV4ConversationE2E,
  sendV4Prompt,
  switchV4Model,
  waitForV4ComposerSelectionReady,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("Model Provider restarts to restore E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  beforeEach(async () => {
    await prepareV4ConversationE2E({ skipProvider: true });
    await seedReplayProvider({
      id: UPSTREAM_PROVIDER_ID,
      models: [{ id: UPSTREAM_MODEL, reasoningLevel: { values: ["high", "max"], map: "{}" } }],
      name: "Upstream E2E",
    });
  });

  it("I25/MP-R01: Reboot retains still available upstream last-selected", async function () {
    this.timeout(180000);
    await seedPersistedModelSelection({
      modelId: UPSTREAM_MODEL,
      providerId: UPSTREAM_PROVIDER_ID,
      reasoningLevel: "max",
    });
    await restartIntoWorkspace();
    await waitForSelectedModel(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL);
    await waitForRestartedDraftModelReady(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL);
    await assertRequestUsesModel("E2E_MODEL_PROVIDER_RESTART_R01", UPSTREAM_MODEL);
  });

  it("I26/MP-R02: Restart to retain the non-first model in the current Plan", async function () {
    this.timeout(180000);
    // Bug root cause: The running Host will save the connection selection in the memory when exiting; if the fixture is pre-
    // Write directly to setting.json. During the exit phase, the Individual selection will be overwritten back to the previous Team status.
    // Consistent with a true cold start, both account selection and credentials must be written after the process exits the barrier.
    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        await seedAccountProviderConnectionSelection({
          kind: "team-coding-plan",
          productId: "product-team-a",
          organizationId: "org-team-a",
          projectId: "proj-team-a",
        });
        await seedAccountProviderOAuthCredential();
      },
    });
    // Unsubmitted changes will only be saved with non-empty text drafts. If Composer restarts with a blank text, it will read the original Recent.
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "E2E_MODEL_PROVIDER_RESTART_R02 draft");
    await waitForV4ComposerSelectionReady();
    // The merge menu only displays the model of the current Provider; switch through the Provider submenu and then select the target model.
    await selectRegistryProviderModelById(E2E_PLAN_NON_DEFAULT_MODEL, {
      providerId: E2E_ACCOUNT_PLAN_PROVIDER_ID,
      providerGroupKey: JSON.stringify([
        "account-provider",
        "team-coding-plan",
        "product-team-a",
        "org-team-a",
        "proj-team-a",
      ]),
      includePlainModelFallback: false,
    });
    await selectUpstreamThoughtLevelValue("max");
    await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_NON_DEFAULT_MODEL);
    await restartIntoWorkspacePreservingProfile(getE2EAppDataPaths().workspace);
    await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_NON_DEFAULT_MODEL);
    // Todo88: Only inject the old connection field of the same Team after exiting; you cannot use the new field seed to pretend to be an upgrade migration.
    const settingsPath = join(getE2EAppDataPaths().appDataDir, "setting.json");
    for (const key of [
      "team-plan:builtin:account-provider-coding-plan:product-team-a:org-team-a:proj-team-a",
      "team-plan:builtin:account-provider-coding-plan:product-team-a:proj-team-a",
    ]) {
      const legacyKeys = { "account-provider": key };
      await restartIntoWorkspacePreservingProfile(getE2EAppDataPaths().workspace, {
        afterElectronProcessExit: async () => {
          const settings = JSON.parse(await readFile(settingsPath, "utf8"));
          delete settings.providerFamilyConnectionSelections;
          await writeFile(
            settingsPath,
            JSON.stringify({
              ...settings,
              modelProviderFamilyModes: { "account-provider": "oauth" },
              modelProviderFamilySelectedKeys: legacyKeys,
            }),
          );
        },
      });
      await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_NON_DEFAULT_MODEL);
      expect(
        (await readSettings()).providerFamilyConnectionSelections?.["account-provider"],
      ).toEqual({
        kind: "team-coding-plan",
        productId: "product-team-a",
        organizationId: "org-team-a",
        projectId: "proj-team-a",
      });
      expect(
        JSON.parse(await readFile(settingsPath, "utf8")).modelProviderFamilySelectedKeys,
      ).toEqual(legacyKeys);
    }
    await assertPlanRequest("E2E_MODEL_PROVIDER_RESTART_R02");
  });

  it("I27/MP-R03: The invalid old selection of the same Family is left blank and can be sent after manual selection.", async function () {
    this.timeout(180000);
    await seedPersistedModelSelection({
      modelId: E2E_PLAN_NON_DEFAULT_MODEL,
      providerId: E2E_ACCOUNT_START_PROVIDER_ID,
      reasoningLevel: "max",
    });
    await restartWithTeamPlanSelection();
    await assertUnavailableSelectionRequiresUserChoice();
    await assertRequestUsesModel("E2E_MODEL_PROVIDER_RESTART_R03", UPSTREAM_MODEL);
  });

  it("I28/MP-R04: No longer available last-selected Leave blank and can be sent after manual selection", async function () {
    this.timeout(180000);
    await seedPersistedModelSelection({
      modelId: "upstream-removed-e2e",
      providerId: UPSTREAM_PROVIDER_ID,
      reasoningLevel: "max",
    });
    await restartWithTeamPlanSelection();
    await assertUnavailableSelectionRequiresUserChoice();
    await assertRequestUsesModel("E2E_MODEL_PROVIDER_RESTART_R04", UPSTREAM_MODEL);
  });
});

async function restartWithTeamPlanSelection() {
  await restartIntoWorkspace({
    afterElectronProcessExit: async () => {
      await seedAccountProviderConnectionSelection({
        kind: "team-coding-plan",
        productId: "product-team-a",
        organizationId: "org-team-a",
        projectId: "proj-team-a",
      });
      await seedAccountProviderOAuthCredential();
    },
  });
}

async function assertRequestUsesModel(marker: string, model: string) {
  const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
  await sendV4Prompt(prompt);
  // Bug root cause: After restarting, toolbar will complete hydration earlier than draft runtime binding; old case
  // After sending, wait for the complete capture directly, and it is impossible to distinguish between "the click does not enter the runtime" and "the request response is slow".
  // request-start is the physical admission barrier, and complete capture is responsible for model and response assertions.
  await waitForUpstreamNetworkRequestStarted(marker);
  const capture = await waitForUpstreamNetworkCapture(marker);
  assertUpstreamRequestCapture(capture, { expectedText: prompt, model });
  await waitForV4TimelineContaining(E2E_REPLY_TOKEN);
  await waitForV4Pane((snapshot) => !snapshot.canStop, `${marker} did not complete`, 90000);
}

async function waitForRestartedDraftModelReady(provider: string, model: string) {
  await waitForV4ComposerSelectionReady();
  let latest = await getV4ModelConfig();
  let stableSince = 0;
  await browser.waitUntil(
    async () => {
      latest = await getV4ModelConfig();
      const matched =
        latest.source === "composer" && latest.provider === provider && latest.model === model;
      if (!matched) {
        stableSince = 0;
        return false;
      }
      stableSince ||= Date.now();
      return Date.now() - stableSince >= 300;
    },
    {
      timeout: 30000,
      timeoutMsg: `draft provider/runtime did not become stably ready after restart: ${JSON.stringify(
        {
          expected: { model, provider },
          latest,
        },
      )}`,
    },
  );
}

async function assertPlanRequest(marker: string) {
  const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
  await sendV4Prompt(prompt);
  await waitForV4TimelineContaining(E2E_REPLY_TOKEN);
  await waitForV4Pane((snapshot) => !snapshot.canStop, `${marker} did not complete`, 90000);
}

async function assertUnavailableSelectionRequiresUserChoice() {
  // Todo 71 has canceled the automatic rollback of expired selections; bans and user-explicit fixes must be verified and cannot wait for the default model.
  await browser.waitUntil(async () => !(await getV4ModelConfig()).model, {
    timeout: 30_000,
    timeoutMsg: "an invalid model should not fall back to the default model automatically",
  });
  await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "E2E_INVALID_SELECTION_NOT_SENT");
  expect(await $(`[data-testid="${TID_V4_COMPOSER_SEND}"]`).isEnabled()).toBe(false);
  await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "");
  await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL, "max");
  await waitForRestartedDraftModelReady(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL);
}
