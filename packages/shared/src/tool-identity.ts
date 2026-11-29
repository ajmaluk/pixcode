export const PIXCODE_KNOWN_TOOL_NAMES = [
  "Read",
  "Write",
  "Edit",
  "ApplyPatch",
  "Bash",
  "Glob",
  "Grep",
  "WebFetch",
  "WebSearch",
  "web_search",
  "TodoRead",
  "TodoWrite",
  "GoalRead",
  "ReadSessionContext",
  "AskUserQuestion",
  "SendMessage",
  "RespondToCoordinator",
  "TaskOutput",
  "TaskStop",
  "js",
  "js_reset",
  "js_add_node_module_dir",
  "mcp__node_repl__js",
  "mcp__node_repl__js_reset",
  "mcp__node_repl__js_add_node_module_dir",
  "Agent",
  "Task",
  "Skill",
  "CreateWorkflow",
  // Revision entry: register into workflow family so the confirmation modal selects the run-confirmation block by family;
  // tool rows dispatch by name first (resolveRenderer.ts) so family fallback does not swallow it.
  "AmendWorkflow",
  // Hole-filling (docs/dynamic-workflow/launch.md "The FillWorkflowHole tool"): registered into workflow family
  // like AmendWorkflow, while tool rows dispatch by name to CreateWorkflow renderer.
  "FillWorkflowHole",
  // Wire name is snake_case submit_result (unique in the repo); underscore must be literal,
  // otherwise UI identity falls back to unknown and dynamic workflow actor submissions hit raw fallback renderer.
  "submit_result",
] as const;

export type PixCodeKnownToolName = (typeof PIXCODE_KNOWN_TOOL_NAMES)[number];

export type PixCodeToolFamily =
  | "file-read"
  | "file-write"
  | "shell"
  | "search"
  | "web-fetch"
  | "todo"
  | "ask-user-question"
  | "agent"
  | "skill"
  | "goal"
  | "session-context"
  | "message"
  | "task-control"
  | "node-repl"
  | "workflow";

const TOOL_FAMILY_BY_NAME: Record<PixCodeKnownToolName, PixCodeToolFamily> = {
  Read: "file-read",
  Write: "file-write",
  Edit: "file-write",
  ApplyPatch: "file-write",
  Bash: "shell",
  Glob: "search",
  Grep: "search",
  WebFetch: "web-fetch",
  WebSearch: "search",
  web_search: "search",
  TodoRead: "todo",
  TodoWrite: "todo",
  GoalRead: "goal",
  ReadSessionContext: "session-context",
  AskUserQuestion: "ask-user-question",
  SendMessage: "message",
  RespondToCoordinator: "message",
  TaskOutput: "task-control",
  // Without TaskStop registered, UI identity falls back to unknown and raw fallback renderer.
  TaskStop: "task-control",
  js: "node-repl",
  js_reset: "node-repl",
  js_add_node_module_dir: "node-repl",
  // node_repl is exposed by MCP so the UI tool name carries the MCP prefix;
  // registering only the old built-in name would cause the dedicated REPL renderer to fall back to unknown.
  mcp__node_repl__js: "node-repl",
  mcp__node_repl__js_reset: "node-repl",
  mcp__node_repl__js_add_node_module_dir: "node-repl",
  Agent: "agent",
  Task: "agent",
  Skill: "skill",
  CreateWorkflow: "workflow",
  AmendWorkflow: "workflow",
  FillWorkflowHole: "workflow",
  submit_result: "workflow",
};

const TOOL_NAME_BY_LOWER = new Map<string, PixCodeKnownToolName>(
  PIXCODE_KNOWN_TOOL_NAMES.map((toolName) => [toolName.toLowerCase(), toolName]),
);

export function normalizePixCodeToolName(
  value: string | null | undefined,
): PixCodeKnownToolName | null {
  const normalized = value?.trim();
  if (!normalized) {
    return null;
  }

  return TOOL_NAME_BY_LOWER.get(normalized.toLowerCase()) ?? null;
}

export function getPixCodeToolFamilyForName(
  value: string | null | undefined,
): PixCodeToolFamily | null {
  const toolName = normalizePixCodeToolName(value);
  return toolName ? TOOL_FAMILY_BY_NAME[toolName] : null;
}

export function isPixCodeToolFamily(
  value: string | null | undefined,
  family: PixCodeToolFamily,
): boolean {
  return getPixCodeToolFamilyForName(value) === family;
}

export function isPixCodeFileContentWriteToolName(value: string | null | undefined): boolean {
  return normalizePixCodeToolName(value) === "Write";
}
