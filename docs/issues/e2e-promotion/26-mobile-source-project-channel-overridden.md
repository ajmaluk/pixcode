# The project channel in the remote working area of the mobile phone is still being replaced with the service.

Status: ready-for-human

## 2026-11: Revert object description

Prepare for current project A, B, and the same SSH far-end projects C, D; Add C only to the window. Cellular Sidebar Display A/B/C Do not show D is normal behavior. Test to pass the current working area after clicking on a new task C `projectService.readProjects()` Read Source Directory: Expected C/D Actual A/B/Default item. Assign a remote end to the same service visible hostId Read later C/D, so this is not a sidebar visibility requirement, nor is there a lack of remote data. What's the step? E2E (b) Interface level checks, which cannot be repeated by looking at the sidebars only with the naked eye; File/session reference etc. downstream UI has not yet been itemized.

## Recurrence and evidence

`conversation-session-web-remote-project-directory.test.ts` Getting real on a cell phone page from a local project SSH Read the current remote service after the project `projectService.readProjects()`. Only the source project is expected to return, including the remote items that are not added to the window sidebar; Actual return to the current project does not contain the expected remote ID.

2026-11-10 `local-docker-20261110112023-af88b8` For the first time. And then stop the others. GUI Test, run in a single window `local-docker-20261110113745-3e7147` Again. The latter. `MRO02-directory.json` I'm sorry. `wide-source-projection` Records:

- `plain` is the ID of the project, the project and the default project, and `wide-local` This machine is the same.
- The same service is visible into the remote `hostId` I don't know.`explicit` Returns two remote items that have been added and hidden.
- Therefore, remote data exist; It's not the problem. SSH Environment, data not created or parallel window interference.

## Reasons and borders

`packages/desktop/src/host/index.ts` Yes. `web-remote-replayable` . Remote attachment `IProjectService` Overwrite As `activeServices` It's on-line project service. The current realization has been fully released. `WindowProject` Channel groups, for sidebars; `RemoteServicesAccessor` and `windowHostAttachmentRpcPolicy` It was also agreed that the original project channel would retain the source synonym. The old cover has remixed the two interfaces and the default query has fallen to the hangar.

```mermaid
flowchart LR
  A[mobile phone remote projectService] --> B[old attachment override]
  B --> C [default query for native project services]
  C --> D[return to local project]
  A -. Diagnostic query for explicit hostId.-> E[Remote Source Project]
  F[WindowProject channel group] --> C
```

Fixes should check and remove old overlays that duplicate the new window channel group and keep the source semantics of the project separated from those of the window sidebar. The user ' s current request is pending and has not yet been implemented. (b) Retain the original assertion and pending; The interim diagnostic code was removed. The acceptance and inspection required the re-completion of all subsequent steps for wide-screen switching, refreshing, project renewal, concealment of project isolation and return to the machine.
