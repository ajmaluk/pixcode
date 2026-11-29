import { clearAppData, waitForDefaultWorkspaceReady } from "#e2e/helpers/desktop-app";
import { getTaskStoreSnapshot } from "#e2e/helpers/conversation-session-store";
import { getToastMessages } from "#e2e/helpers/conversation-session-toast";
import {
  UPSTREAM_SECONDARY_MODEL,
  UPSTREAM_SECONDARY_THOUGHT_LEVEL,
  ensureUpstreamModelForE2E,
  selectUpstreamModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  getV4ComposerText,
  getV4ConversationState,
  getV4Messages,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ComposerText,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

const FAIL_MARKER = "E2E_MODEL_SWITCH_RESTORE_REPRO_FAIL";
const SUCCESS_MARKER = "E2E_MODEL_SWITCH_RESTORE_REPRO_SUCCESS";
const ASSISTANT_TOKEN = "E2E_MODEL_SWITCH_RESTORE_REPRO_ASSISTANT_VISIBLE";

describe("Session area model configuration recovery swallowing message recurrence probe", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After the failure state, it will be sent directly without changing the configuration. Check whether the 429 subsequent messages will be swallowed.", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const failingPrompt = `${FAIL_MARKER}_${runId}: trigger quota-like failure.`;
    await sendPromptAndRequireUser(failingPrompt, "restore repro direct: failing-state prompt");
    await waitForSessionSettled("restore repro: failing state did not settle");

    const successPrompt = `${SUCCESS_MARKER}_${runId}: reply with the repro token.`;
    await sendPromptAndRequireUser(
      successPrompt,
      "restore repro direct: prompt succeeding after 429",
    );
    await assertAssistantSurvivesRendererReload(successPrompt);
  });

  it("After the failure state, the thinking depth is sent successfully. The assistant should still be visible after renderer reload.", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const failingPrompt = `${FAIL_MARKER}_${runId}: trigger quota-like failure.`;
    await sendPromptAndRequireUser(failingPrompt, "restore repro switch: failing-state prompt");
    await waitForSessionSettled("restore repro: failing state did not settle");

    if (UPSTREAM_SECONDARY_THOUGHT_LEVEL) {
      await selectUpstreamThoughtLevelValue(UPSTREAM_SECONDARY_THOUGHT_LEVEL);
    }

    const successPrompt = `${SUCCESS_MARKER}_${runId}: reply with the repro token.`;
    await sendPromptAndRequireUser(
      successPrompt,
      "restore repro switch: prompt succeeding after thought-level switch",
    );
    await assertAssistantSurvivesRendererReload(successPrompt);
  });

  it("After the model configuration is successfully restored, the renderer is rebuilt and the task is selected. The assistant should still be displayed.", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL);

    const runId = Date.now();
    const successPrompt = `${SUCCESS_MARKER}_${runId}: reply with the repro token.`;
    await sendPromptAndRequireUser(successPrompt, "restore repro success-only: success prompt");
    await assertAssistantSurvivesRendererReload(successPrompt);
  });

  it("After the model configuration is restored successfully, the WDIO session is rebuilt and the task assistant should still be displayed.", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL);

    const runId = Date.now();
    const successPrompt = `${SUCCESS_MARKER}_${runId}: reply with the repro token.`;
    await sendPromptAndRequireUser(successPrompt, "restore repro app-session: success prompt");
    await assertAssistantSurvivesAppSessionReload(successPrompt);
  });
});

async function sendPromptAndRequireUser(prompt: string, label: string) {
  try {
    await sendV4Prompt(prompt);
    await waitForV4ComposerText("", `${label} composer input was not cleared after sending`);
    await browser.waitUntil(
      async () => (await getV4Messages("user")).some((message) => message.text.includes(prompt)),
      {
        timeout: 20000,
        timeoutMsg: `${label} did not appear in visible user messages`,
      },
    );
  } catch (error) {
    throw new Error(
      [
        `${label} send/projection failed`,
        `prompt=${prompt}`,
        `diagnostics=${JSON.stringify(await collectReproDiagnostics())}`,
      ].join("\n"),
      { cause: error },
    );
  }
}

async function assertAssistantSurvivesRendererReload(successPrompt: string) {
  await waitForV4AssistantMessageContaining(ASSISTANT_TOKEN);
  const settled = await waitForV4ConversationState(
    (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
    "restore repro: did not return to idle after the successful reply",
    90000,
  );
  const sessionId = settled.sessionId || settled.taskId;
  if (!sessionId) {
    throw new Error(
      `restore repro: no sessionId after the successful reply: ${JSON.stringify(settled)}`,
    );
  }

  const beforeReload = {
    root: await getV4ConversationState(),
    messages: await getV4Messages(),
    store: await getTaskStoreSnapshot(sessionId),
  };
  expect(beforeReload.messages.some((message) => message.text.includes(ASSISTANT_TOKEN))).toBe(
    true,
  );

  // Reason for recurrence: In the user log, provider/runtime has generated and persisted replies. The suspect lies in the renderer.
  // Rebuilt desktop-continuous history recovery/projection. First use renderer reload to trigger the same type of UI reconstruction path.
  await reloadRendererAndRestoreSession(sessionId);

  let afterReload = {
    root: await getV4ConversationState(),
    messages: await getV4Messages(),
    store: await getTaskStoreSnapshot(sessionId),
  };
  await browser
    .waitUntil(
      async () => {
        afterReload = {
          root: await getV4ConversationState(),
          messages: await getV4Messages(),
          store: await getTaskStoreSnapshot(sessionId),
        };
        return afterReload.messages.some((message) => message.text.includes(ASSISTANT_TOKEN));
      },
      {
        timeout: 30000,
        interval: 500,
        timeoutMsg: "restore repro: timed out waiting for the assistant token after reload",
      },
    )
    .catch(() => undefined);
  const visibleText = afterReload.messages.map((message) => message.text).join("\n");
  if (!visibleText.includes(ASSISTANT_TOKEN)) {
    throw new Error(
      [
        "restore repro: assistant token not visible after reload",
        `prompt=${successPrompt}`,
        `token=${ASSISTANT_TOKEN}`,
        `before=${JSON.stringify(beforeReload)}`,
        `after=${JSON.stringify(afterReload)}`,
      ].join("\n"),
    );
  }
}

async function waitForSessionSettled(timeoutMsg: string) {
  await waitForV4ConversationState(
    (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 0,
    timeoutMsg,
    90000,
  );
}

async function reloadRendererAndRestoreSession(sessionId: string) {
  await browser.execute(() => {
    window.location.reload();
  });
  await waitForDefaultWorkspaceReady(30000);
  await selectV4TaskById(sessionId);
  await waitForV4ConversationState(
    (snapshot) =>
      (snapshot.sessionId === sessionId || snapshot.taskId === sessionId) &&
      snapshot.runtimeStatus !== "restoring",
    `restore repro: did not recover to session ${sessionId} after reload`,
    60000,
  );
}

async function assertAssistantSurvivesAppSessionReload(successPrompt: string) {
  await waitForV4AssistantMessageContaining(ASSISTANT_TOKEN);
  const settled = await waitForV4ConversationState(
    (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
    "restore repro: did not return to idle before the app session rebuilt",
    90000,
  );
  const sessionId = settled.sessionId || settled.taskId;
  if (!sessionId) {
    throw new Error(
      `restore repro: no sessionId before the app session rebuilt: ${JSON.stringify(settled)}`,
    );
  }

  const beforeReload = {
    root: await getV4ConversationState(),
    messages: await getV4Messages(),
    store: await getTaskStoreSnapshot(sessionId),
  };
  expect(beforeReload.messages.some((message) => message.text.includes(ASSISTANT_TOKEN))).toBe(
    true,
  );

  await browser.reloadSession();
  await waitForAnyRendererReadyAfterReloadSession();
  await waitForDefaultWorkspaceReady(60000);
  await selectV4TaskById(sessionId, 60000);
  await waitForV4ConversationState(
    (snapshot) =>
      (snapshot.sessionId === sessionId || snapshot.taskId === sessionId) &&
      snapshot.runtimeStatus !== "restoring",
    `restore repro: did not recover to session ${sessionId} after the app session rebuilt`,
    60000,
  );

  let afterReload = {
    root: await getV4ConversationState(),
    messages: await getV4Messages(),
    store: await getTaskStoreSnapshot(sessionId),
  };
  await browser
    .waitUntil(
      async () => {
        afterReload = {
          root: await getV4ConversationState(),
          messages: await getV4Messages(),
          store: await getTaskStoreSnapshot(sessionId),
        };
        return afterReload.messages.some((message) => message.text.includes(ASSISTANT_TOKEN));
      },
      {
        timeout: 30000,
        interval: 500,
        timeoutMsg:
          "restore repro: timed out waiting for the assistant token after the app session rebuilt",
      },
    )
    .catch(() => undefined);
  const visibleText = afterReload.messages.map((message) => message.text).join("\n");
  if (!visibleText.includes(ASSISTANT_TOKEN)) {
    throw new Error(
      [
        "restore repro: assistant token not visible after the app session rebuilt",
        `prompt=${successPrompt}`,
        `token=${ASSISTANT_TOKEN}`,
        `before=${JSON.stringify(beforeReload)}`,
        `after=${JSON.stringify(afterReload)}`,
      ].join("\n"),
    );
  }
}

async function waitForAnyRendererReadyAfterReloadSession() {
  await browser.waitUntil(
    async () => {
      try {
        const puppeteer = await browser.getPuppeteer();
        const rendererTarget = puppeteer
          .targets()
          .filter((target) => isRendererUrl(target.url()))
          .at(-1);
        const targetId = rendererTarget
          ? ((rendererTarget as unknown as { _targetId?: string })._targetId ?? null)
          : null;
        if (!targetId) {
          return false;
        }
        await browser.switchToWindow(targetId);
        return true;
      } catch {
        // Bugfix: The old CDP websocket will be disconnected briefly after reloadSession. You should try again while waiting for the renderer.
        return false;
      }
    },
    {
      timeout: 30000,
      interval: 250,
      timeoutMsg: "restore repro: renderer target not found after the app session rebuilt",
    },
  );
  // Bug root cause: The existing V4 renderer after reloadSession does not render legacy chat-view;
  // After the renderer target is operable, it is handed over to the workspace/V4 task barrier for judgment. The old DOM anchor point cannot be used to falsely report a cold start failure.
}

function isRendererUrl(url: string) {
  try {
    return new URL(url).pathname.endsWith("/renderer/index.html");
  } catch {
    return false;
  }
}

async function collectReproDiagnostics(sessionId?: string) {
  return {
    root: await getV4ConversationState(),
    composer: await getV4ComposerText(),
    messages: await getV4Messages(),
    store: sessionId ? await getTaskStoreSnapshot(sessionId) : null,
    toasts: await getToastMessages(),
  };
}
