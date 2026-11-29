import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { TID_CHAT_WORKFLOW_RUN_DIGEST } from "@pixcode/shared";
import { TID_CHAT_TOOL_CALL_BLOCK, testId } from "@pixcode/shared/test-ids";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import {
  approveV4Permission,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import {
  countUpstreamRequests,
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
  type UpstreamRequestQuery,
} from "#e2e/helpers/conversation-session-network";
import { isOutsideClosedHistory, openClosedHistoryFolds } from "#e2e/helpers/v4-history-folds";

// Subagent upgrade issues (`escalate` and "When a subagent escalates" in docs/dynamic-workflow/authoring.md,
// docs/dynamic-workflow/transcript-and-notifications.md「Notifications」「The notification row」
// "The escalation row's live state" "What the model reads", docs/dynamic-workflow/presentation.md
// Problem chip and side panel "Pending questions"): The subagent calls `escalate` to park, and the idle main agent is notified to wake up once;
// The main agent answers with the ResolveWorkflowQuestion, the subagent continues with the answer, and the run runs to completion.
//
// case-local Replay only determines model calls; true Skill, workflow compilation, approval,run Parking and resuming of engine, upgrade Q&A,
// The casting and delivery of notifications take the product link. The script first uses `world.run("node", …)` to wait for a gate file: the use case is completed after the startup round
// Before writing the gate file, the upgrade notification thus evoked its own round. The response command is issued only after the waiting state check is completed, and the waiting state will not be taken away by the automatic response.
//
// The idle reminder (`workflowBlocked`) is not in this file: it is sent after the session has been idle for 15 minutes (WORKFLOW_BLOCKED_REMINDER_DELAYS_MS,
// There is no injectable clock), the use case cannot wait for such a wall clock period.
const RUN_DIGEST = `[data-testid^="${TID_CHAT_WORKFLOW_RUN_DIGEST}"]`;
const NOTIFICATION_ROW = `div[data-testid^="chat-workflow-notification-row-"]`;
const RUN_NAME = "E2E question workflow";
const ASKER = "Verifier";
const QUESTION =
  "E2E_DWQ_QUESTION there are two release checklists in the repo; which one should be used?";
const CONTEXT =
  "E2E_DWQ_CONTEXT release-a.md and release-b.md have conflicting versions; I cannot tell which one is newest.";
const ANSWER = "E2E_DWQ_ANSWER check against release-b.md; it is the newest one.";
const SYSTEM_BANNER = "[SYSTEM NOTIFICATION - NOT USER INPUT]";
const SUBAGENT_MARKER = "You are a subagent inside a dynamic workflow run";
const ESCALATION_QUERY: UpstreamRequestQuery = {
  lastUserMessageIncludes: ["<workflow-escalation>"],
};

let runId = "";
let qid = "";

describe("Dynamic workflow · Subagent upgrade issues", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
    await rm(gatePath(), { force: true });
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it('DWQ-01 Subagent asks: The idle master agent is woken up exactly once and reads the question; the notification line is "Subagent is waiting for answer", "1 question to be answered" is on the card, and the side panel question is hung below the questioner', async function () {
    this.timeout(300000);
    runId = await launchIdleRun();

    await openGate();
    await waitForUpstreamRequest(
      ESCALATION_QUERY,
      "the escalation notification did not wake the main agent",
      120000,
    );
    const payload = await readNotificationText(ESCALATION_QUERY);
    expect(payload).toContain(SYSTEM_BANNER);
    expect(payload).toContain(`<run-id>${runId}</run-id>`);
    expect(payload).toContain(`<run>${RUN_NAME}</run>`);
    expect(payload).toContain(`<subagent>${ASKER}</subagent>`);
    expect(payload).toContain(`<question>${QUESTION}</question>`);
    expect(payload).toContain(`<context>${CONTEXT}</context>`);
    qid = /<question-id>(dwfq-[^<]+)<\/question-id>/u.exec(payload)?.[1] ?? "";
    expect(qid).not.toBe("");
    // In the next step, roll call the answering tool and question ID as they are; only stop this sub-agent without timeout.
    const guidance = payload.slice(payload.indexOf("</workflow-escalation>"));
    expect(guidance).toContain(`call ResolveWorkflowQuestion with question_id="${qid}"`);
    expect(guidance).toContain("only the subagent that asked is parked");

    await waitForV4AssistantMessageContaining("E2E_DWQ_SEEN", 120000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the escalation notification turn did not finish",
      60000,
    );

    // Notification line: The line with the question mark icon, the word kind is flipped according to the projected question to be answered, and the main text is the question itself.
    const row = await waitForEscalationRow("子代理正在等待回答");
    await row.$('[role="button"]').click();
    await browser.waitUntil(async () => (await row.getText()).includes(CONTEXT), {
      timeout: 10000,
      timeoutMsg: "the notification row expanded body did not draw the background",
    });
    expect(await row.getText()).toContain("背景");
    // The expanded body ends with "View instance details": the host can open the side panel in the live session, and the projection also recognizes the tool call ID of this run.
    await expectOpenRunLink(row);
    // The answer does not yet exist, and the original text of the answer will never be quoted in the line.
    expect(await row.getText()).not.toContain("E2E_DWQ_ANSWER");

    // Card: The run is parked but still running, and a warning color problem chip is growing on the meter.
    const digest = runDigest(runId);
    expect(await digest.getAttribute("data-workflow-run-status")).toBe("running");
    const chip = await digest.$('[data-testid="workflow-digest-questions"]');
    await chip.waitForDisplayed({ timeout: 30000 });
    expect(await chip.getText()).toContain("1 个待答问题");

    // Sidebar running lines: No question chips (questions are answered by the master agent, not the user), only the current stage is written.
    const line = await $('[data-workflow-run-line="true"]');
    await line.waitForDisplayed({ timeout: 30000 });
    expect(await line.getText()).toContain("Verify");
    expect(await line.getText()).not.toContain("问题");

    // Side panel: Click on the question chip to open the entire run; the question is hung below the questioner's row, with background, waiting time and question id.
    await chip.click();
    const question = await $(`[data-testid="workflow-run-question"][data-qid="${qid}"]`);
    await question.waitForDisplayed({ timeout: 30000 });
    expect(await question.getText()).toContain(QUESTION);
    expect(await question.getText()).toContain(qid);
    await expect(question.$('[data-testid="workflow-run-question-context"]')).toHaveText(CONTEXT);
    await expect(question.$('[data-testid="workflow-run-question-waited"]')).toBeExisting();
    // The questioner is on the line, so the "question to be answered" orphan block at the end is not entered.
    await expect($('[data-testid="workflow-run-orphan-questions"]')).not.toBeExisting();

    // Exactly one notification per `escalation-raised`, no resending.
    expect(await countUpstreamRequests(ESCALATION_QUERY)).toBe(1);
  });

  it('DWQ-02 Main agent answers: The tool card "Question Answered", the sub-agent\'s next request will bring the answer, the question line and chip disappear, the notification line is translated into "Sub-agent\'s question has been answered", and the run is completed', async function () {
    this.timeout(300000);
    expect(qid).not.toBe("");
    await sendV4Prompt("E2E_DWQ_REPLY_NOW tell the subagent to check against release-b.md.");
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwq_resolve"))?.isError === false,
      { timeout: 60_000, timeoutMsg: "ResolveWorkflowQuestion did not execute successfully" },
    );
    const resolved = await getLatestUpstreamToolResultByToolCallId("toolu_dwq_resolve");
    expect(resolved?.content).toContain(`Answer delivered for question ${qid}`);

    // The answer becomes the result of that escalate call as it is: it will be the last user message in the subagent's next request.
    const resumedQuery: UpstreamRequestQuery = {
      includes: [SUBAGENT_MARKER],
      lastUserMessageIncludes: [ANSWER],
    };
    await waitForUpstreamRequest(
      resumedQuery,
      "the subagent did not continue with the answer",
      60000,
    );
    expect(await countUpstreamRequests(resumedQuery)).toBe(1);

    await waitForV4AssistantMessageContaining("E2E_DWQ_DONE", 180000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the completion notification turn did not finish",
      60000,
    );
    const digest = runDigest(runId);
    await browser.waitUntil(
      async () => (await digest.getAttribute("data-workflow-run-status")) === "completed",
      { timeout: 60000, timeoutMsg: "the run did not reach completion" },
    );
    await expect(digest.$('[data-testid="workflow-digest-questions"]')).not.toBeExisting();
    await expect($('[data-testid="workflow-run-question"]')).not.toBeExisting();

    // The upgrade line is flipped by projection: run is still in the projection, qid is no longer in the question to be answered.
    await waitForEscalationRow("子代理的问题已回答");
    // Answer once, and there will not be an additional upgrade notification just because you have answered.
    expect(await countUpstreamRequests(ESCALATION_QUERY)).toBe(1);

    // The answer is only in the adjacent ResolveWorkflowQuestion tool card (fold into "Processed" after the end of this round and expand it first).
    const card = await revealToolRow(
      `[data-testid="${testId(TID_CHAT_TOOL_CALL_BLOCK, "toolu_dwq_resolve")}"]`,
    );
    await browser.waitUntil(
      async () => String(await card.getProperty("textContent")).includes("已回答问题"),
      { timeout: 15000, timeoutMsg: "the answer tool card did not write answered" },
    );
    expect(String(await card.getProperty("textContent"))).toContain("E2E_DWQ_ANSWER");
  });
});

function gatePath() {
  return resolveE2ERuntimePath("dwq-gate");
}

/** Write the gate file: `world.run("node", …)` in the script will exit when it sees it, and the sub-agent will start working. */
async function openGate() {
  const path = gatePath();
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, "open\n");
}

function runDigest(id: string) {
  return $(`${RUN_DIGEST}[data-workflow-run-id="${id}"]`);
}

/**
 * Send the startup command, approve, wait for the startup wheel to end, and return the id of the new run; when returning, the main agent is idle and the run stops on the gate.
 * The starting round ends first, and the upgrade notification will evoke its own round instead of being merged into the starting round.
 */
async function launchIdleRun() {
  await sendV4Prompt(
    "E2E_DWQ_START use a workflow to check the release checklist; the subagent will ask when unsure.",
  );
  await approveV4Permission();
  await browser.waitUntil(
    async () =>
      (await getLatestUpstreamToolResultByToolCallId("toolu_dwq_create"))?.isError === false,
    { timeout: 60_000, timeoutMsg: "CreateWorkflow did not execute successfully" },
  );
  await waitForV4AssistantMessageContaining("E2E_DWQ_STARTED", 60000);
  await waitForV4Pane((pane) => !pane.canStop, "the launch turn did not finish", 30000);

  let id = "";
  await browser.waitUntil(
    async () => {
      id = await browser.execute(
        (selector) =>
          Array.from(document.querySelectorAll(selector))
            .find((node) => node.getAttribute("data-workflow-run-status") === "running")
            ?.getAttribute("data-workflow-run-id") ?? "",
        RUN_DIGEST,
      );
      return id !== "";
    },
    { timeout: 60000, timeoutMsg: "the run card did not enter running" },
  );
  // The floodgates are not open yet: the sub-agent has not started work, and there is no upgrade notice.
  expect(await countUpstreamRequests(ESCALATION_QUERY)).toBe(0);
  return id;
}

/**
 * Recall the text of the last user message in that round of requests: the full text of the notification read by the model.
 * The field value in the block is XML escape(`"` → `&quot;`), the assertion compares the words read by the model, and the entity is restored first.
 */
async function readNotificationText(query: UpstreamRequestQuery): Promise<string> {
  const [evidence] = await getUpstreamRequestEvidence(query);
  const messages = (evidence?.requestJson as { messages?: unknown } | undefined)?.messages;
  if (!Array.isArray(messages)) return "";
  const last = [...messages]
    .reverse()
    .find((message) => (message as { role?: unknown } | null)?.role === "user") as
    | { content?: unknown }
    | undefined;
  const content = last?.content;
  const text =
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content
            .map((block) => (block as { text?: unknown } | null)?.text)
            .filter((value): value is string => typeof value === "string")
            .join("\n")
        : "";
  return text
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

/** Find the upgrade notification line based on the kind word (the main text is the problem itself, not the run name). */
async function waitForEscalationRow(kindLabel: string) {
  let found: WebdriverIO.Element | undefined;
  await browser.waitUntil(
    async () => {
      for (const row of await $$(NOTIFICATION_ROW)) {
        const text = String(await row.getProperty("textContent"));
        if (text.includes(kindLabel) && text.includes(QUESTION)) {
          found = row;
          return true;
        }
      }
      return false;
    },
    { timeout: 60000, timeoutMsg: `no escalation notification row appeared for "${kindLabel}"` },
  );
  return found!;
}

/** Wait for "View instance details" to appear in the expanded body; when it does not wait, bring the failure information to the run card and the projected scene to facilitate the differentiation of timing and joint check deficiencies. */
async function expectOpenRunLink(row: WebdriverIO.Element) {
  const appeared = await browser
    .waitUntil(async () => (await row.getText()).includes("查看实例详情"), { timeout: 15000 })
    .then(() => true)
    .catch(() => false);
  if (appeared) return;
  const digest = runDigest(runId);
  const digestExists = await digest.isExisting();
  const evidence = {
    rowText: await row.getText(),
    digestExists,
    digestStatus: digestExists ? await digest.getAttribute("data-workflow-run-status") : null,
    digestToolCallId: digestExists ? await digest.getAttribute("data-tool-call-id") : null,
  };
  throw new Error(
    `the escalation notification row expanded body has no "view instance details": ${JSON.stringify(evidence)}`,
  );
}

/** In the final round, fold the tool row into "Processed": click on all folds and wait for the target row to appear. */
async function revealToolRow(selector: string) {
  const row = $(selector);
  await browser.waitUntil(
    async () => {
      if (await isOutsideClosedHistory(selector)) return true;
      await openClosedHistoryFolds();
      return false;
    },
    { timeout: 30000, timeoutMsg: `tool row did not appear: ${selector}` },
  );
  await row.waitForDisplayed({ timeout: 30000 });
  return row;
}
