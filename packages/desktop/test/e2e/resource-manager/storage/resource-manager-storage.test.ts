/**
 * Explorer "Storage" tab E2E.
 * Use case directory: docs/settings-storage-management.md §7 (SM-01 scanning, SM-02 drilling, SM-03 safe cleaning,
 * SM-04 confirm cleanup, SM-05 log retention for the current day). The fixture is written directly into the .pixcode of the isolated HOME,
 * Select backup/ and cli/debug as categories: start the migration backup, isolate and clean it first, and then accurately assert the bytes according to the fixture.
 */
import { mkdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  TID_RESOURCE_MANAGER_STORAGE_CATEGORY_CLEAN,
  TID_RESOURCE_MANAGER_STORAGE_CATEGORY_ROW,
  TID_RESOURCE_MANAGER_STORAGE_CATEGORY_SIZE,
  TID_RESOURCE_MANAGER_STORAGE_CLEAN_ALL,
  TID_RESOURCE_MANAGER_STORAGE_CONFIRM_ACCEPT,
  TID_RESOURCE_MANAGER_STORAGE_CONFIRM_CANCEL,
  TID_RESOURCE_MANAGER_STORAGE_CONFIRM_DIALOG,
  TID_RESOURCE_MANAGER_STORAGE_DETAIL,
  TID_RESOURCE_MANAGER_STORAGE_DETAIL_BACK,
  TID_RESOURCE_MANAGER_STORAGE_DETAIL_ENTRY,
  TID_RESOURCE_MANAGER_STORAGE_DISK_CARD,
  TID_RESOURCE_MANAGER_STORAGE_ROOT,
  TID_RESOURCE_MANAGER_STORAGE_SECTION,
  TID_RESOURCE_MANAGER_STORAGE_STATUS,
  TID_RESOURCE_MANAGER_STORAGE_TOTAL,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  waitForTestIdByDom,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import {
  activateResourceManagerTab,
  isMainRendererUrl,
  isResourceManagerUrl,
  openResourceManager,
  switchToElectronRendererTarget,
  waitForResourceManagerReady,
} from "#e2e/helpers/resource-manager";
import { sel } from "#e2e/helpers/selectors";

function todayLogFileName(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.log`;
}

const { storageRoot } = getE2EAppDataPaths();
const TRAJECTORY_FILE = join(storageRoot, "cli", "debug", "model-io-sess_e2e.jsonl");
const TRAJECTORY_BYTES = 4096;
const BACKUP_DIR = join(storageRoot, "backup", "session-projects-e2e");
const BACKUP_FILE = join(BACKUP_DIR, "v2", "tasks-index.sqlite");
const BACKUP_BYTES = 6144;
const OLD_LOG_FILE = join(storageRoot, "v2", "logs", "2020-01-01.log");
// The main process log in E2E does not necessarily fall in <storageRoot>/v2/logs, and cannot be used as the "daily log"; the fixture writes a daily file by itself.
const TODAY_LOG_FILE = join(storageRoot, "v2", "logs", todayLogFileName());

async function seedStorageFixture(): Promise<void> {
  // Starting the migration will generate a backup of tasks_index; clean the existing backup of the isolated HOME first, and then create the byte-accurate fixture.
  await rm(join(storageRoot, "backup"), { recursive: true, force: true });
  await mkdir(join(TRAJECTORY_FILE, ".."), { recursive: true });
  await writeFile(TRAJECTORY_FILE, "x".repeat(TRAJECTORY_BYTES));
  await mkdir(join(BACKUP_FILE, ".."), { recursive: true });
  await writeFile(BACKUP_FILE, "y".repeat(BACKUP_BYTES));
  await mkdir(join(OLD_LOG_FILE, ".."), { recursive: true });
  await writeFile(OLD_LOG_FILE, "old-log");
  const old = new Date(2020, 0, 1, 12, 0, 0);
  await utimes(OLD_LOG_FILE, old, old);
  await writeFile(TODAY_LOG_FILE, "today-log");
}

async function openStorageTab(): Promise<void> {
  await openResourceManager();
  await switchToElectronRendererTarget(isResourceManagerUrl);
  await waitForResourceManagerReady();
  await activateResourceManagerTab("storage");
  await waitForTestIdByDom(TID_RESOURCE_MANAGER_STORAGE_SECTION, { timeout: 15000 });
}

async function waitForScanComplete(): Promise<void> {
  await browser.waitUntil(
    async () =>
      (await $(sel(TID_RESOURCE_MANAGER_STORAGE_STATUS)).getAttribute("data-state")) === "complete",
    { timeout: 60000, timeoutMsg: "Storage scan did not finish within 60s" },
  );
}

async function categorySizeText(categoryId: string): Promise<string> {
  return $(sel(testId(TID_RESOURCE_MANAGER_STORAGE_CATEGORY_SIZE, categoryId))).getText();
}

async function closeResourceManagerWindow(): Promise<void> {
  await browser.electron.execute((electron) => {
    for (const win of electron.BrowserWindow.getAllWindows()) {
      if (win.webContents.getURL().includes("resource-manager.html")) win.close();
    }
  });
  await switchToElectronRendererTarget(isMainRendererUrl);
}

describe("Explorer Storage tab E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  beforeEach(async function () {
    this.timeout(90_000);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    await seedStorageFixture();
  });

  afterEach(async () => {
    await closeResourceManagerWindow();
    await rm(join(storageRoot, "backup"), { recursive: true, force: true });
    await rm(TRAJECTORY_FILE, { force: true });
    await rm(OLD_LOG_FILE, { force: true });
    await rm(TODAY_LOG_FILE, { force: true });
  });

  it("SM-01: Automatically scan after switching to the storage tab. The disk card, root directory and category size are filled in as the scan is completed.", async function () {
    this.timeout(120_000);
    await openStorageTab();
    await waitForScanComplete();

    expect(await $(sel(testId(TID_RESOURCE_MANAGER_STORAGE_DISK_CARD, "0"))).isDisplayed()).toBe(
      true,
    );
    expect(await $(sel(testId(TID_RESOURCE_MANAGER_STORAGE_ROOT, "home"))).getText()).toContain(
      storageRoot,
    );
    expect(await $(sel(TID_RESOURCE_MANAGER_STORAGE_TOTAL)).getText()).not.toBe("0 B");
    expect(await categorySizeText("modelTrajectory")).toBe("4.0 KB");
    expect(await categorySizeText("backups")).toBe("6.0 KB");
    expect(
      await $(
        sel(testId(TID_RESOURCE_MANAGER_STORAGE_CATEGORY_CLEAN, "sessionStore")),
      ).isExisting(),
    ).toBe(false);
    expect(
      await $(
        sel(testId(TID_RESOURCE_MANAGER_STORAGE_CATEGORY_CLEAN, "modelTrajectory")),
      ).isExisting(),
    ).toBe(true);
  });

  it("SM-02: Click the category to enter the details, list the entries in the root directory and return", async function () {
    this.timeout(120_000);
    await openStorageTab();
    await waitForScanComplete();
    await clickTestIdByDom(testId(TID_RESOURCE_MANAGER_STORAGE_CATEGORY_ROW, "backups"));
    await waitForTestIdByDom(TID_RESOURCE_MANAGER_STORAGE_DETAIL);
    const entries = await $$(sel(TID_RESOURCE_MANAGER_STORAGE_DETAIL_ENTRY));
    expect(entries.length).toBe(1);
    expect(await entries[0]!.getText()).toContain("backup/session-projects-e2e");
    await clickTestIdByDom(TID_RESOURCE_MANAGER_STORAGE_DETAIL_BACK);
    await waitForTestIdByDom(testId(TID_RESOURCE_MANAGER_STORAGE_CATEGORY_ROW, "backups"));
    expect(await $(sel(TID_RESOURCE_MANAGER_STORAGE_DETAIL)).isExisting()).toBe(false);
  });

  it("SM-03: Safe categories are cleaned directly, files are deleted and rescanned to zero.", async function () {
    this.timeout(120_000);
    await openStorageTab();
    await waitForScanComplete();
    await clickTestIdByDom(testId(TID_RESOURCE_MANAGER_STORAGE_CATEGORY_CLEAN, "modelTrajectory"));
    expect(await $(sel(TID_RESOURCE_MANAGER_STORAGE_CONFIRM_DIALOG)).isExisting()).toBe(false);
    await browser.waitUntil(async () => !existsSync(TRAJECTORY_FILE), {
      timeout: 15000,
      timeoutMsg: "Model-call trace files were not deleted",
    });
    await waitForScanComplete();
    expect(await categorySizeText("modelTrajectory")).toBe("0 B");
  });

  it("SM-04: Confirm category pops up the confirmation box first, cancels without deleting, deletes after confirming", async function () {
    this.timeout(120_000);
    await openStorageTab();
    await waitForScanComplete();
    await clickTestIdByDom(testId(TID_RESOURCE_MANAGER_STORAGE_CATEGORY_CLEAN, "backups"));
    await waitForTestIdByDom(TID_RESOURCE_MANAGER_STORAGE_CONFIRM_DIALOG);
    await clickTestIdByDom(TID_RESOURCE_MANAGER_STORAGE_CONFIRM_CANCEL);
    await browser.waitUntil(
      async () => !(await $(sel(TID_RESOURCE_MANAGER_STORAGE_CONFIRM_DIALOG)).isExisting()),
      { timeout: 5000 },
    );
    expect(existsSync(BACKUP_FILE)).toBe(true);

    await clickTestIdByDom(testId(TID_RESOURCE_MANAGER_STORAGE_CATEGORY_CLEAN, "backups"));
    await waitForTestIdByDom(TID_RESOURCE_MANAGER_STORAGE_CONFIRM_DIALOG);
    await clickTestIdByDom(TID_RESOURCE_MANAGER_STORAGE_CONFIRM_ACCEPT);
    await browser.waitUntil(async () => !existsSync(BACKUP_FILE), {
      timeout: 15000,
      timeoutMsg: "Backup files were not deleted",
    });
    expect(existsSync(BACKUP_DIR)).toBe(false);
    expect(existsSync(join(storageRoot, "backup"))).toBe(true);
    await waitForScanComplete();
    expect(await categorySizeText("backups")).toBe("0 B");
  });

  it("SM-05: When cleaning logs, only old files will be deleted and the logs of the current day will be retained.", async function () {
    this.timeout(120_000);
    await openStorageTab();
    await waitForScanComplete();
    await clickTestIdByDom(testId(TID_RESOURCE_MANAGER_STORAGE_CATEGORY_CLEAN, "logs"));
    await browser.waitUntil(async () => !existsSync(OLD_LOG_FILE), {
      timeout: 15000,
      timeoutMsg: "Old logs were not deleted",
    });
    await waitForScanComplete();
    expect((await stat(TODAY_LOG_FILE)).isFile()).toBe(true);
  });

  it("SM-10: Clean all batches every cleanable category and keeps protected data.", async function () {
    this.timeout(120_000);
    await openStorageTab();
    await waitForScanComplete();
    await clickTestIdByDom(TID_RESOURCE_MANAGER_STORAGE_CLEAN_ALL);
    await waitForTestIdByDom(TID_RESOURCE_MANAGER_STORAGE_CONFIRM_DIALOG);
    await clickTestIdByDom(TID_RESOURCE_MANAGER_STORAGE_CONFIRM_ACCEPT);
    await browser.waitUntil(
      async () =>
        !existsSync(TRAJECTORY_FILE) && !existsSync(BACKUP_FILE) && !existsSync(OLD_LOG_FILE),
      {
        timeout: 20000,
        timeoutMsg: "Clean all did not remove every cleanable category",
      },
    );
    expect((await stat(TODAY_LOG_FILE)).isFile()).toBe(true);
    expect(existsSync(join(storageRoot, "backup"))).toBe(true);
    await waitForScanComplete();
    expect(await categorySizeText("modelTrajectory")).toBe("0 B");
    expect(await categorySizeText("backups")).toBe("0 B");
  });
});
