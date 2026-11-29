# managed-worktree-repo

Git adapter for managed worktree, specifications see `docs/git/worktree.md` §3.4, §3.6, §6.3, §6.5.

- `list`: parse `git worktree list --porcelain -z`, and only return entries located in `<dataBaseDir>/.pixcode/worktrees/<bucket>/<name>` and `.git` as files; when the directory is missing, the mark is `missing`.
- `create`: parse the starting point commit, when the project home directory is a warehouse subdirectory, verify that the subdirectory exists in the starting point; non-recursive mkdir atoms occupy the bucket, execute `git worktree add --detach`; when `carryChanges` is read, the staged/unstaged patches and untracked files are read-only in the source checkout, and applied after checkout (`carry-failed`); then press `.worktreeinclude` to checkout from the main source Copy ignored files (`copy-failed`). If any step fails, only this bucket will be rolled back and prune.
- `remove`: Only accept managed worktree roots; first do dirty pre-check to return the structured reason, then execute `git worktree remove` (add `--force` when `force`), and empty buckets will be deleted together. Task occupancy checking is done by the caller.
- All git calls go through the same `GitCommandProvider`, inheriting its environment isolation (clearing `GIT_DIR`, etc.). Use `ManagedWorktreeErrorCode` for errors and do not rely on git error text for process judgment.
