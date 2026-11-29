import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { BrowserContext, ConsoleMessage, Page, Request } from "playwright-core";
import { WEB_REMOTE_CONTROL_FIXTURE_CREDENTIALS } from "#e2e/helpers/web-remote-control-session-events-fixture";

/** Desktop synthetic accounts do not automatically enter new browser contexts; login prefixes are only filled for enabled loopback fixtures. */
export async function seedMobileFixtureLogin(context: BrowserContext): Promise<void> {
  const endpoint = process.env.PIXCODE_E2E_REMOTE_AUTH_GATE_URL;
  if (!endpoint || !["127.0.0.1", "localhost", "[::1]"].includes(new URL(endpoint).hostname))
    return;
  await context.addInitScript((credentials) => {
    if (!location.protocol.startsWith("http")) return;
    for (const [key, value] of Object.entries(credentials)) localStorage.setItem(key, value);
  }, WEB_REMOTE_CONTROL_FIXTURE_CREDENTIALS);
}

function publicUrl(value: string): string {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return "<invalid-url>";
  }
}

/** Pairing parameters remain in memory only; error, console, and page text cannot carry them into diagnostic logging. */
export function redactMobileDiagnosticText(text: string, pairingUrl: string): string {
  const url = new URL(pairingUrl);
  const values = [
    ...url.searchParams.values(),
    ...new URLSearchParams(url.hash.slice(1)).values(),
    url.hash.slice(1),
  ];
  let result = text.split(pairingUrl).join(publicUrl(pairingUrl));
  for (const value of values) {
    if (value.length < 4) continue;
    result = result.split(value).join("<REDACTED>");
  }
  return result.replace(/https?:\/\/[^\s"'<>]+/gu, publicUrl);
}

/** Keep the real mobile page pairing link and save the failure scene before closing the Playwright context. */
export async function openMobilePairingPage(
  page: Page,
  pairingUrl: string,
  options: { artifactDir: string; caseMarker: string; phase: string; readySelector: string },
): Promise<void> {
  const redact = (value: string) => redactMobileDiagnosticText(value, pairingUrl);
  const failures: string[] = [];
  const record = (value: string) => {
    if (failures.length < 50) failures.push(redact(value));
  };
  const onConsole = (message: ConsoleMessage) => {
    if (message.type() === "error") record(message.text());
  };
  const onPageError = (error: Error) => record(error.message);
  const onRequestFailed = (request: Request) =>
    record(`${publicUrl(request.url())}: ${request.failure()?.errorText ?? "request failed"}`);
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  page.on("requestfailed", onRequestFailed);
  try {
    // Reason for repair: Vite cold start on Windows converts the entire remote entry dependency on demand for the first time. The actual measurement of domcontentloaded can reach ~57s (hot cache is only ~11s).
    // The old 45s timeout fails stably under cold cache; when it is relaxed to 120s, it is still based on the actual page loading, without a fixed wait.
    await page.goto(pairingUrl, { waitUntil: "domcontentloaded", timeout: 120_000 });
    // The new homepage has displayed shared projects/tasks, and the old "Connected" copy will no longer be rendered; you must wait for the real content specified by the caller.
    // The mobile phone connection status of the Desktop is still independently checked by each case, and an empty sidebar cannot be used as evidence of successful pairing.
    const connected = page.locator(options.readySelector);
    const onboarding = page.getByTestId("onboarding-page");
    // The isolated test account may not have completed booting yet; initialization is completed through a true "three-step skip".
    // Just clicking Close will not save the record, and the boot will cover the session again when the bridge is restored and re-rooted.
    await connected.or(onboarding).first().waitFor({ timeout: 60_000 });
    if (await onboarding.isVisible()) {
      for (const step of [1, 2, 3]) {
        await onboarding
          .locator('li[aria-current="step"]')
          .filter({ hasText: `${step}.` })
          .waitFor();
        // zh-CN locale copy: the onboarding button matchers accept the localized zh-CN text.
        await onboarding.getByRole("button", { name: /^(跳过|Skip)$/u }).click();
      }
      // Source Host does not necessarily provide a boot record channel; exit normally when preferences are still visible after saving.
      // Let the remote control use case only rely on the saved initialization preferences and not rely on the availability of the boot record channel.
      await page.waitForFunction(() => {
        const onboarding = document.querySelector('[data-testid="onboarding-page"]');
        return (
          !onboarding ||
          Array.from(onboarding.querySelectorAll("button")).some(
            (button) =>
              /^(开始使用|Get started)$/u.test(button.textContent?.trim() ?? "") &&
              !button.disabled,
          )
        );
      });
      if (await onboarding.isVisible()) {
        const saveError = onboarding.getByRole("alert");
        if (await saveError.isVisible()) {
          throw new Error(
            `Failed to save onboarding preferences: ${await saveError.textContent()}`,
          );
        }
        await onboarding.getByRole("button", { name: /退出引导|Exit onboarding/u }).click();
      }
      await onboarding.waitFor({ state: "hidden", timeout: 30_000 });
    }
    await connected.waitFor({ timeout: 60_000 });
  } catch (error) {
    const prefix = resolve(
      options.artifactDir,
      `mobile-${options.phase.replace(/[^a-z0-9-]/giu, "-")}`,
    );
    try {
      await mkdir(options.artifactDir, { recursive: true });
      const snapshot = await page.evaluate(() => ({
        title: document.title,
        text: (document.body?.innerText ?? "").slice(0, 6000),
        testIds: Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).map(
          (node) => node.dataset.testid,
        ),
        scripts: Array.from(document.scripts)
          .map((node) => node.src)
          .filter(Boolean),
      }));
      await writeFile(
        `${prefix}.json`,
        JSON.stringify(
          {
            url: publicUrl(page.url()),
            ...snapshot,
            text: redact(snapshot.text),
            scripts: snapshot.scripts.map(publicUrl),
            failures,
          },
          null,
          2,
        ),
      );
      await page.screenshot({ path: `${prefix}.png`, fullPage: true });
    } catch (captureError) {
      record(`Diagnostics capture failed: ${String(captureError)}`);
    }
    throw new Error(
      `${options.caseMarker}: phone pairing failed; ${redact(String(error))}; ${failures.join(" | ")}`,
    );
  } finally {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
    page.off("requestfailed", onRequestFailed);
  }
}
