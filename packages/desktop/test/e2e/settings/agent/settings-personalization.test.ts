import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_PERSONALIZATION_CANCEL,
  TID_SETTINGS_PERSONALIZATION_EDITOR,
  TID_SETTINGS_PERSONALIZATION_SAVE,
  TID_SETTINGS_PERSONALIZATION_SIZE_HINT,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { sel } from "#e2e/helpers/selectors";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

const PERSONALIZATION_INSTRUCTIONS =
  "E2E_PZ_INSTRUCTIONS Always reply in Chinese and give the conclusion first.";

/** The personalized edited file is Agent read ~/.pixcode/AGENTS.md;e2e of HOME The quarantine directory has been pointed to. */
function personalizationAgentsFile(): string {
  return join(getE2EAppDataPaths().storageRoot, "AGENTS.md");
}

async function readAgentsFile(): Promise<string | null> {
  try {
    return await readFile(personalizationAgentsFile(), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/**
 * Use the test process to hold the file lock of AGENTS.md by itself (the owner pid is alive and the host cannot recycle it),
 * Let the desktop Host's saveUserInstructions block until the lock times out (default 8s) and then fail.
 * Used to construct a deterministic sequence of "save in-flight → partition partition → write failure".
 */
async function holdAgentsFileLock(): Promise<() => Promise<void>> {
  const lockDir = `${personalizationAgentsFile()}.lock`;
  await mkdir(lockDir);
  await writeFile(
    join(lockDir, "owner-e2e-holder.json"),
    `${JSON.stringify({ pid: process.pid, createdAt: Date.now(), token: "e2e-holder" })}\n`,
  );
  return async () => {
    await rm(lockDir, { recursive: true, force: true });
  };
}

async function openSettingsSection(sectionId: string) {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 15000 });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, sectionId), {
    timeout: 15000,
    timeoutMsg: `Settings page did not show the section entry: ${sectionId}`,
  });
}

describe("Settings page personalization (custom instructions) E2E", () => {
  before(async () => {
    await rm(personalizationAgentsFile(), { force: true });
  });

  after(async () => {
    await clearAppData();
  });

  beforeEach(async () => {
    // The previous use case may stop at the settings page, and first turn off the occlusion layer before entering this use case.
    const back = $(sel(TID_SETTINGS_BACK_BUTTON));
    if (await back.isDisplayed()) await back.click();
    await prepareV4ConversationE2E({ skipProvider: true });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
  });

  it('PZ-00: Personalization is the first item in the "Agent Capabilities" group', async () => {
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 15000 });
    await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });

    const groupSections = await browser.execute(() => {
      const group = document.querySelector(
        '[aria-labelledby="settings-sidebar-group-agentCapabilities"]',
      );
      if (!group) return null;
      return Array.from(group.querySelectorAll<HTMLElement>("[data-settings-section-nav]")).map(
        (item) => item.dataset.settingsSectionNav ?? "",
      );
    });
    expect(groupSections).not.toBeNull();
    expect(groupSections?.[0]).toBe("personalization");
    expect(groupSections).toContain("memory");
  });

  it("PZ-01: Click Personalization to go directly to the editor, save and download AGENTS.md", async () => {
    await openSettingsSection("personalization");

    const editor = $(sel(TID_SETTINGS_PERSONALIZATION_EDITOR));
    await editor.waitForDisplayed({
      timeout: 15000,
      timeoutMsg: "Clicking the personalization section did not open the editor directly",
    });
    // Single-layer interaction: The editor is directly placed in the content area without going through any secondary entrance.
    expect(await readAgentsFile()).toBeNull();
    expect(await editor.getValue()).toBe("");
    expect(await editor.getAttribute("placeholder")).toMatch(
      // zh-CN locale copy: the entry matcher accepts the localized zh-CN text.
      /添加自定义指令|Add custom instructions/u,
    );
    await editor.setValue(PERSONALIZATION_INSTRUCTIONS);
    expect(await readAgentsFile()).toBeNull();
    await clickTestIdByDom(TID_SETTINGS_PERSONALIZATION_SAVE, {
      timeout: 15000,
      timeoutMsg: "Personalization save button did not appear",
    });
    await browser.waitUntil(async () => (await readAgentsFile()) === PERSONALIZATION_INSTRUCTIONS, {
      timeout: 15000,
      timeoutMsg: "Saving did not write the content to ~/.pixcode/AGENTS.md",
    });
  });

  it("PZ-02: The file is the only source of truth, re-enter the echo and cancel discarding modifications", async () => {
    const seeded = "E2E_PZ_SEEDED echo check";
    await writeFile(personalizationAgentsFile(), seeded);

    await openSettingsSection("personalization");
    const editor = $(sel(TID_SETTINGS_PERSONALIZATION_EDITOR));
    await editor.waitForDisplayed({ timeout: 15000 });
    await browser.waitUntil(async () => (await editor.getValue()) === seeded, {
      timeout: 15000,
      timeoutMsg: "The existing AGENTS.md content was not echoed after entering the section",
    });

    // Save/cancel is not available if it has not been modified.
    expect(await $(sel(TID_SETTINGS_PERSONALIZATION_SAVE)).isEnabled()).toBe(false);
    expect(await $(sel(TID_SETTINGS_PERSONALIZATION_CANCEL)).isEnabled()).toBe(false);

    // Cancel discard changes: the editor returns to baseline and the file remains unchanged.
    await editor.setValue("E2E_PZ_DISCARDED");
    await clickTestIdByDom(TID_SETTINGS_PERSONALIZATION_CANCEL, { timeout: 15000 });
    await browser.waitUntil(async () => (await editor.getValue()) === seeded, {
      timeout: 15000,
      timeoutMsg: "Cancel did not restore the saved content",
    });
    expect(await readAgentsFile()).toBe(seeded);

    // Switch away and back again, the content still comes from the file.
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "general"), { timeout: 15000 });
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "personalization"), {
      timeout: 15000,
    });
    await editor.waitForDisplayed({ timeout: 15000 });
    await browser.waitUntil(async () => (await editor.getValue()) === seeded, {
      timeout: 15000,
      timeoutMsg: "Re-entering the section did not echo the AGENTS.md content",
    });
  });

  it("PZ-03: The file contents are cleared after clearing and saving.", async () => {
    await writeFile(personalizationAgentsFile(), "E2E_PZ_TO_CLEAR");

    await openSettingsSection("personalization");
    const editor = $(sel(TID_SETTINGS_PERSONALIZATION_EDITOR));
    await editor.waitForDisplayed({ timeout: 15000 });
    await browser.waitUntil(async () => (await editor.getValue()) === "E2E_PZ_TO_CLEAR", {
      timeout: 15000,
    });

    // SetValue("") cannot be used: the clear path of chromedriver does not trigger the input event visible to React.
    // The draft of the controlled component is not updated, and dirty gate control does not allow it to be saved. Use real keyboard to select all and delete.
    await editor.click();
    await browser.keys([process.platform === "darwin" ? "Meta" : "Control", "a"]);
    await browser.keys("Backspace");
    await clickTestIdByDom(TID_SETTINGS_PERSONALIZATION_SAVE, { timeout: 15000 });
    await browser.waitUntil(async () => (await readAgentsFile()) === "", {
      timeout: 15000,
      timeoutMsg: "AGENTS.md was not cleared after saving empty content",
    });
  });

  it("PZ-04: Content that exceeds the Agent's reading limit (100KB) is blocked from being saved and prompted.", async () => {
    await writeFile(personalizationAgentsFile(), "E2E_PZ_SIZE_BASE");

    await openSettingsSection("personalization");
    const editor = $(sel(TID_SETTINGS_PERSONALIZATION_EDITOR));
    await editor.waitForDisplayed({ timeout: 15000 });
    await browser.waitUntil(async () => (await editor.getValue()) === "E2E_PZ_SIZE_BASE", {
      timeout: 15000,
    });

    // Agent can only read the first 100KB (UTF-8 bytes); over-limit content must be blocked by the UI and cannot be silently truncated after successful saving.
    // 128KB text will time out when using chromedriver's element/value; use native value setter + instead
    // Input event injection is perceptible to React controlled components and completed instantaneously.
    const oversized = `${"z".repeat(50 * 1024)}${"\u4e2d".repeat(25 * 1025)}`;
    await browser.execute(
      (editorTestId: string, text: string) => {
        const textarea = document.querySelector<HTMLTextAreaElement>(
          `[data-testid="${editorTestId}"]`,
        )!;
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLTextAreaElement.prototype,
          "value",
        )!.set!;
        setter.call(textarea, text);
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
      },
      TID_SETTINGS_PERSONALIZATION_EDITOR,
      oversized,
    );
    await $(sel(TID_SETTINGS_PERSONALIZATION_SIZE_HINT)).waitForDisplayed({
      timeout: 15000,
      timeoutMsg: "The over-limit notice did not appear",
    });
    // The save button is unavailable when the limit is exceeded, and the file retains its baseline content.
    expect(await $(sel(TID_SETTINGS_PERSONALIZATION_SAVE)).isEnabled()).toBe(false);
    expect(await readAgentsFile()).toBe("E2E_PZ_SIZE_BASE");

    // It can be saved and restored after deletion within the limit.
    await editor.click();
    await browser.keys([process.platform === "darwin" ? "Meta" : "Control", "a"]);
    await browser.keys("Backspace");
    await editor.setValue("E2E_PZ_SIZE_OK");
    await clickTestIdByDom(TID_SETTINGS_PERSONALIZATION_SAVE, { timeout: 15000 });
    await browser.waitUntil(async () => (await readAgentsFile()) === "E2E_PZ_SIZE_OK", {
      timeout: 15000,
      timeoutMsg: "Saving was not re-enabled after returning within the limit",
    });
  });

  it("PZ-05: Unsaved draft survives cross-partition switch", async () => {
    await writeFile(personalizationAgentsFile(), "E2E_PZ5_BASE");

    await openSettingsSection("personalization");
    const editor = $(sel(TID_SETTINGS_PERSONALIZATION_EDITOR));
    await editor.waitForDisplayed({ timeout: 15000 });
    await browser.waitUntil(async () => (await editor.getValue()) === "E2E_PZ5_BASE", {
      timeout: 15000,
    });

    await editor.setValue("E2E_PZ5_DRAFT");
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "general"), { timeout: 15000 });
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "personalization"), {
      timeout: 15000,
    });
    await editor.waitForDisplayed({ timeout: 15000 });
    await browser.waitUntil(async () => (await editor.getValue()) === "E2E_PZ5_DRAFT", {
      timeout: 15000,
      timeoutMsg: "The unsaved draft did not survive switching away and back",
    });
    // The draft just survives and is not automatically written to the file.
    expect(await readAgentsFile()).toBe("E2E_PZ5_BASE");
  });

  it("PZ-06: After the partition is removed during saving and writing fails, the draft can still be restored and retried.", async function () {
    this.timeout(60000);
    await writeFile(personalizationAgentsFile(), "E2E_PZ6_BASE");

    await openSettingsSection("personalization");
    const editor = $(sel(TID_SETTINGS_PERSONALIZATION_EDITOR));
    await editor.waitForDisplayed({ timeout: 15000 });
    await browser.waitUntil(async () => (await editor.getValue()) === "E2E_PZ6_BASE", {
      timeout: 15000,
    });
    await editor.setValue("E2E_PZ6_DRAFT");

    // Holding the lock causes the host to save until timeout (default 8s); immediately cut the partition after clicking save.
    // Construct a deterministic sequence of "save in-flight → unload → write failure".
    const releaseLock = await holdAgentsFileLock();
    try {
      await clickTestIdByDom(TID_SETTINGS_PERSONALIZATION_SAVE, { timeout: 15000 });
      await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "general"), { timeout: 15000 });
      // Failure to wait for lock timeout falls to the store end of the uninstalled component (no UI to assert, according to the upper limit of timeout, etc.).
      await browser.pause(9000);
    } finally {
      await releaseLock();
    }

    // Re-enter: The draft is still there (the module-level store survives) and can be saved successfully again.
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "personalization"), {
      timeout: 15000,
    });
    await editor.waitForDisplayed({ timeout: 15000 });
    await browser.waitUntil(async () => (await editor.getValue()) === "E2E_PZ6_DRAFT", {
      timeout: 15000,
      timeoutMsg: "The draft was not restored after a save failure in the unmounted state",
    });
    await clickTestIdByDom(TID_SETTINGS_PERSONALIZATION_SAVE, { timeout: 15000 });
    await browser.waitUntil(async () => (await readAgentsFile()) === "E2E_PZ6_DRAFT", {
      timeout: 15000,
      timeoutMsg: "Retrying save on the restored draft did not persist",
    });
  });
});
