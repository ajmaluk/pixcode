import { access, mkdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DEFAULT_WORKSPACE, clearAppData, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";

const home = process.env.PIXCODE_E2E_HOME_DIR!;
const prefix = "e2e-bulk-archive-";
const control = `${prefix}active`;
// The attachment of prefix0 is referenced by the reserved ordinary task; prefix24 has pending input and cannot be deleted this time.
const sharedOwner = `${prefix}0`;
const pendingTask = `${prefix}24`;
const artifactDir = join(home, ".pixcode/cli/artifacts", sharedOwner);

describe("TSL39: Delete all archive tasks with one click", () => {
  after(async () => {
    await clearAppData();
  });
  it("Pre-check 25 folded archives in batches: cancel without writing, delete deletable items after confirmation and retain referenced attachments and ordinary tasks", async function () {
    this.timeout(240000);
    // Reason for repair: When running wdio directly, the default HOME is `.e2e-home` (without runId suffix). The old guard only recognizes
    // `.e2e-home-*`, false positive when running CI/local single; both isolation directory names only exist in E2E runner.
    if (!home || !/^\.e2e-home(?:-|$)/u.test(basename(home)))
      throw new Error("isolated E2E HOME required");
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 45000);
    // The old fixture relies on the removed runner switch and only has the Host digest, which cannot validate the current CLI delete command.
    // After the process exits, the complete history of the two databases is prepared and cold start is read; in the execution phase, deletion is only sent through the real UI.
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: async () => {
        const db = new DatabaseSync(join(home, ".pixcode/v2/tasks-index.sqlite"));
        const cli = new DatabaseSync(join(home, ".pixcode/cli/db/db.sqlite"));
        try {
          const project = db
            .prepare("SELECT project_id FROM project_roots WHERE root_path=? LIMIT 1")
            .get(DEFAULT_WORKSPACE) as { project_id: string };
          const now = Date.now();
          for (let i = 0; i < 26; i++) {
            const id = i === 25 ? control : `${prefix}${i}`;
            const title = `E2E_BULK_ARCHIVE_${i}`,
              archived = i === 25 ? 0 : 1;
            cli
              .prepare(
                "INSERT INTO session(id,project_id,slug,directory,title,version,time_created,time_updated,title_source,last_outcome) VALUES(?,?,?,?,?,'1',?,?,'custom','completed')",
              )
              .run(id, "e2e-bulk-cli-scope", id, DEFAULT_WORKSPACE, title, now, now);
            db.prepare(
              "INSERT INTO tasks(workspace_key,workspace_path,task_id,title,provider,created_at,updated_at,host_id,root_path,project_id,archived,cli_title,cli_title_source,cli_created_at,cli_updated_at,cli_last_outcome,cli_deleted,meta_json) VALUES(?,?,?,?,'glm',?,?,'local',?,?,?,?, 'custom',?,?,'completed',0,?)",
            ).run(
              DEFAULT_WORKSPACE,
              DEFAULT_WORKSPACE,
              id,
              title,
              now,
              now,
              DEFAULT_WORKSPACE,
              project.project_id,
              archived,
              title,
              now,
              now,
              JSON.stringify({
                taskId: id,
                traceId: id,
                title,
                workspacePath: DEFAULT_WORKSPACE,
                createdAt: now,
                updatedAt: now,
                mode: "build",
                archived: Boolean(archived),
              }),
            );
          }
          // Ordinary tasks refer to prefix0 attachments: the preflight must list the retained attachments, and the files will still be there after deletion.
          cli
            .prepare(
              "INSERT INTO message(id,session_id,time_created,time_updated,data) VALUES('e2e-bulk-ref-msg',?,1,1,?)",
            )
            .run(control, JSON.stringify({ role: "user" }));
          cli
            .prepare(
              "INSERT INTO part(id,message_id,session_id,time_created,time_updated,data) VALUES('e2e-bulk-ref-part','e2e-bulk-ref-msg',?,1,1,?)",
            )
            .run(
              control,
              JSON.stringify({ type: "file", url: `pixcode-artifact://${sharedOwner}/shared` }),
            );
          await mkdir(artifactDir, { recursive: true });
          await writeFile(join(artifactDir, "shared.png"), "E2E_BULK_SHARED_ATTACHMENT");
          await writeFile(join(artifactDir, "private.txt"), "E2E_BULK_PRIVATE_ATTACHMENT");
        } finally {
          db.close();
          cli.close();
        }
      },
    });
    await browser.execute(() => {
      (
        window as typeof window & { __testActions: { setLocale(value: string): void } }
      ).__testActions.setLocale("zh-CN");
    });
    expect(readCounts()).toEqual({
      archived: 25,
      deleted: 0,
      active: 1,
      cliRows: 26,
      cliDeleted: 0,
    });
    const removedVisitKey = `pixcode-browser-recent-visits:${JSON.stringify([DEFAULT_WORKSPACE, "", `${prefix}0`])}`;
    const retainedVisitKey = `pixcode-browser-recent-visits:${JSON.stringify([DEFAULT_WORKSPACE, "", control])}`;
    await browser.execute(
      (keys) => {
        const visit = JSON.stringify([
          {
            url: "https://example.test/browser-history",
            title: "Browser history",
            faviconUrl: null,
            lastVisitedAt: Date.now(),
          },
        ]);
        localStorage.setItem(keys.removed, visit);
        localStorage.setItem(keys.retained, visit);
      },
      { removed: removedVisitKey, retained: retainedVisitKey },
    );
    // One item in the second batch (after item 20) has a pending entry and must be itemized by preflight as it cannot be deleted.
    const pendingDb = new DatabaseSync(join(home, ".pixcode/cli/db/db.sqlite"));
    try {
      pendingDb
        .prepare(
          "INSERT INTO session_input(id,session_id,kind,delivery,payload,admitted_sequence,status,time_created,time_updated) VALUES('e2e-bulk-queued',?,'prompt','queue','{}',1,'admitted',1,1)",
        )
        .run(pendingTask);
    } finally {
      pendingDb.close();
    }
    // Only observe but not intercept: record the number of batch pre-check RPCs and the progress of pop-up windows, proving that progress is made in batches (20+5) rather than item by item.
    await browser.execute(() => {
      const original = MessagePort.prototype.postMessage;
      const probe = { calls: 0, progress: [] as string[] };
      (window as typeof window & { __tsl39Preflight?: typeof probe }).__tsl39Preflight = probe;
      MessagePort.prototype.postMessage = function (message: unknown, options?: unknown) {
        if (
          message instanceof Uint8Array &&
          new TextDecoder().decode(message).includes("previewArchivedTaskDeletions")
        )
          probe.calls++;
        return Reflect.apply(
          original,
          this,
          options === undefined ? [message] : [message, options],
        );
      };
      new MutationObserver(() => {
        const text = document.querySelector(
          '[data-confirm-intent="archive-management-delete"]',
        )?.textContent;
        // The Chinese pattern below matches the zh-CN locale resource.
        const value = text?.match(/正在检查 (\d+\/\d+) 个会话/u)?.[1];
        if (value && probe.progress.at(-1) !== value) probe.progress.push(value);
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    const preflight = () =>
      browser.execute(
        () =>
          (
            window as typeof window & {
              __tsl39Preflight: { calls: number; progress: string[] };
            }
          ).__tsl39Preflight,
      );
    await $('[data-testid="task-settings-button"]').click();
    await $('[data-testid="settings-section-nav-archives"]').click();
    await $('[data-testid="archive-management"]').waitForDisplayed();
    // Group collapse has no row DOM; the batch target must be from the full authoritative collection and cannot just remove rendered rows.
    expect(await $$('[data-testid="archive-task"]').length).toBe(0);
    const removeAll = $('[data-testid="archive-delete-all"]');
    await removeAll.click();
    const confirmation = $('[data-confirm-intent="archive-management-delete"]');
    await expect(confirmation).toHaveText(expect.stringContaining("25"));
    await browser.keys("Escape");
    await confirmation.waitForExist({ reverse: true });
    const historyAfterCancel = await browser.execute(
      (key) => localStorage.getItem(key),
      removedVisitKey,
    );
    expect(historyAfterCancel).not.toBeNull();
    expect(readCounts()).toEqual({
      archived: 25,
      deleted: 0,
      active: 1,
      cliRows: 26,
      cliDeleted: 0,
    });
    const callsBeforeConfirm = (await preflight()).calls;
    await browser.execute(() => {
      (
        window as typeof window & { __tsl39Preflight: { progress: string[] } }
      ).__tsl39Preflight.progress = [];
    });
    await removeAll.click();
    await expect(confirmation).toHaveText(expect.stringContaining("25"));
    const confirmButton = $('[data-testid="confirm-dialog-confirm"]');
    await expect(confirmButton).toHaveText("永久删除 24 个会话", { wait: 60000 });
    await expect(confirmButton).toBeEnabled();
    // 25 items are divided into two batches: only 2 batch pre-inspections are issued, the progress jumps from 0 to 20 and then completed, without advancing item by item.
    const checked = await preflight();
    expect(checked.calls - callsBeforeConfirm).toBe(2);
    // The last batch of 25/25 was submitted in the same round as the result list and may not be rendered separately, so it is not included in the comparison.
    expect(checked.progress.filter((value) => value !== "25/25")).toEqual(["0/25", "20/25"]);
    await expect(confirmation).toHaveText(
      expect.stringContaining("附件 shared.png：被 E2E_BULK_ARCHIVE_25 引用，保留文件"),
    );
    await expect(confirmation).toHaveText(
      expect.stringMatching(/本次无法删除\s*• E2E_BULK_ARCHIVE_24 · .*任务仍在运行或有待处理输入/u),
    );
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "delete-all-archived-tasks-preflight.png"),
    );
    await confirmButton.click();
    // Permanently delete the storage control plane without cold recovery of 24 Agent runtimes.
    await browser.waitUntil(() => readCounts().cliRows === 2, { timeout: 120000 });
    expect(readCounts()).toEqual({
      archived: 1,
      deleted: 0,
      active: 1,
      cliRows: 2,
      cliDeleted: 0,
    });
    // Attachments referenced by retained sessions are left, and exclusive attachments for the same session are deleted.
    await access(join(artifactDir, "shared.png"));
    await expect(access(join(artifactDir, "private.txt"))).rejects.toThrow();
    await expect(removeAll).toBeEnabled();
    const visitsAfterDelete = await browser.execute(
      (keys) => ({
        removed: localStorage.getItem(keys.removed),
        retained: localStorage.getItem(keys.retained),
      }),
      { removed: removedVisitKey, retained: retainedVisitKey },
    );
    expect(visitsAfterDelete.removed).toBeNull();
    expect(visitsAfterDelete.retained).not.toBeNull();
    expect(await $$('[data-testid="archive-group"]').length).toBe(1);
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "delete-all-archived-tasks.png"),
    );
  });
});

function readCounts() {
  const db = new DatabaseSync(join(home, ".pixcode/v2/tasks-index.sqlite"), { readOnly: true });
  const cli = new DatabaseSync(join(home, ".pixcode/cli/db/db.sqlite"), { readOnly: true });
  try {
    return {
      ...(db
        .prepare(
          "SELECT sum(archived=1 AND cli_deleted=0) AS archived, sum(cli_deleted=1) AS deleted, sum(task_id=? AND archived=0 AND cli_deleted=0) AS active FROM tasks WHERE task_id LIKE ?",
        )
        .get(control, `${prefix}%`) as { archived: number; deleted: number; active: number }),
      ...(cli
        .prepare(
          "SELECT count(*) AS cliRows, sum(time_deleted IS NOT NULL) AS cliDeleted FROM session WHERE id LIKE ?",
        )
        .get(`${prefix}%`) as { cliRows: number; cliDeleted: number }),
    };
  } finally {
    db.close();
    cli.close();
  }
}
