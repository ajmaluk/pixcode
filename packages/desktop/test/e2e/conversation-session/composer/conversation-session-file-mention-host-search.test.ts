import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import {
  getE2EAppDataPaths,
  setInputValueByTestIdDom,
  switchToNewestWindow,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";

const marker = "E2E_MFH01_HOST_SEARCH";
const root = join(getE2EAppDataPaths().workspace, ".pixcode-e2e", "file-mention-host-search");

describe("MFH01: @file candidate queried by Host", () => {
  before(async () => {
    await mkdir(root, { recursive: true });
    await writeFile(join(root, `${marker}.ts`), "export const marker = true;\n");
    // A cold start may first connect to the transition window; after switching to the product window, exit the first boot of the isolated user directory.
    await browser.waitUntil(
      async () => {
        await switchToNewestWindow();
        return (
          (await $('[data-testid="onboarding-page"]').isDisplayed()) ||
          (await $(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`).isDisplayed())
        );
      },
      { timeout: 30000, timeoutMsg: "First-run guide or Composer did not appear" },
    );
    if (await $('[data-testid="onboarding-page"]').isDisplayed()) {
      await browser.keys("Escape");
    }
    await waitForDefaultWorkspaceReady(30000);
    // Reason: The file was created in an isolated project, and the launch page global draft does not guarantee that the project is selected.
    await startDraftFromProject(getE2EAppDataPaths().workspace);
  });
  after(async () => {
    await rm(root, { recursive: true, force: true });
    await browser.electron.restoreAllMocks();
  });
  it("Keywords to find the actual file and insert mention, enter to continue responding", async () => {
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, `@${marker}`, {
      stabilizeLexicalCaretAtEnd: true,
    });
    // Host identifies candidates with absolute paths; relative paths are only for display and cannot be used as option identities.
    const optionId = `file:${join(root, `${marker}.ts`)}`;
    const option = await $(`[data-option-id=${JSON.stringify(optionId)}]`);
    await option.waitForDisplayed({ timeout: 30000 });
    await option.click();
    const input = await $(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`);
    await expect(input).toHaveText(expect.stringContaining(`${marker}.ts`));
    await input.click();
    await browser.keys("continue typing");
    await expect(input).toHaveText(expect.stringContaining("continue typing"));
  });
});
