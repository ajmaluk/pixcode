import {
  clearAppData,
  pinE2ELocale,
  readSettings,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import {
  getV4PaneSnapshot,
  getV4SlashOptionIds,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
  waitForV4SlashOption,
} from "#e2e/helpers/v4-conversation";
import {
  AUTOMATIONS_CONTENT_SELECTOR,
  PLUS_GOAL_OPTION_ID,
  PLUS_WORKFLOW_OPTION_ID,
  SLASH_GOAL_OPTION_ID,
  SLASH_WORKFLOW_OPTION_ID,
  automationsPageTabTestId,
  closePlusMenu,
  closeSlashPanel,
  expectActivatedWorkflowToolSurface,
  expectDeferredWorkflowToolSurface,
  openAutomationsPage,
  openPlusMenu,
  openSlashPanelWithCatalogReady,
  readDynamicWorkflowGrayMockStatus,
  readPlusMenuAddOptionIds,
  setComposerDraft,
} from "#e2e/helpers/dynamic-workflow-gray";

// DWG-24 (request failure file): The server /client/configs returns HTTP 500, and the host cannot read the grayscale configuration.
// The request failure cannot indicate the server's intention, "provide" on-demand loading (DYNAMIC_WORKFLOW_MODE_ON_FETCH_FAILURE = onDemand):
// All three entrances are present, but the model tool surface is postponed to `/workflow`, and the first round of new sessions does not have ten workflow tools (does not occupy the context).
// Differentiate from DWG-08 disabled file (successfully responds but does not issue key → close).
// The server shape is selected by dynamic-workflow-config-mock-server.ts according to this file name;
// For the contract, see docs/dynamic-workflow/launch.md "Gray release: the `dynamicWorkflow` feature key"
// and"On demand: activation”.case-local The playback only fixes the model response, and the tool interface reads the actual model request issued.

const PLAIN_ASK = "E2E_DWG24_F1_ASK";
const WORKFLOW_ASK = "E2E_DWG24_F2_ASK";

/** Send one round: wait for the playback answer to fall on the timeline and the round ends, and return the session id. */
async function runTurn(prompt: string, okMarker: string): Promise<string> {
  await sendV4Prompt(prompt);
  await waitForV4AssistantMessageContaining(okMarker, 60000);
  await waitForV4Pane((pane) => !pane.canStop, `${okMarker}: the turn did not finish`, 60000);
  const { sessionId } = await getV4PaneSnapshot();
  if (!sessionId || sessionId === "draft") throw new Error(`${okMarker}: no real sessionId`);
  return sessionId;
}

describe("Dynamic workflow grayscale request failed (on-demand loading)", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When the DWG-24 configuration request fails, the entrance is present. The workflow tool is not provided in the first round of the new session, and /workflow is provided in the first round.", async function () {
    this.timeout(240000);

    // 0) Prove that the Host has indeed requested the case-local gateway, and the response in this file is 500 (no mode is issued);
    //    The user has not selected the mode, and the entry can only come from the Host's decision on the request failure.
    const status = await readDynamicWorkflowGrayMockStatus();
    expect(status.scenario).toBe("fetchFailed");
    expect(status.mode).toBe(null);
    await browser.waitUntil(
      async () => (await readDynamicWorkflowGrayMockStatus()).configRequests > 0,
      {
        timeout: 60000,
        timeoutMsg: "Host did not request /client/configs from the case-local config gateway",
      },
    );
    expect((await readSettings()).dynamicWorkflowMode).toBeUndefined();

    // 1) `/` panel: workflow is present and follows goal.
    await openSlashPanelWithCatalogReady();
    await waitForV4SlashOption(SLASH_WORKFLOW_OPTION_ID, 60000);
    const slashIds = await getV4SlashOptionIds();
    expect(slashIds.indexOf(SLASH_WORKFLOW_OPTION_ID)).toBe(
      slashIds.indexOf(SLASH_GOAL_OPTION_ID) + 1,
    );
    await closeSlashPanel();

    // 2) `+` menu: Workflow is present and queued after the target.
    await setComposerDraft("");
    await openPlusMenu();
    await $(`[data-trigger="+"] [data-option-id="${PLUS_WORKFLOW_OPTION_ID}"]`).waitForDisplayed();
    const addIds = await readPlusMenuAddOptionIds();
    expect(addIds.indexOf(PLUS_WORKFLOW_OPTION_ID)).toBe(addIds.indexOf(PLUS_GOAL_OPTION_ID) + 1);
    await closePlusMenu();

    // 3) Automation page: Both tabs "Automation/Workflow" are present.
    await openAutomationsPage();
    expect(await $(AUTOMATIONS_CONTENT_SELECTOR).isDisplayed()).toBe(true);
    await waitForTestIdByDom(automationsPageTabTestId("workflow"), {
      timeout: 30000,
      timeoutMsg: "the automation page title has no Workflow tab",
    });
    await waitForTestIdByDom(automationsPageTabTestId("automation"), {
      timeout: 30000,
      timeoutMsg: "the automation page title has no Automation tab",
    });

    // 4) A new session is a normal round: the request comes with a tool surface, but no workflow tool, and there is no CreateWorkflow line in the Agent/Task description.
    await prepareV4ConversationE2E();
    const sessionId = await runTurn(`${PLAIN_ASK} ordinary first turn.`, "E2E_DWG24_F1_OK");
    await expectDeferredWorkflowToolSurface(PLAIN_ASK);

    // 5) Send `/workflow` in the same session: activation is executed before this round, and all workflow tools will be brought with the first model request in this round.
    expect(await runTurn(`/workflow ${WORKFLOW_ASK} handle this`, "E2E_DWG24_F2_OK")).toBe(
      sessionId,
    );
    await expectActivatedWorkflowToolSurface(WORKFLOW_ASK);

    // 6) The user has not selected a mode: neither the entry nor the tool surface is obtained by writing settings.
    expect((await readSettings()).dynamicWorkflowMode).toBeUndefined();
  });
});
