// Independent browser acceptance; all accounts, OAuth and business interfaces are local synthetic responses and do not access real authorization.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import { setup, assertEventually } from "./remote-login-v2.helpers.mjs";

const origin = process.env.REMOTE_LOGIN_E2E_ORIGIN || "http://127.0.0.1:5178";
// The production sharing page is an independent entrance packages/web-share; this entrance does not have a remote control page and /src/auth module, and only runs sharing-related use cases.
const webShareEntry = process.env.REGIONAL_ENTRY === "web-share";
const SHARE_PATH = "/cn/share/E2E_REGIONAL";
const artifacts = resolve(".tmp/regional-login-e2e");
await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const results = [];
async function fixture({ clockOffsetMs = 0, holdInit, noPopup = false, ...options } = {}) {
  const h = await setup(browser, options);
  // Simulation App built-in browser: window.open is not available. It should not be relied upon for same-page jumps.
  if (noPopup) await h.context.addInitScript(() => (window.open = () => null));
  const openedPages = [];
  h.context.on("page", (page) => openedPages.push(page));
  // Only the page Date.now is moved forward, and the simulated mobile phone or computer clock is faster than the server; the server_time and expires_at remain unchanged.
  if (clockOffsetMs)
    await h.context.addInitScript((offset) => {
      const now = Date.now;
      Date.now = () => now() + offset;
    }, clockOffsetMs);
  const flows = [];
  await h.context.route("**/api/v1/oauth/cli/init", async (route) => {
    const provider = route.request().postDataJSON().provider;
    const flow = {
      provider,
      token: route.request().headers().authorization,
      ready: false,
      id: String(flows.length),
    };
    assert.match(flow.token, /^Bearer [a-f0-9]{64}$/);
    flows.push(flow);
    if (holdInit) await holdInit;
    // The server time is taken from the real clock on the Node side; clock-skew only moves the page Date.now forward.
    const serverTime = Math.floor(Date.now() / 1000);
    await route.fulfill({
      json: {
        code: 0,
        data: {
          flow_id: flow.id,
          authorize_url: `https://auth.example.com/authorize?state=${flow.id}&redirect_uri=https%3A%2F%2Fauth.example.com%2Fserver-callback`,
          expires_at: serverTime + 60,
          server_time: serverTime,
          poll_interval_sec: 1,
        },
      },
    });
  });
  await h.context.route("https://auth.example.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>Local synthetic authorization</p>" }),
  );
  // Synthetic backend: Like the official website transfer page, the same source callback transfers the authorization code, and the flow is ready after receiving it.
  const callbacks = [];
  await h.context.route("**/api/v1/oauth/cli/callback/*", async (route) => {
    const url = new URL(route.request().url());
    const flow = flows.find((item) => item.id === url.searchParams.get("state"));
    callbacks.push({
      provider: url.pathname.split("/").pop(),
      code: url.searchParams.get("code"),
      state: url.searchParams.get("state"),
    });
    if (flow && url.searchParams.get("code") === `code-${flow.id}`) flow.ready = true;
    await route.fulfill({
      contentType: "text/html",
      body: "<title>Authorization succeeded</title>",
    });
  });
  await h.context.route("**/api/v1/oauth/cli/poll/*", async (route) => {
    const flow = flows.find((item) => route.request().url().endsWith(`/${item.id}`));
    assert.ok(flow);
    assert.equal(route.request().headers().authorization, flow.token);
    await route.fulfill({
      json: {
        code: 0,
        data: flow.ready
          ? {
              status: "ready",
              token: "e2e-jwt",
              user: {
                user_id: "e2e-user",
                name: "E2E",
                id: "wrong-upstream",
                username: "Wrong",
                displayName: "Wrong",
              },
              zai: { access_token: "current-global-business" },
              "account-provider": {
                access_token: "must-not-persist-linked",
                customer_id: "linked-customer",
              },
            }
          : { status: "pending" },
      },
    });
  });
  await h.context.route("**/api/v1/shares/*/preview", (route) =>
    route.fulfill({ status: 404, json: { code: 3211, msg: "not_found" } }),
  );
  return { ...h, flows, callbacks, openedPages };
}

/** The current page jumps to the synthetic authorization station and returns the Web callback address in the authorization URL. No new page should be opened. */
async function clickAuthorize(h) {
  await h.page.getByTestId("regional-login-submit").click();
  await h.page.waitForURL("https://auth.example.com/**");
  assert.equal(h.openedPages.length, 0, "regional login must not open a new page");
  const authorize = new URL(h.page.url());
  assert.equal(authorize.searchParams.get("state"), h.flows.at(-1).id);
  return new URL(authorize.searchParams.get("redirect_uri"));
}

/** Simulate the authorization station to jump back with code/state (or error/state): the callback address is changed to the local origin and opened on the specified page. */
async function returnFromAuthorize(page, redirect, flow, { code = `code-${flow.id}`, error } = {}) {
  const callback = new URL(`${origin}${redirect.pathname}${redirect.search}`);
  if (error) callback.searchParams.set("error", error);
  else callback.searchParams.set("code", code);
  callback.searchParams.set("state", flow.id);
  await page.goto(callback.toString());
}

async function readSession(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("oauth:browser_session")));
}
try {
  for (const surface of process.env.REGIONAL_BOUNDARIES_ONLY
    ? []
    : webShareEntry
      ? ["share"]
      : ["remote", "share"])
    for (const provider of ["zai_cn", "zai"])
      for (const width of [390, 1024])
        for (const theme of ["pixcode-light", "pixcode-dark"]) {
          const locale = provider === "zai_cn" ? "zh-CN" : "en-US";
          const h = await fixture({ width, theme, locale });
          const path =
            surface === "remote"
              ? "/remote/v4?app_version=3.16.3"
              : `${provider === "zai_cn" ? "/cn" : ""}/share/E2E_REGIONAL`;
          const name = `${surface}-${provider}-${width}-${theme}`;
          try {
            await h.page.goto(`${origin}${path}`);
            const action = h.page.getByTestId("regional-login-submit");
            await action.waitFor({ timeout: 5000 });
            assert.equal(await action.count(), 1);
            await h.page.getByTestId(`regional-login-${provider}`).click();
            const redirect = await clickAuthorize(h);
            // The remote control callback retains the scan code parameters and allows the gateway to load the same version according to app_version; use an independent callback address for sharing.
            assert.equal(
              `${redirect.pathname}${redirect.search}`,
              surface === "remote" ? "/remote/v4?app_version=3.16.3" : "/cn/share/callback",
            );
            assert.equal(h.flows.length, 1);
            assert.equal(h.flows[0].provider, provider);
            await returnFromAuthorize(h.page, redirect, h.flows[0]);
            await h.page
              .getByRole("heading", {
                name:
                  surface === "remote"
                    ? locale === "zh-CN"
                      ? "选择电脑"
                      : "Choose a computer"
                    : locale === "zh-CN"
                      ? "找不到分享内容"
                      : "Share not found",
                exact: true,
              })
              .waitFor();
            assert.deepEqual(h.callbacks, [
              { provider, code: `code-${h.flows[0].id}`, state: h.flows[0].id },
            ]);
            // Return to the original address of the launch page; the authorization parameters are not left in the address bar.
            assert.equal(h.page.url(), `${origin}${path}`);
            const session = await readSession(h.page);
            assert.equal(session.provider, provider);
            assert.equal(session.userInfo.id, "e2e-user");
            assert.equal(session.pixcodeJwtToken, "e2e-jwt");
            assert.equal(
              session.businessAccessToken,
              provider === "zai" ? "current-global-business" : undefined,
            );
            assert.equal(
              await h.page.evaluate(() =>
                JSON.stringify(localStorage).includes("must-not-persist"),
              ),
              false,
            );
            assert.deepEqual(h.errors, []);
            await h.page.screenshot({ path: resolve(artifacts, `${name}.png`), fullPage: true });
            results.push({ name, result: "passed" });
          } finally {
            await h.context.close();
          }
        }

  // Override commit boundaries in real pages and origin tags; only use synthetic identities.
  for (const scenario of process.env.REGIONAL_SCENARIO
    ? [process.env.REGIONAL_SCENARIO]
    : webShareEntry
      ? ["share-cancel", "share-retry"]
      : [
          "cancel",
          "foreign-subject",
          "superseded",
          "legacy-callback",
          "no-locks-logout",
          "same-jwt-revision",
          "clock-skew",
          "no-popup",
          "other-tab-callback",
          "unknown-state",
          "expired-retry",
          "share-cancel",
          "share-retry",
        ]) {
    let releaseInit;
    const holdInit =
      scenario === "cancel" || scenario === "share-cancel"
        ? new Promise((resolve) => {
            releaseInit = resolve;
          })
        : undefined;
    const h = await fixture({
      ...(scenario === "clock-skew" ? { clockOffsetMs: 394_000 } : {}),
      ...(scenario === "no-popup" ? { noPopup: true } : {}),
      ...(holdInit ? { holdInit } : {}),
    });
    try {
      const startPath = scenario.startsWith("share-") ? SHARE_PATH : "/remote/v4";
      await h.page.goto(`${origin}${startPath}`);
      await h.page.getByTestId("regional-login-submit").waitFor();
      if (scenario === "same-jwt-revision") {
        let releaseOld;
        let requestCount = 0;
        let oldSettled = false;
        const held = new Promise((resolve) => {
          releaseOld = resolve;
        });
        await h.context.route("**/api/v1/remote/device", async (route) => {
          requestCount++;
          const current = requestCount;
          if (current === 1) await held;
          await route
            .fulfill({
              json: {
                code: 0,
                msg: "",
                data: [
                  {
                    device_sid: current === 1 ? "old-device" : "new-device",
                    device_mid: "new-mid",
                    online: true,
                    created_at: 1,
                    meta: { name: current === 1 ? "OLD RESULT" : "NEW RESULT" },
                  },
                ],
              },
            })
            .catch(() => {});
          if (current === 1) oldSettled = true;
        });
        const other = await h.context.newPage();
        await other.goto(`${origin}/share/E2E_REGIONAL`);
        await other.evaluate(() =>
          localStorage.setItem(
            "oauth:browser_session",
            JSON.stringify({
              version: 1,
              provider: "zai_cn",
              userInfo: { id: "same-user", username: "Old", displayName: "Old" },
              pixcodeJwtToken: "e2e-jwt",
              revision: "before",
            }),
          ),
        );
        await assertEventually(() => requestCount === 1);
        await other.evaluate(() =>
          localStorage.setItem(
            "oauth:browser_session",
            JSON.stringify({
              version: 1,
              provider: "zai_cn",
              userInfo: { id: "same-user", username: "New", displayName: "New" },
              pixcodeJwtToken: "e2e-jwt",
              revision: "after",
            }),
          ),
        );
        await h.page.getByText("NEW RESULT", { exact: true }).waitFor();
        releaseOld();
        await assertEventually(() => oldSettled);
        await h.page.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        assert.ok(requestCount >= 2);
        assert.equal(await h.page.getByText("OLD RESULT", { exact: true }).count(), 0);
      } else if (scenario === "legacy-callback") {
        const result = await h.page.evaluate(async () => {
          const { WebAuthService } = await import("/src/auth/webAuthService.ts");
          const { BrowserOAuthCredentialRepo } =
            await import("/src/auth/browserOAuthCredentialRepo.ts");
          const repo = new BrowserOAuthCredentialRepo();
          let authorization;
          const auth = new WebAuthService({
            repo,
            runtime: {
              createNonce: () => "legacy-attempt",
              getCurrentHref: () => location.href,
              getCurrentOrigin: () => location.origin,
              assign: (url) => {
                authorization = url;
              },
              replace: () => {},
            },
          });
          await auth.startLogin({ provider: "account-provider" });
          const state = new URL(authorization).searchParams.get("state");
          const expected = await repo.beginLoginAttempt("new-attempt");
          await repo.commitPrimarySession(
            {
              provider: "zai_cn",
              userInfo: { id: "new-user", username: "New", displayName: "New" },
              pixcodeJwtToken: "e2e-jwt",
              revision: "new-attempt",
            },
            expected,
            "new-attempt",
          );
          let rejected = false;
          try {
            await auth.handleCallback(
              `${location.origin}/remote/v4?authCode=old&state=${encodeURIComponent(state)}`,
            );
          } catch {
            rejected = true;
          }
          return { rejected, id: repo.loadCachedSession()?.id };
        });
        assert.deepEqual(result, { rejected: true, id: "new-user" });
      } else if (scenario === "no-locks-logout") {
        const result = await h.page.evaluate(async () => {
          const { BrowserOAuthCredentialRepo } =
            await import("/src/auth/browserOAuthCredentialRepo.ts");
          localStorage.setItem("oauth:active_provider", "zai");
          localStorage.setItem("pixcodejwttoken", "old-jwt");
          localStorage.setItem("oauth:zai:access_token", "old-access");
          localStorage.setItem(
            "oauth:zai:user_info",
            JSON.stringify({ user_id: "old-user", name: "Old" }),
          );
          Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
          Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
          const repo = new BrowserOAuthCredentialRepo();
          const before = repo.loadCachedSession()?.id;
          await repo.clearSession();
          await repo.finishLoginAttempt("missing");
          return { before, after: repo.loadCachedSession() };
        });
        assert.deepEqual(result, { before: "old-user", after: null });
      } else {
        if (scenario === "foreign-subject")
          await h.context.route("**/api/v1/oauth/cli/poll/*", (route) =>
            route.fulfill({
              json: {
                code: 0,
                data: h.flows[0]?.ready
                  ? {
                      status: "ready",
                      token: "e2e-jwt",
                      user: { id: "upstream", username: "Bad", displayName: "Bad" },
                    }
                  : { status: "pending" },
              },
            }),
          );
        const callbackErrorTitle = h.page.getByRole("heading", { name: "登录失败", exact: true });
        if (scenario === "cancel" || scenario === "share-cancel") {
          // Cancel before jump: Cancel when init does not return, the page will not jump, and neither pending nor attempt will remain.
          // share-cancel covers the sharing entrance: the entrance must hand over the cancellation signal to the login service, otherwise init will still jump after returning.
          await h.page.getByTestId("regional-login-submit").click();
          await assertEventually(() => h.flows.length === 1);
          await h.page.getByTestId("regional-login-cancel").click();
          releaseInit();
          await h.page.waitForFunction(
            () => localStorage.getItem("oauth:browser_login_attempt") === null,
          );
          assert.equal(new URL(h.page.url()).origin, origin);
          assert.equal(
            await h.page.evaluate(() => localStorage.getItem("oauth_pending_logins")),
            null,
          );
          assert.equal(await readSession(h.page), null);
          await h.page.getByTestId("regional-login-submit").waitFor({ state: "visible" });
        } else if (scenario === "share-retry") {
          // Authorization of the sharing page is denied: the backend is not called; "log in again" returns to the original sharing page, not /share without a sharing code.
          const redirect = await clickAuthorize(h);
          await returnFromAuthorize(h.page, redirect, h.flows[0], { error: "access_denied" });
          const retry = h.page.getByRole("button", {
            name: /^(重新登录|Sign In Again|Try again)$/,
          });
          await retry.waitFor();
          assert.deepEqual(h.callbacks, []);
          await retry.click();
          await h.page.getByTestId("regional-login-submit").waitFor();
          assert.equal(h.page.url(), `${origin}${SHARE_PATH}`);
          assert.equal(
            await h.page.evaluate(() => localStorage.getItem("oauth_pending_logins")),
            null,
          );
        } else if (scenario === "unknown-state") {
          // Server state that does not belong to any pending: Failure by CSRF, backend callback is not called.
          await h.page.goto(`${origin}/remote/v4?code=code-x&state=0123456789abcdef`);
          await callbackErrorTitle.waitFor();
          assert.deepEqual(h.callbacks, []);
          assert.equal(await readSession(h.page), null);
        } else {
          const redirect = await clickAuthorize(h);
          if (scenario === "superseded") {
            // During the jump, other tags log in to a new session: the old flow callback must not be overwritten.
            const other = await h.context.newPage();
            await other.goto(`${origin}/remote/v4`);
            await other.evaluate(() => {
              localStorage.setItem(
                "oauth:browser_session",
                JSON.stringify({
                  version: 1,
                  provider: "zai_cn",
                  userInfo: { id: "new-user", username: "New", displayName: "New" },
                  pixcodeJwtToken: "e2e-jwt",
                  revision: "newer",
                }),
              );
            });
            await returnFromAuthorize(h.page, redirect, h.flows[0]);
            await callbackErrorTitle.waitFor();
            assert.deepEqual(h.callbacks, []);
            assert.equal((await readSession(h.page)).revision, "newer");
            assert.equal(
              await h.page.evaluate(() => localStorage.getItem("oauth:browser_login_attempt")),
              null,
            );
          } else if (scenario === "expired-retry") {
            // pending expired: do not call the backend; "log in again" to return to the original address of the originating page.
            // The current page is stopped at the authorized site (another origin), and the pending period is changed in the same source tag.
            const storagePage = await h.context.newPage();
            await storagePage.goto(`${origin}/remote/v4`);
            await storagePage.evaluate(() => {
              const logins = JSON.parse(localStorage.getItem("oauth_pending_logins"));
              for (const login of logins) login.regional.deadline = Date.now() - 1;
              localStorage.setItem("oauth_pending_logins", JSON.stringify(logins));
            });
            await storagePage.close();
            await returnFromAuthorize(h.page, redirect, h.flows[0]);
            await callbackErrorTitle.waitFor();
            assert.deepEqual(h.callbacks, []);
            await h.page.getByRole("button", { name: "重新登录", exact: true }).click();
            await h.page.getByTestId("regional-login-submit").waitFor();
            assert.equal(h.page.url(), `${origin}/remote/v4`);
          } else if (scenario === "foreign-subject") {
            await returnFromAuthorize(h.page, redirect, h.flows[0]);
            await callbackErrorTitle.waitFor();
            assert.equal(await readSession(h.page), null);
          } else {
            // no-popup / clock-skew: callback for the same tab; other-tab-callback: callback falls on a new tab from the same source.
            const callbackPage =
              scenario === "other-tab-callback" ? await h.context.newPage() : h.page;
            await returnFromAuthorize(callbackPage, redirect, h.flows[0]);
            await callbackPage.getByRole("heading", { name: "选择电脑", exact: true }).waitFor();
            assert.equal(h.callbacks.length, 1);
            const session = await readSession(callbackPage);
            assert.equal(session.pixcodeJwtToken, "e2e-jwt");
            assert.equal(session.userInfo.id, "e2e-user");
            // Pending is deleted immediately after being taken out, and poll credentials are not left behind.
            assert.equal(
              await callbackPage.evaluate(() => localStorage.getItem("oauth_pending_logins")),
              null,
            );
            assert.deepEqual(h.errors, []);
          }
        }
      }
      results.push({ name: scenario, result: "passed" });
    } catch (error) {
      await h.page.screenshot({ path: resolve(artifacts, `${scenario}-failed.png`) });
      await writeFile(
        resolve(artifacts, `${scenario}-failed.txt`),
        await h.page.locator("body").innerText(),
      );
      throw error;
    } finally {
      await h.context.close();
    }
  }
  await writeFile(resolve(artifacts, "results.json"), JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
