// SHARE-NF01: Start pnpm dev:web-share:mock first, and then run this file; only use development fixtures.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const baseUrl = process.env.SHARE_E2E_BASE_URL || "http://localhost:5173";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const locale of ["cn/share", "share"]) {
    for (const width of [320, 1280]) {
      for (const theme of ["pixcode-light", "pixcode-dark"]) {
        const context = await browser.newContext({ viewport: { width, height: 800 } });
        await context.addInitScript((value) => localStorage.setItem("pixcode-theme", value), theme);
        const page = await context.newPage();
        const chinese = locale === "cn/share";
        const home = page.getByRole("link", {
          name: chinese ? "回到首页" : "Back to home",
          exact: true,
        });
        await page.goto(`${baseUrl}/${locale}/mock-not-found`);
        await page
          .getByRole("heading", {
            name: chinese ? "登录后查看分享" : "Sign in to view this share",
            exact: true,
          })
          .waitFor();
        assert.equal(await home.count(), 0);
        await page.locator('[data-share-login-provider="zai"]').click();
        await page
          .getByRole("heading", {
            name: chinese ? "找不到分享内容" : "Share not found",
            exact: true,
          })
          .waitFor();
        await page
          .getByText(
            chinese
              ? "PixCode 与 account provider 的账号数据不互通。"
              : "PixCode and account provider do not share account data.",
            { exact: false },
          )
          .waitFor();
        await home.waitFor();
        assert.equal(await home.getAttribute("href"), "https://pixcode.uthakkan.in");
        assert.equal(await home.getAttribute("target"), null);
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
        );
        const retry = page.getByRole("button", {
          name: chinese ? "重试" : "Try again",
          exact: true,
        });
        // After clearing the simulated login state and trying again, you must return to the login page and prove that the button actually rereads the token and requests it.
        await page.evaluate(() => sessionStorage.removeItem("pixcode:share:mock-auth"));
        await retry.click();
        await page.locator('[data-share-login-provider="account-provider"]').waitFor();
        await page.locator('[data-share-login-provider="account-provider"]').click();
        await home.waitFor();
        await page.route("https://pixcode.uthakkan.in/**", (route) =>
          route.fulfill({ contentType: "text/html", body: "<h1>Home</h1>" }),
        );
        await home.click();
        await page.waitForURL("https://pixcode.uthakkan.in/");
        assert.equal(context.pages().length, 1);
        await page.goto(`${baseUrl}/${locale}/mock-expired`);
        await page
          .getByRole("heading", { name: chinese ? "分享已过期" : "Share expired", exact: true })
          .waitFor();
        assert.equal(await home.count(), 0);
        await context.close();
        console.log(`PASS SHARE-NF01 ${locale} ${width} ${theme}`);
      }
    }
  }
} finally {
  await browser.close();
}
