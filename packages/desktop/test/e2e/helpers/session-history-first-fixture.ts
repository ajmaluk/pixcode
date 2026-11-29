import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { seedProviderReadinessHistoryFixture } from "./provider-readiness-history-fixture.js";

export const HISTORY_FIRST_SESSION = "sess_e2e_history_first";
export const HISTORY_FIRST_FAILED_SESSION = "sess_e2e_history_first_failed";
export const HISTORY_FIRST_TEXT = "E2E_HISTORY_FIRST persisted history body";

export async function seedSessionHistoryFirstFixture(options: {
  cliEntryPoint: string;
  e2eHomeDir: string;
  workspacePath: string;
  providerId: string;
  modelId: string;
  thoughtLevel?: string;
  legacyTitleHandoff?: boolean;
}) {
  for (const sessionId of options.legacyTitleHandoff
    ? [HISTORY_FIRST_SESSION]
    : [HISTORY_FIRST_SESSION, HISTORY_FIRST_FAILED_SESSION]) {
    await seedProviderReadinessHistoryFixture({
      ...options,
      history: {
        sessionId,
        title:
          sessionId === HISTORY_FIRST_SESSION ? "E2E_HISTORY_FIRST" : "E2E_HISTORY_FIRST_FAILURE",
        userText: "E2E_HISTORY_FIRST history question",
        assistantText:
          sessionId === HISTORY_FIRST_SESSION
            ? HISTORY_FIRST_TEXT
            : `${HISTORY_FIRST_TEXT}\n\n${Array.from({ length: 80 }, (_, i) => `History paragraph ${i + 1}: still readable after the initialization failure.`).join("\n\n")}`,
        assistantInputTokens: 10,
        assistantOutputTokens: 10,
        modelId: options.modelId,
        runtimeProviderId: options.providerId,
        taskProviderId: "glm",
      },
    });
    // The general fixture is used to test the missing provider; here, the durable model selection of the formal session is completed, and the ready is verified for subsequent development.
    const database = new DatabaseSync(
      join(options.e2eHomeDir, ".pixcode", "cli", "db", "db.sqlite"),
    );
    try {
      // Older versions may store different lexical path representations; the real Host is still opened from the original attachment and cannot be corrected by relocation.
      if (sessionId === HISTORY_FIRST_SESSION) {
        database
          .prepare("UPDATE session SET directory = ?, path = ? WHERE id = ?")
          .run(options.workspacePath + sep, options.workspacePath + sep, sessionId);
      }
      database
        .prepare(`INSERT INTO session_entry (id, session_id, type, time_created, time_updated, data)
      VALUES (?, ?, 'runtime/model_selection', ?, ?, ?)`)
        .run(
          `entry_model_${sessionId}`,
          sessionId,
          Date.now(),
          Date.now(),
          JSON.stringify({
            modelSelection: {
              providerId: options.providerId,
              modelId: options.modelId,
              ...(options.thoughtLevel
                ? { options: { reasoningLevel: options.thoughtLevel } }
                : {}),
            },
          }),
        );
    } finally {
      database.close();
    }
  }
  if (!options.legacyTitleHandoff) {
    // The ordinary history does not take over the old Host title; the migration scenario retains the old intention in the independent HOME and accepts it separately.
    const database = new DatabaseSync(
      join(options.e2eHomeDir, ".pixcode", "v2", "tasks-index.sqlite"),
    );
    try {
      database
        .prepare(`UPDATE tasks SET title_overridden = 0,
        meta_json = json_set(meta_json, '$.titleOverridden', json('false'))
        WHERE task_id IN (?, ?)`)
        .run(HISTORY_FIRST_SESSION, HISTORY_FIRST_FAILED_SESSION);
    } finally {
      database.close();
    }
  } else {
    const database = new DatabaseSync(
      join(options.e2eHomeDir, ".pixcode", "cli", "db", "db.sqlite"),
    );
    try {
      // If the titles at both ends are different, the actual placement of the handover must be observed, and the originally identical title cannot be used to create a pass.
      database
        .prepare("UPDATE session SET title = 'E2E_BEFORE_TITLE_HANDOFF' WHERE id = ?")
        .run(HISTORY_FIRST_SESSION);
    } finally {
      database.close();
    }
  }
  const root = join(options.workspacePath, ".pixcode", "history-first-e2e");
  await mkdir(root, { recursive: true });
  const script = join(root, "resume-gate.mjs");
  // The file event barrier proves that the first frame does not wait for hooks; there is no need to fix sleep to guess the initialization progress.
  await writeFile(
    script,
    `import { watch } from 'node:fs';
import { writeFile, appendFile, access } from 'node:fs/promises';
const [entered, release] = process.argv.slice(2);
await appendFile(${JSON.stringify(join(root, "attempts"))}, 'resume\\n');
await new Promise((resolve, reject) => {
  const checkReleased = async () => {
    try { await access(release); watcher.close(); resolve(); } catch {}
  };
  const watcher = watch(${JSON.stringify(root)}, checkReleased);
  watcher.on('error', reject);
  // Release may already exist when restarting; subscribe first and then read conditions, and cannot only rely on the next directory event.
  writeFile(entered, 'entered').then(checkReleased, reject);
});
process.stdout.write('{}');
`,
  );
  const config = join(options.e2eHomeDir, ".pixcode", "cli", "config.json");
  const settings = JSON.parse(await readFile(config, "utf8").catch(() => "{}"));
  await writeFile(
    config,
    JSON.stringify({
      ...settings,
      hooks: {
        enabled: true,
        events: {
          SessionStart: [
            {
              matcher: "resume",
              hooks: [
                {
                  type: "process",
                  command: process.execPath,
                  args: [script, join(root, "entered"), join(root, "release")],
                  timeoutMs: 120_000,
                },
              ],
            },
          ],
        },
      },
    }),
  );
}
