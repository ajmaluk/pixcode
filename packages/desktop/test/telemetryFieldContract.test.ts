import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { devNull, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, test } from "vitest";
import { auditTelemetryFields } from "../scripts/lib/telemetry-field-contract.mjs";

const exec = promisify(execFile);
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "telemetry-fields-"));
  roots.push(root);
  const git = (...args: string[]) =>
    exec("git", args, {
      cwd: root,
      env: {
        ...process.env,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: devNull,
        GIT_AUTHOR_NAME: "Test",
        GIT_AUTHOR_EMAIL: "test@example.com",
        GIT_COMMITTER_NAME: "Test",
        GIT_COMMITTER_EMAIL: "test@example.com",
      },
    });
  const save = async (path: string, content: string) => {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  };
  await git("init", "-b", "test");
  const contractPath = join(root, "fields.json");
  await save(
    "fields.json",
    JSON.stringify({
      version: 1,
      events: { agent_step: { required: ["status"], optional: ["provider_name"], additions: {} } },
    }),
  );
  await git("add", ".");
  await git("commit", "-m", "test: baseline");
  const records = [
    { element_name: "agent_step", event_extra_detail: { status: "success", ui_mode: "code" } },
    { element_name: "agent_step", event_extra_detail: { status: "success", ui_mode: "work" } },
  ];
  const run = (options = {}) =>
    auditTelemetryFields({
      repoRoot: root,
      contractPath,
      artifactDir: join(root, "artifacts"),
      records,
      ...options,
    });
  const introduce = async (
    document = "`agent_step` adds `ui_mode`, indicating the mode at send time.",
  ) => {
    await save("packages/ui/src/telemetry.ts", 'export const detail = { ui_mode: "code" };\n');
    await save("docs/monitoring/events.md", document + "\n");
    await git("add", "packages", "docs");
    await git("commit", "-m", "feat: record interface mode");
    return (await git("rev-parse", "HEAD")).stdout.trim();
  };
  return { root, git, save, run, introduce, contractPath, records };
}

test("Newly added fields will be notified after passing and deduplication; no updates will be made if there is no basis, and the report will not contain field values.", async () => {
  const f = await fixture();
  const before = await readFile(f.contractPath, "utf8");
  const result = await f.run();
  assert.deepEqual(result.errors, []);
  assert.equal(result.additions.length, 1);
  assert.equal(result.additions[0].status, "unverified");
  assert.equal(await readFile(f.contractPath, "utf8"), before);
  const report = await readFile(join(f.root, "artifacts/telemetry-field-audit.json"), "utf8");
  assert.ok(report.includes("ui_mode"));
  assert.ok(!report.includes('"success"'));
});

test("The same submission implementation and corresponding event spec are automatically merged, and the required list and basis are retained and will not be notified again next time", async () => {
  const f = await fixture();
  const commit = await f.introduce();
  const result = await f.run();
  assert.equal(result.additions[0].status, "merged");
  const saved = JSON.parse(await readFile(f.contractPath, "utf8"));
  assert.deepEqual(saved.events.agent_step.required, ["status"]);
  assert.equal(saved.events.agent_step.additions.ui_mode.commit, commit);
  assert.equal(saved.events.agent_step.additions.ui_mode.document, "docs/monitoring/events.md");
  assert.deepEqual((await f.run()).additions, []);
  // Automatic merging is a recognition extension and does not promote an observation to be required every time.
  assert.deepEqual(
    (
      await f.run({
        records: [{ element_name: "agent_step", event_extra_detail: { status: "success" } }],
      })
    ).errors,
    [],
  );
});

test("It still fails if the required fields are missing, renamed, or any field type is wrong, and will not be merged when it fails.", async () => {
  const f = await fixture();
  await f.introduce();
  for (const detail of [
    { state: "success", ui_mode: "code" },
    { status: null, ui_mode: "code" },
    { status: "success", ui_mode: 1 },
    { status: "success", provider_name: false, ui_mode: "code" },
  ]) {
    const result = await f.run({
      records: [{ element_name: "agent_step", event_extra_detail: detail }],
    });
    assert.ok(result.errors.length > 0);
    assert.ok(!result.additions.some((item) => item.status === "merged"));
  }
  assert.deepEqual(
    JSON.parse(await readFile(f.contractPath, "utf8")).events.agent_step.additions,
    {},
  );
});

test("Irrelevant events spec does not constitute a basis", async () => {
  const f = await fixture();
  await f.introduce("`app_launch` adds `ui_mode`.");
  assert.equal((await f.run()).additions[0].status, "unverified");
});

test("Only fields appearing in tests cannot prove production implementation", async () => {
  const f = await fixture();
  await f.save("packages/ui/test/telemetry.test.ts", 'const detail = { ui_mode: "code" };');
  await f.save("docs/monitoring/events.md", "`agent_step` adds `ui_mode`.");
  await f.git("add", ".");
  await f.git("commit", "-m", "test: fixture only");
  assert.equal((await f.run()).additions[0].status, "unverified");
});

test("Comments or plain strings in production files do not constitute evidence of field assignments.", async () => {
  const f = await fixture();
  await f.save(
    "packages/ui/src/telemetry.ts",
    '// ui_mode: "code"\nexport const note = "ui_mode: code";',
  );
  await f.save("docs/monitoring/events.md", "`agent_step` adds `ui_mode`.");
  await f.git("add", ".");
  await f.git("commit", "-m", "docs: describe a future field");
  assert.equal((await f.run()).additions[0].status, "unverified");
});

test("Other branches and withdrawn sources may not be merged", async () => {
  const f = await fixture();
  await f.git("switch", "-c", "other");
  const commit = await f.introduce();
  await f.git("switch", "test");
  assert.equal((await f.run()).additions[0].status, "unverified");
  await f.git("cherry-pick", commit);
  await f.git("revert", "--no-edit", "HEAD");
  assert.equal((await f.run()).additions[0].status, "unverified");
});

test("Read-only mode reports verified basis and does not change the contract", async () => {
  const f = await fixture();
  await f.introduce();
  assert.equal((await f.run({ sync: false })).additions[0].status, "verified");
  assert.deepEqual(
    JSON.parse(await readFile(f.contractPath, "utf8")).events.agent_step.additions,
    {},
  );
});

test("It will not be overwritten when concurrent locks are held. When Git is unavailable, new additions are still allowed and notified.", async () => {
  const f = await fixture();
  await f.introduce();
  await writeFile(f.contractPath + ".lock", "another run");
  assert.equal((await f.run()).additions[0].status, "deferred");
  await rm(join(f.root, ".git"), { recursive: true, force: true });
  assert.equal((await f.run()).additions[0].status, "unverified");
});
