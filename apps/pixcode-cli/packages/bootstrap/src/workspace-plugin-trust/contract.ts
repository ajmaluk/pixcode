/**
 * workspace-plugin-trust external contract: the only owner of the project directory plug-in trust record.
 * Spec: docs/plugins/workspace-plugin-dir-trust.md.
 */
import type { ConfigResult } from "@pixcode/adapters/config";
import type { Logger, WorkspacePluginDiscovery } from "@pixcode/contracts";

export type WorkspacePluginTrustReasonCode =
  | "workspace_plugin_declaration_changed"
  | "workspace_plugin_trust_unavailable";

export interface WorkspacePluginTrustTarget {
  workingDirectory: string;
  workspaceIdentity?: string;
  env?: Record<string, string | undefined>;
}

export interface WorkspacePluginTrustContract {
  /**
   * Read the project candidate directory and the trust record of this workspace, and let the plug-in discover the access. Read-only; returns undefined if there are no candidates.
   * When the storage cannot be read out, it will be treated as no trust (fail closed), and only warn will be recorded.
   */
  resolveWorkspacePluginDiscovery(
    input: WorkspacePluginTrustTarget & { configResult: ConfigResult; logger?: Logger },
  ): Promise<WorkspacePluginDiscovery | undefined>;
  /**
   * Writing or revoking a trust will be completed in the file lock and returned after atomic placement. Reread the current statement when trusting, and return inconsistent digests
   * declaration_changed and not written. Idempotent: Only the latest record of the same plug-in root is retained. Only affects new sessions created later.
   */
  setWorkspacePluginTrust(
    input: WorkspacePluginTrustTarget & {
      pluginRoot: string;
      declarationDigest: string;
      trusted: boolean;
      userConfigPath?: string;
    },
  ): Promise<{ accepted: boolean; reasonCode?: WorkspacePluginTrustReasonCode }>;
}
