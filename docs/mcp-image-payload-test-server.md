# MCP Image Payload Test Server

## Purpose

`scripts/mcp-image-payload-test-server.mjs` is a local debugging stdio MCP server used to verify the inline / artifact routing logic for MCP image results. It generates a valid PNG and fills bytes through a PNG `tEXt` ancillary chunk, so the image content's base64 payload approaches a specified size.

## Tool

The MCP server name is recommended to be configured as `pixcode_image_payload_test`, and the tool name is `emit_image`.

Input:

- `preset`: `tiny`, `below_limit`, `just_over_limit`, `large`, `huge`
- `base64Bytes`: manually specifies the target base64 payload byte count and overrides `preset`
- `label`: optional text label
- `dataUrl`: optional; when `true`, returns a data URL in the image `data` field

The default preset is `below_limit`, about `180 KiB` base64; `just_over_limit` is about `210 KiB` base64, used to verify that after exceeding `200 KiB` it is saved as a binary artifact and only a path/URI is returned.

## Local PixCode Configuration

PixCode Agent MCP user configuration is located in `mcp.servers` in `~/.pixcode/cli/config.json`. For local testing, add:

```json
{
  "mcp": {
    "servers": {
      "pixcode_image_payload_test": {
        "type": "stdio",
        "command": "node",
        "args": ["/Users/dev/workspace/z-code/scripts/mcp-image-payload-test-server.mjs"]
      }
    }
  }
}
```

After modifying the configuration, a PixCode Agent session needs to be newly created or restarted so the MCP list reloads.
