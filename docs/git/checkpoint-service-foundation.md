# Git Checkpoint Low-Level Capability Implementation Summary

Updated: 2026-04-13

## This Round's Goal

This round implements only Git checkpoint low-level capabilities and service wiring, without connecting upper PixCode task turn orchestration or UI interactions.

Completed scope:

- Added an independent `IGitCheckpointService` in the Git domain
- Added checkpoint-related shared DTOs and RPC channels
- Landed `service -> repo -> store` implementations under `packages/services/src/git/`
- Connected unified local / remote / web service access paths
- Added service tests based on real Git repositories

This implementation focuses on solving:

- How to create immutable workspace file snapshots
- How to compare two checkpoints' file differences
- How to safely restore current live workspaces from one checkpoint to another without introducing worktrees

## Current Landing Status

Completed capability scope:

- `createCheckpoint`
- `diffCheckpoints`
- `restoreBetweenCheckpoints`
- `deleteCheckpoint`

Completed engineering wiring:

- `ServiceChannels.GitCheckpoint`
- `IGitCheckpointService`
- `createLocalServices()` registration
- `IServiceAccessor` / `RemoteServiceAccess` exposure
- Remote workspace renderers switch to remote `gitCheckpointService`

The current implementation can be defined as:

- The Git domain's general file checkpoint base is usable
- Can complete create / diff / restore / delete closed loops in real Git repositories
- Has not entered PixCode task turn-level checkpoint orchestration, nor exposed direct UI operations

## Key Files

### Shared

- [packages/shared/src/channels.ts](../../packages/shared/src/channels.ts)
  - Added `ServiceChannels.GitCheckpoint`
- [packages/shared/src/git.ts](../../packages/shared/src/git.ts)
  - Added checkpoint DTOs:
    - `GitCheckpointMeta`
    - `GitCheckpointDiff`
    - `GitCheckpointFileDiff`
    - `GitCheckpointConflict`
    - `GitCheckpointRestoreResult`

### Services

- [packages/services/src/git/gitCheckpoint.ts](../../packages/services/src/git/gitCheckpoint.ts)
  - Defines `IGitCheckpointService`
- [packages/services/src/git/gitCheckpointService.ts](../../packages/services/src/git/gitCheckpointService.ts)
  - Service-layer orchestration
- [packages/services/src/git/repo/gitCheckpointRepo.ts](../../packages/services/src/git/repo/gitCheckpointRepo.ts)
  - Repo-layer core implementation
- [packages/services/src/git/repo/gitCheckpointHelpers.ts](../../packages/services/src/git/repo/gitCheckpointHelpers.ts)
  - Diff/path/tree pure utility logic
- [packages/services/src/git/repo/gitCheckpointStore.ts](../../packages/services/src/git/repo/gitCheckpointStore.ts)
  - Manifest persistence

### Wiring

- [packages/services/src/node.ts](../../packages/services/src/node.ts)
- [packages/services/src/accessor.ts](../../packages/services/src/accessor.ts)
- [packages/services/src/index.ts](../../packages/services/src/index.ts)
- [packages/client/src/remoteServiceAccess.ts](../../packages/client/src/remoteServiceAccess.ts)
- [packages/desktop/src/renderer/src/main.tsx](../../packages/desktop/src/renderer/src/main.tsx)

### Tests

- [packages/services/test/gitCheckpointService.test.ts](../../packages/services/test/gitCheckpointService.test.ts)

## Implementation Relationship Diagram

```mermaid
flowchart LR
  Client["PixCode task / other business services"] --> Accessor["IServiceAccessor.gitCheckpointService"]
  Accessor --> RPC["ProxyChannel / RPC"]
  RPC --> Service["GitCheckpointService"]
  Service --> Store["GitCheckpointStore"]
  Service --> Repo["GitCheckpointRepo"]
  Repo --> GitRepo["GitCliRepo.resolveRepository"]
  Repo --> Cmd["GitCommandProvider"]
  Cmd --> GitCLI["System Git CLI"]
  Store --> Manifest["~/.pixcode/v2/checkpoints/{workspaceHash}/{checkpointId}.json"]
  Repo --> HiddenRef["refs/pixcode/checkpoints/{workspaceHash}/{checkpointId}"]
```

This diagram corresponds to the current implementation's two key principles:

- Execution locations always follow workspace environments without distinguishing local / remote / web business semantics
- Real file content goes to the Git object database, with business layers persisting only lightweight manifests

## Layer Responsibilities

### Service

`GitCheckpointService` handles:

- Generating `checkpointId`
- Reading / validating manifests
- Validating two checkpoints belong to the same `repoRoot` and same `scope`
- Calling repos to execute real create / diff / restore / delete
- Calling stores to persist or delete manifests

### Repo

`GitCheckpointRepo` handles:

- Resolving Git repositories corresponding to `workspacePath`
- Creating hidden checkpoint commits with Git plumbing
- Structured diffs between two checkpoints
- Conflict detection on current worktrees
- Restoring current disks from `fromCheckpoint` to `toCheckpoint`
- Deleting hidden refs

### Store

`GitCheckpointStore` handles:

- Writing checkpoint manifests by `workspaceHash`
- Reading manifests
- Deleting manifests

## Current Interfaces

The current external interface is in [gitCheckpoint.ts](../../packages/services/src/git/gitCheckpoint.ts):

```ts
export interface IGitCheckpointService {
  createCheckpoint(params: GitRepositoryRequest): Promise<GitCheckpointMeta>;
  diffCheckpoints(params: GitCheckpointDiffQuery): Promise<GitCheckpointDiff>;
  restoreBetweenCheckpoints(params: GitCheckpointRestoreQuery): Promise<GitCheckpointRestoreResult>;
  deleteCheckpoint(params: GitCheckpointRequest): Promise<void>;
}
```

Not currently added:

- Checkpoint list interfaces
- Checkpoint GC interfaces
- Checkpoint rename / annotate capabilities
- Upper task/turn semantic fields

## Storage and References

### Manifest

Default manifest directory:

```text
~/.pixcode/v2/checkpoints/{workspaceHash}/{checkpointId}.json
```

Manifests currently save only:

- `checkpointId`
- `workspacePath`
- `repoRoot`
- `workspaceInRepoPath`
- `createdAt`
- `refName`
- `commitOid`
- `scope`

### Hidden Ref

Every checkpoint creates a hidden ref:

```text
refs/pixcode/checkpoints/{workspaceHash}/{checkpointId}
```

In the current implementation, hidden refs:

- Give Git objects stable anchors so GC does not clean them early
- Let later diff / restore / delete stably locate checkpoints

## Key Implementation Flows

### 1. `createCheckpoint`

Entry locations:

- [gitCheckpointService.ts](../../packages/services/src/git/gitCheckpointService.ts)
- [gitCheckpointRepo.ts](../../packages/services/src/git/repo/gitCheckpointRepo.ts)

Current flow:

1. `GitCheckpointService.createCheckpoint()` generates new `checkpointId`
2. `GitCheckpointRepo.createCheckpoint()` calls `resolveRepository()` to resolve Git repositories
3. Creates temporary directories and temporary `GIT_INDEX_FILE`
4. Executes `git add -A -- <workspace pathspec>`, writing current workspace scope live states into temporary indexes
5. Executes `git write-tree`
6. Executes `git commit-tree`
7. Executes `git update-ref refs/pixcode/checkpoints/...`
8. Returns `GitCheckpointMeta`
9. `GitCheckpointStore.save()` writes manifests

The most important constraints in the current implementation:

- Uses only temporary indexes without touching real `.git/index`
- Creates no user-visible branches
- Does not switch HEAD

### 2. `diffCheckpoints`

Entry locations:

- [gitCheckpointService.ts](../../packages/services/src/git/gitCheckpointService.ts)
- [gitCheckpointRepo.ts](../../packages/services/src/git/repo/gitCheckpointRepo.ts)

Current flow:

1. The service layer first loads `from/to` manifests
2. Validates both:
   - `workspacePath` consistent
   - `repoRoot` consistent
   - `scope` consistent
   - `workspaceInRepoPath` consistent
3. The repo layer executes:
   - `git diff --name-status --find-renames -z <from> <to> -- <workspace pathspec>`
   - `git diff --numstat --find-renames -z <from> <to> -- <workspace pathspec>`
4. Helpers merge them into structured `GitCheckpointDiff`

In the current implementation:

- `name-status` determines files and change types
- `numstat` provides added / removed statistics
- Final diffs target only current workspace scopes, not whole-repo output

### 3. `restoreBetweenCheckpoints`

Entry locations:

- [gitCheckpointService.ts](../../packages/services/src/git/gitCheckpointService.ts)
- [gitCheckpointRepo.ts](../../packages/services/src/git/repo/gitCheckpointRepo.ts)

This is the current base's most core method.

Current semantics are not "directly restore to a checkpoint", but:

- Callers declare: current disks should still be at `fromCheckpoint`
- Actual target: hope to restore to `toCheckpoint`

Current flow:

1. The service layer loads and validates `from/to` manifests
2. The repo layer first computes `from -> to` structured diffs
3. Folds affected path sets from diffs
4. Calls `collectWorkspaceConflicts()` for conflict detection
5. If conflicts exist and `force !== true`, directly returns `{ success: false, conflicts }`
6. Without conflicts or with `force === true`:
   - For non-deleted paths executes
     - `git restore --source=<toCommit> --worktree -- <paths>`
   - For deleted paths and rename original paths executes local deletions
7. Again uses `collectWorkspaceConflicts()` for post-restore validation against `toCheckpoint`
8. After validation passes returns `{ success: true, restoredPaths }`

### 4. Current Conflict Detection Strategy

`collectWorkspaceConflicts()`'s core is not whether whole repos are dirty, but checking only paths restore will touch.

Current approach:

1. First uses `git ls-tree -r -z <fromCommit> -- <affected paths>` to take those paths' tree entries in `fromCheckpoint`
2. Judges each affected path individually:
   - If absent in `fromCheckpoint` but present on disk
     - `unexpected-file-in-worktree`
   - If present in `fromCheckpoint` but absent on disk
     - `missing-in-worktree`
   - If types mismatch
     - `type-mismatch`
   - If types match but post-`hash-object` content hashes differ
     - `content-mismatch`

The current implementation does not compare weak signals like mtime or size, but directly compares blob hashes.

### 5. `deleteCheckpoint`

Current deletion splits into two layers:

- The repo layer deletes hidden refs
- The store layer deletes manifests

Execution order:

1. `GitCheckpointService.deleteCheckpoint()` first loads manifests
2. `GitCheckpointRepo.deleteCheckpoint()` executes:
   - `git update-ref -d <refName>`
3. `GitCheckpointStore.delete()` deletes corresponding manifest files

Git objects themselves receive no explicit business-side cleanup, left to Git GC.

## Multi-End Wiring

Current checkpoint services follow unified RPC like other business services:

### Local Desktop

- `createLocalServices()` registers `IGitCheckpointService`

### Remote Desktop

- `RemoteServiceAccess` creates `gitCheckpointService` proxies
- When remote workspace sessions register, remote `gitCheckpointService` enters renderer-side service objects

### Web

- Naturally passes through existing `IServiceAccessor` / RPC / websocket paths

Current conclusion:

- Unified protocols
- Execution locations follow workspaces
- Upper layers need not distinguish local / remote / web

## Current Test Coverage

Test file:

- [gitCheckpointService.test.ts](../../packages/services/test/gitCheckpointService.test.ts)

Covered key scenarios:

- Creating workspace-scoped checkpoints
- Checkpoint diffs correctly identifying:
  - Modifications
  - Additions
  - Deletions
  - Renames
- Diffs acting only on current workspace scopes without harming other monorepo directories
- `restoreBetweenCheckpoints()` restoring files from changed to base
- Restore not changing real staged states
- Path drift returning conflicts by default
- `force=true` allowing overwrite restores
- Accessing deleted checkpoints after `deleteCheckpoint()` erroring

## Current Verification Results

Verified:

- `pnpm vitest run packages/services/test/gitCheckpointService.test.ts packages/services/test/gitService.test.ts packages/services/test/gitCliRepo.test.ts`
  - Result: passed
- `pnpm typecheck`
  - Result: passed

Not fully passed:

- `pnpm lint`
  - Result: failed
  - Note: current failures remain existing global repository `max-lines` / `no-unused-vars` issues, not problems added by this checkpoint capability

## Current Boundaries and Limitations

The current implementation explicitly promises only these boundaries:

- Supports only Git repository workspaces
- Supports only `scope = "workspace"`
- Handles only in-repo files
- Does not handle out-of-repo side effects
- Does not guarantee ignored files by default
- Does not handle PixCode session / task / turn semantics
- Provides no worktree isolation

Not yet implemented:

- Checkpoint list / GC
- Ignored file strategies
- Special submodule / nested repo / sparse checkout support
- PixCode turn-level `baseFileCheckpoint/resultFileCheckpoint` orchestration
- UI layers directly using checkpoint capabilities

## Current Recommended Conclusion

- Git checkpoint low-level capabilities have formed reusable service/repo/store closed loops
- `restoreBetweenCheckpoints(from, to)` can serve as a general file-rollback base
- Later PixCode tasks supporting real file undo, re-edit, and post-fork file recovery should directly reuse this capability rather than continuing to extend `beforeContent/afterContent` schemes
