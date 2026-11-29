import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { PixCodePluginsOverviewResult } from "@pixcode/shared";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import {
  addMarketplaceSourceThroughAgent,
  capturePluginManualReview,
  clickPluginControl,
  getPluginControlText,
  getPluginOverview,
  hasPluginControl,
  installMarketplacePluginThroughAgent,
  installPluginThroughUi,
  openManageView,
  openPluginCard,
  openPluginSettings,
  requirePluginManualReview,
  selectPluginSettingsScope,
  setPluginPresentation,
  waitForPluginCard,
  waitForPluginControl,
  waitUntilPluginOverview,
} from "#e2e/helpers/plugin-management-lifecycle";

// PLM-EXT-STORE (docs/plugins/plugin-publishing.md §4.3–4.4): The store blocks incompatible extension plug-ins according to plug-in API version.
// Before installation, "Contains resident code" and the requested permissions are displayed on the details page. Four plug-ins for the local market:
// - ok: engines ^1.4.0 (App's EXTENSION_API_VERSION is 1.4.0), apply for full access and system notification, you can install it;
// - future: engines ^99.0.0, the store displays "PixCode needs to be updated" and cannot be installed;
// - installed: Install the compatible 1.0.0 first, and then upgrade the directory to the incompatible 2.0.0: no updates are displayed, and "Update All" skips it;
// - plain: without extension, the installation and update behavior remains unchanged.
const CASE_ID = "PLM-EXT-STORE";
const MARKET = "e2e-ext-compat-market";
const OK = `e2e-ext-compat-ok@${MARKET}`;
const FUTURE = `e2e-ext-compat-future@${MARKET}`;
const INSTALLED_NAME = "e2e-ext-compat-installed";
const INSTALLED = `${INSTALLED_NAME}@${MARKET}`;
const PLAIN_NAME = "e2e-ext-compat-plain";
const PLAIN = `${PLAIN_NAME}@${MARKET}`;
const FIXTURE_ROOT = resolve(
  process.cwd(),
  "test/e2e/fixtures/fs/plugins/plugin-store-extension-compat/store-market",
);

interface InstallButtonState {
  disabled: boolean;
  blocked: string | null;
  text: string;
}

/** The currently displayed installation button (list card or main button on the details page, only one is displayed at the same time). */
async function readInstallButton(pluginId: string): Promise<InstallButtonState | null> {
  return browser.execute((id) => {
    const button = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-testid="plugin-store-install"]'),
    ).find(
      (candidate) =>
        candidate.dataset.pluginId === id && candidate.getBoundingClientRect().height > 0,
    );
    if (!button) return null;
    return {
      disabled: button.disabled,
      blocked: button.dataset.installBlocked ?? null,
      text: button.textContent?.trim() ?? "",
    };
  }, pluginId);
}

/** "Containing resident codes" area of ​​the details page: one line for each gear, another line for full access. */
async function readExtensionNotice(pluginId: string) {
  return browser.execute((id) => {
    const section = Array.from(
      document.querySelectorAll<HTMLElement>('[data-testid="plugin-store-extension-notice"]'),
    ).find((candidate) => candidate.dataset.pluginId === id);
    if (!section) return null;
    const grants = Array.from(
      section.querySelectorAll<HTMLElement>('[data-testid="plugin-store-extension-grant"]'),
    ).map((row) => ({ grant: row.dataset.grant ?? "", text: row.textContent?.trim() ?? "" }));
    return {
      text: section.textContent ?? "",
      grants,
      fullAccess:
        section
          .querySelector<HTMLElement>('[data-testid="plugin-store-extension-full-access"]')
          ?.textContent?.trim() ?? null,
      noGrants: Boolean(section.querySelector('[data-testid="plugin-store-extension-no-grants"]')),
    };
  }, pluginId);
}

/**
 * Wait for the top bar refresh to actually end. Refresh = updateMarketplace(null), re-pull all markets in order, the store will only reload the list after the entire operation is completed;
 * When the external network of the test machine is very slow, the default public network plug-in market will wait for 30 seconds before stopping (adapters/plugins/marketplace.ts
 * CLAUDE_MARKETPLACE_REFRESH_TIMEOUT_MS). The CLI overview has changed since the local market update.
 * If you directly use the 30-second waiting window, the waiting window will almost coincide with these 30 seconds (runtime log: the refresh return is about 100ms later than the waiting timeout).
 * The refreshing button is disabled, use it as an observable end signal, and wait for the corner icon to be rendered.
 */
async function waitForStoreRefreshSettled(): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(() => {
        const button = document.querySelector<HTMLButtonElement>(
          '[data-testid="plugin-store-refresh"]',
        );
        return button !== null && !button.disabled;
      }),
    {
      timeout: 120000,
      interval: 200,
      timeoutMsg: "the store refresh button should be enabled again after the refresh finishes",
    },
  );
}

async function backToStoreList(): Promise<void> {
  await clickPluginControl("plugin-store-detail-back");
  await waitForPluginControl("plugin-store-list");
}

/** The directory and plug-in packages have been upgraded to 2.0.0; the new version of installed requires ^99.0.0. What is changed is the source directory when adding a market, and it is copied again when refreshing manually. */
async function bumpCatalog(market: string): Promise<void> {
  const catalogPath = join(market, ".claude-plugin", "marketplace.json");
  const catalog = JSON.parse(await readFile(catalogPath, "utf8")) as {
    plugins: Array<Record<string, unknown>>;
  };
  for (const entry of catalog.plugins) {
    if (entry.name !== INSTALLED_NAME && entry.name !== PLAIN_NAME) continue;
    entry.version = "2.0.0";
    if (entry.name === INSTALLED_NAME) {
      entry.extensionSummary = { engines: { pixcode: "^99.0.0" }, grants: [] };
    }
    const manifestPath = join(
      market,
      "plugins",
      String(entry.name),
      ".pixcode-plugin",
      "plugin.json",
    );
    const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as Record<string, unknown>;
    manifest.version = "2.0.0";
    if (entry.name === INSTALLED_NAME) manifest.extension = { engines: { pixcode: "^99.0.0" } };
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  await writeFile(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
}

function findAvailable(overview: PixCodePluginsOverviewResult, id: string) {
  return overview.availablePlugins.find((plugin) => plugin.id === id);
}

function findInstalled(overview: PixCodePluginsOverviewResult, id: string) {
  return overview.installedPlugins.find((plugin) => plugin.id === id);
}

const screenshots: string[] = [];

/** List and two detail pages: one in Chinese light color and one in English dark color. */
async function captureStoreViews(
  label: "zh-CN-pixcode-light" | "en-US-pixcode-dark",
): Promise<void> {
  await waitForPluginCard(FUTURE);
  screenshots.push(await capturePluginManualReview(CASE_ID, `store-list-${label}`));
  await openPluginCard(FUTURE);
  await waitForPluginControl("plugin-store-extension-incompatible", { pluginId: FUTURE });
  screenshots.push(await capturePluginManualReview(CASE_ID, `future-detail-${label}`));
  await backToStoreList();
  await openPluginCard(OK);
  await waitForPluginControl("plugin-store-extension-notice", { pluginId: OK });
  screenshots.push(await capturePluginManualReview(CASE_ID, `compatible-detail-${label}`));
  await backToStoreList();
}

describe("PLM-EXT-STORE store blocks incompatible extension plug-ins according to plug-in API version", () => {
  after(async () => {
    const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR;
    if (artifactDir) {
      await writeFile(
        join(artifactDir, "plm-ext-store-evidence.json"),
        JSON.stringify({ screenshots }, null, 2),
      ).catch(() => {});
    }
    await clearAppData();
  });

  it("If it is incompatible, it cannot be installed. Extension information will be displayed before installation. Incompatible new versions will not be prompted to update.", async function () {
    this.timeout(600000);
    requirePluginManualReview();
    const { homeDir } = getE2EAppDataPaths();
    const market = join(homeDir, "fixtures", "ext-store-compat", "store-market");
    await mkdir(market, { recursive: true });
    await cp(FIXTURE_ROOT, market, { recursive: true, force: true });
    await addMarketplaceSourceThroughAgent(market);
    await waitUntilPluginOverview(
      (overview) =>
        [OK, FUTURE, INSTALLED, PLAIN].every((id) => findAvailable(overview, id) !== undefined),
      "the local market should list all four plugins",
      60000,
    );
    await installMarketplacePluginThroughAgent(INSTALLED_NAME, MARKET);

    // Services must expand the summary after reading the CLI capability bit (§4.3); plug-ins without extensions do not have extensions, and componentTypes transparently transmit extensions.
    const initial = await getPluginOverview();
    expect(findAvailable(initial, OK)?.listing?.extensionSummary).toEqual({
      engines: { pixcode: "^1.4.0" },
      grants: ["sessions.fullAccess", "notifications"],
    });
    expect(findAvailable(initial, OK)?.componentTypes).toContain("extension");
    expect(findAvailable(initial, FUTURE)?.listing?.extensionSummary?.engines.pixcode).toBe(
      "^99.0.0",
    );
    expect(findAvailable(initial, PLAIN)?.listing?.extensionSummary).toBeUndefined();
    expect(findAvailable(initial, PLAIN)?.componentTypes ?? []).not.toContain("extension");

    // (a) List: Incompatible plug-ins cannot click the "Need to update PixCode" button; compatible plug-ins can be "installed" as usual.
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });
    await openPluginSettings();
    await clickPluginControl("plugin-store-segment-personal");
    await waitForPluginCard(FUTURE);
    expect(await readInstallButton(FUTURE)).toEqual({
      disabled: true,
      blocked: "requires-update",
      // zh-CN locale copy: install-state copy is asserted against the pinned zh-CN locale.
      text: "需要更新 PixCode",
    });
    expect(await readInstallButton(OK)).toEqual({ disabled: false, blocked: null, text: "安装" });
    expect(await readInstallButton(PLAIN)).toEqual({
      disabled: false,
      blocked: null,
      text: "安装",
    });

    // (b) The details page of incompatible plug-ins: the button cannot be clicked and there is a description under the introduction; the resident code and applied permissions are still displayed.
    await openPluginCard(FUTURE);
    expect(await readInstallButton(FUTURE)).toMatchObject({
      disabled: true,
      blocked: "requires-update",
    });
    expect(
      await getPluginControlText("plugin-store-extension-incompatible", { pluginId: FUTURE }),
    ).toContain("更新 PixCode");
    const futureNotice = await readExtensionNotice(FUTURE);
    expect(futureNotice?.text).toContain("含常驻代码");
    expect(futureNotice?.grants).toEqual([{ grant: "sessions.read", text: "读取会话" }]);
    expect(futureNotice?.fullAccess).toBeNull();
    await backToStoreList();

    // (c) Compatible plug-in details page: The gears are listed according to the gear name in the authorization dialog box, and the meaning is written in a separate line for full access.
    await openPluginCard(OK);
    expect(await hasPluginControl("plugin-store-extension-incompatible", { pluginId: OK })).toBe(
      false,
    );
    const okNotice = await readExtensionNotice(OK);
    expect(okNotice?.text).toContain("含常驻代码");
    expect(okNotice?.grants).toEqual([
      { grant: "sessions.fullAccess", text: "读写会话（含完全访问）" },
      { grant: "notifications", text: "发送系统通知" },
    ]);
    expect(okNotice?.fullAccess).toMatch(/^完全访问：/);
    expect(okNotice?.noGrants).toBe(false);
    await backToStoreList();

    // (d) Ordinary plug-in: The details page has no extended information.
    await openPluginCard(PLAIN);
    expect(await readExtensionNotice(PLAIN)).toBeNull();
    await backToStoreList();

    await captureStoreViews("zh-CN-pixcode-light");
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 1400,
      height: 900,
    });
    await captureStoreViews("en-US-pixcode-dark");
    await openPluginCard(FUTURE);
    expect(await readInstallButton(FUTURE)).toMatchObject({
      disabled: true,
      text: "Requires newer PixCode",
    });
    expect((await readExtensionNotice(FUTURE))?.text).toContain("Includes resident code");
    await backToStoreList();
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });

    // (e) Compatible plug-ins and ordinary plug-ins are installed from the store as usual; after installation, the details page is changed to the "Permissions" section, and pre-installation instructions are no longer displayed.
    await openPluginCard(OK);
    await installPluginThroughUi(OK);
    await waitUntilPluginOverview(
      (overview) => findInstalled(overview, OK) !== undefined,
      "the compatible extension plugin should install",
      60000,
    );
    await browser.waitUntil(
      async () => !(await hasPluginControl("plugin-store-extension-notice", { pluginId: OK })),
      { timeout: 15000, timeoutMsg: "the pre-install notice should leave after install" },
    );
    await backToStoreList();
    await openPluginCard(PLAIN);
    await installPluginThroughUi(PLAIN);
    await waitUntilPluginOverview(
      (overview) => findInstalled(overview, PLAIN) !== undefined,
      "the plain plugin should install",
      60000,
    );
    await backToStoreList();

    // (f) Directory upgrade: The new version of installed is ^99.0.0, and the new version of plain is ordinary. Both CLI reports update-available.
    await bumpCatalog(market);
    await clickPluginControl("plugin-store-refresh");
    await waitUntilPluginOverview(
      (overview) =>
        findInstalled(overview, INSTALLED)?.updateStatus === "update-available" &&
        findInstalled(overview, INSTALLED)?.listing?.extensionSummary?.engines.pixcode ===
          "^99.0.0" &&
        findInstalled(overview, PLAIN)?.updateStatus === "update-available",
      "both installed plugins should report a newer catalog version",
      60000,
    );
    await waitForStoreRefreshSettled();
    // Filter by compatibility before displaying the app: plain has "updatable", installed has no icon and no update button.
    await waitForPluginControl("plugin-store-update-badge", { pluginId: PLAIN }, 30000);
    expect(await hasPluginControl("plugin-store-card-update", { pluginId: PLAIN })).toBe(true);
    expect(await hasPluginControl("plugin-store-update-badge", { pluginId: INSTALLED })).toBe(
      false,
    );
    expect(await hasPluginControl("plugin-store-card-update", { pluginId: INSTALLED })).toBe(false);
    // After refreshing, the personal segment will also list other markets: roll the local market card into view and take a screenshot.
    await browser.execute((id) => {
      document
        .querySelector<HTMLElement>(`[data-testid="plugin-store-card"][data-plugin-id="${id}"]`)
        ?.scrollIntoView({ block: "center" });
    }, PLAIN);
    screenshots.push(await capturePluginManualReview(CASE_ID, "updates-zh-CN-pixcode-light"));
    await openPluginCard(INSTALLED);
    expect(await hasPluginControl("plugin-store-card-update", { pluginId: INSTALLED })).toBe(false);
    expect(await hasPluginControl("plugin-store-detail-update")).toBe(false);
    await backToStoreList();

    // (g) "All updates" only counts plain. After execution, installed is still 1.0.0 and is enabled as usual.
    await openManageView();
    await selectPluginSettingsScope("user");
    await waitForPluginControl("plugin-settings-update-all");
    expect(await getPluginControlText("plugin-settings-update-all")).toContain("（1）");
    screenshots.push(await capturePluginManualReview(CASE_ID, "update-all-zh-CN-pixcode-light"));
    await clickPluginControl("plugin-settings-update-all");
    await waitUntilPluginOverview(
      (overview) => findInstalled(overview, PLAIN)?.version === "2.0.0",
      "update-all should update the plain plugin",
      60000,
    );
    await browser.waitUntil(async () => !(await hasPluginControl("plugin-settings-update-all")), {
      timeout: 15000,
      timeoutMsg: "update-all should leave once only the incompatible update remains",
    });
    const final = await getPluginOverview();
    expect(findInstalled(final, INSTALLED)).toMatchObject({
      version: "1.0.0",
      enabled: true,
      updateStatus: "update-available",
    });
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 1400,
      height: 900,
    });
    screenshots.push(
      await capturePluginManualReview(CASE_ID, "after-update-all-en-US-pixcode-dark"),
    );
  });
});
