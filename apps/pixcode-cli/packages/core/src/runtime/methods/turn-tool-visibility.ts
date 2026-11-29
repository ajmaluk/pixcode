import { SEARCH_PLUGINS_TOOL_NAME, SUGGEST_PLUGIN_INSTALL_TOOL_NAME } from "@pixcode/contracts";
import type { AgentRuntimeInternal } from "../internal.js";
import {
  AUTOMATION_MUTATION_TOOL_NAMES,
  AUTOMATION_SELF_PAUSE_TOOL_NAME,
  OFF_PEAK_MUTATION_TOOL_NAMES,
  isAutomationMutationRestrictedTurn,
  isOffPeakCreateRestrictedTurn,
  type RegularTurnLoopState,
} from "./turn-loop-state.js";

export function getTurnTools(runtime: AgentRuntimeInternal, state: RegularTurnLoopState) {
  const disallowed = buildTurnDisallowedTools(state);
  if (state.automationCreateLimitReached) return [];
  const tools = runtime.getTools(state.model);
  return disallowed ? tools.filter((tool) => !disallowed.has(tool.name)) : tools;
}

function buildTurnDisallowedTools(state: RegularTurnLoopState): Set<string> | null {
  const tools = new Set(state.toolDisallowlist ?? []);
  // The same runtime can receive input from the new end and the old end alternately; the existence of the port only means that it is executable, but does not mean that the card can be exposed in this round.
  if (!state.pluginDiscoveryUi) {
    tools.add(SEARCH_PLUGINS_TOOL_NAME);
    tools.add(SUGGEST_PLUGIN_INSTALL_TOOL_NAME);
  }
  if (isAutomationMutationRestrictedTurn(state)) {
    // Reason for fix: The scheduled task execution wheel should only run the task prompt and cannot in turn manage its own definitions.
    // Reserve CronList for read-only querying; all mutations are uniformly hidden at provider request boundaries.
    for (const toolName of AUTOMATION_MUTATION_TOOL_NAMES) {
      tools.add(toolName);
    }
  }
  if (!state.automationId?.trim()) {
    // The only target of CronPauseSelf is the current round of automationId injected by Host admission; ordinary user round,
    // Rounds with only denylist/queryId signals have no pauseable tasks and must be hidden at the provider boundary.
    // Not merged into AUTOMATION_MUTATION_TOOL_NAMES: that group is "execution wheel hiding", here is "non-execution wheel hiding".
    tools.add(AUTOMATION_SELF_PAUSE_TOOL_NAME);
  }
  if (isOffPeakCreateRestrictedTurn(state)) {
    // D49: The idle execution round prohibits the creation of idle tasks (free pool self-amplification); OffPeakList is read-only and reserved.
    // Note that the automation execution wheel does not enter this branch - cron turn press D49-3 to release OffPeakCreate.
    for (const toolName of OFF_PEAK_MUTATION_TOOL_NAMES) {
      tools.add(toolName);
    }
  }
  return tools.size > 0 ? tools : null;
}
