# MCP runtime boundary

See `docs/mcp-async-tool-catalog-cache.md` for the full specification.

- The adapter owns the connection record, catalog and recovery tasks, and is the only submitter of connections and failures; the pool only manages leases. The configuration source publishes the complete configuration. Sessions with the same input in the same process share a configuration source. Each session holds a view that can be released idempotently; the session has configuration subscription and reconcile, and only projects the view from the memory snapshot. The cached publication is responsible for write-back deduplication and does not own the connection.
- Records of authorization failure (`oauth_authorization_failed`) retain the last valid directory and reconnect the next time the tool is executed; other failures clear the directory.
- Use `mcpConfigKey` to configure identity uniformly; use `classifyServer` to uniformly configure availability. Ordinary step fixed tools and announcements can be read in real time by ToolSearch.
- The configuration loader reads plug-in options through the private configuration entry of `plugin-host-queries`, and reuses the startup layering rules; the shared watcher monitors private files, saves and deletes them, and re-releases the configuration. Warehouse options cannot be entered into MCP variable expansion.
- Ownership is determined by the port tag: borrowing a fixed range of ports, no life cycle permissions, only waiting for the pending server you need (the union of `mcpServers` and the server referenced by `tools`).
- The model tool calls late binding to the current client, and only reconnects and tries again when the session expires or the connection is closed; MCP App calls the fixed connection identity and generation, and does not retry.
- The subscription intention only comes from the MCP App instance on the host; the adapter records the remote confirmation on the current client and does not replay the old subscription after reconnection.
