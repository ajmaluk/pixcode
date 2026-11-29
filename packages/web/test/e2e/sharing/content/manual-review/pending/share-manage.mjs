// SHARE-MG01: Start pnpm dev:web-share:mock first, and then run this file; only use development fixtures.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const baseUrl = process.env.SHARE_E2E_BASE_URL || "http://localhost:5173";
const HOUR_MS = 60 * 60 * 1000;
const browser = await chromium.launch({ channel: "chrome", headless: true });

// main comes with overflow-x-hidden. If you only look at the scrollWidth, you will miss the cropped card; at the same time, check the left and right boundaries of the card, inline controls and expanded menu.
async function noHorizontalOverflow(page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth <= innerWidth &&
      [
        ...document.querySelectorAll(
          "[data-share-manage-item], [data-share-manage-item] *, [data-share-manage-menu] *",
        ),
      ].every((node) => {
        const rect = node.getBoundingClientRect();
        return rect.left >= -0.5 && rect.right <= innerWidth + 0.5;
      }),
  );
}

try {
  for (const locale of ["cn/share", "share"]) {
    for (const width of [320, 1280]) {
      for (const theme of ["pixcode-light", "pixcode-dark"]) {
        const chinese = locale === "cn/share";
        const t = (zh, en) => (chinese ? zh : en);
        const context = await browser.newContext({ viewport: { width, height: 900 } });
        await context.addInitScript((value) => localStorage.setItem("pixcode-theme", value), theme);
        const page = await context.newPage();

        // Not logged in: The management page displays a management-specific login card instead of being used as a sharing code to request preview.
        await page.goto(`${baseUrl}/${locale}/manage`);
        await page
          .getByRole("heading", {
            name: t("登录后管理分享", "Sign in to manage your shares"),
            exact: true,
          })
          .waitFor();
        await page.locator('[data-share-login-provider="zai"]').click();

        // After logging in: 20 items on the first page, 25 items in total after loading more items without duplication.
        const items = page.locator("[data-share-manage-item]");
        await items.first().waitFor();
        assert.equal(await items.count(), 20);
        await page.locator('[data-share-manage-load-more="true"]').click();
        await page.waitForFunction(
          () => document.querySelectorAll("[data-share-manage-item]").length === 25,
        );
        assert.equal(await page.locator('[data-share-manage-load-more="true"]').count(), 0);
        const ids = await items.evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("data-share-manage-item")),
        );
        assert.equal(new Set(ids).size, 25);
        assert.equal(await noHorizontalOverflow(page), true);

        // The row settings are collected in the "⋯" more menu; the menu content is rendered in the portal and needs to be located from the page.
        // The DismissableLayer is still mounted during the exit animation of the previous menu. At this time, the click trigger will be treated as an external click and the new menu will be closed immediately;
        // So wait for the old menu to be unloaded first, and then wait for data-state=open to avoid mistaking the closing old menu for being open.
        const openMenu = async (row) => {
          await page.locator("[data-share-manage-menu]").waitFor({ state: "detached" });
          await row.locator('[data-share-manage-more="true"]').click();
          await page.locator('[data-share-manage-menu="true"][data-state="open"]').waitFor();
        };
        const menuItem = (name) => page.getByRole("menuitem", { name, exact: true });
        const radio = (name) => page.getByRole("menuitemradio", { name, exact: true });
        const summary = (row) => row.locator("[data-share-manage-summary]");

        // share-1 is a private share: import permission is disabled; confirmation is required to make it public, and it remains private after cancellation.
        const privateRow = page.locator('[data-share-manage-item="share-1"]');
        await openMenu(privateRow);
        const importOption = page.locator(
          '[data-share-manage-import="true"] [role="menuitemradio"]',
        );
        // The menu cannot exceed the viewport when expanded (the submenu was once pushed out of the left viewport at 320px).
        assert.equal(await noHorizontalOverflow(page), true);
        assert.deepEqual(
          await importOption.evaluateAll((nodes) =>
            nodes.map((n) => n.hasAttribute("data-disabled")),
          ),
          [true, true],
        );
        await radio(t("凭链接查看", "Anyone with the link")).click();
        const publicDialog = page.locator('[data-share-manage-confirm="make_public"]');
        await publicDialog.waitFor();
        await publicDialog.getByRole("button", { name: t("取消", "Cancel"), exact: true }).click();
        await publicDialog.waitFor({ state: "detached" });
        assert.equal(
          await summary(privateRow).getAttribute("data-share-manage-summary"),
          "private",
        );

        // After confirmation, it changes to view by link + view only, and the import permission is available.
        await openMenu(privateRow);
        await radio(t("凭链接查看", "Anyone with the link")).click();
        await publicDialog
          .getByRole("button", { name: t("确认公开", "Make visible"), exact: true })
          .click();
        await privateRow
          .locator('[data-share-manage-summary="public_readonly"]')
          .getByText(t("仅查看", "View only"), { exact: false })
          .waitFor();
        await openMenu(privateRow);
        assert.deepEqual(
          await importOption.evaluateAll((nodes) =>
            nodes.map((n) => n.hasAttribute("data-disabled")),
          ),
          [false, false],
        );

        // The validity period option is subject to the server scope: the mock is capped at 7 days, and the menu does not appear for 30 days.
        assert.deepEqual(
          await page
            .locator("[data-share-manage-ttl]")
            .evaluateAll((nodes) =>
              nodes.map((n) => Number(n.getAttribute("data-share-manage-ttl"))),
            ),
          [HOUR_MS, 24 * HOUR_MS, 7 * 24 * HOUR_MS],
        );

        // Modification is valid for: 1 hour from now, summary shows hours remaining.
        const before = Date.now();
        await page.locator(`[data-share-manage-ttl="${HOUR_MS}"]`).click();
        await page.waitForFunction(
          ({ lower, upper }) => {
            const value = Number(
              document
                .querySelector('[data-share-manage-item="share-1"] [data-share-manage-expires-at]')
                ?.getAttribute("data-share-manage-expires-at"),
            );
            return value >= lower && value <= upper;
          },
          { lower: before + HOUR_MS, upper: Date.now() + HOUR_MS + 5_000 },
        );
        await summary(privateRow)
          .getByText(t("不足 1 小时", "Less than 1 hour left"), { exact: true })
          .or(summary(privateRow).getByText(t("剩余 1 小时", "1 hour left"), { exact: true }))
          .waitFor();

        // Confirmation is required for cancellation; "Cancelled" will be displayed after cancellation and can be restored.
        const activeRow = page.locator('[data-share-manage-item="share-2"]');
        await openMenu(activeRow);
        await menuItem(t("撤销", "Revoke")).click();
        const revokeDialog = page.locator('[data-share-manage-confirm="revoke"]');
        await revokeDialog.getByRole("button", { name: t("撤销", "Revoke"), exact: true }).click();
        await page
          .locator('[data-share-manage-item="share-2"][data-share-manage-status="revoked"]')
          .waitFor();
        await openMenu(activeRow);
        await menuItem(t("恢复", "Restore")).click();
        await page
          .locator('[data-share-manage-item="share-2"][data-share-manage-status="active"]')
          .waitFor();

        // Deletion requires confirmation; it will be removed from the list after confirmation.
        await openMenu(activeRow);
        await menuItem(t("删除", "Delete")).click();
        const deleteDialog = page.locator('[data-share-manage-confirm="delete"]');
        await deleteDialog.getByRole("button", { name: t("删除", "Delete"), exact: true }).click();
        await activeRow.waitFor({ state: "detached" });
        assert.equal(await items.count(), 24);
        assert.equal(await noHorizontalOverflow(page), true);

        // Revoked sharing will display "Sharing Revoked" on the landing page, and there will be a management entrance on the landing page when you are logged in.
        await page.goto(`${baseUrl}/${locale}/mock-revoked`);
        await page
          .getByRole("heading", { name: t("分享已撤销", "Share revoked"), exact: true })
          .waitFor();
        await page.goto(`${baseUrl}/${locale}/mock-importable`);
        const manageLink = page.locator('[data-share-manage-link="true"]');
        await manageLink.waitFor();
        assert.equal(await manageLink.getAttribute("href"), `/${locale}/manage`);

        await context.close();
        console.log(`PASS SHARE-MG01 ${locale} ${width} ${theme}`);
      }
    }
  }

  // capabilities Slow response non-blocking list: There is no validity period grouping in the menu before returning, and the grouping appears after returning.
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(`${baseUrl}/cn/share/manage`);
    await page.locator('[data-share-login-provider="zai"]').click();
    await page.locator("[data-share-manage-item]").first().waitFor();
    const delayMs = 4_000;
    const startedAt = Date.now();
    await page.goto(`${baseUrl}/cn/share/manage?mockTtlDelayMs=${delayMs}`);
    await page.locator("[data-share-manage-item]").first().waitFor();
    assert.ok(
      Date.now() - startedAt < delayMs,
      "the list was blocked by the slow capabilities response",
    );
    const row = page.locator('[data-share-manage-item="share-1"]');
    await row.locator('[data-share-manage-more="true"]').click();
    await page.locator('[data-share-manage-menu="true"][data-state="open"]').waitFor();
    assert.equal(await page.locator('[data-share-manage-expiry="true"]').count(), 0);
    await page.keyboard.press("Escape");
    await page.locator("[data-share-manage-menu]").waitFor({ state: "detached" });
    await page.waitForTimeout(Math.max(0, startedAt + delayMs + 500 - Date.now()));
    await row.locator('[data-share-manage-more="true"]').click();
    await page.locator('[data-share-manage-menu="true"][data-state="open"]').waitFor();
    assert.equal(await page.locator("[data-share-manage-ttl]").count(), 3);
    await context.close();
    console.log("PASS SHARE-MG01 slow capabilities");
  }

  // capabilities first returns 401. The late list is successful: the page stays on the login page, and the late list cannot display the data of the old token.
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(`${baseUrl}/cn/share/manage`);
    await page.locator('[data-share-login-provider="zai"]').click();
    await page.locator("[data-share-manage-item]").first().waitFor();
    const delayMs = 1_500;
    await page.goto(`${baseUrl}/cn/share/manage?mockTtlAuthFail=1&mockListDelayMs=${delayMs}`);
    const signIn = page.getByRole("heading", { name: "登录后管理分享", exact: true });
    await signIn.waitFor();
    await page.waitForTimeout(delayMs + 1_000);
    assert.equal(
      await signIn.count(),
      1,
      "a late list response navigated the page away from the sign-in page",
    );
    assert.equal(
      await page.locator("[data-share-manage-item]").count(),
      0,
      "the old list appeared on the sign-in page",
    );
    await context.close();
    console.log("PASS SHARE-MG01 capabilities 401 before late list");
  }
} finally {
  await browser.close();
}
