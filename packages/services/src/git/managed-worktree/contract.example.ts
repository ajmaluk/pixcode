import type { GitWorktreeRepo } from "./contract.js";

// Example: Host orchestration completes the task occupancy check before deletion, then calls the git layer to delete, and hands structured errors to the UI.
export async function exampleRemove(repo: GitWorktreeRepo, path: string): Promise<string> {
  const result = await repo.remove({ path });
  return result.ok ? "removed" : result.error.code;
}
