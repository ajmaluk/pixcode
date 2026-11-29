import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity, type PixCodeWorkspaceRef } from "@pixcode/shared";

const REMOTE_WORKSPACE_ID_PREFIX = "remote:";

export function buildWorkspaceRef(input: {
  workspaceIdentity?: string;
  workspacePath: string;
}): PixCodeWorkspaceRef {
  const workspaceIdentity = input.workspaceIdentity?.trim() || undefined;
  return {
    workspaceIdentity,
    workspaceKey: workspaceIdentity ?? input.workspacePath,
    workspacePath: input.workspacePath,
  };
}

/**
 * Restore the local path/remote identity dual form of V4 workspaceId to workspace ref.
 */
export function resolveWorkspaceRefFromId(workspaceId: string): PixCodeWorkspaceRef {
  const parsedRemote = parseRemoteWorkspaceIdentity(workspaceId);
  if (!parsedRemote) {
    // If the illegal remote identity continues to be processed according to the local path, the identity will be written again.
    // directory/path. The remote namespace must be fail-closed, and the local path still retains the original fallback.
    if (workspaceId.startsWith(REMOTE_WORKSPACE_ID_PREFIX)) {
      throw new Error(`Invalid remote workspace identity: ${workspaceId}`);
    }
    return buildWorkspaceRef({ workspacePath: workspaceId });
  }

  // WSL identity with explicit user would fall into the local path branch after failed parsing before.
  // Causes the full identity to be treated as workingDirectory. Here, the shared parser is used to split the identity and path.
  return buildWorkspaceRef({
    workspaceIdentity: workspaceId,
    workspacePath: parsedRemote.workspacePath,
  });
}

// ── Session cwd separated from workspace (managed worktree, docs/git/worktree.md §1.1 / §9.3)──
// The workspace key of the worktree task belongs to the project, and the cwd is the worktree. Only pure analysis and verification are done here, and storage is not touched.

export const WORKTREE_CWD_LOCAL_ONLY = "guard.worktreeCwdLocalOnly";

/** The first version only supports the local workspace; the remote identity structure is rejected and no attempt is made to resolve the remote directory. */
export class WorktreeCwdLocalOnlyError extends Error {
  readonly reasonCode = WORKTREE_CWD_LOCAL_ONLY;

  constructor(workspaceKey: string) {
    super(`session cwd override only supports local workspaces: ${workspaceKey}`);
    this.name = "WorktreeCwdLocalOnlyError";
  }
}

/** The workspace identity (key) remains unchanged, and the execution path is changed to cwd. Remote workspace denied. */
export function workspaceRefWithCwd(workspace: PixCodeWorkspaceRef, cwd: string): PixCodeWorkspaceRef {
  if (workspace.workspaceIdentity?.trim() || workspace.workspaceKey.startsWith(REMOTE_WORKSPACE_ID_PREFIX)) {
    throw new WorktreeCwdLocalOnlyError(workspace.workspaceKey);
  }
  return { workspaceKey: workspace.workspaceKey, workspacePath: cwd };
}

/**
 * Cold recovery workspace: The local workspace carried by the Host request provides the identity (key). Request path and persistence
 * When the session directory points to the same directory, the request path is used (retaining the path representation of the current attachment, such as the trailing `/`);
 * When pointing to different directories, the execution path takes the persistent directory (unchanged after cwd is created, I2) - Host workspace of the worktree task
 * is the project home directory, following the request path will cause the session to resume execution in the home directory. The remote workspace retains the original behavior.
 */
export function resolveResumeWorkspaceRef(
  requested: PixCodeWorkspaceRef | undefined,
  stored: { workspaceID?: string; path?: string; directory: string },
): PixCodeWorkspaceRef {
  const storedPath = stored.path ?? stored.directory;
  if (!requested) {
    return buildWorkspaceRef({
      ...(stored.workspaceID ? { workspaceIdentity: stored.workspaceID } : {}),
      workspacePath: storedPath,
    });
  }
  if (requested.workspaceIdentity?.trim()) return requested;
  if (resolve(requested.workspacePath) === resolve(storedPath)) return requested;
  return { ...requested, workspacePath: storedPath };
}
