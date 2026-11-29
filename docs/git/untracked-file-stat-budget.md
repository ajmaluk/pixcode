# Read budget for untracked-file line-count statistics

Updated: 2026-09-14

## Reason and scope

In Windows 3.12.1 logs, the Host repeatedly showed off-heap memory peaks of about 2.67 GiB alongside Git refreshes.
The existing `buildUntrackedStats` concurrently `readFile`s all untracked files, fully loading them before identifying binaries.
In isolated reproduction, a 256 MiB binary file increased off-heap memory by about 256 MiB and ultimately all returned zero lines.
`git status`'s 512 KiB output limit constrains only the path list, not file content size.

This fix addresses untracked-file statistics in Git status refresh; it does not adjust Git commands, tracked-file statistics, or diff previews.

## Behavior contract

- The single-file statistics cap is 1 MiB; files over the cap keep their change entries, with line counts following the unstatisticable-file `added=0, removed=0`.
- Ordinary text within budget keeps exact line counts: supports empty files, LF, CRLF, no trailing newline, and newlines spanning chunks.
- Check file type and size first, reading only regular files; each read is at most 64 KiB, and any chunk containing NUL returns zero lines as binary.
- Each statistics run uses at most four workers, each reusing one 64 KiB Buffer; total read buffers are at most 256 KiB and do not grow with file count or total size.
- When a file keeps growing after the check, at most 1 MiB + 1 byte is read to judge overage; overage returns zero lines, not partial counts.
- Deletion, read failure, and non-regular files keep the zero-line fallback; opened handles close on success, binary, overage, and exception paths alike.
- No persistent cache, background timer, second Git state, or new RPC is added.

## Ownership and ordering

```text
Existing Git refresh from desktop/mobile Web/remote workspace
  → GitCliRepo.getStatus of the workspace's service
  → untracked entries → four workers → size check → chunked statistics → same status snapshot
                                          └─ large file/binary/failure → zero lines, entry kept
```

The read budget and workers belong only to one repo query; existing in-flight merging and UI late-result judgment stay unchanged.
File paths still use workspacePath/repoRoot; no identity cache is added and workspaceIdentity isolation is unchanged.
The shared services implementation covers Windows/macOS/Linux and local and remote execution; it does not involve the Agent runtime,
CommandInbox, owner, snapshot, desktop continuous, or mobile replayable paths.

## Verification contract

- Unit tests verify real small-file line counts, over-cap files not reading content, binary early stop, the four-worker cap, growth races, and handle reclamation.
- Existing Git repo/service regression verifies entries and staged/unstaged behavior stay compatible.
- SP13 pending files attach an independent resource regression: after a real watcher auto-refresh, small files update to `+4 -0`, over-cap text does not count lines, and the Host working set peak is recorded; it does not depend on Git pane navigation.
- Re-run the pre-fix memory probe with the same 8 × 32 MiB binary files to compare off-heap memory deltas.

## This round's verification (2026-09-14)

- Same 8 × 32 MiB binary files, executing the actual helper directly: pre-fix off-heap memory delta about 256 MiB, post-fix about 0.3 MiB; both statistics results are zero lines.
- Git helper / repo / service: 35 unit tests pass; the new read-budget tests were 4 failed, 1 passed on the old implementation and all pass after the fix.
- Real macOS Electron resource regression passes; after auto-refresh the status bar shows `+4 -0`, Host working set peak delta 1,648 KiB; an independent rerun is 464 KiB (1 case passes), with no model invoked. The report is at `packages/desktop/.e2e-artifacts/desktop-e2e-20260914-041207-001/summary.md`.
- `pnpm typecheck`, desktop `typecheck:e2e`, `pnpm lint`, and `pnpm architecture:check --changed` pass; lint keeps the original 42 warnings with no errors.
- The original SP13 `Changes` pending scenario opening the Git pane failed this round without reaching large-file reads; the attached resource regression runs independently and does not claim to fix that navigation problem or pass the whole pending file.
- The conversation coverage audit still reports I74/I75 unknown abbreviations and stale counts/generated documentation; running it in a temporary clean directory of the current HEAD gives the same errors, and this round does not modify the audit baseline.
- Windows, Linux, mobile remote control, and remote workspace were not verified on real devices; the shared repo implementation changes no protocol/identity isolation, and the E2E triggers refresh via Git metadata changes to remain compatible with Linux non-recursive watching.

Independent resource regression run command:

```bash
PIXCODE_E2E_MANUAL_REVIEW=1 pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts \
  --spec ./test/e2e/conversation-session/projects/conversation-session-git-review-entry.test.ts \
  --mochaOpts.grep 'Git auto-refresh'
```
