import { setRendererViewport, clearRendererViewport } from "#e2e/helpers/renderer-viewport";
import { clearAppData, setInputValueByTestIdDom } from "#e2e/helpers/desktop-app";
import { resolveE2EToolPath } from "#e2e/helpers/e2e-runtime-paths";
import {
  getV4ComposerText,
  isV4ComposerFocused,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import {
  PLUGIN_LIFECYCLE_ID,
  PLUGIN_LIFECYCLE_MARKETPLACE_ID,
  addLifecycleMarketplaceThroughUi,
  assertPluginStoreFitsViewport,
  capturePluginManualReview,
  clickPluginControl,
  createPluginLifecycleFixture,
  getPluginControlText,
  getPluginOverview,
  hasPluginControl,
  installPluginThroughUi,
  openPluginManagementSettings,
  openPluginSettings,
  requirePluginManualReview,
  setPluginPresentation,
  waitForPluginControl,
  waitUntilPluginOverview,
} from "#e2e/helpers/plugin-management-lifecycle";

describe("PLM-LC-018/019/020 Localization and plug-in creation entrance", () => {
  after(async () => {
    await clearRendererViewport();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });
  it("The two added menus create real skill drafts and retain source addition and Chinese management search.", async function () {
    this.timeout(300000);
    requirePluginManualReview();
    const fixture = await createPluginLifecycleFixture();
    await openPluginSettings();
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1440,
      height: 800,
    });
    await setRendererViewport(1440, 1000);
    await addLifecycleMarketplaceThroughUi(fixture);
    const countMarketCards = () =>
      browser.execute(
        (marketplace) =>
          [...document.querySelectorAll<HTMLElement>('[data-testid="plugin-store-card"]')].filter(
            (card) => card.dataset.pluginId?.endsWith(`@${marketplace}`),
          ).length,
        PLUGIN_LIFECYCLE_MARKETPLACE_ID,
      );
    expect(await countMarketCards()).toBe(8);
    await capturePluginManualReview("PLM-LC-001", "all-plugins-expanded");
    const groupKey = `marketplace:${PLUGIN_LIFECYCLE_MARKETPLACE_ID}`;
    await clickPluginControl("plugin-store-group-toggle", { groupKey });
    expect(await countMarketCards()).toBe(6);
    await clickPluginControl("plugin-store-group-toggle", { groupKey });
    expect(await countMarketCards()).toBe(8);
    await installPluginThroughUi(PLUGIN_LIFECYCLE_ID);
    for (const query of ["shengmingzhouqi", "SMZQ"]) {
      await setInputValueByTestIdDom("plugin-store-search", query);
      await waitForPluginControl("plugin-store-card", { pluginId: PLUGIN_LIFECYCLE_ID });
    }
    await setInputValueByTestIdDom("plugin-store-search", "");
    await openAddMenu("plugin-store-create");
    // zh-CN locale copy: menu labels and the fixture plugin name are asserted against the zh-CN locale.
    expect(await getPluginControlText("plugin-add-menu")).toContain("创建插件");
    expect(await getPluginControlText("plugin-add-menu")).not.toContain("录制");
    await clickPluginControl("plugin-create-menu-item");
    await expectCreatorDraft();
    await capturePluginManualReview("PLM-LC-019", "store-creator-draft");
    await openPluginManagementSettings();
    await clickPluginControl("settings-back-button");
    await expectCreatorDraft(false);
    await openPluginManagementSettings();
    await waitForPluginControl("plugin-settings-plugin-row", { pluginId: PLUGIN_LIFECYCLE_ID });
    expect(
      await getPluginControlText("plugin-settings-plugin-row", { pluginId: PLUGIN_LIFECYCLE_ID }),
    ).toContain("生命周期测试插件");
    for (const query of ["生命周期测试插件", "shengmingzhouqi", "smzq"]) {
      await setInputValueByTestIdDom("plugin-settings-search", query);
      await waitForPluginControl("plugin-settings-plugin-row", { pluginId: PLUGIN_LIFECYCLE_ID });
    }
    await setInputValueByTestIdDom("plugin-settings-search", "");
    await openAddMenu("plugin-settings-add");
    await clickPluginControl("plugin-create-menu-item");
    await expectCreatorDraft();
    await openPluginManagementSettings();
    await openAddMenu("plugin-settings-add");
    await clickPluginControl("plugin-store-add-source-menu-item");
    await waitForPluginControl("plugin-store-add-source-dialog");
    expect(
      await browser.execute(() => document.querySelector('[data-testid="settings-page"]') === null),
    ).toBe(true);
    const invalidSource = resolveE2EToolPath("plugin-creator", "missingmarketplace".repeat(8));
    await setInputValueByTestIdDom("plugin-store-add-source-input", invalidSource);
    await clickPluginControl("plugin-store-add-source-risk-acknowledgement");
    await clickPluginControl("plugin-store-add-source-submit");
    await waitForPluginControl("plugin-store-add-source-error");
    expect(
      await browser.execute(
        () =>
          document.querySelector<HTMLInputElement>('[data-testid="plugin-store-add-source-input"]')
            ?.value,
      ),
    ).toBe(invalidSource);
    await browser.keys("Escape");
    await clearRendererViewport();
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 480,
      height: 800,
    });
    await setRendererViewport(390, 844);
    // After failing to add the source, it still stays in the default public segment; the local fixture belongs to the personal source, and the search only covers the current segment.
    await clickPluginControl("plugin-store-segment-personal");
    await setInputValueByTestIdDom("plugin-store-search", "smzq");
    await waitForPluginControl("plugin-store-card", { pluginId: PLUGIN_LIFECYCLE_ID });
    await openAddMenu("plugin-store-create");
    const text = await getPluginControlText("plugin-add-menu");
    expect(text).toContain("Create plugin");
    expect(text).toContain("Add plugin marketplace");
    await capturePluginManualReview("PLM-LC-020", "en-dark-narrow-add-menu");
    await assertPluginStoreFitsViewport();
    await browser.keys("Escape");
    for (const presentation of [
      { locale: "zh-CN" as const, theme: "pixcode-light" as const, width: 390 },
      { locale: "en-US" as const, theme: "pixcode-dark" as const, width: 1280 },
      { locale: "zh-CN" as const, theme: "pixcode-light" as const, width: 1280 },
    ]) {
      await clearRendererViewport();
      await setPluginPresentation({
        ...presentation,
        width: Math.max(480, presentation.width),
        height: 844,
      });
      await setRendererViewport(presentation.width, 844);
      // Long paths must be kept intact and wrapped, and cannot be truncated or hidden to pass narrow screen acceptance.
      expect(await getPluginControlText("plugin-store-error")).toContain(invalidSource);
      await assertPluginStoreFitsViewport();
      await capturePluginManualReview(
        "PLM-LC-020",
        `${presentation.locale}-${presentation.theme}-${presentation.width}-error`,
      );
    }
  });

  it("Unofficial markets must confirm the risk before adding, and reconfirm after closing", async function () {
    this.timeout(120000);
    requirePluginManualReview();
    const fixture = await createPluginLifecycleFixture();
    await openPluginSettings();
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1200,
      height: 800,
    });
    await openAddMenu("plugin-store-create");
    await clickPluginControl("plugin-store-add-source-menu-item");
    await waitForPluginControl("plugin-store-add-source-dialog");
    await setInputValueByTestIdDom("plugin-store-add-source-input", fixture.marketplaceRoot);
    const acknowledgement = browser.$(
      '[data-testid="plugin-store-add-source-risk-acknowledgement"]',
    );
    const submit = browser.$('[data-testid="plugin-store-add-source-submit"]');
    expect(await acknowledgement.getAttribute("aria-checked")).toBe("false");
    expect(await submit.isEnabled()).toBe(false);
    expect(await getPluginControlText("plugin-store-add-source-risk-warning")).toContain(
      "恶意插件",
    );
    await browser.$('[data-testid="plugin-store-add-source-input"]').click();
    await browser.keys("Enter");
    expect(
      (await getPluginOverview()).marketplaces.some(
        (marketplace) => marketplace.id === PLUGIN_LIFECYCLE_MARKETPLACE_ID,
      ),
    ).toBe(false);
    await clickPluginControl("plugin-store-add-source-risk-acknowledgement");
    expect(await submit.isEnabled()).toBe(true);
    await capturePluginManualReview("PLM-LC-020", "zh-light-risk-confirmation");
    await clickPluginControl("plugin-store-add-source-submit");
    await waitUntilPluginOverview(
      (overview) =>
        overview.marketplaces.some(
          (marketplace) => marketplace.id === PLUGIN_LIFECYCLE_MARKETPLACE_ID,
        ),
      "Market was not added after confirming the risk",
    );
    await browser.waitUntil(
      async () => !(await hasPluginControl("plugin-store-add-source-dialog")),
    );
    await openAddMenu("plugin-store-create");
    await clickPluginControl("plugin-store-add-source-menu-item");
    await waitForPluginControl("plugin-store-add-source-dialog");
    expect(await acknowledgement.getAttribute("aria-checked")).toBe("false");
    expect(await submit.isEnabled()).toBe(false);
    await clickPluginControl("plugin-store-add-source-risk-acknowledgement");
    await browser.keys("Escape");
    await openAddMenu("plugin-store-create");
    await clickPluginControl("plugin-store-add-source-menu-item");
    await waitForPluginControl("plugin-store-add-source-dialog");
    expect(await acknowledgement.getAttribute("aria-checked")).toBe("false");
  });
});
async function openAddMenu(testId: string) {
  await waitForPluginControl(testId);
  await browser.execute((id) => {
    document
      .querySelector<HTMLElement>(`[data-testid="${id}"]`)
      ?.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }),
      );
  }, testId);
  await waitForPluginControl("plugin-add-menu");
  expect(
    await browser.execute(
      () => document.querySelectorAll('[data-testid="plugin-add-menu"] [role="menuitem"]').length,
    ),
  ).toBe(2);
}
async function expectCreatorDraft(checkFocus = true) {
  // The old draft is still mounted behind the settings page. You must wait for the creation request to actually close the settings to avoid reading the last draft.
  await browser.waitUntil(
    async () => browser.execute(() => !document.querySelector('[data-testid="settings-page"]')),
    { timeout: 30000 },
  );
  await waitForV4Pane((s) => s.sessionId === "draft", "Create plugin did not enter a new draft");
  await browser.waitUntil(
    async () => (await getV4ComposerText())?.includes("$plugin-creator") === true,
    { timeout: 30000 },
  );
  const text = await getV4ComposerText();
  expect(text).toContain("/SKILL.md)");
  expect(text?.endsWith(" ")).toBe(true);
  if (checkFocus)
    await browser.waitUntil(isV4ComposerFocused, {
      timeout: 15000,
      timeoutMsg: "Composer did not receive focus after creating the plugin",
    });
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === "draft" && snapshot.rowCount === 0 && !snapshot.canStop,
    "The create entry sent a task automatically",
  );
}
