import {
  pixcodeWorkspaceUpdateDynamicWorkflowPolicyParamsSchema,
  type DynamicWorkflowMode,
} from "@pixcode/shared";
import { parseParams, type PixCodeProtocolAgentServerContext } from "./server-types.js";

/**
 * Dynamic workflow grayscale gate. The decision lies with the Host:
 * It reads `dynamicWorkflow.mode` in `/client/configs`, the CLI only caches the conclusion and never reads the feature key
 * Or override environment variables locally. Isomorphic to off-peak-tool-policy.ts: CLI processes are isolated by workspace,
 * Just cache one copy; createRecord supports legacy create/resume, v4 createSession and v4 cold recovery
 * (subscribe → resumePersistedSession, no host parameter channel) unified reading.
 * It only affects records created/restored later; the tool surface of active records is not recycled (the grayscale midway flipping strategy is the same).
 */
export async function updateDynamicWorkflowPolicy(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
) {
  const params = parseParams(pixcodeWorkspaceUpdateDynamicWorkflowPolicyParamsSchema, rawParams);
  context.appRuntimePreferences.dynamicWorkflowEnabled = params.enabled;
  // mode is only meaningful when it is turned on; it is cleared when it is turned off, so that the expired onDemand will not be used next time it is turned on (only my old Host is released).
  context.appRuntimePreferences.dynamicWorkflowMode = params.enabled ? params.mode : undefined;
  return { workspace: params.workspace, enabled: params.enabled };
}

/** createRecord is written into the two grayscale fields of runtimeConfig (launch.md "On demand: activation" "How the mode travels"). */
export interface DynamicWorkflowRuntimeGate {
  dynamicWorkflowEnabled: boolean;
  dynamicWorkflowToolsOnDemand: boolean;
}

/**
 * The create/resume parameters take precedence this time. If absent, the workspace-level conclusion of the Host synchronized to the process is read; if neither is available, it means shutdown.
 * (fail-closed). mode takes values ​​in the same order, press alwaysOn when both are absent - only publish your old Host pairing to today's behavior.
 * Both fields **must write explicit Boolean**: core defines "absent" as "not participating in grayscale, registering all tools immediately"
 * (Semantics of TUI / headless / workflow_child), sessions created by trusted hosts cannot fall into that exemption.
 */
export function resolveDynamicWorkflowRuntimeGate(
  params: { dynamicWorkflowEnabled?: boolean; dynamicWorkflowMode?: DynamicWorkflowMode },
  preferences: { dynamicWorkflowEnabled: boolean; dynamicWorkflowMode?: DynamicWorkflowMode },
): DynamicWorkflowRuntimeGate {
  const enabled = params.dynamicWorkflowEnabled === true || preferences.dynamicWorkflowEnabled;
  if (!enabled) return { dynamicWorkflowEnabled: false, dynamicWorkflowToolsOnDemand: false };
  const mode = params.dynamicWorkflowMode ?? preferences.dynamicWorkflowMode ?? "alwaysOn";
  return { dynamicWorkflowEnabled: true, dynamicWorkflowToolsOnDemand: mode === "onDemand" };
}
