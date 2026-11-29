import type { ModelToolContract } from "../deps.js";
import { registerBuiltInTools } from "../deps.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { resolveEmbeddedSearchBranchCapability } from "../../embedded-search/capability.js";
import {
  resolveBuiltInToolAllowlist,
  resolveRuntimeAgentAlwaysBackground,
  resolveRuntimeDisallowedTools,
  resolveRuntimeDynamicWorkflowToolsIncluded,
} from "../helpers/tool-allowlist.js";
import { isToolNameDisallowed } from "../../tool/tool-visibility.js";

export function resolveRuntimeEmbeddedSearchEnabled(runtime: AgentRuntimeInternal): boolean {
  const builtInToolAllowlist = resolveBuiltInToolAllowlist(runtime.config);
  const decision = resolveEmbeddedSearchBranchCapability({
    // bashAvailable means "Bash will eventually be registered", so the same resolved list must be used when registering.
    // There is no Bash in the current structural disabling, so the results here remain unchanged; using the same helper is to prevent both sides from drifting when the list changes in the future.
    bashAvailable:
      (builtInToolAllowlist === undefined || builtInToolAllowlist.includes("Bash")) &&
      !isToolNameDisallowed("Bash", resolveRuntimeDisallowedTools(runtime.config)),
  });
  return decision.useEmbeddedSearchBranch;
}

export function refreshBranchAwareBuiltInTools(runtime: AgentRuntimeInternal): void {
  const embeddedSearchEnabled = resolveRuntimeEmbeddedSearchEnabled(runtime);
  if (embeddedSearchEnabled) {
    runtime.registry.unregister("Glob");
    runtime.registry.unregister("Grep");
  }

  registerBuiltInTools(runtime.registry, {
    bashTimeoutPolicy: runtime.config.bashTimeoutPolicy,
    includeSkill: Boolean(runtime.skillPort),
    includeAgent: Boolean(runtime.subagentPort),
    embeddedSearchEnabled,
    // This function is the **second**
    // Register the portal and deliberately only pass a streamlined set of options. For "Register only true" gates (OffPeak / Cron / Workflow...)
    // Omitting is safe; but the polarity of the dynamic workflow grayscale gate is opposite - "open when absent", omitting is equivalent to shaving off the first assembly
    // The ten tools are added back unchanged when the shell is initialized (registry.register will overwrite the entry with the same name,
    // silentDuplicateWarnings also swallows the warning, so the whole process is silent). Derivation therefore must be done with runtime-tools.ts
    // Sharing the same helper, the judgment cannot be rewritten here.
    includeDynamicWorkflow: resolveRuntimeDynamicWorkflowToolsIncluded(runtime),
    // The Agent background switch is also "on in absence", and omitting it will change the Agent with the switch off back to the state where it is always in the background during refresh.
    agentAlwaysBackground: resolveRuntimeAgentAlwaysBackground(runtime.config),
    // There are two implementations of the session tool with the same name. The refresh must follow the running position selected for the first assembly and cannot fall back to the other one.
    sessionControlKind: runtime.sessionControlKind,
    allowedTools: resolveBuiltInToolAllowlist(runtime.config),
    // Same as grayscale gate: structural disablement (inferred by taskType) must share resolveRuntimeDisallowedTools with the first assembly.
    // In the past, only the user-configured toolDisallowlist was passed here, so after the shell was initialized or activated on demand, the sub-runtime was in
    // The workflow tool that was removed from the first assembly was added back mid-session (Z-011).
    disallowedTools: resolveRuntimeDisallowedTools(runtime.config),
    silentDuplicateWarnings: true,
  });
  runtime.invalidateToolCache();
}

export function filterEmbeddedSearchRuntimeVisibleTools(
  runtime: AgentRuntimeInternal,
  tools: ModelToolContract[],
): ModelToolContract[] {
  if (!resolveRuntimeEmbeddedSearchEnabled(runtime)) return tools;
  return tools.filter((tool) => tool.name !== "Glob" && tool.name !== "Grep");
}
