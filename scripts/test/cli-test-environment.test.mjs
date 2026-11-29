import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("CUA producer checkout participates in the CLI test cache key and is passed in by Turbo", async () => {
  const config = JSON.parse(
    await readFile(new URL("../../apps/pixcode-cli/turbo.json", import.meta.url), "utf8"),
  );
  assert.ok(config.tasks.test.env.includes("PIXCODE_CUA_REPO"));
  assert.ok(config.tasks.test.env.includes("VITEST_MAX_WORKERS"));
});

test("CLI full test first prepares model mapping across workspaces to build products", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("../../apps/pixcode-cli/package.json", import.meta.url), "utf8"),
  );
  assert.equal(
    manifest.scripts.pretest,
    "pnpm --dir ../.. --filter @pixcode/model-option-map build",
  );
});
