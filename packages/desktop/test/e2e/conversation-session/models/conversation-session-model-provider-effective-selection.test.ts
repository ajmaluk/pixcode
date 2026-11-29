import { ProviderConfig } from "@pixcode/provider";
import { NodePersonalProviderConfigRepository } from "@pixcode/provider-node";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import type { ModelSelection } from "@pixcode/shared";
import {
  TID_MODEL_PROVIDER_CONNECTION_MODE_ITEM,
  TID_MODEL_PROVIDER_CONNECTION_MODE_TRIGGER,
  TID_MODEL_PROVIDER_NAV_ITEM,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  TID_AUTOMATIONS_OPEN,
  TID_AUTOMATION_CREATE_MANUALLY,
  TID_AUTOMATION_CREATE_MENU,
  TID_AUTOMATION_FORM_TITLE,
  TID_AUTOMATION_FORM_PROMPT,
  TID_AUTOMATION_FORM_SUBMIT,
  TID_AUTOMATION_SCHEDULE_ADD,
  TID_AUTOMATION_FREQUENCY_OPTION,
  TID_AUTOMATION_CARD,
  TID_AUTOMATION_CARD_MENU,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  DEFAULT_WORKSPACE,
  waitForWorkspaceApp,
  clickTestIdByWebDriver,
  hoverTestIdByWebDriver,
  setInputValueByTestIdDom,
  waitForTestIdByDom,
  getE2EAppDataPaths,
} from "#e2e/helpers/desktop-app";
import {
  E2E_PLAN_NON_DEFAULT_MODEL,
  restartIntoWorkspace,
  seedAccountProviderConnectionSelection,
  seedAccountProviderOAuthCredential,
  readAccountProviderConnectionSelection,
  waitForDraftThoughtLevelState,
  waitForSelectedModel,
  waitForPlanModelIoRequest,
} from "#e2e/helpers/model-provider-restart";
import {
  getV4ComposerText,
  prepareV4ConversationE2E,
  setV4ComposerText,
  switchV4Model,
  sendV4PromptAndWaitAccepted,
  waitForV4TimelineContaining,
  waitForV4Pane,
  E2E_REPLY_TOKEN,
} from "#e2e/helpers/v4-conversation";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  selectRegistryProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import { sel } from "#e2e/helpers/selectors";

const individual = "e2e-account-individual-coding-plan";
const team = "e2e-account-team-coding-plan";

describe("SR87 Current valid selection and original intention", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R95C-01: Read-only correspondence of the old closed gear, save disabled after sending, actual request to close thinking", async function () {
    this.timeout(180000);
    await prepareV4ConversationE2E({ skipProvider: true });
    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        await seedAccountProviderConnectionSelection({ kind: "individual-coding-plan" });
        await seedAccountProviderOAuthCredential();
        await seedLegacyDisabledPlanModel();
      },
    });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    await selectConnection(`coding-plan:${individual}`);
    // The default workspace for cold start has not yet been navigated through the project draft, and the scope is first established from the real project entrance.
    await startDraftFromProject(DEFAULT_WORKSPACE);
    const draftStorageKey = await currentDraftStorageKey();
    await switchV4Model(individual, "GLM-5.2", "disabled");
    await setV4ComposerText("E2E_R95C_LEGACY_DRAFT");
    await browser.waitUntil(
      async () =>
        await browser.execute((workspace) => {
          const value = JSON.parse(localStorage.getItem(workspace) ?? "{}");
          return value.scopes?.__draft__?.text === "E2E_R95C_LEGACY_DRAFT";
        }, draftStorageKey),
      { timeout: 10000 },
    );
    // The old page beforeunload will refresh the memory draft; only then pagehide will inject the old storage to prevent the fixture from being overwritten by the exit save.
    const previousDocument = await browser.execute(() => performance.timeOrigin);
    await browser.execute(
      (workspace: string, providerId: string) => {
        const key = workspace;
        window.addEventListener(
          "pagehide",
          () => {
            const value = JSON.parse(localStorage.getItem(key)!);
            value.scopes.__draft__.modelSelection = {
              providerId,
              modelId: "GLM-5.2",
              options: { reasoningLevel: "nothink" },
            };
            localStorage.setItem(key, JSON.stringify(value));
          },
          { once: true },
        );
        window.location.reload();
      },
      draftStorageKey,
      individual,
    );
    await browser.waitUntil(
      async () => (await browser.execute(() => performance.timeOrigin)) !== previousDocument,
      { timeout: 15000, timeoutMsg: "Renderer did not reload after the old selection fixture" },
    );
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    await waitForSelectedModel(individual, "GLM-5.2");
    await waitForDraftThoughtLevelState({
      current: "disabled",
      values: ["disabled", "high", "max"],
    });
    const beforeEditing = await browser.execute(
      (workspace) =>
        JSON.parse(localStorage.getItem(workspace) ?? "{}").scopes?.__draft__?.modelSelection,
      draftStorageKey,
    );
    expect(beforeEditing?.options?.reasoningLevel).toBe("nothink");
    await setV4ComposerText("E2E_R95C_EDIT_TEXT_ONLY");
    await browser
      .waitUntil(
        async () =>
          await browser.execute((workspace) => {
            const draft = JSON.parse(localStorage.getItem(workspace) ?? "{}").scopes?.__draft__;
            return (
              draft?.text === "E2E_R95C_EDIT_TEXT_ONLY" &&
              draft.modelSelection?.options?.reasoningLevel === "nothink"
            );
          }, draftStorageKey),
        {
          timeout: 10000,
          timeoutMsg: "read-only parsing or body editing overwrote the original level",
        },
      )
      .catch(async (error) => {
        const persisted = await browser.execute(
          (workspace) => localStorage.getItem(workspace),
          draftStorageKey,
        );
        throw new Error(
          `${String(error)}; beforeEditing=${JSON.stringify(beforeEditing)}; persisted=${persisted}`,
        );
      });
    await sendV4PromptAndWaitAccepted(
      "E2E_R95C_SEND: Reply briefly.",
      "E2E_R95C_SEND",
      "send with the old disabled level was not accepted",
      20000,
    );
    const request = await waitForPlanModelIoRequest("E2E_R95C_SEND");
    expect(request).toMatchObject({ model: "GLM-5.2", thinking: { type: "disabled" } });
    expect(request).not.toHaveProperty("output_config.effort");
    await waitForV4TimelineContaining("coding-plan-e2e-ok");
    await expectAcceptedSelection({
      providerId: individual,
      modelId: "GLM-5.2",
      options: { reasoningLevel: "disabled" },
    });
  });

  it("SR87-01: Package switching only corresponds to the current model and gear, and saving the text does not overwrite the original selection.", async function () {
    this.timeout(180000);
    await prepareV4ConversationE2E({ skipProvider: true });
    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        await seedAccountProviderConnectionSelection({ kind: "individual-coding-plan" });
        await seedAccountProviderOAuthCredential();
      },
    });
    const original = {
      providerId: individual,
      modelId: E2E_PLAN_NON_DEFAULT_MODEL,
      options: { reasoningLevel: "high" },
    };
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    await selectConnection(`coding-plan:${individual}`);
    // The default workspace for cold start has not yet been navigated through the project draft, and the scope is first established from the real project entrance.
    await startDraftFromProject(DEFAULT_WORKSPACE);
    const draftStorageKey = await currentDraftStorageKey();
    // Establish user intent from the real selection portal, without modifying localStorage behind a mounted editor.
    await switchV4Model(individual, original.modelId, "high");
    try {
      await waitForSelectedModel(individual, original.modelId);
    } catch (error) {
      const state = await browser.execute(() => ({
        text: document.body.innerText.slice(-5000),
        drafts: Object.fromEntries(
          Object.entries(localStorage).filter(([key]) =>
            key.startsWith("pixcode-v4-composer-drafts:v1:"),
          ),
        ),
      }));
      throw new Error(`${String(error)}; initialState=${JSON.stringify(state)}`);
    }
    await setV4ComposerText("E2E_SR87_ACCOUNT_INTENT");

    await selectConnection("team:account-provider:product-team-a:org-team-a:proj-team-a");

    await waitForSelectedModel(team, original.modelId);
    await waitForDraftThoughtLevelState({ current: "high", values: ["low", "high", "max"] });
    expect(await getV4ComposerText()).toBe("E2E_SR87_ACCOUNT_INTENT");
    await setV4ComposerText("E2E_SR87_ACCOUNT_INTENT_EDITED");
    await browser.waitUntil(
      async () => {
        const draft = await browser.execute(
          (workspace) => JSON.parse(localStorage.getItem(workspace) ?? "{}").scopes?.__draft__,
          draftStorageKey,
        );
        return draft?.text === "E2E_SR87_ACCOUNT_INTENT_EDITED";
      },
      { timeout: 10000, timeoutMsg: "body was not saved" },
    );
    const saved = await browser.execute(
      (workspace) =>
        JSON.parse(localStorage.getItem(workspace) ?? "{}").scopes?.__draft__?.modelSelection,
      draftStorageKey,
    );
    expect(saved).toEqual(original);
    try {
      await sendV4PromptAndWaitAccepted(
        `E2E_SR87_ACCOUNT_SEND: Reply with exactly "${E2E_REPLY_TOKEN}".`,
        "E2E_SR87_ACCOUNT_SEND",
        "first send after account matching was not accepted",
        20000,
      );
    } catch (error) {
      const text = await browser.execute(() => document.body.innerText.slice(-5000));
      throw new Error(`${String(error)}; visible=${text}`);
    }
    // The Account request goes through the Endpoint of the package Mock and does not go through the Personal upstream playback agent.
    // Read the real Agent model-io and verify the final request made instead of targeting the wrong agent and causing false failures.
    const request = await waitForPlanModelIoRequest("E2E_SR87_ACCOUNT_SEND");
    expect(request).toMatchObject({
      model: original.modelId,
      thinking: { type: "enabled" },
      output_config: { effort: "high" },
    });
    // Wait for the fixed reply actually returned by the model, rather than the reply token written by the user himself in the text.
    await waitForV4TimelineContaining("coding-plan-e2e-ok");
    await expectAcceptedSelection({ ...original, providerId: team });
  });

  it("SR87-06 / SM96-02/05: Old tasks are moved offline to personal intentions, and the list operation corresponds to the current Team", async function () {
    this.timeout(180000);
    await prepareV4ConversationE2E({ skipProvider: true });
    // Each case prepares its own account and does not rely on SR87-01 to run first.
    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        await seedAccountProviderConnectionSelection({ kind: "individual-coding-plan" });
        await seedAccountProviderOAuthCredential();
      },
    });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    await selectConnection(`coding-plan:${individual}`);
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN);
    await clickTestIdByWebDriver(TID_AUTOMATION_CREATE_MENU);
    await clickTestIdByDom(TID_AUTOMATION_CREATE_MANUALLY);
    // Automation has separate item Select; the old Composer menu entry has been removed.
    await $('[data-testid="automation-project-select"]').click();
    await $('[role="option"][data-project-name="PixCodeProject"]').click();
    await selectRegistryProviderModelById(E2E_PLAN_NON_DEFAULT_MODEL, {
      providerId: individual,
      includePlainModelFallback: false,
      afterModelItemClick: () => true,
    });
    await selectUpstreamThoughtLevelValue("high");
    await clickTestIdByWebDriver(TID_AUTOMATION_SCHEDULE_ADD);
    await clickTestIdByDom(testId(TID_AUTOMATION_FREQUENCY_OPTION, "daily"));
    const title = `E2E_SR87_AUTOMATION_${Date.now()}`;
    const prompt = `E2E_SR87_AUTOMATION_SEND: Reply with exactly "${E2E_REPLY_TOKEN}".`;
    await setInputValueByTestIdDom(TID_AUTOMATION_FORM_TITLE, title);
    await setInputValueByTestIdDom(TID_AUTOMATION_FORM_PROMPT, prompt);
    await clickTestIdByDom(TID_AUTOMATION_FORM_SUBMIT);
    await waitForTestIdByDom(TID_AUTOMATION_CARD);
    const original = readAutomationSelections(title).original;
    expect(original?.providerId).toBe(individual);

    await startDraftFromProject(DEFAULT_WORKSPACE);
    await selectConnection("team:account-provider:product-team-a:org-team-a:proj-team-a");
    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        // Only the old storage prefix of this case is changed, and the migration or corresponding account cannot be saved in advance through the settings page.
        const db = new DatabaseSync(join(getE2EAppDataPaths().appDataDir, "tasks-index.sqlite"));
        try {
          const changed = db
            .prepare(
              "UPDATE automations SET model_selection = NULL, model = ?, provider = 'glm', thought_level = 'high' WHERE title = ?",
            )
            .run(`builtin:account-provider-coding-plan/${E2E_PLAN_NON_DEFAULT_MODEL}`, title);
          expect(Number(changed.changes)).toBe(1);
          // Old column fixtures must be reverted to the pre-migration version at the same time; retaining the completed journal skips migration by design.
          db.prepare("DELETE FROM tasks_schema_migration WHERE id = ?").run(
            "0002_provider_selection",
          );
        } finally {
          db.close();
        }
      },
    });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    expect((await readAccountProviderConnectionSelection())?.kind).toBe("team-coding-plan");
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN);
    await waitForTestIdByDom(TID_AUTOMATION_CARD);
    await browser.waitUntil(
      () => readAutomationSelections(title).original?.providerId === individual,
      {
        timeout: 15000,
        timeoutMsg:
          "old selection was not migrated offline to the personal identity, or it incorrectly depended on the current Team",
      },
    );
    expect(readAutomationSelections(title).original).toEqual(original);
    // You cannot open the edit page and then save it, otherwise the test will only prove that the UI has been rewritten in advance without parsing the original intention in the background.
    await hoverTestIdByWebDriver(TID_AUTOMATION_CARD);
    await clickTestIdByWebDriver(TID_AUTOMATION_CARD_MENU);
    await browser.execute(() => {
      const item = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
        // The CJK alternative matches the zh-CN locale resource; keep it byte-identical.
        (node) => /^(立即运行|Run now)$/u.test(node.innerText.trim()),
      );
      if (!item) throw new Error("card menu has no Run now");
      item.click();
    });
    await browser.waitUntil(() => readAutomationSelections(title).run?.providerId === team, {
      timeout: 45000,
      timeoutMsg: "background run was not pinned with the current Team identity",
    });
    expect(readAutomationSelections(title)).toEqual({
      original,
      run: { ...original, providerId: team },
    });
    const request = await waitForPlanModelIoRequest("E2E_SR87_AUTOMATION_SEND");
    expect(request).toMatchObject({
      model: E2E_PLAN_NON_DEFAULT_MODEL,
      output_config: { effort: "high" },
    });
    const db = new DatabaseSync(join(getE2EAppDataPaths().appDataDir, "tasks-index.sqlite"), {
      readOnly: true,
    });
    try {
      expect(
        db
          .prepare("SELECT model, provider, thought_level FROM automations WHERE title = ?")
          .get(title),
      ).toEqual({
        model: `builtin:account-provider-coding-plan/${E2E_PLAN_NON_DEFAULT_MODEL}`,
        provider: "glm",
        thought_level: "high",
      });
    } finally {
      db.close();
    }
  });
});

function readAutomationSelections(title: string): {
  original?: ModelSelection;
  run?: ModelSelection;
} {
  const db = new DatabaseSync(join(getE2EAppDataPaths().appDataDir, "tasks-index.sqlite"), {
    readOnly: true,
  });
  try {
    const original = db
      .prepare("SELECT automation_id, model_selection FROM automations WHERE title = ?")
      .get(title) as { automation_id: string; model_selection: string | null } | undefined;
    const run =
      original &&
      (db
        .prepare(
          "SELECT model_selection FROM automation_runs WHERE automation_id = ? ORDER BY created_at DESC LIMIT 1",
        )
        .get(original.automation_id) as { model_selection: string | null } | undefined);
    return {
      original: original?.model_selection ? JSON.parse(original.model_selection) : undefined,
      run: run?.model_selection ? JSON.parse(run.model_selection) : undefined,
    };
  } finally {
    db.close();
  }
}

async function selectConnection(key: string) {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 15000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"), { timeout: 15000 });
  await clickTestIdByDom(
    testId(TID_MODEL_PROVIDER_NAV_ITEM, `preset:${"e2e-account-start-plan"}`),
    { timeout: 30000 },
  );
  await clickTestIdByDom(TID_MODEL_PROVIDER_CONNECTION_MODE_TRIGGER, { timeout: 15000 });
  const option = await $(sel(testId(TID_MODEL_PROVIDER_CONNECTION_MODE_ITEM, key)));
  await option.waitForDisplayed({ timeout: 30000 });
  await option.click();
  // Click to trigger asynchronous save; the use case first establishes the saved connection, and the old settings cannot be regarded as a prerequisite for subsequent model selection.
  const expectedKind = key.startsWith("team:") ? "team-coding-plan" : "individual-coding-plan";
  await browser.waitUntil(
    async () => (await readAccountProviderConnectionSelection())?.kind === expectedKind,
    {
      timeout: 15000,
      timeoutMsg: `connection method not yet saved: ${key}`,
    },
  );
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15000 });
}

async function seedLegacyDisabledPlanModel() {
  // The historical model has been removed from the default package; the model is explicitly provided for compatibility regression, and capability and request mapping still inherit the formal rules.
  const repository = new NodePersonalProviderConfigRepository({
    filePath: getE2EAppDataPaths().configFile,
    pollingIntervalMs: false,
  });
  try {
    await repository.update((current) => ({
      ...current,
      providers: current.providers.setRule({
        providerId: individual,
        config: new ProviderConfig({ personalModelIds: ["GLM-5.2"] }),
      }),
    }));
  } finally {
    repository.dispose();
  }
}

async function currentDraftStorageKey() {
  return browser.execute((workspace) => {
    const raw = localStorage.getItem(
      `pixcode-composer-workspace-scope:v1:${JSON.stringify(["desktop", workspace])}`,
    );
    if (!raw) throw new Error("draft is missing the workspace-to-project-scope mapping");
    const intent = JSON.parse(raw);
    return `pixcode-v4-composer-project-drafts:v1:${JSON.stringify([
      intent.clientNamespace,
      intent.hostId,
      intent.projectId,
    ])}`;
  }, DEFAULT_WORKSPACE);
}

async function expectAcceptedSelection(expected: ModelSelection) {
  const state = await waitForV4Pane(
    (pane) => Boolean(pane.sessionId) && pane.sessionId !== "draft" && !pane.canStop,
    "session was not completed after being accepted",
  );
  // An empty body does not save the Composer draft; the acceptance result is subject to CLI session persistence.
  const db = new DatabaseSync(join(getE2EAppDataPaths().storageRoot, "cli/db/db.sqlite"), {
    readOnly: true,
  });
  try {
    const row = db
      .prepare(
        "SELECT data FROM session_entry WHERE session_id=? AND type='runtime/model_selection' ORDER BY id DESC LIMIT 1",
      )
      .get(state.sessionId!);
    expect(row).toBeDefined();
    expect(JSON.parse(String(row!.data)).modelSelection).toEqual(expected);
  } finally {
    db.close();
  }
}
