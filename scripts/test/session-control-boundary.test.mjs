import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import { test } from "node:test";
import ts from "typescript";

const exec = promisify(execFile);
const root = resolve(import.meta.dirname, "../..");

async function withLintFixture(run) {
  const cwd = await mkdtemp(join(tmpdir(), "pixcode-session-control-boundary-"));
  try {
    const { config } = ts.parseConfigFileTextToJson(
      ".oxlintrc.json",
      await readFile(join(root, ".oxlintrc.json"), "utf8"),
    );
    config.ignorePatterns = [];
    await writeFile(join(cwd, ".oxlintrc.json"), JSON.stringify(config));
    await run(async (file, source) => {
      await mkdir(dirname(join(cwd, file)), { recursive: true });
      await writeFile(join(cwd, file), source);
      const result = await exec(
        process.execPath,
        [join(root, "node_modules/oxlint/bin/oxlint"), "--format", "json", file],
        { cwd },
      ).catch((error) => error);
      return JSON.parse(result.stdout).diagnostics;
    });
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

test("Session control core rejects environment IO and host implementation dependencies", async () => {
  await withLintFixture(async (lint) => {
    for (const specifier of [
      "node:fs/promises",
      "fs/promises",
      "node:child_process",
      "electron",
      "react",
      "@pixcode/services",
      "@pixcode/shared/pixcode-protocol-v4",
      "@pixcode/core",
      "../../../../services/src/node.js",
    ]) {
      const diagnostics = await lint(
        "packages/session-control/src/application/common/example.ts",
        `import { forbidden } from ${JSON.stringify(specifier)};\nexport const result = forbidden;\n`,
      );
      assert.ok(
        diagnostics.some((item) => item.code === "eslint(no-restricted-imports)"),
        `core unexpectedly allows ${specifier}`,
      );
    }
  });
});

test("The session control core accesses time and environment through injection", async () => {
  await withLintFixture(async (lint) => {
    const diagnostics = await lint(
      "packages/session-control/src/domain/example.ts",
      "export const result = [process.env, window, fetch, setTimeout, setInterval, Date.now()];\n",
    );
    assert.equal(
      diagnostics.filter((item) => item.code === "eslint(no-restricted-globals)").length,
      6,
    );
  });
});

test("CLI and App use cases cannot import each other", async () => {
  await withLintFixture(async (lint) => {
    for (const [scope, other] of [
      ["cli", "app"],
      ["app", "cli"],
    ]) {
      for (const specifier of [
        `../${other}/index.js`,
        `@pixcode/session-control/${other}`,
        `#session-control/application/${other}/index`,
      ]) {
        const diagnostics = await lint(
          `packages/session-control/src/application/${scope}/example.ts`,
          `import { forbidden } from ${JSON.stringify(specifier)};\nexport const result = forbidden;\n`,
        );
        assert.ok(
          diagnostics.some((item) => item.code === "eslint(no-restricted-imports)"),
          `${scope} unexpectedly imports ${other}: ${specifier}`,
        );
      }
    }
  });
});

test("Core isolation check rejects dynamic import and global environment bypass", async () => {
  const { checkSessionControlSource } =
    await import("../architecture/session-control-boundary.mjs");
  const file = "packages/session-control/src/application/cli/example.ts";
  for (const source of [
    'export const load = () => import("node:fs/promises");',
    'export const load = () => require("node:child_process");',
    'export const result = globalThis.fetch("https://example.com");',
    'export const result = globalThis["Date"].now();',
    "export const result = Math.random();",
    'export const result = Math["random"]();',
    "export const { random } = Math;",
    "export const result = globalThis.crypto.randomUUID();",
  ]) {
    assert.ok(
      checkSessionControlSource(file, source).length > 0,
      `unexpectedly allowed: ${source}`,
    );
  }
  for (const source of [
    'import { rule } from "#session-control/domain/rule"; export const result = rule;',
    "export const result = Math.max(1, 2);",
    "export const controller = new AbortController();",
  ]) {
    assert.deepEqual(checkSessionControlSource(file, source), []);
  }
});

test("Core isolation checks limit cross-directory and cross-use case references", async () => {
  const { checkSessionControlSource } =
    await import("../architecture/session-control-boundary.mjs");
  for (const scope of ["cli", "app"]) {
    const other = scope === "cli" ? "app" : "cli";
    const file = `packages/session-control/src/application/${scope}/example.ts`;
    for (const specifier of [
      `#session-control/application/${other}/index`,
      `../${other}/index.js`,
      `../${other}`,
      `#session-control/application/${other}`,
      "../../testing",
      "../../../../../services/src/node.js",
      "@pixcode/services",
    ]) {
      assert.ok(
        checkSessionControlSource(file, `export { value } from ${JSON.stringify(specifier)};`)
          .length > 0,
      );
    }
  }
});

test("Allow core to use contracts and pure rules without limiting external adapter IO", async () => {
  await withLintFixture(async (lint) => {
    const core = await lint(
      "packages/session-control/src/application/cli/example.ts",
      'import { schema } from "../../contract/cli.js";\nimport { rule } from "../../domain/rule.js";\nexport const result = [schema, rule];\n',
    );
    assert.equal(core.filter((item) => item.code?.startsWith("eslint(no-restricted")).length, 0);
    const adapter = await lint(
      "packages/services/src/app-control/example.ts",
      'import { readFile } from "node:fs/promises";\nexport const result = readFile;\n',
    );
    assert.equal(adapter.filter((item) => item.code?.startsWith("eslint(no-restricted")).length, 0);
  });
});
