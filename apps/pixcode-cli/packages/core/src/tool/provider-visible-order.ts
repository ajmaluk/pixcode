import { isMcpToolName } from "../mcp/name.js";

const SORTED_PROVIDER_TOOL_NAMES = new Set([
  "Agent",
  "AskUserQuestion",
  "Bash",
  "CronCreate",
  "CronDelete",
  "CronList",
  "CronUpdate",
  "Edit",
  "EnterPlanMode",
  "EnterWorktree",
  "ExitPlanMode",
  "ExitWorktree",
  "Glob",
  "Grep",
  "LSP",
  "NotebookEdit",
  "Read",
  "ScheduleWakeup",
  "SendMessage",
  "Skill",
  "TaskCreate",
  "TaskGet",
  "TaskList",
  "TaskOutput",
  "TaskStop",
  "TaskUpdate",
  "TodoRead",
  "TodoWrite",
  "ToolSearch",
  "WaitForMcpServers",
  "WebFetch",
  "WebSearch",
  "Workflow",
  "Write",
]);

// Tools in the list are sorted by name, and tools outside the list are listed next in registration order;
// MCP tools are sorted by name at the end, and the order has nothing to do with the server connection order.
export function orderProviderVisibleToolContracts<T extends { name: string }>(
  tools: readonly T[],
): T[] {
  const referenceTools: T[] = [];
  const localTools: T[] = [];
  const mcpTools: T[] = [];
  for (const tool of tools) {
    if (SORTED_PROVIDER_TOOL_NAMES.has(tool.name)) {
      referenceTools.push(tool);
    } else if (isMcpToolName(tool.name)) {
      mcpTools.push(tool);
    } else {
      localTools.push(tool);
    }
  }

  return [...referenceTools.sort(byName), ...localTools, ...mcpTools.sort(byName)];
}

// Reason for fix: localeCompare without locale follows the process language setting (e.g. da-DK sorts "aa" after "z"),
// When the language setting is restored in the same session, the bytes of the tools segment change and the cache becomes invalid. Fixed en-US to be in the same order as in the original common environment.
const TOOL_NAME_SORT_LOCALE = "en-US";

function byName(left: { name: string }, right: { name: string }): number {
  return left.name.localeCompare(right.name, TOOL_NAME_SORT_LOCALE);
}
