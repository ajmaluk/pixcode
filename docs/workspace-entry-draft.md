# Workspace / App Entry Draft State

## Feature Summary

| Field                 | Value                                                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change                | App cold start and workspace-level open entries no longer automatically select the last session, entering only an empty draft                            |
| User-visible surfaces | Desktop startup recovery, opening local/remote workspaces, sidebar workspace rows, system workspace focus                                                |
| Existing docs         | `docs/conversation-session-case-catalog.md` TSL, `docs/v4-refactor/06-ui.md`                                                                             |
| State owners          | Tab/workspace activation is held by the tab store; drafts/`activeTaskId` are held by workspace Zustand buckets; panes/groups are renderer-local UI state |
| Out of scope          | Explicit historical session clicks, notification/task deep links, session content recovery, CLI projection, mobile replayable gap/snapshot               |

## Clarification Log

| Round | Question                                                                                                             | User answer                                                                                                          | Boundary fixed                                                                                                                                                  | Follow-up needed |
| ----- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1     | Should opening a workspace or starting the app open a session by default?                                            | No, only draft state is needed                                                                                       | Workspace/app-level entries must keep `activeTaskId=null`                                                                                                       | no               |
| 2     | During workspace switching after successful remote connection, may the right side go blank before showing the draft? | No; the remote workspace must still activate, but the right side should enter a new conversation directly            | Remote tab activation and the target workspace's `startDraft` must belong to the same commit stage, with list refresh not interposed between them               | no               |
| 3     | When activating a disconnected remote workspace from the sidebar, what shows on the right during connection?         | Keep current right-side content during connection; switch to the remote new conversation only after connection ready | Must not activate a disconnected tab lacking `remoteSessionId` first; atomically commit tab + draft only after connection, identity, and services are ready     | no               |
| 4     | When opening a disconnected workspace from remote history entries, does success only update the tab?                 | No; consistent with sidebar reconnect, after ready it must enter the target workspace's new conversation             | History entries must pass a unified workspace activation callback; fixed order: complete tab → activate exact identity → `startDraft` → pinned/timeline refresh | no               |

## Boundary Decisions

### Default Local Project Invalidation (2026-09-15)

When the local project directory selected by startup recovery does not exist, is not a directory, or is inaccessible, enter the no-project draft under "Tasks" by default, without making the unavailable project the active workspace. Invalid project entries and historical tasks are retained; do not delete projects or create formal sessions. The draft uses the app-owned cwd returned by `fileService.ensureConversationWorkspace()`, owned as `projectId=null`, `activeTaskId=null`.

Recovery selection is still computed once by `restorePersistedRemoteWorkspaceSessions` and committed to TabStore:

```text
Main checks default local directory → unavailableWorkspacePath
Host resolves no-project cwd → Renderer computes recovery list and active index
  → first frame activates no-project workspace → existing primary draft / composer
  → active-first then backfills invalid entries, preserving user's current selection
```

This covers both new `lastActiveWorkspace` and old list recovery, with list order not affecting fallback selection. When no-project directory resolution fails, retain original error/read-only recovery capabilities, without impersonating invalid directories as sendable drafts. Valid local directories and explicit historical task navigation keep existing semantics; remote same paths do not use local unavailable markers. This change alters only desktop startup navigation, without changing Host/CLI state ownership, persistence schemas, mobile shared-host attachment, or `web-remote-replayable` recovery boundaries.

Verification: recovery-function unit tests cover new/old versions, ordering, active-first backfill, and new user selections; Desktop E2E after full restart asserts the no-project draft is inputtable, the invalid directory still does not exist, and input remains possible after refresh.

| Boundary                     | Decision                                                                                                                          | Includes                                                           | Excludes / prunes                                                                               | Source                |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- | --------------------- |
| App cold start               | Restore workspace tabs without restoring visible session owners                                                                   | Local, SSH/WSL/Docker tabs                                         | Do not delete historical sessions                                                               | user                  |
| Workspace-level entries      | Each explicit workspace open/activation enters draft                                                                              | Folder selection, workspace rows, system focus                     | Explicit session/task navigation                                                                | user                  |
| renderer reload              | Retain current session pane recovery                                                                                              | Same-renderer refresh, continued streaming during output           | App process cold start                                                                          | existing M3 contract  |
| First execution              | Create/bind sessions only on first send or commands that must attach to sessions                                                  | draft promotion                                                    | Hidden formal session creation at startup/open                                                  | conversation protocol |
| Multi-client                 | Workspace entry semantics consistent; delivery profiles unchanged                                                                 | desktop continuous, web remote replayable                          | relay/main holding session state                                                                | architecture          |
| Remote connection completion | Keep current right side before ready; after ready activate the remote tab and immediately switch that workspace's draft ownership | SSH/WSL/Docker/Server first connections and disconnected tab reuse | Activating `remote-waiting` tabs early; waiting for pinned/timeline refresh before `startDraft` | user                  |

## Domain Scope And State Owners

| Domain                        | Include?       | Authority / evidence                                                                      |
| ----------------------------- | -------------- | ----------------------------------------------------------------------------------------- |
| Conversation/session behavior | yes            | `activeTaskId`, draft DOM, first `createSession` command                                  |
| UI shell / persistence        | yes            | tab activation, pane layout, workbench group, last-session renderer storage               |
| Workspace identity            | yes            | `workspaceKey = workspaceIdentity?.trim() \|\| workspacePath`                             |
| Mobile replayable             | representative | Proves only that entries do not select sessions; does not change snapshot/gap/owner/lease |
| Provider/runtime/queue        | pruned         | Does not change existing behavior after first send                                        |

```text
app cold launch / open workspace
  -> activate exact workspaceKey
  -> deactivate visible workbench group + reset primary pane (desktop only)
  -> activeTaskId = null
  -> render draft

explicit session/task navigation
  -> activate exact workspaceKey
  -> activeTaskId = target sessionId
  -> optionally restore that session's workbench

draft first send
  -> createSession
  -> bind returned sessionId
  -> subscribe continuous | replayable according to trusted attachment

remote workspace selection / disconnected workspace reconnect
  -> keep current active workspace and conversation while connecting
  -> remote services + workspace identity ready
  -> activate/upsert exact remote workspace tab
  -> startDraft for the same workspaceKey in the same interaction stage
  -> render remote draft without an empty intermediate pane
  -> refresh pinned/timeline task lists as async follow-up
```

## Candidate Combinations And Pruning

| Candidate ID | State                                                                                            | Event                                                                                                                           | Expected effect                                                                                                                                                                                                     | Status   | Notes                                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| WED-01       | persisted workspace + last session                                                               | app cold launch                                                                                                                 | workspace visible, primary draft, no session selected                                                                                                                                                               | accepted | stale pane/group owner cannot override draft                                                                                          |
| WED-02       | workspace has historical sessions                                                                | workspace-level open/activate                                                                                                   | target workspace draft                                                                                                                                                                                              | accepted | exact identity bucket only                                                                                                            |
| WED-03       | historical session exists                                                                        | explicit session click/task deep link                                                                                           | open target session                                                                                                                                                                                                 | accepted | not a workspace-only entry                                                                                                            |
| WED-04       | session is running in current renderer                                                           | renderer reload                                                                                                                 | restore the selected session and continue projection                                                                                                                                                                | accepted | preserves M3 refresh continuity                                                                                                       |
| WED-05       | mobile remote attachment                                                                         | workspace-only switch                                                                                                           | draft without changing replayable recovery                                                                                                                                                                          | accepted | shared-host boundary unchanged                                                                                                        |
| WED-06       | Right side currently shows local or another workspace; target remote workspace not yet connected | Select a remote directory, click a disconnected sidebar workspace, or open a disconnected workspace from remote history entries | Keep current right side during connection; after services ready, first complete the tab, then activate the exact remote workspace and synchronously enter that workspace's draft before task-list refresh completes | accepted | Prohibit exposing `remote-waiting` active tabs; all three entries must reuse the same tab activation and draft owner commit semantics |
| WED-P01      | provider/model/theme/locale combinations                                                         | any WED entry                                                                                                                   | same navigation result                                                                                                                                                                                              | pruned   | these dimensions do not own selection                                                                                                 |
| WED-P02      | queue/goal/compact/fork/tool state                                                               | app/workspace entry                                                                                                             | historical session remains in history, not auto-selected                                                                                                                                                            | pruned   | no command is sent to that session                                                                                                    |

## Accepted Cases And Matrix Backfill

| Case ID | Setup                                                                                  | Action                                                        | Assertions                                                                                                                                                                       | Evidence                                             | E2E status   |
| ------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------ |
| TSL08   | persisted last-session/group/pane exists                                               | cold launch or workspace-only open                            | `activeTaskId=null`; one primary draft; no restored session subscription                                                                                                         | UI + renderer store + command trace                  | planned      |
| TSL09   | current renderer shows a running session                                               | reload renderer                                               | same session is rebound; projection continues                                                                                                                                    | UI + subscription/session id                         | planned      |
| TSL10   | draft or another workspace is visible                                                  | click a historical session                                    | target session opens; exact workspace identity selected                                                                                                                          | UI + renderer store                                  | planned      |
| TSL35   | local/other workspace conversation is visible; target remote workspace is disconnected | select a remote directory or click the disconnected workspace | current conversation remains mounted while connecting; after services become ready, exact remote tab and its primary draft become visible before pinned/timeline refresh settles | UI + tab/Zustand ordering + deferred connect/refresh | covered-unit |

E2E uses startup/navigation fixtures without provider requests; TSL08 must assert no `createSession` conversation command before first send. TSL09 continues using controlled streams to prove reload continuation, without conflating app cold start and renderer reload into the same equivalence class.
