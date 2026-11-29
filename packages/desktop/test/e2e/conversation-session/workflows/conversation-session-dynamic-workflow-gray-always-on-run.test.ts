import { TID_CHAT_WORKFLOW_RUN_DIGEST } from "@pixcode/shared";
import type { ChainablePromiseElement } from "webdriverio";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import {
  approveV4Permission,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4PermissionDialog,
} from "#e2e/helpers/v4-conversation";
import {
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestEvidence,
} from "#e2e/helpers/conversation-session-network";

// The main link of the workflow initiated by the model (docs/dynamic-workflow/launch.md "The `CreateWorkflow` tool" "The confirmation
// window", docs/dynamic-workflow/presentation.md "The chat area" "The run pane" "The sidebar run line",
// docs/dynamic-workflow/transcript-and-notifications.md "The completion card"):
// There are two stages. In the first stage, two sub-agents are run in parallel, and in the second stage, one sub-agent is aggregated. The script returns a value.
//
// The file name contains `gray-always-on`: configure the mock gateway to issue alwaysOn according to the file name, and the workflow tool will be in the tool set.
// case-local playback only determines model invocation (main agent and sub-agent); real Skill, compilation, confirmation window, run engine, sub-agent session and
// The completion notification still goes to the product link. In the second stage, the sub-agent's answer is suspended using controlled flow, and the running state assertion is released after completion, without relying on delay to grab the timing.
const RUN_NAME = "E2E research summary";
const RUN_DIGEST = `[data-testid^="${TID_CHAT_WORKFLOW_RUN_DIGEST}"]`;
const COMPLETION_CARD = '[data-workflow-completion-card="true"]';
const RUN_LINE = '[data-workflow-run-line="true"]';
const AGENTS = ["Researcher A", "Researcher B", "Summarizer"];
const HELD_AGENT_FIXTURE = "dwr-agent-c";

let runId = "";

async function readPillStatuses(scope: ChainablePromiseElement | WebdriverIO.Element) {
  const statuses: Record<string, string> = {};
  for (const pill of await scope.$$('[data-testid="workflow-agent-pill"]')) {
    // Reason for failure: a6fb6916a8 added sr-only "completed" text to the completed sub-agent pill, and the entire pill
    // The text becomes "name + status". The name only reads `.wf-pill-name`, the status still reads data-agent-status.
    const name = (await pill.$(".wf-pill-name").getText()).trim();
    statuses[name] = (await pill.getAttribute("data-agent-status")) ?? "";
  }
  return statuses;
}

async function readStationStatuses(digest: ChainablePromiseElement | WebdriverIO.Element) {
  const stations: Array<{ text: string; status: string }> = [];
  for (const station of await digest.$$('[data-testid="workflow-timeline-station"]')) {
    stations.push({
      text: await station.getText(),
      status: (await station.getAttribute("data-station-status")) ?? "",
    });
  }
  return stations;
}

describe("Dynamic workflow · Run main link initiated by the model", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DWR-01 confirmation window indicates the name and stage number; after approval, the tool result is successful, the run card draws two stations and three pills, there is a running line in the running sidebar, and finally reaches the completion state.", async function () {
    this.timeout(300000);
    await sendV4Prompt(
      "E2E_DWR_START use a workflow to research two materials and summarize a conclusion.",
    );

    // Confirmation window: title "Run this workflow?", workflow name and stage number (launch.md "What the window shows").
    await waitForV4PermissionDialog();
    // The confirmation window does not have its own testid: Take the entire window's text from the "Require permissions" option list upwards.
    const readPermissionWindowText = () =>
      browser.execute(() => {
        const listbox = Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"]')).find(
          (element) =>
            ["Permission required", "需要权限"].includes(element.getAttribute("aria-label") ?? ""),
        );
        return listbox?.closest<HTMLElement>(".bg-popover")?.innerText ?? "";
      });
    await browser.waitUntil(async () => (await readPermissionWindowText()).includes("2 个阶段"), {
      timeout: 30000,
      timeoutMsg: "the confirmation window did not write the phase count",
    });
    const panelText = await readPermissionWindowText();
    expect(panelText).toContain("运行此工作流？");
    expect(panelText).toContain(RUN_NAME);
    await approveV4Permission();

    // Tool result: The compilation passed, the background was started, and the model was told the run id and "will be notified when completed".
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwr_create"))?.isError === false,
      { timeout: 60000, timeoutMsg: "CreateWorkflow did not execute successfully" },
    );
    const toolResult = await getLatestUpstreamToolResultByToolCallId("toolu_dwr_create");
    const launched = /started in the background with ID: (\S+?)\./.exec(toolResult?.content ?? "");
    expect(launched).not.toBeNull();
    runId = launched![1]!;
    expect(toolResult?.content).toContain("you will be notified");

    // Run card: Press the tool call ID to receive this run; two stations (research and summary), three pills with names.
    const digest = await $(`${RUN_DIGEST}[data-workflow-run-id="${runId}"]`);
    await digest.waitForDisplayed({ timeout: 120000 });
    expect(await (await digest.$('[data-testid="workflow-card-name"]').getText()).trim()).toBe(
      RUN_NAME,
    );
    await browser.waitUntil(
      async () => (await digest.$$('[data-testid="workflow-agent-pill"]').length) === 3,
      { timeout: 60000, timeoutMsg: "the run card did not draw the three subagent pills" },
    );
    const stations = await readStationStatuses(digest);
    expect(stations.map((station) => station.text)).toEqual([
      expect.stringContaining("Research"),
      expect.stringContaining("Summarize"),
    ]);
    expect(Object.keys(await readPillStatuses(digest)).sort()).toEqual([...AGENTS].sort());

    // Running state: The sub-agent's answer in the second stage is suspended, the first stage has been completed by two people, and the aggregator is running.
    await browser.waitUntil(
      async () => {
        const pills = await readPillStatuses(digest);
        return (
          pills["Researcher A"] === "done" &&
          pills["Researcher B"] === "done" &&
          pills["Summarizer"] === "running"
        );
      },
      {
        timeout: 120000,
        timeoutMsg:
          "the first phase did not finish, or the summarizer did not enter the running state",
      },
    );
    expect(await digest.getAttribute("data-workflow-run-status")).toBe("running");
    expect(await (await digest.$('[data-testid="workflow-card-kind"]')).getText()).toContain(
      "工作流运行中",
    );
    expect((await readStationStatuses(digest)).map((station) => station.status)).toEqual([
      "done",
      "running",
    ]);
    // Sidebar run line: live run is always drawn and the current stage name is written (presentation.md "The sidebar run line").
    const line = await $(RUN_LINE);
    await line.waitForDisplayed({ timeout: 60000 });
    await browser.waitUntil(async () => (await line.getText()).includes("Summarize"), {
      timeout: 60000,
      timeoutMsg: "the sidebar run line did not write the current phase Summarize",
    });

    await releaseControlledReplay(HELD_AGENT_FIXTURE);

    await browser.waitUntil(
      async () => (await digest.getAttribute("data-workflow-run-status")) === "completed",
      { timeout: 120000, timeoutMsg: "the run did not reach the completed state" },
    );
    expect(await (await digest.$('[data-testid="workflow-card-kind"]')).getText()).toContain(
      "工作流已完成",
    );
    expect(Object.values(await readPillStatuses(digest))).toEqual(["done", "done", "done"]);
    // The initiating line is folded into a one-line summary "Workflow · 3 subagents ↗". The tool lines that have completed a round are stored in the "Processed" fold (collapsed by default).
    // The initiating line is in the first round: expand the folds of the first round before reading.
    await browser.execute(() => {
      const first = document.querySelector<HTMLElement>(
        '[data-testid^="chat-assistant-history-trigger-"]',
      );
      if (first?.dataset.historyOpen === "false") first.click();
    });
    const summary = await $(
      `[data-testid="workflow-tool-summary"][data-workflow-run-id="${runId}"]`,
    );
    await summary.waitForDisplayed({ timeout: 30000 });
    // GetText reads an empty string (dwr-4) ​​during the fold-expand animation: wait for the DOM text itself to write out the count.
    await browser.waitUntil(
      async () =>
        (
          await browser.execute(
            (id: string) =>
              document.querySelector(
                `[data-testid="workflow-tool-summary"][data-workflow-run-id="${id}"] [data-testid="workflow-summary-agents"]`,
              )?.textContent ?? "",
            runId,
          )
        ).includes("3 个子代理"),
      { timeout: 30000, timeoutMsg: "the launch row summary did not write 3 subagents" },
    );
  });

  it("DWR-02 completes the notification and hands the return value to the main agent. The notification line can be expanded to display the results. After the final reply, a completion card and four-square numbers appear.", async function () {
    this.timeout(180000);
    // Completion notification: <task-notification> with completed status and script return value (transcript-and-notifications.md "What the model reads").
    await waitForV4AssistantMessageContaining("E2E_DWR_DONE", 120000);
    const [notified] = await getUpstreamRequestEvidence({
      lastUserMessageIncludes: ["<task-notification>"],
    });
    expect(notified?.fixtureId).toBe("dwr-notified");
    const notifiedBody = JSON.stringify(notified?.requestJson);
    expect(notifiedBody).toContain(`<description>${RUN_NAME}</description>`);
    expect(notifiedBody).toContain("<result>");
    for (const answer of ["E2E_DWR_ANSWER_A", "E2E_DWR_ANSWER_B", "E2E_DWR_ANSWER_C"]) {
      expect(notifiedBody).toContain(answer);
    }

    // Notification line: "Workflow completed · Name", the expanded body is the return value.
    const row = await $('[data-testid^="chat-workflow-notification-row-"]');
    await row.waitForDisplayed({ timeout: 60000 });
    expect(await row.getText()).toContain("工作流已完成");
    expect(await row.getText()).toContain(RUN_NAME);
    await row.$('[role="button"]').click();
    const result = await row.$('[data-testid="workflow-notification-result"]');
    await result.waitForDisplayed({ timeout: 10000 });
    await expect(result).toHaveText(expect.stringContaining("E2E_DWR_ANSWER_C"));

    // Completion card: header "Workflow Completed" + name + ⤢; no product area will be drawn if there is no product; the four-frame numbers are time, tokens, sub-agent, and stage in order.
    const card = await $(COMPLETION_CARD);
    await card.waitForDisplayed({ timeout: 60000 });
    expect(await card.$('[data-testid="workflow-card-kind"]').getText()).toContain("工作流已完成");
    expect(await (await card.$('[data-testid="workflow-card-name"]').getText()).trim()).toBe(
      RUN_NAME,
    );
    await expect(card.$('[data-testid="workflow-card-open-details"]')).toBeExisting();
    await expect(card.$('[data-testid^="workflow-artifact"]')).not.toBeExisting();
    // The number may be doing a counting animation; wait until it stops at the final value before reading again.
    await browser.waitUntil(
      async () =>
        (await card
          .$('[data-testid="workflow-completion-figure-subagents"]')
          .getAttribute("data-value")) === "3" &&
        (await card
          .$('[data-testid="workflow-completion-figure-phases"]')
          .getAttribute("data-value")) === "2",
      { timeout: 10000, timeoutMsg: "the completion card subagent / phase numbers are not 3 / 2" },
    );
    // Time and tokens are available: not "-".
    for (const key of ["time", "tokens"]) {
      const figure = await card.$(`[data-testid="workflow-completion-figure-${key}"]`);
      expect(await figure.getAttribute("data-value")).toBeTruthy();
      expect(await figure.getText()).not.toContain("—");
    }
    expect(await card.$('[data-testid="workflow-completion-figures"]').getText()).toEqual(
      expect.stringMatching(/时间[\s\S]*tokens[\s\S]*子代理[\s\S]*阶段/),
    );
  });

  it("DWR-03 Open the run side panel from the completion card: two stages, results panel, open the subagent to see its answer; the run completed while the session is in the foreground does not leave a run line in the side bar", async function () {
    this.timeout(180000);
    await (await $(COMPLETION_CARD).$('[data-testid="workflow-card-open-details"]')).click();

    const phases = await $('[data-testid="workflow-run-phases"]');
    await phases.waitForDisplayed({ timeout: 60000 });
    const sections = await phases.$$('[data-testid="workflow-run-phase"]');
    expect(sections).toHaveLength(2);
    expect(await sections[0]!.$('[data-testid="workflow-run-phase-toggle"]').getText()).toContain(
      "Research",
    );
    expect(await sections[1]!.$('[data-testid="workflow-run-phase-toggle"]').getText()).toContain(
      "Summarize",
    );
    for (const section of sections) {
      expect(await section.getAttribute("data-phase-status")).toBe("done");
    }
    // Results panel: completed Write "results".
    const pane = await $(
      `div[data-workflow-run-id="${runId}"]:has([data-testid="workflow-run-phases"])`,
    );
    expect(await pane.getAttribute("data-workflow-run-status")).toBe("completed");
    expect(await pane.getText()).toContain("结果");

    // Conducting "research": Liangxing Pills are two researchers.
    const research = sections[0]!;
    if ((await research.getAttribute("data-phase-open")) !== "true") {
      await research.$('[data-testid="workflow-run-phase-toggle"]').click();
    }
    await research
      .$('[data-testid="workflow-run-phase-body"]')
      .waitForDisplayed({ timeout: 10000 });
    const researchPills = await readPillStatuses(research);
    expect(Object.keys(researchPills).some((name) => name.includes("Researcher A"))).toBe(true);
    expect(Object.keys(researchPills).some((name) => name.includes("Researcher B"))).toBe(true);

    // Open researcher A: The sub-agent transcript contains his (playback) answer.
    let openedFirst = false;
    for (const pill of await research.$$(
      '[data-testid="workflow-agent-pill"][data-agent-open="true"]',
    )) {
      if ((await pill.getText()).includes("Researcher A")) {
        await pill.click();
        openedFirst = true;
        break;
      }
    }
    expect(openedFirst).toBe(true);
    await browser.waitUntil(
      async () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll<HTMLElement>('[data-session-id^="sess_dwf-"]')).some(
            (pane) => (pane.textContent ?? "").includes("E2E_DWR_ANSWER_A"),
          ),
        ),
      {
        timeout: 60000,
        timeoutMsg: "the subagent transcript did not show the answer of researcher A",
      },
    );

    // Sidebar run line: The run is acknowledged when it ends while the session is open, and the run line is collapsed (presentation.md "Acknowledgement").
    await browser.waitUntil(async () => !(await $(RUN_LINE).isExisting()), {
      timeout: 30000,
      timeoutMsg:
        "a run that completed while the session was in the foreground still leaves a run line in the sidebar",
    });
  });
});
