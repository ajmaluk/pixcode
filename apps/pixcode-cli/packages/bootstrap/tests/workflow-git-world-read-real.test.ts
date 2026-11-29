/**
 * True git verification: parser smoke for this repository, and external command regression in isolated staging repository.
 *
 * Why is it worth having such a separate use case: the fake port can prove "given this text, parse this structure", but it cannot prove
 * "git will really output this text". There are three assumptions in this implementation that can only be made by true git falsify, and each of them has been
 * I was corrected once by it during the process of writing code:
 *
 *   1. The rename item of porcelain under `-z` occupies **two paragraphs** (NUL separated, not TAB).
 *   2. `-z` allows `status --porcelain=v2` to output the **repository root relative** path - without `-z` it is cwd relative,
 *      And there is no flag/config to change it back under `-z`. This article directly determines the "unified online collection of benchmarks"
 *      Root relative, we peel off the prefix "this design once.
 *   3. `ls-files --others` defaults to **cwd relative**, so `--full-name` must be added to align with the above two items.
 *
 * Assertions only nail the **shape** and **consistency**, not the content: the cleanliness of the working tree, branch names, and number of commits all change with the environment.
 * The shape is enough - if the offset is wrong, the path is no longer a path (it will be prefixed with hash or the entire section is misaligned), and the reference is wrong between three commands.
 * will be inconsistent (this is the bug to guard against in items 2 and 3).
 *
 * Skip when parser smoke is not in the git repository (or does not have git); external command returns must have Git and will not be skipped.
 */

import { execFile, execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import {
  GIT_LOG_PRETTY,
  GIT_SHOW_PREFIX_ARGV,
  GIT_STATUS_ARGV,
  GIT_UNTRACKED_ARGV,
  gitChangedFilesPlan,
  gitDiffArgv,
  parseGitLog,
  parseGitPathList,
  parseGitShowPrefix,
  parseGitStatusPorcelainV2,
} from "../src/app/workflow-git-world-read.js";

const execGit = promisify(execFile);

describe("real git diff — external commands", () => {
  it.each(["external", "textconv"])("does not execute a configured %s command", async (kind) => {
    const cwd = await mkdtemp(join(tmpdir(), "workflow-git-diff-"));
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: join(cwd, "empty.gitconfig"),
      GIT_CONFIG_COUNT: "0",
      GIT_ATTR_NOSYSTEM: "1",
    };
    for (const key of [
      "GIT_DIR",
      "GIT_WORK_TREE",
      "GIT_INDEX_FILE",
      "GIT_EXTERNAL_DIFF",
      "GIT_CONFIG_PARAMETERS",
    ]) {
      delete env[key];
    }
    const run = async (args: readonly string[]) =>
      (await execGit("git", [...args], { cwd, env })).stdout;
    const marker = join(cwd, ".git", "diff-probe.calls");
    try {
      await run(["init", "-q"]);
      await run(["config", "user.name", "Git Diff Test"]);
      await run(["config", "user.email", "git-diff@example.invalid"]);
      await run(["config", "commit.gpgsign", "false"]);
      await run(["config", "core.hooksPath", join(cwd, "empty-hooks")]);
      await writeFile(join(cwd, ".gitattributes"), "sample.txt diff=probe\n");
      await writeFile(join(cwd, "sample.txt"), "original before\n");
      await run(["add", ".gitattributes", "sample.txt"]);
      await run(["commit", "-qm", "baseline"]);
      await writeFile(join(cwd, "sample.txt"), "original after\n");
      await writeFile(
        join(cwd, ".git", "diff-probe.cjs"),
        [
          'const { appendFile } = require("node:fs/promises");',
          'appendFile(".git/diff-probe.calls", "called\\n").then(() => process.stdout.write("converted\\n"));',
        ].join("\n"),
      );
      await run([
        "config",
        kind === "external" ? "diff.external" : "diff.probe.textconv",
        "node .git/diff-probe.cjs",
      ]);

      // First prove that the fixture command is executable to avoid false passes of "not called" due to invalid configuration.
      await run(["diff", "HEAD", "--", "sample.txt"]);
      expect(await readFile(marker, "utf8")).toContain("called");
      await rm(marker);

      const patch = await run(gitDiffArgv(undefined, "sample.txt"));
      expect(patch).toContain("-original before");
      expect(patch).toContain("+original after");
      expect(patch).not.toContain("converted");
      for (const base of [undefined, "HEAD"]) {
        const paths: string[] = [];
        for (const plan of gitChangedFilesPlan(base)) {
          paths.push(...parseGitPathList(await run(plan.argv), ""));
        }
        expect(paths).toEqual(["sample.txt"]);
      }
      await expect(readFile(marker, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  });
});

/** Run a git; when it is not available (no git / non-warehouse), it returns undefined to let the use case skip. */
function git(args: readonly string[]): string | undefined {
  try {
    return execFileSync("git", [...args], {
      cwd: process.cwd(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 32 * 1024 * 1024,
    });
  } catch {
    return undefined;
  }
}

const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/;

/** The path handed over must be relative to the workspace: no cross-border, no remnants of the warehouse root prefix. */
function expectWorkspaceRelative(path: string): void {
  expect(path.length).toBeGreaterThan(0);
  // Out-of-bounds paths are the thing this wrapper protects against - the script will take them to files.read.
  expect(path.startsWith("../")).toBe(false);
  expect(path.startsWith("/")).toBe(false);
  expect(path.split("/").includes("..")).toBe(false);
  // The path should not start with the remains of fixed-length fields: XY bits, mode, or a 40-bit hash.
  expect(path).not.toMatch(/^[.MADRCU]{2}\s/);
  expect(path).not.toMatch(/^\d{6}\s/);
  expect(path).not.toMatch(/^[0-9a-f]{40}\s/);
}

describe("real git output — parser smoke", () => {
  it("parses this repository's actual porcelain-v2 -z status", () => {
    const prefixRaw = git(GIT_SHOW_PREFIX_ARGV);
    const raw = git(GIT_STATUS_ARGV);
    if (prefixRaw === undefined || raw === undefined) return;
    const prefix = parseGitShowPrefix(prefixRaw);
    const status = parseGitStatusPorcelainV2(raw, prefix);

    // The branch name is either absent (detached) or a non-empty name without spaces. When the offset is read incorrectly, it will be obtained here.
    // A fragment of a sentence with oid.
    if (status.branch !== undefined) {
      expect(status.branch.length).toBeGreaterThan(0);
      expect(status.branch).not.toContain(" ");
    }
    for (const bucket of [status.staged, status.unstaged, status.untracked]) {
      expect(Array.isArray(bucket)).toBe(true);
      for (const path of bucket) expectWorkspaceRelative(path);
      // Each bucket is internally deduplicated and sorted (the journal stores this value and must only rely on the content).
      expect(bucket).toEqual([...new Set(bucket)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    }
    // clean must be consistent with the three buckets - it is calculated from the bucket. This assertion prevents someone from changing it to another source.
    const empty =
      status.staged.length === 0 && status.unstaged.length === 0 && status.untracked.length === 0;
    expect(status.clean).toBe(empty);
  });

  it("agrees on one path base across all three path-producing commands", () => {
    // This is the second and third hypothetical return line of defense, and it is also the most valuable one: the git default benchmarks of the three commands are different.
    // The same (status -z root-relative, diff root-relative, ls-files cwd relative), so as long as one argv is missing
    // If the flag is used for alignment, the path it hands over will not be on the same basis as the other two. Here asserts their **union**
    // The whole thing is relative to the workspace - when benchmarks are mixed, the batch that takes the wrong benchmark will immediately violate it.
    const prefixRaw = git(GIT_SHOW_PREFIX_ARGV);
    if (prefixRaw === undefined) return;
    const prefix = parseGitShowPrefix(prefixRaw);

    const plans = gitChangedFilesPlan(undefined);
    // When there is no base, there are two commands: "tracked diff + untracked ls-files", and the second one is the fixed argv.
    expect(plans).toHaveLength(2);
    expect(plans[1]?.argv).toEqual(GIT_UNTRACKED_ARGV);

    for (const plan of plans) {
      const raw = git(plan.argv);
      if (raw === undefined) return;
      for (const path of parseGitPathList(raw, prefix)) expectWorkspaceRelative(path);
    }
  });

  it("parses this repository's actual log records", () => {
    const raw = git(["log", "-n3", GIT_LOG_PRETTY]);
    if (raw === undefined) return;
    const commits = parseGitLog(raw);
    expect(commits.length).toBeGreaterThan(0);
    for (const commit of commits) {
      // Full-length hash (`%H`), not abbreviation - scripts may use this for comparison.
      expect(commit.hash).toMatch(/^[0-9a-f]{40}$/);
      expect(commit.subject.length).toBeGreaterThan(0);
      // There should never be newlines or NULs in subject: the former will break line splitting, and the latter will break field splitting.
      // `%s` is a single line by definition, which is why log does not require `-z`.
      expect(commit.subject).not.toContain("\n");
      expect(commit.subject).not.toContain(" ");
      expect(commit.author.length).toBeGreaterThan(0);
      // `%aI` is strictly ISO 8601. The date falls into the author position (offset by one space) and will fail here.
      expect(commit.date).toMatch(ISO_8601);
    }
  });
});
