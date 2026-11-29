# provider-builtin-tool-compat

After the server executes the built-in tool, it will be delivered sequentially in an assistant stream: calling header markdown → `server_tool_use` (a name unknown to the SDK)
→ result markdown → naked `tool_result` → next round. This module rewrites structured blocks into ones natively supported by the AI ​​SDK
`mcp_tool_use` / `mcp_tool_result` (provider execution), and remove the duplicate markdown rendering.
The new format on the server side is directly delivered `mcp_tool_use` → `mcp_tool_result` → result markdown; the structured block is transparently transmitted as it is, and only markdown rendering is removed.
For specifications, see `apps/pixcode-cli/docs/design/v2/model/anthropic-stream-compat.md` "Provider built-in tool for multi-round playback".

Invariants:

- Only rewrite `server_tool_use` that is not recognized by the SDK; names already supported by the SDK (web_search, code_execution, etc.) are passed through as they are.
  `mcp_tool_use` / `mcp_tool_result` sent from the upstream will not be rewritten, only `server_name` will be added if it is missing.
  `PROVIDER_BUILTIN_TOOL_SERVER_NAME`.
- Pairing is based on the call id, which is only valid within this message. The old and new formats are shared: the call rewritten from the old format can be paired with the upstream `mcp_tool_use`
  Bare `tool_result` or `mcp_tool_result`.
- Bare `tool_result` is only rewritten when matched; unmatched ones are given to anthropic-stream-compat and discarded according to the original rules.
  Unpaired `mcp_tool_result` is discarded by this module according to index start, delta and stop frame (AI SDK will throw an error when encountering it).
- markdown copy is confirmed by structure, not just by prefix: the call header must start with `**🌐` and the next block is the server call (`server_tool_use`
  or `mcp_tool_use`); the old format result copy must begin with bold, immediately following the server call, and the next block is the paired `tool_result` of this call;
  The new format result summary must immediately follow the paired `mcp_tool_result`, starting with `**Output:**`, and followed by the summary label of the paired call
  `**<Tool name>_result_summary:**`; closely followed by the matching result text by `**🌐` At the beginning, press the call header to confirm (when the server misses sending the summary).
  Buffer before confirming. If it cannot be confirmed, just release it as it is. So the missing matching result in the old format is immediately followed by the bold text of the call, and the result in the new format is
  Text without pairing tool summary tags (including model responses starting with `**Output:**`) is left intact.
- The status is maintained according to message, and is cleared when `message_start`; when the stream ends, the frames still buffered will be retransmitted without swallowing the content.
- Pure protocol transformation, no IO; only called by anthropic-stream-compat at the Anthropic fetch boundary.

Behavioral regression: `apps/pixcode-cli/packages/adapters/tests/provider-builtin-tool-compat/` (contract, both formats),
`model-execution.test.ts` (end-to-end via AI SDK, old format) and `provider-builtin-tool-rounds.test.ts`
(via Runtime’s end-to-end, old and new format fixtures).
