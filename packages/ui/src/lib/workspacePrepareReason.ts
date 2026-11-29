import type { PixCodeProvider } from "@pixcode/shared";

type DraftWorkspacePrepareReason = "mount" | "select-provider";
type WorkspacePrepareReason = DraftWorkspacePrepareReason | "retry" | "first-send";

interface ResolveDraftWorkspacePrepareReasonOptions {
  previousDraftProvider: PixCodeProvider | null;
  previousTaskProvider: PixCodeProvider | null;
  selectedProvider: PixCodeProvider;
  returningFromTask: boolean;
}

export function resolveDraftWorkspacePrepareReason({
  previousDraftProvider,
  previousTaskProvider,
  selectedProvider,
  returningFromTask,
}: ResolveDraftWorkspacePrepareReasonOptions): DraftWorkspacePrepareReason {
  // Bugfix: In the task -> draft scenario, if the user switches the provider first in the task,
  // Previously, it would be uniformly judged as mount, causing the draft to continue to use the configOptions of the previous provider.
  // The model dropdown briefly or even continuously displays old mission models. Here change to "provider change" first press select-provider,
  // Mount is performed only when the provider remains unchanged, taking into account correctness and avoiding invalid loading.
  if (previousDraftProvider === null) {
    return "mount";
  }

  if (returningFromTask) {
    // Bugfix: Users may change the next draft provider through the sidebar when "old task details are still stuck".
    // This will overwrite workspace.selectedProvider in advance, causing the comparison to be based on previousDraftProvider alone.
    // Misjudged as "provider unchanged". Here, priority is given to using the provider that was frozen before the task was cut off as a reference.
    // Make sure task -> draft can correctly identify cross-provider switching and use select-provider to clean up the old configuration.
    const taskProviderBeforeDraft = previousTaskProvider ?? previousDraftProvider;
    return taskProviderBeforeDraft === selectedProvider ? "mount" : "select-provider";
  }

  return previousDraftProvider === selectedProvider ? "mount" : "select-provider";
}

interface ShouldShowDraftWorkspacePrepareLoadingOptions {
  taskId: string | null;
  reason: WorkspacePrepareReason;
  hasHydratedConfigOptions: boolean;
}

export function shouldShowDraftWorkspacePrepareLoading({
  taskId,
  reason,
  hasHydratedConfigOptions,
}: ShouldShowDraftWorkspacePrepareLoadingOptions): boolean {
  if (taskId) {
    return false;
  }

  if (reason === "select-provider") {
    return true;
  }

  // Bugfix: When the first screen is cold started, the selectedProvider will be restored according to the latest selection first.
  // But the model configuration still has to wait for the asynchronous prepareWorkspace to come back.
  // The mount path did not enter loading before, causing the toolbar to display the default Agent first.
  // But there is no "Loading" prompt. This is only added when "there is no configOptions snapshot yet",
  // It not only fixes the problem of no feedback on the first screen, but also avoids repeated flickering when task -> draft.
  return reason === "mount" && !hasHydratedConfigOptions;
}
