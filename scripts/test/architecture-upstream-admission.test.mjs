import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm, rename, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "node:test";
import { addedFilesFromGit, checkArchitecture, loadPolicy } from "../architecture/index.mjs";

const exec = promisify(execFile);
const original = "export const value = 1;\n";
const file = "packages/legacy/imported.ts";

async function git(cwd, ...args) {
  return (await exec("git", args, { cwd })).stdout.trim();
}

async function fixture(run) {
  const cwd = await mkdtemp(join(tmpdir(), "architecture-upstream-"));
  try {
    await git(cwd, "init", "-b", "main");
    await git(cwd, "config", "user.name", "Architecture Test");
    await git(cwd, "config", "user.email", "architecture@example.invalid");
    await git(cwd, "config", "commit.gpgsign", "false");
    await git(cwd, "config", "core.filemode", "true");
    await git(cwd, "config", "core.autocrlf", "false");
    const commit = async () => {
      await git(cwd, "add", ".");
      await git(cwd, "-c", "core.hooksPath=", "commit", "--allow-empty", "-m", "fixture");
      return git(cwd, "rev-parse", "HEAD");
    };
    const previousHead = await commit();
    await mkdir(join(cwd, "packages/legacy"), { recursive: true });
    await writeFile(join(cwd, file), original);
    const upstream = await commit();
    const acceptedUpstreamCommits = [
      { commit: upstream, previousHead, reason: "fixture admission" },
    ];
    const collect = (base = previousHead) =>
      addedFilesFromGit(cwd, { base, acceptedUpstreamCommits });
    await run({ cwd, previousHead, upstream, commit, collect, acceptedUpstreamCommits });
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

test("Upstream inventory can be accepted as it is, and local new additions are still managed.", async () => {
  await fixture(async ({ cwd, collect }) => {
    await writeFile(join(cwd, "packages/legacy/local.ts"), original);
    assert.deepEqual(await collect(), ["packages/legacy/local.ts"]);
  });
});

for (const state of ["committed", "staged", "unstaged", "staged-then-restored"]) {
  test(`${state}: modified upstream files must still be registered`, async () => {
    await fixture(async ({ cwd, collect, commit }) => {
      await writeFile(join(cwd, file), "export const value = 2;\n");
      if (state === "committed") await commit();
      if (state.startsWith("staged")) await git(cwd, "add", file);
      if (state === "staged-then-restored") await writeFile(join(cwd, file), original);
      assert.deepEqual(await collect(), [file]);
    });
  });
}

test("Subsequent modifications after the first push still require module registration", async () => {
  await fixture(async ({ cwd, upstream, collect }) => {
    await writeFile(join(cwd, file), "export const value = 2;\n");
    assert.deepEqual(await collect(upstream), [file]);
  });
});

test("Merge the existing files updated by the specified upstream again. The original files will still be accepted but local modifications will be rejected.", async () => {
  await fixture(async ({ cwd, upstream, collect, commit, acceptedUpstreamCommits }) => {
    await writeFile(join(cwd, file), "export const value = 2;\n");
    const updated = await commit();
    acceptedUpstreamCommits.push({
      commit: updated,
      previousHead: upstream,
      reason: "upstream update",
    });
    assert.deepEqual(await collect(upstream), []);
    await writeFile(join(cwd, file), "export const value = 3;\n");
    assert.deepEqual(await collect(upstream), [file]);
  });
});

test("Renaming and regenerating untracked paths of the same content are not allowed.", async () => {
  await fixture(async ({ cwd, collect }) => {
    const moved = "packages/legacy/renamed.ts";
    await rename(join(cwd, file), join(cwd, moved));
    await git(cwd, "add", ".");
    assert.deepEqual(await collect(), [moved]);
    await writeFile(join(cwd, file), original);
    assert.deepEqual((await collect()).sort(), [file, moved].sort());
  });
});

test(
  "File mode changes cannot be treated as-is upstream",
  { skip: process.platform === "win32" },
  async () => {
    await fixture(async ({ cwd, collect }) => {
      await chmod(join(cwd, file), 0o755);
      assert.deepEqual(await collect(), [file]);
    });
  },
);

test("Submission acceptance files that are not merged or do not exist are not allowed", async () => {
  await fixture(async ({ cwd, previousHead, upstream, collect, acceptedUpstreamCommits }) => {
    await git(cwd, "checkout", "--detach", previousHead);
    await assert.rejects(collect(), /merged|ancestor/i);
    await git(cwd, "checkout", "--detach", upstream);
    acceptedUpstreamCommits[0].commit = "f".repeat(40);
    await assert.rejects(collect(), /commit/i);
  });
});

test("The current uncommitted merge can be verified first, but modifications to the upstream files still cannot be accepted.", async () => {
  await fixture(async ({ cwd, previousHead, upstream, collect }) => {
    await git(cwd, "checkout", "--detach", previousHead);
    await git(cwd, "merge", "--no-commit", "--no-ff", upstream);
    assert.deepEqual(await collect(), []);
    await writeFile(join(cwd, file), "export const value = 2;\n");
    assert.deepEqual(await collect(), [file]);
    await git(cwd, "restore", file);
    await git(cwd, "merge", "--abort");
    await assert.rejects(collect(), /merged|ancestor/i);
  });
});

test("Access is not exempt from the structural rules of managed modules", async () => {
  await fixture(async ({ cwd, collect }) => {
    await writeFile(
      join(cwd, "architecture-policy.yaml"),
      `version: 1
modules:
  - id: legacy
    roots: [packages/legacy]
    managed: true
    requires: []
global:
  maxFileLines: 1
`,
    );
    const result = await checkArchitecture({ cwd, addedFiles: await collect() });
    assert.ok(result.newViolations.some((item) => item.rule === "max-file-lines"));
    assert.ok(result.newViolations.some((item) => item.rule === "missing-module-artifact"));
  });
});

test("Policy only accepts full fixed SHA and non-null reason", async () => {
  await fixture(async ({ cwd, acceptedUpstreamCommits }) => {
    for (const patch of [{ commit: "main" }, { previousHead: "HEAD" }, { reason: " " }]) {
      await writeFile(
        join(cwd, "architecture-policy.yaml"),
        JSON.stringify({
          version: 1,
          modules: [],
          global: { acceptedUpstreamCommits: [{ ...acceptedUpstreamCommits[0], ...patch }] },
        }),
      );
      await assert.rejects(loadPolicy(cwd), /acceptedUpstreamCommits/);
    }
  });
});
