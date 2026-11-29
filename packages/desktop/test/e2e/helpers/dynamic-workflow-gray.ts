import {
  TID_AUTOMATIONS_PAGE_TAB,
  TID_SETTINGS_DYNAMIC_WORKFLOW_MODE_ITEM,
  TID_SETTINGS_DYNAMIC_WORKFLOW_MODE_TRIGGER,
  type DynamicWorkflowMode,
} from "@pixcode/shared";
import {
  TID_AUTOMATIONS_OPEN,
  TID_CHAT_ATTACHMENT_BUTTON,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  TID_V4_COMPOSER_INPUT,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clickTestIdByDom,
  clickTestIdByWebDriver,
  setInputValueByTestIdDom,
} from "./desktop-app.js";
import { sel } from "./selectors.js";
import { getV4SlashOptionIds, hasV4SlashPanel } from "./v4-conversation.js";
import {
  getUpstreamRequestToolContract,
  getUpstreamRequestToolNames,
  waitForUpstreamRequest,
} from "./conversation-session-network.js";
import {
  DYNAMIC_WORKFLOW_CONFIG_MOCK_STATUS_PATH,
  type DynamicWorkflowConfigMockStatus,
} from "./dynamic-workflow-config-mock-server.js";

// Shared positioning and observation primitives for dynamic workflow grayscale DWG-08. Two gears spec (disabled / alwaysOn)
// What is done is the same set of actions and opposite assertions. The positioning logic is only written once to prevent the two copies from drifting.
// For the contract, see docs/dynamic-workflow/launch.md "Gray release: the `dynamicWorkflow` feature key".

/** The container selector of the input box `+` panel (ChatPromptActionMenu) has the same origin as the PLUS use case. */
export const PLUS_MENU_PANEL_SELECTOR = '[data-trigger="+"]';

/** `/` is the candidate id of the target command in the panel; grayscale off must also be present, which is a forward comparison of the catalog being delivered. */
export const SLASH_GOAL_OPTION_ID = "slash:goal";
/** `/` Candidate id of the workflow command in the panel; the entire item will be eliminated when grayscale is turned off. */
export const SLASH_WORKFLOW_OPTION_ID = "slash:workflow";
/** `+` option id of the two "Add" items of target/workflow in the panel. */
export const PLUS_GOAL_OPTION_ID = "add-goal";
export const PLUS_WORKFLOW_OPTION_ID = "add-workflow";

/** Automated page content container; both grayscale levels are present, used to distinguish "the page is not rendered" from "the label is not present". */
export const AUTOMATIONS_CONTENT_SELECTOR = "[data-automations-content]";

export function automationsPageTabTestId(tab: "automation" | "workflow"): string {
  return testId(TID_AUTOMATIONS_PAGE_TAB, tab);
}

/** Read the observation endpoint of the case-local configuration gateway to prove that the Host has indeed taken a grayscale snapshot from this mock. */
export async function readDynamicWorkflowGrayMockStatus(): Promise<DynamicWorkflowConfigMockStatus> {
  const origin = process.env.PIXCODE_TEST_BASE_URL;
  if (!origin) throw new Error("Missing the case-local config gateway for dynamic workflow gray");
  const response = await fetch(new URL(DYNAMIC_WORKFLOW_CONFIG_MOCK_STATUS_PATH, origin));
  return (await response.json()) as DynamicWorkflowConfigMockStatus;
}

export async function setComposerDraft(text: string): Promise<void> {
  await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, text, {
    stabilizeLexicalCaretAtEnd: true,
  });
}

/**
 * Open the `/` panel and wait for the CLI catalog to arrive: What you are waiting for is `goal`, which does not participate in grayscale, and both files must appear.
 * Use it as a barrier so that the presence/absence assertions of `workflow` will not degenerate into "the catalog has not arrived yet".
 */
export async function openSlashPanelWithCatalogReady(timeout = 30000): Promise<string[]> {
  await setComposerDraft("/");
  await browser.waitUntil(
    async () =>
      (await hasV4SlashPanel()) && (await getV4SlashOptionIds()).includes(SLASH_GOAL_OPTION_ID),
    {
      timeout,
      timeoutMsg: `Slash panel did not show the catalog barrier candidate: ${SLASH_GOAL_OPTION_ID}`,
    },
  );
  return await getV4SlashOptionIds();
}

export async function closeSlashPanel(): Promise<void> {
  await browser.keys("Escape");
  await setComposerDraft("");
}

/** Open the `+` panel in an empty draft. The menu takes a snapshot of the catalog when it is opened. You must wait for the catalog to be ready before calling. */
export async function openPlusMenu(): Promise<void> {
  await clickTestIdByDom(TID_CHAT_ATTACHMENT_BUTTON, {
    timeoutMsg: "Composer did not show the + entry",
  });
  await $(PLUS_MENU_PANEL_SELECTOR).waitForDisplayed();
}

export async function closePlusMenu(): Promise<void> {
  await browser.keys("Escape");
  await $(PLUS_MENU_PANEL_SELECTOR).waitForDisplayed({ reverse: true });
}

/** `+` option ids of all "Add" items in the panel, in DOM order. */
export async function readPlusMenuAddOptionIds(): Promise<string[]> {
  return await browser.execute(
    (selector) =>
      Array.from(document.querySelectorAll(`${selector} [data-option-id^="add-"]`)).map(
        (element) => element.getAttribute("data-option-id") ?? "",
      ),
    PLUS_MENU_PANEL_SELECTOR,
  );
}

/** Enter the automation page from the sidebar and wait for the page content container to render. */
export async function openAutomationsPage(): Promise<void> {
  // Reason: The sidebar DOM is still mounted behind the settings page; direct DOM click will hit an entrance invisible to the user, and the settings mask is still there.
  // First return to the workspace from settings, and then enter the automation page according to the real pointer path.
  const settings = $(sel(TID_SETTINGS_PAGE));
  if (await settings.isDisplayed()) {
    await clickTestIdByWebDriver(TID_SETTINGS_BACK_BUTTON);
    await settings.waitForDisplayed({ reverse: true });
  }
  await clickTestIdByWebDriver(TID_AUTOMATIONS_OPEN, {
    timeoutMsg: "Automations entry did not appear in the sidebar",
  });
  await $(AUTOMATIONS_CONTENT_SELECTOR).waitForDisplayed({
    timeout: 30000,
    timeoutMsg: "Automations page content did not render",
  });
}

export function hasTestIdInDom(target: string): Promise<boolean> {
  return browser.execute(
    (current) =>
      Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).some(
        (element) => element.dataset.testid === current,
      ),
    target,
  );
}

/**
 * Continuously assert that a certain test id does not appear within an observation window.
 * Grayscale off is an "absent" assertion: a one-time snapshot cannot separate "off" from "not yet rendered".
 * It is necessary to observe for some time behind the barrier to confirm that it will not be late.
 */
export async function expectTestIdAbsentThroughout(
  target: string,
  { windowMs = 3000, intervalMs = 200 }: { windowMs?: number; intervalMs?: number } = {},
): Promise<void> {
  const deadline = Date.now() + windowMs;
  while (Date.now() < deadline) {
    if (await hasTestIdInDom(target)) {
      throw new Error(
        `A test id that must not appear with gray disabled showed up late: ${target}`,
      );
    }
    await browser.pause(intervalMs);
  }
}

/** Open Settings › Agent Capabilities › Behavior and Tools (the section where the dynamic workflow pattern line is located, launch.md "The user's choice"). */
export async function openAgentBehaviorSettings(): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15000,
    timeoutMsg: "Settings entry button was not found",
  });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "agentBehavior"), {
    timeout: 15000,
    timeoutMsg: "Settings page did not show the Behavior & tools section entry",
  });
}

/** Open the modal dropdown and read out whether each option has a "default" label (by the option's test id suffix). */
export async function openDynamicWorkflowModeSelect(): Promise<void> {
  await clickTestIdByWebDriver(TID_SETTINGS_DYNAMIC_WORKFLOW_MODE_TRIGGER, {
    timeout: 15000,
    timeoutMsg: "Dynamic workflow mode dropdown trigger did not appear",
  });
  await $(sel(testId(TID_SETTINGS_DYNAMIC_WORKFLOW_MODE_ITEM, "alwaysOn"))).waitForDisplayed({
    timeout: 15000,
    timeoutMsg: "Dynamic workflow mode dropdown did not expand",
  });
}

export async function selectDynamicWorkflowMode(mode: DynamicWorkflowMode): Promise<void> {
  await openDynamicWorkflowModeSelect();
  await clickTestIdByDom(testId(TID_SETTINGS_DYNAMIC_WORKFLOW_MODE_ITEM, mode), {
    timeout: 15000,
    timeoutMsg: `Dynamic workflow mode option did not appear: ${mode}`,
  });
}

export function readDynamicWorkflowModeTriggerText(): Promise<string> {
  return $(sel(TID_SETTINGS_DYNAMIC_WORKFLOW_MODE_TRIGGER)).getText();
}

// onDemand tool surface observation: DWO (onDemand is delivered by the server) and DWG-24 (provided by onDemand if the request fails),
// What is read is the actual model request issued, see launch.md "On demand: activation".

/**
 * Ten Tools for Grayscale Doorkeepers. Reason for fix: `ListModels` has been moved out of the grayscale gate since fc7ade7f4e (2026-11-04),
 * Sessions that are not active when session control is present will also carry it (launch.md "The ten tools"); it is still considered a workflow tool.
 * The round before activation will misjudge failure.
 */
export const DYNAMIC_WORKFLOW_TOOL_NAMES = [
  "CreateWorkflow",
  "AmendWorkflow",
  "SaveWorkflow",
  "ListSavedWorkflows",
  "EvalWorkflowSnippet",
  "ListWorkflowRuns",
  "GetWorkflowRun",
  "ResumeWorkflowRun",
  "ResolveWorkflowQuestion",
  "FillWorkflowHole",
];
/** Two sub-agent tools named in the document; the line CreateWorkflow in the description comes back with activation. */
const DELEGATION_TOOL_NAMES = ["Agent", "Task"];
const CREATE_WORKFLOW_TOKEN = "CreateWorkflow";

/** The last user message containing the actual tool surface of the first main model request of `askMarker`. */
async function readWorkflowToolSurface(askMarker: string) {
  const query = { lastUserMessageIncludes: [askMarker] };
  await waitForUpstreamRequest(query, `${askMarker}: Model request was not captured`);
  const names = await getUpstreamRequestToolNames(query);
  const descriptions = new Map<string, string>();
  for (const name of DELEGATION_TOOL_NAMES) {
    const contract = await getUpstreamRequestToolContract(query, name);
    if (contract) descriptions.set(name, JSON.stringify(contract));
  }
  return { names, descriptions };
}

/** Inactive: The request comes with a tool surface (with Agent), but without any workflow tools, and there is no CreateWorkflow line in the Agent/Task description. */
export async function expectDeferredWorkflowToolSurface(askMarker: string): Promise<void> {
  const { names, descriptions } = await readWorkflowToolSurface(askMarker);
  expect(names).toContain("Agent");
  expect(names.filter((name) => DYNAMIC_WORKFLOW_TOOL_NAMES.includes(name))).toEqual([]);
  for (const [name, description] of descriptions) {
    expect(`${askMarker}/${name}:${description.includes(CREATE_WORKFLOW_TOKEN)}`).toBe(
      `${askMarker}/${name}:false`,
    );
  }
}

/** Activated: All ten workflow tools are present, and the Agent/Task description has a CreateWorkflow line. */
export async function expectActivatedWorkflowToolSurface(askMarker: string): Promise<void> {
  const { names, descriptions } = await readWorkflowToolSurface(askMarker);
  expect(DYNAMIC_WORKFLOW_TOOL_NAMES.filter((name) => !names.includes(name))).toEqual([]);
  expect(descriptions.has("Agent")).toBe(true);
  for (const [name, description] of descriptions) {
    expect(`${askMarker}/${name}:${description.includes(CREATE_WORKFLOW_TOKEN)}`).toBe(
      `${askMarker}/${name}:true`,
    );
  }
}
