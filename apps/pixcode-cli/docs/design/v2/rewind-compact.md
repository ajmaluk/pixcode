# Rewind and Compact co-design v2

## Document positioning

This article defines the common state model of rewind, checkpoint and compact in PixCode v2. It is not a UI design draft, nor is it an implementation detail of the file recovery adapter; it fixes three things first:

- Which conversation rewinds are legal after compact.
- How to continue to use the file checkpoint before compaction.
- How message attachments and large file artifacts are retained or degraded in compact, rewind, and fork.
- Rewind/checkpoint which recoverable and auditable contracts need to be entered.

Compact manages model visibility context; rewind manages session and workspace state restoration. The two share session event log and message/checkpoint anchors, but they cannot directly tamper with each other's history.

The phased implementation plan for Conversation rewind can be found in [`rewind/plan.md`](./rewind/plan.md). The plan puts this article's contract into the order of implementation of runtime, session store, TUI and PixCode app-server, and records the semantic boundaries that need to be preserved.

## Auto Compact trigger basis

The triggering of Auto compact must preferentially use the actual input token usage returned by the provider, rather than the local character estimate. After each request of the model is completed, the runtime records the `usage.inputTokens` of the request, the number of provider-visible messages at the time of the request, the model reference and trace information; the next time it enters the auto compact judgment:

1. If there are real `usage.inputTokens` available, use it as the baseline token number.
2. If assistant, tool or user messages are added after the last round of requests, only the new messages are estimated locally and added to the real baseline.
3. If there is no real provider usage, it will fall back to the full local estimate of the current active chain.

The reason for this is that OpenAI-compatible providers may differ by orders of magnitude from local estimates in tokenizer, tool schema, reasoning, or server-side packaging; real server-side usage is the highest-priority source of truth for compact decisions.

Local estimates are conservative water levels when provider usage is unavailable. It must calculate both the normal text and
The text of the `reasoning` block; cannot reuse a helper that only projects the visible text and counts reasoning as 0.
The `reasoningTokens` returned by the provider are already included in `outputTokens`, and the usage anchor must not be reused again.
Add up. This estimate still uses the character number to approximate the token and does not promise to be completely consistent with the specific provider tokenizer and will not be modified.
canonical history or provider-specific reasoning replay rules.

If the provider indicates context overflow through finish reason, such as `model_context_window_exceeded` in GLM SSE, the runtime must normalize it to `ModelContextExceeded`, trigger reactive compact or throw up a structured error, and the empty content cannot be treated as a normal `end_turn`.

## Core Principles

### 1. Event log is the source of truth

All compact, checkpoint, and rewind append events or parts and do not delete old history. The UI can hide the scrollback before compact, and the provider active chain can start after the compact boundary, but auditing and advanced recovery should still be able to find the old state from the event log or transcript.

### 2. Active chain is the visible projection of the model

After Full compact, the active chain only contains:

```text
compact boundary
compact summary
preserved messages
attachments
hook results
messages after compact
```

Therefore, conversation rewind can only select messages in the active chain by default. The message before selecting compact boundary cannot be pretended to be a normal rewind.

### 3. Workspace checkpoint is independent of conversation visibility

File modification checkpoints should not be deleted due to compaction. Even if the checkpoint's anchor message has been overwritten by compact, file-only rewind can still be performed. A new `rewind_triggered` event must be appended after execution and indicate to which checkpoint the workspace has been restored in the next round of model context.

### 4. Conversation rewind across compact boundary uses append-only branch cut

When the user returns to the conversation point before compaction, the current session does not physically delete the old message/part, nor automatically
Create child. session persistence `keptMessageIDs + branchCutAfterMessageID + branchGeneration`, active
The branch consists of new messages after the preserved prefix and cut; only then the last compact is selected within the active branch
boundary builds provider history. The cut out compact summary/boundary, microcompact, context usage
and read-file derived states must be rebuilt, and a model-visible reminder describing the old prompt must not be appended.

### 5. Attachment artifact is independent of workspace checkpoint

Images, PDFs, binary and large text previews in user messages belong to session input artifacts and do not belong to workspace mutation checkpoints. When file-only rewind restores workspace files, submitted attachments should not be reinterpreted; when conversation rewind cleans up message/part, attachment artifacts should not be deleted immediately. Attachment artifacts defer GC via reference counting or unreference scanning.

## Rewind scope

`RewindScope`:

- `conversation`: Only restore the visible message chain of the model, without changing the file.
- `workspace`: Only restore the file/workspace snapshot and do not change the conversation active chain.
- `both`: restore conversation and workspace at the same time.

`RewindStrategy`:

- `active_chain`: The target can still be reconstructed from append-only transcript, and the current session can be applied directly; allowed to cross compact boundaries.
- `file_only`: The target checkpoint is recoverable, but the conversation target has been overwritten by compact.
- `fork_required`: reserved only for explicit fork/workspace fork results; conversation edit/retry no longer hits this policy due to compact.
- `unavailable`: The target does not exist, or there is no checkpoint available.

## The intersection of Compact and Rewind

### Full compact

Full compact writes `CompactBoundary.lastSummarizedMessageId`, indicating the last message covered by summary before the boundary. after:

- active chain starts from compact boundary.
- Pre-compact conversation checkpoint does not appear in normal message selectors by default.
- The pre-compact file checkpoint can appear in the advanced checkpoint list, but must be marked `covered_by_compact`.

### Partial compact

Partial compact must record `preservedSegment`:

- `headMessageId`
- `anchorMessageId`
- `tailMessageId`

If the target is in the preserved segment, conversation rewind can be processed as active chain. If target is covered by summary, it will be processed according to the rules of full compact.

Partial compact cannot disassemble tool_use/tool_result pair, and cannot disassemble thinking/tool ​​block with the same assistant message id. The old compact boundary and old compact summary must be removed from the segment retained in the `up_to` direction to prevent backward scanning from hitting the old boundary.

### Persistence and cold recovery of recently reserved segments

Auto/reactive compact selected recent groups do not enter the summary, and the same persisted content must be retained in live and cold recovery. Taking the existing assistant-started round as the selection unit: the persistence side selects the nearest group according to the same number of groups, and then records the original `headMessageId / tailMessageId`; the number of messages filtered by source in the runtime must not be used to intercept another candidate list in the database. `keptMessageCount` is calculated from the actual selected persistence records. It is only used for statistics and cannot be used to determine the interval.

Replies from users, coordinators, sub-Agents, background task notifications, and persisted Runtime Attachments within the group all retain their original text, identity, and presentation tags. `synthetic`, `model-only` and `source` express input identity or UI visibility and are not grounds for discarding the provider context. Tool results are restored along with the tool parts of the corresponding assistant. Compaction control records, timeline records with `providerVisibility=hidden` and failure records without model content continue to be excluded; request-local prompts do not add persistent copies and are still generated according to their respective life cycles.

```text
runtime The last N assistant groups ──> live remain as they are
                  |
Active session also takes the latest N groups ───> saves the interval ID ──> cold restores the entire interval
                                                    |
                                     Unified MCS / non-MCS projection
```

Reuse the existing interval schema without migrating the old database. The existing synthetic/attachment in the old interval is also restored; messages that were mistakenly excluded from the interval cannot be inferred from the historical interval, and the expansion boundary is not retroactively extended. The reserved segment only participates in the provider history and does not change the latest message anchor of the timeline after compaction. Desktop continuous and mobile replayable continue to consume the same CLI authoritative history without changing their respective transmission and recovery boundaries.

Regression must go through actual compact boundary persistence and cold hydration, and verify the original text, complete reminders, roles, tool batches and times under the MCS switch; tests that only copy runtime entries cannot prove that cold recovery is correct.

### Context layout after Compact

The order of compaction results (boundary → pre-request announcement → summary → reserved segment → compaction attachment):

```text
[context prefix (system)]
[Announcement before request] context_prefix → session_context → date Only when the reserved segment is not empty; the existing sources of the reserved segment are not repeated (the same is true for date: when there is a date announcement in the reserved segment, it will not be released even if it has expired, and subsequent requests will announce a change at the end). context_prefix only recognizes complete blocks: complete blocks are also placed when the reserved segment only has increments; they are not placed when the reserved segment has complete blocks. Content changes will be added by the next request (reason `compaction`)
[summary]
[reserved section]
[compaction attachment] File recovery (the text is on the user side, see below) → task_status (background task status) → plan_file_reference → runtime_mode (complete reminder in plan mode, not sent when the reserved segment already has a complete reminder)
                  → tool_search_announcement → agent_listing_delta → skills_listing → environment → model
                  → output_style_instructions → language
```

- The text of the file recovery (call instructions and results) are all on the user side `<system-reminder>` under the MCS switch, and are merged according to ordinary user messages: they are not merged into the previous tool result (the reserved section of auto/reactive may end with tool result, and the text is used as an independent text block after tool_result in the same user message); when it is immediately adjacent to the user text, the text ends with a newline (when two texts are adjacent, the call instruction ends with a newline). The main text and other compaction attachments (including reference hints and plan_file_reference for oversized files) participate in bubbling, bypassing user input, and the attachments maintain the generation order; therefore, under MCS, the main text is before user input, and the other attachments are at the end of user run. When MCS is supported, the remaining attachments are system, which are combined into one system at the end of user run in the order listed above; when MCS is not supported, they are all user-side reminders, in the same order.
- File recovery (text source `resume_referenced_session_context`, reference hint source `compact_file_reference`) rereads the current file on disk after summary returns, without reading the cached view in the state:
  - Candidate: Records left by `Read`, `Write`, and `Edit` in the read state before compact. Do not select Bash backfill, Recall injection, `MEMORY.md` initial record and workflow draft record; do not select plan files, command files loaded into context prefix, and files under `.codex/memories/`, `docs/superpowers/plans/`, `.git/`; do not select Read files in the reserved section (paths are parsed according to the current working directory and compared; return `file_unchanged` Read No, it just points to old results that have been digested).
  - Selection: First take 5 files from newest to oldest, and then read them; files that failed to be read or were skipped will still occupy the quota. The records written by this process (including the records reconstructed by rewind) are sorted by the `mtimeMs` of the file, and the records recovered from the cold recovery (`restoredFromSession`) are sorted by the reading time; when `mtimeMs` is missing, the reading time is used.
  - Read: entire file without `offset` / `limit`. No tool calling process: no hooks, tool events, and permission pop-ups; only files that hit the read permission deny rule are skipped, and the ask rules are read as usual; the judgment and the Read tool call share the same mode and rule judgment, and the rules are only loaded once. The rules are matched according to the original string, so the recorded normalized path and the original writing method of the tool input (`requestedPath`: live in the read state is recorded by the tool, and the cold recovery is taken from the input of the tool part) are each judged once. If any one hits deny, it will be skipped: files rejected by Read in the same writing method will not be filled in. The records written back after padding retain the original writing. The plan file and the make-up file are read in parallel. Only text files are restored: images, videos, PDFs, and files (binaries, device files) that fail the Read preflight are skipped. Read the incoming cancellation signal and check again after reading; when canceling, the entire compact is canceled and no attachments are produced.
  - Content: Two texts for each file, each containing one layer of `<system-reminder>`: `Called the Read tool with the following input: {"file_path":…}`; `Result of calling the Read tool:`, after the line break is the original text of the Read tool result. When the estimate exceeds 5k tokens, or exceeds the file size limit of Read, only put a reference tip ("Note: … was read before the last conversation was summarized, but the contents are too large to include. Use Read tool if you need to access it."). Accumulated in order, files with a total amount exceeding 50k tokens will be discarded without prompting (it will not actually trigger when a single file does not exceed 5k and a maximum of 5 files).
  - Read status: The live table after compacting only contains the files that have been filled in. For recording rules and behavior after restart, see "After Compaction" in [Read File State Resume](tool/17-read-file-state-resume.md).
  - The supplemented content is persisted along with the compaction attachment. Cold recovery reads the same bytes without re-reading the disk; existing compactions are not overwritten.
  - Old archive: The text written in the old version is one (call instructions and results are connected with `\n`), and the reference prompt also uses `resume_referenced_session_context`. After the source delivery method is changed to the user side, these two types of old entries will be on the user side after cold recovery and are projected according to the merge rules of the text; the first request after this type of session upgrade misses the cache once. When the old version reads `compact_file_reference`, it is treated as an unknown source and played back as ordinary user text without reporting an error.
- Background task status (`task_status`): Read the task registry of this runtime once after summary returns, and then no longer read it. Only take the tasks of the current branch (`branchGeneration`), first agent and then Bash, in the order of registration, one for each task:
  - Agent (`local_agent`, regardless of frontend or background): running; and ended, `completedAt` less than 30 seconds from this reading.
    - Running: `Background agent "<desc>" (<id>) is still running. Do NOT spawn a duplicate. You will be notified when it completes. Send it a message with SendMessage if you need a progress report before then.`
    - Stopped (`killed` / `cancelled` / `stopped`): `Task "<desc>" (<id>) was stopped.`
    - Other end states:`Task <id> (type: local_agent) (status: <status>) (description: <desc>)`;Receive with error ` Delta: <error>`;Finally pick up ` Send it a message with SendMessage to retrieve its result.`
    - When SendMessage tool is absent, omit the sentence containing SendMessage. Text omits output file paths, consistent with the launch acknowledgment's "Do NOT Read or tail this file". In `<desc>`, `<id>`, `<status>`, `<error>`, encode `&`, `<`, `>`, control characters, and U+2028, U+2029 as HTML entities.
  - Bash (`local_bash`): Only take running tasks transitioned to background. `Background shell <id> ("<desc>") is still running (command, shown on one line: \`<command>\`). Do not start it again; to restart it, stop it with TaskStop first. You can read its output at <path>.` Command is saved with task during registration. Description and command are first compressed to a single line: remove non-visible characters (unpaired surrogate code points, format characters, private use characters, unassigned code points, and Default_Ignorable characters) and control characters (`\t\n\v\f\r` treated as whitespace), collapse consecutive whitespace into a single space, and trim leading/trailing whitespace. Then truncate to 200 and 500 UTF-16 code units respectively (without cutting surrogate pairs), rendering truncated parts as `… [+N chars]`. When there is no command, remove the parenthesized segment; when there is no output file or neither Read nor Bash tool is available, omit the last sentence. In `<id>`, escape `&`, `<`, `>`; in `<path>`, escape `<`, `>`; and in both, escape control characters and U+2028, U+2029 as HTML entities; description and command do not undergo HTML escaping, and nested `system-reminder` tags within them are neutralized by the wrapper layer like other reminders.
  - Workflow run does not make up for it. The sub-runtime only has its own registry and only reports its own background Bash.
  - The delivery is the same as other compaction attachments: in the system when MCS is supported, and in the user side `<system-reminder>` when not supported. With compaction attachments persisted, cold recovery replays the archived text without reading the registry.
  - For tasks that end after reading, the final status notification will be delivered according to the original queue, ranked after compaction. Ended agents whose notifications are still in the queue during compression will receive a make-up and a notification at the same time. Agents that have been terminated for more than 30 seconds will not be retrieved. The model relies on the agentId in the summary to retrieve it.

- Input attachments are run before compaction and belong to the reserved segment or are digested; the same request will no longer collect input attachments after compaction, and only run pre-request announcements with historical deduplication. When the reserved segment is empty (manual compact), the pre-request announcement is appended to the end by the next request.
- `total_tokens_reminder` (see `loop/meta-user-context.md`, closed by default, determined by CLI parameters or App settings when creating the runtime; no reminder is generated before or after compaction when closed, and the following rules only take effect when opened): compaction does not repeat it. The items collected before auto/reactive compaction are in the reserved segment, and the summary request and the first request after compaction do not generate new reminders. After auto and reactive are successful, the runtime will add the context of the latest assistant with usage before compact to the rolled counter; if manual compact is not added, the next real user message will be restarted.
- summary text: After the continuation prompt ("Continue the conversation…Pick up the last task as if the break never happened."), append `\n\n` and endnote "The messages after this summary are the most recent messages from before compaction, kept verbatim. The messages after this summary are the most recent messages from before compaction, kept verbatim. The summary was written without seeing them, so something it says has not happened yet may already have happened in them.". The judgment is the same as the pre-request announcement (the reserved section is not empty); manual compact does not have endnotes. The endnote is persisted along with the summary text, and the same bytes are read during cold recovery; the existing summary is not overwritten.
- summary is an ordinary user message, and participates in the line wrapping rules of adjacent users according to user input: the user text immediately before summary (such as the pre-request announcement when the reserved section is not empty) ends with `\n`. The judgment is based on `compactBoundary`, not the `legacy_synthetic` source (old background notifications also use this source).
- Compression hints include user message attribution instructions at the end of section 6 ("Only messages that actually came from the user (user-role turns) count as user messages...") and the newline after `</example>`.
- runtime_mode restated by compaction: Send a complete plan reminder in planning mode. The reserved segment will not be sent when there are complete reminders in the current planning segment (after the last exit from planning mode): auto/reactive compaction is collected in the same cycle as the input attachment, and the reserved segment may already have complete reminders for this collection. If you send another one, two complete reminders will appear, and the full/short cycle will be counted once more. When there is only a short reminder in the reserved section, the full description has been summarized, and the full reminder is sent as usual.
- Environment and model are restated by compaction: environment is not restated when the reserved segment already has a complete environment block, otherwise the complete block is sent using the snapshot of the latest announcement in the history before compaction; model is not restated when the reserved segment already has a model announcement, otherwise the latest model announcement before compaction is restated. If there is no corresponding announcement in the history before compact, it will not be repeated, and it will be added by collecting and appending the input attachments of the next request (complete environment block, current model).
- output_style_instructions are repeated after the model: they are not repeated when the reserved segment already has this source (including reset); otherwise, the latest announcement before compact is repeated, and the latest announcement is not repeated when it is reset. It is not gated by environment/model's env_info.
- language is repeated after output_style_instructions: it is not repeated when the reserved section already has this source; otherwise, the latest language announcement before compact is repeated, and the latest language announcement is cleared (see [Agent reply language](../../../../../docs/i18n/agent-reply-language.md)). compaction does not read the reply language from the Host; language changes are appended by the next input attachment collection. Like output style, it is not gated by env_info.
- Persistence: Pre-request announcement, summary, and compaction attachments are written in the same transaction in the order listed above (`SessionStorePort.commitMessageBundle`), and the storage order is consistent with live; only the summary is written when it is successfully generated. If the store does not implement this method, it will be written one by one. If it fails, it will try its best to delete the written records.
- Statement: The compaction part of summary (the same part as `compactBoundary.preservedSegment`) records the message ID announced before the request in `metadata.compactLeadingMessageIds`. Only announcements before summary are recorded; compaction attachments may be retained with the last group during the next compact and shall not be written to this list.
- Cold recovery: The pre-request announcement of the last boundary statement is placed before summary. When slicing the `preservedSegment` interval, skip all pre-request announcements declared by summary: the reserved segment can fall in the reserved segment of the last compact, and at this time the interval spans the last announcement and summary in the storage order; these announcements in the first group after compression will always be summarized by the next compact and will not appear in the live reserved segment.
- fork: remap `compactLeadingMessageIds`; IDs that cannot be mapped are discarded and fork is not blocked (old version fork will copy this field as it is).
- Compatible with older versions: strict `compactBoundary` schema is not changed. `CompactionPart.metadata` does not enter the App protocol, and older versions ignore it when reading parts as JSON. During cold recovery of the old version, the announcements before summary are not within the range of `slice(boundaryIndex)` and will be missed; the crossed reserved segments may bring back the last announcement. These two situations only affect the context content and will not cause read failure.
- git status and branches: rules only look at history (see `loop/meta-user-context.md`). When the reserved segment is not empty and there is no `session_context` in it, compaction re-reads according to the current directory through `ContextSourcePort.resolveGitContext` (the branch reads directly, without using polling cache), and the warehouse declares it before summary; when the reserved segment is empty, it is read by the next request. The read Git only enters the announcement and does not change the context snapshot of the runtime. When compact fails to write the library, no Git facts are left. Runtimes without a context port inherit the session starting snapshot.
- skills_listing: followed by agent_listing_delta in compaction attachment. The same collector is used to collect input attachments, and the retained segment is used as the history to play back the issued fingerprints: if there is no list in the retained segment, the complete list will be filled, and if there is a partial retain, only the missing lines will be filled; the first request after compact will bring the skill list. PixCode does not retrieve the skill that has been called. The restored list will not be overwritten. For rules, see the root directory `docs/skills-live-catalog.md`.
- Instruction file and `MEMORY.md`: After summary returns, reread in parallel with file recovery (asynchronous IO, incoming cancellation signal). Only the instruction content and Memory index held by the runtime are updated, and the working directory, environment, and Git prefetch flags are not changed. If the read fails, the original content will be used and a warn will be recorded; if the read fails, the entire compact will be cancelled. The reread result is only used to generate the context_prefix before summary (see the table above); compact is handed over to the runtime after it is successfully dropped into the library, and the reason for the instruction increment is changed to `compaction` (it will not be changed back later). When compact fails or is canceled, the contents and reason of the runtime remain unchanged. A complete block is declared by the next request when the reserved segment is empty. The read status of `MEMORY.md` is written according to the reread content after the compact read status is installed. Runtimes (child agents) without a context port are not reread.

### File rewind after compact

When executing file-only rewind of checkpoint before compact, the runtime must:

1. Verify that the checkpoint snapshot is available.
2. Restore the workspace snapshot.
3. Add `rewind_triggered` event, `strategy=file_only`.
4. Add a synthetic user/status message that can enter the model context, describing the restored checkpoint, number of files, and risks.
5. Do not change the compact boundary of the active chain.

### Fork rewind

`/fork latest` and `/fork <checkpointId>` create a new child session instead of deleting or overwriting history in the current session. The goal of the first fork was to provide a "break a new thread from here" experience while keeping the implementation resumable:

1. The current session retains complete history and compact boundaries.
2. The `parentID` of the child session points to the current session.
3. The child session copies the message/part of the parent session from the beginning to the message where the checkpoint is located, and regenerates the message/part id to avoid cross-session primary key conflicts.
4. attachment `FilePart` metadata is copied with message/part; immutable attachment artifact can share URI or increase reference count.
5. If the attachment artifact of the parent session is missing, the child session must downgrade the corresponding part to the `[Missing attachment: ...]` fallback and record the debug event.
6. The runtime restores the workspace file in the checkpoint artifact.
7. Add synthetic user/status message to the child session to explain the fork source, checkpoint, recovery file, attachment degradation and compact risks.
8. The `session_forked` event is appended to the current session; TUI can switch the active app to the child session.

If the anchor message of the checkpoint has been overwritten by compact, fork is still allowed; this is the default path for conversation rewind before compact. It does not pretend to return to the old message in the original session, but explicitly opens a new session.

### Attachment artifact after rewind

The cleanup of conversation rewind only changes the active chain or deletes the message/part reference after the target point, but does not delete the attachment artifact immediately. This supports:

- The user mistakenly rewinds and then forks back to the old branch.
- compact summary can still account for attachments that once existed.
- Artifact store will perform subsequent GC based on reference scanning or retention period.

file-only rewind restores only the workspace checkpoint. Even if the restored workspace file path is the same as the original `file://` path of an attachment, the submitted attachment is still based on the artifact of the snapshot at the time of submission, and the current workspace file cannot be re-read to overwrite historical attachments.

If the target of part-level rewind is in the same user message, `FilePart.source.text` must be used to determine which attachment placeholders are deleted. After deleting the placeholder, the corresponding `FilePart` will no longer enter the model projection, preventing the orphan attachment from continuing to be sent to the provider.

## Contract

### CheckpointCreatedPayload

Fields:

- `checkpointId`
- `messageId`
- `scope`
- `snapshotRef`
- `diffRef?`
- `fileCount?`
- `compactBoundaryId?`
- `coveredByCompact?`

`coveredByCompact=true` means that the message anchor of the checkpoint is no longer in the current active chain, but the snapshot may still be file-only restored.

### RewindTriggeredPayload

Fields:

- `rewindId`
- `scope`
- `strategy`
- `targetMessageId?`
- `targetCheckpointId?`
- `compactBoundaryId?`
- `restoredSnapshotRef?`
- `createdMessageId?`
- `reason?`

The event of `strategy=fork_required` can be recorded as the intent of UI/SDK; the actual fork is appended by session service `session_forked`.

### SessionForkedPayload

Fields:

- `originalSessionId`
- `forkedSessionId`
- `targetMessageId?`
- `targetCheckpointId?`
- `restoredSnapshotRef?`
- `restoredFileCount?`
- `strategy`
- `attachmentArtifactRefs?`
- `missingAttachmentRefs?`

### CompactBoundary attachment field

Compact boundary needs to record the attachment summary field for debug, fork and rewind to judge:

- `attachmentMessageIds?`
- `strippedAttachmentCount?`
- `strippedAttachmentBytes?`
- `strippedAttachmentRefs?`
- `missingAttachmentRefs?`

These fields only describe attachments that are stripped or demoted during compaction, and do not mean that the attachment is still in the active model context.

## The first batch of implementations

- runtime schema: checkpoint payload, rewind payload.
- workspace checkpoint artifact schema: `workspace_file_before_change`, including the path of each file, whether it originally existed, content before modification and structured diff.
- `evaluateRewindTarget()`: Determine the strategy based on message list, target id, scope, and checkpoint availability.
- The event payload type accesses `SessionEventPayload`.
- projection records `lastCheckpoint` and `lastRewind`.
- Write the checkpoint artifact after the file mutation is successful, and append `checkpoint_created`.
- `/rewind` displays the latest checkpoint; `/rewind latest` or `/rewind <checkpointId>` performs workspace file-only restore.
- `/fork latest` or `/fork <checkpointId>` creates a child session, copies the message chain and restores the workspace snapshot.
- restore is only done through `ToolArtifactStorePort.readToolResultArtifact()` and `FileSystemPort.writeTextFile/removeFile()` adapters, without directly touching the underlying fs.
- Attachment artifacts are only retained and referenced at first, and are not deleted immediately with rewind cleanup.
- Single test covers active target after compact, file-only before compact, conversation fork-required, missing target, fork attachment fallback, and rewind before compact, so artifacts are not accidentally deleted.

Don’t do:

- TUI message selector.
- partial compact runtime.

## Subsequent milestones

1. `contracts: rewind checkpoint payloads`
   - schema, event payload, projection, pure function.
2. `core: create checkpoints around file mutations`
   - Create a snapshot through the file-system adapter before and after writing the file, and the event has a traceId.
3. `core: file-only rewind`
   - Restore snapshot and append synthetic context message.
4. `tui: checkpoint selector`
   - Currently, it is displayed through the `/rewind` command and live event; later, active chain target selector and compact-covered checkpoint will be used to enter the advanced list.
5. `core: fork-required conversation rewind`
   - compact pre-conversation rewind creates a fork instead of polluting the current active chain.
   - The first version is explicitly triggered through `/fork`; later, the compact-covered conversation rewind can be automatically converted into a fork proposal in the message selector.

### SQLite batch fork to assist conversation

Auxiliary dialogue uses independent copies. `commitForkFromSource` provides historical metadata within a SQLite write transaction,
The core synchronously reuses existing branches, stable boundaries and identity rewrites, and the adapter uses batch `INSERT SELECT` to move the original text.
No full body bundles are constructed in JS, no shared history, schema migration or removal semantic changes are introduced.
Source selection and replication use the same transaction view; callbacks disable asynchronous or external IO, and command facts are committed together with the child.
For specific field reservations, compatible text and acceptance boundaries, see [auxiliary conversation specifications] (../../../../../docs/ui/conversation-selection-side-chat.md#sqlite-batch creation).
