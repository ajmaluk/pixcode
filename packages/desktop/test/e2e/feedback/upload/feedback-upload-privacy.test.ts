import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { TID_FEEDBACK_LOGS_OPT_IN } from "@pixcode/shared/test-ids";
import {
  pinE2ELocale,
  readSettings,
  seedSettings,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import { startHelpConfigFixture } from "#e2e/helpers/help-client-config-fixture";

async function dismissInitialOnboarding() {
  const onboarding = $('[data-testid="onboarding-page"]');
  await browser.waitUntil(
    async () =>
      (await onboarding.isExisting()) ||
      // zh-CN locale copy: the Help button aria-label matcher accepts the localized zh-CN text.
      (await $('button[aria-label="Help"]').isExisting()) ||
      (await $('button[aria-label="帮助"]').isExisting()),
    { timeout: 15000 },
  );
  if (await onboarding.isDisplayed()) {
    // The current staging boot is triggered based on the local completion record; only closing the window and then refreshing it will reopen it.
    // Complete the three-step guidance of the isolated test account through the existing skip operation without changing the product implementation.
    for (let step = 0; step < 3; step += 1) {
      const before = await onboarding.getText();
      await onboarding.$("footer > button").click();
      await browser.waitUntil(
        async () => !(await onboarding.isDisplayed()) || (await onboarding.getText()) !== before,
        { timeout: 15000 },
      );
      if (!(await onboarding.isDisplayed())) break;
    }
    await onboarding.waitForDisplayed({ reverse: true, timeout: 15000 });
  }
}

describe("Feedback upload authorization (manual review)", () => {
  const screenshotDirectory = join(process.cwd(), ".e2e-artifacts", "feedback-upload-privacy");
  let settings: Awaited<ReturnType<typeof readSettings>>;
  let server: Awaited<ReturnType<typeof startHelpConfigFixture>>;
  let windowSize:
    | { width: number; height: number; minWidth: number; minHeight: number }
    | undefined;

  before(async () => {
    await mkdir(screenshotDirectory, { recursive: true });
    await dismissInitialOnboarding();
    await waitForDefaultWorkspaceReady(30000);
    settings = await readSettings();
    windowSize = await browser.electron.execute((electron) => {
      const window = electron.BrowserWindow.getAllWindows()[0]!;
      const bounds = window.getBounds();
      const [minWidth = 0, minHeight = 0] = window.getMinimumSize();
      window.setMinimumSize(360, 400);
      return { width: bounds.width, height: bounds.height, minWidth, minHeight };
    });
    server = await startHelpConfigFixture({ feedback_use_external_form: false });
  });
  after(async () => {
    await browser.keys("Escape");
    if (settings) await seedSettings(settings);
    if (windowSize)
      await browser.electron.execute((electron, size) => {
        const window = electron.BrowserWindow.getAllWindows()[0]!;
        window.setMinimumSize(size.minWidth, size.minHeight);
        window.setSize(size.width, size.height);
      }, windowSize);
    await server?.close();
  });

  for (const [locale, width, height, helpLabel, reportLabel, hint] of [
    ["en-US", 1280, 900, "Help", "Report", "On by default"],
    ["zh-CN", 430, 900, "帮助", "问题上报", "默认开启"],
  ] as const) {
    it(`FB-PRIV-01/08 / FB-DESC-01 / FB-REQ-A11Y-01: ${locale} ${width}px feedback required markers and log opt-in`, async () => {
      await seedSettings({
        locale,
        localePreference: locale,
        pixcodeEndpointOrigin: server.origin,
      });
      await browser.electron.execute(
        (electron, size) => {
          electron.BrowserWindow.getAllWindows()[0]!.setSize(size.width, size.height);
        },
        { width, height },
      );
      await browser.refresh();
      await dismissInitialOnboarding();
      await waitForDefaultWorkspaceReady(30000);
      // The aria-label of the help button follows the renderer language; writing settings will not change the loaded renderer.
      await pinE2ELocale(locale);
      const help = $(`button[aria-label="${helpLabel}"]`);
      await help.waitForDisplayed({ timeout: 10000 });
      await help.click();
      await $(`//*[@role="menuitem" and contains(.,"${reportLabel}")]`).click();
      const dialog = $('[role="dialog"]');
      await dialog.waitForDisplayed({ timeout: 10000 });
      const description = dialog.$("textarea");
      const submitButton = dialog.$(
        `button=${locale === "zh-CN" ? "提交反馈" : "Submit feedback"}`,
      );
      await expect(description).toHaveAttribute("required");
      await expect(description).toHaveAttribute("aria-required", "true");
      await expect(description).toHaveAttribute(
        "aria-label",
        locale === "zh-CN" ? "问题描述" : "Issue description",
      );
      const bugMarker = dialog.$("section h3 span[aria-hidden='true']");
      await expect(bugMarker).toHaveText("*");
      await expect(submitButton).toBeDisabled();
      const logs = $(`[data-testid="${TID_FEEDBACK_LOGS_OPT_IN}"]`);
      await expect(logs).toHaveAttribute("aria-checked", "true");
      await expect(dialog).toHaveText(expect.stringContaining(hint));
      expect(await dialog.$$("img").length).toBe(0);
      await logs.click();
      await expect(logs).toHaveAttribute("aria-checked", "false");
      await logs.click();
      await expect(logs).toHaveAttribute("aria-checked", "true");
      for (const theme of ["light", "dark"] as const) {
        await browser.execute((value) => {
          const actions = (
            window as typeof window & { __testActions?: { setTheme?: (theme: string) => void } }
          ).__testActions;
          if (!actions?.setTheme) throw new Error("Missing theme test action");
          actions.setTheme(value);
        }, theme);
        await expect(bugMarker).toBeDisplayed();
        await logs.scrollIntoView();
        await expect(logs).toBeDisplayed();
        await browser.saveScreenshot(
          join(screenshotDirectory, `pixcode-feedback-${locale}-${theme}.png`),
        );
      }
      await browser.keys("Escape");
      await help.click();
      const requestLabel = locale === "zh-CN" ? "给产品提需求" : "Request a feature";
      await $(`//*[@role="menuitem" and contains(.,"${requestLabel}")]`).click();
      await dialog.waitForDisplayed({ timeout: 10000 });
      const requiredMarkers = await dialog.$$("section h3 span");
      expect(requiredMarkers.length).toBe(2);
      for (const marker of requiredMarkers) {
        await expect(marker).toHaveText("*");
        await expect(marker).toHaveAttribute("aria-hidden", "true");
      }
      const requestFields = await dialog.$$("textarea");
      expect(requestFields.length).toBe(2);
      const fieldLabels =
        locale === "zh-CN"
          ? ["需求描述", "期望的解决方案"]
          : ["Request description", "Expected solution"];
      for await (const [index, field] of requestFields.entries()) {
        await expect(field).toHaveAttribute("required");
        await expect(field).toHaveAttribute("aria-required", "true");
        await expect(field).toHaveAttribute("aria-label", fieldLabels[index]);
      }
      await expect(
        dialog.$(`button=${locale === "zh-CN" ? "提交需求" : "Submit request"}`),
      ).toBeDisabled();
      for (const theme of ["light", "dark"] as const) {
        await browser.execute((value) => {
          const actions = (
            window as typeof window & { __testActions?: { setTheme?: (theme: string) => void } }
          ).__testActions;
          if (!actions?.setTheme) throw new Error("Missing theme test action");
          actions.setTheme(value);
        }, theme);
        for (const marker of requiredMarkers) await expect(marker).toBeDisplayed();
        await browser.saveScreenshot(
          join(screenshotDirectory, `pixcode-feature-request-${locale}-${theme}.png`),
        );
      }
      await browser.keys("Escape");
    });
  }
});

// Browser fixtures are packaged separately by esbuild and do not inject product store declarations into WDIO's Window type.
declare global {
  interface Window {
    feedbackSubmitFixture?: {
      failNextCreate(): void;
      restore(jobId: string): void;
      snapshot(): {
        calls: { create: number; prepare: number; upload: string[]; cleanup: number };
        createInputs: Array<Record<string, unknown>>;
        jobs: Array<{ id: string; status: string; includeLogs?: boolean }>;
      };
    };
  }
}

describe("FB-PRIV-02: Feedback form to log service boundary", () => {
  let server: Awaited<ReturnType<typeof startHelpConfigFixture>>;
  let mainHandle: string;
  let windowId: number;

  before(async () => {
    // Locate the warehouse root directory according to the current spec, otherwise the test page will search for the entry and tsconfig from outside the warehouse.
    const root = resolve(import.meta.dirname, "../../../../../..");
    const bundle = await build({
      entryPoints: [resolve(root, "packages/desktop/test/e2e/helpers/feedback-submit-fixture.js")],
      bundle: true,
      write: false,
      platform: "browser",
      format: "iife",
      alias: { "@": resolve(root, "packages/ui/src") },
      define: { "import.meta.env": "{}", "process.env.NODE_ENV": '"test"' },
      tsconfig: resolve(root, "packages/ui/tsconfig.json"),
    });
    // The script of the fixture page is executed synchronously in the head; wait until the DOM is ready before mounting the real form.
    server = await startHelpConfigFixture(
      {},
      `
      window.addEventListener("error", (event) => {
        document.documentElement.dataset.fixtureError = event.message;
      });
      window.addEventListener("DOMContentLoaded", () => { ${bundle.outputFiles[0]!.text} });
    `,
    );
    mainHandle = await browser.getWindowHandle();
    const existing = await browser.getWindowHandles();
    windowId = await browser.electron.execute(async (electron, url) => {
      const win = new electron.BrowserWindow({
        width: 1000,
        height: 900,
        show: false,
        // Hidden windows also keep callback timing stable, preventing Chromium background throttling from affecting form completion callbacks.
        webPreferences: { sandbox: true, nodeIntegration: false, backgroundThrottling: false },
      });
      await win.loadURL(url);
      return win.id;
    }, server.origin);
    await browser.waitUntil(
      async () => (await browser.getWindowHandles()).length > existing.length,
    );
    const handle = (await browser.getWindowHandles()).find((item) => !existing.includes(item))!;
    await browser.switchToWindow(handle);
  });
  after(async () => {
    if (windowId)
      await browser.electron.execute(
        (electron, id) => electron.BrowserWindow.fromId(id)?.destroy(),
        windowId,
      );
    if (mainHandle) await browser.switchToWindow(mainHandle);
    await server?.close();
  });

  const snapshot = () => browser.execute(() => window.feedbackSubmitFixture!.snapshot());
  const submit = async () => {
    const previousJobs = (await snapshot()).jobs.length;
    await $("button=Submit feedback").click();
    await browser.waitUntil(
      async () => {
        const jobs = (await snapshot()).jobs;
        return jobs.length > previousJobs && ["success", "error"].includes(jobs.at(-1)!.status);
      },
      { timeout: 10000 },
    );
  };

  for (const kind of ["ssh", "wsl", "docker"] as const) {
    for (const includeLogs of [true, false]) {
      const caseId = includeLogs ? "FB-REMOTE-LOG-01" : "FB-REMOTE-LOG-02";
      it(`${caseId}: ${kind} connection feedback ${includeLogs ? "uploads logs by default" : "allows opting out of logs"}`, async () => {
        await browser.url(`${server.origin}/#remoteKind=${kind}`);
        await browser.refresh();
        const openConnectionFeedback = async () => {
          const feedback = $("button=Feedback");
          await feedback.waitForDisplayed({ timeout: 10000 });
          await feedback.click();
          const logs = $(`[data-testid="${TID_FEEDBACK_LOGS_OPT_IN}"]`);
          await expect(logs).toHaveAttribute("aria-checked", "true");
          return logs;
        };
        const logs = await openConnectionFeedback();
        await expect($("textarea")).toHaveValue(
          expect.stringContaining("E2E_REMOTE_CONNECTION_LOG"),
        );
        if (!includeLogs) {
          await logs.click();
          await expect(logs).toHaveAttribute("aria-checked", "false");
        }
        await submit();
        const result = await snapshot();
        expect(result.jobs.at(-1)).toMatchObject({ status: "success", includeLogs });
        expect(result.createInputs).toHaveLength(1);
        expect(result.createInputs[0]).toMatchObject({
          title: "An error occurred during remote connection. Please help investigate.",
          description: expect.stringContaining("E2E_REMOTE_CONNECTION_LOG"),
          type: "bug",
        });
        expect(result.createInputs[0]!.description).toContain("E2E_REMOTE_FEEDBACK_FAILED");
        expect(result.calls).toEqual({
          create: 1,
          prepare: includeLogs ? 1 : 0,
          upload: includeLogs ? ["log"] : [],
          cleanup: includeLogs ? 1 : 0,
        });
        if (!includeLogs) await openConnectionFeedback();
      });
    }
  }

  it("FB-DESC-02: Empty description does not call the service, valid description can be submitted", async () => {
    await browser.url(server.origin);
    const description = $("textarea");
    await description.waitForDisplayed({ timeout: 10000 });
    const submitButton = $("button=Submit feedback");
    await expect(description).toHaveAttribute("required");
    await expect(submitButton).toBeDisabled();
    await description.setValue("   ");
    await expect(submitButton).toBeDisabled();
    expect((await snapshot()).calls).toEqual({ create: 0, prepare: 0, upload: [], cleanup: 0 });
    await description.setValue("E2E_FEEDBACK_REQUIRED_DESCRIPTION");
    await expect(submitButton).toBeEnabled();
    // WebDriver clearValue is not guaranteed to trigger React's input; clearing is verified by the actual backspace event.
    await description.setValue(" ");
    await browser.keys("Backspace");
    await expect(description).toHaveValue("");
    await expect(submitButton).toBeDisabled();
    expect((await snapshot()).calls).toEqual({ create: 0, prepare: 0, upload: [], cleanup: 0 });
    await description.setValue("E2E_FEEDBACK_REQUIRED_DESCRIPTION");
    await submit();
    const result = await snapshot();
    expect(result.createInputs).toHaveLength(1);
    expect(result.createInputs[0]).toMatchObject({
      title: "E2E_FEEDBACK_REQUIRED_DESCRIPTION",
      description: expect.stringContaining("E2E_FEEDBACK_REQUIRED_DESCRIPTION"),
    });
  });

  for (const [name, includeLogs, restore] of [
    ["default submission", true, false],
    ["submission after opting out", false, false],
    ["background job retry with logs enabled", true, true],
    ["background job retry after opting out of logs", false, true],
  ] as const) {
    it(`${name}: verifies the actual archive/upload calls`, async () => {
      await browser.refresh();
      const logs = $(`[data-testid="${TID_FEEDBACK_LOGS_OPT_IN}"]`);
      await browser.waitUntil(
        async () => {
          const error = await browser.execute(() => document.documentElement.dataset.fixtureError);
          if (error) throw new Error(`Feedback fixture failed: ${error}`);
          return logs.isExisting();
        },
        { timeout: 10000 },
      );
      await expect(logs).toHaveAttribute("aria-checked", "true");
      await $("textarea").setValue("E2E_FEEDBACK_LOG_CHOICE");
      if (!includeLogs) await logs.click();
      if (restore) {
        await browser.execute(() => window.feedbackSubmitFixture!.failNextCreate());
        await submit();
        const failed = await snapshot();
        expect(failed.jobs[0]).toMatchObject({ status: "error", includeLogs });
        expect(failed.calls).toEqual({ create: 1, prepare: 0, upload: [], cleanup: 0 });
        await browser.execute(
          (id) => window.feedbackSubmitFixture!.restore(id),
          failed.jobs[0]!.id,
        );
        await expect($("textarea")).toHaveValue("E2E_FEEDBACK_LOG_CHOICE");
        await expect(logs).toHaveAttribute("aria-checked", String(includeLogs));
      }
      await submit();
      const result = await snapshot();
      expect(result.jobs.at(-1)).toMatchObject({ status: "success", includeLogs });
      expect(result.createInputs).toHaveLength(restore ? 2 : 1);
      for (const input of result.createInputs) {
        expect(input).toMatchObject({
          title: "E2E_FEEDBACK_LOG_CHOICE",
          description: expect.stringContaining("E2E_FEEDBACK_LOG_CHOICE"),
          type: "bug",
        });
      }
      if (restore) expect(result.createInputs[1]).toEqual(result.createInputs[0]);
      expect(result.calls).toEqual({
        create: restore ? 2 : 1,
        prepare: includeLogs ? 1 : 0,
        upload: includeLogs ? ["log"] : [],
        cleanup: includeLogs ? 1 : 0,
      });
    });
  }
});
