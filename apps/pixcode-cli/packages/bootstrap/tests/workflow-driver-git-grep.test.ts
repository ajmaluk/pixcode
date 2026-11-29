/**
 * git.* /files.glob/files.grep world reads (driver side). See docs/execution-engine.md
 * "World-read execution, per op family" and "Cap enforcement sits in the driver, with the
 * constants in the pure package".
 *
 * This use case nails three things, each of which is part of the "read-only by constructor":
 *
 *   1. **The argv of each op is element-wise accurate**. argv is the safe bounds of this primitive - no shell string,
 *      path always comes after `--`, and base defaults to HEAD. So the assertion is not "contains diff", but that the entire array is equal:
 *      One more element and one less `--` are both real semantic changes.
 *   2. **Actual parameter verification is in the driver** (Boundary A only promises to be delivered as is according to the position). optional acceptance/rejection matrix at the end,
 *      and character set rejections for base / path, all here.
 *   3. **Cap overflow rejected node** (`WorldReadCapExceeded`), neither truncated nor folded into DriverError.
 *
 * Why separate it into a file and not merge it into workflow-driver.test.ts: The use case is imported by helpers at runtime.
 * `@pixcode/core` (the real AgentRuntime), while this file only touches the world reading side of the driver (which it does for `@pixcode/core`
 * Only type imports), so doesn't rely on anything on the model side. Same as workflow-driver-world-read-args.test.ts.
 */

import { describe, expect, it } from "vitest";
import type {
  ExecutionPort,
  ExecutionRequest,
  ExecutionResult,
  FileSystemPort,
  FileSystemSearchFilesRequest,
  FileSystemSearchTextEntry,
  FileSystemSearchTextRequest,
} from "@pixcode/contracts";
import {
  FACADE_DTS,
  InMemoryJournalStore,
  WORLD_READ_CAPS,
  type WorkflowReportSink,
} from "@pixcode/dynamic-workflow";
import { createWorkflowEscalationRegistry } from "../src/app/workflow-escalation-registry.js";
import { createAgentRuntimeWorkflowDriver } from "../src/app/workflow-driver.js";

const CWD = "/ws";

/** A recorded git call (both argv and cwd can be asserted). */
interface GitCall {
  argv: string[];
  cwd?: string;
  maxInlineBytes?: number;
}

/** A scripted git response; taken in the order in which it was called. */
interface GitReply {
  stdout?: string;
  /** The total number of bytes of stdout; the default is stdout. Used to fake "truncated large output". */
  bytes?: number;
  truncated?: boolean;
  exitCode?: number;
  status?: ExecutionResult["status"];
  stderr?: string;
}

/**
 * Spelling a section with `-z` output: The section is NUL **terminated** (not delimited), so there is also a NUL at the end - true git is like this,
 * And it will leave an empty segment after split, which the parser must tolerate.
 */
function nul(...segments: string[]): string {
  return segments.map((segment) => `${segment}\u0000`).join("");
}

/** `rev-parse --show-prefix` Reply at the repository root: empty prefix (just a newline). */
const PREFIX_AT_ROOT: GitReply = { stdout: "\n" };

function fakeExecutionPort(replies: GitReply[]): {
  port: ExecutionPort;
  calls: GitCall[];
} {
  const calls: GitCall[] = [];
  let at = 0;
  const port: ExecutionPort = {
    async run(request: ExecutionRequest): Promise<ExecutionResult> {
      if (request.command.mode !== "argv") {
        // Read-only constructed core: driver never constructs shell commands. Coming here is a return.
        throw new Error(`world-read git must use argv mode, got ${request.command.mode}`);
      }
      expect(request.command.file).toBe("git");
      calls.push({
        argv: [...(request.command.args ?? [])],
        ...(request.cwd === undefined ? {} : { cwd: request.cwd }),
        ...(request.outputLimit?.maxInlineBytes === undefined
          ? {}
          : { maxInlineBytes: request.outputLimit.maxInlineBytes }),
      });
      const reply = replies[at] ?? {};
      at += 1;
      const stdout = reply.stdout ?? "";
      return {
        status: reply.status ?? "completed",
        exitCode: reply.exitCode ?? 0,
        stdout: {
          text: stdout,
          bytes: reply.bytes ?? Buffer.byteLength(stdout, "utf8"),
          truncated: reply.truncated ?? false,
        },
        stderr: { text: reply.stderr ?? "", bytes: 0, truncated: false },
        durationMs: 0,
        timedOut: false,
        cancelled: false,
        startedAt: new Date(0),
        completedAt: new Date(0),
      };
    },
  };
  return { calls, port };
}

/** fs port: only implements searchText(grep), the rest will fail if touched. */
function fakeFileSystemPort(
  entries: FileSystemSearchTextEntry[],
  options: { truncated?: boolean; globFiles?: string[]; globTruncated?: boolean } = {},
): {
  port: FileSystemPort;
  requests: FileSystemSearchTextRequest[];
  readPaths: string[];
  globRequests: FileSystemSearchFilesRequest[];
} {
  const requests: FileSystemSearchTextRequest[] = [];
  const readPaths: string[] = [];
  const globRequests: FileSystemSearchFilesRequest[] = [];
  const unsupported = (name: string) => () => {
    throw new Error(`fakeFileSystemPort.${name} must not be touched by this case`);
  };
  const port = {
    async searchFiles(request: FileSystemSearchFilesRequest) {
      globRequests.push(request);
      const all = options.globFiles ?? [];
      // Replicate the truncation semantics of the true adapter: slice within maxResults, truncated means there is still something left.
      const files = request.maxResults === undefined ? [...all] : all.slice(0, request.maxResults);
      return {
        path: request.path,
        pattern: request.pattern,
        durationMs: 0,
        files,
        numFiles: files.length,
        truncated: options.globTruncated ?? files.length < all.length,
      };
    },
    async searchText(request: FileSystemSearchTextRequest) {
      requests.push(request);
      const limited =
        request.headLimit === undefined ? entries : entries.slice(0, request.headLimit);
      return {
        path: request.path,
        pattern: request.pattern,
        mode: "content" as const,
        durationMs: 0,
        files: [...new Set(limited.map((e) => e.path))],
        entries: limited,
        numMatches: limited.length,
        truncated: options.truncated ?? entries.length > (request.headLimit ?? Infinity),
      };
    },
    async readTextFile(request: { path: string }) {
      readPaths.push(request.path);
      return {
        path: request.path,
        content: "body",
        encoding: "utf-8",
        bytesRead: 4,
        sizeBytes: 4,
        truncated: false,
      };
    },
    createDirectory: unsupported("createDirectory"),
    stat: unsupported("stat"),
    readBinaryFile: unsupported("readBinaryFile"),
    readTextFileRange: unsupported("readTextFileRange"),
    writeTextFile: unsupported("writeTextFile"),
    removeFile: unsupported("removeFile"),
    listDirectory: unsupported("listDirectory"),
  } as unknown as FileSystemPort;
  return { port, readPaths, requests, globRequests };
}

function noopSink(): WorkflowReportSink {
  const unexpected = (name: string) => (): never => {
    throw new Error(`noopSink.${name} must not be touched`);
  };
  return {
    askSubmitAttempted: unexpected("askSubmitAttempted"),
    askTurnEnded: unexpected("askTurnEnded"),
    askProgress: unexpected("askProgress"),
    askStats: unexpected("askStats"),
    askFailed: unexpected("askFailed"),
  };
}

function makeDriver(input: {
  git?: GitReply[];
  grep?: FileSystemSearchTextEntry[];
  grepTruncated?: boolean;
  glob?: string[];
  globTruncated?: boolean;
}) {
  const exec = fakeExecutionPort(input.git ?? []);
  const fs = fakeFileSystemPort(input.grep ?? [], {
    ...(input.grepTruncated === undefined ? {} : { truncated: input.grepTruncated }),
    ...(input.glob === undefined ? {} : { globFiles: input.glob }),
    ...(input.globTruncated === undefined ? {} : { globTruncated: input.globTruncated }),
  });
  const driver = createAgentRuntimeWorkflowDriver({
    cwd: CWD,
    emit: () => undefined,
    escalationRegistry: createWorkflowEscalationRegistry(),
    executionPort: exec.port,
    fileSystemPort: fs.port,
    journal: new InMemoryJournalStore(),
    runId: "run",
    runtimeFactory: () => {
      throw new Error("world read must not create an actor runtime");
    },
  })(noopSink());
  return {
    driver,
    gitCalls: exec.calls,
    grepRequests: fs.requests,
    readPaths: fs.readPaths,
    globRequests: fs.globRequests,
  };
}

// ————————————————————————————————————————————————————————————————
// argv: The read-only boundaries are these arrays
// ————————————————————————————————————————————————————————————————

describe("git world reads — exact argv", () => {
  it("changedFiles with no base unions tracked changes with untracked files", async () => {
    // The union of two commands. Untracked files appear to the reader as changes - missing them would cause the primitive to fail in a newly opened
    // Useless on the feature branch. There was another rev-parse before: the online path is relative to the warehouse root, and the prefix needs to be stripped.
    const { driver, gitCalls } = makeDriver({
      git: [PREFIX_AT_ROOT, { stdout: nul("b.ts", "a.ts") }, { stdout: nul("c.ts", "a.ts") }],
    });
    await expect(driver.executeWorldRead("git-changed-files", [])).resolves.toEqual([
      "a.ts",
      "b.ts",
      "c.ts",
    ]);
    expect(gitCalls.map((c) => c.argv)).toEqual([
      ["rev-parse", "--show-prefix"],
      ["diff", "--no-ext-diff", "--no-textconv", "--name-only", "-z", "HEAD", "--", "."],
      ["ls-files", "--others", "--exclude-standard", "-z", "--full-name", "--", "."],
    ]);
    // Each call uses the workspace root as cwd.
    expect(gitCalls.every((c) => c.cwd === CWD)).toBe(true);
  });

  it("changedFiles with a base asks only about tracked history", async () => {
    // "What has been changed relative to a certain ref" is a question about tracked history - a file that has never been entered into git versus any ref
    // There is no way to compare, so there is no ls-files in this way.
    const { driver, gitCalls } = makeDriver({
      git: [PREFIX_AT_ROOT, { stdout: nul("src/a.ts") }],
    });
    await expect(driver.executeWorldRead("git-changed-files", ["main"])).resolves.toEqual([
      "src/a.ts",
    ]);
    expect(gitCalls.map((c) => c.argv)).toEqual([
      ["rev-parse", "--show-prefix"],
      ["diff", "--no-ext-diff", "--no-textconv", "--name-only", "-z", "main", "--", "."],
    ]);
  });

  it("diff defaults base to HEAD and pathspec to the workspace, always after --", async () => {
    // When there is no path, pathspec defaults to `.`: otherwise changedFiles says "only a.md has changed", and diff is handed over
    // A repository-level patch - two primitives will give different answers to "what counts as a change".
    const noPath = makeDriver({ git: [{ stdout: "@@ -1 +1 @@\n" }] });
    await expect(noPath.driver.executeWorldRead("git-diff", [])).resolves.toContain("@@");
    expect(noPath.gitCalls[0]?.argv).toEqual([
      "diff",
      "--no-ext-diff",
      "--no-textconv",
      "--relative",
      "HEAD",
      "--",
      ".",
    ]);

    const withPath = makeDriver({ git: [{ stdout: "diff" }] });
    await withPath.driver.executeWorldRead("git-diff", ["main", "src/a.ts"]);
    // `--` is part of the contract: a path that happens to have the same name as a branch cannot be interpreted as a ref by git (nor vice versa).
    // An explicit path **replaces** the default pathspec.
    expect(withPath.gitCalls[0]?.argv).toEqual([
      "diff",
      "--no-ext-diff",
      "--no-textconv",
      "--relative",
      "main",
      "--",
      "src/a.ts",
    ]);

    const pathOnly = makeDriver({ git: [{ stdout: "diff" }] });
    await pathOnly.driver.executeWorldRead("git-diff", [undefined, "src/a.ts"]);
    expect(pathOnly.gitCalls[0]?.argv).toEqual([
      "diff",
      "--no-ext-diff",
      "--no-textconv",
      "--relative",
      "HEAD",
      "--",
      "src/a.ts",
    ]);
  });

  it("does not need a prefix lookup for the patch diff (git --relative does that base)", async () => {
    // The patch text is not a list of paths we parse, and we cannot strip the prefix afterwards, so this one relies on git's own --relative
    // Align to baseline - so you don't have to run rev-parse one more time.
    const { driver, gitCalls } = makeDriver({ git: [{ stdout: "diff" }] });
    await driver.executeWorldRead("git-diff", []);
    expect(gitCalls).toHaveLength(1);
    expect(gitCalls[0]?.argv[0]).toBe("diff");
  });

  it("normalizes a windows-style relative path into a git pathspec", async () => {
    // It is common for models to write windows-style relative paths; git's pathspec uses `/` on all three platforms.
    const { driver, gitCalls } = makeDriver({ git: [{ stdout: "diff" }] });
    await driver.executeWorldRead("git-diff", ["HEAD", "src\\app\\a.ts"]);
    expect(gitCalls[0]?.argv).toEqual([
      "diff",
      "--no-ext-diff",
      "--no-textconv",
      "--relative",
      "HEAD",
      "--",
      "src/app/a.ts",
    ]);
  });

  it("status and log use their fixed argv", async () => {
    const status = makeDriver({
      git: [PREFIX_AT_ROOT, { stdout: nul("# branch.head main") }],
    });
    await status.driver.executeWorldRead("git-status", []);
    expect(status.gitCalls.map((c) => c.argv)).toEqual([
      ["rev-parse", "--show-prefix"],
      ["status", "--porcelain=v2", "-z", "--branch", "--", "."],
    ]);

    const dflt = makeDriver({ git: [{ stdout: "" }] });
    await dflt.driver.executeWorldRead("git-log", []);
    // log deliberately **without** pathspec nor -z: commit is a warehouse-level object, adding pathspec to it will change the semantics to
    // "Those commits that have touched the workspace"; and %s is defined as a single line, so cutting records by line is reliable.
    expect(dflt.gitCalls[0]?.argv).toEqual([
      "log",
      `-n${WORLD_READ_CAPS.gitLogDefaultCount}`,
      "--pretty=format:%H%x00%s%x00%an%x00%aI",
    ]);
    expect(dflt.gitCalls).toHaveLength(1);

    const five = makeDriver({ git: [{ stdout: "" }] });
    await five.driver.executeWorldRead("git-log", [5]);
    expect(five.gitCalls[0]?.argv).toEqual([
      "log",
      "-n5",
      "--pretty=format:%H%x00%s%x00%an%x00%aI",
    ]);
  });
});

// ————————————————————————————————————————————————————————————————
// Workspace closure: online is relative to the warehouse root, and when handed over is relative to the workspace
// ————————————————————————————————————————————————————————————————

describe("git world reads — workspace-relative paths", () => {
  it("strips the workspace prefix when the workspace is a repo subdirectory", async () => {
    // Measured facts: `-z` makes porcelain status output the path relative to the warehouse root, and there is no flag/config function
    // Change back to cwd relative; `diff --name-only` also defaults to root relative. Therefore, the benchmark is uniformly taken relative to the root on the line, and from this side
    // Strip the prefix once - the three commands each rely on a different git default value, which is the bug that spits out two base paths.
    const { driver } = makeDriver({
      git: [
        { stdout: "sub/nested/\n" },
        { stdout: nul("sub/nested/deep.ts", "sub/nested/other.ts") },
        { stdout: nul("sub/nested/untracked.ts") },
      ],
    });
    await expect(driver.executeWorldRead("git-changed-files", [])).resolves.toEqual([
      "deep.ts",
      "other.ts",
      "untracked.ts",
    ]);
  });

  it("strips the prefix in status buckets too", async () => {
    const { driver } = makeDriver({
      git: [
        { stdout: "sub/\n" },
        {
          stdout: nul(
            "# branch.head main",
            "1 M. N... 100644 100644 100644 aaa bbb sub/staged.ts",
            "? sub/new.ts",
          ),
        },
      ],
    });
    await expect(driver.executeWorldRead("git-status", [])).resolves.toEqual({
      branch: "main",
      clean: false,
      staged: ["staged.ts"],
      unstaged: [],
      untracked: ["new.ts"],
    });
  });

  it("fails loudly if git reports a path outside the workspace prefix", async () => {
    // pathspec has guaranteed the range, so reaching this point means that a certain assumption has collapsed. At this time, give a path with ../ to
    // Scripts, that's what this wrapper is designed to prevent - and scripts take it to files.read.
    const { driver } = makeDriver({
      git: [{ stdout: "sub/\n" }, { stdout: nul("outside/elsewhere.ts") }],
    });
    await expect(driver.executeWorldRead("git-changed-files", ["main"])).rejects.toMatchObject({
      code: "DriverError",
    });
  });

  it("is identity at the repo root (the common case pays nothing)", async () => {
    const { driver } = makeDriver({
      git: [PREFIX_AT_ROOT, { stdout: nul("a.ts", "sub/b.ts") }],
    });
    await expect(driver.executeWorldRead("git-changed-files", ["main"])).resolves.toEqual([
      "a.ts",
      "sub/b.ts",
    ]);
  });
});

// ————————————————————————————————————————————————————————————————
// porcelain v2 analysis
// ————————————————————————————————————————————————————————————————

describe("git status — porcelain v2 -z parsing", () => {
  /** A status read: first a root prefix reply, and then a `-z` porcelain. */
  function statusDriver(...segments: string[]) {
    return makeDriver({ git: [PREFIX_AT_ROOT, { stdout: nul(...segments) }] });
  }

  it("reports a clean tree with its branch", async () => {
    // The header section is also NUL terminated (not newline) - confirmed by actual testing.
    const { driver } = statusDriver(
      "# branch.oid 1111111111111111111111111111111111111111",
      "# branch.head main",
      "# branch.upstream origin/main",
      "# branch.ab +0 -0",
    );
    await expect(driver.executeWorldRead("git-status", [])).resolves.toEqual({
      branch: "main",
      clean: true,
      staged: [],
      unstaged: [],
      untracked: [],
    });
  });

  it("splits staged / unstaged / untracked, and reports a file in both when it is", async () => {
    // The two digits of `XY` are the status of the temporary storage area and the work area respectively, and `.` means unchanged. So "changed, temporarily saved, and then changed again"
    // The file appears in both staged and unstaged - this is not a duplicate, but two different facts.
    const { driver } = statusDriver(
      "# branch.head feature/x",
      "1 M. N... 100644 100644 100644 aaa bbb staged-only.ts",
      "1 .M N... 100644 100644 100644 aaa bbb worktree only.ts",
      "1 MM N... 100644 100644 100644 aaa bbb both.ts",
      "? untracked one.ts",
      "? another.ts",
    );
    await expect(driver.executeWorldRead("git-status", [])).resolves.toEqual({
      branch: "feature/x",
      clean: false,
      // The path can contain spaces: the parsing method is "skip N fixed-length fields and get the remainder", and never split the entire segment.
      staged: ["both.ts", "staged-only.ts"],
      unstaged: ["both.ts", "worktree only.ts"],
      untracked: ["another.ts", "untracked one.ts"],
    });
  });

  it("consumes a rename entry's second segment instead of misreading it as a record", async () => {
    // `-z` Down rename/copy Xiang Zhan**two paragraphs**:`2 … R100 <new path>\0<Original path>`(without -z Used when TAB separated).
    // If you consume less of that section, the original path will be treated as the next record - it does not start with a type character, so it is silently discarded, and the next record is
    // Subsequent true records will be read out of position. Here we use rename followed by a real record to catch this misalignment.
    const { driver } = statusDriver(
      "# branch.head main",
      "2 R. N... 100644 100644 100644 aaa bbb R100 new/name.ts",
      "old/name.ts",
      "1 .M N... 100644 100644 100644 aaa bbb after-rename.ts",
    );
    await expect(driver.executeWorldRead("git-status", [])).resolves.toEqual({
      branch: "main",
      clean: false,
      // Only hand over **new** paths: the facade reports "which paths have changed now". The original path does not appear in any bucket.
      staged: ["new/name.ts"],
      unstaged: ["after-rename.ts"],
      untracked: [],
    });
  });

  it("carries a non-ASCII filename through verbatim", async () => {
    // Without `-z`, core.quotePath will quote its C as `"\346\226\207..."`. On users of this repository
    // This is the norm, not a corner, so this is the first reason for `-z`.
    const { driver } = statusDriver(
      "# branch.head main",
      "1 .M N... 100644 100644 100644 aaa bbb 文档 中文.md",
      "? 未跟踪.txt",
    );
    await expect(driver.executeWorldRead("git-status", [])).resolves.toMatchObject({
      unstaged: ["文档 中文.md"],
      untracked: ["未跟踪.txt"],
    });
  });

  it("carries a newline-containing filename through intact", async () => {
    // The second reason for the existence of `-z`: cutting by line will split the file name into two non-existent paths without reporting any error——
    // "Rare and silent errors" are exactly the kind of failure this code does not accept.
    const { driver } = statusDriver("# branch.head main", "? has\nnewline.txt");
    await expect(driver.executeWorldRead("git-status", [])).resolves.toMatchObject({
      untracked: ["has\nnewline.txt"],
    });
  });

  it("omits branch entirely on a detached HEAD", async () => {
    // git writes the literal "(detached)". Hand it over as a branch name, and the script will use it to diff.
    const { driver } = statusDriver("# branch.oid abc", "# branch.head (detached)");
    const status = (await driver.executeWorldRead("git-status", [])) as Record<string, unknown>;
    expect(status.branch).toBeUndefined();
    expect("branch" in status).toBe(false);
    expect(status.clean).toBe(true);
  });

  it("counts an unmerged entry as unstaged work", async () => {
    // The conflicting file is indeed "pending", but it is not "ready to commit", so falls unstaged instead of staged.
    const { driver } = statusDriver(
      "# branch.head main",
      "u UU N... 100644 100644 100644 100644 aaa bbb ccc conflicted.ts",
    );
    await expect(driver.executeWorldRead("git-status", [])).resolves.toMatchObject({
      clean: false,
      staged: [],
      unstaged: ["conflicted.ts"],
    });
  });
});

describe("git path lists — -z parsing", () => {
  it("carries non-ASCII and newline-containing filenames through changedFiles", async () => {
    const { driver } = makeDriver({
      git: [
        PREFIX_AT_ROOT,
        { stdout: nul("文档 中文.md", "src/a.ts") },
        { stdout: nul("未跟踪.txt", "has\nnewline.txt") },
      ],
    });
    await expect(driver.executeWorldRead("git-changed-files", [])).resolves.toEqual([
      "has\nnewline.txt",
      "src/a.ts",
      "文档 中文.md",
      "未跟踪.txt",
    ]);
  });

  it("tolerates the trailing NUL terminator without emitting an empty path", async () => {
    const { driver } = makeDriver({
      git: [PREFIX_AT_ROOT, { stdout: nul("a.ts") }],
    });
    await expect(driver.executeWorldRead("git-changed-files", ["main"])).resolves.toEqual(["a.ts"]);
  });

  it("returns an empty list for an empty -z output", async () => {
    const { driver } = makeDriver({ git: [PREFIX_AT_ROOT, { stdout: "" }] });
    await expect(driver.executeWorldRead("git-changed-files", ["main"])).resolves.toEqual([]);
  });
});

describe("git log — NUL field parsing", () => {
  it("parses NUL-separated records into commits, newest first", async () => {
    const { driver } = makeDriver({
      git: [
        {
          stdout:
            "aaa\u0000feat: add thing\u0000Ada\u00002026-08-20T10:00:00+08:00\n" +
            "bbb\u0000fix: a | pipe, a: colon and  spaces\u0000Bob Builder\u00002026-08-19T09:00:00+08:00",
        },
      ],
    });
    await expect(driver.executeWorldRead("git-log", [2])).resolves.toEqual([
      { hash: "aaa", subject: "feat: add thing", author: "Ada", date: "2026-08-20T10:00:00+08:00" },
      {
        hash: "bbb",
        // NUL delimiter instead of other delimiters is to make `|` / `:` / consecutive spaces in subject safe.
        subject: "fix: a | pipe, a: colon and  spaces",
        author: "Bob Builder",
        date: "2026-08-19T09:00:00+08:00",
      },
    ]);
  });

  it("returns an empty list for an empty log", async () => {
    const { driver } = makeDriver({ git: [{ stdout: "" }] });
    await expect(driver.executeWorldRead("git-log", [])).resolves.toEqual([]);
  });

  it("fails loudly on a record whose field count is wrong", async () => {
    // The format string and the parser are in the same module. Inconsistencies between the two can only be caused by local changes; one is only half filled in.
    // The commit will flow all the way into the journal and model context.
    const { driver } = makeDriver({ git: [{ stdout: "aaa\u0000only-two" }] });
    await expect(driver.executeWorldRead("git-log", [])).rejects.toMatchObject({
      code: "DriverError",
    });
  });
});

// ————————————————————————————————————————————————————————————————
// Actual parameter verification: base/path/count
// ————————————————————————————————————————————————————————————————

describe("git world reads — argument validation", () => {
  const rejects = async (op: "git-diff" | "git-changed-files" | "git-log", args: unknown[]) => {
    const { driver, gitCalls } = makeDriver({ git: [PREFIX_AT_ROOT, { stdout: "" }] });
    await expect(driver.executeWorldRead(op, args)).rejects.toMatchObject({
      code: "DriverError",
    });
    // Validation failure MUST NOT have spawned a git: argv is constructed before running anything, so bad base /
    // Bad path Even rev-parse shouldn't happen.
    expect(gitCalls).toEqual([]);
  };

  it("rejects a base that would be read as an option", async () => {
    // `-foo` will be treated as an option by git instead of a ref, and "which options exist" is not decided by us.
    await rejects("git-diff", ["-foo"]);
    await rejects("git-changed-files", ["--cached"]);
  });

  it("rejects a range base (v1 accepts a single ref only)", async () => {
    await rejects("git-diff", ["main..HEAD"]);
    await rejects("git-diff", ["main...HEAD"]);
    await rejects("git-changed-files", ["a..b"]);
  });

  it("rejects whitespace and reflog/rev syntax in a base", async () => {
    await rejects("git-diff", ["main HEAD"]);
    await rejects("git-diff", ["main\tx"]);
    await rejects("git-diff", ["HEAD@{1}"]);
    await rejects("git-diff", ["HEAD:src/a.ts"]);
    await rejects("git-diff", [""]);
  });

  it("accepts the single-ref forms a script actually writes", async () => {
    for (const base of ["HEAD", "HEAD~3", "HEAD^", "main", "origin/main", "v1.2.3", "abc123"]) {
      const { driver, gitCalls } = makeDriver({ git: [{ stdout: "" }] });
      await driver.executeWorldRead("git-diff", [base]);
      expect(gitCalls[0]?.argv).toEqual([
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--relative",
        base,
        "--",
        ".",
      ]);
    }
  });

  it("accepts a legitimate nested path", async () => {
    const { driver, gitCalls } = makeDriver({ git: [{ stdout: "" }] });
    await driver.executeWorldRead("git-diff", ["HEAD", "sub/nested/deep.ts"]);
    expect(gitCalls[0]?.argv).toEqual([
      "diff",
      "--no-ext-diff",
      "--no-textconv",
      "--relative",
      "HEAD",
      "--",
      "sub/nested/deep.ts",
    ]);
  });

  it("rejects an absolute or escaping path", async () => {
    await rejects("git-diff", ["HEAD", "/etc/passwd"]);
    // Platform independent: posix's isAbsolute does not recognize `C:\x`, and this check must give the same answer on three platforms.
    await rejects("git-diff", ["HEAD", "C:\\Windows\\x"]);
    await rejects("git-diff", ["HEAD", "\\\\server\\share"]);
    await rejects("git-diff", ["HEAD", "../outside/a.ts"]);
    await rejects("git-diff", ["HEAD", "src/../../a.ts"]);
    // After `--` `-foo` is already safe, but still rejected: `--` is an option once it is missed.
    await rejects("git-diff", ["HEAD", "-foo"]);
    await rejects("git-diff", ["HEAD", ""]);
  });

  it("rejects a log count above the cap rather than silently clamping it", async () => {
    // Requesting 500 items but getting 100 will turn into an incomprehensible "why is the history so short" in the script's own logic.
    await rejects("git-log", [WORLD_READ_CAPS.gitLogMaxCount + 1]);
    await rejects("git-log", [1000]);
    await rejects("git-log", [0]);
    await rejects("git-log", [-1]);
    await rejects("git-log", [2.5]);
    await rejects("git-log", ["5"]);
    await rejects("git-log", [5, 6]);
  });

  it("accepts a log count exactly at the cap", async () => {
    const { driver, gitCalls } = makeDriver({ git: [{ stdout: "" }] });
    await driver.executeWorldRead("git-log", [WORLD_READ_CAPS.gitLogMaxCount]);
    expect(gitCalls[0]?.argv[1]).toBe(`-n${WORLD_READ_CAPS.gitLogMaxCount}`);
  });

  it("rejects extra arguments on a no-argument op", async () => {
    const { driver, gitCalls } = makeDriver({ git: [{ stdout: "" }] });
    await expect(driver.executeWorldRead("git-status", ["extra"])).rejects.toMatchObject({
      code: "DriverError",
    });
    await expect(driver.executeWorldRead("git-diff", ["a", "b", "c"])).rejects.toMatchObject({
      code: "DriverError",
    });
    expect(gitCalls).toEqual([]);
  });
});

// ————————————————————————————————————————————————————————————————
// Failure and ceiling
// ————————————————————————————————————————————————————————————————

describe("git world reads — failure and caps", () => {
  it("turns a non-repository / missing-binary failure into a catchable DriverError", async () => {
    // spec's fall-back-to-files.glob idiom is a pure try/catch, so this failure must be
    // **node level** with stderr clues.
    const failed: GitReply = {
      exitCode: 128,
      status: "failed",
      stderr: "fatal: not a git repository\n",
    };
    // When not in a warehouse, the first command (rev-parse) has already failed, so each of the two assertions only consumes one reply.
    const { driver } = makeDriver({ git: [failed, failed] });
    await expect(driver.executeWorldRead("git-status", [])).rejects.toMatchObject({
      code: "DriverError",
    });
    await expect(driver.executeWorldRead("git-status", [])).rejects.toThrow(/not a git repository/);
  });

  it("treats a spawn error as a DriverError too", async () => {
    const { driver } = makeDriver({
      git: [{ status: "spawn_error", stderr: "spawn git ENOENT" }],
    });
    await expect(driver.executeWorldRead("git-log", [])).rejects.toMatchObject({
      code: "DriverError",
    });
  });

  it("rejects an over-cap diff with WorldReadCapExceeded and actionable guidance", async () => {
    const cap = WORLD_READ_CAPS.gitDiffMaxBytes;
    const overflowing: GitReply = { stdout: "x".repeat(64), bytes: cap + 1, truncated: true };
    const { driver, gitCalls } = makeDriver({ git: [overflowing, overflowing] });
    await expect(driver.executeWorldRead("git-diff", [])).rejects.toMatchObject({
      code: "WorldReadCapExceeded",
    });
    await expect(driver.executeWorldRead("git-diff", [])).rejects.toThrow(/path/);
    // The inline cap of cap + 1 is the trick for overflow detection: just cap bytes must be distinguishable from "truncated".
    expect(gitCalls[0]?.maxInlineBytes).toBe(cap + 1);
  });

  it("passes a diff exactly at the cap through", async () => {
    const cap = WORLD_READ_CAPS.gitDiffMaxBytes;
    const { driver } = makeDriver({ git: [{ stdout: "ok", bytes: cap, truncated: false }] });
    await expect(driver.executeWorldRead("git-diff", [])).resolves.toBe("ok");
  });
});

// ————————————————————————————————————————————————————————————————
// files.glob
// ————————————————————————————————————————————————————————————————

// This set of use cases pinpoints a real accident on 2026-08-26 (seq-map bug scan run dwfrun-00cefbcb):
// worldGlob once handed over the results of the file system port as is - absolute path, mtime descending order, and silently inherited the port
// Default limit of 100 for UI tools. Absolute paths let the script's `startsWith("apps/…")` route all
// Failed, 6-way fan-out collapsed into 1-way; mtime order caused the same script to be submitted in different fan-out orders twice; 100 lines were silently truncated
// It violates the general rule of "rejection and never truncation" of caps. Each of the three contracts has a nail here.
describe("files.glob world read", () => {
  it("maps the port's mtime-ordered absolute paths to lexicographic workspace-relative", async () => {
    const { driver, globRequests } = makeDriver({
      // Ports in descending mtime order, absolute/relative mixed (true adapters give absolute paths; shape normalization is the driver's business).
      glob: ["/ws/src/z.ts", "/ws/a.ts", "src/m.ts"],
    });
    await expect(driver.executeWorldRead("glob", ["**/*.ts"])).resolves.toEqual([
      "a.ts",
      "src/m.ts",
      "src/z.ts",
    ]);
    expect(globRequests[0]).toMatchObject({
      path: CWD,
      pattern: "**/*.ts",
      // cap+1 idiom (same family as grep): Exactly cap bars There is no way to distinguish between "exactly" and "a million bars cut off".
      maxResults: WORLD_READ_CAPS.globMaxFiles + 1,
    });
  });

  it("rejects over-cap file counts with actionable guidance, never a truncated view", async () => {
    // The truncated world view will be recorded by journal, replayed by resume as it is, and the script will also use it to fan out.
    const cap = WORLD_READ_CAPS.globMaxFiles;
    const tooMany = Array.from({ length: cap + 1 }, (_, i) => `/ws/f${i}.ts`);
    const { driver } = makeDriver({ glob: tooMany });
    await expect(driver.executeWorldRead("glob", ["**/*"])).rejects.toMatchObject({
      code: "WorldReadCapExceeded",
    });
    await expect(driver.executeWorldRead("glob", ["**/*"])).rejects.toThrow(/pattern/);
  });

  it("passes a file count exactly at the cap through", async () => {
    const cap = WORLD_READ_CAPS.globMaxFiles;
    const exact = Array.from({ length: cap }, (_, i) => `/ws/f${i}.ts`);
    const { driver } = makeDriver({ glob: exact });
    const files = (await driver.executeWorldRead("glob", ["**/*"])) as string[];
    expect(files).toHaveLength(cap);
  });

  it("rejects when the port reports truncation even under the count cap", async () => {
    // The same line as grep: if the port is truncated for other reasons, we will not have the complete result in our hands.
    const { driver } = makeDriver({ glob: ["/ws/a.ts"], globTruncated: true });
    await expect(driver.executeWorldRead("glob", ["*.ts"])).rejects.toMatchObject({
      code: "WorldReadCapExceeded",
    });
  });
});

// ————————————————————————————————————————————————————————————————
// files.grep
// ————————————————————————————————————————————————————————————————

describe("files.grep world read", () => {
  it("maps port entries to workspace-relative {path, line, text}", async () => {
    const { driver, grepRequests } = makeDriver({
      grep: [
        { path: "/ws/src/a.ts", lineNumber: 12, text: "// TODO: fix" },
        { path: "src/b.ts", lineNumber: 3, text: "// TODO: later" },
        // The port under other outputModes will produce entries without line numbers; that is not a content hit.
        { path: "/ws/src/c.ts", count: 4 },
      ],
    });
    await expect(driver.executeWorldRead("grep", ["TODO", "*.ts"])).resolves.toEqual([
      { path: "src/a.ts", line: 12, text: "// TODO: fix" },
      { path: "src/b.ts", line: 3, text: "// TODO: later" },
    ]);
    expect(grepRequests[0]).toMatchObject({
      path: CWD,
      pattern: "TODO",
      glob: "*.ts",
      outputMode: "content",
      showLineNumbers: true,
      headLimit: WORLD_READ_CAPS.grepMaxMatches + 1,
    });
  });

  it("omits glob entirely when the script did not pass one", async () => {
    const { driver, grepRequests } = makeDriver({ grep: [] });
    await expect(driver.executeWorldRead("grep", ["TODO"])).resolves.toEqual([]);
    expect("glob" in grepRequests[0]!).toBe(false);
    // Explicit undefined is scriptable (`grep(p, undefined)`) and is reduced to the same "absence".
    const explicit = makeDriver({ grep: [] });
    await explicit.driver.executeWorldRead("grep", ["TODO", undefined]);
    expect("glob" in explicit.grepRequests[0]!).toBe(false);
  });

  it("rejects over-cap match counts with actionable guidance, never a truncated view", async () => {
    // Truncation gives a quietly incomplete view of the world to the script, which then uses it to fan out—fan out is the expensive step.
    const cap = WORLD_READ_CAPS.grepMaxMatches;
    const tooMany = Array.from({ length: cap + 1 }, (_, i) => ({
      path: `/ws/f${i}.ts`,
      lineNumber: 1,
      text: "hit",
    }));
    const { driver } = makeDriver({ grep: tooMany });
    await expect(driver.executeWorldRead("grep", ["."])).rejects.toMatchObject({
      code: "WorldReadCapExceeded",
    });
    await expect(driver.executeWorldRead("grep", ["."])).rejects.toThrow(/glob/);
  });

  it("passes a match count exactly at the cap through", async () => {
    const cap = WORLD_READ_CAPS.grepMaxMatches;
    const exact = Array.from({ length: cap }, (_, i) => ({
      path: `f${i}.ts`,
      lineNumber: 1,
      text: "h",
    }));
    const { driver } = makeDriver({ grep: exact });
    const matches = (await driver.executeWorldRead("grep", ["."])) as unknown[];
    expect(matches).toHaveLength(cap);
  });

  it("rejects when the port reports truncation even under the count cap", async () => {
    // If the port is truncated for other reasons, we will not have the complete result in our hands - this is the same thing as "the number of hits exceeds the limit".
    const { driver } = makeDriver({
      grep: [{ path: "a.ts", lineNumber: 1, text: "h" }],
      grepTruncated: true,
    });
    await expect(driver.executeWorldRead("grep", ["."])).rejects.toMatchObject({
      code: "WorldReadCapExceeded",
    });
  });

  it("rejects an over-cap serialized size even when the match count is fine", async () => {
    // Two upper bounds **First come, first rejected**: a small number of hits can be very large (a row of minified bundles).
    const bigLine = "x".repeat(WORLD_READ_CAPS.grepMaxSerializedBytes);
    const { driver } = makeDriver({
      grep: [{ path: "bundle.js", lineNumber: 1, text: bigLine }],
    });
    await expect(driver.executeWorldRead("grep", ["x"])).rejects.toMatchObject({
      code: "WorldReadCapExceeded",
    });
  });

  it("rejects malformed grep arity", async () => {
    const { driver } = makeDriver({ grep: [] });
    await expect(driver.executeWorldRead("grep", [])).rejects.toMatchObject({
      code: "DriverError",
    });
    await expect(driver.executeWorldRead("grep", [42])).rejects.toMatchObject({
      code: "DriverError",
    });
    await expect(driver.executeWorldRead("grep", ["a", 42])).rejects.toMatchObject({
      code: "DriverError",
    });
    await expect(driver.executeWorldRead("grep", ["a", "b", "c"])).rejects.toMatchObject({
      code: "DriverError",
    });
  });
});

// ————————————————————————————————————————————————————————————————
// Shape consistency between facade and driver
// ————————————————————————————————————————————————————————————————

describe("facade / driver shape agreement", () => {
  it("returns exactly the fields the facade declares", () => {
    // GrepMatch / GitStatus / GitCommit on the driver side is the TS mirror of FACADE_DTS (facade is a
    // String assets, its type cannot be imported directly). This assertion causes "image distortion" to fail here instead of
    // When a script reads an undefined field.
    for (const declaration of [
      "declare interface GrepMatch",
      "declare interface GitStatus",
      "declare interface GitCommit",
      "declare const git",
      "glob(pattern: string): Promise<string[]>",
      "grep(pattern: string, glob?: string)",
      "changedFiles(base?: string)",
      "diff(base?: string, path?: string)",
      "status(): Promise<GitStatus>",
      "log(count?: number): Promise<GitCommit[]>",
    ]) {
      expect(FACADE_DTS).toContain(declaration);
    }
  });
});

// ————————————————————————————————————————————————————————————————
// Workspace closure: the path of files.read must fall within the workspace
// ————————————————————————————————————————————————————————————————

describe("files.read — workspace containment", () => {
  it("resolves a legitimate nested path against the workspace", async () => {
    const { driver, readPaths } = makeDriver({});
    await expect(driver.executeWorldRead("read", ["sub/nested/a.ts"])).resolves.toBe("body");
    expect(readPaths).toEqual([`${CWD}/sub/nested/a.ts`]);
  });

  it("rejects a path that escapes the workspace with ..", async () => {
    // This check only becomes important when git.* is implemented: `changedFiles() → files.read(p)` is the most obvious one
    // A two-line combination, and git's native output will be prefixed with ../ when the workspace is a subdirectory of the warehouse. an obvious combination of primitives
    // It shouldn't be a trap.
    const { driver, readPaths } = makeDriver({});
    for (const escape of ["../outside.ts", "sub/../../outside.ts", "../../etc/passwd"]) {
      await expect(driver.executeWorldRead("read", [escape])).rejects.toMatchObject({
        code: "DriverError",
      });
    }
    // The port is not hit even once: the rejection occurs after parsing but before reading.
    expect(readPaths).toEqual([]);
  });

  it("rejects an absolute path outside the workspace", async () => {
    const { driver, readPaths } = makeDriver({});
    await expect(driver.executeWorldRead("read", ["/etc/passwd"])).rejects.toMatchObject({
      code: "DriverError",
    });
    expect(readPaths).toEqual([]);
  });

  it("accepts a path that normalizes back inside the workspace", async () => {
    // `sub/../a.ts` is normalized to `a.ts`, still in the work area - the criterion is the position after parsing, not in the literal
    // Has `..` ever appeared?
    const { driver } = makeDriver({});
    await expect(driver.executeWorldRead("read", ["sub/../a.ts"])).resolves.toBe("body");
  });
});
