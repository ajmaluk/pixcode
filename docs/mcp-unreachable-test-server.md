# MCP Default Unreachable Test Server

## Background

After opening the switch on the MCP settings page, an unreachable server once initially displayed green, and only turned red after the real connection failed. To stably reproduce this problem, PixCode Agent MCP servers that are enabled by default but will not connect are needed, covering HTTP connection failure and STDIO process startup failure respectively.

## Configuration Location

The test configuration is written to the user-level PixCode Agent MCP configuration:

```json
{
  "mcp": {
    "servers": {
      "pixcode-unreachable-http-test": {
        "type": "http",
        "url": "http://127.0.0.1:9/mcp",
        "timeoutMs": 3000
      },
      "pixcode-unreachable-stdio-test": {
        "type": "stdio",
        "command": "pixcode-mcp-stdio-server-that-does-not-exist-for-test",
        "args": [],
        "timeoutMs": 3000
      }
    }
  }
}
```

Notes:

- Do not write `enable: false`; keep it enabled by default to observe the initial state and state changes after connection failure.
- The HTTP test item uses `127.0.0.1:9`, so requests only go to the local loopback address and do not access the external network.
- The STDIO test item uses a non-existent command name and is expected to trigger process startup failure.
- If local port 9 is occupied, the HTTP test item needs to be changed to another unlistened local port.

## Expected Verification

1. After starting the desktop app, open Settings -> MCP Servers.
2. `pixcode-unreachable-http-test` and `pixcode-unreachable-stdio-test` should appear in the PixCode Agent MCP list.
3. When opening either server switch or refreshing MCP status, it should not remain green connected for a long time.
4. After the real connection completes, failed/error should be displayed and error information retained; the STDIO test item's error should point to the command being unable to start or not found.

This configuration is only for local diagnostics and should not be shipped as a default product configuration.
