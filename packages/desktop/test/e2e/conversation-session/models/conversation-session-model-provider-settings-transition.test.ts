import {
  TID_MODEL_PROVIDER_CONNECTION_MODE_ITEM,
  TID_MODEL_PROVIDER_CONNECTION_MODE_TRIGGER,
  TID_MODEL_PROVIDER_NAV_ITEM,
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
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import {
  assertUpstreamRequestCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import { UPSTREAM_MODEL, UPSTREAM_PROVIDER_ID } from "#e2e/helpers/upstream-provider";
import {
  E2E_ACCOUNT_PLAN_PROVIDER_ID,
  E2E_ACCOUNT_START_PROVIDER_ID,
  E2E_PLAN_NON_DEFAULT_MODEL,
  readAccountProviderConnectionSelection,
  restartIntoWorkspace,
  seedAccountProviderConnectionSelection,
  seedAccountProviderOAuthCredential,
  seedPersistedModelSelection,
  seedReplayProvider,
  waitForSelectedModel,
} from "#e2e/helpers/model-provider-restart";
import { sel } from "#e2e/helpers/selectors";
import {
  E2E_REPLY_TOKEN,
  getV4ComposerText,
  prepareV4ConversationE2E,
  sendV4Prompt,
  setV4ComposerText,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const ACCOUNT_PROVIDER_NAV_KEY = `preset:${E2E_ACCOUNT_START_PROVIDER_ID}`;
const TEAM_PLAN_KEY = "team:account-provider:product-team-a:org-team-a:proj-team-a";

describe("Model Settings Provider connection transition E2E", () => {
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

  it("I29/MP-S01: Keep upstream draft when switching Family connection mode", async function () {
    this.timeout(180000);
    await seedPersistedModelSelection({
      modelId: UPSTREAM_MODEL,
      providerId: UPSTREAM_PROVIDER_ID,
      reasoningLevel: "max",
    });
    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        await seedAccountProviderConnectionSelection({
          kind: "individual-coding-plan",
        });
        await seedAccountProviderOAuthCredential();
      },
    });
    await waitForSelectedModel(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL);
    const draftText = "E2E_MODEL_PROVIDER_TRANSITION_S01_DRAFT";
    await setV4ComposerText(draftText);

    await selectTeamPlanInSettings();
    await expectTeamPlanPersisted();
    await expectExternalDraftPreserved(draftText);
    await assertUpstreamRequest("E2E_MODEL_PROVIDER_TRANSITION_S01");
  });

  it("I30/MP-S02: Select the current Team Plan again and keep the upstream draft", async function () {
    this.timeout(180000);
    await seedPersistedModelSelection({
      modelId: UPSTREAM_MODEL,
      providerId: UPSTREAM_PROVIDER_ID,
      reasoningLevel: "max",
    });
    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        await seedTeamPlanSelection();
        await seedAccountProviderOAuthCredential();
      },
    });
    await waitForSelectedModel(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL);
    const draftText = "E2E_MODEL_PROVIDER_TRANSITION_S02_DRAFT";
    await setV4ComposerText(draftText);

    await selectTeamPlanInSettings();
    await expectTeamPlanPersisted();
    await expectExternalDraftPreserved(draftText);
    await assertUpstreamRequest("E2E_MODEL_PROVIDER_TRANSITION_S02");
  });

  it("I31/MP-S03: Team Plan settings page retains the model in the current Plan", async function () {
    this.timeout(180000);
    await seedPersistedModelSelection({
      modelId: E2E_PLAN_NON_DEFAULT_MODEL,
      providerId: E2E_ACCOUNT_PLAN_PROVIDER_ID,
      reasoningLevel: "max",
    });
    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        await seedTeamPlanSelection();
        await seedAccountProviderOAuthCredential();
      },
    });
    await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_NON_DEFAULT_MODEL);

    await visitTeamPlanSettingsAndReturn();
    await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_NON_DEFAULT_MODEL);
    await assertPlanRequest("E2E_MODEL_PROVIDER_TRANSITION_S03");
  });
});

async function seedTeamPlanSelection() {
  await seedAccountProviderConnectionSelection({
    kind: "team-coding-plan",
    productId: "product-team-a",
    organizationId: "org-team-a",
    projectId: "proj-team-a",
  });
}

async function selectTeamPlanInSettings() {
  await openTeamPlanSettings();
  await clickTestIdByDom(TID_MODEL_PROVIDER_CONNECTION_MODE_TRIGGER, {
    timeout: 15000,
    timeoutMsg: "connection method dropdown did not appear",
  });
  const option = await $(sel(testId(TID_MODEL_PROVIDER_CONNECTION_MODE_ITEM, TEAM_PLAN_KEY)));
  await option.waitForDisplayed({
    timeout: 30000,
    timeoutMsg: "Team Plan connection method did not appear",
  });
  await option.click();
  await returnFromModelProviderSettings();
}

async function visitTeamPlanSettingsAndReturn() {
  await openTeamPlanSettings();
  const trigger = await $(sel(TID_MODEL_PROVIDER_CONNECTION_MODE_TRIGGER));
  await trigger.waitForDisplayed({
    timeout: 15000,
    timeoutMsg: "connection method dropdown did not appear",
  });
  await browser.waitUntil(async () => (await trigger.getText()).trim().length > 0, {
    timeout: 15000,
    timeoutMsg: "current Team Plan connection method was not displayed",
  });
  await returnFromModelProviderSettings();
}

async function openTeamPlanSettings() {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 15000 });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"), { timeout: 15000 });
  // Bug root cause: Pay-per-volume API has exited Family navigation in Provider Template switching, old E2E
  // The deleted account-provider-api Concrete Provider is still used as the account connection entry. Family settings
  // Identity is always carried by Account Provider, and connection mode switching must be entered from this official navigation item.
  await clickTestIdByDom(testId(TID_MODEL_PROVIDER_NAV_ITEM, ACCOUNT_PROVIDER_NAV_KEY), {
    timeout: 30000,
    timeoutMsg: "account provider navigation item did not appear",
  });
}

async function returnFromModelProviderSettings() {
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15000 });
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
}

async function expectTeamPlanPersisted() {
  const selection = await readAccountProviderConnectionSelection();
  expect(selection).toEqual({
    kind: "team-coding-plan",
    productId: "product-team-a",
    organizationId: "org-team-a",
    projectId: "proj-team-a",
  });
}

async function expectExternalDraftPreserved(expectedDraftText: string) {
  // Connection selection allows short-lived asynchronous convergence; wait and then simultaneously verify that neither the external model nor the user draft has been replaced.
  await browser.pause(2000);
  await waitForSelectedModel(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL);
  await browser.waitUntil(async () => (await getV4ComposerText()) === expectedDraftText, {
    timeout: 15000,
    timeoutMsg: "user draft text was not retained after the Model Settings round trip",
  });
}

async function assertUpstreamRequest(marker: string) {
  const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
  await sendV4Prompt(prompt);
  const capture = await waitForUpstreamNetworkCapture(marker);
  assertUpstreamRequestCapture(capture, { expectedText: prompt, model: UPSTREAM_MODEL });
  await waitForV4TimelineContaining(E2E_REPLY_TOKEN);
}

async function assertPlanRequest(marker: string) {
  const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
  await sendV4Prompt(prompt);
  await waitForV4TimelineContaining(E2E_REPLY_TOKEN);
}
