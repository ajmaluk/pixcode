# Tool discovery

Register existing search schema, ToolSearch/DeferredToolCall entries and request projections to maintain existing call paths.

- `ToolSearch` is the only execution identity, and the Local request name is `LocalToolSearch`; permissions and scheduling are responsible for the original executor.
- Original history and compact metadata are the sources of discovery state; projection only derives the current request and does not increase shared state.
- Request retries reuse prepared results; new requests pair projection calls, results, references, and announcements in the current mode.
- The search only returns names in the directory and does not execute the target tool; keywords are not interpreted according to user-supplied regular expressions.
- The real-time directory is read through `ToolSearchExecutionContext`, and the parallel batch registry is not modified; the connection and configuration life cycle belongs to MCP.
- Old name increments maintain a strict three-array contract; MCP states are expanded with independent metadata and verified individually.

See [ToolSearch spec](../../../../../docs/design/v2/tool/19-tool-search.md) for the specification.
