# Read File State Resume

## background

In user feedback `ZCT-202606-B2299F52`, when editing existing HTML files on Win11, the
`File has not been read yet. Read it first before writing to it.` Block. The log shows the same
The model in the session continues to `Write` after `Read limit` multiple times, but it still fails, and it does not succeed until a complete `Read` is completed.

The root cause is that the two levels of semantics are defective:

- PixCode's `readFileState` only exists within the current `ToolExecutor` runtime, and `resume` only restores
  provider-visible message history, no read-state reconstructed from historical tool transcript.
- PixCode treats `offset` / `limit` read as `isPartialView`, and `Write` only accepts strict
  full read; the correct same-runtime guard is to reject unread or `isPartialView`, `offset`
  / `limit` itself is not `isPartialView`.

Revised 2026-10: resume no longer skips range `Read`. Cold recovery uses the same rules as same-runtime: each file only retains
The most recent record read or written. Records left by `Read`, `Write`, `Edit` and workflow drafts, the same history before and after restart
The results of Read deduplication and pre-write checking are the same; records injected by Bash backfill and Recall are not written to disk, not after resume. exception:

- `offset` is not preserved when restoring a full view (both `0` and `1` are recorded as unspecified), so a full Read with explicit `offset: 0` does not hit deduplication after restart.
- The records written when compaction compensates the file are only in the live table and will not be written to disk; they will not be written after restart or rewind (see "After Compaction" below).

## Resume Contract

Ordinary `resume` does not create a new independent persistence table, nor does it write read-state to provider-visible history.
It rebuilds the runtime-local `readFileState` from the current active transcript. The live record contains what the model saw
`content`, `offset`, `limit`, `isPartialView` and timestamp for stale guard; persistent snapshot does not save the body,
`contentSha256` that only saves text (see "Snapshot does not save text" below). Recovery sources are only allowed using completed tool part
Persistent structured read-state in metadata, where the timestamp uses `mtimeMs`, and the file system adapter is retained at the same time
Exposed `revisionId`:

- Only scan messages that are still active after compact / rewind.
- Successful `Read`s are all restored, including range `Read`s with explicit `offset` / `limit`; only the most recent one is retained for each file.
  "Recent" according to the order of live writing and reading status: historical order between different assistant messages; within the same assistant message
  Tools (possibly in parallel) replay by the snapshot's `snapshotIndex`. Parts are placed in the order of declaration before the tool starts, and are updated in place when completed.
  The position remains unchanged, so the order of parts is not the writing order; neither is the order in which the tool results are returned (after the handler is written, there is serialization,
  Asynchronous steps such as PostToolUse hook, result events, etc.). The executor takes the number when the tool records the snapshot. This step is the same as writing the live state.
  In the synchronization step, the sequence number is the writing order of live. Read that returns `file_unchanged` does not write live status, nor does it record snapshots;
  Cold recovery skips such results (including snapshots already stored in the old data) and restores the same view and time from the previous real read. That time before
  When the read is not in the active history (for example, it has been compacted), the file will not be restored. Model visible history by `blockIndex`
  (old data by `declarationIndex`), unaffected (see
  [Tool history order repair](../../../../../../docs/design/v2/tool/tool-history-order-repair-proposal.md),
  [Assistant content block order](../model/assistant-block-order.md)).
  When the snapshots in the same message all have `snapshotIndex`, they are sorted by it, otherwise (old data) the original order of parts is maintained. token capped
  Truncated `Read` reverts to `isPartialView: true`.
- Successful `Write` / `Edit` restores the current file using the full view snapshot persisted in the completed tool part metadata
  state. Don't read the current disk for completion when resume: external manual saving cannot be regarded as the model has been read.
- The recovery process only affects the file mutation guard of this runtime and does not generate new model messages, stream events or
  app protocol field.
- Records written by cold recovery are marked with in-process tag `restoredFromSession` (tool part metadata is not included), compaction
  Use this to distinguish sorting by when selecting catch-up files (see below). Records reconstructed by rewind in the same process do not have this mark, and live
  Records are also sorted by `mtimeMs`.

same-runtime read semantics:

- `readFileState` is based on a file path (paths are compared according to existing normalization, Windows drive letters are case-insensitive). every time
  `Read`, `Write`, `Edit`, and workflow drafts all overwrite records in the same file; Bash backfill and Recall injection are only in this file
  If there is no record yet, add one. Search only this one.
- `isPartialView` means that the content seen by the model is incomplete or truncated by tools, such as token cap.
- Explicit `offset` / `limit` are range views and are not automatically equivalent to `isPartialView`.
- `Write` / `Edit` must find the latest read-state of the same file before modifying an existing file and reject it.
  `isPartialView`.
- stale fallback Only strict full read can be released when mtime advances but the content is the same; range
  When read encounters mtime, advance must require rereading. Records with text are directly compared to the text; cold recovery or rewind rebuilds from a new snapshot
  The record has no body. Comparing the sha256 of the current content with `contentSha256` has the same result as comparing the body.

## After Compaction

compaction Compensation file (`rewind-compact.md`'s "File Recovery") rereads the current content on the disk, and then organizes the reading status according to the results:

- After the persistence is successful, the live table is cleared in place, and the supplementary records are written from the oldest to the newest, with the latest file ranked last (consistent with other writers).
  The table is the same Map shared by the executors and does not replace new objects.
- Successfully replenished files: full view record (`sourceTool: "Read"`, without `offset` / `limit`), followed by Read of the same view
  Returns `file_unchanged`, Edit / Write can be changed directly.
- If the upper limit of a single file token is exceeded, only files with reference prompts: `isPartialView: true` records will be placed, and then Read will return to the text.
  Edit / Write requires a complete read first.
- Files exceeding the upper limit of Read's file size and containing only reference prompts: no content is read and no records are written.
- Files that were discarded, read failed, or skipped due to the total limit: no records are written.
- These records are not saved to disk: there are no snapshots when retrieving attachments, and hydrator only scans tool results. There are no such records after restart or rewind, Read
  Return to text, Edit/Write requires reading first.
- `MEMORY.md`: Reread the index at the end of the compaction. After the live table is installed with the supplementary record, then write an index generated based on the reread content.
  `seededFromContext` logging (same rules as at session start). Do not write if the index does not exist or is not readable.

## PixCode implementation boundary

`AgentRuntime` holds a `ReadFileStateMap` shared during the session life cycle, constructed
`ToolExecutor` is passed in the same map. `resumeFromStore` restores provider-visible history
Clear and rebuild the map at the same stage to ensure that the recovery boundary is consistent with the message history hydration.

When the session starts, the `MEMORY.md` index is loaded by context and a record with `seededFromContext` is written.
(In-process fields, tool part metadata is not included). Rewind keeps this record when rebuilding, only press active history
Rebuild the remaining records; the resume is all cleared and rewritten by context initialization. If the part being rolled back has been read or written
`MEMORY.md`, this record has been overwritten as a tool record and will be cleared along with the rollback.

The read-state hydrator must be independent of the UI, desktop service and remote replayable stream. it only reads
The tool parts returned by `SessionStorePort.messages()` and the current `FileSystemPort` are not added.
The `@pixcode/protocol` field does not change the message flow of desktop continuous or web remote replayable.

Successful `Read`, `Write`, `Edit` and inline drafts save an additional versioned in the completed tool part metadata
`readFileState` snapshot:

- `tool`, records the tool name of the snapshot; it must be consistent with the tool name of the tool part during recovery to avoid misuse of other tool metadata.
- `schemaVersion`, for subsequent compatible evolution.
- `path`, `contentSha256`, `offset`, `limit`, `isPartialView`, `mtimeMs`, `sizeBytes`,
  `revisionId`, corresponding to the recoverable field of runtime `ReadFileStateEntry`; `mtimeMs`,
  `sizeBytes` and `revisionId` must exist completely, otherwise the metadata will not participate in recovery.
- `contentSha256`: sha256 of the live record body, calculated according to UTF-16LE encoding (the code elements of the JS string participate in the hash as they are), lowercase hex.
  The snapshot does not save the text itself.
- `readAtMs`, use tool completed time as the water level time after recovery; only time, not involved in recovery sorting.
- `snapshotIndex` (optional), the serial number taken by the executor when the tool records a snapshot, one runtime and one counter, which only increases but does not decrease;
  The comparison is only performed within the same assistant, and the absolute value has no meaning. The old version reads metadata by field name and ignores this field.

resume resume priority:

1. When `metadata.readFileState` exists, the schema matches and the freshness metadata is complete, restore it directly
   Structured snapshot. New snapshots with `contentSha256` revert to hash-only records; those without `contentSha256` are
   The old snapshot written before the upgrade, with the text `content`, will be restored to the original record with the text. Does not restore when both fields are missing.
2. Skip when `metadata.readFileState` is missing or missing `mtimeMs` / `revisionId` / `sizeBytes`
   The history `Read` does not parse cat-n text from the `state.output` string.
3. Successful `Write` / `Edit` is restored using the complete view snapshot persisted in the completed tool part metadata,
   The requirements for schema and freshness are the same as item 1; tool input is not taken, and the current disk (external) of resume is not read.
   Manual saving cannot be regarded as the model has been read). History without this metadata `Write` / `Edit` is not restored.

### The snapshot does not save the text (2026-11-11)

Background: Snapshots originally save the complete text of the live recording. `Edit` saves a copy of the entire modified file every time it succeeds, with no upper limit on size;
If you edit the same large file N times, there will be N full texts in the history. When a long session is opened and the list index is updated after the task is completed, the CLI will read and
Parsing all parts, the JS heap is filled with these snapshots (user long session 745 MiB part, 704 MiB is tool metadata; native library
6,195 Edit snapshots total 561 MiB, single maximum 23 MB). The body of the `Read` snapshot is duplicated with `state.output`, `Write`
The body of the snapshot is duplicated by the tool input.

After recovery, the body is only used for one thing: strict full read records to determine whether the content is the same when mtime advances. Read Remove duplicates and view only
mtime and size, compaction makes up for rereading the disk, and Bash prompts to only look at mtime after writing. Determining "whether they are the same" only requires the text hash,
So the snapshot only saves `contentSha256`:

```text
live record (in-process): full text of content──write snapshot──▶ metadata: contentSha256 = sha256(content)
Cold recovery/same process rewind reconstruction: metadata ──▶ The record only has contentSha256 and no text.
Stale verification before writing: when there is text, it is better than text; when there is only hash, it is better than sha256 (current content)
```

- The hash is calculated based on the same string used in live record comparison, and encoded in UTF-16LE. The same hash is equivalent to the same string, and the judgment result is
  Same as the original comparison text. No need to use UTF-8: UTF-8 encoding will replace all the orphan surrogate characters with U+FFFD, leaving only one orphan surrogate character.
  Both texts will have the same hash. Do not add a short circuit of "different byte numbers directly determine stale" to avoid the difference between the number of disk bytes and the decoded text size.
  Change the result when inconsistent.
- Do not upgrade `schemaVersion`, and use `contentSha256` to distinguish between old and new snapshots. Old snapshots in existing sessions will not be migrated or overwritten.
  After cold recovery or rewind reconstruction, text comparison will continue and will be eliminated naturally with the session.
- The old version of CLI requires `content` to exist when restoring. Reading a new snapshot with only hash will skip the restore. It is required before `Edit` / `Write`
  Re-`Read`; downgrade security.
- fork and selection side chat still copy parts of the parent session; as the snapshot becomes smaller, so does the copy.
- In-process live recording still saves the text; leaving only the hash of large files in the memory is a separate step.
- `readFileState` is only used inside the CLI and is deleted before protocol projection (`message-mapper.ts`). App and remote control are not affected.

The recovered record also contains the original writing method of `file_path` in the tool input (only when the `requestedPath` in the read state is different from `path`),
The `input` taken from the same tool part is the same as the value recorded by the tool during live. The read permission rule matches the original string, and the compaction is filled with it and
`path` is determined once for each deny (file recovery of [rewind-compact.md](../rewind-compact.md)). The original writing method does not write into the metadata snapshot.
Reason for repair (2026-10-27): The original writing method was originally persisted with the snapshot. Records written before this field appeared (including published versions) did not have it. Cold recovery after upgrade.
Replacement is only determined based on the standardized path, and relative writing deny rules cannot stop it; the input of the tool part is always saved, and both old and new records can be retrieved.

Code comments need to explain this easily misjudged point:

- `isPartialView` is the semantics of "model view is incomplete", not an alias of `offset` / `limit`.

## Verification requirements

- Resume after full `Read`, and the existing file will no longer be reported as unread the next time `Write` is executed.
- Only the history of range `Read` is resumed, and when the file has not changed, `Write` passes the unread guard, and
  same-runtime is the same.
- After full `Read` and then range `Read` history resume, the range `Read` is recovered; then full `Read`
  Return text, same as same-runtime.
- full `Read` is followed by token-truncated full `Read` history. After resume, the latter is restored to
  `isPartialView` and overrides the old full `Read`.
- After same-runtime range `Read`, `Write` can pass the unread guard when the file has not changed.
- `isPartialView` read-state is still rejected by `Write` and `Edit`.
- After compact / rewind, only the tool results in the active message will restore read-state.
- Reads that return `file_unchanged` do not record snapshots; snapshots of this type of Read in old data are skipped during cold recovery, and the previous one is restored
  View and time read.
- After compaction, the files successfully added are in the live table: Read returns `file_unchanged`, Edit does not report unread; the file exceeds the upper limit of a single file
  The file is in partial view; files that were dropped or failed to be read are not logged. None of these records exist after restarting or rewinding.
- After rewind, the context record of `MEMORY.md` is still there, but `Write` `MEMORY.md` is not reported as unread; after resume,
  context initialization rewrite.
- When reading the same file multiple times, only one record will be left, and the search will not traverse the entire table.
- Windows drive-letter path normalization maintains existing behavior.
- `Read`, `Write`, `Edit`, inline draft newly written snapshots with `contentSha256`, without `content`.
- Only `contentSha256` records are recovered after cold recovery or rewind reconstruction: when the file is only touched (mtime advances, content remains unchanged)
  `Edit` / `Write` release; stale when content changes.
- Without `contentSha256`, cold recovery of old snapshot with text or rewind reconstruction, the judgment result is the same as before upgrade.
- Two texts that differ by only one orphan surrogate character, records with only hashes are also judged to be different, which is the same as comparing texts.
- Real CLI, real SQLite cold recovery E2E covers the above three items: `e2e/compact-microcompact`
  `read-state-hash-resume` case. The same process rewind reconstruction is covered by core single test
  (`read-file-state-content-hash.test.ts`).
