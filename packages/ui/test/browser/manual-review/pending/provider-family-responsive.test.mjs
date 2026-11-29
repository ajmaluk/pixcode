import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { chromium } from "playwright-core";

const root = fileURLToPath(new URL("../../../../../../", import.meta.url));
const entry =
  "/packages/ui/test/browser/manual-review/pending/provider-family-responsive.fixture.tsx";
let server;
let browser;
let origin;

before(async () => {
  server = await createServer({
    root,
    configFile: false,
    plugins: [
      react(),
      tailwindcss(),
      {
        name: "responsive-fixture",
        configureServer(vite) {
          vite.middlewares.use(async (req, res, next) => {
            if (!req.url?.startsWith("/fixture?")) return next();
            res.setHeader("Content-Type", "text/html");
            res.end(
              await vite.transformIndexHtml(
                req.url,
                `<html><head><meta name="viewport" content="width=device-width, initial-scale=1" /></head><body><div id="root"></div><script type="module" src="${entry}"></script></body></html>`,
              ),
            );
          });
        },
      },
    ],
    resolve: { alias: { "@": `${root}packages/ui/src` } },
    optimizeDeps: { entries: [entry.slice(1)] },
    server: { host: "127.0.0.1", port: 0 },
  });
  await server.listen();
  origin = server.resolvedUrls.local[0];
  browser = await chromium.launch(
    process.env.CHROME_EXECUTABLE_PATH
      ? { executablePath: process.env.CHROME_EXECUTABLE_PATH }
      : { channel: "chrome" },
  );
});

after(async () => {
  await browser?.close();
  await server?.close();
});

for (const width of [320, 390, 430, 650, 1200]) {
  for (const locale of ["en-US", "zh-CN"]) {
    for (const theme of ["light", "dark"]) {
      test(`Connection method layout and interactions ${width}/${locale}/${theme}`, async () => {
        const page = await browser.newPage({ viewport: { width, height: 800 } });
        page.setDefaultTimeout(10_000);
        page.on("pageerror", (error) => console.error(error));
        try {
          for (const panel of width === 1200 ? [430, 1000] : [width]) {
            for (const name of [
              "北京智谱华章科技股份有限公司",
              "研发",
              "International Research and Development Team",
              "InternationalResearchAndDevelopmentOrganization".repeat(3),
            ]) {
              const query = new URLSearchParams({ locale, theme, name, panel: String(panel) });
              await page.goto(`${origin}fixture?${query}`);
              const trigger = page.getByRole("combobox");
              await trigger.waitFor();
              assert.equal(
                await page.getByTestId("model-provider-start-plan-switch-prefix").count(),
                0,
                "Switch to must not be displayed separately",
              );
              if (name.startsWith("北京")) {
                const shortcut = page.getByTestId("model-provider-start-plan-count-shortcut");
                await shortcut.hover();
                const tooltip = page.getByRole("tooltip");
                await tooltip.waitFor();
                assert.equal(
                  await tooltip.textContent(),
                  locale === "zh-CN" ? "切换至体验套餐" : "Switch to Start Plan",
                );
                await page.keyboard.press("Escape");
                await tooltip.waitFor({ state: "hidden" });
                await page.mouse.move(0, 0);
                await shortcut.focus();
                await tooltip.waitFor();
                await page.keyboard.press("Escape");
                await tooltip.waitFor({ state: "hidden" });
              }
              await page.evaluate(() => document.fonts.ready);
              const geometry = await trigger.evaluate((el) => {
                const rect = el.getBoundingClientRect();
                const panelRect = document
                  .querySelector('[data-testid="panel"]')
                  .getBoundingClientRect();
                const arrow = el.querySelector("svg").getBoundingClientRect();
                const shortcut = document
                  .querySelector('[data-testid="model-provider-start-plan-count-shortcut"]')
                  .getBoundingClientRect();
                const panelStyle = getComputedStyle(
                  document.querySelector('[data-testid="panel"]'),
                );
                const heading = document.querySelector("h3").parentElement.getBoundingClientRect();
                const controls = el.parentElement.getBoundingClientRect();
                const value = el.querySelector('[data-slot="select-value"]');
                return {
                  left: rect.left,
                  right: rect.right,
                  top: rect.top,
                  bottom: rect.bottom,
                  panelRight: panelRect.right,
                  controlWidth: rect.width,
                  controlsWidth: controls.width,
                  headingWidth: heading.width,
                  headingTop: heading.top,
                  headingBottom: heading.bottom,
                  shortcutGroupWidth: shortcut.width,
                  availableWidth:
                    panelRect.width -
                    parseFloat(panelStyle.paddingLeft) -
                    parseFloat(panelStyle.paddingRight),
                  arrowRight: arrow.right,
                  arrowLeft: arrow.left,
                  shortcutTop: shortcut.top,
                  shortcutBottom: shortcut.bottom,
                  textOverflow: getComputedStyle(value.firstElementChild ?? value).textOverflow,
                  textWidth: (value.firstElementChild ?? value).clientWidth,
                  fullTextWidth: (value.firstElementChild ?? value).scrollWidth,
                  chromeWidth: rect.width - value.getBoundingClientRect().width,
                  scrollWidth: document.documentElement.scrollWidth,
                };
              });
              console.log(JSON.stringify({ width, panel, locale, theme, geometry }));
              assert.ok(geometry.right <= geometry.panelRight, "Select box overflows the panel");
              assert.ok(geometry.scrollWidth <= width, "Page overflows horizontally");
              assert.ok(
                geometry.arrowRight <= geometry.right && geometry.arrowLeft >= geometry.left,
                "Arrow is clipped",
              );
              assert.equal(geometry.textOverflow, "ellipsis");
              if (geometry.availableWidth >= geometry.headingWidth + 256 + 8) {
                assert.ok(
                  geometry.shortcutTop < geometry.headingBottom &&
                    geometry.shortcutBottom > geometry.headingTop,
                  "When there is space to the right of the title, the action area must stay on the same row and must not wrap as a whole because the full team name is too long",
                );
              }
              if (panel === 1000 && name === "International Research and Development Team") {
                assert.ok(
                  geometry.fullTextWidth <= geometry.textWidth + 1,
                  "Wide screens with space must show the full name, not truncated by the 288px limit",
                );
              }
              if (geometry.fullTextWidth > geometry.textWidth + 1) {
                const remaining = geometry.controlsWidth - geometry.shortcutGroupWidth - 8;
                if (remaining >= 48)
                  assert.ok(
                    geometry.controlWidth >= remaining - 1,
                    "Use the remaining space on the current row before truncating the name",
                  );
              }
              if (name === "研发")
                assert.ok(
                  geometry.controlWidth < 100,
                  "Short names must not stretch into an empty long box",
                );
              if (48 + geometry.shortcutGroupWidth + 8 > geometry.controlsWidth)
                assert.ok(
                  geometry.top >= geometry.shortcutBottom,
                  "Wrap naturally when space is insufficient",
                );
              else
                assert.ok(
                  geometry.top < geometry.shortcutBottom && geometry.bottom > geometry.shortcutTop,
                  "Stay on one row when actual space is sufficient, without forced wrapping at the old 576px breakpoint",
                );

              if (
                process.env.RESPONSIVE_SCREENSHOT_PATH &&
                width === Number(process.env.RESPONSIVE_SCREENSHOT_WIDTH ?? 390) &&
                locale === "en-US" &&
                theme === "dark" &&
                name === (process.env.RESPONSIVE_SCREENSHOT_NAME ?? "北京智谱华章科技股份有限公司")
              ) {
                await page.screenshot({
                  path: process.env.RESPONSIVE_SCREENSHOT_PATH,
                  clip: await page.getByTestId("panel").boundingBox(),
                });
              }
              await trigger.click();
              const team = page.getByRole("option", { name, exact: true });
              await team.waitFor();
              const menu = await page.getByRole("listbox").boundingBox();
              assert.ok(
                menu.x >= 0 && menu.x + menu.width <= width + 1,
                "Menu overflows the viewport",
              );
              assert.ok(
                await team.evaluate((el) => el.scrollWidth <= el.clientWidth),
                "Menu full name is truncated",
              );
              await page
                .getByRole("option", {
                  name: locale === "zh-CN" ? "体验套餐" : "Start Plan",
                  exact: true,
                })
                .click();
              assert.equal(await page.getByTestId("selected").textContent(), "start");
              await trigger.click();
              await page.getByRole("option", { name, exact: true }).click();
              assert.equal(await page.getByTestId("selected").textContent(), "team");
              await page.getByTestId("model-provider-start-plan-count-shortcut").click();
              assert.equal(await page.getByTestId("selected").textContent(), "start");
            }
          }
        } finally {
          await page.close();
        }
      });
    }
  }
}
