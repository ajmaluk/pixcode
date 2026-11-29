# WSL Remote Synchronization Entry Design

> ** Superseded (2026-10, 14 votes)**: entry conditions indicated by[Data Synchronization Specifications](../../remote/data-sync.md) Replace the old entry section with: Connection Wizard, Header, sidebar item menu entry SSH, WSL Docker's three remote tabs, from workspace analysis sourceServerId(Old tab unsolved without displaying entrances) only when the device is online; Web does not show access with remote control of cell phones (platform cannot apply) source-settings attachment). This post, "Docker does not extend the portal this round" is no longer available. Write permission prechecks 15 seconds are still valid for timeout and achieves the location of the data synchronized bullet window.

## Background

Existing Skill, MCP, Plugin Remote Sync Original SSH Workspace Design, UI portal and file file SSH Host name. But the desktop WSL Workspace is united. `RemoteTarget` / `InitRemoteWorkspace` /remote service integration link, `skillSyncService`,`mcpSyncService`,`pluginSyncService` From all WSL Far-end host.

## Objective

- SSH and WSL Workspace shows the same set of remote sync accesses.
- Sync target remains the current remote runtime user directory: `~/.pixcode/skills`,`~/.pixcode/cli/config.json`,`~/.pixcode/plugins`.
- Local workspace does not show remote sync entry.
- Docker does not expand the portal in this round to avoid the installation of plug-in and MCP Environmental compatibility risks extend to container scenes.

## Design

UI Layer `shouldShowSshRemoteSyncActions` Broaden to remote sync capability judgement, allowed `remoteTarget.kind` Yes. `ssh` or `wsl`. Remote service spin does not add any branches and continues to remote workspace services.

The target label is displayed by the target type:

- SSH:`user@host:port · /remote/workspace`
- WSL:`WSL · distro · user · /remote/workspace`

Document from 'SSH post "remote target / remote target", avoid WSL The scene saw the wrong description. MCP and Plugin The environmental alert continues to indicate that it is operating at the remote end of the environment after synchronization; WSL Down locally MCP Command or plugin dependent Windows-only Capability, status check, which is not available, does not allow silent filtering at the synchronous entrance level.

## Write Permission Precheck

Precheck for writing before sync starts by remote sync service:

- Skills: Inspection `~/.pixcode/skills`
- MCP: Inspection `~/.pixcode/cli`
- Plugins: Inspection `~/.pixcode/plugins` and `~/.pixcode/cli`

Pre-screening only `mkdir -p` Create, write to one of the price directories `.pixcode-sync-preflight-*` Temporary document deleted immediately. It doesn't. `chmod` / `chown`, avoid change WSL/SSH User has permission model. If the directory is occupied by other users, the target path is a file or the current remote user is unwriteable, UI displays errors and stops sync before exporting local resources.

Pre-screening is part of the synchronous life cycle. After clicking begins, it must be at the first remote end RPC Await, go ahead. `preflighting` Active status and use ref level in-flight Guard prevents quick and repeated clicks when fact state is not submitted. `preflighting` and `syncing` Both are prohibited from closing bullet windows; Restore after pre-screening failed `selection`, does not continue to export, import or start the plugin installation.

Precheck Remote RPC There must be a UI side with a boundary waiting, default 15 seconds. UI recovery after timeout `selection` Release. in-flight Can not open message Bottom RPC Do not advance this sync if you return late. The current service level does not cancel the token and the precheck only repeats the marker file writing and deletes, so this version ensures that the UI main process can be restored without introducing an extra remote runtime or a new cancellation channel.

## Web Remote Control Border

Sync entry only on the desktop `desktop-continuous` Shows the surface. Mobile Web Remotely Used shared-host attachment,`baseServices` represents the current Bridge host; When the current Bridge is itself WSL/SSH When you work space host, `local*SyncService` and `remote*SyncService` Could point to a host at the same remote end, which does not meet the syncable non-variant of " source as desktop local user directory and destining as current remote user directory ".

So the current version is `web-remote-replayable` Surface Hide Skills/MCP/Plugins Remote sync entrance, not separate for cell phone. Agent Runtime, local host or new remote session. If a subsequent product requires a cell phone end to support synchronization, it needs to inject the desktop locally via the already host attachment visible source and maintain that the destination is still the current remote workspace service.

## Authentication

- UI helper single-covered SSH, WSL Shows the sync entry, local and Docker does not show.
- UI helper to measure single coverage of Web remote surface hides the sync entry and avoids remote synchronisation to itself.
- Connect to Successful Directory Page Overwrite WSL Shows the sync down.
- Skill Synchronise Target Override WSL label.
- Service single-covered remote writing success and target path cannot be written.
- Synchronization of bullet window sheet coverage `preflighting` Close Protection & in-flight guard.
- Sync precheck helper single-covered timeout to avoid remote RPC Permanent Pending Locked Bullet Window.
- Implementation `pnpm typecheck` and `pnpm lint`.
