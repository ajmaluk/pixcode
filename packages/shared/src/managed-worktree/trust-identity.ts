// Sole resolver for Hook Trust identity (docs/specs/workspace-hook-trust.md D23).
// Both CLI snapshot builder and Host `hooksService` must call this same implementation to guarantee digest/identity parity.
// Covers only local PixCode-managed worktrees: normalizes to source repo only after strict verification passes;
// any failure falls back to the path itself ("do not inherit"), granting no extra authorization.
import { dirname, isAbsolute, join, resolve } from "node:path";
import { remoteWorkspaceTrustIdentity } from "../remote-workspace-identity.js";
import { isSamePath, parseManagedWorktreePath, resolveManagedWorktreeRoot } from "./layout.js";

/** Read-only file port; injected by adapter on CLI side and adapted with `node:fs/promises` on Host side. */
export interface WorkspaceHookTrustIdentityFs {
  readFile(path: string): Promise<string>;
  realpath(path: string): Promise<string>;
  /** Returns `null` when path does not exist. */
  stat(path: string): Promise<{ isFile: boolean; isDirectory: boolean } | null>;
}

export interface ResolveWorkspaceHookTrustIdentityInput {
  workspacePath: string;
  workspaceIdentity?: string;
  /** Data root directory (`PIXCODE_DATA_BASE_DIR` preferred, else `homedir`); managed root = `<dataBaseDir>/.pixcode/worktrees`. */
  dataBaseDir: string;
}

const GITDIR_PREFIX = "gitdir:";
const WORKTREES_DIRNAME = "worktrees";
const GIT_DIRNAME = ".git";

export async function resolveWorkspaceHookTrustIdentity(
  input: ResolveWorkspaceHookTrustIdentityInput,
  fs: WorkspaceHookTrustIdentityFs,
): Promise<string> {
  const identity = input.workspaceIdentity?.trim();
  // Fix reason: previously returned any non-empty identity verbatim, so protocol calls could pass `workspacePath=B, workspaceIdentity=A`
  // and borrow A's trust to run B's hooks. Remote identities now keep the host namespace and take the execution directory path;
  // they never enter the local/managed-worktree branches below and never hit bare local path grants (CR-01).
  const remote = identity ? remoteWorkspaceTrustIdentity(identity, input.workspacePath) : null;
  if (remote) return remote;
  const fallback = input.workspacePath;
  try {
    const mapped = await resolveManagedWorktreeSourcePath(
      input.workspacePath,
      input.dataBaseDir,
      fs,
    );
    return mapped ?? fallback;
  } catch {
    // Any I/O error during verification fails closed to self ("do not inherit").
    return fallback;
  }
}

/**
 * Path inside a managed worktree -> corresponding path in the source repo; returns `null` if not a managed worktree or verification fails.
 * Exposed for Host callers needing the same check (e.g. Settings showing "Inherited from").
 */
export async function resolveManagedWorktreeSourcePath(
  workspacePath: string,
  dataBaseDir: string,
  fs: WorkspaceHookTrustIdentityFs,
): Promise<string | null> {
  const managedRoot = await fs.realpath(resolveManagedWorktreeRoot(dataBaseDir));
  const realWorkspace = await fs.realpath(workspacePath);
  const parts = parseManagedWorktreePath(managedRoot, realWorkspace);
  if (!parts) return null;

  // 1. `<worktreeRoot>/.git` must be a regular file containing `gitdir: <common>/worktrees/<id>`
  const dotGit = join(parts.worktreeRoot, GIT_DIRNAME);
  const dotGitStat = await fs.stat(dotGit);
  if (!dotGitStat?.isFile) return null;
  const adminDir = await fs.realpath(
    resolveGitPointer(parts.worktreeRoot, await fs.readFile(dotGit), GITDIR_PREFIX),
  );
  const worktreesDir = dirname(adminDir);
  if (!isSamePath(join(dirname(worktreesDir), WORKTREES_DIRNAME), worktreesDir)) return null;
  const common = dirname(worktreesDir);

  // 2. Backlink: `<admin>/gitdir` must point back to this checkout's `.git`, preventing arbitrary directories from impersonating a source repo.
  const backlink = await fs.realpath(
    resolveGitPointer(adminDir, await fs.readFile(join(adminDir, "gitdir")), ""),
  );
  if (!isSamePath(backlink, await fs.realpath(dotGit))) return null;

  // 3. `<admin>/commondir` resolves to `common`.
  const commondir = await fs.realpath(
    resolveGitPointer(adminDir, await fs.readFile(join(adminDir, "commondir")), ""),
  );
  if (!isSamePath(commondir, common)) return null;

  // 4. `common` must be `<sourceRepoToplevel>/.git` directory (non-bare, non-nested).
  const sourceRoot = dirname(common);
  const sourceDotGit = join(sourceRoot, GIT_DIRNAME);
  const sourceDotGitStat = await fs.stat(sourceDotGit);
  if (!sourceDotGitStat?.isDirectory) return null;
  if (!isSamePath(await fs.realpath(sourceDotGit), common)) return null;

  return parts.relativePath ? join(sourceRoot, parts.relativePath) : sourceRoot;
}

/** Resolves a path inside a `.git` file / admin pointer file; relative paths resolve against the pointer file's directory. */
function resolveGitPointer(baseDir: string, content: string, prefix: string): string {
  const line = content.split(/\r?\n/, 1)[0]?.trim() ?? "";
  const value = prefix ? (line.startsWith(prefix) ? line.slice(prefix.length).trim() : "") : line;
  if (!value) throw new Error("invalid git pointer file");
  return isAbsolute(value) ? value : resolve(baseDir, value);
}
