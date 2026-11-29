import {
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import { ServiceChannels } from "@pixcode/shared";
import type { ProviderSettingsView } from "@pixcode/provider";
import {
  callHandoffHost,
  installHandoffRpcProbe,
  restoreHandoffProbes,
} from "#e2e/helpers/remote-project-handoff-probe";
import { clearAppData, clickTestIdByDom, waitForTestIdByDom } from "#e2e/helpers/desktop-app";
import { createAndConfigurePersonalProvider } from "#e2e/helpers/personal-provider-settings";
import {
  chmodRemoteContainerPath,
  readRemoteContainerFile,
  readRemoteDockerContainer,
} from "#e2e/helpers/remote-docker-target";
import {
  connectSSHWorkspace,
  prepareSSHConnectionPage,
  readSSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// DSYNC-13: Data synchronization page "Model Provider" read-only classification and failure retry (docs/remote/data-sync.md "Model Provider (read-only)").
// Sequence of events: Open the project on the device (lane registration, first delivery successful) → Set ~/.pixcode/v2 in the container to read-only
// → Save the model configuration once on this machine (personal-config delivery failed, lane recording failed) → Failure and "retry" are displayed in categories
// → Restore writability → Click "Retry" (same lane, trigger user-retry) → The status changes to successful, and the configuration in the container has been updated.
const CASE_MARKER = "E2E_DSYNC_13_PROVIDER_RETRY";
const PROVIDER_NAME = "E2E DSYNC 13 Provider";
const PROVIDER_BASE_URL = "https://dsync13.example.com/v1";
const PROVIDER_API_KEY = "sk-e2e-dsync13-0123456789abcd";
const REMOTE_PROVIDER_DIR = "/home/dev/.pixcode/v2";
const REMOTE_PROVIDER_CONFIG = `${REMOTE_PROVIDER_DIR}/provider_config.json`;
const SYNC_TIMEOUT_MS = 120_000;

async function readProvisioningState(): Promise<{ state: string | null; text: string } | null> {
  return await browser.execute(() => {
    const status = document.querySelector<HTMLElement>(
      '[data-testid="remote-sync-providers-status"]',
    );
    return status
      ? { state: status.dataset.provisioningState ?? null, text: status.textContent ?? "" }
      : null;
  });
}

async function waitForProvisioningState(state: string, timeoutMsg: string) {
  await browser.waitUntil(async () => (await readProvisioningState())?.state === state, {
    timeout: SYNC_TIMEOUT_MS,
    timeoutMsg: `${CASE_MARKER}: ${timeoutMsg} (current ${JSON.stringify(await readProvisioningState())})`,
  });
  return (await readProvisioningState())!;
}

async function readRemoteProviderConfig(container: string): Promise<string> {
  try {
    return await readRemoteContainerFile(container, REMOTE_PROVIDER_CONFIG);
  } catch {
    return "";
  }
}

describe(`${CASE_MARKER}: data sync page model provider failure retry`, () => {
  after(async () => {
    await restoreHandoffProbes();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DSYNC-13-01 After the remote write fails, the failure reason and retry are displayed in categories. After the write is restored, the retry succeeds and the remote configuration is updated.", async function () {
    this.timeout(20 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const container = readRemoteDockerContainer(CASE_MARKER);
    const workspacePath = config.workspacePaths[0];

    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    // Open the project on the device: lane Register here. The first release is to connect to the release barrier. Enter the project only after success.
    await connectSSHWorkspace({ caseMarker: CASE_MARKER, config, workspacePath });
    await installHandoffRpcProbe();
    expect(await readRemoteProviderConfig(container)).not.toContain(PROVIDER_NAME);

    // It only takes effect on the remote server when executed as dev (root ignores the permission bit); it must be restored before the use case ends.
    await chmodRemoteContainerPath(container, "a-w", REMOTE_PROVIDER_DIR);
    let restored = false;
    try {
      await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 30_000 });
      await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 30_000 });
      await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"), {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Settings page has no model provider section`,
      });
      await createAndConfigurePersonalProvider({
        apiKey: PROVIDER_API_KEY,
        baseURL: PROVIDER_BASE_URL,
        providerName: PROVIDER_NAME,
      });
      // The disk download precedes the registry refresh after the save command; just waiting for the file will cause the category page to read the old keyless snapshot.
      // The read-only service snapshot of the interface origin is used as the fixture readiness condition, and the product status is not forced to be refreshed or modified.
      await browser.waitUntil(
        async () => {
          const view = await callHandoffHost<ProviderSettingsView>(
            ServiceChannels.ProviderSettings,
            "getView",
          );
          const access = view.providers.find((provider) => provider.providerName === PROVIDER_NAME)
            ?.effectiveConfig.access;
          return Boolean(access && "apiKey" in access && access.apiKey === PROVIDER_API_KEY);
        },
        {
          timeout: 15_000,
          timeoutMsg: "The new provider has not yet published a valid config containing an API Key",
        },
      );

      await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "dataSync"), {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Settings page has no data sync section`,
      });
      await waitForTestIdByDom("remote-sync-device-list", {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: Data sync page has no online devices`,
      });
      await clickTestIdByDom("remote-sync-device-action");
      await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });

      // The overview row cannot be checked; "Sync failed" is displayed when the latest failure occurs.
      await waitForTestIdByDom("remote-sync-overview-providers", { timeout: 30_000 });
      expect(
        await $('[data-testid="remote-sync-overview-checkbox-providers"]').getAttribute("disabled"),
      ).not.toBeNull();
      await clickTestIdByDom("remote-sync-tab-providers");
      const failed = await waitForProvisioningState(
        "failed",
        "Provisioning failure was not shown after saving the model config",
      );
      // Provider sync status copy below is zh-CN locale text.
      expect(failed.text).toContain("自动同步失败");
      await waitForTestIdByDom("remote-sync-providers-retry", { timeout: 10_000 });

      // The list is read-only, and the API Key only shows the mask.
      const listText = await browser.execute(
        () =>
          document.querySelector('[data-testid="remote-sync-resource-list"]')?.textContent ?? "",
      );
      expect(listText).toContain(PROVIDER_NAME);
      expect(listText).toContain(PROVIDER_BASE_URL);
      expect(listText).toContain("abcd");
      expect(listText).not.toContain(PROVIDER_API_KEY);
      const overview = await browser.execute(
        () => document.querySelector('[data-testid="remote-sync-dialog"]')?.textContent ?? "",
      );
      expect(overview).not.toContain(PROVIDER_API_KEY);

      await chmodRemoteContainerPath(container, "u+w", REMOTE_PROVIDER_DIR);
      restored = true;
      await clickTestIdByDom("remote-sync-providers-retry");
      const success = await waitForProvisioningState(
        "success",
        "Status did not become successful after retry",
      );
      expect(success.text).toContain("已自动同步");
      expect(await $('[data-testid="remote-sync-providers-retry"]').isExisting()).toBe(false);

      const remoteConfig = await readRemoteProviderConfig(container);
      expect(remoteConfig).toContain(PROVIDER_NAME);
      expect(remoteConfig).toContain(PROVIDER_BASE_URL);
    } finally {
      if (!restored) await chmodRemoteContainerPath(container, "u+w", REMOTE_PROVIDER_DIR);
    }
  });
});
