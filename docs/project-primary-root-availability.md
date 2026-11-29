# Sidebar and Session Notices When a Project Directory Becomes Invalid

## Behavior

When a project's configured primary directory is deleted, moved, or becomes a regular file, the project title retains a grayed-out hint but can still be expanded/collapsed with mouse, keyboard, and touch to view existing tasks and historical messages; the inline "New Task" and "View Files" buttons show a disabled state and cannot create drafts or open the file tree. Only the two buttons show a hover hint: **This project's primary folder has been deleted or moved**; hovering or focusing the project row and title does not show a directory-invalid hint. New Task in the context menu and all "View Files" entries are likewise disabled. Single-root direct entries and multi-root directory menus use the same rules; when the primary directory is invalid, even if additional directories still exist, the file tree cannot be opened from the project.

The project remains in the sidebar, unread dots are retained, and edit/delete/pin entries remain available so the user can edit the source folder. Missing additional directories do not disable the project; zero-root projects can still create new tasks, with the Host assigning a default directory by existing rules. Existing tasks' cwd, ownership, body, and startup recovery policies do not change due to this feature.

Top "New Task" and Cmd/Ctrl+N continue to inherit the current session's or draft's project. When the Host rejects creation, the shared new-task entry directly shows the localized reason through the existing toast: missing directory shows "This project's primary folder has been deleted or moved", inaccessible shows "Cannot access this project's primary folder". Retain the original task, draft, and project ownership, without recreating the directory or automatically creating an uncategorized task. Repeated actions still give feedback; after the directory recovers, retry follows the original creation flow. Desktop and mobile shared-host share this rule.

Error feedback follows the new request's `isCurrent()` check; requests already switched to another task or superseded by subsequent navigation do not show late errors. Callers explicitly providing `onError` remain responsible for their own error display, avoiding duplicate hints. The root cause was that the original failure branch only wrote to `workspaceActionError`, which no one displayed; the fix gives feedback at the action failure exit without adding state or effects.

Error text reads both native `Error` and the `message` of plain objects returned by the mobile bridge. Native menu subscriptions follow new-callback updates, so after language switching, shortcuts and buttons show the same language.

```text
Top new / shortcut -> inherit current project -> Host prepareSession
  ├─ success -> original draft navigation
  └─ failure -> request still valid -> caller onError / shared toast
                      -> retain current page and project ownership
```

## Input Area Notice for Read-Only Sessions

After a local workspace directory becomes invalid, old sessions remain read-only by existing rules and cannot continue input. When opening that historical session, the bottom area where the original input box was continuously shows the existing internationalized copy:

> The workspace directory does not exist or cannot be accessed; currently only history can be viewed. Restore that directory and restart PixCode to continue using it.

The notice reuses the session's bottom dock, with the same column width as the body and automatic wrapping on narrow screens; it uses theme semantic colors and `role="status"`. The notice has no input, send, close, retry, or relocate buttons. Normal sessions, startup no-project drafts, and subagent observation views without a workspace-invalid reason do not show this notice.

Read-only state still belongs to the existing workspace tab owner; the Shell passes the already-localized `workspaceReadOnlyReason` to the corresponding workspace's pane; cross-workspace split screens do not inherit other workspaces' reasons. The component adds no directory probing, state copies, or recovery side effects. Desktop Workbench and mobile single pane share notice rendering, but this feature adds no mobile or remote directory-invalid determination.

```text
Original startup directory check -> tab.availability -> App.workspaceReadOnlyReason
  -> corresponding workspace's SessionPane bottom dock shows reason, composer still not mounted
Directory restored and full restart -> original startup check confirms available -> notice disappears, composer restored
```

Modifying project roots does not migrate old session cwd; after directory recovery, merely refreshing the sidebar does not lift existing tabs' read-only state. The above behavior is unrelated to this notice and continues to follow original rules.

## State and Ownership

```text
Project list first read / project change / window focus
  -> owning Host ProjectService reads project snapshot
  -> deduplicate by primary directory, async stat (same path reuses unreturned stat; 30 seconds unreturned treated as unavailable)
  -> VirtualProject.primaryRootStatus read-only projection
  -> sidebar accepts latest request result
      available / no field -> normal entries
      missing            -> title grayed but expandable; prohibit new/view files + deleted-or-moved hint
      unavailable        -> title grayed but expandable; prohibit new/view files + cannot-access hint

Title expand -> original collapse preference owner -> original task rows and historical message reading (does not depend on primary directory existence)
New request -> same Host prepareSession rechecks primary directory -> only returns cwd when available
```

- `primaryRootStatus` is an optional `available | missing | unavailable`, derived in real time by the directory's owning Host, without writing SQLite/settings/remote entry caches and without introducing migrations. When an old Server does not return this field, retain old behavior.
- `ENOENT`, `ENOTDIR`, and paths existing but not directories are treated as missing; other stat failures are unavailable, without misreporting directory deletion.
- Primary directory stat may never return (e.g., macOS waiting for folder access authorization, network drives unresponsive) and cannot be cancelled (2026-10-24, ZCT-2113660144497782784: previously readTree/prepareSession waited indefinitely, the sidebar stayed "connecting", new tasks kept spinning, each refresh occupied another libuv thread, and after 4, all Host file operations stopped returning). When the previous stat on the same path has not returned, reuse it without re-issuing; if still unreturned 30 seconds after first issuance, return as unavailable, and subsequent reads immediately get unavailable. After that stat returns, delete the record and recheck on next read; only in-flight calls are reused, results are not cached.
- Zero-root projects without a primary directory are not marked missing; when a configured primary directory is invalid, do not re-mkdir the original path, switch to additional directories, or fall back to global tasks.
- Recheck on each readTree/readProjects, without permanent caching or polling. After directory recovery or primary directory editing, entries recover on next refresh. The UI refreshes on focus, using request sequence numbers to discard late responses.
- prepareSession rechecks before returning cwd, rejecting invalidation between refresh and click; failure does not change project roots or existing tasks. File system changes after the final check are still reported by the actual execution entry.
- Remote directories are checked only by existing remote Host attachments, without stat-ing remote paths locally or creating connections/Hosts/Agents. Mobile shared-host reads the same state, and desktop continuous and mobile replayable message stream boundaries remain unchanged.
- In light and dark themes, titles retain the original weakening degree without setting directory-invalid disabled/aria-disabled; buttons themselves take keyboard focus, avoiding duplicate focus. New and View Files buttons retain disabled semantics. Remote Host offline still obeys the original non-expandable constraint.
- Primary directory existence limits new tasks and viewing files; collapse state remains held by the original sidebar preference owner, and invalidation/recovery does not force collapse. Historical clicks reuse the original task selection/read-only recovery chain, without modifying cwd or recreating directories for read-only browsing.

## Acceptance

1. After moving away the primary directory of single/dual-root projects: title grayed but expandable/collapsible and opens real historical messages, inline/context-menu new and view files disabled with accurate hints; even when additional directories remain, the file tree cannot be opened or new tasks created, and edit entries are available.
2. After moving the directory back, focus refresh recovers; missing additional directories only and empty projects do not trigger primary-directory disabling.
   VP-ROOT-03: After moving the directory away, both top new and shortcuts show localized toasts, current history or drafts unchanged and the old directory not recreated; repeated actions still hint, and after directory recovery both entries create normally. Desktop and mobile both cover Chinese/English and light/dark themes; mobile candidate `manual-review/pending/conversation-session-new-task-missing-root-mobile.test.ts` verifies new-failure hints, draft retention, and recovery through the real shared-host chain.
3. Real Host unit tests verify missing/regular file/recovery, prepareSession recheck with no side effects; remote routing does not probe paths locally.
4. Pending E2E `conversation-session-project-missing-primary-root.test.ts` covers real directory move-away/recovery, window refresh, hover, context menus, light/dark themes, and narrow layouts; narrow layouts do not equal actual mobile shared-host verification.
5. When primary directory stat does not return: real Host unit tests verify readTree returns unavailable at deadline, then returns immediately afterward, issues stat only once, prepareSession rejects with no side effects, and recovers after stat returns; pending SSH E2E `conversation-session-remote-workspace-folder-thread-exhaustion-ssh.test.ts` verifies the remote sidebar shows cannot-access, new is disabled, and other projects on the same device open normally.
6. VP-ROOT-02: When the real directory exists, history and input box are normal; after fully quitting and moving the directory away, restart and open the same history, the bottom shows the above notice with no input box/send button, history retained and the original directory not recreated; after restoring the directory and restarting, the notice disappears and the input box recovers. Covers PixCode Light / PixCode Dark, Chinese/English, 1200px / 390px layouts; at 390px, after collapsing the desktop sidebar, verify notice wrapping, not counted as an actual mobile shared-host chain. Candidate case: `packages/desktop/test/e2e/conversation-session/projects/manual-review/pending/conversation-session-workspace-readonly-notice.test.ts`.
