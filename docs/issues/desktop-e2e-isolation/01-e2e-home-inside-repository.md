# 01 — E2E Home is located in a warehouse. E2E Workspace used as part of the cost warehouse

Status: needs-triage

## phenomena

Default E2E Yes. `packages/desktop/.e2e-home-<runId>`(`packages/desktop/scripts/run-windows-e2e-shards.mjs` It's... `homeRoot`) is located in a warehouse or a worktree. E2E Open Workspace (default) `PixCodeProject` Draft table of contents `.pixcode/workspace/draft-*`♪ No one's own ♪ `.git` It's this warehouse up there. The results were three:

1. The Git of Host automatically refreshs the guit directory of the worktree and the share of the main repository `.git`(`packages/services/src/git/repo/gitCliRepo.ts` It's... `buildAutoRefreshWatchPaths`).
2. Model request gitStatus A list of current branch names and changes in files of the segment developers, with the environment segment as `Is a git repository: true`.
3. Model request to bring a repository root directory `AGENTS.md` The full text of the article (A/AC.254/5/Add.1 and Corr.1). `Contents of <repo>/AGENTS.md (project instructions, checked into the codebase)`); Agent And read the root of the warehouse. `.pixcode/config.json`(Dialogue) `Project hooks pending workspace trust`).

## Evidence

- Grab the bag. `desktop-e2e-20261104150410828-p43101-0466bc15c24aa38c`: Article I Native request `Current branch: <developer branch>`,`Status:` List of changes to the workspace below, and the repository root `AGENTS.md` Full text.
- `desktop-e2e-20261104145522184-p3406-ab66e8833bcaced1`: Host listening main repository share `.git` Once. `open()` Stuck 73 s, Host stopped responding, MCPW08 Timeout. See [Host Sync fs.watch Stock issues](../host-file-watcher-legacy/01-sync-fs-watch-blocks-host-rpc.md).
- Agent Find Up With File System `.git`(`apps/pixcode-cli/packages/adapters/src/context/git-snapshot.ts` It's... `findGitRoot`) without the guit command, so `GIT_CEILING_DIRECTORIES` Just block the host's git command, not rule 3.

## Impact

- E2E Bytes of request dependent on developers ' branches, non-submission of changes and warehouses `AGENTS.md`: change of branch, change of document or change of `AGENTS.md` It's gonna change. E2E Please, E2E The results cannot be repeated.
- Main Repository `.git` I'm not sure if I'm going to be able to do this. E2E It's gonna get stuck.

## Direction of disposal (undetermined)

- Default E2E Home is placed outside the warehouse (system temporary directory). Runner supplements the re-entry test; Synchronize the document that killed the path (`docs/desktop/e2e-process-lifecycle.md`,`docs/desktop/dev-build-watch.md`,`docs/testing/upstream-provider-e2e.md` (b) The following: Run Full Volume Conversion E2E check for change in request (no further gitStatus And warehouses. `AGENTS.md`).
- Set Only `GIT_CEILING_DIRECTORIES` This is not sufficient for the reasons given in article 3 of the evidence.

## Source

2026-11-04 In development MCP Branch check, Native E2E Occasional Failure (Failure)MCPW08 One step at a time. E2E Home is earlier than that branch; The branch is not repaired.
