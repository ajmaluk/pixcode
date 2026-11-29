import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { skipOccupationOnboardingIfPresent } from "#e2e/helpers/occupation-onboarding";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { encodeCustomModelValue } from "@pixcode/shared";
import {
  TID_AUTOMATION_CREATE_MANUALLY,
  TID_AUTOMATION_CREATE_MENU,
  TID_AUTOMATION_CARD,
  TID_AUTOMATION_FORM_PROMPT,
  TID_AUTOMATION_FORM_SUBMIT,
  TID_AUTOMATION_FORM_TITLE,
  TID_AUTOMATIONS_LIST,
  TID_AUTOMATIONS_OPEN,
  TID_AUTOMATION_SCHEDULE_ADD,
  TID_CHAT_MODEL_SELECT_GROUP,
  TID_CHAT_MODEL_SELECT_ITEM,
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_AUTOMATION_FREQUENCY_OPTION,
  TID_START_PLAN_RECOMMENDATION_DIALOG,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  clickTestIdByWebDriver,
  getE2EAppDataPaths,
  pinE2ELocale,
  setInputValueByTestIdDom,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import {
  E2E_ACCOUNT_PLAN_PROVIDER_ID,
  E2E_ACCOUNT_START_PROVIDER_ID,
  E2E_PLAN_DEFAULT_MODEL,
  E2E_PLAN_NON_DEFAULT_MODEL,
  seedAccountProviderOAuthCredential,
  seedAccountProviderConnectionSelection,
  seedAccountProviderStartPlanCredential,
  seedReplayProvider,
  waitForSelectedModel,
} from "#e2e/helpers/model-provider-restart";
import {
  prepareV4ConversationE2E,
  startNewV4Draft,
  setV4ComposerText,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import { openWorkspaceDraftFromSidebar } from "#e2e/helpers/workspace-agent-warmup";
import { sel } from "#e2e/helpers/selectors";

const PLAN_PROVIDER_ID = E2E_ACCOUNT_PLAN_PROVIDER_ID;
const PLAN_MODEL = "GLM-5.2";
const START_PROVIDER_ID = E2E_ACCOUNT_START_PROVIDER_ID;
const START_MODEL = "GLM-5.2";
const PLAN_MODEL_VALUE = encodeCustomModelValue(PLAN_PROVIDER_ID, PLAN_MODEL);
const START_MODEL_VALUE = encodeCustomModelValue(START_PROVIDER_ID, START_MODEL);
/**
 * The model selection for scheduled tasks is task-local recording, which cannot be overridden due to changes in the default chat schedule.
 * Here the account provider Coding/Start Plan provider issued by the server is used, and the reconciliation is done from the read-only task index.
 * Full providerId/modelId; runtime requests are overridden by existing Cron E2E.
 */
describe("Automation saves model identity between Start/Coding Plan E2E", () => {
  afterEach(async () => {
    await setCatalogMode("full").catch(() => undefined);
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("F-AUTOMATION-004/F-AUTOMATION-005/F-AUTOMATION-006/F-PLAN-004/F-PLAN-008: The two plans are saved separately, and the task records do not drift with the default value.", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E({ skipProvider: true });
    await seedAccountProviderOAuthCredential();
    await seedAccountProviderStartPlanCredential();
    await seedAccountProviderConnectionSelection({
      kind: "team-coding-plan",
      productId: "product-team-a",
      organizationId: "org-team-a",
      projectId: "proj-team-a",
    });
    await seedReplayProvider({
      id: PLAN_PROVIDER_ID,
      models: [PLAN_MODEL],
      name: "account provider Coding Plan E2E",
    });
    await seedReplayProvider({
      id: START_PROVIDER_ID,
      models: [START_MODEL],
      name: "account provider Start Plan E2E",
    });
    await restartCatalogWorkspace();
    // First, go to the formal upstream provider initialization to ensure the local Host of the Automation form.
    // There is an executable model; then switch to the two case-local plan providers from the real drop-down menu.
    await prepareV4ConversationE2E();
    // The first frame follows the host language, which is English on mac runner; this case asserts Chinese copywriting, and the language must be fixed.
    await pinE2ELocale("zh-CN");

    const codingTitle = `E2E_AUTOMATION_CODING_PLAN_${Date.now()}`;
    await createAutomation(codingTitle, "Pin the Coding Plan model", PLAN_MODEL_VALUE);
    const codingRecord = await waitForAutomationModel(codingTitle);
    expect(codingRecord).toEqual({
      providerId: PLAN_PROVIDER_ID,
      modelId: PLAN_MODEL,
    });
    // Re-reading persistent values ​​after editing a model-independent prompt, overriding "Saving other fields will not
    // Clear the path of "Model Identity"; edit the first card first to avoid creating the second card at the same time and then sort the list.
    // Let the user click on another task.
    await editAutomationPrompt(codingTitle, "Only change the prompt, not the model");
    expect(await readAutomationModel(codingTitle)).toEqual({
      providerId: PLAN_PROVIDER_ID,
      modelId: PLAN_MODEL,
    });

    // Both plan providers are real model menu items; here they are switched directly in the Automation form,
    // The verification task saves the complete providerId instead of rewriting the GLM-5.2 with the same name based on the current chat connection.
    // Family connection selection and Automation's explicit model selection are two orthogonal facts; this case only verifies
    // Automation preserves the full Provider/Model identity and avoids coupling product state into undiagnosable failures.
    const startTitle = `E2E_AUTOMATION_START_PLAN_${Date.now()}`;
    await createAutomation(startTitle, "Pin the Start Plan model", START_MODEL_VALUE);
    const startRecord = await waitForAutomationModel(startTitle);
    expect(startRecord).toEqual({
      providerId: START_PROVIDER_ID,
      modelId: START_MODEL,
    });

    // Creating a second task does not override the first; this is the key assertion that models with the same name are differentiated by full program identity.
    expect(await readAutomationModel(codingTitle)).toEqual({
      providerId: PLAN_PROVIDER_ID,
      modelId: PLAN_MODEL,
    });

    // When the same user switches connections in the chat draft, the menu must retain the complete provider identity and cannot just press
    // Model names are deduplicated; the two saved values ​​of Automation must also remain unchanged.
    await startNewV4Draft();
    await selectAutomationModel(START_MODEL_VALUE);
    expect(
      await $(sel(TID_CHAT_MODEL_SELECT_TRIGGER)).getAttribute("data-model-current-value"),
    ).toBe(START_MODEL_VALUE);
    await selectAutomationModel(PLAN_MODEL_VALUE);
    expect(
      await $(sel(TID_CHAT_MODEL_SELECT_TRIGGER)).getAttribute("data-model-current-value"),
    ).toBe(PLAN_MODEL_VALUE);
    // After the current connection is switched back to the Coding Plan, the previously saved Start Plan task will still retain its original identity;
    // This is also the minimum observable boundary of "not silently changing to another plan" when the package expires during the task waiting period.
    expect(await readAutomationModel(startTitle)).toEqual({
      providerId: START_PROVIDER_ID,
      modelId: START_MODEL,
    });
  });

  it("F-PLAN-005: When the package catalog is temporarily unavailable, the current selection is retained and can continue to be used after restoration.", async function () {
    this.timeout(220000);
    await prepareAccountProviderCatalogWorkspace(E2E_PLAN_DEFAULT_MODEL);
    await setCatalogMode("unavailable");
    await restartCatalogWorkspace();
    await prepareV4ConversationE2E({ skipProvider: true });
    await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, PLAN_MODEL);

    // When the directory is unavailable, only the current selection is retained and the draft is not silently changed to the upstream; after the directory is restored
    // Reboot again and verify that the same selection continues as the initial configuration for the next send.
    await setCatalogMode("full");
    await restartCatalogWorkspace();
    await prepareV4ConversationE2E({ skipProvider: true });
    await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, PLAN_MODEL);
  });

  it("F-PLAN-006: The server does not overwrite existing model facts when returning only part of the directory.", async function () {
    this.timeout(220000);
    await prepareAccountProviderCatalogWorkspace(E2E_PLAN_NON_DEFAULT_MODEL);
    await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_NON_DEFAULT_MODEL);
    await setCatalogMode("partial");
    await restartCatalogWorkspace();
    await prepareV4ConversationE2E({ skipProvider: true });
    await waitForSelectedModel(E2E_ACCOUNT_PLAN_PROVIDER_ID, E2E_PLAN_NON_DEFAULT_MODEL);
  });
});

async function prepareAccountProviderCatalogWorkspace(model: string): Promise<void> {
  await prepareV4ConversationE2E({ skipProvider: true });
  // Directory cold recovery verifies project preferences; the previous use case ended with a global draft, first selecting the scope through the real project entry.
  await openWorkspaceDraftFromSidebar(DEFAULT_WORKSPACE);
  await seedAccountProviderOAuthCredential();
  await seedAccountProviderConnectionSelection({
    kind: "team-coding-plan",
    productId: "product-team-a",
    organizationId: "org-team-a",
    projectId: "proj-team-a",
  });
  await seedReplayProvider({
    id: E2E_ACCOUNT_PLAN_PROVIDER_ID,
    models: [PLAN_MODEL, E2E_PLAN_NON_DEFAULT_MODEL],
    name: "account provider Coding Plan E2E",
  });

  await setCatalogMode("full");
  await restartCatalogWorkspace();
  await prepareV4ConversationE2E({ skipProvider: true });
  await selectAutomationModel(encodeCustomModelValue(E2E_ACCOUNT_PLAN_PROVIDER_ID, model));
  // The current contract only persists project drafts with text; the old workspace Recent key is no longer authoritative for this entry.
  // The text is written by the real Composer, and then read-only to check that the draft has been placed. No model status will be rewritten during cold start.
  const text = "E2E_PLAN_CATALOG_DRAFT";
  await setV4ComposerText(text);
  await browser.waitUntil(
    async () =>
      browser.execute(
        (expectedText, providerId, modelId) => {
          return Object.entries(localStorage).some(([key, raw]) => {
            if (!key.startsWith("pixcode-v4-composer-project-drafts:v1:")) return false;
            const value = JSON.parse(raw) as {
              scopes?: Record<
                string,
                {
                  text?: string;
                  modelSelection?: { providerId?: string; modelId?: string };
                }
              >;
            };
            return Object.values(value.scopes ?? {}).some(
              (draft) =>
                draft.text === expectedText &&
                draft.modelSelection?.providerId === providerId &&
                draft.modelSelection.modelId === modelId,
            );
          });
        },
        text,
        E2E_ACCOUNT_PLAN_PROVIDER_ID,
        model,
      ),
    {
      timeout: 15000,
      timeoutMsg: "project draft body and model were not persisted",
    },
  );
}

async function restartCatalogWorkspace(): Promise<void> {
  // The default interface after startup is the global draft; directory recovery overwrites the preferences of the specified project and does not rely on the automatic recovery of the old active tab.
  await reloadElectronSessionPreservingBrowserProfile(browser);
  await skipOccupationOnboardingIfPresent();
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === "draft" || Boolean(snapshot.sessionId),
    "main pane was not ready after the catalog cold start",
  );
  await openWorkspaceDraftFromSidebar(DEFAULT_WORKSPACE);
}

async function setCatalogMode(mode: "full" | "partial" | "unavailable"): Promise<void> {
  const baseUrl = process.env.PIXCODE_CODING_PLAN_TEAM_MOCK_BASE_URL?.trim();
  if (!baseUrl)
    throw new Error(
      "Coding Plan mock URL is not configured; cannot switch the model catalog state",
    );
  const response = await fetch(`${baseUrl}/__e2e/coding-plan/catalog-mode`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode }),
  });
  if (!response.ok) throw new Error(`failed to switch the model catalog state: ${response.status}`);
}

async function createAutomation(title: string, prompt: string, modelValue: string): Promise<void> {
  await clickTestIdByDom(TID_AUTOMATIONS_OPEN, { timeout: 15000 });
  await clickTestIdByWebDriver(TID_AUTOMATION_CREATE_MENU, { timeout: 15000 });
  await clickTestIdByDom(TID_AUTOMATION_CREATE_MANUALLY, { timeout: 15000 });
  await setInputValueByTestIdDom(TID_AUTOMATION_FORM_TITLE, title);
  await setInputValueByTestIdDom(TID_AUTOMATION_FORM_PROMPT, prompt);
  await clickTestIdByWebDriver(TID_AUTOMATION_SCHEDULE_ADD, { timeout: 15000 });
  await clickTestIdByDom(testId(TID_AUTOMATION_FREQUENCY_OPTION, "daily"), {
    timeout: 15000,
  });
  await selectAutomationModel(modelValue);
  await clickTestIdByDom(TID_AUTOMATION_FORM_SUBMIT, { timeout: 15000 });
  await finishAutomationSave();
}

async function finishAutomationSave(): Promise<void> {
  // Saving the Coding Plan will trigger the recommendation of the experience package; you must perform the actual "unable" operation to verify the original identity placement.
  await browser.waitUntil(
    async () =>
      (await $(sel(TID_AUTOMATIONS_LIST)).isExisting()) ||
      (await $(sel(TID_START_PLAN_RECOMMENDATION_DIALOG)).isExisting()),
    {
      timeout: 30000,
      timeoutMsg: "Automation save neither returned to the list nor showed the plan recommendation",
    },
  );
  const recommendation = $(sel(TID_START_PLAN_RECOMMENDATION_DIALOG));
  if (await recommendation.isExisting()) {
    // The CJK selector text matches the zh-CN locale resource; keep it byte-identical.
    await recommendation.$("button*=不了").click();
  }
  await waitForTestIdByDom(TID_AUTOMATIONS_LIST, {
    timeout: 30000,
    timeoutMsg: "did not return to the list after saving Automation",
  });
}

async function selectAutomationModel(modelValue: string): Promise<void> {
  const decoded = decodeModelValue(modelValue);
  const trigger = $(sel(TID_CHAT_MODEL_SELECT_TRIGGER));
  await trigger.waitForClickable({ timeout: 15000 });
  // The current model will not appear repeatedly in the menu items; when Automation creates a new form and inherits the chat default model,
  // The hit target is a valid user mode result, and "there is no current item in the menu" should not be misjudged as a failure.
  if ((await trigger.getAttribute("data-model-current-value")) === modelValue) {
    return;
  }
  if ((await trigger.getAttribute("aria-expanded")) !== "true") {
    await clickTestIdByWebDriver(TID_CHAT_MODEL_SELECT_TRIGGER, {
      timeout: 15000,
      timeoutMsg: "Automation form has no model selector",
    });
  }
  // The Composer merge control first displays the current supplier's model; only then can you switch to another plan by opening the supplier layer.
  const providerTrigger = $('[data-testid="composer-provider-trigger"]');
  if (
    (await providerTrigger.isExisting()) &&
    (await providerTrigger.getAttribute("aria-expanded")) !== "true"
  ) {
    await providerTrigger.click();
  }
  const itemTestId = testId(TID_CHAT_MODEL_SELECT_ITEM, modelValue);
  // Automation uses Registry grouping; Composer's team grouping also includes account ranges.
  // Both entrances only locate the same Provider, and ultimately the complete model value is still strictly verified.
  const groupTestIds = [
    testId(TID_CHAT_MODEL_SELECT_GROUP, `registry-provider:${decoded.providerId}`),
  ];
  if (decoded.providerId === PLAN_PROVIDER_ID) {
    groupTestIds.push(
      testId(
        TID_CHAT_MODEL_SELECT_GROUP,
        JSON.stringify([
          "account-provider",
          "team-coding-plan",
          "product-team-a",
          "org-team-a",
          "proj-team-a",
        ]),
      ),
    );
  }
  let visibleGroup: string | undefined;
  try {
    await browser.waitUntil(
      async () => {
        if ((await trigger.getAttribute("data-model-current-value")) === modelValue) return true;
        const visibleIds = await browser.execute(
          (itemId, groupIds) =>
            Array.from(document.querySelectorAll<HTMLElement>("[data-testid]"))
              .filter(
                (element) =>
                  element.getClientRects().length > 0 &&
                  (element.dataset.testid === itemId ||
                    groupIds.includes(element.dataset.testid ?? "")),
              )
              .map((element) => element.dataset.testid),
          itemTestId,
          groupTestIds,
        );
        visibleGroup = groupTestIds.find((id) => visibleIds.includes(id));
        return visibleIds.length > 0;
      },
      { timeout: 30000, timeoutMsg: `model menu did not show ${modelValue}` },
    );
  } catch (error) {
    const menu = await browser.execute(() =>
      Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="chat-model-select-"]'))
        .filter((element) => element.getClientRects().length > 0)
        .map((element) => ({
          id: element.dataset.testid,
          text: element.innerText,
          value: element.getAttribute("data-model-current-value"),
        })),
    );
    throw new Error(`model menu did not show ${modelValue}; menu=${JSON.stringify(menu)}`, {
      cause: error,
    });
  }
  // Hydration may be completed after the menu is opened; selections are not repeated when the current item is removed from the candidate list.
  if ((await trigger.getAttribute("data-model-current-value")) === modelValue) {
    await closeComposerModelPanelByEscape();
    return;
  }
  if (!(await $(sel(itemTestId)).isDisplayed()) && visibleGroup) {
    await clickTestIdByDom(visibleGroup);
    await $(sel(itemTestId)).waitForDisplayed({ timeout: 15000 });
  }
  await $(sel(itemTestId)).click();
  await browser.waitUntil(
    async () =>
      (await $(sel(TID_CHAT_MODEL_SELECT_TRIGGER)).getAttribute("data-model-current-value")) ===
      modelValue,
    { timeout: 15000, timeoutMsg: `Automation model did not switch to ${modelValue}` },
  );
  // Composer retains the elastic layer after selecting the model to continue selecting gears; explicitly ends this interaction before the next independent selection.
  await closeComposerModelPanelByEscape();
  await browser.waitUntil(async () => (await trigger.getAttribute("aria-expanded")) !== "true", {
    timeout: 15000,
    timeoutMsg: "popover did not close after model selection ended",
  });
}

async function closeComposerModelPanelByEscape(): Promise<void> {
  // Reason for failure: The supplier layer is a nested Popover in the model panel. After selecting the supplier, it closes but has an exit animation of about 100ms.
  // During exit, the node is still mounted, and Radix's Escape is only handed over to the top DismissableLayer (i.e., the supplier layer during exit).
  // The model panel cannot receive keystrokes, and aria-expanded is always true (the time from selecting the model item to Escape in the log is only 33ms.
  // The next 15 seconds of polling are all true). Wait for the supplier layer to be uninstalled before pressing Escape.
  await $('[data-testid="composer-provider-panel"]').waitForExist({
    reverse: true,
    timeoutMsg: "provider layer did not unmount and would swallow Escape",
  });
  await browser.keys("Escape");
}

function decodeModelValue(value: string): { providerId: string } {
  const encoded = value.slice("custom:".length);
  const separator = encoded.indexOf(":");
  return { providerId: decodeURIComponent(separator < 0 ? encoded : encoded.slice(0, separator)) };
}

async function editAutomationPrompt(title: string, prompt: string): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (cardTestId, expectedTitle) => {
          const card = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
            (element) =>
              element.dataset.testid === cardTestId && element.textContent?.includes(expectedTitle),
          );
          if (!card) return false;
          card.click();
          return true;
        },
        TID_AUTOMATION_CARD,
        title,
      ),
    { timeout: 30000, timeoutMsg: `Automation detail did not open: ${title}` },
  );
  await waitForTestIdByDom(TID_AUTOMATION_FORM_PROMPT, {
    timeout: 15000,
    timeoutMsg: "Automation detail has no prompt input",
  });
  await setInputValueByTestIdDom(TID_AUTOMATION_FORM_PROMPT, prompt);
  await clickTestIdByDom(TID_AUTOMATION_FORM_SUBMIT, { timeout: 15000 });
  await finishAutomationSave();
}

async function waitForAutomationModel(title: string) {
  await browser.waitUntil(async () => (await readAutomationModel(title)) !== null, {
    timeout: 15000,
    timeoutMsg: `model config for ${title} was not found in the task index`,
  });
  const model = await readAutomationModel(title);
  if (!model) throw new Error(`model config in the task index is empty: ${title}`);
  return model;
}

async function readAutomationModel(title: string) {
  const database = new DatabaseSync(join(getE2EAppDataPaths().appDataDir, "tasks-index.sqlite"), {
    readOnly: true,
  });
  try {
    const row = database
      .prepare("SELECT model_selection FROM automations WHERE title = ?")
      .get(title) as { model_selection: string | null } | undefined;
    if (!row?.model_selection) return null;
    const selection = JSON.parse(row.model_selection) as {
      modelId?: string;
      providerId?: string;
    };
    return selection.providerId && selection.modelId
      ? { modelId: selection.modelId, providerId: selection.providerId }
      : null;
  } finally {
    database.close();
  }
}
