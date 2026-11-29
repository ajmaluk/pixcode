import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  INDIVIDUAL_PROVIDER_ID,
  SYNC_TIMEOUT_MS,
  TEAM_PLAN_KEY,
  clickComposerProviderRow,
  closeComposerMenus,
  closeSettingsPage,
  collectRemoteDiagnostics,
  isComposerProviderLoading,
  readAccountSettingsSyncs,
  readComposerProviderId,
  readLocalAccountSettings,
  readRemoteSelectionKind,
  seedSignedInIndividualPlan,
  selectConnectionModeInSettings,
  startDelayedHttpProxy,
  switchComposerProvider,
  waitForAccountSettingsSyncs,
  type DelayedHttpProxy,
} from "#e2e/helpers/remote-composer-plan-connection";
import {
  execInRemoteContainer,
  readRemoteDockerContainer,
} from "#e2e/helpers/remote-docker-target";
import {
  connectSSHWorkspace,
  createSSHReplayTunnel,
  prepareSSHConnectionPage,
  readSSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// ZCT-2121942668678008832: The SSH workspace reports "Switching connection failed" and rolls back when Composer switches package connections.
// Root cause: After saving, Main is only notified asynchronously to deliver, and the owner is connected to refresh the target Host immediately; the remote end has not received this delivery yet.
// (lane is executing the previous round, and this time it is queued as a trailing round) when the old connection is read, the connectionKey comparison fails.
//
// Stable reproduction: The remote end accesses the account mock through a reverse tunnel. A delay proxy is inserted behind the tunnel, which only slows down the remote request.
// The remote apply first writes setting.json and then refreshes the network account, so a stable window appears:
//
//   Set page change team ─▶ lane round 1: remote writing team ─▶ slow account refresh (delayed proxy)...
//   Composer click personal ─▶ Save personal ─▶ lane can only be ranked in the 2nd round (trailing)
//     Before repair: refresh the remote end immediately ─▶ read team ≠ individual ─▶ report an error and roll back
//     After repair: Wait for the two lane rounds to end ─▶ The remote end is already a person ─▶ Verification passed
const CASE_MARKER = "E2E_REMOTE_PLAN_SWITCH_WAIT_PROVISIONING";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/remote-composer-plan-switch-wait",
);
// Additional delay for each remote account request. A round of account refresh includes multiple requests, which is enough to cover the operation time from the settings page back to Composer click.
const REMOTE_ACCOUNT_DELAY_MS = 3_000;

describe(`${CASE_MARKER}: remote Composer waits for the provisioning result when switching plan connections`, () => {
  const facts: Record<string, unknown> = {};
  let closeTunnel: (() => Promise<void>) | undefined;
  let proxy: DelayedHttpProxy | undefined;
  let diagnosticsContainer: string | undefined;

  after(async () => {
    if (diagnosticsContainer)
      facts.remoteDiagnostics = await collectRemoteDiagnostics(diagnosticsContainer);
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "plan-switch-wait.json"), JSON.stringify(facts, null, 2));
    await closeTunnel?.();
    await proxy?.close();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When the RPR-02 lane is busy, switch the connection in Composer and check after the delivery is completed without false alarm.", async function () {
    this.timeout(25 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const container = readRemoteDockerContainer(CASE_MARKER);
    diagnosticsContainer = container;
    const workspacePath = config.workspacePaths[0];
    const apiProviderId = process.env.E2E_PROVIDER_ID?.trim();
    if (!apiProviderId) throw new Error(`${CASE_MARKER}: Missing E2E API Provider`);
    const mockBaseUrl = process.env.PIXCODE_E2E_CODING_PLAN_MOCK_URL?.trim();
    if (!mockBaseUrl) throw new Error(`${CASE_MARKER}: Missing account-plan mock address`);

    await seedSignedInIndividualPlan(CASE_MARKER);
    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E();
    // The remote end presses the issued address (host mock port) to access the account interface: the container still listens to the mock port, but is forwarded to the delay proxy.
    proxy = await startDelayedHttpProxy(mockBaseUrl);
    const tunnel = await createSSHReplayTunnel(config, CASE_MARKER, {
      username: "tunnel",
      mirrorLocalPort: true,
      targetBaseURL: mockBaseUrl,
      forwardBaseURL: proxy.baseURL,
    });
    closeTunnel = tunnel.close;
    // The SSH tunnel mirrors the local mock port; no extra account-provider base URL variable is needed.
    await connectSSHWorkspace({ caseMarker: CASE_MARKER, config, workspacePath });
    expect(await readRemoteSelectionKind(container)).toBe("individual-coding-plan");

    // Composer first switches to the normal API, and then when you click on the individual interface, the provider will actually be changed.
    await switchComposerProvider(CASE_MARKER, apiProviderId, "Standard API");
    const baseline = (await readAccountSettingsSyncs(CASE_MARKER)).length;

    // After turning on the remote delay, change the team in the settings page: lane writes the team to the remote in the first round, and then gets stuck in slow account refresh.
    const forwardedBeforeDelay = proxy.forwardedCount();
    proxy.setDelay(REMOTE_ACCOUNT_DELAY_MS);
    await selectConnectionModeInSettings(CASE_MARKER, TEAM_PLAN_KEY);
    await browser.waitUntil(
      async () => (await readRemoteSelectionKind(container)) === "team-coding-plan",
      {
        timeout: SYNC_TIMEOUT_MS,
        timeoutMsg: `${CASE_MARKER}: Remote did not write the team connection`,
      },
    );
    const teamWrittenAt = Date.now();
    // Round 1 is not over yet: confirm that there are no new account-settings results at this time, and ensure that Composer clicks occur when the lane is busy.
    const syncsWhenTeamWritten = (await readAccountSettingsSyncs(CASE_MARKER)).length;
    await closeSettingsPage(CASE_MARKER);

    const clickedAt = await clickComposerProviderRow(
      CASE_MARKER,
      INDIVIDUAL_PROVIDER_ID,
      "Personal plan (lane busy)",
    );
    const syncsWhenClicked = (await readAccountSettingsSyncs(CASE_MARKER)).length;
    // Choose one of two final states: an error message appears (before repair), or the display switches to the individual and loading ends (after repair).
    await browser.waitUntil(
      async () =>
        (await $('[role="alert"]').isExisting()) ||
        ((await readComposerProviderId()) === INDIVIDUAL_PROVIDER_ID &&
          !(await isComposerProviderLoading())),
      {
        timeout: SYNC_TIMEOUT_MS,
        timeoutMsg: `${CASE_MARKER}: No terminal state after switching to personal`,
      },
    );
    const settledAt = Date.now();
    const alert = (await $('[role="alert"]').isExisting())
      ? await $('[role="alert"]').getText()
      : null;
    await closeComposerMenus();

    const syncs = await waitForAccountSettingsSyncs(
      CASE_MARKER,
      baseline + 2,
      "Changing to team and switching to personal did not produce two provisioning results",
    );
    facts.switch = {
      alert,
      clickAfterTeamWrittenMs: clickedAt - teamWrittenAt,
      switchDurationMs: settledAt - clickedAt,
      syncsWhenTeamWritten: syncsWhenTeamWritten - baseline,
      syncsWhenClicked: syncsWhenClicked - baseline,
      syncs: syncs.slice(baseline),
      remoteRequestsDelayed: proxy.forwardedCount() - forwardedBeforeDelay,
    };
    proxy.setDelay(0);

    // Prerequisite: Round 1 has not yet been completed when clicked (otherwise there will be no recurrence of the competition window), and the remote request does go through delayed proxy.
    expect(syncsWhenClicked - baseline).toBe(0);
    expect(proxy.forwardedCount()).toBeGreaterThan(forwardedBeforeDelay);
    // After repair: There are no false alarms of failure, the display, local settings, and remote settings are all personal, and the final round of delivery is successful.
    expect(alert).toBeNull();
    expect(await readComposerProviderId()).toBe(INDIVIDUAL_PROVIDER_ID);
    expect((await readLocalAccountSettings()).selection?.kind).toBe("individual-coding-plan");
    expect(syncs.at(-1)?.status).toMatch(/^(applied|already-applied)$/u);
    await browser.waitUntil(
      async () => (await readRemoteSelectionKind(container)) === "individual-coding-plan",
      {
        timeout: SYNC_TIMEOUT_MS,
        timeoutMsg: `${CASE_MARKER}: Remote did not switch back to personal`,
      },
    );
  });
});
