# PixCode CLI Compact Design v2

## Document positioning

This article documents candidate designs for PixCode v2 compact. The current document belongs to the `L1 Candidate Contract`: it clarifies compact's domain boundaries, state changes, external contracts, and risks, but does not fix the final TypeScript interface, database table structure, or complete set of event fields.

See [plan.md](./plan.md) for implementation splitting.

For the incremental transformation plan of compact phase semantics and memory read/write path, see [compact-phase-memory-plan.md](./compact-phase-memory-plan.md).

The goal of Compact is not to simply reduce visible messages in the UI, but to switch the visible context of the model from "complete history" to "breakpoint + summary + necessary recovery context" without losing the continuity of the current task. Therefore it must be designed together with session, message chain, tool result, memory, hooks, rewind, file checkpoint, resume and trace.

---

## 1. How to do it internally

### 1.1 Core Concepts

PixCode v2 should regard compact as a type of structured event in the session state machine, rather than a tool function that directly modifies an array.

Core objects:

- `CompactBoundary`: context breakpoint, indicating that the history before the boundary has been overwritten by summary.
- `CompactSummary`: A model-visible compact summary that captures user intent, file changes, bug fixes, and current task status before boundaries.
- `PostCompactContext`: the active context that continues to be sent to the model after compact.
- `PreservedSegment`: The original message segment preserved in partial compact or session-memory compact.
- `CompactMetadata`: records the trigger mode, pre-compression token, number of summarized messages, retention interval, summary source and trace information.

The standard post-compact sequence is:

```text
compact boundary
compact summary
messages to keep
attachments
hook results
```

PixCode preserves this sequential semantics: the boundary is declared first, followed by a summary, followed by the original retained message and restoration context. In this way, session replay, resume, UI projection and provider request can all use the same breakpoint model to understand compact.

### 1.2 Trigger path

Compact requires at least three types of trigger paths.

Automatic compaction: before each round of model request, it is estimated and judged based on the active context token. The strategy is to reserve buffer for summary output and subsequent requests, and do not compact until the window is actually full. PixCode should make the threshold policy a configured policy, such as `effectiveContextWindow - reservedOutputTokens - compactBufferTokens`, and record the source of the threshold.

Manual compact: The user actively compacts the current context through commands. Manual compaction can be accompanied by summary instructions, but it cannot bypass permissions, hooks, traces and persistence processes.

Partial compaction: The user selects "Start summarizing from here" or "Summary to here" in the UI such as rewind/message selector. This is not a normal rewind, but replaces a piece of history with a summary while retaining another piece of the original message.

There must be recursion protection before triggering. When compact itself calls the model to generate a summary, compact cannot be triggered again; forked queries such as session memory, summary agent, subagent, etc. should also avoid mutual compression based on `querySource` or execution context.

#### 1.2.1 Local token estimation contract

Provider usage is the authoritative source of context occupancy; when there is no usage anchor or when a new message is added after calculating the anchor,
Local character estimation uniformly reuses `ESTIMATED_TOKEN_CHAR_DIVISOR = 3` and rounds up.

Message estimation covers text content, reasoning, and the content of each assistant tool call
`name + JSON.stringify(input ?? {})`. The tool call id is not counted; the tool result is already counted by the message content.
Exception tool input that cannot be JSON serialized is only calculated as `{}` in local estimates to avoid budget auxiliary path interruption
compact or preflight; this downgrade does not change the tool execution and persistence contracts.

### 1.3 Execution process

The internal process of a full compact should be:

1. Get the active messages after the latest compact boundary from the current session projection.
2. Perform lightweight compression or budget pruning, such as tool result budget, microcompact, snip.
3. Determine whether the compact policy is met; manual compact directly enters execution.
4. Run the `PreCompact` hook, allowing appending of controlled summary directives or preventing compaction.
5. Construct summary prompt. The summary prompt requires only text to be output; when the reply still has a tool call, follow the "Selection of summary text" below.
6. Call the provider to generate a summary, and normalize failures such as prompt-too-long, network interruption, and no text output.
7. Create `CompactBoundary` and `CompactSummary`.
8. Generate post-compact recovery context, such as recent files, plan status, loaded skills, agent status, MCP/tool ​​statements, session start hook results.
9. Write to the session event store and refresh the UI projection.
10. Run `PostCompact` hook, record telemetry, and clean up the expired cache.

The business core only expresses these state transitions and intentions. Model request, file reading, session storage, hook sub-process, network and log must be completed through the adapter.

#### Selection of summary text

- Digest requests only run for one round. The tool calls in the reply will not be executed and will not be entered into the history; when running, an info log (`compact.summary.tool_calls_ignored`, with the tool name) will be recorded, and then continue according to the text.
- When the reply has multiple text blocks, select the last text block containing `<summary>`; when there are none, select the last text block. An empty text block also counts as a text block. The same rules are used for streaming results and non-streaming fallback; when the result does not have chunked information, the entire text is used.
- Only clean this selected block: strip the first `<analysis>…</analysis>`, replace the first `<summary>…</summary>` with `Summary:\n<content>`. When `<summary>` is split across two text blocks, only use the block containing the opening tag; if this block has no closing tag, keep the tags as-is.
- When replying with a tool call, the selected block must have a summary: there are pairs of `<summary>…</summary>`, or a line starting with `<summary>` (remove the first `<analysis>…</analysis>` before judging). If not, treat it as empty after cleaning. Reason: The model often says a sentence (for example, "Let me read the file first.") before calling the tool. This sentence is not a summary. Accepting it will replace the entire history with one sentence. Replies without tool calls do not do this check.
- When it is empty after cleaning (including no text block in the reply, only tool calls), the compression fails and the error is `Failed to generate compact summary` (can be retried). auto attempts up to 3 times within the same compression; manual compression and reactive only attempt 1 time.

### 1.4 Summary content requirements

Compact summary should reliably cover this information:

- Explicit requests and constraints from the user.
- Key decisions that have been made, options and current assumptions.
- Involved files, code locations, interfaces and data structures.
- Errors that have occurred, reasons for failure, repair methods and user feedback.
- Where is the current task going and what should be done next.
- To-dos that remain unfinished and paths that should not be attempted again.
- Environment, permissions, modes and tool status useful to subsequent agents.

Summary prompt can require the model to write internal analysis blocks first, but the content entering the post-compact context must be the cleaned summary. PixCode should not push the summary agent's draft back to the main context.

### 1.5 Boundary between Microcompact and full compact

Microcompact only handles local context pressure and should not be equated to full compact.

Optional strategies:

- provider-neutral local microcompact: clean up the provider-visible content of the old tool result, retaining only the placeholder, original size, tool id and traceable artifact/session reference; the original transcript, tool part or workspace checkpoint will not be modified.
- time-based local microcompact: long time idle After if provider cache If it is expected to expire, you can take the initiative to clean up the old tool result, reducing the rewriting cost of the next request.
- pressure-based local microcompact: When the active context exceeds the microcompact threshold but has not yet reached the full compact threshold, the old tool results are first cleaned up to avoid premature generation of lossy summary.
- provider-specific cached microcompact: Use cache edit/reference to delete the old tool result in the server cache only when the provider adapter explicitly declares support; it is an optional optimization and is not the main path of PixCode.

Microcompact should not create a full `CompactBoundary` unless it actually changes the recoverable message chain. It needs its own event type or metadata to avoid resume/rewind from misunderstanding it as a historical epoch.

The Local microcompact is the active-context projection before the request. It can replace the current one in memory
provider-visible tool result content, but the original tool part in the session store cannot be deleted;
After resume, you can project again according to the same policy. The equivalent event of `microcompact_boundary` should be written on success,
Record trigger, strategy, pre/post token estimate, cleared tool call ids, kept tool
call ids and traceId. This event only serves observation and UI, and does not participate in full compact active-chain truncation.

### 1.6 Session memory compact

If PixCode introduces session memory, it should be used as a summary source for compaction rather than bypassing the compaction mechanism.

As for the process, you can try session memory compact first:

- Wait for ongoing memory extraction to complete.
- Verify that the session memory file is not an empty template.
- Calculate messages that have been overwritten by memory based on `lastSummarizedMessageId`.
- Keep the latest messages to avoid losing the scene with only summary.
- If the threshold is still exceeded after compression, fall back to traditional summary compact.

This path still produces the same `CompactBoundary`, `CompactSummary` and post-compact projection.

### 1.7 Persistence and Recovery

Compact must enter the append-only session log. You cannot just change the memory array, otherwise resume, continue, SDK and background tasks will see different histories.

Persistence requirements:

- `CompactBoundary` is the logical breakpoint of the message chain.
- Messages before boundary should be overwritten by summary in active chain.
- If a segment of the original message is retained after compaction, `PreservedSegment` must be recorded, and used to reconnect the reserved segment after summary or boundary during replay.
- Session metadata, title, tag, mode, worktree state, etc. before compaction cannot be lost due to cropping history.
- When replaying, priority should be given to building the post-compact chain; only when the relink metadata is damaged, the system should be conservative.

Choose not to prune when relink fails to avoid unrecoverable history due to boundary metadata corruption. When adopting this conservative principle, structured alerts must be issued and exceptions must be classified into the same `traceId`.

### 1.8 Cleaning and cache invalidation

These states usually need to be cleaned or rebuilt after Compact:

- read file cache and file content status.
- nested memory/instruction cache.
- system prompt section cache.
- tool id status of microcompact.
- Short-term caching of permission classifiers.
- Provider prompt cache break detector's baseline.
- context collapse or other context projection state.
- session message cache.

The cleaning logic needs to distinguish between the main thread and subagent. subagent compact should not clear module-level state shared by the main thread.

---

## 2. External requirements and possible side effects

### 2.1 Behavioral commitment to users

PixCode should describe compact externally as:

```text
Clean up old conversation history but keep a contextual summary that you can continue to work on.
```

Users need to be able to understand three things:

- The compacted model relies mainly on the summary, rather than the verbatim old history.
- After compacting, the UI can continue to display history, but displaying history does not mean that the model can still see the history.
- The available ranges for rewind, resume and file checkpoint may change after compacting.

Manual compaction should allow the user to provide additional summary requirements, such as "focus on keeping test output, file paths, failure reasons". These requirements should enter the `PreCompact` directive merge process and be recorded in compact metadata.

### 2.2 Event requirements for SDK/TUI/CLI

Compact must emit structured events rather than just outputting a piece of text. Core is the source of fact for the compact life cycle and cannot write TUI/PixCode app-server copy into events in advance; it only publishes machine-readable fields such as `status`, `trigger`, `phase`, `compactReason`, `display`, token statistics, boundary/summary id and failure reason.

At least required:

- `compact.started`
- `compact.progress`
- `compact.boundary.created`
- `compact.summary.created`
- `compact.completed`
- `compact.failed`

The event should include trigger, sessionId, turnId, traceId, pre/post token estimate, summary source, whether to retain the original message range, failure reason and whether it can be retried.

SDK consumers need to be able to recognize compact boundaries. TUI consumers need to be able to visually mark "compression occurred here". The CLI non-interactive mode needs to write the compact results into transcript and return a machine-parsable state.

The display rules of Compact timeline belong to client projection:

- TUI renders divider text and status lines based on `status + trigger + display` from its own copy registry.
- PixCode app-server transport generates timeline metadata based on the same structure for the client to identify the synthetic timeline; if the external compatibility protocol requires plain text fallback, the text can only be generated at the transport/client layer and cannot come from the core payload.
- Session store can retain the `timelineText` written in the old version for compatibility with historical data, but the newly written compact timeline part will no longer persist the rendering copy.
- When Replaying, priority is given to using structured fields to restore the timeline; only when the old history lacks structured fields, legacy `timelineText` is allowed to be read as a cover.

### 2.3 Requirements for configuration and permissions

PixCode's own configuration and environment variables must use the `PIXCODE_` prefix.

Recommended configuration items:

- `autoCompactEnabled`: Whether to enable automatic compaction.
- `compact.maxSummaryOutputTokens`: summary output budget.
- `compact.bufferTokens`: Automatically compact trigger buffer.
- `compact.maxConsecutiveFailures`: The number of automatic compact failure circuit breakers.
- `compact.preserveRecentTokens`: The amount of recent context retained by session memory compact or partial compact.

For debugging and operation and maintenance override, do not declare the environment variable entry. Instead, use config file, CLI/session override or test injection first. To add a new `PIXCODE_` environment variable, you must first complete the spec to clarify its purpose, priority, error behavior and test coverage.

In terms of permissions, compact itself is generally not a dangerous operation, but it will trigger provider requests, hook executions, session writes, and possible file read recovery attachments. Therefore its scope of side effects includes at least `network`, `workspace`, `session-storage` and `user-visible-state`.

### 2.4 Impact on rewind

Compact has a direct impact on rewind.

Conversation rewind relies on optional user messages and the current active message chain. After Full compact, the user message before compact is usually no longer in the active chain; even if the UI still retains scrollback, the model context and message selector should be based on the projection after the nearest boundary.

File rewind relies on the file history snapshot corresponding to the user message UUID. If the anchor message of the snapshot has been compact prune, the checkpoint may not be restored from the active chain after the resume. PixCode needs a clear strategy:

- Whether the file checkpoint before compaction will continue to appear in the UI.
- If displayed, whether only files can be restored, not conversations.
- If not displayed, whether to provide an explanation for "historical checkpoint has been overwritten by compact".
- partial compact whether to migrate checkpoint metadata to boundary or summary.

Default recommendation: only rewind messages after compact to the compact boundary. The checkpoint before compaction can be retained as an advanced recovery capability, but the risk must be marked and cannot be pretended to be a complete conversation rewind.

### 2.5 Impact on resume / continue

Resume should restore the compacted active chain rather than the complete old history. Otherwise, compact will be valid in the current process and invalidate after restart, resulting in token explosion and inconsistent behavior.

therefore:

- session replay must recognize the last `CompactBoundary`.
- Pre-boundary history does not enter the active provider context by default.
- summary and preserved segment must be sufficient to resume the current task.
- If preserved segment relink fails, the complete history can be loaded conservatively, but an alarm must be logged and a second compact must be triggered as soon as possible or the user must be prompted.

### 2.6 Side effects on model behavior

The main benefit of Compact is to reduce token pressure, but the side effects are information loss and semantic drift.

Possible questions:

- summary omits user restrictions, and subsequent agents violate the old constraints.
- summary writes unfinished tasks as completed.
- File paths, code snippets, and error causes are over-generalized.
- After the old tool result is cleared by microcompact, the model cannot review the original output.
- summary introduces non-existent facts, causing subsequent implementation deviations.
- After compacting, the prompt cache becomes invalid, and the cost and delay of the next round of requests increase.

Mitigation requirements:

- summary prompt must highlight explicit user requirements, file paths, bug fixes, and current work.
- The compact result should retain the transcript path or artifact reference, so that the agent can actively check the old history.
- Key tool results should go into artifact/storage, not just summary.
- The first round after compact should be observable, including token, cache, summary size, and whether compact is triggered again immediately.

### 2.7 Side effects on hooks, memory, skills and tools

Compact will refresh part of the context state, so it will affect surrounding functions.

Hooks: `PreCompact` can modify the summary directive or prevent compaction, `PostCompact` can do notification and auditing. Hook failure should not destroy the session log, there must be structured errors and user-visible prompts.

Memory: compact will cause old messages to leave the active chain. Memory extraction needs to know which messages have been covered by summary, otherwise summarization will be repeated or summary will be missed.

Skills: The key content of the invoked skill needs to be re-injected after compaction, or retained with a lighter invoked-skill attachment. You cannot resend all skill contents without boundaries every time you compact.

Tools: deferred tool schema, MCP instructions, agent listing, etc. cannot only rely on old history; after compacting, they must be
model request tools or explicit delta attachment redeclaration, otherwise the model will lose tool context.

### 2.8 Requirements for Observation and Testing

Compact must be diagnosable.

Observations cover at least:

- Trigger sources: auto, manual, partial, reactive, session-memory.
- Compact before and after token estimation.
- summary input token, output token, cache read/create token.
- The number of summarized messages, the number of retained messages, and the number of attachments recovered.
- Whether the threshold is exceeded again after compacting continuously or immediately after compacting.
- Reason for failure, number of retries, and whether the circuit breaker is triggered.
- Compact boundary consistency with replay/relink.

Tests cover at least:

- Automatic threshold trigger and shutdown configuration.
- Manual compact custom directive.
- Retry of summary request prompt-too-long during compact.
- Fallback when session memory is available and unavailable.
- partial compact message order in both directions.
- After compacting, rewind only sees the legal range.
- Resume after compact does not load the clipped history.
- Preserved segment relink knows all about success and failure.
- subagent compact does not clean up the main thread shared state.

### 2.9 Design Principles

Compact is a lossy operation, but it should not be an unobservable operation.

Basic principles of PixCode v2:

- Lossy bounds must be entered explicitly in the session log.
- Any cross-process, cross-recovery, and cross-SDK compact results must have a runtime schema.
- UI display history and provider active context must be layered and no confusion is allowed.
- Rewind capabilities must explicitly declare scope based on active chain and checkpoint metadata.
- Compact failures bubble up by default to layers capable of handling them; they are only caught if they are recoverable, retryable, or downgradeable.
- All compact subtasks must inherit the same `traceId`.
