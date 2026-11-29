import ts from "typescript";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { test } from "node:test";
const exec = promisify(execFile);
const root = resolve(import.meta.dirname, "../..");

test("800 behavior is the default blocking threshold. Admitted large files only have downgraded line number diagnosis.", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "pixcode-size-policy-"));
  try {
    const { config } = ts.parseConfigFileTextToJson(
      ".oxlintrc.json",
      await readFile(join(root, ".oxlintrc.json"), "utf8"),
    );
    // Only the rules themselves are verified; the root runner excludes the CLI and is checked by the standalone CLI runner.
    config.ignorePatterns = [];
    await writeFile(join(cwd, ".oxlintrc.json"), JSON.stringify(config));
    const regular = "packages/example/src/new.ts";
    const accepted = "apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/v4-gateway.ts";
    async function lint(file, lines) {
      await mkdir(dirname(join(cwd, file)), { recursive: true });
      await writeFile(
        join(cwd, file),
        Array.from({ length: lines }, (_, i) => `export const value${i} = ${i};`).join("\n"),
      );
      const packageRoot = file.startsWith("apps/pixcode-cli/")
        ? "apps/pixcode-cli/packages/bootstrap"
        : ".";
      const target = packageRoot === "." ? file : file.slice(packageRoot.length + 1);
      const result = await exec(
        process.execPath,
        [join(root, "node_modules/oxlint/bin/oxlint"), "--format", "json", target],
        { cwd: join(cwd, packageRoot) },
      ).catch((error) => error);
      return JSON.parse(result.stdout).diagnostics;
    }
    assert.equal(
      (await lint(regular, 800)).filter((x) => x.code === "eslint(max-lines)").length,
      0,
    );
    assert.equal(
      (await lint(regular, 801)).find((x) => x.code === "eslint(max-lines)")?.severity,
      "error",
    );
    assert.equal(
      (await lint(accepted, 801)).find((x) => x.code === "eslint(max-lines)")?.severity,
      "warning",
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
