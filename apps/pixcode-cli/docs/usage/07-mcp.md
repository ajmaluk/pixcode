# 07 · MCP

MCP provides external tools for the CLI. The run configuration uses `mcp.servers`, and each server must declare the transport type. First make sure `features.mcp` is enabled.

## Configuration example

```json
{
  "features": { "mcp": true },
  "mcp": {
    "servers": {
      "example": {
        "type": "stdio",
        "command": "node",
        "args": ["/absolute/path/to/mcp-server.mjs"],
        "enabled": true,
        "timeoutMs": 30000
      }
    }
  }
}
```

`mcp-server.mjs` should be a service that complies with the MCP protocol, not an ordinary script that outputs JSON. The stdout of the stdio service is dedicated to the protocol, and diagnostics are written to stderr. The program corresponding to `command` and its dependencies must be installed on the target machine; the CLI's SEA product does not automatically provide Node commands for external scripts.

Remote services can use `type: "http"` with `url`, optional `headers`, `oauth` and `timeoutMs`; legacy SSE transports use `type: "sse"`. Protocol selection `protocolVersion` supports `auto`, `legacy`, `2026-07-28`, only set explicitly if required for service compatibility. See [configuration schema](../../packages/adapters/src/config/schema.ts) for the exact fields.

User configuration for a server with the same name takes precedence over project configuration. When locating "The project configuration was changed but it did not take effect", first check whether the user configuration and plug-in also declare the service.

## Verification and evaluation

Test connections, schemas and return results with minimal side-effects tools. Check the actual tool name in the request and don't judge success solely based on the model's claim that it "can access the MCP". Common names include the `mcp__` prefix; the plug-in service may add a namespace, subject to the result of this registration.

Being able to register a tool does not mean that the authentication is completed, nor does it mean that it has execution permissions. Non-interactive tasks should be configured with required credentials in advance; services that require user interaction during the authorization process cannot be directly considered batch-ready.

MCP visibility, tool filtering, and permissions are different layers. Log full name when removing MCP tools; to completely disable this ability close `features.mcp` and check if plugins, browsers or other tools still provide equivalent channels.

The review records the service version, tool schema, and necessary non-sensitive configuration. Keys, Authorization headers, and OAuth credentials do not enter the dataset.
