import { readFile } from "node:fs/promises";
import {
  TID_SETTINGS_DYNAMIC_WORKFLOW_MODE_ITEM,
  TID_WORKFLOWS_OPEN_SETTINGS,
} from "@pixcode/shared";
import { TID_SETTINGS_SECTION_NAV, testId } from "@pixcode/shared/test-ids";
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
  SLASH_WORKFLOW_OPTION_ID,
  automationsPageTabTestId,
  closePlusMenu,
  closeSlashPanel,
  expectTestIdAbsentThroughout,
  openAutomationsPage,
  openDynamicWorkflowModeSelect,
  openAgentBehaviorSettings,
  openPlusMenu,
  openSlashPanelWithCatalogReady,
  readDynamicWorkflowGrayMockStatus,
  readDynamicWorkflowModeTriggerText,
  readPlusMenuAddOptionIds,
  selectDynamicWorkflowMode,
} from "#e2e/helpers/dynamic-workflow-gray";
import { sel } from "#e2e/helpers/selectors";

// DWG-23 (docs/dynamic-workflow/launch.md "The user's choice"): The server issues alwaysOn (the file name hits
// always-on file), after the user selects "Off" in Settings › Agent Capabilities › Behavior and Tools, the automation page returns to "Automation" and the + menu of the new draft has no workflow;
// Select "Always On" with the "Default" label again, the selection in the settings file is deleted (following the server), and the workflow entry returns.
// E2E_DWF_GRAY: Read-only entry, no prompt is sent; empty provider fixture is an intentional contract.
describe("Dynamic workflow user selection (server alwaysOn)", () => {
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

  it("The DWG-23 setting row displays the default value; the entry disappears after selecting Close, and the selection is deleted after selecting Back to Default.", async function () {
    this.timeout(240000);

    const status = await readDynamicWorkflowGrayMockStatus();
    expect(status.scenario).toBe("alwaysOn");
    await browser.waitUntil(
      async () => (await readDynamicWorkflowGrayMockStatus()).configRequests > 0,
      {
        timeout: 60000,
        timeoutMsg: "Host did not request /client/configs from the case-local config gateway",
      },
    );

    // 1) Settings › Agent Capabilities › Behavior and Tools: When not selected, the "Always On" issued by the server is displayed, and the "Default" label is only on it.
    await openAutomationsPage();
    await $(sel(automationsPageTabTestId("workflow"))).click();
    const workflowSettings = $(sel(TID_WORKFLOWS_OPEN_SETTINGS));
    await workflowSettings.waitForDisplayed({ timeout: 30000 });
    await workflowSettings.click();
    await $(sel(testId(TID_SETTINGS_SECTION_NAV, "agentBehavior"))).waitForDisplayed();
    expect(
      await $(sel(testId(TID_SETTINGS_SECTION_NAV, "agentBehavior"))).getAttribute("aria-current"),
    ).toBe("page");
    await browser.waitUntil(
      async () => (await readDynamicWorkflowModeTriggerText()).includes("始终开启"),
      {
        timeout: 30000,
        timeoutMsg: "the dynamic workflow mode row did not show the server-default always-on state",
      },
    );
    await openDynamicWorkflowModeSelect();
    const itemText = (mode: string) =>
      $(sel(testId(TID_SETTINGS_DYNAMIC_WORKFLOW_MODE_ITEM, mode))).getText();
    expect(await itemText("alwaysOn")).toContain("默认");
    expect(await itemText("onDemand")).not.toContain("默认");
    expect(await itemText("disabled")).not.toContain("默认");
    await browser.keys("Escape");

    // 2) Select "Close": write the setting file, and the trigger will immediately display "Close".
    await selectDynamicWorkflowMode("disabled");
    await browser.waitUntil(async () => (await readSettings()).dynamicWorkflowMode === "disabled", {
      timeout: 15000,
      timeoutMsg: "choosing disabled was not written to the settings file",
    });
    expect(await readDynamicWorkflowModeTriggerText()).toContain("关闭");

    // 3) The automation page returns to the tiled "Automation" title, and the "Workflow" label does not appear in the observation window.
    // Bug root cause: renderer snapshot must wait for Host resynchronization to complete before rereading (launch.md "How a change travels"),
    // The measured synchronization time can reach 1s+; the old writing method will run into old snapshots if you do absentee observation immediately after opening the page.
    // Fix: Wait for the label to disappear first as a barrier for "Snapshot has been reread", and then confirm in the observation window that it will not come back.
    await openAutomationsPage();
    expect(await $(AUTOMATIONS_CONTENT_SELECTOR).isDisplayed()).toBe(true);
    await $(sel(automationsPageTabTestId("workflow"))).waitForExist({
      reverse: true,
      timeout: 15000,
      timeoutMsg:
        "the Workflow tab on the automation page did not disappear after choosing disabled",
    });
    await expectTestIdAbsentThroughout(automationsPageTabTestId("workflow"));

    // 4) + menu for new draft: Target is still there (forward comparison), workflow is not - CLI policy has been reissued as per user selection.
    // Root cause of the bug: The old writing method repeatedly opens and closes the + menu in waitUntil, and sends a new Plugin catalog request every time it is opened.
    // The backlog will starve the catalog reading of the new draft; and when the catalog is not delivered, "no workflow" will be misjudged and passed.
    // Fix: First use the `/` panel to wait for the catalog to arrive, then open the + menu only once to read the snapshot.
    await startNewV4Draft();
    const slashIds = await openSlashPanelWithCatalogReady();
    expect(slashIds).not.toContain(SLASH_WORKFLOW_OPTION_ID);
    await closeSlashPanel();
    await openPlusMenu();
    const addIds = await readPlusMenuAddOptionIds();
    await closePlusMenu();
    expect(addIds).toContain(PLUS_GOAL_OPTION_ID);
    expect(addIds).not.toContain(PLUS_WORKFLOW_OPTION_ID);

    // 5) Select back "Always on" with "Default": the selection in the settings file is deleted (following the server), and the workflow label returns.
    await openAgentBehaviorSettings();
    await selectDynamicWorkflowMode("alwaysOn");
    await browser.waitUntil(async () => !("dynamicWorkflowMode" in (await readSettings())), {
      timeout: 15000,
      timeoutMsg:
        "dynamicWorkflowMode was still left in the settings file after switching back to the default mode",
    });
    await openAutomationsPage();
    await waitForTestIdByDom(automationsPageTabTestId("workflow"), {
      timeout: 30000,
      timeoutMsg:
        "the automation page did not restore the Workflow tab after switching back to the default mode",
    });
  });
});
