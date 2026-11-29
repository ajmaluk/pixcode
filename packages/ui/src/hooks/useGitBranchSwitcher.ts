import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  GitBranchMutationResult,
  GitLocalBranchListResult,
  GitRepositorySummary,
} from "@pixcode/shared";
import { toast } from "@/components/ui/toast.js";
import {
  buildGitBranchAutoCommitMessage,
  getPrimaryGitBranchIssue,
  resolveGitBranchIssueMessageId,
  resolveGitBranchSuccessMessageId,
  summarizeGitBranchIssuePaths,
} from "@/git-branch-switcher/display.js";
import {
  buildGitBranchSwitchAssistState,
  formatGitBranchIssuePathList,
  hasGitCommitIdentity,
  type GitBranchSwitchAssistDialogStep,
  type GitBranchSwitchAssistState,
} from "@/git-branch-switcher/switchAssist.js";
import { useServices } from "@/hooks/useServices.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { getErrorMessage } from "@/lib/errorMessage.js";
import { logger } from "@/logger.js";

interface UseGitBranchSwitcherOptions {
  workspacePath: string;
  scopeKey?: string;
  // gitSummary is the true source of HEAD (feedback in real time by file watcher). Pass in its current branch/HEAD type,
  // Used to discard potentially out-of-date local branch snapshots when the underlying HEAD changes.
  currentBranchName: string | null;
  headRefType: GitRepositorySummary["headRefType"];
  onRefreshGit: () => void;
}

export function useGitBranchSwitcher({
  workspacePath,
  scopeKey = workspacePath,
  currentBranchName,
  headRefType,
  onRefreshGit,
}: UseGitBranchSwitcherOptions) {
  const { gitService } = useServices();
  const { intl, locale } = usePixCodeIntl();
  const numberFormatter = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const scope = useMemo(() => ({ scopeKey, workspacePath }), [scopeKey, workspacePath]);
  const activeScopeRef = useRef<object | null>(scope);
  activeScopeRef.current = scope;
  const isCurrentScope = useCallback(() => activeScopeRef.current === scope, [scope]);
  useEffect(() => {
    activeScopeRef.current = scope;
    return () => {
      if (activeScopeRef.current === scope) activeScopeRef.current = null;
    };
  }, [scope]);
  const [open, setOpen] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [createBranchName, setCreateBranchName] = useState("");
  const [commitMessage, setCommitMessage] = useState("");
  const [commitError, setCommitError] = useState<string | null>(null);
  const [switchAssistStep, setSwitchAssistStep] = useState<GitBranchSwitchAssistDialogStep | null>(
    null,
  );
  const [switchAssistState, setSwitchAssistState] = useState<GitBranchSwitchAssistState | null>(
    null,
  );
  const [branchesResult, setBranchesResult] = useState<GitLocalBranchListResult | null>(null);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [mutationPending, setMutationPending] = useState(false);

  const [renderedScope, setRenderedScope] = useState(scope);
  if (renderedScope !== scope) {
    // Only Git state is reset, Composer cannot be rebuilt with a key that wraps the session content; old asynchronous responses are rejected by scope identity.
    setRenderedScope(scope);
    setOpen(false);
    setCreateDialogOpen(false);
    setCreateBranchName("");
    setCommitMessage("");
    setCommitError(null);
    setSwitchAssistStep(null);
    setSwitchAssistState(null);
    setBranchesResult(null);
    setLoadingBranches(false);
    setMutationPending(false);
  }

  const resetSwitchAssistState = useCallback(() => {
    setSwitchAssistStep(null);
    setSwitchAssistState(null);
    setCommitMessage("");
    setCommitError(null);
  }, []);

  const loadBranches = useCallback(async () => {
    setLoadingBranches(true);

    try {
      const nextResult = await gitService.getLocalBranches({ workspacePath });
      if (isCurrentScope()) setBranchesResult(nextResult);
    } catch (error: unknown) {
      if (!isCurrentScope()) return;
      const message = getErrorMessage(error);
      logger.warn("[GitBranchSwitcher] Failed to read local branch", {
        workspacePath,
        error: message,
      });
      toast(
        intl.formatMessage({ id: "git.branchSwitcher.error.requestFailed" }, { error: message }),
      );
    } finally {
      if (isCurrentScope()) setLoadingBranches(false);
    }
  }, [gitService, intl, workspacePath, isCurrentScope]);

  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    // Key business logic: Once the HEAD of gitSummary changes (such as external command branch cutting, watcher real-time feedback),
    // Just discard the cached local branch snapshot when the drop-down box was last expanded, and let the bottom branch label fall back to gitSummary.branchName.
    // Otherwise, the old value of branchesResult.currentBranchName will block the real branch name for a long time, resulting in "unchanged".
    // Note: This only resets the local UI state and does not trigger any refresh/RPC to avoid reintroducing the refresh<->watcher self-excited loop.
    if (openRef.current) {
      // When the drop-down box is expanded, the real-time list is displayed. Do not clear it to prevent the list from flickering. After closing, it will be re-pulled through loadBranches next time it is expanded.
      return;
    }
    setBranchesResult(null);
  }, [currentBranchName, headRefType]);

  useEffect(() => {
    if (!open) {
      return;
    }

    // Key business logic: The branch list is re-read every time it is expanded to avoid reusing the old snapshot from the last time it was opened after the switch is successful.
    void loadBranches();
  }, [loadBranches, open]);

  const notifyMutationFailure = useCallback(
    (result: GitBranchMutationResult) => {
      const issue = getPrimaryGitBranchIssue(result.issues);
      const messageId = resolveGitBranchIssueMessageId(issue);
      if (!issue) {
        toast(intl.formatMessage({ id: "git.branchSwitcher.error.unknown" }));
        return;
      }

      if (messageId) {
        const { visiblePaths, remainingCount } = summarizeGitBranchIssuePaths(issue.paths);
        const extraPaths =
          remainingCount > 0
            ? intl.formatMessage(
                { id: "git.branchSwitcher.error.moreFiles" },
                { count: numberFormatter.format(remainingCount) },
              )
            : "";
        toast(
          intl.formatMessage(
            { id: messageId },
            {
              branchName: issue.detail ?? result.branchName ?? "",
              paths: formatGitBranchIssuePathList(locale, visiblePaths),
              extraPaths,
            },
          ),
        );
        return;
      }

      const fallbackMessage = issue.detail?.trim() || issue.message.trim();
      toast(
        fallbackMessage.length > 0
          ? fallbackMessage
          : intl.formatMessage({ id: "git.branchSwitcher.error.unknown" }),
      );
    },
    [intl, locale, numberFormatter],
  );

  const prepareSwitchAssistState = useCallback(
    async (result: GitBranchMutationResult): Promise<boolean> => {
      const nextSwitchAssistState = await buildGitBranchSwitchAssistState({
        gitService,
        workspacePath,
        result,
      });
      if (!isCurrentScope()) return true;
      if (!nextSwitchAssistState) {
        return false;
      }

      // Key business logic: Overwrite-type blocking is no longer directly toasted, but converted into a "failed card -> submission -> automatic retry switching" process.
      // This way users can see the actual affected files first and then decide whether to commit the current changes and continue.
      setOpen(false);
      setCreateDialogOpen(false);
      setCommitError(null);
      setCommitMessage("");
      setSwitchAssistState(nextSwitchAssistState);
      setSwitchAssistStep("blocked");
      return true;
    },
    [gitService, workspacePath, isCurrentScope],
  );

  const handleMutationResult = useCallback(
    async (result: GitBranchMutationResult, actionLabel: string) => {
      if (!isCurrentScope()) return;
      if (!result.ok) {
        logger.warn("[GitBranchSwitcher] Branch changes are blocked", {
          workspacePath,
          action: result.action,
          branchName: result.branchName,
          issues: result.issues.map((issue) => issue.code),
        });
        if (await prepareSwitchAssistState(result)) {
          return;
        }
        if (isCurrentScope()) notifyMutationFailure(result);
        return;
      }

      const successMessageId = resolveGitBranchSuccessMessageId(result);
      if (successMessageId && result.branchName) {
        toast(intl.formatMessage({ id: successMessageId }, { branchName: result.branchName }));
      }

      logger.info(`[GitBranchSwitcher] ${actionLabel} succeeded`, {
        workspacePath,
        branchName: result.branchName,
        action: result.action,
        didChange: result.didChange,
        created: result.created,
      });

      setOpen(false);
      setCreateDialogOpen(false);
      setCreateBranchName("");
      resetSwitchAssistState();
      setBranchesResult((current) =>
        current
          ? {
              ...current,
              currentBranchName: result.summary.branchName,
              headRefType: result.summary.headRefType,
              branches: current.branches.map((branch) => ({
                ...branch,
                isCurrent:
                  result.summary.branchName !== null && branch.name === result.summary.branchName,
              })),
            }
          : current,
      );
      // Key business logic: Refresh the global Git status only when branch changes actually occur.
      // A no-op such as switching to the current branch is already a successful result, but there is no need to trigger an additional round of re-pull.
      if (result.didChange || result.created) {
        onRefreshGit();
      }
    },
    [
      intl,
      notifyMutationFailure,
      onRefreshGit,
      prepareSwitchAssistState,
      isCurrentScope,
      resetSwitchAssistState,
      workspacePath,
    ],
  );

  const switchBranch = useCallback(
    async (targetBranchName: string) => {
      setOpen(false);
      setMutationPending(true);

      try {
        const result = await gitService.switchBranch({
          workspacePath,
          targetBranchName,
        });
        await handleMutationResult(result, "switch branch");
      } catch (error: unknown) {
        if (!isCurrentScope()) return;
        const message = getErrorMessage(error);
        logger.warn("[GitBranchSwitcher] Switch branch request failed", {
          workspacePath,
          targetBranchName,
          error: message,
        });
        toast(
          intl.formatMessage({ id: "git.branchSwitcher.error.requestFailed" }, { error: message }),
        );
      } finally {
        if (isCurrentScope()) setMutationPending(false);
      }
    },
    [gitService, handleMutationResult, intl, workspacePath, isCurrentScope],
  );

  const createBranchAndSwitch = useCallback(async () => {
    const branchName = createBranchName.trim();
    if (branchName.length === 0) {
      toast(intl.formatMessage({ id: "git.branchSwitcher.error.invalidBranchName" }));
      return;
    }

    setMutationPending(true);

    try {
      const result = await gitService.createBranchAndSwitch({
        workspacePath,
        branchName,
      });
      await handleMutationResult(result, "Create and switch branches");
    } catch (error: unknown) {
      if (!isCurrentScope()) return;
      const message = getErrorMessage(error);
      logger.warn("[GitBranchSwitcher] Create and switch branch request failed", {
        workspacePath,
        branchName,
        error: message,
      });
      toast(
        intl.formatMessage({ id: "git.branchSwitcher.error.requestFailed" }, { error: message }),
      );
    } finally {
      if (isCurrentScope()) setMutationPending(false);
    }
  }, [createBranchName, gitService, handleMutationResult, intl, workspacePath, isCurrentScope]);

  const openSwitchCommitDialog = useCallback(() => {
    setCommitError(null);
    setSwitchAssistStep("commit");
  }, []);

  const closeSwitchAssistDialog = useCallback(() => {
    resetSwitchAssistState();
  }, [resetSwitchAssistState]);

  const commitAndSwitchBranch = useCallback(async () => {
    if (!switchAssistState) {
      return;
    }

    if (!hasGitCommitIdentity(switchAssistState.identity)) {
      setCommitError(
        intl.formatMessage({
          id: "git.branchSwitcher.commitDialog.identityMissing",
        }),
      );
      return;
    }

    const nextCommitMessage =
      commitMessage.trim() || buildGitBranchAutoCommitMessage(switchAssistState.targetBranchName);

    setCommitError(null);
    setMutationPending(true);

    try {
      logger.info("[GitBranchSwitcher] Start committing and retry switching branches", {
        workspacePath,
        targetBranchName: switchAssistState.targetBranchName,
        stagedPathCount: switchAssistState.stagePaths.length,
      });

      if (switchAssistState.stagePaths.length > 0) {
        await gitService.stagePaths({
          workspacePath,
          paths: switchAssistState.stagePaths,
        });
      }
      await gitService.commit({
        workspacePath,
        message: nextCommitMessage,
      });
      // Confirmed Git operations continue to be completed in the source directory; the new session will not be refreshed after the switch, nor will the results be written back to the new scope.
      if (isCurrentScope()) onRefreshGit();

      const result = await gitService.switchBranch({
        workspacePath,
        targetBranchName: switchAssistState.targetBranchName,
      });
      await handleMutationResult(result, "Switch branches after committing");
    } catch (error: unknown) {
      if (!isCurrentScope()) return;
      const message = getErrorMessage(error);
      logger.warn("[GitBranchSwitcher] Failed to commit and switch branches", {
        workspacePath,
        targetBranchName: switchAssistState.targetBranchName,
        error: message,
      });
      setCommitError(
        intl.formatMessage(
          { id: "git.branchSwitcher.commitDialog.error.requestFailed" },
          { error: message },
        ),
      );
    } finally {
      if (isCurrentScope()) setMutationPending(false);
    }
  }, [
    commitMessage,
    gitService,
    handleMutationResult,
    isCurrentScope,
    intl,
    onRefreshGit,
    switchAssistState,
    workspacePath,
  ]);

  return {
    open,
    setOpen,
    createDialogOpen,
    setCreateDialogOpen,
    createBranchName,
    setCreateBranchName,
    commitMessage,
    setCommitMessage,
    commitError,
    switchAssistStep,
    switchAssistState,
    branchesResult,
    loadingBranches,
    mutationPending,
    switchBranch,
    createBranchAndSwitch,
    openSwitchCommitDialog,
    closeSwitchAssistDialog,
    commitAndSwitchBranch,
  };
}
