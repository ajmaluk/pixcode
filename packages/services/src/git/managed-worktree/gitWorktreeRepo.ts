// Git operations for managed worktrees (docs/git/worktree.md §3.4, §6.3, §6.5).
// The only source of truth is `git worktree list --porcelain` + managed directory layout; this module does not cache or persist any copies.
// gitCliRepo has exceeded the upper limit of the number of lines. The worktree capability is separated into modules and only the same GitCommandProvider is reused.
import { randomBytes } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { copyFile, lstat, mkdir, realpath, rm, rmdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, sep } from "node:path";
import type {
  CreateManagedWorktreeRequest,
  CreateManagedWorktreeResult,
  ListManagedWorktreesRequest,
  ListManagedWorktreesResult,
  ManagedWorktreeErrorCode,
  ManagedWorktreeInfo,
  ManagedWorktreeStartRefs,
  PruneWorktreesRequest,
  RemoveManagedWorktreeRequest,
  RemoveManagedWorktreeResult,
} from "@pixcode/shared";
import {
  MANAGED_WORKTREE_SPOTLIGHT_MARKER,
  isSamePath,
  managedWorktreeDirectoryName,
  parseManagedWorktreePath,
  resolveManagedWorktreeRoot,
} from "@pixcode/shared/managed-worktree";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import {
  DEFAULT_GIT_COMMAND_TIMEOUT_MS,
  DEFAULT_GIT_OUTPUT_BYTES,
  normalizeGitPath,
} from "../config.js";
import type {
  GitCommandExecutionResult,
  GitCommandProvider,
} from "../providers/gitCommandProvider.js";
import type { GitWorktreeCreateOptions, GitWorktreeRepo } from "./contract.js";

const log = createServiceLogger("git-worktree");

/** `git worktree add` is a complete checkout, which may take tens of seconds for a large warehouse; a normal 15s timeout may result in misjudgment of failure. */
const WORKTREE_ADD_TIMEOUT_MS = 10 * 60_000;
/** `git worktree remove` needs to delete the entire directory tree (including ignored dependent directories). */
const WORKTREE_REMOVE_TIMEOUT_MS = 5 * 60_000;
/** The maximum number of retries when a bucket conflicts; a total of 65536 4-digit hexes. Normally, a slot can be hit if the number is much less than this number. */
const MAX_BUCKET_ATTEMPTS = 64;
const BUCKET_BYTES = 2;
const STDERR_DETAIL_LIMIT = 2_000;
const GIT_DIRNAME = ".git";
const HEAD_REF = "HEAD";
/** A list stating "which ignored files need to be copied for the new worktree" in the root directory of the source repository (§3.4). */
export const WORKTREE_INCLUDE_FILE = ".worktreeinclude";
/** Listings may expand to many files; list commands individually relax output and timeouts to avoid default 512KB truncation. */
const FILE_LIST_OUTPUT_BYTES = 32 * 1024 * 1024;
const FILE_LIST_TIMEOUT_MS = 2 * 60_000;
/** check-ignore batches in candidate paths according to parameters and controls the length of a single command line (the upper limit of the Windows command line is about 32K). */
const CHECK_IGNORE_BATCH = 100;
const COPY_CONCURRENCY = 16;
/** Give priority to copy-on-write (APFS/btrfs/xfs). If it is not supported, Node will fall back to ordinary copy; EXCL guarantees that existing files will not be overwritten. */
const COPY_MODE = fsConstants.COPYFILE_EXCL | fsConstants.COPYFILE_FICLONE;
/** The temporary patch file when fork brings in changes is written in the bucket (outside the worktree) and deleted after application. */
const CARRY_STAGED_PATCH = ".pixcode-carry-staged.patch";
const CARRY_UNSTAGED_PATCH = ".pixcode-carry-unstaged.patch";

class WorktreeCopyError extends Error {
  constructor(
    readonly relativePath: string,
    cause: unknown,
  ) {
    super(`${relativePath}: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
}

interface SourceRepository {
  /** The toplevel of the checkout where sourcePath is located (the location where worktree add is executed). */
  checkoutRoot: string;
  /** Main repository toplevel (parent directory of common dir). */
  sourceRoot: string;
  /** sourcePath is the path relative to checkoutRoot, used to calculate task cwd in worktree. */
  relativeCwd: string;
}

interface PorcelainWorktree {
  path: string;
  head: string | null;
  branchName: string | null;
  prunable: boolean;
  bare: boolean;
}

function failure(code: ManagedWorktreeErrorCode, detail?: string) {
  return { ok: false as const, error: { code, ...(detail ? { detail } : {}) } };
}

function stderrDetail(result: GitCommandExecutionResult): string {
  return (result.stderr || result.stdout).trim().slice(0, STDERR_DETAIL_LIMIT);
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function realpathOr(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch {
    return path;
  }
}

/** Parse `git worktree list --porcelain -z`: fields are separated by NUL, and there is an extra empty field between records. */
export function parseWorktreeListPorcelain(output: string): PorcelainWorktree[] {
  const records: PorcelainWorktree[] = [];
  let current: PorcelainWorktree | null = null;
  for (const field of output.split("\0")) {
    if (field === "") {
      if (current) records.push(current);
      current = null;
      continue;
    }
    const spaceIndex = field.indexOf(" ");
    const key = spaceIndex < 0 ? field : field.slice(0, spaceIndex);
    const value = spaceIndex < 0 ? "" : field.slice(spaceIndex + 1);
    if (key === "worktree") {
      if (current) records.push(current);
      current = { path: value, head: null, branchName: null, prunable: false, bare: false };
      continue;
    }
    if (!current) continue;
    if (key === "HEAD") current.head = value || null;
    else if (key === "branch") current.branchName = value.replace(/^refs\/heads\//, "");
    else if (key === "prunable") current.prunable = true;
    else if (key === "bare") current.bare = true;
  }
  if (current) records.push(current);
  return records;
}

export function createGitWorktreeRepo(options: {
  commandProvider: GitCommandProvider;
  /** Data root directory (consistent with CLI: PIXCODE_DATA_BASE_DIR takes precedence, otherwise homedir). */
  dataBaseDir: () => string;
  platform?: NodeJS.Platform;
}): GitWorktreeRepo {
  const { commandProvider } = options;
  const platform = options.platform ?? process.platform;

  function run(
    cwd: string,
    args: string[],
    timeoutMs = DEFAULT_GIT_COMMAND_TIMEOUT_MS,
    extra: { maxOutputBytes?: number; onOutput?: (text: string) => void } = {},
  ) {
    return commandProvider.run({
      cwd,
      args,
      timeoutMs,
      maxOutputBytes: extra.maxOutputBytes ?? DEFAULT_GIT_OUTPUT_BYTES,
      ...(extra.onOutput ? { onOutput: ({ text }) => extra.onOutput?.(text) } : {}),
    });
  }

  /**
   * Compute relative paths to copy: matched by .worktreeinclude, not tracked, and ignored by repository standard rules.
   * First use the list to select candidates (usually very few), and then use check-ignore to filter to avoid listing all ignored files in the warehouse.
   */
  async function listIncludedIgnoredFiles(sourceRoot: string): Promise<string[]> {
    if (!(await pathExists(join(sourceRoot, WORKTREE_INCLUDE_FILE)))) return [];
    const candidates = await run(
      sourceRoot,
      ["ls-files", "--others", "--ignored", `--exclude-from=${WORKTREE_INCLUDE_FILE}`, "-z"],
      FILE_LIST_TIMEOUT_MS,
      { maxOutputBytes: FILE_LIST_OUTPUT_BYTES },
    );
    if (candidates.exitCode !== 0 || candidates.outputTruncated)
      throw new WorktreeCopyError(WORKTREE_INCLUDE_FILE, stderrDetail(candidates));
    const paths = candidates.stdout.split("\0").filter(Boolean);
    const ignored: string[] = [];
    for (let index = 0; index < paths.length; index += CHECK_IGNORE_BATCH) {
      const batch = paths.slice(index, index + CHECK_IGNORE_BATCH);
      const checked = await run(sourceRoot, ["check-ignore", "-z", "--", ...batch]);
      // exit 1 = None of this batch was ignored; anything other than 0 is a real error.
      if (checked.exitCode === 1) continue;
      if (checked.exitCode !== 0)
        throw new WorktreeCopyError(WORKTREE_INCLUDE_FILE, stderrDetail(checked));
      ignored.push(...checked.stdout.split("\0").filter(Boolean));
    }
    return ignored;
  }

  /** Reject when any parent directory of the target path is a symbolic link to prevent writing outside the worktree. */
  async function assertNoSymlinkParent(worktreeRoot: string, relativePath: string): Promise<void> {
    let current = worktreeRoot;
    for (const segment of dirname(relativePath)
      .split(/[\\/]/)
      .filter((part) => part && part !== ".")) {
      current = join(current, segment);
      const info = await lstat(current).catch(() => null);
      if (!info) return;
      if (info.isSymbolicLink()) throw new Error("path passes through a symbolic link");
    }
  }

  async function copyOne(sourceRoot: string, worktreeRoot: string, relativePath: string) {
    const from = join(sourceRoot, relativePath);
    // lstat: The symbolic link itself is not followed and skipped directly; only ordinary files are copied.
    const info = await lstat(from).catch(() => null);
    if (!info?.isFile()) return false;
    try {
      await assertNoSymlinkParent(worktreeRoot, relativePath);
      const to = join(worktreeRoot, relativePath);
      await mkdir(dirname(to), { recursive: true });
      await copyFile(from, to, COPY_MODE);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw new WorktreeCopyError(relativePath, error);
    }
  }

  async function copyIncludedFiles(sourceRoot: string, worktreeRoot: string): Promise<number> {
    const paths = await listIncludedIgnoredFiles(sourceRoot);
    let copied = 0;
    let next = 0;
    const worker = async () => {
      while (next < paths.length) {
        const relativePath = paths[next++]!;
        if (await copyOne(sourceRoot, worktreeRoot, relativePath)) copied += 1;
      }
    };
    await Promise.all(Array.from({ length: Math.min(COPY_CONCURRENCY, paths.length) }, worker));
    return copied;
  }

  /**
   * Read the changes to be brought into the fork (§3.6). Only read-only commands are executed without changing the parent directory; based on commit,
   * It is guaranteed that there will be no conflict when applied in a worktree checked out with the same commit.
   */
  async function readCarriedChanges(checkoutRoot: string, commit: string) {
    const read = async (args: string[]) => {
      const result = await run(checkoutRoot, args, FILE_LIST_TIMEOUT_MS, {
        maxOutputBytes: FILE_LIST_OUTPUT_BYTES,
      });
      if (result.exitCode !== 0 || result.outputTruncated)
        throw new Error(`git ${args[0]} failed: ${stderrDetail(result) || "output too large"}`);
      return result.stdout;
    };
    // Patches must be applied to the original file: external diff and textconv are uniformly disabled by GitCommandProvider.
    const staged = await read(["diff", "--cached", "--binary", commit]);
    const unstaged = await read(["diff", "--binary"]);
    const changed = new Set([
      ...(await read(["diff", "--cached", "--name-only", "-z", commit])).split("\0"),
      ...(await read(["diff", "--name-only", "-z"])).split("\0"),
    ]);
    const untracked = (await read(["ls-files", "--others", "--exclude-standard", "-z"]))
      .split("\0")
      .filter(Boolean);
    for (const path of untracked) changed.add(path);
    changed.delete("");
    return { staged, unstaged, untracked, count: changed.size };
  }

  /** Apply patches according to the staging area in the new worktree, and copy untracked files; the patch files are placed in the bucket and outside the worktree. */
  async function applyCarriedChanges(
    checkoutRoot: string,
    bucketDir: string,
    worktreeRoot: string,
    changes: Awaited<ReturnType<typeof readCarriedChanges>>,
  ) {
    const apply = async (name: string, patch: string, args: string[]) => {
      if (!patch) return;
      const file = join(bucketDir, name);
      await writeFile(file, patch);
      try {
        const applied = await run(worktreeRoot, ["apply", ...args, "--binary", file]);
        if (applied.exitCode !== 0)
          throw new Error(`git apply failed: ${stderrDetail(applied) || applied.exitCode}`);
      } finally {
        await rm(file, { force: true });
      }
    };
    await apply(CARRY_STAGED_PATCH, changes.staged, ["--index"]);
    await apply(CARRY_UNSTAGED_PATCH, changes.unstaged, []);
    for (const path of changes.untracked) await copyOne(checkoutRoot, worktreeRoot, path);
  }

  /** Roll back this creation: the registered worktree is forcibly removed, then delete the bucket and prune the semi-finished product registration. */
  async function rollback(sourceRoot: string, bucketDir: string, worktreeRoot: string) {
    await run(
      sourceRoot,
      ["worktree", "remove", "--force", worktreeRoot],
      WORKTREE_REMOVE_TIMEOUT_MS,
    );
    await rm(bucketDir, { recursive: true, force: true });
    await run(sourceRoot, ["worktree", "prune"]);
  }

  function managedRoot(): string {
    return resolveManagedWorktreeRoot(options.dataBaseDir());
  }

  async function resolveSourceRepository(sourcePath: string): Promise<SourceRepository | null> {
    const realSource = await realpathOr(sourcePath);
    const result = await run(realSource, [
      "rev-parse",
      "--path-format=absolute",
      "--show-toplevel",
      "--git-common-dir",
    ]);
    if (result.exitCode !== 0) return null;
    const [toplevel, commonDir] = result.stdout.split(/\r?\n/).filter(Boolean);
    if (!toplevel || !commonDir) return null;
    const checkoutRoot = await realpathOr(toplevel);
    const realCommon = await realpathOr(commonDir);
    // Only common repositories (common dir = <toplevel>/.git) are supported; bare repositories have no workspace that can be used as a source.
    if (basename(realCommon) !== GIT_DIRNAME) return null;
    return {
      checkoutRoot,
      sourceRoot: dirname(realCommon),
      relativeCwd: relative(checkoutRoot, realSource),
    };
  }

  async function listPorcelain(sourceRoot: string): Promise<PorcelainWorktree[] | null> {
    const result = await run(sourceRoot, ["worktree", "list", "--porcelain", "-z"]);
    if (result.exitCode !== 0) return null;
    return parseWorktreeListPorcelain(result.stdout);
  }

  async function toManagedInfo(
    record: PorcelainWorktree,
    sourceRoot: string,
    realManagedRoot: string,
  ): Promise<ManagedWorktreeInfo | null> {
    if (record.bare) return null;
    const exists = !record.prunable && (await pathExists(record.path));
    const candidate = exists ? await realpathOr(record.path) : record.path;
    const parts = parseManagedWorktreePath(realManagedRoot, candidate);
    // Only the <root>/<bucket>/<name> root itself is recognized; user-created worktrees or deeper paths are not managed entries.
    if (!parts || parts.relativePath !== "") return null;
    if (exists) {
      const dotGit = await stat(join(candidate, GIT_DIRNAME)).catch(() => null);
      if (!dotGit?.isFile()) return null;
    }
    return {
      path: candidate,
      bucket: parts.bucket,
      sourceRoot,
      head: exists ? record.head : null,
      branchName: exists ? record.branchName : null,
      state: exists ? "ok" : "missing",
      dirty: exists ? await isDirty(candidate) : null,
    };
  }

  /** The same judgment as deletion pre-check: modified or untracked files are dirty; read failure is treated as null (unknown). */
  async function isDirty(worktreeRoot: string): Promise<boolean | null> {
    const status = await run(worktreeRoot, [
      "status",
      "--porcelain",
      "-z",
      "--untracked-files=normal",
    ]);
    return status.exitCode === 0 ? status.stdout.length > 0 : null;
  }

  async function list(request: ListManagedWorktreesRequest): Promise<ListManagedWorktreesResult> {
    const source = await resolveSourceRepository(request.sourcePath);
    if (!source) return { sourceRoot: null, worktrees: [] };
    const root = managedRoot();
    if (!(await pathExists(root))) return { sourceRoot: source.sourceRoot, worktrees: [] };
    const realManagedRoot = await realpathOr(root);
    const records = (await listPorcelain(source.sourceRoot)) ?? [];
    const worktrees: ManagedWorktreeInfo[] = [];
    for (const record of records) {
      const info = await toManagedInfo(record, source.sourceRoot, realManagedRoot);
      if (info) worktrees.push(info);
    }
    return { sourceRoot: source.sourceRoot, worktrees };
  }

  async function ensureManagedRoot(): Promise<string> {
    const root = managedRoot();
    await mkdir(root, { recursive: true });
    if (platform === "darwin") {
      const marker = join(root, MANAGED_WORKTREE_SPOTLIGHT_MARKER);
      if (!(await pathExists(marker))) await writeFile(marker, "");
    }
    return await realpath(root);
  }

  /** Non-recursive mkdir atomically occupies the bucket; it is re-randomized during EEXIST to ensure that different directories are created concurrently. */
  async function allocateBucket(realManagedRoot: string): Promise<string | null> {
    for (let attempt = 0; attempt < MAX_BUCKET_ATTEMPTS; attempt += 1) {
      const bucketDir = join(realManagedRoot, randomBytes(BUCKET_BYTES).toString("hex"));
      try {
        await mkdir(bucketDir);
        return bucketDir;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
    return null;
  }

  async function create(
    request: CreateManagedWorktreeRequest,
    createOptions: GitWorktreeCreateOptions = {},
  ): Promise<CreateManagedWorktreeResult> {
    const emit = (text: string) => createOptions.onOutput?.(text);
    emit("[info] Starting worktree creation\n");
    const source = await resolveSourceRepository(request.sourcePath);
    if (!source) return failure("not-repository");

    if (request.carryChanges && request.startRef?.trim()) return failure("invalid-start-ref");
    const startRef = request.startRef?.trim() || HEAD_REF;
    const resolved = await run(source.checkoutRoot, [
      "rev-parse",
      "--verify",
      "--quiet",
      "--end-of-options",
      `${startRef}^{commit}`,
    ]);
    const commit = resolved.stdout.trim();
    if (resolved.exitCode !== 0 || !commit) return failure("invalid-start-ref", startRef);

    if (source.relativeCwd) {
      // When the project home directory is a subdirectory of the warehouse, the subdirectory must exist in the starting commit, otherwise the task cwd cannot be created.
      const treePath = `${commit}:${normalizeGitPath(source.relativeCwd.split(sep).join("/"))}`;
      const kind = await run(source.checkoutRoot, ["cat-file", "-t", treePath]);
      if (kind.exitCode !== 0 || kind.stdout.trim() !== "tree") {
        return failure("start-ref-missing-subdir", source.relativeCwd);
      }
    }

    // Snapshots that bring in changes are read before checkout: changes to the parent task afterwards are not brought in (§3.6).
    let carried: Awaited<ReturnType<typeof readCarriedChanges>> | null = null;
    if (request.carryChanges) {
      try {
        carried = await readCarriedChanges(source.checkoutRoot, commit);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        emit(`[error] Failed to read uncommitted changes: ${detail}\n`);
        return failure("carry-failed", detail);
      }
    }

    const realManagedRoot = await ensureManagedRoot();
    const bucketDir = await allocateBucket(realManagedRoot);
    if (!bucketDir) return failure("bucket-exhausted");
    const worktreeRoot = join(bucketDir, managedWorktreeDirectoryName(source.sourceRoot));
    createOptions.onPathAllocated?.(worktreeRoot);

    const added = await run(
      source.checkoutRoot,
      ["worktree", "add", "--detach", worktreeRoot, commit],
      WORKTREE_ADD_TIMEOUT_MS,
      { onOutput: emit },
    );
    if (added.exitCode !== 0 || added.timedOut) {
      // The rollback only applies to the bucket occupied this time; then prune clears out any semi-finished product registrations that may remain in git.
      await rm(bucketDir, { recursive: true, force: true });
      await run(source.sourceRoot, ["worktree", "prune"]);
      log.warn(
        undefined,
        `worktree add failed source=${source.sourceRoot} bucket=${basename(bucketDir)}`,
      );
      return failure("git-failed", stderrDetail(added));
    }

    const realWorktreeRoot = await realpath(worktreeRoot);
    emit(`Worktree created at ${realWorktreeRoot}\n`);
    if (carried) {
      try {
        await applyCarriedChanges(source.checkoutRoot, bucketDir, realWorktreeRoot, carried);
        emit(
          `Carried ${carried.count} changed file${carried.count === 1 ? "" : "s"} from ${source.checkoutRoot}\n`,
        );
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        emit(`[error] Failed to carry uncommitted changes: ${detail}\n`);
        await rollback(source.sourceRoot, bucketDir, realWorktreeRoot);
        return failure("carry-failed", detail);
      }
    }
    try {
      // The copy source is always the source warehouse master checkout (the parent task may be in another worktree when forking).
      const copied = await copyIncludedFiles(source.sourceRoot, realWorktreeRoot);
      if (copied > 0)
        emit(`Copied ${copied} file${copied === 1 ? "" : "s"} from ${WORKTREE_INCLUDE_FILE}\n`);
    } catch (error) {
      // If any file fails to be copied, the entire creation fails: worktrees with missing files often fail to run, and users can try again after repairing them.
      const detail = error instanceof Error ? error.message : String(error);
      emit(`[error] Failed to copy ${detail}\n`);
      await rollback(source.sourceRoot, bucketDir, realWorktreeRoot);
      return failure("copy-failed", detail);
    }
    log.info(
      undefined,
      `managed worktree created source=${source.sourceRoot} path=${realWorktreeRoot}`,
    );
    return {
      ok: true,
      worktree: {
        path: realWorktreeRoot,
        bucket: basename(bucketDir),
        sourceRoot: source.sourceRoot,
        head: commit,
        branchName: null,
        state: "ok",
        dirty: false,
      },
      cwd: source.relativeCwd ? join(realWorktreeRoot, source.relativeCwd) : realWorktreeRoot,
    };
  }

  async function resolveManagedWorktree(
    path: string,
  ): Promise<{ worktreeRoot: string; sourceRoot: string } | null> {
    const root = managedRoot();
    if (!(await pathExists(root))) return null;
    const parts = parseManagedWorktreePath(await realpathOr(root), await realpathOr(path));
    if (!parts || !(await pathExists(parts.worktreeRoot))) return null;
    const source = await resolveSourceRepository(parts.worktreeRoot);
    if (!source || !isSamePath(source.checkoutRoot, parts.worktreeRoot)) return null;
    const records = (await listPorcelain(source.sourceRoot)) ?? [];
    const registered = await Promise.all(records.map((record) => realpathOr(record.path)));
    if (!registered.some((registeredPath) => isSamePath(registeredPath, parts.worktreeRoot))) {
      return null;
    }
    return { worktreeRoot: parts.worktreeRoot, sourceRoot: source.sourceRoot };
  }

  async function remove(
    request: RemoveManagedWorktreeRequest,
  ): Promise<RemoveManagedWorktreeResult> {
    const managed = await resolveManagedWorktree(request.path);
    if (!managed || !isSamePath(managed.worktreeRoot, await realpathOr(request.path))) {
      return failure("not-managed");
    }
    if (!request.force) {
      // The preflight is only for structural reasons; the real protection is still git worktree remove without --force.
      const status = await run(managed.worktreeRoot, [
        "status",
        "--porcelain",
        "-z",
        "--untracked-files=normal",
      ]);
      if (status.exitCode !== 0) return failure("git-failed", stderrDetail(status));
      if (status.stdout.length > 0) return failure("worktree-dirty");
    }

    // Force is only passed in by the orchestration layer when "no tasks are used" (§3.11), and is used to clean up the residue left by interruptions.
    const removed = await run(
      managed.sourceRoot,
      ["worktree", "remove", ...(request.force ? ["--force"] : []), managed.worktreeRoot],
      WORKTREE_REMOVE_TIMEOUT_MS,
    );
    if (removed.exitCode !== 0 || removed.timedOut) {
      return failure("git-failed", stderrDetail(removed));
    }
    // The bucket only contains one worktree; it will be deleted if it is empty. If it is not empty (for example, the deletion is not completed on Windows), the site will be retained.
    await rmdir(dirname(managed.worktreeRoot)).catch(() => undefined);
    log.info(
      undefined,
      `managed worktree removed source=${managed.sourceRoot} path=${managed.worktreeRoot}`,
    );
    return { ok: true };
  }

  async function prune(request: PruneWorktreesRequest): Promise<void> {
    const source = await resolveSourceRepository(request.sourcePath);
    if (!source) return;
    await run(source.sourceRoot, ["worktree", "prune"]);
  }

  async function listStartRefs(request: {
    sourcePath: string;
  }): Promise<ManagedWorktreeStartRefs | null> {
    const source = await resolveSourceRepository(request.sourcePath);
    if (!source) return null;
    // The starting point is parsed from the checkout where sourcePath is located, consistent with the checkoutRoot used by create.
    const [headResult, branchResult, refsResult] = await Promise.all([
      run(source.checkoutRoot, ["rev-parse", "--verify", "--quiet", "HEAD"]),
      run(source.checkoutRoot, ["symbolic-ref", "--quiet", "--short", "HEAD"]),
      run(source.checkoutRoot, [
        "for-each-ref",
        "--format=%(refname)",
        "refs/heads",
        "refs/remotes",
      ]),
    ]);
    const sha = headResult.exitCode === 0 ? headResult.stdout.trim() : "";
    const localBranches: string[] = [];
    const remoteBranches: string[] = [];
    for (const ref of refsResult.stdout.split(/\r?\n/).filter(Boolean)) {
      if (ref.startsWith("refs/heads/")) localBranches.push(ref.slice("refs/heads/".length));
      // <remote>/HEAD is a symbolic reference, not an optional starting branch.
      else if (ref.startsWith("refs/remotes/") && !ref.endsWith("/HEAD"))
        remoteBranches.push(ref.slice("refs/remotes/".length));
    }
    return {
      head: sha
        ? {
            sha,
            branchName: branchResult.exitCode === 0 ? branchResult.stdout.trim() || null : null,
          }
        : null,
      localBranches,
      remoteBranches,
    };
  }

  return { list, create, remove, prune, resolveManagedWorktree, listStartRefs, isDirty };
}
