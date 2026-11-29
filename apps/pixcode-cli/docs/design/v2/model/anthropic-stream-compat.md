# Anthropic Stream Compatibility

Status: L1 Implemented

## Current implementation status

Implementation status as of 2026-10-27: The compatibility layer falls on the Anthropic provider fetch boundary.
`packages/adapters/src/model/model-execution.ts` only if `provider.kind === "anthropic"`
provider fetch is packaged as `createAnthropicCompatFetch()`; `openai-compatible`, `openai`,
`gateway` and custom providers do not go through this compatibility layer.

Already implemented:

- **Processed by response type**: Responses with `content-type` containing `event-stream` go through SSE transform;
  Non-streaming responses to `application/json` / `+json` overwrite the `content` array according to the same rules; other responses are returned unchanged.
- **Provider built-in tools**: `server_tool_use` that is not recognized by the SDK is rewritten to be executed by provider
  `mcp_tool_use`, the bare `tool_result` paired with it is rewritten into `mcp_tool_result`; directly issued by the upstream
  `mcp_tool_use` / `mcp_tool_result` (new format) is transparently transmitted as it is. If `server_name` is missing, it will be filled in. If there is no matching call
  `mcp_tool_result` is discarded by `index`. Repeated with structured blocks in both formats
  Markdown rendering copies are removed after confirmation according to the structure. For details, see "Provider built-in tool multi-round playback" below.
- **Unpaired bare `tool_result`**: The bare `tool_result` that does not correspond to the server call is still a non-standard block, press `index`
  Discard start, delta and stop frames (non-streaming paths are removed directly from `content`).
- **Transparent transmission**: legal text, `server_tool_use`, `web_search_tool_result` and other typed results recognized by the SDK,
  Non-JSON SSE frames and `[DONE]` are passed through as is. The thinking frame is transparently transmitted as it is when there is no need to complete the signature;
  If the provider only carries non-empty `signature` in the thinking block of `content_block_start`,
  The compatibility layer will add a standard `signature_delta` before `content_block_stop` of the same index;
  Completion is not repeated if the native `signature_delta` is already present in the stream.
- **Non-Streaming Thinking**: Thinking with neither `signature` nor `redactedData` in the JSON response
  block will be removed to prevent the AI ​​SDK from rejecting the entire response according to the native schema.
- **According to message isolation status**: Clear the thinking signature and block index to be filtered when `message_start`
  Pair the state with the server tool to prevent the unclosed state of the previous message from contaminating the next message.
- Wrapped SSE/JSON responses remove invalid `content-length` and `content-encoding` to avoid
  After rewriting, the response metadata is inconsistent with the body.
- Anthropic function tool projection explicitly turns off AI SDK's eager input streaming by default.
  Make the request body not carry the per-tool `eager_input_streaming` field. This field belongs to provider
  Compatible with sensitive capabilities, some Anthropic-compatible backends, protocol conversion agents and gateway routes will treat it as
  The unknown tool schema field is rejected; PixCode currently adopts the stable compatibility priority strategy.

Test coverage in `packages/adapters/tests/model-execution.test.ts` (unpaired bare `tool_result` filter,
Server-side tool rewriting and markdown copy removal, typed result retention, thinking start signature completion, and native signature
delta deduplication, non-streaming JSON rewriting, non-JSON SSE frame transparent transmission) and
`packages/adapters/tests/provider-builtin-tool-compat/` (server-side tool rewrite contract).

## Provider built-in tool for multi-round playback

Implementation status as of 2026-10-26.

### question

The GLM server will add built-in tools (`analyze_image`, `webReader` to the tool list at the beginning of the request
etc.), the client is not aware of it. When the model calls this type of tool, the server executes it itself, puts the results into the next round, and then requests the model.
Finally, the **multiple round results are combined into one assistant message** and issued (a set of `message_start` /
`message_stop`, block index is continuous, usage is the total of multiple rounds). Block order of real stream:

```text
thinking → text → text(「**🌐…」call header markdown) → server_tool_use(analyze_image)
  → text(「**Output:** …」result markdown) → bare tool_result → next round thinking/text/tool_use
```

Starting from 2026-11, the server will change to deliver the native block (new format) of the Anthropic MCP connector: the calling block is with `server_name`
For `mcp_tool_use`, the result block is `mcp_tool_result` (text block list + `is_error`), and the result summary is moved after the result block.
Markdown rendering content is unchanged; non-streaming responses have no markdown rendering. When there are multiple calls in the same response, all calls come first.
After the result, pair by id:

```text
text(「**🌐 …」) → mcp_tool_use(A) → [text(「**🌐 …」) → mcp_tool_use(B)]
  → mcp_tool_result(A) → text(「**Output:** …」) → [mcp_tool_result(B) → text(「**Output:** …」)]
  → Next round thinking/text/tool_use
```

When the server switches to the new format in full, the first two formats may appear, and the compatibility layer handles them at the same time.

In the old implementation, the AI ​​SDK discards the unknown `server_tool_use`, and the compatibility layer discards the bare `tool_result`.
core then combines all text into a string and moves thinking to the front. There is only one segment left in the next request
The text of markdown: The model cannot see the structured calls and results, but it can see the text sample of "Call Tool",
Then I imitate this text in the text/thinking, pretend to call it, and make up the result. In serious cases, my thinking will fall into a loop.

### deal with

- **Compatibility layer** (`provider-builtin-tool-compat/compat.ts`): Put the SDK not recognized
  `server_tool_use` is rewritten into AI SDK native `mcp_tool_use` (provider execution), and
  The paired bare `tool_result` is rewritten as `mcp_tool_result`; the unmatched bare `tool_result`
  Still discard by "unpaired naked `tool_result`". Two paragraphs of markdown rendering next to server-side tools and repeated with structured blocks
  (The call header starts with `**🌐`, and the result starts with a bold label) are removed together, and the interface is displayed by tool cards.
  A copy of the result must be sandwiched between the server call and its paired `tool_result` before it will be removed (buffered first, waiting for the next block to confirm),
  Only the bold prefix will not be deleted; when the server lacks a matching result, the bold text immediately following the call will remain unchanged.
  The new format of `mcp_tool_use` / `mcp_tool_result` is the SDK native block, not rewritten, only the markdown copy is removed:
  The call header must start with `**🌐` and the next block is `mcp_tool_use`. The result summary must immediately follow the paired `mcp_tool_result`,
  by `**Output:**` begins, and is followed by a summary tag for the paired call `**<Tool name>_result_summary:**`
  (For example `**Output:**\n**analyze_image_result_summary:** …`), confirm when the whole block is collected; if not, release it immediately.
  There is no structure block after the abstract to confirm (the old format is confirmed by the matching `tool_result` at the end), and the text of the next round of the model will also appear immediately following the results.
  Just looking at the prefix will delete the entire model answer starting with `**Output:**`, so you need to use the tool name tag that comes with the summary to confirm the identity.
  The real stream in the old format and the summary in the server document example are all in this form; if the label is changed, it will only be missed and not deleted by mistake.
  When the text immediately following the matching result starts with `**🌐`, it is processed according to the call header: the server misses the summary and the result and directly receives the next call.
  This call header is still removed, consistent with the coverage of the old format.
  The pairing is based on the call id, which is valid in this message. It is shared by the old and new formats: the call rewritten from the old format can also be paired with the upstream `mcp_tool_result`.
  Vice versa, the server will not treat valid results as unpaired during semi-migration.
  The non-streaming JSON response undergoes the same structural rewriting and the following two protections, and does not participate in core's multi-round cutting (see "Scope" below); the new format of non-streaming
  The response is not rendered in markdown and no copy is removed.
  The new format also has two protections, which do not rely on the server to comply with the protocol:
  - `mcp_tool_use` where `server_name` is missing is replaced by `pixcode-provider-builtin` (same value as the old format override).
    This field was missed online on 2026-11-05. The AI ​​SDK schema verification failed and errors were reported throughout the round. After the image was left in the history, it failed in every round.
  - There is no paired call to `mcp_tool_result` in this message. Discard start, delta and stop frames by `index`.
    AI SDK directly retrieves the call record by id. If it cannot be retrieved, a `TypeError` will be thrown and the entire flow will fail.
- **adapter**: AI SDK provider executes `tool-result` / `tool-error` into
  `provider_tool_result` streaming events.
- **core**: Whenever a tool call executed by the provider is encountered, the previous reasoning/text is collected into a "round".
  Place disks in stream order (reasoning/text part → tool part with `metadata.providerExecuted`),
  And the Scheduled → Started → Result tool event is issued, and the interface is displayed as an MCP tool card.
  Write a part for each piece of text in the round; reasoning, text and server tool parts all have `blockIndex`, and the counter is not reset when the round is divided.
  Cold recovery is sorted by `blockIndex` before cutting the wheel (see [Assistant content block order](./assistant-block-order.md)).
  Such calls do not enter the local tool schedule. They have been cut into pre-order rounds with results and are not the final call of this step, so continuation, superwindow and
  fileChanges does not count them (except for the full tool call precedence rules of `docs/model-request-output-tokens.md`),
  Empty result checks still count them as having content.
- **Interruption closing**: When the flow ends, fails or is canceled, the server call without result is closed by interrupt, and the card fills in the Result final state.
  The tool part in error status will be played back as tool_use + error result, which is consistent with the local tool interrupt semantics.
- **Playback (Plan A)**: Each round is written as `assistant(text, tool_use)` + `user(tool_result)`,
  Consistent with multiple rounds of internal splicing on the server; the last round remains the same. Cold recovery press tool part
  `providerExecuted` marks re-cutting, and the playback result is the same as live history. Disconnect and retry/execute model rollback and invalidate
  In the assistant message (`StreamRecoveryDiscarded`), the text, thoughts and server-side rounds never enter the live history, cold recovery
  The same is eliminated (parts in the server round are placed in advance in the stream); local tool calls and results that have been settled before the return are still retained.
- **Aligned with compact**: Multiple runtime assistant entries split from a persistent assistant share `compactGroupKey`,
  compact counts them as a group consistent with the retention bounds calculated by `selectPersistedCompactTail` by database messages; otherwise compact
  When only the last round is retained, cold recovery will bring back the server calls and results that have entered the summary into the request.
  The key is the persistent assistant message id, and the value is the same in real-time and cold recovery. Cannot call id with tools: it is only guaranteed within a single response
  Calls are paired with results. In some implementations, each response is numbered from `call_1`, so two adjacent responses will be combined into one group.
- **Improper context estimation anchor**: When the server executes the built-in tool in one response, the usage issued is the total of multiple internal rounds of requests.
  (Real packet capture: a single request input is about 18k, and a response with `analyze_image` is about 37k), which does not represent the context of the next request.
  The assistant entry of this type of response does not attach `tokens` in real-time or cold recovery, and cold recovery does not add an empty assistant with usage for it;
  compact's context estimate falls back to the last true anchor plus the local delta. Persistent usage is saved as usual, and usage display and cache statistics are not affected.
- **Scope**: Only process streaming paths. Non-streaming (`modelStreaming: "off"`, not used on desktop, TUI, CLI prompt) does not cut the wheel,
  Structured calls and results are filtered on submission.

### Why use plan A for playback?

2026-10-26 I compared the two playbacks with the real server, both returned 200, and the model can reference the recognition results.
But the internal restore results in the server log are different:

- **A**: `assistant(text, tool_use)` + `user(tool_result)` is restored to
  `assistant(analyze_image)` → `tool(result)` → `assistant(Read)` → `tool`,
  It is consistent with the multiple rounds spliced ​​by the server itself, and the sequence relationship is correct.
- **B**: `[server_tool_use, tool_result, tool_use]` in the same assistant is restored to
  **An assistant issued analyze_image and Read at the same time**, which became a parallel call and was lost.
  The sequence of "deciding to read the file only after seeing the recognition results".

Therefore only option A remains.

Accepted trade-off: When there are multiple parallel calls in one response in the new format, there is an assistant inside the server that issues these calls simultaneously.
Option A plays them back into multiple rounds (one round for each call of `assistant(tool_use)` + `user(tool_result)`).
2026-11-06 The server confirms that it still accepts this kind of playback, so it does not do another playback for parallel calls.

Test coverage: `packages/adapters/tests/model-execution.test.ts` (streaming and non-streaming rewrite of the old format,
markdown copy removed, normal bold text retained); `packages/adapters/tests/provider-builtin-tool-compat/`
(The rewriting and copy removal contracts of the two formats include parallel calls to the new format, complementing `server_name`, discarding unpaired results, and cross-format pairing);
`packages/adapters/tests/provider-builtin-tool-rounds.test.ts`
Use the desensitized real flow fixture to complete compat → AI SDK → Runtime to verify the next request, disk placement sequence,
Tool card events and cold recovery playback; the new format also covers missing `server_name`, parallel calls with `is_error`, and unpaired results.
The new format fixture (`provider-builtin-analyze-image-mcp.sse`) is pressed by the real stream of the old format
Server-side document modification: the calling block is replaced with `mcp_tool_use`, the result is replaced with `mcp_tool_result` and moved before the result summary, the other frames remain unchanged.

## background

When PixCode images are input via Anthropic-compatible provider, some backends will
Expose provider internal tool results in SSE. For example, the image analysis backend may return first
`server_tool_use`, subsequently returning the bare `tool_result` in the same assistant stream.

Vercel AI SDK's `@ai-sdk/anthropic` will use runtime schema verification at the provider boundary
`content_block_start.content_block.type`. Allowed in Anthropic response stream
`server_tool_use`, `web_search_tool_result`, `mcp_tool_result`, etc. typed result,
But does not accept naked `tool_result`. The bare `tool_result` usually belongs to the next round of user messages
The client-side `tool_use` response should not appear as an assistant stream content block.

## Compatibility policy

PixCode does not patch `@ai-sdk/anthropic`, nor does it change the PixCode image input format. Compatible logic converges at
Anthropic provider fetch bounds for model adapter:

- Handle SSE responses for `text/event-stream` and non-streaming responses for `application/json` / `+json`;
  Other responses are returned unchanged.
- In addition to the following server-side tool rewriting, unpaired naked `tool_result` filtering and thinking signature completion,
  Preserve the original content and order of legitimate SSE events.
- when `content_block_start.content_block.type === "thinking"` and its `signature` is
  If it is a non-empty string, press block `index` to temporarily store the signature.
- If the same index subsequently appears native `content_block_delta.delta.type ===
"signature_delta"`, immediately clears the temporary signature and transparently transmits the original delta as it is, prohibiting repeated synthesis.
- If there is still a temporary signature at the same index to `content_block_stop`, synthesize it before the original stop frame
  A standard `content_block_delta` whose delta is
  `{ type: "signature_delta", signature }`; then clear the temporary state of the index and leave it as is
  Transparent transmission stop. The synthesized frame does not advance before the thinking delta, nor does it change the order of other frames.
- When encountering `server_tool_use` whose name is not recognized by the SDK, rewrite it to `mcp_tool_use` and note its id;
  The bare `tool_result` paired with that id is then rewritten to `mcp_tool_result`. These two types of blocks are providers
  The actual calls and results of the executed tools must be retained, and core will cut, display and playback them accordingly.
- When encountering a bare `tool_result` that does not have a matching server call, mark the `index` as a non-standard block and discard the
  frame, subsequent `content_block_delta` and `content_block_stop` of the same `index` are discarded together;
  Clean up the mark after receiving a stop. Such blocks are not rewritten as `mcp_tool_result`, `web_search_tool_result`
  Or text block to avoid fake provider semantics.
- The markdown copy rendered by the server is only removed after the structure is confirmed: the call header must be immediately before the server call, and the result copy
  Must be sandwiched between the server call and its paired `tool_result`; if not confirmed, let it go as is.
- When receiving `message_start`, clear the pending signature, pending index and server tool pairing status; the status only belongs to
  The current assistant message does not allow cross-message inheritance.
- SSE frames and valid typed results that cannot be parsed into JSON must be transparently transmitted as they are.

This strategy converts the actual calls and results of the provider's built-in tools into standard blocks that can be parsed by the AI ​​SDK, and converts unattributable
Non-standard blocks and duplicate rendering copies are stripped off, allowing subsequent thinking/text to continue to enter the AI ​​SDK. If the backend is corrected to standard
Anthropic-compatible stream, this compatibility layer should not change behavior.

### Tool Input Streaming field strategy

`@ai-sdk/anthropic` will be injected by default on every function tool requested by streaming Anthropic
`eager_input_streaming: true`. PixCode's provider adapter must turn off this injection by default:

- When converting the ordinary client-side function tool into the AI ​​SDK tool, set
  `providerOptions.anthropic.eagerInputStreaming = false`.
- This provider option is only used to affect the Anthropic request body serialization of the AI ​​SDK and does not enter
  PixCode's `ModelToolContract`, tool runtime schema, session event or UI projection.
- Provider-native tools do not append this option; they are handled by their respective provider-native contracts.
- If fine-grained tool input streaming is re-enabled later, provider capability must be added first
  contract, open according to provider/baseURL/model allowlist or explicit configuration, and override the proxy rejection field,
  invalid partial JSON, max_tokens break and stream recovery tests.
- Even if Anthropic eager input streaming is not actively requested by default, the adapter must still be able to consume any
  provider has returned `tool-input-start/delta/end`, press
  The assembler rules of `streaming-tool-execution-and-recovery.md` synthesize unique
  `tool_call`. Whether to send the `eager_input_streaming` request field is still determined by the provider
  capability gate decision.

## Observability and error bounds

The compatibility layer does not swallow HTTP errors, provider business errors, or stream transport errors. It only rewrites has been successful
Specific content blocks in created SSE/JSON responses: Server-side built-in tools rewrite them into MCP blocks and remove unpaired ones
Bare `tool_result` and duplicate rendered copies, or project existing signatures in thinking start to be readable by AI SDK
Standard signature delta; signature content is not generated, verified, or modified.
Upstream JSON business errors are still detected by the existing provider business error fetch.

## Test coverage

Tests need to cover:

- Unpaired bare `tool_result` block and same index stop are filtered.
- The `server_tool_use` that is not recognized by the SDK and the paired bare `tool_result` are rewritten to `mcp_tool_use` /
  `mcp_tool_result`; The markdown copy is only removed after the structure is confirmed, and the unconfirmed bold text is retained.
- The `server_tool_use` event recognized by ordinary text/thinking and SDK is reserved.
- thinking signature only appears in `content_block_start`, in the same index
  Synthesize a `signature_delta` before `content_block_stop`, original start, thinking delta
  The relative order of stop remains unchanged.
- When the same index already has native `signature_delta`, it will no longer be synthesized, and the native signature and event sequence will remain unchanged.
- When the SSE frame spans transport chunk, CRLF frame separator and the last frame lacks blank lines, it is still synthesized before stop.
  Unique signature event and maintain existing framing.
- The new `message_start` will clear the pending signature status of unclosed blocks and will not change the status of the previous message.
  The signature is added to the next message.
- Empty strings `signature` and `redactedData` for non-streaming JSON thinking are still regarded as existing metadata,
  Will not be accidentally deleted by unsigned-thinking compatibility cleanup.
- Legal typed results, such as `web_search_tool_result`, will not be accidentally deleted.
- Non-streaming JSON responses undergo the same structural rewriting; responses that are neither SSE nor JSON are not rewritten.
- Non-JSON SSE frames are transparently transmitted as is.
- Anthropic client-side function tool request options explicitly included
  `providerOptions.anthropic.eagerInputStreaming = false`, thus not generating
  `eager_input_streaming` request field.
