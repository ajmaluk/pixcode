import {
  AMEND_WORKFLOW_TOOL_NAME,
  CREATE_WORKFLOW_TOOL_NAME,
  EVAL_WORKFLOW_SNIPPET_TOOL_NAME,
  GET_WORKFLOW_RUN_TOOL_NAME,
  LIST_MODELS_TOOL_NAME,
  LIST_SAVED_WORKFLOWS_TOOL_NAME,
  LIST_WORKFLOW_RUNS_TOOL_NAME,
  FILL_WORKFLOW_HOLE_TOOL_NAME,
  RESOLVE_WORKFLOW_QUESTION_TOOL_NAME,
  RESPOND_TO_COORDINATOR_TOOL_NAME,
  RESUME_WORKFLOW_RUN_TOOL_NAME,
  SAVE_WORKFLOW_TOOL_NAME,
} from "@pixcode/contracts";
import { createSessionId } from "@pixcode/contracts";
import { describe, expect, it } from "vitest";
import { AgentRuntime } from "../src/runtime.js";
import { createTestSessionEventStore } from "./test-event-store.js";
import { EXPLORE_AGENT_ALLOWED_TOOLS } from "../src/subagent/explore-tools.js";
import {
  resolveBuiltInToolAllowlist,
  resolveRuntimeDisallowedTools,
} from "../src/runtime/helpers/tool-allowlist.js";
import { registerBuiltInTools } from "../src/tool/handlers/index.js";
import { createToolRegistry } from "../src/tool/registry.js";
import type { AgentRuntimeConfig } from "../src/runtime/types.js";

function config(patch: Partial<AgentRuntimeConfig>): AgentRuntimeConfig {
  return patch as AgentRuntimeConfig;
}

describe("resolveBuiltInToolAllowlist", () => {
  it("keeps RespondToCoordinator after the Explore child intersection", () => {
    expect(
      resolveBuiltInToolAllowlist(
        config({
          taskType: "subagent_child",
          toolset: "explore",
          toolAllowlist: [...EXPLORE_AGENT_ALLOWED_TOOLS, RESPOND_TO_COORDINATOR_TOOL_NAME],
        }),
      ),
    ).toContain(RESPOND_TO_COORDINATOR_TOOL_NAME);
  });

  it("does not add RespondToCoordinator to a main Explore runtime", () => {
    expect(
      resolveBuiltInToolAllowlist(
        config({
          toolset: "explore",
          toolAllowlist: [...EXPLORE_AGENT_ALLOWED_TOOLS, RESPOND_TO_COORDINATOR_TOOL_NAME],
        }),
      ),
    ).not.toContain(RESPOND_TO_COORDINATOR_TOOL_NAME);
  });

  it("adds RespondToCoordinator to a custom child allowlist", () => {
    expect(
      resolveBuiltInToolAllowlist(
        config({
          taskType: "subagent_child",
          toolset: "main",
          toolAllowlist: ["Read"],
        }),
      ),
    ).toEqual(["Read", RESPOND_TO_COORDINATOR_TOOL_NAME]);
  });

  it("keeps an unrestricted general child allowlist unrestricted", () => {
    expect(
      resolveBuiltInToolAllowlist(config({ taskType: "subagent_child", toolset: "main" })),
    ).toBeUndefined();
  });

  it("keeps an unrestricted workflow child allowlist unrestricted", () => {
    expect(
      resolveBuiltInToolAllowlist(config({ taskType: "workflow_child", toolset: "main" })),
    ).toBeUndefined();
  });

  it("keeps a custom main allowlist unchanged", () => {
    expect(
      resolveBuiltInToolAllowlist(config({ toolset: "main", toolAllowlist: ["Read"] })),
    ).toEqual(["Read"]);
  });
});

// workflow_child forces yolo and interaction events are not mirrored to the parent session, CreateWorkflow's alwaysAsk will
// Issue a confirmation request that no one can see in the child (see docs/dynamic-workflow/launch.md "Recorded exceptions").
// SaveWorkflow is enqueued for the same root cause: it also declares alwaysAsk. ResumeWorkflowRun enqueues the same root cause
//(2026-08-29): Restoring a run is equivalent to re-executing the entire script, and its alwaysAsk also has no window to pop up in the child.
// ResolveWorkflowQuestion is the fourth one, and it adheres to another invariant (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md):
// The right to answer questions in the upgrade Q&A only belongs to the party who created the workflow, and children are not allowed to make decisions for it.
describe("resolveRuntimeDisallowedTools", () => {
  it("excludes the always-ask workflow tools from workflow-child runtimes", () => {
    const disallowed = resolveRuntimeDisallowedTools(config({ taskType: "workflow_child" }));
    expect(disallowed).toEqual([
      CREATE_WORKFLOW_TOOL_NAME,
      AMEND_WORKFLOW_TOOL_NAME,
      SAVE_WORKFLOW_TOOL_NAME,
      RESUME_WORKFLOW_RUN_TOOL_NAME,
      RESOLVE_WORKFLOW_QUESTION_TOOL_NAME,
      FILL_WORKFLOW_HOLE_TOOL_NAME,
      LIST_WORKFLOW_RUNS_TOOL_NAME,
      GET_WORKFLOW_RUN_TOOL_NAME,
    ]);
  });

  it("merges with an existing turn disallowlist instead of replacing it", () => {
    expect(
      resolveRuntimeDisallowedTools(
        config({ taskType: "workflow_child", toolDisallowlist: ["CronCreate"] }),
      ),
    ).toEqual([
      "CronCreate",
      CREATE_WORKFLOW_TOOL_NAME,
      AMEND_WORKFLOW_TOOL_NAME,
      SAVE_WORKFLOW_TOOL_NAME,
      RESUME_WORKFLOW_RUN_TOOL_NAME,
      RESOLVE_WORKFLOW_QUESTION_TOOL_NAME,
      FILL_WORKFLOW_HOLE_TOOL_NAME,
      LIST_WORKFLOW_RUNS_TOOL_NAME,
      GET_WORKFLOW_RUN_TOOL_NAME,
    ]);
  });

  it("does not duplicate an already disallowed CreateWorkflow", () => {
    expect(
      resolveRuntimeDisallowedTools(
        config({ taskType: "workflow_child", toolDisallowlist: [CREATE_WORKFLOW_TOOL_NAME] }),
      ),
    ).toEqual([
      CREATE_WORKFLOW_TOOL_NAME,
      AMEND_WORKFLOW_TOOL_NAME,
      SAVE_WORKFLOW_TOOL_NAME,
      RESUME_WORKFLOW_RUN_TOOL_NAME,
      RESOLVE_WORKFLOW_QUESTION_TOOL_NAME,
      FILL_WORKFLOW_HOLE_TOOL_NAME,
      LIST_WORKFLOW_RUNS_TOOL_NAME,
      GET_WORKFLOW_RUN_TOOL_NAME,
    ]);
  });

  // Reason for repair: The run introspection set is read through the dwf run port. The sub-runtime does not hold the port according to the invariant, and will only report there.
  // workflow_introspection_unavailable (Online 10-20: 155 calls to workflow child all failed).
  it.each(["subagent_child", "nested_workflow_child"] as const)(
    "removes the run introspection tools from a %s runtime, which holds no run port",
    (taskType) => {
      expect(
        resolveRuntimeDisallowedTools(config({ taskType, toolDisallowlist: ["CronCreate"] })),
      ).toEqual(["CronCreate", LIST_WORKFLOW_RUNS_TOOL_NAME, GET_WORKFLOW_RUN_TOOL_NAME]);
    },
  );

  it("keeps the run introspection tools registered in a main runtime", () => {
    const main = createToolRegistry();
    registerBuiltInTools(main, { disallowedTools: resolveRuntimeDisallowedTools(config({})) });
    expect(main.has(LIST_WORKFLOW_RUNS_TOOL_NAME)).toBe(true);
    expect(main.has(GET_WORKFLOW_RUN_TOOL_NAME)).toBe(true);

    const child = createToolRegistry();
    registerBuiltInTools(child, {
      disallowedTools: resolveRuntimeDisallowedTools(config({ taskType: "subagent_child" })),
    });
    expect(child.has(LIST_WORKFLOW_RUNS_TOOL_NAME)).toBe(false);
    expect(child.has(GET_WORKFLOW_RUN_TOOL_NAME)).toBe(false);
    // ListSavedWorkflows reads the definition list without going through the run port, and the sub-runtime is retained as usual.
    expect(child.has(LIST_SAVED_WORKFLOWS_TOOL_NAME)).toBe(true);
  });

  it("leaves other task types on their configured disallowlist", () => {
    expect(resolveRuntimeDisallowedTools(config({}))).toBeUndefined();
    expect(resolveRuntimeDisallowedTools(config({ toolDisallowlist: ["CronCreate"] }))).toEqual([
      "CronCreate",
    ]);
  });

  // Structural half: the ban takes effect by **taskType**, so it doesn't depend on whether the persona gear happens to narrow it down.
  // DEFAULT_DISALLOWED_TOOLS of bootstrap is the second step that is deliberately repeated (following the double-column precedent of CreateWorkflow),
  // Only the "default" stall is covered; this one covers all workflow children, and the new persona stall will not be opened in the future.
  it("keeps ResolveWorkflowQuestion out of every workflow child, whatever the persona profile", () => {
    // When there is no turn-level list (equivalent to a narrowed gear with no reduction in persona), the structural ban is still in effect.
    const registry = createToolRegistry();
    registerBuiltInTools(registry, {
      disallowedTools: resolveRuntimeDisallowedTools(config({ taskType: "workflow_child" })),
    });
    expect(registry.has(RESOLVE_WORKFLOW_QUESTION_TOOL_NAME)).toBe(false);
  });

  // Identity boundaries of the response tool (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md): Yes for main session, not for actor session -
  // The whole point of escalation is to hand over the judgment to the party who created the workflow. Letting another actor answer it is to quietly
  // It degenerates into mutual persuasion between actors. Actor session bans are handled by bootstrap's workflowActorToolPolicy
  // Issue (DEFAULT_DISALLOWED_TOOLS), what is broken here is its effect on the registry.
  it("registers ResolveWorkflowQuestion in a main runtime but not in an actor session", () => {
    const mainRegistry = createToolRegistry();
    registerBuiltInTools(mainRegistry, {
      disallowedTools: resolveRuntimeDisallowedTools(config({})),
    });
    expect(mainRegistry.has(RESOLVE_WORKFLOW_QUESTION_TOOL_NAME)).toBe(true);

    // actor session: persona's "default" setting reduces it (the list comes from bootstrap, simulated here by the same name).
    const actorRegistry = createToolRegistry();
    registerBuiltInTools(actorRegistry, {
      disallowedTools: resolveRuntimeDisallowedTools(
        config({
          taskType: "workflow_child",
          toolDisallowlist: [RESOLVE_WORKFLOW_QUESTION_TOOL_NAME],
        }),
      ),
    });
    expect(actorRegistry.has(RESOLVE_WORKFLOW_QUESTION_TOOL_NAME)).toBe(false);
  });

  it("keeps the tool out of the registry for a workflow child but not for a main runtime", () => {
    const childRegistry = createToolRegistry();
    registerBuiltInTools(childRegistry, {
      disallowedTools: resolveRuntimeDisallowedTools(config({ taskType: "workflow_child" })),
    });
    expect(childRegistry.has(CREATE_WORKFLOW_TOOL_NAME)).toBe(false);
    expect(childRegistry.has(RESUME_WORKFLOW_RUN_TOOL_NAME)).toBe(false);

    const mainRegistry = createToolRegistry();
    registerBuiltInTools(mainRegistry, {
      disallowedTools: resolveRuntimeDisallowedTools(config({})),
    });
    expect(mainRegistry.has(CREATE_WORKFLOW_TOOL_NAME)).toBe(true);
    expect(mainRegistry.has(RESUME_WORKFLOW_RUN_TOOL_NAME)).toBe(true);
  });
});

// The workflow sub-session can only read the reply of one round. The completion notification after the background sub-agent has no reader, so the switch is not viewed and the fixed button is pressed to close.
// Run (07-subagent.md "PixCode current implementation"). Use public construction rather than calling helpers directly: prove that this rule is used for first assembly.
describe("AgentRuntime: The Agent of the workflow sub-session is fixedly turned off by pressing the switch.", () => {
  it.each([
    { taskType: "workflow_child", optionalBackground: true },
    { taskType: "interactive", optionalBackground: false },
  ] as const)("taskType $taskType", ({ taskType, optionalBackground }) => {
    const runtime = new AgentRuntime(
      createSessionId(`agent-always-background-${taskType}`),
      { taskType, subagents: { alwaysBackground: true } },
      { eventStore: createTestSessionEventStore(), toolRegistry: createToolRegistry() },
    );
    const agentInput = runtime.getToolRegistry().get("Agent")?.inputSchema as
      | { properties?: Record<string, unknown> }
      | undefined;
    expect(agentInput?.properties).toBeDefined();
    expect(Object.hasOwn(agentInput!.properties!, "run_in_background")).toBe(optionalBackground);
  });
});

// docs/dynamic-workflow/launch.md "Gray release" DWG-03 / DWG-04.
// Specifications 0.14 / 0.15: ListModels **not** in this list - this list is also a cold recovery activation criterion, and is only for selecting models
// Calling ListModels once does not mean that the session has used the workflow. There are other conditions for its registration: it must be registered only if there is a consumer (see use case below).
const GATED_DYNAMIC_WORKFLOW_TOOL_NAMES = [
  CREATE_WORKFLOW_TOOL_NAME,
  AMEND_WORKFLOW_TOOL_NAME,
  SAVE_WORKFLOW_TOOL_NAME,
  LIST_SAVED_WORKFLOWS_TOOL_NAME,
  EVAL_WORKFLOW_SNIPPET_TOOL_NAME,
  LIST_WORKFLOW_RUNS_TOOL_NAME,
  GET_WORKFLOW_RUN_TOOL_NAME,
  RESUME_WORKFLOW_RUN_TOOL_NAME,
  RESOLVE_WORKFLOW_QUESTION_TOOL_NAME,
  // White space completion advances and retreats with the grayscale gate: no run in the closed state will reach the white space, leaving it will only point to non-existent objects.
  FILL_WORKFLOW_HOLE_TOOL_NAME,
];

describe("registerBuiltInTools: dynamic workflow grayscale gate", () => {
  const GATED_TOOL_NAMES = GATED_DYNAMIC_WORKFLOW_TOOL_NAMES;

  it("When includeDynamicWorkflow:false, none of the ten tools are registered.", () => {
    const registry = createToolRegistry();
    registerBuiltInTools(registry, { includeDynamicWorkflow: false });
    for (const name of GATED_TOOL_NAMES) {
      expect({ name, registered: registry.has(name) }).toEqual({ name, registered: false });
    }
    // Spec 0.15: When grayscale is turned off and there is no session control, both consumers of ListModels are not present and it is not registered.
    expect(registry.has(LIST_MODELS_TOOL_NAME)).toBe(false);
  });

  // Specification 0.15: There is a consumer CreateSession in session control, and the grayscale is closed and registered as usual.
  it.each(["cli", "app"] as const)(
    "with session control (%s) present, ListModels is registered even when the rollout is disabled",
    (sessionControlKind) => {
      const registry = createToolRegistry();
      registerBuiltInTools(registry, { includeDynamicWorkflow: false, sessionControlKind });
      expect(registry.has(LIST_MODELS_TOOL_NAME)).toBe(true);
      for (const name of GATED_TOOL_NAMES) expect(registry.has(name)).toBe(false);
    },
  );

  // Grayscale closing is only for dynamic workflows: the difference between opening the door and closing the door must be exactly these ten.
  // Inversely, the old `Workflow` (/expert script channel) is also preserved - its door is always only includeWorkflow,
  // There is no more or less grayscale.
  // When there is no session control, ListModels come in and out with Grayscale (its only consumer at this time is CreateWorkflow), and the difference is eleven.
  it("The difference between closing the door and opening the door is ten workflow tools plus ListModels, not one more tool", () => {
    const enabled = createToolRegistry();
    registerBuiltInTools(enabled, { includeDynamicWorkflow: true, includeWorkflow: true });
    const disabled = createToolRegistry();
    registerBuiltInTools(disabled, { includeDynamicWorkflow: false, includeWorkflow: true });

    const registeredWhenDisabled = new Set(disabled.list());
    expect(
      enabled
        .list()
        .filter((name) => !registeredWhenDisabled.has(name))
        .toSorted(),
    ).toEqual([...GATED_TOOL_NAMES, LIST_MODELS_TOOL_NAME].toSorted());
  });

  // Absent means fully enabled (in-process embedded side); standalone CLI's TUI / headless press --workflow-mode to explicitly pass true/false (DWG-04).
  it.each([{ includeDynamicWorkflow: undefined }, { includeDynamicWorkflow: true }])(
    "when absent or true, all ten tools are registered: %j",
    (options) => {
      const registry = createToolRegistry();
      registerBuiltInTools(registry, options);
      for (const name of GATED_TOOL_NAMES) {
        expect({ name, registered: registry.has(name) }).toEqual({ name, registered: true });
      }
    },
  );
});

// Grayscale gate jumps from runtimeConfig to the registry (runtime-tools.ts): different from off-peak,
// The criterion is not the presence of the port, but an explicit false written by the Host or standalone CLI entry.
describe("AgentRuntime: dynamicWorkflowEnabled to tool registry", () => {
  it.each([
    { config: { dynamicWorkflowEnabled: false }, registered: false },
    { config: { dynamicWorkflowEnabled: true }, registered: true },
    // In-process embedders do not write this field and must retain all tools.
    { config: {}, registered: true },
  ])("config %j", ({ config: runtimeConfig, registered }) => {
    const registry = createToolRegistry();
    new AgentRuntime(createSessionId("gray-release"), runtimeConfig, {
      eventStore: createTestSessionEventStore(),
      toolRegistry: registry,
    });
    expect(registry.has(CREATE_WORKFLOW_TOOL_NAME)).toBe(registered);
    expect(registry.has(RESOLVE_WORKFLOW_QUESTION_TOOL_NAME)).toBe(registered);
  });
});

// Regression (2026-09-16): There are two entrances to the registration page. The second one (branch refresh) originally missed the grayscale door, so ten tools
// It is added back unchanged when the Bash shell is initialized. The real trigger path is initializeSessionShellEnvironmentIfNeeded,
// So here is the public method instead of directly adjusting the internal refreshBranchAwareBuiltInTools.
describe("AgentRuntime: The gray gate is still established after branch refresh", () => {
  const CMD_SHELL_SELECTION = {
    dialect: "cmd",
    display: { name: "CMD" },
    id: "cmd",
    label: "CMD",
    path: "cmd.exe",
    source: "user-config",
  } as const;

  it.each([
    { config: { dynamicWorkflowEnabled: false }, registered: false },
    { config: { dynamicWorkflowEnabled: true }, registered: true },
    { config: {}, registered: true },
  ])("config %j", ({ config: runtimeConfig, registered }) => {
    const runtime = new AgentRuntime(createSessionId("gray-release-refresh"), runtimeConfig, {
      eventStore: createTestSessionEventStore(),
      toolRegistry: createToolRegistry(),
    });
    // After first assembly.
    expect(runtime.getToolRegistry().has(CREATE_WORKFLOW_TOOL_NAME)).toBe(registered);

    // For shell initialization before the first real user execution, refreshBranchAwareBuiltInTools is used internally.
    expect(runtime.initializeSessionShellEnvironmentIfNeeded(CMD_SHELL_SELECTION)).toBe(true);

    const registry = runtime.getToolRegistry();
    for (const name of GATED_DYNAMIC_WORKFLOW_TOOL_NAMES) {
      expect({ name, registered: registry.has(name) }).toEqual({ name, registered });
    }
    // Spec 0.15: The runtime here has no session control, the only consumer of ListModels is CreateWorkflow,
    // Therefore, the first assembly and the branch refresh both follow the grayscale - the refresh cannot produce a different tool surface than the first assembly.
    expect(registry.has(LIST_MODELS_TOOL_NAME)).toBe(registered);
    // Reverse assertion: The responsibility of refreshing itself (Glob/Grep under the embedded search branch) is not affected.
    // The ordinary tool surface is still there under the three values.
    expect(registry.has("Read")).toBe(true);
  });
});

// Regression (Z-011): Structural disablement (inferred according to taskType) only received the first assembly, and only the branch refresh entry was passed
// User-configured toolDisallowlist, so that after shell initialization or on-demand activation, the child runtime is retrieved mid-session.
// The workflow tool that was shaved off (online 3.17.x: the number of workflow child tools is +5, the child agent is +2, and the run introspection tool must report
// workflow_introspection_unavailable). Both real refresh paths use public methods, which is the same as the gray gate use case above.
describe("AgentRuntime: Structural disable still holds after branch refresh", () => {
  const CMD_SHELL_SELECTION = {
    dialect: "cmd",
    display: { name: "CMD" },
    id: "cmd",
    label: "CMD",
    path: "cmd.exe",
    source: "user-config",
  } as const;

  const RUN_INTROSPECTION_TOOL_NAMES = [LIST_WORKFLOW_RUNS_TOOL_NAME, GET_WORKFLOW_RUN_TOOL_NAME];
  const WORKFLOW_CHILD_BANNED_TOOL_NAMES = [
    CREATE_WORKFLOW_TOOL_NAME,
    AMEND_WORKFLOW_TOOL_NAME,
    SAVE_WORKFLOW_TOOL_NAME,
    RESUME_WORKFLOW_RUN_TOOL_NAME,
    RESOLVE_WORKFLOW_QUESTION_TOOL_NAME,
    FILL_WORKFLOW_HOLE_TOOL_NAME,
    ...RUN_INTROSPECTION_TOOL_NAMES,
  ];

  const TASK_TYPES = [
    { taskType: "workflow_child", banned: WORKFLOW_CHILD_BANNED_TOOL_NAMES },
    { taskType: "subagent_child", banned: RUN_INTROSPECTION_TOOL_NAMES },
    { taskType: "nested_workflow_child", banned: RUN_INTROSPECTION_TOOL_NAMES },
    // Reverse: After the main session is refreshed, there are more than ten tools, and structural disabling cannot be accidentally damaged.
    { taskType: undefined, banned: [] },
  ] as const;

  function registeredWorkflowTools(runtime: AgentRuntime): string[] {
    const registry = runtime.getToolRegistry();
    return GATED_DYNAMIC_WORKFLOW_TOOL_NAMES.filter((name) => registry.has(name));
  }

  function modelVisibleWorkflowTools(runtime: AgentRuntime): string[] {
    const visible = new Set(runtime.getTools().map((tool) => tool.name));
    return GATED_DYNAMIC_WORKFLOW_TOOL_NAMES.filter((name) => visible.has(name));
  }

  function expectedWorkflowTools(banned: readonly string[]): string[] {
    return GATED_DYNAMIC_WORKFLOW_TOOL_NAMES.filter((name) => !banned.includes(name));
  }

  it.each(TASK_TYPES)("the tool surface for $taskType is unchanged after shell initialization", ({ taskType, banned }) => {
    const runtime = new AgentRuntime(
      createSessionId(`structural-disallow-shell-${taskType ?? "main"}`),
      { taskType },
      { eventStore: createTestSessionEventStore(), toolRegistry: createToolRegistry() },
    );
    // After the first assembly, read getTools once to fill the cache: refresh must invalidate the cache.
    expect(registeredWorkflowTools(runtime)).toEqual(expectedWorkflowTools(banned));
    expect(modelVisibleWorkflowTools(runtime)).toEqual(expectedWorkflowTools(banned));

    // For shell initialization before the first real user execution, refreshBranchAwareBuiltInTools is used internally.
    expect(runtime.initializeSessionShellEnvironmentIfNeeded(CMD_SHELL_SELECTION)).toBe(true);

    expect(registeredWorkflowTools(runtime)).toEqual(expectedWorkflowTools(banned));
    expect(modelVisibleWorkflowTools(runtime)).toEqual(expectedWorkflowTools(banned));
    expect(runtime.getToolRegistry().has("Read")).toBe(true);
  });

  it.each(TASK_TYPES)(
    "after on-demand activation, $taskType gets only the workflow tools that are not disabled",
    async ({ taskType, banned }) => {
      const runtime = new AgentRuntime(
        createSessionId(`structural-disallow-activate-${taskType ?? "main"}`),
        { taskType, dynamicWorkflowEnabled: true, dynamicWorkflowToolsOnDemand: true },
        { eventStore: createTestSessionEventStore(), toolRegistry: createToolRegistry() },
      );
      expect(registeredWorkflowTools(runtime)).toEqual([]);

      // Activation also re-registers all built-in tools via refreshBranchAwareBuiltInTools.
      await expect(runtime.activateDynamicWorkflowTools({ source: "command" })).resolves.toBe(true);

      expect(registeredWorkflowTools(runtime)).toEqual(expectedWorkflowTools(banned));
      expect(modelVisibleWorkflowTools(runtime)).toEqual(expectedWorkflowTools(banned));
    },
  );
});

// Grayscale gate not only manages the registration interface, but also manages the description (docs/dynamic-workflow/launch.md "Gray release"):
// There is a line in the provider description of Agent/Task that "CreateWorkflow is mandatory when the user names the workflow".
// The tool is not in the registry when it is closed, leaving this sentence will only point the model to a tool that does not exist.
// The two registration entries share options.includeDynamicWorkflow, so the description after branch refresh must also be consistent.
describe("Agent/Task describes the line of adding and deleting workflows with the grayscale gate", () => {
  function descriptionsOf(options: { includeDynamicWorkflow?: boolean }): {
    agent: string;
    task: string;
  } {
    const registry = createToolRegistry();
    registerBuiltInTools(registry, { includeAgent: true, ...options });
    const agent = registry.get("Agent")?.metadata.description ?? "";
    const task = registry.get("Task")?.metadata.description ?? "";
    return { agent, task };
  }

  it("When closing, the descriptions of Agent and Task no longer mention CreateWorkflow.", () => {
    const { agent, task } = descriptionsOf({ includeDynamicWorkflow: false });
    expect(agent).not.toContain("CreateWorkflow");
    expect(task).not.toContain("CreateWorkflow");
    // Reverse assertion: only remove that line, the description ontology is still there.
    expect(agent).toContain("Launch a new agent");
    expect(task).toContain("Claude Code-compatible alias");
  });

  it.each([{ includeDynamicWorkflow: true }, {}])("that line is kept when enabled or absent: %j", (options) => {
    const { agent, task } = descriptionsOf(options);
    expect(agent).toContain("CreateWorkflow");
    expect(task).toContain("CreateWorkflow");
  });
});

it("normalizes LocalToolSearch scope rules to the existing search capability", () => {
  const allowedTools = resolveBuiltInToolAllowlist(
    config({
      toolset: "explore",
      toolAllowlist: ["LocalToolSearch", "Read"],
    }),
  );
  expect(allowedTools).toEqual(["ToolSearch", "Read"]);
  const registry = createToolRegistry();
  registerBuiltInTools(registry, { allowedTools });
  expect(registry.get("LocalToolSearch")).toBe(registry.get("ToolSearch"));
  const denied = createToolRegistry();
  registerBuiltInTools(denied, { disallowedTools: ["LocalToolSearch"] });
  expect(denied.has("ToolSearch")).toBe(false);
  expect(denied.has("LocalToolSearch")).toBe(false);
});
