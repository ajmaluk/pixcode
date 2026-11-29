# Assistant content block order

Status: Implemented (2026-11-04, based on `origin/feat/2.1.296` `7749873762`)

## Target

There are three types of blocks in a model response: think, text, and tool call. This specification defines:

- Save the blocks in the order in which the model is output.
- Put them back in the next request according to fixed rules.
- Live requests and cold recovery requests emit the same bytes for the same message.
- Request bytes issued by old messages (without sequence information) are unchanged. Old messages with browser tail screenshots are an exception, see "Compatibility".

The table structure is not changed and no migration is performed.

## question

Before the change, an assistant reply was saved in three parts:

- `reasoning[]`;
- A paragraph of text, multiple text blocks are directly spliced ​​together without separation;
- `toolCalls`.

Fixed arrangement during playback `[think all, a paragraph of text, all tool_use]`. Curry part The order is writing library order, not stream order:
Read-only tools write to the library in the stream, reasoning and literals write to the library after the stream ends. This brings up three problems:

1. When there are thought blocks behind the text, the text is moved behind these thought blocks. Anthropic will verify the prefix corresponding to the signature of the block (this block
   all previous content). On channels that perform this validation, prefix change requests return 400
   (`The block is bound to a different conversation`). Real provider playback has confirmed: moving text blocks,
   Changing the content before the think block returns 400; moving only tool_use returns 200.
2. Multiple text blocks are combined into one paragraph, such as `"Let me check.Now edit."`.
3. Each text block in the live interface has one line, and only one line remains after cold recovery.

## the term

- **Block**: A block of reasoning, text or tool content in a provider response. Tools executed on the server side are also blocks.
- **blockIndex**: The arrival sequence number of the block in this response, see below.
- **Ordered message**: assistant message that satisfies the "ordered judgment" below. Other assistant messages are **old messages**.
- **entry**: an assistant entry in MessageHistory. Messages containing server-side tools will be split into multiple items.
  See [Anthropic Stream Compat](./anthropic-stream-compat.md) "Provider built-in tool for multi-round playback".

## Data flow

```text
provider stream events
   │ The core assembler assigns blockIndex to each block (non-streaming paths are assigned by the adapter by result.content)
   ▼
Writing the library: Reasoning / text / tool part all have blockIndex (the timing of writing the library remains unchanged)
   │
   ├─► Read boundary (session-store repository): The parts of the assistant message are sorted stably by blockIndex
   │ └─► V4 cold recovery, old protocol mapping, services, and fork all get the flow sequence
   │
   ├─► live: buildAssistantEntries (ordered block) ─┐
   └─► Cold recovery: hydrator is determined to be an ordered message ──────┴─► The same constructor produces the same items
                    ▼
Request projection: transform arranges content and toolCalls (all providers) by blockIndex
          Anthropic: Blank text filtering + moving tool calls back + thinking block at the end ─► Leave the rest to the AI ​​SDK
```

## blockIndex

### Meaning

- The arrival sequence number of the block in a model response, starting from 0.
- Reasoning, text, and tool (including tools executed on the server side) share a sequence number space.
- The serial number does not need to be consecutive. It is only used for sorting and does not indicate quantity.
- The counter is not reset when the server tool splits the response into multiple rounds.

### Location

| Location                                                         | Field                                                                                            | check                                                                                                                               |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Library: `TextPart` / `ReasoningPart` / `ToolPart` | Top-level optional `blockIndex?: number`, stored in `part.data` JSON, at the same level as `ToolPart.declarationIndex` | part does not have strict schema; does not enter the App protocol, message-mapper only copies known fields |
| Memory: `ModelToolCall` / `ToolCallInput` | Optional `blockIndex` | `toolCalls` of `modelInputMessageJsonSchema` is a relaxed array |
| Memory: `ModelTextContentBlock` / `ModelReasoningContentBlock` | Optional `blockIndex` | Explicitly declare `{ type: "integer", minimum: 0 }` in strict's `modelInputMessageJsonSchema` text / reasoning branch; other unknown fields are still rejected |

- Do not put into reasoning's `metadata`. hydrator will turn `metadata` into `providerOptions` as it is, and it will
  Invalidating the judgment of empty reasoning also risks entering the request.
- Messages in memory are not stored in the library, and `modelInputMessageJsonSchema` is not verified at runtime. Declaring this field in the schema will not cause
  Data is lost when downgrading.
- `transform.ts` constructs the AI ​​SDK part field by field, and `blockIndex` does not enter the provider request.

### distribute

Only allocated in two places:

**Streaming** (`core/src/runtime/methods/model.ts`, a counter for each model request):

| Block | Allocation timing |
| --------- | ------------------------------------------------------------------------------------------------ |
| reasoning | `getOrCreateReasoningBlock` when creating a new block (overrides delta without start event) |
| text | `text_start` when creating a new block. `text_delta` cannot find the corresponding block, or the block has been allocated to other blocks, so open a new block |
| tool | `tool_input_start`. `tool_call` without start event (e.g. `mcp_tool_use`) is assigned when `tool_call` |

- Do not use provider indices. Anthropic's `tool_use` event id is `toolu_…`, not a block position.
- openai-compatible does not close the text block after the tool is called, and the text id will be reused (`txt-0`), so the above "new block" rule is required.
  When there is already a text block in the response this time and the new block does not have `text_start`, a `text_start` event will be sent to allow the live interface to branch.
  The first text block will not be reissued, and the event flow will be the same as before the change.
- The `blockIndex` of the tool call is written to the calling object before push, `onStreamToolCall` and the server tool round.
- New `textBlocks` for results and snapshots (`RuntimeModelTextResult`, `RuntimeModelStreamSnapshot`,
  `ProviderToolRound`, contracts `ModelTextResult`). `text` is still all text concatenated directly,
  `modelResponse`, Stop hook, TUI deduplication and turn machine remain unchanged.

**Non-streaming** (`adapters/src/model/runner-generate.ts`): Give reasoning, in the order of AI SDK `result.content`
text, tool-call number, skip tool-result, source, file and other types. Structured output is not allocated.

### Write

The timing of writing the library remains unchanged. Each write comes with `blockIndex`:

- reasoning part with the sequence number of the block it belongs to.
- Text by `textBlocks` Write one text part for each block. Empty string blocks are not written.
- The reasoning, each paragraph of text and the server tool part in the server tool rounds (`provider-tool-rounds/cards.ts`) are numbered.
- Each write of tool part pending, running, completed / error has a serial number. Subsequent writes of the same part are in
  Conflict updates are performed in `savePart`, and `data` is replaced as a whole (only `fromModel` / `toModel` / `model` is retained). If you miss a write once, it will
  Lost serial number. After the message is lost, the entire message will be processed as the old message, no error will be reported or logged, and the sorting will return to the layout before the change. **Maintenance Constraints**: New
  When the tool part writes a point, it must bring the `blockIndex` of the calling object.
- Write according to `textBlocks` in the snapshot when canceling (`cancelled-stream-persistence.ts`).
- When replacing text with automation fallback, only write one fallback text block, and the sequence number is the current maximum value plus 1.
- `declarationIndex` is no longer written to; reading logic is reserved for old data.

The browser turn screenshot part (`state.input.source === "browser_turn_end"`) is not a model block and does not have `blockIndex`.
Missing `state` or `state.input` (corrupted data) when recognized is treated as a normal tool part, and a bad part will not interrupt the reading of the entire session.

### Tool execution and result order

The results of local tools are submitted in the order after stable sorting by `blockIndex`, and the sorting is only done once in `executeToolCallsForModelStep`.
The read-only tools executed in advance in the stream write the pending part and start execution when `tool_call` arrives; the scheduling and pending part of the other tools are written
and execution also proceeds in sorted order. The three submission paths of normal end, interruption recovery, and execution model rollback all pass through here.

- Reason: The tool's `blockIndex` is allocated in `tool_input_start`, but `toolCalls` is arranged according to `tool_call`. When the two are different,
  live The results are in order of arrival, cold recovery (`selectToolPartsForHistory`)according to `blockIndex`, the request bytes are different. Use only one sequential source,
  The tool_use and result order of live and cold recovery are consistent.
- Only sort if all calls have a valid `blockIndex`; old data, unnumbered non-streaming results remain in original order.
- The blocks of Anthropic and Responses arrive in sequence, the two orders are the same, and the behavior remains unchanged. openai-compatible emits by index at the end of the stream
  For all `tool_call`, the two orders differ only if the name of the latter call arrives first; then the order of execution and results becomes the order of the beginning of the block.

## Read

### Orderly judgment

An assistant message is an ordered message when it satisfies the following two conditions:

1. There is at least one reasoning, text or tool part;
2. All reasoning / text / tool parts have valid `blockIndex`. The browser tail screenshot part does not participate in the judgment.

If not satisfied, the old message will be processed. There is no "partially ordered" approach.

Whether `blockIndex` is legal or not is determined by the `isBlockIndex` (non-negative integer) of contracts at the three layers of library, runtime, and request projection.
Only the library layer requires at least one block part: old messages without block parts remain in the old path, and empty messages are handled unchanged.

### Read boundary sorting

The two decoding points of the session-store repository (`messages()`, `messageWithParts()`) perform stable sorting of ordered messages:

- Rearrange by `blockIndex` only between positions occupied by reasoning / text / tool part.
- The positions of other parts such as step-start, step-finish, file, etc. remain unchanged.
- Maintain the physical order when the serial numbers are the same. Retry parts of the same tool call share sequence numbers, and "the same callID takes the last part" still holds.
- Old messages remain in physical order.

### Model history recovery

`session-history-hydrator.ts` for each assistant message:

1. Skip the browser screenshot part first. It does not enter the model history. live never puts it into model history; previously cold restore would turn it into
   A tool call plus results, causing cold recovery requests to be different from live. The UI still displays it from the original parts. This step takes effect for both old and new messages.
   Old messages with screenshots therefore have a cache miss, see "Compatibility".
2. Ordered messages: map parts into blocks and call the unified constructor `buildAssistantEntries`. Local tool results by `blockIndex`
   Sequential output.
3. Old news: The existing logic remains unchanged. Tools are selected and sorted by `selectToolPartsForHistory`: press it when all have `blockIndex`,
   Otherwise all have `declarationIndex` in it, otherwise in physical order. Only the last part of the same callID is taken.

### Unified constructor

`buildAssistantEntries({ blocks, model, usage, groupKey, keepEmptyFinal })`
(`core/src/agent/message-history.ts`) is the only entry point for live and cold recovery to construct ordered assistant entries:

- Stable sorting by `blockIndex`.
- Remove contentless reasoning(`hasAssistantReasoningContent`) and empty string literals.
- When encountering server-side tools, the rules for splitting will remain unchanged.
- Local tools are put into the last entry.
- `content` is an unmerged block array, `toolCalls` takes `blockIndex`.
- usage is only appended when there are no split wheels.

live caller: `commitAssistantToTurnRequest`, cancellation path, streaming coordinator recovery path, server tool round.
`createRuntimeAssistantEntry` is only used for empty usage anchors of old messages, memory agent and turn-stop. It constructs old entries,
Without `blockIndex`: the non-streaming result will number the reasoning on the original object, which is removed when copying, and the old entries will not be regarded as partially ordered.

The two functions share the entry shell and the tool call copy function: the tool call only copies id, name, input, modelCallWrapper,
Runtime markers such as `providerExecuted` do not enter history; ordered entries additionally have `blockIndex`. The grouping keys of server-side tools are composed of
`withCompactGroupKey` writes.

## Request projection

### Arrangement (all providers)

When `transform.ts` constructs assistant messages, use `orderedAssistantItems` to determine and arrange:

- All content blocks and tool calls have legal `blockIndex`: put together and sorted stably by `blockIndex`. When the sequence numbers are the same, the content blocks come first.
- Otherwise keep the old splice `[...content, ...tools]`.

This step only changes the order and does not merge the blocks. The Anthropic rule below also uses `orderedAssistantItems`, so the ordered predicates on both sides are
The arrangement results are the same.

### Anthropic Rules

Execute by entry in `reasoning-history-normalization.ts`. Only ordered entries are processed, calculated after cross-model filtering.
These rules only delete or move blocks, not merge them.

**Merge block by block**

Rules a and b are not executed once for the entire entry, but are added block by block in `blockIndex` order:

1. The first block alone becomes the result.
2. Each time a block is added after that, first execute a and then b for the "previous step result + new block" to get the new result.

Blocks that have been deleted or moved in the previous step will not be restored. So the result is different from "execute once for the entire entry" in two forms:

- When the blank text is the last block, there is no block after it, and it does not satisfy "thinking blocks before and after" and will be deleted (except when there are only thinking blocks left).
- When the thinking block after the tool is added, if the content block in front of it is not a thinking block, the tool has been moved to the end; it will appear again later
  "Think → tool_use → think" also only affects the remaining order.

**a. Blank text filtering**

- Remove pure blank text blocks. The two blocks before and after are reserved when thinking about blocks.
- When only thinking blocks are left after filtering, abandon this filtering and use the blocks before filtering.

**b. Move back after tool call**

- When there are non-tool blocks after the first tool_use, move all tool_use to the end and maintain the relative order between tools.
- Exception: When "think → tool_use(s) → think" appears, the original order is maintained.

The order in the request is expressed by renumbering `blockIndex`. Only the request copy is changed, but the canonical history is not changed.

| Model output | Playback |
| --------------------------------- | ----------------------------------------------------------------------------- |
| `[thinkA, WordP, t1, WordQ]`       | `[thinkA, WordP, WordQ, t1]`                                                   |
| `[thinkA, t1, thinkB, t2]`          | hit exception, as is                                                                |
| `[thinkA, WordP, t1, thinkB, t2]`   | `[thinkA, WordP, thinkB, t1, t2]`                                               |
| `[thinkA, WordP, t1, t2]`          | As is (no other blocks behind the tool)                                                    |
| `[textP, t1, thinkA, t2, thinkB]`   | `[textP, thinkA, t1, t2, thinkB]` (when adding thinkA, t1 has moved back; adding thinkB hits exception) |
| `[thinkA, blank, thinkB, textP, t1]` | As-is (blank between two think blocks)                                                  |
| `[textP, thinkA, blank, thinkB, t1]` | `[textP, thinkA, thinkB, t1]` (when adding blank, it is the last block, removed)                 |
| `[blank, thinkA, WordP, t1]`        | `[thinkA, WordP, t1]`                                                          |
| `[t1, WordP, t2]`                 | `[WordP, t1, t2]`                                                             |

**c. Thought block at the end**

`removeTrailingReasoning` only processes the last message in the request. For ordered entries, delete consecutive think blocks at the end in the requested order,
Do not re-execute a and b. Old entries still use the original rules.

**Signature fix**

`removeRejectedReasoning` appended `[Thinking removed]` text block, `blockIndex` takes the maximum sequence number and adds 1, and then restarts
Perform block-by-block merging. `repairEmptyAssistantContent` is unchanged.

`signedReasoningReset` tag after successful repair ([Anthropic Reasoning History Replay](./anthropic-reasoning-history-replay.md))
The same applies to ordered entries: live marks the first assistant with `markRepairedStep` on the result of `buildAssistantEntries`;
The ordered branch of cold recovery marks the same construction result in the same way according to the message metadata, and the entries on both sides are consistent. Subsequent requests delete the tag before
`removeRejectedReasoning` is also called during signature thinking, and the ordered entries are also re-merged block by block, consistent with the bytes sent during the repair.

**d. Reply with no visible content**

When there is no tool call and each block is thinking or pure blank text (including `(no content)`), delete this assistant, and use the same one for ordered entries and old entries.
judge. Remove the first step of request projection in core and only execute in Anthropic Messages protocol
([Anthropic Reasoning History Replay](./anthropic-reasoning-history-replay.md)「Core: which assistant messages exist」).
The adapter does not delete or merge messages. String content and empty arrays are not deleted: replies with no output at all are stored as empty strings with usage.
Reserved as estimation anchors; every chunk of the empty array satisfies the condition and is also excluded individually.

- Ordered replies with only blank text (for example, the model only replied `"\n\n"`) will be deleted. These are the changes brought about this time:
  The content of the reply without thinking block before the change is a string. This rule only processes arrays, so it does not take effect. live emits `"\n\n"`;
  Cold recovery skips this reply when there is no usage, and also issues `"\n\n"` when there is usage. The two sides may be inconsistent. Now ordered entries
  content is an array, deleted in both live and cold recovery, and both sides are consistent. The old message is still a string and the request bytes are unchanged.
- Replies like `[thinkA, "\n\n"]` containing only thinking and blank space are also deleted, identical to replies with only thinking blocks. Before the change, it entered requests as-is (rule a
  After deleting the blanks, only the thinking blocks are left, so filtering is abandoned); after the session that already has this type of reply is upgraded, the prefix cache will be invalidated once from this reply; the channel for verifying the prefix
  It may also be rejected once and restored by signature repair (see "Accepted effects" in Anthropic Reasoning History Replay).
- Delete the judgment based on the item, not the entire paragraph based on adjacent items. Adjacent assistant entries are synthesized into a message by the AI ​​SDK, with only the following two sources;
  Deletion by entry will not bring about new prefix changes:
  - Continuation of the output upper limit saved before the change: At that time, the continuation prompt was only in the current round of requests, and the history was not written, so the two replies in the next round are adjacent. Output the second paragraph
    In the request, only the first paragraph of the reflection has been deleted (it was then followed by a continuation prompt). When deleting by item, the second paragraph thinks about the content before the block and the output.
    The same, only the continuation prompt is missing (original difference); retaining the entire paragraph will put back the thinking of the first paragraph. Now the prompt to continue writing is to press the hidden record to write the history.
    (`docs/model-request-output-tokens.md` "Output-limit Continue Recovery"), the two replies are separated by it and are no longer adjacent.
  - Server-side tool without result: only appears when the interrupt closing itself fails, and only appears in live (cold recovery playback is INTERRUPTED result,
    Entries are called with tools and are not deleted). At this time, the call has been lost from history, and the content in front of the subsequent thinking block has changed.

### Hand over behavior to AI SDK

PixCode does not merge messages or blocks of text itself. All protocols accept serialization results from the AI ​​SDK:

- Anthropic: `groupIntoBlocks` merge adjacent assistant entries; only if the last message requested is an assistant, its last
  A literal part is trimmed; empty string literal parts are discarded; message-level cache control is placed only on the last part. Server-side tools allow a message
  When split into multiple entries, the above rules are only executed within the respective entries and blocks are not moved across entries.
- chat-completions: Text is spliced ​​directly by the AI ​​SDK.
- Responses: Generate multiple items in sequence. Only affects new messages.

## App projection

- Cold recovery outputs lines by sorted part, one line for each text block, just like live.
- Feedback: `onAssistantFeedbackUpdated` acts on the last text line of the entity. The UI reads feedback from the last line of text;
  Previously, it worked on the first line, and the feedback was not displayed when there were multiple lines.
- Search index: `pixcodeTaskIndexSyncer` directly splices all the text parts of an assistant message in order and restores them to before the change
  The content of that text part will be processed according to the original rules (trim, skip empty text, upper limit of total length). The index content of ordinary messages is the same as before the change.
  The round message of the server tool used to only take the last text part, but now it contains the text of all rounds.
- session-transcript and subagent queries use `"\n\n"` to splice text parts. Message with multiple text blocks changed from `"AB"` to
  `"A\n\nB"`, consistent with the UI copy result.
- Progress of bots `/status`: When there is no real-time progress during task running, read the last block of the latest assistant message in sequence
  (`readLatestTaskProgress`). Messages with multiple text blocks now show the last text block, previously showing the entire text.

## Compatible

- **Old news**: Use the old logic, the request bytes remain unchanged, and there is no one-time cache miss after the upgrade. The exception is old messages with browser tail screenshots:
  In the past, cold recovery played back screenshots as a tool call plus the results. After the upgrade, it will no longer be played back (consistent with live), so there will be one from this message.
  Cache miss. This is the price of acceptance. The order of other tools in this message will also change: the screenshot part does not have `declarationIndex`, and the previous one
  Messages are therefore arranged in physical order; after skipping the screenshot, the remaining tools have a `declarationIndex` and are instead arranged in declaration order. this change
  Contained in the same cache miss.
- **Mixed message**: As long as one model block part lacks `blockIndex`, the entire message will be processed as the old message, and no error will be reported or logged.
  All write points are currently sequence numbered. Mixed messages will only come from the old version rewriting the same part after downgrading, or the new writing point missing in the future.
  (See Maintenance Constraints on "Write").
- **Downgrade**: Older versions ignore `blockIndex`. It uses `"\n\n"` to splice multiple text parts, puts the thinking block at the front, and the tool presses the physical
  Sequential arrangement: New writes do not have `declarationIndex`, old versions do not have declaration numbers available, and the read-only tools that write the library first in the stream are ranked first.
  The result is different from the bytes emitted by the new version, and there will be a cache miss. If there is a thought block after the text in a message,
  A 400 may be returned on channels that perform signature verification. The old version of the interface will have a few more lines, and the old version of the search index will only fetch the last paragraph of text.

## Known differences (outside the scope of this specification)

- When the server tool has no results: press interrupt to close when the stream ends, fails or is canceled ([Anthropic Stream Compat](./anthropic-stream-compat.md)
  "Interrupt closing"), both live and cold recovery are played back as tool_use + INTERRUPTED error results. Live is discarded only when the closure itself fails.
  This call, cold recovery still presses INTERRUPTED playback.
- Discontinuation recovery when a local tool is submitted: live does not include the server round of this attempt, but cold recovery replays it (existed before the change), see
  [Local issue](../../../../../../docs/issues/stream-recovery-provider-round/01-cold-resume-replays-dropped-provider-round.md).
- When the user stops midway: live does not retain local tools, cold recovery presses INTERRUPTED playback.
- Text in progress is not separated into separate blocks when stopped.
- Empty text blocks (`""`) do not write to the library and do not enter requests. The empty text block between the two thought blocks therefore does not take up space: model output
  `[thinkA, "", thinkB, WordP]` when the request is `[thinkA, thinkB, WordP]`.
- In exceptional cases where tool calls are moved back, assistant entries may end with a think block. This assistant is the last non-system
  When sending a message, the AI ​​SDK will lose message-level cache control.

## test

- contracts/core: `json-schema.test.ts` accepts text/reasoning blocks with `blockIndex`, still rejects other unknown fields.
- core:
  - Streaming distribution: Anthropic event sequence; reuse text id deblocking after openai-compatible tool; no start event
    `tool_call`; The counter is not reset when the server tool rotates.
  - Write `blockIndex` for each library writing point, including repeated writing of pending → running → completed.
  - Unified constructor, hydrator ordered branch, `selectToolPartsForHistory`, and screenshot part do not enter the model history.
  - Request projections to be deleted by entry: among two adjacent assistant entries, only the one with only thinking is deleted (the output upper limit saved before the change is continued to be written).
- Byte consistency: real SQLite + grab Anthropic request body, same interleaved message live request equals cold recovery request.
- Old data: The order of tool writing to the library is inconsistent with `declarationIndex`, a single text part, old messages with reasoning, after cold recovery
  The history is exactly the same as the request body and layout before the change.
- adapters: transform arrangement and `blockIndex` does not enter the request; morphological table merged block by block (the abbreviation is the same as E2E I76), last thinking block,
  adapter does not delete ordered replies with only think and blank, signature fix (fixes ordered entries before marking in subsequent requests
  Consistent with the bytes retransmitted during the repair); if the non-streaming result does not match, the entire line will not be numbered;
  repository sorting maintains physical order for old data and mixed data,
  Corrupt tool parts missing `state` or `input` do not interrupt reading.
- bootstrap: transcript-hydration outputs multiple text lines; feedback falls on the last text line. tool-history-order takes real SQLite:
  Server calls and local tools share serial numbers (write=0, native=1, read=2). Server calls without results are played back as interrupt error results.
  The read boundary returns the flow order according to `blockIndex`. The requests after live, cold recovery and rollback are the same; the interruption recovery use case asserts according to the "known difference"
  Cold recovery of extra server rounds. Another use case lets the order of `tool_input_start`
  Contrary to the arrival order of `tool_call`, tool_use and results of live and cold recovery are arranged by `blockIndex`.
- prompt-trajectory: After requesting to delete pure blank text blocks, the model-io summary can still recognize the same reply, and the trajectory is not split.
- Desktop E2E (I76, `conversation-session/conversation-session-assistant-block-order`):
  - Block shape playback in the same session (S16 single use case): row order of live and cold recovery; the order of continued requests per shape block is equal to the above rule table;
    Requests before and after cold recovery are only appended at the end; all considered signatures are brought back as they are; adjacent main requests in the same session compare the captured request bodies one by one,
    They are only appended at the end, no exceptions. The trajectory tool uses model-io digest to reconstruct the response, which cannot be represented by the S20 server tool.
    It is divided into rounds, so it is not used for judgment. In addition to the Read form, there are:
    - S18: Write is not a read-only tool. It is executed and written to the library after the stream ends. The line order of live and cold recovery is the text P, Write card, text Q.
    - S19: Response stopped due to output upper limit (`max_tokens`). The automatic continuation request brings back the output blocks in stream order, and the last one is the continuation prompt.
      The continuation prompt writes the history (TS09-CONTINUE) as a hidden record, and subsequent requests keep it as it is: the two replies before and after the continuation are two assistant
      Messages, separated by continuation prompts, are arranged in flow order.
    - S20: The server tool (unknown name `server_tool_use` plus `tool_result`) divides a response into two rounds. The serial number is not reset across wheels.
      Both line order and requests are in stream order.
  - Completed blocks on stop, feedback falls on last text line and remains after cold resume, task search finds first text, mobile `/remote` line order.
  - Replies with only thoughts and blanks (S16) do not enter the continuation request: neither the thinking text nor the blanks are sent, and the two users before and after are included in the request, before and after cold recovery
    The request is the same.
  - openai-compatible continues to output text after the tool is called: both live and cold recovery are divided into two lines, and the continued request is the same.
  - Old message: During application exit, rewrite a completed message into the storage format before the change (remove `blockIndex`, multiple text parts
    Merged into one, tool part writes back `declarationIndex`). Renewal requests after restart follow the old layout
    `[think all, a paragraph of text, all tool_use]` send. New messages are then appended to the same session, and requests before and after cold recovery are only appended at the end.
    The bytes of old messages are unchanged. Old data that is inconsistent with the order in which the tool writes the library and `declarationIndex` will be covered by a single test.
- Desktop E2E (`manual-review/pending/conversation-session-browser-use-iab-full-chain`): screenshot part at the end of the wheel does not enter
  Model history. The page is only opened once in a round and completed normally, and a screenshot of the end of the round is generated; it is continued once before and after cold recovery, and the request is only initiated by the model.
  The message of this round of screenshots before and after the tool is called and cold restored remains unchanged. The user message continued before cold recovery is not compared: live added it to the memory history.
  Built-in browser context, the repository only stores the user's original text, and the two are different after cold recovery (it already existed before the change, and has nothing to do with this specification).
- Only covered by single test (no trigger entry for desktop):
  - Non-streaming path: The adapter is numbered according to `result.content`, and is not numbered when it does not match the normalized text / reasoning / toolCalls.
    Process as old data. Desktop protocol side fixed `modelStreaming: "on"`.
  - End Thought Block: Only takes effect when the last message requested is assistant. The last item requested by the desktop is a user message, a continuation prompt, or a tool result.
  - Signature fixes the `blockIndex` of the placeholder block: the placeholder block is always at the end, whether it has a sequence number or not, the request bytes are the same, and E2E cannot distinguish them. Signature repaired
    The retry process is covered by I72.
