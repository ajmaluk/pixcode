import {
  assertIncomingMessage,
  assertTaskNotificationContents,
} from "#e2e/helpers/incoming-message-evidence";
import { execFile } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import {
  TID_CHAT_ASSISTANT_HISTORY_CONTENT,
  TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
  TID_CHAT_BACKGROUND_RESULT_TITLE,
  TID_CHAT_LOADING,
  TID_CHAT_MESSAGES,
  TID_CHAT_USER_MESSAGE,
  TID_V4_BACKGROUND_WORK_CANCEL,
  TID_V4_SESSION_PANE,
  TID_V4_TURN_NAVIGATOR_ITEM,
  testId,
} from "@pixcode/shared/test-ids";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { assertForkAfterBackgroundNotification } from "#e2e/helpers/fork-background-history";
import { clearAppData, seedSettings } from "#e2e/helpers/desktop-app";
import {
  waitForCompactMarkerStatus,
  waitForCompactMarkerStatuses,
} from "#e2e/helpers/conversation-session-compact";
import {
  countUpstreamRequests,
  findFirstUpstreamRequestIndex,
  getUpstreamRequestEvidence,
  getUpstreamRequestRecordCount,
  getLatestUpstreamToolResultByToolCallId,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  clickFirstQueueSendNow,
  waitForQueueOrderContaining,
} from "#e2e/helpers/conversation-session-queue";
import {
  expandToolCallDetails,
  listToolCallBlocks,
  waitForToolCallBlockByToolCallId,
  waitForToolCallBlockByToolName,
} from "#e2e/helpers/conversation-session-tool";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import {
  assertVisibleV4UserMessagesNotContaining,
  clickV4Stop,
  getV4ConversationState,
  getV4Messages,
  getV4PaneSnapshot,
  openV4ComposerRunningBackgroundWorks,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4ComposerText,
  waitForV4ConversationState,
  waitForV4TimelineContaining,
  waitForV4UserMessageContaining,
  V4_MAIN_PANE_ID,
} from "#e2e/helpers/v4-conversation";
import {
  ensureToolCrossProductFullAccessMode,
  respondToToolCrossProductBlockers,
} from "#e2e/helpers/conversation-session-tool-cross-product";
import {
  beginConversationTelemetryCapture,
  checkpointConversationTelemetryCase,
  waitForConversationReportDelta,
  type ConversationTelemetryReport,
} from "#e2e/helpers/conversation-telemetry-parity-capture";

const BACKGROUND_E2E_TIMEOUT_MS = 240000;
const BACKGROUND_RUNTIME_ROOT = resolveE2ERuntimePath("conversation-session-background");
const BG14_PREVIEW_RELEASE_FILE = resolveE2ERuntimePath(
  "conversation-session-background",
  "bg14-preview-release",
);
const BG08_ROOT_PID_FILE = resolveE2ERuntimePath(
  "conversation-session-background",
  "bg08-root.pid",
);
const BG08_LAUNCHER_PID_FILE = resolveE2ERuntimePath(
  "conversation-session-background",
  "bg08-launcher.pid",
);
const BG08_WORKER_PID_FILE = resolveE2ERuntimePath(
  "conversation-session-background",
  "bg08-worker.pid",
);
const BG08_LAUNCHER_SCRIPT_FILE = resolveE2ERuntimePath(
  "conversation-session-background",
  "bg08-launcher.cjs",
);
const BG08_LAUNCHER_SCRIPT = [
  'const { spawn } = require("node:child_process");',
  'const { writeFileSync } = require("node:fs");',
  'writeFileSync(process.argv[2], String(process.pid) + "\\n");',
  'const worker = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {',
  '  stdio: "ignore",',
  "});",
  'if (!worker.pid) throw new Error("BG08 worker did not start");',
  'writeFileSync(process.argv[3], String(worker.pid) + "\\n");',
  "setInterval(() => {}, 1000);",
].join("\n");
const BG21_RELEASE_FILE = resolveE2ERuntimePath(
  "conversation-session-background",
  "bg21-child-tool-release",
);
const BG38_STARTED_FILE = resolveE2ERuntimePath(
  "conversation-session-background",
  "bg38-bash-started",
);
const BACKGROUND_SEND_NOW_QUEUE_RELEASE_FILE = resolveE2ERuntimePath(
  "conversation-session-background",
  "background-send-now-queue-release",
);
const BACKGROUND_CHILD_TOOL_IDLE_RELEASE_FILE = resolveE2ERuntimePath(
  "conversation-session-background",
  "background-child-tool-idle-release",
);
const BACKGROUND_PARENT_ANCHOR_RELEASE_FILE = resolveE2ERuntimePath(
  "conversation-session-background",
  "background-parent-anchor-release",
);
const BACKGROUND_SWITCH_BACK_RELEASE_FILE = resolveE2ERuntimePath(
  "conversation-session-background",
  "background-switch-back-release",
);
const BACKGROUND_MIXED_FOREGROUND_RELEASE_FILE = resolveE2ERuntimePath(
  "conversation-session-background",
  "agent-composition-mixed-foreground-release",
);

interface BackgroundResultPresentationSnapshot {
  assistantText: string;
  historyContentCount: number;
  visibleHistoryContentCount: number;
  historyTriggerId: string | null;
  historyTriggerCount: number;
  historyExpanded: string | null;
  titleOutsideHistory: boolean;
  navigatorItemCount: number;
  title: string;
}

async function getBackgroundResultPresentation(
  expectedTitle: string,
): Promise<BackgroundResultPresentationSnapshot | null> {
  return browser.execute(
    (titleTestId, historyTriggerTestId, historyContentTestId, navigatorItemTestId, title) => {
      const titleNode = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-testid^="${titleTestId}-"]`),
      ).find((node) => node.textContent?.trim() === title);
      const turn = titleNode?.closest<HTMLElement>("[data-turn-key]");
      if (!titleNode || !turn) return null;
      return {
        assistantText: turn.innerText,
        historyContentCount: turn.querySelectorAll(`[data-testid^="${historyContentTestId}-"]`)
          .length,
        visibleHistoryContentCount: Array.from(
          turn.querySelectorAll<HTMLElement>(`[data-testid^="${historyContentTestId}-"]`),
        ).filter(
          (node) =>
            node.getBoundingClientRect().height > 0 &&
            getComputedStyle(node).visibility !== "hidden",
        ).length,
        historyTriggerId:
          turn
            .querySelector(`[data-testid^="${historyTriggerTestId}-"]`)
            ?.getAttribute("data-testid") ?? null,
        historyTriggerCount: turn.querySelectorAll(`[data-testid^="${historyTriggerTestId}-"]`)
          .length,
        navigatorItemCount: document.querySelectorAll(`[data-testid^="${navigatorItemTestId}-"]`)
          .length,
        historyExpanded:
          turn
            .querySelector(`[data-testid^="${historyTriggerTestId}-"]`)
            ?.getAttribute("aria-expanded") ?? null,
        titleOutsideHistory: titleNode.closest('[data-slot="collapsible-content"]') === null,
        title: titleNode.textContent?.trim() ?? "",
      };
    },
    TID_CHAT_BACKGROUND_RESULT_TITLE,
    TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
    TID_CHAT_ASSISTANT_HISTORY_CONTENT,
    TID_V4_TURN_NAVIGATOR_ITEM,
    expectedTitle,
  );
}

async function waitForBackgroundResultPresentation(options: {
  assistantMarker: string;
  expectedTitle: string;
  failureLabel: string;
}): Promise<void> {
  let snapshot: BackgroundResultPresentationSnapshot | null = null;
  let titles: string[] = [];
  try {
    await browser.waitUntil(
      async () => {
        snapshot = await getBackgroundResultPresentation(options.expectedTitle);
        // In case of failure, the title of the result wheel that actually appears on the page will be displayed to distinguish between "different titles" and "wrong folding status".
        titles = await browser.execute(
          (titleTestId) =>
            Array.from(
              document.querySelectorAll<HTMLElement>(`[data-testid^="${titleTestId}-"]`),
            ).map((node) => node.textContent?.trim() ?? ""),
          TID_CHAT_BACKGROUND_RESULT_TITLE,
        );
        return Boolean(
          snapshot &&
          snapshot.assistantText.includes(options.assistantMarker) &&
          snapshot.historyTriggerCount === 1 &&
          snapshot.historyExpanded === "false" &&
          snapshot.titleOutsideHistory &&
          snapshot.visibleHistoryContentCount === 0 &&
          snapshot.navigatorItemCount === 0,
        );
      },
      {
        timeout: 60000,
        timeoutMsg: `${options.failureLabel} result turn wait timed out`,
      },
    );
  } catch (error) {
    throw new Error(
      `${options.failureLabel} did not show a structured title, the completed-state collapse entry was missing, or it was counted into the turn navigator; titles=${JSON.stringify(titles)}; snapshot=${JSON.stringify(snapshot)}`,
      { cause: error },
    );
  }
  expect(snapshot).toMatchObject({
    visibleHistoryContentCount: 0,
    historyTriggerCount: 1,
    historyExpanded: "false",
    titleOutsideHistory: true,
    navigatorItemCount: 0,
    title: options.expectedTitle,
  });

  // The actual process container must be observed: just checking the trigger status will miss regressions where the content is still visible.
  const completed = await getBackgroundResultPresentation(options.expectedTitle);
  expect(completed?.historyTriggerId).toBeTruthy();
  const trigger = await $(`[data-testid="${completed!.historyTriggerId}"]`);
  for (const expanded of [true, false]) {
    await trigger.click();
    await browser.waitUntil(
      async () => {
        const current = await getBackgroundResultPresentation(options.expectedTitle);
        return Boolean(
          current &&
          current.historyExpanded === String(expanded) &&
          current.visibleHistoryContentCount === (expanded ? 1 : 0) &&
          (!expanded ||
            (current.historyContentCount === 1 &&
              current.assistantText.includes("background-history-visible"))) &&
          current.titleOutsideHistory &&
          current.assistantText.includes(options.assistantMarker),
        );
      },
      {
        timeout: 5000,
        timeoutMsg: `${options.failureLabel} content visibility or final result after ${expanded ? "expanding" : "collapsing"} did not match expectations`,
      },
    );
  }
}

describe("Session Area Background Runtime Task E2E", () => {
  before(async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);
    await mkdir(BACKGROUND_RUNTIME_ROOT, { recursive: true });
    await writeFile(BG08_LAUNCHER_SCRIPT_FILE, BG08_LAUNCHER_SCRIPT, "utf-8");
    await removeBg08PidFiles();
    await seedSettings({ messageStreamShowTodos: true });
    await prepareV4ConversationE2E();
  });

  afterEach(async () => {
    // BG21 / send-now's child Bash uses file barrier; if it fails, it must be released first.
    // Avoid legacy background processes.
    await Promise.all([
      writeFile(BG21_RELEASE_FILE, "release\n", "utf-8").catch(() => undefined),
      writeFile(BACKGROUND_SEND_NOW_QUEUE_RELEASE_FILE, "release\n", "utf-8").catch(
        () => undefined,
      ),
      writeFile(BACKGROUND_CHILD_TOOL_IDLE_RELEASE_FILE, "release\n", "utf-8").catch(
        () => undefined,
      ),
      writeFile(BACKGROUND_PARENT_ANCHOR_RELEASE_FILE, "release\n", "utf-8").catch(() => undefined),
      writeFile(BACKGROUND_SWITCH_BACK_RELEASE_FILE, "release\n", "utf-8").catch(() => undefined),
    ]);
    await stopIfBusy();
    await cleanupBg08ProcessTree();
    await rm(BG21_RELEASE_FILE, { force: true }).catch(() => undefined);
    await rm(BACKGROUND_SEND_NOW_QUEUE_RELEASE_FILE, { force: true }).catch(() => undefined);
    await rm(BACKGROUND_CHILD_TOOL_IDLE_RELEASE_FILE, { force: true }).catch(() => undefined);
    await rm(BACKGROUND_PARENT_ANCHOR_RELEASE_FILE, { force: true }).catch(() => undefined);
    await rm(BACKGROUND_SWITCH_BACK_RELEASE_FILE, { force: true }).catch(() => undefined);
    await rm(BG38_STARTED_FILE, { force: true }).catch(() => undefined);
    await removeBg08PidFiles();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await rm(BACKGROUND_RUNTIME_ROOT, { force: true, recursive: true });
    await clearAppData();
  });

  it("After the background Agent is completed, it wakes up the parent session through task-notification and does not display the synthetic user.", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const prompt =
      "E2E_BACKGROUND_AGENT: Launch a background agent and summarize only after its notification.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      prompt,
      "E2E_BACKGROUND_AGENT",
      "background Agent prompt was not accepted by the composer",
    );
    await waitForToolCallBlockByToolName("Agent", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_AGENT", "Async agent launched successfully"],
      },
      requestCountBefore,
      "background Agent launch tool result did not enter the parent model request",
    );
    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: ["<task-notification>", "E2E_BACKGROUND_AGENT_CHILD_RESULT"],
      },
      launchIndex,
      "background Agent completion notification did not enter the parent model request",
    );

    expect(notificationIndex).toBeGreaterThan(launchIndex);
    await waitForV4AssistantMessageContaining("background-agent-notification-consumed-ok");
    // Bug root cause: V4 completed turn will include the old Agent tool card into the timeline history;
    // The main contract of this case is covered by notification request sequence, independent result round and no synthetic user.
    // No more reliance on the transient expansion state of legacy cards.
    await waitForIdle("session did not return to idle after the background Agent notification");
    await waitForBackgroundResultPresentation({
      assistantMarker: "background-agent-notification-consumed-ok",
      expectedTitle: "Check background",
      failureLabel: "background Agent standalone result turn",
    });
    await assertNoVisibleTaskNotification();

    await browser.refresh();
    await waitForBackgroundResultPresentation({
      assistantMarker: "background-agent-notification-consumed-ok",
      expectedTitle: "Check background",
      failureLabel: "background Agent refresh recovery result turn",
    });
  });

  it("Reuse the same notification/wake link after background Bash is completed", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const capture = await beginBackgroundTelemetryCapture();
    const prompt =
      "E2E_BACKGROUND_BASH: Run a background Bash command and report after notification.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the background Bash prompt was sent",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_BASH");
    await waitForToolCallBlockByToolName("Bash", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_BASH", "Command running in background"],
      },
      requestCountBefore,
      "background Bash launch tool result did not enter the parent model request",
    );
    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_BASH",
          "<task-notification>",
          "<tool-use-id>toolu_e2e_background_bash</tool-use-id>",
          "<status>completed</status>",
        ],
      },
      launchIndex,
      "background Bash completion notification did not enter the parent model request",
    );

    expect(notificationIndex).toBeGreaterThan(launchIndex);
    await waitForV4AssistantMessageContaining("background-bash-notification-consumed-ok");
    await waitForIdle("session did not return to idle after the background Bash notification");
    await waitForBackgroundResultPresentation({
      assistantMarker: "background-bash-notification-consumed-ok",
      expectedTitle: "Print background marker",
      failureLabel: "background Bash standalone result turn",
    });
    // Reason for failure: The completed Bash block is stored in assistant history and waitForToolCallBlock cannot be found.
    // Actively expand history; place it before the "result wheel is closed by default" assertion to test yourself to expand it.
    // The default collapse must be verified before reading the block status.
    const block = await waitForToolCallBlockByToolName("Bash", 30000);
    expect(block.status).not.toBe("running");
    await assertNoVisibleTaskNotification();
    const reports = await waitForConversationReportDelta(capture, {
      message_completion: 2,
    });
    assertMainCompletionAgentCompositions(reports, ["main_only", "main_only"]);
    assertMainCompletionMessageSources(reports, ["chat", "background_task"]);
  });

  it("When the background task is running, the user's normal messages should be sent directly instead of entering the queue.", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const launchPrompt =
      "E2E_BACKGROUND_DIRECT_USER_PROMPT_SETUP: Start a long background Bash command and wait for my next message.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4Prompt(launchPrompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the background direct user prompt setup was sent",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_DIRECT_USER_PROMPT_SETUP");
    await waitForToolCallBlockByToolCallId("toolu_e2e_background_direct_user_prompt_bash", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_DIRECT_USER_PROMPT_SETUP", "Command running in background"],
      },
      requestCountBefore,
      "background direct user prompt setup Bash launch result did not enter the parent model request",
    );
    await waitForV4AssistantMessageContaining("background-direct-user-prompt-launched-ok");
    await waitForIdle(
      "parent session did not return to idle after the background direct user prompt setup",
    );
    await waitForBackgroundTaskControlRow(
      "bash",
      "background direct user prompt bash sleep",
      "background direct user prompt Bash did not appear in the unified background control UI",
    );

    const directPrompt =
      "E2E_BACKGROUND_DIRECT_USER_PROMPT: This message should be sent immediately while the background task is still running. Payload: E2E_BACKGROUND_DIRECT_USER_PROMPT_PAYLOAD.";
    await sendV4Prompt(directPrompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the user message was sent while background was running",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_DIRECT_USER_PROMPT_PAYLOAD");
    const directSnapshot = await getV4ConversationState();
    expect(directSnapshot.queueCount).toBe(0);

    const directPromptIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_DIRECT_USER_PROMPT",
          "E2E_BACKGROUND_DIRECT_USER_PROMPT_PAYLOAD",
        ],
        lastUserMessageIncludes: ["E2E_BACKGROUND_DIRECT_USER_PROMPT_PAYLOAD"],
      },
      launchIndex,
      "the user plain message did not enter the provider request immediately while background was running",
    );

    expect(directPromptIndex).toBeGreaterThan(launchIndex);
    await waitForV4AssistantMessageContaining("background-direct-user-prompt-received-ok");
    await waitForIdle(
      "session did not return to idle after the user plain message response while background was running",
    );
    await waitForBackgroundTaskControlRow(
      "bash",
      "background direct user prompt bash sleep",
      "background Bash control row should not disappear after the user plain message completes",
    );

    await clickStopBackgroundTaskControlRow("bash", "background direct user prompt bash sleep");
    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_DIRECT_USER_PROMPT_SETUP",
          "<task-notification>",
          "<tool-use-id>toolu_e2e_background_direct_user_prompt_bash</tool-use-id>",
          "<status>killed</status>",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      directPromptIndex,
      "background direct user prompt Bash stop notification did not enter the parent model request",
    );

    expect(notificationIndex).toBeGreaterThan(directPromptIndex);
    await waitForV4AssistantMessageContaining("background-direct-user-prompt-bash-stopped-ok");
    await waitForNoBackgroundTaskControlRow(
      "bash",
      "background direct user prompt bash sleep",
      "stopped background direct user prompt Bash is still displayed as running",
    );
    await waitForIdle(
      "session did not return to idle after the background direct user prompt Bash stop notification",
    );
    await assertNoVisibleTaskNotification();
  });

  it("Compact is allowed when the background task is running and main is idle, and the context continues after notification is completed based on compact.", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const prompt =
      "E2E_BACKGROUND_COMPACT_AFTER_IDLE: Start a background Bash, then stay idle while I compact the conversation.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      prompt,
      "E2E_BACKGROUND_COMPACT_AFTER_IDLE",
      "background compact setup prompt was not accepted by the composer",
    );
    await waitForToolCallBlockByToolCallId("toolu_e2e_background_compact_after_idle_bash", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_COMPACT_AFTER_IDLE", "Command running in background"],
      },
      requestCountBefore,
      "background compact Bash launch tool result did not enter the parent model request",
    );
    await waitForV4AssistantMessageContaining("background-compact-launched-ok");
    await waitForIdle("main did not return to idle after the background compact setup");
    await waitForBackgroundTaskControlRow(
      "bash",
      "background compact bash sleep",
      "background compact Bash did not appear in the unified background control UI",
    );

    await sendV4Prompt("/compact");
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after /compact was sent while background was running",
    );
    // Bug root cause: V4 compact row will be updated from running to success in place, quickly replay it
    // started may terminate before WDIO is polled for the first time; completed can also prove that the command has been admitted.
    const compactMarker = await waitForCompactMarkerStatuses(["started", "completed"], "manual");
    expect(compactMarker.inputId).toBeTruthy();
    if (compactMarker.status !== "completed") {
      await waitForCompactMarkerStatus("completed", "manual", compactMarker.inputId);
    }

    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "<task-notification>",
          "E2E_BACKGROUND_COMPACT_SUMMARY_MARKER",
          "toolu_e2e_background_compact_after_idle_bash",
          "<status>completed</status>",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      launchIndex,
      "background compact completion notification did not enter the parent model request based on the compact summary",
    );
    expect(notificationIndex).toBeGreaterThan(launchIndex);
    await waitForV4AssistantMessageContaining("background-compact-notification-consumed-ok");
    await waitForIdle("session did not return to idle after the background compact notification");
    await assertNoVisibleTaskNotification();
  });

  it("The foreground will turn to background after a long-running Bash timeout and be removed from the UI when completed.", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const prompt =
      "E2E_BACKGROUND_AUTO_TIMEOUT_BASH: Run an eligible foreground Bash command that should auto-background on timeout, then report after completion.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      prompt,
      "E2E_BACKGROUND_AUTO_TIMEOUT_BASH",
      "foreground Bash auto-background prompt was not accepted by the composer",
    );
    await waitForToolCallBlockByToolCallId("toolu_e2e_background_auto_timeout_bash", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        // When the foreground Bash times out and switches to the background, the result indicates the timeout and gives the background task ID.
        includes: ["E2E_BACKGROUND_AUTO_TIMEOUT_BASH", "and was moved to the background (ID:"],
      },
      requestCountBefore,
      "foreground Bash timeout did not return a backgrounded tool result",
    );
    await waitForBackgroundTaskControlRow(
      "bash",
      "auto timeout bash sleep",
      "auto-background Bash did not appear in the unified background control UI",
    );

    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_AUTO_TIMEOUT_BASH",
          "<task-notification>",
          "<tool-use-id>toolu_e2e_background_auto_timeout_bash</tool-use-id>",
          "<status>completed</status>",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      launchIndex,
      "auto-background Bash completion notification did not enter the parent model request",
    );

    expect(notificationIndex).toBeGreaterThan(launchIndex);
    await waitForV4AssistantMessageContaining("background-auto-timeout-bash-completed-ok");
    await waitForNoBackgroundTaskControlRow(
      "bash",
      "auto timeout bash sleep",
      "naturally completed auto-background Bash is still displayed as running",
    );
    await waitForIdle("session did not return to idle after the auto-background Bash notification");
    await assertNoVisibleTaskNotification();
  });

  it("explicit background Bash will still complete naturally after exceeding the input timeout and will only be notified once", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const prompt =
      "E2E_BG37_EXPLICIT_TIMEOUT: Start an explicit background Bash whose timeout is shorter than its runtime, then report after completion.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      prompt,
      "E2E_BG37_EXPLICIT_TIMEOUT",
      "BG37 prompt was not accepted by the composer",
    );
    await waitForToolCallBlockByToolCallId("toolu_e2e_bg37_explicit_timeout", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BG37_EXPLICIT_TIMEOUT", "Command running in background"],
      },
      requestCountBefore,
      "BG37 explicit Bash did not return a background task ID",
    );
    const launchResult = await getLatestUpstreamToolResultByToolCallId(
      "toolu_e2e_bg37_explicit_timeout",
    );
    const outputPath = /Output is being written to: (.+?)\. You will be notified/u.exec(
      launchResult?.content ?? "",
    )?.[1];
    expect(outputPath).toBeTruthy();
    // Root cause regression: background launch success cannot replace real-time placement evidence; the same path is read before DONE.
    const runningOutput = await readFile(outputPath!, "utf8");
    expect(runningOutput).toContain("E2E_BG37_STARTED");
    expect(runningOutput).not.toContain("E2E_BG37_DONE");
    await waitForBackgroundTaskControlRow(
      "bash",
      "BG37 explicit timeout bash",
      "BG37 explicit Bash did not appear in the background control UI",
    );
    await browser.pause(100);
    await waitForBackgroundTaskControlRow(
      "bash",
      "BG37 explicit timeout bash",
      "BG37 explicit Bash should not be terminated after crossing the input timeout",
    );

    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BG37_EXPLICIT_TIMEOUT",
          "<task-notification>",
          "<tool-use-id>toolu_e2e_bg37_explicit_timeout</tool-use-id>",
          "<status>completed</status>",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      launchIndex,
      "BG37 explicit Bash completion notification did not enter the parent model request",
    );
    await waitForV4AssistantMessageContaining("bg37-explicit-timeout-completed-ok");
    expect(
      await countUpstreamRequests(
        {
          includes: [
            "<task-notification>",
            "<tool-use-id>toolu_e2e_bg37_explicit_timeout</tool-use-id>",
          ],
        },
        { afterIndex: launchIndex },
      ),
    ).toBe(1);
    expect(notificationIndex).toBeGreaterThan(launchIndex);
    await waitForNoBackgroundTaskControlRow(
      "bash",
      "BG37 explicit timeout bash",
      "BG37 completed Bash is still displayed as running",
    );
    await waitForIdle("session did not return to idle after the BG37 completion notification");
    const completedOutput = await readFile(outputPath!, "utf8");
    expect(completedOutput).toContain("E2E_BG37_STARTED");
    expect(completedOutput).toContain("E2E_BG37_DONE");
  });

  it("Stopping parent turn after explicit Bash commit will not terminate the background process", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await rm(BG38_STARTED_FILE, { force: true }).catch(() => undefined);
    await startNewBackgroundDraft();
    const prompt =
      "E2E_BG38_PARENT_ABORT: Start an explicit background Bash, keep the parent turn running, and let me stop that turn after the task starts.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      prompt,
      "E2E_BG38_PARENT_ABORT",
      "BG38 prompt was not accepted by the composer",
    );
    await waitForToolCallBlockByToolCallId("toolu_e2e_bg38_parent_abort", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BG38_PARENT_ABORT", "Command running in background"],
      },
      requestCountBefore,
      "BG38 explicit Bash did not complete the background commit",
    );
    await waitForBackgroundTaskControlRow(
      "bash",
      "BG38 parent abort bash",
      "BG38 committed Bash did not appear in the background control UI",
    );
    let startedMarker = "";
    await browser.waitUntil(
      async () => {
        startedMarker = await readFile(BG38_STARTED_FILE, "utf-8").catch(() => "");
        return startedMarker.includes("E2E_BG38_STARTED");
      },
      {
        timeout: 30000,
        timeoutMsg: `BG38 Bash did not write the started marker; latest=${startedMarker}`,
      },
    );
    await waitForMainLoading("BG38 parent turn did not stay running before stop");
    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming",
      "BG38 parent turn did not exit streaming after stop",
      30000,
    );
    await waitForBackgroundTaskControlRow(
      "bash",
      "BG38 parent abort bash",
      "background control row should not disappear after the BG38 parent turn stop",
    );

    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BG38_PARENT_ABORT",
          "<task-notification>",
          "<tool-use-id>toolu_e2e_bg38_parent_abort</tool-use-id>",
          "<status>completed</status>",
          "E2E_BG38_DONE",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      launchIndex,
      "Bash did not complete naturally after the BG38 parent abort",
    );
    await waitForV4AssistantMessageContaining("bg38-parent-abort-background-completed-ok");
    expect(
      await countUpstreamRequests(
        {
          includes: [
            "<task-notification>",
            "<tool-use-id>toolu_e2e_bg38_parent_abort</tool-use-id>",
          ],
        },
        { afterIndex: launchIndex },
      ),
    ).toBe(1);
    expect(notificationIndex).toBeGreaterThan(launchIndex);
    await waitForNoBackgroundTaskControlRow(
      "bash",
      "BG38 parent abort bash",
      "BG38 completed Bash left an orphan control row",
    );
    await waitForIdle("session did not return to idle after the BG38 completion notification");
  });

  it("The foreground Bash whose first token is sleep will not switch to background after timeout.", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const prompt =
      "E2E_BG39_SLEEP_HARD_TIMEOUT: Run a foreground Bash whose first raw token is sleep with a timeout shorter than its runtime.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      prompt,
      "E2E_BG39_SLEEP_HARD_TIMEOUT",
      "BG39 prompt was not accepted by the composer",
    );
    await waitForToolCallBlockByToolCallId("toolu_e2e_bg39_sleep_timeout", 60000);
    await respondToBackgroundBlockers();

    const completionIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BG39_SLEEP_HARD_TIMEOUT", "Command timed out after 0s"],
        excludes: ["Command running in background"],
      },
      requestCountBefore,
      "BG39 sleep Bash did not return a foreground timeout result",
    );
    // Hard timeouts are projected as failure results: Exit code 143 and timeout line, without interrupt flag; 50ms rounded down to 0s.
    const timeoutResult = await getLatestUpstreamToolResultByToolCallId(
      "toolu_e2e_bg39_sleep_timeout",
    );
    expect(timeoutResult?.isError).toBe(true);
    expect(timeoutResult?.content).toBe("Exit code 143\nCommand timed out after 0s");
    await waitForV4AssistantMessageContaining("bg39-sleep-hard-timeout-ok");
    await browser.pause(500);
    expect(
      await countUpstreamRequests(
        {
          includes: [
            "<task-notification>",
            "<tool-use-id>toolu_e2e_bg39_sleep_timeout</tool-use-id>",
          ],
        },
        { afterIndex: completionIndex },
      ),
    ).toBe(0);
    await waitForNoBackgroundTaskControlRow(
      "bash",
      "BG39 sleep hard timeout",
      "BG39 sleep Bash should not generate a background control row",
    );
    await waitForIdle("session did not return to idle after the BG39 foreground timeout");
  });

  it("Ordinary foreground is long and the bottom loading is still displayed during Bash running.", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await rm(BG14_PREVIEW_RELEASE_FILE, { force: true });
    await startNewBackgroundDraft();
    const prompt =
      "E2E_FOREGROUND_LONG_BASH_LOADING: Run a normal foreground Bash command long enough to show loading, then report after completion.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      prompt,
      "E2E_FOREGROUND_LONG_BASH_LOADING",
      "foreground long Bash loading prompt was not accepted by the composer",
    );
    await waitForToolCallBlockByToolCallId("toolu_e2e_foreground_long_bash_loading", 60000);
    await respondToBackgroundBlockers();
    await waitForMainLoading(
      "bottom loading should be displayed while an ordinary foreground long Bash is running",
    );

    try {
      const trigger = await $(
        '[data-testid="tool-summary-trigger-toolu_e2e_foreground_long_bash_loading"]',
      );
      if ((await trigger.getAttribute("aria-expanded")) === "true") await trigger.click();
      await browser.waitUntil(
        async () => !(await $('[data-testid^="bash-output-preview-"]').isExisting()),
        { timeout: 5000, timeoutMsg: "collapsed Bash should not render running output" },
      );
      await trigger.click();
      await browser.waitUntil(
        async () => {
          const preview = await $('[data-testid="bash-output-preview-full"]');
          return (
            (await preview.isDisplayed()) && (await preview.getText()).includes("progress-line-30")
          );
        },
        { timeout: 10000, timeoutMsg: "Bash expanded preview did not show the long text" },
      );
      const full = await $('[data-testid="bash-output-preview-full"]');
      expect(await full.getText()).toContain("progress-line-30");
      expect(await full.getText()).toContain("progress-line-120");
      // The shared renderer keeps preview line wrapping, and long output cannot use the single-line truncation style.
      expect(
        await browser.execute(() => {
          const node = document.querySelector('[data-testid="bash-output-preview-full"]');
          return node instanceof HTMLElement && getComputedStyle(node).whiteSpace === "pre-wrap";
        }),
      ).toBe(true);
    } finally {
      await writeFile(BG14_PREVIEW_RELEASE_FILE, "release");
    }

    const completionIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_FOREGROUND_LONG_BASH_LOADING", "<persisted-output>"],
      },
      requestCountBefore,
      "tool result after the foreground long Bash completed did not enter the parent model request",
    );

    expect(completionIndex).toBeGreaterThan(requestCountBefore);
    await waitForV4AssistantMessageContaining("foreground-long-bash-loading-completed-ok");
    await waitForIdle("session did not return to idle after the foreground long Bash completed");
    expect(await $('[data-testid="bash-output-preview-full"]').isExisting()).toBe(false);
    // After the turn is completed, the tool will enter the collapsed assistant history; first press the product entry to re-expand the history, and then expand the tool card.
    await expandToolCallDetails("toolu_e2e_foreground_long_bash_loading");
    // The history expansion animation will first mount the node and then display the text, waiting for the actual output, and the file entry will no longer be displayed in the foreground.
    const result = await $('[data-testid="bash-result-output"]');
    await browser.waitUntil(
      async () =>
        (await result.isDisplayed()) && (await result.getText()).includes("progress-line-1"),
      { timeout: 10000, timeoutMsg: "Bash terminal header body was not displayed" },
    );
    expect(await $('[data-testid="bash-output-notice"]').isExisting()).toBe(false);
    expect(await $('[data-testid="bash-output-file"]').isExisting()).toBe(false);
    expect(await result.getText()).not.toContain("E2E_FOREGROUND_LONG_BASH_DONE");
    expect(await result.getText()).not.toContain("<persisted-output>");
    // The provider maintains the original small summary and full file contract, and the Desktop only displays the header body of Bash.
    const modelResult = await getLatestUpstreamToolResultByToolCallId(
      "toolu_e2e_foreground_long_bash_loading",
    );
    expect(modelResult?.content).toContain("<persisted-output>");
    expect(modelResult?.content).not.toContain("E2E_FOREGROUND_LONG_BASH_DONE");
    const outputPath = modelResult?.content.match(/Full output saved to: ([^\n]+)/)?.[1];
    if (!outputPath) throw new Error("Bash provider result is missing the retained output path");
    const output = await readFile(outputPath, "utf8");
    expect(Buffer.byteLength(output)).toBeGreaterThan(30000);
    expect(output).toContain("E2E_FOREGROUND_LONG_BASH_DONE");
  });

  it("background Bash can be stopped from the unified background control UI", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const prompt =
      "E2E_BACKGROUND_CANCEL_BASH: Start a long background Bash command, wait for it to be stopped, then report the stop notification.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      prompt,
      "E2E_BACKGROUND_CANCEL_BASH",
      "background Bash cancel prompt was not accepted by the composer",
    );
    await waitForToolCallBlockByToolCallId("toolu_e2e_background_cancel_bash", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_CANCEL_BASH", "Command running in background"],
      },
      requestCountBefore,
      "background Bash cancel launch tool result did not enter the parent model request",
    );
    await openV4ComposerRunningBackgroundWorks();
    await waitForBackgroundTaskControlRow(
      "bash",
      "background cancel bash process tree",
      "background Bash did not appear in the unified background control UI",
    );

    const [launcherPid, workerPid] = await Promise.all([
      waitForRunningPidFile(BG08_LAUNCHER_PID_FILE, "BG08 launcher"),
      waitForRunningPidFile(BG08_WORKER_PID_FILE, "BG08 worker"),
    ]);
    let rootPid: number | null = null;
    if (process.platform !== "win32") {
      rootPid = await waitForRunningPidFile(BG08_ROOT_PID_FILE, "BG08 root Bash");
      const [rootProcessGroupId, launcherProcessGroupId, workerProcessGroupId] = await Promise.all([
        readPosixProcessGroupId(rootPid),
        readPosixProcessGroupId(launcherPid),
        readPosixProcessGroupId(workerPid),
      ]);
      // Bug root cause: Bash job control will put the launcher/worker into a PGID outside the root shell;
      // Here we only verify the success of the actual construction to avoid false positives caused by tree-killing regression caused by ordinary processes in the same group.
      expect(launcherProcessGroupId).not.toBe(rootProcessGroupId);
      expect(workerProcessGroupId).toBe(launcherProcessGroupId);
    }

    await clickStopBackgroundTaskControlRow("bash", "background cancel bash process tree");

    await waitForV4AssistantMessageContaining("background-cancel-bash-launched-ok");
    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_CANCEL_BASH",
          "<task-notification>",
          "<tool-use-id>toolu_e2e_background_cancel_bash</tool-use-id>",
          "<status>killed</status>",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      launchIndex,
      "background Bash stop notification did not enter the parent model request",
    );

    expect(notificationIndex).toBeGreaterThan(launchIndex);
    await waitForV4AssistantMessageContaining("background-cancel-bash-stopped-ok");
    await waitForNoBackgroundTaskControlRow(
      "bash",
      "background cancel bash process tree",
      "stopped background Bash is still displayed as running",
    );
    await Promise.all([
      rootPid === null ? Promise.resolve() : waitForProcessExit(rootPid, "BG08 root Bash"),
      waitForProcessExit(launcherPid, "BG08 launcher"),
      waitForProcessExit(workerPid, "BG08 worker"),
    ]);
    await waitForIdle("session did not return to idle after the background Bash stop notification");
    await assertNoVisibleTaskNotification();
  });

  it("The background agent can be stopped from the unified background control UI", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const prompt =
      "E2E_BACKGROUND_CANCEL_AGENT: Start a long background Agent and stop it from the background control UI.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      prompt,
      "E2E_BACKGROUND_CANCEL_AGENT",
      "background Agent cancel prompt was not accepted by the composer",
    );
    await waitForToolCallBlockByToolCallId("toolu_e2e_background_cancel_agent", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_CANCEL_AGENT", "Async agent launched successfully"],
      },
      requestCountBefore,
      "background Agent cancel launch tool result did not enter the parent model request",
    );
    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E background cancel agent",
      "background Agent did not appear in the unified background control UI",
    );

    await clickStopBackgroundTaskControlRow("agent", "E2E background cancel agent");

    await waitForV4AssistantMessageContaining("background-cancel-agent-launched-ok");
    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_CANCEL_AGENT",
          "<task-notification>",
          "<tool-use-id>toolu_e2e_background_cancel_agent</tool-use-id>",
          // The stop status word is killed, and the summary indicates that it was stopped by the user.
          "<status>killed</status>",
          "was stopped by user</summary>",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      launchIndex,
      "background Agent stop notification did not enter the parent model request",
    );

    expect(notificationIndex).toBeGreaterThan(launchIndex);
    await waitForV4AssistantMessageContaining("background-cancel-agent-stopped-ok");
    await waitForNoBackgroundTaskControlRow(
      "agent",
      "E2E background cancel agent",
      "stopped background Agent is still displayed as running",
    );
    await waitForIdle(
      "session did not return to idle after the background Agent stop notification",
    );
    await assertNoVisibleTaskNotification();
  });

  it("TaskStop tool reuses the same notification link when stopping the background Agent", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const prompt =
      "E2E_BACKGROUND_TASKSTOP_AGENT: Start a background Agent, then use TaskStop on its task id and report after the stop notification.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      prompt,
      "E2E_BACKGROUND_TASKSTOP_AGENT",
      "TaskStop background Agent prompt was not accepted by the composer",
    );
    await waitForToolCallBlockByToolCallId("toolu_e2e_background_taskstop_agent", 60000);
    await respondToBackgroundBlockers();

    const taskStopIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_TASKSTOP_AGENT",
          "Async agent launched successfully",
          "agentId: agent_",
          "TaskStop",
        ],
      },
      requestCountBefore,
      "parent model did not call TaskStop after the background Agent launch",
    );
    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_TASKSTOP_AGENT",
          "Successfully stopped task:",
          "<task-notification>",
          "<tool-use-id>toolu_e2e_background_taskstop_agent</tool-use-id>",
          // The model was stopped with TaskStop: summary indicates that it was stopped by PixCode.
          "<status>killed</status>",
          "was stopped by PixCode</summary>",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      taskStopIndex,
      "background Agent stop notification did not enter the parent model request after TaskStop",
    );

    expect(notificationIndex).toBeGreaterThan(taskStopIndex);
    await waitForV4AssistantMessageContaining("background-taskstop-agent-stopped-ok");
    await waitForIdle(
      "session did not return to idle after the TaskStop background Agent notification",
    );
    await assertNoVisibleTaskNotification();
  });

  it("background notification will be merged before the next round of model requests in the active tool-loop", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const prompt =
      "E2E_BACKGROUND_ACTIVE_LOOP_BASH: Start a quick background Bash and keep the tool loop active until it can report completion.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      prompt,
      "E2E_BACKGROUND_ACTIVE_LOOP_BASH",
      "active-loop background Bash prompt was not accepted by the composer",
    );
    await waitForToolCallBlockByToolCallId("toolu_e2e_background_active_loop_bash_bg", 60000);
    await waitForToolCallBlockByToolCallId("toolu_e2e_background_active_loop_bash_wait", 60000);
    await respondToBackgroundBlockers();
    await respondToBackgroundBlockers();

    const activeLoopIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_ACTIVE_LOOP_BASH",
          "E2E_BACKGROUND_ACTIVE_LOOP_WAIT_DONE",
          "<task-notification>",
          "<tool-use-id>toolu_e2e_background_active_loop_bash_bg</tool-use-id>",
          "<status>completed</status>",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      requestCountBefore,
      "active-loop follow-up model request did not contain both the Bash tool result and the task-notification",
    );

    expect(activeLoopIndex).toBeGreaterThan(requestCountBefore);
    expect(
      await countUpstreamRequests(
        {
          includes: ["E2E_BACKGROUND_ACTIVE_LOOP_BASH", "toolu_e2e_background_active_loop_bash_bg"],
          lastUserMessageExcludes: ["<task-notification>"],
        },
        { afterIndex: requestCountBefore },
      ),
    ).toBe(0);
    expect(
      await countUpstreamRequests(
        {
          includes: [
            "<task-notification>",
            "<tool-use-id>toolu_e2e_background_active_loop_bash_bg</tool-use-id>",
          ],
          lastUserMessageIncludes: ["<task-notification>"],
        },
        { afterIndex: requestCountBefore },
      ),
    ).toBe(1);
    await waitForV4AssistantMessageContaining("background-active-loop-notification-consumed-ok");
    await waitForIdle(
      "session did not return to idle after the active-loop background notification",
    );
    await assertNoVisibleTaskNotification();
    await assertForkAfterBackgroundNotification("background-active-loop-notification-consumed-ok");
  });

  it("goal verifier will wait for the background notification to be consumed before verifying", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const goal =
      '/goal E2E_BACKGROUND_GOAL: Finish only after consuming the background agent result and then reply with "upstream-e2e-ok".';
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4Prompt(goal);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the background goal /goal was sent",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_GOAL");
    await waitForToolCallBlockByToolName("Agent", 60000);
    await respondToBackgroundBlockers();

    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: ["<task-notification>", "E2E_BACKGROUND_GOAL_CHILD_RESULT"],
      },
      requestCountBefore,
      "goal background Agent completion notification did not enter the parent model request",
    );
    await waitForV4AssistantMessageContaining("E2E_BACKGROUND_GOAL_NOTIFICATION_CONSUMED");
    const verifierIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_GOAL", "Verify whether the active session goal"],
      },
      notificationIndex,
      "goal verifier was not triggered after the background notification",
    );

    expect(verifierIndex).toBeGreaterThan(notificationIndex);
    expect(
      await countUpstreamRequests(
        {
          includes: ["E2E_BACKGROUND_GOAL", "Verify whether the active session goal"],
        },
        { beforeIndex: notificationIndex },
      ),
    ).toBe(0);
    await waitForV4ConversationState(
      // Bug root cause: The old chat root node projects the verified target as complete, which is used by the V4 status panel
      // verified expresses the same final state; the verification use case must be compatible with both sets of display contracts.
      (snapshot) => snapshot.targetStatus === "complete" || snapshot.targetStatus === "verified",
      "background goal verifier did not mark the target as complete/verified",
      90000,
    );
    await assertNoVisibleTaskNotification();
  });

  it("Running background Agent can receive steer messages through SendMessage", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const prompt =
      "E2E_BACKGROUND_SEND_MESSAGE: Launch a background agent, then send it a coordinator message while it is still running.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the background SendMessage prompt was sent",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_SEND_MESSAGE");
    await waitForToolCallBlockByToolName("Agent", 60000);
    await respondToBackgroundBlockers();

    // The child prompt does not write out the payload: the child only receives the message, and the payload can only appear once in the child request.
    const sendMessageIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_SEND_MESSAGE",
          "Async agent launched successfully",
          "agentId: agent_",
        ],
        excludes: ["sent to its active turn"],
      },
      requestCountBefore,
      "parent model did not call SendMessage after the background Agent launch",
    );
    const sendMessageResultIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_SEND_MESSAGE",
          "E2E_BACKGROUND_SEND_MESSAGE_PAYLOAD",
          "sent to its active turn",
        ],
      },
      sendMessageIndex,
      "background Agent SendMessage tool result did not enter the parent model request",
    );
    const coordinatorQuery = {
      includes: ["E2E_BACKGROUND_SEND_MESSAGE_CHILD_BASH_DONE"],
      lastUserMessageIncludes: [
        "The coordinator sent a message while you were working:",
        "E2E_BACKGROUND_SEND_MESSAGE_PAYLOAD",
      ],
    };
    // Accept the real wire; the old debug file checks both the request and the response and relies on retention, which is not a stable provider contract.
    await waitForFirstRequestIndex(
      coordinatorQuery,
      requestCountBefore - 1,
      "running child did not receive the coordinator prompt",
    );
    const coordinatorEvidence = await getUpstreamRequestEvidence(coordinatorQuery, {
      afterIndex: requestCountBefore - 1,
    });
    await assertIncomingMessage(coordinatorEvidence[0]!.requestJson, {
      presentation: "coordinator_steer",
      marker: "E2E_BACKGROUND_SEND_MESSAGE_PAYLOAD",
      role: "user",
      // summary is only used for UI preview, child only receives message.
      body: "E2E_BACKGROUND_SEND_MESSAGE_PAYLOAD",
    });
    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: ["<task-notification>", "E2E_BACKGROUND_SEND_MESSAGE_CHILD_RECEIVED"],
      },
      sendMessageResultIndex,
      "background Agent completion notification did not enter the parent model request after SendMessage",
    );

    expect(sendMessageIndex).toBeGreaterThan(requestCountBefore);
    expect(sendMessageResultIndex).toBeGreaterThan(sendMessageIndex);
    expect(notificationIndex).toBeGreaterThan(sendMessageResultIndex);
    await waitForIdle(
      "session did not return to idle after the background SendMessage notification",
    );
    await assertNoVisibleTaskNotification();
  });

  it("When the foreground subagent runs the child tool, main will still display the bottom loading", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const capture = await beginBackgroundTelemetryCapture();
    const prompt =
      "E2E_FOREGROUND_AGENT_CHILD_TOOL_STREAMING_STATUS: Launch a foreground agent that runs a visible child Bash tool while the parent conversation is still running.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the foreground child tool streaming prompt was sent",
    );
    await waitForV4UserMessageContaining("E2E_FOREGROUND_AGENT_CHILD_TOOL_STREAMING_STATUS");
    await waitForToolCallBlockByToolCallId("toolu_e2e_foreground_child_tool_agent", 60000);
    await respondToBackgroundBlockers();

    // Bug root cause: V4 explicitly leaves the child tool history in the child conversation topic.
    // The parent timeline only holds Agent facts; main loading should be maintained by the foreground parent Agent lifecycle.
    await waitForMainLoading(
      "main bottom loading should remain while a foreground subagent runs a child tool",
    );
    await assertNoMainToolCallById(
      "toolu_e2e_foreground_child_tool_bash",
      "foreground child Bash should not be mirrored into a main timeline tool row",
    );

    const completionIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_FOREGROUND_AGENT_CHILD_TOOL_STREAMING_STATUS",
          "E2E_FOREGROUND_AGENT_CHILD_TOOL_DONE",
        ],
      },
      requestCountBefore,
      "foreground child tool Agent completion did not enter the parent model request",
    );

    expect(completionIndex).toBeGreaterThan(requestCountBefore);
    await waitForV4AssistantMessageContaining("foreground-agent-child-tool-streaming-completed-ok");
    await waitForIdle(
      "session did not return to idle after the foreground child tool Agent completion",
    );
    const reports = await waitForConversationReportDelta(capture, {
      agent_step: 1,
      message_completion: 1,
    });
    assertMainCompletionAgentCompositions(reports, ["main_plus_fg"]);
    assertMainCompletionMessageSources(reports, ["chat"]);
  });

  it("The same main turn consumes the results of foreground and background subagent at the same time", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    await rm(BACKGROUND_MIXED_FOREGROUND_RELEASE_FILE, { force: true });
    const capture = await beginBackgroundTelemetryCapture();
    const prompt =
      "E2E_AGENT_COMPOSITION_MIXED: Launch one foreground Agent and one background Agent, then summarize both results.";
    const requestCountBefore = await getUpstreamRequestRecordCount();

    try {
      await sendV4Prompt(prompt);
      await waitForV4ComposerText(
        "",
        "composer input was not cleared after the mixed agent composition prompt was sent",
      );
      await waitForV4UserMessageContaining("E2E_AGENT_COMPOSITION_MIXED");
      await waitForToolCallBlockByToolCallId("toolu_e2e_composition_mixed_foreground", 60000);
      await waitForToolCallBlockByToolCallId("toolu_e2e_composition_mixed_background", 60000);
      await browser.waitUntil(
        async () => {
          const evidence = await getUpstreamRequestEvidence(
            {
              lastUserMessageIncludes: ["E2E_AGENT_COMPOSITION_MIXED_FOREGROUND_CHILD"],
            },
            { afterIndex: requestCountBefore },
          );
          return evidence.some(
            (record) =>
              record.fixtureId === "upstream-agent-composition-mixed-foreground-child" &&
              record.status === "complete",
          );
        },
        {
          timeout: 45000,
          timeoutMsg: "mixed agent composition foreground child did not enter the Bash barrier",
        },
      );
      await respondToBackgroundBlockers();

      await browser.waitUntil(
        async () => {
          const evidence = await getUpstreamRequestEvidence(
            {
              lastUserMessageIncludes: ["E2E_AGENT_COMPOSITION_MIXED_BACKGROUND_CHILD"],
            },
            { afterIndex: requestCountBefore },
          );
          return evidence.some(
            (record) =>
              record.fixtureId === "upstream-agent-composition-mixed-background-child" &&
              record.status === "complete",
          );
        },
        {
          timeout: 45000,
          timeoutMsg:
            "mixed agent composition background child did not complete the provider response",
        },
      );
      await writeFile(BACKGROUND_MIXED_FOREGROUND_RELEASE_FILE, "release\n", "utf-8");

      const mixedRequestIndex = await waitForFirstRequestIndex(
        {
          includes: [
            "E2E_AGENT_COMPOSITION_MIXED_FOREGROUND_DONE",
            "E2E_AGENT_COMPOSITION_MIXED_BACKGROUND_DONE",
            "<task-notification>",
          ],
          lastUserMessageIncludes: [
            "<task-notification>",
            "E2E_AGENT_COMPOSITION_MIXED_FOREGROUND_DONE",
          ],
        },
        requestCountBefore,
        "mixed agent composition did not consume foreground and background results in the same main request",
      );
      expect(mixedRequestIndex).toBeGreaterThan(requestCountBefore);

      await waitForV4AssistantMessageContaining("agent-composition-mixed-completed-ok");
      await waitForIdle("session did not return to idle after mixed agent composition settled");
      const reports = await waitForConversationReportDelta(capture, {
        agent_step: 1,
        message_completion: 1,
      });
      assertMainCompletionAgentCompositions(reports, ["main_plus_fg_bg"]);
      assertMainCompletionMessageSources(reports, ["chat"]);
    } finally {
      await writeFile(BACKGROUND_MIXED_FOREGROUND_RELEASE_FILE, "release\n", "utf-8").catch(
        () => undefined,
      );
    }
  });

  it("The child tool of the background subagent only stays in the child conversation, and the idle main does not display the bottom loading", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const capture = await beginBackgroundTelemetryCapture();
    await rm(BACKGROUND_CHILD_TOOL_IDLE_RELEASE_FILE, { force: true });
    const prompt =
      "E2E_BACKGROUND_AGENT_CHILD_TOOL_IDLE_STATUS: Launch a background agent that runs a visible child Bash tool while the parent conversation is idle.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the background child tool idle prompt was sent",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_AGENT_CHILD_TOOL_IDLE_STATUS");
    await waitForToolCallBlockByToolCallId("toolu_e2e_background_idle_child_tool_agent", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_AGENT_CHILD_TOOL_IDLE_STATUS",
          "Async agent launched successfully",
        ],
      },
      requestCountBefore,
      "background child tool idle Agent launch tool result did not enter the parent model request",
    );
    await waitForV4AssistantMessageContaining("background-agent-child-tool-idle-launched-ok");
    await waitForIdle(
      "parent session did not return to idle first after the background child tool idle launch",
    );
    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E background child tool idle",
      "background child tool idle Agent did not appear in the unified background control UI",
    );
    await assertNoMainToolCallById(
      "toolu_e2e_background_idle_child_tool_bash",
      "background child Bash should not be mirrored into a main timeline tool row",
    );
    await assertNoMainFakeLoading(
      "background subagent child tool update should not make the idle main show bottom loading",
    );
    await writeFile(BACKGROUND_CHILD_TOOL_IDLE_RELEASE_FILE, "release\n", "utf-8");

    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: ["<task-notification>", "E2E_BACKGROUND_AGENT_CHILD_TOOL_IDLE_DONE"],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      launchIndex,
      "background child tool idle Agent completion notification did not enter the parent model request",
    );

    expect(notificationIndex).toBeGreaterThan(launchIndex);
    await waitForV4AssistantMessageContaining(
      "background-agent-child-tool-idle-notification-consumed-ok",
    );
    await waitForIdle(
      "session did not return to idle after the background child tool idle notification",
    );
    const { eventReport: reports } = await checkpointConversationTelemetryCase(capture, {
      caseId: "BG13-token-identity",
      minimumReportInventory: { agent_step: 1, message_completion: 2 },
      minimumArmsInventory: {},
      proof: ["child Bash + Agent usage owner", "new UUID v7 wake message"],
    });
    assertBackgroundToolStepTelemetry(reports, "toolu_e2e_background_idle_child_tool_bash");
    assertMainCompletionAgentCompositions(reports, ["main_only", "main_plus_bg"]);
    assertMainCompletionMessageSources(reports, ["chat", "background_subagent"]);
    await assertNoVisibleTaskNotification();
  });

  it("The child tool of the background subagent does not pollute the subsequent main reply and the original Agent control identity is stable", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const capture = await beginBackgroundTelemetryCapture();
    const prompt =
      "E2E_BACKGROUND_CHILD_TOOL_PARENT_ANCHOR: Launch a background agent whose child tool update arrives after my next main prompt has completed.";
    const followUpPrompt =
      "E2E_BACKGROUND_CHILD_TOOL_PARENT_ANCHOR_FOLLOWUP: This main prompt should complete before the background child Bash update arrives.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await rm(BACKGROUND_PARENT_ANCHOR_RELEASE_FILE, { force: true });

    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the background parent anchor prompt was sent",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_CHILD_TOOL_PARENT_ANCHOR");
    await waitForToolCallBlockByToolCallId("toolu_e2e_background_parent_anchor_agent", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_CHILD_TOOL_PARENT_ANCHOR", "Async agent launched successfully"],
      },
      requestCountBefore,
      "background parent anchor Agent launch tool result did not enter the parent model request",
    );
    await waitForV4AssistantMessageContaining("background-child-tool-parent-anchor-launched-ok");
    await waitForIdle(
      "parent session did not return to idle first after the background parent anchor launch",
    );
    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E background child tool parent anchor",
      "background parent anchor Agent did not appear in the unified background control UI",
    );

    await sendV4Prompt(followUpPrompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the background parent anchor follow-up was sent",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_CHILD_TOOL_PARENT_ANCHOR_FOLLOWUP");
    const followUpIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_CHILD_TOOL_PARENT_ANCHOR_FOLLOWUP"],
        lastUserMessageIncludes: ["E2E_BACKGROUND_CHILD_TOOL_PARENT_ANCHOR_FOLLOWUP"],
      },
      launchIndex,
      "background parent anchor follow-up did not enter the provider request immediately",
    );
    expect(followUpIndex).toBeGreaterThan(launchIndex);
    await waitForV4AssistantMessageContaining(
      "background-child-tool-parent-anchor-main-followup-ok",
    );

    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E background child tool parent anchor",
      "the original Agent control identity was not retained after the background child tool arrived",
    );
    await assertNoMainToolCallById(
      "toolu_e2e_background_parent_anchor_child_bash",
      "background child Bash should not pollute the subsequent main timeline",
    );
    await writeFile(BACKGROUND_PARENT_ANCHOR_RELEASE_FILE, "release\n", "utf-8");
    await respondToBackgroundBlockers();

    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: ["<task-notification>", "E2E_BACKGROUND_CHILD_TOOL_PARENT_ANCHOR_CHILD_DONE"],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      followUpIndex,
      "background parent anchor Agent completion notification did not enter the parent model request",
    );

    expect(notificationIndex).toBeGreaterThan(followUpIndex);
    await waitForV4AssistantMessageContaining(
      "background-child-tool-parent-anchor-notification-consumed-ok",
    );
    await waitForIdle(
      "session did not return to idle after the background parent anchor notification",
    );
    const { eventReport: reports } = await checkpointConversationTelemetryCase(capture, {
      caseId: "BG18-token-identity",
      minimumReportInventory: { agent_step: 1, message_completion: 3 },
      minimumArmsInventory: {},
      proof: [
        "child usage retains original launch identity after follow-up",
        "new UUID v7 wake message",
      ],
    });
    assertBackgroundToolStepTelemetry(reports, "toolu_e2e_background_parent_anchor_child_bash");
    assertMainCompletionAgentCompositions(reports, ["main_only", "main_only", "main_plus_bg"]);
    assertMainCompletionMessageSources(reports, ["chat", "chat", "background_subagent"]);
    await assertNoVisibleTaskNotification();
  });

  it("The background subagent completed during session switching should retain the description of the parent agent and close it after switching back.", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const prompt =
      "E2E_BACKGROUND_CHILD_TOOL_SESSION_SWITCH: Launch a background agent whose child Bash completes while I am viewing another session.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await rm(BG21_RELEASE_FILE, { force: true });

    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the background session switch prompt was sent",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_CHILD_TOOL_SESSION_SWITCH");
    await waitForToolCallBlockByToolCallId("toolu_e2e_background_session_switch_agent", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_CHILD_TOOL_SESSION_SWITCH", "Async agent launched successfully"],
      },
      requestCountBefore,
      "background session switch Agent launch tool result did not enter the parent model request",
    );
    await waitForV4AssistantMessageContaining("background-session-switch-launched-ok");
    const sessionSwitchSnapshot = await waitForIdle(
      "parent session did not return to idle first after the background session switch launch",
    );
    const sourceTaskId = sessionSwitchSnapshot.taskId;
    if (!sourceTaskId) {
      throw new Error(
        `background session switch is missing source taskId: ${JSON.stringify(sessionSwitchSnapshot)}`,
      );
    }

    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E background session switch child tool",
      "background session switch Agent did not appear in the unified background control UI",
    );
    await assertNoMainToolCallById(
      "toolu_e2e_background_session_switch_child_bash",
      "background session switch child Bash should not enter the main timeline",
    );

    await startNewBackgroundDraft();
    await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === null && snapshot.sessionId === null,
      "background session switch did not switch to the new draft task",
      30000,
    );
    await writeFile(BG21_RELEASE_FILE, "release\n", "utf-8");

    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: ["<task-notification>", "E2E_BACKGROUND_CHILD_TOOL_SESSION_SWITCH_CHILD_DONE"],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      launchIndex,
      "background session switch Agent completion notification did not enter the parent model request",
    );
    expect(notificationIndex).toBeGreaterThan(launchIndex);

    await selectV4TaskById(sourceTaskId);
    await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === sourceTaskId,
      "chat root did not return to the original task after the background session switch switched back",
      30000,
    );
    await waitForV4AssistantMessageContaining("background-session-switch-notification-consumed-ok");
    await waitForIdle(
      "session did not return to idle after the background session switch notification",
    );
    await waitForNoBackgroundTaskControlRow(
      "agent",
      "E2E background session switch child tool",
      "parent Agent control did not settle after switching back in background session switch",
    );
    // Bug root cause: V4 final state Agent facts are carried by timeline/subagent row and are no longer written back to legacy
    // renderer ToolCallBlock; the closing port after switching back should verify that the current V4 timeline and control disappear.
    await waitForV4TimelineContaining("E2E background session switch child tool", 60000);
    expect((await getV4PaneSnapshot()).timelineText).not.toContain("Unknown");
    await assertNoMainToolCallById(
      "toolu_e2e_background_session_switch_child_bash",
      "background session switch should not revive the child Bash as a main row after switching back",
    );
    await assertNoVisibleTaskNotification();
  });

  it("When switching back to the session, the background subagent is still running, and the parent Agent status should continue to be closed later.", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const prompt =
      "E2E_BACKGROUND_CHILD_TOOL_SWITCH_BACK_RUNNING: Launch a background agent whose child Bash is still running when I switch back.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await rm(BACKGROUND_SWITCH_BACK_RELEASE_FILE, { force: true });

    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the background switch-back-running prompt was sent",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_CHILD_TOOL_SWITCH_BACK_RUNNING");
    await waitForToolCallBlockByToolCallId("toolu_e2e_background_switch_back_running_agent", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_CHILD_TOOL_SWITCH_BACK_RUNNING",
          "Async agent launched successfully",
        ],
      },
      requestCountBefore,
      "background switch-back-running Agent launch tool result did not enter the parent model request",
    );
    await waitForV4AssistantMessageContaining("background-switch-back-running-launched-ok");
    const sourceSnapshot = await waitForIdle(
      "parent session did not return to idle first after the background switch-back-running launch",
    );
    const sourceTaskId = sourceSnapshot.taskId;
    if (!sourceTaskId) {
      throw new Error(
        `background switch-back-running is missing source taskId: ${JSON.stringify(sourceSnapshot)}`,
      );
    }

    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E background switch back running child tool",
      "background switch-back-running Agent did not appear in the unified background control UI",
    );
    await assertNoMainToolCallById(
      "toolu_e2e_background_switch_back_running_child_bash",
      "background switch-back-running child Bash should not enter the main timeline",
    );

    await startNewBackgroundDraft();
    await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === null && snapshot.sessionId === null,
      "background switch-back-running did not switch to the new draft task",
      30000,
    );

    await selectV4TaskById(sourceTaskId);
    await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === sourceTaskId,
      "chat root did not return to the original task after the background switch-back-running switched back",
      30000,
    );
    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E background switch back running child tool",
      "parent Agent running control was not restored after the background switch-back-running switched back",
    );
    await assertNoMainToolCallById(
      "toolu_e2e_background_switch_back_running_child_bash",
      "background switch-back-running should not project the child Bash into the main timeline after switching back",
    );
    await writeFile(BACKGROUND_SWITCH_BACK_RELEASE_FILE, "release\n", "utf-8");

    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "<task-notification>",
          "E2E_BACKGROUND_CHILD_TOOL_SWITCH_BACK_RUNNING_CHILD_DONE",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      launchIndex,
      "background switch-back-running Agent completion notification did not enter the parent model request",
    );
    expect(notificationIndex).toBeGreaterThan(launchIndex);
    await waitForV4AssistantMessageContaining(
      "background-switch-back-running-notification-consumed-ok",
    );
    await waitForIdle(
      "session did not return to idle after the background switch-back-running notification",
    );
    await waitForNoBackgroundTaskControlRow(
      "agent",
      "E2E background switch back running child tool",
      "parent Agent control did not settle after background switch-back-running completed",
    );
    await waitForV4TimelineContaining("E2E background switch back running child tool", 60000);
    expect((await getV4PaneSnapshot()).timelineText).not.toContain("Unknown");
    await assertNoMainToolCallById(
      "toolu_e2e_background_switch_back_running_child_bash",
      "background switch-back-running should not revive the child Bash as a main row after completing",
    );
    await assertNoVisibleTaskNotification();
  });

  it("Clicking the queued prompt when background-only running is sent immediately should not stop the background task.", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const prompt =
      "E2E_BACKGROUND_SEND_NOW_QUEUE: Launch a background agent with a visible child Bash tool, then wait.";
    const queuedPrompt =
      "E2E_BACKGROUND_SEND_NOW_QUEUE_PAYLOAD: This queued prompt should send now without stopping the background agent.";
    const holdPrompt =
      'E2E_HOLD_STREAM E2E_BACKGROUND_SEND_NOW_QUEUE_HOLD: Reply with exactly "upstream-e2e-ok" and no other text.';
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the background send-now queue prompt was sent",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_SEND_NOW_QUEUE");
    await waitForToolCallBlockByToolCallId("toolu_e2e_background_send_now_queue_agent", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_SEND_NOW_QUEUE", "Async agent launched successfully"],
      },
      requestCountBefore,
      "background send-now queue Agent launch tool result did not enter the parent model request",
    );
    await waitForV4AssistantMessageContaining("background-send-now-queue-launched-ok");
    await waitForIdle(
      "parent session did not return to idle first after the background send-now queue launch",
    );
    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E background send now queue",
      "background send-now queue Agent did not keep the running control",
    );
    await assertNoMainToolCallById(
      "toolu_e2e_background_send_now_queue_child_bash",
      "background send-now queue child Bash should not enter the main timeline",
    );
    await assertNoMainFakeLoading(
      "background send-now queue child tool update should not make the idle main show bottom loading",
    );

    // Bug root cause: The old case directly calls the deleted renderer store enqueue API, which constructs
    // A state that the product UI cannot reach. Now start the stoppable main turn, real queue, and then stop to enter
    // idle + paused queue; the background Agent is still running, then click "Now" from the queue.
    await sendV4Prompt(holdPrompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the background send-now hold prompt was sent",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_SEND_NOW_QUEUE_HOLD");
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "background send-now hold prompt did not enter streaming",
      30000,
    );
    await sendV4Prompt(queuedPrompt);
    await waitForV4ComposerText("", "background send-now queued prompt was not cleared");
    const queuedBeforeSendNow = await waitForQueueOrderContaining(
      ["E2E_BACKGROUND_SEND_NOW_QUEUE_PAYLOAD"],
      "background-only running send-now did not form a queued prompt before clicking",
    );
    expect(queuedBeforeSendNow[0]?.kind).toBe("text");

    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.state !== "streaming" && !snapshot.stopRequested && snapshot.queueCount === 1,
      "background send-now stop did not enter background-only + paused queue",
      30000,
    );
    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E background send now queue",
      "background send-now stop main turn incorrectly stopped the background Agent",
    );

    const sentNowItem = await clickFirstQueueSendNow();
    expect(sentNowItem.content).toContain("E2E_BACKGROUND_SEND_NOW_QUEUE_PAYLOAD");
    await browser.pause(80);
    const afterClickSnapshot = await getV4ConversationState();
    expect(afterClickSnapshot.stopRequested).toBe(false);

    const queuedPromptIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_SEND_NOW_QUEUE_PAYLOAD"],
        lastUserMessageIncludes: ["E2E_BACKGROUND_SEND_NOW_QUEUE_PAYLOAD"],
      },
      launchIndex,
      "under background-only running, clicking send-now on the queued prompt did not go directly into the provider request",
    );

    expect(queuedPromptIndex).toBeGreaterThan(launchIndex);
    await waitForV4AssistantMessageContaining("background-send-now-queue-received-ok");
    // Bug root cause: Fixed sleep window may end before UI assertion under 25 full playback load,
    // Let the use case occasionally not see the running control. Click "Immediate" to complete and then release the child to
    // Ensure that the test window is determined by interaction events rather than relying on machine speed.
    await writeFile(BACKGROUND_SEND_NOW_QUEUE_RELEASE_FILE, "release\n", "utf-8");
    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: ["<task-notification>", "E2E_BACKGROUND_SEND_NOW_QUEUE_CHILD_DONE"],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      queuedPromptIndex,
      "background send-now queue Agent completion notification did not enter the parent model request",
    );

    expect(notificationIndex).toBeGreaterThan(queuedPromptIndex);
    await waitForV4AssistantMessageContaining("background-send-now-queue-notification-consumed-ok");
    await waitForIdle(
      "session did not return to idle after the background send-now queue notification",
    );
    await assertNoVisibleTaskNotification();
  });

  it("After main turn starts the background task, it will continue to drain the existing queue when it ends, and subsequent queued prompts will not be lost.", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const backgroundLaunchPrompt =
      "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END: Start a background agent, but let me queue follow-up messages while this main turn is still running.";
    const queuedPromptTwo =
      "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q2: Q2 should queue while the background launch turn is still active.";
    const queuedPromptThree =
      "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q3: Q3 should queue behind Q2 while the background launch turn is still active.";
    const queuedPromptFour =
      "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q4: Q4 should queue behind Q3 while the background launch turn is still active.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    // Bug root cause: capture’s afterIndex uses the last array subscript; the number of records before startup is passed in directly
    // The first request of this round that happens to fall at index=requestCountBefore will be missed, causing subsequent queue drain.
    // The proof is still reported as a miss when the real request has completed.
    const lastRequestIndexBefore = requestCountBefore - 1;

    await sendV4Prompt(backgroundLaunchPrompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the background queue drain launch prompt was sent",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END");
    const backgroundPromptIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END"],
        lastUserMessageIncludes: ["E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END"],
      },
      lastRequestIndexBefore,
      "background launch prompt did not enter the provider request",
    );
    await waitForToolCallBlockByToolCallId("toolu_e2e_background_queue_drain_agent", 60000);
    await respondToBackgroundBlockers();
    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E background queue drain agent",
      "background queue drain Agent did not appear in the unified background control UI",
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "main did not stay running during the background queue drain launch ack delay",
      30000,
    );

    await sendV4Prompt(queuedPromptTwo);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after Q2 was queued in background queue drain",
    );
    await waitForQueueOrderContaining(
      ["E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q2"],
      "Q2 did not enter the queue while the background Agent was running and the launch ack was incomplete",
    );

    await sendV4Prompt(queuedPromptThree);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after Q3 was queued in background queue drain",
    );
    await waitForQueueOrderContaining(
      [
        "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q2",
        "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q3",
      ],
      "Q2/Q3 queue order was incorrect while the background Agent was running and the launch ack was incomplete",
    );

    await sendV4Prompt(queuedPromptFour);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after Q4 was queued in background queue drain",
    );
    await waitForQueueOrderContaining(
      [
        "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q2",
        "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q3",
        "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q4",
      ],
      "Q2/Q3/Q4 queue order was incorrect while the background Agent was running and the launch ack was incomplete",
    );

    await startVisibleUserMessageSampler();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END",
          "Async agent launched successfully",
        ],
      },
      backgroundPromptIndex,
      "background queue drain Agent launch tool result did not enter the parent model request",
    );
    expect(launchIndex).toBeGreaterThan(backgroundPromptIndex);
    await waitForV4AssistantMessageContaining("background-queue-drain-launched-ok");

    const secondQueuedIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q2"],
        lastUserMessageIncludes: ["E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q2"],
      },
      launchIndex,
      "Q2 did not continue draining after the background prompt completed",
    );
    expect(secondQueuedIndex).toBeGreaterThan(launchIndex);
    await waitForVisibleUserMessagesContainingAll(
      ["E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q2"],
      "Q2 should render as a visible user message after draining",
    );
    await waitForQueueOrderContaining(
      [
        "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q3",
        "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q4",
      ],
      "Q3/Q4 should remain in the queue while Q2 drains",
    );
    expect(
      await countUpstreamRequests(
        {
          includes: ["E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q4"],
          lastUserMessageIncludes: ["E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q4"],
        },
        { afterIndex: secondQueuedIndex },
      ),
    ).toBe(0);

    await waitForV4AssistantMessageContaining("background-queue-drain-first-ok");

    const thirdQueuedIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q3"],
        lastUserMessageIncludes: ["E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q3"],
      },
      secondQueuedIndex,
      "Q3 did not continue draining after Q2 completed",
    );
    expect(thirdQueuedIndex).toBeGreaterThan(secondQueuedIndex);
    await waitForVisibleUserMessagesContainingAll(
      [
        "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q2",
        "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q3",
      ],
      "Q2/Q3 should both remain in visible user messages after Q3 drains",
    );
    await waitForQueueOrderContaining(
      ["E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q4"],
      "Q4 should remain in the queue while Q3 drains",
    );
    expect(
      await countUpstreamRequests(
        {
          includes: ["E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q4"],
          lastUserMessageIncludes: ["E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q4"],
        },
        { afterIndex: thirdQueuedIndex },
      ),
    ).toBe(0);

    await waitForV4AssistantMessageContaining("background-queue-drain-second-ok");

    const fourthQueuedIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q4"],
        lastUserMessageIncludes: ["E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q4"],
      },
      thirdQueuedIndex,
      "Q4 did not continue draining after Q3 completed",
    );
    expect(fourthQueuedIndex).toBeGreaterThan(thirdQueuedIndex);
    await waitForVisibleUserMessagesContainingAll(
      [
        "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q2",
        "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q3",
        "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q4",
      ],
      "Q2/Q3/Q4 should all remain in visible user messages after Q4 drains",
    );
    assertVisibleUserMessageMarkersNeverDisappear(await stopVisibleUserMessageSampler(), [
      "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q2",
      "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q3",
      "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_Q4",
    ]);
    await waitForV4AssistantMessageContaining("background-queue-drain-third-ok");
    // Reason for failure: The child reply turned out to be a fixed 30s delay, betting that the main line launch ack/Q2/Q3/Q4 would run first; on a slow machine
    // The drain interval from Q3→Q4 (session snapshot is 3.8s slower) allows the child to complete first, and the notification is queued before Q4.
    // Change to controlled flow: the child is released only after the Q4 reply is completed, the notification must be after Q4, and the assertion no longer relies on the clock.
    await releaseControlledReplay("upstream-background-queue-drain-child-delayed-result");

    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: ["<task-notification>", "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_CHILD_DONE"],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      fourthQueuedIndex,
      "background queue drain Agent completion notification did not enter the parent model request",
    );
    expect(notificationIndex).toBeGreaterThan(fourthQueuedIndex);
    await waitForV4AssistantMessageContaining("background-queue-drain-notification-consumed-ok");
    await waitForIdle(
      "session did not return to idle after the background queue drain notification",
    );
    await assertNoVisibleTaskNotification();
  });

  it("background subagent internal background Bash only does child cleanup after completion", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const prompt =
      "E2E_BACKGROUND_NESTED_BASH: Launch a background agent that starts a background Bash command and then finishes.";
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the nested background Bash prompt was sent",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_NESTED_BASH");
    await waitForToolCallBlockByToolName("Agent", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: ["E2E_BACKGROUND_NESTED_BASH", "Async agent launched successfully"],
      },
      requestCountBefore,
      "nested background Agent launch tool result did not enter the parent model request",
    );
    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: ["<task-notification>", "E2E_BACKGROUND_NESTED_BASH_CHILD_DONE"],
      },
      launchIndex,
      "nested background Agent completion notification did not enter the parent model request",
    );

    expect(notificationIndex).toBeGreaterThan(launchIndex);
    await waitForV4AssistantMessageContaining("background-nested-bash-notification-consumed-ok");
    await waitForIdle(
      "session did not return to idle after the nested background Agent notification",
    );
    await browser.pause(2500);
    // Bug root cause: TaskOutput's tool description itself contains `<task-notification>`; old assertion scan
    // The entire model-io JSONL will combine the tool schema and Bash tool call ID in the normal child's first request.
    // Spelled into a pseudo wake. Here we change the actual request from the provider and limit the notification to the latest user message;
    // Unique Bash tool call IDs and time boundaries are still preserved, and true sealed-child wakes are still accurately captured.
    const unexpectedChildWakeCount = await countUpstreamRequests(
      {
        includes: ["toolu_e2e_background_nested_child_bash"],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      { afterIndex: launchIndex },
    );
    if (unexpectedChildWakeCount > 0) {
      throw new Error(
        "sealed child runtime should not be reawakened by nested background Bash completion; " +
          `count=${unexpectedChildWakeCount}`,
      );
    }
    expect(unexpectedChildWakeCount).toBe(0);
    expect(
      await countUpstreamRequests(
        {
          includes: ["<task-notification>", "E2E_BACKGROUND_NESTED_BASH_CHILD_DONE"],
          lastUserMessageIncludes: ["<task-notification>"],
        },
        { afterIndex: requestCountBefore },
      ),
    ).toBe(1);
    await assertNoVisibleTaskNotification();
  });

  it("partial runtime snapshot should not clear missing running background control row", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4Prompt(
      "E2E_BACKGROUND_SNAPSHOT_CONTROL: Start two background Bash tasks. One should finish first while the other keeps running.",
    );
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the BG23 prompt was sent",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_SNAPSHOT_CONTROL");
    await waitForToolCallBlockByToolCallId("toolu_e2e_bg23_bash_one", 60000);
    await waitForToolCallBlockByToolCallId("toolu_e2e_bg23_bash_two", 60000);
    await respondToBackgroundBlockers();
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_SNAPSHOT_CONTROL",
          "toolu_e2e_bg23_bash_one",
          "toolu_e2e_bg23_bash_two",
          "Command running in background",
        ],
      },
      requestCountBefore,
      "BG23 two background Bash launch results did not enter the parent model request",
    );
    await waitForV4AssistantMessageContaining("background-snapshot-control-ready-ok");
    await waitForIdle("session did not return to idle after the BG23 setup prompt");
    await waitForBackgroundTaskControlRow(
      "bash",
      "E2E BG23 bash one",
      "BG23 initial first Bash background control row did not show in the top-right panel",
    );
    await waitForBackgroundTaskControlRow(
      "bash",
      "E2E BG23 bash two",
      "BG23 initial second Bash background control row did not show in the top-right panel",
    );

    const firstNotificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_SNAPSHOT_CONTROL",
          "<task-notification>",
          "<tool-use-id>toolu_e2e_bg23_bash_one</tool-use-id>",
          "<status>completed</status>",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      launchIndex,
      "BG23 first background Bash completion notification did not enter the parent model request",
    );
    expect(firstNotificationIndex).toBeGreaterThan(launchIndex);
    await waitForV4AssistantMessageContaining("background-snapshot-control-first-notification-ok");
    await waitForIdle(
      "session did not return to idle after the BG23 first background Bash notification",
    );
    await waitForNoBackgroundTaskControlRow(
      "bash",
      "E2E BG23 bash one",
      "BG23 first terminal Bash row did not disappear from the top-right panel",
    );
    await waitForBackgroundTaskControlRow(
      "bash",
      "E2E BG23 bash two",
      "BG23 second running Bash row was incorrectly cleared after the first Bash completed",
    );

    await clickStopBackgroundTaskControlRow("bash", "E2E BG23 bash two");
    const stopNotificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_SNAPSHOT_CONTROL",
          "<task-notification>",
          "<tool-use-id>toolu_e2e_bg23_bash_two</tool-use-id>",
          "<status>killed</status>",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      firstNotificationIndex,
      "BG23 second background Bash stop notification did not enter the parent model request",
    );
    expect(stopNotificationIndex).toBeGreaterThan(firstNotificationIndex);
    await waitForV4AssistantMessageContaining("background-snapshot-control-second-stopped-ok");
    await waitForIdle(
      "session did not return to idle after the BG23 second background Bash stop notification",
    );
    await waitForNoBackgroundTaskControlRow(
      "bash",
      "E2E BG23 bash two",
      "BG23 second Bash row did not disappear from the top-right panel after stop",
    );
  });

  it("Other Agent control rows that are still running should not be cleared during background Agent notification processing.", async function () {
    this.timeout(BACKGROUND_E2E_TIMEOUT_MS);

    await startNewBackgroundDraft();
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4Prompt(
      "E2E_BACKGROUND_AGENT_CONTROL_PRESERVE: Start one long-running background agent and three short-lived background agents. The three short-lived agents should finish before the long-running agent.",
    );
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the BG24 prompt was sent",
    );
    await waitForV4UserMessageContaining("E2E_BACKGROUND_AGENT_CONTROL_PRESERVE");
    await waitForToolCallBlockByToolCallId("toolu_e2e_bg24_long_running_agent", 60000);
    await waitForToolCallBlockByToolCallId("toolu_e2e_bg24_short_lived_one_agent", 60000);
    await waitForToolCallBlockByToolCallId("toolu_e2e_bg24_short_lived_two_agent", 60000);
    await waitForToolCallBlockByToolCallId("toolu_e2e_bg24_short_lived_three_agent", 60000);
    await respondToBackgroundBlockers();

    const launchIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_AGENT_CONTROL_PRESERVE",
          "toolu_e2e_bg24_long_running_agent",
          "toolu_e2e_bg24_short_lived_one_agent",
          "toolu_e2e_bg24_short_lived_two_agent",
          "toolu_e2e_bg24_short_lived_three_agent",
          "Async agent launched successfully",
        ],
      },
      requestCountBefore,
      "BG24 four background Agent launch results did not enter the parent model request",
    );
    await waitForV4AssistantMessageContaining("background-agent-control-preserve-ready-ok");
    const sourceSnapshot = await waitForIdle(
      "session did not return to idle after the BG24 setup prompt",
    );
    const sourceTaskId = sourceSnapshot.taskId;
    if (!sourceTaskId) {
      throw new Error(`BG24 setup is missing source taskId: ${JSON.stringify(sourceSnapshot)}`);
    }
    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E BG24 long-running keepalive agent",
      "BG24 initial long-running Agent background control row did not show in the top-right panel",
    );
    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E BG24 short-lived three agent",
      "BG24 initial third short-lived Agent background control row did not show in the top-right panel",
    );

    const firstShortLivedNotificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_AGENT_CONTROL_PRESERVE",
          "<task-notification>",
          "<tool-use-id>toolu_e2e_bg24_short_lived_one_agent</tool-use-id>",
          "<status>completed</status>",
          "E2E_BG24_SHORT_LIVED_ONE_CHILD_DONE",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      launchIndex,
      "BG24 first short-lived background Agent completion notification did not enter the parent model request",
    );
    expect(firstShortLivedNotificationIndex).toBeGreaterThan(launchIndex);
    await waitForV4AssistantMessageContaining(
      "background-agent-control-preserve-short-lived-one-notification-ok",
    );
    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E BG24 long-running keepalive agent",
      "BG24 long-running running Agent row was incorrectly cleared after the first short-lived Agent completed",
    );
    await startBackgroundTaskControlPresenceProbe(
      "agent",
      "E2E BG24 long-running keepalive agent",
      sourceTaskId,
    );
    const secondShortLivedNotificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_AGENT_CONTROL_PRESERVE",
          "<task-notification>",
          "<tool-use-id>toolu_e2e_bg24_short_lived_two_agent</tool-use-id>",
          "<status>completed</status>",
          "E2E_BG24_SHORT_LIVED_TWO_CHILD_DONE",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      firstShortLivedNotificationIndex,
      "BG24 second short-lived background Agent completion notification did not enter the parent model request",
    );
    expect(secondShortLivedNotificationIndex).toBeGreaterThan(firstShortLivedNotificationIndex);

    await startNewBackgroundDraft();
    await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === null && snapshot.sessionId === null,
      "BG24 did not switch to the new draft task while handling the second notification",
      30000,
    );
    await selectV4TaskById(sourceTaskId);
    await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === sourceTaskId,
      "BG24 chat root was not restored after switching back to the original task while handling the second notification",
      30000,
    );
    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E BG24 long-running keepalive agent",
      "BG24 long-running running Agent row was not restored after switching back to the original task while handling the second notification",
    );
    await waitForV4AssistantMessageContaining(
      "background-agent-control-preserve-short-lived-two-notification-ok",
    );
    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E BG24 long-running keepalive agent",
      "BG24 long-running running Agent row was incorrectly cleared after the second short-lived Agent completed",
    );

    const thirdShortLivedNotificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_AGENT_CONTROL_PRESERVE",
          "<task-notification>",
          "<tool-use-id>toolu_e2e_bg24_short_lived_three_agent</tool-use-id>",
          "<status>completed</status>",
          "E2E_BG24_SHORT_LIVED_THREE_CHILD_DONE",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      secondShortLivedNotificationIndex,
      "BG24 third short-lived background Agent completion notification did not enter the parent model request",
    );
    expect(thirdShortLivedNotificationIndex).toBeGreaterThan(secondShortLivedNotificationIndex);
    const afterTodoIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_AGENT_CONTROL_PRESERVE",
          "toolu_e2e_bg24_todo_write",
          "E2E_BG24_TODO_UPDATED",
        ],
      },
      thirdShortLivedNotificationIndex,
      "BG24 TodoWrite tool result in the short-lived notification did not enter the subsequent parent model request",
    );
    expect(afterTodoIndex).toBeGreaterThan(thirdShortLivedNotificationIndex);
    await waitForV4AssistantMessageContaining(
      "background-agent-control-preserve-short-lived-notification-ok",
    );
    await waitForIdle(
      "session did not return to idle after the BG24 short-lived Agent notification",
    );
    const presenceProbe = await stopBackgroundTaskControlPresenceProbe();
    expect(presenceProbe.observedPresent).toBe(true);
    expect(presenceProbe.missingTransitions).toEqual([]);
    await waitForNoBackgroundTaskControlRow(
      "agent",
      "E2E BG24 short-lived three agent",
      "BG24 completed third short-lived Agent row did not disappear from the top-right panel",
    );
    await waitForBackgroundTaskControlRow(
      "agent",
      "E2E BG24 long-running keepalive agent",
      "BG24 long-running running Agent row was incorrectly cleared after the short-lived Agent completed",
    );

    await clickStopBackgroundTaskControlRow("agent", "E2E BG24 long-running keepalive agent");
    const stopNotificationIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_BACKGROUND_AGENT_CONTROL_PRESERVE",
          "<task-notification>",
          "<tool-use-id>toolu_e2e_bg24_long_running_agent</tool-use-id>",
          "<status>killed</status>",
          "was stopped by user</summary>",
        ],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      thirdShortLivedNotificationIndex,
      "BG24 long-running background Agent stop notification did not enter the parent model request",
    );
    expect(stopNotificationIndex).toBeGreaterThan(thirdShortLivedNotificationIndex);
    await waitForV4AssistantMessageContaining(
      "background-agent-control-preserve-long-running-stopped-ok",
    );
    await waitForIdle(
      "session did not return to idle after the BG24 long-running Agent stop notification",
    );
    await waitForNoBackgroundTaskControlRow(
      "agent",
      "E2E BG24 long-running keepalive agent",
      "BG24 long-running Agent row did not disappear from the top-right panel after stop",
    );
  });
});

async function waitForFirstRequestIndex(
  query: Parameters<typeof waitForUpstreamRequest>[0],
  afterIndex: number,
  timeoutMsg: string,
) {
  await waitForUpstreamRequest(query, timeoutMsg, 45000, { afterIndex });
  const index = await findFirstUpstreamRequestIndex(query, { afterIndex });
  if (index === null) {
    throw new Error(`${timeoutMsg}; request disappeared after wait`);
  }
  if (
    query.includes?.includes("<task-notification>") ||
    query.lastUserMessageIncludes?.includes("<task-notification>")
  ) {
    const records = await getUpstreamRequestEvidence(query, {
      afterIndex: index - 1,
      beforeIndex: index + 1,
    });
    await assertTaskNotificationContents(records[0]!.requestJson, `background-request-${index}`);
  }
  return index;
}

async function waitForRunningPidFile(path: string, label: string): Promise<number> {
  let recordedPid: number | null = null;
  await browser.waitUntil(
    async () => {
      recordedPid = await readRecordedPid(path);
      return recordedPid !== null && isProcessAlive(recordedPid);
    },
    {
      timeout: 30000,
      timeoutMsg: `${label} did not write a fresh PID marker or the process is no longer running`,
    },
  );
  return recordedPid!;
}

async function readRecordedPid(path: string): Promise<number | null> {
  const raw = await readFile(path, "utf-8").catch(() => "");
  const pid = Number(raw.trim());
  return Number.isInteger(pid) && pid > 1 ? pid : null;
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

async function readPosixProcessGroupId(pid: number): Promise<number> {
  const stdout = await new Promise<string>((resolve, reject) => {
    execFile("ps", ["-o", "pgid=", "-p", String(pid)], (error, output) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(output);
    });
  });
  const processGroupId = Number(stdout.trim());
  if (!Number.isInteger(processGroupId) || processGroupId <= 1) {
    throw new Error(`cannot read the POSIX PGID of PID ${pid}: ${JSON.stringify(stdout)}`);
  }
  return processGroupId;
}

async function waitForProcessExit(pid: number, label: string): Promise<void> {
  await browser.waitUntil(() => !isProcessAlive(pid), {
    timeout: 15000,
    timeoutMsg: `${label} PID ${pid} was still alive after the background stop settled`,
  });
}

async function cleanupBg08ProcessTree(): Promise<void> {
  const processFiles = [BG08_WORKER_PID_FILE, BG08_LAUNCHER_PID_FILE];
  if (process.platform !== "win32") {
    processFiles.push(BG08_ROOT_PID_FILE);
  }
  for (const path of processFiles) {
    const pid = await readRecordedPid(path);
    if (pid === null || !isProcessAlive(pid)) continue;
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // There is competition between the end of the test and the natural exit of the process, and the exit is considered complete.
    }
  }
}

async function removeBg08PidFiles(): Promise<void> {
  await Promise.all(
    [BG08_ROOT_PID_FILE, BG08_LAUNCHER_PID_FILE, BG08_WORKER_PID_FILE].map((path) =>
      rm(path, { force: true }).catch(() => undefined),
    ),
  );
}

async function waitForVisibleUserMessagesContainingAll(
  markers: readonly string[],
  timeoutMsg: string,
) {
  let latestMessages: Awaited<ReturnType<typeof getV4Messages>> = [];
  await browser.waitUntil(
    async () => {
      latestMessages = await getV4Messages("user");
      return markers.every((marker) =>
        latestMessages.some((message) => message.text.includes(marker)),
      );
    },
    {
      timeout: 60000,
      timeoutMsg: `${timeoutMsg}; visibleUserMessages=${JSON.stringify(
        latestMessages.map((message) => ({
          id: message.id,
          text: message.text.slice(0, 200),
        })),
      )}`,
    },
  );
}

type VisibleUserMessageSample = {
  at: number;
  messages: Array<{
    id: string | null;
    text: string;
  }>;
};

async function startVisibleUserMessageSampler() {
  await browser.execute(
    (messagesTestId: string, userMessagePrefix: string) => {
      type SamplerState = {
        intervalId: ReturnType<typeof setInterval>;
        samples: VisibleUserMessageSample[];
      };
      const sampleWindow = window as typeof window & {
        __pixcodeBg17UserMessageSampler?: SamplerState;
      };
      if (sampleWindow.__pixcodeBg17UserMessageSampler) {
        clearInterval(sampleWindow.__pixcodeBg17UserMessageSampler.intervalId);
      }
      const collect = () => {
        const root = document.querySelector<HTMLElement>(`[data-testid="${messagesTestId}"]`);
        const messages = Array.from(
          root?.querySelectorAll<HTMLElement>(`[data-testid^="${userMessagePrefix}-"]`) ?? [],
        ).map((element) => ({
          id: element.getAttribute("data-message-id"),
          text: element.innerText.replace(/\u00a0/g, " ").trim(),
        }));
        sampleWindow.__pixcodeBg17UserMessageSampler?.samples.push({
          at: Date.now(),
          messages,
        });
      };
      sampleWindow.__pixcodeBg17UserMessageSampler = {
        intervalId: setInterval(collect, 50),
        samples: [],
      };
      collect();
    },
    TID_CHAT_MESSAGES,
    TID_CHAT_USER_MESSAGE,
  );
}

async function stopVisibleUserMessageSampler() {
  return await browser.execute(() => {
    const sampleWindow = window as typeof window & {
      __pixcodeBg17UserMessageSampler?: {
        intervalId: ReturnType<typeof setInterval>;
        samples: VisibleUserMessageSample[];
      };
    };
    const sampler = sampleWindow.__pixcodeBg17UserMessageSampler;
    if (!sampler) {
      return [] satisfies VisibleUserMessageSample[];
    }
    clearInterval(sampler.intervalId);
    delete sampleWindow.__pixcodeBg17UserMessageSampler;
    return sampler.samples;
  });
}

function assertVisibleUserMessageMarkersNeverDisappear(
  samples: readonly VisibleUserMessageSample[],
  markers: readonly string[],
) {
  const seen = new Set<string>();
  const violations: Array<{
    marker: string;
    sampleIndex: number;
    at: number;
    messages: VisibleUserMessageSample["messages"];
  }> = [];
  for (const [sampleIndex, sample] of samples.entries()) {
    const presentMarkers = new Set(
      markers.filter((marker) => sample.messages.some((message) => message.text.includes(marker))),
    );
    for (const marker of presentMarkers) {
      seen.add(marker);
    }
    for (const marker of seen) {
      if (!presentMarkers.has(marker)) {
        violations.push({
          marker,
          sampleIndex,
          at: sample.at,
          messages: sample.messages,
        });
      }
    }
  }

  expect(violations).toEqual([]);
}

async function waitForIdle(timeoutMsg: string) {
  return waitForV4ConversationState(
    (snapshot) => snapshot.state !== "streaming" && !snapshot.stopRequested,
    timeoutMsg,
    90000,
  );
}

async function assertNoVisibleTaskNotification() {
  await assertVisibleV4UserMessagesNotContaining("<task-notification>");
  await assertVisibleV4UserMessagesNotContaining("E2E_BACKGROUND_AGENT_CHILD_RESULT");
  await assertVisibleV4UserMessagesNotContaining("E2E_BACKGROUND_GOAL_CHILD_RESULT");
  await assertVisibleV4UserMessagesNotContaining("E2E_BACKGROUND_SEND_MESSAGE_CHILD_RECEIVED");
  await assertVisibleV4UserMessagesNotContaining("E2E_BACKGROUND_AGENT_CHILD_TOOL_IDLE_DONE");
  await assertVisibleV4UserMessagesNotContaining("E2E_BACKGROUND_COMPACT_AFTER_IDLE_DONE");
  await assertVisibleV4UserMessagesNotContaining(
    "E2E_BACKGROUND_QUEUE_DRAIN_AFTER_MAIN_END_CHILD_DONE",
  );
  await assertVisibleV4UserMessagesNotContaining("E2E_BACKGROUND_NESTED_BASH_CHILD_DONE");
}

async function assertNoMainFakeLoading(timeoutMsg: string) {
  await browser.pause(600);
  const [snapshot, loadingTexts] = await Promise.all([
    getV4ConversationState(),
    getVisibleChatLoadingTexts(),
  ]);
  if (snapshot.state === "streaming" || loadingTexts.length > 0) {
    throw new Error(
      `${timeoutMsg}; state=${JSON.stringify(snapshot)}; loading=${JSON.stringify(loadingTexts)}`,
    );
  }
}

async function waitForMainLoading(timeoutMsg: string) {
  let latestSnapshot = await getV4ConversationState();
  let latestLoadingTexts: string[] = [];
  await browser.waitUntil(
    async () => {
      latestSnapshot = await getV4ConversationState();
      latestLoadingTexts = await getVisibleChatLoadingTexts();
      // Bugfix: foreground Bash under Windows Electron sometimes only exposes chat root streaming status.
      // Unstable rendering of the old bottom loading node; just verify that the main session has not retreated to background-only idle.
      return latestSnapshot.state === "streaming";
    },
    {
      interval: 100,
      timeout: 5000,
      timeoutMsg: `${timeoutMsg}; latest=${JSON.stringify(
        latestSnapshot,
      )}; loading=${JSON.stringify(latestLoadingTexts)}`,
    },
  );
}

async function getVisibleChatLoadingTexts(): Promise<string[]> {
  return browser.execute((chatLoadingTestId) => {
    // display: contents The ancestor does not have a layout box but the child elements are still visible, and cannot be hidden using the zero size of the ancestor.
    const isElementVisible = (element: HTMLElement) =>
      element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    return Array.from(
      document.querySelectorAll<HTMLElement>(`[data-testid="${chatLoadingTestId}"]`),
    )
      .filter(isElementVisible)
      .map((element) => element.innerText.replace(/\u00a0/g, " ").trim());
  }, TID_CHAT_LOADING);
}

async function assertNoMainToolCallById(toolCallId: string, failureMessage: string) {
  const blocks = await listToolCallBlocks();
  const mirrored = blocks.filter((block) => block.toolCallId?.includes(toolCallId));
  if (mirrored.length > 0) {
    throw new Error(`${failureMessage}; mirrored=${JSON.stringify(mirrored)}`);
  }
}

async function beginBackgroundTelemetryCapture() {
  // Reusing the collector across cases will mix in the completion of the intermediate use case, and the cursor may only advance half way after failure.
  // Each case starts with an empty HTTP call record and ARMS buffer, retaining an exact number of assertions.
  // Main will be restarted in the middle of this file (fork cold recovery); begin will reinstall and clear the net.fetch recorder according to the current process.
  // Wdio mocks registered before restart cannot be reused (see helper comments).
  return beginConversationTelemetryCapture();
}

async function startNewBackgroundDraft() {
  // The relative path of the Bash fixture belongs to the fixture project; global new creation will switch to another cwd and the PID/release file cannot be read.
  // The initial empty draft can be directly reused to avoid repeated creation of preparation steps; existing tasks can still be created through the new entry of the same project.
  await prepareV4ConversationE2E({ skipProvider: true });
  // Root cause of the bug: suite only sets yolo in before, and child Bash will stop at approval after the new draft is restored to the default build.
  // Lifecycle use cases are fixed before each draft admission; permission proxies are still verified by independent interaction specs.
  await ensureToolCrossProductFullAccessMode();
}

async function respondToBackgroundBlockers() {
  // There is no blocker in the normal path under the Full access precondition; only one compatibility detection is performed, and no fixed wait is allowed.
  // 3 seconds, otherwise 4 seconds child Bash will end before the UI running assertion, masking the real life cycle window.
  await respondToToolCrossProductBlockers();
}

type BackgroundTaskControlKind = "agent" | "bash";

interface BackgroundTaskControlRowSnapshot {
  buttonDisabled: boolean;
  kind: string | null;
  text: string;
  visible: boolean;
}

interface BackgroundTaskProjectionSnapshot {
  projectionSeq: string | null;
  runningSubagentIds: string | null;
  runningSubagentWorkIds: string | null;
  sessionId: string | null;
}

async function waitForBackgroundTaskControlRow(
  kind: BackgroundTaskControlKind,
  textIncludes: string,
  timeoutMsg: string,
) {
  let latest: BackgroundTaskControlRowSnapshot[] = [];
  let projection: BackgroundTaskProjectionSnapshot | null = null;
  await browser.waitUntil(
    async () => {
      try {
        await openV4ComposerRunningBackgroundWorks();
      } catch (error) {
        projection = await getBackgroundTaskProjectionSnapshot();
        throw new Error(
          `${error instanceof Error ? error.message : String(error)}; projection=${JSON.stringify(projection)}`,
          { cause: error },
        );
      }
      latest = await getBackgroundTaskControlRows({ visibleOnly: false });
      return latest.some(
        (row) => row.visible && row.kind === kind && row.text.includes(textIncludes),
      );
    },
    {
      interval: 250,
      timeout: 30000,
      timeoutMsg: `${timeoutMsg}; latest=${JSON.stringify(latest)}; projection=${JSON.stringify(projection)}`,
    },
  );
}

async function getBackgroundTaskProjectionSnapshot(): Promise<BackgroundTaskProjectionSnapshot> {
  return browser.execute(
    (paneTestId) => {
      const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
      return {
        projectionSeq: pane?.getAttribute("data-projection-seq") ?? null,
        runningSubagentIds: pane?.getAttribute("data-running-subagent-ids") ?? null,
        runningSubagentWorkIds: pane?.getAttribute("data-running-subagent-work-ids") ?? null,
        sessionId: pane?.getAttribute("data-session-id") ?? null,
      };
    },
    testId(TID_V4_SESSION_PANE, V4_MAIN_PANE_ID),
  );
}

async function waitForNoBackgroundTaskControlRow(
  kind: BackgroundTaskControlKind,
  textIncludes: string,
  timeoutMsg: string,
) {
  let latest: BackgroundTaskControlRowSnapshot[] = [];
  await browser.waitUntil(
    async () => {
      latest = await getBackgroundTaskControlRows({ visibleOnly: false });
      return !latest.some((row) => row.kind === kind && row.text.includes(textIncludes));
    },
    {
      interval: 250,
      timeout: 30000,
      timeoutMsg: `${timeoutMsg}; latest=${JSON.stringify(latest)}`,
    },
  );
}

interface BackgroundTaskControlPresenceProbeResult {
  missingTransitions: Array<{
    atMs: number;
    panelState: string | null;
    rows: string[];
    storeJobs: string[];
  }>;
  observedPresent: boolean;
}

async function startBackgroundTaskControlPresenceProbe(
  kind: BackgroundTaskControlKind,
  textIncludes: string,
  taskId: string,
) {
  await openV4ComposerRunningBackgroundWorks();
  await browser.execute(
    (expectedKind, expectedText, expectedTaskId, v4SessionPanePrefix) => {
      const probeKey = "__pixcodeBackgroundTaskControlPresenceProbe";
      const probeWindow = window as typeof window & {
        __pixcodeBackgroundTaskControlPresenceProbe?: {
          intervalId: number;
          missingTransitions: Array<{
            atMs: number;
            panelState: string | null;
            rows: string[];
            storeJobs: string[];
          }>;
          hasLeftTask: boolean;
          hasReturnedToTask: boolean;
          observedPresent: boolean;
          startedAt: number;
          wasPresent: boolean | null;
        };
      };
      const existing = probeWindow[probeKey];
      if (existing) {
        window.clearInterval(existing.intervalId);
      }
      const state: NonNullable<(typeof probeWindow)[typeof probeKey]> = {
        intervalId: 0,
        missingTransitions: [],
        hasLeftTask: false,
        hasReturnedToTask: false,
        observedPresent: false,
        startedAt: performance.now(),
        wasPresent: null,
      };
      // display: contents The ancestor does not have a layout box but the child elements are still visible, and cannot be hidden using the zero size of the ancestor.
      const isElementVisible = (element: HTMLElement) =>
        element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
      const sample = () => {
        const legacyTaskId = document
          .querySelector<HTMLElement>('[data-testid="chat-view"]')
          ?.getAttribute("data-task-id");
        const v4SessionId = document
          .querySelector<HTMLElement>(`[data-testid="${v4SessionPanePrefix}-workspace-main"]`)
          ?.getAttribute("data-session-id");
        // Bug root cause: V4 does not have legacy chat-view; presence probe needs to be started from the main pane
        // Read the session id, otherwise it will still be misjudged as "not yet returned" after switching back to the target task.
        const activeTaskId =
          legacyTaskId || (v4SessionId && v4SessionId !== "draft" ? v4SessionId : null);
        if (activeTaskId !== expectedTaskId) {
          state.hasLeftTask = true;
          state.wasPresent = null;
          return;
        }
        if (state.hasLeftTask) {
          state.hasReturnedToTask = true;
        }
        const rows = Array.from(
          document.querySelectorAll<HTMLElement>("[data-background-task-kind]"),
        );
        const present = rows.some(
          (row) =>
            row.getAttribute("data-background-task-kind") === expectedKind &&
            row.innerText.includes(expectedText) &&
            isElementVisible(row),
        );
        state.observedPresent ||= present;
        if (state.hasReturnedToTask && state.wasPresent === true && !present) {
          const store = (
            window as typeof window & {
              __pixcodeSessionStoreE2E?: {
                getState: () => {
                  workspaces: Record<
                    string,
                    {
                      taskRuntimeByTaskId?: Record<
                        string,
                        {
                          backgroundTaskControls?: Array<{
                            jobId: string;
                            status: string;
                            title?: string;
                          }>;
                        }
                      >;
                    }
                  >;
                };
              };
            }
          ).__pixcodeSessionStoreE2E;
          const taskRuntime = Object.values(store?.getState().workspaces ?? {})
            .map((workspace) => workspace.taskRuntimeByTaskId?.[expectedTaskId])
            .find(Boolean);
          state.missingTransitions.push({
            atMs: Math.round(performance.now() - state.startedAt),
            panelState:
              document
                .querySelector<HTMLElement>('[data-status-capsule="activity"]')
                ?.getAttribute("data-state") ?? null,
            rows: rows.map((row) => row.innerText.replace(/\u00a0/g, " ").trim()),
            storeJobs: (taskRuntime?.backgroundTaskControls ?? []).map(
              (job) => `${job.jobId}:${job.status}:${job.title ?? ""}`,
            ),
          });
        }
        state.wasPresent = present;
      };
      sample();
      state.intervalId = window.setInterval(sample, 16);
      probeWindow[probeKey] = state;
    },
    kind,
    textIncludes,
    taskId,
    TID_V4_SESSION_PANE,
  );
}

async function stopBackgroundTaskControlPresenceProbe(): Promise<BackgroundTaskControlPresenceProbeResult> {
  return browser.execute(() => {
    const probeKey = "__pixcodeBackgroundTaskControlPresenceProbe";
    const probeWindow = window as typeof window & {
      __pixcodeBackgroundTaskControlPresenceProbe?: {
        intervalId: number;
        missingTransitions: BackgroundTaskControlPresenceProbeResult["missingTransitions"];
        observedPresent: boolean;
      };
    };
    const state = probeWindow[probeKey];
    if (!state) {
      return { missingTransitions: [], observedPresent: false };
    }
    window.clearInterval(state.intervalId);
    delete probeWindow[probeKey];
    return {
      missingTransitions: state.missingTransitions,
      observedPresent: state.observedPresent,
    };
  });
}

async function clickStopBackgroundTaskControlRow(
  kind: BackgroundTaskControlKind,
  textIncludes: string,
) {
  let latest:
    | { clicked: true; rows: [] }
    | { clicked: false; rows: BackgroundTaskControlRowSnapshot[] } = {
    clicked: false,
    rows: [],
  };
  await browser.waitUntil(
    async () => {
      await openV4ComposerRunningBackgroundWorks();
      latest = await browser.execute(
        (expectedKind, expectedText, cancelButtonPrefix) => {
          // display: contents The ancestor does not have a layout box but the child elements are still visible, and cannot be hidden using the zero size of the ancestor.
          const isElementVisible = (element: HTMLElement) =>
            element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
          const rows = Array.from(
            document.querySelectorAll<HTMLElement>("[data-background-task-kind]"),
          );
          const row = rows.find(
            (candidate) =>
              isElementVisible(candidate) &&
              candidate.getAttribute("data-background-task-kind") === expectedKind &&
              candidate.innerText.includes(expectedText),
          );
          // Bug root cause: The first button in the V4 Agent row is a transparent child session drill-down entry.
          // The old helper would delay clicking details without issuing a stop. Cancel actions must be targeted by the private test id.
          // The stop button in the Agent line is changed to taskId/executionId. After stopping, the testid is
          // `v4-running-subagent-stop`; the terminal line is still `v4-background-work-cancel-<workId>`.
          const button = row?.querySelector<HTMLButtonElement>(
            `[data-testid^="${cancelButtonPrefix}-"], [data-testid="v4-running-subagent-stop"]`,
          );
          if (!row || !button || button.disabled || !isElementVisible(button)) {
            return {
              clicked: false,
              rows: rows.map((candidate) => ({
                buttonDisabled:
                  candidate.querySelector<HTMLButtonElement>("button")?.disabled ?? false,
                kind: candidate.getAttribute("data-background-task-kind"),
                text: candidate.innerText.replace(/\u00a0/g, " ").trim(),
                visible: isElementVisible(candidate),
              })),
            };
          }
          button.click();
          return { clicked: true, rows: [] };
        },
        kind,
        textIncludes,
        TID_V4_BACKGROUND_WORK_CANCEL,
      );
      return latest.clicked;
    },
    {
      interval: 250,
      timeout: 30000,
      timeoutMsg: `did not click the background control stop button: ${JSON.stringify(latest)}`,
    },
  );
}

async function getBackgroundTaskControlRows({
  visibleOnly,
}: {
  visibleOnly: boolean;
}): Promise<BackgroundTaskControlRowSnapshot[]> {
  return browser.execute((filterVisible) => {
    // display: contents The ancestor does not have a layout box but the child elements are still visible, and cannot be hidden using the zero size of the ancestor.
    const isElementVisible = (element: HTMLElement) =>
      element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    return Array.from(document.querySelectorAll<HTMLElement>("[data-background-task-kind]"))
      .map((row) => ({
        buttonDisabled: row.querySelector<HTMLButtonElement>("button")?.disabled ?? false,
        kind: row.getAttribute("data-background-task-kind"),
        text: row.innerText.replace(/\u00a0/g, " ").trim(),
        visible: isElementVisible(row),
      }))
      .filter((row) => !filterVisible || row.visible);
  }, visibleOnly);
}

async function stopIfBusy() {
  const snapshot = await getV4ConversationState().catch(() => null);
  if (snapshot?.state !== "streaming" || snapshot.stopRequested) {
    return;
  }
  await browser.keys(["Escape"]).catch(() => undefined);
  await waitForV4ConversationState(
    (candidate) => candidate.state !== "streaming" || candidate.stopRequested,
    "background E2E teardown did not stop the current run",
    30000,
  ).catch(() => undefined);
}

function assertBackgroundToolStepTelemetry(
  reports: ConversationTelemetryReport[],
  childToolCallId: string,
): void {
  const backgroundSteps = reports.filter(
    (report) =>
      report.element_name === "agent_step" &&
      (report.event_extra_detail as Record<string, unknown> | undefined)?.agent_role ===
        "background subagent",
  );
  expect(backgroundSteps).toHaveLength(2);

  const detail = backgroundSteps[0]?.event_extra_detail as Record<string, unknown> | undefined;
  expect(detail).toMatchObject({
    agent_role: "background subagent",
    step_type: "tool_call",
    status: "success",
    tool_name: "Bash",
    loop_index: "1",
    token_usage_scope: "",
    total_tokens: "0",
  });
  expect(typeof detail?.agent_id).toBe("string");
  expect(String(detail?.agent_id)).not.toHaveLength(0);
  expect(typeof detail?.model_name).toBe("string");
  expect(detail?.model_name).not.toBe("");
  expect(typeof detail?.model_provider).toBe("string");
  expect(detail?.model_provider).not.toBe("");
  expect(typeof detail?.provider_name).toBe("string");
  expect(detail?.provider_name).not.toBe("");
  expect(typeof backgroundSteps[0]?.message_id).toBe("string");
  expect(backgroundSteps[0]?.message_id).not.toBe("");
  expect(typeof backgroundSteps[0]?.talk_id).toBe("string");
  expect(backgroundSteps[0]?.talk_id).not.toBe("");
  expect(String(detail?.tool_call_id)).toBe(
    `tool_subagent_${String(detail?.agent_id)}_${childToolCallId}`,
  );
  // Each of the two fixture child requests input=128, tool_use output=16, and final text output=12.
  // usage only appears in the closing Agent step and cannot be copied to the child Bash or stringed to the subsequent main turn.
  const aggregate = backgroundSteps[1]!;
  const aggregateDetail = aggregate.event_extra_detail as Record<string, unknown>;
  expect(aggregateDetail).toMatchObject({
    agent_role: "background subagent",
    agent_id: detail?.agent_id,
    step_type: "tool_call",
    tool_name: "Agent",
    status: "success",
    loop_index: "2",
    token_usage_scope: "subagent_requests",
    model_request_count: "2",
    input_tokens: "256",
    output_tokens: "28",
    total_tokens: "284",
    model_name: detail?.model_name,
    model_provider: detail?.model_provider,
    provider_name: detail?.provider_name,
  });
  expect(aggregateDetail.tool_call_id).toBe(
    `tool_subagent_${String(detail?.agent_id)}_${String(aggregateDetail.parent_tool_call_id)}`,
  );
  const completions = reports.filter((report) => report.element_name === "message_completion");
  expect(aggregate.message_id).toBe(completions[0]?.message_id);
  expect(aggregate.message_id).toBe(backgroundSteps[0]?.message_id);
  expect(reports.indexOf(aggregate)).toBeGreaterThan(reports.indexOf(completions[0]!));
  for (const completion of completions) {
    expect(completion.message_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(
      reports.filter(
        (report) =>
          report.element_name === "agent_step" &&
          report.message_id === completion.message_id &&
          !(report.event_extra_detail as Record<string, unknown>)?.agent_role,
      ).length,
    ).toBeGreaterThan(0);
  }
  expect(
    reports.filter(
      (report) =>
        report.element_name === "message_completion" &&
        ["child_session_id", "parent_tool_call_id"].some((key) =>
          Object.hasOwn(
            (report.event_extra_detail as Record<string, unknown> | undefined) ?? {},
            key,
          ),
        ),
    ),
  ).toHaveLength(0);
}

function assertMainCompletionAgentCompositions(
  reports: ConversationTelemetryReport[],
  expectedCompositions: string[],
): void {
  const completions = reports.filter((report) => report.element_name === "message_completion");
  expect(completions).toHaveLength(expectedCompositions.length);
  expect(
    completions.map(
      (report) =>
        (report.event_extra_detail as Record<string, unknown> | undefined)?.agent_composition,
    ),
  ).toEqual(expectedCompositions);

  const messageIds = completions.map((report) => String(report.message_id ?? ""));
  expect(messageIds.every((messageId) => messageId.length > 0)).toBe(true);
  expect(new Set(messageIds).size).toBe(messageIds.length);
}

function assertMainCompletionMessageSources(
  reports: ConversationTelemetryReport[],
  expectedSources: string[],
): void {
  const completions = reports.filter((report) => report.element_name === "message_completion");
  expect(completions).toHaveLength(expectedSources.length);
  expect(
    completions.map(
      (report) =>
        (report.event_extra_detail as Record<string, unknown> | undefined)?.message_source,
    ),
  ).toEqual(expectedSources);
}
