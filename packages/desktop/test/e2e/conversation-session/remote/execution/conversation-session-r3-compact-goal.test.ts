import { openStatusCapsule } from "#e2e/helpers/status-capsule";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import { clearAppData, setInputValueByTestIdDom } from "#e2e/helpers/desktop-app";
import {
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import { readRemoteTabSnapshot, runSSHCommand } from "#e2e/helpers/ssh-remote-p0";
import {
  clickV4Send,
  getV4ConversationState,
  getV4GoalProjection,
  getV4Messages,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4CompactMarker,
  waitForV4ConversationState,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_COMPACT_GOAL";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-compact-goal",
);

async function clickGoalAction(action: "pause" | "resume"): Promise<boolean> {
  await openStatusCapsule("goal", 15000);

  await browser.waitUntil(
    () =>
      browser.execute(
        (name) =>
          Boolean(
            document.querySelector<HTMLButtonElement>(`[data-goal-action="${name}"]`)?.disabled ===
            false,
          ),
        action,
      ),
    { timeout: 15_000, timeoutMsg: `${CASE_MARKER}: goal ${action} button is unavailable` },
  );
  return browser.execute((name) => {
    const button = document.querySelector<HTMLButtonElement>(`[data-goal-action="${name}"]`);
    if (!button || button.disabled) return false;
    button.click();
    return true;
  }, action);
}

describe(`${CASE_MARKER}: manual compaction and goal pause/resume/finish for a remote session`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "compact-goal.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-TASK-05 /compact is executed remotely and the history is replaced by summary, and the queue is not lost in subsequent rounds; /goal is established → pause → resume → ends the round, the active-work status is correct, and there is no repeated continuation", async function () {
    this.timeout(30 * 60_000);
    const prepared = await prepareSSHLifecycle(CASE_MARKER, {
      apiType: "anthropic-messages",
      tunnelUsername: "tunnel",
    });
    provider = prepared.provider;
    const [workspaceA] = prepared.config.workspacePaths;
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });

    // Manual compact:/compact → Remotely initiate compaction model request (CRITICAL: Respond with TEXT ONLY) → manual/success marker.
    const compactStart = await getUpstreamRequestRecordCount();
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "/compact", {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Composer input did not appear`,
    });
    await clickV4Send();
    await waitForUpstreamRequest(
      { includes: ["CRITICAL: Respond with TEXT ONLY", taskA.firstPrompt] },
      `${CASE_MARKER}: Compaction request did not reach replay`,
      90_000,
      { afterIndex: compactStart - 1 },
    );
    await waitForV4CompactMarker({ origin: "manual", status: "success" }, 120_000);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle",
      `${CASE_MARKER}: Did not return to idle after compact`,
      60_000,
    );
    const compactRequests = (await getUpstreamRequestRecordCount()) - compactStart;
    facts.compact = { requestsDuringCompact: compactRequests };
    // 1~3 model requests (summary + possible memory extraction/title) are allowed during compaction, but compaction must not be triggered repeatedly.
    expect(compactRequests).toBeGreaterThanOrEqual(1);
    expect(compactRequests).toBeLessThanOrEqual(3);
    // Next round after compact: The request body carries a summary (R3_COMPACT_SUMMARY) instead of the original reply text.
    const afterCompactStart = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      `${CASE_MARKER}_AFTER please reply`,
      `${CASE_MARKER}_AFTER`,
      `${CASE_MARKER}: Round after compact was not accepted`,
    );
    await waitForUpstreamRequest(
      {
        lastUserMessageIncludes: [`${CASE_MARKER}_AFTER`],
        includes: ["R3_COMPACT_SUMMARY"],
        excludes: [taskA.firstReply],
      },
      `${CASE_MARKER}: Request after compact did not carry the summary or still contained the original reply`,
      90_000,
      { afterIndex: afterCompactStart - 1 },
    );
    await waitForV4AssistantMessageContaining("R3_COMPACT_GOAL_REPLY", 90_000);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle",
      `${CASE_MARKER}: Round after compact did not complete`,
      90_000,
    );
    facts.afterCompactTurnUsesSummary = true;
    const remoteCompact = await runSSHCommand(
      prepared.config,
      'F=$(ls -t ~/.pixcode/cli/log/*.jsonl | head -n1); grep -c "compact" "$F" || true',
    );
    facts.remoteLogCompactMentions = Number.parseInt(remoteCompact.stdout.trim() || "0", 10);

    // goal:/goal → continuation slow flow (running) → pause → resume → slow flow end/verify.
    const goalStart = await getUpstreamRequestRecordCount();
    await setInputValueByTestIdDom(
      TID_V4_COMPOSER_INPUT,
      `/goal ${CASE_MARKER}_OBJECTIVE complete the remote objective`,
      { timeout: 15_000, timeoutMsg: `${CASE_MARKER}: Composer input did not appear` },
    );
    await clickV4Send();
    await browser.waitUntil(
      async () =>
        ((await getV4GoalProjection())?.objective ?? "").includes(`${CASE_MARKER}_OBJECTIVE`),
      {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: Goal status panel did not show the objective`,
      },
    );
    const active = await getV4GoalProjection();
    facts.goalActive = active;
    expect(["active", "verifying"]).toContain(active?.status);
    await waitForUpstreamRequest(
      { includes: [`${CASE_MARKER}_OBJECTIVE`, "Continue working toward the active session goal"] },
      `${CASE_MARKER}: Goal continuation request did not reach replay`,
      90_000,
      { afterIndex: goalStart - 1 },
    );
    await waitForV4Pane(
      (s) => s.canStop,
      `${CASE_MARKER}: Goal continuation did not enter running`,
      60_000,
    );

    expect(await clickGoalAction("pause")).toBe(true);
    await browser.waitUntil(async () => (await getV4GoalProjection())?.status === "paused", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Objective did not enter paused after pause`,
    });
    const requestsAtPause = await getUpstreamRequestRecordCount();
    await browser.pause(8_000);
    const pausedState = await getV4ConversationState();
    facts.paused = {
      state: pausedState.state,
      requestsDuringPause: (await getUpstreamRequestRecordCount()) - requestsAtPause,
    };
    expect(facts.paused).toMatchObject({ requestsDuringPause: 0 });

    expect(await clickGoalAction("resume")).toBe(true);
    await browser.waitUntil(
      async () =>
        ["active", "verifying", "verified", "completed"].includes(
          (await getV4GoalProjection())?.status ?? "",
        ),
      { timeout: 60_000, timeoutMsg: `${CASE_MARKER}: Objective was not restored after resume` },
    );
    facts.resumed = await getV4GoalProjection();
    // The slow flow ends → verify request → target closes; during this period, the continuation request must not be repeated (≤2: resume may re-initiate a continuation).
    await waitForUpstreamRequest(
      { includes: [`${CASE_MARKER}_OBJECTIVE`, "Verify whether the active session goal"] },
      `${CASE_MARKER}: No verification request was produced after the goal resumed`,
      180_000,
      { afterIndex: goalStart - 1 },
    );
    // Idle may also correspond to a pause or error, and must also prove that the goal is indeed completed.
    await browser.waitUntil(
      async () => ["verified", "completed"].includes((await getV4GoalProjection())?.status ?? ""),
      {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: Objective did not complete after the verifier passed`,
      },
    );
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle",
      `${CASE_MARKER}: Goal round did not complete`,
      180_000,
    );
    const goalRequestsTotal = (await getUpstreamRequestRecordCount()) - goalStart;
    const finalGoal = await getV4GoalProjection();
    facts.goalEnd = { status: finalGoal?.status ?? null, requestsTotal: goalRequestsTotal };
    expect(goalRequestsTotal).toBeLessThanOrEqual(4);
    const messages = await getV4Messages("user");
    facts.userMessages = messages.map((m) => (m.text ?? "").slice(0, 50));
    expect((await readRemoteTabSnapshot(taskA.identity)).remoteSessionId).toBe(
      taskA.remoteSessionId,
    );
  });
});
