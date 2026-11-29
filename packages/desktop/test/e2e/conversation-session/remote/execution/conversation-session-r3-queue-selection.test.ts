import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  getUpstreamRequestEvidence,
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  refreshSeededOpenAIProvidersThroughSettings,
  seedCustomAnthropicMessagesProvider,
} from "#e2e/helpers/custom-openai-provider";
import {
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  SSH_LIFECYCLE_MODEL_ID,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import { readRemoteTabSnapshot, runSSHCommand } from "#e2e/helpers/ssh-remote-p0";
import {
  getV4ConversationState,
  sendV4Prompt,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_QUEUE_SELECTION";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-queue-selection",
);
const PROVIDER_B_ID = "e2e-r3-queue-selection-b";
const PROVIDER_B_NAME = "R3 Queue Model B";
const MODEL_B_ID = "e2e-r3-queue-model-b";

describe(`${CASE_MARKER}: queue admitted while running plus config/selection changes`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "queue-selection.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-PRV-15 Model A enters the queue Q (admitted) when running in the slow round, and then switches to Model B: the model when Q drains is pressed by the admission contract and confirmed; then the new round reads the updated Provider fact (B); source ID/history conservation", async function () {
    this.timeout(30 * 60_000);
    const prepared = await prepareSSHLifecycle(CASE_MARKER, {
      apiType: "anthropic-messages",
      tunnelUsername: "tunnel",
    });
    provider = prepared.provider;
    await seedCustomAnthropicMessagesProvider({
      baseURL: `${provider.tunnel.baseURL}/anthropic`,
      modelId: MODEL_B_ID,
      providerId: PROVIDER_B_ID,
      providerName: PROVIDER_B_NAME,
    });
    await refreshSeededOpenAIProvidersThroughSettings([PROVIDER_B_NAME]);
    const [workspaceA] = prepared.config.workspacePaths;
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    const remoteConfig = await runSSHCommand(
      prepared.config,
      'cat "$HOME/.pixcode/v2/provider_config.json"',
    );
    expect(remoteConfig.stdout).toContain(PROVIDER_B_NAME);

    // running (Model A slow round) → enqueue Q.
    const slowStart = await getUpstreamRequestRecordCount();
    await sendV4Prompt(`${CASE_MARKER}_SLOW answer slowly`);
    await waitForV4TimelineContaining("R3_QUEUE_STREAMING", 60_000);
    await waitForV4Pane(
      (s) => s.canStop && s.sessionId === taskA.taskId,
      `${CASE_MARKER}: Slow turn did not enter running`,
      45_000,
    );
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_SLOW`], includes: [SSH_LIFECYCLE_MODEL_ID] },
      `${CASE_MARKER}: Slow-turn request body is not Model A`,
      30_000,
      { afterIndex: slowStart - 1 },
    );
    await sendV4Prompt(`${CASE_MARKER}_QUEUED queued message`);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.queueCount >= 1,
      `${CASE_MARKER}: Q did not enter the queue`,
      30_000,
    );
    const queuedState = await getV4ConversationState();
    facts.queued = { queueCount: queuedState.queueCount, state: queuedState.state };

    // Cut to Model B (selection changed). If the product disables model switching when the queue is not empty (fail-closed), record the fact and switch again after draining.
    const triggerWhileQueued = await browser.execute(() => {
      const trigger = document.querySelector<HTMLButtonElement>(
        '[data-testid="chat-model-select-trigger"]',
      );
      return {
        exists: Boolean(trigger),
        disabled: trigger?.disabled ?? null,
        ariaDisabled: trigger?.getAttribute("aria-disabled") ?? null,
        text: trigger?.innerText.replace(/\s+/gu, " ").slice(0, 80) ?? "",
      };
    });
    facts.modelTriggerWhileQueued = triggerWhileQueued;
    // The loss of the entry is a regression and cannot be treated as a detour to the drain branch after the product is explicitly disabled.
    expect(triggerWhileQueued.exists).toBe(true);
    let switchedWhileQueued = false;
    if (
      triggerWhileQueued.exists &&
      !triggerWhileQueued.disabled &&
      triggerWhileQueued.ariaDisabled !== "true"
    ) {
      // Switching after drain is allowed only when it is explicitly disabled; failure of available entry operations must be exposed, and another branch cannot be taken silently.
      await selectUpstreamProviderModelById(MODEL_B_ID, {
        includePlainModelFallback: false,
        providerId: PROVIDER_B_ID,
        providerName: PROVIDER_B_NAME,
      });
      await selectUpstreamThoughtLevelValue("disabled");
      switchedWhileQueued = true;
    }
    const stateWhileQueued = (await getV4ConversationState()).state;
    facts.switchedWhileQueued = {
      switched: switchedWhileQueued,
      state: stateWhileQueued,
    };
    expect(stateWhileQueued).toBe("streaming");
    await waitForV4AssistantMessageContaining("R3_QUEUE_STREAMING", 90_000);
    // selection is fixed to A during admission; it only waits for the correct request and cannot accept both A/B as success.
    expect((await getV4ConversationState()).queueCount).toBeGreaterThan(0);
    expect(
      await getUpstreamRequestEvidence(
        {
          lastUserMessageIncludes: [`${CASE_MARKER}_QUEUED`],
          excludes: ["Generate a concise title"],
        },
        { afterIndex: slowStart - 1 },
      ),
    ).toHaveLength(0);
    await releaseControlledReplay("r3-queue-slow");
    const queuedQuery = {
      lastUserMessageIncludes: [`${CASE_MARKER}_QUEUED`],
      includes: [taskA.firstPrompt],
      excludes: ["Generate a concise title"],
    };
    await waitForUpstreamRequest(
      queuedQuery,
      "Queued request must reach the remote model and preserve history",
      90_000,
      {
        afterIndex: slowStart - 1,
      },
    );
    await waitForV4AssistantMessageContaining("R3_QUEUE_DRAINED", 120_000);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle" && s.queueCount === 0,
      `${CASE_MARKER}: Did not return to idle after the queue drained`,
      120_000,
    );
    const queuedRequests = await getUpstreamRequestEvidence(queuedQuery, {
      afterIndex: slowStart - 1,
    });
    expect(queuedRequests).toHaveLength(1);
    expect(queuedRequests[0]?.requestJson).toMatchObject({ model: SSH_LIFECYCLE_MODEL_ID });
    facts.queueDrainModel = "A";
    if (!switchedWhileQueued) {
      await selectUpstreamProviderModelById(MODEL_B_ID, {
        includePlainModelFallback: false,
        providerId: PROVIDER_B_ID,
        providerName: PROVIDER_B_NAME,
      });
      await selectUpstreamThoughtLevelValue("disabled");
      facts.switchedAfterDrain = true;
    }

    // New round: The updated selection (Model B) must be read, and the history is conserved (including the first choice and Q).
    const nextStart = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      `${CASE_MARKER}_NEXT please reply`,
      `${CASE_MARKER}_NEXT`,
      `${CASE_MARKER}: New round was not accepted`,
    );
    await waitForUpstreamRequest(
      {
        lastUserMessageIncludes: [`${CASE_MARKER}_NEXT`],
        includes: [MODEL_B_ID, taskA.firstPrompt, `${CASE_MARKER}_QUEUED`],
      },
      `${CASE_MARKER}: New-round request body is not Model B or lost history`,
      60_000,
      { afterIndex: nextStart - 1 },
    );
    await waitForV4AssistantMessageContaining("R3_QUEUE_MODEL_B_REPLY", 90_000);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle",
      `${CASE_MARKER}: New round did not complete`,
      60_000,
    );
    facts.nextTurnModelB = true;
    expect((await readRemoteTabSnapshot(taskA.identity)).remoteSessionId).toBe(
      taskA.remoteSessionId,
    );
  });
});
