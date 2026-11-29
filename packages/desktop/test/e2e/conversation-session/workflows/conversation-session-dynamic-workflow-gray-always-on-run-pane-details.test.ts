import {
  TID_CHAT_MODEL_SELECT_GROUP,
  TID_CHAT_MODEL_SELECT_ITEM,
  testId,
} from "@pixcode/shared/test-ids";
import type { ChainablePromiseElement } from "webdriverio";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import {
  approveV4Permission,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import {
  UPSTREAM_PROVIDER_ID,
  UPSTREAM_SECONDARY_MODEL,
  ensureUpstreamModelForE2E,
  getUpstreamProviderModelValues,
  selectUpstreamModel,
  selectUpstreamThoughtLevel,
} from "#e2e/helpers/upstream-provider";
import {
  countUpstreamRequests,
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestEvidence,
} from "#e2e/helpers/conversation-session-network";

// The details of the run side panel and the "configuration" pop-up layer (docs/dynamic-workflow/presentation.md "The run pane" "The run state
// the pane draws" "The settings popover", docs/dynamic-workflow/launch.md "Changing a run's settings
// from the GUI" "Models the script names", docs/dynamic-workflow/authoring.md "Choosing a model per
// subagent"):
// The completed run side panel writes the results, usage and model of each sub-agent; the errored run writes the error text; use the elastic layer on the running run
// First adjust the concurrency in place, and then change the subagent model - the latter is a revision of the retained script, the side board follows the new run, and the new and old ends write out the
// "Adjusted from" and "Replaced".
//
// The file name contains `gray-always-on`: configure the mock gateway to issue alwaysOn according to the file name, and the workflow tool will be in the tool set.
// case-local Playback only determines model calls (main agent vs. subagent); true Skill, compilation, confirmation window, model analysis,run engine,
// Subagent sessions, GUI configuration commands, settings wheels, and notifications still use the product link. The long-distance running sub-agent's answer is suspended with controlled flow, allowing run to configure
// Keep running during this period; when the old run is replaced, the request will be terminated, without delaying the timing.
const RUN_DIGEST = '[data-workflow-run-digest="true"]';
const digestOf = (runId: string) => $(`${RUN_DIGEST}[data-workflow-run-id="${runId}"]`);
const POPOVER = '[data-testid="workflow-run-settings-popover"]';
const SECONDARY_MODEL = UPSTREAM_SECONDARY_MODEL;
const SESSION_MODEL_WORD = "会话模型";
const LIVE_RUN_NAME = "E2E long run";

// The text of the last user message in the request (set up the wheel and notification and deliver it in the same message).
function lastUserMessageText(requestJson: unknown): string {
  const messages = (requestJson as { messages?: { role: string; content: unknown }[] } | undefined)
    ?.messages;
  const last = messages?.findLast((message) => message.role === "user");
  if (typeof last?.content === "string") return last.content;
  return ((last?.content as { text?: string }[] | undefined) ?? [])
    .map((part) => part.text ?? "")
    .join("\n");
}

function launchedRunId(content: string | undefined): string {
  const launched = /started in the background with ID: (\S+?)\./u.exec(content ?? "");
  expect(launched).not.toBeNull();
  return launched![1]!;
}

async function waitForToolSuccess(toolCallId: string): Promise<string> {
  await browser.waitUntil(
    async () => (await getLatestUpstreamToolResultByToolCallId(toolCallId))?.isError === false,
    { timeout: 60000, timeoutMsg: `${toolCallId} did not execute successfully` },
  );
  return launchedRunId((await getLatestUpstreamToolResultByToolCallId(toolCallId))?.content);
}

async function waitForTurnEnd(marker: string) {
  await waitForV4AssistantMessageContaining(marker, 120000);
  await waitForV4Pane((pane) => !pane.canStop, `${marker} turn did not finish`, 60000);
}

// The side panel root element has a run id and status; the Stop button is always drawn, and is used to distinguish the side panel from the cards in the chat. The side panels may be hung at the same time
// Several run tags, only the one currently visible is recognized.
async function visiblePaneRunId(): Promise<string | null> {
  return browser.execute(() => {
    for (const cancel of document.querySelectorAll<HTMLElement>(
      '[data-testid="workflow-run-cancel"]',
    )) {
      if (cancel.getClientRects().length === 0) continue;
      const pane = cancel.closest<HTMLElement>("[data-workflow-run-id]");
      if (pane) return pane.dataset.workflowRunId ?? null;
    }
    return null;
  });
}

const paneOf = (runId: string) =>
  $(`div[data-workflow-run-id="${runId}"]:has([data-testid="workflow-run-cancel"])`);

async function openPaneFromDigest(runId: string) {
  const digest = digestOf(runId);
  await digest.waitForExist({ timeout: 60000 });
  await digest.scrollIntoView({ block: "center" });
  await digest.$('[data-testid="workflow-card-open-details"]').click();
  await browser.waitUntil(async () => (await visiblePaneRunId()) === runId, {
    timeout: 30000,
    timeoutMsg: `the side panel of run ${runId} did not open`,
  });
  return paneOf(runId);
}

// During the fold-expand animation, getText may read an empty string: always read textContent.
async function textOf(element: ChainablePromiseElement): Promise<string> {
  return String(await element.getProperty("textContent"));
}

async function openPhase(section: WebdriverIO.Element) {
  if ((await section.getAttribute("data-phase-open")) !== "true") {
    await section.$('[data-testid="workflow-run-phase-toggle"]').click();
  }
  await section.$('[data-testid="workflow-run-phase-body"]').waitForDisplayed({ timeout: 10000 });
}

// The settings wheel leaves a line "Adjusted settings · ..." (WorkflowSettingsChangeRow, no run id attribute) in the transcription: search by text.
// Rows that have ended a round are collected in the "processed" fold (collapsed by default): if not found, expand all collapsed folds until it appears.
async function waitForSettingsChangeRow(...needles: string[]) {
  await browser.waitUntil(
    async () =>
      browser.execute((wanted: string[]) => {
        const found = Array.from(
          document.querySelectorAll<HTMLElement>('[data-testid="workflow-settings-change-row"]'),
        ).some((row) => wanted.every((needle) => (row.textContent ?? "").includes(needle)));
        if (found) return true;
        for (const trigger of document.querySelectorAll<HTMLElement>(
          '[data-testid^="chat-assistant-history-trigger-"][data-history-open="false"]',
        )) {
          trigger.click();
        }
        return false;
      }, needles),
    { timeout: 30000, timeoutMsg: `the transcript has no settings row: ${needles.join(" · ")}` },
  );
}

async function consequenceText(): Promise<string> {
  return (await textOf($('[data-testid="workflow-run-settings-consequence"]'))).trim();
}

// The model menu of the elastic layer is the same as the composer ModelConfigSelect: grouped by provider in wide screen (secondary menu),
// It is also possible to tile model items directly. Both forms are accepted, and if the item cannot be found, the item that appears in the menu will be brought into the error message.
async function pickSettingsModel(modelId: string) {
  const itemIds = getUpstreamProviderModelValues(modelId).map((value) =>
    testId(TID_CHAT_MODEL_SELECT_ITEM, value),
  );
  const groupId = testId(TID_CHAT_MODEL_SELECT_GROUP, `registry-provider:${UPSTREAM_PROVIDER_ID}`);
  await $('[data-testid="workflow-run-settings-model-trigger"]').click();
  try {
    await browser.waitUntil(
      async () =>
        browser.execute(
          (items: string[], group: string) => {
            const find = (id: string) =>
              document.querySelector<HTMLElement>(`[data-testid="${CSS.escape(id)}"]`);
            if (items.some((id) => find(id) !== null)) return true;
            const groupElement = find(group);
            if (groupElement) {
              groupElement.focus();
              for (const name of ["pointerenter", "mouseenter", "mousemove"]) {
                groupElement.dispatchEvent(
                  new MouseEvent(name, { bubbles: true, cancelable: true, view: window }),
                );
              }
              groupElement.click();
            }
            return false;
          },
          itemIds,
          groupId,
        ),
      { timeout: 30000 },
    );
  } catch (error) {
    const seen = await browser.execute(() =>
      Array.from(document.querySelectorAll<HTMLElement>("[data-testid]"))
        .map((element) => element.dataset.testid ?? "")
        .filter((id) => id.startsWith("chat-model-select-")),
    );
    throw new Error(
      `the model menu in the config popover has no ${modelId}; menu items: ${JSON.stringify(seen)}`,
      {
        cause: error,
      },
    );
  }
  await browser.execute((items: string[]) => {
    for (const id of items) {
      const element = document.querySelector<HTMLElement>(`[data-testid="${CSS.escape(id)}"]`);
      if (element) {
        element.click();
        return;
      }
    }
  }, itemIds);
}

describe("Dynamic workflow · run side panel details and configuration elastic layer", () => {
  let okRunId = "";
  let failRunId = "";
  let liveRunId = "";
  let amendedRunId = "";

  before(async () => {
    await prepareV4ConversationE2E();
    // The elastic layer needs to be changed to the second model: add the second model during recording to the E2E provider, and then select the composer back to the session model.
    await ensureUpstreamModelForE2E(SECONDARY_MODEL);
    await selectUpstreamModel();
    await selectUpstreamThoughtLevel();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DWR-04 Completed run: The side panel writes the result panel, usage row and subagent model of the run, and the subagent row of the named model brings its own model; the completed run cannot be configured", async function () {
    this.timeout(300000);
    await sendV4Prompt(
      "E2E_DWD_OK_START use a workflow to check the material and write it up; the subagent uses deepseek-v4-pro.",
    );
    await approveV4Permission();
    okRunId = await waitForToolSuccess("toolu_dwd_create_ok");
    // The tool replies with the parsed specification string: run's subagent_model and the model named by the script (launch.md "Models the script names").
    const created = await getLatestUpstreamToolResultByToolCallId("toolu_dwd_create_ok");
    expect(created?.content).toContain(SECONDARY_MODEL);
    expect(created?.content).toContain("Models named in the script");

    await browser.waitUntil(
      async () =>
        (await digestOf(okRunId).isExisting()) &&
        (await digestOf(okRunId).getAttribute("data-workflow-run-status")) === "completed",
      { timeout: 120000, timeoutMsg: "the check-and-write run did not reach completed" },
    );
    await waitForTurnEnd("E2E_DWD_OK_DONE");

    // Each subagent literally runs on its model: the checker who named the model runs its own model, and the writer who follows the run's subagent_model.
    const [checkRequest] = await getUpstreamRequestEvidence({
      lastUserMessageIncludes: ["E2E_DWD_TASK_CHECK"],
    });
    const [writeRequest] = await getUpstreamRequestEvidence({
      lastUserMessageIncludes: ["E2E_DWD_TASK_WRITE"],
    });
    expect((checkRequest?.requestJson as { model?: string } | undefined)?.model).toBe(
      "deepseek-v4-flash",
    );
    expect((writeRequest?.requestJson as { model?: string } | undefined)?.model).toBe(
      SECONDARY_MODEL,
    );

    const pane = await openPaneFromDigest(okRunId);
    expect(await pane.getAttribute("data-workflow-run-status")).toBe("completed");

    // Results panel: completed Write "results" and "results have been sent to the session as background results" prompts.
    const result = pane.$('[data-testid="workflow-run-result"]');
    await result.waitForExist({ timeout: 30000 });
    expect(await textOf(result)).toContain("结果");
    expect(await textOf(result)).toContain("本实例已完成");
    await expect(pane.$('[data-testid="workflow-run-error"]')).not.toBeExisting();

    // Summary line: The model is the first word "subagent {model}", followed by the number of subagents, the number of steps, and tokens.
    const usage = pane.$('[data-testid="workflow-run-usage"]');
    await browser.waitUntil(async () => /2\/2/u.test(await textOf(usage)), {
      timeout: 30000,
      timeoutMsg: "the side panel summary row did not write 2/2 steps",
    });
    const usageText = await textOf(usage);
    expect(usageText).toMatch(new RegExp(`^\\s*子代理 [^·]*${SECONDARY_MODEL}`, "u"));
    expect(usageText).toContain("tokens");
    // Model segment: only the name is on the screen, and the specification string is in the tooltip; the completed run cannot be configured, so it is just a word, not a button.
    // There is also no Configure in the status header.
    const modelSegment = pane.$('[data-testid="workflow-run-subagent-model"]');
    expect(await modelSegment.getTagName()).toBe("span");
    expect(await modelSegment.getAttribute("title")).toContain(`/${SECONDARY_MODEL}`);
    await expect(pane.$('[data-testid="workflow-run-configure"]')).not.toBeExisting();

    // Ridgeline: The character names the model's checker, followed by its model name at the end of the line; the writer runs on the run model, and does not say it again in the line.
    const sections = await pane.$$('[data-testid="workflow-run-phase"]');
    expect(sections).toHaveLength(2);
    for (const section of sections) await openPhase(section);
    const modelsByAgent: Record<string, string | null> = {};
    for (const pill of await pane.$$('[data-testid="workflow-agent-pill"]')) {
      const text = String(await pill.getProperty("textContent"));
      const name = ["Verifier", "Writer"].find((candidate) => text.includes(candidate));
      if (name === undefined) continue;
      const model = pill.$('[data-testid="workflow-run-agent-model"]');
      modelsByAgent[name] = (await model.isExisting())
        ? String(await model.getProperty("textContent"))
        : null;
    }
    expect(modelsByAgent["Verifier"]).toContain("deepseek-v4-flash");
    expect(modelsByAgent["Writer"]).toBeNull();
  });

  it('DWR-05 Error run: The side panel writes "Instance Error" and the error text thrown by the script; the error run can be configured, and the consequence sentence of the pop-up layer is "Retry"', async function () {
    this.timeout(300000);
    await sendV4Prompt("E2E_DWD_FAIL_START 用工作流取证。");
    await approveV4Permission();
    failRunId = await waitForToolSuccess("toolu_dwd_create_fail");
    await browser.waitUntil(
      async () =>
        (await digestOf(failRunId).isExisting()) &&
        (await digestOf(failRunId).getAttribute("data-workflow-run-status")) === "errored",
      { timeout: 120000, timeoutMsg: "the evidence-gathering run did not reach errored" },
    );
    await waitForTurnEnd("E2E_DWD_FAIL_DONE");

    const pane = await openPaneFromDigest(failRunId);
    expect(await pane.getAttribute("data-workflow-run-status")).toBe("errored");
    // Error panel: The title is "Instance Error", the text is the sentence thrown by the script; there is no "Results" panel.
    const errorPanel = pane.$('[data-testid="workflow-run-error"]');
    await errorPanel.waitForExist({ timeout: 30000 });
    expect(await textOf(errorPanel)).toContain("实例出错");
    expect(await textOf(pane.$('[data-testid="workflow-run-error-message"]'))).toContain(
      "E2E_DWD_FAIL_REASON Insufficient evidence; cannot continue",
    );
    await expect(pane.$('[data-testid="workflow-run-result"]')).not.toBeExisting();

    // The error run can be configured (launch.md "Which runs can be configured"): When the pop-up layer is opened, both items stop at run
    // In terms of settings, if there is no change, there will be no consequence sentence; if you turn the stepper, the consequence sentence will be the sentence "Retry" in the error state. Not applied, Esc to close.
    await pane.$('[data-testid="workflow-run-configure"]').click();
    await $(POPOVER).waitForDisplayed({ timeout: 10000 });
    expect(await consequenceText()).toBe("");
    expect(await $('[data-testid="workflow-run-settings-apply"]').isEnabled()).toBe(false);
    await $('[data-testid="workflow-run-settings-bound-decrease"]').click();
    expect(await consequenceText()).toBe("将以新设置另起一次运行重试，已完成的步骤会保留。");
    await browser.keys("Escape");
    await $(POPOVER).waitForExist({ reverse: true, timeout: 10000 });
    expect(await pane.getAttribute("data-workflow-run-status")).toBe("errored");
  });

  it('DWR-06 is running: the elastic layer only adjusts the concurrency and takes effect locally; the replacement agent model is revised, the side panel follows the new run, and "Adjusted from" and "Replaced" are written on both the old and new ends.', async function () {
    this.timeout(300000);
    await sendV4Prompt("E2E_DWD_LIVE_START 用工作流准备材料后长跑。");
    await approveV4Permission();
    liveRunId = await waitForToolSuccess("toolu_dwd_create_live");
    // After the preparer finished, the long-distance runner's answer was suspended: run to keep running.
    await browser.waitUntil(
      async () =>
        (await digestOf(liveRunId)
          .$('[data-testid="workflow-agent-pill"][data-agent-status="done"]')
          .isExisting()) &&
        (await digestOf(liveRunId)
          .$('[data-testid="workflow-agent-pill"][data-agent-status="running"]')
          .isExisting()),
      {
        timeout: 60000,
        timeoutMsg:
          "the preparer did not finish, or the long-run agent did not enter the running state",
      },
    );
    await waitForTurnEnd("E2E_DWD_LIVE_STARTED");

    const pane = await openPaneFromDigest(liveRunId);
    expect(await pane.getAttribute("data-workflow-run-status")).toBe("running");
    // run does not select the model itself: the summary line does not write the model segment.
    await expect(pane.$('[data-testid="workflow-run-subagent-model"]')).not.toBeExisting();

    // 1) The popup starts with the current settings for run: the model is a session model (with the "session model" logo), and the stepper stops at the default concurrency D.
    await pane.$('[data-testid="workflow-run-configure"]').click();
    const popover = $(POPOVER);
    await popover.waitForDisplayed({ timeout: 10000 });
    expect(await textOf(popover)).toContain("配置工作流");
    expect(await textOf($('[data-testid="workflow-run-settings-model-badge"]'))).toBe(
      SESSION_MODEL_WORD,
    );
    const boundInput = $('[data-testid="workflow-run-settings-bound-value"]');
    const defaultBound = Number(await boundInput.getValue());
    expect(defaultBound).toBeGreaterThan(0);
    expect(await textOf($('[data-testid="workflow-run-settings-bound"]'))).toContain("= 默认");
    expect(await consequenceText()).toBe("");
    expect(await $('[data-testid="workflow-run-settings-apply"]').isEnabled()).toBe(false);

    // 2) Only raise the upper limit by one level: when the run is running, it takes effect locally and does not start a new run.
    await $('[data-testid="workflow-run-settings-bound-increase"]').click();
    await expect(boundInput).toHaveValue(String(defaultBound + 1));
    expect(await textOf($('[data-testid="workflow-run-settings-bound"]'))).toContain(
      `默认 ${defaultBound}`,
    );
    expect(await consequenceText()).toBe("立即应用到当前运行，不会新起一次运行。");
    await $('[data-testid="workflow-run-settings-apply"]').click();
    await popover.waitForExist({ reverse: true, timeout: 30000 });
    // Adjust concurrency in place: the side panel is still the same run, the chip reads a new bound; the line setting wheel names the same run.
    const chip = pane.$('[data-testid="workflow-run-concurrency"]');
    await browser.waitUntil(
      async () =>
        (await chip.isExisting()) &&
        new RegExp(`^最大并发数 ${defaultBound + 1}\\b`, "u").test((await textOf(chip)).trim()),
      { timeout: 30000, timeoutMsg: `侧板没有出现「最大并发数 ${defaultBound + 1}」芯片` },
    );
    expect(await visiblePaneRunId()).toBe(liveRunId);
    // The local settings wheel has only one line and no card (presentation.md "The run card").
    await waitForSettingsChangeRow("已调整设置", `最多 ${defaultBound + 1} 个同时运行`);
    expect(await pane.getAttribute("data-workflow-run-status")).toBe("running");

    // 3) Reopen: The stepper starts from the run's own world; changing the sub-agent model = stops the current run and starts again with new settings.
    await paneOf(liveRunId).$('[data-testid="workflow-run-configure"]').click();
    await popover.waitForDisplayed({ timeout: 10000 });
    await expect(boundInput).toHaveValue(String(defaultBound + 1));
    await pickSettingsModel(SECONDARY_MODEL);
    await browser.waitUntil(
      async () =>
        (await consequenceText()) === "将停止当前运行，以新设置另起一次运行，已完成的步骤会保留。",
      {
        timeout: 10000,
        timeoutMsg:
          "the consequence sentence after the model change is not the stop-current-run copy",
      },
    );
    expect(await $('[data-testid="workflow-run-settings-model-badge"]').isExisting()).toBe(false);
    await $('[data-testid="workflow-run-settings-apply"]').click();
    await popover.waitForExist({ reverse: true, timeout: 30000 });

    // 4) The side panel follows the workflow: the same label is replaced with a new run (presentation.md "The settings popover").
    await browser.waitUntil(
      async () => {
        const visible = await visiblePaneRunId();
        return visible !== null && visible !== liveRunId;
      },
      {
        timeout: 30000,
        timeoutMsg: "the side panel did not switch to the new run after accepting the revision",
      },
    );
    amendedRunId = (await visiblePaneRunId())!;
    const amendedPane = paneOf(amendedRunId);
    // Revised settings wheel: One line says that the model has been changed, and the new run card is hung below; the old card becomes "Workflow has been replaced".
    await waitForSettingsChangeRow("已调整设置", SECONDARY_MODEL);
    await digestOf(amendedRunId).waitForExist({ timeout: 30000 });
    await browser.waitUntil(
      async () => (await digestOf(liveRunId).getAttribute("aria-label")) === "工作流已被替代",
      { timeout: 30000, timeoutMsg: "the old run card did not become superseded" },
    );
    expect(await textOf(amendedPane.$('[data-testid="workflow-run-amends"]'))).toContain(
      `调整自 run${liveRunId}`,
    );
    const provenance = amendedPane.$('[data-testid="workflow-run-provenance"]');
    await provenance.waitForExist({ timeout: 30000 });
    expect(await textOf(provenance)).toContain("由你调整设置");
    expect(await textOf(provenance)).toContain("子代理模型");
    await browser.waitUntil(
      async () =>
        new RegExp(`子代理 [^·]*${SECONDARY_MODEL}`, "u").test(
          await textOf(amendedPane.$('[data-testid="workflow-run-usage"]')),
        ),
      {
        timeout: 30000,
        timeoutMsg: "the summary row of the new run did not write the new subagent model",
      },
    );

    // The new run reruns the long-distance runner (a real request on the new model) and completes it; the preparer step is imported as a cache and no more requests are sent.
    await browser.waitUntil(
      async () => (await amendedPane.getAttribute("data-workflow-run-status")) === "completed",
      { timeout: 120000, timeoutMsg: "the amended new run did not reach completed" },
    );
    const longRequest = (
      await getUpstreamRequestEvidence({ lastUserMessageIncludes: ["E2E_DWD_TASK_LONG"] })
    ).find((record) => record.fixtureId === "dwd-agent-long");
    expect((longRequest?.requestJson as { model?: string } | undefined)?.model).toBe(
      SECONDARY_MODEL,
    );
    expect(await countUpstreamRequests({ lastUserMessageIncludes: ["E2E_DWD_TASK_PREP"] })).toBe(1);

    // 5) The side panel of the old run: Stops at "Replaced", the lineage line points to the successor and can be clicked; the replaced run cannot be configured anymore.
    await openPaneFromDigest(liveRunId);
    const oldPane = paneOf(liveRunId);
    expect(await oldPane.getAttribute("data-workflow-run-status")).toBe("stopped");
    const supersededBy = oldPane.$('[data-testid="workflow-run-superseded-by"]');
    await supersededBy.waitForExist({ timeout: 30000 });
    expect(await textOf(supersededBy)).toContain(`已被替代，后继 run${amendedRunId}`);
    await expect(oldPane.$('[data-testid="workflow-run-configure"]')).not.toBeExisting();
    await expect(oldPane.$('[data-testid="workflow-run-amends"]')).not.toBeExisting();
    await supersededBy.click();
    await browser.waitUntil(async () => (await visiblePaneRunId()) === amendedRunId, {
      timeout: 30000,
      timeoutMsg: "clicking superseded did not open the successor run side panel",
    });

    // The completion notification of the new run wakes up the main agent; the replaced old run is not notified separately.
    await waitForTurnEnd("E2E_DWD_LIVE_DONE");
    expect(
      await countUpstreamRequests({
        lastUserMessageIncludes: ["<task-notification>", `<task-id>${liveRunId}</task-id>`],
      }),
    ).toBe(0);

    // The settings turn follows the name of run (launch.md "The settings turn"): write both settings text read by the model.
    // "run {A} ("{name}")", the new run notification is also titled with this name, instead of a string of run ids.
    const [notified] = await getUpstreamRequestEvidence({
      lastUserMessageIncludes: ["<task-notification>", "<tool-use-id>settings-"],
    });
    expect(notified?.fixtureId).toBe("dwd-live-notified");
    const notifiedText = lastUserMessageText(notified?.requestJson);
    expect(notifiedText).toContain(
      `Changed the settings of workflow run ${liveRunId} ("${LIVE_RUN_NAME}") from the GUI: at most ${defaultBound + 1} of its subagents run at once.`,
    );
    expect(notifiedText).toContain(
      `Changed the settings of workflow run ${liveRunId} ("${LIVE_RUN_NAME}") from the GUI: its subagents now run on`,
    );
    expect(notifiedText).toContain(`<description>${LIVE_RUN_NAME}</description>`);
  });
});
