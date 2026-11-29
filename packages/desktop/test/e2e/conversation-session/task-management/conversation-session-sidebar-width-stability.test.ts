import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DEFAULT_WORKSPACE, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";

const projectId = "E2E_SIDEBAR_WIDTH";
const projectSelector = `[data-project-id="${projectId}"]`;
// The Chinese selector label below matches the zh-CN locale resource.
const moreSelector = './/button[normalize-space(.)="显示更多" or normalize-space(.)="Show more"]';

// Synthetic indexing only prepares paginated/long title layouts, does not resume these tasks, and does not request models.
async function seedTaskRows() {
  const home = process.env.PIXCODE_E2E_HOME_DIR;
  // Reason: The batch runner uses runId to isolate HOME and cannot require the fixed directory name of the old manual execution.
  // Reason for repair: Windows CI single WDIO job uses the default `.e2e-home` (without runId suffix), which is also an isolated HOME.
  if (!home || !/^(?:pixcode-sidebar-width-|\.e2e-home(?:-|$))/u.test(basename(home)))
    throw new Error("Isolated HOME required");
  const root = join(home, "E2E_SIDEBAR_WIDTH_ROOT");
  await mkdir(root, { recursive: true });
  const db = new DatabaseSync(join(home, ".pixcode/v2/tasks-index.sqlite"));
  try {
    const now = Date.now();
    db.exec("BEGIN IMMEDIATE");
    db.prepare(
      "INSERT INTO projects(project_id,host_id,name,position,created_at,updated_at) VALUES(?,'local',?,-1,?,?)",
    ).run(projectId, projectId, now, now);
    db.prepare(
      "INSERT INTO project_roots(project_id,root_path,position,is_primary) VALUES(?,?,0,1)",
    ).run(projectId, root);
    const insert =
      db.prepare(`INSERT INTO tasks(workspace_key,workspace_path,task_id,title,created_at,updated_at,provider,host_id,root_path,project_id,cli_title,cli_title_source,cli_created_at,cli_updated_at,cli_last_outcome,cli_deleted,handoff_pending)
      VALUES(?,?,?,?,?,?,'glm','local',?,?,?,'custom',?,?,'completed',0,8)`);
    for (const group of [projectId, null]) {
      for (let index = 0; index < 25; index++) {
        const id = `E2E_WIDTH_${group ?? "TASKS"}_${index}`;
        const title =
          index % 3 === 0 ? `E2E_LONG_${"W".repeat(55)}_${index}` : `E2E_SHORT_${index}`;
        insert.run(root, root, id, title, now, now, root, group, title, now, now);
      }
    }
    db.exec("COMMIT");
  } finally {
    db.close();
  }
}

async function sampleWidths() {
  return browser.executeAsync(
    (
      done: (value: Array<{ grid: number; section: number; width: number; left: number }>) => void,
    ) => {
      const samples: Array<{ grid: number; section: number; width: number; left: number }> = [];
      const start = performance.now();
      const tick = () => {
        const grid = document.querySelector('[data-purpose-section-list="true"]')!;
        for (const button of Array.from(grid.querySelectorAll("button")).filter((node) =>
          /^(显示更多|Show more)$/.test(node.textContent?.trim() ?? ""),
        )) {
          const rect = button.getBoundingClientRect();
          samples.push({
            grid: grid.getBoundingClientRect().width,
            section: button
              .closest('[data-testid="project-section"], [data-testid="conversation-section"]')!
              .getBoundingClientRect().width,
            width: rect.width,
            left: rect.left,
          });
        }
        if (performance.now() - start >= 1200) done(samples);
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
  );
}

describe("Item sidebar length title width", () => {
  it("VP-WIDTH-01: Partition/display more does not jump when at rest, indentation is stable and paging is normal", async function () {
    this.timeout(90_000);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 45_000);
    // The old fixture lacks a provider and is filtered by the list; the seeding is stopped to prevent the Host snapshot from reading old data.
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: seedTaskRows,
    });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 45_000);
    const project = $(projectSelector);
    await project.waitForDisplayed();
    const tasks = $('[data-testid="conversation-section"]');
    for (const section of [project, tasks]) {
      await section.$(moreSelector).waitForExist();
      expect(await section.$$("[data-task-item-key]").length).toBe(5);
    }
    // Stop in the conversation area, exclude title hover animation; continuously observe the real ResizeObserver loop.
    await $('[data-workspace-conversation-frame="true"]').moveTo();
    const evidence = [];
    for (const theme of ["pixcode-light", "pixcode-dark"]) {
      await browser.execute((value) => {
        const actions = (
          window as typeof window & { __testActions?: { setTheme(theme: string): void } }
        ).__testActions;
        if (!actions) throw new Error("Missing theme entry");
        actions.setTheme(value);
      }, theme);
      await browser.waitUntil(() =>
        browser.execute(
          (value) => document.documentElement.classList.contains(`theme-${value}`),
          theme,
        ),
      );
      for (const maxWidth of ["240px", "none"]) {
        // Only changes the container constraints of the shared component, without bypassing the layout or modifying the title state; the narrow container represents the mobile sidebar.
        await browser.execute((value) => {
          (
            document.querySelector('[data-purpose-section-list="true"]') as HTMLElement
          ).style.maxWidth = value;
        }, maxWidth);
        const samples = await sampleWidths();
        evidence.push({ theme, maxWidth, samples });
        expect(samples.length).toBeGreaterThan(10);
        expect(
          Math.max(...samples.map((sample) => sample.section - sample.grid)),
        ).toBeLessThanOrEqual(1);
        // The text specifications for subsequent paging retain the indentation; verify that the positions of the two areas are stable, and the old version is no longer forced to be centered.
        for (const parity of [0, 1]) {
          const positions = samples
            .filter((_, index) => index % 2 === parity)
            .map((sample) => sample.left);
          expect(Math.max(...positions) - Math.min(...positions)).toBeLessThanOrEqual(1);
        }
        const projectWidths = samples
          .filter((_, index) => index % 2 === 0)
          .map((sample) => sample.width);
        expect(Math.max(...projectWidths) - Math.min(...projectWidths)).toBeLessThanOrEqual(1);
      }
    }
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "sidebar-width-samples.json"),
      JSON.stringify(evidence),
    );
    for (const section of [project, tasks]) {
      const more = section.$(moreSelector);
      for (const count of [10, 15, 20, 25]) {
        await more.scrollIntoView();
        await more.click();
        await browser.waitUntil(
          async () => (await section.$$("[data-task-item-key]").length) === count,
        );
      }
      expect(await section.$(moreSelector).isExisting()).toBe(false);
    }
    await project.scrollIntoView();
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "sidebar-width-stable.png"),
    );
  });
});
