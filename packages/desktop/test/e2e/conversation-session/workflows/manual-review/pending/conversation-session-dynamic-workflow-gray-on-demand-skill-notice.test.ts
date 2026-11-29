import {
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestToolNames,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import { readDynamicWorkflowGrayMockStatus } from "#e2e/helpers/dynamic-workflow-gray";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

// "Workflow tool is not activated" prompt under grayscale onDemand (docs/dynamic-workflow/launch.md "On demand: activation"
// "What the model is told"). When the user requests a workflow using text only, the model sees the `dynamic-workflows` skill and loads it.
// The ten workflow tools have not been registered yet; the Skill tool result will have a prompt at this moment, asking the model to ask the user to send `/workflow`.
//
// case-local Playback only determines the model answer (call Skill, closing text); grayscale distribution, skill loading, presence and absence of prompts and `/workflow` activation
// They all follow the product link, and the assertion reads the tool results and tool surfaces that are actually sent to the model. The file name contains the on-demand fragment to obtain the `onDemand` file.

/** Ten tools affected by grayscale management (same list as DWO-01~04). */
const WORKFLOW_TOOL_NAMES = [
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
const SKILL_CONTENT_OPEN_TAG = "<skill_content";
const WORKFLOW_COMMAND_TEXT = "/workflow";
const DEFERRED_SKILL_CALL_ID = "toolu_dwo_s1_skill";
const ACTIVATED_SKILL_CALL_ID = "toolu_dwo_s2_skill";
const DEFERRED_ASK_MARKER = "E2E_DWO_S1_ASK";
const ACTIVATED_ASK_MARKER = "E2E_DWO_S2_ASK";

/** Wait for the result of this Skill call to be sent to the model with subsequent requests, and return the part before `<skill_content>` in the result. */
async function readSkillResultPreamble(toolCallId: string): Promise<string> {
  await browser.waitUntil(
    async () => (await getLatestUpstreamToolResultByToolCallId(toolCallId)) !== null,
    {
      timeout: 60_000,
      timeoutMsg: `the model request does not contain the tool result of ${toolCallId}`,
    },
  );
  const result = await getLatestUpstreamToolResultByToolCallId(toolCallId);
  if (!result) throw new Error(`could not read the tool result of ${toolCallId}`);
  expect(result.isError).toBe(false);
  const wrapperIndex = result.content.indexOf(SKILL_CONTENT_OPEN_TAG);
  // The skill text is indeed loaded: the prompt is added before the text, not replaced.
  expect(wrapperIndex).toBeGreaterThanOrEqual(0);
  return result.content.slice(0, wrapperIndex);
}

async function readWorkflowToolNames(askMarker: string): Promise<string[]> {
  const query = { lastUserMessageIncludes: [askMarker] };
  await waitForUpstreamRequest(query, `${askMarker}: no model request captured`);
  const names = await getUpstreamRequestToolNames(query);
  // Positive comparison: The request does have a tool face.
  expect(names).toContain("Skill");
  return names.filter((name) => WORKFLOW_TOOL_NAMES.includes(name));
}

describe("Dynamic workflow grayscale · onDemand · Inactivation prompt when skills are loaded", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DWO-05 Text requires workflow: Skill result has /workflow prompt and is not activated; /workflow is loaded afterward without prompt.", async function () {
    this.timeout(240_000);

    const status = await readDynamicWorkflowGrayMockStatus();
    expect(status.scenario).toBe("onDemand");
    await browser.waitUntil(
      async () => (await readDynamicWorkflowGrayMockStatus()).configRequests > 0,
      {
        timeout: 60_000,
        timeoutMsg: "Host did not request /client/configs from the case-local config gateway",
      },
    );

    // Inactive: The user only uses text to name the workflow and model loading skills.
    await sendV4Prompt(`${DEFERRED_ASK_MARKER} please handle this with a workflow.`);
    await waitForV4AssistantMessageContaining("E2E_DWO_S1_OK", 60_000);
    await waitForV4Pane((pane) => !pane.canStop, "the unactivated turn did not finish", 60_000);
    expect(await readSkillResultPreamble(DEFERRED_SKILL_CALL_ID)).toContain(WORKFLOW_COMMAND_TEXT);
    // Neither text requests nor loading skills are activation triggers.
    expect(await readWorkflowToolNames(DEFERRED_ASK_MARKER)).toEqual([]);
    const { sessionId } = await getV4PaneSnapshot();
    if (!sessionId || sessionId === "draft")
      throw new Error("the unactivated turn has no real sessionId");

    // In the same session, follow the prompts to send /workflow: The tool interface is activated, and there will be no prompts when loading the same skill again.
    await sendV4Prompt(`/workflow ${ACTIVATED_ASK_MARKER} handle this`);
    await waitForV4AssistantMessageContaining("E2E_DWO_S2_OK", 60_000);
    await waitForV4Pane((pane) => !pane.canStop, "the /workflow turn did not finish", 60_000);
    expect((await getV4PaneSnapshot()).sessionId).toBe(sessionId);
    const activatedNames = await readWorkflowToolNames(ACTIVATED_ASK_MARKER);
    expect(WORKFLOW_TOOL_NAMES.filter((name) => !activatedNames.includes(name))).toEqual([]);
    expect(await readSkillResultPreamble(ACTIVATED_SKILL_CALL_ID)).toBe("");
  });
});
