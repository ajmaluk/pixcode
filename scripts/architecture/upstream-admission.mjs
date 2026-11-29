import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { gitFileNames } from "./git-file-names.mjs";
import { readUpstreamSnapshot } from "./upstream-snapshot.mjs";

const exec = promisify(execFile);

async function requireMergedCommit(cwd, commit) {
  try {
    await exec("git", ["merge-base", "--is-ancestor", commit, "HEAD"], { cwd });
  } catch (cause) {
    // A `--no-commit` merge is not yet an ancestor of HEAD; only accept parent commits currently being merged by Git so checks do not require committing first.
    let mergeHeads = [];
    try {
      const { stdout } = await exec("git", ["rev-parse", "--git-path", "MERGE_HEAD"], { cwd });
      mergeHeads = (await readFile(resolve(cwd, stdout.trim()), "utf8")).trim().split(/\s+/);
    } catch {
      // When no merge is in progress, continue rejecting per the HEAD ancestor constraint.
    }
    for (const mergeHead of mergeHeads) {
      try {
        await exec("git", ["merge-base", "--is-ancestor", commit, mergeHead], { cwd });
        return;
      } catch {
        // Check each parent of a multi-parent merge individually; do not treat arbitrary local commits as merged.
      }
    }
    throw new Error(
      `Upstream admission commit must exist and be merged into HEAD or current MERGE_HEAD: ${commit}`,
      {
        cause,
      },
    );
  }
}

const diffOptions = ["--no-ext-diff", "--no-textconv", "--no-renames", "--name-only", "-z"];

/** Legacy line counts for lint are judged only against the two current Git snapshots, without turning a one-time admission into a permanent path exemption. */
export async function pristineUpstreamFiles(cwd, admissions, snapshotPath = null) {
  if (snapshotPath) return (await readUpstreamSnapshot(cwd, snapshotPath)).accepted;
  const accepted = new Set();
  const tracked = new Set(await gitFileNames(cwd, ["ls-files", "-z"]));
  for (const { commit, previousHead } of admissions) {
    await Promise.all([requireMergedCommit(cwd, commit), requireMergedCommit(cwd, previousHead)]);
    const [files, workingDifference, stagedDifference] = await Promise.all([
      gitFileNames(cwd, ["ls-tree", "-r", "--name-only", "-z", commit, "--"]),
      gitFileNames(cwd, ["diff", ...diffOptions, commit, "--"]),
      gitFileNames(cwd, ["diff", "--cached", ...diffOptions, commit, "--"]),
    ]);
    const different = new Set([...workingDifference, ...stagedDifference]);
    for (const file of files) {
      if (tracked.has(file) && !different.has(file)) accepted.add(file);
    }
  }
  return accepted;
}

/**
 * Pinned upstream only admits files introduced verbatim without altering the actual push comparison scope.
 * Compare both the index and working tree: checking only the working tree would misclassify a commit that staged a modification and then restored the file as verbatim upstream.
 */
export async function applyUpstreamAdmission(
  cwd,
  { base, candidates, untracked, admissions, eligibleHistoryFiles, snapshotPath = null },
) {
  if (admissions.length === 0 && !snapshotPath) return candidates;
  const required = new Set(candidates);
  const introducedFiles = new Set();
  const accepted = new Set();
  const untrackedSet = new Set(untracked);
  let historical = new Set();
  const [workingChanges, stagedChanges, tracked] = await Promise.all([
    gitFileNames(cwd, ["diff", ...diffOptions, "--diff-filter=ACMRT", base, "--"]),
    gitFileNames(cwd, ["diff", "--cached", ...diffOptions, "--diff-filter=ACMRT", base, "--"]),
    gitFileNames(cwd, ["ls-files", "-z"]),
  ]);
  const changed = new Set([...workingChanges, ...stagedChanges]);
  const trackedSet = new Set(tracked);
  if (snapshotPath) {
    const snapshot = await readUpstreamSnapshot(cwd, snapshotPath);
    historical = snapshot.historical;
    for (const file of snapshot.introduced) {
      if (eligibleHistoryFiles && !eligibleHistoryFiles.has(file)) continue;
      if (!trackedSet.has(file) || untrackedSet.has(file)) continue;
      introducedFiles.add(file);
      if (changed.has(file)) required.add(file);
    }
    for (const file of snapshot.accepted) accepted.add(file);
  }
  for (const { commit, previousHead } of admissions) {
    await Promise.all([requireMergedCommit(cwd, commit), requireMergedCommit(cwd, previousHead)]);
    const [introduced, files, workingDifference, stagedDifference] = await Promise.all([
      gitFileNames(cwd, ["diff", ...diffOptions, "--diff-filter=A", previousHead, commit, "--"]),
      gitFileNames(cwd, ["ls-tree", "-r", "--name-only", "-z", commit, "--"]),
      gitFileNames(cwd, ["diff", ...diffOptions, commit, "--"]),
      gitFileNames(cwd, ["diff", "--cached", ...diffOptions, commit, "--"]),
    ]);
    const different = new Set([...workingDifference, ...stagedDifference]);
    for (const file of introduced) {
      if (eligibleHistoryFiles && !eligibleHistoryFiles.has(file)) continue;
      if (!trackedSet.has(file) || untrackedSet.has(file)) continue;
      introducedFiles.add(file);
      // After the first push it is no longer a newly added path; subsequent edits must still exit legacy admission and register a module.
      if (changed.has(file)) required.add(file);
    }
    // Subsequent upstreams may update previously introduced paths verbatim; still open only to newly added paths in the admission history, without expanding to ordinary old files.
    for (const file of files) if (!different.has(file)) accepted.add(file);
  }
  return [...required].filter(
    (file) => !historical.has(file) && (!introducedFiles.has(file) || !accepted.has(file)),
  );
}
