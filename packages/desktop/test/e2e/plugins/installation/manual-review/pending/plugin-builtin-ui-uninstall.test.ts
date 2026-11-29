import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  capturePluginManualReview,
  clickPluginControl,
  openPluginSettings,
  requirePluginManualReview,
  waitForPluginCard,
  waitForPluginControl,
  waitUntilPluginOverview,
} from "#e2e/helpers/plugin-management-lifecycle";

const DOCUMENTS_ID = "documents@pixcode-plugins-official";

describe("PLM-BUILTIN-UI-UNINSTALL Grouping after uninstalling the built-in UI plug-in", () => {
  after(async () => {
    await clearAppData();
  });

  it("After uninstalling the built-in Word plug-in, it is still classified in the UI plug-in group", async function () {
    this.timeout(240000);
    requirePluginManualReview();
    await openPluginSettings();
    await waitForPluginControl("plugin-store-ui-section", {}, 60000);
    await waitForPluginCard(DOCUMENTS_ID, 60000);
    await assertInUiSection("installed");
    await clickPluginControl("plugin-store-item-menu", { pluginId: DOCUMENTS_ID });
    await clickPluginControl("plugin-store-menu-uninstall", { pluginId: DOCUMENTS_ID });
    await waitForPluginControl("plugin-store-uninstall-dialog");
    await clickPluginControl("plugin-store-uninstall-confirm");
    await waitUntilPluginOverview(
      (overview) => overview.restorableBuiltins.some((plugin) => plugin.id === DOCUMENTS_ID),
      `Built-in plugin did not become restorable: ${DOCUMENTS_ID}`,
      120000,
    );
    // In the old implementation, the recoverable items lost the "ui" of componentTypes, and the cards would fall into the "Productivity" category group.
    await assertInUiSection("restorable");
    await capturePluginManualReview("PLM-BUILTIN-UI-UNINSTALL", "restorable-in-ui-section");
  });
});

async function assertInUiSection(stage: string): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute((id) => {
        const card = document.querySelector(
          `[data-testid="plugin-store-card"][data-plugin-id=${JSON.stringify(id)}]`,
        );
        return Boolean(card?.closest('[data-testid="plugin-store-ui-section"]'));
      }, DOCUMENTS_ID),
    {
      timeout: 30000,
      timeoutMsg: `${stage}: ${DOCUMENTS_ID} is not in the UI plugin section`,
    },
  );
}
