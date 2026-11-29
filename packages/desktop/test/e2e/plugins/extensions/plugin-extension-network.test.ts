// PLM-EXT-H3: Network following settings page for the extension process (docs/plugins/extension-host.md §12.1, §18.1 H3, §18.4 GitLab step 2).
// Isolation HOME: Pure JS fixture extension e2e-ext-network (test/e2e/fixtures/fs/plugins/plugin-extension-network/)
// plugins.dirs Load, use global when activating fetch ask https://gitlab.e2e.example.invalid/api/v4/version.
// The use case starts an E2E packet capture proxy (MITM, its own CA, returns a fixed response to this address), fills in the proxy, No Proxy and custom certificate on the real settings page.
// Each change will take effect via "Reload Extension" in the command center:
//   a There is no proxy in the settings page: the whitelist variable in the Main environment is used (it is the upstream packet capture proxy of WDIO in capture mode); the proxy in this use case cannot receive the request.
//   b Proxy only: The request goes through a proxy, but the proxy's certificate is not trusted and fails with a TLS error; the request is not in the proxy record.
//   c Proxy + custom certificate: The request is successful and a fixed response is obtained; it is included in the proxy record.
// No model is required. Runtime evidence: Main log (network line of [extension-host] and E2E_NETWORK_* of fixture), packet capture records, and setting files.
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  readSettings,
  seedSettings,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import { createExtensionLog, writePluginDirsConfig } from "#e2e/helpers/extension-host-views";
import {
  DEFAULT_E2E_NETWORK_CAPTURE_NO_PROXY,
  startE2ENetworkCaptureProxy,
  type E2ENetworkCaptureArtifact,
  type E2ENetworkCaptureProxy,
} from "#e2e/helpers/network-capture-proxy";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import {
  capturePluginManualReview,
  requirePluginManualReview,
  setPluginPresentation,
} from "#e2e/helpers/plugin-management-lifecycle";

const CASE_ID = "PLM-EXT-H3";
// WDIO uses packages/desktop as cwd; parse according to cwd, and the path remains unchanged after upgrading and moving spec.
const FIXTURE_ROOT = resolve(
  process.cwd(),
  "test/e2e/fixtures/fs/plugins/plugin-extension-network",
);
const PLUGIN = "e2e-ext-network";
const PLUGIN_ID = `${PLUGIN}@inline`;
const TARGET_HOST = "gitlab.e2e.example.invalid";
const TARGET_PATH = "/api/v4/version";
const MOCK_BODY = JSON.stringify({ version: "E2E_GITLAB_VERSION" });
// The same direct connection list as other packet capture use cases: the local machine and the sites that E2E relies on are not proxied.
const NO_PROXY = DEFAULT_E2E_NETWORK_CAPTURE_NO_PROXY;
/** Set a stable paragraph in the placeholder text of the input box on the setting page (the same in Chinese and English). */
const PROXY_PLACEHOLDER = "127.0.0.1:7890";
const CA_PLACEHOLDER = "root-ca.pem";
const NO_PROXY_PLACEHOLDER = "*.corp.com";

const evidence: Record<string, unknown> = {};
const log = createExtensionLog();
let proxy: E2ENetworkCaptureProxy | null = null;

async function seedFixture(): Promise<void> {
  const target = join(getE2EAppDataPaths().homeDir, "fixtures", "extension-network");
  await mkdir(target, { recursive: true });
  await cp(join(FIXTURE_ROOT, PLUGIN), join(target, PLUGIN), { recursive: true, force: true });
  await writePluginDirsConfig([join(target, PLUGIN)], [PLUGIN_ID]);
}

async function openGeneralSettings(): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15000,
    timeoutMsg: "the settings button should be visible",
  });
  await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 15000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "general"), {
    timeout: 15000,
    timeoutMsg: "settings should expose the general section",
  });
}

async function closeSettings(): Promise<void> {
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15000,
    timeoutMsg: "the settings back button should be visible",
  });
}

/** A row of the network card on the settings page: Find the input box according to the placeholder text, fill in the value, and then click "Save" on the same row (it will be available after input). */
async function saveNetworkSetting(placeholder: string, value: string): Promise<void> {
  const typed = await browser.execute(
    (hint, next) => {
      const input = Array.from(document.querySelectorAll<HTMLInputElement>("input")).find(
        (element) => (element.placeholder ?? "").includes(hint),
      );
      if (!input) return false;
      input.scrollIntoView({ block: "center" });
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, next);
      input.dispatchEvent(new InputEvent("input", { bubbles: true, data: next }));
      return true;
    },
    placeholder,
    value,
  );
  if (!typed) throw new Error(`the settings page should show the input "${placeholder}"`);
  await browser.waitUntil(
    async () =>
      browser.execute((hint) => {
        const input = Array.from(document.querySelectorAll<HTMLInputElement>("input")).find(
          (element) => (element.placeholder ?? "").includes(hint),
        );
        const button = input?.closest(".border-t")?.querySelector<HTMLButtonElement>("button");
        if (!button || button.disabled) return false;
        button.click();
        return true;
      }, placeholder),
    { timeout: 10000, timeoutMsg: `the save button for "${placeholder}" should be enabled` },
  );
}

async function runReloadFromCommandCenter(): Promise<void> {
  await $('[data-testid="sidebar-search-open"]').click();
  const input = $('[role="dialog"] [cmdk-input]');
  await input.waitForDisplayed({ timeout: 10000 });
  // zh-CN locale copy: this query matches the localized command title.
  await input.setValue(">重新加载扩展");
  await browser.waitUntil(
    async () =>
      browser.execute(() => {
        const item = Array.from(
          document.querySelectorAll<HTMLElement>('[role="dialog"] [cmdk-item]'),
        ).find((element) => /重新加载扩展|Reload extensions/.test(element.textContent ?? ""));
        if (!item) return false;
        item.click();
        return true;
      }),
    { timeout: 10000, timeoutMsg: "command center should list Reload extensions" },
  );
}

async function waitForLogAfter(
  from: number,
  predicate: (line: string) => boolean,
  message: string,
  timeout = 60000,
): Promise<string> {
  let found = "";
  await browser.waitUntil(
    async () => {
      found = (await log.lines()).slice(from).find(predicate) ?? "";
      return Boolean(found);
    },
    { timeout, interval: 500, timeoutMsg: message },
  );
  return found;
}

/** The entry of the target address is requested in the packet capture proxy record. */
async function targetRecords(): Promise<E2ENetworkCaptureArtifact["records"]> {
  if (!proxy) return [];
  const artifact = JSON.parse(
    await readFile(proxy.artifactPath, "utf8").catch(() => '{"records":[]}'),
  ) as E2ENetworkCaptureArtifact;
  return artifact.records.filter(
    (record) => record.host === TARGET_HOST && record.path === TARGET_PATH,
  );
}

/** Wait for a new generation of the extension process to report network sources and fetch results. */
async function waitForGeneration(from: number, label: string) {
  const network = await waitForLogAfter(
    from,
    (line) =>
      line.includes("[extension-host]") && / network proxy=\w+ noProxy=\w+ ca=\w+/.test(line),
    `${label}: the supervisor should log the network sources`,
  );
  const env = await waitForLogAfter(
    from,
    (line) => line.includes("E2E_NETWORK_ENV"),
    `${label}: the extension should log its network environment`,
  );
  const fetched = await waitForLogAfter(
    from,
    (line) => line.includes("E2E_NETWORK_FETCH"),
    `${label}: the extension should finish its fetch`,
  );
  const proxyLog = await waitForLogAfter(
    from,
    (line) => line.includes("environment proxy:"),
    `${label}: the extension host should log the environment proxy`,
  );
  return { network, env, fetched, proxyLog };
}

describe("PLM-EXT-H3 extended process network follow settings page", () => {
  after(async () => {
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? process.cwd(), "plm-ext-h3-evidence.json"),
      JSON.stringify(evidence, null, 2),
    ).catch(() => undefined);
    await proxy?.stop();
    proxy = null;
    await clearAppData();
  });

  it("Proxy and custom certificates enter the extension process from the settings page and take effect after reloading the extension.", async function () {
    this.timeout(600000);
    requirePluginManualReview();
    const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR ?? process.cwd();
    proxy = await startE2ENetworkCaptureProxy({
      artifactPath: join(artifactDir, "plm-ext-h3-network-capture.json"),
      caDir: join(artifactDir, "plm-ext-h3-ca"),
      responseMocks: [
        {
          host: TARGET_HOST,
          method: "GET",
          path: TARGET_PATH,
          body: MOCK_BODY,
          headers: { "content-type": "application/json" },
        },
      ],
    });
    evidence.proxyUrl = proxy.proxyUrl;
    evidence.caCertPath = proxy.caCertPath;
    await seedFixture();
    // Reason for repair (evidence of first run: gen=1 is proxy=settings ca=settings): manual-review defaults to capture mode,
    // WDIO writes its upstream packet capture agent and CA into setting.json for the agent to use when the worker starts. This use case starts from "Settings page has no proxy".
    // Therefore, clear these three items after the old process exits and before the new process starts; this use case does not send model requests.
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: async () => {
        evidence.harnessNetworkSettings = await readSettings().then((settings) => ({
          httpProxy: Boolean(settings.httpProxy),
          httpProxyNoProxy: Boolean(settings.httpProxyNoProxy),
          httpProxyCaCertPath: Boolean(settings.httpProxyCaCertPath),
        }));
        await seedSettings({
          httpProxy: undefined,
          httpProxyNoProxy: undefined,
          httpProxyCaCertPath: undefined,
        });
        await log.mark();
      },
    });
    await prepareV4ConversationE2E();
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });

    // Main's environment may already have an agent and CA: in capture mode, WDIO writes the variables of the upstream packet capture agent into its own environment, and Electron inherits it.
    // The proxy, No Proxy and CA of the extended process only come from the settings page (same as CLI, user decision): these variables in the Main environment are never passed.
    // Note here whether the Main environment has them or not, proving that the direct connection in (a) is not because the environment is originally empty.
    const envProxy = ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"].some(
      (key) => process.env[key],
    );
    const envNoProxy = ["NO_PROXY", "no_proxy"].some((key) => process.env[key]);
    const envCa = Boolean(process.env.NODE_EXTRA_CA_CERTS);
    evidence.mainEnvNetwork = { envProxy, envNoProxy, envCa };

    // (a) There is no proxy in the settings page: direct connection (.invalid cannot be resolved), and there are no proxy and CA variables in the extension process. The proxy for this use case cannot receive the request.
    const direct = await waitForGeneration(0, "without a settings proxy");
    evidence.direct = direct;
    expect(direct.network).toContain("network proxy=none noProxy=none ca=none");
    expect(direct.env).not.toMatch(
      /(HTTPS?_PROXY|https?_proxy|NO_PROXY|no_proxy|NODE_EXTRA_CA_CERTS)=set/,
    );
    expect(direct.proxyLog).toContain("environment proxy: not configured");
    expect(direct.fetched).not.toContain("E2E_GITLAB_VERSION");
    expect(await targetRecords()).toEqual([]);

    // (b) Set Page Proxy with No Proxy, Reload Extension: The request goes through the proxy for this use case, but its certificate is not trusted and fails with a TLS error.
    await openGeneralSettings();
    await saveNetworkSetting(PROXY_PLACEHOLDER, proxy.proxyUrl);
    await saveNetworkSetting(NO_PROXY_PLACEHOLDER, NO_PROXY);
    await browser.waitUntil(
      async () => {
        const settings = await readSettings();
        return settings.httpProxy === proxy?.proxyUrl && settings.httpProxyNoProxy === NO_PROXY;
      },
      { timeout: 15000, timeoutMsg: "the proxy and No Proxy should be saved in setting.json" },
    );
    await closeSettings();
    const linesBeforeProxy = (await log.lines()).length;
    await runReloadFromCommandCenter();
    const proxied = await waitForGeneration(linesBeforeProxy, "with a proxy and no CA");
    evidence.proxiedWithoutCa = proxied;
    expect(proxied.network).toContain("network proxy=settings noProxy=settings ca=none");
    expect(proxied.env).toContain(
      "HTTPS_PROXY=set https_proxy=set HTTP_PROXY=set http_proxy=set NO_PROXY=set no_proxy=set",
    );
    expect(proxied.proxyLog).toContain("environment proxy: enabled noProxy=set");
    expect(proxied.fetched).toMatch(/E2E_NETWORK_FETCH error code=\S*(CERT|SIGNATURE|SELF_SIGNED)/);
    expect(await targetRecords()).toEqual([]);

    // (c) Fill in the custom certificate (proxy's CA) and reload the extension: the request is successful and it is in the proxy record.
    await openGeneralSettings();
    await saveNetworkSetting(CA_PLACEHOLDER, proxy.caCertPath);
    await browser.waitUntil(
      async () => (await readSettings()).httpProxyCaCertPath === proxy?.caCertPath,
      { timeout: 15000, timeoutMsg: "the custom certificate should be saved in setting.json" },
    );
    await capturePluginManualReview(CASE_ID, "network-settings-zh-CN-pixcode-light");
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 1400,
      height: 900,
    });
    await browser.execute((hint) => {
      Array.from(document.querySelectorAll<HTMLInputElement>("input"))
        .find((element) => (element.placeholder ?? "").includes(hint))
        ?.scrollIntoView({ block: "center" });
    }, CA_PLACEHOLDER);
    await capturePluginManualReview(CASE_ID, "network-settings-en-US-pixcode-dark");
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });
    await closeSettings();
    const linesBeforeCa = (await log.lines()).length;
    await runReloadFromCommandCenter();
    const trusted = await waitForGeneration(linesBeforeCa, "with a proxy and the CA");
    evidence.proxiedWithCa = trusted;
    expect(trusted.network).toContain("network proxy=settings noProxy=settings ca=settings");
    expect(trusted.env).toContain("NODE_EXTRA_CA_CERTS=set");
    expect(trusted.fetched).toContain("E2E_NETWORK_FETCH ok status=200");
    expect(trusted.fetched).toContain("E2E_GITLAB_VERSION");
    let records: Awaited<ReturnType<typeof targetRecords>> = [];
    await browser.waitUntil(
      async () => {
        records = await targetRecords();
        return records.some((record) => record.status === "complete");
      },
      { timeout: 15000, timeoutMsg: "the proxy should record the extension's request" },
    );
    evidence.proxyRecords = records.map(({ host, path, method, protocol, status, statusCode }) => ({
      host,
      path,
      method,
      protocol,
      status,
      statusCode,
    }));
    expect(records[0]).toMatchObject({ protocol: "https", method: "GET", statusCode: 200 });

    // The log does not contain the proxy address and certificate path (the proxy address may contain the account password).
    const networkLines = (await log.lines()).filter(
      (line) => line.includes(" network proxy=") || line.includes("environment proxy:"),
    );
    evidence.networkLines = networkLines;
    expect(JSON.stringify(networkLines)).not.toContain(proxy.proxyUrl);
    expect(JSON.stringify(networkLines)).not.toContain(proxy.caCertPath);
  });
});
