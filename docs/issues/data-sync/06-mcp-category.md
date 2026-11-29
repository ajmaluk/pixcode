# 06: MCP Server classification

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:** Add Data Synchronization Bomb Window MCP The server's classification and corresponding overview line. The user can use the machine to "effective user" MCP@saves: #Girl #Feb14 #Feb14

- Filesystem class before push MCP It's... `args` . The home path will be rewritten as a remote home path. The comparison is also made after the rewriting, so the filesystem class MCP It's not a miscalculation because of different paths.
- (a) The active status of the new server with the machine; Keeps a remote enabler while updating an existing server.
- env and headers as they are written to the remote configuration file. MCP Own token is not synchronized and requires a re-authorization at the far end.
- If the current remote is only used `~/.agents/mcp.json` Compatible configuration, this classification as a whole is not available and the reasons are explained.

**Blocked by:** [04: Tracer: Data Synchronization Pages and Skills Transfer](04-data-sync-page-skill-push.md)

## Acceptance criteria

- [x] MCP Synchronization service extended by uniform shape: `list`,`contentHashes`,`checkWriteAccess`,`export`,`import`(Book by item) `createOnly` / `overwrite`Take it. `expectedTargetHash`).
- [x] Align key to service name: lower when comparing, and keep original case while writing.
- [x] Rewrite the target end path before comparing the source configuration and then compare the standardized JSON; Exclude in comparison `enabled` And the legacy of history. `enable` field.
- [x] Home rewrite scope remains as it is: rewrite only filesystem type stdio MCP It's... `args`\_Other Organiser MCP The args, env, cwd. Whether you open a bullet window from any entrance, do home rewrite.
- [x] Import parameter rename `sourceHomeDir`,`sourceWorkspacePath`,`targetWorkspacePath`. This note only does home rewrite, workspace rewrites at 14 access.
- [x] Rewrite object path style (%1)POSIX /Windows) /Windows).
- [x] Only replaces the selected server with remote enabler status and other fields when updating; Writes the existing strict reading, atom writing and 0600 permissions.
- [x] Far `.pixcode` There's no sserver, there's nothing that actually works. `~/.agents/mcp.json` , all rows of this classification are unselectable for the reason that the "remote use ~/.agents compatible configuration will render it invalid".
- [x] Send back to refresh the remotes. MCP list.
- [x] It's all in Chinese and English.
- [x] Main Process MCP Set page writer (%1)`packages/desktop/src/main/mcpUserDirectory/index.ts` It's... `writePixCodeServersToFile`,`writeServerEnabledToFile`,`cleanupLegacyMcpEnabledOverride`) Replace with read + read + atom replacement (0600) before writing; When the file is corrupted, it is refused to be written and bytes remain unchanged. A single fix committee.
- [x] The test is completed and the code is changed.

## Verification

- Seam 1: Comparison after path redrafting (with Windows source) POSIX Target, non-filesystem class MCP Fields are not rewritten, new tape enabled, new retention target enabled, remote only `.agents` Disabled, damaged remote configuration refused to write, `expectedTargetHash` Conflict.
- Seam 2: An overview of rows and classification lines status, and a description of the entire class of disablement.
- Seam 3: Push a stdio MCP And a filesystem. MCP, the content and path rewrite is asserted in the remote configuration file.
