import type {
  ModelSelection,
  PixCodeAgentMcpServer,
  PixCodeAutomationScheduleRule,
  PixCodeMcpListMode,
} from "@pixcode/shared";
import type { McpAppsAppToolCallResult, McpAppsAppToolDescriptor } from "@pixcode/shared/mcp-apps";

export interface PixCodeAgentWorkspaceTarget {
  workspacePath: string;
  workspaceIdentity?: string;
  /** Runtime session identity for the remote workspace; only used for isolation/routing, not a replacement for the workspacePath. */
  remoteSessionId?: string;
}

export interface PixCodeAgentPluginMutationTarget extends PixCodeAgentWorkspaceTarget {
  /** Only used by Host observations; not passed to CLI. */
  telemetry?: {
    entry?:
      | "store_list"
      | "store_detail"
      | "side_pane_market"
      | "recommended_prompt"
      | "recommended_ui"
      | "component_settings";
    client_kind?: "desktop" | "mobile";
    trigger?: "user" | "automatic" | "dependency" | "restore" | "sync";
  };
}

export interface PixCodeAgentPluginViewParams extends PixCodeAgentWorkspaceTarget {
  configScope?: "user" | "workspace";
}

export interface PixCodeAgentListMcpServerStatusesParams extends PixCodeAgentWorkspaceTarget {
  mcpServers?: PixCodeAgentMcpServer[];
  mode?: PixCodeMcpListMode;
}

export interface PixCodeAgentAddPluginMarketplaceParams extends PixCodeAgentPluginMutationTarget {
  dryRun?: boolean;
  operationId?: string;
  source: string;
}

export interface PixCodeAgentRemovePluginMarketplaceParams extends PixCodeAgentPluginMutationTarget {
  marketplace: string;
}

export interface PixCodeAgentUpdatePluginMarketplaceParams extends PixCodeAgentPluginMutationTarget {
  marketplace?: string;
  operationId?: string;
}

export interface PixCodeAgentInstallPluginParams extends PixCodeAgentPluginMutationTarget {
  dryRun?: boolean;
  marketplace: string;
  operationId?: string;
  pluginName: string;
  scope?: "user" | "workspace";
}

export interface PixCodeAgentCancelPluginOperationParams {
  operationId: string;
}

export interface PixCodeAgentUninstallPluginParams extends PixCodeAgentPluginMutationTarget {
  marketplace?: string;
  pluginId?: string;
  pluginName?: string;
  removeCache?: boolean;
}

export interface PixCodeAgentUpdatePluginParams extends PixCodeAgentPluginMutationTarget {
  pluginId?: string;
  marketplace?: string;
}

export interface PixCodeAgentRestoreBuiltinPluginParams extends PixCodeAgentPluginMutationTarget {
  pluginId: string;
}

export interface PixCodeAgentConfigurePluginParams extends PixCodeAgentPluginMutationTarget {
  clearOptionKeys?: string[];
  dryRun?: boolean;
  options: Record<string, unknown>;
  pluginId: string;
  scope?: "user" | "workspace";
}

export interface PixCodeAgentResetPluginConfigParams extends PixCodeAgentPluginMutationTarget {
  pluginId: string;
  scope?: "user" | "workspace";
}

export interface PixCodeAgentValidatePluginParams extends PixCodeAgentWorkspaceTarget {
  marketplace?: string;
  pluginName?: string;
  source?: string;
}

export interface PixCodeAgentDescribePluginParams extends PixCodeAgentWorkspaceTarget {
  marketplace: string;
  pluginName: string;
}

export interface PixCodeAgentSetPluginEnabledParams extends PixCodeAgentPluginMutationTarget {
  enabled: boolean;
  operationId?: string;
  pluginId: string;
  scope?: "user" | "workspace";
}

/** Trust or revoke directory plugins declared in project `plugins.dirs` (docs/plugins/workspace-plugin-dir-trust.md). */
export interface PixCodeAgentSetWorkspacePluginTrustParams extends PixCodeAgentWorkspaceTarget {
  pluginRoot: string;
  declarationDigest: string;
  trusted: boolean;
}

// The Plugin dialog references the catalog:
// With sessionId → session-owned frozen catalog (must be routed to the workspace client holding the session);
// Without → workspace current catalog (new draft Picker).
export interface PixCodeAgentPluginReferenceCatalogParams extends PixCodeAgentWorkspaceTarget {
  sessionId?: string;
}

// Composer Skill catalog: Same as Plugin reference, using sessionId to distinguish the workspace current directory and
// Resident Session runtime snapshot; does not participate in the Settings management directory.
export interface PixCodeAgentSkillReferenceCatalogParams extends PixCodeAgentWorkspaceTarget {
  sessionId?: string;
}

/** Plugin UI: UI-initiated `ui://` resource reading. */
export interface PixCodeAgentReadMcpResourceParams extends PixCodeAgentWorkspaceTarget {
  instance: import("@pixcode/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  uri: string;
}

/** `resources/read` initiated by the plug-in UI page; the parameters are the same as readMcpResource, and the result is subject to 8 MiB and mimeType whitelist. */
export type PixCodeAgentReadMcpResourceForUiParams = PixCodeAgentReadMcpResourceParams;

/** Plug-in UI: The UI calls back this plug-in tool; it does not enter the approval flow, and the attribution is failed closed by the agent side catalog. */
export interface PixCodeAgentCallMcpToolForUiParams extends PixCodeAgentWorkspaceTarget {
  instance: import("@pixcode/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  toolName: string;
  arguments?: Record<string, unknown>;
  /** The call id generated by the host, combined with cancelMcpToolCallForUi. */
  callId: string;
}
/** plug-in UI Initiated by the page resources/list,resources/templates/list,subscribe,unsubscribe. */
export interface PixCodeAgentListMcpResourcesForUiParams extends PixCodeAgentWorkspaceTarget {
  instance: import("@pixcode/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  cursor?: string;
}
/** App-Provided Tools: Instance Identity = Session + Sandbox Scope + Generation. */
export interface PixCodeAgentAppToolInstanceForUiParams extends PixCodeAgentWorkspaceTarget {
  instance: import("@pixcode/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  scopeId: string;
  generation: number;
}
export interface PixCodeAgentRegisterAppToolsForUiParams extends PixCodeAgentAppToolInstanceForUiParams {
  tools: McpAppsAppToolDescriptor[];
}
export interface PixCodeAgentAppToolCallForUiParams extends PixCodeAgentAppToolInstanceForUiParams {
  callId: string;
}
export interface PixCodeAgentResolveAppToolCallForUiParams extends PixCodeAgentAppToolCallForUiParams {
  result?: McpAppsAppToolCallResult;
  error?: { message: string };
}
export interface PixCodeAgentMcpResourceSubscriptionForUiParams extends PixCodeAgentWorkspaceTarget {
  instance: import("@pixcode/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  scopeId: string;
  generation: number;
  uri: string;
}
export interface PixCodeAgentCancelMcpToolCallForUiParams extends PixCodeAgentWorkspaceTarget {
  instance: import("@pixcode/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  callId: string;
}
export interface PixCodeAgentResolveSuggestedPluginReferenceParams extends PixCodeAgentWorkspaceTarget {
  stableId: string;
  operationId: string;
  clientMode: "desktop-continuous" | "web-remote-replayable";
  deliveryKind: "desktop-continuous" | "web-remote-replayable";
}

// ---- Scheduled task (automation) management parameters ----

export interface PixCodeAgentCreateAutomationParams extends PixCodeAgentWorkspaceTarget {
  projectId?: string | null;
  title: string;
  cronExpr: string;
  relativeDelayMinutes?: number;
  prompt: string;
  modelSelection?: ModelSelection;
  mode?: string;
  recurring?: boolean;
  maxRuns?: number;
  endAt?: number;
  scheduleRule?: PixCodeAutomationScheduleRule;
}

export interface PixCodeAgentUpdateAutomationParams extends PixCodeAgentWorkspaceTarget {
  automationId: string;
  title?: string;
  cronExpr?: string;
  prompt?: string;
  modelSelection?: ModelSelection | null;
  mode?: string | null;
  recurring?: boolean;
  maxRuns?: number | null;
  endAt?: number | null;
  scheduleRule?: PixCodeAutomationScheduleRule | null;
  scheduleEditedByUser?: boolean;
}

export interface PixCodeAgentAutomationIdParams extends PixCodeAgentWorkspaceTarget {
  automationId: string;
}

export interface PixCodeAgentSetAutomationEnabledParams extends PixCodeAgentWorkspaceTarget {
  automationId: string;
  enabled: boolean;
}

export interface PixCodeAgentDeleteAutomationRunParams extends PixCodeAgentWorkspaceTarget {
  runId: string;
}
