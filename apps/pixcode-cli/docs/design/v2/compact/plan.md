# PixCode CLI Compact Implementation Planning v2

## Document positioning

This article is the implementation plan of `docs/design/v2/compact/README.md`. The compact semantics are subject to the README, and the implementation follows PixCode's layering, event storage, and cross-platform constraints.

Related documents:

- `docs/design/v2/compact/README.md`
- `docs/design/v2/compact/compact-phase-memory-plan.md`

The goal is not to make a "big summary function" first, but to first make compact an observable boundary in the session state machine: there are triggers, events, summary, post-compact context, failure and recovery paths.

## Core conclusion

### Fixed order

The first version of PixCode uses a fixed post-compact order:

```text
compact boundary
compact summary
messages to keep
attachments
hook results
```

This order is the most important invariant. Subsequent resume, rewind, SDK stream, TUI projection, and provider context builder all understand compact from this order.

### Fixed threshold starting point

The first version uses the following default values, which will be adjusted later based on real token statistics:

| name | initial value | purpose |
| --- | ---: | --- |
| summary output reserve | `min(modelMaxOutputTokens, max(21_000, contextWindow × 8%))` | Leave space for summary output and subsequent requests, which is also the max_tokens requested by summary; for the current algorithm, see [Model request output upper limit policy](../../../../../../docs/model-request-output-tokens.md). |
| auto compact buffer | `13_000` | Auto compact does not trigger until the window is full. |
| warning/error buffer | `20_000` | UI/SDK context warning. |
| manual compact buffer | `3_000` | Blocking protection when automatic compact is turned off. |
| max auto failures | `3` | Automatic compact failure fuse. |
| prompt-too-long retries | `3` | compact discards the old API round and tries again when requesting itself to exceed the window. |
| streaming summary retries | `2` | summary Retry when streaming request does not have valid text. |

These thresholds do not declare environment variable entries. Debugging and operation and maintenance override need to be completed through config file, CLI/session override or test injection to avoid spreading temporary parameter adjustment paths into long-term environment variable contracts.

### Fixed boundary strategy

The only reliable sign that Compact is successful is writing the boundary, not "getting the summary string". The boundary must contain:

- trigger: `manual`, `auto`, `partial`, `reactive`, `session_memory`
- pre-compact token estimate
- last summarized message id
- summarized message count
- preserved segment metadata
- compacted tool/schema state
- traceId, sessionId, turnId, spanId

If the boundary or preserved segment relink is damaged, it is better to load the complete history conservatively and issue an alarm during recovery than to silently lose the history.

## and PixCode hierarchical mapping

| Responsibilities | PixCode Location | Description |
| --- | --- | --- |
| `/compact` command entry | `packages/cli` / `packages/tui` | `/compact [instructions]` command entry, only parses user intent. |
| compact state machine | `packages/core/src/compact` | compact state machine and business orchestration. |
| auto compact trigger | `packages/core/src/context` + `packages/core/src/compact` | context budget policy and auto trigger. |
| summary prompt | `packages/core/src/compact` | summary prompt template; provider calls still go through adapter. |
| microcompact | `packages/core/src/context` + `packages/adapters` | Tool result budget does local replacement first, provider cache edit comes later. |
| session memory compact | `packages/core/src/memory` + `packages/core/src/compact` | session memory is only a summary source and cannot bypass the boundary. |
| Active chain and boundary search | `packages/contracts` + `packages/core/src/agent/message-history.ts` | Active chain, boundary search, post-compact chain construction. |
| session storage | `packages/adapters/src/storage` | append-only message/part storage and resume/relink. |

Core does not directly read or write files, does not read `process.env`, and does not directly call provider SDK. All external I/O is injected through contracts.

## Milestone

### M0: Contract implemented

Goal: First turn compact into an event/part that can be recognized by replay, resume, UI and SDK.

output:

- `CompactBoundary` runtime schema.
- `CompactSummary` runtime schema.
- `CompactTrigger`, `CompactStatus`, `CompactFailureReason` stable enumerations.
- Compact payload of session event/session part.
- `buildPostCompactMessages(result)` pure function.
- `getMessagesAfterCompactBoundary(messages)` pure function.
- `annotateBoundaryWithPreservedSegment(boundary, segment)` pure function.

test:

- The active chain after the boundary only contains summary, preserved messages, attachments, and hook results.
- When there are multiple boundaries, the next boundary shall prevail.
- Returns a conservative fallback when the preserved segment is missing or damaged, and generates a structured warning.
- Schema rejects payloads with unknown triggers, missing traceId, and missing summarized anchor.

acceptance:

- Do not connect to provider or CLI.
- Single test can prove that compact boundary can drive session projection.

### M1: Manual `/compact` MVP

Goal: Make the smallest available full compact first. The user manually triggers, generates a summary, writes the boundary, and uses the compressed active context for subsequent turns.

Currently, the first manual compaction only promises full compact and does not perform partial keep segment. The persistence boundary needs to be specially protected during implementation: summary message, text part and compaction part must be treated as a logical writing unit; if the writing of compaction part fails, the written summary message must be deleted to prevent resume from treating the half summary as real history. The boundary must record `lastSummarizedMessageId` and write the same value into the `tail_start_id` of the compaction part, leaving an anchor point for subsequent rewind, partial compact and preserved segment relink.

process:

1. CLI/TUI parsing `/compact [instructions]`.
2. Core takes active messages from the nearest boundary.
3. If there are too few messages, return `Not enough messages to compact.`.
4. Run the `PreCompact` hook, merging user instructions and hook instructions.
5. Construct no-tools summary prompt.
6. Initiate a single round summary request through the provider adapter.
7. Press README "Select summary text" to select a text block, clean `<analysis>`, and keep only `<summary>`.
8. Generate boundary and compact summary.
9. Append post-compact attachments.
10. Write session log/message part.
11. Run the `PostCompact` hook.
12. TUI/SDK receives `compact.completed` and `compact_boundary`.

The first version of post-compact attachments includes:

- Recently read files: up to 5, total budget 50k tokens, maximum single file 5k tokens.
- Current plan/todo status.
- Summary of called skills: 5k tokens per skill, total budget 25k tokens.
- delta of deferred tools / MCP instructions / agent listing.
- session start hook results.

test:

- Customize `/compact Focus on retaining test output` will enter summary prompt.
- The hook command will be appended, with the user command first.
- When the summary reply has a tool call, the tool is not executed; it is used to generate a summary when the selected block has a summary (a pair of `<summary>` or a `<summary>` at the beginning of the line). Fails when there is only a tool call, or only a preamble (e.g. "Let me read the file first.") (auto retry within the same compression).
- When the summary reply has multiple text blocks, the last block containing `<summary>` is used; when there are none, the last block is used.
- The next round of context builder after compact no longer contains the old history.
- If compact fails, half of the boundary will not be written.

acceptance:

- Both non-interactive `--prompt` and TUI can trigger manual compaction.
- transcript/UI can also display old history, but provider active context Just watch boundary Back projection.

### M2: Auto compact

Goal: Automatically determine whether compaction is required before each round of provider requests.

The current second phase first implements policy and circuit breaker in the core runtime without directly reading environment variables. CLI/bootstrap is subsequently responsible for parsing the `PIXCODE_` environment variables and user configuration into `AgentRuntimeConfig.compact`. Auto compact failure should not fail the current user's turn; it only increments the consecutive failure count and skips subsequent auto attempts after reaching `maxConsecutiveFailures` until a successful compact resets the count.

Strategy:

```text
effectiveWindow = contextWindowForModel - min(modelMaxOutputTokens, max(21_000, contextWindowForModel × 8%))
autoThreshold = effectiveWindow - 13_000
shouldCompact = activeTokenEstimate >= autoThreshold
```

Skip conditions:

- User configuration turns off compact.
- User configuration turns off auto compact.
- `querySource` is the internal compression path of `compact`, `session_memory`, summary agent, subagent.
- The number of consecutive automatic compact failures for the current session reaches 3.
- The history is not compressed enough: the entry is judged based on all stored entries (at least 2 rounds, at least one assistant), which is the same as the entry of reactive compact;
  Replies requesting projected deletion still count as history. If there are not enough entries, skip it directly and do not write a compact timeline. After passing the entrance, compact retains the last round,
  Just judge the rest again, and write a Skipped timeline if it's not enough; the same goes for the history of normal replies.

test:

- Token exceeding the threshold triggers auto compact.
- No triggering below threshold.
- The compact request itself will not recurse auto compact.
- After 3 failures, the fuse will be blown, and the provider will not be burned again in subsequent turns.
- Zeroed after consecutive failures.

acceptance:

- `compact.started`, `compact.completed`, `compact.failed` all carry pre/post token, threshold, willRetriggerNextTurn.
- When auto compact fails, the current turn can continue to use the original messages, unless the provider actually returns context overflow later.

### M3: Prompt-too-long and overflow

Goal: Handle the two situations that are most likely to freeze users.

The main session is not responsible for trimming history itself. It only recognizes provider context overflow,
Leave the recovery action to compact and retry the current model step after compact succeeds. so
Active context pruning, summary generation, boundary persistence and resume/replay semantics
They are all closed in the compact module to prevent the main session and compact from each maintaining a set of discard policies.

The first one: compact request itself prompt-too-long. Truncate by head and try again:

- Group by API round from oldest to newest.
- Discard the old group according to the token gap returned by the provider.
- When the token gap cannot be parsed, the oldest 20% group will be lost.
- Ensure that the remaining messages do not start with assistant and insert a meta user marker if necessary.
- Retry 3 times at most; after the 3rd failure, compact returns that it cannot be retried automatically.
  `model_context_exceeded` can no longer be enlarged to 3x3 by the auto compact outer retry.
- The current implementation overwrites the text message path first: when the compact summary provider call throws or returns prompt-too-long text, the runtime will truncate the oldest round and rebuild the compact request, and append a separate `model_request` event for each attempt.
- Truncation only affects the input seen by the summary model; after compact is successful, a standard full compact boundary is still created and the active context is replaced with summary message.
- If PTL is still present after 3 times, manual compact will expose `model_context_exceeded`, and auto/reactive compact will continue to be processed according to the existing failure degradation policy.

Second type: the main request has prompt-too-long:

- Only perform overflow detection and do not delete messages in the main session.
- Call reactive compact: `CompactTrigger.Reactive`, `CompactReason.ProviderOverflow`.
- reactive compact replays this round of provider requests after success.
- If it still fails, throw context overflow as a user-visible error.
- The entry is based on all stored entries to determine whether the history is compressed enough (at least 2 rounds, at least one assistant), which is the same as the entry of auto compact.
  Replies requesting projection deletion (no tool calls, only thoughts or blanks) are still counted as history; if there are not enough entries, they will be skipped directly and no compact timeline will be written.
  After passing the entrance, compact retains the last round and only judges the remaining parts again. If it is not enough, it writes a Skipped timeline and throws an out-of-window error.
- The scope of reactive retry guard is the current model-step retry chain: after reactive compact succeeds, the guard remains used.
  When retrying in place still causes context overflow, `model_context_exceeded` is thrown directly to avoid infinite retries; only the same
  The complete sibling tool result batch of the product turn is in all final states, persisted, and completes the guide drain before entering the next one.
  model step and reopen reactive compact.
- no-tool stream recovery, Start Plan admission retry, Stop hook continuation, compact skipped/failed,
  Neither partial nor aborted tool batches constitute guard reset boundaries.
- Only successful compacts that actually write to the compact boundary will update the fast backfill tracker; healthy no-op ones
  `skipped` does not reset `toolTurnsSinceCompact` nor does it count towards consecutive fast backfills.
- auto/reactive compact Share current product turn Fast backfill tracking: every time compact After success 0 Complete statistics
  tool batch; if the context reaches the compact/overflow condition again in less than 3 tool turns for three consecutive times, then the
  The fuse at 3 backfills is broken, the next compact is no longer started, and the operable `model_context_exceeded` is exposed. reach at least 3
  Backfilling after tool turn will reset the continuous rapid backfill count to zero.
- The fast backfill fuse is independent of the existing compact continuous failure fuse; the former only lives in the current product turn, and the latter continues to press
  Session level failure counting works.
- reactive compact reuses the full compact boundary event, `CompactBoundary.trigger = reactive`, and continues to write summary message + compaction part, so resume, fork, and rewind can all resume from the same compact boundary.
- reactive compact respects `compact.enabled === false`; when disabled, it directly exposes the provider context overflow and does not perform implicit state rewriting.
- If reactive compact itself fails, the current turn exposes the original context overflow, and compact failure only enters the log, without polluting the active provider history.

test:

- Compact summary will drop the old round and try again after requesting PTL.
- Give user actionable error if retries still fail.
- After the main request for PTL, compact will continue to the original turn if it succeeds.
- The reactive reactive of the same model-step will not start the second compact when overflow is retried in place.
- A second reactive compact is allowed when the subsequent model step after the complete tool result batch is overflowed again.
- Rapid backfilling 3 times in a row will fuse; backfilling after 3 tool turns will reset the streak.
- When media/document is too large, replace it with `[image]`, `[document]` and then summary.

acceptance:

- Users will not be stuck in a dead end because "the summary request is too long".
- All PTL retry has trace/span and dropped message statistics.

### M4: Tool result budget and local microcompact

Goal: Don’t use full compact as your only means of reducing stress. Clip the tool results first, then summarize the history.

The first stage is to do provider-neutral local message projection:

- Large tool output goes into artifact/storage.
- The provider context only retains summary, hash, artifact ref, and truncation instructions.
- For old tool results that have entered active history, replace them with stable placeholders before requesting, such as `[Old tool result content cleared by microcompact]`.
- The original tool part, transcript, artifact and checkpoint are not deleted; microcompact is a provider-visible projection, not a full compact boundary.
- Read/Bash/Grep/Glob/Edit/Write/WebFetch/WebSearch is covered first; `WebSearch` has a local tool result budget, and the sources and content of the internal provider-native `web_search` side request will be folded into the ordinary tool result.

The subset that has been implemented in the current first phase: each tool contract declares `resultBudget`; the tool executor will truncate or write the artifact according to `maxModelBytes` before entering the provider-visible context, and the `ToolCallResult` event carries `truncated`, `originalBytes`, `returnedBytes`, `budgetStrategy` and `artifactPath`; runtime The budgeted `modelContent` is injected into the model; the runtime will execute provider-neutral local microcompact projection before each model request.

This batch has been implemented local microcompact:

- `time_based`: In the main/root session, when the latest assistant completion exceeds the default 60 minutes, clean up the old compactable tool results, retaining at least the most recent 1, and retain the most recent 5 by default.
- `token_pressure`: When the active context exceeds the local microcompact threshold, clean up the old compactable tool result; the threshold should be lower than the full auto compact threshold to avoid premature triggering of summary.
- `microcompact_boundary` events record trigger, strategy, pre/post token estimate, tokensSaved, clearedToolCallIds, keptToolCallIds, traceId and turnId.
- After local microcompact succeeds, it replaces the provider-visible messages of memory `messageHistory`, but retains the provider usage baseline of the most recent assistant (press reverse scan to find the most recent usage), which is an approximate calculation that is intentionally accepted. The session store retains the original tool part, and then press the policy projection again after resume.

Then do provider cache edit/reference afterwards:

- Only enabled if the provider adapter declares support.
- `microcompact_boundary` or equivalent event will be sent only after cache deletion is successful.
- Local messages do not pretend to have been deleted by the server.

test:

- Over budget tool result does not directly refill the model context.
- artifact ref traces back to full output.
- local microcompact will clean up old tool results but keep the tool_call/tool_result pairing.
- microcompact does not create a full compact boundary.
- Provider automatically downgrades to local projection when it does not support cache edit.

acceptance:

- Large output will not directly push the next round to auto compact.
- UI can still open full tool output.
- Clipping history will not depend on microcompact event after resume; it can be re-projected before the next request.

### M5: Partial compact and rewind connection

Goal: After the message selector / rewind is basically stable, do partial compaction.

Supports two directions:

- `from`: Summarize messages after pivot, retaining earlier context.
- `up_to`: Summarize messages before pivot, retaining update context.

Key invariants:

- Cannot disassemble tool_use/tool_result pair.
- Can't take apart the same one assistant message id of thinking/tool block.
- In the `up_to` direction, the old compact boundary and old compact summary in the kept segment should be removed to prevent backward scanning from hitting the old boundary.
- boundary must record preserved segment relink information.

test:

- Message order is stable in both directions.
- Automatically expand the keep/summarize range when the pivot falls in the middle of the tool pair.
- After partial compact rewind only displays the legal range.
- When relink is successful, resume active chain is consistent.
- When relink fails, the complete history will be loaded conservatively and a warning will be displayed.

acceptance:

- The UI clearly marks the risks of checkpointing before compaction.
- Compact only promises to rewind after boundary.

### M6: Session memory compact

Goal: Make session memory an optional acceleration path, not another compact system.

Trigger conditions:

- Only tried without user-defined summary directive.
- Waiting for memory extraction in progress.
- `null` is returned when the session memory file does not exist, is an empty template, or lastSummarizedMessageId cannot be found.
- Keep the most recent context by default: min 10k tokens, at least 5 text messages, max 40k tokens.
- Return `null` when the threshold is still exceeded after compression, and fall back to traditional compact.

test:

- The summary provider is not called when session memory is available.
- Safe fallback to traditional compact when session memory is unavailable.
- memory compact still produces the same boundary/summary/post-context.
- lastSummarizedMessageId is reset after compact is successful.

acceptance:

- For the caller, the return structure of session memory compact is exactly the same as that of traditional compact.

### M7: UX, SDK and observation completion

Goal: Let compact not only run, but also be understood by users, SDK and subsequent agents.

event:

- `compact.started`
- `compact.progress`
- `compact.boundary.created`
- `compact.summary.created`
- `compact.completed`
- `compact.failed`

Persistence track:

- Compact lifecycle must write an additional synthetic timeline message. It is not a provider-visible summary, nor a tool call; it only serves transcript, TUI, PixCode app-server replay and recovery diagnostics.
- timeline message uses `compaction` part, but `timelineStatus` represents `started` / `completed` / `failed` / `interrupted`. Only the compaction part with `compactBoundary` can be used as active-chain truncation boundary.
- Compact starts by writing the timeline message + `compact_started` event; after the summary and boundary are written successfully, the same timeline message is updated to `completed` and the `compact_completed` event is written.
- When a process is interrupted in a summary request, the next time `resumeFromStore()` scans a timeline part without terminal status, it should be marked as `interrupted`. If a boundary with the same operation already exists, it will be restored to `completed`.
- PixCode app-server does not add main path notification. Bootstrap projects the compact lifecycle into `agent_message_chunk + messageId + _meta["pixcode.timeline"]`, and the client recognizes the meta and renders it as a separator; the pan-PixCode protocol client displays the fallback text.

index:

- trigger, querySource, traceId, sessionId, turnId.
- preCompactTokenCount.
- compaction input/output/cache tokens.
- truePostCompactTokenCount.
- autoCompactThreshold.
- willRetriggerNextTurn.
- summarized/kept/attachment message counts.
- failure reason, retry count, circuit breaker state.

User tips:

- Manual compact is successful: `Compacted`, the summary is displayed when verbose is used, otherwise only a prompt to open the complete summary is given.
- Automatic compacting: TUI spinner/status, SDK `status=compacting`.
- Failure: manual compact will give a clear error; auto compact will record silently by default to avoid interrupting the current work.

test:

- SDK stream can receive compact boundary.
- TUI can render compact boundaries.
- CLI non-interactive transcript writing into compact part.
- The log does not leak the complete old transcript, and debug mode can be traced through artifact ref.

## Not doing the first batch

Do these abilities later, don’t stuff them into the first batch:

- context collapse.
- provider cache edit version microcompact.
-session memory compact.
- partial compact.
- subagent independent compact strategy.
- Cross-session long-term memory merging.
- Complex UI message selector.

The first batch only does: contract, manual full compact, auto compact, PTL retry, basic tool result budget, provider-neutral local microcompact.

## Recommended PR split

1. `compact contracts and projection`
   - schema, event, active chain, post-compact builder, testing.
2. `manual compact command`
   - `/compact`, summary prompt, provider adapter call, post-compact write, test.
3. `auto compact policy`
   - token threshold, recursion guard, failure circuit breaker, telemetry, testing.
4. `compact overflow fallback`
   - PTL retry, media stripping, reactive compact minimum path, testing.
5. `tool result budget`
   - Large output artifactization, context projection, UI reference, testing.

## Verification list

Every implementation PR runs at least:

- `npm run lint`
- `npm test`

Key unit tests must cover:

- The active chain starts after the last boundary.
- compact successfully writes boundary and summary.
- If compact fails, half of the status will not be written.
- auto compact threshold, shutdown configuration, recursion protection, circuit breaker.
- prompt-too-long retry.
- The clipped history will not be loaded after resume.
- preserved segment relink success/failure.
- tool output over budget does not directly enter the model context.

## Risks and Constraints

- Summary is a lossy operation, prompt must force the preservation of user explicit constraints, file paths, bug fixes, current work and next steps.
- UI scrollback and provider active context must be layered so users cannot be fooled into thinking that old history is still literally visible.
- Compact's provider requests, hooks, and session writes all inherit the same traceId.
- Compact cannot swallow errors at the lower level; only auto compact can downgrade the failure to "continue this round and record consecutive failure".
- Core cannot directly rely on the file system, provider SDK, `process.env` or shell.
- All configuration and environment variables must be prefixed with `PIXCODE_`.
