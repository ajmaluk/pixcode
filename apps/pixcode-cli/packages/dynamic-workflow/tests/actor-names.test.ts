import { describe, expect, it } from "vitest";
import { analyzeWorkflowScript } from "../src/index.js";
import { DUPLICATE_ACTOR_NAME_CODE, FANOUT_ACTOR_NAME_CODE } from "../src/analysis/actor-names.js";

// Compile-time courtesy diagnostics for literal actor names (from docs/execution-engine.md
// "Named Uniqueness (Engine)" line). The main entrance of the rule is at runtime (DuplicateActorName of engine createActor);
// This pass only looks at literals, so it only allows false negatives and no false positives - every "legal" use case is an assertion of the latter.

/** Only duplicate names are used for diagnosis (the script itself must be typechecked clean, otherwise analyze will not be able to make this trip at all). */
function duplicates(scriptText: string) {
  const result = analyzeWorkflowScript(scriptText);
  const hits = result.diagnostics.filter((d) => d.code === DUPLICATE_ACTOR_NAME_CODE);
  return { hits, result };
}

/** Only take fan-out static name diagnostics (clause 2, single code - see top of actor-names.ts). */
function fanOutNames(scriptText: string) {
  const result = analyzeWorkflowScript(scriptText);
  const hits = result.diagnostics.filter((d) => d.code === FANOUT_ACTOR_NAME_CODE);
  return { hits, result };
}

/** Assertion of clean script: no duplicate name diagnosis, and the entire analysis passes (the picture is output as usual). */
function expectClean(scriptText: string): void {
  const { result } = duplicates(scriptText);
  expect(result.diagnostics).toEqual([]);
  expect(result.ok).toBe(true);
}

describe("duplicate actor names (compile-time courtesy)", () => {
  it("flags two literal name arguments that are the same string, on the later site", () => {
    const { hits, result } = duplicates(
      `const a = agent("planner");\nconst b = agent("planner");\nreturn 1;`,
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]?.line).toBe(2);
    expect(hits[0]?.message).toContain('"planner"');
    // Diagnosis is the same as world.run / phase: the script cannot be submitted and the graph is not produced.
    expect(result.ok).toBe(false);
    expect(result.graph).toBeUndefined();
  });

  it("reads through an object-literal persona to the name argument", () => {
    // Today `AgentPersona` **does not declare** name (facade dts), so the persona that the script can write never has a name,
    // Valid names always come from the name argument. The collector still processes persona according to the rules of normalizePersona (see the following two
    // Skip use case) - that's to stay in sync with runtime valid name definitions, not to trigger today.
    const { hits } = duplicates(
      `const a = agent("planner", { system: "You plan first." });\n` +
        `const b = agent("planner", { system: "You plan." });\n` +
        `return 1;`,
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]?.line).toBe(2);
  });

  it("takes a string persona as a system prompt, not a name", () => {
    // The valid name of agent(name, "You plan.") is still the name argument - two places with the same name are still the same name.
    const { hits } = duplicates(
      `const a = agent("planner", "You plan.");\n` +
        `const b = agent("planner", "You also plan.");\n` +
        `return 1;`,
    );
    expect(hits).toHaveLength(1);
  });

  it("reports each later repetition of a name", () => {
    const { hits } = duplicates(
      `const a = agent("w");\nconst b = agent("w");\nconst c = agent("w");\nreturn 1;`,
    );
    expect(hits.map((d) => d.line)).toEqual([2, 3]);
  });

  it("leaves anonymous actors alone, however many", () => {
    // Anonymous is legal (not checked during runtime). Note that the site table will record the binding name as a **display label** into site.name.
    // So this article also pins "The diagnosis reads the actual parameter, not the label" - otherwise the following two are called "a"/"b"
    // Anonymous actors can be accidentally killed.
    expectClean(`const a = agent();\nconst b = agent();\nreturn 1;`);
  });

  it("leaves empty names alone (empty is anonymous, matching the engine)", () => {
    expectClean(`const a = agent("");\nconst b = agent("");\nreturn 1;`);
  });

  it("leaves distinct names alone", () => {
    expectClean(`const a = agent("planner");\nconst b = agent("reviewer");\nreturn 1;`);
  });

  it("skips dynamic names — the runtime check is the real gate", () => {
    // Template holes, identifiers, and the same site in a loop: Static cannot be determined, and they are all allowed, and the engine runtime will take care of them.
    expectClean(
      `const workers = [1, 2, 3].map((i) => agent(\`worker-\${i}\`));\n` +
        `const n = "planner";\nconst p = agent(n);\nconst q = agent(n);\n` +
        `return workers.length;`,
    );
  });

  it("skips a persona with a computed key (the key itself could be `name`)", () => {
    // Computing the key must make the entire site give up, rather than "skip this attribute and fall back to the name argument" - the latter is a guess,
    // Guessing in the wrong direction happens to be a false positive.
    expectClean(
      `const a = agent("w", { ["system"]: "You work." });\n` +
        `const b = agent("w", { ["system"]: "You work." });\n` +
        `return 1;`,
    );
  });

  it("skips a template-with-holes persona (it is a runtime string, not a literal)", () => {
    expectClean(
      `const role = "planner";\n` +
        `const a = agent("w", \`You are the \${role}.\`);\n` +
        `const b = agent("w", \`You are the \${role}.\`);\n` +
        `return 1;`,
    );
  });

  it("skips dynamic names inside a fan-out too (per-element names are the fix, not a violation)", () => {
    expectClean(
      `const paths = await files.glob("src/**/*.ts");\n` +
        `const notes = await Promise.all(paths.map((p) => agent(\`reviewer-\${p}\`).ask<string>(\`Review \${p}\`)));\n` +
        `return notes.length;`,
    );
  });

  it("skips a spread persona and a non-literal persona (either could carry a name)", () => {
    // Conservative rather than smart: `AgentPersona` has no name today, but the collector does not take the current status of the facade as a premise -
    // Once it grows a name, "determine by name argument" will become a **false positive** for a renamed actor, and a false positive
    // Will block legitimate scripts. There is no price for missing a negative report (the engine is running at all costs), so if you don’t see through it, let it go.
    expectClean(
      `const base = { system: "You work." };\n` +
        `const a = agent("w", { ...base });\nconst b = agent("w", base);\nreturn 1;`,
    );
  });
});

// The second clause: the static name in the fan-out body. One site, N actors, the same name - inevitable during runtime
// DuplicateActorName. This **deliberate** may be a false positive (the collection of `.map` may have only one element), for the reason, see
// src/analysis/actor-names.ts Top: Fixing is free, while silence costs a whole run.
describe("static actor names inside a fan-out (compile-time)", () => {
  it("flags a literal name inside an array-method fan-out, without withholding the graph", () => {
    const { hits, result } = fanOutNames(
      `const paths = await files.glob("src/**/*.ts");\n` +
        `const verdicts = await Promise.all(paths.map((p) => agent("reviewer").ask<string>(\`Review \${p}\`)));\n` +
        `return verdicts.length;`,
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]?.line).toBe(2);
    expect(hits[0]?.message).toContain("fan-out");
    expect(hits[0]?.message).toContain('"reviewer"');
    // Submission is blocked (ok:false), but the image is output as usual - this article says that the script will fail when running, not
    // "This code cannot be analyzed", and the author needs to look at the picture to know which fan-out it is (see analyze.ts).
    expect(result.ok).toBe(false);
    expect(result.graph).toBeDefined();
    expect(result.causality).toBeDefined();
  });

  it("flags a literal name inside a for...of body", () => {
    const { hits } = fanOutNames(
      `const items = ["a", "b"];\nconst out: string[] = [];\n` +
        `for (const item of items) {\n  const w = agent("worker");\n  out.push(await w.ask<string>(\`Do \${item}\`));\n}\n` +
        `return out;`,
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]?.line).toBe(4);
  });

  it("still withholds the graph when a blocking clause fires alongside it", () => {
    // 9005 and 9006 are present at the same time: 9005 is the one that deducts pictures, and the entire analysis still does not produce pictures.
    const { result } = fanOutNames(
      `const paths = await files.glob("src/**/*.ts");\n` +
        `const verdicts = await Promise.all(paths.map((p) => agent("reviewer").ask<string>(\`Review \${p}\`)));\n` +
        `const a = agent("dup");\nconst b = agent("dup");\n` +
        `return [verdicts.length, await a.ask<string>("x"), await b.ask<string>("y")];`,
    );
    expect(result.ok).toBe(false);
    expect(result.graph).toBeUndefined();
  });

  it("leaves an anonymous actor inside a fan-out alone", () => {
    expectClean(
      `const paths = await files.glob("src/**/*.ts");\n` +
        `const verdicts = await Promise.all(paths.map((p) => agent().ask<string>(\`Review \${p}\`)));\n` +
        `return verdicts.length;`,
    );
  });

  it("leaves a literal name outside any fan-out alone (single site = runtime's business)", () => {
    expectClean(
      `const reviewer = agent("reviewer");\nreturn await reviewer.ask<string>("Review.");`,
    );
  });

  it("reports one diagnostic per site, preferring the fan-out clause over the duplicate one", () => {
    // The same name appears repeatedly both inside and outside the fan-out: the fan-out site reports 9006, and the outside one presses as usual.
    // 9005 report - one for each of the two sites, no overlap.
    const script =
      `const paths = await files.glob("src/**/*.ts");\n` +
      `const verdicts = await Promise.all(paths.map((p) => agent("reviewer").ask<string>(\`Review \${p}\`)));\n` +
      `const late = agent("reviewer");\n` +
      `return [verdicts.length, await late.ask<string>("Again?")];`;
    expect(fanOutNames(script).hits.map((d) => d.line)).toEqual([2]);
    expect(duplicates(script).hits.map((d) => d.line)).toEqual([3]);
  });
});
