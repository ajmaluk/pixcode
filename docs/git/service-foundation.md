# Git Low-Level Service Implementation Summary

Updated: 2026-04-09

## This Round's Goal

This round implements only Git's low-level services and communication architecture, without connecting upper Git pane real interactions.

Completed scope:

- Completed Git RPC DTOs in `packages/shared/src/git.ts`
- Registered the `git` service channel in `packages/shared/src/channels.ts`
- Landed the `config -> providers -> repo -> service` structure in `packages/services/src/git/`
- Connected `IGitService` across local, remote, and Web service paths
- Added service-layer tests verifying real Git CLI execution

## Implementation Relationship Diagram

```mermaid
flowchart LR
  UI["UI / Hooks (connected later)"] --> Accessor["IServiceAccessor.gitService"]
  Accessor --> RPC["ProxyChannel / RPC"]

  RPC -->|"Desktop Local"| Local["Local Host Process"]
  RPC -->|"Desktop Remote"| Remote["Remote pixcode-server"]
  RPC -->|"Web"| Web["WebSocket -> pixcode-server"]

  Local --> GitService["GitService"]
  Remote --> GitService
  Web --> GitService

  GitService --> Repo["GitCliRepo"]
  Repo --> Env["GitEnvironmentProvider"]
  Repo --> Cmd["GitCommandProvider"]

  Env --> GitCLI["System Git CLI"]
  Cmd --> GitCLI
  GitCLI --> GitConfig["Users' real Git configurations"]
  GitCLI --> WorkspaceRepo["Git repositories in workspace environments"]
```

This diagram corresponds to two core principles:

- Upper layers always access Git capabilities only through unified `IGitService` protocols without perceiving execution locations
- Git commands truly execute in service instances on workspaces' sides, not fixed to local platform layers

## Directory Structure

```text
packages/services/src/git/
  config.ts
  git.ts
  gitService.ts
  providers/
    gitEnvironmentProvider.ts
    gitCommandProvider.ts
  repo/
    gitCliTypes.ts
    gitCliHelpers.ts
    gitCliRepo.ts
```

## Layer Responsibilities

### Config

Handles Git domain static rules and utility methods:

- Git binary candidate paths
- Default timeout / output-size limits
- Command execution environment variables
- Cross-platform path normalization
- Repo path and workspace scope judgments

### Providers

The `Providers` layer handles only "how to execute", not Git business semantics.

#### GitEnvironmentProvider

Responsibilities:

- Resolve available Git binaries in current environments
- Cache probing results, avoiding repeated `git --version` execution
- Generate unified Git execution environment variables

#### GitCommandProvider

Responsibilities:

- Uniformly execute Git CLI
- Control `cwd`, `env`, timeouts, and output sizes
- Record commands, durations, exit codes, stdoutBytes, and stderrSummary

### Repo

`GitCliRepo` is a thin wrapper over the system Git CLI whose responsibility is "turning raw Git output into structured data".

Currently covered:

- Repository resolution
- status
- diff
- branch comparison
- stage / unstage / discard / commit
- identity

Pure parsing logic is split into `gitCliHelpers.ts`, including:

- `git status --porcelain=v2 -z` parsing
- `git diff --numstat -z` parsing
- Diff result availability judgments
- Path normalization and repo boundary checks

### Service

`GitService` exposes stable RPC semantics upward without letting the UI directly perceive Git CLI details.

Key responsibilities:

- Scope-filter by current `workspacePath`
- Map repo-layer raw states into `GitFileChange`
- Uniformly converge high-level semantics such as branch comparison, identity, and refresh

## Key Implementation Flows

### 1. Repository Resolution

`GitCliRepo.resolveRepository()`'s flow:

1. Find available Git binaries through `GitEnvironmentProvider`
2. Execute `git rev-parse --show-toplevel --show-prefix` under `workspacePath`
3. Obtain:
   - `repoRoot`
   - `workspaceInRepoPath`
4. If Git does not exist or current directories are outside repositories, return structured empty results rather than exposing exceptions directly upward

The purpose is letting upper layers stably obtain:

- Whether Git is installed
- Whether current workspaces are in Git repositories
- Whether workspaces are repo roots or subdirectories

### 2. Status Acquisition

`GitCliRepo.getStatus()`'s flow:

1. Execute `git status --porcelain=v2 --branch -z`
2. Execute staged / unstaged `git diff --numstat -z` commands
3. Parse branch, ahead/behind, file states, and line-count statistics
4. Extra-read untracked files' contents to fill added line counts
5. Return `GitStatusSnapshot`

Key points:

- `status --porcelain=v2` guarantees stable formats unaffected by system languages
- Staged / unstaged line statistics complete uniformly in the repo layer
- During automatic status refresh, `status` and both `diff --numstat` commands override `core.fsmonitor` to empty values, avoiding repository-local configurations executing scripts through Git queries; user-actively-executed Git operations are unconstrained
- Upper layers need not guess whether files belong to staged, unstaged, untracked, or conflicted

### 3. Workspace Subdirectory Filtering

`GitService.getChanges()` does not throw whole-repo changes directly to the UI, but by:

- `repoRoot`
- `workspacePath`
- `workspaceInRepoPath`

retains only current workspace-scope changes.

Thus when users open monorepo subdirectories, they see "current workspace-related changes" by default without interference from whole repositories' other directories.

### 4. Single-File Diffs

`GitCliRepo.getDiff()`'s strategies:

- `staged`: uses `git diff --cached`
- `unstaged`: uses `git diff`
- `branch`: uses `git diff <upstream>...HEAD`

Extra fallback for untracked files:

- Ordinary `git diff` does not return untracked files
- So such scenarios execute `git diff --no-index` once more

Upper layers obtaining diffs thus need no extra special-casing for "this is an untracked file".

### 5. Write Operations

The repo layer has implemented these real Git write operations:

- `stage` -> `git add -- <paths>`
- `unstage` -> `git restore --staged -- <paths>`
- `discard` -> `git restore ...`
- `commit` -> `git commit -m <message>`

These capabilities are exposed through `IGitService`, but the upper UI has not formally connected them.

## Communication Wiring

Git services now follow unified RPC paths like `file/system/terminal`.

### Local Desktop

- `createLocalServices()` directly registers local `GitService`

### Remote Desktop

- The renderer side still sees `IServiceAccessor.gitService`
- Current windows' Remote Host service collections expose remote `gitService`, with renderers selecting services by remote session /
  workspace scope; window Local Hosts do not build Git proxies for remote workspaces
- This guarantees Git execution locations always follow remote workspaces rather than wrongly landing locally

### Web

- Browsers connect remote services through websockets
- Server-side remote bridges pass through `gitService`

Conclusion:

- Unified protocols
- Execution locations follow workspaces
- The UI need not distinguish local / remote / web

## Q&A

### 1. How Does GitService Obtain Users' Local Git Commands and Git Configurations

#### Git Commands

`GitEnvironmentProvider` probes in order:

1. `PIXCODE_GIT_BINARY`
2. `git`
3. Common Windows Git installation paths

Probing executes `git --version` once, caching successful results for later reuse.

#### Git Configurations

It does not parse `~/.gitconfig` directly, but uniformly reads through the Git CLI.

For example, identity reads use:

- `git config --show-scope --show-origin --get user.name`
- `git config --show-scope --show-origin --get user.email`

This obtains Git's own finally-judged effective configurations, naturally compatible with:

- global / local / worktree scope
- includeIf
- Platform default configuration loading logic

### 2. How Does GitService Handle Multi-End Compatibility

Multi-end compatibility's core is not "writing separate Git implementations per end", but:

- Unified protocol: `IGitService`
- Unified layering: `Service -> Repo -> Providers -> System Git CLI`
- Unified principle: Git execution locations follow workspace environments

#### Local / Remote / Web Compatibility

- Local: local host processes register local implementations
- Remote: remote servers provide Git services, local only RPC-proxies
- Web: browsers consume the same remote services through websockets

#### Multi-OS Compatibility

Currently handled:

- Windows Git binary candidate paths
- `/dev/null` vs `NUL` differences
- `\` vs `/` path-separator differences
- `realpath` normalization, avoiding macOS `/var` vs `/private/var` path misjudgments

### 3. Which Service Interfaces Does GitService Currently Provide, and What Does Each Do

#### `getRepositorySummary`

Returns repository summary information:

- `repoRoot`
- `workspaceInRepoPath`
- Branch names
- ahead / behind
- Whether dirty
- Whether Git is installed
- Whether in repositories

#### `getChanges`

Returns current workspace-scope change lists.

Currently supports:

- `unstaged`
- `staged`

Return values are normalized into `GitFileChange[]`.

#### `getDiff`

Returns single-file diffs.

Supports:

- unstaged diffs
- staged diffs
- branch comparison diffs
- untracked file fallback diffs

#### `getBranchComparison`

Returns current branches' comparison results relative to upstreams, including:

- `baseRef`
- `headRef`
- `comparisonLabel`
- Changed file lists

#### `stagePaths`

Adds files to staging areas.

#### `unstagePaths`

Removes files from staging areas.

#### `discardPaths`

Discards file changes, supporting worktree discards and staged discards.

#### `commit`

Executes commits, returning:

- `commitHash`
- Latest post-commit repository summaries

#### `getIdentity`

Reads current effective Git identity information:

- `userName`
- `userEmail`
- `nameSource`
- `emailSource`
- `scopeLabel`

#### `refresh`

Returns at once:

- Latest `summary`
- Latest `identity`

Suited to upper layers calling directly as refresh entries.

## Verification Results

This round verified:

- `pnpm typecheck` passed
- `pnpm test:unit -- packages/services/test/gitService.test.ts` passed

`pnpm lint` still does not fully pass, but remaining failures are existing historical repository issues, not errors introduced by this round's new Git low-level services.

## Current Boundaries

Currently completed:

- Git low-level service capabilities
- Cross-end communication and execution-location design
- Real Git CLI integration

Not yet done:

- Upper Git panes switching to consume real `gitService`
- Git pane write-operation UI formal wiring
- Git repository dynamic subscription refresh
- Finer-grained hunk-level operations
