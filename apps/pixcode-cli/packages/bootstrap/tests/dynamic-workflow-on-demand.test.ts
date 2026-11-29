import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createSqliteSessionStore } from "@pixcode/adapters/storage";
import {
  CREATE_WORKFLOW_TOOL_NAME,
  DYNAMIC_WORKFLOW_SKILL_NAME,
  SESSION_ENTRY_DYNAMIC_WORKFLOW_ACTIVATION,
  type ModelRequest,
  type SkillPort,
} from "@pixcode/contracts";
import { createRegistryBackedTestApp as createPixCodeApp } from "./helpers/registry-backed-test-app.js";

// Half of the assembly layer of DWG-09 (docs/dynamic-workflow/launch.md "On demand: activation"): the expansion of `/workflow`
// (The builtin prompt resolver of create-app.ts) is the activation point, before executeTurn, so it is the first model in the round when the command is pressed.
// A request carries ten tools; a prose request is not a trigger.

function toolNames(request: ModelRequest | undefined): string[] {
  return (request?.tools ?? []).map((tool) => tool.name);
}

const USAGE = { inputTokens: 1, outputTokens: 1, totalTokens: 2 };
const SKILL_CONTENT_OPEN_TAG = "<skill_content";
const WORKFLOW_COMMAND_TEXT = "/workflow";

/** Let the next time the model responds to call `Skill(dynamic-workflows)`; return the id of this call. */
function scriptWorkflowSkillCall(script: unknown[], id: string): string {
  script.push({
    finishReason: "tool-calls",
    text: "",
    usage: USAGE,
    toolCalls: [{ id, name: "Skill", input: { skill: DYNAMIC_WORKFLOW_SKILL_NAME } }],
  });
  return id;
}

/** The text of the Skill tool result that the model will see on subsequent requests. */
function skillResultText(request: ModelRequest | undefined, toolCallId: string): string {
  const message = (request?.messages ?? []).find(
    (candidate) => candidate.role === "tool" && candidate.toolCallId === toolCallId,
  );
  expect(message, `tool result ${toolCallId}`).toBeDefined();
  const content = message?.content;
  return typeof content === "string" ? content : JSON.stringify(content);
}

/** The section before `<skill_content>`: the inactivation prompt can only appear here. */
function skillResultPreamble(text: string): string {
  const index = text.indexOf(SKILL_CONTENT_OPEN_TAG);
  expect(index, "skill content wrapper").toBeGreaterThanOrEqual(0);
  return text.slice(0, index);
}

const WORKFLOW_SKILL_METADATA = {
  name: DYNAMIC_WORKFLOW_SKILL_NAME,
  description: "Use when writing a dynamic-workflow script",
  path: "/skills/dynamic-workflows/SKILL.md",
  directory: "/skills/dynamic-workflows",
  rootPath: "/skills",
  scope: "project",
  source: "pixcode",
  safeToAutoLoad: true,
  frontmatterKeys: ["name", "description"],
  policy: { allowImplicitInvocation: true },
};

/** Only recognize the skill port of `dynamic-workflows`: `/expert`. The default skill source of the sub-session does not contain the built-in skill directory, and it is explicitly given in the test. */
const WORKFLOW_SKILL_PORT: SkillPort = {
  async discoverSkills() {
    return { skills: [WORKFLOW_SKILL_METADATA], diagnostics: [] } as never;
  },
  async loadSkill() {
    return {
      metadata: WORKFLOW_SKILL_METADATA,
      content: "workflow authoring body",
      baseDirectory: "/skills/dynamic-workflows",
      bytesRead: 23,
      sizeBytes: 23,
      truncated: false,
    } as never;
  },
};

async function withApp(
  runtimeConfig: Record<string, unknown>,
  run: (input: {
    app: Awaited<ReturnType<typeof createPixCodeApp>>;
    requests: ModelRequest[];
    /** Preset model response, first in first out; return to fixed "ok" after use. */
    script: unknown[];
    sessionStore: Awaited<ReturnType<typeof createSqliteSessionStore>>;
  }) => Promise<void>,
  options: { skillPort?: SkillPort } = {},
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "pixcode-dwf-on-demand-"));
  const sessionStore = await createSqliteSessionStore({ dbPath: ":memory:" });
  const requests: ModelRequest[] = [];
  const script: unknown[] = [];
  try {
    const app = await createPixCodeApp({
      env: {},
      modelExecutor: {
        async generateText(request) {
          requests.push(request);
          const scripted = script.shift();
          if (scripted !== undefined) return scripted as never;
          return { finishReason: "stop", text: "ok", usage: USAGE } as never;
        },
      },
      runtimeConfig: { workingDirectory: root, ...runtimeConfig },
      sessionStore,
      skipUserConfig: true,
      ...(options.skillPort ? { skillPort: options.skillPort } : {}),
    });
    try {
      await run({ app, requests, script, sessionStore });
    } finally {
      await app.close();
    }
  } finally {
    sessionStore.close();
    await rm(root, { force: true, recursive: true });
  }
}

describe("onDemand: `/workflow` activates the tool surface through the input facade (DWG-09)", () => {
  it("no workflow tools exist before activation and prose requests do not activate; the first request of the `/workflow` turn already carries them and persists an entry", async () => {
    await withApp(
      { dynamicWorkflowEnabled: true, dynamicWorkflowToolsOnDemand: true },
      async ({ app, requests, sessionStore }) => {
        await app.submitPrompt("hello");
        expect(toolNames(requests.at(-1))).not.toContain(CREATE_WORKFLOW_TOOL_NAME);
        // Reverse assertion: The general tool surface is complete, only ten workflows are missing.
        expect(toolNames(requests.at(-1))).toContain("Read");

        await app.submitPrompt("use a workflow to ship it");
        expect(toolNames(requests.at(-1))).not.toContain(CREATE_WORKFLOW_TOOL_NAME);

        await app.submitPrompt("/workflow ship it");
        const workflowRequest = requests.at(-1);
        expect(toolNames(workflowRequest)).toContain(CREATE_WORKFLOW_TOOL_NAME);
        // The expanded command text is in the hands of the model (not the original text "/workflow ship it" as a normal prompt).
        expect(JSON.stringify(workflowRequest)).toContain("Required skills");
        expect(JSON.stringify(workflowRequest)).toContain("ship it");

        const entries = await sessionStore.sessionEntries?.({
          sessionID: app.sessionId,
          type: SESSION_ENTRY_DYNAMIC_WORKFLOW_ACTIVATION,
        });
        expect(entries).toHaveLength(1);
        expect(entries?.[0]?.data).toEqual({ activated: true, source: "command" });

        // Hold for subsequent rounds.
        await app.submitPrompt("thanks");
        expect(toolNames(requests.at(-1))).toContain(CREATE_WORKFLOW_TOOL_NAME);
      },
    );
  });

  it("the first turn is `/workflow`: activation precedes persisting the session, and the entry is backfilled by the first persistence", async () => {
    await withApp(
      { dynamicWorkflowEnabled: true, dynamicWorkflowToolsOnDemand: true },
      async ({ app, requests, sessionStore }) => {
        await app.submitPrompt("/workflow ship it");
        expect(toolNames(requests.at(-1))).toContain(CREATE_WORKFLOW_TOOL_NAME);
        const entries = await sessionStore.sessionEntries?.({
          sessionID: app.sessionId,
          type: SESSION_ENTRY_DYNAMIC_WORKFLOW_ACTIVATION,
        });
        expect(entries).toHaveLength(1);
      },
    );
  });

  it("alwaysOn (Boolean only) brings the tool from the first request and does not write an activation entry", async () => {
    await withApp({ dynamicWorkflowEnabled: true }, async ({ app, requests, sessionStore }) => {
      await app.submitPrompt("hello");
      expect(toolNames(requests.at(-1))).toContain(CREATE_WORKFLOW_TOOL_NAME);
      const entries = await sessionStore.sessionEntries?.({
        sessionID: app.sessionId,
        type: SESSION_ENTRY_DYNAMIC_WORKFLOW_ACTIVATION,
      });
      expect(entries ?? []).toHaveLength(0);
    });
  });

  // 2026-11: When onDemand is not activated, the model can still see the `dynamic-workflows` skill. After reading the text, I was asked to call CreateWorkflow.
  // And those ten tools are not registered. The Skill tool result will have a prompt at this moment, asking the model to ask the user to send `/workflow`.
  it("while inactive, the Skill(dynamic-workflows) result carries a `/workflow` hint and does not activate; after activation it loads without the hint", async () => {
    await withApp(
      { dynamicWorkflowEnabled: true, dynamicWorkflowToolsOnDemand: true },
      async ({ app, requests, script }) => {
        const deferredCallId = scriptWorkflowSkillCall(script, "skill-deferred");
        await app.submitPrompt("use a workflow to ship it");
        const deferred = skillResultText(requests.at(-1), deferredCallId);
        expect(skillResultPreamble(deferred)).toContain(WORKFLOW_COMMAND_TEXT);
        // Neither prose request + loading skills are triggers: the tool surface remains as is.
        expect(toolNames(requests.at(-1))).not.toContain(CREATE_WORKFLOW_TOOL_NAME);

        const activatedCallId = scriptWorkflowSkillCall(script, "skill-activated");
        await app.submitPrompt("/workflow ship it");
        expect(toolNames(requests.at(-1))).toContain(CREATE_WORKFLOW_TOOL_NAME);
        const activated = skillResultText(requests.at(-1), activatedCallId);
        expect(skillResultPreamble(activated)).toBe("");
      },
    );
  });

  // Review CR-01 Second round: `/expert` child session (workflow_child) fully expands the parent configuration, and is not activated under onDemand, and there is no
  // `/workflow` entry. When it loads this skill, it gets a prompt that it must be a subsession version, and CreateWorkflow is still unavailable.
  it("Load this skill in the /expert sub-session under onDemand: prompt to let it report to the parent agent, and does not commit to activation in this session", async () => {
    await withApp(
      { dynamicWorkflowEnabled: true, dynamicWorkflowToolsOnDemand: true },
      async ({ app, requests, script }) => {
        const callId = scriptWorkflowSkillCall(script, "skill-expert-child");
        // Whether the process can be completed is not what needs to be tested here: as long as the sub-session has sent a request with the result of this tool.
        await app.runExpertWorkflow({ task: "use a workflow" }).catch(() => undefined);
        const withResult = requests.find((request) =>
          (request.messages ?? []).some(
            (message) => message.role === "tool" && message.toolCallId === callId,
          ),
        );
        const preamble = skillResultPreamble(skillResultText(withResult, callId));
        expect(preamble).toMatch(/parent agent/i);
        expect(preamble).toMatch(/will not become available/i);
        expect(preamble).not.toMatch(/tell the user/i);
        expect(preamble).not.toMatch(/the tools appear after that/i);
        // Prompt not to relax permissions to redeem yourself: CreateWorkflow is still not available in the child session's toolbar.
        expect(toolNames(withResult)).toContain("Skill");
        expect(toolNames(withResult)).not.toContain(CREATE_WORKFLOW_TOOL_NAME);
      },
      { skillPort: WORKFLOW_SKILL_PORT },
    );
  });

  it("alwaysOn: The result of Skill(dynamic-workflows) is silent", async () => {
    await withApp({ dynamicWorkflowEnabled: true }, async ({ app, requests, script }) => {
      const callId = scriptWorkflowSkillCall(script, "skill-always-on");
      await app.submitPrompt("use a workflow to ship it");
      expect(skillResultPreamble(skillResultText(requests.at(-1), callId))).toBe("");
    });
  });
});
