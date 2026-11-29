# Git Branch Switching and Creation Low-Level Capability Design

Updated: 2026-04-15

## Document Positioning

This document is an incremental design on existing Git architecture and low-level service capabilities, focusing on:

- Local branch list reads
- Branch switching
- Creating new branches and switching
- Returning structured blocking reasons on switch failures

This document discusses only Git low-level capability design, without expanding UI interactions, dialog styles, or form details.

## Current Landing Status

As of 2026-04-15, low-level capabilities have landed per this document's scheme in these locations:

- `packages/shared/src/git.ts`
  - Added shared DTOs for local branch lists and branch switch / create-switch
- `packages/services/src/git/git.ts`
  - `IGitService` exposes `getLocalBranches`, `switchBranch`, and `createBranchAndSwitch`
- `packages/services/src/git/repo/gitCliRepo.ts`
  - Added `git for-each-ref` local branch reads
  - Added `git switch --no-guess` switching and `git switch -c` create-and-switch
  - Added pre-switch conflict / in-progress operation checks and structured failure-result mapping
- `packages/services/test/gitService.test.ts`
  - Added real Git repository integration tests covering success paths, no-ops, dirty-allowed switching, overwrite blocking, conflicts, in-progress operations, illegal branch names, existing branches, and worktree occupation

## Background

The current project already has stable Git service layering:

- `packages/shared/src/git.ts` defines Git DTOs
- `packages/services/src/git/git.ts` defines `IGitService`
- `packages/services/src/git/gitService.ts` handles high-level semantic aggregation
- `packages/services/src/git/repo/gitCliRepo.ts` handles thin Git CLI wrapping

Existing capabilities already cover:

- Repository resolution
- status / diff / branch comparison
- stage / unstage / discard / commit
- identity / refresh

This requirement therefore should not introduce new platform-layer channels or bypass existing `GitService -> GitCliRepo -> Git CLI` paths.

## Goals

- Provide the UI stable data sources for "the current project's pulled local branches"
- Provide real branch-switching capabilities
- Provide "create new branches and switch" capabilities
- Return UI-drivable structured blocking reasons on switch failures
- Keep local / remote / web unified abstractions
- Keep Git native behavior without artificially tightening to "no switching whenever dirty"

## Non-Goals

- No stash, force switch, or discard-changes-then-switch
- No remote branch browsing or pulling
- No branch rename / delete
- No complex Git workflows such as rebase, merge, cherry-pick, or submodule
- No direct UI commit-panel promises in this design

## Core Decisions

### 1. Follow Git's Native Blocking Model

This round does not adopt product rules of "prohibit switching whenever uncommitted changes exist".

Reasons:

- Git natively allows switching with "uncommitted changes that target branches will not overwrite"
- One-size-fits-all product layers would be more conservative than Git and inconsistent with user expectations
- The UI needs to prompt "real blocking items", not "repositories are not clean enough"

Switching logic therefore follows real `git switch` results.

### 2. Do Not Provide Separate Boolean `canSwitch` Interfaces

Adding interfaces like `canSwitchToBranch(): boolean` is not recommended.

Reasons:

- Git has no stable, complete, low-cost dry-run switching commands
- Prejudging from `status` alone easily disagrees with real `git switch` results
- Blocking items such as `tracked` overwrites, `untracked` overwrites, and in-progress operations best use real switching command results as authoritative sources

`switchBranch` / `createBranchAndSwitch` should directly return structured results:

- Success: return new `summary`
- Failure: return `issues`

If the UI needs weak pre-click prompts, it can keep reusing existing `summary`, `getChanges`, and `getIdentity` capabilities, but cannot treat them as final admission judgments.

### 3. Branch Capabilities Stay in the Existing Git Service Domain

New capabilities still land in:

`Types -> Config -> Repo -> Service -> Runtime -> UI`

No new `IPlatformService` capabilities or separate channels.

## Capability Scope

### 1. Local Branch Lists

Support the UI displaying "local branches existing in current repositories".

Constraints:

- List only `refs/heads/*`
- Do not list remote-tracking branches
- Branches are repo-level concepts, not trimmed by workspace subdirectories
- In detached HEAD, `currentBranchName` is empty while local branch lists still return

### 2. Branch Switching

Input target local branch names and attempt switching.

Behavior:

- Return latest repository summaries on success
- Switching to current branches counts as successful no-ops
- If Git natively blocks switching, return structured blocking reasons

### 3. Create New Branches and Switch

Create new branches from current `HEAD` by default and switch.

The first version promises only:

- Users input branch names
- Optional `startPoint` passing
- No automatic remote branch inference
- No automatic complex tracking-strategy setup

## Interface Design

Add 3 methods to `IGitService`:

```ts
getLocalBranches(params: GitRepositoryRequest): Promise<GitLocalBranchListResult>;
switchBranch(params: GitSwitchBranchRequest): Promise<GitBranchMutationResult>;
createBranchAndSwitch(params: GitCreateBranchRequest): Promise<GitBranchMutationResult>;
```

Add request types:

```ts
export interface GitSwitchBranchRequest extends GitRepositoryRequest {
  targetBranchName: string;
}

export interface GitCreateBranchRequest extends GitRepositoryRequest {
  branchName: string;
  startPoint?: string;
}
```

## Shared DTO Design

Add these types in `packages/shared/src/git.ts`.

### Branch Lists

```ts
export interface GitLocalBranch {
  name: string;
  isCurrent: boolean;
  upstreamName: string | null;
  commitHash: string | null;
  commitTimestampMs: number | null;
}

export interface GitLocalBranchListResult {
  headRefType: GitHeadRefType;
  currentBranchName: string | null;
  branches: GitLocalBranch[];
}
```

Sorting suggestions:

- Current branches first
- Others by latest commit time descending
- Equal times by name ascending

### Switch/Create Results

```ts
export type GitBranchMutationAction = "switch" | "create-and-switch";

export type GitBranchMutationIssueCode =
  | "invalid-branch-name"
  | "branch-already-exists"
  | "target-branch-not-found"
  | "tracked-changes-would-be-overwritten"
  | "untracked-changes-would-be-overwritten"
  | "conflicts-present"
  | "operation-in-progress"
  | "branch-in-other-worktree"
  | "unknown";

export interface GitBranchMutationIssue {
  code: GitBranchMutationIssueCode;
  message: string;
  paths?: string[];
  detail?: string | null;
}

export interface GitBranchMutationResult {
  ok: boolean;
  action: GitBranchMutationAction;
  branchName: string | null;
  didChange: boolean;
  created: boolean;
  summary: GitRepositorySummary;
  issues: GitBranchMutationIssue[];
}
```

Semantic notes:

- `ok=true` with `didChange=true`: real switching completed
- `ok=true` with `didChange=false`: successful no-ops, such as switching to current branches
- `ok=false`: blocked by Git native rules, or illegal input

## Repo Layer Design

Add these capabilities to `GitCliRepo`:

```ts
listLocalBranches(workspacePath: string): Promise<GitLocalBranchListResult>;
switchBranch(workspacePath: string, targetBranchName: string): Promise<GitBranchMutationResult>;
createBranchAndSwitch(
  workspacePath: string,
  branchName: string,
  startPoint?: string,
): Promise<GitBranchMutationResult>;
```

### 1. listLocalBranches

Suggested command:

```bash
git for-each-ref refs/heads \
  --format=%(refname:short)%00%(upstream:short)%00%(objectname)%00%(committerdate:unix)
```

Design points:

- Use stable formats, avoiding human-readable output parsing
- `cwd` still executes at `repoRoot`
- In detached HEAD, `branches` may contain no `isCurrent=true`

### 2. switchBranch

Suggested command:

```bash
git switch --no-guess -- <branchName>
```

In actual implementation, to avoid `--` harming command structures, prefer:

```bash
git switch --no-guess <branchName>
```

Design points:

- `--no-guess` avoids Git automatically guessing and creating local branches from remote-tracking branches
- Do minimal pre-validation first: repositories exist, target branch names non-empty
- Real blocking judgments follow `git switch` stderr and exit codes

### 3. createBranchAndSwitch

Validate branch names first:

```bash
git check-ref-format --branch <branchName>
```

Then execute:

```bash
git switch --no-guess -c <branchName> [startPoint]
```

Design points:

- Create from current `HEAD` by default
- `startPoint` stays as a low-level extension port; the UI first version may not expose it
- If branches already exist, directly return structured errors without overwrite-style creation

## Blocking Model

### 1. Blocking Items to Pass Through Directly and Structure

#### Tracked Files Would Be Overwritten

Common Git prompts:

- `Your local changes to the following files would be overwritten by checkout`

Mapped to:

- `tracked-changes-would-be-overwritten`

#### Untracked Files Would Be Overwritten

Common Git prompts:

- `The following untracked working tree files would be overwritten by checkout`

Mapped to:

- `untracked-changes-would-be-overwritten`

#### Current Conflicts Exist

Quickly discoverable through existing `status` `isConflicted`, or fallback-parse stderr on failures.

Mapped to:

- `conflicts-present`

#### Repositories Have In-Progress Operations

For example merge, rebase, cherry-pick, revert, bisect.

Add lightweight repo-layer checks:

- `MERGE_HEAD`
- `CHERRY_PICK_HEAD`
- `REVERT_HEAD`
- `REBASE_HEAD`
- `rebase-merge/`
- `rebase-apply/`
- `BISECT_LOG`

Mapped to:

- `operation-in-progress`

Because such states do not always yield sufficiently stable error semantics through `git switch`, early identification better helps UI explanation.

#### Branches Are in Use in Other Worktrees

Common Git prompts include:

- `is already checked out at`

Mapped to:

- `branch-in-other-worktree`

### 2. Cases Not Counted as Blocking Items

- Repositories are dirty but changes will not be overwritten by target branches
- Untracked files exist at unrelated paths that target branches will not occupy
- Switching to current branches

These should follow Git native behavior as much as possible.

## Service Layer Design

`GitService` continues handling "high-level semantic convergence".

Suggested behavior:

- `getLocalBranches` directly returns repo-layer results
- `switchBranch` / `createBranchAndSwitch` re-read `getStatus` after repo success
- Uniformly map repo-returned raw failure results, guaranteeing the UI always receives stable DTOs

Add extra service-layer convergence:

- If current `workspacePath` is a monorepo subdirectory, branch operations still act on whole `repoRoot`
- Returned `summary.workspacePath` retains current workspace perspectives, keeping UI consistency with other Git capabilities

## Caching and Refresh

Current `GitCliRepo` internally reuses in-progress:

- `resolveRepository(workspacePath)`
- `getStatus(workspacePath)`

Branch switching and creation are real write operations that may change:

- `branchName`
- `trackingBranchName`
- `ahead/behind`
- `isDirty`
- diff / branch comparison baselines

all together.

Add repo-level cache invalidation methods, for example:

```ts
invalidate(workspacePath: string): void;
```

called after these operations:

- `stage`
- `unstage`
- `discard`
- `commit`
- `switchBranch`
- `createBranchAndSwitch`

This avoids refresh reusing pre-switch old snapshots.

## Recommended Call Flows

### 1. Opening Branch Dropdowns

1. The UI calls `getLocalBranches`
2. Displays local branch lists
3. Current branches highlight by `isCurrent`

### 2. Users Click to Switch a Branch

1. The UI calls `switchBranch`
2. If `ok=true`
   - Updates repository states with returned `summary`
   - Triggers related data refresh
3. If `ok=false`
   - Decides prompt wording by `issues`
   - If blocking reasons relate to uncommitted changes, can further guide users into commit flows

### 3. Users Input New Branch Names and Confirm

1. The UI calls `createBranchAndSwitch`
2. Success updates repository states
3. Failure displays structured errors

## Relationship with Commit Capabilities

This design needs no new `commit` low-level capabilities.

Reasons:

- Current services already have `stagePaths`
- Current services already have `commit`
- Current services already have `getIdentity`
- Current services already have `getChanges`

If the UI later builds "after detecting blocking, guide users to commit before switching", low-level capabilities suffice.

Recommended approach:

- First complete "switch failure -> return structured issues"
- Then let the UI decide whether to pop commit guidance

rather than directly introducing combined actions like `commitAndSwitch` in this design.

## Testing Suggestions

Add coverage in `packages/services/test/gitService.test.ts`:

- Can list local branches with correct current-branch markers
- Clean repositories switch branches successfully
- Switching to current branches returns no-op success
- Dirty repositories with changes not conflicting target branches allow switching
- Switching fails when tracked files would be overwritten by target branches
- Switching fails when untracked files would be overwritten by target branches
- Repositories with conflicts return structured blocking
- Repositories with in-progress merge/rebase states return structured blocking
- Creating new branches and switching succeeds
- New branch names illegal
- Creating existing branches fails
- Calls under monorepo subdirectory workspaces still correctly act on repoRoot

## Follow-Up Extension Points

If products keep extending, this design naturally evolves:

- Support remote branch lists and "create local branches from remote branches"
- Support branch rename / delete
- Support optional pre-switch stash flows
- Support finer branch metadata such as ahead/behind and latest commit summaries

These should not affect this design's core boundaries:

- Branch operations still belong to the Git service domain
- Blocking judgments still follow Git native command results as much as possible
- The UI handles guidance; services provide real, stable capability results

## UI Landing Supplement (2026-04-15)

Based on this document's low-level capabilities, the current UI adds these interaction contracts:

- Feature entries sit below chat input boxes using independent branch pill triggers, not mixed with model / mode selections in one row
- Triggers display current branches by default; in `detached HEAD` they display detached-state wording
- Expansion uses searchable local branch lists:
  - Current branches highlight
  - When current branches have uncommitted changes, displays "Uncommitted changes: N files"
  - Bottoms provide "Create and check out new branch..." entries
- Clicking existing branches directly calls `switchBranch`
- Clicking create entries pops lightweight forms; submission calls `createBranchAndSwitch`
- If switch failures are `tracked/untracked changes would be overwritten`
  - No direct toasts
  - Instead pop blocking cards listing files to be overwritten with +/- statistics
  - Users can continue into "Commit and switch branch" dialogs
- "Commit and switch branch" dialogs simplify in the first version:
  - Commit all uncommitted changes in current workspaces by default
  - No "include unstaged changes" toggles
  - No push / PR / draft options
  - After successful commits, automatically retry `switchBranch`
- After successful switching / creation, the UI simultaneously refreshes:
  - Current branch entry wording
  - Header Git summaries
  - Git side pane data
- Switch failures prioritize mapping structured `issues` to user-readable prompts without directly exposing low-level Git raw errors

This keeps responsibility boundaries clear:

- Services keep returning only real Git results
- The UI handles entry layouts, prompt wording, and refresh-path orchestration
