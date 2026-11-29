import type { GitRepositorySummary } from "@pixcode/shared";

type GitActionMenuPrimaryActionId = "commit" | "push";

export function canRenderGitActionMenu(options: {
  actionAvailable: boolean;
  commitEnabled: boolean;
  pushEnabled: boolean;
}): boolean {
  // Bugfix: Before the Git operation entry at the top, the created branch is treated as an empty state.
  // As a result, clean warehouses that do not need to be pushed still display Create branch, as if the user is prompted to create a new branch.
  // Here, the entry is only rendered when there is an executable commit / push workflow, and branch creation is reserved as an auxiliary action in the menu.
  return options.actionAvailable && (options.commitEnabled || options.pushEnabled);
}

export function canUseGitActionMenu(
  summary: Pick<GitRepositorySummary, "isGitAvailable" | "isRepository">,
): boolean {
  return summary.isGitAvailable && summary.isRepository;
}

export function resolveGitActionMenuPrimaryAction(options: {
  actionAvailable: boolean;
  commitEnabled: boolean;
  pushEnabled: boolean;
}): GitActionMenuPrimaryActionId | null {
  // Key business logic: The main button only carries submission or push; creating branches remains in the drop-down menu.
  // In this way, a clean warehouse can still create branches through the menu, but "submit or push" will not be mistakenly triggered to create a branch.
  if (options.actionAvailable && options.commitEnabled) {
    return "commit";
  }

  if (options.actionAvailable && options.pushEnabled) {
    return "push";
  }

  return null;
}

export function canPushGitBranch(
  summary: Pick<
    GitRepositorySummary,
    "headRefType" | "branchName" | "trackingBranchName" | "ahead"
  >,
): boolean {
  const branchName = summary.branchName?.trim() ?? "";
  if (summary.headRefType !== "branch" || branchName.length === 0) {
    return false;
  }

  return !summary.trackingBranchName || summary.ahead > 0;
}
