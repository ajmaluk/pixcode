// LRCD-02: The saved password of the existing SSH Profile cannot be decrypted on this machine (~/.pixcode change machine/change user).
// After cold start, click "Connect" from the sidebar item menu: the connection screen requires a supplementary password. After supplementing, connect to the original project and overwrite the original credentials.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { TID_SSH_DIALOG, TID_SSH_PASSWORD_INPUT } from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  getE2EAppDataPaths,
  readSettings,
  seedSettings,
  setInputValueByTestIdDom,
} from "#e2e/helpers/desktop-app";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { waitForProjectRow } from "#e2e/helpers/project-sidebar";
import { requestRemoteProjectConnection } from "#e2e/helpers/remote-project-actions";
import { waitForRendererAfterColdRestart } from "#e2e/helpers/ssh-remote-lifecycle";
import {
  clickLastEnabledSSHDialogButton,
  connectSSHWorkspace,
  readSSHRuntimeConfig,
  selectSSHRemoteDirectory,
  waitForRemoteTab,
  waitForSSHDirectoryStep,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

const MARKER = "E2E_PROFILE_SECRET_DECRYPT";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/profile-secret-decrypt",
);
// IV/AuthTag length is legal and content is zero: no key on this machine can pass GCM verification (same construct as LRCD-01).
const UNDECRYPTABLE_VALUE = [
  "enc:v1:",
  Buffer.alloc(12).toString("base64url"),
  ".",
  Buffer.alloc(16).toString("base64url"),
  ".",
  Buffer.from(MARKER).toString("base64url"),
].join("");

type SSHProfileLike = { target: { kind: string; port?: number; passwordCredentialKey?: string } };

async function readPasswordCredentialKey(port: number): Promise<string | undefined> {
  const profiles = ((await readSettings()).connectionProfiles ?? []) as SSHProfileLike[];
  return profiles.find((item) => item.target.kind === "ssh" && item.target.port === port)?.target
    .passwordCredentialKey;
}

function isPasswordPromptVisible(): Promise<boolean> {
  return browser.execute(
    (dialogTestId, inputTestId) =>
      Boolean(
        document
          .querySelector(`[data-testid="${dialogTestId}"] [data-testid="${inputTestId}"]`)
          ?.getClientRects().length,
      ),
    TID_SSH_DIALOG,
    TID_SSH_PASSWORD_INPUT,
  );
}

describe(`${MARKER}: the profile password cannot be decrypted on this machine`, () => {
  const facts: Record<string, unknown> = {};
  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "profile-secret.json"), JSON.stringify(facts, null, 2));
    await clearAppData();
  });

  it("LRCD-02 point project connection requires a supplementary password. After supplementation, the original project will be connected and the original credentials will be overwritten.", async function () {
    this.timeout(15 * 60_000);
    const config = readSSHRuntimeConfig(MARKER);
    const workspacePath = config.workspacePaths[0]!;
    const { credentialsFile } = getE2EAppDataPaths();
    await prepareV4ConversationE2E({ skipProvider: true });
    const kept = await connectSSHWorkspace({ caseMarker: MARKER, config, workspacePath });
    const key = await readPasswordCredentialKey(config.port);
    expect(key).toBeTruthy();

    // After exiting the application, changing this password to a ciphertext that cannot be decrypted by this machine is equivalent to taking ~/.pixcode to another machine.
    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: async () => {
        const credentials = JSON.parse(await readFile(credentialsFile, "utf-8")) as Record<
          string,
          string
        >;
        credentials[key!] = UNDECRYPTABLE_VALUE;
        await writeFile(credentialsFile, JSON.stringify(credentials), "utf-8");
        await seedSettings({ remoteStartupAutoReconnectEnabled: true });
      },
    });
    await waitForRendererAfterColdRestart(MARKER);
    await waitForProjectRow(DEFAULT_WORKSPACE, {
      timeout: 60_000,
      timeoutMsg: `${MARKER}: local project did not appear in the sidebar after cold start`,
    });

    await requestRemoteProjectConnection(kept.workspaceIdentity!, MARKER);
    // Before the fix, the Renderer read the credentials directly, and decryption errors were treated as ordinary failures: "Connection failed" was displayed in the project line, and the password box did not appear.
    await browser
      .waitUntil(isPasswordPromptVisible, { timeout: 90_000, interval: 500 })
      .catch(() => undefined);
    facts.passwordPrompted = await isPasswordPromptVisible();
    facts.dialogText = await browser.execute(
      (dialogTestId) =>
        document.querySelector<HTMLElement>(`[data-testid="${dialogTestId}"]`)?.innerText ?? null,
      TID_SSH_DIALOG,
    );
    facts.rowText = await browser.execute(
      (identity) =>
        document.querySelector<HTMLElement>(
          `[data-project-workspace-identity=${JSON.stringify(identity)}]`,
        )?.innerText ?? null,
      kept.workspaceIdentity!,
    );
    await mkdir(artifactDir, { recursive: true });
    await browser.saveScreenshot(resolve(artifactDir, "needs-password.png"));
    expect(facts.passwordPrompted).toBe(true);

    await setInputValueByTestIdDom(TID_SSH_PASSWORD_INPUT, config.password);
    await clickLastEnabledSSHDialogButton(MARKER);
    if ((await waitForSSHDirectoryStep(MARKER)) === "directory") {
      await selectSSHRemoteDirectory(workspacePath, MARKER);
    }
    const tab = await waitForRemoteTab({
      caseMarker: MARKER,
      expectedIdentity: kept.workspaceIdentity!,
      expectedPath: workspacePath,
    });
    facts.reconnectedSessionId = tab.remoteSessionId ?? null;
    expect(tab.remoteSessionId).toBeTruthy();

    // The supplementary password is written back to the key referenced by Profile and is no longer the old ciphertext that cannot be decrypted.
    const keyAfter = await readPasswordCredentialKey(config.port);
    const credentialsAfter = JSON.parse(await readFile(credentialsFile, "utf-8")) as Record<
      string,
      string
    >;
    facts.credentialReplaced = Boolean(
      keyAfter && credentialsAfter[keyAfter] && credentialsAfter[keyAfter] !== UNDECRYPTABLE_VALUE,
    );
    expect(facts.credentialReplaced).toBe(true);
  });
});
