# Legacy Session Restore Skill

## Background

Old version PixCode Session records back-up to `~/.pixcode-bak/v2/sessions`, current new edition PixCode Changed `~/.pixcode/cli/db/db.sqlite` As real... session/message/part Store, and use `~/.pixcode/v2/tasks-index.sqlite` Indexes as an app side task list. When you resume a historical task, the user needs to select the old agent, then the workspace that you want to restore, and finally the specific dialogue.

## Objective

- Add workspace skill `restore-legacy-sessions`, for guidance Agent Do the old session before restoration selection and validation.
- Provides read-only scanning scripts with candidates on three levels: angent, workspace, and review.
- Each candidate shows the old snapshot state, new CLI DB Status, task-index state, avoid re-entry.
- Skill Default only dry-run/Planning; The target range and rollback backup must be confirmed before a real library is available.

## Non-target

- Do not restart any old runtime.
- Don't put the old ones on the table. stream/queue/owner \_Other Organiser
- Not in Scan Script `db.sqlite` or `tasks-index.sqlite`.

## DataMap

- Old source:`~/.pixcode-bak/v2/sessions/{workspaceHash}/{legacyTaskId}.json`
- New session preferred stability in old snapshots session id; Back to old task id when missing.
- Old snapshot ID:`meta.taskId`
- Workspace separator:`workspaceIdentity?.trim() || workspacePath`
- CLI DB hit:`session.id = restoredTaskId`
- task-index Hit:`tasks.task_id = restoredTaskId and tasks.workspace_path = workspacePath`
- Unifiedly write when running back `glm`. From old snapshot `meta.provider` It's just a historical source, not written. task-index `provider` or CLI message `providerID`.
- Old session resume unwritten task-index `migration_source`I don't write. `meta_json.migrationSource`. This field is currently only used for original Claude Code import `claudeCode` Focus, avoid adding `legacy-session` These are not modelled synonyms.
- task-index `meta_json.taskId` Must be equal to `restoredTaskId`Unable to keep old snapshot `meta.taskId`, or UI will get legacy task id when reading meta.
- CLI DB has to write at the same time. `message` and `part`. Details Page From `part` Table returns the text and the order in which the tools are called, only `message.data.content` This could lead to an open but historically blank mandate.

## Skill Workstream

Default only scan backup sources `~/.pixcode-bak/v2/sessions`The destination is still the present. `~/.pixcode/cli/db/db.sqlite` and `~/.pixcode/v2/tasks-index.sqlite`. If you need to check the original directory, you must enter it visibly. `--legacy-dir ~/.pixcode/v2/sessions`.

1. Scan angent: `node .agents/skills/restore-legacy-sessions/scripts/scan-legacy-sessions.mjs agents`
2. Scanning workspace: `node .agents/skills/restore-legacy-sessions/scripts/scan-legacy-sessions.mjs workspaces --agent glm`
3. Scanning dialogue after user selects workspace: `node .agents/skills/restore-legacy-sessions/scripts/scan-legacy-sessions.mjs conversations --agent glm --workspace /path/to/workspace`
4. Do for selected conversation dry-run Classification:
   - `ready`: CLI DB and task-index It's all there.
   - `needs-cli-db`: task-index Existing, but CLI DB missing session, needs to rebuild real session from old snapshot.
   - `needs-task-index`: CLI DB already has, but task-index Missing index(s), additional index(s).
   - `needs-full-import`: Both sides are missing and need to be fully imported.
5. Confirms the need to implement the recovery script after the resumption of the individual dialogue: `node .agents/skills/restore-legacy-sessions/scripts/restore-conversation.mjs --snapshot ~/.pixcode-bak/v2/sessions/<workspaceHash>/<legacyTaskId>.json`

## Security constraints

- Two databases must be backed up before writing:`tasks-index.sqlite` and `db.sqlite`.
- Duplicate must wait: the real session that already exists does not overwrite the user follow-up dialogue.
- task-index Update must be kept already `pinned`,`archived`,`deleted`,`title_overridden`.
- task-index The old recovery process must be emptied when the conflict is updated `migration_source`, and keep `provider = "glm"`.
- CLI DB recovery must be written to at least one for every link message `text` part; You also need to keep a map tool part and add a copy of our message `parentID`.
- UI / restoration related realization `web-remote-replayable` Restore semantics to desktop `desktop-continuous` Main link.

## Authentication

- Scanning scripts can output a list of angents, workspaces, and conversions in the default path.
- JSON Output can be used `jq` Parsing.
- Skill structure passed. `quick_validate.py`.
- Execute after change has been completed `pnpm typecheck` and `pnpm lint`.
