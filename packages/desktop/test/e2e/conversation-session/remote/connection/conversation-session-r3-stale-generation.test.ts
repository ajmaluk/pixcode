import { mkdir, writeFile } from "node:fs/promises";
import { createHeldResponseProxy } from "#e2e/helpers/ssh-held-response-proxy";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { resolve } from "node:path";
import { clearAppData, readSettings } from "#e2e/helpers/desktop-app";
import {
  getUpstreamRequestEvidence,
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  createSSHLifecycleProvider,
  readRemoteCoreIdentity,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  readHostProcesses,
  readRemoteTabSnapshot,
  readSSHRuntimeConfig,
  runSSHCommand,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import {
  getV4ConversationState,
  getV4Messages,
  prepareV4ConversationE2E,
  sendV4Prompt,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_STALE_GENERATION";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-stale-generation",
);

describe(`${CASE_MARKER}: late responses/close from an old connection generation must not overwrite the new session`, () => {
  let provider: SSHLifecycleProvider | null = null;
  let proxy: Awaited<ReturnType<typeof createHeldResponseProxy>> | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "stale-generation.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await proxy?.close().catch(() => undefined);
    proxy = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-REC-08 retains the real return packets from the old generation and automatically replaces them; the old link forwarding/decommissioning and discarding can be reconciled, and the new session and status remain valid.", async function () {
    this.timeout(30 * 60_000);
    const direct = readSSHRuntimeConfig(CASE_MARKER);
    proxy = await createHeldResponseProxy(direct);
    // Desktop is connected through a proxy; the model playback tunnel is directly connected (tunnel user) to avoid hold affecting remote model requests.
    const proxied: SSHConnectionConfig = {
      host: direct.host,
      password: direct.password,
      port: proxy.port,
      username: direct.username,
    };
    await prepareV4ConversationE2E({ skipProvider: true });
    const initialHosts = await readHostProcesses();
    provider = await createSSHLifecycleProvider(direct, CASE_MARKER, {
      apiType: "anthropic-messages",
      tunnelUsername: "tunnel",
    });
    const [workspaceA] = direct.workspacePaths;
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: proxied,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    const core0 = await readRemoteCoreIdentity(direct, CASE_MARKER);
    facts.generation1 = { remoteSessionId: taskA.remoteSessionId, proxyPairs: proxy.stats().pairs };

    // Run a slow round on the old generation, and then hold the upstream return packet (the old generation's response is withheld).
    const slowStart = await getUpstreamRequestRecordCount();
    await sendV4Prompt(`${CASE_MARKER}_SLOW answer slowly`);
    await waitForV4TimelineContaining("R3_STALE_STREAMING", 60_000);
    await waitForV4Pane(
      (s) => s.canStop && s.sessionId === taskA.taskId,
      `${CASE_MARKER}: Slow turn did not enter running`,
      45_000,
    );
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_SLOW`] },
      `${CASE_MARKER}: Slow turn did not reach replay`,
      30_000,
      { afterIndex: slowStart - 1 },
    );
    const heldPairs = proxy.holdCurrent();
    facts.held = { pairs: heldPairs, at: Date.now() };
    expect(heldPairs).toBeGreaterThan(0);
    // Let the Source actually finish first, ensuring that the old connection is lost for the final projection of this round, rather than just waiting for the SSH heartbeat.
    await releaseControlledReplay("r3-stale-slow");
    await browser.waitUntil(
      async () => {
        const requests = await getUpstreamRequestEvidence(
          {
            lastUserMessageIncludes: [`${CASE_MARKER}_SLOW`],
            excludes: ["CRITICAL: Respond with TEXT ONLY"],
          },
          { afterIndex: slowStart - 1 },
        );
        return (
          requests.length === 1 &&
          requests[0]!.status === "complete" &&
          requests[0]!.statusCode === 200
        );
      },
      { timeout: 30_000, timeoutMsg: `${CASE_MARKER}: Source slow turn did not actually complete` },
    );
    expect((await readRemoteTabSnapshot(taskA.identity)).remoteSessionId).toBe(
      taskA.remoteSessionId,
    );
    expect(
      (await getV4Messages("assistant")).some((message) =>
        message.text.includes("R3_STALE_COMPLETE"),
      ),
    ).toBe(false);
    await browser.waitUntil(
      () => {
        const stats = proxy!.stats();
        return stats.heldBytes + stats.retiredBytes > 0;
      },
      { timeout: 15_000, timeoutMsg: `${CASE_MARKER}: Proxy did not hold the real upstream bytes` },
    );
    facts.sourceCompletedWhileOldConnectionHeld = true;

    // Transmission inactive → Desktop automatically replaces (new TCP connections are released normally through the proxy).
    let regenerated: string | null = null;
    await browser.waitUntil(
      async () => {
        const snapshot = await readRemoteTabSnapshot(taskA.identity).catch(() => null);
        if (snapshot?.remoteSessionId && snapshot.remoteSessionId !== taskA.remoteSessionId) {
          regenerated = snapshot.remoteSessionId;
          return true;
        }
        return false;
      },
      {
        timeout: 240_000,
        interval: 1000,
        timeoutMsg: `${CASE_MARKER}: Did not automatically switch generation after holding the response`,
      },
    );
    const heldStats = proxy.stats();
    facts.generation2 = {
      remoteSessionId: regenerated,
      heldBytesAtRegeneration: heldStats.heldBytes,
      pairs: heldStats.pairs,
      elapsedMs: Date.now() - (facts.held as { at: number }).at,
    };
    await waitForV4AssistantMessageContaining("R3_STALE_COMPLETE", 60_000);
    await waitForV4ConversationState(
      (state) => state.taskId === taskA.taskId && state.state === "idle" && state.queueCount === 0,
      `${CASE_MARKER}: Real completed state was not restored after the generation switch`,
      60_000,
    );
    const afterRegeneration = await getV4ConversationState();
    facts.slowTurnAfterRegeneration = {
      state: afterRegeneration.state,
      runtimeStatus: afterRegeneration.runtimeStatus,
    };
    facts.completedReplyRestored = true;

    // The real client can actively close the old TCP during generation change; at this time, it can only reconcile and discard it, and cannot pretend to have been delivered.
    // The application layer's late close/success callback is overwritten by sourceServerConnectionManager.test.ts to force out of order.
    const beforeRelease = proxy.stats();
    const released = await proxy.release();
    facts.beforeRelease = beforeRelease;
    facts.released = released;
    expect(released.heldPairs).toBeGreaterThan(0);
    expect(released.forwardedBytes + released.discardedBytes).toBeGreaterThan(0);
    expect(released.forwardedBytes + released.discardedBytes).toBe(
      beforeRelease.heldBytes + beforeRelease.retiredBytes,
    );
    await browser.pause(8_000);
    const afterRelease = await readRemoteTabSnapshot(taskA.identity);
    facts.afterRelease = {
      remoteSessionId: afterRelease.remoteSessionId,
      sameAsGeneration2: afterRelease.remoteSessionId === regenerated,
      lastConnectionStatus:
        (
          (await readSettings()).lastWorkspaceSession?.find(
            (entry) => entry.kind === "remote" && entry.workspacePath === workspaceA,
          ) as { lastConnectionStatus?: string } | undefined
        )?.lastConnectionStatus ?? null,
    };
    expect(afterRelease.remoteSessionId).toBe(regenerated);
    expect(
      (facts.afterRelease as { lastConnectionStatus: string | null }).lastConnectionStatus,
    ).toBe("connected");
    expect(await readHostProcesses()).toEqual(initialHosts);
    const core1 = await readRemoteCoreIdentity(direct, CASE_MARKER);
    facts.remoteCore = { before: core0, after: core1 };
    expect(core1.pid).toBe(core0.pid);
    expect(core1.startTicks).toBe(core0.startTicks);

    // The new generation can continue to work: the ordinary round arrives and closes.
    const nextStart = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      `${CASE_MARKER}_NEXT please reply`,
      `${CASE_MARKER}_NEXT`,
      `${CASE_MARKER}: New round after release was not accepted`,
    );
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_NEXT`], includes: [taskA.firstPrompt] },
      `${CASE_MARKER}: New round after release did not reach replay or lost history`,
      90_000,
      { afterIndex: nextStart - 1 },
    );
    await waitForV4AssistantMessageContaining("R3_STALE_NEXT_REPLY", 90_000);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle",
      `${CASE_MARKER}: New round after release did not complete`,
      90_000,
    );
    facts.nextTurnAfterRelease = true;
    const remoteStatus = await runSSHCommand(
      direct,
      'tr -d "\\n " < "$HOME/.pixcode/server/run/status.json" | cut -c1-120',
    );
    facts.remoteStatus = remoteStatus.stdout.trim();
  });
});
