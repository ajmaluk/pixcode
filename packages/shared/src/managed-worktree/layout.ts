// Managed worktree directory layout (docs/git/worktree.md §5.3).
// Pure path computation only; whether a directory is truly a managed worktree also requires `git worktree list` and `.git` backlink verification,
// performed by the caller (Git service / Trust identity resolver).
import { basename, isAbsolute, join, relative, sep } from "node:path";

/** Managed root path segments relative to data base dir: `<dataBaseDir>/.pixcode/worktrees`. */
export const MANAGED_WORKTREE_HOME_SEGMENTS = [".pixcode", "worktrees"] as const;

/** Bucket is 4 lowercase hex digits; length also caps Windows path length. */
export const MANAGED_WORKTREE_BUCKET_LENGTH = 4;
const BUCKET_PATTERN = /^[0-9a-f]{4}$/;

/** Marker file preventing macOS Spotlight from indexing the managed root. */
export const MANAGED_WORKTREE_SPOTLIGHT_MARKER = ".metadata_never_index";

export interface ManagedWorktreePathParts {
  managedRoot: string;
  bucket: string;
  /** Worktree directory name (= source repo basename). */
  name: string;
  /** `<managedRoot>/<bucket>/<name>` */
  worktreeRoot: string;
  /** Portion of input path relative to `worktreeRoot`; empty string when input is the root itself. */
  relativePath: string;
}

export function resolveManagedWorktreeRoot(dataBaseDir: string): string {
  return join(dataBaseDir, ...MANAGED_WORKTREE_HOME_SEGMENTS);
}

export function isManagedWorktreeBucket(value: string): boolean {
  return BUCKET_PATTERN.test(value);
}

/**
 * Checks whether two normalized absolute paths refer to the same location. `path.relative` compares case-insensitively on win32,
 * so Windows drive/case differences need no manual handling.
 */
export function isSamePath(left: string, right: string): boolean {
  return relative(left, right) === "";
}

/** Whether `candidate` is inside `parent` (inclusive). */
export function isPathInside(parent: string, candidate: string): boolean {
  const rel = relative(parent, candidate);
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel));
}

/**
 * Parses `<managedRoot>/<bucket>/<name>[/<relativePath>]`. Returns `null` if not matching the two-level layout.
 * Callers should `realpath` both `managedRoot` and `candidatePath` first to prevent symlink escapes.
 */
export function parseManagedWorktreePath(
  managedRoot: string,
  candidatePath: string,
): ManagedWorktreePathParts | null {
  if (!isPathInside(managedRoot, candidatePath)) return null;
  const rel = relative(managedRoot, candidatePath);
  if (rel === "") return null;
  const segments = rel.split(sep).filter((segment) => segment.length > 0);
  const [bucket, name, ...rest] = segments;
  if (!bucket || !name || !isManagedWorktreeBucket(bucket)) return null;
  return {
    managedRoot,
    bucket,
    name,
    worktreeRoot: join(managedRoot, bucket, name),
    relativePath: rest.join(sep),
  };
}

/** Worktree directory name uses the source repo toplevel basename. */
export function managedWorktreeDirectoryName(sourceRoot: string): string {
  return basename(sourceRoot);
}

/**
 * Additional directory candidates for worktree tasks (docs/git/worktree.md §2.1): roots inside the source repo map to
 * corresponding paths in the worktree; other roots stay as-is, and `cwd` itself is excluded. Existence is checked by caller.
 * Bug guard: the default rule for additional directories is "roots minus cwd", which would hand the source repo itself
 * to the Agent for worktree tasks and break isolation; worktree tasks must pin via this list explicitly.
 */
export function mapProjectRootsIntoWorktree(
  roots: readonly string[],
  input: { sourceRoot: string; worktreeRoot: string; cwd: string },
): string[] {
  const mapped = roots.map((root) =>
    isPathInside(input.sourceRoot, root)
      ? join(input.worktreeRoot, relative(input.sourceRoot, root))
      : root,
  );
  return [...new Set(mapped)].filter((path) => !isSamePath(path, input.cwd));
}
