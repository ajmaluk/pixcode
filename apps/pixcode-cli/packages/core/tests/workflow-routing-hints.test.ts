import { describe, expect, it } from "vitest";
import { DYNAMIC_WORKFLOW_SKILL_NAME } from "@pixcode/contracts";
import { FACADE_DTS } from "@pixcode/dynamic-workflow";
import { AMEND_WORKFLOW_TOOL_DESCRIPTION } from "../src/tool/handlers/amend-workflow-description.js";
import { CREATE_WORKFLOW_TOOL_DESCRIPTION } from "../src/tool/handlers/create-workflow-description.js";
import { EVAL_WORKFLOW_SNIPPET_TOOL_DESCRIPTION } from "../src/tool/handlers/eval-workflow-snippet-description.js";
import { SAVE_WORKFLOW_TOOL_DESCRIPTION } from "../src/tool/handlers/save-workflow-description.js";
import { agentToolEntry } from "../src/tool/handlers/agent.js";
import { amendWorkflowToolEntry } from "../src/tool/handlers/amend-workflow.js";
import { createToolRegistry } from "../src/tool/registry.js";

// 2026-09-21 (docs/dynamic-workflow/authoring.md "The authoring surface"): Description of four authoring tools
// It was shortened to several hundred tokens, and the facade and writing rules were moved into the dynamic-workflows skill, which was controlled by the skill gate on resolveInput.
// Make sure you read it. There are only three constant things left in the description - what it is, when (not) to use it, and read skills first. The assertions here are by keyword
// Rather than verbatim: copy can be polished, routing signals cannot be lost, and volume cannot grow back.
const DESCRIPTIONS = {
  AmendWorkflow: AMEND_WORKFLOW_TOOL_DESCRIPTION,
  CreateWorkflow: CREATE_WORKFLOW_TOOL_DESCRIPTION,
  EvalWorkflowSnippet: EVAL_WORKFLOW_SNIPPET_TOOL_DESCRIPTION,
  SaveWorkflow: SAVE_WORKFLOW_TOOL_DESCRIPTION,
} as const;

/** Maximum size (in characters) of resident descriptions. Previously, CreateWorkflow alone had 34,000 characters; now the total of the four companies is within this. */
const MAX_DESCRIPTION_CHARS = 2_200;

describe("authoring tool descriptions stay short and point at the skill", () => {
  for (const [name, description] of Object.entries(DESCRIPTIONS)) {
    it(`${name}: no facade, no rule book, a skill pointer, under budget`, () => {
      expect(description.length).toBeLessThan(MAX_DESCRIPTION_CHARS);
      // The facade's ambient declaration and writing rules list are no longer resent with each request.
      expect(description).not.toContain("declare ");
      expect(description).not.toContain("Authoring rules");
      expect(description).not.toContain("noUncheckedIndexedAccess");
      // Each company named the skills and skill tools and explained that the door would reject them.
      expect(description).toContain(`\`${DYNAMIC_WORKFLOW_SKILL_NAME}\` skill`);
      expect(description).toContain("Skill tool");
      expect(description).toContain("refused until");
    });
  }
});

// Desktop actual test: The user clearly stated "workflow", but the model still adjusted the Agent. The root cause is a combination of descriptive lies -
// CreateWorkflow readme "placeholder / does NOT run anything" (the engine was never updated after wiring),
// The Agent self-recommends "complex, multi-step tasks", and the rational choice of the model is the Agent.
describe("CreateWorkflow tool description", () => {
  it("No longer calls itself placeholder / does not execute", () => {
    const lowered = CREATE_WORKFLOW_TOOL_DESCRIPTION.toLowerCase();
    expect(lowered).not.toContain("placeholder");
    expect(lowered).not.toContain("does not run");
    expect(lowered).not.toContain("not executed");
  });

  it("Describe the real execution path: typecheck → confirmation → background run → notification", () => {
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("typechecked");
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("confirm");
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("background");
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("notified");
  });

  it("Give when-to-use and write \"name and bind\"", () => {
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("When to use");
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("workflow");
    // Simple delegation still belongs to the Agent - the other half of the shape boost, preventing over-triggering.
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("Agent");
  });

  it("Binding by name is mandatory: List wording such as \"use a workflow / use workflow\" and prohibit rerouting on the grounds of \"too small\"", () => {
    // docs/dynamic-workflow/launch.md "Run introspection tools" postscript (2026-09-07): The original sentence only says
    // "Use this tool", the model will still judge the small task as not worth starting a workflow and switch to the Agent or do it directly. Nail three here
    // Signals: Mandatory tone, wording that users will actually say, and "size only determines scale, not whether."
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("mandatory");
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("use a workflow");
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("with a workflow");
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("too small");
  });

  // User Ruling 2026-09-16: Workflows can only be initiated by `/workflow` or an explicit request, and models may not open one at their own discretion.
  it("Routing by roll call only: there is no choreographed scene, there are clear negative rules and alternative actions", () => {
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).not.toContain("Multi-subagent orchestration");
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).not.toContain("deterministic control flow");
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain(
      "Without such an explicit request, do not start a workflow",
    );
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain(
      "delegate with the Agent tool or do the work yourself",
    );
  });

  // The routing rule is left in the description and not in the skill: it determines "whether to adjust this tool or not" and must be read before the skill is loaded.
  // The three sources and the loop of "change the file and then pass the path back" are also left out - that is the cost of reposting the script that this feature wants to eliminate.
  // (docs/dynamic-workflow/launch.md "Script files"), you can't wait until the skill is loaded.
  it("Leave three sources, path loops and AmendWorkflow directions, indicating that saved is skill-free.", () => {
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("exactly one source");
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("`saved`");
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("resubmit with `path`");
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("never paste the script again");
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain("call AmendWorkflow instead");
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).toContain(
      "running a saved workflow by name is exempt",
    );
    expect(CREATE_WORKFLOW_TOOL_DESCRIPTION).not.toContain("resume_from");
  });
});

// docs/dynamic-workflow/launch.md "What the model is told": Revised routing (repair, expand, change halfway through, change only
// Setup, restore (Resume) remain in the description; cache, tri-state fields, script_unchanged and confirmation rules are in the skill.
describe("AmendWorkflow tool description", () => {
  it("Explain clearly when to revise rather than rebuild, don't stop and don't wait, only change settings without scripts, and restore to ResumeWorkflowRun", () => {
    expect(AMEND_WORKFLOW_TOOL_DESCRIPTION).toContain("supersedes the old one");
    expect(AMEND_WORKFLOW_TOOL_DESCRIPTION).toContain(
      "Never rewrite the workflow from scratch with CreateWorkflow",
    );
    expect(AMEND_WORKFLOW_TOOL_DESCRIPTION).toContain("Do not TaskStop it first");
    expect(AMEND_WORKFLOW_TOOL_DESCRIPTION).toContain("neither `path` nor `script`");
    expect(AMEND_WORKFLOW_TOOL_DESCRIPTION).toContain("ResumeWorkflowRun");
    // The gate boundaries are written in the description: only scripted revisions require the skill.
    expect(AMEND_WORKFLOW_TOOL_DESCRIPTION).toContain("a settings-only call is not");
    expect(AMEND_WORKFLOW_TOOL_DESCRIPTION).not.toContain("in flight starts again");
  });

  // Ring 4 (docs/design/v2/tool/00-tool-change-chain.md): The provider-visible part must be true
  // It is projected out through ToolRegistry.toContracts(), otherwise it will not be visible even if the description model is changed.
  it("Projected to the model via ToolRegistry.toContracts()", () => {
    const registry = createToolRegistry();
    registry.register(amendWorkflowToolEntry);
    const contract = registry.toContracts().find((entry) => entry.name === "AmendWorkflow");
    expect(contract?.description).toContain("Do not TaskStop it first");
    expect(contract?.description).toContain(`\`${DYNAMIC_WORKFLOW_SKILL_NAME}\` skill`);
  });
});

// docs/dynamic-workflow/launch.md "`SaveWorkflow`": The only rule that must be seen before deciding whether to adjust or not——
// Never actively save - leave it in the description.
describe("SaveWorkflow tool description", () => {
  it("Permanently \"never save automatically\", and specify script_path as the path that does not re-send the script", () => {
    expect(SAVE_WORKFLOW_TOOL_DESCRIPTION).toContain("NEVER call this tool unsolicited");
    expect(SAVE_WORKFLOW_TOOL_DESCRIPTION).toContain("suggest saving it in one sentence and wait");
    expect(SAVE_WORKFLOW_TOOL_DESCRIPTION).toContain("`script_path`");
  });
});

describe("facade prose", () => {
  it("No longer write declare wording as a guideline for authors", () => {
    // Facade prose once wrote "an interface declared in this script", and the ambient ones above
    // `declare` together constitutes a stronger inducement than the old RULES wording. Prose can be changed, but keywords cannot.
    expect(FACADE_DTS).not.toContain("declared in");
    expect(FACADE_DTS).toContain("an interface you define in");
    expect(FACADE_DTS).toContain('no "declare" modifier');
  });

  it("ambient declare keyword is still intact (the compiler wants true d.ts)", () => {
    // Prose rewording must not touch keywords: these are facade as .d.ts are createdWorkflowProgram
    // One of the missing prerequisites for feeding a virtual host is the lack of compile-time API.
    //
    // The desired quantity is derived from the list below and is not a magic number. The originally hard-coded 8 will be used every time a new primitive is added.
    // It becomes an editor that must be synchronized, and what it needs to prevent is actually "losing a certain declare in prose rewriting"——
    // The derived quantity can still be guarded against, but there is one more thing to guard against: you will also be caught if you miss to register a new statement in the list.
    const declarations = [
      "declare interface Node<T>",
      "declare interface AgentPersona",
      "declare interface Agent",
      "declare function agent(",
      "declare const args",
      // docs/dynamic-workflow/authoring.md "The run's identity": run identity, which is the same as args as the value of facade.
      "declare const run",
      "declare function log(",
      "declare function report(",
      // docs/dynamic-workflow/authoring.md "Declaring a dashboard": content members + specs for four preset dashboards.
      "declare interface ArtifactRef",
      "declare interface ArtifactOptions",
      "declare interface ArtifactFileOptions",
      "declare interface ArtifactField",
      "declare interface ChartSpec",
      "declare interface TableSpec",
      "declare interface MetricsSpec",
      "declare interface BoardSpec",
      "declare const artifact",
      "declare function phase(",
      "declare interface GrepMatch",
      "declare const files",
      "declare interface GitStatus",
      "declare interface GitCommit",
      "declare const git",
      "declare interface WorldRunResult",
      "declare const world",
      // docs/dynamic-workflow/authoring.md "Streams: `channel` and `future`": facade/dts-stream.ts section.
      "declare interface Channel<T>",
      "declare function channel<T>(",
      "declare function future<T>(",
      // docs/dynamic-workflow/authoring.md "Choosing a model per subagent": facade/dts-model.ts section.
      "declare class ModelRef",
      "declare function model(",
      // docs/dynamic-workflow/authoring.md "Holes: `hole<T>()`": three overloads (hint / function body / both).
      "declare function hole<T>(name: string, prompt?: string): Promise<T>;",
      "declare function hole<T>(name: string, body: () => Promise<T>): Promise<T>;",
      "declare function hole<T>(name: string, prompt: string, body: () => Promise<T>): Promise<T>;",
    ];
    const keywords = FACADE_DTS.match(/^declare /gm) ?? [];
    expect(keywords).toHaveLength(declarations.length);
    for (const decl of declarations) {
      expect(FACADE_DTS).toContain(decl);
    }
  });
});

describe("Agent tool description", () => {
  it("Cross-point to CreateWorkflow in When to use", () => {
    const description = agentToolEntry.metadata.description ?? "";
    expect(description).toContain("When to use");
    expect(description).toContain("USE workflow");
    expect(description).toContain("CreateWorkflow");
    // Reverse routing also has a mandatory tone: the Agent cannot accept the request for the roll call workflow on the grounds that the task is small.
    expect(description).toContain("mandatory");
    expect(description).toContain("use a workflow");
  });
});

// Originally, it was also asserted here that the task-behavior system prompt section also contains routing rules. upstream 4eea9c1d00
// (align provider-visible prompt content) Delete the entire locally self-written task-behavior /
// sections such as communication-style / risk-actions, and reverse assertions in context-builder.test.ts
// `not.toContain("# Task Behavior")` - The drop point no longer exists and reconstruction is not allowed. Routed signals are now only
// Carried by the above two tool descriptions (CreateWorkflow readme + Agent's reverse direction), both are asserted in this file.
