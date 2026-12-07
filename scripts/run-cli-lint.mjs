#!/usr/bin/env node
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { loadPolicy } from "./architecture/policy.mjs";
import { pristineUpstreamFiles } from "./architecture/upstream-admission.mjs";
import {
  classifyLintDiagnostics,
  parseLintCommand,
  stripOxlintConfigArgs,
  stripOxlintIgnorePattern,
} from "./cli-lint-admission.mjs";

const exec = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cli = resolve(root, "apps/pixcode-cli");

async function main() {
  const policy = await loadPolicy(root);
  const pristine = await pristineUpstreamFiles(
    root,
    policy.global.acceptedUpstreamCommits,
    policy.global.acceptedUpstreamSnapshot,
  );
  let errors = 0,
    warnings = 0,
    accepted = 0;
  // Isolate CLI lint from the root .oxlintrc.json ignorePatterns ("apps/pixcode-cli") without adding a nested .oxlintrc.json that root oxlint would traverse into.
  const configDir = await mkdtemp(join(tmpdir(), "pixcode-cli-lint-"));
  const configPath = join(configDir, "oxlint.json");
  // Oxlint now accepts only one --config. Root config ignores apps/pixcode-cli for the main
  // workspace; remove that one entry instead of passing a second config next to package args.
  await writeFile(
    configPath,
    stripOxlintIgnorePattern(
      await readFile(resolve(root, ".oxlintrc.json"), "utf8"),
      "apps/pixcode-cli",
    ),
  );
  try {
    for (const parent of ["packages", "tools"]) {
      const entries = await readdir(resolve(cli, parent), { withFileTypes: true });
      for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        if (!entry.isDirectory()) continue;
        const cwd = resolve(cli, parent, entry.name);
        let manifest;
        try {
          manifest = JSON.parse(await readFile(resolve(cwd, "package.json"), "utf8"));
        } catch (error) {
          if (error.code === "ENOENT") continue;
          throw error;
        }
        if (!manifest.scripts?.lint) continue;
        const args = [
          ...stripOxlintConfigArgs(parseLintCommand(manifest.scripts.lint)),
          "--config",
          configPath,
          "--ignore-pattern",
          "tests/graphs/**",
          "--format",
          "json",
        ];
        // Reuse each package's resolved oxlint version, cwd, and original args; package-level config is still read by oxlint itself.
        const pnpm = process.env.npm_execpath;
        if (!pnpm) throw new Error("Please run CLI lint via pnpm lint");
        let result;
        try {
          result = await exec(process.execPath, [pnpm, "exec", "oxlint", ...args], {
            cwd,
            maxBuffer: 16 * 1024 * 1024,
          });
        } catch (error) {
          if (error.code !== 1 || !error.stdout) throw error;
          result = error;
        }
        const report = JSON.parse(result.stdout);
        if (!Array.isArray(report.diagnostics))
          throw new Error(`${manifest.name}: failed to parse oxlint output`);
        const groups = classifyLintDiagnostics(report.diagnostics, {
          pristine,
          relativeDirectory: relative(root, cwd).replaceAll("\\", "/"),
        });
        // Non-diagnostic failures must not be mistaken for success due to "zero errors".
        if (result.code === 1 && !report.diagnostics.some((item) => item.severity === "error"))
          throw new Error(`${manifest.name}: oxlint exited abnormally: ${result.stderr}`);
        for (const item of [...groups.errors, ...groups.warnings])
          console.log(
            `${manifest.name}: ${item.severity} ${item.filename} ${item.code}: ${item.message}`,
          );
        if (groups.accepted.length)
          console.log(
            `${manifest.name}: accepted ${groups.accepted.length} pristine upstream max-lines diagnostics`,
          );
        errors += groups.errors.length;
        warnings += groups.warnings.length;
        accepted += groups.accepted.length;
      }
    }
  } finally {
    await rm(configDir, { recursive: true, force: true });
  }
  console.log(
    `CLI lint: ${errors} errors, ${warnings} warnings, ${accepted} pristine upstream line-count diagnostics`,
  );
  return errors ? 1 : 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
