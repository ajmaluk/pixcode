# Manual Trust for Project Directory Plugins

> Status: Implemented
> Date: 2026-11-17
> Related: [Workspace-level Plugin Architecture](./workspace-level-plugin-architecture.md),
> [Deep Link and Project Trust Boundary](../security/deep-link-project-trust-boundary.md),
> [Workspace Hook Trust](../specs/workspace-hook-trust.md)

## 1. Background

Project configuration `<workspace>/.pixcode/config.json` (as well as `pixcode.json` and explicit `projectConfigPath`) can declare directory plugins distributed with a repository via `plugins.dirs`. The 2026-10 security fix (`fix(plugins): block workspace plugin directories`) dropped project `plugins.dirs` at read time to close the attack chain of executing plugin hooks and launching plugin MCP servers simply by opening a repository. As a result, teams could no longer distribute plugins via repositories, and the Settings "Project" view could not see those plugins.

This specification restores project directory plugins, but does not load them by default: the user must click "Trust" for each plugin in Settings, after which the plugin takes effect in newly created sessions.

## 2. User-Visible Behavior

- Settings → Plugins → "Project" view lists plugins declared by project `plugins.dirs`. Untrusted plugins show a "Pending trust" badge, their toggle is locked off, the menu has no "Enable", and there is no "Open" UI entry; inline and detail views provide a "Trust" button.
- While untrusted, the plugin's hooks do not run, its MCP servers do not start, its skills/commands/agents do not appear, and its tools are absent from model requests.
- Clicking "Trust" writes a record to local user-domain storage and shows "Takes effect in new sessions". Subsequent new sessions load the plugin according to the project/user enablement config, and the toggle reflects the configured enabled state. Already running sessions do not hot-load newly trusted plugins.
- If the plugin's manifest or hook/MCP declaration files change (e.g. after `git pull`), the plugin returns to "Pending trust"; edits to scripts, skill bodies, or other files preserve trust.
- No modal prompt appears when opening a project or creating a session, and sessions do not show a banner such as "N project plugins pending trust".
- The "User" view does not read project config, so project directory plugins do not appear there; the same directory registered by the user in User config `plugins.dirs` loads from the user source without requiring project trust.

## 3. Trust Model

```text
Project config plugins.dirs ──► Candidate dirs (enter ConfigResult.sources.plugins.dirs.workspace only,
                                NOT executable config.plugins.dirs)
                                    │
Plugin discovery (startup / plugins/list) ── Per candidate: read manifest + declaration files → declaration digest
                                    │
User-domain record workspace-plugin-trust-v1.json ── Exact match on Trust identity + plugin root relative path + digest?
                                    │
                       ┌────────────┴────────────┐
                     Match                    No match
         enabled per config, parse            enabled=false, no components parsed,
         Hook/MCP/Skill/Command/Agent,        workspaceTrust=pending, Settings display only
         workspaceTrust=trusted
```

- **Storage location**: Same directory as Hook trust storage (`<user storage root>/security/workspace-plugin-trust-v1.json`, resolved by `resolveWorkspaceHookTrustStorePath`). Project files cannot override the user storage root, and a same-named file inside the repository is never read. Writes use file locking plus atomic writes. Unreadable or corrupt storage is treated as "untrusted", keeping candidates in pending trust.
- **Trust identity**: Reuses `resolveWorkspaceHookTrustIdentityForWorkspace` from Hook trust. Remote workspaces use `workspaceIdentity`; PixCode-managed worktrees normalize to the source repository path, inheriting the source repository's trust (see Workspace Hook Trust D23). Switching workspaces, remote hosts, or machines requires re-trusting.
- **Plugin root key**: Path of the plugin root relative to the workspace directory, normalized with `/`. Managed worktrees and the source repository produce the same key.
- **Declaration digest (v1)**: SHA-256 over the plugin root key and the raw contents (line endings normalized to `\n`, missing recorded as null) of: manifest, `hooks/hooks.json`, `.mcp.json`, and files referenced by path in manifest `hooks` / `mcpServers`. Inline Hook/MCP declarations in the manifest are covered by the manifest's raw text; nested array file references are expanded recursively just like MCP loading. Files are ordered by code-point order of their paths, independent of system locale. Implementation is centralized in `apps/pixcode-cli/packages/adapters/src/plugins/workspace-plugin-declaration/`, shared by startup discovery, live session catalogs, and trust writes.
- **One trust covers all components**: Hooks bundled with the plugin do not require per-hook project trust prompts.

## 4. Admission Points

- Startup discovery and `plugins/list` share `NodePluginAdapter.discoverPlugins`. When building requests, bootstrap calls `resolveWorkspacePluginDiscovery` (`apps/pixcode-cli/packages/bootstrap/src/workspace-plugin-trust/`) to load candidates and trust records for the workspace; during discovery, the digest and manifest are read from the same batch of discovery inputs, rebuilt as a whole if inputs change mid-discovery, ensuring the admitted declaration is the exact one subsequently parsed and executed.
- Live MCP config and skill catalogs inside an open session only retain project plugins admitted at session startup (`workspaceTrust.state === "trusted"` from startup discovery), recomputing the digest on each reread; if declarations change mid-session, that plugin's MCP servers and skills are withdrawn. Newly granted trust does not enter already-open sessions.
- Plugin extension host processes only read the User config view (`configScope: "user"`); project directory plugins do not enter extension host processes.

## 5. Protocol and Multi-Surface

- `PixCodePluginInfo.workspaceTrust`: `{ state: "pending" | "trusted", pluginRoot, declarationDigest }`, present only on project directory plugins.
- `plugins/workspaceTrust`: params `{ workspace, pluginRoot, declarationDigest, trusted }`, result `{ accepted, reasonCode? }`. When trusting, project config and plugin declarations are reread under the file lock and the digest must match what Settings displayed; otherwise returns `workspace_plugin_declaration_changed` to prevent "approve A, execute B". `trusted: false` revokes the record for that plugin root. Unavailable storage returns `workspace_plugin_trust_unavailable`.
- On the app side, `IPluginManagementService.setWorkspacePluginTrust` routes to the target Host (local, SSH/WSL/Docker remote). Mobile remote control reuses the same Host and PluginManagement channel and can click "Trust".

## 6. Verification

- CLI: `adapters/tests/config.test.ts` (candidates enter sources only; invalid values do not break other declarations), `adapters/tests/mcp-config-loader-rules.test.ts` (open sessions only keep admitted plugins with unchanged digests), `bootstrap/tests/plugins-protocol.test.ts` (pending → trust → trusted; skill body edits preserve trust; hook declaration changes revert to pending and reject stale digests; another workspace remains pending; revoke; forged repo records are ignored).
- E2E: `WPL-014` (`conversation-session-plugin-mcp-skill-workspace-root`).
