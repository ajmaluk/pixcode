import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { clearAppData, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import {
  clickLastEnabledSSHDialogButton,
  createFirstConnectionStallingSSHProxy,
  fillSSHPasswordSettings,
  openSSHRemoteDialog,
  openSSHSourceDirectory,
  readHostProcesses,
  readSSHRuntimeConfig,
  prepareSSHConnectionPage,
  selectSSHRemoteDirectory,
  waitForRemoteTab,
  waitForSSHDirectoryStep,
  type FirstConnectionStallingSSHProxy,
  SSH_WORKSPACE_READY_TIMEOUT_MS,
} from "#e2e/helpers/ssh-remote-p0";

const CASE_MARKER = "E2E_SSH_P0_CANCEL_RETRY";
const CONNECTION_CLOSE_TIMEOUT_MS = 30_000;

describe(`${CASE_MARKER}: retry immediately after canceling a pending SSH connection`, () => {
  let proxy: FirstConnectionStallingSSHProxy | null = null;

  after(async () => {
    try {
      await browser.electron.restoreAllMocks();
      await clearAppData();
    } finally {
      await proxy?.close();
      proxy = null;
    }
  });

  it("SSH-P0-CONN-03 After stopping the pending connection, try again with the target using new credentials.", async function () {
    this.timeout(20 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const workspacePath = config.workspacePaths[0];
    proxy = await createFirstConnectionStallingSSHProxy(config, CASE_MARKER);
    const proxiedConfig = {
      ...config,
      host: "127.0.0.1",
      port: proxy.port,
    };
    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    const initialHosts = await readHostProcesses();
    expect(initialHosts).toHaveLength(1);

    await openSSHRemoteDialog(CASE_MARKER);
    await fillSSHPasswordSettings({
      ...proxiedConfig,
      password: "cancelled-attempt",
    });
    await clickLastEnabledSSHDialogButton(CASE_MARKER);
    await proxy.firstConnectionAccepted;

    await browser.waitUntil(
      () =>
        browser.execute(() => {
          const buttons = Array.from(
            document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'),
          );
          const button = buttons.find((item) =>
            ["取消连接", "Cancel connection"].includes(item.textContent?.trim() ?? ""),
          );
          if (!button || button.disabled) return false;
          button.click();
          return true;
        }),
      {
        timeout: 15_000,
        timeoutMsg: `${CASE_MARKER}: Primary button is not cancelable while connecting`,
      },
    );
    await waitForPromise(
      proxy.waitForFirstConnectionClosed(),
      CONNECTION_CLOSE_TIMEOUT_MS,
      `${CASE_MARKER}: First SSH socket did not close after cancel`,
    );
    // The failed recording shows that the cancellation has returned to the project draft; the old assertion is still waiting to be closed and "cancelled" in the wizard is falsely reported as an error.
    await $('[data-testid="ssh-dialog"]').waitForExist({ reverse: true });
    await $('[data-testid="virtual-project-name"]').waitForDisplayed();
    expect(await $('[data-testid="ssh-error"]').isExisting()).toBe(false);
    expect(await readHostProcesses()).toEqual(initialHosts);
    await openSSHRemoteDialog(CASE_MARKER);

    await fillSSHPasswordSettings(proxiedConfig);
    await clickLastEnabledSSHDialogButton(CASE_MARKER);
    const retryFlow = await waitForSSHDirectoryStep(CASE_MARKER);
    if (retryFlow === "closed") {
      // After retrying the connection successfully, the wizard automatically closes according to the new contract (openConversation) and selects it from the device directory.
      await openSSHSourceDirectory(proxiedConfig, CASE_MARKER);
    }
    await selectSSHRemoteDirectory(workspacePath, CASE_MARKER);
    await waitForWorkspaceApp(workspacePath, SSH_WORKSPACE_READY_TIMEOUT_MS);

    const tab = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedPath: workspacePath,
    });
    expect(tab.remoteSessionId).toBeTruthy();
    const parsedIdentity = tab.workspaceIdentity
      ? parseRemoteWorkspaceIdentity(tab.workspaceIdentity)
      : null;
    expect(parsedIdentity).toMatchObject({
      kind: "server",
      workspacePath,
    });
    expect(tab.secretPersistedInTab).toBe(false);
    expect(await readHostProcesses()).toEqual(initialHosts);
  });
});

async function waitForPromise<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
