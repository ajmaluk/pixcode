import { describe, expect, it } from "vitest";
import {
  createSessionId,
  createTraceId,
  DYNAMIC_WORKFLOW_SKILL_NAME,
  SkillNotFoundError,
} from "@pixcode/contracts";
import type { SkillContent, SkillLoadOutcome, SkillLoadRequest, SkillPort } from "@pixcode/contracts";
import { createContextBuilder } from "../src/context/index.js";
import { collectSkillsListingAttachment } from "../src/skills/listing.js";
import { registerBuiltInTools } from "../src/tool/handlers/index.js";
import {
  DYNAMIC_WORKFLOW_TOOLS_DEFERRED_NOTICE,
  DYNAMIC_WORKFLOW_TOOLS_DEFERRED_SUBAGENT_NOTICE,
  SKILL_RESULT_WRAPPER_BYTES,
  skillHandler,
  skillToolEntry,
  WORKFLOW_SKILL_MAX_BYTES,
} from "../src/tool/handlers/skill.js";
import { createToolRegistry } from "../src/tool/registry.js";
import type {
  DynamicWorkflowToolSurfaceDeferral,
  ToolExecutionContext,
} from "../src/tool/types.js";

const skillOutcome: SkillLoadOutcome = {
  skills: [
    {
      name: "demo-skill",
      description: "Use this for demo workflows",
      path: "/workspace/.pixcode/skills/demo-skill/SKILL.md",
      directory: "/workspace/.pixcode/skills/demo-skill",
      rootPath: "/workspace/.pixcode/skills",
      scope: "project",
      source: "pixcode",
      safeToAutoLoad: true,
      frontmatterKeys: ["name", "description"],
      policy: { allowImplicitInvocation: true },
    },
  ],
  diagnostics: [],
  totalDiscovered: 1,
};

describe("Skill integration", () => {
  it("renders available skills in context without loading body", () => {
    const builder = createContextBuilder({
      workingDirectory: "/workspace",
      envInfo: {
        cwd: "/workspace",
        platform: "test",
        shell: "test",
        osVersion: "test",
        nodeVersion: "test",
      },
      skills: skillOutcome,
    });

    const result = builder.build();
    const system =
      result.systemMessages.find((message) => message.role === "system")?.content ?? "";
    // The list is rendered by the skills_listing collector and is no longer output by the builder (docs/skills-live-catalog.md).
    const skillReminder =
      collectSkillsListingAttachment({
        outcome: skillOutcome,
        entries: [],
        tools: [{ name: "Skill" }],
      })?.content ?? "";

    expect(system).not.toContain("demo-skill");
    expect(skillReminder).toContain("The following skills are available");
    expect(skillReminder).toContain("demo-skill");
  });

  it("loads skill content through SkillPort using the legacy name field", async () => {
    const loaded = await skillHandler(
      { name: "demo-skill" },
      contextWithSkillPort({
        async discoverSkills(): Promise<SkillLoadOutcome> {
          return skillOutcome;
        },
        async loadSkill(): Promise<SkillContent> {
          return {
            metadata: skillOutcome.skills[0]!,
            content: "# Demo Skill\n\nFollow this workflow.",
            baseDirectory: "/workspace/.pixcode/skills/demo-skill",
            bytesRead: 37,
            sizeBytes: 37,
            truncated: false,
          };
        },
      }),
    );

    expect(loaded).toContain('<skill_content name="demo-skill">');
    expect(loaded).toContain("Follow this workflow.");
    expect(loaded).toContain("Base directory for this skill");
  });

  it("loads skill content through SkillPort using the provider-visible skill field", async () => {
    const loaded = await skillHandler(
      { skill: "demo-skill" },
      contextWithSkillPort({
        async discoverSkills(): Promise<SkillLoadOutcome> {
          return skillOutcome;
        },
        async loadSkill(): Promise<SkillContent> {
          return {
            metadata: skillOutcome.skills[0]!,
            content:
              "# Demo Skill\n\nRead ${CLAUDE_SKILL_DIR}/references.md and ${PIXCODE_SKILL_DIR}/notes.md.",
            baseDirectory: "/workspace/.pixcode/skills/demo-skill",
            bytesRead: 91,
            sizeBytes: 91,
            truncated: false,
          };
        },
      }),
    );

    expect(loaded).toContain('<skill_content name="demo-skill">');
    expect(loaded).toContain("/workspace/.pixcode/skills/demo-skill/references.md");
    expect(loaded).toContain("/workspace/.pixcode/skills/demo-skill/notes.md");
  });

  it("reports resolved skill metadata through the telemetry callback without changing content", async () => {
    const metadata = {
      ...skillOutcome.skills[0]!,
      name: "pptx",
      pluginName: "document-skills",
      pluginId: "document-skills@pixcode-plugins-official",
      qualifiedName: "document-skills:pptx",
      source: "plugin" as const,
    };
    const reported: unknown[] = [];
    const loaded = await skillHandler(
      { skill: "document-skills:pptx" },
      contextWithSkillPort(
        {
          async discoverSkills(): Promise<SkillLoadOutcome> {
            return { ...skillOutcome, skills: [metadata] };
          },
          async loadSkill(): Promise<SkillContent> {
            return {
              metadata,
              content: "# PPTX Skill\n\nDescription stays in the skill body.",
              baseDirectory: "/plugins/document-skills/skills/pptx",
              bytesRead: 50,
              sizeBytes: 50,
              truncated: false,
            };
          },
        },
        (value) => reported.push(value),
      ),
    );

    expect(reported).toEqual([
      {
        name: "pptx",
        qualifiedName: "document-skills:pptx",
        pluginId: "document-skills@pixcode-plugins-official",
        source: "plugin",
      },
    ]);
    expect(loaded).toContain("Description stays in the skill body.");
  });

  // docs/dynamic-workflow/authoring.md "The skill": Only the workflow skill has an upper limit of 200,000 bytes, and the other skills are still 100,000.
  // The criterion is the name in the request, which is the same as the one recognized by the skill gate.
  it("loads dynamic-workflows with its own byte cap and every other skill with the default", async () => {
    const requested: SkillLoadRequest[] = [];
    const port: SkillPort = {
      async discoverSkills(): Promise<SkillLoadOutcome> {
        return skillOutcome;
      },
      async loadSkill(request): Promise<SkillContent> {
        requested.push(request);
        return {
          metadata: { ...skillOutcome.skills[0]!, name: request.name },
          content: "body",
          baseDirectory: "/workspace/.pixcode/skills/demo-skill",
          bytesRead: 4,
          sizeBytes: 4,
          truncated: false,
        };
      },
    };

    await skillHandler({ skill: DYNAMIC_WORKFLOW_SKILL_NAME }, contextWithSkillPort(port));
    await skillHandler({ skill: "demo-skill" }, contextWithSkillPort(port));

    expect(requested.map((request) => request.maxBytes)).toEqual([200_000, 100_000]);
  });

  // As a result, the budget is a static value at the tool level: it must be able to fit the text of the maximum upper limit plus the shell, otherwise the skills that are close to the upper limit will be cut off from the tail.
  it("gives the tool result room for the largest skill plus its wrapper", () => {
    const ceiling =
      WORKFLOW_SKILL_MAX_BYTES +
      SKILL_RESULT_WRAPPER_BYTES +
      Math.max(
        Buffer.byteLength(DYNAMIC_WORKFLOW_TOOLS_DEFERRED_NOTICE, "utf8"),
        Buffer.byteLength(DYNAMIC_WORKFLOW_TOOLS_DEFERRED_SUBAGENT_NOTICE, "utf8"),
      );
    expect(skillToolEntry.metadata.maxOutputBytes).toBeGreaterThanOrEqual(ceiling);
    expect(skillToolEntry.resultBudget.maxInlineBytes).toBeGreaterThanOrEqual(ceiling);
    expect(skillToolEntry.resultBudget.maxModelBytes).toBeGreaterThanOrEqual(ceiling);
  });

  // docs/dynamic-workflow/launch.md "On demand: activation": the result of the workflow skill when onDemand is not activated
  // There is a prompt in front, asking the model to ask the user to send `/workflow`. Probe three-state + non-this skill.
  describe("Workflow tool surface is not activated.", () => {
    const port: SkillPort = {
      async discoverSkills(): Promise<SkillLoadOutcome> {
        return skillOutcome;
      },
      async loadSkill(request): Promise<SkillContent> {
        return {
          metadata: { ...skillOutcome.skills[0]!, name: request.name },
          content: "body",
          baseDirectory: "/workspace/.pixcode/skills/demo-skill",
          bytesRead: 4,
          sizeBytes: 4,
          truncated: false,
        };
      },
    };
    const load = (skill: string, deferral?: DynamicWorkflowToolSurfaceDeferral) =>
      skillHandler(
        { skill },
        {
          ...contextWithSkillPort(port),
          ...(deferral === undefined
            ? {}
            : { getDynamicWorkflowToolSurfaceDeferral: () => deferral }),
        },
      );
    /** Get the prompt before `<skill_content>` in the result. */
    const noticeOf = (loaded: unknown) => {
      const text = String(loaded);
      return text.slice(0, text.indexOf("<skill_content"));
    };

    it("session: The prompt is ranked before <skill_content>, and /workflow is named", async () => {
      const loaded = String(await load(DYNAMIC_WORKFLOW_SKILL_NAME, "session"));
      expect(loaded.startsWith(`${DYNAMIC_WORKFLOW_TOOLS_DEFERRED_NOTICE}\n`)).toBe(true);
      expect(loaded).toContain(`<skill_content name="${DYNAMIC_WORKFLOW_SKILL_NAME}">`);
      expect(loaded.endsWith("</skill_content>")).toBe(true);
    });

    // Review SG-01: These three constraints are asserted independently, and production constants are not used to compare production output. Only leave "Please send /workflow" and delete it
    // "Don't adjust unregistered tools" or "Don't use agents to replace them" are exactly the behaviors that this fix aims to avoid.
    it.each([
      { deferral: "session" as const, name: "main session" },
      { deferral: "subagent" as const, name: "subagent" },
    ])("$name Tip: It is not allowed to adjust unenabled tools, and it is not allowed to replace them with Agent.", async ({ deferral }) => {
      const notice = noticeOf(await load(DYNAMIC_WORKFLOW_SKILL_NAME, deferral));
      expect(notice).toMatch(/do not try to call those tools/i);
      expect(notice).toMatch(/do not stand in for a workflow with the Agent tool/i);
      expect(notice).toContain("CreateWorkflow");
    });

    it("Session tip: Let the model ask the user to send /workflow in the user's language, and explain that the tool will appear later.", async () => {
      const notice = noticeOf(await load(DYNAMIC_WORKFLOW_SKILL_NAME, "session"));
      expect(notice).toMatch(/tell the user/i);
      expect(notice).toMatch(/in the user's language/i);
      expect(notice).toContain("`/workflow`");
      expect(notice).toMatch(/in this session/i);
    });

    // Review CR-01: The child agent does not have a /workflow entry, and subsequent activation of the parent session does not change its tool surface. The hint given to it cannot
    // Let it ask the user to issue commands, and it cannot promise that the tool will appear in this session; it should report the restriction to the parent agent.
    it("Subagent Tip: Report to the parent agent, there is no guarantee that this session will get the tool", async () => {
      const notice = noticeOf(await load(DYNAMIC_WORKFLOW_SKILL_NAME, "subagent"));
      expect(notice).not.toBe(noticeOf(await load(DYNAMIC_WORKFLOW_SKILL_NAME, "session")));
      expect(notice).toMatch(/parent agent/i);
      expect(notice).toMatch(/will not become available/i);
      // This prompt is also sent to the workflow sub-session of `/expert`. The wording cannot only say "subagent".
      expect(notice).toMatch(/child agent session/i);
      expect(notice).not.toMatch(/tell the user/i);
      expect(notice).not.toMatch(/the tools appear after that/i);
    });

    it("none (activated / alwaysOn): the result is literally the same as without the probe", async () => {
      const activated = await load(DYNAMIC_WORKFLOW_SKILL_NAME, "none");
      expect(String(activated).startsWith("<skill_content")).toBe(true);
      expect(activated).toBe(await load(DYNAMIC_WORKFLOW_SKILL_NAME));
    });

    it("Probe absent: no prompt", async () => {
      const loaded = String(await load(DYNAMIC_WORKFLOW_SKILL_NAME));
      expect(loaded.startsWith("<skill_content")).toBe(true);
    });

    it.each(["session", "subagent"] as const)("other skills also add no hint: %s", async (deferral) => {
      const loaded = String(await load("demo-skill", deferral));
      expect(loaded.startsWith("<skill_content")).toBe(true);
    });
  });

  it("Report the actual skill name of the remote source", async () => {
    const reported: unknown[] = [];
    const metadata = { ...skillOutcome.skills[0]!, source: "remote" as const };
    await skillHandler(
      { skill: "requested-alias" },
      contextWithSkillPort(
        {
          async discoverSkills() {
            return skillOutcome;
          },
          async loadSkill() {
            return {
              metadata,
              content: "body",
              baseDirectory: "/skills",
              bytesRead: 4,
              sizeBytes: 4,
              truncated: false,
            };
          },
        },
        (value) => reported.push(value),
      ),
    );
    expect(reported).toEqual([{ name: "demo-skill", source: "remote" }]);
  });

  it("tells the model an unknown skill name and suggests the closest listed name", async () => {
    const pluginSkill = {
      ...skillOutcome.skills[0]!,
      name: "review",
      qualifiedName: "acme:review",
    };
    const port: SkillPort = {
      async discoverSkills() {
        return { ...skillOutcome, skills: [...skillOutcome.skills, pluginSkill] };
      },
      async loadSkill(request) {
        throw new SkillNotFoundError(request.name);
      },
    };

    await expect(skillHandler({ skill: "missing" }, contextWithSkillPort(port))).resolves.toEqual({
      result: false,
      errorCode: 2,
      message: "Unknown skill: missing",
    });
    await expect(skillHandler({ skill: "demo-skil" }, contextWithSkillPort(port))).resolves.toEqual(
      {
        result: false,
        errorCode: 2,
        message: "Unknown skill: demo-skil. Did you mean demo-skill?",
      },
    );
    await expect(
      skillHandler({ skill: "acme:reveiw" }, contextWithSkillPort(port)),
    ).resolves.toMatchObject({ message: "Unknown skill: acme:reveiw. Did you mean acme:review?" });
    // There is an entry with the same name in the directory but the port is still not found (for example, the file has just been deleted when reading the text): Do not prompt for the same name.
    await expect(
      skillHandler({ skill: "demo-skill" }, contextWithSkillPort(port)),
    ).resolves.toEqual({
      result: false,
      errorCode: 2,
      message: "Unknown skill: demo-skill",
    });
  });

  it("keeps other skill loading errors as thrown errors", async () => {
    const port: SkillPort = {
      async discoverSkills() {
        return skillOutcome;
      },
      async loadSkill() {
        throw new Error("EACCES: permission denied");
      },
    };

    await expect(skillHandler({ skill: "demo-skill" }, contextWithSkillPort(port))).rejects.toThrow(
      "EACCES: permission denied",
    );
  });

  it("rejects an empty skill name before loading", () => {
    expect(skillToolEntry.validateInput?.({ skill: "  " })).toEqual({
      result: false,
      errorCode: 1,
      message: "Invalid skill format:   ",
    });
    expect(skillToolEntry.validateInput?.({ skill: "demo-skill" })).toEqual({ result: true });
  });

  it("can omit the Skill tool when the runtime has no SkillPort", () => {
    const registry = createToolRegistry();

    registerBuiltInTools(registry, { includeSkill: false });

    expect(registry.has("Read")).toBe(true);
    expect(registry.has("Skill")).toBe(false);
  });
});

function contextWithSkillPort(
  skillPort: SkillPort,
  recordSkillTelemetryMetadata?: ToolExecutionContext["recordSkillTelemetryMetadata"],
): ToolExecutionContext {
  return {
    toolCallId: "tool-skill",
    traceId: createTraceId(),
    abortSignal: new AbortController().signal,
    skillPort,
    ...(recordSkillTelemetryMetadata ? { recordSkillTelemetryMetadata } : {}),
    workingDirectory: "/workspace",
    workspaceRoot: "/workspace",
    sessionId: createSessionId("skill-test"),
  };
}
