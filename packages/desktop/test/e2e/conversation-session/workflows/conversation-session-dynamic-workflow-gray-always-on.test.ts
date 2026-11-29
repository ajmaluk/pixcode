import { readFile } from "node:fs/promises";
import { clearAppData, pinE2ELocale, waitForTestIdByDom } from "#e2e/helpers/desktop-app";
import {
  getV4SlashOptionIds,
  prepareV4ConversationE2E,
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
  openAutomationsPage,
  openPlusMenu,
  openSlashPanelWithCatalogReady,
  readDynamicWorkflowGrayMockStatus,
  readPlusMenuAddOptionIds,
  setComposerDraft,
} from "#e2e/helpers/dynamic-workflow-gray";

// DWG-08 (alwaysOn file): The server /client/configs issues dynamicWorkflow.mode = "alwaysOn",
// Three entrances are present at the same time - the "Workflow" of the `+` menu, the workflow of the `/` panel, and the "Workflow" tab of the automation page.
// Shares the same set of actions as the disabled file, but the assertion is opposite; the server shape selects the file according to this file name.
// For the contract, see docs/dynamic-workflow/launch.md "Gray release: the `dynamicWorkflow` feature key".
// E2E_DWF_GRAY: Read-only entry, no prompt is sent; empty provider fixture is an intentional contract.
describe("Dynamic Workflow Grayscale Hits (alwaysOn)", () => {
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

  it("DWG-08 + Workflow entry is provided in menu, / panel and automation page", async function () {
    this.timeout(180000);

    // 0) Confirm that this round uses the same case-local gateway, and that it delivers alwaysOn.
    const status = await readDynamicWorkflowGrayMockStatus();
    expect(status.scenario).toBe("alwaysOn");
    expect(status.mode).toBe("alwaysOn");
    await browser.waitUntil(
      async () => (await readDynamicWorkflowGrayMockStatus()).configRequests > 0,
      {
        timeout: 60000,
        timeoutMsg: "Host did not request /client/configs from the case-local config gateway",
      },
    );

    // 1) `/` panel: workflow is present and follows the goal according to product requirements (in the order of APP_PROTOCOL_VISIBLE_BUILTIN_SLASH_COMMAND_NAMES).
    //    First use goal as a catalog barrier, and then wait for the workflow to arrive in the same panel without repeatedly rewriting the draft.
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

    // 3) Automation page: The title is switched, and both "Automation/Workflow" tabs are present.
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
  });
});
