/* eslint-disable max-lines -- conversation e2e aggregation helper needs to centrally export common conversation operations. Excessive splitting will make test steps more difficult to read. */
import {
  TID_CHAT_ASSISTANT_MESSAGE,
  TID_CHAT_INPUT,
  TID_CHAT_MESSAGES,
  TID_CHAT_SEND_BUTTON,
  TID_CHAT_STOP_BUTTON,
  TID_CHAT_USER_MESSAGE,
  TID_CHAT_VIEW,
  TID_LOGIN_API_KEY_CONTINUE_BUTTON,
  TID_LOGIN_API_KEY_INPUT,
  TID_LOGIN_USE_API_KEY_BUTTON,
  TID_TASK_ITEM,
  TID_TASK_NEW_BUTTON,
  TID_V4_COMPOSER_INPUT,
  TID_V4_COMPOSER_SEND,
  TID_V4_QUEUE_ITEM,
  TID_V4_SESSION_PANE,
  TID_V4_STOP,
  TID_V4_TIMELINE,
  testId,
} from "@pixcode/shared/test-ids";
import AppPage from "../pages/app.page.js";
import {
  clickTestIdByDom,
  setInputValueByTestIdDom,
  waitForDefaultWorkspaceReady,
} from "./desktop-app.js";
import { ensureUpstreamProviderForE2E } from "./upstream-provider.js";
import { getQueueItems as readQueueItemsForDiagnostics } from "./conversation-session-queue.js";
import { getTaskStoreSnapshot as readTaskStoreSnapshotForDiagnostics } from "./conversation-session-store.js";
import { readV4ChatRootSnapshotInBrowser } from "./conversation-session-chat-root-snapshot-script.js";
import {
  E2E_READONLY_TOOL_FILE_CONTENT,
  E2E_READONLY_TOOL_FILE_PATH,
  buildReadonlyToolPrompt,
  ensureReadonlyToolFixtureFile,
} from "./conversation-session-readonly-tool.js";

type LexicalInputE2EBridge = {
  focus: () => void;
  getText: () => string;
  setText: (text: string) => void;
};

type LexicalInputE2EElement = HTMLElement & {
  __pixcodeLexicalInputE2E?: LexicalInputE2EBridge;
};

export const E2E_REPLY_TOKEN = "upstream-e2e-ok";
export const LOGIN_API_KEY = "e2e-login-api-key";

export {
  E2E_READONLY_TOOL_FILE_CONTENT,
  E2E_READONLY_TOOL_FILE_PATH,
  buildReadonlyToolPrompt,
  ensureReadonlyToolFixtureFile,
};

export {
  getCompactMarkers,
  waitForCompactMarkerStatuses,
  waitForCompactMarkerStatus,
} from "./conversation-session-compact.js";
export type { CompactMarkerSnapshot } from "./conversation-session-compact.js";
export {
  setComposerPrefill,
  waitForVisibleAttachmentNames,
  writeComposerPrefillPngFixture,
  writeOversizedComposerPrefillPngFixture,
} from "./conversation-session-composer-prefill.js";
export type { ComposerPrefillExpectation } from "./conversation-session-composer-prefill.js";
export {
  clickForkButtonForAssistantContaining,
  getForkButtonForAssistantContaining,
  getForkButtonForUserContaining,
  waitForForkButtonForAssistantContaining,
} from "./conversation-session-fork.js";
export {
  clickEditButtonForUserContaining,
  editUserMessageContaining,
  getEditButtonForAssistantContaining,
  getEditButtonForUserContaining,
  setMessageEditInputText,
  waitForEditButtonForUserContaining,
} from "./conversation-session-edit.js";
export {
  countUpstreamRequests,
  countUpstreamRequestsContaining,
  countUpstreamRequestsContainingAll,
  countUpstreamTitleRequestsContaining,
  expectNoUpstreamRequestForTextWithin,
  findFirstUpstreamRequestIndex,
  findLastUpstreamRequestIndex,
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
  waitForUpstreamRequestContaining,
} from "./conversation-session-network.js";
export type { UpstreamRequestQuery } from "./conversation-session-network.js";
export type { QueueItemSnapshot } from "./conversation-session-queue.js";
export {
  clickFirstQueueSendNow,
  clickQueueSendNow,
  clickQueueEdit,
  clickQueueEditSave,
  clickQueueRemove,
  dragQueueItemOnto,
  getQueueItems,
  setQueueEditInputText,
  waitForQueueContaining,
  waitForQueueCount,
  waitForQueueOrderContaining,
} from "./conversation-session-queue.js";
export {
  assertToolCallNotFailedByToolCallId,
  expandAssistantHistoriesWithContent,
  getToolCallBlockByToolCallId,
  getToolCallBlockByToolName,
  getToolCallBlockContaining,
  listToolCallBlocks,
  openAssistantHistoryForAssistantContaining,
  waitForSuccessfulToolCallByToolCallId,
  waitForToolCallBlockByToolCallId,
  waitForToolCallBlockByToolName,
  waitForToolCallBlockContaining,
} from "./conversation-session-tool.js";
export {
  getTaskStoreSnapshot,
  waitForTaskStoreSnapshot,
  type ConfigOptionSnapshot,
  type TaskStoreSnapshot,
} from "./conversation-session-store.js";
export { getToastMessages, waitForToastContaining } from "./conversation-session-toast.js";

export interface ChatRootSnapshot {
  activeInputId: string | null;
  queueCount: number;
  runtimeStatus: string | null;
  sessionId: string | null;
  state: string | null;
  modelSwitchPending: boolean;
  stopRequested: boolean;
  targetId: string | null;
  targetObjective: string | null;
  targetStatus: string | null;
  taskId: string | null;
}

export interface MessageSnapshot {
  id: string | null;
  role: string | null;
  text: string;
}

interface PrepareConversationE2EOptions {
  resetDraftBeforeProvider?: boolean;
  skipProvider?: boolean;
}

export async function prepareConversationE2E(options: PrepareConversationE2EOptions = {}) {
  await ensureReadonlyToolFixtureFile();
  await ensureConversationShellReady();
  if (options.resetDraftBeforeProvider) {
    // Reason for fix: Continuous cases may stop at the last active session with goal.
    // Enter an empty draft first to avoid provider initialization from writing default model assertions to the old session.
    await startNewTask();
  }
  if (!options.skipProvider) {
    await ensureUpstreamProviderForE2E();
  }
  await ensureConversationDraftReady();
}

async function ensureConversationShellReady() {
  try {
    await waitForDefaultWorkspaceReady(30000);
    return;
  } catch (error) {
    if (!(await hasApiKeyLoginButton())) {
      throw error;
    }

    // Reason for repair: When the renderer target switch failed, it was swallowed by the login pocket, and it was falsely reported as
    // "The API Key login portal does not appear on the welcome page." Only log back in after confirming that the current page is really the welcome page.
    await loginWithApiKey();
    await waitForDefaultWorkspaceReady(30000);
  }
}

async function hasApiKeyLoginButton() {
  const exists = await browser
    .execute(
      (currentTestId) => Boolean(document.querySelector(`[data-testid="${currentTestId}"]`)),
      TID_LOGIN_USE_API_KEY_BUTTON,
    )
    .catch(() => false);
  return Boolean(exists);
}

export async function loginWithApiKey() {
  await clickTestIdByDom(TID_LOGIN_USE_API_KEY_BUTTON, {
    timeout: 30000,
    timeoutMsg: "Welcome page did not show the API key login entry",
  });
  await setInputValueByTestIdDom(TID_LOGIN_API_KEY_INPUT, LOGIN_API_KEY, {
    timeout: 15000,
    timeoutMsg: "API key login input did not appear",
  });
  await waitForApiKeyContinueEnabled();
  await clickTestIdByDom(TID_LOGIN_API_KEY_CONTINUE_BUTTON, {
    timeout: 15000,
    timeoutMsg: "API key login continue button did not appear or is not clickable",
  });
}

export async function startNewTask() {
  await clickTestIdByDom(TID_TASK_NEW_BUTTON, {
    timeout: 15000,
    timeoutMsg: "Sidebar new task button did not appear or is not clickable",
  });
  await waitForConversationDraftReady("Did not enter the empty draft state after creating a task");
}

async function ensureConversationDraftReady() {
  const current = await inspectConversationComposer();
  if (current.displayed && current.draftReady) {
    return;
  }
  await startNewTask();
}

async function waitForConversationDraftReady(timeoutMsg: string) {
  try {
    await browser.waitUntil(
      async () => {
        const current = await inspectConversationComposer();
        return current.displayed && current.draftReady;
      },
      { timeout: 30000, timeoutMsg },
    );
  } catch (error) {
    const diagnostics = await collectConversationDraftDiagnostics();
    throw new Error(`${timeoutMsg}; diagnostics=${JSON.stringify(diagnostics)}`, {
      cause: error,
    });
  }
}

function inspectConversationComposer(): Promise<{
  displayed: boolean;
  draftReady: boolean;
  inputTestId: string | null;
  variant: "legacy" | "v4" | null;
}> {
  return browser.execute(
    (v4InputTestId, legacyInputTestId, v4PaneTestId, legacyViewTestId) => {
      const isDisplayed = (element: Element | null) => {
        if (!(element instanceof HTMLElement)) return false;
        const style = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          rect.width > 0 &&
          rect.height > 0
        );
      };
      const v4Input = document.querySelector(`[data-testid="${v4InputTestId}"]`);
      if (isDisplayed(v4Input)) {
        const pane = document.querySelector<HTMLElement>(`[data-testid="${v4PaneTestId}"]`);
        return {
          displayed: true,
          draftReady: pane?.getAttribute("data-session-id") === "draft",
          inputTestId: v4InputTestId,
          variant: "v4" as const,
        };
      }
      const legacyInput = document.querySelector(`[data-testid="${legacyInputTestId}"]`);
      const root = document.querySelector<HTMLElement>(`[data-testid="${legacyViewTestId}"]`);
      return {
        displayed: isDisplayed(legacyInput),
        draftReady:
          Boolean(root) &&
          !root?.getAttribute("data-task-id") &&
          !root?.getAttribute("data-session-id") &&
          root?.getAttribute("data-state") === "idle" &&
          root?.getAttribute("data-model-switch-pending") !== "true",
        inputTestId: isDisplayed(legacyInput) ? legacyInputTestId : null,
        variant: isDisplayed(legacyInput) ? ("legacy" as const) : null,
      };
    },
    TID_V4_COMPOSER_INPUT,
    TID_CHAT_INPUT,
    testId(TID_V4_SESSION_PANE, "workspace-main"),
    TID_CHAT_VIEW,
  );
}

async function collectConversationDraftDiagnostics() {
  const composer = await inspectConversationComposer().catch((error) => ({
    error: error instanceof Error ? error.message : String(error),
  }));
  const visibleTestIds = await browser.execute(() =>
    Array.from(document.querySelectorAll<HTMLElement>("[data-testid]"))
      .filter((element) => {
        const style = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          rect.width > 0 &&
          rect.height > 0
        );
      })
      .map((element) => element.getAttribute("data-testid"))
      .filter((value): value is string => Boolean(value))
      .slice(0, 80),
  );
  return { composer, visibleTestIds };
}

export async function selectTaskById(
  taskId: string,
  {
    timeout = 15000,
    timeoutMsg = `Task list has no clickable task: ${taskId}`,
  }: { timeout?: number; timeoutMsg?: string } = {},
) {
  await clickTestIdByDom(testId(TID_TASK_ITEM, taskId), {
    timeout,
    timeoutMsg,
  });
}

export async function sendPrompt(prompt: string) {
  await typeChatPrompt(prompt);
  await clickChatSend();
}

export async function typeChatPrompt(prompt: string) {
  const composer = await inspectConversationComposer();
  if (composer.variant === "v4") {
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, prompt, {
      timeout: 15000,
      timeoutMsg: "v4 composer input did not appear or is not editable",
    });
    return;
  }
  await AppPage.chatInput.waitForDisplayed({ timeout: 15000 });
  await AppPage.chatInput.click();
  const lexicalBridgeResult = await writePromptWithLexicalBridge(prompt);
  if (lexicalBridgeResult.ok) {
    return;
  }

  if (shouldTypePromptWithKeyboard(prompt) && (await getComposerText()) === "") {
    // Reason for repair: Lexical bridge is a stable path; real keyboard input will be returned only when the bridge is not mounted.
    // This still triggers the React draft state, preventing the old DOM from being changed only to visible text.
    await browser.keys(prompt);
    await browser.waitUntil(async () => (await getComposerText()) === prompt.trim(), {
      timeout: 10000,
      timeoutMsg: `Chat input did not receive the prompt through the keyboard: ${prompt}`,
    });
    return;
  }

  // Reason for repair: In theory, Lexical E2E bridge will always be mounted with the input box; the old DOM writing method is retained here only as
  // The bridge is not initialized yet, and the reason is brought into the failure context to prevent the slash command from silently losing state again.
  const result = (await browser.executeAsync(
    (inputTestId, text, bridgeReason, done) => {
      const input = document.querySelector<LexicalInputE2EElement>(
        `[data-testid="${inputTestId}"]`,
      );
      if (!input) {
        done({
          actual: "",
          inserted: false,
          ok: false,
          reason: "input-missing",
        });
        return;
      }

      input.focus();
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(input);
      selection?.removeAllRanges();
      selection?.addRange(range);
      document.execCommand("delete");

      let inserted = true;
      const lines = text.split("\n");
      for (const [lineIndex, line] of lines.entries()) {
        inserted = document.execCommand("insertText", false, line) && inserted;
        if (lineIndex < lines.length - 1) {
          inserted = document.execCommand("insertLineBreak") && inserted;
        }
      }

      requestAnimationFrame(() => {
        const actual = (input.innerText || input.textContent || "").replace(/\u00a0/g, " ").trim();
        done({
          actual,
          bridgeReason,
          inserted,
          ok: actual === text.trim(),
        });
      });
    },
    TID_CHAT_INPUT,
    prompt,
    lexicalBridgeResult.reason ?? "bridge-unavailable",
  )) as {
    actual: string;
    bridgeReason?: string;
    inserted: boolean;
    ok: boolean;
    reason?: string;
  };

  if (!result.ok) {
    throw new Error(`Chat input did not receive the full prompt: ${JSON.stringify(result)}`);
  }
}

function shouldTypePromptWithKeyboard(prompt: string) {
  // Reason for fix: It can be seen that the slash command case verifies the command distribution itself, not the slash panel option.
  // Real keyboard input will turn on Lexical slash suggestion, CI slow frame may put `/goal`
  // The editor state becomes suggestion, resulting in no visible user query being generated after clicking send.
  return !prompt.includes("\n") && !isVisibleSlashCommandPrompt(prompt);
}

function isVisibleSlashCommandPrompt(prompt: string) {
  return /^\/(?:goal|target|compact|compress)(?:\s|$)/i.test(prompt.trim());
}

async function writePromptWithLexicalBridge(prompt: string): Promise<{
  actual?: string;
  ok: boolean;
  reason?: string;
}> {
  try {
    await browser.waitUntil(
      async () =>
        browser.execute((inputTestId) => {
          const input = document.querySelector<LexicalInputE2EElement>(
            `[data-testid="${inputTestId}"]`,
          );
          return Boolean(input?.__pixcodeLexicalInputE2E);
        }, TID_CHAT_INPUT),
      {
        timeout: 5000,
        timeoutMsg: "Chat input Lexical E2E bridge is not ready",
      },
    );
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }

  const setResult = (await browser.execute(
    (inputTestId, text) => {
      try {
        const input = document.querySelector<LexicalInputE2EElement>(
          `[data-testid="${inputTestId}"]`,
        );
        const bridge = input?.__pixcodeLexicalInputE2E;
        if (!bridge) {
          return { ok: false, reason: "bridge-missing" };
        }
        bridge.setText(text);
        bridge.focus();
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          reason: error instanceof Error ? error.message : String(error),
        };
      }
    },
    TID_CHAT_INPUT,
    prompt,
  )) as { ok: boolean; reason?: string };

  if (!setResult.ok) {
    return setResult;
  }

  let latest: {
    bridgeText?: string;
    domText?: string;
    ok: boolean;
    reason?: string;
  } = {
    ok: false,
  };
  try {
    await browser.waitUntil(
      async () => {
        latest = await readLexicalBridgePromptSnapshot();
        return latest.bridgeText === prompt.trim();
      },
      {
        timeout: 10000,
        timeoutMsg: `Chat input did not receive the prompt through the Lexical bridge: ${prompt}`,
      },
    );
  } catch (error) {
    throw new Error(
      `Chat input did not receive the prompt through the Lexical bridge: ${prompt}; latest=${JSON.stringify(latest)}`,
      { cause: error },
    );
  }
  return { actual: latest.bridgeText, ok: true };
}

function readLexicalBridgePromptSnapshot(): Promise<{
  bridgeText?: string;
  domText?: string;
  ok: boolean;
  reason?: string;
}> {
  return browser.execute((inputTestId) => {
    try {
      const input = document.querySelector<LexicalInputE2EElement>(
        `[data-testid="${inputTestId}"]`,
      );
      const bridge = input?.__pixcodeLexicalInputE2E;
      if (!bridge) {
        return { ok: false, reason: "bridge-missing" };
      }
      return {
        bridgeText: bridge.getText().trim(),
        domText: (input.innerText || input.textContent || "").replace(/\u00a0/g, " ").trim(),
        ok: true,
      };
    } catch (error) {
      return {
        ok: false,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  }, TID_CHAT_INPUT);
}

export async function clickChatSend() {
  const sendButtonTestId = await resolveVisibleComposerControlTestId(
    TID_V4_COMPOSER_SEND,
    TID_CHAT_SEND_BUTTON,
  );
  await browser.waitUntil(
    async () =>
      browser.execute((sendButtonTestId) => {
        const button = document.querySelector<HTMLButtonElement>(
          `[data-testid="${sendButtonTestId}"]`,
        );
        return Boolean(button && !button.disabled);
      }, sendButtonTestId),
    {
      timeout: 30000,
      timeoutMsg: "Chat send button did not become enabled",
    },
  );
  await clickTestIdByDom(sendButtonTestId, {
    timeout: 15000,
    timeoutMsg: "Chat send button did not appear or is not clickable",
  });
}

export async function clickChatStop() {
  const stopButtonTestId = await resolveVisibleComposerControlTestId(
    TID_V4_STOP,
    TID_CHAT_STOP_BUTTON,
  );
  await clickTestIdByDom(stopButtonTestId, {
    timeout: 30000,
    timeoutMsg: "Chat stop button did not appear or is not clickable",
  });
}

export async function waitForComposerText(expected: string, timeoutMsg: string) {
  await browser.waitUntil(async () => (await getComposerText()) === expected, {
    timeout: 10000,
    timeoutMsg,
  });
}

export function getComposerText() {
  return browser.execute(
    (inputTestIds) => {
      const input = inputTestIds
        .map((inputTestId) => document.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`))
        .find(Boolean);
      return (input?.innerText || input?.textContent || "").replace(/\u00a0/g, " ").trim();
    },
    [TID_V4_COMPOSER_INPUT, TID_CHAT_INPUT],
  );
}

async function resolveVisibleComposerControlTestId(v4TestId: string, legacyTestId: string) {
  return browser.execute(
    (testIds) => {
      const visible = testIds.find((currentTestId) => {
        const element = document.querySelector<HTMLElement>(`[data-testid="${currentTestId}"]`);
        if (!element) return false;
        const style = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          rect.width > 0 &&
          rect.height > 0
        );
      });
      return visible ?? testIds[0]!;
    },
    [v4TestId, legacyTestId],
  );
}

export async function waitForChatState(
  predicate: (snapshot: ChatRootSnapshot) => boolean,
  timeoutMsg: string,
  timeout = 30000,
) {
  let latest: ChatRootSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getChatRootSnapshot();
        return predicate(latest);
      },
      {
        timeout,
        timeoutMsg,
      },
    );
  } catch (error) {
    // Reason for fix: WebdriverIO's timeoutMsg is fixed when waitUntil starts,
    // Directly spelling latest will always display null, resulting in the lack of real UI status when the positioning status enumeration fails.
    latest = await getChatRootSnapshot();
    throw new Error(`${timeoutMsg}; latest=${JSON.stringify(latest)}`, {
      cause: error,
    });
  }
  return getChatRootSnapshot();
}

export async function getChatRootSnapshot(): Promise<ChatRootSnapshot> {
  const legacySnapshot = await browser.execute((chatViewTestId) => {
    const root = document.querySelector<HTMLElement>(`[data-testid="${chatViewTestId}"]`);
    if (!root) {
      return null;
    }
    const rawQueueCount = root.getAttribute("data-queue-count");
    return {
      activeInputId: root.getAttribute("data-active-input-id") || null,
      queueCount: rawQueueCount ? Number(rawQueueCount) : 0,
      runtimeStatus: root.getAttribute("data-runtime-status") || null,
      sessionId: root.getAttribute("data-session-id") || null,
      state: root.getAttribute("data-state") || null,
      modelSwitchPending: root.getAttribute("data-model-switch-pending") === "true",
      stopRequested: root.getAttribute("data-stop-requested") === "true",
      targetId: root.getAttribute("data-target-id") || null,
      targetObjective: root.getAttribute("data-target-objective") || null,
      targetStatus: root.getAttribute("data-target-status") || null,
      taskId: root.getAttribute("data-task-id") || null,
    } satisfies ChatRootSnapshot;
  }, TID_CHAT_VIEW);

  if (legacySnapshot) {
    return legacySnapshot;
  }

  // Reason for repair: The data-* status contract of chat-view has been deleted after V4 hard cut; shared helper
  // The Goal/stop/workspace isolation semantics of legacy ChatRootSnapshot still need to be preserved.
  const v4Snapshot = await browser.execute(
    readV4ChatRootSnapshotInBrowser,
    testId(TID_V4_SESSION_PANE, "workspace-main"),
    TID_V4_QUEUE_ITEM,
    TID_V4_STOP,
  );
  if (v4Snapshot.bridgeError) {
    throw new Error(
      `Could not read the V4 conversation workspace: ${v4Snapshot.bridgeError}; ` +
        `workspaceKey=${v4Snapshot.workspaceKey}; paneSessionId=${v4Snapshot.paneSessionId}`,
    );
  }

  if (!v4Snapshot.taskId) {
    return {
      activeInputId: null,
      queueCount: v4Snapshot.queueCount,
      runtimeStatus: v4Snapshot.runtimeStatus,
      sessionId: null,
      state: v4Snapshot.runtimeStatus === "streaming" ? "streaming" : "idle",
      modelSwitchPending: v4Snapshot.modelSwitchPending,
      stopRequested: false,
      targetId: null,
      targetObjective: null,
      targetStatus: null,
      taskId: null,
    };
  }

  const taskStore = await readTaskStoreSnapshotForDiagnostics(
    v4Snapshot.taskId,
    v4Snapshot.workspaceKey ?? undefined,
  );
  if (!taskStore.workspaceKey) {
    throw new Error(
      `Could not read the V4 conversation task: ${taskStore.error}; ` +
        `workspaceKey=${v4Snapshot.workspaceKey}; taskId=${v4Snapshot.taskId}`,
    );
  }

  // Reason for repair: The active goal of V4 is the real-time projection of the session status panel, taskListCache
  // Only carries the sidebar summary. The taskMeta of the first created session can be empty when the title/cache has not yet been reflowed.
  // Continuing to read-only taskMeta will misjudge the already running goal as having no target.
  const goalProjection = await browser.execute(() => {
    const pane = document.querySelector<HTMLElement>(
      '[data-testid="v4-session-pane-workspace-main"]',
    );
    if (!pane?.dataset.goalStatus) return null;
    return { status: pane.dataset.goalStatus, objective: pane.dataset.goalObjective ?? null };
  });
  const hasBlockingGoalWork =
    goalProjection?.status === "active" || goalProjection?.status === "verifying";
  // Bug root cause: When the V4 Stop control is already visible, the store bridge may still stop at the previous completed frame.
  // Although the old logic was synthesized into streaming in DOM snapshot, it was eventually overwritten by taskStore.
  // As a result, running/queue E2E misjudges the real running wheel as idle.
  const effectiveRuntimeStatus =
    v4Snapshot.runtimeStatus === "streaming" ? "streaming" : taskStore.runtimeStatus;

  return {
    activeInputId: taskStore.activeInputId,
    queueCount: v4Snapshot.queueCount,
    runtimeStatus: effectiveRuntimeStatus,
    sessionId: v4Snapshot.taskId,
    // Goal continuation/verifier is an independent completion work, and the normal turn runtime is in this section
    // The time can remain completed; the V4 helper must synthesize two sets of states to retain the legacy
    // completion-blocking `state=streaming` contract.
    state: effectiveRuntimeStatus === "streaming" || hasBlockingGoalWork ? "streaming" : "idle",
    modelSwitchPending: v4Snapshot.modelSwitchPending,
    stopRequested: taskStore.stopRequested,
    targetId: taskStore.taskMeta?.targetId ?? null,
    targetObjective: goalProjection?.objective ?? taskStore.taskMeta?.targetObjective ?? null,
    targetStatus: goalProjection?.status ?? taskStore.taskMeta?.targetStatus ?? null,
    taskId: v4Snapshot.taskId,
  };
}

export async function waitForAssistantMessageContaining(text: string) {
  await browser.waitUntil(
    async () => (await getMessages("assistant")).some((message) => message.text.includes(text)),
    {
      timeout: 90000,
      timeoutMsg: `Not found in assistant messages: ${text}`,
    },
  );
}

export async function waitForUserMessageContaining(text: string) {
  let latestMessages: MessageSnapshot[] = [];
  try {
    await browser.waitUntil(
      async () => {
        latestMessages = await getMessages("user");
        return latestMessages.some((message) => message.text.includes(text));
      },
      {
        timeout: 60000,
        timeoutMsg: `Not found in user messages: ${text}`,
      },
    );
  } catch (error) {
    // Reason for repair: When conversation case fails on CI, it cannot be determined by looking at the DOM message list alone.
    // Is the input blocked by the renderer queue, or the slash command is not parsed. The failure information is directly accompanied by a status snapshot.
    const chat = await getChatRootSnapshot().catch((snapshotError) => ({
      error: snapshotError instanceof Error ? snapshotError.message : String(snapshotError),
    }));
    const queue = await readQueueItemsForDiagnostics().catch((queueError) => [
      {
        content: queueError instanceof Error ? queueError.message : String(queueError),
        id: "<queue-read-error>",
        index: -1,
        kind: null,
        status: null,
      },
    ]);
    const taskStore =
      "taskId" in chat && chat.taskId
        ? await readTaskStoreSnapshotForDiagnostics(chat.taskId).catch((storeError) => ({
            error: storeError instanceof Error ? storeError.message : String(storeError),
          }))
        : null;
    const composer = await getComposerText().catch((composerError) =>
      composerError instanceof Error ? composerError.message : String(composerError),
    );
    throw new Error(
      `Not found in user messages: ${text}; latestMessages=${JSON.stringify(latestMessages)}; chat=${JSON.stringify(chat)}; queue=${JSON.stringify(queue)}; taskStore=${JSON.stringify(taskStore)}; composer=${JSON.stringify(composer)}`,
      { cause: error },
    );
  }
}

export async function assertVisibleUserMessagesNotContaining(text: string) {
  const messages = await getMessages("user");
  expect(messages.map((message) => message.text).join("\n")).not.toContain(text);
}

export function getMessages(role?: "assistant" | "user"): Promise<MessageSnapshot[]> {
  return browser.execute(
    (
      messagesTestId: string,
      userPrefix: string,
      assistantPrefix: string,
      selectedRole: "assistant" | "user" | undefined,
      v4TimelineTestId: string,
    ) => {
      const legacyRoot = document.querySelector<HTMLElement>(`[data-testid="${messagesTestId}"]`);
      if (legacyRoot) {
        const selector =
          selectedRole === "user"
            ? `[data-testid^="${userPrefix}-"]`
            : selectedRole === "assistant"
              ? `[data-testid^="${assistantPrefix}-"]`
              : `[data-testid^="${userPrefix}-"],[data-testid^="${assistantPrefix}-"]`;
        return Array.from(legacyRoot.querySelectorAll<HTMLElement>(selector)).map((element) => ({
          id: element.getAttribute("data-message-id"),
          role: element.getAttribute("data-role"),
          text: element.innerText.replace(/\u00a0/g, " ").trim(),
        }));
      }

      const timeline = document.querySelector<HTMLElement>(`[data-testid="${v4TimelineTestId}"]`);
      return Array.from(timeline?.querySelectorAll<HTMLElement>("[data-row-id]") ?? [])
        .map((element) => {
          const role = element.classList.contains("group/user-row")
            ? "user"
            : element.classList.contains("group/assistant-row")
              ? "assistant"
              : null;
          return {
            id: element.getAttribute("data-row-id"),
            role,
            text: element.innerText.replace(/\u00a0/g, " ").trim(),
          };
        })
        .filter((message) => message.role && (!selectedRole || message.role === selectedRole));
    },
    TID_CHAT_MESSAGES,
    TID_CHAT_USER_MESSAGE,
    TID_CHAT_ASSISTANT_MESSAGE,
    role,
    TID_V4_TIMELINE,
  );
}

async function waitForApiKeyContinueEnabled() {
  await browser.waitUntil(
    async () =>
      browser.execute((continueButtonTestId) => {
        const button = document.querySelector<HTMLElement>(
          `[data-testid="${continueButtonTestId}"]`,
        );
        return button instanceof HTMLButtonElement && !button.disabled;
      }, TID_LOGIN_API_KEY_CONTINUE_BUTTON),
    {
      timeout: 15000,
      timeoutMsg: "API key login continue button did not become enabled",
    },
  );
}
