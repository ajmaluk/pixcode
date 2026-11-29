# Conversation tool display

The UI module is responsible for the summary and details of ListSessions, ReadSession, SendToSession, and WaitSessions.
Externally select renderer or reuse read-only details partition through contract.ts; input inherits ToolCallBlockRenderContext.

- Tool call is the only source of data, no cross-session header caching, service calls or business state copies.
- Tool failure is given priority; admission, delivery and wait states are expressed separately, and the success of the target task is not inferred from completed.
- Missing fields only display known information and do not output internal routes or the entire package of JSON. The original text of the message is retained.
- ToolLayout holds the collapsed state; ToolDetailSection only holds clipboard feedback; snapshot loading inherits the injected callback.
- See docs/ui/tool-display-rendering.md for complete display rules and acceptance input.
