# workspace-plugin-declaration

Project `plugins.dirs` Directory plugin declaration summary and discovery access (spec: `docs/plugins/workspace-plugin-dir-trust.md`).

Invariants:

- The summary is only determined by the plug-in root key and the original text of the Hook/MCP file referenced by the manifest, `hooks/hooks.json`, `.mcp.json`, and manifest;
  This module is called when starting discovery, opening the session's real-time directory, and trust writing. The three places get the same summary for the same plug-in.
- The summary at the time of discovery is read from the material discovered this time; changes in the material are reconstructed by the discovery as a whole, and the statement of access is the statement that is subsequently parsed.
- Project plugins that do not hit the trust record return `pending`, and the caller must forcefully deactivate it without resolving any components.
- This module only reads files, does not execute plug-in code, and does not read or write trust records; trust records belong to the `workspace-plugin-trust` module.
