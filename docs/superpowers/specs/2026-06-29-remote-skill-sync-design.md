# SSH Remote Skills Sync Design

> ** Superseded (2026-10, 14 votes)**: skills synchronized[Data Synchronization Specifications](../../remote/data-sync.md). The "UI Design" "service boundary" "data stream" and the "conflict strategy for skipping by the same name" have been replaced: the old skills synchronized bullet windows, and the old skills have been replaced. `listRemoteUserSkillStatuses` The entry logic of the old method and the Header/ Sidebar / Setup Page / Connection Wizard has been removed, and 6 entry points have been used to open the data synchronised window (SSH, WSL, Docker's remote tab is displayed. Skill sources and motivations for weighting rules, chain and size limits can still be used as background references, based on data synchronization specifications.

## Background

PixCode is currently read on the running time file system. Local workspace to read the user and project levels SSH / Docker / WSL Remote workspace to read skills in remote filesystems. Remote workspace can use skills, but only if there's already a match on the remote machine. `SKILL.md` Table of contents.

Existing `SettingsSyncService` The solution is "from the outside" during the same running time Agent Import to PixCode"The problem is, we can't cross our own directory. SSH Write to a remote end. Existing remote interconnection layer internal `IRemoteBackend.upload()`but `RemoteConnection` Only upper-level exposure `services`, the generic upload capability should not be exposed directly to the renderer for the skills.

## Objective

- Allow users to connect in already SSH Synchronise your own user-level skills in a remote workspace SSH Remote User Level of Host `~/.pixcode/skills`.
- This machine must synchronize the candidate with the local user level skills found semantics: includes `~/.pixcode/skills` contains compatible directories `~/.agents/skills`;♪ When ♪ `.agents` The same name of the skill has been used `.pixcode` By directory name, skill name or `SKILL.md` Show only real path overwrite `.pixcode` Version. Candidates are found to need to be back-to-back to support the group directory and follow the directory ' s soft chain; Writes normal directory contents while synchronizing to a remote end, and does not create a soft chain at a remote end.
- Supports item-by-item and full selection.
- A remote has already existed with the same name skill by default and does not overwrite.
- Displays the results of synced / skinped / failed after synchronizing and refreshs the list of remote skills.
- The UI entrance clearly indicates that the current action target is "This" SSH Host, to avoid the user being mistaken for being a global setting.
- Keep workspace `workspaceIdentity` / `remoteSessionId` The route is the boundary and the remote request is not misdirected to the service.

## Non-target

- The first version does not support overwhelming the remote same name skill.
- The first edition does not place the skills sync entry on the right-key menu of the task; Skills sync is a host / workspace level action, not a task level action.
- First edition does not support unconnected SSH (a) One-key synchronization of historical entries; History Item Synchronization needs to be created on an interim basis SSH Session, follow-up and individual design.
- First Edit Unsync plugin-managed / system skills, and does not synchronize the installation of this plug-in to a remote end.
- The first version does not default to the remote project directory `.pixcode/skills`.
- Do not add a common remote file to write API.

## UI Design

Add a reused bullet window `RemoteSkillSyncDialog` All entrances open the same bullet window.

The entry points are divided into three categories, according to priority:

1. Remote workspace header / Overflow Menu main entrance: `synchronous Skill`. Left, workspace. `...` The menu also provides an entry with the same name, which allows users to direct the current item from the list SSH Workspace operation. Only the current workspace is connected to both entrances SSH Displays when remote is displayed.
2. `Settings > Skills` Management portal: `synchronous Skill`. Only recent or current workspace is connected SSH Displays when remote is displayed. The top of the section needs to show the current context, e. g. `SSH user@host · /home/dev/project`, make it clear that the current list and sync target belong to the remote context.
3. SSH Auxiliary entrance connecting to the bullet window: only SSH Connected and entered the selected remote directory / Showed after connected phase `synchronous Skill`. Do not place it next to the login parameter form.

`SettingsPage` Current is "Global Shell setup + Part" workspace-scoped Mixed form for section: `PluginsSection`,`CommandsSection`,`SubagentsSection` Received `activeWorkspacePath` / `activeWorkspaceIdentity`,`SkillsSection` It also needs to be changed to visible reception. `workspacePath`,`workspaceIdentity`,`remoteSessionId`,`remoteTarget`, avoid reading tab store secretly inside the settings page, resulting in a context that is not clear.

The contents of the bullet window:

- Top display target SSH Host and remote user-level target directory.
- A compact sighs risk alert icon is displayed on the right side of the title, using the existing tooltip component to load the description. The reminder needs clarification: Synchronization moves local Skills to remote hosts, but does not guarantee that all data- and system-dependent environments are available; If due to a remote system environment, lack of access or dependence Skill Not available, the user needs to manually install or replace the dependency on the remote server. This is a global synchronized risk statement, which does not occupy the list space, and does not affect a narrow-screen line-to-screen break. Tooltip does not automatically display it, only when the mouse covers the icon.
- list, each row contains name, description, source path, and synchronization status. Describes the default closeup as a line, and expands/ closes the control in the same line of the skill name and uses the icon button; Click on the card's main area toggle, click on checkbox, name label, or spread button to not trigger a row double switch. User-level candidate sources are aligned with the "Personal" skills in the local settings page and should not be scanned only `~/.pixcode/skills` And it's missing. `~/.agents/skills`, group directory or directory soft chain.
- Target line to the right. `Show that the remote end already exists` Checkbox as a filter, with the same line display as the target host information, with a narrow screen automatic line break; Default tick to maintain existing visibility. Uncheck Only Hide `remoteStatus.exists === true` , does not re-request services, does not change the remote status determination. If there are no visible entries after filtering, displays the "Skills currently exist only at a remote level" empty and suggests that you can recheck. The window is kept at the same height before and after the screening, and changes occur only in the internal list scroll area, avoiding the explosion of the window size due to the number of visible rows.
- Provide individual `Select all` checkbox; Unselected/ semi-select/ Full Selection corresponds to the unselected, partially selected, and all remote missing items selected. Uncheck this checkbox will empty the current selection.
- Default check for missing remote skills, which already exists, does not tick and mark as " Existing, Skip " by default. When the filter hides an existing item, the bottom count and the full selection remain only based on the missing item of the synchronous remote end, which cannot be synchronized.
- Submit button to show the selected number.
- Displays the synced/ sskiped / failed details of the completed page.

## Service boundaries

Add a restricted skills sync service instead of exposing a common file to write:

- On-side capability: A list of synchronised local user-level skills and a limited archive for selecting skills. Element logic needs to be overwritten `~/.pixcode/skills` and `~/.agents/skills`, and repeats the local user level to the semantic, which contains the group directory and the directory soft chain.
- Remote capabilities: accept archive, import to remote `~/.pixcode/skills`, skips when the same name directory exists.

Suggested new `ISkillSyncService`, register to local host and remote pixcode-server services. Reader access via existing service route:

- Candidates for reading: Use `useBaseWorkspaceServices()` Get this machine base services.
- Remote state and import: use the current SSH Workspace's remote services, depend. `remoteSessionId` / `workspaceIdentity` Parsing, do not retreat to this service.
- When desktop renderer merges remote workspaces services,`skillSyncService` I have to. `skillsService` The same covers as remote service; Otherwise set the page / header entry will write the import back to the machine `~/.pixcode/skills`, but UI still shows that remote sync works.
- Desktop host's `init-remote` Also register remote when directly exposed to remote connections `skillSyncService`; Otherwise, renderer request `skill-sync` Channel will wait for registration on the host side `Channel name 'skill-sync' timed out after 1000ms` Failure.
- Far `pixcode-server.cjs` The version number may be consistent with the machine, but the base content is still the old development package; SSH Connection deployment check requires detection of the deployment of a server bookle `skill-sync` Channel, refresh the master server when it's missing.

The service methodology recommends that:

- `listSyncCandidates({ workspacePath?, workspaceIdentity? })`
  - Lists the user-level skills when this is called.
  - Query for remote calls `~/.pixcode/skills` The same name exists.
- `exportSkills({ skillIds })`
  - Return to the manifest tar.gz Binary archive.
  - Allows the export of discovered user-level skill directories only.
- `importSkillsArchive({ archive, overwrite: false })`
  - Unpack to remote user level `~/.pixcode/skills`.
  - `overwrite` First Edit Fixed to `false`.
  - Returns the results of each skilled/ sskiped/ failed.

Archive import must be made by making a path security check:

- Reject absolute paths, `..` Path crossing, backslash path, soft chain, special device file.
- Only write to the skill subdirectories under the root directory is allowed.
- Every skill must contain `SKILL.md`.
- This directory is only linked to the export entry and is quoted as a normal directory content; The inclusion of soft chains or special documents in the archives is still not permitted.

## Data stream

1. User from SSH Workspace header, Settings Skills or SSH Connect the bullet window to open the synchronized bullet window.
2. Blast windows get this machine skills through base servicees.
3. Blast windows get the name of the skill at a remote end through remote servicees.
4. UI defaults to tick remote missing entries, and the user can manually adjust or select all missing entries.
5. Submits the local service generation archive, and the remote service import archive.
6. Remote service values conflict by skill name/ directory name, and the same name skips.
7. UI Show results, refresh remotes `ISkillsService.list()`, and triggers a remote drain session of the Skill contact invalidation.

## Remote & Local Compatibility

- Local workspace does not show remote sync entry.
- SSH Displays the portal for remote workspace.
- Docker / WSL Remote workspace does not show the entry on the first page, avoiding the "%1"SSH Host Synchronization' symmetry extends to different transmission targets.
- Web phone remote control does not add independent remote runtime. Remote workspace host, remote services should continue shared-host attachment; The first edition of the HotSync entry can be shown only at the desktop end.
- Search for all workspace levels `workspaceIdentity?.trim() || workspacePath` Path reading and writing is still actual `workspacePath`.

## Error Handling

- Long-range break-up: the bullet window shows the link broken and the submission is prohibited.
- No current user level skills: Show empty state, do not show submission buttons.
- Partially failed: preserves the successful result, the failure item displays the cause of the error and allows the user to reopen the bullet window and try again.
- Archive is too big: service-end returns a clear error. First edition realization should set a single sync size cap to avoid passing RPC Transmits too large a directory.
- Insufficient permissions: remote service returns cannot be created or written `~/.pixcode/skills` , and alerts the user to check remote user privileges.

## Test and Validation

- Unit testing:
  - Organisation `~/.pixcode/skills` and `~/.agents/skills` , and excludes plugin / system skills.
  - `.agents/skills` Medium by `.pixcode/skills` By directory name, skill name or `SKILL.md` Candidates for genuine path overwrite do not recur.
  - User-level skill under group directories can be synchronized to the same relative directory at the remote end.
  - The user-level skill can be synchronized to a remote general directory in the form of a soft-chained directory.
  - Export archive contains only selected user files.
  - Skips the same name skill as the import, without overwriteing the original directory.
  - Import denied path travel, absolute path, soft chain and missing `SKILL.md` the archive.
- UI test:
  - Local workspace does not show the sync entry.
  - SSH Displays the sync entry.
  - `Settings > Skills` Yes. SSH Displays context and sync buttons under remote context.
  - Blast windows support item-by-item selection, selection of missing items, presentation of completed results.
- Integrated validation:
  - Yes. SSH Synchronise a local skill in remote workspace after a remote `ISkillsService.list()` Can you see that skill.
  - There's already a remote end of the same name skill that's been jumped.
  - New or restored draft session after sync can see refreshed skills context.
- The warehouse must run:
  - `pnpm typecheck`
  - `pnpm lint`

## Risk

- RPC Binary transfers are suitable for smaller to medium skill directories. If the user skill contains a large asset, the first-size limit will prevent synchronization, which can then be changed to a host temporary file + backend upload.
- Settings Page mixes the global and workspace scopeed section, and the current remote context must be specified on UI, otherwise the user can easily misinterpret the sync target.
- Skill name conflict strategy with directory name needs to remain stable. The first version is based on the existence of a remote target directory and the actual directory name is displayed in the result.
