import { NodePersonalProviderConfigRepository } from "@pixcode/provider-node";
import { getE2EAppDataPaths, waitForWorkspaceApp } from "./desktop-app.js";
import { reloadElectronSessionSafely } from "./e2e-electron-reload.js";
import { flushElectronStorageData } from "./e2e-electron-storage.js";
import { skipOccupationOnboardingIfPresent } from "./occupation-onboarding.js";

const paths = getE2EAppDataPaths();
const MODEL_SELECTION_RECENT_KEY_PREFIX = "pixcode-composer-recent:v2:";
let retainedRestartUserDataDir: string | null = null;

export interface ModelProviderRestartOptions {
  afterElectronProcessExit?: () => Promise<void> | void;
}

export async function seedTurboAgentStartupModel(providerId: string, modelId: string) {
  // The default choice is to share the same Personal file with the Provider, and the seed must retain the existing model configuration.
  const repository = new NodePersonalProviderConfigRepository({
    filePath: paths.configFile,
    pollingIntervalMs: false,
  });
  try {
    await repository.update((current) => ({
      ...current,
      defaultModelSelection: { providerId, modelId },
    }));
  } finally {
    repository.dispose();
  }
}

export async function restartIntoWorkspacePreservingProfile(
  workspacePath: string,
  options: ModelProviderRestartOptions = {},
) {
  const isFirstRestart = retainedRestartUserDataDir === null;
  if (isFirstRestart) {
    retainedRestartUserDataDir = (await browser.electron.execute((electron) =>
      electron.app.getPath("userData"),
    )) as string;
  }
  const requestedCapabilities = browser.requestedCapabilities as WebdriverIO.Capabilities & {
    "goog:chromeOptions"?: { args?: string[] };
  };
  const chromeOptions = requestedCapabilities["goog:chromeOptions"] ?? {};
  requestedCapabilities["goog:chromeOptions"] = {
    ...chromeOptions,
    args: [
      ...(chromeOptions.args ?? []).filter((arg) => !arg.startsWith("--user-data-dir=")),
      `--user-data-dir=${retainedRestartUserDataDir}`,
    ],
  };

  // Bug root cause: The old implementation only restarts flush for the first time; the second and third times rely on fixed pause, and the process may exit.
  // Earlier than Chromium DOMStorage asynchronous download, the next case will restore the previous thoughtLevel.
  // The reload helper has rebuilt and probed the Electron service bridge after each new session, so every
  // Exit establishes a real persistence barrier through the current bridge and cannot be replaced by sleep related to machine load.
  await flushElectronStorageData(browser);
  await reloadElectronSessionSafely(browser, {
    afterElectronProcessExit: options.afterElectronProcessExit,
  });
  // Career guidance will appear when logging in to an isolated account for the first time, and must be completed through the real UI before waiting for the workspace to be ready.
  await skipOccupationOnboardingIfPresent();
  // Bug root cause: Puppeteer targetId is not guaranteed to be ChromeDriver window handle at the same time.
  // Directly switchingToWindow(targetId) for long batches will destroy the CDP bridge. Reuse shared helpers
  // BrowserWindow URL + handle/target intersection switch, keeping the same contract as WDIO preflight.
  // Virtual project startup only restores the active directory and cannot wait for the irrelevant default workspace first.
  await waitForWorkspaceApp(workspacePath, 60000);
}

export async function restartIntoWorkspaceRestoringPreferences(
  workspacePath: string,
  options: ModelProviderRestartOptions = {},
) {
  const persistedModelPreferences = await browser.execute(
    (modelSelectionRecentKeyPrefix) =>
      Object.fromEntries(
        Object.entries(window.localStorage).filter(
          ([key]) =>
            key.startsWith("pixcode-last-agent-") ||
            // The old helper misses the project Recent and navigation mapping, and the seeded value no longer belongs to the current scope after restarting.
            key.startsWith(modelSelectionRecentKeyPrefix) ||
            key.startsWith("pixcode-composer-workspace-scope:v1:"),
        ),
      ),
    MODEL_SELECTION_RECENT_KEY_PREFIX,
  );
  // Bug root cause: SQLite/provider fixture will be exited if written while the old Host/Agent is alive
  // Late persistence override. Only the caller's write operations are put into the process exit barrier of reload, and there is no need to guess the timing of pause.
  await reloadElectronSessionSafely(browser, {
    afterElectronProcessExit: options.afterElectronProcessExit,
  });
  await waitForWorkspaceApp(workspacePath, 60000);
  await browser.execute((preferences) => {
    for (const [key, value] of Object.entries(preferences)) {
      window.localStorage.setItem(key, value);
    }
    window.location.reload();
  }, persistedModelPreferences);
  // The general fallback case needs to restore the "pending preference" after the new renderer is started, and invalid models cannot be
  // The Agent startup model is written in advance. They only verify the preference fallback, not the first deferred session.
  await waitForWorkspaceApp(workspacePath, 60000);
}
