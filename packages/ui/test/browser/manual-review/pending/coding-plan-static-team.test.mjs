import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";

// Manual return to front-end: start PixCode Dev without logging in, open the account provider settings page; the static configuration contains real personal and team product catalogs.
// Connect to the real App to verify the complete hook/RPC/rendering link without injecting package data or modifying the login status.
test("Use static directory to display personal and team banners when not logged in", async () => {
  const browser = await chromium.connectOverCDP(
    process.env.PIXCODE_E2E_CDP_URL ?? "http://localhost:9229",
  );
  const page = browser
    .contexts()[0]
    .pages()
    .find((candidate) => candidate.url().includes("localhost:517"));
  assert.ok(page, "PixCode Dev must be running");
  const cdp = await page.context().newCDPSession(page);
  const originalClass = await page.locator("html").getAttribute("class");
  try {
    for (const width of [390, 1200]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });
      for (const theme of ["light", "dark"]) {
        await page.locator("html").evaluate((element, value) => {
          element.className = `${value} theme-zai-${value}`;
        }, theme);
        const body = await page.locator("body").innerText();
        assert.match(body, /连接 account provider|Connect account provider/);
        assert.match(body, /未连接|Disconnected|Not connected/);
        const buttons = await page.locator("button").allTextContents();
        assert.equal(
          buttons.some((text) => /个人套餐|Personal Plan/.test(text)),
          true,
        );
        assert.equal(
          buttons.some((text) => /团队套餐|Team Plan/.test(text)),
          true,
        );
        assert.equal(buttons.filter((text) => /团队套餐|Team Plan/.test(text)).length, 1);
        assert.equal(
          buttons.some((text) => /标准版|高级版/.test(text)),
          false,
        );
        assert.equal(
          buttons.some(
            (text) => /个人套餐|Personal Plan|团队套餐|Team Plan/.test(text) && /150%/.test(text),
          ),
          false,
        );
        assert.match(body, /[¥￥]\s*598\.00/);
      }
    }
  } finally {
    await page.locator("html").evaluate((element, value) => {
      element.className = value ?? "";
    }, originalClass);
    await cdp.send("Emulation.clearDeviceMetricsOverride");
    await cdp.detach();
    await browser.close();
  }
});
