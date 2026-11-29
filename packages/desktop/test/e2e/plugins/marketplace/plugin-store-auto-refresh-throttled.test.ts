import {
  clearAppData,
  clickTestIdByDom,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import {
  PLUGIN_CDN_ZIP_ID,
  PLUGIN_CDN_ZIP_MARKETPLACE_ID,
  PLUGIN_CDN_ZIP_OFFLINE_LAST_UPDATED,
} from "#e2e/helpers/plugin-cdn-zip-marketplace";
import {
  capturePluginManualReview,
  getPluginOverview,
  hasPluginControl,
  openPluginSettings,
  requirePluginManualReview,
  waitForPluginCard,
  waitForPluginControl,
} from "#e2e/helpers/plugin-management-lifecycle";

const THROTTLED_TIMEOUT_MS = 120000;
// If the automatic refresh is triggered by mistake, the operationId will be immediately set to marketplace:update:*; wait for a delay that is much greater than the UI scheduling delay.
// Take the overview window and confirm that the lastUpdated and seed values ​​are consistent, which proves that no refresh is initiated.
const NO_REFRESH_SETTLE_MS = 5000;

function readOfficialLastUpdated(
  overview: Awaited<ReturnType<typeof getPluginOverview>>,
): string | undefined {
  return overview.marketplaces.find((item) => item.id === PLUGIN_CDN_ZIP_MARKETPLACE_ID)
    ?.lastUpdated;
}

describe("PLM-LC-018 Desktop plugin store auto refresh throttled", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The official market was refreshed 1 minute ago. The page will no longer be refreshed when entering or re-entering the store.", async function () {
    this.timeout(THROTTLED_TIMEOUT_MS);
    requirePluginManualReview();
    await waitForDefaultWorkspaceReady();

    // wdio seed writes official market lastUpdated 1 minute before launch (hitting the 10 minute throttling window).
    const seeded = await getPluginOverview();
    const seededLastUpdated = readOfficialLastUpdated(seeded);
    if (!seededLastUpdated) throw new Error("Seeded official marketplace has no lastUpdated");
    expect(Date.now() - Date.parse(seededLastUpdated)).toBeLessThan(10 * 60_000);

    await openPluginSettings();
    await waitForPluginCard(PLUGIN_CDN_ZIP_ID, 60000);
    await browser.pause(NO_REFRESH_SETTLE_MS);
    expect(readOfficialLastUpdated(await getPluginOverview())).toBe(seededLastUpdated);
    expect(await hasPluginControl("plugin-store-error")).toBe(false);

    // If you leave the store page and then re-enter (remount), you will still be in the window and will not refresh.
    // Return to the chat in the top bar of the store, and then enter from the side bar to ensure that the PluginStorePage is truly remounted.
    await clickTestIdByDom("desktop-top-nav-back");
    await clickTestIdByDom("plugin-store-sidebar-open");
    await waitForPluginControl("plugin-store-root", {}, 30000);
    await waitForPluginCard(PLUGIN_CDN_ZIP_ID, 60000);
    await browser.pause(NO_REFRESH_SETTLE_MS);
    const after = await getPluginOverview();
    expect(readOfficialLastUpdated(after)).toBe(seededLastUpdated);
    expect(
      after.marketplaces.find((item) => item.id === PLUGIN_CDN_ZIP_MARKETPLACE_ID)?.refreshFailure,
    ).toBeUndefined();
    // claude-plugins-official is not a strong dependency: no pull is allowed on it when entering the store page (no trace of failure, the timestamp remains unchanged).
    const claude = after.marketplaces.find((item) => item.id === "claude-plugins-official");
    expect(claude?.refreshFailure).toBeUndefined();
    expect(claude?.lastUpdated).toBe(PLUGIN_CDN_ZIP_OFFLINE_LAST_UPDATED);
    expect(await hasPluginControl("plugin-store-error")).toBe(false);
    await capturePluginManualReview("PLM-LC-018", "throttled-reenter");
  });
});
