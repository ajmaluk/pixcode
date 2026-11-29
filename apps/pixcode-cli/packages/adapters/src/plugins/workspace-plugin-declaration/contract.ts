/**
 * workspace-plugin-declaration External contract: Declaration summary and discovery access for project directory plug-ins.
 * Spec: docs/plugins/workspace-plugin-dir-trust.md.
 */
import type { PluginWorkspaceTrust, WorkspacePluginDiscovery } from "@pixcode/contracts";

/** Read text; if the file does not exist, undefined will be returned, and other errors will be thrown upward. */
export type WorkspacePluginTextReader = (path: string) => Promise<string | undefined>;

export interface WorkspacePluginDeclarationContract {
  /** Key to the plugin root relative to the workspace directory (`/` separated); pure calculation, no IO. */
  workspacePluginRootKey(workspaceRoot: string, rootPath: string): string;
  /**
   * Read the disk directly to check a project's plug-in directory and calculate the statement summary for re-verification when trust writes. Read only, no plug-in code is executed.
   * Returns undefined when there is no manifest available in the directory.
   */
  inspectWorkspacePluginRoot(input: {
    workspaceRoot: string;
    rootPath: string;
  }): Promise<{ pluginName: string; pluginRoot: string; declarationDigest: string } | undefined>;
}

export type { PluginWorkspaceTrust, WorkspacePluginDiscovery };
