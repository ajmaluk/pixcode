import type { ChainablePromiseElement } from "webdriverio";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { TID_CHAT_WORKFLOW_RUN_DIGEST } from "@pixcode/shared";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import {
  approveV4Permission,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import {
  countUpstreamRequests,
  findFirstUpstreamRequestIndex,
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
  type UpstreamRequestQuery,
} from "#e2e/helpers/conversation-session-network";

// How does the main agent know when run ends (docs/dynamic-workflow/transcript-and-notifications.md "Notifications"
// "The notification row" "What the model reads" "The completion card"): The run ends when the main agent is idle.
// The notification evokes one round, the model reads `<task-notification>`, and the workflow notification line is drawn on the timeline; a completion card appears at the end of the completed round of replies.
//
// case-local Playback only determines the selection of the main model; true Skill, workflow compilation, approval,run The casting and delivery of engines and notifications follow the product link.
// Script zero agent, use `world.run("node", …)` to wait for a gate file: the use case writes the gate file after the main agent's round ends.
// When the run ends is determined by the use case, not timing.
const RUN_DIGEST = `[data-testid^="${TID_CHAT_WORKFLOW_RUN_DIGEST}"]`;
const NOTIFICATION_ROW = `div[data-testid^="chat-workflow-notification-row-"]`;
const COMPLETION_CARD = `[data-testid^="workflow-completion-card-"]`;
const OK_RUN = "E2E notify completed workflow";
const FAIL_RUN = "E2E notify failed workflow";
const BUSY_RUN = "E2E notify busy workflow";
const SYSTEM_BANNER = "[SYSTEM NOTIFICATION - NOT USER INPUT]";

const notificationQuery = (marker: string): UpstreamRequestQuery => ({
  lastUserMessageIncludes: ["<task-notification>", marker],
});

describe("Dynamic workflow · Notification of run end", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
    await Promise.all(["ok", "fail", "busy"].map((name) => rm(gatePath(name), { force: true })));
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it('DWN-01 completed: The idle main agent is awakened and the completed payload is read; the notification line "Workflow Completed" is expanded to a JSON result; there is a completion card at the end of the reply', async function () {
    this.timeout(300000);
    const runId = await launchIdleRun(
      "ok",
      "E2E_DWN_OK_START use a workflow to check three files and return a conclusion after release.",
    );

    await openGate("ok");
    await waitForUpstreamRequest(
      notificationQuery("E2E_DWN_OK_RESULT"),
      "the completion notification did not wake the main agent",
      120000,
    );
    const payload = await readNotificationText(notificationQuery("E2E_DWN_OK_RESULT"));
    expect(payload).toContain(SYSTEM_BANNER);
    expect(payload).toContain(`<task-id>${runId}</task-id>`);
    expect(payload).toContain("<tool-use-id>toolu_dwn_ok_create</tool-use-id>");
    expect(payload).toContain("<status>completed</status>");
    expect(payload).not.toContain("<stop-reason>");
    expect(payload).toContain(`<description>${OK_RUN}</description>`);
    expect(payload).toContain(`<summary>Workflow "${OK_RUN}" completed.</summary>`);
    // `<result>` is the return value of the script and does not fall back to startup output.
    expect(payload).toMatch(/<result>[\s\S]*"verdict":\s*"E2E_DWN_OK_RESULT"[\s\S]*<\/result>/u);
    expect(payload).not.toContain("<error>");
    // Delivery Guidelines After Blocks: Present conclusions by deliverable.
    expect(payload.indexOf("</task-notification>")).toBeLessThan(
      payload.lastIndexOf("deliverable"),
    );

    await waitForV4AssistantMessageContaining("E2E_DWN_OK_DIGESTED", 120000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the completion notification turn did not finish",
      60000,
    );

    const row = await waitForNotificationRow("工作流已完成", OK_RUN);
    expect(await row.$('[data-testid="workflow-notification-result"]').isExisting()).toBe(false);
    await row.$('[role="button"]').click();
    const result = await row.$('[data-testid="workflow-notification-result"]');
    await result.waitForDisplayed({ timeout: 10000 });
    // JSON results are formatted in indented blocks of code (not on a single line).
    await browser.waitUntil(
      async () => /"verdict":\s+"E2E_DWN_OK_RESULT"/u.test(await result.getText()),
      { timeout: 10000, timeoutMsg: "the expanded body did not draw the JSON result" },
    );
    expect(await result.getText()).toContain('"checked": 3');

    // The completion card only appears at the end of the round when the digestion completion notification is given, one card per round.
    await expect($$(COMPLETION_CARD)).toBeElementsArrayOfSize(1);
    expect(await countUpstreamRequests(notificationQuery("E2E_DWN_OK_RESULT"))).toBe(1);

    // The expanded body ends with "View instance details": the host can open the side panel in the live session, and the projection also recognizes the tool call ID of this run.
    await expectOpenRunLink(result, runId);
  });

  it('DWN-02 error: payload status=errored with error and AmendWorkflow instructions; the notification line "Workflow Error" expands to the error panel; there is no completion card', async function () {
    this.timeout(300000);
    const runId = await launchIdleRun(
      "fail",
      "E2E_DWN_FAIL_START use a workflow to read the checklist and summarize it after release.",
    );

    await openGate("fail");
    await waitForUpstreamRequest(
      notificationQuery("E2E_DWN_FAIL_BOOM"),
      "the error notification did not wake the main agent",
      120000,
    );
    const payload = await readNotificationText(notificationQuery("E2E_DWN_FAIL_BOOM"));
    expect(payload).toContain(SYSTEM_BANNER);
    expect(payload).toContain(`<task-id>${runId}</task-id>`);
    expect(payload).toContain("<status>errored</status>");
    expect(payload).toContain(
      `<summary>Workflow "${FAIL_RUN}" errored: the script failed.</summary>`,
    );
    expect(payload).toMatch(/<error>[\s\S]*E2E_DWN_FAIL_BOOM[\s\S]*<\/error>/u);
    // Guidelines for errors: Use AmendWorkflow to submit the script after repairing it; ResumeWorkflowRun will reject the run with errors.
    const guidance = payload.slice(payload.indexOf("</task-notification>"));
    expect(guidance).toContain(`AmendWorkflow (run_id="${runId}"`);
    // run wrote down the script file: the guide named it, let the model be edited in place and passed `path`, no more scripts.
    expect(guidance).toMatch(/\.dwf\.ts\. Edit that file in place[\s\S]*path="/u);

    await waitForV4AssistantMessageContaining("E2E_DWN_FAIL_DIGESTED", 120000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the error notification turn did not finish",
      60000,
    );

    const row = await waitForNotificationRow("工作流出错", FAIL_RUN);
    await row.$('[role="button"]').click();
    await browser.waitUntil(async () => (await row.getText()).includes("E2E_DWN_FAIL_BOOM"), {
      timeout: 10000,
      timeoutMsg: "the expanded body did not draw the error",
    });
    // The error is in the error panel, not the result body.
    expect(await row.$('[data-testid="workflow-notification-result"]').isExisting()).toBe(false);
    await expect(row.$('p[class*="border-destructive"]')).toHaveText(
      expect.stringContaining("E2E_DWN_FAIL_BOOM"),
    );

    // The erroneous run had no completion cards: only the DWN-01 one.
    await expect($$(COMPLETION_CARD)).toBeElementsArrayOfSize(1);
    expect(await countUpstreamRequests(notificationQuery("E2E_DWN_FAIL_BOOM"))).toBe(1);
  });

  it("DWN-03 The run ends when the main agent is busy: the notification does not start another parallel request, and it is delivered exactly once after the end of this round.", async function () {
    this.timeout(300000);
    const runId = await launchIdleRun(
      "busy",
      "E2E_DWN_BUSY_START run a workflow task that waits for release.",
    );

    // The master agent starts a new round and playback stops midstream: the master agent is busy.
    await sendV4Prompt("E2E_DWN_BUSY_HOLD answer my question first.");
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: ["E2E_DWN_BUSY_HOLD"] },
      "the busy turn did not send a request",
      60000,
    );
    await waitForV4Pane(
      (pane) => pane.canStop,
      "the busy turn did not enter the running state",
      30000,
    );

    // Run ends when busy.
    await openGate("busy");
    await browser.waitUntil(
      async () => (await runDigest(runId).getAttribute("data-workflow-run-status")) === "completed",
      { timeout: 120000, timeoutMsg: "the run did not finish while busy" },
    );
    // The run has ended while the round is still stuck in the stream: the notification did not initiate another parallel model request.
    expect((await getV4PaneSnapshot()).canStop).toBe(true);
    expect(await countUpstreamRequests(notificationQuery("E2E_DWN_BUSY_RESULT"))).toBe(0);

    const holdIndex = await findFirstUpstreamRequestIndex({
      lastUserMessageIncludes: ["E2E_DWN_BUSY_HOLD"],
    });
    await releaseControlledReplay("dwn-busy-hold");
    await waitForV4AssistantMessageContaining("E2E_DWN_BUSY_HELD", 60000);

    await waitForUpstreamRequest(
      notificationQuery("E2E_DWN_BUSY_RESULT"),
      "the notification of the run that finished while busy was not delivered",
      120000,
    );
    const notifiedIndex = await findFirstUpstreamRequestIndex(
      notificationQuery("E2E_DWN_BUSY_RESULT"),
    );
    expect(notifiedIndex).not.toBeNull();
    expect(notifiedIndex!).toBeGreaterThan(holdIndex!);
    const payload = await readNotificationText(notificationQuery("E2E_DWN_BUSY_RESULT"));
    expect(payload).toContain(`<task-id>${runId}</task-id>`);
    expect(payload).toContain("<status>completed</status>");
    expect(payload).toContain(`<summary>Workflow "${BUSY_RUN}" completed.</summary>`);

    await waitForV4AssistantMessageContaining("E2E_DWN_BUSY_DIGESTED", 120000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the busy notification turn did not finish",
      60000,
    );
    await waitForNotificationRow("工作流已完成", BUSY_RUN);
    // Neither lost nor heavy: exactly once.
    expect(await countUpstreamRequests(notificationQuery("E2E_DWN_BUSY_RESULT"))).toBe(1);
  });
});

function gatePath(name: string) {
  return resolveE2ERuntimePath(`dwn-gate-${name}`);
}

/** Write gate file: `world.run("node", …)` in the script will exit when it sees it, and the run will end. */
async function openGate(name: string) {
  const path = gatePath(name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, "open\n");
}

/** Wait for "View instance details" to appear in the expanded body; when it does not wait, bring the failure information to the run card and the projected scene to facilitate the differentiation of timing and joint check deficiencies. */
async function expectOpenRunLink(body: ChainablePromiseElement, runId: string) {
  const appeared = await browser
    .waitUntil(async () => (await body.getText()).includes("查看实例详情"), { timeout: 15000 })
    .then(() => true)
    .catch(() => false);
  if (appeared) return;
  const digest = runDigest(runId);
  const digestExists = await digest.isExisting();
  const evidence = {
    bodyText: await body.getText(),
    digestExists,
    digestStatus: digestExists ? await digest.getAttribute("data-workflow-run-status") : null,
    digestOpenLinks: digestExists
      ? await digest.$$("button").map((button) => button.getText())
      : [],
  };
  throw new Error(
    `the notification row expanded body has no "view instance details": ${JSON.stringify(evidence)}`,
  );
}

function runDigest(runId: string) {
  return $(`${RUN_DIGEST}[data-workflow-run-id="${runId}"]`);
}

/**
 * Send the startup command, approve, wait for the startup wheel to end, and return the id of the new run; when returning, the main agent is idle and the run stops on the gate.
 * The initiating wheel ends first, so that the notification will evoke its own round instead of being merged into the initiating wheel.
 */
async function launchIdleRun(name: "ok" | "fail" | "busy", prompt: string) {
  const known = new Set(
    await browser.execute(
      (selector) =>
        Array.from(document.querySelectorAll(selector)).map(
          (node) => node.getAttribute("data-workflow-run-id") ?? "",
        ),
      RUN_DIGEST,
    ),
  );
  await sendV4Prompt(prompt);
  await approveV4Permission();
  await browser.waitUntil(
    async () =>
      (await getLatestUpstreamToolResultByToolCallId(`toolu_dwn_${name}_create`))?.isError ===
      false,
    { timeout: 60_000, timeoutMsg: "CreateWorkflow did not execute successfully" },
  );
  await waitForV4AssistantMessageContaining(`E2E_DWN_${name.toUpperCase()}_STARTED`, 60000);
  await waitForV4Pane((pane) => !pane.canStop, "the launch turn did not finish", 30000);

  let runId = "";
  await browser.waitUntil(
    async () => {
      const ids = await browser.execute(
        (selector) =>
          Array.from(document.querySelectorAll(selector))
            .filter((node) => node.getAttribute("data-workflow-run-status") === "running")
            .map((node) => node.getAttribute("data-workflow-run-id") ?? ""),
        RUN_DIGEST,
      );
      runId = ids.find((id) => id !== "" && !known.has(id)) ?? "";
      return runId !== "";
    },
    { timeout: 60000, timeoutMsg: "the new run card did not enter running" },
  );
  // The gate is not open yet: the main agent is idle and the run is stopped at world.run without any notification.
  expect(
    await countUpstreamRequests({ lastUserMessageIncludes: ["<task-notification>", runId] }),
  ).toBe(0);
  return runId;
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

/** Find the row of notifications based on the kind word and run name (there are multiple notifications in the same session). */
async function waitForNotificationRow(kindLabel: string, runName: string) {
  let found: WebdriverIO.Element | undefined;
  await browser.waitUntil(
    async () => {
      for (const row of await $$(NOTIFICATION_ROW)) {
        const text = await row.getText();
        if (text.includes(kindLabel) && text.includes(runName)) {
          found = row;
          return true;
        }
      }
      return false;
    },
    { timeout: 60000, timeoutMsg: `no notification row appeared for "${kindLabel} · ${runName}"` },
  );
  return found!;
}
