import { createServer, request as httpRequest, type Server } from "node:http";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_MODEL_PROVIDER_CONNECTION_MODE_ITEM,
  TID_MODEL_PROVIDER_CONNECTION_MODE_TRIGGER,
  TID_MODEL_PROVIDER_NAV_ITEM,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  TID_V4_MODEL_CONFIG,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clickTestIdByDom,
  getE2EAppDataPaths,
  quitElectronAppGracefully,
  waitForDefaultWorkspaceReady,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import { skipOccupationOnboardingIfPresent } from "#e2e/helpers/occupation-onboarding";
import { execInRemoteContainer, readRemoteContainerFile } from "#e2e/helpers/remote-docker-target";
import { sel } from "#e2e/helpers/selectors";

/**
 * Steps common to remote Composer package connection use cases (RPR-01 / RPR-02).
 * The local machine and the remote end share the same account package mock; the remote end asserts that it reads setting.json in the container.
 * Read the Provisioning results of trigger=account-settings in the local Main log for the number of synchronizations.
 */
const APP_DATA_PATHS = getE2EAppDataPaths();
const SETTINGS_FILE = join(APP_DATA_PATHS.appDataDir, "setting.json");
export const REMOTE_DATA_DIR = "/home/dev/.pixcode/v2";
const REMOTE_SETTINGS_FILE = `${REMOTE_DATA_DIR}/setting.json`;
export const INDIVIDUAL_PROVIDER_ID = "e2e-account-individual-coding-plan";
const ACCOUNT_PROVIDER_NAV_KEY = "preset:e2e-account-start-plan";
export const TEAM_PLAN_KEY = "team:account-provider:product-team-a:org-team-a:proj-team-a";
export const PERSONAL_PLAN_CONNECTION_KEY = `coding-plan:${INDIVIDUAL_PROVIDER_ID}`;
export const SYNC_TIMEOUT_MS = 120_000;
const COMPOSER_PROVIDER_LOADING = '[data-testid="composer-provider-loading"]';

export interface ProvisioningLogEntry {
  environmentKey: string;
  trigger: string;
  status: string;
  durationMs?: number;
  errorCode?: string;
}

/** Read the Provisioning results in this Main log; only count the rounds triggered by account-settings. */
export async function readAccountSettingsSyncs(
  caseMarker: string,
): Promise<ProvisioningLogEntry[]> {
  const directory = await browser.electron.execute(() => process.env.PIXCODE_E2E_RUNTIME_LOG_DIR);
  if (!directory) throw new Error(`${caseMarker}: Missing the Main log directory for this run`);
  const markers = [
    "[provider-provisioning] Environment sync completed ",
    "[provider-provisioning] Environment sync did not apply ",
  ];
  const contents = await Promise.all(
    (await readdir(directory))
      .filter((name) => name.endsWith(".log"))
      .map((name) => readFile(join(directory, name), "utf8")),
  );
  return contents
    .flatMap((content) =>
      content.split("\n").flatMap((line) => {
        for (const marker of markers) {
          const at = line.indexOf(marker);
          if (at >= 0) return [JSON.parse(line.slice(at + marker.length)) as ProvisioningLogEntry];
        }
        return [];
      }),
    )
    .filter((entry) => entry.trigger === "account-settings");
}

export async function waitForAccountSettingsSyncs(
  caseMarker: string,
  count: number,
  timeoutMsg: string,
) {
  await browser.waitUntil(
    async () => (await readAccountSettingsSyncs(caseMarker)).length >= count,
    { timeout: SYNC_TIMEOUT_MS, timeoutMsg: `${caseMarker}: ${timeoutMsg}` },
  );
  return await readAccountSettingsSyncs(caseMarker);
}

async function readJson(path: string): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function writeJsonPatch(path: string, patch: Record<string, unknown>) {
  await mkdir(join(APP_DATA_PATHS.storageRoot, "v2"), { recursive: true });
  await writeFile(path, JSON.stringify({ ...(await readJson(path)), ...patch }, null, 2), "utf8");
}

export async function readLocalAccountSettings() {
  const settings = await readJson(SETTINGS_FILE);
  return {
    providerFamilyDomain: settings.providerFamilyDomain,
    providerFamilyDomainUpdatedAt: settings.providerFamilyDomainUpdatedAt,
    selection: (
      settings.providerFamilyConnectionSelections as Record<string, unknown> | undefined
    )?.["account-provider"] as { kind?: string } | undefined,
  };
}

export async function readRemoteSelectionKind(container: string): Promise<string | undefined> {
  try {
    const settings = JSON.parse(
      await readRemoteContainerFile(container, REMOTE_SETTINGS_FILE),
    ) as Record<string, unknown>;
    const selections = settings.providerFamilyConnectionSelections as
      | Record<string, { kind?: string }>
      | undefined;
    return selections?.["account-provider"]?.kind;
  } catch {
    return undefined;
  }
}

export async function seedSignedInIndividualPlan(caseMarker: string) {
  const mockBaseUrl = process.env.PIXCODE_E2E_CODING_PLAN_MOCK_URL?.trim();
  if (!mockBaseUrl) throw new Error(`${caseMarker}: Missing the account plan mock URL`);
  // Changes to the settings while the old Electron is still alive will be overwritten by the writeback during the exit phase; exit first, then write the fixture, and then rebuild the application.
  await quitElectronAppGracefully();
  const scenario = await fetch(`${mockBaseUrl}/__e2e/coding-plan/scenario`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ scenario: "both", faultMode: "none", providerResponsive: false }),
  });
  if (!scenario.ok)
    throw new Error(`${caseMarker}: Failed to switch the plan mock scenario ${scenario.status}`);
  await writeJsonPatch(APP_DATA_PATHS.credentialsFile, {
    "oauth:active_provider": "account-provider",
    "oauth:account-provider:access_token": "e2e-account-provider-oauth-token",
    "oauth:account-provider:user_info": JSON.stringify({
      displayName: "account provider E2E",
      id: "account-provider-e2e-user",
      username: "account-provider-e2e-user",
    }),
    pixcodejwttoken: "",
  });
  await writeJsonPatch(SETTINGS_FILE, {
    providerFamilyConnectionSelections: { "account-provider": { kind: "individual-coding-plan" } },
    providerFamilyDomain: "account-provider",
    providerFamilyDomainMigrated: true,
    lastWorkspaceSession: [
      { kind: "local", workspacePath: DEFAULT_WORKSPACE, workspacePurpose: "project" },
    ],
    lastActiveTabIndex: 0,
  });
  await browser.reloadSession();
  await skipOccupationOnboardingIfPresent();
  await waitForDefaultWorkspaceReady(60_000);
}

async function openComposerProviderList() {
  const trigger = $(sel(TID_CHAT_MODEL_SELECT_TRIGGER));
  await trigger.waitForClickable({ timeout: 60_000 });
  if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
  const provider = $('[data-testid="composer-provider-trigger"]');
  await provider.waitForClickable({ timeout: 60_000 });
  await provider.click();
}

/** Open the supplier list and click on the target row; return the click time. */
export async function clickComposerProviderRow(
  caseMarker: string,
  providerId: string,
  label: string,
): Promise<number> {
  await openComposerProviderList();
  const row = $(
    `[data-composer-provider-list] [data-model-provider-key="registry-provider:${providerId}"]`,
  );
  await row.waitForClickable({
    timeout: 60_000,
    timeoutMsg: `${caseMarker}: Provider list has no ${label}`,
  });
  const startedAt = Date.now();
  await row.click();
  return startedAt;
}

export async function isComposerProviderLoading(): Promise<boolean> {
  return await $(COMPOSER_PROVIDER_LOADING).isExisting();
}

export async function readComposerProviderId(): Promise<string | null> {
  return await $(sel(TID_V4_MODEL_CONFIG)).getAttribute("data-provider");
}

/** Click on the supplier row, wait until the display switches to the target Provider and the connection loading ends; return the time taken from clicking to completion. */
export async function switchComposerProvider(
  caseMarker: string,
  providerId: string,
  label: string,
): Promise<number> {
  const startedAt = await clickComposerProviderRow(caseMarker, providerId, label);
  await browser.waitUntil(async () => (await readComposerProviderId()) === providerId, {
    timeout: SYNC_TIMEOUT_MS,
    timeoutMsg: `${caseMarker}: Did not switch to ${label}`,
  });
  await browser.waitUntil(async () => !(await isComposerProviderLoading()), {
    timeout: SYNC_TIMEOUT_MS,
    timeoutMsg: `${caseMarker}: Loading did not finish after switching to ${label}`,
  });
  const durationMs = Date.now() - startedAt;
  expect(await $('[role="alert"]').isExisting()).toBe(false);
  await closeComposerMenus();
  return durationMs;
}

/**
 * Close the Composer model menu. Reason: After selecting a model, the menu remains open according to the design. Pressing Escape twice will only occasionally close the submenu.
 * The remaining overlay will cover subsequently opened settings page controls. Close sequentially based on the trigger's aria-expanded.
 */
export async function closeComposerMenus() {
  const trigger = $(sel(TID_CHAT_MODEL_SELECT_TRIGGER));
  await browser.waitUntil(
    async () => {
      if ((await trigger.getAttribute("aria-expanded")) !== "true") return true;
      await browser.keys("Escape");
      return false;
    },
    { timeout: 15_000, interval: 300, timeoutMsg: "Composer model menu did not close" },
  );
}

/** Switch the account provider connection method from the settings page; the settings page only writes the root settings, and the remote end is pushed by account-settings Provisioning. */
export async function selectConnectionModeInSettings(caseMarker: string, optionKey: string) {
  if (
    !(await $(sel(TID_SETTINGS_PAGE))
      .isDisplayed()
      .catch(() => false))
  ) {
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 30_000 });
    await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 30_000 });
  }
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"), { timeout: 30_000 });
  await clickTestIdByDom(testId(TID_MODEL_PROVIDER_NAV_ITEM, ACCOUNT_PROVIDER_NAV_KEY), {
    timeout: 30_000,
    timeoutMsg: `${caseMarker}: Settings page has no account provider`,
  });
  const trigger = $(sel(TID_MODEL_PROVIDER_CONNECTION_MODE_TRIGGER));
  await trigger.waitForClickable({ timeout: 30_000 });
  await trigger.click();
  const option = $(sel(testId(TID_MODEL_PROVIDER_CONNECTION_MODE_ITEM, optionKey)));
  await option.waitForDisplayed({
    timeout: 30_000,
    timeoutMsg: `${caseMarker}: Connection method ${optionKey} is missing`,
  });
  await option.click();
}

export async function closeSettingsPage(caseMarker: string) {
  if (
    await $(sel(TID_SETTINGS_PAGE))
      .isDisplayed()
      .catch(() => false)
  ) {
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
    await browser.waitUntil(
      async () =>
        !(await $(sel(TID_SETTINGS_PAGE))
          .isDisplayed()
          .catch(() => false)),
      { timeout: 15_000, timeoutMsg: `${caseMarker}: Settings page did not close` },
    );
  }
}

/** Used for troubleshooting: whether the account mock can be connected to the container, and the lines related to the account package in the remote log. Credentials and body are not collected. */
export async function collectRemoteDiagnostics(container: string) {
  const mockPort = new URL(process.env.PIXCODE_E2E_CODING_PLAN_MOCK_URL ?? "http://127.0.0.1:0")
    .port;
  const run = async (script: string) => {
    try {
      const result = await execInRemoteContainer(container, ["bash", "-c", script]);
      return (result.stdout + result.stderr).slice(-6000);
    } catch (error) {
      return `failed: ${error instanceof Error ? error.message : String(error)}`;
    }
  };
  return {
    mockProbe: await run(
      `exec 3<>/dev/tcp/127.0.0.1/${mockPort} && printf 'GET /__e2e/coding-plan/requests HTTP/1.0\\r\\n\\r\\n' >&3 && head -c 300 <&3`,
    ),
    logFiles: await run(
      "find /home/dev/.pixcode -maxdepth 5 -type f \\( -name '*.log' -o -name '*.jsonl' \\) | head -40",
    ),
    accountLines: await run(
      "find /home/dev/.pixcode -maxdepth 5 -type f \\( -name '*.log' -o -name '*.jsonl' \\) -print0 | xargs -0 grep -h -E 'coding-plan-availability|billing/balance|account-provider|provider-provisioning|entitle' 2>/dev/null | tail -40 | cut -c1-400",
    ),
  };
}

export interface DelayedHttpProxy {
  readonly baseURL: string;
  /** Each request that arrives after that waits for delayMs before forwarding; 0 means pass-through. */
  setDelay(delayMs: number): void;
  /** The number of forwarded requests (including pass-through), used to confirm that remote requests indeed go through the proxy. */
  readonly forwardedCount: () => number;
  close(): Promise<void>;
}

/**
 * Host-side HTTP delay proxy: only placed behind the remote reverse tunnel, used to only slow down the remote request sent to the account mock.
 * The local root Host is still directly connected to the mock. Delayed per request (not per TCP connection), keep-alive multiplexed connections will also be delayed.
 */
export async function startDelayedHttpProxy(targetBaseURL: string): Promise<DelayedHttpProxy> {
  const target = new URL(targetBaseURL);
  let delayMs = 0;
  let forwarded = 0;
  const server: Server = createServer((incoming, outgoing) => {
    const wait = delayMs;
    const forward = () => {
      forwarded += 1;
      const upstream = httpRequest(
        {
          host: target.hostname,
          port: target.port,
          method: incoming.method,
          path: incoming.url,
          headers: { ...incoming.headers, host: target.host },
        },
        (response) => {
          outgoing.writeHead(response.statusCode ?? 502, response.headers);
          response.pipe(outgoing);
        },
      );
      upstream.on("error", () => {
        if (!outgoing.headersSent) outgoing.writeHead(502);
        outgoing.end();
      });
      incoming.pipe(upstream);
    };
    if (wait > 0) setTimeout(forward, wait);
    else forward();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Delay proxy did not listen on a port");
  return {
    baseURL: `http://127.0.0.1:${address.port}`,
    setDelay: (value) => {
      delayMs = value;
    },
    forwardedCount: () => forwarded,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
