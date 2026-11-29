import { stat, readFile, realpath } from "node:fs/promises";
import type { WorkspaceHookTrustIdentityFs } from "./contract.js";
import { resolveWorkspaceHookTrustIdentity } from "./index.js";

// Example: Host-side adaptation of a read-only port using node:fs/promises to resolve a workspace Trust identity.
const nodeFs: WorkspaceHookTrustIdentityFs = {
  readFile: (path) => readFile(path, "utf8"),
  realpath: (path) => realpath(path),
  stat: async (path) => {
    const info = await stat(path).catch(() => null);
    return info ? { isFile: info.isFile(), isDirectory: info.isDirectory() } : null;
  },
};

export async function exampleTrustIdentity(workspacePath: string, dataBaseDir: string) {
  return await resolveWorkspaceHookTrustIdentity({ workspacePath, dataBaseDir }, nodeFs);
}
