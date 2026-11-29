import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  PROVIDER_READINESS_HISTORY_SESSION_ID,
  seedProviderReadinessHistoryFixture,
} from "./provider-readiness-history-fixture.js";

export const TASK_INDEX_ROW_AUTHORITY_TOTAL = 25;
export const TASK_INDEX_ROW_AUTHORITY_MISSING_SUMMARY_ID = "sess_e2e_task_index_only_24";
export const TASK_INDEX_ROW_AUTHORITY_MISSING_SUMMARY_TITLE =
  "E2E_TASK_INDEX_ONLY_24 persistent task without a summary";
export const TASK_INDEX_ROW_AUTHORITY_TASK_IDS = [
  PROVIDER_READINESS_HISTORY_SESSION_ID,
  ...Array.from(
    { length: TASK_INDEX_ROW_AUTHORITY_TOTAL - 1 },
    (_, index) => `sess_e2e_task_index_only_${String(index + 1).padStart(2, "0")}`,
  ),
];

interface SeedTaskIndexRowAuthorityFixtureOptions {
  cliEntryPoint: string;
  e2eHomeDir: string;
  workspacePath: string;
}

/**
 * Provision 25 tasks-index lines, but only have 1 of them with a real CLI session summary.
 *
 * Bug root cause: The old list regards sessions-index snapshot as the left table, and persistent tasks with missing summaries will be deleted during cold start.
 * disappear. Here we use real SQLite to construct 1 equivalent class with digest and 24 without digest, and verify that the row set is only determined by tasks-index.
 */
export async function seedTaskIndexRowAuthorityFixture(
  options: SeedTaskIndexRowAuthorityFixtureOptions,
): Promise<void> {
  await seedProviderReadinessHistoryFixture(options);

  // Node's current built-in SQLite only provides DatabaseSync; the fixture is executed before Electron/Host starts.
  // There is no competition with the product process for the handle, and it is closed immediately after writing.
  const database = new DatabaseSync(
    join(options.e2eHomeDir, ".pixcode", "v2", "tasks-index.sqlite"),
  );
  const insert = database.prepare(`
    INSERT INTO tasks (
      workspace_key, workspace_path, workspace_identity, task_id, title, task_status,
      provider, mode, model, migration_source, forked_from_task_id, cron_automation_id,
      created_at, updated_at, unread_at, pinned, archived, deleted, title_overridden,
      searchable_text, meta_json
    ) VALUES (?, ?, null, ?, ?, ?, 'glm', 'build', 'missing-model', null, null,
      null, ?, ?, null, 0, 0, 0, 1, ?, ?)
  `);
  const baseTimestamp = Date.now() - 120_000;

  database.exec("begin immediate");
  try {
    for (let index = 1; index < TASK_INDEX_ROW_AUTHORITY_TOTAL; index += 1) {
      const taskId = TASK_INDEX_ROW_AUTHORITY_TASK_IDS[index];
      if (!taskId) {
        throw new Error(`task row authority fixture is missing taskId at index ${index}`);
      }
      const isMissingSummarySentinel = taskId === TASK_INDEX_ROW_AUTHORITY_MISSING_SUMMARY_ID;
      const title = isMissingSummarySentinel
        ? TASK_INDEX_ROW_AUTHORITY_MISSING_SUMMARY_TITLE
        : `E2E_TASK_INDEX_ONLY_${String(index).padStart(2, "0")} persistent task without a summary`;
      const status = isMissingSummarySentinel ? "running" : "completed";
      const createdAt = baseTimestamp - index * 1_000;
      const updatedAt = createdAt + 500;
      const meta = {
        taskId,
        traceId: `trace_${taskId}`,
        title,
        titleOverridden: true,
        workspacePath: options.workspacePath,
        createdAt,
        updatedAt,
        mode: "build",
        model: "missing-model",
        provider: "glm",
        status,
      };

      insert.run(
        options.workspacePath,
        options.workspacePath,
        taskId,
        title,
        status,
        createdAt,
        updatedAt,
        title,
        JSON.stringify(meta),
      );
    }
    database.exec("commit");
  } catch (error) {
    database.exec("rollback");
    throw error;
  } finally {
    database.close();
  }
}
