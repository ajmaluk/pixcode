# Git Auto Refresh

## Background

Top Git op portal and bottom Git branch switches rely on `useGitRepository` Read `GitRepositorySummary`. History is realized only after workspace switching, Git pane opening, user refreshing manually, and Git operation is completed; If the user changes the file or turns the branch in an external editor, the UI will stay in the old state.

## Achieved

`useGitAutoRefresh` Based on the platform and the platform of the workspace Host when currently visible and Git is available `gitSummary.autoRefreshWatchPaths` Registration `fileWatcherService.watch()`. Git service returns only from Git itself gitdir/common-dir Metadata path to avoid using the workspace content path as a source of cross-sharing over-the-counter listening facts; This is compatible with the Monorepo subdirectories and linked worktree.

- macOS / Windows workspace: Retains the recursive watcher of the workspace content path and supplements the Git metadata path.
- Linux workspace (including local Linux, SSH, WSL, Docker: only listen to Git metadata path, not listen to the whole workspace. Recursive on Linux `fs.watch` You need to go through a directory and you're slow-mounting or large-generated directories to block workspace host, and then delay it. task/session RPC.
- Workspace Host has not returned, or the old server submary still carries workspace content path: following Linux 's conservative policy, not registering workspace recurs to watcher; Manual refreshing and refreshing links after the Git operation has been completed remain unchanged.

After the event arrives, the hook will do a minute of tremors and trigger the existing ones. `onRefreshGit()`. Reuse the original `gitRefreshVersion` Refresh the link.

This link covers:

- macOS / Windows External Editor re-evaluates the status of the ditty after modifying, creating, deleting the file.
- External commands for all platforms to switch branches, submissions, stage/unstage Then, the bottom part will be named and push/commit \_Other Organiser
- The external editor of Linux workspace's work tree will not be updated by workingspace watcher-activated instantity; This post is part of our special coverage Global Voices 2011. PixCode/Git The existing refreshing links remain unchanged after the operation has been completed.
- Remote workspace continues to pass workspace-scoped Service registers watcher; WSL/SSH/Docker Platform fact from the remote Host `systemService.info()`, the desktop platform cannot be used to judge. When a remote disconnect or a platform does not support a watch, the listening failure is recorded only in warn, and the manual and operational update is maintained.

## Take it or leave it

There is no fixed-spaced round of inquiries. The roundup will continue to occur in large warehouses and remote workspaces, Git CLI/RPC (a) Costs; The event triggers only the workspace model that is refreshed when the actual changes in the file system are made, and is more suitable for desktop-end and Web remote-controlled sharing.

## Large warehouse status downgraded.

`git status --untracked-files=all` The detailed output may exceed the output budget of the Git command because hundreds of thousands of untraceable files are contained in the cache directory or the creation product. This is not the time to scale up the budget directly: the untraceable file count lines are read individually when the details are returned, and the UI is updated to go up to tens of thousands of times and the file is sent for reading.

Git repo has to be current after the first detailed state has been detected. `repoRoot` Do the downgrading of running capacity:

- Re-enforcement `git status --untracked-files=normal`, fold untraceed directories into cataloguing records, ensuring that branches, tracked change, ditty states and operational untraceable access points can still return.
- Following the repo example, use a folding mode directly and no longer triggers a detailed command that is necessarily excessive.
- The downgrade is only in the actual path syntax. `repoRoot` Build key, not used `workspaceIdentity`; The Git service process is naturally isolated from the far end of the service.
- The warehouse at normal size is still in use `--untracked-files=all`, the syntax of the document-by-document display remains unchanged.
- The first downgrade is one. `warn` Follow-up updates do not repeat identical warnings; Collapse mode continues to be processed as a true failure while still overstretching, without decomposing the cut-off Git output.
