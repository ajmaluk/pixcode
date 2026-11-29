import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { DEFAULT_WORKSPACE, clearAppData } from "#e2e/helpers/desktop-app";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import { ensureProjectExpanded } from "#e2e/helpers/project-sidebar";
import {
  prepareV4ConversationE2E,
  selectV4TaskById,
  startNewV4Draft,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("FX13: Session isolation and desktop cold recovery after fork rollback", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Sessions with successful concurrent writes can still be opened across full process restarts after fork failure.", async function () {
    this.timeout(180_000);
    await prepareV4ConversationE2E();
    const firstPid = await browser.electron.execute(() => process.pid);
    let seeded: { pid: number; sessionId: string; marker: string } | undefined;
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: async () => {
        // Wait for all old Electron/Host/Agent to exit, and then create interleaving through the real store; do not directly change the CLI database row.
        // The old code will include successful writes from other sessions in the fork transaction and rollback, and the worker assertion will fail first.
        const worker = resolve(
          "../../apps/pixcode-cli/packages/adapters/tests/fixtures/session-transaction-process.ts",
        );
        const { stdout } = await promisify(execFile)(
          process.execPath,
          [
            "--import",
            "tsx",
            worker,
            "seed",
            join(homedir(), ".pixcode", "cli", "db", "db.sqlite"),
            DEFAULT_WORKSPACE,
          ],
          { env: { ...process.env, NODE_NO_WARNINGS: "1" } },
        );
        seeded = JSON.parse(stdout) as NonNullable<typeof seeded>;
        seedTaskMembership(seeded.sessionId);
      },
    });
    expect(await browser.electron.execute(() => process.pid)).not.toBe(firstPid);
    if (!seeded) throw new Error("FX13 is missing the real storage fixture result");
    await ensureProjectExpanded(DEFAULT_WORKSPACE);
    await selectV4TaskById(seeded.sessionId, 60_000);
    await waitForV4TimelineContaining(seeded.marker, 30_000);
    await startNewV4Draft();
    const secondPid = await browser.electron.execute(() => process.pid);
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE);
    expect(await browser.electron.execute(() => process.pid)).not.toBe(secondPid);
    await ensureProjectExpanded(DEFAULT_WORKSPACE);
    await selectV4TaskById(seeded.sessionId, 60_000);
    await waitForV4TimelineContaining(seeded.marker, 30_000);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === seeded?.sessionId && !snapshot.canStop,
      "FX13 did not restore the same session after restart",
      30_000,
    );
  });
});

function seedTaskMembership(sessionId: string): void {
  // Official desktop tasks have both Host membership and CLI history. Writing only the CLI will construct an incomplete fixture,
  // You cannot rely on sessions-index to backfill the sidebar. Only the Host ownership is added here, and the CLI library just verified is not changed.
  // Node's built-in SQLite only provides DatabaseSync; the old process has exited and the handle is closed before starting the new process.
  const database = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"));
  const now = Date.now();
  try {
    database
      .prepare(`
      INSERT INTO tasks (
        workspace_key, workspace_path, task_id, title, provider, mode,
        created_at, updated_at, meta_json
      ) VALUES (?, ?, ?, ?, 'glm', 'build', ?, ?, ?)
    `)
      .run(
        DEFAULT_WORKSPACE,
        DEFAULT_WORKSPACE,
        sessionId,
        sessionId,
        now,
        now,
        JSON.stringify({
          taskId: sessionId,
          title: sessionId,
          workspacePath: DEFAULT_WORKSPACE,
          createdAt: now,
          updatedAt: now,
          mode: "build",
          provider: "glm",
        }),
      );
  } finally {
    database.close();
  }
}
