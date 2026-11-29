import { readFile } from "node:fs/promises";
import { TID_SETTINGS_DYNAMIC_WORKFLOW_MODE_ITEM } from "@pixcode/shared";
import { testId } from "@pixcode/shared/test-ids";
import {
  clearAppData,
  pinE2ELocale,
  readSettings,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E, startNewV4Draft } from "#e2e/helpers/v4-conversation";
import {
  AUTOMATIONS_CONTENT_SELECTOR,
  PLUS_GOAL_OPTION_ID,
  PLUS_WORKFLOW_OPTION_ID,
  SLASH_GOAL_OPTION_ID,
  SLASH_WORKFLOW_OPTION_ID,
  automationsPageTabTestId,
  closePlusMenu,
  closeSlashPanel,
  expectTestIdAbsentThroughout,
  hasTestIdInDom,
  openAutomationsPage,
  openDynamicWorkflowModeSelect,
  openAgentBehaviorSettings,
  openPlusMenu,
  openSlashPanelWithCatalogReady,
  readDynamicWorkflowGrayMockStatus,
  readDynamicWorkflowModeTriggerText,
  readPlusMenuAddOptionIds,
  selectDynamicWorkflowMode,
  setComposerDraft,
} from "#e2e/helpers/dynamic-workflow-gray";
import { sel } from "#e2e/helpers/selectors";

// DWG-08 (disabled file): The server /client/configs does not issue dynamicWorkflow key.
// Three entrances must disappear at the same time - the "Workflow" of the `+` menu, the workflow of the `/` panel, and the "Workflow" tab of the automation page.
// DWG-23 (disabled file): The server only gives the default value. The mode line of Settings › Agent Capabilities › Behavior and Tools still appears. The user selects "Always On" and returns to the entrance.
// The server shape is selected by dynamic-workflow-config-mock-server.ts according to this file name;
// For the contract, see docs/dynamic-workflow/launch.md "Gray release: the `dynamicWorkflow` feature key".
// E2E_DWF_GRAY: Read-only entry, no prompt is sent; empty provider fixture is an intentional contract.
describe("Dynamic workflow grayscale miss (disabled)", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });
  afterEach(async () => {
    const capturePath = process.env.E2E_PROVIDER_CAPTURE_PATH?.trim();
    if (!capturePath) throw new Error("Missing provider capture evidence");
    expect(JSON.parse(await readFile(capturePath, "utf8")).records).toEqual([]);
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When DWG-08 is closed + there is no workflow entry in the menu, / panel and automation page", async function () {
    this.timeout(180000);

    // 0) First prove that the Host has indeed taken the grayscale snapshot from the case-local gateway, and no key has been issued to this file.
    //    Otherwise, the following three "absent" assertions may just prove that the app is not connected to the mock at all.
    const status = await readDynamicWorkflowGrayMockStatus();
    expect(status.scenario).toBe("disabled");
    expect(status.mode).toBe(null);
    await browser.waitUntil(
      async () => (await readDynamicWorkflowGrayMockStatus()).configRequests > 0,
      {
        timeout: 60000,
        timeoutMsg: "Host did not request /client/configs from the case-local config gateway",
      },
    );

    // 1) `/` panel: The catalog has been delivered (the goal is present) but the workflow has been deleted entirely.
    const slashIds = await openSlashPanelWithCatalogReady();
    expect(slashIds).toContain(SLASH_GOAL_OPTION_ID);
    expect(slashIds).not.toContain(SLASH_WORKFLOW_OPTION_ID);
    await closeSlashPanel();

    // 2) `+` menu: The target is still there (forward comparison), but the workflow is not. The menu opens to instantly snapshot the catalog,
    //    The barrier in the previous step ensures that what is read here is the delivered directory.
    await setComposerDraft("");
    await openPlusMenu();
    const addIds = await readPlusMenuAddOptionIds();
    expect(addIds).toContain(PLUS_GOAL_OPTION_ID);
    expect(addIds).not.toContain(PLUS_WORKFLOW_OPTION_ID);
    await closePlusMenu();

    // 3) Automation page: The page is rendered, but the title falls back to tile h1 - both label buttons are not present,
    //    And will not show up late in the observation window.
    await openAutomationsPage();
    expect(await $(AUTOMATIONS_CONTENT_SELECTOR).isDisplayed()).toBe(true);
    expect(await hasTestIdInDom(automationsPageTabTestId("workflow"))).toBe(false);
    expect(await hasTestIdInDom(automationsPageTabTestId("automation"))).toBe(false);
    await expectTestIdAbsentThroughout(automationsPageTabTestId("workflow"));
  });

  it('The settings line still appears when DWG-23 is turned off by default. After selecting "Always On", the workflow entry returns.', async function () {
    this.timeout(240000);

    // 1) Settings › Agent Capabilities › Behavior and Tools: The server has not issued the key, the line is still there, "Close" is displayed, and the "Default" label is only on "Close".
    await openAgentBehaviorSettings();
    await browser.waitUntil(
      async () => (await readDynamicWorkflowModeTriggerText()).includes("关闭"),
      {
        timeout: 30000,
        timeoutMsg:
          "the dynamic workflow mode row did not appear or did not show the disabled state when the server default is off",
      },
    );
    await openDynamicWorkflowModeSelect();
    const itemText = (mode: string) =>
      $(sel(testId(TID_SETTINGS_DYNAMIC_WORKFLOW_MODE_ITEM, mode))).getText();
    expect(await itemText("disabled")).toContain("默认");
    expect(await itemText("onDemand")).not.toContain("默认");
    expect(await itemText("alwaysOn")).not.toContain("默认");
    await browser.keys("Escape");

    // 2) Select "Always on": it is not equal to the default value, so it is written into the setting file as it is.
    await selectDynamicWorkflowMode("alwaysOn");
    await browser.waitUntil(async () => (await readSettings()).dynamicWorkflowMode === "alwaysOn", {
      timeout: 15000,
      timeoutMsg: "choosing always-on was not written to the settings file",
    });

    // 3) Automation page recovery "workflow" switching: renderer snapshot has been reread according to user selection.
    await openAutomationsPage();
    await waitForTestIdByDom(automationsPageTabTestId("workflow"), {
      timeout: 30000,
      timeoutMsg: "the automation page did not show the Workflow tab after choosing always-on",
    });

    // 4) "Workflow" appears in the + menu of the new draft: the Host has resent the enabled:true policy to the CLI according to user selection.
    // Bug root cause: The old writing method repeatedly switches the + menu on and off in waitUntil; a new Plugin catalog will be issued every time it is opened.
    // Request (about 1s), the request backlog starves the workspace/readPresentation of the new draft, and the catalog cannot be reached within 30s.
    // Fix: Same as DWG-08, first use the `/` panel to wait for the catalog to arrive, then only open the + menu once to read the snapshot.
    await startNewV4Draft();
    const slashIds = await openSlashPanelWithCatalogReady();
    expect(slashIds).toContain(SLASH_WORKFLOW_OPTION_ID);
    await closeSlashPanel();
    await openPlusMenu();
    const addIds = await readPlusMenuAddOptionIds();
    await closePlusMenu();
    expect(addIds).toContain(PLUS_GOAL_OPTION_ID);
    expect(addIds).toContain(PLUS_WORKFLOW_OPTION_ID);
  });
});
