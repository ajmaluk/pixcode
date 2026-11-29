import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";
import { TID_TASK_SETTINGS_BUTTON } from "@pixcode/shared/test-ids";
import { join, basename } from "node:path";
import { isE2EHomeDirName } from "#e2e/helpers/e2e-runtime-paths";
import { e2eMobileBrowserLaunchOptions } from "#e2e/helpers/e2e-mobile-browser-executable";
import { obtainUnreadPairingUrl } from "#e2e/helpers/web-remote-unread";
import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import { waitForWorkspaceApp, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";

/**
 * Settings › Project Management (docs/superpowers/specs/2026-10-24-project-management.md).
 * The fixture directly writes tasks-index and CLI library when the Host is stopped: one active project and four candidates that are suspected to be no longer used.
 * (folder does not exist / no session / two older than 90 days), a pinned long-unused project and a soft-deleted project with a non-existent directory;
 * There is also an exclusive directory, active project with session files, for PJM07 to completely delete data.
 */
const home = process.env.PIXCODE_E2E_HOME_DIR!;
const DAY = 86_400_000;
const PROJECTS = [
  { id: "pjm-active", name: "PJM Active", lastActive: 1 },
  { id: "pjm-missing", name: "PJM Missing directory", lastActive: 10, missing: true },
  { id: "pjm-empty", name: "PJM Empty project" },
  { id: "pjm-idle", name: "PJM Long idle", lastActive: 120 },
  { id: "pjm-keep", name: "PJM Keep", lastActive: 150 },
  { id: "pjm-pinned", name: "PJM Pinned", lastActive: 400, pinned: true },
  { id: "pjm-removed", name: "PJM Removed", lastActive: 200, missing: true, deleted: true },
  { id: "pjm-purge", name: "PJM Delete data", lastActive: 2, own: true },
] as const;
const PURGE_SESSION = "pjm-purge-task";
const purgeArtifacts = () => join(home, ".pixcode/cli/artifacts", PURGE_SESSION);
const CANDIDATES = ["pjm-missing", "pjm-idle", "pjm-keep", "pjm-empty"];
const editRoot = () => join(DEFAULT_WORKSPACE, ".pixcode-e2e/project-management/extra");

const row = (id: string) => $(`[data-testid="project-management-row"][data-project-id="${id}"]`);
function readProjects() {
  const db = new DatabaseSync(join(home, ".pixcode/v2/tasks-index.sqlite"), { readOnly: true });
  try {
    return Object.fromEntries(
      (
        db
          .prepare("SELECT project_id,deleted FROM projects WHERE project_id LIKE 'pjm-%'")
          .all() as { project_id: string; deleted: number }[]
      ).map((p) => [p.project_id, p.deleted]),
    );
  } finally {
    db.close();
  }
}
function readTaskProject(id: string) {
  const db = new DatabaseSync(join(home, ".pixcode/v2/tasks-index.sqlite"), { readOnly: true });
  try {
    return (
      db.prepare("SELECT project_id FROM tasks WHERE task_id=?").get(id) as {
        project_id: string | null;
      }
    )?.project_id;
  } finally {
    db.close();
  }
}
async function setLocaleAndTheme(locale: string, theme: string) {
  await browser.execute(
    ({ locale, theme }) => {
      const actions = (
        window as typeof window & {
          __testActions: { setTheme(value: string): void; setLocale(value: string): void };
        }
      ).__testActions;
      actions.setTheme(theme);
      actions.setLocale(locale);
    },
    { locale, theme },
  );
  await browser.waitUntil(() =>
    browser.execute(
      (theme) => document.documentElement.classList.contains(`theme-${theme}`),
      theme,
    ),
  );
}

async function openProjectEditor(id: string) {
  const target = row(id);
  await target.scrollIntoView();
  await target.moveTo();
  await target.$('[data-testid="project-management-row-menu"]').click();
  await $('[data-testid="project-management-row-edit"]').click();
  await $('[data-testid="virtual-project-name"]').waitForDisplayed();
}

describe("project management", () => {
  let pairingUrl: string;
  before(async function () {
    this.timeout(60000);
    // Reason for repair: The old guard only recognizes the `.e2e-home-` prefix. When Windows CI does not set PIXCODE_E2E_HOME_DIR, the default HOME is
    // `.e2e-home`, before throws an error directly. Use isE2EHomeDirName uniformly, and only accept `.e2e-home` and `.e2e-home-*`.
    if (
      !home ||
      !(
        isE2EHomeDirName(basename(home)) ||
        basename(home).startsWith("pixcode-project-management-e2e-")
      )
    )
      throw new Error("isolated project management HOME required");
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 45000);
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: async () => {
        const db = new DatabaseSync(join(home, ".pixcode/v2/tasks-index.sqlite"));
        const cli = new DatabaseSync(join(home, ".pixcode/cli/db/db.sqlite"));
        const now = Date.now();
        try {
          for (const [i, project] of PROJECTS.entries()) {
            const pinned = "pinned" in project;
            db.prepare(
              "INSERT INTO projects(project_id,host_id,name,name_overridden,position,pinned,pinned_at,deleted,deleted_at,created_at,updated_at) VALUES(?,'local',?,1,?,?,?,?,?,?,?)",
            ).run(
              project.id,
              project.name,
              i,
              pinned ? 1 : 0,
              pinned ? now : null,
              "deleted" in project ? 1 : 0,
              "deleted" in project ? now - DAY : null,
              now - 30 * DAY,
              now - ("deleted" in project ? DAY : 30 * DAY),
            );
            // Missing directories use non-existent paths; projects that use exclusive directories use their own folders; the rest share the default workspace (the same directory can belong to multiple projects).
            const root =
              "missing" in project
                ? join(home, `${project.id}-gone`)
                : "own" in project
                  ? join(home, `${project.id}-root`)
                  : DEFAULT_WORKSPACE;
            if ("own" in project) await mkdir(root, { recursive: true });
            db.prepare(
              "INSERT INTO project_roots(project_id,root_path,position,is_primary) VALUES(?,?,0,1)",
            ).run(project.id, root);
            if (!("lastActive" in project)) continue;
            const id = `${project.id}-task`;
            const updated = now - project.lastActive * DAY;
            const title = `${project.name} conversation`;
            cli
              .prepare(
                "INSERT INTO session(id,project_id,slug,directory,title,version,time_created,time_updated,title_source,last_outcome) VALUES(?,?,?,?,?,'1',?,?,'custom','completed')",
              )
              .run(id, "pjm-cli-scope", id, root, title, updated, updated);
            db.prepare(
              "INSERT INTO tasks(workspace_key,workspace_path,task_id,title,provider,created_at,updated_at,host_id,root_path,project_id,archived,cli_title,cli_title_source,cli_created_at,cli_updated_at,cli_last_outcome,cli_deleted,meta_json) VALUES(?,?,?,?,'glm',?,?,'local',?,?,0,?,'custom',?,?,'completed',0,?)",
            ).run(
              root,
              root,
              id,
              title,
              updated,
              updated,
              root,
              project.id,
              title,
              updated,
              updated,
              JSON.stringify({
                taskId: id,
                traceId: id,
                title,
                workspacePath: root,
                createdAt: updated,
                updatedAt: updated,
                mode: "default",
              }),
            );
          }
          await mkdir(editRoot(), { recursive: true });
          db.prepare(
            "INSERT INTO project_roots(project_id,root_path,position,is_primary) VALUES('pjm-active',?,1,0)",
          ).run(editRoot());
          // Session files: Must disappear from disk after complete deletion.
          await mkdir(purgeArtifacts(), { recursive: true });
          await writeFile(join(purgeArtifacts(), "output.txt"), "x".repeat(4096));
        } finally {
          db.close();
          cli.close();
        }
      },
    });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 45000);
    await setLocaleAndTheme("zh-CN", "pixcode-light");
    // Pair from the homepage before entering the settings; the settings page and the homepage each have a footer, and the global locator cannot be used to guess the current entry.
    pairingUrl = await obtainUnreadPairingUrl(
      new URL(process.env.PIXCODE_WEB_REMOTE_CONTROL_URL!).origin,
    );
  });

  it("PJM01: More menus and settings navigation in the sidebar enter the project management page, and the header explains the consequences of removal.", async () => {
    const sidebarRow = $('[data-project-name="PJM Active"]');
    await sidebarRow.waitForDisplayed();
    await sidebarRow.moveTo();
    await sidebarRow.$('[data-testid="virtual-project-menu"]').click();
    // "Manage Projects..." is the last item in the More menu, with a dividing line in front.
    await $('[role="menu"]').waitForDisplayed();
    const lastItem = await browser.execute(() =>
      [...document.querySelectorAll('[role="menu"] [role="menuitem"]')]
        .at(-1)
        ?.getAttribute("data-testid"),
    );
    expect(lastItem).toBe("virtual-project-manage-projects");
    expect(await $('[role="menu"] [role="separator"]').isExisting()).toBe(true);
    await $('[data-testid="virtual-project-manage-projects"]').click();
    await $('[data-testid="project-management"]').waitForDisplayed();
    // The Chinese copy and labels below match the zh-CN locale resource.
    await expect($("h2=项目管理")).toBeDisplayed();
    await expect($('[data-testid="settings-section-nav-projects"]')).toHaveText("项目管理");
    const main = $('main:has([data-testid="project-management"])');
    expect(await main.getText()).toContain("会话仍保留在最近和搜索中");
    // Setting the navigation entrance is located before archive management.
    const nav = await browser.execute(() =>
      [...document.querySelectorAll('[data-testid^="settings-section-nav-"]')].map(
        (el) => el.getAttribute("data-testid")!,
      ),
    );
    expect(nav.indexOf("settings-section-nav-projects")).toBe(
      nav.indexOf("settings-section-nav-archives") - 1,
    );
    // The removed items are not in the main list; the settings navigation entrance is also accessible.
    expect(await row("pjm-removed").isExisting()).toBe(false);
    await $('[data-testid="settings-section-nav-archives"]').click();
    await $('[data-testid="settings-section-nav-projects"]').click();
    await $('[data-testid="project-management"]').waitForDisplayed();
  });

  it("PJM08: The row menu reuses the homepage editor. Cancel does not delete the disk, and save only modifies the selected item.", async () => {
    await openProjectEditor("pjm-active");
    await expect($('[data-testid="virtual-project-name"]')).toHaveValue("PJM Active");
    await $('[data-testid="virtual-project-name"]').setValue("PJM Cancel draft");
    await browser.keys("Escape");
    await $('[data-testid="virtual-project-name"]').waitForExist({ reverse: true });
    await expect(row("pjm-active")).toHaveText(expect.stringContaining("PJM Active"));
    await openProjectEditor("pjm-active");
    await expect($('[data-testid="virtual-project-name"]')).toHaveValue("PJM Active");
    await $('[data-testid="virtual-project-name"]').setValue("PJM Edit done");
    await $('[data-testid="virtual-project-set-primary"]').click();
    await $('[data-testid="virtual-project-save"]').click();
    await $('[data-testid="virtual-project-name"]').waitForExist({ reverse: true });
    await expect(row("pjm-active")).toHaveText(expect.stringContaining("PJM Edit done"));
    await expect(row("pjm-active").$("span[title]")).toHaveAttribute("title", "PJM Edit done");
    // Reason for repair: editRoot under Windows is the `C:\...` path, and `\` in the CSS attribute string will be treated as escaped.
    // Selectors never match (PJM08 Windows CI fails); escape `\` and `"` according to CSS string rules.
    const editRootTitle = editRoot().replace(/[\\"]/g, "\\$&");
    await expect(row("pjm-active").$(`span[title="${editRootTitle}"]`)).toBeDisplayed();
    await $('[data-project-name="PJM Edit done"]').waitForExist();
    await expect(row("pjm-keep")).toHaveText(expect.stringContaining("PJM Keep"));
    expect(readTaskProject("pjm-active-task")).toBe("pjm-active");
    const db = new DatabaseSync(join(home, ".pixcode/v2/tasks-index.sqlite"), { readOnly: true });
    try {
      expect(
        db.prepare("SELECT root_path FROM tasks WHERE task_id='pjm-active-task'").get(),
      ).toMatchObject({
        root_path: DEFAULT_WORKSPACE,
      });
      expect(
        db.prepare("SELECT name FROM projects WHERE project_id='pjm-keep'").get(),
      ).toMatchObject({
        name: "PJM Keep",
      });
    } finally {
      db.close();
    }
    await expect($('[data-testid="project-management"]')).toBeDisplayed();
  });

  it("PJM02: Review suggestions and pre-select all candidates. After canceling one item, only three are left to be removed.", async () => {
    const suggestion = $('[data-testid="project-management-suggestion"]');
    await expect(suggestion).toHaveText(expect.stringContaining("4 个项目疑似不再使用"));
    await $('[data-testid="project-management-review"]').click();
    await expect($('[data-testid="project-management-filter"]')).toHaveText(
      expect.stringContaining("疑似不再使用"),
    );
    const ids = await $$('[data-testid="project-management-row"]').map((el) =>
      el.getAttribute("data-project-id"),
    );
    // Pinned items and active items are not candidates; sort by recent activity, never used last.
    expect(ids).toEqual(CANDIDATES);
    for (const id of CANDIDATES)
      await expect(row(id).$('[data-testid="project-management-row-checkbox"]')).toHaveAttribute(
        "data-state",
        "checked",
      );
    await expect(row("pjm-missing").$('[data-testid="project-management-reason"]')).toHaveAttribute(
      "data-reason",
      "missing",
    );
    await row("pjm-keep").$('[data-testid="project-management-row-checkbox"]').click();
    await expect($('[data-testid="project-management-selection-bar"]')).toHaveText(
      expect.stringContaining("已选 3 个"),
    );
    await expect($('[data-testid="project-management-select-all"]')).toHaveAttribute(
      "data-state",
      "indeterminate",
    );
  });

  it("PJM03: The confirmation dialog box is split by device, soft deleted after confirmation, and the session ownership remains unchanged.", async () => {
    await $('[data-testid="project-management-remove"]').click();
    const dialog = $('[data-testid="project-management-confirm"]');
    await dialog.waitForDisplayed();
    await expect(dialog).toHaveText(expect.stringContaining("移除 3 个项目？"));
    const devices = await dialog.$$('[data-testid="project-management-confirm-device"]');
    expect(devices).toHaveLength(1);
    await expect(devices[0]!).toHaveText(expect.stringContaining("3 个项目"));
    await browser.saveScreenshot(join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "PJM03-confirm.png"));
    await dialog.$('[data-testid="project-management-confirm-remove"]').click();
    await dialog.waitForExist({ reverse: true });
    await browser.waitUntil(() => readProjects()["pjm-idle"] === 1);
    expect(readProjects()).toMatchObject({
      "pjm-missing": 1,
      "pjm-idle": 1,
      "pjm-empty": 1,
      "pjm-keep": 0,
      "pjm-pinned": 0,
      "pjm-active": 0,
    });
    // Soft deletion only removes the container: the session still belongs to the original project, and the sidebar no longer displays the removed project.
    expect(readTaskProject("pjm-idle-task")).toBe("pjm-idle");
    await $('[data-project-name="PJM Long idle"]').waitForExist({ reverse: true });
    await expect(row("pjm-keep")).toBeDisplayed();
    expect(await $('[data-testid="project-management-selection-bar"]').isExisting()).toBe(false);
  });

  it("PJM04: Toast cancellation only restores this batch of projects", async () => {
    const undo = $("button=撤销");
    await undo.waitForDisplayed();
    await undo.click();
    await browser.waitUntil(() => readProjects()["pjm-idle"] === 0);
    expect(readProjects()).toMatchObject({
      "pjm-missing": 0,
      "pjm-idle": 0,
      "pjm-empty": 0,
      "pjm-removed": 1,
    });
    await $('[data-project-name="PJM Long idle"]').waitForExist();
  });

  it("PJM05: The removed area is collapsed by default, and the missing items in the directory are restored.", async () => {
    await $('[data-testid="project-management-filter"]').click();
    await $('[data-testid="project-management-filter-all"]').click();
    expect(await $$('[data-testid="project-management-removed-row"]').length).toBe(0);
    const toggle = $('[data-testid="project-management-removed-toggle"]');
    await toggle.scrollIntoView();
    await toggle.click();
    const removed = $(
      '[data-testid="project-management-removed-row"][data-project-id="pjm-removed"]',
    );
    await removed.waitForDisplayed();
    await removed.$('[data-testid="project-management-restore"]').click();
    await browser.waitUntil(() => readProjects()["pjm-removed"] === 0);
    // The directory can be restored even if it does not exist; after restoration, the suspected directory will be entered according to the missing directory.
    await row("pjm-removed").waitForDisplayed();
    await expect(row("pjm-removed").$('[data-testid="project-management-reason"]')).toHaveAttribute(
      "data-reason",
      "missing",
    );
  });

  it("PJM06: Chinese and English, light and dark themes and narrow screen do not overflow horizontally", async () => {
    try {
      for (const width of [1200, 390]) {
        await browser.electron.execute(async (electron, width) => {
          const target = electron.BrowserWindow.getAllWindows().find(
            (w) => w.isVisible() && !w.isDestroyed(),
          )!;
          if (!target.webContents.debugger.isAttached()) target.webContents.debugger.attach("1.3");
          await target.webContents.debugger.sendCommand("Emulation.setDeviceMetricsOverride", {
            width,
            height: 844,
            deviceScaleFactor: 1,
            mobile: false,
          });
        }, width);
        for (const [locale, theme] of [
          ["zh-CN", "pixcode-light"],
          ["zh-CN", "pixcode-dark"],
          ["en-US", "pixcode-light"],
          ["en-US", "pixcode-dark"],
        ] as const) {
          await setLocaleAndTheme(locale, theme);
          await expect($('[data-testid="project-management-sort"]')).toHaveText(
            locale === "zh-CN" ? "最近活动" : "Last active",
          );
          await row("pjm-keep").$('[data-testid="project-management-row-checkbox"]').click();
          await $('[data-testid="project-management-selection-bar"]').waitForDisplayed();
          const fits = await browser.execute(() => {
            const page = document.querySelector<HTMLElement>('[data-testid="project-management"]')!;
            const box = page.getBoundingClientRect();
            return (
              box.left >= 0 && box.right <= innerWidth && page.scrollWidth <= page.clientWidth + 1
            );
          });
          if (!fits) {
            const layout = await browser.execute(() => {
              const page = document.querySelector<HTMLElement>(
                '[data-testid="project-management"]',
              )!;
              return {
                width: innerWidth,
                page: page.getBoundingClientRect().toJSON(),
                scrollWidth: page.scrollWidth,
                overflow: [...page.querySelectorAll<HTMLElement>("*")]
                  .filter((el) => el.scrollWidth > el.clientWidth + 1)
                  .map((el) => ({
                    testId: el.dataset.testid,
                    className: el.className,
                    width: el.clientWidth,
                    scrollWidth: el.scrollWidth,
                  })),
              };
            });
            await writeFile(
              join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "PJM06-layout.json"),
              JSON.stringify(layout, null, 2),
            );
            await browser.saveScreenshot(
              join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "PJM06-layout.png"),
            );
          }
          expect(fits).toBe(true);
          await browser.saveScreenshot(
            join(
              process.env.PIXCODE_E2E_ARTIFACT_DIR!,
              `project-management-${width}-${locale}-${theme}.png`,
            ),
          );
          await row("pjm-keep").$('[data-testid="project-management-row-checkbox"]').click();
          await openProjectEditor("pjm-active");
          await expect($('[role="dialog"] h2')).toHaveText(
            locale === "zh-CN" ? "编辑项目" : "Edit project",
          );
          const editorFits = await browser.execute(() => {
            const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
            const box = dialog.getBoundingClientRect();
            return (
              box.left >= 0 &&
              box.right <= innerWidth &&
              dialog.scrollWidth <= dialog.clientWidth + 1
            );
          });
          expect(editorFits).toBe(true);
          await browser.saveScreenshot(
            join(
              process.env.PIXCODE_E2E_ARTIFACT_DIR!,
              `project-editor-${width}-${locale}-${theme}.png`,
            ),
          );
          await browser.keys("Escape");
          await $('[data-testid="virtual-project-name"]').waitForExist({ reverse: true });
        }
      }
    } finally {
      await browser.electron.execute(async (electron) => {
        const target = electron.BrowserWindow.getAllWindows().find(
          (w) => w.isVisible() && !w.isDestroyed(),
        )!;
        await target.webContents.debugger.sendCommand("Emulation.clearDeviceMetricsOverride");
      });
      await setLocaleAndTheme("zh-CN", "pixcode-light");
    }
  });

  it("PJM07: Check Delete data at the same time, enter the confirmation word to delete the session, session file and project row", async () => {
    await row("pjm-purge").$('[data-testid="project-management-row-checkbox"]').click();
    await $('[data-testid="project-management-remove"]').click();
    const dialog = $('[data-testid="project-management-confirm"]');
    await dialog.waitForDisplayed();
    const option = dialog.$('[data-testid="project-management-confirm-data"]');
    // Measure when opened; "Calculating..." is displayed before the results are returned, and then the size is displayed and is not checked by default.
    await option.waitForDisplayed();
    await browser.waitUntil(async () => !(await option.getText()).includes("正在计算"));
    await expect(option).toHaveAttribute("data-checked", "false");
    await option.$('button[role="checkbox"]').click();
    await expect(dialog).toHaveText(expect.stringContaining("移除 1 个项目并删除其数据？"));
    const confirm = dialog.$('[data-testid="project-management-confirm-remove"]');
    await expect(confirm).toBeDisabled();
    await dialog.$('[data-testid="project-management-confirm-data-word"]').setValue("删除");
    await expect(confirm).toBeEnabled();
    await browser.saveScreenshot(join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "PJM07-confirm.png"));
    await confirm.click();
    await dialog.waitForExist({ reverse: true });
    // The result toast does not have undo; the project row is deleted after no reference, and does not enter "removed projects".
    // Naked *= is parsed by WebDriver as link text; the resulting toast is not a link and is positioned as an actual text node.
    await $('//*[contains(text(), "已移除 1 个项目 · 释放")]').waitForDisplayed({ timeout: 30000 });
    await browser.waitUntil(() => !("pjm-purge" in readProjects()), { timeout: 30000 });
    expect(readTaskProject(PURGE_SESSION)).toBeUndefined();
    expect(existsSync(purgeArtifacts())).toBe(false);
    const cli = new DatabaseSync(join(home, ".pixcode/cli/db/db.sqlite"), { readOnly: true });
    try {
      expect(cli.prepare("SELECT id FROM session WHERE id=?").get(PURGE_SESSION)).toBeUndefined();
    } finally {
      cli.close();
    }
    expect(
      await $(
        '[data-testid="project-management-removed-row"][data-project-id="pjm-purge"]',
      ).isExisting(),
    ).toBe(false);
  });

  it("PJM09: Mobile phone remote control editing from project management, desktop synchronization after saving the shared Host", async function () {
    this.timeout(120_000);
    // Reason for repair: The browser sub-process inherits the USERPROFILE rewritten by wdio, and the Windows version of Chrome reports immediately when it is started.
    // "DevTools remote debugging requires a non-default data directory" (PJM09 Windows CI);
    // Reuse shared startup options to restore real user directories.
    const mobile = await chromium.launch({
      ...e2eMobileBrowserLaunchOptions(),
      headless: true,
    });
    try {
      const context = await mobile.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        locale: "zh-CN",
      });
      await seedMobileFixtureLogin(context);
      const page = await context.newPage();
      await openMobilePairingPage(page, pairingUrl, {
        artifactDir: process.env.PIXCODE_E2E_ARTIFACT_DIR!,
        caseMarker: "PJM09",
        phase: "project-edit",
        readySelector: '[data-project-name="PJM Edit done"]',
      });
      await page.getByTestId(TID_TASK_SETTINGS_BUTTON).tap();
      await page.getByTestId("settings-section-nav-projects").tap();
      const mobileRow = page.locator(
        '[data-testid="project-management-row"][data-project-id="pjm-active"]',
      );
      for (const theme of ["pixcode-light", "pixcode-dark"]) {
        await page.evaluate((value) => {
          (
            window as Window & { __testActions?: { setTheme(value: string): void } }
          ).__testActions!.setTheme(value);
        }, theme);
        await mobileRow.getByTestId("project-management-row-menu").tap();
        await page.getByTestId("project-management-row-edit").tap();
        const name = page.getByTestId("virtual-project-name");
        await name.waitFor();
        // Wait until the menu exits and the pop-up window fades in before leaving a screenshot, and do not regard the transparent transition frame as the final visual.
        await page.getByRole("menu").waitFor({ state: "hidden" });
        await page.waitForFunction(() => {
          const dialog = document.querySelector('[role="dialog"]');
          return (
            dialog &&
            dialog
              .getAnimations({ subtree: true })
              .every((animation) => animation.playState === "finished")
          );
        });
        expect(await name.inputValue()).toBe(
          theme === "pixcode-light" ? "PJM Edit done" : "PJM Mobile edit",
        );
        await page.screenshot({
          path: join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, `PJM09-mobile-${theme}.png`),
        });
        if (theme === "pixcode-light") {
          await name.fill("PJM Mobile edit");
          await page.getByTestId("virtual-project-save").tap();
          await page.getByTestId("virtual-project-name").waitFor({ state: "hidden" });
          await expect(row("pjm-active")).toHaveText(expect.stringContaining("PJM Mobile edit"));
          await $('[data-project-name="PJM Mobile edit"]').waitForExist();
        } else {
          await page.getByRole("button", { name: /^(取消|Cancel)$/u }).tap();
        }
      }
    } finally {
      await mobile.close();
    }
  });
});
