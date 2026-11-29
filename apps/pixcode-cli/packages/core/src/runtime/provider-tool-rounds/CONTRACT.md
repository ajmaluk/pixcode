# provider-tool-rounds

Built-in tools executed on the server side (GLM's `analyze_image`, `webReader`, etc.) will allow a model response to contain multiple rounds.
This module is responsible for cutting responses into rounds according to server tools, sending tool cards to the interface, placing disks in flow order, and generating playback entries.
For specifications, see `apps/pixcode-cli/docs/design/v2/model/anthropic-stream-compat.md` "Provider built-in tool for multi-round playback".

```text
runModelTextRequest: tool_call(providerExecuted) → Collapse the current reasoning/text for one round
                     → persistProviderToolRoundContent(reasoning/text part)
                     → startProviderToolCard(Scheduled → Started)
                     provider_tool_result → finishProviderToolCard(tool part + Result)
Submit (successful/cancelled): createProviderToolRoundEntries → assistant(text, tool_use) + tool(result) every round, before the last round
Cold recovery: session-history-hydrator press isProviderExecutedToolPartMetadata to re-cut the wheel
```

Invariants:

- The calls executed by the server are only for display, placement and playback, and do not enter local tool scheduling (relying on the `providerExecuted` filtering of turn-model-step / streaming-tool-coordinator).
- The text and reflections of each round belong only to that round and are not spliced ​​with other rounds or moved to the front.
- Rounds that still have no result when the flow ends, fails or is canceled are closed by settleUnfinishedProviderToolCards by interrupting: the card is filled in the Result final state,
  The tool part in the error state is placed on the disk, and the playback is tool_use + error result (consistent with the local tool interrupt), leaving no hanging cards or calls without results.
- Server calls that have been cut into rounds do not participate in final state judgment (continuation, super-window, fileChanges), and empty result judgments are still counted as having content;
  Uncut provider calls (web_search, etc.) are still treated as full tool calls.
- The invalid assistant message (StreamRecoveryDiscarded) will exclude the text, thoughts and server round part (they were placed in advance in the stream) during cold recovery.
  Local tool calls and results that have been settled before being returned are retained.
- Only streaming paths are processed; non-streaming (modelStreaming=off, official entries are not used) does not cut wheels.
- The disk placement sequence is the streaming sequence, and the tool part must have `metadata.providerExecuted: true`; cold recovery and real-time playback must receive the same request.
- The runtime assistant entries separated from the same persistent assistant share the `compactGroupKey` (both real-time submission and cold recovery):
  Compact selects the retention interval by group starting with assistant, and the persistence boundary is calculated based on database messages. The number of groups must be consistent, otherwise cold recovery will bring back the rounds that have entered the summary.
  The key is the persistent assistant message id (`messageId` taken from the round in real time, `message.info.id` taken from cold recovery, both sides are the same);
  You cannot use the tool to call the id: it only guarantees matching within a single response, and two adjacent responses may reuse the same id and be merged into a group.
- Responses with rounds do not hang `tokens` (real-time and cold recovery are consistent): server usage is the total of multiple rounds, and when the anchor point is estimated, it will be overestimated by about twice;
  The estimate falls back to the last true anchor point plus the local increment.
- Cards are displayed using `mcp_tool` without setting `display.unavailable`.

Behavioral regression: `apps/pixcode-cli/packages/core/tests/provider-tool-rounds/` (contract),
`apps/pixcode-cli/packages/adapters/tests/provider-builtin-tool-rounds.test.ts` (real streaming fixture end-to-end).
