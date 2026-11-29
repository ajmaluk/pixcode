import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  INDIVIDUAL_PROVIDER_ID,
  PERSONAL_PLAN_CONNECTION_KEY,
  REMOTE_DATA_DIR,
  SYNC_TIMEOUT_MS,
  TEAM_PLAN_KEY,
  closeSettingsPage as closeSettingsPageFor,
  collectRemoteDiagnostics,
  readAccountSettingsSyncs as readAccountSettingsSyncsFor,
  readLocalAccountSettings,
  readRemoteSelectionKind,
  seedSignedInIndividualPlan as seedSignedInIndividualPlanFor,
  selectConnectionModeInSettings as selectConnectionModeInSettingsFor,
  switchComposerProvider as switchComposerProviderFor,
  waitForAccountSettingsSyncs as waitForAccountSettingsSyncsFor,
} from "#e2e/helpers/remote-composer-plan-connection";
import {
  chmodRemoteContainerPath,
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

// ZCT-2118278184274395136: In the SSH workspace, "Personal Package → Normal API → Same Person Package" switches back to 1.5 to 8 seconds each time.
// Ordinary API does not write package settings, and the connection is still effective when switching back; the old implementation is still saved once, and one round of account-settings is pushed to the remote end.
// Provisioning, and letting the target refresh wait for it to finish writing.
//
// Sequence of events:
//   OAuth and personal package are preset on the machine → SSH reverse tunnel allows the container to access the same account mock → Connect to SSH project (first release)
//   ① Switch back to the active connection: API → Personal → API → Personal, no settings are written, no account-settings is pushed, the switch is successful
//   ② Fallback when the remote end is not synchronized: Change the settings page to team (remote synchronization) → Remote read-only → Change the settings page back to personal (remote synchronization fails,
//      The remote end is still a team) → Restore writable → Composer API → Personal: Follow the original process to save and push again, and the remote end becomes personal
const CASE_MARKER = "E2E_REMOTE_PLAN_RESELECT";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/remote-composer-plan-reselect",
);

// For common steps, see remote-composer-plan-connection (common to RPR-01 / RPR-02); bind the marker of this use case here.
const readAccountSettingsSyncs = () => readAccountSettingsSyncsFor(CASE_MARKER);
const waitForAccountSettingsSyncs = (count: number, timeoutMsg: string) =>
  waitForAccountSettingsSyncsFor(CASE_MARKER, count, timeoutMsg);
const seedSignedInIndividualPlan = () => seedSignedInIndividualPlanFor(CASE_MARKER);
const switchComposerProvider = (providerId: string, label: string) =>
  switchComposerProviderFor(CASE_MARKER, providerId, label);
const selectConnectionModeInSettings = (optionKey: string) =>
  selectConnectionModeInSettingsFor(CASE_MARKER, optionKey);
const closeSettingsPage = () => closeSettingsPageFor(CASE_MARKER);

describe(`${CASE_MARKER}: remote Composer switches back to an already-effective plan connection`, () => {
  const facts: Record<string, unknown> = {};
  let closeTunnel: (() => Promise<void>) | undefined;
  let diagnosticsContainer: string | undefined;

  after(async () => {
    if (diagnosticsContainer)
      facts.remoteDiagnostics = await collectRemoteDiagnostics(diagnosticsContainer);
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "plan-reselect.json"), JSON.stringify(facts, null, 2));
    await closeTunnel?.();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("RPR-01 Switching back to the effective connection does not push the remote end again; when the remote end is not synchronized, roll back to the original process and push again", async function () {
    this.timeout(25 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const container = readRemoteDockerContainer(CASE_MARKER);
    diagnosticsContainer = container;
    const workspacePath = config.workspacePaths[0];
    const apiProviderId = process.env.E2E_PROVIDER_ID?.trim();
    if (!apiProviderId) throw new Error(`${CASE_MARKER}: Missing E2E API Provider`);

    await seedSignedInIndividualPlan();
    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E();
    // The remote end presses the issued PIXCODE_BASE_URL (host 127.0.0.1:<port>) to query the package rights; it listens to the same port in the container and forwards it to the host.
    const tunnel = await createSSHReplayTunnel(config, CASE_MARKER, {
      username: "tunnel",
      mirrorLocalPort: true,
      targetBaseURL: process.env.PIXCODE_E2E_CODING_PLAN_MOCK_URL,
    });
    closeTunnel = tunnel.close;
    // The SSH tunnel forwards the local mock port, so the remote side reaches the same mock through
    // the mirrored address; no additional account-provider base URL variable is needed.
    await connectSSHWorkspace({ caseMarker: CASE_MARKER, config, workspacePath });
    facts.remoteSelectionAfterConnect = await readRemoteSelectionKind(container);
    expect(facts.remoteSelectionAfterConnect).toBe("individual-coding-plan");

    // ① Work order scenario: The setting is always a personal package. When switching back through the ordinary API, you should no longer write settings or push the remote end.
    const syncsBefore = (await readAccountSettingsSyncs()).length;
    const settingsBefore = await readLocalAccountSettings();
    const durations: Record<string, number> = {};
    durations.apiToIndividualFirst = await switchComposerProvider(
      INDIVIDUAL_PROVIDER_ID,
      "Personal plan",
    );
    durations.individualToApi = await switchComposerProvider(apiProviderId, "Standard API");
    durations.apiToIndividual = await switchComposerProvider(
      INDIVIDUAL_PROVIDER_ID,
      "Personal plan",
    );
    // After writing, Provisioning will record the results within 1 to 2 seconds; allow time to ensure that there are no late account-settings rounds.
    await browser.pause(5_000);
    const settingsAfter = await readLocalAccountSettings();
    const syncsAfter = (await readAccountSettingsSyncs()).length;
    facts.effective = { durations, settingsBefore, settingsAfter, syncsBefore, syncsAfter };
    expect(settingsAfter).toEqual(settingsBefore);
    expect(syncsAfter).toBe(syncsBefore);

    // ② Create "the local machine is an individual, the remote is still a team": set the page to change the team and wait for the remote to synchronize, and then change back to the individual when the remote is read-only.
    await switchComposerProvider(apiProviderId, "Standard API");
    const baseline = (await readAccountSettingsSyncs()).length;
    await selectConnectionModeInSettings(TEAM_PLAN_KEY);
    const toTeam = await waitForAccountSettingsSyncs(
      baseline + 1,
      "Changing to team did not produce a remote sync result",
    );
    expect(toTeam.at(-1)?.status).toMatch(/^(applied|already-applied)$/u);
    await browser.waitUntil(
      async () => (await readRemoteSelectionKind(container)) === "team-coding-plan",
      {
        timeout: SYNC_TIMEOUT_MS,
        timeoutMsg: `${CASE_MARKER}: Remote did not receive the team connection`,
      },
    );
    // It only takes effect on the remote server when executed as dev; it must be restored before the use case ends.
    await chmodRemoteContainerPath(container, "a-w", REMOTE_DATA_DIR);
    let restored = false;
    try {
      await selectConnectionModeInSettings(PERSONAL_PLAN_CONNECTION_KEY);
      const failed = await waitForAccountSettingsSyncs(
        baseline + 2,
        "Changing to personal while remote is read-only did not produce a sync result",
      );
      facts.readonlySync = failed.at(-1);
      expect(failed.at(-1)?.status).not.toMatch(/^(applied|already-applied)$/u);
    } finally {
      await chmodRemoteContainerPath(container, "u+w", REMOTE_DATA_DIR);
      restored = true;
    }
    expect(restored).toBe(true);
    expect((await readLocalAccountSettings()).selection?.kind).toBe("individual-coding-plan");
    facts.remoteSelectionBeforeFallback = await readRemoteSelectionKind(container);
    expect(facts.remoteSelectionBeforeFallback).toBe("team-coding-plan");

    await closeSettingsPage();
    const fallbackBefore = await readLocalAccountSettings();
    const fallbackSyncsBefore = (await readAccountSettingsSyncs()).length;
    durations.fallbackApiToIndividual = await switchComposerProvider(
      INDIVIDUAL_PROVIDER_ID,
      "Personal plan (remote not synced)",
    );
    const fallbackAfter = await readLocalAccountSettings();
    const fallbackSyncs = await readAccountSettingsSyncs();
    facts.fallback = {
      before: fallbackBefore,
      after: fallbackAfter,
      syncs: fallbackSyncs.slice(fallbackSyncsBefore),
      remoteSelection: await readRemoteSelectionKind(container),
    };
    // The identities of the remote end and the local machine are inconsistent: you must follow the original process to save (version increment) and push it again, and the remote end returns to the personal package.
    expect(fallbackAfter.selection?.kind).toBe("individual-coding-plan");
    expect(fallbackAfter.providerFamilyDomainUpdatedAt).not.toBe(
      fallbackBefore.providerFamilyDomainUpdatedAt,
    );
    expect(fallbackSyncs.length).toBeGreaterThan(fallbackSyncsBefore);
    expect(fallbackSyncs.at(-1)?.status).toMatch(/^(applied|already-applied)$/u);
    expect(await readRemoteSelectionKind(container)).toBe("individual-coding-plan");
  });
});
