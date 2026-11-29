import type { DatabaseSync } from "node:sqlite";
import {
  resolveWorkspaceKey,
  parseRemoteWorkspaceIdentity,
  remoteHostIdFromWorkspaceIdentity,
} from "@pixcode/shared";
import { tableExists } from "#src/project-storage/schema.js";

export const HANDOFF_DELETE = 1;
export const HANDOFF_TITLE = 2;
export const HANDOFF_ORPHAN = 4;
export const OWNERSHIP_DECIDED = 8;

export function hostForWorkspace(workspaceKey: string): { hostId: string; kind: string } {
  const parsed = parseRemoteWorkspaceIdentity(workspaceKey);
  return {
    hostId: remoteHostIdFromWorkspaceIdentity(workspaceKey) ?? "local",
    kind: parsed?.kind ?? "local",
  };
}

export function ensureHost(db: DatabaseSync, workspaceKey: string, ownerHostId?: string): string {
  const { hostId, kind } = ownerHostId
    ? { hostId: ownerHostId, kind: ownerHostId === "local" ? "local" : "server" }
    : hostForWorkspace(workspaceKey);
  db.prepare(
    "INSERT OR IGNORE INTO hosts(host_id,kind,position) VALUES(?,?,(SELECT count(*) FROM hosts))",
  ).run(hostId, kind);
  return hostId;
}

export function uniqueRootProject(
  db: DatabaseSync,
  hostId: string,
  rootPath: string,
): string | null {
  const projects = db
    .prepare(`SELECT p.project_id FROM projects p JOIN project_roots r USING(project_id)
    WHERE p.host_id=? AND p.deleted=0 AND r.root_path=? LIMIT 2`)
    .all(hostId, rootPath) as { project_id: string }[];
  return projects.length === 1 ? projects[0]!.project_id : null;
}

/** Persistent parent facts for the same workspace take precedence over directory matching; directory guessing cannot be fallen back when the parent reference is missing. */
function discoveredProject(
  db: DatabaseSync,
  row: {
    workspace_key: string;
    task_id: string;
    root_path: string;
    host_id: string;
    forked_from_task_id?: string | null;
  },
): string | null {
  if (row.forked_from_task_id) {
    const parent = db
      .prepare(`SELECT t.project_id FROM tasks t JOIN projects p USING(project_id)
      WHERE t.workspace_key=? AND t.task_id=? AND t.host_id=? AND t.root_path=?
      AND p.host_id=t.host_id AND t.deleted=0 AND coalesce(t.cli_deleted,0)=0
      AND (t.host_id='local' OR ((SELECT count(*) FROM project_roots WHERE project_id=p.project_id)=1
        AND EXISTS(SELECT 1 FROM project_roots WHERE project_id=p.project_id AND root_path=t.root_path)))`)
      .get(row.workspace_key, row.forked_from_task_id, row.host_id, row.root_path);
    return parent?.project_id ? String(parent.project_id) : null;
  }
  const project = uniqueRootProject(db, row.host_id, row.root_path);
  // The historical remote multi-root project does not match the current open access control, and NULL cannot be modified into another invalid ownership.
  if (
    project &&
    row.host_id !== "local" &&
    db.prepare("SELECT count(*) AS count FROM project_roots WHERE project_id=?").get(project)
      ?.count !== 1
  )
    return null;
  return project;
}

export const REMOTE_TASK_OWNERSHIP_MIGRATION =
  "remote NULL ownership v1: exact parent first, otherwise unique active root; preserve local and assigned rows";

/** Data migration only: NULL with remote project access control enabled is an incomplete handover and is not a local legal unclassification. */
export function repairRemoteTaskOwnership(db: DatabaseSync): void {
  if (!tableExists(db, "tasks")) return;
  // The input order of nested forks is undefined; only NULL is added each time, and stops when the number of writes reaches zero. It does not depend on time or retry timeout.
  let changed: number;
  do {
    changed = 0;
    const rows = db
      .prepare(`SELECT workspace_key,task_id,root_path,host_id,forked_from_task_id
      FROM tasks WHERE host_id<>'local' AND project_id IS NULL AND deleted=0 AND coalesce(cli_deleted,0)=0`)
      .all() as Array<{
      workspace_key: string;
      task_id: string;
      root_path: string;
      host_id: string;
      forked_from_task_id: string | null;
    }>;
    for (const row of rows) {
      const project = discoveredProject(db, row);
      if (project)
        changed += Number(
          db
            .prepare(`UPDATE tasks SET project_id=?,handoff_pending=handoff_pending | ?
        WHERE workspace_key=? AND task_id=? AND project_id IS NULL`)
            .run(project, OWNERSHIP_DECIDED, row.workspace_key, row.task_id).changes,
        );
    }
  } while (changed > 0);
}

export function initializeLegacyTaskIdentity(
  db: DatabaseSync,
  assignProject: boolean,
  ownerHostId?: string,
): void {
  if (!tableExists(db, "tasks")) return;
  const rows = db
    .prepare(
      "SELECT workspace_key,workspace_path,task_id,project_id FROM tasks WHERE host_id IS NULL",
    )
    .all() as {
    workspace_key: string;
    workspace_path: string;
    task_id: string;
    project_id: string | null;
  }[];
  const update = db.prepare(`UPDATE tasks SET host_id=?,root_path=workspace_path,project_id=?,
    cli_title=title,cli_title_source=CASE WHEN title_overridden=1 THEN 'custom' ELSE 'default' END,
    cli_created_at=created_at,cli_updated_at=updated_at,
    cli_last_outcome=CASE WHEN task_status='error' THEN 'error' WHEN task_status='interrupted' THEN 'interrupted' WHEN task_status='completed' THEN 'completed' ELSE NULL END,
    cli_deleted=0,handoff_pending=handoff_pending | ? | CASE WHEN deleted=1 THEN 1 ELSE 0 END | CASE WHEN title_overridden=1 THEN 2 ELSE 0 END
    WHERE workspace_key=? AND task_id=? AND host_id IS NULL`);
  for (const row of rows) {
    const hostId = ensureHost(db, row.workspace_key, ownerHostId);
    const projectId =
      row.project_id ?? (assignProject ? uniqueRootProject(db, hostId, row.workspace_path) : null);
    update.run(
      hostId,
      projectId,
      assignProject ? OWNERSHIP_DECIDED : 0,
      row.workspace_key,
      row.task_id,
    );
  }
}

function initializeLegacyDefinitions(db: DatabaseSync, ownerHostId?: string): void {
  for (const table of ["automations", "off_peak_tasks"]) {
    if (!tableExists(db, table)) continue;
    const rows = db
      .prepare(
        `SELECT DISTINCT workspace_key,workspace_path,project_id FROM ${table} WHERE host_id IS NULL`,
      )
      .all() as {
      workspace_key: string;
      workspace_path: string;
      project_id: string | null;
    }[];
    const update =
      db.prepare(`UPDATE ${table} SET host_id=?,project_id=?,additional_directories=coalesce(additional_directories,'[]')
      WHERE workspace_key=? AND workspace_path=? AND host_id IS NULL`);
    for (const row of rows) {
      const hostId = ensureHost(db, row.workspace_key, ownerHostId);
      // Reason: New definitions added in the old version will not rerun v3 migration; host_id identifies a one-time handover, and legal NULL ownership cannot be recalculated.
      // The old version only has cwd, and the additional directories remain [], and the existing automatic execution scope will not be expanded due to the roots of the current project.
      update.run(
        hostId,
        row.project_id ?? uniqueRootProject(db, hostId, row.workspace_path),
        row.workspace_key,
        row.workspace_path,
      );
    }
  }
}

export function reconcileLegacy(db: DatabaseSync, ownerHostId?: string): void {
  db.exec("BEGIN IMMEDIATE");
  try {
    // Bug reason: The local desktop and Source Server on the same machine share tasks-index; 0005 is only executed once per library.
    // Only the host row of the first opener is written, and the new project owner opened later triggers projects.host_id foreign key failure.
    // Each time it is started, the host line of the current owner is completed idempotently; the task host_id and project ownership are not changed.
    ensureHost(db, "local", ownerHostId);
    initializeLegacyTaskIdentity(db, true, ownerHostId);
    initializeLegacyDefinitions(db, ownerHostId);
    if (tableExists(db, "tasks")) {
      db.exec(`UPDATE tasks SET handoff_pending=handoff_pending | ${HANDOFF_DELETE} WHERE deleted=1 AND coalesce(cli_deleted,0)=0;
        UPDATE tasks SET handoff_pending=handoff_pending | ${HANDOFF_TITLE}
        WHERE title_overridden=1 AND (coalesce(cli_title_source,'')<>'custom' OR coalesce(cli_title,'')<>title);`);
    }
    db.exec("COMMIT");
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}

/** The location where child task lines in the same directory fork will inherit when the parent task is running in a managed worktree (docs/git/worktree.md §3.6). */
export interface InheritedWorktreePlacement {
  rootPath: string;
  worktreeRoot: string;
  executionDirectories: string | null;
}

/**
 * The cwd of a fork subtask in the same directory only comes from the parent line. There are two first writing points for subtask lines (CLI first reporting, App Control
 * Fork reserved), both places call here in their respective write transactions; when the parent task is not in the worktree, null is returned, and the normal rules are followed.
 * Additional directories are inherited together to avoid handing over the source warehouse to the worktree task (I3) when deriving based on project roots.
 */
export function readInheritedWorktreePlacement(
  db: DatabaseSync,
  parent: { workspaceKey: string; hostId: string; taskId: string },
): InheritedWorktreePlacement | null {
  const row = db
    .prepare(
      "SELECT root_path,worktree_root,execution_directories FROM tasks WHERE workspace_key=? AND task_id=? AND host_id=?",
    )
    .get(parent.workspaceKey, parent.taskId, parent.hostId) as
    | {
        root_path: string | null;
        worktree_root: string | null;
        execution_directories: string | null;
      }
    | undefined;
  if (!row || row.worktree_root === null || row.root_path === null) return null;
  return {
    rootPath: row.root_path,
    worktreeRoot: row.worktree_root,
    executionDirectories: row.execution_directories,
  };
}

/** New version inserts identity and first attribution without borrowing old columns to generate CLI facts. The caller shares the write transaction with INSERT. */
export function admitTaskIdentity(
  db: DatabaseSync,
  task: {
    workspacePath: string;
    workspaceIdentity?: string;
    taskId: string;
    forkedFromTaskId?: string;
  },
  ownerHostId?: string,
): void {
  const key = resolveWorkspaceKey(task);
  const hostId = ensureHost(db, key, ownerHostId);
  // Admitted attributions (including NULL) are only changed by user organization operations; duplicate facts cannot be re-inherited from the parent project.
  const existing = db
    .prepare(
      "SELECT host_id,project_id,handoff_pending,forked_from_task_id FROM tasks WHERE workspace_key=? AND task_id=?",
    )
    .get(key, task.taskId) as
    | {
        host_id: string | null;
        project_id: string | null;
        handoff_pending: number;
        forked_from_task_id: string | null;
      }
    | undefined;
  if (!existing) return;
  if (existing.host_id != null) {
    // The determined NULL is the user organization state; only the historical handovers of the same remote owner that have not completed the determination are completed.
    if (
      existing.host_id !== hostId ||
      hostId === "local" ||
      existing.project_id != null ||
      (existing.handoff_pending & OWNERSHIP_DECIDED) !== 0
    )
      return;
    const projectId = discoveredProject(db, {
      workspace_key: key,
      task_id: task.taskId,
      root_path: task.workspacePath,
      host_id: hostId,
      forked_from_task_id: existing.forked_from_task_id,
    });
    if (projectId)
      db.prepare(`UPDATE tasks SET project_id=?,handoff_pending=handoff_pending | ?
      WHERE workspace_key=? AND task_id=? AND host_id=? AND project_id IS NULL AND (handoff_pending & ?)=0`).run(
        projectId,
        OWNERSHIP_DECIDED,
        key,
        task.taskId,
        hostId,
        OWNERSHIP_DECIDED,
      );
    return;
  }

  let projectId: string | null;
  // Child sessions that fork the same directory share the cwd with the parent session; when the parent task is in a managed worktree, the cwd is not equal to the workspace_path.
  let worktreePlacement: InheritedWorktreePlacement | null = null;
  if (task.forkedFromTaskId) {
    // Bug reason: The project sharing cwd is not unique, and inference based on root will lose the fork ownership; the parent row is the only source of truth.
    // Shared transaction with child row INSERT, same restrictions as Host/workspace; rolled back when parent ownership is unavailable, cannot be solidified to NULL.
    const parent = db
      .prepare(`SELECT t.project_id,p.project_id AS resolved_project_id
      FROM tasks t LEFT JOIN projects p ON p.project_id=t.project_id AND p.host_id=t.host_id
      WHERE t.workspace_key=? AND t.task_id=? AND t.host_id=? AND (t.handoff_pending & ?)<>0`)
      .get(key, task.forkedFromTaskId, hostId, OWNERSHIP_DECIDED) as
      | { project_id: string | null; resolved_project_id: string | null }
      | undefined;
    if (!parent || (parent.project_id !== null && parent.resolved_project_id === null))
      throw new Error(`Fork parent ownership is unavailable: ${task.forkedFromTaskId}`);
    projectId = parent.project_id;
    // Bug reason: Sub-rows always write root_path=workspace_path, and worktree tasks "fork in the current worktree"
    // The subtask cwd is recorded as the project home directory. The Git panel, terminal, and file tree are all affected by the home directory. When deleting the worktree, the
    // Can't see it. The directory of the child session in the CLI inherits from the parent session, and the cwd of the Host also inherits from the parent row (worktree.md §3.6).
    worktreePlacement = readInheritedWorktreePlacement(db, {
      workspaceKey: key,
      hostId,
      taskId: task.forkedFromTaskId,
    });
  } else {
    projectId = uniqueRootProject(db, hostId, task.workspacePath);
  }
  if (worktreePlacement) {
    db.prepare(
      "UPDATE tasks SET host_id=?,root_path=?,worktree_root=?,execution_directories=?,project_id=?,handoff_pending=handoff_pending | ? WHERE workspace_key=? AND task_id=? AND host_id IS NULL",
    ).run(
      hostId,
      worktreePlacement.rootPath,
      worktreePlacement.worktreeRoot,
      worktreePlacement.executionDirectories,
      projectId,
      OWNERSHIP_DECIDED,
      key,
      task.taskId,
    );
    return;
  }
  db.prepare(
    "UPDATE tasks SET host_id=?,root_path=workspace_path,project_id=?,handoff_pending=handoff_pending | ? WHERE workspace_key=? AND task_id=? AND host_id IS NULL",
  ).run(hostId, projectId, OWNERSHIP_DECIDED, key, task.taskId);
  if (task.forkedFromTaskId) {
    // Whichever comes first, the first fact or the ACK, will inherit the solidified execution directory of the parent task.
    db.prepare(`UPDATE tasks SET execution_directories=(SELECT execution_directories FROM tasks
      WHERE workspace_key=? AND task_id=? AND host_id=? AND root_path=?)
      WHERE workspace_key=? AND task_id=? AND execution_directories IS NULL`).run(
      key,
      task.forkedFromTaskId,
      hostId,
      task.workspacePath,
      key,
      task.taskId,
    );
  }
}
