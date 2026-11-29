# Plugin MCP Session Runtime Merge

## Background

The PixCode Dev settings page displays the merged result of plugin MCP and user MCP through `pixcode/mcp/list`, but when the desktop app creates or restores a session, the `mcpServers` passed by the UI to the protocol only come from user configuration with `source === "zcodeagentmcp"`.

## Problem

`resolveAppRuntimeConfig` previously treated `runtimeConfig.mcp.servers` as a complete override configuration. Once the protocol passed in user MCP, plugin MCP would no longer merge with the runtime configuration, causing the model side to only see servers successfully connected among user MCP; for example, local user MCPs such as `context7`, `exa`, and `playwright` were retained, but plugin MCPs such as `plugin:chrome-devtools-mcp:chrome-devtools` and `plugin:ios-simulator:ios-simulator` were lost.

## Fix

When resolving session runtime configuration, plugin MCP is always injected first, and then explicit user MCP is merged:

```ts
{
  ...pluginMcpServers,
  ...(options.runtimeConfig?.mcp?.servers ?? configResult.config.mcp.servers),
}
```

This retains the priority of user configuration overriding same-name MCP, while ensuring plugin-registered MCP enters the new session's runtime.
