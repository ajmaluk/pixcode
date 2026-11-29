import {
  DEFAULT_WORKSPACE,
  clearAppData,
  waitForDefaultWorkspaceReady,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { getV4ComposerDraftScopeSnapshot } from "#e2e/helpers/conversation-session-store";
import {
  assertUpstreamRequestCapture,
  assertUpstreamThoughtLevelCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
  UPSTREAM_PROVIDER_ID,
  UPSTREAM_MODEL,
  UPSTREAM_SECONDARY_MODEL,
  UPSTREAM_SECONDARY_THOUGHT_LEVEL,
  ensureUpstreamModelForE2E,
  getUpstreamProviderModelValues,
  getUpstreamThoughtLevelLabels,
  getSelectedUpstreamModelLabel,
  getSelectedUpstreamThoughtLevelLabel,
  selectUpstreamModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  E2E_REPLY_TOKEN,
  prepareV4ConversationE2E,
  sendV4Prompt,
  setV4ComposerText,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
  getV4ModelConfig,
  selectV4TaskById,
  switchV4Mode,
} from "#e2e/helpers/v4-conversation";

describe("Conversation area draft model switching first E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("I10/I47/I52: Composer selection is frozen for the first time, and will be retained after acceptance and cold restart.", async function () {
    this.timeout(260000);

    await prepareV4ConversationE2E();
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.state === "idle" &&
        snapshot.sessionId === null &&
        snapshot.taskId === null &&
        snapshot.queueCount === 0,
      "draft model switch case was not in an empty draft state",
      30000,
    );

    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL, {
      includePlainModelFallback: false,
      providerId: UPSTREAM_PROVIDER_ID,
    });
    await selectUpstreamThoughtLevelValue(UPSTREAM_SECONDARY_THOUGHT_LEVEL);
    await assertSelectedSecondaryConfig();

    const runId = Date.now();
    const marker = `E2E_DRAFT_MODEL_SWITCH_FIRST_SEND_${runId}`;
    const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the first send in the draft model switch case",
    );
    await waitForV4UserMessageContaining(marker);

    const captureRecord = await waitForUpstreamNetworkCapture(marker);
    assertUpstreamRequestCapture(captureRecord, {
      expectedText: prompt,
      model: UPSTREAM_SECONDARY_MODEL,
    });
    if (UPSTREAM_SECONDARY_THOUGHT_LEVEL) {
      assertUpstreamThoughtLevelCapture(captureRecord, UPSTREAM_SECONDARY_THOUGHT_LEVEL);
    }

    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    const completed = await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "first turn of the draft model switch case did not return to idle",
      90000,
    );
    const sessionId = completed.sessionId ?? completed.taskId;
    if (!sessionId)
      throw new Error(
        "draft model switch case is missing sessionId after the first turn completed",
      );

    // The accepted execution model is still secondary; only the Composer will be modified thereafter, and the Session cannot be rewritten in advance.
    await assertSelectedSecondaryConfig();
    await selectUpstreamModelById(UPSTREAM_MODEL, {
      includePlainModelFallback: false,
      providerId: UPSTREAM_PROVIDER_ID,
    });
    // The current menu uses Build; Edit is only used to restore historical drafts and is no longer used as a new selection entry.
    await switchV4Mode("build");
    // Only save option if the body draft is not empty; verify cold recovery of the same session scope after retaining unsent content.
    const retainedDraftText = `E2E_DRAFT_MODEL_SWITCH_RETAINED_${runId}`;
    await setV4ComposerText(retainedDraftText);
    await waitForComposerConfig(UPSTREAM_MODEL, "build");
    // Reason for repair: Composer text is dropped to the disk in 350ms with anti-shake, and waitForComposerConfig returns immediately when the configuration is ready.
    // Directly reading localStorage will occur earlier than disk placement. Wait for the persistent draft to actually appear, and bring back all scopes for easy positioning when it fails.
    let beforeRestartDraft = await getV4ComposerDraftScopeSnapshot(DEFAULT_WORKSPACE, sessionId);
    try {
      await browser.waitUntil(
        async () => {
          beforeRestartDraft = await getV4ComposerDraftScopeSnapshot(DEFAULT_WORKSPACE, sessionId);
          return beforeRestartDraft.exists && beforeRestartDraft.text === retainedDraftText;
        },
        { timeout: 10000, timeoutMsg: "session-scope draft was not persisted" },
      );
    } catch (error) {
      const scopes = await browser.execute(
        (key) =>
          Object.keys(
            (JSON.parse(window.localStorage.getItem(key) ?? "{}") as { scopes?: object }).scopes ??
              {},
          ),
        `pixcode-v4-composer-drafts:v1:${encodeURIComponent(DEFAULT_WORKSPACE)}`,
      );
      throw new Error(
        `session-scope draft was not persisted; sessionId=${sessionId}; scopes=${JSON.stringify(scopes)}`,
        { cause: error },
      );
    }
    expect(beforeRestartDraft).toMatchObject({
      exists: true,
      text: retainedDraftText,
      mode: "build",
      modelSelection: {
        modelId: UPSTREAM_MODEL,
        providerId: UPSTREAM_PROVIDER_ID,
      },
    });
    // After a complete restart of Electron/Host/CLI, unsent Session-scope Composer Draft remains the only source of recovery.
    await reloadElectronSessionPreservingBrowserProfile(browser);
    await waitForRendererAfterReloadSession();
    await waitForDefaultWorkspaceReady(60000);
    await selectV4TaskById(sessionId);
    expect(await getV4ComposerDraftScopeSnapshot(DEFAULT_WORKSPACE, sessionId)).toMatchObject({
      exists: true,
      text: retainedDraftText,
      mode: "build",
      modelSelection: {
        modelId: UPSTREAM_MODEL,
        providerId: UPSTREAM_PROVIDER_ID,
      },
    });
    await waitForComposerConfig(UPSTREAM_MODEL, "build");
  });
});

async function waitForComposerConfig(model: string, mode: string) {
  let latest = await getV4ModelConfig();
  await browser.waitUntil(
    async () => {
      latest = await getV4ModelConfig();
      return (
        latest.source === "composer" &&
        latest.provider === UPSTREAM_PROVIDER_ID &&
        latest.model === model &&
        latest.mode === mode
      );
    },
    {
      timeout: 30000,
      timeoutMsg: `composer config was not restored: ${JSON.stringify({ expected: { model, mode }, latest })}`,
    },
  );
}

async function assertSelectedSecondaryConfig() {
  const modelLabel = await getSelectedUpstreamModelLabel();
  const acceptedModelValues = getUpstreamProviderModelValues(UPSTREAM_SECONDARY_MODEL, {
    includePlainModelFallback: false,
    providerId: UPSTREAM_PROVIDER_ID,
  });
  const modelSelected =
    acceptedModelValues.includes(modelLabel.currentValue) ||
    modelLabel.text.includes(UPSTREAM_SECONDARY_MODEL) ||
    modelLabel.title.includes(UPSTREAM_SECONDARY_MODEL);
  if (!modelSelected) {
    throw new Error(
      `draft current model is not the secondary upstream model: ${JSON.stringify({
        acceptedModelValues,
        model: UPSTREAM_SECONDARY_MODEL,
        modelLabel,
      })}`,
    );
  }

  if (!UPSTREAM_SECONDARY_THOUGHT_LEVEL) {
    return;
  }
  const thoughtLabel = await getSelectedUpstreamThoughtLevelLabel();
  const acceptedThoughtValues = [
    UPSTREAM_SECONDARY_THOUGHT_LEVEL,
    ...getUpstreamThoughtLevelLabels(UPSTREAM_SECONDARY_THOUGHT_LEVEL),
  ].map((value) => value.toLowerCase());
  const currentThoughtCandidates = [
    thoughtLabel.currentValue,
    thoughtLabel.ariaLabel,
    thoughtLabel.text,
    thoughtLabel.title,
  ].map((value) => value.replace(/\s+/g, " ").trim().toLowerCase());
  if (!currentThoughtCandidates.some((candidate) => acceptedThoughtValues.includes(candidate))) {
    throw new Error(
      `draft current thought level is not the secondary config: ${JSON.stringify({
        acceptedThoughtValues,
        thoughtLabel,
      })}`,
    );
  }
}

async function waitForRendererAfterReloadSession() {
  await browser.waitUntil(
    async () => {
      try {
        const puppeteer = await browser.getPuppeteer();
        const target = puppeteer
          .targets()
          .filter((candidate) => isRendererUrl(candidate.url()))
          .at(-1) as ({ _targetId?: string } & object) | undefined;
        if (!target?._targetId) return false;
        await browser.switchToWindow(target._targetId);
        return true;
      } catch {
        return false;
      }
    },
    {
      timeout: 30000,
      interval: 250,
      timeoutMsg: "renderer target not found after the Composer Draft cold restart",
    },
  );
}

function isRendererUrl(url: string) {
  try {
    return new URL(url).pathname.endsWith("/renderer/index.html");
  } catch {
    return false;
  }
}
