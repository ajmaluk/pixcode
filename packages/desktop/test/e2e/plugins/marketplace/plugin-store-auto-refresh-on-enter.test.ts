import {
  clearAppData,
  clickTestIdByDom,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import {
  PLUGIN_CDN_ZIP_MARKETPLACE_ID,
  PLUGIN_STORE_AUTO_REFRESH_STALE_LAST_UPDATED,
} from "#e2e/helpers/plugin-cdn-zip-marketplace";
import {
  capturePluginManualReview,
  getPluginOverview,
  hasPluginControl,
  openPluginSettings,
  requirePluginManualReview,
  waitForPluginControl,
} from "#e2e/helpers/plugin-management-lifecycle";

// This example verifies the real official market refresh, which requires access to the public network CDN; model replay does not replace market HTTP requests.
// It has been moved to the official directory and can be run directly according to this file. It no longer relies on the capture or HOLD_MS configuration of manual-review.
const CDN_REFRESH_TIMEOUT_MS = 180000;
const NO_REFRESH_SETTLE_MS = 5000;

function readOfficialLastUpdated(
  overview: Awaited<ReturnType<typeof getPluginOverview>>,
): string | undefined {
  return overview.marketplaces.find((item) => item.id === PLUGIN_CDN_ZIP_MARKETPLACE_ID)
    ?.lastUpdated;
}

describe("PLM-LC-019 Desktop plugin store auto refresh on enter (real official CDN)", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When the official market refresh time expires, entering the store page will automatically refresh without clicking refresh. If you re-enter, the throttling will be hit.", async function () {
    requirePluginManualReview();
    await waitForDefaultWorkspaceReady();

    // wdio seed writes the lastUpdated of the official market as ancient time and pluginCount>0, which must fall outside the throttling window.
    expect(readOfficialLastUpdated(await getPluginOverview())).toBe(
      PLUGIN_STORE_AUTO_REFRESH_STALE_LAST_UPDATED,
    );
    const enteredAt = Date.now();

    await openPluginSettings();
    let refreshedLastUpdated: string | undefined;
    let official: Awaited<ReturnType<typeof getPluginOverview>>["marketplaces"][number] | undefined;
    await browser
      .waitUntil(
        async () => {
          official = (await getPluginOverview()).marketplaces.find(
            (item) => item.id === PLUGIN_CDN_ZIP_MARKETPLACE_ID,
          );
          // Refresh failure will be persisted as refreshFailure; directly diagnose the failure and do not wait for timeout.
          if (official?.refreshFailure) {
            throw new Error(
              `Official marketplace auto refresh failed: ${JSON.stringify(official.refreshFailure)}`,
            );
          }
          refreshedLastUpdated = official?.lastUpdated;
          return (
            refreshedLastUpdated !== undefined &&
            refreshedLastUpdated !== PLUGIN_STORE_AUTO_REFRESH_STALE_LAST_UPDATED
          );
        },
        {
          timeout: CDN_REFRESH_TIMEOUT_MS,
          interval: 2000,
          timeoutMsg: "Entering the plugin store did not auto refresh the official marketplace",
        },
      )
      .catch((error: unknown) => {
        // When the timeout occurs, the official market records are brought out to facilitate the distinction between "not triggered" and "triggered but order placement is abnormal".
        throw new Error(
          `${error instanceof Error ? error.message : String(error)}; official=${JSON.stringify(official)}`,
        );
      });
    if (!refreshedLastUpdated) throw new Error("Official marketplace lastUpdated missing");
    // Allow agent/renderer clocks to be off by seconds.
    expect(Date.parse(refreshedLastUpdated)).toBeGreaterThanOrEqual(enteredAt - 60_000);
    expect(await hasPluginControl("plugin-store-error")).toBe(false);
    await capturePluginManualReview("PLM-LC-019", "auto-refreshed-on-enter");

    // Just refreshed: Leave and re-enter the store page, hit the 10-minute window, and no longer refresh.
    // Return to the chat in the top bar of the store, and then enter from the side bar to ensure that the PluginStorePage is truly remounted.
    await clickTestIdByDom("desktop-top-nav-back");
    await clickTestIdByDom("plugin-store-sidebar-open");
    await waitForPluginControl("plugin-store-root", {}, 30000);
    await browser.pause(NO_REFRESH_SETTLE_MS);
    expect(readOfficialLastUpdated(await getPluginOverview())).toBe(refreshedLastUpdated);
  });
});
