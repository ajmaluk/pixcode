# SSH Remote MCP Sync Design

> ** Superseded (2026-10, 14 votes)**MCP Synced[Data Synchronization Specifications](../../remote/data-sync.md). The "service boundary" "UI design" "misprocession" and the "conflict strategy" of the same name has been replaced: MCP Synchronize the bullet window with `listLocalUserMcpCandidates` The old method has been deleted; The same name, server, compares the contents in the data sync bullet window and the user manually ticks before overleafing. "filesystem MCP The rule for path redrafting'is still in force (rewriting only the filesystem class stdio) MCP It's... `args`). Entry differences: Connection Wizard, Header, sidebar project entry strip workspace map, workspace rewriting, home rewriting; Skills / MCP / Plugin Settings Page Entry Only Home Rewrite (MCP Sets the page entry to do workspace rewriting, not doing it now.

## Background

PixCode Local user-level Skills is currently supported for synchronization SSH Remote host. MCP The running link is similar to the Skills: locally set page reading in the user directory MCP Configure, Create or Restore PixCode Agent Enabled by session MCP Configure visible to anent, angent and start stdio when it is running MCP Or connect. HTTP / SSE MCP.

Which means... SSH Remote workspace, MCP Process is actually running at a remote end pixcode-server On the host. Current Local User Level MCP The remote runtime can be temporarily passed through the session parameter, but the remote user directory will not last MCP Configure. User reopens workspace, cell phone access on remote host shared-host Remotes are still missing when entering the same remote workspace or remote runtime self-reading configuration `~/.pixcode/cli/config.json` User Level in MCP Configure.

## Objective

- Allow users to connect in already SSH Remote workspace, put your own user level PixCode Agent MCP Configure Sync to this SSH Remote User Level of Host `~/.pixcode/cli/config.json`.
- Only user-level is included in this candidate. MCP, does not contain workspace level MCP, plugin MCP, in-system placement MCP Or outside. Agent Original source.
- Can not open message MCP Aligning Settings: Prioritize Reading `~/.pixcode/cli/config.json` It's... `mcp.servers`; Not when it's time. PixCode MCP Compatible read while servingr `~/.agents/mcp.json` It's... `mcpServers`.
- Remote Import Writing `~/.pixcode/cli/config.json` It's... `mcp.servers` No, I don't. `.agents`.
- The same name already exists at the far end MCP , do not overwrite.
- Stdio / context7 type MCP (a) Directly copyable configuration; Do not check whether the remote has been equipped with commands, package managers or dependency.
- HTTP / SSE MCP Copy Directly URL, headers, token, etc. secret fields, allow secret to write to a remote profile.
- filesystem MCP Local paths need to be rewritten as remote available paths for synchronization.
- Keep workspace `workspaceIdentity` / `remoteSessionId` Route boundary, without remote import being dropped by mistake in your own user directory.

## Non-target

- The first version does not support overwhelming remote names MCP.
- First edition does not synchronize workspace level MCP. Workspace configuration belongs to the project file and should be processed through code repository, remote file editing or a separate workspace configuration.
- First Edit Do Not Move Plugin MCP.plugin MCP Source from the plugin installation state, which cannot be copied as a user-level configuration.
- The first edition does not validate the availability of remote environments. Existence of contact 7, npx, uvx, custom commands, run from a remote to actual mcp/list or the session is exposed on startup.
- The first edition does not leave a remote `.agents/mcp.json` Move As `.pixcode/cli/config.json`; If the remote end is already valid for the same name server, the synchronous results indicate that the skinpted.
- Do not add a common remote file to write API.

## MCP Local run logic

Local MCP Read what happened in renderer MCP store:

1. `mcpStore.loadMcpFromUserDirectory()` Pass. `IPlatformService.loadMcpFromUserDirectory()` Reads the host user directory.
2. Desktop platform reads workspace scope, read user scope; Every scope first. `.pixcode`, if you don't read again `.agents`.
3. UI RAM got `PixCodeMcpServer[]`, the user can enable, disable, edit or delete.
4. Create / Restore before the task, `getEnabledMcpServersForPixCode()` Enabled `zcodeagentmcp` Configure Conversion PixCode Protocol `mcpServers` parameter.
5. I'm sorry, service adapter. `mcpServers` Pass it. pixcode-agent create/resume session.
6. pixcode-server / Bootstrap Put Protocol MCP Runtime config, angent runtime MCP adapter.
7. stdio MCP The machine in which angent runtime is used `command` / `args` Start; HTTP / SSE MCP Use URL And headers connect to remote services.

And so... SSH Under remote MCP Run position is remote pixcode-server The machine. Local configurations can be passed directly to remote runtime, but do not represent a permanent end user directory.

## Service boundaries

Add restricted MCP Sync service instead of expanding platform directory reading and writing:

- `IMcpSyncService.listLocalUserMcpCandidates()`: List the user level in the machine where the caller is MCP Candidates. Renderer reads the user directory when calling through Base Services; Read a remote user directory when calling through remote services.
- `IMcpSyncService.listRemoteUserMcpStatuses({ names })`: Ask whether the same nameserver exists at a remote end.
- `IMcpSyncService.exportMcpServers({ serverIds })`: Base by candidate id Export MCP Configure DTO, and bring the home path for the path rewriting.
- `IMcpSyncService.importMcpServers({ servers, localHomeDir, remoteWorkspacePath, localWorkspacePath?, overwrite: false })`: Write remotely `~/.pixcode/cli/config.json`, skips when the same name exists; filesystem MCP Execute path rewrite before writing.

The service needs the same thing. skill-sync Same registered to local host and remote pixcode-server service collection. When desktop renderer merges remote workspaces services, `mcpSyncService` Must be covered by remote service; Otherwise the import will write back to the user directory.

## Data Sync Content

The smallest data unit to synchronize is a single user level MCP Server configuration:

- `name`
- `enabled` Status. Disables the writing of status as server config `enabled: false`; Enables is the default and does not add fields. It's from history. `enable` Fields only compatible when read (`enable: false` is considered disabled) and is cleared on writing and no longer produced.
- `config` Original fields, including:
  - stdio: `type`,`command`,`args`,`env`,`timeout` / `timeoutMs` Paraphrasing.
  - HTTP / SSE: `type`,`url`,`headers`,`http_headers`,`timeout` / `timeoutMs` Paraphrasing.
  - provider-specific secret field, e. g. `apiKey`,`personalAccessToken`,`Authorization` header.

Do not directly sync file content, binary package, npm / uv/ pip dependent, environment variable references to host environment, and do not copy workspace `.pixcode/config.json`.

## filesystem MCP Path Rewrite

filesystem MCP Rules of identification:

- Server name equals `filesystem`,`file-system` or `fs`; or
- stdio `args` Organisation `@modelcontextprotocol/server-filesystem`; or
- stdio `command` / `args` It's happening. `mcp-server-filesystem`.

Path redrafting only handles path parameters in stdio args without rewriting command, env, HTTP URL Or headers.

Path rewriting rule:

1. If the parameter is a local workspace path or a subpath, and the caller provides `localWorkspacePath` and `remoteWorkspacePath`, rewrite as a remote workspace path and keep a relative suffix.
2. If the parameter is the local home path or its subpath, recast as a remote home path and keep the relative suffix.
3. Other absolute paths remain the same, for example. `/tmp/mcp-cache`. Whether or not these paths are present at a remote end and are responsible for exposing errors while running at a remote end.
4. relative path, package name, flag, URL, the pure parameter value remains the same.
5. Support the adaptation of Windows local home path to POSIX / Windows remote home path, remote path separator with remote `process.platform` Yes.

Example:

User-level configuration of this machine:

```json
{
  "mcp": {
    "servers": {
      "filesystem": {
        "type": "stdio",
        "command": "npx",
        "args": [
          "-y",
          "@modelcontextprotocol/server-filesystem",
          "/Users/alice/workspace/z-code",
          "/Users/alice/Documents"
        ]
      },
      "context7": {
        "type": "stdio",
        "command": "npx",
        "args": ["-y", "@upstash/context7-mcp"]
      },
      "docs-api": {
        "type": "http",
        "url": "https://mcp.example.com/mcp",
        "headers": {
          "Authorization": "Bearer secret"
        }
      }
    }
  }
}
```

Sync to Far `dev@host:/home/dev/z-code`, remote home `/home/dev`, writes:

```json
{
  "mcp": {
    "servers": {
      "filesystem": {
        "type": "stdio",
        "command": "npx",
        "args": [
          "-y",
          "@modelcontextprotocol/server-filesystem",
          "/home/dev/z-code",
          "/home/dev/Documents"
        ]
      },
      "context7": {
        "type": "stdio",
        "command": "npx",
        "args": ["-y", "@upstash/context7-mcp"]
      },
      "docs-api": {
        "type": "http",
        "url": "https://mcp.example.com/mcp",
        "headers": {
          "Authorization": "Bearer secret"
        }
      }
    }
  }
}
```

## UI Design

Yes. `Settings > MCP Servers` I'm sorry. MCP The configuration list must follow the current workspace service:

- Local workspace reader user directory / workspace directory.
- SSH Remote workspace SSH The user directory / workspace directory on the host.
- The top of the page displays the current remote context to avoid misperceiving the remote configuration as the machine configuration.
- Create / Restore / Queue Run PixCode Before, MCP Store must be refreshed through the current workspaces service; SSH Remote task MCP Configure to remote anent runtime.

Yes. SSH top of remoteContext `synchronous MCP here SSH Host` icon button. Open after clicking `RemoteMcpSyncDialog`:

- Top display target SSH Host with remote workspace path.
- Show the user level of the list MCP server, which contains the name, type, source file path and status.
- Default tick for remote missing items; The remote already exists default does not tick and mark " the remote already exists ".
- Provision `Show that the remote end already exists` Filters and all selected missing entries checkbox.
- Displays the results of synced / skinped / failed after submitting.
- Refresh after Sync MCP Remote User Directory Read & Remote MCP status list. The "present" candidate in the bullet window is still using the base service, outside the window. MCP Sets the list to use the current workspace services.

All SSH The remote working area entrance must be synchronized with the Skills entry and re-enact the same access component:

- Workspace header More menus, workspace sidebar, SSH Skills / in Settings MCP All management pages are only available SSH Displays the sync entry.
- The menu entry is in the same group `synchronous Skill` / `synchronous MCP` Menu entry to avoid missing an entry MCP.
- Use a single directory selection page after successfully connected `synchronous` Pull down buttons, buttons on the left are uploading cloud icons, and on the right is pulling arrows; Dropdown Menu Contains `synchronous Skill` and `synchronous MCP`, follow-up can add `synchronous Subagent`,`synchronous Plugin`.
- Linking a successful directory selection page, MCP Menu items need to wait until the current remote directory path is available before clicking, because filessystem MCP . The path rewrite depends on a remote workspace path.
- All the entrances are finally open to the same. `RemoteSkillSyncDialog` / `RemoteMcpSyncDialog`, and keep the refreshing echoes of each sync.

## Remote & Multi-end Compatibility

- Local workspace does not show remotes MCP Synchronize the portal.
- SSH Displays the portal for remote workspace.
- Docker / WSL Remote workspace does not display entry on the first page, avoiding routing confusion between different transmission objects.
- Web phone remote control does not add independent runtime, does not bypass shared-host attachment. If the user enters the same remote workspace host at the end of the phone, the service calls through the already existing remote servicees route.
- Search for all workspace levels `workspaceIdentity?.trim() || workspacePath`; Read and write the actual file `workspacePath`.

## Error Handling

- Long-range breakup: The bullet window displays errors and prohibits submission.
- There is no user-level on this machine. MCP: Show empty status.
- Remote same name: Skip, do not overwrite.
- Partially failed: synchronised result retained, failure item displayed error.
- JSON Writing failed or permissions inadequate: remote service returns a specific error.
- Filesystem path unhit home / workspace map: stay as it is and do not block sync.

## Test and Validation

- Unit testing:
  - Can not open message `~/.pixcode/cli/config.json` User Level `mcp.servers`.
  - `.pixcode` Read when user-level is not available `~/.agents/mcp.json` It's... `mcpServers` fallback.
  - Import HTTP MCP Keep URL And the headers and the secret.
  - Import context7 / stdio MCP . This is a direct copy of the text.
  - Import Filesystem MCP , and then change the local home path to a remote home path.
  - Also named Far MCP Skip and do not overwrite.
- UI test:
  - Local Workspace does not show MCP Synchronize the portal.
  - SSH It's from the Remote Workspace. `Settings > MCP Servers` Shows the sync entry.
  - The bullet window defaults to select the remote missing entry and displays the result after completion.
- The warehouse must run:
  - `pnpm typecheck`
  - `pnpm lint`

## Risk

- Copying secret to the far end is a clear product selection, and functionality is not dissensitized or filtered; User needs trust SSH Remote host.
- Contact 7 / npx / Customized stdio commands may not be available at a remote end. First edition, no environmental detection, far away. MCP Status and run logs as feedback.
- The path rewriting of filesystem can only overwrite the sure map. An inferable absolute path remains as it is and may fail to connect at the remote end.
