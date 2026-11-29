// DMM-09: The migration of account package draft is determined based on the current valid connection. For specifications, see docs/chat/draft-model-migration.md.
// The original selection is saved as a personal Coding Plan, and the current connection is a team package; View maps the effective Provider to the team package.
// After migration, the original providerId will still be retained, and requests will be sent based on the current connection. Rules are issued through client/configs of team mock.
import {
  TID_CHAT_MODEL_GUIDE,
  TID_MODEL_PROVIDER_CONNECTION_MODE_ITEM,
  TID_MODEL_PROVIDER_CONNECTION_MODE_TRIGGER,
  TID_MODEL_PROVIDER_NAV_ITEM,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  DEFAULT_WORKSPACE,
  pinE2ELocale,
} from "#e2e/helpers/desktop-app";
import {
  readAccountProviderConnectionSelection,
  restartIntoWorkspace,
  seedAccountProviderConnectionSelection,
  seedAccountProviderOAuthCredential,
  waitForPlanModelIoRequest,
  waitForSelectedModel,
} from "#e2e/helpers/model-provider-restart";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import { sel } from "#e2e/helpers/selectors";
import {
  prepareV4ConversationE2E,
  sendV4PromptAndWaitAccepted,
} from "#e2e/helpers/v4-conversation";

const individual = "e2e-account-individual-coding-plan";
const team = "e2e-account-team-coding-plan";
const SOURCE_MODEL = "GLM-5.3-Flash";
const TARGET_MODEL = "GLM-5.3";
const TEAM_CONNECTION_KEY = "team:account-provider:product-team-a:org-team-a:proj-team-a";
// The model can only be a public model already in the team mock directory; the bubble copy remains neutral and does not describe any release plan.
// The CJK notice copy matches the zh-CN locale resource; keep it byte-identical.
const NOTICE_ZH_CN = "E2E 账号套餐文案：草稿模型已按服务端规则切换";

async function setMockClientConfigs(configs: Record<string, unknown>) {
  const baseUrl = process.env.PIXCODE_E2E_CODING_PLAN_MOCK_URL?.trim();
  if (!baseUrl)
    throw new Error("coding plan team mock is not running; cannot deliver client/configs");
  const response = await fetch(`${baseUrl}/__e2e/coding-plan/client-configs`, {
    body: JSON.stringify({ configs }),
    headers: { "content-type": "application/json" },
    method: "POST",
    signal: AbortSignal.timeout(2_000),
  });
  if (!response.ok) throw new Error(`failed to deliver client/configs: status=${response.status}`);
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
  const expectedKind = key.startsWith("team:") ? "team-coding-plan" : "individual-coding-plan";
  await browser.waitUntil(
    async () => (await readAccountProviderConnectionSelection())?.kind === expectedKind,
    { timeout: 15000, timeoutMsg: `connection method not yet saved: ${key}` },
  );
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15000 });
}

async function readProjectRecent() {
  return browser.execute((workspacePath) => {
    const state = (
      window as Window & {
        __pixcodeSessionStoreE2E?: {
          getState(): { workspaces: Record<string, { draftProjectId?: string | null }> };
        };
      }
    ).__pixcodeSessionStoreE2E?.getState().workspaces[workspacePath];
    const key = `pixcode-composer-recent:v2:${JSON.stringify(["desktop", "local", state?.draftProjectId ?? null])}`;
    const raw = window.localStorage.getItem(key);
    return { key, value: raw ? (JSON.parse(raw) as Record<string, unknown>) : null };
  }, DEFAULT_WORKSPACE);
}

describe("Draft model migration: account packages and connection remapping", () => {
  after(async () => {
    await setMockClientConfigs({}).catch(() => {});
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DMM-09: The original selection of the personal package is migrated according to the valid Provider under the team connection, and the original providerId is retained.", async () => {
    // Host caches client/configs at refresh intervals; rules must be in place before the application reads them for the first time.
    // Otherwise, the first round of "irregular" snapshots will not be re-requested within the default one hour (this is the product's caching contract).
    await setMockClientConfigs({
      draftModelMigration: {
        revision: 1,
        targetModelId: TARGET_MODEL,
        sourceModelIds: [SOURCE_MODEL],
        notice: { "zh-CN": NOTICE_ZH_CN },
      },
    });
    await prepareV4ConversationE2E({ skipProvider: true });
    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        await seedAccountProviderConnectionSelection({ kind: "individual-coding-plan" });
        await seedAccountProviderOAuthCredential();
      },
    });
    // The rules only have Chinese copy; the application language must be fixed before constructing Recent, so that the English system will not just migrate without prompting.
    await pinE2ELocale("zh-CN");
    await selectConnection(`coding-plan:${individual}`);
    await startDraftFromProject(DEFAULT_WORKSPACE);
    const { key: recentKey } = await readProjectRecent();
    // Recent will only be written when it is actually sent; here, the historical default value of "Personal Package + Source Model" is directly constructed as a prefix.
    await browser.execute(
      (key: string, providerId: string, modelId: string) =>
        window.localStorage.setItem(
          key,
          JSON.stringify({
            modelSelection: { providerId, modelId, options: { reasoningLevel: "high" } },
            mode: "build",
            order: 1,
          }),
        ),
      recentKey,
      individual,
      SOURCE_MODEL,
    );
    // Switch to team connection: the original selection is still the personal package, and View maps it to the current team package.
    await selectConnection(TEAM_CONNECTION_KEY);
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await waitForSelectedModel(team, TARGET_MODEL);
    const guide = $(`[data-testid="${TID_CHAT_MODEL_GUIDE}"]`);
    await guide.waitForDisplayed({ timeout: 15000 });
    expect((await guide.getText()).trim()).toBe(NOTICE_ZH_CN);
    // The original providerId is retained: when the connection is switched again, it still corresponds to the current connection, and the team package is not hard-coded into the intention.
    const recent = await readProjectRecent();
    expect(recent.value).toEqual({
      modelSelection: {
        providerId: individual,
        modelId: TARGET_MODEL,
        options: { reasoningLevel: "high" },
      },
      mode: "build",
      order: 1,
    });

    await sendV4PromptAndWaitAccepted(
      "E2E_DMM09_SEND: Reply briefly.",
      "E2E_DMM09_SEND",
      "first send after account plan migration was not accepted",
      20000,
    );
    const request = await waitForPlanModelIoRequest("E2E_DMM09_SEND");
    expect(request?.model).toBe(TARGET_MODEL);
  });
});
