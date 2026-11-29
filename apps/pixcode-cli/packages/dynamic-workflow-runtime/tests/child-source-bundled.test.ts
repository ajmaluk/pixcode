/**
 * `renderChildEntry` still renders a runnable self-contained entry file after **esbuild packaging/minify**.
 *
 * Why is this test necessary: ​​The child process logic in the entry file is spelled out by `childMain.toString()`, and the actual release form
 * This function here is first packaged by esbuild (CLI is a single file bundle), and the desktop-agent build will also minify. once
 * childMain refers to any bindings (constants, helper functions, imports) in the module scope. After packaging, that identifier will be renamed or
 * Elsewhere, embedded text becomes an illegal reference to an undefined identifier - and is only broken in distribution products,
 * The source code runs and tests are all green. Therefore, the source code form is not tested here, but the packaging form is specifically tested, and more than `--check` syntax: true spawn once
 * Run to complete, because a bad program with legal syntax (for example, without bootstrap) can still pass the syntax check.
 *
 * esbuild is parsed from the workspace root (dependencies of `apps/pixcode-cli/package.json`, CLI
 * `scripts/build.mjs` uses the same copy).
 */

import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { build } from "esbuild";
import type { renderChildEntry as renderChildEntryType } from "../src/child-source.js";

const ENTRY = new URL("../src/child-source.ts", import.meta.url);

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { force: true, recursive: true })));
});

async function tempRoot(prefix: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), prefix));
  roots.push(root);
  return root;
}

/** Package child-source.ts and take out the renderChildEntry in the packaged product (not the one in source code form). */
async function bundledRenderChildEntry(minify: boolean): Promise<typeof renderChildEntryType> {
  const root = await tempRoot("dwf-child-bundle-");
  const outfile = join(root, "child-source.mjs");
  await build({
    bundle: true,
    entryPoints: [new URL(ENTRY).pathname],
    format: "esm",
    // Same parameters as CLI release build: desktop-agent is minify + keepNames, normal/SEA build is not compressed.
    keepNames: minify,
    minify,
    outfile,
    platform: "node",
    target: "node22",
  });
  const module = (await import(pathToFileURL(outfile).href)) as {
    renderChildEntry: typeof renderChildEntryType;
  };
  return module.renderChildEntry;
}

/** Write the entry file according to the harness default policy, run the subprocess once, and return the NDJSON line written back by it. */
async function runChild(
  render: typeof renderChildEntryType,
  payload: { lowered: string; args?: Record<string, unknown> },
): Promise<unknown[]> {
  const root = await tempRoot("dwf-child-entry-");
  const entryPath = join(root, "run.mjs");
  // The run identity is a required field of the payload (from which the sandbox constructs the frozen `run` global).
  await writeFile(
    entryPath,
    render({ ...payload, run: { id: "run" }, maxOldSpaceSizeMb: 256 }, { runId: "run" }),
    "utf8",
  );
  const result = spawnSync(process.execPath, ["--max-old-space-size=256", entryPath], {
    encoding: "utf8",
    input: "",
    timeout: 30_000,
  });
  // The child process's stderr is the only attribution material of this test - ReferenceError and the like will show up here.
  expect(result.stderr).toBe("");
  expect(result.status).toBe(0);
  return result.stdout
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as unknown);
}

describe.each([
  { label: "bundled", minify: false },
  { label: "bundled + minified", minify: true },
])("renderChildEntry ($label)", ({ minify }) => {
  it("runs the sandbox to completion", async () => {
    const render = await bundledRenderChildEntry(minify);

    const lines = await runChild(render, {
      lowered: '__host.log("from the sandbox");\nreturn { ok: 42 };',
    });

    expect(lines).toEqual([
      { kind: "event", type: "log", message: "from the sandbox" },
      { kind: "complete", ok: true, value: { ok: 42 } },
    ]);
  });

  it("lets no outer-realm function reach the script", async () => {
    // Cross-realm boundaries ("realm boundary" of tests/security.test.ts) also hold true in release mode:
    // If the null prototype sandbox or transport closure is lost during packaging/compression, the host process will be obtained here.
    const render = await bundledRenderChildEntry(minify);

    const lines = await runChild(render, {
      lowered: [
        'const foreign = (v) => (typeof v === "function" || (typeof v === "object" && v !== null)) && v.constructor !== undefined && v.constructor.constructor !== Function;',
        "const hits = [];",
        "for (const k of Object.getOwnPropertyNames(globalThis)) { let v; try { v = globalThis[k]; } catch (e) { continue; } if (foreign(v)) hits.push(k); }",
        'let viaGlobal = "blocked";',
        'try { viaGlobal = typeof globalThis.constructor.constructor("return process")(); } catch (e) {}',
        "return { hits, viaGlobal, send: typeof globalThis.__send, finish: typeof globalThis.__finish };",
      ].join("\n"),
    });

    expect(lines).toEqual([
      {
        kind: "complete",
        ok: true,
        value: { hits: [], viaGlobal: "blocked", send: "undefined", finish: "undefined" },
      },
    ]);
  });

  it("keeps the sandbox bans and the curated realm intact", async () => {
    const render = await bundledRenderChildEntry(minify);

    // If bootstrap is packaged and discarded, the script will get a bare context without bans - then this will return ok:true.
    const lines = await runChild(render, {
      lowered: [
        "let bans = [];",
        'try { Date.now(); } catch (e) { bans.push("Date.now"); }',
        'try { Math.random(); } catch (e) { bans.push("Math.random"); }',
        'return { bans, hasProcess: typeof process !== "undefined", hostKeys: Object.keys(__host).sort() };',
      ].join("\n"),
    });

    expect(lines).toEqual([
      {
        kind: "complete",
        ok: true,
        value: {
          bans: ["Date.now", "Math.random"],
          hasProcess: false,
          // All members of Boundary A. The two families of products can be separated here: publishArtifact is the effect
          // (request/response), declareArtifact is the declaration (event channel).
          hostKeys: [
            "args",
            "ask",
            "channel",
            "createActor",
            "declareArtifact",
            "enterPhase",
            "future",
            "hole",
            "log",
            "publishArtifact",
            "report",
            // run identity (facade's `run`): Like args, it is a value, not a callable.
            "run",
            "worldRead",
          ],
        },
      },
    ]);
  });
});
