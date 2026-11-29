/**
 * PixCode Agent Slash Commands convenient hook
 *
 * Returns the list of available slash commands broadcast by Agent in the current workspace.
 */
import {
  usePixCodeSessionStore,
  selectWorkspacePixCodeState,
} from "../store/pixcodeSessionStore.js";

export function useSlashCommands(workspacePath: string, workspaceIdentity?: string) {
  return usePixCodeSessionStore(
    (state) => selectWorkspacePixCodeState(state, workspacePath, workspaceIdentity).slashCommands,
  );
}
