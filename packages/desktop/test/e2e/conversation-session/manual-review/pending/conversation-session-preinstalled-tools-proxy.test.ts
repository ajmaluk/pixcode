import { preinstalledFixtureRecordPath } from "#e2e/helpers/preinstalled-tools-fixture";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { resolveE2EStorageRoot } from "#e2e/helpers/e2e-runtime-paths";
import { readSettings } from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

interface FixtureStatus {
  requests: Array<{ id: number; resource: string; mode: string; range: string | null }>;
  proxyUrl: string;
  caCertPath: string;
}
const fixtureUrl = () => process.env.PIXCODE_E2E_PREINSTALL_FIXTURE_URL!;
const status = async () => (await (await fetch(`${fixtureUrl()}/status`)).json()) as FixtureStatus;
const statusSelector = '[data-tool-id="libreoffice"] [data-testid="preinstalled-tools-status"]';
async function openDialog() {
  await $('[data-testid="workspace-help-menu-trigger"]').click();
  await $('[data-testid="workspace-help-menu-preinstalled-tools"]').click();
  await $('[data-testid="preinstalled-tools-dialog"]').waitForDisplayed();
}
async function terminalStatus() {
  await browser.waitUntil(
    async () =>
      ["ready", "failed"].includes((await $(statusSelector).getAttribute("data-status")) ?? ""),
    { timeout: 30000 },
  );
  return $(statusSelector).getAttribute("data-status");
}
async function screenshot(name: string) {
  await browser.saveScreenshot(`${process.env.PIXCODE_E2E_ARTIFACT_DIR}/lop-proxy-${name}.png`);
}
async function preinstallPid() {
  return browser.electron.execute(
    (electron) =>
      electron.app.getAppMetrics().find((metric) => metric.name === "pixcode-preinstalled-tools")
        ?.pid ?? null,
  );
}
async function saveNetworkSettings(values: { proxy?: string; noProxy?: string; ca?: string }) {
  await browser.keys("Escape");
  await $('[data-testid="task-settings-button"]').click();
  await $('[data-testid="settings-page"]').waitForDisplayed();
  await $('[data-testid="settings-section-nav-general"]').click();
  for (const [key, value, selector] of [
    ["httpProxy", values.proxy, 'input[placeholder*="7890"]'],
    ["httpProxyNoProxy", values.noProxy, 'input[placeholder*="localhost,127"]'],
    ["httpProxyCaCertPath", values.ca, 'input[placeholder*="root-ca.pem"]'],
  ] as const) {
    if (value === undefined) continue;
    const input = $(selector);
    await input.scrollIntoView();
    await input.setValue(value);
    await browser.keys("Enter");
    await browser.waitUntil(async () => (await readSettings())[key] === value, { timeout: 10000 });
  }
  await $('[data-testid="settings-back-button"]').click();
  await openDialog();
}

// Both download base addresses are under domain names that can only be accessed through proxies; they are launched separately from faults because the base address is fixed when the app is launched.
describe("Pre-installed tool agent and private CA (pending review)", () => {
  it("LOP-13: Downloading and reading the current proxy settings failed before private CA configuration, but the same process retried successfully after configuration.", async function () {
    this.timeout(300000);
    await prepareV4ConversationE2E();
    await openDialog();
    // When the proxy is not configured, the domain name is unreachable, automatic preparation fails, and no requests bypass the proxy to reach the local service.
    expect(await terminalStatus()).toBe("failed");
    // The Chinese copy below matches the zh-CN locale resource.
    expect(await $('[data-testid="preinstalled-tools-dialog"]').getText()).toContain(
      "无法连接下载服务器",
    );
    expect((await status()).requests).toEqual([]);
    await screenshot("without-proxy");
    const proxy = await status();
    const pid = await preinstallPid();
    expect(pid).not.toBeNull();
    await saveNetworkSettings({ proxy: proxy.proxyUrl, noProxy: "localhost,127.0.0.1,::1" });
    await $('[data-testid="preinstalled-tools-retry"]').click();
    expect(await terminalStatus()).toBe("failed");
    // The Chinese copy below matches the zh-CN locale resource.
    expect(await $('[data-testid="preinstalled-tools-dialog"]').getText()).toContain(
      "无法连接下载服务器",
    );
    expect((await status()).requests).toEqual([]);
    await screenshot("without-ca");
    await saveNetworkSettings({ ca: proxy.caCertPath });
    await $('[data-testid="preinstalled-tools-retry"]').click();
    expect(await terminalStatus()).toBe("ready");
    expect(await preinstallPid()).toBe(pid);
    expect((await status()).requests.map((item) => item.mode)).toEqual(["http-error", "complete"]);
    const roots = join(resolveE2EStorageRoot(), "preinstalled-tools");
    const root = join(roots, (await readdir(roots))[0]!);
    expect((await stat(await preinstalledFixtureRecordPath(root))).isFile()).toBe(true);
    await screenshot("with-ca-ready");
  });
});
