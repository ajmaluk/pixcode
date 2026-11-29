import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  pinE2ELocale,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import { dismissOccupationOnboarding } from "#e2e/helpers/occupation-onboarding";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// DSYNC-16: The migration entry is moved to the data synchronization page (docs/remote/data-sync.md "Migration Entry").
// Only the local desktop is used, no remote device is required.
const CASE_MARKER = "E2E_DSYNC_16_MIGRATION_ENTRY";

async function readMigrationDialog() {
  return await browser.execute(() => {
    const dialog = document.querySelector<HTMLElement>(
      '[data-testid="onboarding-migration-dialog"]',
    );
    const footerButtons = dialog
      ? [...dialog.querySelectorAll<HTMLButtonElement>("button")]
          .map((button) => button.textContent?.trim() ?? "")
          .filter((text) => text.length > 0)
      : [];
    return {
      open: Boolean(dialog),
      step: dialog?.dataset.wizardStep ?? null,
      text: dialog?.textContent ?? "",
      buttons: footerButtons,
      hasCancel: Boolean(dialog?.querySelector('[data-testid="onboarding-wizard-cancel"]')),
    };
  });
}

const SKILL_NAME = "e2e-dsync16-skill";

async function readWorkspaceTabState() {
  return await browser.execute(() => {
    const store = (
      window as Window & {
        __pixcodeTabStoreE2E?: {
          getState(): {
            tabs: Array<{ id: string; kind: string }>;
            activeWorkspacePath: string | null;
          };
        };
      }
    ).__pixcodeTabStoreE2E;
    const state = store?.getState();
    return {
      workspaceTabCount: state?.tabs.filter((tab) => tab.kind === "workspace").length ?? -1,
      activeWorkspacePath: state?.activeWorkspacePath ?? null,
    };
  });
}

/** Close all workspace tabs in the current window (the same as the user closing one by one, go to the closeTab of the tab store). */
async function closeAllWorkspaceTabs() {
  await browser.execute(() => {
    const store = (
      window as Window & {
        __pixcodeTabStoreE2E?: {
          getState(): {
            tabs: Array<{ id: string; kind: string }>;
            closeTab(id: string): void;
          };
        };
      }
    ).__pixcodeTabStoreE2E;
    if (!store) throw new Error("tab store not exposed");
    for (const tab of store.getState().tabs.filter((item) => item.kind === "workspace")) {
      store.getState().closeTab(tab.id);
    }
  });
}

async function clickDialogButton(label: string) {
  await browser.waitUntil(
    async () =>
      await browser.execute((text) => {
        const dialog = document.querySelector('[data-testid="onboarding-migration-dialog"]');
        const button = [...(dialog?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
          (item) => item.textContent?.trim() === text && !item.disabled,
        );
        button?.click();
        return Boolean(button);
      }, label),
    { timeout: 30_000, timeoutMsg: `${CASE_MARKER}: Migration wizard has no clickable '${label}'` },
  );
}

async function waitForWizardStep(step: string) {
  await browser.waitUntil(async () => (await readMigrationDialog()).step === step, {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Migration wizard did not enter step ${step}`,
  });
}

describe(`${CASE_MARKER}: migration entry moved to the data sync page`, () => {
  after(async () => {
    const { homeDir } = getE2EAppDataPaths();
    await rm(join(homeDir, ".claude"), { recursive: true, force: true });
    await clearAppData();
  });

  it('DSYNC-16-01 There is no Onboarding entry in the sidebar; the data synchronization page only has "Migration", go directly to the "Session" step, "Cancel" to close the pop-up window; "Open Guidance" on the "General" page still opens the career guidance', async function () {
    this.timeout(5 * 60_000);
    await prepareV4ConversationE2E({ skipProvider: true });
    // The first frame follows the host language, which is English on mac runner; this case asserts Chinese copywriting, and the language must be fixed.
    await pinE2ELocale("zh-CN");

    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 30_000 });
    await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 30_000 });

    // There is no longer a separate Onboarding entry for the Settings sidebar.
    const sidebarLabels = await browser.execute(() =>
      [...document.querySelectorAll<HTMLElement>('[data-testid="settings-page"] nav button')].map(
        (button) => button.textContent?.trim() ?? "",
      ),
    );
    expect(sidebarLabels.length).toBeGreaterThan(0);
    // Sidebar and wizard labels below are zh-CN locale copy; this test pins the zh-CN locale.
    expect(sidebarLabels).not.toContain("引导");
    expect(sidebarLabels).not.toContain("Onboard");

    // The operation row at the top of the data synchronization page only has "Migrate".
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "dataSync"), {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Settings page has no data sync section`,
    });
    await waitForTestIdByDom("remote-sync-list-actions", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Data sync page has no top action row`,
    });
    const actions = await browser.execute(() =>
      [
        ...document.querySelectorAll<HTMLButtonElement>(
          '[data-testid="remote-sync-list-actions"] button',
        ),
      ].map((button) => button.textContent?.trim() ?? ""),
    );
    expect(actions).toEqual(["迁移数据"]);
    expect(await $('[data-testid="remote-sync-description"]').getText()).toBe(
      "同步本机配置到远端。",
    );
    expect(await $$('[data-testid="settings-page"] h2').length).toBe(1);
    // The rule is opened via the keyboard, the verification icon portal is accessible, and no synchronization or migration is triggered.
    const rules = await $('[data-testid="remote-sync-rules-trigger"]');
    await rules.click();
    await waitForTestIdByDom("remote-sync-rules");
    // Reason for fix: Popover element is readable before copy (verify log: element already exists but getText is empty string).
    // Wait until the rule copy is actually rendered before asserting it, instead of reading it once as soon as the element exists.
    await browser.waitUntil(
      async () =>
        (
          await $('[data-testid="remote-sync-rules"]')
            .getText()
            .catch(() => "")
        ).includes("仅新增或更新，保留远端独有内容。"),
      {
        timeout: 5000,
        timeoutMsg: `${CASE_MARKER}: Rule popover did not show 'Only add or update; remote-only content is preserved.'`,
      },
    );
    await browser.keys("Escape");
    await $('[data-testid="remote-sync-rules"]').waitForExist({ reverse: true });
    await browser.keys("Enter");
    await waitForTestIdByDom("remote-sync-rules");
    expect((await readMigrationDialog()).open).toBe(false);
    expect(await $('[data-testid="remote-sync-dialog"]').isExisting()).toBe(false);
    await browser.keys("Escape");

    // "Migrate" directly enters the first step of the wizard "Session", there is no welcome page; the lower left corner of the first step is 'Cancel'.
    await clickTestIdByDom("remote-sync-migrate");
    await waitForTestIdByDom("onboarding-migration-dialog", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Clicking 'Migrate' did not open the migration wizard`,
    });
    const dialog = await readMigrationDialog();
    expect(dialog.step).toBe("session");
    expect(dialog.text).toContain("迁移向导");
    expect(dialog.text).not.toContain("欢迎使用 PixCode");
    expect(dialog.hasCancel).toBe(true);
    expect(dialog.buttons).toContain("取消");
    expect(dialog.buttons).not.toContain("上一步");

    await clickTestIdByDom("onboarding-wizard-cancel");
    await browser.waitUntil(async () => !(await readMigrationDialog()).open, {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: The first step's 'Cancel' did not close the migration wizard`,
    });
    await waitForTestIdByDom("remote-sync-section", {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Not on the data sync page after closing the migration wizard`,
    });

    // "Open Guidance" on the "General" page remains unchanged and career guidance is still open.
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "general"), { timeout: 30_000 });
    const openOnboarding = await $('//button[normalize-space(.)="打开引导"]');
    await openOnboarding.waitForExist({ timeout: 30_000 });
    await openOnboarding.click();
    await $('[data-testid="onboarding-page"]').waitForExist({
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: 'Open onboarding' did not open the occupation onboarding`,
    });
    expect((await readMigrationDialog()).open).toBe(false);
    await dismissOccupationOnboarding();
    await $('[data-testid="onboarding-page"]').waitForExist({ reverse: true, timeout: 15_000 });
  });

  it('DSYNC-16-02 Importing user-level skills from "Migration" when there is no open project: the completion page shows that it has been imported, and the file is written to the local machine ~/.pixcode/skills', async function () {
    this.timeout(5 * 60_000);
    const { homeDir } = getE2EAppDataPaths();
    const sourceDir = join(homeDir, ".claude", "skills", SKILL_NAME);
    await mkdir(sourceDir, { recursive: true });
    await writeFile(
      join(sourceDir, "SKILL.md"),
      `---\nname: ${SKILL_NAME}\ndescription: DSYNC-16-02 migration\n---\nBody\n`,
    );
    await prepareV4ConversationE2E({ skipProvider: true });
    // The first frame follows the host language, which is English on mac runner; this case asserts Chinese copywriting, and the language must be fixed.
    await pinE2ELocale("zh-CN");

    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 30_000 });
    await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 30_000 });
    // Decision 24: The data synchronization page does not require items. Close all workspace tabs and create "unopened projects".
    await closeAllWorkspaceTabs();
    await browser.waitUntil(
      async () => {
        const state = await readWorkspaceTabState();
        return state.workspaceTabCount === 0 && state.activeWorkspacePath === null;
      },
      {
        timeout: 15_000,
        timeoutMsg: `${CASE_MARKER}: An active project remained after closing the workspace tab`,
      },
    );
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "dataSync"), { timeout: 30_000 });
    await clickTestIdByDom("remote-sync-migrate", { timeout: 30_000 });
    await waitForWizardStep("session");

    await clickDialogButton("继续");
    await waitForWizardStep("skills-import");
    // The skill import step lists the sources under ~/.claude/skills, select all and import them to the global (default target).
    await browser.waitUntil(
      async () => (await readMigrationDialog()).text.includes(join(".claude", "skills")),
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Skills import step did not list ~/.claude/skills`,
      },
    );
    await browser.execute(() => {
      const dialog = document.querySelector('[data-testid="onboarding-migration-dialog"]');
      dialog?.querySelector<HTMLButtonElement>('[role="checkbox"][aria-label="全选"]')?.click();
    });
    await waitForWizardStep("skills-import");
    await clickDialogButton("继续");
    await waitForWizardStep("mcp-import");
    await clickDialogButton("继续");
    await waitForWizardStep("commands-import");
    await clickDialogButton("继续");
    await waitForWizardStep("agents-file");
    await clickDialogButton("开始迁移");
    await waitForWizardStep("migration");
    await browser.waitUntil(
      async () => (await readMigrationDialog()).buttons.includes("开始使用"),
      {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: Migration did not complete`,
      },
    );

    // Before fix: The import was silently skipped when there was no workspacePath, and the completion page showed completed but 0 items were set to be imported.
    const settingsSummary = await browser.execute(() => {
      const dialog = document.querySelector('[data-testid="onboarding-migration-dialog"]');
      const card = [...(dialog?.querySelectorAll<HTMLElement>("div.rounded-xl") ?? [])].find(
        (item) => item.textContent?.startsWith("设置导入"),
      );
      const values = [...(card?.querySelectorAll("span") ?? [])].map(
        (span) => span.textContent?.trim() ?? "",
      );
      return {
        imported: values[values.indexOf("已导入") + 1] ?? null,
        failed: values[values.indexOf("失败") + 1] ?? null,
        workspaceRequired: Boolean(
          dialog?.querySelector('[data-testid="onboarding-finish-workspace-required"]'),
        ),
      };
    });
    expect(settingsSummary).toEqual({ imported: "1", failed: "0", workspaceRequired: false });
    expect(
      await readFile(join(homeDir, ".pixcode", "skills", SKILL_NAME, "SKILL.md"), "utf-8"),
    ).toContain("DSYNC-16-02 migration");
    // No projects were reopened during the entire process.
    expect(await readWorkspaceTabState()).toEqual({
      workspaceTabCount: 0,
      activeWorkspacePath: null,
    });

    await clickDialogButton("开始使用");
    await browser.waitUntil(async () => !(await readMigrationDialog()).open, {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Migration wizard did not close after completion`,
    });
  });
});
