/**
 * workspace-plugin-declaration Standard call example: Recalculate the digest based on the current contents of the disk and compare before trust writing.
 */
import type { WorkspacePluginDeclarationContract } from "./contract.js";

export async function exampleWorkspacePluginDeclaration(
  contract: WorkspacePluginDeclarationContract,
  reviewedDigest: string,
): Promise<boolean> {
  const current = await contract.inspectWorkspacePluginRoot({
    workspaceRoot: "/Users/dev/project",
    rootPath: "/Users/dev/project/plugins/demo",
  });
  return current?.declarationDigest === reviewedDigest;
}
