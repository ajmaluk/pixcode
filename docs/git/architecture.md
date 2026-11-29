# Git Architecture Design

## Related Documents

- [Git Branch Switching and Creation Low-Level Capability Design](./branch-switching-service-design.md)

## Background

The current project already has a fairly clear layering and cross-end communication skeleton:

- The UI consumes services through hooks without directly accessing low-level implementations
- Desktop / Web / Remote all access business capabilities through `IServiceAccessor` + RPC service paths
- `IPlatformService` carries only actions that must pass through host environments, not ordinary business logic

For Git features to stay maintainable long-term, they should reuse the existing service architecture rather than taking new direct-connection paths.

## Design Goals

- Git capabilities keep unified abstractions across local, remote, and Web runtime modes
- Git-related logic strictly lands within the `Types -> Config -> Repo -> Service -> Runtime -> UI` dependency direction
- Git can read real Git configuration from user environments rather than maintaining a project-specific pseudo Git configuration
- The UI can reuse existing right side panes, diff rendering, and file-tree components, avoiding building another shell

## Non-Goals

- v1 does not build a complete Git client
- v1 does not do rebase / cherry-pick / stash / submodule management
- v1 does not take over users' global Git installations, SSH, GPG, or credential-helper lifecycles
- Session-level rollback and Git-based undo capabilities are outside this document's discussion scope

## Core Judgment

### 1. Git Should Be a Standard Business Service, Not Placed in `IPlatformService`

Adding `IGitService` over existing RPC service paths is recommended.

Reasons:

- Git is not a host action doable only in Electron main, but ordinary business capability
- In Remote mode Git must execute in the remote workspace's environment and cannot bind to local platform layers
- Web mode likewise provides Git capabilities through server-side workspaces and still fits the service layer

This also matches `IPlatformService`'s responsibility boundary: it holds only operations that "must cross host boundaries" such as native dialogs, window controls, and external-link opening.

## Recommended Scheme

### Scheme A: Add an Independent `GitService`, with Local / Remote Sharing One Service Protocol

This is the recommended scheme.

#### High-Level Structure

```mermaid
flowchart LR
  UI["UI / Hooks / Side Pane"] --> Runtime["useGitRepository / useGitActions"]
  Runtime --> RPC["RPC Channel"]
  RPC --> Service["IGitService"]
  Service --> Repo["GitCliRepo"]
  Repo --> Provider["GitCommandProvider"]
  Provider --> Git["System Git CLI"]
```

#### Why Recommended

- Fully fits the existing project's service-oriented architecture
- Local and remote differ only in service implementation sources without binding UI design to any platform
- Git commands, parsing, fault tolerance, and logging all converge uniformly in the service layer
- Later staged/unstaged, branch, commit, and discard extensions will not scatter into the UI

## Layered Design

### Types

Add Git domain DTOs in `packages/shared/src/git.ts`, exported from `packages/shared/src/index.ts`.

At minimum include:

- `GitRepositorySummary`
  - `workspacePath`
  - `repoRoot`
  - `workspaceInRepoPath`
  - `branchName`
  - `headRefType`
  - `ahead`
  - `behind`
  - `isDirty`
  - `isGitAvailable`
  - `isRepository`
- `GitFileChange`
  - `path`
  - `repoRelativePath`
  - `workspaceRelativePath`
  - `x`
  - `y`
  - `kind`
  - `isStaged`
  - `isUntracked`
  - `isConflicted`
- `GitDiffRequest`
- `GitDiffResult`
- `GitIdentity`
  - `userName`
  - `userEmail`
  - `nameSource`
  - `emailSource`

### Config

Add a Git domain configuration layer responsible for:

- Git binary resolution strategies
- Default command parameters
- Timeout, output-size, and log-desensitization rules
- Repo root and workspace subpath relationship judgment strategies

Suggested file:

- `packages/services/src/git/config.ts`

### Providers

To follow the project's "cross-cutting concerns enter through Providers" principle, the Git domain should explicitly introduce a Provider layer.

Split into at least two providers:

- `GitCommandProvider`
  - Uniformly executes `git` commands
  - Handles cwd, env, timeout, stderr, exit codes, and logging
- `GitEnvironmentProvider`
  - Discovers Git binaries
  - Completes safe environment variables
  - Adapts platform differences

The Provider layer handles only "how to execute" and "how to adapt environments", not Git business semantics.

### Repo

The Repo layer is a thin wrapper over the Git CLI carrying no UI semantics.

Suggested file:

- `packages/services/src/git/repo/gitCliRepo.ts`

Suggested responsibilities:

- `resolveRepository(workspacePath)`
- `getStatus(workspacePath)`
- `getDiff(workspacePath, path, staged)`
- `stage(workspacePath, paths)`
- `unstage(workspacePath, paths)`
- `discard(workspacePath, paths, stagedScope)`
- `commit(workspacePath, message)`
- `getIdentity(workspacePath)`

### Service

The Service layer exposes stable semantics to the UI and hides Git CLI details.

Suggested files:

- `packages/services/src/git/git.ts`
- `packages/services/src/git/gitService.ts`

Suggested external interfaces:

- `getRepositorySummary`
- `getChanges`
- `getDiff`
- `getBranchComparison`
- `stagePaths`
- `unstagePaths`
- `discardPaths`
- `commit`
- `getIdentity`
- `refresh`

If subscription-based refresh is needed later, add dynamic events:

- `onDynamicRepositoryEvent(workspacePath)`

### Runtime / UI

The UI layer consumes `IGitService` only through hooks.

Current hooks:

- `packages/ui/src/hooks/useGitRepository.ts`
- `packages/ui/src/hooks/useGitActions.ts`
- `packages/ui/src/hooks/useGitAutoRefresh.ts`

Suggested UI components:

- `GitPane`
- `GitRepositoryHeader`
- `GitChangeSourceSelect`
- `GitChangesTree`
- `GitDiffPanel`
- `GitCommitPanel`

### Data-Source Switching Inside the Git Pane

The Git pane's left side should have a change-source dropdown, with modes switching data sources.

Support four modes:

- `Unstaged`
  - Data source: Git worktree changes relative to the index
  - Main interfaces: `getChanges` / `getDiff`
- `Staged`
  - Data source: Git index changes relative to `HEAD`
  - Main interfaces: `getChanges` / `getDiff`
- `All branch changes`
  - Data source: current-branch differences relative to remote tracking branches
  - Main interface: `getBranchComparison`
- `Last round changes`
  - Data source: the current active task's latest round file-change snapshots
  - Main interface: prefer reusing existing task/per-turn change data without forcing it into `IGitService`

The "Git pane" should be understood as a "unified change-review panel", not as forcing every view into Git service responsibilities.

Among them:

- The first three modes belong to the Git domain over `IGitService`
- `Last round changes` belongs to session-level change review, sharing one tree and diff display shell in the Git pane while staying read-only

Benefits:

- Keeps Git service boundaries clear
- `Last round changes` need not masquerade as Git data for UI entry placement
- Change trees, diff panels, and right-side review experiences still reuse one component set

## Execution Locations for Local, Remote, and Web

### Local Desktop

- `createLocalServices()` registers the local `GitService`
- Git commands execute in local workspaces

### Remote Desktop

- Git must come from remote services like `file/system/terminal`
- Local hosts cannot execute Git for remote workspaces
- Remote windows retain only local setting / credential / broadcast; Git belongs to remote service sets

### Web

- The Web end builds no separate Git implementation
- Git capabilities still come through websocket backend services

Conclusion:

- Git execution locations must match workspaces' real landing points
- Git service ownership aligns with `file/system/terminal`, not `setting`

## Command Strategy

Persist with the system Git CLI rather than introducing JS Git implementations.

Reasons:

- Naturally reuses users' existing Git installations and configurations
- Compatible with real environments such as `includeIf`, platform default paths, and Git for Windows
- Later SSH, credential helper, and line-ending policy encounters deviate less from user expectations

Suggested commands:

- Repository detection
  - `git rev-parse --show-toplevel`
- Status
  - `git status --porcelain=v2 --branch -z`
- Identity reads
  - `git config --get user.name`
  - `git config --get user.email`
  - Use `git config --list --show-origin --null` when sources are needed
- Diff
  - `git diff --no-ext-diff --no-textconv -- <path>`
  - `git diff --cached --no-ext-diff --no-textconv -- <path>`
- Branch comparison
  - `git diff --no-ext-diff --no-textconv @{upstream}...HEAD --`
- Stage
  - `git add -- <path...>`
- Unstage
  - `git restore --staged -- <path...>`
- Discard worktree changes
  - `git restore --worktree -- <path...>`
- Commit
  - `git commit -m <message>`

### Git Subprocess Safe-Invocation Contract

Product-constructed git subprocesses must pass through `GitCommandProvider.run` (`packages/services/src/git/providers/gitCommandProvider.ts`).
Callers pass only subcommands and parameters without assembling safety parameters themselves; the entry uniformly hardens (`buildProductGitArgs`):

1. Fixed prefix `-c core.fsmonitor=`: automatic queries do not execute repository-configured fsmonitor scripts. Opening workspaces does not authorize running those scripts.
2. For subcommands `diff`, `show`, and `log`, append `--no-ext-diff --no-textconv` immediately after the subcommand.
   - `--no-ext-diff` prohibits only external diff drivers (`diff.external` and `diff.<driver>.command`), not `diff.<driver>.textconv`.
   - textconv executes when outputting patches: `diff -p`, `--binary`, `--no-index`, `show`, `log -p`.
     `--numstat`, `--stat`, `--name-only`, and `show <ref>:<path>` do not execute it, and appended parameters have no side effects on them.
   - Both parameters must be carried together; `--binary` does not disable textconv.
3. Callers do not redeclare those parameters, avoiding omissions. `GitCommandExecutionResult.args` retains callers' original parameters, with only actually spawned argv carrying prefixes.

Previews and statistics use original content, worktree patches must apply to original files, and converted display text is not accepted.
This constraint targets only product-constructed commands without rewriting user-explicitly-executed terminal/Bash commands.

Out of scope:

- CLI workflows (`apps/pixcode-cli`'s `workflow-git-world-read.ts`) are independent processes declaring the same two parameters in their construction modules.
  CLI automatic git snapshots (`git-snapshot.ts`) use their own fixed environments and `-c` overrides without passing this entry.

Regression acceptance: `pnpm test:git-invocation`, creating repositories in temporary directories carrying `diff.external`, `diff.<driver>.textconv`, and `core.fsmonitor`
scripts simultaneously; scripts only write invocation markers and output distinguishable text. First confirm markers appear with native git without protection, then invoke
`diff`, `show`, `log -p`, `--no-index`, and `status` through the provider; even when callers bring their own `--no-ext-diff`, assert no markers and patches from original text.

## Repository Roots and Workspace Paths

`workspacePath` does not necessarily equal `repoRoot`.

For example:

- Users open monorepo roots
- Users open package subdirectories under monorepos

The Git domain must therefore retain three path classes simultaneously:

- `workspacePath`
- `repoRoot`
- `workspaceInRepoPath`

Recommended behavior:

- The service layer always executes Git based on `repoRoot`
- The UI displays files "within the current workspace scope" by default
- Add a "show whole repository" toggle later if needed

This avoids confusion from directly seeing other repository areas' changes when workspaces open subdirectories.

## Logging and Observability

Per project constraints, capabilities involving interaction and complex state switching need added logging.

Recommendations:

- The UI layer uniformly uses `packages/ui/src/logger.ts`
- `GitCommandProvider` does not print every Git command by default; Git probing and status queries are high-frequency internal details,
  and troubleshooting should prefer bounded logs at upper-layer one-time lifecycles, failure branches, or dedicated debug entries.

Do not record:

- Complete environment variables
- Sensitive tokens
- Credential helpers' sensitive output

## Combination with Existing Side Panes

The current right shared pane uniformly hosts `browser` and `code-viewer`.

Extend it to:

- `browser`
- `code-viewer`
- `git`

rather than adding another large navigation area parallel to tasks in the left `WorkspaceSidebar`.

Reasons:

- The current left sidebar clearly handles workspace / task navigation
- Git resembles "current workspaces' operation contexts" suited to right-side expansion
- Existing adjustable widths, panel switching, and close logic reuse directly

## Suggested Implementation Order

### Phase 1

- Add `IGitService`
- Connect local / remote paths
- Repository detection, status, diff, stage/unstage, discard, commit
- UI right-side Git pane

### Phase 2

- Support per-hunk operations
- Support finer repo/workspace scope switching
- Support dynamic refresh and file-change subscriptions

## Risks and Discussion Items

- When workspaces open subdirectories, whether Git's default display scope is "current subtree" or "whole repository"
- In remote mode, whether Git user identities display remote effective configurations or both local and remote sources
- Whether the Web end needs complete commit capabilities or starts read-only
- Whether v1 allows direct commits or starts with viewing and staging only

## TODO

- Session-level rollback capability boundaries and interactions, designed separately later
- Whether "Git-based undo" capabilities are needed, evaluated separately later
- If Git checkpoints are introduced in the future, add independent design documents
- Git pane `Last round changes` data-reuse methods, refined later with existing task stores

## Current Recommended Conclusion

- Architecturally add an independent `GitService`
- Execution locations follow workspaces' environments
- Git UI mounts preferentially in the right shared pane
- Build repository-level basic Git pane capabilities first, then gradually extend finer-grained Git features
