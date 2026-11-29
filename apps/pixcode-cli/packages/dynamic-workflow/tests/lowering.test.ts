import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { HOST_BINDING, lowerWorkflowScript } from "../src/lowering/index.js";

// Lowering snapshot + semantic assertion. Snapshots are contracted: human-readable lowered JS falls in expected/<base>.js.
// Semantic assertions go beyond the snapshot itself: site id exactly once, full type erasure (use the output as JS parsing proof), no facade
// The script is downgraded to pure JS, deterministic (both downgrades are byte-for-byte identical).
const here = dirname(fileURLToPath(import.meta.url));
const loweringDir = join(here, "lowering");
const graphsDir = join(here, "graphs");

// AsyncFunction constructor: Use it to parse lowered code as JS, proving that there is no TS syntax residue
// (Top-level await/return are legal in async function bodies).
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
  ...args: string[]
) => unknown;

/** Universal invariants that every degraded code should satisfy. */
function assertLowered(source: string): { code: string; siteIds: string[] } {
  const result = lowerWorkflowScript(source);
  expect(result.diagnostics).toEqual([]);
  expect(result.ok).toBe(true);
  const lowered = result.lowered;
  if (lowered === undefined) throw new Error("expected lowered output for a clean script");
  return lowered;
}

/** Site id -> The __host.* call prefix it should be stubbed into (without quotes, compatible with any quoting style). */
function hostCallFor(siteId: string): string {
  // The sites in the blank function body are prefixed with `hole#N/` (docs/analysis.md "Sites"): judge the type according to the last paragraph.
  const kindStart = siteId.lastIndexOf("/") + 1;
  if (kindStart > 0) return hostCallFor(siteId.slice(kindStart));
  if (siteId.startsWith("ask#")) return "__host.ask(";
  if (siteId.startsWith("actor#")) return "__host.createActor(";
  if (siteId.startsWith("world-read#")) return "__host.worldRead(";
  if (siteId.startsWith("report#")) return "__host.report(";
  if (siteId.startsWith("hole#")) return "__host.hole(";
  throw new Error(`unexpected site id kind: ${siteId}`);
}

const SNAPSHOT_FIXTURES: { base: string; dir: string }[] = [
  { base: "log-only", dir: loweringDir },
  { base: "no-facade", dir: loweringDir },
  { base: "chained-inline-ask", dir: loweringDir },
  { base: "helper-asks", dir: loweringDir },
  { base: "files-read-glob", dir: loweringDir },
  { base: "git-and-grep", dir: loweringDir },
  { base: "report-and-log", dir: loweringDir },
  { base: "phase-markers", dir: loweringDir },
  { base: "channel-future", dir: loweringDir },
  { base: "holes", dir: loweringDir },
  // Reuse three graph fixtures: planner-reviewer overrides log/ask/for loop/Promise.all,
  // glob-fanout covers files.glob + fan-out, user-defined-ask is a negative coverage - the user with the same name
  // Custom `.ask` methods must be retained as is, only the facade's agent().ask() is downgraded.
  { base: "planner-reviewer", dir: graphsDir },
  { base: "glob-fanout", dir: graphsDir },
  { base: "user-defined-ask", dir: graphsDir },
];

describe("lowering snapshots", () => {
  for (const { base, dir } of SNAPSHOT_FIXTURES) {
    it(base, async () => {
      const source = readFileSync(join(dir, `${base}.ts`), "utf8");
      const { code } = assertLowered(source);
      await expect(code).toMatchFileSnapshot(join(loweringDir, "expected", `${base}.js`));
    });
  }
});

// Breadth semantic assertion: run through all graph fixtures + lowering fixtures and prove the invariants one by one.
const semanticFixtures = [
  ...readdirSync(loweringDir)
    .filter((n) => n.endsWith(".ts"))
    .map((n) => ({ dir: loweringDir, name: n })),
  ...readdirSync(graphsDir)
    .filter((n) => n.endsWith(".ts"))
    .map((n) => ({ dir: graphsDir, name: n })),
].sort((a, b) => a.name.localeCompare(b.name));

describe("lowering semantics", () => {
  it("finds fixtures", () => {
    expect(semanticFixtures.length).toBeGreaterThan(0);
  });

  for (const { dir, name } of semanticFixtures) {
    it(`${name}: emits unique host sites, valid JS and deterministic output`, () => {
      const source = readFileSync(join(dir, name), "utf8");
      const a = assertLowered(source);
      const { code, siteIds } = a;
      // siteIds == original list after deduplication (unique for each site).
      expect(new Set(siteIds).size).toBe(siteIds.length);
      for (const id of siteIds) {
        const quoted = new RegExp(`["']${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`, "g");
        const hits = code.match(quoted) ?? [];
        expect(hits.length, `site id ${id} must appear exactly once`).toBe(1);
        expect(code, `site id ${id} must sit in ${hostCallFor(id)}`).toContain(
          `${hostCallFor(id)}"${id}"`,
        );
      }

      // The same product inspection site and syntax are reused, and the certainty is still verified by the second independent downgrade below.
      // Parse the output as JS: TS syntax (interface / type annotation / <T> type argument) will cause AsyncFunction to throw an error.
      expect(() => new AsyncFunction(HOST_BINDING, code)).not.toThrow();
      expect(code).not.toContain("interface ");
      expect(code).not.toContain("__host.ask<");
      // Facade global names should not remain as free identifiers - they are all rewritten to __host.* (phase is rewritten to enterPhase).
      expect(code).not.toMatch(/(^|[^.\w])files\.(glob|read|grep)\s*\(/);
      expect(code).not.toMatch(/(^|[^.\w])git\.(changedFiles|diff|status|log)\s*\(/);
      expect(code).not.toMatch(/(^|[^.\w])phase\s*\(/);
      // channel / future is also rewritten as __host.* (docs/dynamic-workflow/authoring.md "Streams").
      expect(code).not.toMatch(/(^|[^.\w])(channel|future)\s*\(/);
      // Leave it blank and rewrite it as __host.hole (docs/dynamic-workflow/authoring.md "Holes").
      expect(code).not.toMatch(/(^|[^.\w])hole\s*[(<]/);

      const b = assertLowered(source);
      expect(a.code).toBe(b.code);
      expect(a.siteIds).toEqual(b.siteIds);
    });
  }
});

describe("lowering edge cases", () => {
  it("packs world-read arguments positionally into an array literal", () => {
    // Boundary A's `worldRead(siteId, op, args)`: actual parameters are entered into **array literal**, by position, without explanation
    // (spec's "lowering never switches on op"). This is "adding a world-read primitive in lowering
    // The contract with "zero changes" - the multi-parameter op (files.grep / git.diff) takes exactly the same path.
    const source = readFileSync(join(loweringDir, "files-read-glob.ts"), "utf8");
    const { code } = assertLowered(source);
    expect(code).toContain(`__host.worldRead("world-read#1", "glob", ["src/**/*.ts"])`);
    expect(code).toContain(`__host.worldRead("world-read#2", "read", [first])`);
  });

  it("packs multi-argument and optional world-read arguments positionally", () => {
    // Optional argument **The absence is a shorter array**, not an undefined hole: `inputHash({op, args})` is
    // journal keys, `["TODO"]` and `["TODO", undefined]` must be two different keys, otherwise they will be used once
    // "Glob added" will hit the record of "grep without glob" once.
    const source = readFileSync(join(loweringDir, "git-and-grep.ts"), "utf8");
    const { code } = assertLowered(source);
    expect(code).toContain(`__host.worldRead("world-read#1", "grep", ["TODO"])`);
    expect(code).toContain(`__host.worldRead("world-read#2", "grep", ["TODO", "*.ts"])`);
    expect(code).toContain(`__host.worldRead("world-read#3", "git-changed-files", [])`);
    expect(code).toContain(`__host.worldRead("world-read#4", "git-changed-files", ["main"])`);
    expect(code).toContain(`__host.worldRead("world-read#5", "git-diff", [])`);
    expect(code).toContain(`__host.worldRead("world-read#6", "git-diff", ["main", "src/a.ts"])`);
    expect(code).toContain(`__host.worldRead("world-read#7", "git-status", [])`);
    expect(code).toContain(`__host.worldRead("world-read#8", "git-log", [])`);
    expect(code).toContain(`__host.worldRead("world-read#9", "git-log", [5])`);
  });

  it("lowers report(item) to __host.report(siteId, item) and log to __host.log", () => {
    // The distinction between report and log is the easiest to write incorrectly in this article: both are facade functions of **top-level containerless**,
    // However, the report has a site (using siteMap and hitting the ts.Node identity), but the log does not (using the checker name recognition).
    const { code, siteIds } = assertLowered(
      `log("start");\nreport({ a: 1 });\nreport("plain");\nlog("done");\nreturn 1;\n`,
    );
    expect(siteIds).toEqual(["report#1", "report#2"]);
    expect(code).toContain(`__host.report("report#1", { a: 1 })`);
    expect(code).toContain(`__host.report("report#2", "plain")`);
    expect(code).toContain(`__host.log("start")`);
    expect(code).toContain(`__host.log("done")`);
    // Reverse: log MUST NOT be cast into a report site.
    expect(code).not.toContain(`"report#3"`);
  });

  it("interleaves report site ids into the global discovery order", () => {
    // siteIds are sorted by global `order` (the serialized merge key), and the per-kind counters are independent - so
    // Inserting a report will move the **order** of siteIds, but will not move the **name** of any ask#N / actor#N.
    const { siteIds } = assertLowered(
      `const a = agent("a");\nreport("before");\nconst x = await a.ask<string>("1");\nreport(x);\nconst y = await a.ask<string>("2");\nreturn x + y;\n`,
    );
    expect(siteIds).toEqual(["actor#1", "report#1", "ask#1", "report#2", "ask#2"]);
  });

  it("routes git.log to a world read and the top-level log to __host.log", () => {
    // Both sides of the conflicting names belong to their respective places in the same upgraded product. This is executable proof that the registry creates keys by **claim container**:
    // The naked name solution either creates a world-read site for each log, or discards the entire git.log site.
    const { code, siteIds } = assertLowered(
      `log("start");\nconst c = await git.log(3);\nlog("done");\nreturn c.length;\n`,
    );
    expect(siteIds).toEqual(["world-read#1"]);
    expect(code).toContain(`__host.worldRead("world-read#1", "git-log", [3])`);
    expect(code).toContain(`__host.log("start")`);
    expect(code).toContain(`__host.log("done")`);
    // Reverse: There is no second world-read site, and neither log is miscast as a site.
    expect(code).not.toContain(`"world-read#2"`);
  });

  it("keeps a multi-argument facade call's arguments in source order", () => {
    // A degradation of using ask's receiver + argument combination to create a "multiple accessed expressions": The nail here is
    // visitExpr does not disrupt the order of traversing the parameter list, and world-read's array packaging shares the same code.
    const { code } = assertLowered(
      `const p = agent("p");\nconst paths = await files.glob("a");\n` +
        `const out = await p.ask<string>(paths.join(","));\nreturn out;\n`,
    );
    expect(code).toContain(`__host.worldRead("world-read#1", "glob", ["a"])`);
    expect(code).toContain(`__host.ask("ask#1", p, paths.join(","))`);
  });

  it("preserves the optional-chain short-circuit on ?.ask (identifier receiver)", () => {
    // Bug regression: `p?.ask(x)` was originally unconditionally downgraded to __host.ask(siteId, p, x), losing the short circuit of `?.`.
    // When p is undefined, the engine will judge the undefined receiver as UnknownActor and fail the entire run, and the author
    // The semantics of the program are "skip this ask, the result is undefined".
    const { code } = assertLowered(
      `const flag = "x".length > 1;\nconst p = flag ? agent("a") : undefined;\n` +
        `const r = await p?.ask<string>("q");\nreturn r ?? "skipped";\n`,
    );
    expect(code).toContain(
      `p === null || p === undefined ? undefined : __host.ask("ask#1", p, "q")`,
    );
  });

  it("evaluates a non-identifier optional receiver exactly once via a hoisted temp", () => {
    const { code } = assertLowered(
      `const box = { p: "x".length > 1 ? agent("a") : undefined };\n` +
        `const r = await box.p?.ask<string>("q");\nreturn r ?? "skipped";\n`,
    );
    expect(code).toContain(`var _a`);
    expect(code).toContain(
      `(_a = box.p) === null || _a === undefined ? undefined : __host.ask("ask#1", _a, "q")`,
    );
  });

  it("optional-chain ask runtime semantics: nullish receiver skips the host call, args unevaluated", async () => {
    // Execution of the downgraded artifact itself (AsyncFunction + stub host) nails runtime semantics: when the receiver is nullish
    // __host.ask is not called, the argument expression is not evaluated, and the script falls into the `?? "skipped"` branch.
    const { code } = assertLowered(
      `let argEvaluated = false;\nfunction instr(): string { argEvaluated = true; return "q"; }\n` +
        `const p = "x".length > 1 ? agent("a") : undefined;\n` +
        `const wrap: { p?: Agent } = {};\n` +
        `const r1 = await p?.ask<string>(instr());\n` +
        `const r2 = await wrap.p?.ask<string>(instr());\n` +
        `return { argEvaluated, r1: r1 ?? "skipped", r2: r2 ?? "skipped" };\n`,
    );
    const askCalls: unknown[][] = [];
    const host = {
      createActor: () => "actor-handle",
      ask: (...args: unknown[]) => {
        askCalls.push(args);
        return Promise.resolve("answered");
      },
    };
    const run = new AsyncFunction(HOST_BINDING, code) as (h: unknown) => Promise<unknown>;
    // "x".length > 1 is false: p is undefined, wrap.p is also undefined - both ask must be short-circuited.
    await expect(run(host)).resolves.toEqual({ argEvaluated: false, r1: "skipped", r2: "skipped" });
    expect(askCalls).toEqual([]);
  });

  it("optional-chain ask runtime semantics: a present receiver still reaches __host.ask", async () => {
    const { code } = assertLowered(
      `const p = "xy".length > 1 ? agent("a") : undefined;\n` +
        `const r = await p?.ask<string>("q");\nreturn r ?? "skipped";\n`,
    );
    const askCalls: unknown[][] = [];
    const host = {
      createActor: () => "actor-handle",
      ask: (...args: unknown[]) => {
        askCalls.push(args);
        return Promise.resolve("answered");
      },
    };
    const run = new AsyncFunction(HOST_BINDING, code) as (h: unknown) => Promise<unknown>;
    await expect(run(host)).resolves.toBe("answered");
    expect(askCalls).toEqual([["ask#1", "actor-handle", "q"]]);
  });

  it("a script with no facade calls lowers to plain stripped JS (no __host)", () => {
    const source = readFileSync(join(loweringDir, "no-facade.ts"), "utf8");
    const { code, siteIds } = assertLowered(source);
    expect(siteIds).toEqual([]);
    expect(code).not.toContain(HOST_BINDING);
  });

  it("lowers phase() markers to __host.enterPhase(name) and keeps them out of siteIds", async () => {
    // Mark the no-site, no-journal line, but make the control flow through it visible to the engine (
    // docs/execution-engine.md "From script to sandbox input: lowering"): Rewritten to __host.enterPhase(name), the name is removed from both ends
    // Blank (same key as analyzer casting stage id). The free identifier `phase` must not remain in the sandbox.
    const { code, siteIds } = assertLowered(
      `phase("start");\nlog("hi");\nphase("  end  ");\nreturn 1;\n`,
    );
    expect(siteIds).toEqual([]);
    expect(code).not.toContain("void 0;");
    expect(code).not.toMatch(/(^|[^.\w])phase\s*\(/);
    const logged: string[] = [];
    const entered: string[] = [];
    const run = new AsyncFunction(HOST_BINDING, code) as (host: unknown) => Promise<unknown>;
    await expect(
      run({ log: (m: string) => logged.push(m), enterPhase: (n: string) => entered.push(n) }),
    ).resolves.toBe(1);
    expect(logged).toEqual(["hi"]);
    expect(entered).toEqual(["start", "end"]);
  });

  it("leaves siteIds byte-identical with and without markers (site-id stability)", () => {
    // site-id stability ("Sites" in docs/analysis.md) is made executable
    // Assert: tags do not account for any counters, so after sprinkling phase() in a script, lowering the site id of the stub
    // The list must be unchanged byte by byte - the journal key is the list, and moving a name means that a resume will recognize the wrong record.
    const sites =
      `const a = agent("a");\n` +
      `const paths = await files.glob("*.ts");\n` +
      `const x = await a.ask<string>("go");\n` +
      `report(x);\n` +
      `return paths.length;\n`;
    const marked =
      `phase("preflight");\n` +
      `const a = agent("a");\n` +
      `const paths = await files.glob("*.ts");\n` +
      `phase("work");\n` +
      `const x = await a.ask<string>("go");\n` +
      `report(x);\n` +
      `phase("wrap-up");\n` +
      `return paths.length;\n`;
    const bare = assertLowered(sites);
    expect(bare.siteIds).toEqual(["actor#1", "world-read#1", "ask#1", "report#1"]);
    expect(assertLowered(marked).siteIds).toEqual(bare.siteIds);
  });

  it("does not lower a dirty script (typecheck error) — no output", () => {
    // `agent` expects a string name, passing a number triggers a type error; lowering only runs on clean programs.
    const result = lowerWorkflowScript(`const a = agent(123);\nawait a.ask("x");\n`);
    expect(result.ok).toBe(false);
    expect(result.lowered).toBeUndefined();
    expect(result.diagnostics.length).toBeGreaterThan(0);
  });

  it("does not lower a facade-siting violation — no output", () => {
    // Method extraction of ask destroys site identity, facade-siting is rejected.
    const result = lowerWorkflowScript(`const p = agent("p");\nconst f = p.ask;\nawait f("x");\n`);
    expect(result.ok).toBe(false);
    expect(result.lowered).toBeUndefined();
  });
});
