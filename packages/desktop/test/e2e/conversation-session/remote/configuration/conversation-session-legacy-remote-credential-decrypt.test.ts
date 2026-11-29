import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  getE2EAppDataPaths,
  readSettings,
  seedSettings,
} from "#e2e/helpers/desktop-app";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { waitForProjectRow } from "#e2e/helpers/project-sidebar";
import { waitForRendererAfterColdRestart } from "#e2e/helpers/ssh-remote-lifecycle";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_LEGACY_REMOTE_CREDENTIAL_DECRYPT";
const LEGACY_HOST = "127.0.0.1";
const LEGACY_PORT = 9;
const LEGACY_USER = "e2e-legacy";
const LEGACY_WORKSPACE_PATH = "/e2e/legacy-decrypt";
const LEGACY_IDENTITY = `remote:ssh:${LEGACY_HOST}:${LEGACY_PORT}:${LEGACY_USER}:${LEGACY_WORKSPACE_PATH}`;
const LEGACY_PASSWORD_KEY = `remote-workspace:${LEGACY_IDENTITY}:password`;
// The length of the IV/AuthTag is legal and the content is zero: no key on this machine can pass GCM verification.
// decrypt stably throws "the key does not match or the ciphertext is damaged", which is equivalent to the old ciphertext after changing the machine or user.
const UNDECRYPTABLE_VALUE = [
  "enc:v1:",
  Buffer.alloc(12).toString("base64url"),
  ".",
  Buffer.alloc(16).toString("base64url"),
  ".",
  Buffer.from(CASE_MARKER).toString("base64url"),
].join("");

describe(`${CASE_MARKER}: upgrade startup when legacy remote credentials cannot be decrypted`, () => {
  const { credentialsFile, homeDir } = getE2EAppDataPaths();
  const tasksIndexFile = join(homeDir, ".pixcode/v2/tasks-index.sqlite");

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("LRCD-01 Old remote password cannot be decrypted: local projects are visible after cold start, Source Directory completes migration without overwriting old credentials", async function () {
    this.timeout(240_000);
    await prepareV4ConversationE2E({ skipProvider: true });

    // Reason: The legacy migration failed overall due to reading an old undecryptable password.
    // Source Directory is unavailable, and the entire tree (including local projects) in the sidebar is empty. Write the file after exiting to prevent the running Host from overwriting the fixture.
    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: async () => {
        // 3.16 LastWorkspaceSession is rewritten by the one-way projection of the project library at startup; old remote entries are only migrated during the first project library
        // Enter remote_project_entries. Delete the project library and simulate the 3.15 settings to enter the upgrade startup of 3.16 for the first time.
        for (const suffix of ["", "-wal", "-shm"]) {
          await rm(`${tasksIndexFile}${suffix}`, { force: true });
        }
        const current = await readSettings();
        await seedSettings({
          // undefined will be discarded by JSON, simulating a 3.15 settings file that has not yet performed Source Directory migration.
          sourceServerDirectoryMigrationVersion: undefined,
          connectionProfiles: [],
          sourceServerWorkspaceHistory: [],
          remoteStartupAutoReconnectEnabled: false,
          lastWorkspaceSession: [
            ...(current.lastWorkspaceSession ?? []),
            {
              kind: "remote",
              workspacePath: LEGACY_WORKSPACE_PATH,
              workspaceIdentity: LEGACY_IDENTITY,
              target: {
                kind: "ssh",
                host: LEGACY_HOST,
                port: LEGACY_PORT,
                username: LEGACY_USER,
                passwordCredentialKey: LEGACY_PASSWORD_KEY,
              },
              lastOpenedAt: Date.now(),
              lastConnectionStatus: "connected",
            },
          ],
        });
        const credentials = JSON.parse(await readFile(credentialsFile, "utf-8")) as Record<
          string,
          string
        >;
        credentials[LEGACY_PASSWORD_KEY] = UNDECRYPTABLE_VALUE;
        await writeFile(credentialsFile, JSON.stringify(credentials), "utf-8");
      },
    });
    await waitForRendererAfterColdRestart(CASE_MARKER);

    // (a) Local items are still visible in the sidebar.
    await waitForProjectRow(DEFAULT_WORKSPACE, {
      timeout: 60_000,
      timeoutMsg: `${CASE_MARKER}: Local project did not appear in the sidebar after cold start`,
    });

    // (b) Source Directory migration completed; undecryptable old passwords do not generate Profile password references.
    await browser.waitUntil(
      async () => (await readSettings()).sourceServerDirectoryMigrationVersion === 1,
      {
        timeout: 30_000,
        interval: 500,
        timeoutMsg: `${CASE_MARKER}: Source Directory migration version was not written`,
      },
    );
    const settings = await readSettings();
    const legacyProfiles = (settings.connectionProfiles ?? []).filter(
      (profile) =>
        profile.target.kind === "ssh" &&
        profile.target.host === LEGACY_HOST &&
        profile.target.port === LEGACY_PORT &&
        profile.target.username === LEGACY_USER,
    );
    expect(legacyProfiles).toHaveLength(1);
    expect(legacyProfiles[0]!.target).not.toHaveProperty("passwordCredentialKey");

    // (c) The original value of the old certificate will be retained and will not be deleted or rewritten.
    const credentials = JSON.parse(await readFile(credentialsFile, "utf-8")) as Record<
      string,
      string
    >;
    expect(credentials[LEGACY_PASSWORD_KEY]).toBe(UNDECRYPTABLE_VALUE);
  });
});
