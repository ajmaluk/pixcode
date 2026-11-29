import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_MODEL_PROVIDER_NAV_ITEM,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  DEFAULT_WORKSPACE,
  clickTestIdByDom,
  getE2EAppDataPaths,
  setCurrentElectronRendererContentSize,
  restoreElectronRendererContentSize,
} from "#e2e/helpers/desktop-app";
import { restartIntoWorkspaceRestoringPreferences } from "#e2e/helpers/model-provider-restart-runtime";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import { skipOccupationOnboardingIfPresent } from "#e2e/helpers/occupation-onboarding";
import { sel } from "#e2e/helpers/selectors";

async function visibleNav(key: string) {
  const selector = sel(testId(TID_MODEL_PROVIDER_NAV_ITEM, key));
  await browser.waitUntil(
    async () => {
      for (const item of await $$(selector)) {
        if (await item.isDisplayed()) return true;
      }
      return false;
    },
    { timeout: 15000, timeoutMsg: `Navigation did not appear: ${key}` },
  );
  // Responsive layouts keep hidden copies and only operate on currently visible navigation.
  for (const item of await $$(selector)) {
    if (await item.isDisplayed()) return item;
  }
  throw new Error(`Visible navigation disappeared: ${key}`);
}

describe("Package navigation name and identity return", () => {
  let originalSize: Awaited<ReturnType<typeof setCurrentElectronRendererContentSize>> | undefined;
  afterEach(async () => {
    if (originalSize) await restoreElectronRendererContentSize(originalSize);
    originalSize = undefined;
  });
  after(async () => {
    await clearAppData();
  });

  for (const family of ["account-provider", "zai"] as const) {
    for (const locale of ["zh-CN", "en-US"] as const) {
      it.skip(`PN-01/02: ${family} ${locale} navigation, details, and narrow-screen names are consistent`, async function () {
        this.timeout(180000);
        await skipOccupationOnboardingIfPresent();
        await prepareV4ConversationE2E({ skipProvider: true });
        await restartIntoWorkspaceRestoringPreferences(DEFAULT_WORKSPACE, {
          afterElectronProcessExit: async () => {
            const file = join(getE2EAppDataPaths().appDataDir, "setting.json");
            const settings = JSON.parse(await readFile(file, "utf8"));
            await writeFile(
              file,
              JSON.stringify({
                ...settings,
                locale,
                localePreference: locale,
                providerFamilyDomain: family,
                providerFamilyDomainMigrated: true,
                providerFamilyConnectionSelections: {},
              }),
            );
          },
        });
        originalSize = await setCurrentElectronRendererContentSize(1280, 800);
        await browser.execute(
          (theme) => {
            const actions = (
              window as typeof window & { __testActions?: { setTheme?: (value: string) => void } }
            ).__testActions;
            if (!actions?.setTheme) throw new Error("missing setTheme action");
            actions.setTheme(theme);
          },
          locale === "zh-CN" ? "dark" : "light",
        );
        await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
        await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"));
        const id = "e2e-start-plan-provider";
        const entries = [
          {
            key: `preset:${id}`,
            label: family === "account-provider" ? "account provider" : "PixCode",
            title: family === "account-provider" ? "account provider" : "PixCode",
          },
          {
            key: `coding-plan:${id}`,
            label: "Start Plan",
            title: "Start Plan",
          },
        ];
        for (const entry of entries) {
          const button = await visibleNav(entry.key);
          await expect(button).toHaveAttribute("aria-label", entry.label);
          await expect(button).toHaveText(entry.label);
          await button.click();
          await expect(await visibleNav(entry.key)).toHaveAttribute("aria-selected", "true");
          await browser.waitUntil(
            async () =>
              browser.execute(
                (title) =>
                  Array.from(document.querySelectorAll("h3")).some(
                    (node) =>
                      node.textContent?.trim() === title && node.getBoundingClientRect().width > 0,
                  ),
                entry.title,
              ),
            { timeout: 15000, timeoutMsg: `Details title is wrong: ${entry.title}` },
          );
        }
        if (process.env.PIXCODE_E2E_ARTIFACT_DIR) {
          await browser.saveScreenshot(
            join(process.env.PIXCODE_E2E_ARTIFACT_DIR, `plan-nav-${family}-${locale}-wide.png`),
          );
        }
        await setCurrentElectronRendererContentSize(600, 800);
        for (const entry of entries) {
          const button = await visibleNav(entry.key);
          await expect(button).toHaveAttribute("aria-label", entry.label);
          await browser.electron.execute((electron) => {
            electron.BrowserWindow.getAllWindows()
              .find((window) => window.isVisible())
              ?.focus();
          });
          await $("body").moveTo({ xOffset: -250, yOffset: -350 });
          await button.moveTo();
          await $('[data-slot="tooltip-content"]').waitForDisplayed({ timeout: 10000 });
          await expect($('[data-slot="tooltip-content"]')).toHaveText(entry.label);
          await browser.keys("Escape");
        }
        if (process.env.PIXCODE_E2E_ARTIFACT_DIR) {
          await browser.saveScreenshot(
            join(process.env.PIXCODE_E2E_ARTIFACT_DIR, `plan-nav-${family}-${locale}-narrow.png`),
          );
        }
      });
    }
  }
});
