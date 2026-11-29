# pixcode-site-panel

The Sites panel (UI plugin) that comes with the pixcode-site plug-in: The plug-in MCP server (`server/`) packages pixcode-server's `/api/v1/sites/*` into panel-readable resources and two writing tools. The panel page (`ui/`) is rendered using the official `@modelcontextprotocol/ext-apps`. See [docs/site/sites-panel.md](../../../../../docs/site/sites-panel.md) for specifications.

Invariants:

- The model cannot be seen: all tools `_meta.ui.visibility: ["app"]`, the server does not return instructions. Agent only operates the site via Skill + CLI.
- Read resources and write tools. The resource URI starts with the plug-in name, and the path is consistent with REST. Only the read interface and query parameters in the contract are allowed; writing only requires two tools: renaming and subscripting, and goes through the host's existing approval chain.
- The identity only takes the header `_meta["com.pixcode/official-mcp-auth"]` attached to each message by the host, and does not cache, write to disk, or write logs; no request is sent when there is no identity header. 401 No retry.
- Request origin with the same caliber as the host when verifying the official MCP target (`resolveRuntimePixCodeEndpointOrigin`).
- Build must output `SITES_PANEL_OUTPUTS`, the official plug-in definition and the three packaging lists list them as required assets; change these together when changing the product path. The product is self-contained and `node_modules` is not read at runtime.
