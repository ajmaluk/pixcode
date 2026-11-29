import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { waitForWorkspaceApp, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { loginWithApiKey } from "#e2e/helpers/conversation-session";
import {
  SAVED_PROJECT_NAMES,
  MIGRATED_REMOTE_NAME,
  LEGACY_PINNED_TASK_IDS,
  CURRENT_IMPORTED_TASK_ID,
} from "#e2e/helpers/project-upgrade-order-fixture";

describe("Virtual project upgrade sequence", () => {
  it("VP28: Only the projects retained by the old settings will be migrated, historical tasks will not build projects, and the projects will be retained after refreshing.", async function () {
    this.timeout(90_000);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 45_000);
    const expected = ["PixCodeProject", MIGRATED_REMOTE_NAME, ...SAVED_PROJECT_NAMES];
    const readNames = () =>
      browser.execute(() =>
        [...document.querySelectorAll('[data-testid="project-section"] [data-project-name]')].map(
          (node) => node.getAttribute("data-project-name"),
        ),
      );
    await $('[data-project-name="empty-saved"]').waitForExist({ timeout: 30_000 });
    expect(await readNames()).toEqual(expected);
    for (const id of LEGACY_PINNED_TASK_IDS)
      expect(await $(`[data-testid="task-item-${id}"]`).isExisting()).toBe(false);
    await expect($(`[data-testid="task-item-${CURRENT_IMPORTED_TASK_ID}"]`)).toHaveText(
      expect.stringContaining("E2E_CURRENT_IMPORTED"),
    );
    const home = process.env.PIXCODE_E2E_HOME_DIR;
    if (!home) throw new Error("isolated E2E HOME required");
    const db = new DatabaseSync(join(home, ".pixcode/v2/tasks-index.sqlite"), { readOnly: true });
    try {
      expect(db.prepare("SELECT id FROM schema_migration").all()).toEqual([
        { id: "0005_projects" },
        { id: "0006_default_workspace_tasks" },
        { id: "0007_initial_workspace_order" },
        { id: "0008_remote_entry_deleted_cache" },
        // Reason for failure: After adding tasks_index migration (0009, two 0010), the complete list was not synchronized.
        { id: "0009_session_creation_commands" },
        { id: "0010_remote_task_ownership" },
        { id: "0010_task_worktree_root" },
      ]);
      expect(
        db
          .prepare(
            "SELECT project_id,workspace_path,archived FROM tasks WHERE task_id='e2e-system-default'",
          )
          .get(),
      ).toEqual({
        project_id: null,
        workspace_path: join(home, ".pixcode/workspace/default"),
        archived: 0,
      });
      expect(
        await $(
          '[data-testid="conversation-section"] [data-testid="task-item-e2e-system-default"]',
        ).getText(),
      ).toContain("E2E_SYSTEM_DEFAULT");
      for (const [name, archived, deleted] of [
        ["a-history", 0, 0],
        ["archived-history", 1, 0],
        ["deleted-history", 1, 1],
      ] as const) {
        expect(
          db
            .prepare(
              "SELECT project_id,workspace_path,title,archived,deleted FROM tasks WHERE task_id=?",
            )
            .get(`e2e-order-${name}`),
        ).toEqual({
          project_id: null,
          workspace_path: join(
            home,
            "PixCodeProject",
            ".pixcode-e2e",
            "project-upgrade-order",
            name,
          ),
          title: `E2E_ORDER_${name}`,
          archived,
          deleted,
        });
      }
      await expect(
        $('[data-testid="conversation-section"] [data-testid="task-item-e2e-order-a-history"]'),
      ).toHaveText(expect.stringContaining("E2E_ORDER_a-history"));
      expect(await $('[data-testid="task-item-e2e-order-archived-history"]').isExisting()).toBe(
        false,
      );
      expect(await $('[data-testid="task-item-e2e-order-deleted-history"]').isExisting()).toBe(
        false,
      );
      const upstream = db
        .prepare("SELECT id,time_applied FROM tasks_schema_migration ORDER BY id")
        .all();
      expect(upstream.map((row) => row.id)).toEqual([
        "0001_adopt_task_schema",
        "0002_provider_selection",
        "0003_official_glm_selection",
        "0004_project_execution_scopes",
        "0006_task_group_admissions",
        // Same as above: Added 0007 to the tasks library. The list is not synchronized after migration.
        "0007_task_permanent_deletion",
      ]);
      const projectAppliedAt = db
        .prepare("SELECT applied_at FROM schema_migration WHERE id='0005_projects'")
        .get()!.applied_at;
      expect(upstream.every((row) => Number(row.time_applied) <= Number(projectAppliedAt))).toBe(
        true,
      );
      expect(
        db
          .prepare("SELECT name FROM projects WHERE deleted=0 ORDER BY position")
          .all()
          .map((row) => row.name),
      ).toEqual(expected.filter((name) => name !== MIGRATED_REMOTE_NAME));
      expect(
        db.prepare("SELECT cached_name,initial_position FROM remote_project_entries").all(),
      ).toEqual([{ cached_name: MIGRATED_REMOTE_NAME, initial_position: 1 }]);
    } finally {
      db.close();
    }
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "project-upgrade-order.png"),
    );
    await browser.refresh();
    try {
      // The isolation fixture has no account login status; refreshing may return to the welcome page, reuse the real login steps and then check the sequence.
      const login = $('[data-testid="login-use-api-key-button"]');
      await browser.waitUntil(
        async () =>
          (await login.isExisting()) || (await $('[data-project-name="empty-saved"]').isExisting()),
        { timeout: 45_000 },
      );
      if (await login.isExisting()) await loginWithApiKey();
      await $('[data-project-name="empty-saved"]').waitForExist({ timeout: 45_000 });
    } catch (error) {
      await browser.saveScreenshot(
        join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "project-upgrade-refresh-failed.png"),
      );
      process.stderr.write(
        `VP28 refresh state: ${JSON.stringify(await browser.execute(() => ({ text: document.body.innerText.slice(0, 2000), url: location.href })))}\n`,
      );
      throw error;
    }
    expect(await readNames()).toEqual(expected);
    // The project node appearing first does not mean that the task row is visible. After refreshing, wait for the title that the user can read.
    await expect(
      $('[data-testid="conversation-section"] [data-testid="task-item-e2e-order-a-history"]'),
    ).toHaveText(expect.stringContaining("E2E_ORDER_a-history"));
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "project-upgrade-refreshed.png"),
    );
  });

  it("VP28: Old backend pinned rows remain hidden, current backend import session can still be unpinned and archived", async () => {
    for (const id of LEGACY_PINNED_TASK_IDS)
      expect(await $(`[data-testid="task-item-${id}"]`).isExisting()).toBe(false);
    const row = $(`[data-testid="task-item-${CURRENT_IMPORTED_TASK_ID}"]`);
    // The Chinese selector label below matches the zh-CN locale resource.
    await row.$('button[aria-label="取消置顶任务"], button[aria-label="Unpin task"]').click();
    const unpinned = $(
      `[data-testid="conversation-section"] [data-testid="task-item-${CURRENT_IMPORTED_TASK_ID}"]`,
    );
    await unpinned.waitForExist();
    // Unpinning will move the row to the task area, and you need to follow the new row to hover to display the desktop archiving operation.
    await unpinned.moveTo();
    await unpinned.$('button[data-testid^="task-archive-"]').click();
    await $(`[data-archive-confirming-task-id="${CURRENT_IMPORTED_TASK_ID}"]`).waitForExist();
    await unpinned.$('button[data-testid^="task-archive-"]').click();
    await unpinned.waitForExist({ reverse: true });
    const db = new DatabaseSync(
      join(process.env.PIXCODE_E2E_HOME_DIR!, ".pixcode/v2/tasks-index.sqlite"),
      { readOnly: true },
    );
    try {
      for (const id of LEGACY_PINNED_TASK_IDS)
        expect(
          db
            .prepare(
              "SELECT provider,pinned,archived,created_at,cli_created_at FROM tasks WHERE task_id=?",
            )
            .get(id),
        ).toEqual({
          provider: "claude",
          pinned: 1,
          archived: 0,
          created_at: 10,
          cli_created_at: 10,
        });
      expect(
        db
          .prepare("SELECT provider,migration_source,pinned,archived FROM tasks WHERE task_id=?")
          .get(CURRENT_IMPORTED_TASK_ID),
      ).toEqual({ provider: "glm", migration_source: "claudeCode", pinned: 0, archived: 1 });
    } finally {
      db.close();
    }
  });
});
