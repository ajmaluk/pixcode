# MCP Platform Boundary

MCP native user-directory management is a platform capability, not a UI-layer capability.
The UI package can render and coordinate MCP settings for desktop, web, and mobile, but it must not call Electron preload APIs directly.

## Boundary

- `packages/ui` depends on `IPlatformService` for native MCP operations.
- Desktop implements the MCP platform methods by forwarding to the existing preload bridge.
- Mobile `/remote` forwards MCP platform requests through the existing shared-host attachment app-payload path to the desktop window that owns the host.
- Plain web without a desktop attachment returns empty/unsupported fallbacks and must not create an independent Agent runtime or local host.

## Methods

The platform abstraction owns these operations:

- `loadMcpFromUserDirectory`
- `saveMcpToUserDirectory`
- `migrateLegacyCommonMcp`

This keeps Electron-specific `window.pixcode` access inside desktop renderer bootstrap code and preserves UI reuse across desktop, web, and mobile remote control.

## MCP 2026-07-28 runtime boundary

- Ordinary stdio / Streamable HTTP MCP clients use dual-era `auto` by default: first try modern `server/discover`, falling back to `initialize` only under transport-specific legacy evidence; explicit legacy configuration continues to skip probing.
- Built-in `node_repl` is fixed to MCP `2026-07-28`; each `js` use uses a one-time execution kernel, does not use `Mcp-Session-Id`, and does not add a model-visible Browser context handle.
- `_meta` is request context provided by the client, not an authorization fact; the host must revalidate using a private stdio/pipe token, the current session registry, and handle binding.
- Within the same Agent runtime, stateless `node_repl` processes may be shared by `workspaceKey`; official marketplace plugins may declare `"isolation": "workspace"` sharing in the manifest (partitioning state themselves by `_meta.root_session_id ?? _meta.session_id`; `root_session_id` appears only in subagent / workflow subagent calls and points to the top-level session that spawned it; see `docs/plugins/2026-10-15-office-viewer-builtin-panels-spec.md` §8); third-party servers keep session isolation, and their `isolation` declarations are ignored.
- Mobile `/remote` reuses only the existing Agent/MCP runtime of the desktop shared-host attachment; relay and desktop main do not store MCP tool/kernel state or conversation state.
- The message delivery boundary between desktop `desktop-continuous` and mobile `web-remote-replayable` does not change because of MCP process sharing.

See the complete contract in `docs/mcp-stateless-node-repl.md`.
See the generic client negotiation contract in `docs/mcp-dual-era-version-negotiation.md`.
