/**
 * workspace-plugin-trust Standard call example: When setting the page point "Trust", use the summary displayed in the list to write the trust.
 */
import type { WorkspacePluginTrustContract } from "./contract.js";

export async function exampleWorkspacePluginTrust(
  trust: WorkspacePluginTrustContract,
  shown: { pluginRoot: string; declarationDigest: string },
): Promise<boolean> {
  const result = await trust.setWorkspacePluginTrust({
    workingDirectory: "/Users/dev/project",
    pluginRoot: shown.pluginRoot,
    declarationDigest: shown.declarationDigest,
    trusted: true,
  });
  // declaration_changed means that the declaration has changed after review, and the caller should pull the list again and let the user see it again.
  return result.accepted;
}
