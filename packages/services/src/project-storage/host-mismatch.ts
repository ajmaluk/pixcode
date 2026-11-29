import { createServiceLogger } from "#src/logger/serviceLogger.js";
import type { ProjectTaskRef } from "#src/project-storage/contract.js";

const log = createServiceLogger("project-storage");

const HOST_MISMATCH_CODES = {
  owner: "project.host-mismatch.owner",
  project: "project.host-mismatch.project",
  "fork-parent": "project.host-mismatch.fork",
} as const;

/**
 * When the session ownership does not match, the diagnosis will be recorded first and then an error will be thrown.
 * Reason: Users reported that the scheduled task immediately failed every time (session/resume was rejected when materializing the directory), and the three error messages were the same and there was no log.
 * There is no way to tell which attribution check rejected and what the session line host_id actually is. Here I only type a warn when an error occurs.
 * The complete path is not recorded; the error code is split by branch but the project.host-mismatch prefix is ​​retained. Searching by prefix and UI identification are still established.
 */
export function hostMismatch(
  branch: keyof typeof HOST_MISMATCH_CODES,
  task: ProjectTaskRef,
  fields: {
    rowHostId: unknown;
    ownerHostId?: string;
    projectId?: unknown;
    projectHostId?: string;
    parentHostId?: unknown;
  },
): Error {
  const code = HOST_MISMATCH_CODES[branch];
  log.warn(
    undefined,
    "The session ownership does not match and the session directory is refused to be parsed.",
    {
      event: "project_storage.host_mismatch",
      branch,
      code,
      taskId: task.taskId,
      remoteWorkspace: Boolean(task.workspaceIdentity?.trim()),
      rowHostId: fields.rowHostId ?? null,
      ownerHostId: fields.ownerHostId ?? null,
      projectId: fields.projectId ?? null,
      projectHostId: fields.projectHostId ?? null,
      ...(branch === "fork-parent" ? { parentHostId: fields.parentHostId ?? null } : {}),
    },
  );
  return new Error(code);
}
