import { openStatusCapsule } from "#e2e/helpers/status-capsule";
import { selectCombinedComposerThoughtLevel } from "./composer-model-picker.js";
/* eslint-disable max-lines -- v4 conversation e2e helper centrally carries all positioning and assertion primitives such as pane/composer/queue/split screen. Splitting will cause the import side of the spec to drift. */
// v4 vertical cutting (protocol-v4) conversation e2e helper.
// The difference from the old conversation-session.ts: all positioning uses TID_V4_* constants (testid contract v2,
// With paneId dimension), state assertions read data-* projection properties of v4 pane, no longer relying on the old ChatView DOM.
// The login/workspace/provider part of the old helper continues to be reused (desktop-app.ts / upstream-provider.ts).
import { encodeCustomModelValue } from "@pixcode/shared";
import {
  TID_CHAT_ERROR_DETAILS_BUTTON,
  TID_CHAT_ATTACHMENT_BUTTON,
  TID_CHAT_ATTACHMENT_MENU_ITEM,
  TID_CHAT_MODE_SELECT_ITEM,
  TID_CHAT_MODE_SELECT_TRIGGER,
  TID_CHAT_MODEL_SELECT_GROUP,
  TID_CHAT_MODEL_SELECT_ITEM,
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_CHAT_THOUGHT_LEVEL_SELECT_ITEM,
  TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER,
  TID_PROMPT_SUGGESTION_OPTION,
  TID_PROMPT_SUGGESTION_PANEL,
  TID_LOGIN_API_KEY_CONTINUE_BUTTON,
  TID_LOGIN_API_KEY_INPUT,
  TID_LOGIN_USE_API_KEY_BUTTON,
  TID_TASK_ITEM,
  TID_TASK_NEW_BUTTON,
  TID_V4_AUTODRAIN_TOGGLE,
  TID_V4_ATTACHMENT,
  TID_V4_BACKGROUND_WORK_ITEM,
  TID_V4_COMPOSER,
  TID_V4_COMPOSER_CLEAR_QUEUE_SEND,
  TID_V4_COMPOSER_INPUT,
  TID_V4_COMPOSER_KEEP_QUEUE_SEND,
  TID_V4_COMPOSER_SEND,
  TID_V4_EDIT,
  TID_V4_EDIT_REWIND_WORKSPACE,
  TID_V4_EDIT_WORKSPACE_CONFLICT_CONVERSATION_ONLY,
  TID_V4_EDIT_WORKSPACE_CONFLICT_DIALOG,
  TID_V4_FOLLOWUP_TOGGLE,
  TID_V4_FORK,
  TID_V4_MODEL_CONFIG,
  TID_V4_PAUSED_QUEUE_SEND_DIALOG,
  TID_V4_PANE_SHELL,
  TID_V4_QUEUE,
  TID_V4_QUEUE_ITEM,
  TID_V4_QUEUE_PAUSED_BANNER,
  TID_V4_QUEUE_RESUME,
  TID_V4_ROW,
  TID_V4_ROW_ATTACHMENTS,
  TID_V4_SESSION_PANE,
  TID_V4_SESSION_TITLE,
  TID_V4_STOP,
  TID_V4_TIMELINE,
  TID_V4_TIMELINE_BOTTOM,
  TID_V4_TURN_NAVIGATOR,
  TID_V4_TURN_NAVIGATOR_ITEM,
  TID_V4_TURN_NAVIGATOR_TOOLTIP,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clickTestIdByDom,
  DEFAULT_WORKSPACE,
  dispatchMouseDownByExactTestId,
  setCurrentElectronRendererContentSize,
  setInputValueByTestIdDom,
  waitForDefaultWorkspaceReady,
} from "./desktop-app.js";
import {
  ensureUpstreamProviderForE2E,
  selectUpstreamModel,
  selectUpstreamThoughtLevel,
} from "./upstream-provider.js";
import { readV4ChatRootSnapshotInBrowser } from "./conversation-session-chat-root-snapshot-script.js";
import { getTaskStoreSnapshot as readTaskStoreSnapshotForDiagnostics } from "./conversation-session-store.js";
import { consumeDraftRegenerationResend } from "#e2e/helpers/draft-regeneration-resend";
import { sel } from "./selectors.js";
import { skipOccupationOnboardingIfPresent } from "./occupation-onboarding.js";
import { startDraftFromProject, waitForProjectRow } from "#e2e/helpers/project-sidebar";
import { openLatestV4UserQueryEditInComposer } from "./v4-composer-edit.js";

export const LOGIN_API_KEY = "e2e-login-api-key";
export const E2E_REPLY_TOKEN = "upstream-e2e-ok";

/** Open the file input through the real attachment menu, and then let WebDriver inject the File with the disk path. */
export async function pickV4ComposerFiles(paths: string[]) {
  const inputSelector = `[data-testid="${TID_V4_COMPOSER}"] input[type="file"]`;
  await browser.waitUntil(
    () => browser.execute((selector) => Boolean(document.querySelector(selector)), inputSelector),
    { timeout: 15_000, timeoutMsg: "v4 composer file input did not appear" },
  );
  await browser.execute((selector) => {
    const input = document.querySelector<HTMLInputElement>(selector);
    if (!input) throw new Error("v4 composer file input does not exist");
    // The root cause of the bug: the native picker does not belong to the page DOM, and E2E cannot use the real file path to select through WebDriver.
    // Temporarily display the input for WebDriver to set the disk file and still let Chromium create the File with the native path.
    input.classList.remove("hidden");
    input.style.position = "fixed";
    input.style.left = "0";
    input.style.top = "0";
    input.style.width = "1px";
    input.style.height = "1px";
    input.style.opacity = "0";
    input.addEventListener("click", (event) => event.preventDefault(), {
      capture: true,
      once: true,
    });
  }, inputSelector);
  const trigger = await $(`[data-testid="${TID_CHAT_ATTACHMENT_BUTTON}"]`);
  await trigger.waitForClickable({ timeout: 15_000 });
  await trigger.click();
  const menuItem = await $(`[data-testid="${TID_CHAT_ATTACHMENT_MENU_ITEM}"]`);
  await menuItem.waitForClickable({ timeout: 10_000 });
  await menuItem.click();
  await $(inputSelector).setValue(paths.join("\n"));
}

interface PrepareV4ConversationE2EOptions {
  resetDraftBeforeProvider?: boolean;
  skipProvider?: boolean;
  /** Skip PixCodeProject wait for ensureV4ShellReady. Logged in cold start (reloadSession after real credentials seed)
   * The app's startupWorkspace semantics fall into the conversation backing workspace, and PixCodeProject never appears;
   * The caller needs to wait for the v4 shell to be ready (such as the new task button in the sidebar). See ANALYSIS r3-rerun §46. */
  skipShellReady?: boolean;
  /** Keep the marketing delivery popup when skipping career guidance for marketing use cases that assert the popup itself. */
  keepCloudDialog?: boolean;
}

/** Single pane vertical cutting fixed paneId (V4ChatPane hard-coded workspace-main). */
export const V4_MAIN_PANE_ID = "workspace-main";

export interface V4PaneSnapshot {
  /** data-session-id; draft indicates that the CLI session is not bound. */
  sessionId: string | null;
  initialDraftProvider: string;
  initialDraftModel: string;
  /** Whether the stop button exists (= projection.control.canStop). */
  canStop: boolean;
  /** Timeline of all lines of text (under virtual scrolling, the lines in the current rendering window). */
  timelineText: string;
  rowCount: number;
}

export interface V4CompactMarkerSnapshot {
  origin: string | null;
  rowId: number | null;
  status: string | null;
  text: string;
}

export interface V4ConversationStateSnapshot {
  activeInputId: string | null;
  modelSwitchPending: boolean;
  queueCount: number;
  runtimeStatus: string | null;
  sessionId: string | null;
  state: string | null;
  stopRequested: boolean;
  targetId: string | null;
  targetObjective: string | null;
  targetStatus: string | null;
  taskId: string | null;
}

export interface V4MessageSnapshot {
  id: string | null;
  role: "assistant" | "user";
  text: string;
}

export async function prepareV4ConversationE2E(options: PrepareV4ConversationE2EOptions = {}) {
  if (!options.skipShellReady) {
    await ensureV4ShellReady(options);
  }
  if (!options.skipShellReady || options.resetDraftBeforeProvider) {
    // The Provider helper also verifies that the fixed cwd must be returned to the fixture project first, and the model cannot be written to the previous session.
    await ensureV4PreparationDraft(options);
  }
  if (!options.skipProvider) {
    await ensureUpstreamProviderForE2E({ skipToolbarSelection: true });
  }
  await ensureV4PreparationDraft(options);
  if (!options.skipShellReady) {
    await waitForDefaultWorkspaceReady(30000);
  }
  if (!options.skipProvider) {
    // The new Composer retains the empty selection that has been initialized. Simply writing Recent cannot overwrite this draft;
    // Test preparation must select the target model and gear just like the user does and cannot rely on old initialization side effects.
    await selectUpstreamModel();
    await selectUpstreamThoughtLevel();
  }
  if (!options.skipShellReady) {
    await waitForV4WorkspacePresentationReady();
  }
}

/**
 * Wait for the workspace presentation (slash directory) to be written to the renderer store.
 *
 * Reason for repair: The first readPresentation of the agent under the new HOME will synchronize the seed official plug-in cache (about 97MB).
 * Block the agent event loop for 10-17s, during which the first session/create can only be queued, and the first ACK is later than composer
 * Wait time for clearing assertions. presentation is the only completion fact of this seed; wait for it in the preparation stage,
 * Let the use case only verify its own semantics. See also the cold start time on the product side
 * docs/issues/official-plugin-seed/01-sync-seed-blocks-cli-event-loop.md.
 */
export async function waitForV4WorkspacePresentationReady(
  workspacePath: string = DEFAULT_WORKSPACE,
  timeout = 60_000,
) {
  await browser.waitUntil(
    () =>
      browser.execute(
        (targetPath, caseInsensitive) => {
          const workspaces = (
            window as Window & {
              __pixcodeSessionStoreE2E?: {
                getState(): { workspaces: Record<string, { slashCommands?: unknown[] }> };
              };
            }
          ).__pixcodeSessionStoreE2E?.getState().workspaces;
          // Windows paths are not case-sensitive, and the drive letter/directory case of the store key may be different from that of the fixture path.
          const normalize = (path: string) => (caseInsensitive ? path.toLowerCase() : path);
          return Object.entries(workspaces ?? {}).some(
            ([key, workspace]) =>
              normalize(key) === normalize(targetPath) &&
              (workspace.slashCommands?.length ?? 0) > 0,
          );
        },
        workspacePath,
        process.platform === "win32",
      ),
    {
      timeout,
      timeoutMsg: `Workspace presentation is not ready (slash catalog is empty): ${workspacePath}`,
    },
  );
}

async function ensureV4ShellReady(options: PrepareV4ConversationE2EOptions) {
  const onboardingOptions = { keepCloudDialog: options.keepCloudDialog };
  try {
    // The career guidance of the new isolation profile will cover the work area and reuse the real UI first to skip the process.
    await skipOccupationOnboardingIfPresent(onboardingOptions);
    await waitForProjectRow(DEFAULT_WORKSPACE, { timeout: 30000 });
    return;
  } catch (error) {
    if (!(await hasApiKeyLoginButton())) {
      throw error;
    }
    await loginWithApiKey();
    await skipOccupationOnboardingIfPresent(onboardingOptions);
    await waitForProjectRow(DEFAULT_WORKSPACE, { timeout: 30000 });
  }
}

async function ensureV4PreparationDraft(options: PrepareV4ConversationE2EOptions) {
  // Bug root cause: global new will create an independent cwd; repeated clicking will separate the fixed directory fixture from the Agent workspace.
  // Only reuse empty drafts according to the actual cwd; creating a new one to add project labels will interrupt the cold start warm-up, causing the first launch to fail.
  // Project-level new creation is only used for other cwd or existing content; explicit global new helper maintains the original semantics.
  const ready = await browser.execute(
    (inputId, paneId, stopId, workspacePath) => {
      const pane = document.querySelector<HTMLElement>(`[data-testid="${paneId}"]`);
      const input = pane?.querySelector<HTMLElement>(`[data-testid="${inputId}"]`);
      const activePath = (
        window as Window & {
          __pixcodeTabStoreE2E?: { getState(): { activeWorkspacePath?: string | null } };
        }
      ).__pixcodeTabStoreE2E?.getState().activeWorkspacePath;
      return Boolean(
        pane?.dataset.sessionId === "draft" &&
        input?.getClientRects().length &&
        !input.textContent?.trim() &&
        !pane.querySelector(`[data-testid="${stopId}"]`) &&
        (!workspacePath || activePath === workspacePath),
      );
    },
    TID_V4_COMPOSER_INPUT,
    testId(TID_V4_SESSION_PANE, V4_MAIN_PANE_ID),
    TID_V4_STOP,
    options.skipShellReady ? null : DEFAULT_WORKSPACE,
  );
  if (ready) return;
  if (options.skipShellReady) {
    await startNewV4Draft();
  } else {
    await startDraftFromProject(DEFAULT_WORKSPACE);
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
  await clickTestIdByDom(TID_LOGIN_API_KEY_CONTINUE_BUTTON, {
    timeout: 15000,
    timeoutMsg: "API key login continue button did not appear or is not clickable",
  });
}

/** Create a new draft: Click the new task button in the sidebar and wait for the v4 pane to return to draft state. */
export async function startNewV4Draft() {
  await clickTestIdByDom(TID_TASK_NEW_BUTTON, {
    timeout: 15000,
    timeoutMsg: "Sidebar new task button did not appear or is not clickable",
  });
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === "draft",
    "v4 pane did not return to the draft state after creating a task",
  );
}

export function getV4PaneSnapshot(paneId: string = V4_MAIN_PANE_ID): Promise<V4PaneSnapshot> {
  return browser.execute(
    (paneTestId, stopTestId, timelineTestId, rowPrefix) => {
      const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
      const timeline = pane?.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
      return {
        sessionId: pane?.getAttribute("data-session-id") ?? null,
        initialDraftProvider: pane?.getAttribute("data-initial-draft-provider") ?? "",
        initialDraftModel: pane?.getAttribute("data-initial-draft-model") ?? "",
        canStop: Boolean(pane?.querySelector(`[data-testid="${stopTestId}"]`)),
        timelineText: (timeline?.innerText ?? "").replace(/ /g, " "),
        rowCount: pane?.querySelectorAll(`[data-testid^="${rowPrefix}-"]`).length ?? 0,
      };
    },
    testId(TID_V4_SESSION_PANE, paneId),
    TID_V4_STOP,
    TID_V4_TIMELINE,
    TID_V4_ROW,
  );
}

export async function waitForV4Pane(
  predicate: (snapshot: V4PaneSnapshot) => boolean,
  timeoutMsg: string,
  timeout = 30000,
  paneId: string = V4_MAIN_PANE_ID,
) {
  let latest: V4PaneSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getV4PaneSnapshot(paneId);
        return predicate(latest);
      },
      { timeout, timeoutMsg },
    );
  } catch (error) {
    latest = await getV4PaneSnapshot(paneId);
    throw new Error(`${timeoutMsg}; latest=${JSON.stringify(latest)}`, {
      cause: error,
    });
  }
  // Reason: The pane may briefly pass through the draft when switching sessions. If waitUntil reads the DOM again after hitting the target snapshot,
  // What the caller gets instead may be the transition state of the next frame, causing a false failure of "the condition passes but the return value does not meet the condition".
  return latest ?? getV4PaneSnapshot(paneId);
}

export async function waitForV4ConversationState(
  predicate: (snapshot: V4ConversationStateSnapshot) => boolean,
  timeoutMsg: string,
  timeout = 30000,
) {
  let latest: V4ConversationStateSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getV4ConversationState();
        return predicate(latest);
      },
      { timeout, timeoutMsg },
    );
  } catch (error) {
    latest = await getV4ConversationState();
    throw new Error(`${timeoutMsg}; latest=${JSON.stringify(latest)}`, {
      cause: error,
    });
  }
  // Reason for fix: Reading again after hitting predicate will cross the running/completed instantaneous boundary.
  // Let the caller get a state inconsistent with waitUntil's determination.
  return latest ?? getV4ConversationState();
}

export async function getV4ConversationState(): Promise<V4ConversationStateSnapshot> {
  const browserSnapshot = await browser.execute(
    readV4ChatRootSnapshotInBrowser,
    testId(TID_V4_SESSION_PANE, V4_MAIN_PANE_ID),
    TID_V4_QUEUE_ITEM,
    TID_V4_STOP,
  );
  if (browserSnapshot.bridgeError) {
    throw new Error(
      `Could not read the V4 conversation workspace: ${browserSnapshot.bridgeError}; ` +
        `workspaceKey=${browserSnapshot.workspaceKey}; paneSessionId=${browserSnapshot.paneSessionId}`,
    );
  }

  if (!browserSnapshot.taskId) {
    return {
      activeInputId: null,
      modelSwitchPending: browserSnapshot.modelSwitchPending,
      queueCount: browserSnapshot.queueCount,
      runtimeStatus: browserSnapshot.runtimeStatus,
      sessionId: null,
      state: browserSnapshot.runtimeStatus === "streaming" ? "streaming" : "idle",
      stopRequested: false,
      targetId: null,
      targetObjective: null,
      targetStatus: null,
      taskId: null,
    };
  }

  const taskStore = await readTaskStoreSnapshotForDiagnostics(
    browserSnapshot.taskId,
    browserSnapshot.workspaceKey ?? undefined,
  );
  if (!taskStore.workspaceKey) {
    throw new Error(
      `Could not read the V4 conversation task: ${taskStore.error}; ` +
        `workspaceKey=${browserSnapshot.workspaceKey}; taskId=${browserSnapshot.taskId}`,
    );
  }

  const goalProjection = await getV4GoalProjection();
  const hasBlockingGoalWork =
    goalProjection?.status === "active" || goalProjection?.status === "verifying";
  const effectiveRuntimeStatus =
    browserSnapshot.runtimeStatus === "streaming" ? "streaming" : taskStore.runtimeStatus;

  return {
    activeInputId: taskStore.activeInputId,
    modelSwitchPending: browserSnapshot.modelSwitchPending,
    queueCount: browserSnapshot.queueCount,
    runtimeStatus: effectiveRuntimeStatus,
    sessionId: browserSnapshot.taskId,
    state: effectiveRuntimeStatus === "streaming" || hasBlockingGoalWork ? "streaming" : "idle",
    stopRequested: taskStore.stopRequested,
    targetId: taskStore.taskMeta?.targetId ?? null,
    targetObjective: goalProjection?.objective ?? taskStore.taskMeta?.targetObjective ?? null,
    targetStatus: goalProjection?.status ?? taskStore.taskMeta?.targetStatus ?? null,
    taskId: browserSnapshot.taskId,
  };
}

/**
 * v4 composer input (Lexical contenteditable from M5): write path
 * The __pixcodeLexicalInputE2E bridge branch of setInputValueByTestIdDom (drives the real editor state).
 */
export async function sendV4Prompt(prompt: string) {
  const resendOnDraftRegeneration = consumeDraftRegenerationResend();
  for (let attempt = 1; ; attempt += 1) {
    const since = resendOnDraftRegeneration ? await readRendererNow() : 0;
    await submitV4Prompt(prompt);
    if (!resendOnDraftRegeneration || attempt >= DRAFT_REGENERATION_MAX_ATTEMPTS) return;
    if (!(await isDraftRegenerationSendFailure(since))) return;
    console.warn(
      `[e2e][draft-regeneration] send attempt ${attempt} hit draft regeneration; resending per the product notice`,
    );
  }
}

async function submitV4Prompt(prompt: string) {
  await setV4ComposerText(prompt);
  const mainPaneTestId = testId(TID_V4_SESSION_PANE, V4_MAIN_PANE_ID);
  try {
    await browser.waitUntil(
      async () =>
        browser.execute(
          (paneTestId, sendButtonTestId) => {
            const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
            const button = pane?.querySelector<HTMLButtonElement>(
              `[data-testid="${sendButtonTestId}"]`,
            );
            return Boolean(button && !button.disabled);
          },
          mainPaneTestId,
          TID_V4_COMPOSER_SEND,
        ),
      {
        timeout: 30000,
        timeoutMsg: "v4 send button did not become enabled",
      },
    );
  } catch (error) {
    // Reason for repair: When a session switching race condition occurs, a single "button disabled" cannot distinguish projection connecting,
    // The last round is still running or the composer has not written; bring the DOM status at the moment of failure back to the log to avoid continuing to rely on guesswork to fix it.
    const diagnostics = await browser.execute(
      (paneTestId, inputTestId, sendTestId, stopTestId) => {
        const panes = Array.from(
          document.querySelectorAll<HTMLElement>(`[data-testid^="${paneTestId}"]`),
        );
        const active = document.activeElement as HTMLElement | null;
        return {
          activeTestId: active?.getAttribute("data-testid") ?? null,
          panes: panes.map((pane) => {
            const input = pane.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
            const send = pane.querySelector<HTMLButtonElement>(`[data-testid="${sendTestId}"]`);
            return {
              paneTestId: pane.getAttribute("data-testid"),
              sessionId: pane.getAttribute("data-session-id"),
              inputText: input?.innerText ?? input?.textContent ?? null,
              sendDisabled: send?.disabled ?? null,
              sendTitle: send?.getAttribute("title") ?? null,
              canStop: Boolean(pane.querySelector(`[data-testid="${stopTestId}"]`)),
            };
          }),
        };
      },
      TID_V4_SESSION_PANE,
      TID_V4_COMPOSER_INPUT,
      TID_V4_COMPOSER_SEND,
      TID_V4_STOP,
    );
    throw new Error(
      `v4 send button did not become enabled; diagnostics=${JSON.stringify(diagnostics)}`,
      {
        cause: error,
      },
    );
  }
  const submitResult = await browser.execute(
    (paneTestId, sendButtonTestId) => {
      const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
      const button = pane?.querySelector<HTMLButtonElement>(`[data-testid="${sendButtonTestId}"]`);
      if (!pane) return { submitted: false, reason: "pane-missing" };
      if (!button) return { submitted: false, reason: "button-missing" };
      if (button.disabled) return { submitted: false, reason: "button-disabled" };

      const form = button.closest("form");
      if (!form) {
        button.click();
        return { submitted: true, method: "click-fallback" };
      }

      let submitEventSeen = false;
      const onSubmit = () => {
        submitEventSeen = true;
      };
      form.addEventListener("submit", onSubmit, { capture: true, once: true });
      form.requestSubmit(button);
      return {
        submitted: submitEventSeen,
        method: "request-submit",
        reason: submitEventSeen ? undefined : "submit-event-not-seen",
      };
    },
    mainPaneTestId,
    TID_V4_COMPOSER_SEND,
  );
  if (!submitResult.submitted) {
    throw new Error(
      `v4 composer did not dispatch the submit event: ${JSON.stringify(submitResult)}`,
    );
  }
}

// Draft replacement fails for first release (staging stock, scheduled separately): After restarting and cutting the model, the draft warm-up session may be before first release
// After the generation change, the product reported "Draft session has been switched, please resend", and the text was returned to composer. The three errors are all dispatched by prompt
// Previously, resends would not be re-delivered. Before the product is repaired, only follow the product prompts to resend after the restart preparation (there is an upper limit).
// Other failures are exposed as usual.
// zh-CN locale copy: product message matcher, kept byte-identical.
const DRAFT_REGENERATION_SEND_ERROR = "草稿会话已切换，请重新发送";
const DRAFT_REGENERATION_MAX_ATTEMPTS = 3;
const DRAFT_SEND_RESULT_TIMEOUT_MS = 30_000;

/** Read the current clock of the renderer as the starting point of the send funnel event "after this click". */
function readRendererNow(): Promise<number> {
  return browser.execute(() => Date.now());
}

async function isDraftRegenerationSendFailure(since: number): Promise<boolean> {
  // There is a one-to-one correspondence between send_click and send_result; the result of this sending is determined based on the send_result of this click.
  // Don't just look at the error banner: the failure banner will remain until the next successful delivery, making it impossible to tell which delivery failed.
  let status: string | null = null;
  await browser
    .waitUntil(
      async () => {
        status = await browser.execute((sinceMs) => {
          type SendFunnelEvent = {
            name: string;
            recordedAt?: number;
            properties?: Record<string, unknown>;
          };
          const events =
            (window as Window & { __pixcodeArmsCustomEventsE2E?: SendFunnelEvent[] })
              .__pixcodeArmsCustomEventsE2E ?? [];
          const click = events.find(
            (event) => event.name === "send_click" && (event.recordedAt ?? 0) >= sinceMs,
          );
          const clickId = click?.properties?.send_click_id;
          if (!clickId) return null;
          const result = events.find(
            (event) => event.name === "send_result" && event.properties?.send_click_id === clickId,
          );
          return typeof result?.properties?.status === "string" ? result.properties.status : null;
        }, since);
        return status !== null;
      },
      { timeout: DRAFT_SEND_RESULT_TIMEOUT_MS },
    )
    .catch(() => undefined);
  if (status !== "fail") return false;
  // The banner only displays the general "sending failed", and the reason is only in the details pop-up window; it must be confirmed that it is a generation error before resending.
  const paneTestId = testId(TID_V4_SESSION_PANE, V4_MAIN_PANE_ID);
  await $(`[data-testid="${paneTestId}"] [data-testid="${TID_CHAT_ERROR_DETAILS_BUTTON}"]`).click();
  const dialog = $('[role="dialog"]');
  await dialog.waitForDisplayed({
    timeout: 5000,
    timeoutMsg: "Send failure details dialog did not open",
  });
  const detail = await dialog.getText();
  await browser.keys("Escape");
  await dialog.waitForDisplayed({
    reverse: true,
    timeout: 5000,
    timeoutMsg: "Send failure details dialog did not close",
  });
  if (!detail.includes(DRAFT_REGENERATION_SEND_ERROR)) {
    console.warn(
      `[e2e][draft-regeneration] send failed but not due to draft regeneration; not resending: ${detail}`,
    );
    return false;
  }
  return true;
}

/**
 * Send a normal prompt and wait for the renderer to explicitly accept: the main pane composer clears and the real user row appears.
 * Do not retry submit to avoid sending the same message repeatedly when the initial launch has entered the Host but slow rendering has not yet been projected.
 */
export async function sendV4PromptAndWaitAccepted(
  prompt: string,
  userMessageMarker: string,
  timeoutMsg: string,
  timeout = 60_000,
) {
  await sendV4Prompt(prompt);
  let latest: {
    composerText: string | null;
    paneExists: boolean;
    sendDisabled: boolean | null;
    sessionId: string | null;
    userMessageSeen: boolean;
  } | null = null;
  const readAcceptance = () =>
    browser.execute(
      (paneTestId, inputTestId, sendTestId, timelineTestId, marker) => {
        const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
        const input = pane?.querySelector<
          HTMLElement & { __pixcodeLexicalInputE2E?: { getText: () => string } }
        >(`[data-testid="${inputTestId}"]`);
        const send = pane?.querySelector<HTMLButtonElement>(`[data-testid="${sendTestId}"]`);
        const timeline = pane?.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
        const userMessageSeen = Array.from(
          timeline?.querySelectorAll<HTMLElement>("[data-row-id]") ?? [],
        ).some(
          (row) =>
            row.classList.contains("group/user-row") &&
            (row.innerText || row.textContent || "").includes(marker),
        );
        return {
          composerText: input?.__pixcodeLexicalInputE2E?.getText() ?? null,
          paneExists: Boolean(pane),
          sendDisabled: send?.disabled ?? null,
          sessionId: pane?.getAttribute("data-session-id") ?? null,
          userMessageSeen,
        };
      },
      testId(TID_V4_SESSION_PANE, V4_MAIN_PANE_ID),
      TID_V4_COMPOSER_INPUT,
      TID_V4_COMPOSER_SEND,
      TID_V4_TIMELINE,
      userMessageMarker,
    );

  try {
    await browser.waitUntil(
      async () => {
        latest = await readAcceptance();
        return latest.composerText === "" && latest.userMessageSeen;
      },
      { timeout, timeoutMsg },
    );
  } catch (error) {
    latest = await readAcceptance().catch(() => latest);
    const state = await getV4ConversationState().catch((stateError) => ({
      error: stateError instanceof Error ? stateError.message : String(stateError),
    }));
    throw new Error(
      `${timeoutMsg}; acceptance=${JSON.stringify(latest)}; state=${JSON.stringify(state)}`,
      { cause: error },
    );
  }
}

/** Only writes to v4 composer, does not trigger sending. */
export async function setV4ComposerText(text: string) {
  await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, text, {
    timeout: 15000,
    timeoutMsg: "v4 composer input did not appear or is not editable",
  });
}

export async function waitForV4ComposerText(expected: string, timeoutMsg: string, timeout = 10000) {
  await browser.waitUntil(async () => (await getV4ComposerText()) === expected, {
    timeout,
    timeoutMsg,
  });
}

/** Click the v4 composer send button (the input has been written by the caller, like the slash command). */
export async function clickV4Send() {
  await browser.waitUntil(
    async () =>
      browser.execute((sendButtonTestId) => {
        const button = document.querySelector<HTMLButtonElement>(
          `[data-testid="${sendButtonTestId}"]`,
        );
        return Boolean(button && !button.disabled);
      }, TID_V4_COMPOSER_SEND),
    {
      timeout: 30000,
      timeoutMsg: "v4 send button did not become enabled",
    },
  );
  await clickTestIdByDom(TID_V4_COMPOSER_SEND, {
    timeout: 15000,
    timeoutMsg: "v4 send button did not appear or is not clickable",
  });
}

export async function waitForV4TimelineContaining(text: string, timeout = 60000) {
  await waitForV4Pane(
    (snapshot) => snapshot.timelineText.includes(text),
    `Not found in the v4 timeline: ${text}`,
    timeout,
  );
}

/**
 * Only wait for the assistant text of the current V4 pane to avoid markers with the same name in the user prompt
 * Be the first to meet and complete the barrier. Formal cases should not fall back to the legacy conversation helper for this.
 */
export async function waitForV4AssistantMessageContaining(
  text: string,
  timeout = 90000,
  paneId: string = V4_MAIN_PANE_ID,
) {
  let latestAssistantMessages: string[] = [];
  const readAssistantMessages = () =>
    browser.execute(
      (paneTestId, timelineTestId) => {
        const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
        const timeline = pane?.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
        return Array.from(timeline?.querySelectorAll<HTMLElement>("[data-row-id]") ?? [])
          .filter((row) => row.classList.contains("group/assistant-row"))
          .map((row) => row.innerText.replace(/\u00a0/g, " ").trim());
      },
      testId(TID_V4_SESSION_PANE, paneId),
      TID_V4_TIMELINE,
    );

  try {
    await browser.waitUntil(
      async () => {
        latestAssistantMessages = await readAssistantMessages();
        return latestAssistantMessages.some((message) => message.includes(text));
      },
      {
        timeout,
        timeoutMsg: `Not found in v4 assistant messages: ${text}`,
      },
    );
  } catch (error) {
    latestAssistantMessages = await readAssistantMessages().catch(() => latestAssistantMessages);
    throw new Error(
      `Not found in v4 assistant messages: ${text}; latest=${JSON.stringify(latestAssistantMessages)}`,
      { cause: error },
    );
  }
}

export function getV4Messages(role?: "assistant" | "user"): Promise<V4MessageSnapshot[]> {
  return browser.execute(
    (paneTestId, timelineTestId, selectedRole) => {
      const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
      const timeline = pane?.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
      return Array.from(timeline?.querySelectorAll<HTMLElement>("[data-row-id]") ?? [])
        .map((element) => {
          const currentRole = element.classList.contains("group/user-row")
            ? "user"
            : element.classList.contains("group/assistant-row")
              ? "assistant"
              : null;
          return {
            id: element.getAttribute("data-row-id"),
            role: currentRole,
            text: element.innerText.replace(/\u00a0/g, " ").trim(),
          };
        })
        .filter(
          (message): message is V4MessageSnapshot =>
            message.role !== null && (!selectedRole || message.role === selectedRole),
        );
    },
    testId(TID_V4_SESSION_PANE, V4_MAIN_PANE_ID),
    TID_V4_TIMELINE,
    role,
  );
}

export async function waitForV4UserMessageContaining(text: string) {
  let latestMessages: V4MessageSnapshot[] = [];
  try {
    await browser.waitUntil(
      async () => {
        latestMessages = await getV4Messages("user");
        return latestMessages.some((message) => message.text.includes(text));
      },
      {
        timeout: 60000,
        timeoutMsg: `Not found in v4 user messages: ${text}`,
      },
    );
  } catch (error) {
    const [state, composer, queue] = await Promise.all([
      getV4ConversationState().catch((stateError) => ({
        error: stateError instanceof Error ? stateError.message : String(stateError),
      })),
      getV4ComposerText().catch((composerError) =>
        composerError instanceof Error ? composerError.message : String(composerError),
      ),
      getV4QueueItems().catch((queueError) => [
        {
          queueItemId: "<queue-read-error>",
          text: queueError instanceof Error ? queueError.message : String(queueError),
        },
      ]),
    ]);
    throw new Error(
      `Not found in v4 user messages: ${text}; latestMessages=${JSON.stringify(latestMessages)}; state=${JSON.stringify(state)}; queue=${JSON.stringify(queue)}; composer=${JSON.stringify(composer)}`,
      { cause: error },
    );
  }
}

export async function assertVisibleV4UserMessagesNotContaining(text: string) {
  const messages = await getV4Messages("user");
  expect(messages.map((message) => message.text).join("\n")).not.toContain(text);
}

export async function clickV4Stop() {
  await clickTestIdByDom(TID_V4_STOP, {
    timeout: 30000,
    timeoutMsg: "v4 stop button did not appear or is not clickable",
  });
}

// Reason for repair: When worktree is available, the fork button is changed to a drop-down menu (ForkDestinationMenu), and the menu item testid is
// v4-fork-here-* / v4-fork-to-worktree-*, also matches the old ^="v4-fork-" prefix; and just clicking the trigger will not fork.
// The selector excludes menu items. When the trigger is a menu, select "fork here", which is consistent with the direct fork semantics when there is no worktree.
const V4_FORK_TRIGGER_SELECTOR =
  '[data-testid^="v4-fork-"]:not([data-testid^="v4-fork-here-"]):not([data-testid^="v4-fork-to-worktree-"])';

/** The rowId of the row to which the first fork trigger belongs (excluding menu items), used for subsequent clicks on the old stable wheel by row. */
export async function getFirstV4ForkRowId(): Promise<string> {
  const forkTestId = await browser.$(V4_FORK_TRIGGER_SELECTOR).getAttribute("data-testid");
  return forkTestId!.slice(`${TID_V4_FORK}-`.length);
}

/** Click the specified line or the first visible fork button and return whether it was clicked. */
export async function clickFirstV4Fork(rowId?: string) {
  const buttons = await browser.$$(
    rowId ? `[data-testid="v4-fork-${rowId}"]` : V4_FORK_TRIGGER_SELECTOR,
  );
  for (const button of buttons) {
    await moveV4ForkRowIntoHoverState(button);
    if (!(await button.isDisplayed()) || !(await button.isEnabled())) {
      continue;
    }
    // Bug root cause: calling HTMLElement.click() directly in the renderer will bypass WebDriver
    // User interaction path; Radix/React combo controls may only update the visual layer without committing the fork in long batches.
    // Use WebDriver's native click, retain the same button and assertion semantics, and ensure that real pointer/click events are triggered.
    await button.click();
    if ((await button.getAttribute("aria-haspopup")) === "menu") {
      const rowId = (await button.getAttribute("data-testid"))!.slice("v4-fork-".length);
      const forkHere = $(`[data-testid="v4-fork-here-${rowId}"]`);
      await forkHere.waitForClickable({
        timeout: 10000,
        timeoutMsg: "Fork menu did not show 'Fork here'",
      });
      await forkHere.click();
    }
    return true;
  }
  return false;
}

export async function waitForV4Fork(timeout = 60000) {
  await browser.waitUntil(
    async () => {
      const buttons = await browser.$$(V4_FORK_TRIGGER_SELECTOR);
      for (const button of buttons) {
        await moveV4ForkRowIntoHoverState(button);
        if ((await button.isDisplayed()) && (await button.isEnabled())) {
          return true;
        }
      }
      return false;
    },
    { timeout, timeoutMsg: "v4 fork button did not appear (assistant row incomplete?)" },
  );
}

async function moveV4ForkRowIntoHoverState(button: WebdriverIO.Element): Promise<void> {
  const rowTestId = await browser.execute(
    (element) => element.closest<HTMLElement>("[data-row-id]")?.dataset.rowId ?? null,
    button,
  );
  const row = rowTestId ? await browser.$(`[data-row-id="${rowTestId}"]`) : await button.$("..");
  // Bug root cause: assistant action toolbar is hidden by group-hover by default, and the old helper only checks the DOM
  // If it exists, just click the hide button; this click in the long list will not trigger the real fork. First move the corresponding turn into
  // hover state, and then use the visible and enabled button to complete the same user operation without changing the case proof.
  await row.moveTo();
}

/** Click the first visible edit button (user row) and return whether it was clicked. */
export async function clickFirstV4Edit() {
  return browser.execute(() => {
    const btn = document.querySelector<HTMLButtonElement>('[data-testid^="v4-edit-"]');
    btn?.click();
    return Boolean(btn);
  });
}

export async function waitForV4Edit(timeout = 60000) {
  await browser.waitUntil(
    async () =>
      browser.execute((editPrefix) => {
        const exactPattern = new RegExp(`^${editPrefix}-\\d+$`);
        return Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).some(
          (candidate) => exactPattern.test(candidate.dataset.testid ?? ""),
        );
      }, TID_V4_EDIT),
    { timeout, timeoutMsg: "v4 edit button did not appear (user row incomplete?)" },
  );
}

/** Read the current number and text of the v4 queue panel. */
export function getV4QueueItems(): Promise<Array<{ queueItemId: string; text: string }>> {
  return browser.execute(() =>
    Array.from(document.querySelectorAll<HTMLElement>('li[data-testid^="v4-queue-item-"]'))
      // Reason for fix: Delete/Edit/Send Now buttons and inline input are shared
      // `v4-queue-item-*` prefix and data-queue-item-id; just press the prefix to change an item
      // The statistics are 4~5, and the false positive projection does not show the queue. The list item element is the only authoritative row.
      .filter((el) => el.hasAttribute("data-queue-item-id"))
      .map((el) => ({
        queueItemId: el.getAttribute("data-queue-item-id") ?? "",
        text: (el.innerText || "").replace(/ /g, " ").trim(),
      })),
  );
}

/** Read the authoritative DOM projection of queue.autoDrain for fault/recovery cases and will not automatically consume it after proving the error. */
export function getV4QueueAutoDrain(): Promise<boolean | null> {
  return browser.execute((queueTestId) => {
    const queue = document.querySelector<HTMLElement>(`[data-testid="${queueTestId}"]`);
    const value = queue?.getAttribute("data-queue-auto-drain");
    return value === null || value === undefined ? null : value === "true";
  }, TID_V4_QUEUE);
}

export async function waitForV4QueueCount(expected: number, timeout = 30000) {
  await browser.waitUntil(async () => (await getV4QueueItems()).length === expected, {
    timeout,
    timeoutMsg: `v4 queue item count did not reach ${expected}`,
  });
}

/** Click the delete button of a queue item (by queueItemId). */
export async function clickV4QueueItemDelete(queueItemId: string) {
  return browser.execute((id) => {
    const btn = document.querySelector<HTMLButtonElement>(
      `[data-testid="v4-queue-item-delete-${id}"]`,
    );
    btn?.click();
    return Boolean(btn);
  }, queueItemId);
}

/** Click the edit button of a queue item (press queueItemId to freeze the item and enter the composer editing state). */
export async function clickV4QueueItemEdit(queueItemId: string, clickCount = 1) {
  return browser.execute(
    (id, count) => {
      const btn = document.querySelector<HTMLButtonElement>(
        `[data-testid="v4-queue-item-edit-${id}"]`,
      );
      for (let index = 0; index < count; index += 1) {
        btn?.click();
      }
      return Boolean(btn);
    },
    queueItemId,
    clickCount,
  );
}

/** Click the Send Now button of a queue item (by queueItemId). */
export async function clickV4QueueItemSendNow(queueItemId: string) {
  return browser.execute((id) => {
    const btn = document.querySelector<HTMLButtonElement>(
      `[data-testid="v4-queue-item-send-now-${id}"]`,
    );
    btn?.click();
    return Boolean(btn);
  }, queueItemId);
}

// ── Pause queue sending confirmation and recovery (B06/B07/B14/B15/C08)──
// Reason: The old E2E regards clear/keep as two alternative send buttons of composer; the product interaction is changed to
// After the normal send button opens modal first, you must explicitly go to "Send → Wait for modal → Select", otherwise the test will
// Misjudgment that only opening the pop-up window means that the message has been submitted.

/** Pause queue to send confirmation whether modal and two operation buttons exist at the same time. */
export function hasV4PausedQueueSendDialog(): Promise<boolean> {
  return browser.execute(
    (dialogTestId, clearTestId, keepTestId) =>
      Boolean(
        document.querySelector(`[data-testid="${dialogTestId}"]`) &&
        document.querySelector(`[data-testid="${clearTestId}"]`) &&
        document.querySelector(`[data-testid="${keepTestId}"]`),
      ),
    TID_V4_PAUSED_QUEUE_SEND_DIALOG,
    TID_V4_COMPOSER_CLEAR_QUEUE_SEND,
    TID_V4_COMPOSER_KEEP_QUEUE_SEND,
  );
}

/** Wait for the pause queue confirmation modal to appear after the normal send button is submitted. */
export async function waitForV4PausedQueueSendDialog(timeout = 30000) {
  await browser.waitUntil(async () => hasV4PausedQueueSendDialog(), {
    timeout,
    timeoutMsg: "Paused-queue send confirmation modal did not appear (clear/send buttons missing)",
  });
}

/** Open modal via the normal send button and select "Keep queue and send". */
export async function sendV4PausedQueueKeep(prompt: string) {
  await sendV4Prompt(prompt);
  await waitForV4PausedQueueSendDialog();
  await clickTestIdByDom(TID_V4_COMPOSER_KEEP_QUEUE_SEND, {
    timeout: 15000,
    timeoutMsg:
      "Send message button in the paused-queue confirmation modal did not appear or is not clickable",
  });
}

/** Open modal via the normal send button and select "Clear Queue and Send". */
export async function sendV4PausedQueueClear(prompt: string) {
  await sendV4Prompt(prompt);
  await waitForV4PausedQueueSendDialog();
  await clickTestIdByDom(TID_V4_COMPOSER_CLEAR_QUEUE_SEND, {
    timeout: 15000,
    timeoutMsg:
      "Clear queue button in the paused-queue confirmation modal did not appear or is not clickable",
  });
}

/** Whether the pause prompt bar and the "continue" button exist at the same time. */
export function hasV4PausedQueueBanner(): Promise<boolean> {
  return browser.execute(
    (bannerTestId, resumeTestId) =>
      Boolean(
        document.querySelector(`[data-testid="${bannerTestId}"]`) &&
        document.querySelector(`[data-testid="${resumeTestId}"]`),
      ),
    TID_V4_QUEUE_PAUSED_BANNER,
    TID_V4_QUEUE_RESUME,
  );
}

export async function waitForV4PausedQueueBanner(timeout = 30000) {
  await browser.waitUntil(async () => hasV4PausedQueueBanner(), {
    timeout,
    timeoutMsg: "Paused-queue notice bar or Continue button did not appear",
  });
}

/** Click "Continue" on the pause queue prompt bar to resume CLI FIFO automatic consumption. */
export async function clickV4PausedQueueResume() {
  await waitForV4PausedQueueBanner();
  await clickTestIdByDom(TID_V4_QUEUE_RESUME, {
    timeout: 15000,
    timeoutMsg: "Continue button in the paused-queue notice bar did not appear or is not clickable",
  });
}

/** Read the background work panel item (workId + status). */
export function getV4BackgroundWorks(): Promise<Array<{ workId: string; status: string | null }>> {
  return browser.execute((itemPrefix) => {
    return Array.from(
      document.querySelectorAll<HTMLElement>(`[data-testid^="${itemPrefix}-"]`),
    ).map((el) => ({
      workId: el.getAttribute("data-work-id") ?? "",
      status: el.getAttribute("data-work-status"),
    }));
  }, TID_V4_BACKGROUND_WORK_ITEM);
}

/** Read the background task count and responsive display form of Composer's current session; return null if there is no entry. */
export function getV4ComposerBackgroundWorkCounts(): Promise<{
  bashCount: number;
  workflowCount: number;
  subagentCount: number;
  totalCount: number;
  /** The Activity entrance opens the floating layer uniformly, and then the details are opened by the entry. */
  typedVisible: boolean;
  compactVisible: boolean;
} | null> {
  return browser.execute(() => {
    const trigger = document.querySelector<HTMLElement>(
      '[data-testid="v4-session-pane-workspace-main"] [data-status-capsule="activity"]',
    );
    // Ended capsules remain, but the old caller queries for running tasks; zero run items still return null.
    if (!trigger || Number(trigger.dataset.backgroundTotalCount ?? "0") === 0) return null;
    const label = trigger.querySelector<HTMLElement>("[data-capsule-label]");
    const compact = label ? getComputedStyle(label).visibility === "hidden" : false;
    return {
      bashCount: Number(trigger.dataset.backgroundBashCount ?? "0"),
      workflowCount: Number(trigger.dataset.backgroundWorkflowCount ?? "0"),
      subagentCount: Number(trigger.dataset.backgroundSubagentCount ?? "0"),
      totalCount: Number(trigger.dataset.backgroundTotalCount ?? "0"),
      typedVisible: !compact,
      compactVisible: compact,
    };
  });
}

/**
 * Collect evidence of background work on failure. Used to distinguish three situations: tool_use misses fixture,
 * Permission pop-ups cause the tool not to start, events arrive but the UI is not projected.
 */
export async function describeV4BackgroundFailureState(): Promise<string> {
  const [counts, works, snapshot] = await Promise.all([
    getV4ComposerBackgroundWorkCounts(),
    getV4BackgroundWorks(),
    getV4PaneSnapshot(),
  ]);
  return JSON.stringify({
    canStop: snapshot.canStop,
    composer: counts,
    backgroundWorks: works,
    timelineTail: snapshot.timelineText.slice(-1500),
  });
}

/** Electron driver does not implement WebDriver window/rect; adjust the viewport through the main process BrowserWindow. */
export async function setV4ElectronWindowSize(width: number, height: number) {
  // Root cause of the bug: The difference between the outer frame and the renderer content area changes with the platform and zoom, and the fixed error will falsely report a timeout.
  // Reuse a helper that binds exactly the content area of ​​the current window while retaining assertions that fail when dimensions are applied.
  await setCurrentElectronRendererContentSize(width, height);
}

/** Activity has replaced the old Composer entrance and partition folding; running details are directly displayed after clicking on the real capsule. */
export async function openV4ComposerRunningBackgroundWorks(timeout = 30000) {
  await openV4RunningBackgroundWorks(timeout);
}

export async function openV4RunningBackgroundWorks(timeout = 30000) {
  await openStatusCapsule("activity", timeout);
  await $('[data-status-capsule-content="activity"] [data-background-task-kind]').waitForDisplayed({
    timeout,
  });
}

export function getLatestV4CommandAck(type: string): Promise<{
  type: string;
  status: string;
  reasonCode?: string;
} | null> {
  return browser.execute((commandType) => {
    const entries =
      (
        window as Window & {
          __pixcodeV4CommandAcksE2E?: Array<{
            type: string;
            status: string;
            reasonCode?: string;
          }>;
        }
      ).__pixcodeV4CommandAcksE2E ?? [];
    return [...entries].reverse().find((entry) => entry.type === commandType) ?? null;
  }, type);
}

/**
 * Wait for the structured ACK of the specified v4 command to avoid business assertions that cause the command to be stuck and falsely report that the model has no reply.
 * When status is passed in, only the latest ACK of this status will be recognized: during cold recovery, if the runtime is still being initialized, it will be rejected first.
 * After it is ready, the UI will be retransmitted according to the new revision. The caller has to wait for the retransmitted result instead of the first ACK.
 */
export async function waitForLatestV4CommandAck(type: string, timeout = 30000, status?: string) {
  let latest: Awaited<ReturnType<typeof getLatestV4CommandAck>> = null;
  await browser.waitUntil(
    async () => {
      latest = await getLatestV4CommandAck(type);
      return latest !== null && (status === undefined || latest.status === status);
    },
    { timeout, timeoutMsg: `v4 command did not return${status ? ` ${status}` : ""} ACK: ${type}` },
  );
  return latest!;
}

/** Click the cancel button of a background job (cancelBackgroundWork command, press workId). */
export async function clickV4BackgroundWorkCancel(workId: string) {
  return browser.execute((id) => {
    const btn = document.querySelector<HTMLButtonElement>(
      `[data-testid="v4-background-work-cancel-${id}"]`,
    );
    btn?.click();
    return Boolean(btn);
  }, workId);
}

/** Archive via sidebar and permanently delete the current session from archive management. */
export async function clickV4DeleteSession() {
  const { sessionId } = await getV4PaneSnapshot();
  if (!sessionId || sessionId === "draft")
    throw new Error("Deleting requires an established session");
  // Reason: The Header deletion entrance has been removed; only the user-visible task life cycle entrance can be used.
  const row = $(`[data-testid="${TID_TASK_ITEM}-${sessionId}"]`);
  await row.waitForDisplayed({ timeout: 15000 });
  await row.click({ button: "right" });
  const archive = $(
    '//*[@role="menuitem" and (normalize-space(.)="归档任务" or normalize-space(.)="Archive task")]',
  );
  await archive.waitForDisplayed({ timeout: 15000 });
  await archive.click();
  await row.waitForExist({ reverse: true, timeout: 15000 });
  await $('[data-testid="task-settings-button"]').click();
  await $('[data-testid="settings-section-nav-archives"]').click();
  // Archive management collapses groups by default and expands them through the UI first. The collapsed tasks cannot be misjudged as archive lost.
  await $('[data-testid="archive-group-toggle"]').waitForDisplayed({ timeout: 15000 });
  for (const toggle of await $$('[data-testid="archive-group-toggle"]')) {
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  }
  const archived = $(`[data-testid="archive-task"][data-task-id="${sessionId}"]`);
  await archived.waitForDisplayed({ timeout: 15000 });
  // The running log proves: the row is visible in the expansion animation, but the delete button is still cropped, and the native click reports not interactable.
  // Only click once after the real animation is over and the button is clickable, and cannot be remedied with fixed pauses or repeated clicks.
  await browser.waitUntil(
    () =>
      browser.execute((id) => {
        const task = document.querySelector(`[data-testid="archive-task"][data-task-id="${id}"]`);
        const content = task?.closest('[data-state="open"]');
        return (
          Boolean(content) &&
          content!
            .getAnimations({ subtree: true })
            .every((animation) => animation.playState !== "running")
        );
      }, sessionId),
    { timeout: 15000, timeoutMsg: "Archive group expand animation did not finish" },
  );
  const deleteButton = archived.$('[data-testid="archive-delete"]');
  await deleteButton.waitForClickable({ timeout: 15000 });
  await deleteButton.click();
  const confirm = $('[data-testid="confirm-dialog-confirm"]');
  await confirm.waitForDisplayed({ timeout: 15000 });
  await confirm.click();
  await archived.waitForExist({ reverse: true, timeout: 15000 });
  await $('[data-testid="settings-back-button"]').click();
}

/** Read Composer's current mode/model selection display. */
export function getV4ModelConfig(): Promise<{
  mode: string | null;
  provider: string | null;
  model: string | null;
  source: string | null;
  thought: string | null;
}> {
  return browser.execute((modelTestId) => {
    const el = document.querySelector<HTMLElement>(`[data-testid="${modelTestId}"]`);
    return {
      mode: el?.getAttribute("data-mode") ?? null,
      provider: el?.getAttribute("data-provider") ?? null,
      model: el?.getAttribute("data-model") ?? null,
      source: el?.getAttribute("data-source") ?? null,
      thought: el?.getAttribute("data-thought") ?? null,
    };
  }, TID_V4_MODEL_CONFIG);
}

/** Wait until the current Composer has completed mode/model selection initialization from a persistent Draft. */
export async function waitForV4ComposerSelectionReady(timeout = 30_000) {
  let latest = await getV4ModelConfig();
  await browser.waitUntil(
    async () => {
      latest = await getV4ModelConfig();
      return (
        latest.source === "composer" &&
        Boolean(latest.mode?.trim()) &&
        Boolean(latest.provider?.trim()) &&
        Boolean(latest.model?.trim())
      );
    },
    {
      timeout,
      timeoutMsg: `v4 composer selection is not ready: ${JSON.stringify(latest)}`,
    },
  );
}

/** Read the current draft model and its thinking gear; V4 projection takes priority, and the legacy directory is only used for fallback before hydration. */
export function getV4DraftThoughtState(workspacePath: string): Promise<{
  current: string | null;
  model: string | null;
  values: string[];
}> {
  return browser.execute(
    (path, modelTestId) => {
      const e2eWindow = window as Window & {
        __pixcodeSessionStoreE2E?: {
          getState: () => {
            getWorkspaceState?: (workspacePath: string) => {
              configOptions?: Array<{
                category?: string;
                currentValue?: unknown;
                options?: Array<{ value: string }>;
              }>;
            };
          };
        };
      };
      const options =
        e2eWindow.__pixcodeSessionStoreE2E?.getState().getWorkspaceState?.(path).configOptions ??
        [];
      const model = options.find((option) => option.category === "model");
      const thought = options.find((option) => option.category === "thought_level");
      const v4Config = document.querySelector<HTMLElement>(`[data-testid="${modelTestId}"]`);
      const v4ThoughtLevels = (v4Config?.dataset.thoughtLevels ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);
      return {
        current:
          v4Config?.dataset.thought?.trim() ||
          (typeof thought?.currentValue === "string" ? thought.currentValue : null),
        model:
          v4Config?.dataset.model?.trim() ||
          (typeof model?.currentValue === "string" ? model.currentValue : null),
        values:
          v4ThoughtLevels.length > 0
            ? v4ThoughtLevels
            : (thought?.options?.map((option) => option.value) ?? []),
      };
    },
    workspacePath,
    TID_V4_MODEL_CONFIG,
  );
}

/**
 * Switch models + thinking depth through the composer toolbar (switchModelConfig command).
 * M5: Debug form (provider/model/thought textbox + app) has been replaced by real model selector -
 * The helper is adapted to drive ModelConfigSelect (including provider group secondary menu) and depth of thinking selector.
 * The assertion semantics of spec are unchanged (the config projection is updated to the target value).
 */
export async function switchV4Model(provider: string, model: string, thought: string) {
  // 1) Model: Open the menu → (expand the provider group submenu if necessary) → click the target model item.
  const modelItemTestId = testId(
    TID_CHAT_MODEL_SELECT_ITEM,
    encodeCustomModelValue(provider, model),
  );
  const providerGroupTestIds = [
    testId(TID_CHAT_MODEL_SELECT_GROUP, `registry-provider:${provider}`),
  ];
  // The model menu is a controlled DropdownMenu (pointerdown is opened), element.click() is not triggered;
  // Use the same caliber as the old upstream helper to use WebDriver for real clicks.
  const modelTrigger = $(sel(TID_CHAT_MODEL_SELECT_TRIGGER));
  await modelTrigger.waitForClickable({ timeout: 30000 });
  await modelTrigger.click();
  await browser.waitUntil(
    async () => {
      // If there is an existing session, the Provider needs to wait for the configuration ACK; keep the original panel and only reopen it when it has been closed.
      // After the model elastic layer is opened, the mask will cover the trigger button; if you continue to wait for the button to be clickable, it will get stuck and the displayed option cannot be selected.
      if ((await modelTrigger.getAttribute("aria-expanded")) !== "true") {
        await modelTrigger.waitForClickable({ timeout: 30000 });
        await modelTrigger.click();
      }
      return browser.execute(
        (itemTestId, groupTestIds) => {
          const item = document.querySelector<HTMLElement>(`[data-testid="${itemTestId}"]`);
          if (item) {
            item.click();
            return true;
          }
          // Custom provider model in the secondary menu: first trigger group expansion (hover + click double insurance).
          const group = groupTestIds
            .map((groupTestId) =>
              document.querySelector<HTMLElement>(`[data-testid="${groupTestId}"]`),
            )
            .find((candidate): candidate is HTMLElement => Boolean(candidate));
          if (!group) {
            const providerTrigger = document.querySelector<HTMLElement>(
              '[data-testid="composer-provider-trigger"]',
            );
            providerTrigger?.focus();
            providerTrigger?.dispatchEvent(
              new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
            );
          }
          if (group) {
            group.focus();
            for (const eventName of ["pointerenter", "mouseenter", "mousemove"] as const) {
              group.dispatchEvent(
                new MouseEvent(eventName, {
                  bubbles: true,
                  cancelable: true,
                  view: window,
                }),
              );
            }
            group.click();
          }
          return false;
        },
        modelItemTestId,
        providerGroupTestIds,
      );
    },
    {
      timeout: 45000,
      timeoutMsg: `v4 model picker did not show the target model item: ${provider}/${model}`,
    },
  );

  // After the model config projection is finalized, the depth of thinking can be cut: the provider/model parameter of the thought command is taken from
  // In the latest projection, model switching is not reflowed and the thought will be skipped by the UI (config-empty defense).
  await browser.waitUntil(async () => (await getV4ModelConfig()).model === model, {
    timeout: 30000,
    timeoutMsg: `After the model switch, the config.model projection did not update to ${model}`,
  });

  if (thought && (await selectCombinedComposerThoughtLevel(thought))) return;
  if (!thought && (await modelTrigger.getAttribute("data-composer-combined-model")) === "true") {
    await browser.keys("Escape");
    return;
  }

  // Custom providers without reasoning metadata do not render the thought selector. Protocol type E2E
  // Passing a null value means only switching the model, and the non-existent thinking depth control cannot be regarded as a model switching failure.
  if (!thought) {
    return;
  }

  // 2) Depth of thinking: The item of Radix Select is confirmed on the real pointer event (element.click() is invalid),
  // trigger/item Use both WebDriver Real clicks.
  await selectRadixOption(
    TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER,
    testId(TID_CHAT_THOUGHT_LEVEL_SELECT_ITEM, thought),
    `v4 thought-level picker did not show the target level: ${thought}`,
  );
}

/** Radix Select universal driver: real click trigger to expand, item requires complete pointer gesture to confirm. */
async function selectRadixOption(triggerTestId: string, itemTestId: string, timeoutMsg: string) {
  const trigger = $(sel(triggerTestId));
  await trigger.waitForClickable({ timeout: 30000 });
  await trigger.click();
  const item = $(sel(itemTestId));
  try {
    await item.waitForClickable({ timeout: 15000 });
  } catch (error) {
    throw new Error(timeoutMsg, { cause: error });
  }
  // Confirmation of Radix SelectItem: mouse gesture requires trusted pointer link (synthetic event is gesture
  // Judgment ignore), keyboard path (item focus + Enter, SELECTION_KEYS) is the most stable confirmation method under automation.
  const confirmResult = await browser.execute((currentTestId) => {
    const element = document.querySelector<HTMLElement>(`[data-testid="${currentTestId}"]`);
    if (!element) {
      return {
        ok: false,
        reason: "item-missing",
        testIds: Array.from(document.querySelectorAll<HTMLElement>("[data-testid]"))
          .map((el) => el.dataset.testid ?? "")
          .filter((id) => id.includes("select"))
          .slice(0, 40),
      };
    }
    element.focus();
    const focused = document.activeElement === element;
    element.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
    return { ok: true, focused };
  }, itemTestId);
  if (!confirmResult || confirmResult.ok !== true) {
    throw new Error(
      `${timeoutMsg} (error during item confirmation: ${JSON.stringify(confirmResult)})`,
    );
  }
  // Select to take effect ⇔ SelectContent uninstall (item disappears); if it is not closed, it means that the confirmation has not taken effect, and the diagnosis is thrown.
  await browser
    .waitUntil(
      async () =>
        browser.execute(
          (currentTestId) => !document.querySelector(`[data-testid="${currentTestId}"]`),
          itemTestId,
        ),
      { timeout: 5000 },
    )
    .catch(() => {
      throw new Error(
        `${timeoutMsg} (menu did not close after item confirmation; selection did not take effect)`,
      );
    });
}

/** Read the goal projection of the current pane; does not depend on whether the floating layer is open or whether the summary is hidden. */
export function getV4GoalProjection(): Promise<{
  status: string | null;
  objective: string | null;
} | null> {
  return browser.execute((paneId) => {
    const pane = document.querySelector<HTMLElement>(`[data-testid="v4-session-pane-${paneId}"]`);
    if (!pane?.dataset.goalStatus) return null;
    return { status: pane.dataset.goalStatus, objective: pane.dataset.goalObjective ?? null };
  }, V4_MAIN_PANE_ID);
}

/**
 * Open the composer editing mode of latest user query and write new text, but do not submit it.
 * Editor reuses the bottom composer (docs/ui/composer-edit-mode.md). The original draft is temporarily saved by the product and does not participate in newText.
 */
export async function beginFirstV4UserQueryEdit(newText: string) {
  const rowId = await openLatestV4UserQueryEditInComposer();
  await setV4ComposerText(newText);
  return rowId;
}

/** Submit the latest user query according to the real composer editing state: the send button in the editing state is routed to editUserQuery. */
export async function editFirstV4UserQuery(newText: string) {
  const rowId = await beginFirstV4UserQueryEdit(newText);
  await clickV4Send();
  return rowId;
}

/** Submit the "Conversation + File Reset" path in the editing status bar. */
export async function clickV4EditWorkspaceReset(rowId: string) {
  await clickTestIdByDom(testId(TID_V4_EDIT_REWIND_WORKSPACE, rowId), {
    timeout: 15000,
    timeoutMsg: `v4 conversation + file reset button did not appear or is not clickable: rowId=${rowId}`,
  });
}

export async function waitForV4EditWorkspaceConflict(timeout = 30000) {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (testIdValue) => Boolean(document.querySelector(`[data-testid="${testIdValue}"]`)),
        TID_V4_EDIT_WORKSPACE_CONFLICT_DIALOG,
      ),
    { timeout, timeoutMsg: "v4 edit file-conflict dialog did not appear" },
  );
}

export async function clickV4EditConflictConversationOnly() {
  await clickTestIdByDom(TID_V4_EDIT_WORKSPACE_CONFLICT_CONVERSATION_ONLY, {
    timeout: 15000,
    timeoutMsg: "v4 edit conflict dialog did not show the conversation-only reset button",
  });
}

/** Read structured compact markers; status and source are read-only data-* and do not rely on localized labels. */
export function getV4CompactMarkers(
  paneId: string = V4_MAIN_PANE_ID,
): Promise<V4CompactMarkerSnapshot[]> {
  return browser.execute(
    (paneTestId, rowPrefix) => {
      const pane = document.querySelector<HTMLElement>(`[data-testid="${paneTestId}"]`);
      return Array.from(
        pane?.querySelectorAll<HTMLElement>(
          `[data-testid^="${rowPrefix}-"][data-row-kind="timelineMarker"][data-marker-type="compact"]`,
        ) ?? [],
      ).map((row) => {
        const rowId = row.dataset.rowId ? Number(row.dataset.rowId) : Number.NaN;
        return {
          origin: row.dataset.origin ?? null,
          rowId: Number.isFinite(rowId) ? rowId : null,
          status: row.dataset.status ?? null,
          text: row.innerText.trim(),
        };
      });
    },
    testId(TID_V4_SESSION_PANE, paneId),
    TID_V4_ROW,
  );
}

/** Wait for structured compact marker; do not read localized labels. */
export async function waitForV4CompactMarker(
  expected: { status: string; origin: "manual" | "auto" },
  timeout = 90000,
) {
  await browser.waitUntil(
    async () =>
      (await getV4CompactMarkers()).some(
        (marker) => marker.status === expected.status && marker.origin === expected.origin,
      ),
    {
      timeout,
      timeoutMsg: `v4 compact marker did not reach ${expected.origin}/${expected.status}`,
    },
  );
}

/** Read the session title display (data-title projection attribute). */
export function getV4SessionTitle(): Promise<string | null> {
  return browser.execute((titleTestId) => {
    const el = document.querySelector<HTMLElement>(`[data-testid="${titleTestId}"]`);
    return el?.getAttribute("data-title") ?? null;
  }, TID_V4_SESSION_TITLE);
}

/** Rename from the sidebar right-click menu of the current session. */
export async function renameV4Session(title: string) {
  const { sessionId } = await getV4PaneSnapshot();
  if (!sessionId || sessionId === "draft")
    throw new Error("Renaming requires an established session");
  // Reason: Header no longer provides a rename form; the sidebar menu is the current product entry.
  const row = $(`[data-testid="${TID_TASK_ITEM}-${sessionId}"]`);
  await row.waitForDisplayed({ timeout: 15000 });
  await row.click({ button: "right" });
  const rename = $(
    '//*[@role="menuitem" and (normalize-space(.)="重命名任务" or normalize-space(.)="Rename task")]',
  );
  await rename.waitForDisplayed({ timeout: 15000 });
  await rename.click();
  const input = $('[role="dialog"] input');
  await input.waitForDisplayed({ timeout: 15000 });
  await input.setValue(title);
  await input.addValue("\uE007");
  await input.waitForExist({ reverse: true, timeout: 15000 });
}

/** Double-click the task row to open the same rename pop-up window; the view distinguishes two sets of row components by project and by group. */
export async function renameV4SessionByDoubleClick(
  title: string,
  options: { view?: "projects" | "grouped" } = {},
) {
  const { sessionId } = await getV4PaneSnapshot();
  if (!sessionId || sessionId === "draft")
    throw new Error("Renaming requires an established session");
  const rowSelector = `[data-testid="${TID_TASK_ITEM}-${sessionId}"]`;
  const row =
    options.view === "grouped"
      ? $(`[data-testid="task-grouped-view"] ${rowSelector}`)
      : $(rowSelector);
  await row.waitForDisplayed({ timeout: 15000 });
  await row.doubleClick();
  const dialog = $('[role="dialog"]');
  await dialog.waitForDisplayed({ timeout: 15000 });
  expect(await $$('[role="dialog"]').length).toBe(1);
  const input = dialog.$("input");
  await input.waitForDisplayed({ timeout: 15000 });
  // Double-clicking the entry must reuse the pop-up window of the right-click menu and pre-fill the current title.
  expect(await input.getValue()).not.toBe("");
  await input.setValue(title);
  await input.addValue("\uE007");
  await dialog.waitForExist({ reverse: true, timeout: 15000 });
}

/** Read input control strip: autoDrain (data-auto-drain) and followupMode (data-followup-mode). */
export function getV4InputControlState(): Promise<{
  autoDrain: string | null;
  followupMode: string | null;
}> {
  return browser.execute(
    (autoDrainTestId, followupTestId) => {
      const autoBtn = document.querySelector<HTMLElement>(`[data-testid="${autoDrainTestId}"]`);
      const followupBtn = document.querySelector<HTMLElement>(`[data-testid="${followupTestId}"]`);
      return {
        autoDrain: autoBtn?.getAttribute("data-auto-drain") ?? null,
        followupMode: followupBtn?.getAttribute("data-followup-mode") ?? null,
      };
    },
    TID_V4_AUTODRAIN_TOGGLE,
    TID_V4_FOLLOWUP_TOGGLE,
  );
}

/** Click the autoDrain switch (setAutoDrain command). */
export async function clickV4AutoDrainToggle() {
  return clickTestIdByDom(TID_V4_AUTODRAIN_TOGGLE, {
    timeout: 15000,
    timeoutMsg: "v4 autoDrain toggle did not appear",
  });
}

/** Click the followupMode switch (setFollowupMode command). */
export async function clickV4FollowupToggle() {
  return clickTestIdByDom(TID_V4_FOLLOWUP_TOGGLE, {
    timeout: 15000,
    timeoutMsg: "v4 followupMode toggle did not appear",
  });
}

/** Drag a queue item to the target queue item (press queueItemId). */
export async function dragV4QueueItemOnto(sourceQueueItemId: string, targetQueueItemId: string) {
  const positions = (await browser.execute(
    (sourceId, targetId) => {
      const dragHandle = Array.from(
        document.querySelectorAll<HTMLElement>('[data-v4-queue-drag-handle="true"]'),
      ).find((el) => el.getAttribute("data-queue-item-id") === sourceId);
      const targetItem = Array.from(
        document.querySelectorAll<HTMLElement>("li[data-queue-item-id]"),
      ).find((el) => el.getAttribute("data-queue-item-id") === targetId);

      if (!dragHandle || !targetItem) {
        return {
          ok: false,
          reason: "missing-element",
          hasDragHandle: Boolean(dragHandle),
          hasTargetItem: Boolean(targetItem),
        };
      }

      const dragRect = dragHandle.getBoundingClientRect();
      const targetRect = targetItem.getBoundingClientRect();
      return {
        ok: true,
        startX: Math.round(dragRect.left + dragRect.width / 2),
        startY: Math.round(dragRect.top + dragRect.height / 2),
        endX: Math.round(targetRect.left + targetRect.width / 2),
        endY: Math.round(targetRect.top + targetRect.height / 2),
      };
    },
    sourceQueueItemId,
    targetQueueItemId,
  )) as
    | { ok: true; startX: number; startY: number; endX: number; endY: number }
    | {
        ok: false;
        reason: string;
        hasDragHandle: boolean;
        hasTargetItem: boolean;
      };

  if (!positions.ok) {
    throw new Error(`v4 queue item drag element does not exist: ${JSON.stringify(positions)}`);
  }

  await browser.performActions([
    {
      id: "v4-queue-drag-pointer",
      type: "pointer",
      parameters: { pointerType: "mouse" },
      actions: [
        {
          type: "pointerMove",
          duration: 0,
          x: positions.startX,
          y: positions.startY,
        },
        { type: "pointerDown", button: 0 },
        { type: "pause", duration: 80 },
        {
          type: "pointerMove",
          duration: 120,
          x: positions.startX,
          y: positions.startY - 10,
        },
        {
          type: "pointerMove",
          duration: 260,
          x: positions.endX,
          y: positions.endY,
        },
        { type: "pointerUp", button: 0 },
      ],
    },
  ]);
  await browser.releaseActions();

  // Reason for repair: dnd-kit will block the click immediately after dragging, and E2E uses a blank click to consume this block.
  // Prevent subsequent button clicks from being accidentally swallowed.
  await browser.execute(() => {
    document.body.dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        view: window,
      }),
    );
  });
  await browser.pause(50);
}

// ── M5④ Virtual scrolling: timeline scrolling status reading and writing ──
// After virtualization, the DOM only has mounted turn units; the raw row numbers go through the timeline container respectively.
// data-window-row-count(rows.window) and data-total-row-count(rows.totalCount),
// Avoid mixing the three units of measurement: mounted unit, logical unit, and persistent raw row.

export interface V4TimelineScrollState {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  /**raw projection window number of lines. */
  windowRowCount: number;
  /** turn-level logical render unit number. */
  renderUnitCount: number;
  /** Total row count (data-total-row-count). */
  totalRowCount: number;
  /** Bottom following state (data-following: "true" | "false"). */
  following: string | null;
  /** The number of turn units actually mounted to the DOM (virtualization window + overscan). */
  mountedRenderUnitCount: number;
  /** Whether the "Back to Bottom" button appears. */
  hasBackToBottom: boolean;
}

export function getV4TimelineScrollState(): Promise<V4TimelineScrollState> {
  return browser.execute(
    (timelineTestId, bottomTestId) => {
      const timeline = document.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
      return {
        scrollTop: timeline?.scrollTop ?? 0,
        scrollHeight: timeline?.scrollHeight ?? 0,
        clientHeight: timeline?.clientHeight ?? 0,
        windowRowCount: Number(timeline?.getAttribute("data-window-row-count") ?? 0),
        renderUnitCount: Number(timeline?.getAttribute("data-render-unit-count") ?? 0),
        totalRowCount: Number(timeline?.getAttribute("data-total-row-count") ?? 0),
        following: timeline?.getAttribute("data-following") ?? null,
        mountedRenderUnitCount:
          timeline?.querySelectorAll('[data-v4-turn-unit="true"]').length ?? 0,
        hasBackToBottom: Boolean(document.querySelector(`[data-testid="${bottomTestId}"]`)),
      };
    },
    TID_V4_TIMELINE,
    TID_V4_TIMELINE_BOTTOM,
  );
}

/**
 * Scroll the timeline to the top (scrollTop=0, trigger the native scroll event → cancel the bottom follow),
 * And wait until the virtualized window is aligned to the new scroll position before returning.
 *
 * Bugfix (virtualization semantics): After scrollTop is assigned, the scroll event will not be dispatched until the next rendering frame.
 * The virtualizer only re-renders the top row when it receives the event - during this time the DOM is still the old bottom window
 * (Actual measurement: After scrollTop=0, the old row 58..72 is still hanging at 3272px below the viewport). At this time, there is no
 * Any line. CDP execute round-trip is faster than one frame, and the caller's subsequent DOM sample will read the expiration window.
 * Here, wait until "a line actually falls into the viewport" (the virtual window has been aligned with the current scroll position) before returning.
 * Note that you cannot wait for scrollTop to stop at 0: loadOlder will be triggered when it reaches the top, and prepend anchoring will immediately
 * scrollTop translates to a new value maintaining the reading position (this is exactly the semantics being tested), 0 is just transient.
 */
export async function scrollV4TimelineToTop() {
  await browser.execute((timelineTestId) => {
    const timeline = document.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
    if (!timeline) return;
    // Reason for repair: ConversationTimeline will first use wheel/touch/key to record the real user intention.
    // Script scrolling that only writes scrollTop may be classified as virtualization correction by the layout protection window, continuing to keep the bottom following.
    timeline.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -600 }),
    );
    timeline.scrollTop = 0;
    timeline.dispatchEvent(new Event("scroll"));
  }, TID_V4_TIMELINE);
  await browser.waitUntil(
    async () =>
      browser.execute(
        (timelineTestId, rowPrefix) => {
          const timeline = document.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
          if (!timeline) return false;
          const timelineTop = timeline.getBoundingClientRect().top;
          const viewportHeight = timeline.clientHeight;
          return Array.from(
            timeline.querySelectorAll<HTMLElement>(`[data-testid^="${rowPrefix}-"]`),
          ).some((row) => {
            const rect = row.getBoundingClientRect();
            return rect.bottom - timelineTop > 0 && rect.top - timelineTop < viewportHeight;
          });
        },
        TID_V4_TIMELINE,
        TID_V4_ROW,
      ),
    {
      timeout: 15000,
      timeoutMsg:
        "After scrollTop=0 the virtualized window did not align to the scroll position (no rows ever in the viewport)",
    },
  );
}

/** Click the "Return to the bottom" button (resume following and posting to the bottom). */
export async function clickV4TimelineBackToBottom() {
  return clickTestIdByDom(TID_V4_TIMELINE_BOTTOM, {
    timeout: 15000,
    timeoutMsg: "v4 back-to-bottom button did not appear",
  });
}

// ── TN: v4 dialogue turn navigation minimap ──

export interface V4TurnNavigatorState {
  centerOffsetPx: number;
  composerLeftGutterPx: number;
  exists: boolean;
  firstItemLeftOffsetPx: number;
  visible: boolean;
  itemCount: number;
  paneWidthPx: number;
  items: Array<{
    active: boolean;
    height: number;
    left: number;
    testId: string;
    top: number;
    turnId: string | null;
    unitIndex: number | null;
    visualColorTone: string | null;
    visualScale: number | null;
    visualTone: string | null;
  }>;
}

export function getV4TurnNavigatorState(): Promise<V4TurnNavigatorState> {
  return browser.execute(
    (navigatorTestId, itemPrefix, timelineTestId, composerTestId, sessionPaneTestId) => {
      const pane = document.querySelector<HTMLElement>(`[data-testid="${sessionPaneTestId}"]`);
      const scope: Document | HTMLElement = pane ?? document;
      const navigator = scope.querySelector<HTMLElement>(`[data-testid="${navigatorTestId}"]`);
      const timeline = scope.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
      const composer = scope.querySelector<HTMLElement>(`[data-testid="${composerTestId}"]`);
      const style = navigator ? window.getComputedStyle(navigator) : null;
      const rect = navigator?.getBoundingClientRect();
      const timelineRect = timeline?.getBoundingClientRect();
      const composerRect = composer?.getBoundingClientRect();
      const paneRect = pane?.getBoundingClientRect();
      const items = Array.from(
        navigator?.querySelectorAll<HTMLElement>(`[data-testid^="${itemPrefix}-"]`) ?? [],
      ).map((el) => {
        const itemRect = el.getBoundingClientRect();
        return {
          active: el.getAttribute("data-active") === "true",
          height: itemRect.height,
          left: itemRect.left,
          testId: el.dataset.testid ?? "",
          top: itemRect.top,
          turnId: el.getAttribute("data-turn-id"),
          unitIndex:
            el.getAttribute("data-unit-index") === null
              ? null
              : Number(el.getAttribute("data-unit-index")),
          visualColorTone: el.getAttribute("data-visual-color-tone"),
          visualScale:
            el.getAttribute("data-visual-scale") === null
              ? null
              : Number(el.getAttribute("data-visual-scale")),
          visualTone: el.getAttribute("data-visual-tone"),
        };
      });
      const firstItemLeftOffsetPx =
        items[0] && timelineRect ? items[0].left - timelineRect.left : Number.NaN;
      const firstItem = items[0];
      const lastItem = items.at(-1);
      const stackCenter =
        firstItem && lastItem ? (firstItem.top + lastItem.top + lastItem.height) / 2 : Number.NaN;
      const timelineCenter = timelineRect ? timelineRect.top + timelineRect.height / 2 : Number.NaN;
      return {
        centerOffsetPx: stackCenter - timelineCenter,
        composerLeftGutterPx:
          composerRect && timelineRect ? composerRect.left - timelineRect.left : Number.NaN,
        exists: Boolean(navigator),
        firstItemLeftOffsetPx,
        visible: Boolean(
          navigator &&
          style &&
          rect &&
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          rect.width > 0 &&
          rect.height > 0,
        ),
        itemCount: items.length,
        items,
        paneWidthPx: paneRect?.width ?? Number.NaN,
      };
    },
    TID_V4_TURN_NAVIGATOR,
    TID_V4_TURN_NAVIGATOR_ITEM,
    TID_V4_TIMELINE,
    TID_V4_COMPOSER,
    testId(TID_V4_SESSION_PANE, V4_MAIN_PANE_ID),
  );
}

export async function waitForV4TurnNavigator(
  predicate: (state: V4TurnNavigatorState) => boolean,
  timeoutMsg: string,
  timeout = 30000,
) {
  let latest: V4TurnNavigatorState | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getV4TurnNavigatorState();
        return predicate(latest);
      },
      { timeout, timeoutMsg },
    );
  } catch (error) {
    latest = await getV4TurnNavigatorState();
    throw new Error(`${timeoutMsg}; latest=${JSON.stringify(latest)}`, {
      cause: error,
    });
  }
  return getV4TurnNavigatorState();
}

async function getV4TurnNavigatorItemTestIdByIndex(index: number) {
  const state = await getV4TurnNavigatorState();
  const item = state.items[index];
  if (!item) {
    throw new Error(
      `v4 turn navigator item does not exist: index=${index}; latest=${JSON.stringify(state)}`,
    );
  }
  return item.testId;
}

export async function hoverV4TurnNavigatorItemByIndex(index: number) {
  const itemTestId = await getV4TurnNavigatorItemTestIdByIndex(index);
  const item = $(sel(itemTestId));
  await item.waitForDisplayed({ timeout: 15000 });
  await item.moveTo();
  return itemTestId;
}

export async function focusV4TurnNavigatorItemByIndex(index: number) {
  const itemTestId = await getV4TurnNavigatorItemTestIdByIndex(index);
  await browser.execute((currentTestId) => {
    document.querySelector<HTMLElement>(`[data-testid="${currentTestId}"]`)?.focus();
  }, itemTestId);
  return itemTestId;
}

export async function clickV4TurnNavigatorItemByIndex(index: number) {
  const itemTestId = await getV4TurnNavigatorItemTestIdByIndex(index);
  await browser.execute((currentTestId) => {
    document.querySelector<HTMLButtonElement>(`[data-testid="${currentTestId}"]`)?.click();
  }, itemTestId);
  return itemTestId;
}

export function getV4TurnNavigatorTooltipText(): Promise<string> {
  return browser.execute((tooltipPrefix) => {
    const tooltip = document.querySelector<HTMLElement>(`[data-testid^="${tooltipPrefix}-"]`);
    return (tooltip?.innerText ?? "").replace(/ /g, " ");
  }, TID_V4_TURN_NAVIGATOR_TOOLTIP);
}

export async function waitForV4TurnNavigatorTooltip(
  predicate: (text: string) => boolean,
  timeoutMsg: string,
  timeout = 15000,
) {
  let latest = "";
  try {
    await browser.waitUntil(
      async () => {
        latest = await getV4TurnNavigatorTooltipText();
        return predicate(latest);
      },
      { timeout, timeoutMsg },
    );
  } catch (error) {
    latest = await getV4TurnNavigatorTooltipText();
    throw new Error(`${timeoutMsg}; latest=${JSON.stringify(latest)}`, {
      cause: error,
    });
  }
  return getV4TurnNavigatorTooltipText();
}

// ── M5⑤ split screen (Layout/Focus two layers): pane-level positioning and focus assertion ──
// After splitting the screen, the same testid (composer input/send, etc.) will have one copy in each of the two panes, and the global helper will only
// Hit the first one in DOM order (primary). For the following helpers, always press v4-pane-shell-<paneId> first
// The closing scope is repositioned and the focus assertion reads the shell's data-focused.

/** Read the paneId of the currently focused pane (the shell of data-focused="true"); no shell returns null. */
export function getV4FocusedPaneId(): Promise<string | null> {
  return browser.execute((shellPrefix) => {
    const focused = document.querySelector<HTMLElement>(
      `[data-testid^="${shellPrefix}-"][data-focused="true"]`,
    );
    return focused?.getAttribute("data-pane-id") ?? null;
  }, TID_V4_PANE_SHELL);
}

/** Click on the sidebar session item and wait for the primary pane to bind to the session. */
export async function selectV4TaskById(sessionId: string, taskListTimeout = 15000) {
  await clickTestIdByDom(testId(TID_TASK_ITEM, sessionId), {
    timeout: taskListTimeout,
    timeoutMsg: `Task list has no clickable v4 task: ${sessionId}`,
  });
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === sessionId,
    `Primary pane did not switch to ${sessionId} after clicking the sidebar task`,
    30000,
    V4_MAIN_PANE_ID,
  );
}

/** Dispatch pointerdown on pane shell (Focus layer onPointerDownCapture → focus on the pane). */
export async function focusV4Pane(paneId: string) {
  const dispatched = await browser.execute(
    (shellTestId) => {
      const shell = document.querySelector<HTMLElement>(`[data-testid="${shellTestId}"]`);
      if (!shell) return false;
      shell.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
      return true;
    },
    testId(TID_V4_PANE_SHELL, paneId),
  );
  if (!dispatched) {
    throw new Error(`focusV4Pane: pane shell does not exist: ${paneId}`);
  }
  await browser.waitUntil(async () => (await getV4FocusedPaneId()) === paneId, {
    timeout: 15000,
    timeoutMsg: `Pane ${paneId} did not receive focus`,
  });
}

/** Click stop within the pane scope (global TID_V4_STOP will hit the first pane in the DOM sequence when the screen is split). */
export async function clickV4StopInPane(paneId: string) {
  const clicked = await browser.execute(
    (shellTestId, stopTestId) => {
      const shell = document.querySelector<HTMLElement>(`[data-testid="${shellTestId}"]`);
      const btn = shell?.querySelector<HTMLButtonElement>(`[data-testid="${stopTestId}"]`);
      btn?.click();
      return Boolean(btn);
    },
    testId(TID_V4_PANE_SHELL, paneId),
    TID_V4_STOP,
  );
  if (!clicked) {
    throw new Error(`Pane ${paneId} has no clickable stop button`);
  }
}

/** The session pane snapshot of the split-screen pane within the pane scope (by paneId). */
export async function waitForV4PaneById(
  paneId: string,
  predicate: (snapshot: V4PaneSnapshot) => boolean,
  timeoutMsg: string,
  timeout = 30000,
) {
  return waitForV4Pane(predicate, timeoutMsg, timeout, paneId);
}

/** Write the composer text in the pane scope and click send (same as sendV4Prompt, but close by paneId). */
export async function sendV4PromptInPane(paneId: string, prompt: string) {
  const paneShellTestId = testId(TID_V4_PANE_SHELL, paneId);
  // M5: composer is Lexical contenteditable - write to __pixcodeLexicalInputE2E mounted by the editor
  // bridge (drives the real editor state); bridge.focus() also drives the Focus layer → composer belongs to this pane.
  await browser.waitUntil(
    async () =>
      browser.execute(
        (shellTestId, inputTestId, nextValue) => {
          const shell = document.querySelector<HTMLElement>(`[data-testid="${shellTestId}"]`);
          const element = shell?.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
          if (!element) return false;
          const bridge = (
            element as HTMLElement & {
              __pixcodeLexicalInputE2E?: {
                focus: () => void;
                getText: () => string;
                setText: (text: string) => void;
              };
            }
          ).__pixcodeLexicalInputE2E;
          if (!bridge) return false;
          bridge.focus();
          bridge.setText(nextValue);
          return bridge.getText() === nextValue;
        },
        paneShellTestId,
        TID_V4_COMPOSER_INPUT,
        prompt,
      ),
    {
      timeout: 15000,
      timeoutMsg: `The composer input in pane ${paneId} did not appear or is not editable`,
    },
  );
  await browser.waitUntil(
    async () =>
      browser.execute(
        (shellTestId, sendTestId) => {
          const shell = document.querySelector<HTMLElement>(`[data-testid="${shellTestId}"]`);
          const button = shell?.querySelector<HTMLButtonElement>(`[data-testid="${sendTestId}"]`);
          if (!button || button.disabled) return false;
          button.click();
          return true;
        },
        paneShellTestId,
        TID_V4_COMPOSER_SEND,
      ),
    {
      timeout: 30000,
      timeoutMsg: `The send button in pane ${paneId} did not become enabled`,
    },
  );
}

/** Wait for the v4 permission pop-up window to appear (V4InteractionDialogs → PermissionDialog, role=listbox). */
export function hasV4PermissionDialog(): Promise<boolean> {
  return browser.execute(() => {
    const normalize = (value: string | null | undefined) => (value ?? "").replace(/ /g, " ").trim();
    return Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"]')).some(
      (element) => {
        const label = normalize(element.getAttribute("aria-label"));
        return label === "Permission required" || label === "需要权限";
      },
    );
  });
}

/** When V4 normal permission declares freeText capability, the bottom input line must actually be mounted. */
export function hasV4PermissionFeedbackInput(): Promise<boolean> {
  return browser.execute(() =>
    Boolean(
      document.querySelector(
        'textarea[aria-label="Optional feedback for the model when denying"],textarea[aria-label="拒绝时给模型的可选反馈"]',
      ),
    ),
  );
}

export async function waitForV4PermissionDialog(timeout = 60000) {
  await browser.waitUntil(hasV4PermissionDialog, {
    timeout,
    timeoutMsg: "v4 permission dialog did not appear",
  });
}

export interface V4PermissionRuleScope {
  kind: "exact" | "prefix";
  text: string;
}

export async function getV4PermissionRuleScopes(): Promise<V4PermissionRuleScope[]> {
  return browser.execute(() => {
    const normalize = (value: string | null | undefined) => (value ?? "").replace(/ /g, " ").trim();
    const listbox = Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"]')).find(
      (element) => {
        const label = normalize(element.getAttribute("aria-label"));
        return label === "Permission required" || label === "需要权限";
      },
    );
    return Array.from(
      listbox?.querySelectorAll<HTMLElement>("[data-permission-rule-scope]") ?? [],
    ).map((element) => ({
      kind: element.getAttribute("data-permission-rule-scope") === "prefix" ? "prefix" : "exact",
      text: normalize(element.innerText),
    }));
  });
}

export interface V4PermissionDockState {
  inDock: boolean;
  composerMounted: boolean;
  composerHidden: boolean;
  interactionBeforeComposer: boolean;
  composerAriaHidden: string | null;
  composerDisplay: string | null;
}

async function readV4PermissionDockState(): Promise<V4PermissionDockState> {
  return browser.execute((composerTestId) => {
    const normalize = (v: string | null | undefined) => (v ?? "").replace(/ /g, " ").trim();
    const listbox = Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"]')).find(
      (el) => {
        const label = normalize(el.getAttribute("aria-label"));
        return label === "Permission required" || label === "需要权限";
      },
    );
    const dock = listbox?.closest<HTMLElement>('[data-v4-composer-dock="true"]') ?? null;
    const composer = dock?.querySelector<HTMLElement>(`[data-testid="${composerTestId}"]`) ?? null;
    const composerDisplay = composer ? getComputedStyle(composer).display : null;
    const interactionBeforeComposer = Boolean(
      listbox &&
      composer &&
      listbox.compareDocumentPosition(composer) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    return {
      inDock: Boolean(dock),
      composerMounted: Boolean(composer),
      composerHidden:
        composer?.getAttribute("aria-hidden") === "true" && composerDisplay === "none",
      interactionBeforeComposer,
      composerAriaHidden: composer?.getAttribute("aria-hidden") ?? null,
      composerDisplay,
    };
  }, TID_V4_COMPOSER);
}

/**
 * Wait for the real permission pop-up window to enter the v4 composer dock, and confirm that during the blocking period, composer is only hidden and not uninstalled.
 */
export async function waitForV4PermissionDialogInComposerDock(timeout = 60000) {
  await waitForV4PermissionDialog(timeout);
  await browser.waitUntil(
    async () => {
      const state = await readV4PermissionDockState();
      return (
        state.inDock &&
        state.composerMounted &&
        state.composerHidden &&
        state.interactionBeforeComposer
      );
    },
    {
      timeout,
      timeoutMsg:
        "v4 permission dialog did not enter the composer dock or the composer was not hidden correctly",
    },
  );
  return readV4PermissionDockState();
}

/**
 * The first option of the approval v4 permission pop-up window (Allow once). The first item of PermissionDialog is selected by default.
 * Clicking on a selected item confirms the onRespond → resolveInteraction command. Click twice to be sure
 *(If you just select it the first time, confirm it the second time).
 */
export async function approveV4Permission(feedback?: string) {
  await waitForV4PermissionDialog();
  if (feedback !== undefined) {
    const input = await $(
      'textarea[aria-label="Optional feedback for the model when denying"],textarea[aria-label="拒绝时给模型的可选反馈"]',
    );
    await input.waitForDisplayed({ timeout: 15000 });
    await input.setValue(feedback);
  }
  const confirmFirstOption = () =>
    browser.execute(() => {
      const normalize = (v: string | null | undefined) => (v ?? "").replace(/ /g, " ").trim();
      const listbox = Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"]')).find(
        (el) => {
          const label = normalize(el.getAttribute("aria-label"));
          return label === "Permission required" || label === "需要权限";
        },
      );
      const option = listbox?.querySelector<HTMLButtonElement>('button[role="option"]');
      option?.click();
      return Boolean(option);
    });
  await confirmFirstOption();
  // When the pop-up window disappears, it is deemed to have been answered; if the first click only selects, click again to confirm.
  const dismissed = await browser
    .waitUntil(
      async () => {
        const stillOpen = await browser.execute(() => {
          const normalize = (v: string | null | undefined) => (v ?? "").replace(/ /g, " ").trim();
          return Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"]')).some(
            (el) => {
              const label = normalize(el.getAttribute("aria-label"));
              return label === "Permission required" || label === "需要权限";
            },
          );
        });
        if (stillOpen) {
          await confirmFirstOption();
          return false;
        }
        return true;
      },
      { timeout: 15000, timeoutMsg: "v4 permission dialog did not close after approval" },
    )
    .then(() => true)
    .catch(() => false);
  return dismissed;
}

/** Fill in the rejection feedback and confirm Deny. The feedback uses the same resolveInteraction response. */
export async function denyV4PermissionWithFeedback(feedback: string, submitWithEnter = false) {
  await waitForV4PermissionDialog();
  const input = await $(
    'textarea[aria-label="Optional feedback for the model when denying"],textarea[aria-label="拒绝时给模型的可选反馈"]',
  );
  await input.waitForDisplayed({ timeout: 15000 });
  await input.setValue(feedback);

  // Blank input lines cannot be submitted; ordinary Deny can still be confirmed and only the basic rejection copy will be returned.
  if (!feedback.trim() && !submitWithEnter) {
    await browser.execute(() => {
      document
        .querySelector<HTMLButtonElement>('[role="option"][data-permission-option-kind^="reject"]')
        ?.focus();
    });
  }
  await browser.waitUntil(
    () =>
      browser.execute((hasFeedback: boolean) => {
        const selectedDeny = document.querySelector(
          '[role="option"][data-permission-option-kind^="reject"][aria-selected="true"]',
        );
        const input = document.querySelector<HTMLTextAreaElement>(
          'textarea[aria-label="Optional feedback for the model when denying"],textarea[aria-label="拒绝时给模型的可选反馈"]',
        );
        return hasFeedback
          ? !selectedDeny &&
              document.activeElement === input &&
              input?.parentElement?.classList.contains("bg-selected")
          : Boolean(selectedDeny);
      }, Boolean(feedback.trim())),
    {
      timeout: 5000,
      timeoutMsg:
        "Independent selection states of the permission feedback row and plain Deny do not match expectations",
    },
  );

  if (submitWithEnter) {
    await input.click();
    await browser.keys("Enter");
  }

  const clicked = submitWithEnter
    ? true
    : await browser.execute(() => {
        const normalize = (v: string | null | undefined) => (v ?? "").replace(/ /g, " ").trim();
        const listbox = Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"]')).find(
          (el) => {
            const label = normalize(el.getAttribute("aria-label"));
            return label === "Permission required" || label === "需要权限";
          },
        );
        // Position according to the stable blocking interaction area to avoid relying on the direct parent node of the listbox after adding visual grouping.
        const confirmButton = listbox
          ?.closest('[data-v4-composer-dock="true"]')
          ?.querySelector<HTMLButtonElement>(
            'button[aria-label="Confirm"],button[aria-label="确认"]',
          );
        confirmButton?.click();
        return Boolean(confirmButton);
      });
  if (!clicked) return false;

  return browser
    .waitUntil(async () => !(await hasV4PermissionDialog()), {
      timeout: 15000,
      timeoutMsg: "v4 permission dialog did not close after denial",
    })
    .then(() => true)
    .catch(() => false);
}

/** Select project-level always allow options carrying CLI suggestions. */
export async function approveV4PermissionAlways() {
  await waitForV4PermissionDialog();
  const confirmAlwaysOption = () =>
    browser.execute(() => {
      const normalize = (value: string | null | undefined) =>
        (value ?? "").replace(/ /g, " ").trim();
      const listbox = Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"]')).find(
        (element) => {
          const label = normalize(element.getAttribute("aria-label"));
          return label === "Permission required" || label === "需要权限";
        },
      );
      const option = Array.from(
        listbox?.querySelectorAll<HTMLButtonElement>('button[role="option"]') ?? [],
      ).find((button) => button.dataset.permissionOptionKind === "allowAlways");
      option?.click();
      return Boolean(option);
    });

  if (!(await confirmAlwaysOption())) return false;
  return browser
    .waitUntil(
      async () => {
        const stillOpen = await hasV4PermissionDialog();
        if (stillOpen) {
          await confirmAlwaysOption();
          return false;
        }
        return true;
      },
      {
        timeout: 15000,
        timeoutMsg: "v4 permission dialog did not close after Allow for this project",
      },
    )
    .then(() => true)
    .catch(() => false);
}

// ── M5 composer toolbar/slash panel──

/** Read composer current text (Lexical E2E bridge). Returns null if the bridge is not mounted. */
export function getV4ComposerText(): Promise<string | null> {
  return browser.execute((inputTestId) => {
    const element = document.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
    const bridge = (
      element as (HTMLElement & { __pixcodeLexicalInputE2E?: { getText: () => string } }) | null
    )?.__pixcodeLexicalInputE2E;
    return bridge ? bridge.getText() : null;
  }, TID_V4_COMPOSER_INPUT);
}

/** Whether the composer body or its Lexical child node currently holds focus. */
export function isV4ComposerFocused(): Promise<boolean> {
  return browser.execute((inputTestId) => {
    const element = document.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
    return Boolean(element && document.activeElement && element.contains(document.activeElement));
  }, TID_V4_COMPOSER_INPUT);
}

/** Read the observable file name and ready status of the composer attachment card. */
export function getV4ComposerAttachments(): Promise<
  Array<{ text: string; kind: string | null; uploadStatus: string | null }>
> {
  return browser.execute(
    (attachmentPrefix) =>
      Array.from(document.querySelectorAll<HTMLElement>(`[data-testid^="${attachmentPrefix}-"]`))
        .filter((element) => element.hasAttribute("data-upload-status"))
        .map((element) => {
          // Bug reason: The media card only displays thumbnails according to product design, and the file name is in img alt; read
          // innerText will misjudge the ready image as "the attachment is not ready".
          const mediaFilename = element.querySelector<HTMLImageElement>("img[alt]")?.alt.trim();
          return {
            text: mediaFilename || (element.innerText || element.textContent || "").trim(),
            kind: element.getAttribute("data-composer-attachment-kind"),
            uploadStatus: element.getAttribute("data-upload-status"),
          };
        }),
    TID_V4_ATTACHMENT,
  );
}

/** slash Whether the candidate panel appears. */
export function hasV4SlashPanel(): Promise<boolean> {
  return browser.execute(
    (panelTestId) => Boolean(document.querySelector(`[data-testid="${panelTestId}"]`)),
    TID_PROMPT_SUGGESTION_PANEL,
  );
}

/** Read the current candidate id of the slash panel (such as "slash:compact"). */
export function getV4SlashOptionIds(): Promise<string[]> {
  return browser.execute((optionPrefix) => {
    return Array.from(
      document.querySelectorAll<HTMLElement>(`[data-testid^="${optionPrefix}-"]`),
    ).map((element) => element.getAttribute("data-option-id") ?? "");
  }, TID_PROMPT_SUGGESTION_OPTION);
}

/** Wait for the slash panel to appear with target candidates. */
export async function waitForV4SlashOption(optionId: string, timeout = 15000) {
  await browser.waitUntil(
    async () => (await hasV4SlashPanel()) && (await getV4SlashOptionIds()).includes(optionId),
    {
      timeout,
      timeoutMsg: `Slash panel did not show the candidate: ${optionId}`,
    },
  );
}

/**
 * Click on the slash candidate. Panel options are confirmed on mousedown (preventDefault to prevent blur),
 * element.click() does not dispatch mousedown, it is dispatched explicitly here.
 */
export async function clickV4SlashOption(optionId: string) {
  const optionTestId = testId(TID_PROMPT_SUGGESTION_OPTION, optionId);
  let dispatched = false;
  await browser.waitUntil(
    async () => {
      // Bug root cause: Windows Skill option id contains backslash, dynamic CSS selector cannot accurately hit;
      // At the same time, React may remount nodes during candidate loading, so positioning and mousedown must be retried within a query.
      dispatched = await browser.execute(dispatchMouseDownByExactTestId, optionTestId);
      return dispatched;
    },
    {
      timeout: 15000,
      timeoutMsg: `Slash panel candidate is not clickable: ${optionId}`,
    },
  );
  return dispatched;
}

/** Toggle draft permissions via the Composer toolbar and explicitly confirm entering full access. */
export async function switchV4Mode(mode: string) {
  const previous = mode === "yolo" ? (await getV4ModelConfig()).mode : null;
  await selectRadixOption(
    TID_CHAT_MODE_SELECT_TRIGGER,
    testId(TID_CHAT_MODE_SELECT_ITEM, mode),
    `v4 mode picker did not show the target mode item: ${mode}`,
  );
  if (mode === "yolo" && previous !== "yolo") {
    const risk = $('[data-testid="yolo-confirmation-risk"]');
    await risk.waitForClickable();
    await risk.click();
    const confirm = $('[data-testid="yolo-confirmation-confirm"]');
    await confirm.waitForClickable();
    await confirm.click();
    await $('[data-testid="yolo-confirmation-dialog"]').waitForDisplayed({ reverse: true });
  }
}

/** Read config projection extension anchors (data-mode/data-usage-*, M5 additive). */
export function getV4ConfigProjection(): Promise<{
  mode: string | null;
  planEnabled: boolean;
  usageUsed: number;
  usageMax: number;
}> {
  return browser.execute((modelTestId) => {
    const el = document.querySelector<HTMLElement>(`[data-testid="${modelTestId}"]`);
    return {
      mode: el?.getAttribute("data-mode") ?? null,
      usageUsed: Number(el?.getAttribute("data-usage-used") || 0),
      planEnabled: el?.getAttribute("data-plan-enabled") === "true",
      usageMax: Number(el?.getAttribute("data-usage-max") || 0),
    };
  }, TID_V4_MODEL_CONFIG);
}

// ── M5 composer mention（@/#/$）/ Attachment ──
// The mention panel shares the TID_PROMPT_SUGGESTION_PANEL / _OPTION contract with the slash panel,
// Therefore, the read/click primitive has the same origin as slash; it is distinguished by the option-id prefix (file:/session:/skill:).

/**
 * Wait for the mention panel to appear with candidates starting with prefix (such as "session:").
 * Returns the complete option-id of the first hit.
 */
export async function waitForV4MentionOptionPrefix(
  prefix: string,
  timeout = 15000,
): Promise<string> {
  let matched: string | undefined;
  await browser.waitUntil(
    async () => {
      if (!(await hasV4SlashPanel())) return false;
      matched = (await getV4SlashOptionIds()).find((id) => id.startsWith(prefix));
      return Boolean(matched);
    },
    {
      timeout,
      timeoutMsg: `Mention panel has no candidate starting with "${prefix}"`,
    },
  );
  return matched as string;
}

/** Add a File to v4 composer through the real paste event, and use the existing eager upload. */
export async function pasteV4ComposerFileAttachment(
  filename = "e2e-pasted.png",
  options: { base64?: string; mimeType?: string; pngBase64?: string } = {},
): Promise<string> {
  const pasted = await browser.execute(
    (inputTestId, fileName, explicitBase64, explicitPngBase64, explicitMimeType) => {
      const input = document.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
      const editable =
        input?.querySelector<HTMLElement>('[contenteditable="true"]') ??
        (input?.getAttribute("contenteditable") === "true" ? input : null);
      if (!editable) return false;
      // Reason for fix: Although the old fixture can be recognized as PNG by file, production JMP will reject its tail data;
      // Use 1×1 PNG that has been verified by the same decoder to avoid image E2E degradation into placeholder text before the business reads it.
      const imageBase64 =
        explicitBase64 ??
        explicitPngBase64 ??
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4AWMAAQAABQABNtCI3QAAAABJRU5ErkJggg==";
      const binary = atob(imageBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      const file = new File([bytes], fileName, { type: explicitMimeType ?? "image/png" });
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(file);
      const pasteEvent = new ClipboardEvent("paste", {
        clipboardData: dataTransfer,
        bubbles: true,
        cancelable: true,
      });
      editable.focus();
      editable.dispatchEvent(pasteEvent);
      return true;
    },
    TID_V4_COMPOSER_INPUT,
    filename,
    options.base64,
    options.pngBase64,
    options.mimeType,
  );
  if (!pasted) {
    throw new Error("v4 composer input did not appear; cannot dispatch the paste event");
  }
  return filename;
}

/** Distribute image files to v4 composer; retain the semantic entry of existing cases. */
export function pasteV4ComposerImageAttachment(
  filename = "e2e-pasted.png",
  options: { base64?: string; mimeType?: string; pngBase64?: string } = {},
): Promise<string> {
  return pasteV4ComposerFileAttachment(filename, options);
}

/** Wait for a user row to render the attachment cluster, returning the accessible file name of the file pill text and media thumbnails. */
export async function waitForV4RowAttachments(
  timeout = 60000,
  expectedNames: readonly string[] = [],
): Promise<string> {
  let text = "";
  await browser.waitUntil(
    async () => {
      text = await browser.execute((attachmentsPrefix) => {
        const el = document.querySelector<HTMLElement>(`[data-testid^="${attachmentsPrefix}-"]`);
        if (!el) return "";
        // Bug reason: The sent media only has thumbnails, the file name is carried by img alt, innerText cannot be used
        // Whether it is empty to determine whether the attachment cluster has been rendered.
        const visibleText = (el.innerText ?? "").trim();
        const mediaFilenames = Array.from(el.querySelectorAll<HTMLImageElement>("img[alt]"))
          .map((image) => image.alt.trim())
          .filter(Boolean);
        return [visibleText, ...mediaFilenames].filter(Boolean).join("\n");
      }, TID_V4_ROW_ATTACHMENTS);
      // Text cards and media thumbnails are mounted asynchronously; cases requiring a full set of attachments cannot treat the first card as ready for the full set.
      return text.trim().length > 0 && expectedNames.every((name) => text.includes(name));
    },
    {
      timeout,
      timeoutMsg: "User row did not render the attachment cluster (TID_V4_ROW_ATTACHMENTS)",
    },
  );
  return text;
}
