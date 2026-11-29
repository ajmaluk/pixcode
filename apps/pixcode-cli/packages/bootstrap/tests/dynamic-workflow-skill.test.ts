// ============================================================
// bundled-skills: builtin /workflow command + dynamic-workflows skill tripwire
// ============================================================
// For the contract, see docs/dynamic-workflow/authoring.md "The `/workflow` command and the skill".
//
// This set of assertions maintains one thing: **The skill text is synchronized with the facade, and the facade only appears once**. From 2026-09-21 facade
// .d.ts is no longer resent with each request of CreateWorkflow's description (that's ~4.4k tokens), but is instead embedded verbatim in SKILL.md
// In the tag block of §16.2, the skill gate on resolveInput ensures that the model is read before writing the script. Text outside the marked block may not be copied.
// Any signature - the second copy is bound to drift. So here (1) the pinned tag block is verbatim equal to FACADE_DTS, (2) from
// FACADE_DTS derives the set of members allowed for the text - once the facade is changed, this file will become red instead of letting the text rot silently.
//
// There is also a negative assertion: another set of common Workflow tool APIs (pipeline/parallel/
// budget.total…) is similar in appearance but different from this facade. Once its vocabulary leaks into the text, the model will write a script that cannot be compiled, and the diagnostic information
// It points to "non-existent identifier" rather than "you are using the wrong API", which is extremely difficult to check yourself. `phase` is the only one removed from this list:
// dwf I have it myself `phase("name")` Stage annotation (docs/dynamic-workflow/presentation.md),blacklist
// Therefore, it becomes a false positive, and the "marker form" positive assertion takes over.
//
// Starting from 2026-09-21, commands and skills are no longer released with the pixcode-guide plug-in: the commands are compiled into the CLI (builtin-workflow-command.ts),
// Skills go into packages/bundled-skills (bundled-skills.ts). Once the plug-in is uninstalled/deactivated, the entire entrance disappears.
// This closes; this document pins the new addresses of both assets.

import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createNodeSkillAdapter } from "@pixcode/adapters/skills";
import type { SkillRoot } from "@pixcode/contracts";
import { analyzeWorkflowScript, compileWorkflowScript, FACADE_DTS } from "@pixcode/dynamic-workflow";
import { describe, expect, it } from "vitest";
import {
  BUNDLED_SKILL_PACK_REQUIRED_PATHS,
  DYNAMIC_WORKFLOW_SKILL_NAME,
  resolveBundledSkillRoots,
} from "../src/app/bundled-skills.js";
import { collectDynamicWorkflowDisabledSkillPaths } from "../src/app/dynamic-workflow-gate.js";
import {
  resolvePixCodeBuiltinPromptCommand,
  resolvePixCodeBuiltinPromptCommandInvocation,
} from "../src/builtin-prompt-command.js";
import {
  BUILTIN_WORKFLOW_COMMAND,
  BUILTIN_WORKFLOW_COMMAND_NAME,
  expandBuiltinWorkflowCommandPrompt,
} from "../src/builtin-workflow-command.js";

const PACKAGES_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PACK_ROOT = join(PACKAGES_ROOT, "bundled-skills");
const SKILL_NAME = DYNAMIC_WORKFLOW_SKILL_NAME;
const SKILL_DIR = join(PACK_ROOT, "skills", SKILL_NAME);
/** pixcode-guide is still an ordinary plug-in skill root: used to prove that grayscale doors will not connect to skills outside of the skill pack. */
const GUIDE_PLUGIN_SKILLS_ROOT = join(PACKAGES_ROOT, "pixcode-guide-plugin", "skills");

/** Three-piece skill text set: SKILL.md is resident, and the other two copies are read by the model on demand. */
const SKILL_FILES = ["SKILL.md", "patterns.md", "examples.md"] as const;

/** adapters/src/skills/index.ts:20 - If it is too long, the skill will be discarded directly. It is not a warning. */
const MAX_DESCRIPTION_LENGTH = 1024;
/** core/src/context/sections/skills.ts:10 - Only this many characters are exposed for each description in the session list. */
const LISTING_DESCRIPTION_CHARS = 250;
/**
 * WORKFLOW_SKILL_MAX_BYTES in core/src/tool/handlers/skill.ts - the upper limit specific to this skill (the rest of the skills are
 * 100,000). To exceed would be to truncate, and what would be truncated would be the covenant of §16.
 */
const SKILL_TOOL_MAX_BYTES = 200_000;
/** Embed the tag block of FACADE_DTS verbatim in SKILL.md §16.2. */
const FACADE_BLOCK_START = "<!-- facade-dts:start -->";
const FACADE_BLOCK_END = "<!-- facade-dts:end -->";
const FACADE_BLOCK_PATTERN = /<!-- facade-dts:start -->[\s\S]*?<!-- facade-dts:end -->/g;

/** Negative assertions (declare/phase form/foreign words) look at the text, not the ambient statement. */
function stripFacadeBlock(text: string): string {
  return text.replace(FACADE_BLOCK_PATTERN, "");
}

async function readSkillFile(name: string): Promise<string> {
  return readFile(join(SKILL_DIR, name), "utf8");
}

async function readAllContent(): Promise<{ name: string; text: string }[]> {
  const skills = await Promise.all(
    SKILL_FILES.map(async (name) => ({ name, text: stripFacadeBlock(await readSkillFile(name)) })),
  );
  return [...skills, { name: "builtin /workflow", text: BUILTIN_WORKFLOW_COMMAND.content }];
}

/** Extract flat frontmatter wrapped in `---`; parse rules align adapters' parseFlatYaml (only top-level scalars are recognized). */
function parseFlatFrontmatter(text: string): Record<string, string> {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== "---") return {};
  const end = lines.indexOf("---", 1);
  if (end === -1) return {};
  const entries: Record<string, string> = {};
  for (const line of lines.slice(1, end)) {
    if (/^\s/.test(line)) continue;
    const separator = line.indexOf(":");
    if (separator === -1) continue;
    const key = line.slice(0, separator).trim();
    const raw = line.slice(separator + 1).trim();
    entries[key] = raw.replace(/^"(.*)"$/s, "$1").replace(/^'(.*)'$/s, "$1");
  }
  return entries;
}

describe("builtin /workflow command", () => {
  it("declares the skill it depends on and passes the user's request through", () => {
    // skills: will cause the formatCommandSkillInstructions of contracts to generate "call the Skill tool first" pre-instructions.
    // If you write the wrong name, no error will be reported, but the skill loading will be lost silently - so pinning it equals the skill directory name.
    expect(BUILTIN_WORKFLOW_COMMAND.metadata.name).toBe(BUILTIN_WORKFLOW_COMMAND_NAME);
    expect(BUILTIN_WORKFLOW_COMMAND.metadata.skills).toEqual([SKILL_NAME]);
    expect(BUILTIN_WORKFLOW_COMMAND.metadata.description).toBeTruthy();
    expect(BUILTIN_WORKFLOW_COMMAND.metadata.argumentHint).toBeTruthy();

    // When there is no $ARGUMENTS, expandCustomCommandTemplate will append the parameters into the "User arguments:" tail block.
    // The location is not controlled; the body of the command determines where the user request falls.
    expect(BUILTIN_WORKFLOW_COMMAND.content).toContain("$ARGUMENTS");

    const prompt = expandBuiltinWorkflowCommandPrompt("ship the release");
    expect(prompt).toContain(`Required skills: \`${SKILL_NAME}\`.`);
    expect(prompt).toContain(`call the Skill tool for \`${SKILL_NAME}\``);
    expect(prompt).toContain("ship the release");
    expect(prompt).toContain("`CreateWorkflow`");
    expect(prompt).not.toContain("$ARGUMENTS");
  });

  it("expands through the builtin prompt resolver, and not while the gray gate is off", () => {
    // DWG-03: It has been removed from the directory side, but the user can still enter the command name by hand, and the two paths must give the same conclusion.
    expect(resolvePixCodeBuiltinPromptCommand("/workflow ship it")).toContain("ship it");
    expect(
      resolvePixCodeBuiltinPromptCommand("/workflow ship it", { dynamicWorkflowEnabled: true }),
    ).toContain("ship it");
    expect(
      resolvePixCodeBuiltinPromptCommand("/workflow ship it", { dynamicWorkflowEnabled: false }),
    ).toBe(undefined);
    // Expand without parameters: the model will ask the user for tasks based on skills, instead of treating "/workflow" as ordinary text.
    expect(resolvePixCodeBuiltinPromptCommand("/workflow")).toContain("Required skills");
    expect(resolvePixCodeBuiltinPromptCommand("please /workflow now")).toBe(undefined);
  });

  // launch.md "On demand: activation": The assembly layer needs to know which command is being expanded before it can be activated on `/workflow`.
  it("invocation form with command name", () => {
    expect(resolvePixCodeBuiltinPromptCommandInvocation("/workflow ship it")).toMatchObject({
      name: BUILTIN_WORKFLOW_COMMAND_NAME,
    });
    expect(resolvePixCodeBuiltinPromptCommandInvocation("/WORKFLOW ship it")?.name).toBe(
      BUILTIN_WORKFLOW_COMMAND_NAME,
    );
    expect(resolvePixCodeBuiltinPromptCommandInvocation("/init")?.name).toBe("init");
    expect(
      resolvePixCodeBuiltinPromptCommandInvocation("/workflow x", { dynamicWorkflowEnabled: false }),
    ).toBeUndefined();
    expect(resolvePixCodeBuiltinPromptCommandInvocation("/unknown")).toBeUndefined();
  });
});

describe("bundled dynamic-workflows skill", () => {
  it("loads: name matches the directory, description fits the loader's cap", async () => {
    const frontmatter = parseFlatFrontmatter(await readSkillFile("SKILL.md"));

    expect(frontmatter.name).toBe(SKILL_NAME);
    expect(frontmatter.description).toBeTruthy();
    expect(frontmatter.description.length).toBeLessThan(MAX_DESCRIPTION_LENGTH);

    // Automatic triggering can only see the first 250 characters, so the trigger word must be preceded - and it must be the proper name of CreateWorkflow.
    // It cannot be a generic "multi-agent": the latter will drag the model into the workflow when Agent tools are the answer.
    expect(frontmatter.description.slice(0, LISTING_DESCRIPTION_CHARS)).toContain("CreateWorkflow");
  });

  it("ships every file the pack contract pins, and the pack pins every file shipped", async () => {
    const contents = await Promise.all(SKILL_FILES.map((name) => readSkillFile(name)));
    for (const text of contents) expect(text.length).toBeGreaterThan(0);

    // Bidirectional alignment: every file in the skills directory is a required asset (bundled-skills.ts will reject the entire package if one is missing),
    // Files that no longer exist must not remain in the contract (otherwise the stage/SEA build will never fail).
    const pinned = new Set(BUNDLED_SKILL_PACK_REQUIRED_PATHS);
    for (const name of SKILL_FILES) expect(pinned).toContain(`skills/${SKILL_NAME}/${name}`);
    expect(pinned.size).toBe(SKILL_FILES.length);
  });

  it("embeds the facade verbatim, once, and stays under the Skill tool's byte cap", async () => {
    const skill = await readSkillFile("SKILL.md");
    // docs/dynamic-workflow/authoring.md "The authoring surface": The marked block is the same constant that the compiler eats.
    // Verbatim equality - the contract read by the model cannot drift away from something that can be compiled.
    const block = `${FACADE_BLOCK_START}\n\`\`\`ts\n${FACADE_DTS.trim()}\n\`\`\`\n${FACADE_BLOCK_END}`;
    expect(skill.split(block)).toHaveLength(2);
    expect(skill.match(FACADE_BLOCK_PATTERN)).toHaveLength(1);
    // Skill is the text returned by the Skill tool in one go; if it exceeds the upper limit, it will be truncated from the tail, and §16 is at the tail.
    expect(Buffer.byteLength(skill, "utf8")).toBeLessThan(SKILL_TOOL_MAX_BYTES);
  });

  it("carries the contract the tool descriptions used to carry", async () => {
    // After the description is shortened, these sentences only live here (core/tests/workflow-routing-hints.test.ts pins the description side).
    const skill = await readSkillFile("SKILL.md");
    expect(skill).toContain("## 16. Tool reference");
    expect(skill).toContain("refuses\nto run until this skill has been loaded");
    expect(skill).toContain("**Three sources; pass exactly one.**");
    expect(skill).toContain(
      "Running a saved workflow\n  is the one call that does not need this skill loaded",
    );
    expect(skill).toContain("`max_concurrency`");
    expect(skill).toContain("`subagent_model`");
    expect(skill).toContain("do not imitate it");
    expect(skill).toContain("Never use the `declare` modifier");
    expect(skill).toContain("`noUncheckedIndexedAccess` off");
    expect(skill).toContain("needs no guard");
    expect(skill).toContain("No `export` statements");
    expect(skill).toContain("No `import` statements");
    expect(skill).toContain("compile-time string\n  literal");
    expect(skill).toContain("standalone\n  statement");
    expect(skill).toContain("Two markers\n  with the same name are one phase");
    expect(skill).toContain("unique within the\n  run");
    expect(skill).toContain("Model-side errors never reach the script");
    expect(skill).toContain("`ContextLimit`");
    expect(skill).toContain("Never put the same content in both");
    expect(skill).toContain("never\n  paste the script a second time");
    expect(skill).toContain("### 16.4 `AmendWorkflow`");
    expect(skill).toContain("`script_unchanged`");
    // The inheritance rules are in a fixed order: script first (neither source field is given), concurrency, subagent model; the sentence of in-place concurrency adjustment is closely related to concurrency.
    // Field (docs/dynamic-workflow/launch.md "What the model is told", carried by skills starting from 2026-09-21).
    const amend = skill.slice(skill.indexOf("### 16.4 `AmendWorkflow`"), skill.indexOf("### 16.5"));
    const keptScript = amend.indexOf("Omit both to keep the predecessor's script");
    const limit = amend.indexOf("- `max_concurrency`: omit to keep the predecessor's limit");
    const inPlace = amend.indexOf("retunes that run in place");
    const model = amend.indexOf("- `subagent_model`: omit to keep the predecessor's choice");
    expect(keptScript).toBeGreaterThan(-1);
    expect(keptScript).toBeLessThan(limit);
    expect(limit).toBeLessThan(inPlace);
    expect(inPlace).toBeLessThan(model);
    expect(amend).toContain("`path` or `script`, never both. `path` is the usual form");
    expect(skill).toContain("picks that\nask up where it left off");
    // The precise rules for caching (docs/dynamic-workflow/launch.md "What the model is told"): After writing the workspace for the first time, only
    // The ask of the subagent that has been read/run is converted to real running, and the ask that only answers continues to hit. §13 once said that "everything will run after that", which is the same as
    // The description is contradictory; the description of the shortened skill is the only source, and the two places must have the same term.
    expect(skill).toContain("**How the cache works.**");
    expect(skill).toContain("Asks that only\nanswered keep settling from the cache");
    expect(skill).not.toContain(
      "every ask to any subagent runs live even if its text is unchanged",
    );
    expect(skill).toContain("### 16.5 `SaveWorkflow`");
    expect(skill).toContain("Never unsolicited");
    expect(skill).toContain("`script_path`");
    expect(skill).toContain("### 16.6 `EvalWorkflowSnippet`");
    expect(skill).toContain("do not exist here and\n  fail typechecking");
  });

  it("never restates the facade outside its marked block", async () => {
    for (const { name, text } of await readAllContent()) {
      // mark block (§16.2) is the only ambient Claim source. appears again in the text `declare ` It means that I copied a copy of my signature and brought it in.
      // It also means that the model will see two copies, and one of them will drift.
      expect(text, name).not.toMatch(/\bdeclare\s/);
      // RULES has banned these three; the examples shown are demonstrating violations.
      expect(text, name).not.toMatch(/^\s*import\s/m);
      expect(text, name).not.toMatch(/^\s*export\s/m);
    }
  });

  it("mentions only facade members that actually exist", async () => {
    for (const { name, text } of await readAllContent()) {
      for (const [, container, member] of text.matchAll(
        // artifact is added to the scanning surface: there are four in the product member name (file/markdown/chart/table/metrics/board)
        // It is an ordinary English word, and a wrong letter in the text will not be as conspicuous as `glob`. `artifact.*` This kind of prose writing
        // There is no match (`*` is not the first character of the identifier), so only true calls will be checked.
        /\b(artifact|files|git|world)\.([A-Za-z_$][\w$]*)/g,
      )) {
        expect(FACADE_DTS, `${name}: ${container}.${member}`).toContain(`${member}(`);
      }
    }
  });

  it("teaches world.run and the EvalWorkflowSnippet pre-flight (amendment 1)", async () => {
    // docs/dynamic-workflow/authoring.md "The skill": deterministic gating returns to world.run, fragment preflight returns
    // EvalWorkflowSnippet. If any part of the text is missing, the guidance will silently collapse back to "all effects are outsourced to actors."
    const skill = await readSkillFile("SKILL.md");
    expect(skill).toContain("world.run");
    expect(skill).toContain("EvalWorkflowSnippet");
    const patterns = await readSkillFile("patterns.md");
    expect(patterns).toContain("world.run");
  });

  // docs/dynamic-workflow/authoring.md "The guidance". The product is the only channel run gives to the user, and
  // The facade only gives signatures: without writing §9, the model will continue to leave the pdf generated by the subagent in the workspace, or the same paragraph
  // Markdown stuffs both return and product. The three positive assertions pin the judgment basis of the three types of members respectively.
  it("teaches artifact delivery: file, markdown and the report-fed dashboard (amendment 6)", async () => {
    const skill = await readSkillFile("SKILL.md");
    expect(skill).toContain("**Deliver artifacts.**");
    expect(skill).toContain('report(item, "perf")');
    expect(skill).toContain("compile-time string literals");
    // Rejection is acceptable, and the moment of rejection is the time to hand the gap back to the subagent—the only control flow teaching point in the product family.
    expect(skill).toContain("reject catchably");
  });

  it("teaches no persona knob: neither a tool profile nor a model tier (amendments 7–8)", async () => {
    // docs/dynamic-workflow/authoring.md: `tools` and model files have been retired. If any one of them appears in the skill text,
    // It is to teach a member who cannot compile; the "read-only" statement is also banned - each sub-agent has a complete working tool set,
    // Not changing the file is what ask says, not what the gear guarantees. Starting from 2026-09-26 persona can name a **specific** model
    // ("Choosing a model per subagent"), so `model:` itself is legal, and only the positional words are banned.
    for (const { name, text } of await readAllContent()) {
      expect(text, `${name}: persona tools`).not.toMatch(/\btools:\s*"/);
      expect(text, `${name}: persona model tier`).not.toMatch(
        /\bmodel:\s*"(lite|main|fast|strong)"/,
      );
      // `"none"` is not in the table: `let feedback = "none"` Such ordinary strings are legal examples.
      expect(text, `${name}: tool profile vocabulary`).not.toMatch(
        /ToolProfile|"readonly"|read-only subagent/,
      );
    }
  });

  // docs/dynamic-workflow/authoring.md "The skill": The pipeline is the default posture - as soon as each item is completed, it enters the next stage.
  // Only the places where all entries are needed in the next step are completed. Before 2026-09-30, §7 was titled "Only join when the entire data needs to be joined".
  // It reads like "set up fewer barriers" rather than "default pipeline"; the script written by the model has one barrier per stage.
  it("teaches pipelining as the default and a join as the exception", async () => {
    const skill = await readSkillFile("SKILL.md");
    expect(skill).toContain(
      "## 7. Pipeline by default; join only where the next step needs every item",
    );
    expect(skill).toContain("each item moves on the moment it is ready");
    expect(skill).toContain("**Decide, at every hand-off, how an item leaves its stage:**");
    expect(skill).toContain("a join, with a comment saying what needs every item");
    // §2 lists it as one of the topology decisions, §3 lists it as a pre-commit self-check.
    expect(skill).toContain("**Where each item goes next.**");
    expect(skill).toContain("at every `Promise.all`\nask whether the next step needs every item");
    const patterns = await readSkillFile("patterns.md");
    expect(patterns).toContain("**Start with the pipeline shapes.**");
    expect(patterns).toContain("## 6. Staged handoff with typed results");
    // The routing model (#13) used to be two barriers: first triage all, then answer all. Triage and response are one-to-one, so they are linked together.
    expect(patterns).not.toContain('phase("Decide which model each question needs")');
    expect(patterns).toContain(
      'phase("Route each question to the model it needs and answer it there")',
    );
  });

  // docs/dynamic-workflow/authoring.md "Choosing a model per subagent": two writing methods, one routing mode,
  // The skill text and patterns.md are pinned in one place each; the routing script itself contains `<!-- compile -->`, which is verified by the following compiler guard.
  it("teaches the per-subagent model: a literal, a model() table, and routing by a typed key", async () => {
    const skill = await readSkillFile("SKILL.md");
    expect(skill).toContain("**Per-subagent model**");
    expect(skill).toContain('agent("judge", { model: "GLM-5.3-Flash" })');
    expect(skill).toContain("`ListModels`");
    expect(skill).toContain("(`patterns.md` #13)");
    const patterns = await readSkillFile("patterns.md");
    expect(patterns).toContain("## 13. Model routing");
    expect(patterns).toContain("model: MODELS[route.tier]");
  });

  it("does not leak the other Workflow API's vocabulary", async () => {
    // These identifiers belong to another set of Workflow tool APIs, not to this facade. The consequence of leakage is that the script cannot be compiled.
    // The diagnosis will only say "pipeline not found", which sounds like the facade is missing a function, not like "you misremembered which API it is."
    const foreign = [
      /\bpipeline\(/,
      /\bparallel\(/,
      // The deleted run-level `budget` global (remainingTokens / remainingNodes) should not read the same as another set of APIs.
      // Appear. persona's `budget: { webSearch }` (authoring.md "A subagent's search budget") is legal
      // Writing methods, so only these pronunciations are banned, and the entire word is no longer banned.
      /\bbudget\s*\(/,
      /\bbudget\.remaining/,
      /\bremaining(Tokens|Nodes)\b/,
      /\bdeclare const budget\b/,
      /\bagentType\b/,
      /\bisolation:/,
      /\beffort:/,
      /\bschema:/,
    ];
    for (const { name, text } of await readAllContent()) {
      for (const pattern of foreign) {
        expect(text, `${name}: ${String(pattern)}`).not.toMatch(pattern);
      }
    }
  });

  it("uses phase() in the dwf marker form, never the other Workflow API's", async () => {
    // `phase(` was once in the foreign list above (both sets of APIs have phase). After dwf added the phase annotation, it became
    // For true facade members, the blacklist becomes a false positive, blocking the only group teaching surface. Change to positive assertion: when it appears
    // must be marker form `phase("literal")`. two sets API The calling shapes are almost identical, so the real discriminability
    // Elsewhere - the same set of foreign items (pipeline/parallel/schema:...) is still there, and the following compilation guard will make
    // Any non-dwf phase usage blows up on real compilers.
    for (const { name, text } of await readAllContent()) {
      for (const [call] of text.matchAll(/\bphase\([^)]*\)/g)) {
        expect(call, `${name}: ${call}`).toMatch(/^phase\("[^"]+"\)$/);
      }
    }
  });

  // docs/dynamic-workflow/authoring.md "The skill": The door should be of the same standard as the acceptance criteria of the task - first take inventory of the warehouse
  // Check the surface, the fastest layer drives the loop, and the strongest layer determines the exit; the example itself can no longer be a weak gate (§8 only gate cargo test,
  // examples #4 Use `lake env lean` as a real checker).
  it("teaches gate adequacy: survey the repository's checks, strongest tier decides the exit", async () => {
    const skill = await readSkillFile("SKILL.md");
    expect(skill).toContain("**Choose the gate before you write it.**");
    expect(skill).toContain("**Gate at the task's scale.**");
    expect(skill).toContain("Run the end-to-end suite once before handing over");
    // Optimization cycle of §8: Single test drive round, benchmark determines the winner, instead of measuring the baseline and never measuring again.
    expect(skill).toContain('phase("Measure whether it is actually faster")');
    expect(skill).not.toContain('phase("Verify it actually works")');

    const patterns = await readSkillFile("patterns.md");
    expect(patterns).toContain('!check.stderr.includes("sorry")');
    expect(patterns).toContain("Build the whole project once before handing over");

    const examples = await readSkillFile("examples.md");
    expect(examples).toContain("Run the whole test suite once over the migrated tree");
    expect(examples).toContain("Build the whole project with the new proof");
    expect(examples).toContain("Run the property tests for real");
  });

  // docs/dynamic-workflow/authoring.md "The skill": Explicit workflow requests are taken by default, and discovery must be independently confirmed
  // Those who are not confirmed will retain the label, and the final return value will be in the form of a report. All three are text guards to prevent rebalancing from being erased by the next polish.
  it("teaches verify-before-report, the unconfirmed label, and the report shape", async () => {
    const skill = await readSkillFile("SKILL.md");
    expect(skill).toContain("## The bar: first-class, expert-level work");
    expect(skill).toContain("## 3. Fresh eyes");
    expect(skill).toContain("Ask for failures, not approval.");
    expect(skill).toContain("An explicit workflow request is a request for depth");
    expect(skill).toContain(
      "**Verify before you report, in proportion to what a wrong claim costs.**",
    );
    expect(skill).toContain("`unconfirmed`");
    expect(skill).toContain("interface WorkflowReport");
    expect(skill).toContain("notCovered");
    expect(skill).not.toContain("not to your ambition");

    const patterns = await readSkillFile("patterns.md");
    expect(patterns).toContain("confirmer-");
    const examples = await readSkillFile("examples.md");
    expect(examples).toContain("conclusion:");
    expect(examples).toContain("notCovered:");
  });

  // docs/dynamic-workflow/authoring.md "The skill": Verification is proportional to the cost, and the stages are streamlined.
  // Instead of blocking Promise.all all the time, when an error is found in the script, it will be stopped and revised on the spot. All three were behaviors taught by Skill himself.
  //(72 runs on this machine: 0 scripts in sequence, 37 with full barriers before the verification phase, 0 canceled precursor revisions),
  // So I pinned both the new statement and the old example (review all documents first, then confirm all findings) and never come back.
  it("teaches proportional verification, per-item streaming, and mid-run repair (amendment 10)", async () => {
    const skill = await readSkillFile("SKILL.md");
    // Starting from 2026-09-30, §7 is based on the "Default Pipeline" topic (see the previous use case); it lives in the **Chaining.** section according to the concatenation rules.
    expect(skill).toContain("**Chaining.** When two stages map one to one");
    expect(skill).toContain("**Not inside a concurrent fan-out callback.**");
    expect(skill).toContain("Three things that look like verification and are waste.");
    expect(skill).toContain("**Repair a run while it is still going.**");
    expect(skill).toContain("`Promise.allSettled`");
    // The complete example (from 2026-09-21 in examples.md §5) is organized step by step: the validators chain after the review of their respective files, with names and paths.
    // and sequence numbers; the old barrier stage names no longer appear. SKILL.md §11 Just a guide.
    expect(skill).toContain("## 11. A complete example");
    expect(skill).toContain("`${PIXCODE_SKILL_DIR}/examples.md` §5");
    const movedExample = await readSkillFile("examples.md");
    expect(movedExample).toContain("## 5. Changed-file review with confirmation as reviews land");
    expect(movedExample).toContain("confirmer-${p}-${index}");
    expect(movedExample).not.toContain(
      'phase("Confirm each kept finding independently and report it")',
    );
    // The outdated cache closing statement (tool stall 2026-09-12 retired) may not be returned.
    for (const { name, text } of await readAllContent()) {
      expect(text, name).not.toMatch(/first subagent with tools/i);
    }

    const patterns = await readSkillFile("patterns.md");
    expect(patterns).toContain("## 10. Per-item pipeline");
    expect(patterns).toContain("A queue is not a barrier");
    const examples = await readSkillFile("examples.md");
    expect(examples).toContain(
      'phase("Judge each candidate and confirm the real ones as they are judged")',
    );
    expect(examples).not.toContain('phase("Confirm each survivor by reproducing it")');
  });

  // Script files (docs/dynamic-workflow/launch.md "Script files"): Each submitted script has a disk file.
  // Inline scripts are written into `.pixcode/workflow-drafts/<slug>.dwf.ts` by the tool, and diagnostics are given by file line number, each time thereafter
  // Revisions are all "change that file + resubmit using `path`". These three sentences are load-bearing words and must be included verbatim in the skill: Once the model returns
  // Reposting the entire paragraph will hit two measured costs at the same time - the re-streaming output of the script of about 20,000 tokens will be blocked by some providers.
  // When run actually makes an error, the script text has often been thrown out of the context by compaction, and only the file is still there.
  it("teaches the script-file loop: edit the file, resubmit by path", async () => {
    const skill = await readSkillFile("SKILL.md");
    expect(skill).toContain(".pixcode/workflow-drafts/");
    expect(skill).toContain("{path}:L{line}:C{column} {message}");
    expect(skill).toContain(
      "**Edit that file and resubmit with `path`. Do not paste the script inline again**",
    );
    // The errored run is also revised by file: notification and GetWorkflowRun give the scriptPath, and AmendWorkflow receives the path.
    expect(skill).toContain("edit the run's script file, which the notification names,");
    expect(skill).toContain("**Every run remembers its script file, so a revision is an `Edit`.**");
    expect(skill).toContain("`scriptPath`");
    // The draft directory is exempt from approval, otherwise the model will think that changing the file has to wait for the user to click for confirmation, so it will go back and post the script.
    expect(skill).toContain("**Editing a draft asks nothing.**");
    // Second source of EvalWorkflowSnippet.
    expect(skill).toContain("or as `path` to a file holding it");
    // The old idea of ​​"starting over from scratch" must not be recirculated.
    for (const { name, text } of await readAllContent()) {
      expect(text, name).not.toMatch(/call\s+`CreateWorkflow` again/);
      expect(text, name).not.toMatch(/resubmit with `AmendWorkflow`\./);
    }
  });

  // 2026-09-07 User ruling (docs/dynamic-workflow/authoring.md "The skill"): User-visible text button
  // A principle of "say it as you would tell your colleagues" + English-Chinese paired examples, no banned words. Also pinned a correction: the analyzer does not
  // For "out of order ask on the same subagent" warning (diagnostic set 9001/9003/9004/9005/9006), the skill must no longer claim that the compiler will warn.
  // 2026-09-08 User test: The model translates "cold read" / "fresh eyes" in the skill into "cold read" and "cold eyes" word by word and writes them into
  // Stage name and subagent name. The main text is renamed independent read, §9 table is added to the example, and the example subagent is no longer called cold-reviewer.
  it("teaches writing for the user, and does not claim an analyzer warning", async () => {
    const skill = await readSkillFile("SKILL.md");
    expect(skill).toMatch(/^## \d+\. Write for the user$/m);
    expect(skill).toContain("File review stage");
    expect(skill).toContain("The language travels through your asks");
    expect(skill).toContain("Independent reviewer");
    expect(skill).toContain("Cold read of the plan");

    for (const { name, text } of await readAllContent()) {
      expect(text, name).not.toMatch(/compiler warns/i);
      // The Not column of the table deliberately retains these two words as counterexamples, and only searches the text outside the table.
      expect(text.replace(/^\| .*$/gm, ""), name).not.toMatch(/cold[- ]read|cold-reviewer/i);
    }
  });

  it("names CreateWorkflow explicitly wherever it routes", async () => {
    // The legacy script/expert `Workflow` tool is still there (core/src/tool/handlers/workflow.ts),
    // Shares the word "workflow" with dwf. Therefore, the text must name CreateWorkflow, not "the workflow tool".
    for (const { name, text } of await readAllContent()) {
      expect(text, name).toContain("CreateWorkflow");
      expect(text, name).not.toMatch(/\bthe workflow tool\b/i);
    }
  });

  // The strongest guard: the sample scripts pass the real compiler. Identifier matching can only prove "the name exists", compilation can prove "this script can really run".
  // Only check blocks explicitly marked with `<!-- compile -->` - the fragment of patterns.md deliberately omits the interface declaration and is not a complete script;
  // Use heuristics ("compile if return is included") to distinguish between the two, and sooner or later a real error will be dismissed as a fragment.
  it("compiles every script block marked as complete", async () => {
    const marked: { file: string; index: number; source: string }[] = [];
    for (const { name, text } of await readAllContent()) {
      const blocks = [...text.matchAll(/<!-- compile -->\n```ts\n([\s\S]*?)```/g)];
      blocks.forEach((match, index) => {
        marked.push({ file: name, index, source: match[1] });
      });
    }

    // The complete example of SKILL.md + the report shape of §9 + the product release example of §9 + the four scripts of examples.md.
    // Falling below 6 means the tag was deleted by mistake - which would silently degenerate the guard into a null assertion.
    // Lower limit evolution: 4 (first edition) → 5 (world.run example of Amendment 1) → 6 (product example of Amendment 6).
    expect(marked.length).toBeGreaterThanOrEqual(6);

    for (const { file, index, source } of marked) {
      const result = compileWorkflowScript(source);
      expect(result.diagnostics, `${file} block #${index}`).toEqual([]);
      expect(result.ok, `${file} block #${index}`).toBe(true);
      // Compilation only runs typecheck, and authoring diagnostics (world.run literal, phase mark form, actor) are not visible.
      // Duplicate name / fan-out static name). The handler of CreateWorkflow / SaveWorkflow passes first
      // analyzeScript, `!ok` means refusal to submit - so "the example can be compiled" is not the same as "the model can be copied and submitted".
      // 2026-08-31 amend-resume After changing the actor name into a unique identity key, something is really missing: every character in the skill
      // fan-out It's all written `agent("reviewer")`, all 9006. After making up this trip, the guard was aligned with the real submission gate.
      const analyzed = analyzeWorkflowScript(source);
      expect(analyzed.diagnostics, `${file} block #${index} (analyze)`).toEqual([]);
      expect(analyzed.ok, `${file} block #${index} (analyze)`).toBe(true);
    }
  });
});

/**
 * Grayscale gate (docs/dynamic-workflow/launch.md "Gray release") locates skill assets by **directory name**, and changes the name in the skill package
 * No errors of any kind will be reported, and the door will fail silently. Here the name is nailed to the real document.
 */
describe("gray release gate names stay pinned to the real bundled assets", () => {
  function bundledRoots(): SkillRoot[] {
    return resolveBundledSkillRoots({ cliStorageRoot: join(tmpdir(), "pixcode-unused-cli-storage") });
  }

  it("The built-in skills package is parsed to the real skills directory, and the elimination path falls exactly on dynamic-workflows SKILL.md", () => {
    const roots = bundledRoots();
    expect(roots).toEqual([
      {
        path: join(PACK_ROOT, "skills"),
        priority: expect.any(Number),
        scope: "system",
        source: "bundled",
      },
    ]);
    expect(collectDynamicWorkflowDisabledSkillPaths(roots)).toEqual([join(SKILL_DIR, "SKILL.md")]);
  });

  /**
   * Run the real NodeSkillAdapter end-to-end and reproduce the assembly of create-app: the built-in skill root and the plug-in skill root are juxtaposed.
   * The adapter compares disabledPaths with the absolute path of SKILL.md during the discovery phase. If any assumption is not true, this use case will be red immediately.
   * Rather than the grayscale door failing silently.
   */
  describe("real NodeSkillAdapter discovery", () => {
    const guidePluginRoot: SkillRoot = {
      path: GUIDE_PLUGIN_SKILLS_ROOT,
      priority: 0,
      scope: "system",
      source: "plugin",
    };

    async function discoveredSkills(
      disabledPaths: string[],
    ): Promise<Array<{ name: string; source: string }>> {
      const adapter = createNodeSkillAdapter({ disabledPaths });
      const outcome = await adapter.discoverSkills({
        workingDirectory: PACK_ROOT,
        roots: [guidePluginRoot, ...bundledRoots()],
      });
      return outcome.skills.map((skill) => ({ name: skill.name, source: skill.source }));
    }

    it("When grayscale is turned on (no access control path), there is dynamic-workflows in the directory, and the source is bundled", async () => {
      await expect(discoveredSkills([])).resolves.toContainEqual({
        name: SKILL_NAME,
        source: "bundled",
      });
    });

    it("When grayscale is turned off, dynamic-workflows disappears, but the plug-in skills are still there", async () => {
      const skills = await discoveredSkills(
        collectDynamicWorkflowDisabledSkillPaths(bundledRoots()),
      );
      const names = skills.map((skill) => skill.name);
      expect(names).not.toContain(SKILL_NAME);
      // Reverse assertion: Only one SKILL.md is selected, and other roots are not connected.
      expect(names).toContain("pixcode-configuration-guide");
      expect(names.length).toBeGreaterThan(1);
    });
  });
});
