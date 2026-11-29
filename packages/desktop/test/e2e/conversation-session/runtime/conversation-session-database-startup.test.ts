import { mkdir, rename, rm, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect } from "expect-webdriverio";
import {
  getE2EAppDataPaths,
  quitElectronAppGracefully,
  clearAppData,
} from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import { reloadE2EElectronServiceBridge } from "#e2e/helpers/e2e-electron-service-lifecycle";

// GLOBALDB-02/08/11: Real DB write lock as barrier, no need to fake renderer migrationReady.
describe("global database migration startup gate", () => {
  after(async () => {
    await clearAppData();
  });

  it("When the old library is occupied by another connection, it continues to display waiting; window reload is not released; migrate and enter after COMMIT", async function () {
    this.timeout(180_000);
    await prepareV4ConversationE2E();
    await quitElectronAppGracefully();
    const dbPath = join(getE2EAppDataPaths().storageRoot, "cli", "db", "db.sqlite");
    const db = new DatabaseSync(dbPath);
    try {
      db.exec("PRAGMA foreign_keys=ON");
      db.prepare(
        "INSERT INTO session(id,project_id,slug,directory,title,version,time_created,time_updated) VALUES(?,?,?,?,?,?,?,?)",
      ).run(
        "E2E_DBSTART",
        "project",
        "migration",
        getE2EAppDataPaths().workspace,
        "Migration retained body",
        "old",
        1,
        2,
      );
      db.prepare(
        "INSERT INTO message(id,session_id,time_created,time_updated,data,sequence) VALUES(?,?,?,?,?,?)",
      ).run(
        "E2E_DBSTART_USER",
        "E2E_DBSTART",
        1,
        2,
        JSON.stringify({
          role: "user",
          model: { providerID: "custom", modelID: "fixture", variant: "high" },
        }),
        1,
      );
      // Only roll back the three migrations to be verified in this use case. 0025_session_permanent_deletion is used naked
      // create table/create trigger (no apply guard, no IF NOT EXISTS), on migrated database
      // The replay will report "table session_purge already exists", causing the startup door to permanently stop at sql_failed.
      // The product contract (shared/src/sqlite-migrations/contract.ts) does not require migration to be replayable.
      // So here we delete by the exact migration id instead of deleting all >= '0020'.
      db.exec(`DELETE FROM schema_migration WHERE id IN (
        '0020_provider_model_selection',
        '0021_official_glm_selection',
        '0022_backfilled_session_reasoning'
      ); BEGIN IMMEDIATE`);
      await browser.reloadSession();
      await reloadE2EElectronServiceBridge(browser);
      const loading = await $('[data-testid="database-startup-status"]');
      await loading.waitForDisplayed({ timeout: 60_000 });
      await expect(loading).toHaveAttribute("data-database-phase", "waiting_for_lock");
      await expect($('[contenteditable="true"]')).not.toBeDisplayed();
      await browser.saveScreenshot(
        join(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? process.cwd(), "database-waiting.png"),
      );
      await browser.refresh();
      await $('[data-testid="database-startup-status"]').waitForDisplayed({ timeout: 30_000 });
      await expect($('[data-testid="database-startup-status"]')).toHaveAttribute(
        "data-database-phase",
        "waiting_for_lock",
      );
      if (
        db.prepare("SELECT 1 FROM schema_migration WHERE id='0020_provider_model_selection'").get()
      )
        throw new Error("Migration wrongly completed while the lock was held");
      db.exec("COMMIT");
      await $('[data-testid="database-startup-status"]').waitForDisplayed({
        reverse: true,
        timeout: 60_000,
      });
      await browser.waitUntil(
        async () =>
          Boolean(
            db
              .prepare(
                "SELECT 1 FROM schema_migration WHERE id='0022_backfilled_session_reasoning'",
              )
              .get(),
          ),
        { timeout: 30_000 },
      );
      const row = db.prepare("SELECT data FROM message WHERE id='E2E_DBSTART_USER'").get();
      const data = JSON.parse(String(row?.data));
      if (data.model?.providerID !== "custom" || data.modelSelection?.modelId !== "fixture")
        throw new Error("Migration did not retain the old field or generate a new selection");
    } finally {
      if (db.isTransaction) db.exec("ROLLBACK");
      db.close();
    }
  });

  it("SILENTDB-01/GLOBALDB-01/08: There is no text in the entire migration and restart process, and the business root is still not mounted when waiting for the lock.", async function () {
    this.timeout(180_000);
    await prepareV4ConversationE2E();
    await quitElectronAppGracefully();
    const db = new DatabaseSync(join(getE2EAppDataPaths().appDataDir, "tasks-index.sqlite"));
    const before = db.prepare("SELECT * FROM tasks_schema_migration ORDER BY id").all();
    try {
      db.exec("BEGIN IMMEDIATE");
      await browser.reloadSession();
      await reloadE2EElectronServiceBridge(browser);
      const logo = await $('[data-testid="root-startup-loading"]');
      await logo.waitForDisplayed({ timeout: 60_000 });
      await expect($('[data-testid="database-startup-silent"]')).toHaveAttribute(
        "data-database-phase",
        "waiting_for_lock",
      );
      await expect($('[data-testid="database-startup-status"]')).not.toExist();
      await expect(logo).toHaveText("");
      await expect($('[contenteditable="true"]')).not.toBeDisplayed();
      await browser.refresh();
      await expect($('[data-testid="database-startup-silent"]')).toHaveAttribute(
        "data-database-phase",
        "waiting_for_lock",
      );
      await expect($('[data-testid="database-startup-status"]')).not.toExist();
      // Observe all subsequent DOM changes before releasing the lock. You cannot just assert that the text disappears on the final main interface.
      await browser.execute(() => {
        const runtime = window as Window & {
          __startupTextSeen?: boolean;
          __startupObserver?: MutationObserver;
        };
        runtime.__startupTextSeen = false;
        const check = (node: Node) => {
          if (!(node instanceof Element)) return;
          if (
            node.matches('[data-testid="database-startup-status"]') ||
            node.querySelector('[data-testid="database-startup-status"]')
          )
            runtime.__startupTextSeen = true;
        };
        runtime.__startupObserver = new MutationObserver((records) => {
          for (const record of records) for (const node of record.addedNodes) check(node);
        });
        runtime.__startupObserver.observe(document.documentElement, {
          childList: true,
          subtree: true,
        });
      });
      db.exec("COMMIT");
      await $('[contenteditable="true"]').waitForDisplayed({ timeout: 60_000 });
      const textSeen = await browser.execute(() => {
        const runtime = window as Window & {
          __startupTextSeen?: boolean;
          __startupObserver?: MutationObserver;
        };
        runtime.__startupObserver?.disconnect();
        return runtime.__startupTextSeen;
      });
      if (textSeen) throw new Error("Startup body was shown when there was no pending migration");
      if (
        JSON.stringify(db.prepare("SELECT * FROM tasks_schema_migration ORDER BY id").all()) !==
        JSON.stringify(before)
      )
        throw new Error("Restart changed the completed migration ledger");
    } finally {
      if (db.isTransaction) db.exec("ROLLBACK");
      db.close();
    }
  });

  it("GLOBALDB-11/12: Real open failure displays diagnosis; after repair, the user clicks to try again", async function () {
    this.timeout(180_000);
    await prepareV4ConversationE2E();
    await quitElectronAppGracefully();
    const path = join(getE2EAppDataPaths().appDataDir, "tasks-index.sqlite");
    const backup = `${path}.e2e-before`;
    await rename(path, backup);
    let moved = true;
    try {
      await mkdir(path);
      await browser.reloadSession();
      await reloadE2EElectronServiceBridge(browser);
      const loading = await $('[data-testid="database-startup-status"]');
      await loading.waitForDisplayed({ timeout: 60_000 });
      await expect(loading).toHaveAttribute("data-phase", "failed");
      await expect($('[contenteditable="true"]')).not.toBeDisplayed();
      await expect($('[data-testid="database-startup-retry"]')).toBeDisplayed();
      await expect($('[data-testid="database-startup-export-logs"]')).toBeDisplayed();
      await rm(path, { recursive: true });
      await rename(backup, path);
      moved = false;
      await expect(loading).toHaveAttribute("data-phase", "failed");
      await $('[data-testid="database-startup-retry"]').click();
      await loading.waitForDisplayed({ reverse: true, timeout: 60_000 });
    } finally {
      if (moved) {
        await rm(path, { recursive: true, force: true });
        await rename(backup, path);
      }
    }
  });
  it("GLOBALDB-27: After the ready Host exits, the refresh must wait for the new Host to complete preparation", async function () {
    this.timeout(180_000);
    await prepareV4ConversationE2E();
    const db = new DatabaseSync(join(getE2EAppDataPaths().appDataDir, "tasks-index.sqlite"));
    try {
      db.exec("BEGIN IMMEDIATE");
      const pid = await browser.electron.execute((electron) => {
        const hosts = electron.app
          .getAppMetrics()
          .filter((metric) => metric.name?.startsWith("pixcode-host"));
        if (hosts.length !== 1)
          throw new Error("This isolated case must have exactly one window Host");
        const pid = hosts[0]!.pid;
        process.kill(pid, "SIGKILL");
        return pid;
      });
      await browser.waitUntil(
        async () =>
          browser.electron.execute(
            (electron, previousPid) =>
              !electron.app.getAppMetrics().some((metric) => metric.pid === previousPid),
            pid,
          ),
        { timeout: 30_000 },
      );
      await browser.refresh();
      const loading = await $('[data-testid="root-startup-loading"]');
      await loading.waitForDisplayed({ timeout: 60_000 });
      await expect($('[data-testid="database-startup-silent"]')).toHaveAttribute(
        "data-database-phase",
        "waiting_for_lock",
      );
      await expect($('[data-testid="database-startup-status"]')).not.toExist();
      await expect($('[contenteditable="true"]')).not.toBeDisplayed();
      db.exec("COMMIT");
      await loading.waitForDisplayed({ reverse: true, timeout: 60_000 });
    } finally {
      if (db.isTransaction) db.exec("ROLLBACK");
      db.close();
    }
  });

  it("GLOBALDB-28: The parent directory of the historical project becomes a file, which does not block the default database preparation.", async function () {
    this.timeout(180_000);
    await prepareV4ConversationE2E();
    await quitElectronAppGracefully();
    const paths = getE2EAppDataPaths();
    const caseRoot = join(paths.workspace, ".pixcode-e2e", "database-startup-invalid-project");
    const parent = join(caseRoot, "former-parent");
    const project = join(parent, "old-project");
    const settingsPath = join(paths.appDataDir, "setting.json");
    const original = await readFile(settingsPath, "utf8");
    await mkdir(project, { recursive: true });
    const settings = JSON.parse(original);
    settings.recentProjects = [project];
    await writeFile(settingsPath, JSON.stringify(settings));
    await rename(parent, parent + ".backup");
    await writeFile(parent, "the previous directory was replaced");
    try {
      await browser.reloadSession();
      await reloadE2EElectronServiceBridge(browser);
      await $('[data-testid="database-startup-status"]').waitForDisplayed({
        reverse: true,
        timeout: 60_000,
      });
      await $('[contenteditable="true"]').waitForDisplayed({ timeout: 60_000 });
    } finally {
      await quitElectronAppGracefully();
      await writeFile(settingsPath, original);
      await rm(caseRoot, { recursive: true, force: true });
    }
  });
});
