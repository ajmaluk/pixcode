import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import { writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { isE2EHomeDirName } from "#e2e/helpers/e2e-runtime-paths";
import { DatabaseSync } from "node:sqlite";
import { DEFAULT_WORKSPACE, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";

const itemSelector = '[role="dialog"] [cmdk-item]';
const inputSelector = '[role="dialog"] [cmdk-input]';
const duplicateTitle = "E2E_COMMAND_CENTER_DUPLICATE";

describe("Command Center task with the same name is selected", () => {
  afterEach(async () => {
    const state = await browser.execute(() => ({
      dialog: document.querySelector('[role="dialog"]')?.textContent,
      tasks: Array.from(document.querySelectorAll("[data-task-item-key]")).map(
        (row) => row.textContent,
      ),
      tabs: (
        window as typeof window & { __pixcodeTabStoreE2E?: { getState(): unknown } }
      ).__pixcodeTabStoreE2E?.getState(),
    }));
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "command-center-state.json"),
      JSON.stringify(state, null, 2),
    );
  });

  before(async () => {
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 45_000);
    const home = process.env.PIXCODE_E2E_HOME_DIR;
    // At the same time, the isolation HOME of the unified runner and the old manual entrance is accepted, and writing to the daily user directory is prohibited.
    if (
      !home ||
      !(isE2EHomeDirName(basename(home)) || basename(home).startsWith("pixcode-command-center-"))
    ) {
      throw new Error("An isolated E2E HOME is required");
    }
    // Pure list fixture: prepares a task with the same name in an isolated index, without restoring the composition session or sending a model request.
    // node:sqlite only provides a synchronous interface, and the connection is closed immediately after the short transaction ends.
    const db = new DatabaseSync(join(home, ".pixcode/v2/tasks-index.sqlite"));
    try {
      const now = Date.now();
      const insert = db.prepare(`
        INSERT INTO tasks (
          workspace_key, workspace_path, task_id, title, created_at, updated_at, provider,
          host_id, root_path, cli_title, cli_title_source, cli_created_at,
          cli_updated_at, cli_last_outcome, cli_deleted, handoff_pending, meta_json
        ) VALUES (?, ?, ?, ?, ?, ?, 'glm', 'local', ?, ?, 'custom', ?, ?, 'completed', 0, 8, ?)
      `);
      db.exec("BEGIN IMMEDIATE");
      for (let index = 0; index < 4; index++) {
        const title = index === 2 ? "E2E_COMMAND_CENTER_OTHER" : duplicateTitle;
        const timestamp = now - index * 1000;
        const taskId = `e2e-command-center-${index}`;
        insert.run(
          DEFAULT_WORKSPACE,
          DEFAULT_WORKSPACE,
          taskId,
          title,
          timestamp,
          timestamp,
          DEFAULT_WORKSPACE,
          title,
          timestamp,
          timestamp,
          JSON.stringify({
            taskId,
            traceId: `trace-${taskId}`,
            title,
            workspacePath: DEFAULT_WORKSPACE,
            createdAt: timestamp,
            updatedAt: timestamp,
            mode: "build",
            provider: "glm",
            status: "completed",
          }),
        );
      }
      db.exec("COMMIT");
    } finally {
      db.close();
    }
    // Direct writing to SQLite does not release task delta; only by restarting the Host holding the source snapshot can the new fixture be read.
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 45_000);
  });

  it("CC-SELECT-01: Three recent tasks with the same name only highlight the line pointed by the mouse/keyboard", async () => {
    // Recent tasks are filtered by the current project; the first launched global draft does not belong to the index fixture's project.
    await startDraftFromProject(DEFAULT_WORKSPACE);
    const evidence = [];
    for (const theme of ["pixcode-light", "pixcode-dark"]) {
      await browser.execute((value) => {
        const actions = (
          window as typeof window & {
            __testActions?: { setTheme(theme: string): void };
          }
        ).__testActions;
        if (!actions) throw new Error("Missing theme test action");
        actions.setTheme(value);
      }, theme);
      await $('[data-testid="sidebar-search-open"]').click();
      await $(inputSelector).waitForDisplayed();
      await $('[role="dialog"]')
        // zh-CN locale copy: the tab selector accepts the localized zh-CN label.
        .$('.//button[@role="tab" and (normalize-space(.)="任务" or normalize-space(.)="Tasks")]')
        .click();
      await browser.waitUntil(async () => (await $$(itemSelector).length) === 4, {
        timeout: 5000,
        timeoutMsg: "Recent tasks should show four isolated-index fixtures",
      });
      const rows = await $$(itemSelector);
      expect(await rows[0]!.getText()).toContain(duplicateTitle);
      expect(await rows[1]!.getText()).toContain(duplicateTitle);
      expect(await rows[3]!.getText()).toContain(duplicateTitle);
      for (const width of ["", "360px"]) {
        // Narrow container authentication sharing panel; does not claim to cover mobile shared-host connections.
        await browser.execute((value) => {
          (document.querySelector('[role="dialog"]') as HTMLElement).style.maxWidth = value;
        }, width);
        for (const index of [0, 1, 3, 2]) {
          await rows[index]!.moveTo();
          await expectOnlySelected(index);
        }
        await $(inputSelector).click();
        await browser.keys("Home");
        await expectOnlySelected(0);
        await browser.keys("ArrowDown");
        await expectOnlySelected(1);
        await browser.keys("ArrowUp");
        await expectOnlySelected(0);
        evidence.push({ theme, width: width || "default", selected: await readSelected() });
      }
      await browser.keys("Escape");
    }
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "command-center-selection.json"),
      JSON.stringify(evidence, null, 2),
    );
  });
});

async function readSelected() {
  return browser.execute(
    (selector) =>
      Array.from(document.querySelectorAll(selector))
        .map((row, index) => ({ index, selected: row.getAttribute("aria-selected") }))
        .filter((row) => row.selected === "true")
        .map((row) => row.index),
    itemSelector,
  );
}

async function expectOnlySelected(index: number) {
  await browser.waitUntil(
    async () => JSON.stringify(await readSelected()) === JSON.stringify([index]),
    {
      timeout: 3000,
      timeoutMsg: `Only row ${index} should be selected`,
    },
  );
}
