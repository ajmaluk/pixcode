import assert from "node:assert/strict";
import { test } from "node:test";
import {
  classifyLintDiagnostics,
  parseLintCommand,
  stripOxlintConfigArgs,
  stripOxlintIgnorePattern,
} from "../cli-lint-admission.mjs";

test("Only the original upstream line number diagnosis is accepted, other errors and modified files are still blocked", () => {
  const diagnostics = [
    { filename: "src/original.ts", code: "eslint(max-lines)", severity: "error" },
    { filename: "src/edited.ts", code: "eslint(max-lines)", severity: "error" },
    { filename: "src/original.ts", code: "typescript(no-explicit-any)", severity: "error" },
    { filename: "src/original.ts", code: "eslint(no-unused-vars)", severity: "warning" },
  ];
  const result = classifyLintDiagnostics(diagnostics, {
    relativeDirectory: "apps/pixcode-cli/packages/example",
    pristine: new Set(["apps/pixcode-cli/packages/example/src/original.ts"]),
  });
  assert.deepEqual(result.accepted, [diagnostics[0]]);
  assert.deepEqual(result.errors, diagnostics.slice(1, 3));
  assert.deepEqual(result.warnings, [diagnostics[3]]);
});

test("Keep the original parameters of the package; do not silently bypass unknown or compound commands", () => {
  assert.deepEqual(parseLintCommand("oxlint src tests --no-ignore"), [
    "src",
    "tests",
    "--no-ignore",
  ]);
  for (const command of [
    "tsc --noEmit",
    "oxlint src && echo done",
    "oxlint 'src path'",
    "oxlint --format text src",
  ])
    assert.throws(() => parseLintCommand(command), /unsupported/i);
});

test("CLI lint passes exactly one merged config and drops the workspace ignore entry", () => {
  assert.deepEqual(
    stripOxlintConfigArgs(["src", "--config", "../../../../.oxlintrc.json", "tests"]),
    ["src", "tests"],
  );
  assert.deepEqual(stripOxlintConfigArgs(["src", "--config=legacy.json"]), ["src"]);
  const source = JSON.stringify({ ignorePatterns: ["site/dist", "apps/pixcode-cli"] }, null, 2);
  assert.equal(
    stripOxlintIgnorePattern(source, "apps/pixcode-cli"),
    JSON.stringify({ ignorePatterns: ["site/dist"] }, null, 2),
  );
  assert.throws(() => stripOxlintIgnorePattern(source, "missing"), /does not ignore/u);
});
