import type { PixCodeProvider } from "@pixcode/shared";
import type { WorkspacePixCodeUIState } from "@/store/pixcodeSessionStore.js";

interface ResolveWorkspaceSwitchDraftProviderOptions {
  currentSelectedProvider: PixCodeProvider;
  targetWorkspacePath: string;
  targetWorkspaceIdentity?: string;
  workspaces: Record<string, WorkspacePixCodeUIState | undefined>;
}

export function resolveWorkspaceSwitchDraftProvider({
  currentSelectedProvider,
  targetWorkspacePath,
  targetWorkspaceIdentity,
  workspaces,
}: ResolveWorkspaceSwitchDraftProviderOptions): PixCodeProvider {
  const workspaceKey = targetWorkspaceIdentity?.trim() || targetWorkspacePath;
  const targetWorkspaceState = workspaces[workspaceKey] ?? workspaces[targetWorkspacePath];

  // When switching workspaces in an empty state and creating a new draft directly, the "source workspace currently selected Agent" was always
  // Forcibly writing to the target workspace will cause the Agent just used by the target project to be overwritten.
  // Here, priority is given to the provider that has been remembered by the target workspace, and the current selection is only inherited when the target has not yet established UI state.
  return targetWorkspaceState?.selectedProvider ?? currentSelectedProvider;
}
