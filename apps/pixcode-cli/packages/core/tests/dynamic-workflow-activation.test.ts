import { describe, expect, it, vi } from "vitest";
import {
  CREATE_WORKFLOW_TOOL_NAME,
  GET_WORKFLOW_RUN_TOOL_NAME,
  SESSION_ENTRY_DYNAMIC_WORKFLOW_ACTIVATION,
  createMessageId,
  createPartId,
  createProjectId,
  createSessionId,
  type MessageWithParts,
  type ModelRequest,
  type SessionEntryInfo,
  type SessionStorePort,
} from "@pixcode/contracts";
import { AgentRuntime } from "../src/runtime.js";
import { persistedMessagesShowDynamicWorkflow } from "../src/runtime/methods/dynamic-workflow-activation.js";
import { resolveRuntimeDynamicWorkflowToolSurfaceDeferral } from "../src/runtime/helpers/tool-allowlist.js";
import { createToolRegistry } from "../src/tool/registry.js";
import { createTestAgentRuntime } from "./test-agent-runtime.js";
import { createTestSessionEventStore } from "./test-event-store.js";
import { createTestModelFactory } from "./test-runtime-model.js";

// docs/dynamic-workflow/launch.md "On demand: activation" (core half of DWG-09 / DWG-10 / DWG-13):
// There are not ten workflow tools when the onDemand session is born. Once activated, all are in place and will not be recycled; cold recovery is determined by entry or history.

const CMD_SHELL_SELECTION = {
  dialect: "cmd",
  display: { name: "CMD" },
  id: "cmd",
  label: "CMD",
  path: "cmd.exe",
  source: "user-config",
} as const;

const ON_DEMAND_CONFIG = { dynamicWorkflowEnabled: true, dynamicWorkflowToolsOnDemand: true };

function agentDescription(runtime: AgentRuntime): string {
  return runtime.getToolRegistry().get("Agent")?.metadata.description ?? "";
}

function toolNames(runtime: AgentRuntime): string[] {
  return runtime.getTools().map((tool) => tool.name);
}

describe("onDemand: Not registered at birth, in place after activation (DWG-09)", () => {
  it("The registry, model visible tool surface and Agent description before and after activation", async () => {
    const runtime = new AgentRuntime(createSessionId("dwf-on-demand-activate"), ON_DEMAND_CONFIG, {
      eventStore: createTestSessionEventStore(),
      toolRegistry: createToolRegistry(),
    });
    expect(runtime.getToolRegistry().has(CREATE_WORKFLOW_TOOL_NAME)).toBe(false);
    expect(toolNames(runtime)).not.toContain(GET_WORKFLOW_RUN_TOOL_NAME);
    expect(agentDescription(runtime)).not.toContain("CreateWorkflow");
    // Reverse assertion: Only ten workflows are missing, and the general tool surface is complete.
    expect(runtime.getToolRegistry().has("Read")).toBe(true);

    await expect(runtime.activateDynamicWorkflowTools({ source: "command" })).resolves.toBe(true);
    expect(runtime.getToolRegistry().has(CREATE_WORKFLOW_TOOL_NAME)).toBe(true);
    // getTools goes to cachedTools: activation must allow the next read to see the new registry instead of using the cache before activation.
    expect(toolNames(runtime)).toContain(GET_WORKFLOW_RUN_TOOL_NAME);
    expect(agentDescription(runtime)).toContain("CreateWorkflow");

    // The second time was a no-op.
    await expect(runtime.activateDynamicWorkflowTools({ source: "command" })).resolves.toBe(false);
  });

  it("Post-activation branch refresh (shell initialization) no longer shaves off tools, nor does it add back tools from inactive sessions.", async () => {
    const activated = new AgentRuntime(
      createSessionId("dwf-on-demand-refresh-a"),
      ON_DEMAND_CONFIG,
      {
        eventStore: createTestSessionEventStore(),
        toolRegistry: createToolRegistry(),
      },
    );
    await activated.activateDynamicWorkflowTools({ source: "command" });
    expect(activated.initializeSessionShellEnvironmentIfNeeded(CMD_SHELL_SELECTION)).toBe(true);
    expect(activated.getToolRegistry().has(CREATE_WORKFLOW_TOOL_NAME)).toBe(true);

    const dormant = new AgentRuntime(createSessionId("dwf-on-demand-refresh-b"), ON_DEMAND_CONFIG, {
      eventStore: createTestSessionEventStore(),
      toolRegistry: createToolRegistry(),
    });
    expect(dormant.initializeSessionShellEnvironmentIfNeeded(CMD_SHELL_SELECTION)).toBe(true);
    expect(dormant.getToolRegistry().has(CREATE_WORKFLOW_TOOL_NAME)).toBe(false);
  });

  it.each([
    { name: "alwaysOn (boolean true, no on-demand flag)", config: { dynamicWorkflowEnabled: true } },
    { name: "not in the rollout (TUI / headless, both fields absent)", config: {} },
    {
      name: "on-demand flag explicitly false",
      config: { dynamicWorkflowEnabled: true, dynamicWorkflowToolsOnDemand: false },
    },
  ])("$name: activated at birth, activate is no-op (DWG-13)", async ({ config }) => {
    const runtime = new AgentRuntime(createSessionId("dwf-eager"), config, {
      eventStore: createTestSessionEventStore(),
      toolRegistry: createToolRegistry(),
    });
    expect(runtime.getToolRegistry().has(CREATE_WORKFLOW_TOOL_NAME)).toBe(true);
    await expect(runtime.activateDynamicWorkflowTools({ source: "command" })).resolves.toBe(false);
  });

  it("Sessions closed in grayscale do not get tools due to activation calls (enabled is still the first door)", async () => {
    const runtime = new AgentRuntime(
      createSessionId("dwf-disabled-activate"),
      { dynamicWorkflowEnabled: false, dynamicWorkflowToolsOnDemand: true },
      { eventStore: createTestSessionEventStore(), toolRegistry: createToolRegistry() },
    );
    await runtime.activateDynamicWorkflowTools({ source: "command" });
    expect(runtime.getToolRegistry().has(CREATE_WORKFLOW_TOOL_NAME)).toBe(false);
  });

  it("The first model request after activation carries the workflow tool (activation precedes the caller contract of executeTurn)", async () => {
    const requests: ModelRequest[] = [];
    const runtime = createTestAgentRuntime(
      createSessionId("dwf-on-demand-request"),
      { ...ON_DEMAND_CONFIG, workingDirectory: "/workspace/project" },
      {
        eventStore: createTestSessionEventStore(),
        modelFactory: createTestModelFactory({
          async generateText(request) {
            requests.push(request);
            return {
              finishReason: "stop",
              text: "ok",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            } as never;
          },
        }),
      },
    );
    await runtime.executeTurn("hello");
    await runtime.activateDynamicWorkflowTools({ source: "command" });
    await runtime.executeTurn("/workflow ship it");
    const names = requests.map((request) => (request.tools ?? []).map((tool) => tool.name));
    expect(names[0]).not.toContain(CREATE_WORKFLOW_TOOL_NAME);
    expect(names[1]).toContain(CREATE_WORKFLOW_TOOL_NAME);
  });
});

// ---------------------------------------------------------------------------
// Cold recovery (DWG-10)
// ---------------------------------------------------------------------------

function persistedSession(sessionId: ReturnType<typeof createSessionId>) {
  return {
    id: sessionId,
    projectID: createProjectId("dwf-on-demand"),
    directory: "/workspace/project",
    slug: "dwf-on-demand",
    title: "on demand",
    version: "test",
    taskType: "interactive",
    time: { created: 1, updated: 1 },
  };
}

function userMessage(
  sessionId: ReturnType<typeof createSessionId>,
  text: string,
): MessageWithParts {
  const messageId = createMessageId();
  return {
    info: {
      id: messageId,
      sessionID: sessionId,
      role: "user",
      agent: "pixcode-agent",
      time: { created: 1 },
    },
    parts: [
      { id: createPartId("u"), messageID: messageId, sessionID: sessionId, type: "text", text },
    ],
  } as unknown as MessageWithParts;
}

function assistantToolMessage(
  sessionId: ReturnType<typeof createSessionId>,
  tool: string,
): MessageWithParts {
  const messageId = createMessageId();
  return {
    info: {
      id: messageId,
      sessionID: sessionId,
      role: "assistant",
      agent: "pixcode-agent",
      time: { created: 2, completed: 3 },
      tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
    },
    parts: [
      {
        id: createPartId("t"),
        messageID: messageId,
        sessionID: sessionId,
        type: "tool",
        callID: "call_1",
        tool,
        state: {
          status: "completed",
          input: {},
          output: "ok",
          title: tool,
          metadata: {},
          time: { start: 1, end: 2 },
        },
      },
    ],
  } as unknown as MessageWithParts;
}

function activationEntry(sessionId: ReturnType<typeof createSessionId>): SessionEntryInfo {
  return {
    id: `${sessionId}:runtime-dynamic-workflow-activation`,
    sessionID: sessionId,
    type: SESSION_ENTRY_DYNAMIC_WORKFLOW_ACTIVATION,
    time: { created: 1, updated: 1 },
    data: { activated: true, source: "command" },
  };
}

async function resumeOnDemandRuntime(input: {
  messages: MessageWithParts[];
  entries?: SessionEntryInfo[];
  config?: Record<string, unknown>;
  failActivationWrite?: boolean;
}) {
  const sessionId = createSessionId(`dwf-on-demand-resume-${Math.random().toString(36).slice(2)}`);
  const saveSessionEntry = vi.fn(async (entry: SessionEntryInfo) => {
    if (input.failActivationWrite && entry.type === SESSION_ENTRY_DYNAMIC_WORKFLOW_ACTIVATION)
      throw new Error("disk I/O error");
  });
  const store = {
    getSession: vi.fn(async () => persistedSession(sessionId)),
    messages: vi.fn(async () => input.messages),
    sessionEntries: vi.fn(async ({ type }: { type?: string }) =>
      type === SESSION_ENTRY_DYNAMIC_WORKFLOW_ACTIVATION ? (input.entries ?? []) : [],
    ),
    readTodos: vi.fn(async () => []),
    readTarget: vi.fn(async () => null),
    saveMessage: vi.fn(async () => {}),
    savePart: vi.fn(async () => {}),
    saveSessionEntry,
    updateSession: vi.fn(async () => persistedSession(sessionId)),
  } as unknown as SessionStorePort;
  const runtime = createTestAgentRuntime(
    sessionId,
    { ...ON_DEMAND_CONFIG, ...input.config, workingDirectory: "/workspace/project" },
    {
      eventStore: createTestSessionEventStore(),
      sessionStore: store,
      toolRegistry: createToolRegistry(),
    },
  );
  await runtime.resumeFromStore();
  const activationWrites = saveSessionEntry.mock.calls.filter(
    ([entry]) => (entry as SessionEntryInfo).type === SESSION_ENTRY_DYNAMIC_WORKFLOW_ACTIVATION,
  );
  return { runtime, activationWrites, saveSessionEntry };
}

// Criteria for Skill inactive prompts (launch.md "What the model is told"). Review CR-01: The active state of the subagent is when it is created
// Copied from the parent session, it does not have a `/workflow` entry, so it is in a separate file and gets the prompt "Report to parent agent".
describe("resolveRuntimeDynamicWorkflowToolSurfaceDeferral: inactive form", () => {
  it.each([
    {
      name: "onDemand main session not activated",
      config: ON_DEMAND_CONFIG,
      activated: false,
      expected: "session",
    },
    {
      name: "onDemand subagent not activated (created while the parent is inactive)",
      config: { ...ON_DEMAND_CONFIG, taskType: "subagent_child" as const },
      activated: false,
      expected: "subagent",
    },
    // Review CR-01 Round 2: `/expert` The child session fully expands the parent configuration, the onDemand tag follows, and the birth is not activated.
    // Like the Agent subagent, it does not have a `/workflow` entry and cannot be classified as a session.
    {
      name: "/expert child session under an onDemand parent (workflow_child)",
      config: { ...ON_DEMAND_CONFIG, taskType: "workflow_child" as const },
      activated: false,
      expected: "subagent",
    },
    {
      name: "nested workflow child session under onDemand",
      config: { ...ON_DEMAND_CONFIG, taskType: "nested_workflow_child" as const },
      activated: false,
      expected: "subagent",
    },
    {
      name: "other top-level session with a command entry (fork)",
      config: { ...ON_DEMAND_CONFIG, taskType: "fork" as const },
      activated: false,
      expected: "session",
    },
    { name: "activated main session", config: ON_DEMAND_CONFIG, activated: true, expected: "none" },
    {
      name: "subagent created after the parent is activated (activated at birth)",
      config: { dynamicWorkflowEnabled: true, taskType: "subagent_child" as const },
      activated: true,
      expected: "none",
    },
    {
      name: "rollout disabled",
      config: { dynamicWorkflowEnabled: false, dynamicWorkflowToolsOnDemand: false },
      activated: false,
      expected: "none",
    },
  ])("$name → $expected", ({ config, activated, expected }) => {
    expect(
      resolveRuntimeDynamicWorkflowToolSurfaceDeferral({
        config: config as never,
        dynamicWorkflowToolsActivated: activated,
      }),
    ).toBe(expected);
  });

  it("Main session runtime: session before activation, none after activation (the probe now reads the runtime status)", async () => {
    const runtime = new AgentRuntime(createSessionId("dwf-deferral-live"), ON_DEMAND_CONFIG, {
      eventStore: createTestSessionEventStore(),
      toolRegistry: createToolRegistry(),
    });
    const read = () => resolveRuntimeDynamicWorkflowToolSurfaceDeferral(runtime as never);
    expect(read()).toBe("session");
    await runtime.activateDynamicWorkflowTools({ source: "command" });
    expect(read()).toBe("none");
  });
});

describe("onDemand cold recovery (DWG-10)", () => {
  it("entry is present: there is a tool before the first round, and entry is not rewritten", async () => {
    const { runtime, activationWrites } = await resumeOnDemandRuntime({
      messages: [],
      entries: [activationEntry(createSessionId("any"))],
    });
    expect(runtime.getToolRegistry().has(CREATE_WORKFLOW_TOOL_NAME)).toBe(true);
    expect(activationWrites).toHaveLength(0);
  });

  it("no entry but history contains a `/workflow` user message: activate from history and backfill the entry", async () => {
    const sessionId = createSessionId("h");
    const { runtime, activationWrites } = await resumeOnDemandRuntime({
      messages: [userMessage(sessionId, "hello"), userMessage(sessionId, "/workflow ship it")],
    });
    expect(runtime.getToolRegistry().has(CREATE_WORKFLOW_TOOL_NAME)).toBe(true);
    expect(activationWrites).toHaveLength(1);
    expect((activationWrites[0]![0] as SessionEntryInfo).data).toEqual({
      activated: true,
      source: "resume_history",
    });
  });

  it("There is no entry but there is a call to one of the ten tools in the history (session born in alwaysOn): activation", async () => {
    const sessionId = createSessionId("h2");
    const { runtime } = await resumeOnDemandRuntime({
      messages: [
        userMessage(sessionId, "hello"),
        assistantToolMessage(sessionId, "ListWorkflowRuns"),
      ],
    });
    expect(runtime.getToolRegistry().has(CREATE_WORKFLOW_TOOL_NAME)).toBe(true);
  });

  it("Neither: keep on-demand, don't write entry", async () => {
    const sessionId = createSessionId("h3");
    const { runtime, activationWrites } = await resumeOnDemandRuntime({
      messages: [userMessage(sessionId, "hello"), assistantToolMessage(sessionId, "Read")],
    });
    expect(runtime.getToolRegistry().has(CREATE_WORKFLOW_TOOL_NAME)).toBe(false);
    expect(activationWrites).toHaveLength(0);
  });

  it("After recovery, activation will drop entry (session has been persisted)", async () => {
    const sessionId = createSessionId("h4");
    const { runtime, saveSessionEntry } = await resumeOnDemandRuntime({
      messages: [userMessage(sessionId, "hello")],
    });
    await runtime.activateDynamicWorkflowTools({ source: "run_control" });
    const written = saveSessionEntry.mock.calls
      .map(([entry]) => entry as SessionEntryInfo)
      .filter((entry) => entry.type === SESSION_ENTRY_DYNAMIC_WORKFLOW_ACTIVATION);
    expect(written).toHaveLength(1);
    expect(written[0]!.data).toEqual({ activated: true, source: "run_control" });
  });

  it("If the activation entry fails to be written, the activation will not fail: the tool is in place as usual, and the caller gets true", async () => {
    // Entry is just a shortcut for historical scanning. Without it, cold recovery can still be activated by calling `/workflow` or the workflow tool.
    const sessionId = createSessionId("h5");
    const { runtime, saveSessionEntry } = await resumeOnDemandRuntime({
      messages: [userMessage(sessionId, "hello")],
      failActivationWrite: true,
    });
    await expect(runtime.activateDynamicWorkflowTools({ source: "command" })).resolves.toBe(true);
    expect(runtime.getToolRegistry().has(CREATE_WORKFLOW_TOOL_NAME)).toBe(true);
    expect(
      saveSessionEntry.mock.calls.filter(
        ([entry]) => entry.type === SESSION_ENTRY_DYNAMIC_WORKFLOW_ACTIVATION,
      ),
    ).toHaveLength(1);
  });

  it("alwaysOn does not look at the record when the session is restored, it is activated at birth", async () => {
    const { runtime, activationWrites } = await resumeOnDemandRuntime({
      messages: [],
      config: { dynamicWorkflowToolsOnDemand: false },
    });
    expect(runtime.getToolRegistry().has(CREATE_WORKFLOW_TOOL_NAME)).toBe(true);
    expect(activationWrites).toHaveLength(0);
  });
});

describe("persistedMessagesShowDynamicWorkflow: historical criteria", () => {
  const sessionId = createSessionId("scan");
  it.each([
    { text: "/workflow ship it", expected: true },
    { text: "/workflow", expected: true },
    { text: "  /Workflow do it", expected: true },
    { text: "please /workflow now", expected: false },
    { text: "/workflows list", expected: false },
    { text: "/init", expected: false },
  ])("User text %j → %s", ({ text, expected }) => {
    expect(persistedMessagesShowDynamicWorkflow([userMessage(sessionId, text)])).toBe(expected);
  });

  it("Assistant's tool call only recognizes ten workflow tools; the tool name text in user messages does not count.", () => {
    expect(
      persistedMessagesShowDynamicWorkflow([assistantToolMessage(sessionId, "CreateWorkflow")]),
    ).toBe(true);
    expect(
      persistedMessagesShowDynamicWorkflow([assistantToolMessage(sessionId, "Workflow")]),
    ).toBe(false);
    expect(persistedMessagesShowDynamicWorkflow([userMessage(sessionId, "CreateWorkflow")])).toBe(
      false,
    );
    expect(persistedMessagesShowDynamicWorkflow([])).toBe(false);
  });
});
