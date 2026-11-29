import type { IManagedWorktreeService } from "./contract.js";

// Example: The admin popup reads the project's managed worktree and deletes the first one when no tasks are occupied.
export async function exampleCleanup(service: IManagedWorktreeService, projectId: string) {
  const { groups } = await service.listWorktrees({ projectId });
  const first = groups[0]?.worktrees.find((worktree) => worktree.tasks.length === 0);
  return first ? await service.removeWorktree({ projectId, path: first.path }) : null;
}
