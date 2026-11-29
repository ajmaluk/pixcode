#!/usr/bin/env node
import { relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createVitest } from "vitest/node";
import { git, cleanGitEnv } from "./engineering-tests/process.mjs";
import { resolveScope } from "./engineering-tests/scope.mjs";

export async function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--") continue;
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--scope" || arg === "--base") {
      const value = argv[++i];
      if (!value || value.startsWith("--")) throw new Error(`${arg} requires an argument`);
      options[arg.slice(2)] = value;
    } else if (arg === "--files") {
      options.files ??= [];
      while (argv[i + 1] && !argv[i + 1].startsWith("--")) options.files.push(argv[++i]);
      if (!options.files.length) throw new Error("--files requires a file list");
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

const specKey = (spec) => JSON.stringify([spec.project.name, spec.pool, spec.moduleId]);

export async function main(argv = process.argv.slice(2)) {
  let vitest;
  const restored = {};
  try {
    const options = await parseArgs(argv);
    if (options.help) {
      console.log(
        "Usage: pnpm test:engineering:affected [--scope worktree|push] [--base <commit>] [--files <files...>] [--dry-run] [--json]\nUses Vitest's native selection; full-suite selection skips engineering tests and exits 0, while dirty-worktree push and errors exit non-zero. 0=passed/no tests selected/full suite skipped, 1=test failed, 2=blocked/script error.",
      );
      return 0;
    }
    const root = (await git(process.cwd(), ["rev-parse", "--show-toplevel"])).toString().trim();
    const env = await cleanGitEnv(root);
    // The hook's temporary index must not pollute official Git selection or temporary repos inside tests.
    for (const key of Object.keys(process.env)) {
      if (!(key in env)) {
        restored[key] = process.env[key];
        delete process.env[key];
      }
    }
    const scope = await resolveScope(root, options, env);
    const selected = new Map();
    const related = new Set();
    let all = [];
    if (!scope.deletedOnly) {
      vitest = await createVitest(
        "test",
        {
          root,
          project: ["engineering"],
          watch: false,
          run: true,
          reporters: ["default"],
          silent: "passed-only",
        },
        { server: { watch: null } },
      );
      all = await vitest.globTestSpecifications();
      for (const base of scope.bases) {
        vitest.config.changed = scope.files ? false : base;
        vitest.config.related = scope.files;
        for (const spec of await vitest.getRelevantTestSpecifications())
          selected.set(specKey(spec), spec);
        for (const file of vitest.config.related ?? []) related.add(file);
      }
    }
    const specs = [...selected.values()].sort((a, b) => specKey(a).localeCompare(specKey(b)));
    const tests = specs.map((spec) => ({
      runner: "vitest",
      project: spec.project.name,
      pool: spec.pool,
      path: relative(root, spec.moduleId).replaceAll("\\", "/"),
    }));
    if (options.json) console.log(JSON.stringify(tests, null, 2));
    else {
      console.log(
        `[engineering:affected] base=${scope.files ? "related" : scope.bases.map((base) => (base === true ? "HEAD (uncommitted)" : base)).join(",")} selected ${specs.length}/${all.length}${specs.length ? "" : ": no tests selected"}`,
      );
      if (options.dryRun)
        for (const test of tests) console.log(`  ${test.project}/${test.pool}: ${test.path}`);
    }
    // Full-suite selection is not a test failure; skip before loading tests and exit 0 to avoid blocking push just to avoid running the full suite.
    if (all.length && all.every((spec) => selected.has(specKey(spec)))) {
      console.warn(
        `[engineering:affected] Vitest selected the entire engineering suite (${all.length} specs); skipped engineering tests (not executed) so push is not blocked. Changed files: ${[...related].map((file) => relative(root, file)).join(", ")}`,
      );
      return 0;
    }
    if (!specs.length || options.dryRun) return 0;
    await vitest.standalone();
    const result = await vitest.runTestSpecifications(specs, false);
    return result.unhandledErrors.length ||
      result.testModules.some((module) => module.state() === "failed")
      ? 1
      : 0;
  } catch (error) {
    console.error(
      `[engineering:affected] ${error instanceof Error ? error.message : String(error)}`,
    );
    return 2;
  } finally {
    try {
      await vitest?.close();
    } finally {
      Object.assign(process.env, restored);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  process.exitCode = await main();
