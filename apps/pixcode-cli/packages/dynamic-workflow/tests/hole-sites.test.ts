import { describe, expect, it } from "vitest";
import { createWorkflowProgram } from "../src/compiler/compile.js";
import { collectSites } from "../src/analysis/sites.js";
import { collectHoleDiagnostics, HOLE_CODE } from "../src/analysis/hole-sites.js";
import { holePrefixOf, holeSiteId, isHoleSiteId } from "../src/analysis/hole-id.js";
import { FACADE_SITING_CODE } from "../src/analysis/facade-misuse.js";
import {
  analyzeWorkflowScript,
  checkSiteStability,
  collectPhaseNames,
  collectSitePhases,
  lowerWorkflow,
  lowerWorkflowScript,
  MAIN_LANE,
  spliceHoleBody,
} from "../src/index.js";

// Blank compilation surface (docs/dynamic-workflow/authoring.md "Holes", docs/analysis.md "Sites"): site collection
// (name key id, one-level prefix counter, tail, three overloads), rule 9012, graph projection (step/stage/fill/holes),
// Two plain text tools for lowering (holeBodies and site-based evaluators), and completion services.

// The blank id is the name key (hole-id.ts): it is taken by name in the test, and the hash is not hard-coded.
const GROUP = holeSiteId("Decide groups");
const ORDER = holeSiteId("Decide order");
const VERDICT = holeSiteId("Verdict");
const DECIDE = holeSiteId("Decide");
const OUTER = holeSiteId("Outer");
const INNER = holeSiteId("Inner");

describe("hole ids (name key)", () => {
  it("is hole# plus eight hex digits of the trimmed name, the same at any depth", () => {
    expect(GROUP).toMatch(/^hole#[0-9a-f]{8}$/u);
    expect(holeSiteId(" Decide groups ")).toBe(GROUP);
    expect(holeSiteId("Decide groups ")).toBe(GROUP);
    expect(ORDER).not.toBe(GROUP);
    expect(isHoleSiteId(GROUP)).toBe(true);
    expect(isHoleSiteId("hole#1")).toBe(false);
    expect(isHoleSiteId(`${GROUP}/ask#1`)).toBe(false);
    expect(holePrefixOf(`${GROUP}/ask#1`)).toBe(GROUP);
    expect(holePrefixOf(GROUP)).toBeUndefined();
    expect(holePrefixOf("ask#1")).toBeUndefined();
  });

  it("reports two different names that hash to one id as 9012 instead of guessing", () => {
    // A pair of FNV-1a 32-bit crash names found offline (k32728 / k261234 → 0x92c402be).
    expect(holeSiteId("k32728")).toBe(holeSiteId("k261234"));
    const { diagnostics } = sitesOf(
      `const a = await hole<string>("k32728");
const b = await hole<string>("k261234");
return a + b;`,
    );
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]?.code).toBe(HOLE_CODE);
    expect(diagnostics[0]?.line).toBe(2);
    expect(diagnostics[0]?.message).toContain("same site id");
  });
});

const sitesOf = (scriptText: string) => {
  const workflow = createWorkflowProgram(scriptText);
  const table = collectSites(workflow);
  return { diagnostics: collectHoleDiagnostics(workflow, table), table, workflow };
};

const OPEN = [
  `interface Plan { groups: string[][] }`,
  `const survey = await agent("Surveyor").ask<string>("Survey");`,
  `const plan = await hole<Plan>("Decide groups", \`the slowest is \${survey}\`);`,
  `return agent("Executor").ask<string>(\`execute \${plan.groups.length} groups\`);`,
].join("\n");

const FILLED = [
  `interface Plan { groups: string[][] }`,
  `const survey = await agent("Surveyor").ask<string>("Survey");`,
  `const plan = await hole<Plan>("Decide groups", \`the slowest is \${survey}\`, async () => {`,
  `  phase("Grouping");`,
  `  return await agent("Grouper").ask<Plan>(\`group \${survey}\`);`,
  `});`,
  `return agent("Executor").ask<string>(\`execute \${plan.groups.length} groups\`);`,
].join("\n");

describe("hole site collection", () => {
  it("collects an open hole keyed by its name, consuming the global order", () => {
    const { diagnostics, table } = sitesOf(OPEN);
    expect(diagnostics).toEqual([]);
    expect(table.holes).toHaveLength(1);
    const [site] = table.holes;
    expect(site?.id).toBe(GROUP);
    expect(site?.fill).toBeUndefined();
    expect(site?.name).toBe("Decide groups");
    expect(site?.typeText).toBe("Plan");
    expect(site?.prompt).toBeDefined();
    expect(site?.body).toBeUndefined();
    expect(site?.tail).toBe(false);
    expect(site?.order).toBe(2);
    // Stations after the blank are numbered as usual: the blank is not the starting point for another set of counters.
    expect(table.asks.map((s) => s.id)).toEqual(["ask#1", "ask#2"]);
    expect(table.actors.map((s) => s.id)).toEqual(["actor#1", "actor#2"]);
  });

  it("prefixes every id minted inside a body and leaves the outer ids untouched", () => {
    const outer = sitesOf(OPEN).table;
    const { diagnostics, table } = sitesOf(FILLED);
    expect(diagnostics).toEqual([]);
    expect(table.holes[0]?.body).toBeDefined();
    expect(table.asks.map((s) => s.id)).toEqual(["ask#1", `${GROUP}/ask#1`, "ask#2"]);
    expect(table.actors.map((s) => s.id)).toEqual(["actor#1", `${GROUP}/actor#1`, "actor#2"]);
    // The site id stability rule extends to "adding function bodies": each id outside the body remains unchanged verbatim.
    const ids = (t: typeof table) =>
      [...t.asks, ...t.actors, ...t.holes].map((s) => s.id).filter((id) => !id.includes("/"));
    expect(ids(table)).toEqual(ids(outer));
    // The return in the function body is not a top-level return.
    expect(table.topLevelReturns).toHaveLength(1);
    // In vivo markers are collected as usual (it has no id).
    expect(table.phases.map((m) => m.name)).toEqual(["Grouping"]);
  });

  it("nests: a hole inside a body keeps a flat name-key id, records its enclosing hole in fill, and its body opens a third counter set", () => {
    const { diagnostics, table } = sitesOf(
      [
        `const plan = await hole<string>("Outer", "p", async () => {`,
        `  const inner = await hole<string>("Inner", "q", async () => {`,
        `    return await agent("a").ask<string>("x");`,
        `  });`,
        `  return inner;`,
        `});`,
        `return plan;`,
      ].join("\n"),
    );
    expect(diagnostics).toEqual([]);
    expect(table.holes.map((s) => [s.id, s.fill])).toEqual([
      [OUTER, undefined],
      [INNER, OUTER],
    ]);
    // There is only one layer of prefix: leave the inner layer blank and the sites within the body will have the inner layer's id, but not the outer layer.
    expect(table.asks.map((s) => s.id)).toEqual([`${INNER}/ask#1`]);
  });

  it("marks the tail form and distinguishes the three overloads", () => {
    const tail = sitesOf(`return await hole<string>("Verdict", "p");`).table.holes[0];
    expect(tail?.tail).toBe(true);
    expect(tail?.prompt).toBeDefined();
    const bodyOnly = sitesOf(`return await hole<string>("Verdict", async () => "x");`).table.holes[0];
    expect(bodyOnly?.prompt).toBeUndefined();
    expect(bodyOnly?.body).toBeDefined();
    const inHelper = sitesOf(
      `async function f(): Promise<string> { return await hole<string>("Verdict"); }\nreturn await f();`,
    ).table.holes[0];
    expect(inHelper?.tail).toBe(false);
    expect(inHelper?.prompt).toBeUndefined();
  });

  it("ignores a script-local function named hole (identity by declaration)", () => {
    const { table } = sitesOf(
      `async function hole(n: string): Promise<string> { return n; }\nreturn await hole("x");`,
    );
    expect(table.holes).toEqual([]);
  });
});

describe("hole diagnostics (9012)", () => {
  const codes = (scriptText: string) => sitesOf(scriptText).diagnostics.map((d) => d.code);
  const messages = (scriptText: string) => sitesOf(scriptText).diagnostics.map((d) => d.message);

  it("requires an explicit type argument", () => {
    const { diagnostics } = sitesOf(`const x = await hole("Decide", "p");\nreturn x;`);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]?.code).toBe(HOLE_CODE);
    expect(diagnostics[0]?.message).toContain("explicit type argument");
    expect(diagnostics[0]?.line).toBe(1);
  });

  it("requires a non-empty literal name of at most 128 characters", () => {
    expect(messages(`const n = "x";\nconst v = await hole<string>(n);\nreturn v;`)[0]).toContain(
      "string literal",
    );
    expect(messages(`const v = await hole<string>("");\nreturn v;`)[0]).toContain("no name");
    expect(
      messages(`const v = await hole<string>("${"n".repeat(129)}");\nreturn v;`)[0],
    ).toContain("128");
    expect(codes(`const v = await hole<string>("${"n".repeat(128)}");\nreturn v;`)).toEqual([]);
  });

  it("rejects a name shared by two holes, and a name shared with a phase marker", () => {
    const twice = sitesOf(
      `const a = await hole<string>("Decide");\nconst b = await hole<string>("Decide");\nreturn a + b;`,
    ).diagnostics;
    expect(twice).toHaveLength(1);
    expect(twice[0]?.line).toBe(2); // Report on the last one
    expect(twice[0]?.message).toContain("two holes are named");
    const marker = sitesOf(
      `phase("Decide");\nconst a = await hole<string>("Decide");\nreturn a;`,
    ).diagnostics;
    expect(marker).toHaveLength(1);
    expect(marker[0]?.line).toBe(2);
    expect(marker[0]?.message).toContain("phase(");
    // Names in nested completions also count: internal marks collide with external whitespace.
    const nested = sitesOf(
      `const a = await hole<string>("Decide", async () => {\n  phase("Decide");\n  return "x";\n});\nreturn a;`,
    ).diagnostics;
    expect(nested).toHaveLength(1);
  });

  it("requires the call to be awaited where it is called", () => {
    expect(messages(`const p = hole<string>("Decide");\nreturn await p;`)[0]).toContain(
      "must be awaited",
    );
    expect(messages(`return hole<string>("Decide");`)[0]).toContain("must be awaited");
    expect(codes(`return await hole<string>("Decide");`)).toEqual([]);
  });

  it("rejects a hole inside an array-method callback, allows for...of and plain loops", () => {
    expect(
      messages(
        `const xs = [1, 2];\nconst ys = await Promise.all(xs.map(async (x) => await hole<string>(\`h\${x}\`)));\nreturn ys;`,
      ),
    ).toEqual([expect.stringContaining("string literal"), expect.stringContaining("fan-out")]);
    // Unpromoted candidates also count: there are no other sites in forEach's callback, and the blank itself is the first site it reaches.
    expect(
      messages(`[1, 2].forEach(async () => {\n  await hole<string>("Decide");\n});\nreturn 1;`)[0],
    ).toContain("fan-out");
    // for...of with await is sequential: the first round stops in the blank space, and after completion, the function body (authoring.md "Holes") is run in each round.
    expect(codes(`for (const x of [1, 2]) {\n  await hole<string>("Decide");\n}\nreturn 1;`)).toEqual(
      [],
    );
    expect(
      codes(`for (let i = 0; i < 2; i += 1) {\n  await hole<string>("Decide");\n}\nreturn 1;`),
    ).toEqual([]);
  });

  it("rejects a body that reads a binding declared after the hole, allows hoisted and body-local ones", () => {
    const late = sitesOf(
      [
        `const v = await hole<string>("Decide", async () => {`,
        `  return later + fn();`,
        `});`,
        `const later = "x";`,
        `function fn(): string { return "y"; }`,
        `return v;`,
      ].join("\n"),
    ).diagnostics;
    expect(late).toHaveLength(1);
    expect(late[0]?.message).toContain('"later"');
    expect(late[0]?.line).toBe(2);
    expect(
      codes(
        [
          `const before = "b";`,
          `const v = await hole<string>("Decide", async () => {`,
          `  const local = before;`,
          `  return local;`,
          `});`,
          `return v;`,
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("requires the body to be an inline function literal", () => {
    expect(
      messages(
        `const body = async () => "x";\nconst v = await hole<string>("Decide", body);\nreturn v;`,
      )[0],
    ).toContain("inline");
    expect(
      messages(
        `const body = async () => "x";\nconst v = await hole<string>("Decide", "p", body);\nreturn v;`,
      )[0],
    ).toContain("inline");
  });

  it("is wired into analyze and lower (ok: false, graphs withheld, nothing lowered)", () => {
    const script = `const v = await hole<string>("Decide");\nconst w = await hole<string>("Decide");\nreturn v + w;`;
    const analyzed = analyzeWorkflowScript(script);
    expect(analyzed.ok).toBe(false);
    expect(analyzed.diagnostics.map((d) => d.code)).toEqual([HOLE_CODE]);
    expect(analyzed.graph).toBeUndefined();
    const lowered = lowerWorkflowScript(script);
    expect(lowered.ok).toBe(false);
    expect(lowered.lowered).toBeUndefined();
  });

  it("leaves aliasing the facade function to facade-siting (9001)", () => {
    const analyzed = analyzeWorkflowScript(`const h = hole;\nreturn await h<string>("Decide");`);
    expect(analyzed.diagnostics.map((d) => d.code)).toContain(FACADE_SITING_CODE);
  });
});

describe("holes in the graphs", () => {
  it("draws an open hole as a step in the main lane with its prompt as a sink and a memberless phase", () => {
    const analyzed = analyzeWorkflowScript(OPEN);
    expect(analyzed.ok).toBe(true);
    const node = analyzed.graph?.nodes.find((n) => n.id === GROUP);
    expect(node?.kind).toBe("hole");
    expect(node?.label).toBe("Decide groups");
    expect(node?.artifactType).toBe("Plan");
    expect(analyzed.graph?.edges).toContainEqual({
      exact: true,
      from: "ask#1",
      kind: "data",
      to: GROUP,
      type: "string",
    });
    expect(analyzed.graph?.edges).toContainEqual({
      exact: true,
      from: GROUP,
      kind: "data",
      to: "ask#2",
      type: "Plan",
    });
    const step = analyzed.causality?.steps.find((s) => s.id === GROUP);
    expect(step?.kind).toBe("hole");
    expect(step?.lane).toBe(MAIN_LANE);
    expect(step?.fill).toBeUndefined();
    expect(analyzed.causality?.lanes[0]?.id).toBe(MAIN_LANE);
    // A blank is a stage: the stage table of the control flow projection has it but no members; the stage table (by member) of the cause-and-effect diagram does not have it.
    expect(analyzed.flow?.phases?.map((p) => p.id)).toEqual(["unphased", GROUP]);
    expect(analyzed.flow?.nodes.filter((n) => n.kind === "issue" && n.phase === GROUP)).toEqual([]);
    expect(analyzed.causality?.phases?.map((p) => p.id)).toEqual(["unphased"]);
    expect(analyzed.flow?.holes).toEqual([
      { name: "Decide groups", phase: "unphased", siteId: GROUP, type: "Plan" },
    ]);
  });

  it("marks the tail form on the display's holes", () => {
    const analyzed = analyzeWorkflowScript(`return await hole<string>("Verdict");`);
    expect(analyzed.flow?.holes).toEqual([
      { name: "Verdict", phase: "unphased", siteId: VERDICT, tail: true, type: "string" },
    ]);
    expect(analyzed.causality?.sink?.fedBy).toEqual([VERDICT]);
  });

  it("gives a filled hole no step, a phase that claims the body up to its first marker, and fill on what the fill wrote", () => {
    const analyzed = analyzeWorkflowScript(FILLED);
    expect(analyzed.ok).toBe(true);
    expect(analyzed.graph?.nodes.some((n) => n.id === GROUP)).toBe(false);
    expect(analyzed.flow?.holes).toBeUndefined();
    // The function body starts with mark: leave blank. Its own stage has no members, but it has a mark node, so it is still in the stage table (each step of Solitaire
    // The name therefore remains in the sidebar); the top stage is left blank without fill, and the stage inside the body is with fill pointing back to it.
    expect(analyzed.flow?.phases).toEqual([
      { id: "unphased" },
      { id: GROUP, loc: { column: 20, line: 3 }, name: "Decide groups" },
      { fill: GROUP, id: "phase#1", loc: { column: 3, line: 4 }, name: "Grouping" },
    ]);
    // Stage table of cause-and-effect diagram by member: Empty blank stages are not included.
    expect(analyzed.causality?.phases?.map((p) => p.id)).toEqual(["unphased", "phase#1"]);
    const bodyAsk = analyzed.causality?.steps.find((s) => s.id === `${GROUP}/ask#1`);
    expect(bodyAsk?.fill).toBe(GROUP);
    expect(bodyAsk?.phase).toBe("phase#1");
    expect(bodyAsk?.lane).toBe(`${GROUP}/actor#1`);
    expect(analyzed.causality?.steps.find((s) => s.id === "ask#2")?.fill).toBeUndefined();
    // Unmarked function body: Leave your own stage blank for ask in the claim body, standing under its name.
    const noMarker = analyzeWorkflowScript(FILLED.replace(`  phase("Grouping");\n`, ""));
    expect(noMarker.flow?.phases).toEqual([
      { id: "unphased" },
      { id: GROUP, loc: { column: 20, line: 3 }, name: "Decide groups" },
    ]);
    expect(noMarker.causality?.steps.find((s) => s.id === `${GROUP}/ask#1`)?.phase).toBe(GROUP);
  });

  it("stamps body sites with the hole's name in the site-phase table, and lists phases with the open-hole index", () => {
    const script = [
      `phase("Survey");`,
      `const survey = await agent("Surveyor").ask<string>("Survey");`,
      `const plan = await hole<string>("Decide groups", \`\${survey}\`, async () => {`,
      `  return await agent("Grouper").ask<string>("Grouping");`,
      `});`,
      `const order = await hole<string>("Decide order");`,
      `phase("Execute");`,
      `return agent("Executor").ask<string>(\`\${plan}\${order}\`);`,
    ].join("\n");
    const analyzed = analyzeWorkflowScript(script);
    expect(analyzed.ok).toBe(true);
    const phases = collectSitePhases(analyzed.core!);
    expect(phases.get(`${GROUP}/ask#1`)).toBe("Decide groups");
    expect(phases.get(ORDER)).toBe("Survey"); // The open blank space stands in the "understanding"
    expect(collectPhaseNames(analyzed.flow)).toEqual({
      holes: [2],
      phaseNames: ["Survey", "Decide groups", "Decide order", "Execute"],
    });
    expect(collectPhaseNames(undefined)).toEqual({ holes: [], phaseNames: [] });
  });
});

describe("hole lowering", () => {
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
    ...args: string[]
  ) => (...args: unknown[]) => Promise<unknown>;

  it("emits the evaluator at the site and the body as text in holeBodies", () => {
    const result = lowerWorkflowScript(FILLED);
    expect(result.ok).toBe(true);
    const lowered = result.lowered!;
    expect(lowered.siteIds).toEqual([
      "ask#1",
      "actor#1",
      GROUP,
      `${GROUP}/ask#1`,
      `${GROUP}/actor#1`,
      "ask#2",
      "actor#2",
    ]);
    expect(lowered.code).toContain(
      `__host.hole("${GROUP}", "Decide groups", \`the slowest is \${survey}\`, __src => eval(__src), async () => {`,
    );
    const body = lowered.holeBodies[GROUP];
    expect(body?.startsWith("(async () => {\n")).toBe(true);
    expect(body?.endsWith("\n})")).toBe(true);
    expect(body).toContain(
      `__host.ask("${GROUP}/ask#1", __host.createActor("${GROUP}/actor#1", "Grouper")`,
    );
    expect(body).not.toContain("<Plan>");
    // Open space: the prompt returns void 0 in absence, there is no function body and no holeBodies entries.
    const open = lowerWorkflowScript(`const v = await hole<string>("Decide");\nreturn v;`).lowered!;
    expect(open.code).toContain(`__host.hole("${DECIDE}", "Decide", void 0, __src => eval(__src))`);
    expect(open.holeBodies).toEqual({});
  });

  it("evaluates a fill's text at the site: the body closes over the bindings there", async () => {
    // Simulate cell: __host.hole Get the evaluator at the site, use the text of holeBodies to find the function and call it; in the function body
    // The referenced `survey` is const before being left blank - only direct eval at the site will see it.
    const lowered = lowerWorkflowScript(FILLED).lowered!;
    const calls: string[] = [];
    const host = {
      ask: async (id: string, actor: string, text: string) => {
        calls.push(`${id}:${actor}:${text}`);
        return id === "ask#1" ? "S" : { groups: [["a"]] };
      },
      createActor: (id: string) => id,
      enterPhase: () => undefined,
      hole: async (
        id: string,
        _n: string,
        _p: unknown,
        evaluate: (src: string) => () => Promise<unknown>,
      ) => {
        return evaluate(lowered.holeBodies[id] as string)();
      },
    };
    // Change the completed call to an open form (removing the fifth argument) to make the text path actually run.
    const unfilledCode = lowered.code.replace(/, async \(\) => \{[\s\S]*?\n\}\);/, ");");
    const result = await new AsyncFunction("__host", unfilledCode)(host);
    expect(result).toEqual({ groups: [["a"]] });
    expect(calls).toEqual([
      "ask#1:actor#1:Survey",
      `${GROUP}/ask#1:${GROUP}/actor#1:Grouping S`,
      "ask#2:actor#2:execute 1 group",
    ]);
  });
});

describe("spliceHoleBody / checkSiteStability", () => {
  const BODY = `phase("Grouping");\nreturn await agent("Grouper").ask<Plan>(\`group \${survey}\`);`;

  it("splices the body after the last argument, indented under the call", () => {
    const { table } = sitesOf(OPEN);
    const spliced = spliceHoleBody(OPEN, table, GROUP, BODY);
    expect(spliced).toBeDefined();
    expect(spliced?.text).toBe(FILLED);
    expect(spliced?.insertedAtLine).toBe(4);
    expect(spliced?.insertedLines).toBe(3);
    // The compiled script is compiled cleanly, and the site of the function body is prefixed.
    const after = sitesOf(spliced!.text);
    expect(after.diagnostics).toEqual([]);
    expect(after.table.asks.map((s) => s.id)).toEqual(["ask#1", `${GROUP}/ask#1`, "ask#2"]);
  });

  it("indents by the call's own indentation plus two", () => {
    const script = `if (true) {\n  const v = await hole<string>("Decide");\n  log(v);\n}\nreturn 1;`;
    const { table } = sitesOf(script);
    const spliced = spliceHoleBody(script, table, DECIDE, `return "x";`);
    expect(spliced?.text).toBe(
      `if (true) {\n  const v = await hole<string>("Decide", async () => {\n    return "x";\n  });\n  log(v);\n}\nreturn 1;`,
    );
    expect(spliced?.insertedAtLine).toBe(3);
    expect(spliced?.insertedLines).toBe(2);
  });

  it("keeps a trailing comma and a multi-line call intact (prettier-style call site)", () => {
    // 2026-09-28 First actual test: The main agent wrote a multi-line call with a trailing comma, and the old "insert before the right bracket" resulted in `, , async`.
    const script = [
      `const v = await hole<string>(`,
      `  "Decide",`,
      `  \`prompt\`,`,
      `);`,
      `log(v);`,
      `return 1;`,
    ].join("\n");
    const { table, diagnostics } = sitesOf(script);
    expect(diagnostics).toEqual([]);
    const spliced = spliceHoleBody(script, table, DECIDE, `return "x";`);
    expect(spliced?.text).toBe(
      [
        `const v = await hole<string>(`,
        `  "Decide",`,
        `  \`prompt\`, async () => {`,
        `  return "x";`,
        `},`,
        `);`,
        `log(v);`,
        `return 1;`,
      ].join("\n"),
    );
    expect(spliced?.insertedAtLine).toBe(4);
    expect(spliced?.insertedLines).toBe(2);
    const after = sitesOf(spliced!.text);
    expect(after.diagnostics).toEqual([]);
    expect(
      checkSiteStability(
        table,
        after.table,
        DECIDE,
        spliced!.insertedAtLine,
        spliced!.insertedLines,
      ),
    ).toEqual({ ok: true });
  });

  it("refuses an unknown hole and an already filled one", () => {
    expect(spliceHoleBody(OPEN, sitesOf(OPEN).table, holeSiteId("nope"), BODY)).toBeUndefined();
    expect(spliceHoleBody(FILLED, sitesOf(FILLED).table, GROUP, BODY)).toBeUndefined();
  });

  it("accepts a fill that shifts every later site by the inserted lines and adds only prefixed ids", () => {
    const before = sitesOf(OPEN).table;
    const spliced = spliceHoleBody(OPEN, before, GROUP, BODY)!;
    const after = sitesOf(spliced.text).table;
    expect(
      checkSiteStability(before, after, GROUP, spliced.insertedAtLine, spliced.insertedLines),
    ).toEqual({ ok: true });
  });

  it("rejects a vanished id, a moved id and an unprefixed new id", () => {
    const before = sitesOf(OPEN).table;
    const vanished = sitesOf(
      OPEN.replace(
        `return agent("Executor").ask<string>(\`execute \${plan.groups.length} groups\`);`,
        `return 1;`,
      ),
    ).table;
    expect(checkSiteStability(before, vanished, GROUP, 4, 3)).toMatchObject({
      ok: false,
      detail: expect.stringContaining("ask#2 vanished"),
    });
    const moved = sitesOf(`\n${OPEN}`).table;
    expect(checkSiteStability(before, moved, GROUP, 4, 3)).toMatchObject({
      ok: false,
      detail: expect.stringContaining("ask#1 moved"),
    });
    const extra = sitesOf(`${OPEN}\nawait agent("x").ask<string>("y");`).table;
    expect(checkSiteStability(before, extra, GROUP, 99, 0)).toMatchObject({
      ok: false,
      detail: expect.stringContaining("ask#3 appeared"),
    });
    // The newly appearing white space outside the body is also considered "outside of completion": its fill chain cannot reach the completed white space.
    const strayHole = sitesOf(`${OPEN}\nawait hole<string>("Elsewhere");`).table;
    expect(checkSiteStability(before, strayHole, GROUP, 99, 0)).toMatchObject({
      ok: false,
      detail: expect.stringContaining("appeared outside"),
    });
  });

  it("lowers the spliced script with the fill's body text byte-identical to a direct compile", () => {
    const spliced = spliceHoleBody(OPEN, sitesOf(OPEN).table, GROUP, BODY)!;
    const workflow = createWorkflowProgram(spliced.text);
    const lowered = lowerWorkflow(workflow, collectSites(workflow));
    expect(lowered.holeBodies).toEqual(lowerWorkflowScript(FILLED).lowered?.holeBodies);
  });
});

// Recursive blank space (docs/analysis.md "Sites"): Leave a blank space in a completion body. Completing it is to splice **valid script**
// once. The id left blank in the inner layer is still its own name key (without the outer prefix, and the depth is not longer than the id), and the ownership is recorded on fill. five things
// Prove one by one: site table, splicing, stability, lowering two-layer holeBodies, position inside and outside the stage table.
describe("recursive holes", () => {
  const OUTER_OPEN = [
    `interface Plan { groups: string[][] }`,
    `interface Order { first: string }`,
    `const survey = await agent("Surveyor").ask<string>("Survey");`,
    `const plan = await hole<Plan>("Decide groups", \`\${survey}\`);`,
    `return agent("Executor").ask<string>(\`\${plan.groups.length}\`);`,
  ].join("\n");
  const OUTER_BODY = [
    `const draft = await agent("Grouper").ask<Plan>(\`group \${survey}\`);`,
    `const order = await hole<Order>("Decide order", \`\${draft.groups.length} groups\`);`,
    `return { groups: [[order.first], ...draft.groups] };`,
  ].join("\n");
  const INNER_BODY = `return await agent("Sorter").ask<Order>(\`order \${draft.groups.length} groups\`);`;

  const outerFilled = () => {
    const spliced = spliceHoleBody(OUTER_OPEN, sitesOf(OUTER_OPEN).table, GROUP, OUTER_BODY)!;
    return { ...spliced, table: sitesOf(spliced.text).table };
  };
  const bothFilled = () => {
    const first = outerFilled();
    const spliced = spliceHoleBody(first.text, first.table, ORDER, INNER_BODY)!;
    return { ...spliced, before: first.table, table: sitesOf(spliced.text).table };
  };

  it("(1) lists the inner hole with its own flat id and its enclosing hole, open, and splices into the inner call", () => {
    const first = outerFilled();
    expect(sitesOf(first.text).diagnostics).toEqual([]);
    expect(first.table.holes.map((h) => [h.id, h.fill, h.body === undefined])).toEqual([
      [GROUP, undefined, false],
      [ORDER, GROUP, true],
    ]);
    const second = bothFilled();
    expect(sitesOf(second.text).diagnostics).toEqual([]);
    // Inner calls are spelled in: inner calls now have function bodies, and sites within the body have their own prefixes that are left blank by the inner layer.
    expect(second.text).toContain(
      `const order = await hole<Order>("Decide order", \`\${draft.groups.length} groups\`, async () => {`,
    );
    expect(second.text).toContain(`\n    return await agent("Sorter")`);
    expect(second.table.holes.map((h) => [h.id, h.fill, h.body === undefined])).toEqual([
      [GROUP, undefined, false],
      [ORDER, GROUP, false],
    ]);
    expect(second.table.asks.map((s) => s.id)).toEqual([
      "ask#1",
      `${GROUP}/ask#1`,
      `${ORDER}/ask#1`,
      "ask#2",
    ]);
    expect(second.table.actors.map((s) => s.id)).toEqual([
      "actor#1",
      `${GROUP}/actor#1`,
      `${ORDER}/actor#1`,
      "actor#2",
    ]);
    // Indentation of inner call (outer body 2 spaces) + 2: inner function body 4 spaces, right bracket back to 2 spaces.
    expect(second.text).toContain(`\n  });\n  return { groups`);
  });

  it("(2) checkSiteStability accepts the inner fill and rejects a renumbering", () => {
    const second = bothFilled();
    expect(
      checkSiteStability(
        second.before,
        second.table,
        ORDER,
        second.insertedAtLine,
        second.insertedLines,
      ),
    ).toEqual({ ok: true });
    // Renumbering: Insert an extra ask in front of the valid script, and the ids of the outer layer and the outer body are all misaligned.
    const renumbered = sitesOf(`await agent("x").ask<string>("y");\n${second.text}`).table;
    const verdict = checkSiteStability(
      second.before,
      renumbered,
      ORDER,
      second.insertedAtLine,
      second.insertedLines,
    );
    expect(verdict.ok).toBe(false);
    // The outer body ids (`<GROUP>/…`) must exist as is: changing them will be rejected.
    const dropped = sitesOf(
      second.text.replace(
        `const draft = await agent("Grouper").ask<Plan>(\`group \${survey}\`);`,
        `const draft = { groups: [["a"]] } as Plan;`,
      ),
    ).table;
    expect(
      checkSiteStability(
        second.before,
        dropped,
        ORDER,
        second.insertedAtLine,
        second.insertedLines,
      ),
    ).toMatchObject({
      detail: expect.stringContaining(`${GROUP}/ask#1 vanished`),
      ok: false,
    });
  });

  it("(3) lowers the inner open hole inside the outer body's text, then both bodies once both are filled", () => {
    const first = lowerWorkflowScript(outerFilled().text).lowered!;
    expect(Object.keys(first.holeBodies)).toEqual([GROUP]);
    expect(first.holeBodies[GROUP]).toContain(
      `__host.hole("${ORDER}", "Decide order", \`\${draft.groups.length} groups\`, __src => eval(__src))`,
    );
    expect(first.siteIds).toEqual([
      "ask#1",
      "actor#1",
      GROUP,
      `${GROUP}/ask#1`,
      `${GROUP}/actor#1`,
      ORDER,
      "ask#2",
      "actor#2",
    ]);
    const second = lowerWorkflowScript(bothFilled().text).lowered!;
    expect(Object.keys(second.holeBodies).sort()).toEqual([GROUP, ORDER].sort());
    const inner = second.holeBodies[ORDER]!;
    expect(inner.startsWith("(async () => {\n")).toBe(true);
    expect(inner).toContain(
      `__host.ask("${ORDER}/ask#1", __host.createActor("${ORDER}/actor#1", "Sorter")`,
    );
    // The outer text now has the inner function body inline as the fifth argument, and is rewritten in the same copy as the inner text that was printed separately.
    const outer = second.holeBodies[GROUP]!;
    expect(outer).toContain(
      `__host.hole("${ORDER}", "Decide order", \`\${draft.groups.length} groups\`, __src => eval(__src), async () => {`,
    );
    expect(outer).toContain(
      `__host.ask("${ORDER}/ask#1", __host.createActor("${ORDER}/actor#1", "Sorter")`,
    );
    expect(second.siteIds).toContain(`${ORDER}/ask#1`);
  });

  it("(4) projects the three states: outer open, inner open, both filled", () => {
    const open = analyzeWorkflowScript(OUTER_OPEN);
    expect(open.flow?.holes).toEqual([
      { name: "Decide groups", phase: "unphased", siteId: GROUP, type: "Plan" },
    ]);
    const innerOpen = analyzeWorkflowScript(outerFilled().text);
    expect(innerOpen.ok).toBe(true);
    expect(innerOpen.flow?.holes).toEqual([
      { name: "Decide order", phase: GROUP, siteId: ORDER, type: "Order" },
    ]);
    // The top-level blank stage does not have fill; the internal blank stage has the outer layer's id - the nesting relationship is only here.
    expect(innerOpen.flow?.phases?.map((p) => [p.id, p.fill])).toEqual([
      ["unphased", undefined],
      [GROUP, undefined],
      [ORDER, GROUP],
    ]);
    expect(innerOpen.causality?.steps.find((s) => s.id === ORDER)).toMatchObject({
      fill: GROUP,
      kind: "hole",
      lane: MAIN_LANE,
      phase: GROUP,
    });
    const filled = analyzeWorkflowScript(bothFilled().text);
    expect(filled.ok).toBe(true);
    expect(filled.flow?.holes).toBeUndefined();
    expect(filled.causality?.steps.find((s) => s.id === ORDER)).toBeUndefined();
    expect(filled.causality?.steps.find((s) => s.id === `${ORDER}/ask#1`)).toMatchObject({
      fill: ORDER,
      phase: ORDER,
    });
    expect(filled.causality?.steps.find((s) => s.id === `${GROUP}/ask#1`)).toMatchObject({
      fill: GROUP,
      phase: GROUP,
    });
    expect(filled.causality?.phases?.map((p) => [p.id, p.fill])).toEqual([
      ["unphased", undefined],
      [GROUP, undefined],
      [ORDER, GROUP],
    ]);
    expect(collectSitePhases(filled.core!).get(`${ORDER}/ask#1`)).toBe("Decide order");
  });

  it("(5) collectPhaseNames places the inner hole by name with its index", () => {
    expect(collectPhaseNames(analyzeWorkflowScript(outerFilled().text).flow)).toEqual({
      holes: [1],
      phaseNames: ["Decide groups", "Decide order"],
    });
    expect(collectPhaseNames(analyzeWorkflowScript(bothFilled().text).flow)).toEqual({
      holes: [],
      phaseNames: ["Decide groups", "Decide order"],
    });
  });
});

// Reason for repair: The id was spliced ​​layer by layer (`hole#1/hole#1/…`, 7 characters per layer), and the 64 characters of the protocol were reached in eight or nine steps.
// id upper bound. The depth is no longer entered after the name key. ID: Here, a solitaire with a blank tail is grown to 20 steps, and each step is taken in real time.
// Splicing + stability review + full analysis, finally the longest id is as short as the first step.
describe("a tail chain twenty fills deep", () => {
  const STEPS = 20;
  const stepName = (k: number) => `Step ${k}`;
  const SEED = [
    `phase("Inventory");`,
    `const s0 = await agent("Surveyor").ask<string>("take a look");`,
    `return await hole<string>("${stepName(1)}", \`start \${s0}\`);`,
  ].join("\n");
  const body = (k: number) =>
    k === STEPS
      ? `return s${k - 1};`
      : [
          `phase("Do ${stepName(k)}");`,
          `const s${k} = await agent("Writer${k}").ask<string>(\`continue \${s${k - 1}}\`);`,
          `return await hole<string>("${stepName(k + 1)}", \`progress ${k}\`);`,
        ].join("\n");

  const grow = () => {
    let text = SEED;
    const lengths: number[] = [];
    for (let k = 1; k <= STEPS; k += 1) {
      const before = sitesOf(text);
      const id = holeSiteId(stepName(k));
      const spliced = spliceHoleBody(text, before.table, id, body(k));
      expect(spliced, `step ${k}`).toBeDefined();
      const after = sitesOf(spliced!.text);
      expect(after.diagnostics, `step ${k}`).toEqual([]);
      expect(
        checkSiteStability(
          before.table,
          after.table,
          id,
          spliced!.insertedAtLine,
          spliced!.insertedLines,
        ),
        `step ${k}`,
      ).toEqual({ ok: true });
      const all = [...after.table.asks, ...after.table.actors, ...after.table.holes].map(
        (s) => s.id,
      );
      lengths.push(Math.max(...all.map((sid) => sid.length)));
      text = spliced!.text;
    }
    return { lengths, text };
  };

  it("keeps 20 nested fills stable with bounded ids and their enclosing fill identity", () => {
    const { lengths, text } = grow();
    // The longest id is the `hole#xxxxxxxx/actor#1` category: 21 characters, regardless of depth.
    expect(new Set(lengths)).toEqual(new Set([lengths[0]]));
    expect(lengths[0]).toBeLessThanOrEqual(24);
    const analyzed = analyzeWorkflowScript(text);
    expect(analyzed.ok).toBe(true);
    // The names of each step remain in the stage table: Solitaire step names do not disappear from the sidebar.
    const names = collectPhaseNames(analyzed.flow).phaseNames;
    for (let k = 1; k <= STEPS; k += 1) expect(names).toContain(stepName(k));
    expect(collectPhaseNames(analyzed.flow).holes).toEqual([]);

    // The same twenty-level completion simultaneously verifies the ID stability and parent blank identity to avoid duplication of the entire compilation chain.
    const { table } = sitesOf(text);
    for (let k = 2; k <= STEPS; k += 1) {
      const hole = table.holes.find((h) => h.id === holeSiteId(stepName(k)));
      expect(hole?.fill, `step ${k}`).toBe(holeSiteId(stepName(k - 1)));
    }
    expect(table.holes.find((h) => h.id === holeSiteId(stepName(1)))?.fill).toBeUndefined();
    // The site with the innermost function body only carries its own prefix, leaving the innermost layer blank.
    const lowered = lowerWorkflowScript(text).lowered!;
    expect(lowered.siteIds).toContain(`${holeSiteId(stepName(19))}/ask#1`);
    expect(Object.keys(lowered.holeBodies)).toHaveLength(STEPS);
  });
});
