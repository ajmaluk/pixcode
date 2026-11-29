import { pinE2ELocale } from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// The Chinese copy below matches the zh-CN locale resource pinned by the test.
const START_FAILURE_TEXT = "预装工具未能启动。请重启 PixCode 后再试";

async function openDialog() {
  await $('[data-testid="workspace-help-menu-trigger"]').click();
  await $('[data-testid="workspace-help-menu-preinstalled-tools"]').click();
  await $('[data-testid="preinstalled-tools-dialog"]').waitForDisplayed();
}
async function expectStartFailure() {
  const alert = $('[data-testid="preinstalled-tools-load-failed"]');
  await alert.waitForDisplayed({
    timeout: 30000,
    timeoutMsg:
      "After the preinstall process failed to start, the dialog stayed in the loading state",
  });
  expect(await alert.getText()).toContain(START_FAILURE_TEXT);
  const dialogText = await $('[data-testid="preinstalled-tools-dialog"]').getText();
  expect(dialogText).not.toContain("正在读取…");
  expect(await $$('[data-testid="preinstalled-tools-card"]').length).toBe(0);
  expect(await $('[data-testid="preinstalled-tools-auto-install"]').isEnabled()).toBe(false);
}

describe("The pre-installation process exits before initialization (pending review)", () => {
  it("PT-30/31: The dialog box ends reading and prompts to restart, Main does not restart the process", async function () {
    this.timeout(120000);
    await prepareV4ConversationE2E();
    // The host may use English, and environment variables cannot guarantee the macOS interface language; check the Chinese copy after fixing the language.
    await pinE2ELocale("zh-CN");
    const { exitBeforeInit } = await browser.electron.execute(() => ({
      exitBeforeInit: process.env.PIXCODE_E2E_PREINSTALLED_TOOLS_EXIT_BEFORE_INIT ?? null,
    }));
    expect(exitBeforeInit).toBe("1");

    await openDialog();
    await expectStartFailure();
    // The query will only end with an error after Main has processed the child process exit; there should be no preloaded processes being repulsed at this time.
    const workerPids = await browser.electron.execute((electron) =>
      electron.app
        .getAppMetrics()
        .filter((metric) => metric.name === "pixcode-preinstalled-tools")
        .map((metric) => metric.pid),
    );
    expect(workerPids).toEqual([]);
    await browser.saveScreenshot(
      `${process.env.PIXCODE_E2E_ARTIFACT_DIR}/lop-worker-start-failure.png`,
    );

    // Close and reopen: New reads also end with errors and cannot return to continuous loading.
    await browser.keys("Escape");
    await $('[data-testid="preinstalled-tools-dialog"]').waitForDisplayed({ reverse: true });
    await openDialog();
    await expectStartFailure();
  });
});
