import type { StartManagedWorktreeCreationResult } from "./contract.js";

// Example: After starting creation, only the creation record ID is obtained when successful; the progress is read from the creation record pushed by the Host.
export function exampleCreationId(result: StartManagedWorktreeCreationResult): string | null {
  return result.ok ? result.creationId : null;
}
