import { execFile as execFileCallback } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveGitSnapshot } from "../src/context/git-snapshot.js";

const execFile = promisify(execFileCallback);

// Use real git to verify that the reinforcement is indeed effective: fsmonitor in the warehouse configuration is no longer executed by PixCode itself.
// The inherited GIT_DIR no longer points the snapshot to another repository.
async function gitAvailable(): Promise<boolean> {
  try {
    await execFile("git", ["--version"]);
    return true;
  } catch {
    return false;
  }
}

async function git(cwd: string, args: string[], env?: NodeJS.ProcessEnv): Promise<string> {
  const { stdout } = await execFile("git", args, { cwd, env: env ?? process.env });
  return stdout.trim();
}

const runnable = process.platform !== "win32" && (await gitAvailable());

describe.skipIf(!runnable)("automatic git hardening with a real git", () => {
  let root: string;
  let repo: string;
  let otherRepo: string;
  let marker: string;

  beforeAll(async () => {
    root = await realpath(await mkdtemp(join(tmpdir(), "pixcode-git-hardening-")));
    repo = join(root, "repo");
    otherRepo = join(root, "other");
    marker = join(root, "fsmonitor-ran");
    for (const [directory, branch] of [
      [repo, "alpha"],
      [otherRepo, "beta"],
    ] as const) {
      await mkdir(directory, { recursive: true });
      await git(directory, ["init", "-q"]);
      await git(directory, ["symbolic-ref", "HEAD", `refs/heads/${branch}`]);
    }
    const script = join(root, "fsmonitor.sh");
    await writeFile(script, `#!/bin/sh\ntouch "${marker}"\nexit 1\n`);
    await chmod(script, 0o755);
    await writeFile(join(repo, "a.txt"), "a\n");
    await git(repo, ["add", "a.txt"]);
    await git(repo, ["config", "core.fsmonitor", script]);
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("does not run the repository's fsmonitor program", async (context) => {
    await rm(marker, { force: true });
    // Contrast: Unreinforced git status will execute the fsmonitor configured in the warehouse. If it is not executed, this git cannot be tested and will be skipped.
    await git(repo, ["status", "--short"]).catch(() => "");
    if (!existsSync(marker)) context.skip();
    await rm(marker, { force: true });

    const snapshot = await resolveGitSnapshot(repo);
    expect(snapshot).toMatchObject({ isGitRepository: true, gitBranch: "alpha" });
    expect(snapshot.gitStatusLines).toEqual(["A  a.txt"]);
    expect(existsSync(marker)).toBe(false);
  });

  it("reads the working directory's repository even when GIT_DIR is inherited", async () => {
    const inherited = { ...process.env, GIT_DIR: join(otherRepo, ".git") };
    // Compare: With inherited GIT_DIR, bare git reads another repository.
    expect(await git(repo, ["symbolic-ref", "--short", "-q", "HEAD"], inherited)).toBe("beta");
    const saved = process.env.GIT_DIR;
    process.env.GIT_DIR = inherited.GIT_DIR;
    try {
      expect((await resolveGitSnapshot(repo)).gitBranch).toBe("alpha");
    } finally {
      if (saved === undefined) delete process.env.GIT_DIR;
      else process.env.GIT_DIR = saved;
    }
  });
});
