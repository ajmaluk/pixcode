import {
  countUpstreamRequests,
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestToolNames,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import { reloadElectronSessionSafely } from "#e2e/helpers/e2e-electron-reload";
import {
  AUTOMATIONS_CONTENT_SELECTOR,
  DYNAMIC_WORKFLOW_TOOL_NAMES,
  PLUS_WORKFLOW_OPTION_ID,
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
  setComposerDraft,
} from "#e2e/helpers/dynamic-workflow-gray";
import { clearAppData, pinE2ELocale, waitForTestIdByDom } from "#e2e/helpers/desktop-app";
import {
  approveV4Permission,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4CompactMarker,
  waitForV4Pane,
  waitForV4SlashOption,
} from "#e2e/helpers/v4-conversation";

// Grayscale file onDemand (docs/dynamic-workflow/launch.md "What each mode means" "On demand: activation"):
// The entry is the same as alwaysOn, only deferring the tool surface seen by the model until the first session of `/workflow`. Read the actual model request issued here,
// Go through the entire link: server mode → Host → CLI session → registration door → tools in the request.
//
// case-local Playback only determines the model answer; registration, activation, compression, cold recovery and workflow running all use the product link.
// Toolface assertions (ten workflow tool and Agent/Task description lines) are shared with DWG-24, see helpers/dynamic-workflow-gray.ts.
const DIGEST = '[data-workflow-run-digest="true"]';

let neverActivatedSession = "";
let commandActivatedSession = "";
let firstTurnActivatedSession = "";

function askMarker(tag: string): string {
  return `E2E_DWO_${tag}_ASK`;
}

/** Send a round of plain text: wait for the playback answer to fall on the timeline and the round ends, and return the session id. */
async function runTextTurn(prompt: string, tag: string): Promise<string> {
  await sendV4Prompt(prompt);
  await waitForV4AssistantMessageContaining(`E2E_DWO_${tag}_OK`, 60_000);
  await waitForV4Pane((pane) => !pane.canStop, `${tag}: the turn did not finish`, 60_000);
  const { sessionId } = await getV4PaneSnapshot();
  if (!sessionId || sessionId === "draft") throw new Error(`${tag}: no real sessionId`);
  return sessionId;
}

async function expectDeferredSurface(tag: string) {
  await expectDeferredWorkflowToolSurface(askMarker(tag));
}

async function expectActivatedSurface(tag: string) {
  await expectActivatedWorkflowToolSurface(askMarker(tag));
}

/** Restart the session after a complete restart: Electron, Host and CLI are all new processes, and the tool surface can only be restored from persistent records. */
async function reopenSession(sessionId: string) {
  if ((await getV4PaneSnapshot()).sessionId !== sessionId) {
    await selectV4TaskById(sessionId, 60_000);
  }
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === sessionId,
    `did not reopen session ${sessionId}`,
    60_000,
  );
}

describe("Dynamic workflow grayscale · onDemand", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DWO-01 The new session entrances are all there, but there is no workflow tool in the model request, and the prose request workflow is not activated.", async function () {
    this.timeout(240_000);

    const status = await readDynamicWorkflowGrayMockStatus();
    expect(status.scenario).toBe("onDemand");
    expect(status.mode).toBe("onDemand");
    await browser.waitUntil(
      async () => (await readDynamicWorkflowGrayMockStatus()).configRequests > 0,
      {
        timeout: 60_000,
        timeoutMsg: "Host did not request /client/configs from the case-local config gateway",
      },
    );

    // The three entries are the same as alwaysOn (DWG-08).
    await openSlashPanelWithCatalogReady();
    await waitForV4SlashOption(SLASH_WORKFLOW_OPTION_ID, 60_000);
    await closeSlashPanel();
    await setComposerDraft("");
    await openPlusMenu();
    await $(`[data-trigger="+"] [data-option-id="${PLUS_WORKFLOW_OPTION_ID}"]`).waitForDisplayed();
    await closePlusMenu();
    await openAutomationsPage();
    expect(await $(AUTOMATIONS_CONTENT_SELECTOR).isDisplayed()).toBe(true);
    await waitForTestIdByDom(automationsPageTabTestId("workflow"), {
      timeout: 30_000,
      timeoutMsg: "the automation page title has no Workflow tab",
    });
    await prepareV4ConversationE2E();

    // The prose roll call workflow is not a trigger: there is no CreateWorkflow in the model's hand before activation.
    neverActivatedSession = await runTextTurn(
      `${askMarker("N1")} handle this with a workflow.`,
      "N1",
    );
    await expectDeferredSurface("N1");
    // Skills are still discoverable: the command's `skills:` preamble needs to be loaded at the moment the command is run.
    expect(
      await countUpstreamRequests({
        lastUserMessageIncludes: [askMarker("N1")],
        includes: ["dynamic-workflows"],
      }),
    ).toBeGreaterThan(0);
  });

  it("DWO-02 /workflow activation: Tools and description lines are included in the current round of requests, and subsequent rounds and compression will not be recovered.", async function () {
    this.timeout(240_000);
    await prepareV4ConversationE2E();

    commandActivatedSession = await runTextTurn(`${askMarker("A1")} ordinary first turn.`, "A1");
    await expectDeferredSurface("A1");

    // Activation precedes executeTurn: the first model request in this round of the command already carries the tool.
    expect(await runTextTurn(`/workflow ${askMarker("A2")} handle this`, "A2")).toBe(
      commandActivatedSession,
    );
    await expectActivatedSurface("A2");

    await runTextTurn(`${askMarker("A3")} another ordinary turn afterward.`, "A3");
    await expectActivatedSurface("A3");

    // Compression closes the skill gate, not activation.
    await sendV4Prompt("/compact");
    await waitForUpstreamRequest(
      { includes: ["CRITICAL: Respond with TEXT ONLY"] },
      "/compact did not start a summary request",
      60_000,
    );
    await waitForV4CompactMarker({ origin: "manual", status: "success" });
    await waitForV4Pane((pane) => !pane.canStop, "the compaction turn did not finish", 60_000);
    await runTextTurn(`${askMarker("A4")} a turn after compaction.`, "A4");
    await expectActivatedSurface("A4");
  });

  it("DWO-03 /workflow as the first round of the session: tools are available in the current round, the real workflow is completed, and the notification wheel still has tools", async function () {
    this.timeout(300_000);
    await prepareV4ConversationE2E();

    await sendV4Prompt(`/workflow ${askMarker("W1")} run a recording workflow`);
    await approveV4Permission();
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwo_w_create"))?.isError === false,
      { timeout: 60_000, timeoutMsg: "CreateWorkflow did not execute successfully" },
    );
    await expectActivatedSurface("W1");

    await browser.waitUntil(
      async () =>
        browser.execute(
          (selector) =>
            document.querySelector<HTMLElement>(selector)?.dataset.workflowRunStatus ===
            "completed",
          DIGEST,
        ),
      { timeout: 120_000, timeoutMsg: "the run card did not reach completed" },
    );
    await waitForV4AssistantMessageContaining("E2E_DWO_W_DONE", 120_000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the terminal notification turn did not finish",
      60_000,
    );
    const notified = await getUpstreamRequestToolNames({
      includes: ["toolu_dwo_w_create"],
      lastUserMessageIncludes: ["<task-notification>"],
    });
    expect(DYNAMIC_WORKFLOW_TOOL_NAMES.filter((name) => !notified.includes(name))).toEqual([]);

    const { sessionId } = await getV4PaneSnapshot();
    if (!sessionId || sessionId === "draft")
      throw new Error("the first /workflow turn has no real sessionId");
    firstTurnActivatedSession = sessionId;
  });

  it("DWO-04 After a complete restart: The activated session has the tool on the first request, and the session that has never been activated still does not.", async function () {
    this.timeout(300_000);
    if (!neverActivatedSession || !commandActivatedSession || !firstTurnActivatedSession) {
      throw new Error("the preceding cases did not leave three sessions");
    }

    await reloadElectronSessionSafely(browser);
    await pinE2ELocale("zh-CN");

    await reopenSession(commandActivatedSession);
    await runTextTurn(`${askMarker("A5")} a turn after restart.`, "A5");
    await expectActivatedSurface("A5");

    await reopenSession(firstTurnActivatedSession);
    await runTextTurn(`${askMarker("W2")} a turn after restart.`, "W2");
    await expectActivatedSurface("W2");

    await reopenSession(neverActivatedSession);
    await runTextTurn(`${askMarker("N2")} a turn after restart.`, "N2");
    await expectDeferredSurface("N2");
  });
});
