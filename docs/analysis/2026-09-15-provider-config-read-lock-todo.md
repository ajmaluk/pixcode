# Provider Configuration Pure-Read Lock Removal TODO

- Status: implementation, regression, and self-review complete; after committing, push and create an MR to hotfix/3.12.2.
- Feedback: ZCT-2099792881319157760; [investigation report](./2026-09-15-provider-config-lock-investigation.md).
- Scope decision: this change handles only lock contention. Keeping valid configuration on read failure, recovery notification, and diagnostics will be designed together tomorrow; settings persistence is not modified.

## Goal and Rationale

Multiple Hosts/Agents read the same Personal configuration roughly every second by default, yet all participate in the exclusive directory lock, so even pure reads write and delete lock directory/owner files.
Application writes already use a same-directory temp file plus rename replacement; a normal reader can observe the previous or the new committed document without waiting for the writer to prepare a new file.
An ordinary read also handles Legacy import and format normalization, so the lock on the whole read entry point cannot simply be deleted.

## Behavior Contract for This Change

```text
Explicit read -> lock-free read, decode
             ├─ canonical file -> return the snapshot
             ├─ file missing and no importer -> keep the existing empty-configuration behavior
             └─ import/normalization needed -> original write lock -> re-read the latest file -> decide write-back by current content

poll -> lock-free read, decode -> compare content version -> keep the existing change notification

update -> original write lock -> re-read the latest file -> transform/validate -> temp file + rename -> updated
```

- `NodePersonalProviderConfigRepository` remains the sole file IO and polling owner; no cross-process read-write lock or second configuration cache is added.
- Normal reads and pure polling do not create the lock directory, do not write the owner, and do not wait because another normal writer holds the lock; an explicit read of an unnormalized document may still wait for the write lock.
- First import, normalization write-back, and modification must re-read inside the original lock; an old document from the lock-free phase cannot be used to directly overwrite.
- Lock-free parsing uses exactly the same decoder, encoder, and content revision as the existing read; the schema, migration scripts, and file paths are not modified.
- The write protocol, queueing, lock budget, lock reclamation, private temp files, and rename retries stay unchanged; writers on old versions still using the original lock remain compatible.
- The next poll round is scheduled only after a single poll round completes. The finally of an explicit read/update must not enqueue a second round while a poll is in flight.
- When this Repository has a new successful write, discard poll results started before it, avoiding a late-returning old read regressing observedRevision and duplicating change notifications.
  Only an in-process write generation is used; the on-disk revision is not modified and no configuration sync protocol is added.
- Readers guarantee only observing complete committed versions; no strict cross-process linear reads or pre-send synchronization barrier is added.
- The empty-configuration degradation after an ordinary read failure, poll-error, and the same-version recovery rules stay as they are; this change reduces the trigger source and does not claim to fully solve fault recovery.
- Registry, UI, account, default-selection semantics, and remote sync protocols are not modified. Default selection and Host/Worker/Standalone reuse this Repository;
  the phone still goes through shared-host, remote still uses its owning Environment, and desktop continuous / mobile replayable are unchanged.

## Boundaries and Verification

- The production implementation is limited to `packages/provider-node/src/personal-provider-config-repository.ts`, reusing the shared public file utilities.
- No UI interaction or page-structure changes; regression goes at the Repository and real subprocess file IO layer, reusing the existing Provider save/default-selection/sync tests.
- Verification runs locally on Linux; Windows/macOS real-machine results must not be substituted by Linux tests. Node/libuv ordinary file opens on Windows include shared-delete capability, and
  rename uses an operation that replaces the target file; cross-platform verification must still cover concurrent reads and replacement failures. External programs corrupting the file in place and permission failures are outside this change's guarantees.

## Execution TODO

- [x] Clarify that only lock contention and the necessary concurrency boundaries are fixed; the latter two items are left for joint design.
- [x] Record this behavior contract, the verification scenarios, and the follow-up joint-design TODOs on disk.
- [x] Add regression tests first and confirm the old implementation fails.
  - While another process or writer holds the lock, a normal read still reads the complete configuration; no lock metadata operations are produced.
  - Pure polling can observe the canonical file's new version while a writer holds the lock, keeping default fields and rules consistent.
  - During first import and normalization queueing, new data saved by another writer is not overwritten by an old read.
  - Two processes concurrently saving Provider/default selection continue to fully preserve both sides' updates.
  - Slow poll interleaved with explicit read produces no overlapping polls; a late old poll does not overwrite a new written version.
  - Corrupt files and real write failures keep the original error behavior, and the file's original text is not damaged.
- [x] Implement the pure-read and write-back split, and add Chinese reason comments.
- [x] Run focused regression, related existing tests, typecheck, lint, formatting, and the architecture gate.
- [x] Self-review the actual diff, record test and platform limitations, and commit as an independent commit.

## Two Items That Must Be Designed Together Tomorrow (Not Implemented Here)

1. Keeping the last valid Personal data on read failure: define the sole owner; distinguish a new user with no file, startup never having read successfully, a mid-run failure, a legitimate empty file, and
   a file suddenly disappearing; default selection and rules come from the same snapshot; saves and remote distribution must validate the real file and cannot treat an old cache as the basis for the latest write.
2. Recovery notification and diagnostics: distinguish file-read recovery from Registry application completion; converge the error state even when the content version is unchanged; handle Facade/UI version deduplication,
   first start failing before subscribing, concurrent stale results, and Environment generation changes; failure/recovery events are low-frequency, lock queue/acquire/hold/release are staged,
   and a committed-but-release-failed write must not masquerade as uncommitted; do not automatically replay user saves, and do not leak credentials.

These two items first jointly determine the state model and impact surface, then update the spec/tests and implementation; they do not proceed by adding catch fallbacks one by one.

## Execution Results of This Change

- The production change is only the Personal Repository: normal read/poll are lock-free; import, normalization, and update keep re-reading inside the write lock.
- 10 new IO/concurrency tests were added, including real subprocess lock-holding reads, old poll success/error late returns, and ENOSPC save failure.
  The old implementation's lock-holding read test was confirmed failing; the stale-error test was also confirmed failing before the fix.
- Focused Repository / Runtime / default-selection / service-configuration regression: 5 files, 46 tests passed.
- Expanded Provider Node and configuration distribution regression: 276 of 277 tests in 31 files passed.
  The only failure is the built-in Map line-break assertion in `pixcode-builtin-map-formatting.test.ts`; the corresponding test,
  `config/provider/pixcode-builtin.json`, and `packages/model-option-map` are identical to the hotfix baseline and were not modified here.
- `pnpm typecheck`, `pnpm lint` (0 errors), and `pnpm architecture:check --changed` passed; formatting checks on the modified files passed.
- Self-review added the poll in-flight guard and the successful-write generation check (discarding both stale successes and stale failures), without adding a second configuration cache.
- Linux file IO and subprocess verification passed; Windows/macOS real machines and desktop/phone end-to-end were not executed and are not claimed as covered.
- This change does not solve empty-configuration degradation or same-version recovery missed notifications caused by other real IO faults.
