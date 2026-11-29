// M4 access control: forkAssistant (catalog group E).
// Evidence layer L3: Parent session completion status assistant line point Fork → forkAssistant command →
// v4-bridge fixes targetRowId to logical turn boundary via resolveStableForkTarget →
// forkStableConversation → ACK.result.sessionId → pane cuts to child session in place (new
// sessionId, but the history contains parent session content). Prove that stable boundary resolution is connected with conversation-only fork.
import { TID_V4_MODEL_CONFIG } from "@pixcode/shared/test-ids";
import { DEFAULT_WORKSPACE, clearAppData, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import {
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
  waitForUpstreamModelSelected,
} from "#e2e/helpers/upstream-provider";
import { restartWithSeededOpenAIProviders } from "#e2e/helpers/custom-openai-provider";
import {
  assertUpstreamRequestCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
  clickFirstV4Fork,
  getV4ModelConfig,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Fork,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("v4 M4 access control: forkAssistant", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Completed assistant line fork → cut to child session, history includes parent content", async () => {
    // This case creates a case-local GLM-5.2 provider, which not only retains the real three-level capability directory,
    // And let the model request strictly hit the replay fixture of this use case.
    await prepareGlm52Draft();

    await sendV4Prompt("E2E_V4_FORK_PARENT say one sentence");
    await waitForV4TimelineContaining("V4_FORK_PARENT_REPLY", 60000);

    const parent = await waitForV4Pane(
      (s) => s.sessionId !== "draft" && s.sessionId !== null,
      "Parent session did not bind a sessionId",
    );
    const parentSessionId = parent.sessionId;

    // E11/FX11: The parent session's runtime model is GLM-5.2, and the case-local provider capabilities are
    // Non-universal third gear. First fix the parent baseline to avoid false green when the child is equal to the same error fallback.
    const parentThoughtLevels = await readThoughtLevelValues();
    expect(parentThoughtLevels).toHaveLength(3);
    expect(parentThoughtLevels).toEqual(expect.arrayContaining(["high", "max"]));

    // completedSuccess The final assistant row appears Fork; the entry is completely determined by row.actions.canFork
    // With availability.fork projection, phase is no longer guessed by the UI.
    await waitForV4Fork();
    const clicked = await clickFirstV4Fork();
    expect(clicked).toBe(true);

    // fork successful → forkAssistant ACK accepted, pane is cut to child in place (sessionId changes).
    // Proof: stable target parsing + conversation-only fork + child sessionId backfill + selection switching.
    const child = await waitForV4Pane(
      (s) => s.sessionId !== null && s.sessionId !== "draft" && s.sessionId !== parentSessionId,
      "Pane did not switch to the child session after fork",
      60000,
    );
    expect(child.sessionId).not.toBe(parentSessionId);

    // Bug regression: fork child has no legacy task config cache. The old UI is not available due to session snapshot.
    // Model capabilities can only be reconstructed from the workspace catalog/general fifth level; online performance is fifth level, this fixture
    // It will be shaded to off/high/max by the custom provider catalog, but it is not the nothink/high/max of the runtime.
    // sessionId precedes the ability snapshot switching; reading an instantaneous empty array will result in false positives, waiting for the arrival of the same target set.
    await browser.waitUntil(
      async () => (await readThoughtLevelValues()).join(",") === "high,max,nothink",
      {
        timeout: 30000,
        timeoutMsg: "Fork child did not restore the parent session's three thinking levels",
      },
    );
    expect(await readThoughtLevelValues()).toEqual(["high", "max", "nothink"]);
    await browser.waitUntil(async () => (await getV4ModelConfig()).thought === "high", {
      timeout: 30000,
      timeoutMsg: "Fork child did not restore the parent session's high thinking level",
    });

    const childPrompt = "E2E_V4_FORK_CHILD continue answering";
    await sendV4Prompt(childPrompt);
    const childRequest = await waitForUpstreamNetworkCapture("E2E_V4_FORK_CHILD");
    assertUpstreamRequestCapture(childRequest, {
      expectedText: childPrompt,
      model: "GLM-5.2",
    });
    // Reason for fix: GLM-5.2's OpenAI-compatible contract uses reasoning_effort,
    // upstream capture The default Anthropic Messages thinking.type assertion will misjudge GLM requests that have returned successfully as failures.
    const childRequestJson = childRequest.requestJson as Record<string, unknown>;
    expect(childRequestJson.reasoning_effort).toBe("high");
    expect(childRequestJson.thinking).toBeUndefined();
    // Reason for repair: fork notice originally did not have Attachment metadata, and the actual request treated it as unlabeled user text.
    const boundaryText = "This session was forked from a previous session message.";
    const messages = childRequestJson.messages as Array<{ role: string; content: string }>;
    const boundaryIndex = messages.findIndex((message) => message.content.includes(boundaryText));
    const questionIndex = messages.findIndex((message) => message.content.includes(childPrompt));
    expect(boundaryIndex).toBeGreaterThanOrEqual(0);
    expect(boundaryIndex).toBeLessThan(questionIndex);
    const boundary = messages[boundaryIndex]!;
    expect(boundary.role).toBe("user");
    expect(boundary.content).toMatch(/^<system-reminder>\n/);
    expect(boundary.content).toMatch(/\n<\/system-reminder>$/);
    expect(boundary.content.match(/<system-reminder>/g)).toHaveLength(1);
    expect(JSON.stringify(messages).split(boundaryText)).toHaveLength(2);
    await waitForV4TimelineContaining("V4_FORK_CHILD_REPLY", 30000);

    // The child history inherits the parent session content: fork copies message but does not copy event, cold subscription hydration is detected
    // The event log cannot cover transcript, so transcript→event is used to synthesize and reconstruct the projection (transcript-hydration).
    // This assertion verifies the fork copy to the target point + transcript synthesis and hydration full link.
    await waitForV4TimelineContaining("V4_FORK_PARENT_REPLY", 30000);
    const finalSnapshot = await getV4PaneSnapshot();
    expect(finalSnapshot.timelineText).toContain("E2E_V4_FORK_PARENT");
    expect(finalSnapshot.timelineText).not.toContain(boundaryText);
    expect(finalSnapshot.timelineText).not.toContain("<system-reminder>");
  });
});

async function prepareGlm52Draft(): Promise<void> {
  const modelId = "GLM-5.2";
  const providerId = "e2e-v4-fork-glm52-provider";
  const providerName = `V4 Fork GLM 5.2 E2E ${Date.now()}`;
  await prepareV4ConversationE2E({ skipProvider: true });
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
  // Reason for repair: The completion of saving the settings page and refreshing the active workspace registry are not the same barrier.
  // Sending it immediately will cause the actual request to still fall to the old provider. After the process exits, atomic seed App+CLI restarts.
  const [provider] = await restartWithSeededOpenAIProviders([
    {
      modelId,
      providerId,
      providerName,
      // Personal model fixtures do not inherit Built-in capabilities by name, explicitly declaring third-level and request parameters.
      reasoningLevel: {
        values: ["nothink", "high", "max"],
        map: '{"reasoning_effort":reasoningLevel}',
      },
    },
  ]);
  if (!provider) throw new Error("V4 fork GLM-5.2 replay provider seed failed");
  await prepareV4ConversationE2E({ skipProvider: true });
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
  await selectUpstreamProviderModelById(modelId, {
    includePlainModelFallback: false,
    providerId: provider.id,
    providerName,
  });
  await waitForUpstreamModelSelected(modelId, {
    includePlainModelFallback: false,
    providerId: provider.id,
  });
  await selectUpstreamThoughtLevelValue("high");
}

async function readThoughtLevelValues(): Promise<string[]> {
  return browser.execute((testId) => {
    const values = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.dataset
      .thoughtLevels;
    return (values ?? "").split(",").filter(Boolean).sort();
  }, TID_V4_MODEL_CONFIG);
}
