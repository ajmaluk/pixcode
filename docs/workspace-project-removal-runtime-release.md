# Project deletion and app-exit Runtime reclamation

## Current acceptance contract (confirmed by the user on 2026-10-18)

Deleting a project soft-deletes the project container and removes the sidebar entry; session content and the execution directory are retained, and immediate release of that directory's Agent is not required. WRL01 first establishes a real session, and after deleting the project continues to check the original session content; after exiting the app, it waits for this run's Main/Host/Agent active processes to reach zero (excluding zombie records that have exited but have not yet been reclaimed by ChromeDriver), then renames and deletes the test directory in one go. Repeated renames, added delays, or ending the session early must not be used to convert directory occupancy into a pass.

Formal isolated replay must also register the post-first-send title bypass. Although the first round on 2026-10-19 passed the UI/exit assertions, packet capture still recorded a title request Missing Fixture; after supplementing this case's non-streaming title response, replay it, and do not count that round directly as formalization complete.

```text
Session established -> delete project container -> original session content still readable
                         -> exit app -> process-tree exit barrier -> directory rename/delete
```

The following is the historical design of the old "remove workspace" entry. That entry has been retired, and its requirements to stop tasks at deletion time and immediately reclaim the Agent are no longer used for WRL01. The Windows reserved device name rules are unrelated to this change and continue to be retained.

## Background

Windows treats a process's current working directory and open file handles as directory occupancy. After the user removes a project in the PixCode sidebar and exits the app, if that project's corresponding Agent, terminal, file watcher, or remote runtime has still not been released, the project directory may still be undeletable or unrenameable.

Another Windows compatibility risk is reserved device name files. Names such as `nul`, `con`, `aux`, `com1`, and `lpt1` are not ordinary file names in Windows Win32 path resolution; once such a file exists in a project, the user may later encounter "MS-DOS function invalid" when deleting or renaming the project directory in Explorer or ordinary PowerShell commands.

## Problem

"Remove project" is a workspace lifecycle action, not just UI entry removal. The old behavior only closed the tab and invalidated the task cache:

```text
Click sidebar project remove
  -> closeTab(tab.id)
  -> invalidateTaskQueryCacheByScopes(...)
```

This makes the project disappear from the sidebar, but does not guarantee that the host's warmed Agent or runtime for that workspace is released. `useWorkspaceShellLifecycle` only best-effort reclaims unused warmed state when the App workspace component unmounts, and cannot cover the entry of directly removing a project from the sidebar.

The old behavior also did not prompt before removal that the workspace still had running chats/runtimes. The user might unknowingly remove a conversation still in `creating`, `restoring`, or `streaming`.

## Target behavior

When removing a project from the sidebar, running chats/runtimes must first be checked, then workspace runtime release triggered:

```text
Click sidebar project remove
  -> read current workspace task runtime status
  -> if a creating/restoring/streaming task or draft runtime exists
       -> show confirmation: removal will stop this project's running conversations/Agent
       -> user cancels: do not remove
       -> user confirms: continue
  -> closeTab(tab.id)
  -> pixcodeTaskService.releaseWorkspacePreparation({ workspacePath, workspaceIdentity?, provider })
       -> pixcodeAgentService.disposeWorkspace(...)
       -> pixcodeAgentProcessManager.disposeWorkspace(...)
       -> Windows taskkill /T /F cleans up the Agent subprocess tree
  -> invalidateTaskQueryCacheByScopes(...)
  -> asynchronously lightweight-scan for Windows reserved device name files and prompt the risk
```

Constraints:

- The running chat/runtime check reads only PixCode's current workspace UI/runtime state, does not scan the disk, and may synchronously block removal.
- When there is a running chat/runtime, removal may continue only after user confirmation.
- Runtime release is best-effort and does not block UI project removal.
- `workspaceIdentity` must be passed, avoiding confusion between a remote workspace and a local workspace at the same path.
- Release failure only logs; it must not bring an already-removed project back into view.
- Task history is neither archived nor deleted; removing a project removes only the entry and runtime occupancy.
- The Windows reserved device name check is not a diagnosis of user system deletion failures, nor a promise that the project is definitely deletable; it only gives lightweight risk prompts for common project files PixCode/Agent may reach.
- The Windows reserved device name check runs asynchronously and does not block project removal from the sidebar.
- By default it skips high-cost, low-relevance directories such as `.git`, `node_modules`, `dist`, `build`, `.next`, `out`, `coverage`, `.cache`, `.turbo`, and `.vite`.
- The Windows reserved device name check needs a limit; finding the first few risk paths is enough to prompt, and scan failure only logs.
- The realtime boundaries of desktop `desktop-continuous` and mobile remote control `web-remote-replayable` are unchanged; this fix only calls the existing workspace-scoped release API and adds no replay/snapshot behavior.

## Windows reserved device name rules

Risk judgment is executed per path segment:

```text
File name segment
  -> strip trailing spaces and dots
  -> take the basename before the extension
  -> convert to uppercase
  -> match reserved device names
```

First version coverage:

```text
CON
PRN
AUX
NUL
COM1 ~ COM9
LPT1 ~ LPT9
```

Example risk files:

```text
nul
NUL
nul.txt
con.md
aux.log
COM1.json
LPT1.tmp
```

## Acceptance

- Clicking remove on a local workspace calls `releaseWorkspacePreparation({ workspacePath, provider })`.
- Clicking remove on a remote workspace calls `releaseWorkspacePreparation({ workspacePath, workspaceIdentity, provider })`.
- When release fails, the project is still removed from the sidebar, and the error is recorded through the UI logger.
- When the workspace has a running task/draft runtime, clicking remove first shows a confirmation.
- When the user cancels the running confirmation, the tab is not closed, the runtime is not released, and the task cache is not invalidated.
- When the user confirms the running confirmation, tab closing, runtime release, and task cache invalidation continue.
- When Windows reserved device name files such as `nul` / `con.md` / `COM1.json` are asynchronously discovered after removal, the risk is prompted through a toast.
- The Windows reserved device name scan skips high-cost directories by default, and failure does not affect the removal flow.

2026-10-18 WRL01 runtime evidence: after the window, Host, and Agent had exited, Main was `Z <defunct>` in `ps` until ChromeDriver deleted the session and reclaimed the PID. It no longer holds directory handles and must not be counted as the app still running via `kill(pid, 0)`. E2E confirms no active members from the actual process list, then renames and deletes the directory in one go; it does not DELETE the session early or force-kill the app as exit evidence.

WRL01 re-verification: `pending-promotion-contract-release-state-1-1-20261016-02001f1247` 1/1 PASS. Real first send, original session readable after project soft deletion, no active processes, and one rename and delete all passed; this is macOS evidence, and Windows directory handle behavior still needs native Windows verification.
