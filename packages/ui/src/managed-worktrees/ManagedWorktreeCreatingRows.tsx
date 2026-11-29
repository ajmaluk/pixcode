// The task line for "Creating worktree" under the sidebar project (docs/git/worktree.md §3.3).
// The row set only comes from the creation record of Host; click to switch to the project workspace and display this record in the main area.
import { LoaderCircle, TriangleAlertIcon } from "lucide-react";
import { memo, useCallback } from "react";
import type { ManagedWorktreeCreation } from "@pixcode/shared";
import { TID_WORKTREE_CREATING_ROW } from "@pixcode/shared/test-ids";
import { cn } from "@/components/lib/utils.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { useTabStoreApi } from "@/store/TabStoreProvider.js";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";
import { useManagedWorktreeCreations } from "./useManagedWorktreeCreations.js";

export const ManagedWorktreeCreatingRows = memo(function ManagedWorktreeCreatingRows({
  projectId,
}: {
  projectId: string;
}) {
  const creations = useManagedWorktreeCreations().filter(
    (creation) => creation.projectId === projectId,
  );
  if (creations.length === 0) return null;
  return (
    <>
      {creations.map((creation) => (
        <CreatingRow key={creation.id} creation={creation} />
      ))}
    </>
  );
});

function CreatingRow({ creation }: { creation: ManagedWorktreeCreation }) {
  const { intl } = usePixCodeIntl();
  const tabStore = useTabStoreApi();
  const viewWorktreeCreation = usePixCodeSessionStore((state) => state.viewWorktreeCreation);
  const active = usePixCodeSessionStore((state) => {
    const workspace = state.getWorkspaceState(creation.workspacePath);
    return workspace.activeTaskId === null && workspace.draftWorktreeCreationId === creation.id;
  });
  const open = useCallback(() => {
    const tabs = tabStore.getState();
    if (!tabs.activateTabByPath(creation.workspacePath)) tabs.addTab(creation.workspacePath);
    viewWorktreeCreation(creation.workspacePath, creation.id);
  }, [creation.id, creation.workspacePath, tabStore, viewWorktreeCreation]);
  const failed = creation.phase === "failed";
  const title =
    creation.promptText?.trim() ||
    intl.formatMessage({ id: "git.managedWorktree.creation.forkTitle" });
  return (
    <div className="py-px">
      <button
        type="button"
        data-testid={TID_WORKTREE_CREATING_ROW}
        data-phase={creation.phase}
        onClick={open}
        className={cn(
          "flex h-8 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left text-ui-base",
          active ? "bg-selected" : "hover:bg-surface-hover",
        )}
      >
        <span className="min-w-0 flex-1 truncate text-foreground">{title}</span>
        <span className="flex shrink-0 items-center gap-1 text-ui-sm text-foreground-subtle">
          {failed ? (
            <TriangleAlertIcon className="size-3.5 text-destructive" />
          ) : (
            <LoaderCircle className="size-3.5 animate-spin" />
          )}
          {intl.formatMessage({
            id: failed
              ? "git.managedWorktree.creation.failed"
              : "git.managedWorktree.creation.sidebarRow",
          })}
        </span>
      </button>
    </div>
  );
}
