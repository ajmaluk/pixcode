import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import test from "node:test";

const exec = promisify(execFile);
const entry = fileURLToPath(new URL("../run-affected-engineering-tests.mjs", import.meta.url));
const zero = "0".repeat(40);
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "affected-official-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  // The outer hook's SHA and Git local env are not fixtures and must be isolated with a copy of the environment.
  const env = { ...process.env };
  for (const key of Object.keys(env))
    if (
      key.startsWith("GIT_") ||
      key.startsWith("PIXCODE_PRE_PUSH_") ||
      key === "PIXCODE_AFFECTED_TEST_BASE"
    )
      delete env[key];
  await symlink(
    resolve("node_modules"),
    join(root, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );
  const write = (path, content) => writeFile(join(root, path), content);
  const git = async (...args) =>
    (
      await exec(
        "git",
        [
          "-c",
          "user.name=Test",
          "-c",
          "user.email=test@example.invalid",
          "-c",
          "commit.gpgsign=false",
          ...args,
        ],
        { cwd: root, env },
      )
    ).stdout.trim();
  await write(".gitignore", "node_modules\nselected\n");
  await write("package.json", '{"type":"module"}');
  await write(
    "vitest.config.mjs",
    'export default {test:{name:"engineering",include:["*.test.mjs"],maxWorkers:1,setupFiles:["./vitest.setup.ts"],forceRerunTriggers:["**/package.json/**","**/{vitest,vite}.config.*/**","**/{vitest,vite}.config.*","**/vitest.setup.ts"]}}',
  );
  await write("vitest.setup.ts", "// shared setup\n");
  await write("source.mjs", "export const value = 1;");
  await write(
    "a.test.mjs",
    'import {test,expect} from "vitest"; import {value} from "./source.mjs"; import {writeFile} from "node:fs/promises"; test("selected",async()=>{expect(value).toBe(2);await writeFile(new URL("./selected",import.meta.url),"yes")});',
  );
  await write("other.test.mjs", 'throw new Error("UNSELECTED_TEST_EXECUTED");');
  await git("init", "-b", "main");
  await git("add", ".");
  await git("commit", "-m", "base");
  const base = await git("rev-parse", "HEAD");
  const invoke = async (args = [], overrides = {}, script = entry) => {
    try {
      return {
        code: 0,
        ...(await exec(process.execPath, [script, ...args], {
          cwd: root,
          env: { ...env, ...overrides },
          maxBuffer: 2_000_000,
        })),
      };
    } catch (error) {
      return { code: error.code, stdout: error.stdout, stderr: error.stderr };
    }
  };
  const hook = (remote = base, local = "HEAD") =>
    git("rev-parse", local).then((sha) => ({
      PIXCODE_PRE_PUSH_STDIN: `refs/heads/main ${sha} refs/heads/main ${remote}`,
    }));
  return { root, write, git, base, invoke, hook, env };
}
const paths = (result) => JSON.parse(result.stdout).map((spec) => spec.path);

test("The official preview is consistent with the execution, no irrelevant files are loaded, and the source code or index is not rewritten.", async (t) => {
  const { root, write, git, invoke } = await fixture(t);
  await write("source.mjs", "export const value = 2;");
  const index = await git("ls-files", "--stage");
  const preview = await invoke(["--dry-run", "--json"]);
  assert.equal(preview.code, 0, preview.stderr);
  assert.deepEqual(paths(preview), ["a.test.mjs"]);
  await assert.rejects(readFile(join(root, "selected")), { code: "ENOENT" });
  const run = await invoke();
  assert.equal(run.code, 0, run.stderr + run.stdout);
  assert.equal(await readFile(join(root, "selected"), "utf8"), "yes");
  assert.equal(await git("ls-files", "--stage"), index);
  assert.equal(await readFile(join(root, "source.mjs"), "utf8"), "export const value = 2;");
});

for (const file of ["vitest.config.mjs", "package.json", "vitest.setup.ts"]) {
  test(`${file} triggers full suite upstream; preview and execution skip cleanly without loading tests`, async (t) => {
    const { root, write, invoke } = await fixture(t);
    await write(file, (await readFile(join(root, file), "utf8")) + "\n");
    for (const args of [[], ["--dry-run"], ["--dry-run", "--json"]]) {
      const result = await invoke(args);
      assert.equal(result.code, 0, result.stdout + result.stderr);
      assert.match(result.stderr, /skipped engineering tests/i);
      assert.ok(!result.stdout.includes("UNSELECTED_TEST_EXECUTED"));
    }
    await assert.rejects(readFile(join(root, "selected")), { code: "ENOENT" });
  });
}

test("Common source code dependencies are successfully skipped when all tests are selected, not only the configuration file is checked", async (t) => {
  const { root, write, git, invoke } = await fixture(t);
  await write(
    "other.test.mjs",
    'import "./source.mjs"; throw new Error("UNSELECTED_TEST_EXECUTED");',
  );
  await git("add", ".");
  await git("commit", "-m", "shared dependency");
  await write("source.mjs", "export const value = 2;");
  const result = await invoke();
  assert.equal(result.code, 0, result.stdout + result.stderr);
  assert.match(result.stderr, /skipped engineering tests/i);
  await assert.rejects(readFile(join(root, "selected")), { code: "ENOENT" });
});

test("The starting point of the task covers the submitted changes, and the old WIP, staged and new tests are included normally", async (t) => {
  const { write, git, base, invoke } = await fixture(t);
  await write("source.mjs", "export const value = 2;");
  await git("add", "source.mjs");
  await git("commit", "-m", "task change");
  assert.deepEqual(paths(await invoke(["--base", base, "--dry-run", "--json"])), ["a.test.mjs"]);
  assert.deepEqual(paths(await invoke(["--dry-run", "--json"])), []);
  await write("new.test.mjs", 'import {test} from "vitest";test("new",()=>{});');
  assert.deepEqual(paths(await invoke(["--dry-run", "--json"])), ["new.test.mjs"]);
  await git("add", "new.test.mjs");
  assert.deepEqual(paths(await invoke(["--base", base, "--dry-run", "--json"])), [
    "a.test.mjs",
    "new.test.mjs",
  ]);
});

test("No changes, no correlation, Node tests are not executed, explanation and successful exit", async (t) => {
  const { root, write, invoke } = await fixture(t);
  assert.match((await invoke()).stdout, /no tests selected/i);
  await write("resource.txt", "unrelated");
  await write(
    "tool.test.mjs",
    'import test from "node:test";test("node",()=>{throw new Error("NODE_EXECUTED")});',
  );
  // The fixture root include will include this file and put it in scripts/ to comply with the root Node test boundary.
  const { mkdir, rename } = await import("node:fs/promises");
  await mkdir(join(root, "scripts"));
  await rename(join(root, "tool.test.mjs"), join(root, "scripts/tool.test.mjs"));
  const result = await invoke();
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /no tests selected/i);
});

for (const kind of ["unstaged", "staged", "untracked"]) {
  test(`Push blocks ${kind} changes and ignores git-ignored files`, async (t) => {
    const { root, write, git, invoke, hook } = await fixture(t);
    await write("selected", "ignored");
    const clean = await invoke(["--scope", "push", "--dry-run"], await hook());
    assert.equal(clean.code, 0, clean.stderr);
    await write(kind === "untracked" ? "untracked.txt" : "source.mjs", "export const value = 2;");
    if (kind === "staged") await git("add", "source.mjs");
    const result = await invoke(["--scope", "push"], await hook());
    assert.equal(result.code, 2, result.stderr);
    assert.match(result.stderr, /not clean/i);
    assert.equal(await readFile(join(root, "selected"), "utf8"), "ignored");
  });
}

test("Push uses remote SHA; new branches use staging common ancestor; manual mode uses upstream", async (t) => {
  const { write, git, base, invoke, hook } = await fixture(t);
  await git("update-ref", "refs/remotes/origin/staging", base);
  await git("update-ref", "refs/remotes/origin/main", base);
  await git("config", "branch.main.remote", "origin");
  await git("config", "branch.main.merge", "refs/heads/main");
  await git("config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");
  await write("source.mjs", "export const value = 2;");
  await git("add", ".");
  await git("commit", "-m", "task");
  for (const overrides of [await hook(), await hook(zero), {}]) {
    const result = await invoke(["--scope", "push", "--dry-run", "--json"], overrides);
    assert.equal(result.code, 0, result.stderr);
    assert.deepEqual(paths(result), ["a.test.mjs"]);
  }
});

test("No baseline, invalid baseline, and non-HEAD push will all report errors; delete ref and do not test", async (t) => {
  const { invoke, hook, base } = await fixture(t);
  for (const [args, env] of [
    [["--scope", "push"], {}],
    [["--base", "missing"], {}],
    [["--scope", "push"], await hook("1".repeat(40))],
    [
      ["--scope", "push"],
      { PIXCODE_PRE_PUSH_STDIN: `refs/heads/x ${"1".repeat(40)} refs/heads/x ${base}` },
    ],
    [["--scope", "invalid"], {}],
  ])
    assert.equal((await invoke(args, env)).code, 2);
  const deleted = await invoke(["--scope", "push"], {
    PIXCODE_PRE_PUSH_STDIN: `(delete) ${zero} refs/heads/x ${base}`,
  });
  assert.equal(deleted.code, 0, deleted.stderr);
  assert.match(deleted.stdout, /no tests selected/i);
});

test("Changes brought in by the merge integration will participate in the official selection normally.", async (t) => {
  const { write, git, base, invoke } = await fixture(t);
  await git("checkout", "-b", "integration");
  await write("source.mjs", "export const value = 2;");
  await git("add", ".");
  await git("commit", "-m", "integration change");
  await git("update-ref", "refs/remotes/origin/staging", "HEAD");
  await git("checkout", "main");
  await write("feature.txt", "feature");
  await git("add", ".");
  await git("commit", "-m", "feature");
  await git("merge", "--no-ff", "integration", "-m", "merge integration");
  const result = await invoke(["--base", base, "--dry-run", "--json"]);
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(paths(result), ["a.test.mjs"]);
});

test("If the actual selected test fails, 1 will be returned, and irrelevant tests will not be executed.", async (t) => {
  const { write, invoke } = await fixture(t);
  await write("source.mjs", "export const value = 3;");
  const result = await invoke();
  assert.equal(result.code, 1, result.stdout + result.stderr);
  assert.ok(!result.stdout.includes("UNSELECTED_TEST_EXECUTED"));
});

test("pre-push retains the engineering runner and the E2E provider seed regression", async () => {
  const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
  const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  assert.match(pkg.scripts["verify:pre-push"], /test:engineering:affected --scope push/);
  const files = JSON.parse(
    await readFile(join(root, "scripts/engineering-test-files.json"), "utf8"),
  );
  const seed = "packages/desktop/test/modelProviderRestartConfig.test.ts";
  assert.ok(files.includes(seed));
  await readFile(join(root, seed));
});

test("official selection never loads a CUA project sharing the same source", async (t) => {
  const { write, git, invoke } = await fixture(t);
  await write(
    "vitest.config.mjs",
    `export default {test:{projects:[
    {test:{name:"engineering",include:["a.test.mjs","other.test.mjs"],maxWorkers:1}},
    {test:{name:"cua",include:["cua.test.mjs"]}}
  ]}}`,
  );
  await write("cua.test.mjs", 'import "./source.mjs"; throw new Error("CUA_EXECUTED");');
  await git("add", ".");
  await git("commit", "-m", "projects");
  await write("source.mjs", "export const value = 2;");
  const preview = await invoke(["--dry-run", "--json"]);
  assert.equal(preview.code, 0, preview.stderr);
  assert.deepEqual(paths(preview), ["a.test.mjs"]);
  const run = await invoke();
  assert.equal(run.code, 0, run.stdout + run.stderr);
  assert.ok(!run.stdout.includes("CUA_EXECUTED"));
});

test("The public setup of the root configuration selects the entire suite through the official trigger and successfully skips it", async () => {
  const result = await exec(process.execPath, [entry, "--files", "vitest.setup.ts", "--dry-run"], {
    cwd: resolve("."),
    maxBuffer: 2_000_000,
  });
  assert.match(result.stderr, /skipped engineering tests/i);
  assert.ok(!result.stdout.includes("RUN  v"));
});

test("The official selection of multiple Push refs is merged and deduplicated, and the complete merge is successfully skipped.", async (t) => {
  const { write, git, base, invoke, hook } = await fixture(t);
  await write("source.mjs", "export const value = 2;");
  await git("add", ".");
  await git("commit", "-m", "first");
  const middle = await git("rev-parse", "HEAD");
  await write("other.test.mjs", 'import {test} from "vitest";test("other",()=>{});');
  await git("add", ".");
  await git("commit", "-m", "second");
  const first = await hook(base);
  const second = await hook(middle);
  const result = await invoke(["--scope", "push", "--dry-run", "--json"], {
    PIXCODE_PRE_PUSH_STDIN: `${first.PIXCODE_PRE_PUSH_STDIN}\n${second.PIXCODE_PRE_PUSH_STDIN}`,
  });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stderr, /skipped engineering tests/i);
  assert.deepEqual(paths(result), ["a.test.mjs", "other.test.mjs"]);
  const notHead = await invoke(["--scope", "push"], await hook(base, middle));
  assert.equal(notHead.code, 2, notHead.stderr);
  assert.match(notHead.stderr, /not the current HEAD/i);
});

test("Explicit files follow the official module relationship and no longer analyze readFile literals or automatically select Node tests.", async (t) => {
  const { write, git, invoke } = await fixture(t);
  await write("resource.txt", "before");
  await write(
    "a.test.mjs",
    'import {test} from "vitest";import {readFile} from "node:fs/promises";test("resource",()=>readFile(new URL("./resource.txt",import.meta.url)));',
  );
  await git("add", ".");
  await git("commit", "-m", "resource test");
  await write("resource.txt", "after");
  const result = await invoke(["--files", "resource.txt", "--dry-run", "--json"]);
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(paths(result), []);
});

test("hook Git local env does not pollute the real index, choose to still use the actual workspace", async (t) => {
  const { root, write, git, invoke } = await fixture(t);
  await write("source.mjs", "export const value = 2;");
  const index = await git("ls-files", "--stage");
  const result = await invoke(["--dry-run", "--json"], {
    GIT_INDEX_FILE: join(root, "missing-index"),
  });
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(paths(result), ["a.test.mjs"]);
  assert.equal(await git("ls-files", "--stage"), index);
});

test("Real git push continues to push when the configuration triggers full volume, and does not perform engineering tests", async (t) => {
  const { root, write, git } = await fixture(t);
  const remote = await mkdtemp(join(tmpdir(), "affected-push-"));
  t.after(() => rm(remote, { recursive: true, force: true }));
  await git("init", "--bare", remote);
  await git("remote", "add", "origin", remote);
  await git("push", "-u", "origin", "main");
  const quote = (value) => `'${value.replaceAll("\\", "/").replaceAll("'", "'\\''")}'`;
  await writeFile(
    join(root, ".git/hooks/pre-push"),
    `#!/bin/sh\npre_push_stdin=$(cat)\nPIXCODE_PRE_PUSH_STDIN="$pre_push_stdin" ${quote(process.execPath)} ${quote(entry)} --scope push\n`,
    { mode: 0o755 },
  );
  await write("vitest.setup.ts", "// changed shared setup\n");
  await git("add", ".");
  await git("commit", "-m", "setup change");
  const output = await git("push", "origin", "main");
  assert.match(output, /selected 2\/2/i);
  assert.equal(await git("rev-parse", "origin/main"), await git("rev-parse", "HEAD"));
  await assert.rejects(readFile(join(root, "selected")), { code: "ENOENT" });
});

test("Push explicit ref takes precedence over hook baseline, and the first push does not rely on staging.", async (t) => {
  const { write, git, base, invoke, hook } = await fixture(t);
  await git("branch", "comparison-ref", base);
  await write("source.mjs", "export const value = 2;");
  await git("add", ".");
  await git("commit", "-m", "source change");
  const head = await git("rev-parse", "HEAD");
  for (const remote of [head, zero]) {
    const input = await hook(remote);
    for (const [args, override] of [
      [[], { PIXCODE_AFFECTED_TEST_BASE: "comparison-ref" }],
      [[], { PIXCODE_PRE_PUSH_BASE: base }],
      [["--base", base], { PIXCODE_AFFECTED_TEST_BASE: "missing" }],
      [[], { PIXCODE_AFFECTED_TEST_BASE: base, PIXCODE_PRE_PUSH_BASE: "missing" }],
    ]) {
      const result = await invoke(["--scope", "push", "--dry-run", "--json", ...args], {
        ...input,
        ...override,
      });
      assert.equal(result.code, 0, result.stderr);
      assert.deepEqual(paths(result), ["a.test.mjs"]);
    }
  }
  const invalid = await invoke(["--scope", "push"], {
    ...(await hook(head)),
    PIXCODE_AFFECTED_TEST_BASE: "missing",
  });
  assert.equal(invalid.code, 2);
  assert.match(invalid.stderr, /missing/u);
  const notHead = await invoke(["--scope", "push"], {
    ...(await hook(head, base)),
    PIXCODE_AFFECTED_TEST_BASE: base,
  });
  assert.equal(notHead.code, 2);
  assert.match(notHead.stderr, /not the current HEAD/i);
  await write("source.mjs", "export const value = 3;");
  const dirty = await invoke(["--scope", "push"], {
    ...(await hook(head)),
    PIXCODE_AFFECTED_TEST_BASE: base,
  });
  assert.equal(dirty.code, 2);
  assert.match(dirty.stderr, /not clean/i);
});

test("Real git push consumes arbitrary explicit baselines, not remote SHA", async (t) => {
  const { root, write, git, env } = await fixture(t);
  const remote = await mkdtemp(join(tmpdir(), "affected-push-base-"));
  t.after(() => rm(remote, { recursive: true, force: true }));
  await git("init", "--bare", remote);
  await git("remote", "add", "origin", remote);
  await write("source.mjs", "export const value = 2;");
  await git("add", ".");
  await git("commit", "-m", "source change");
  await git("branch", "comparison-ref", "HEAD");
  await git("push", "-u", "origin", "main");
  const quote = (value) => `'${value.replaceAll("\\", "/").replaceAll("'", "'\\''")}'`;
  await writeFile(
    join(root, ".git/hooks/pre-push"),
    `#!/bin/sh\npre_push_stdin=$(cat)\nPIXCODE_PRE_PUSH_STDIN="$pre_push_stdin" ${quote(process.execPath)} ${quote(entry)} --scope push\n`,
    { mode: 0o755 },
  );
  await write("vitest.setup.ts", "// setup changed on remote\n");
  await git("add", ".");
  await git("commit", "-m", "setup change");
  await git("push", "origin", "main");
  await write("feature.txt", "feature");
  await git("add", ".");
  await git("commit", "-m", "unrelated feature");
  // The remote SHA is scoped with only unassociated text; the explicit comparison-ref is scoped with the public setup and the entire suite should be selected and skipped.
  const result = await exec("git", ["push", "origin", "main"], {
    cwd: root,
    env: { ...env, PIXCODE_AFFECTED_TEST_BASE: "comparison-ref" },
  });
  assert.match(result.stdout, /selected 2\/2/i);
  assert.match(result.stderr, /skipped engineering tests/i);
  assert.equal(await git("rev-parse", "origin/main"), await git("rev-parse", "HEAD"));
  await assert.rejects(readFile(join(root, "selected")), { code: "ENOENT" });
});

for (const file of ["vitest.config.ts", "scripts/engineering-test-files.json"]) {
  test(`real worktree trigger selects all engineering tests for ${file}`, async () => {
    const result = await exec(process.execPath, [entry, "--files", file, "--dry-run"], {
      cwd: resolve("."),
      maxBuffer: 2_000_000,
    });
    assert.match(result.stderr, /skipped engineering tests/i);
  });
}
