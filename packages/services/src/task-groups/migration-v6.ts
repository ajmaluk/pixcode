// Frozen 0006 only adds SQL; subsequent structural adjustments must add migrations and cannot be followed by running the Repo to modify the checksum.
export const TASK_GROUP_ADMISSIONS_SQL = `
CREATE TABLE IF NOT EXISTS task_group_admissions (
  workspace_key TEXT NOT NULL,
  task_id TEXT NOT NULL,
  system_kind TEXT,
  user_organized INTEGER NOT NULL DEFAULT 0,
  creation_id TEXT,
  PRIMARY KEY (workspace_key, task_id)
);`;
