# Conversation Session Recovery And Isolation Decision Worksheet

Goal: break the 21 storage, lifecycle, external workspace change, and cross-session isolation cases (`D01-D05`, `L01-L08`, `W01-W05`, `X01-X03`) into product contracts that can be confirmed, written back, and automated. This document organizes only the decision and verification surfaces; it does not decide the final behavior for the product.

Related documents:

- Environment fault catalog: [conversation-session-environment-fault-catalog.md](./conversation-session-environment-fault-catalog.md)
- Decision backlog: [conversation-session-decision-backlog.md](./conversation-session-decision-backlog.md)
- FS fault injection protocol: [e2e-fs-fault-injection.md](./e2e-fs-fault-injection.md)
- Workspace remote architecture: [web-remote-control/web-remote-control-architecture.md](../web-remote-control/web-remote-control-architecture.md)
- Task realtime sync: [web-remote-control/task-realtime-sync.md](../web-remote-control/task-realtime-sync.md)

## Current infrastructure boundaries

| Capabilities                       | Coverable cases                                                                                                                     |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `PIXCODE_E2E_FS_FAULTS`            | session DB writing, workspace parent directory creation/non-atomic writing/deletion, settings/provider saving, log/artifact writing |
| SQLite fault injection             | `ENOSPC/EACCES/open_failed` of DB open, migration, history write                                                                    |
| replay/capture network artifact    | Life cycle or whether model requests, SSE requests, and compact requests continue before and after disconnection                    |
| renderer store helpers             | task runtime, queue, permission request, workspace init state, activeInputId                                                        |
| task realtime bus / host exit logs | host crash, remote disconnect, owner command failure, snapshot invalidation                                                         |
| multi-session E2E base path        | A/B/C session concurrency, inactive stream does not cover the forward assertion of active session                                   |

What has not yet been defined is the product caliber: what the user ultimately sees, whether to keep the queue, whether to automatically resume, whether to allow continued operation, and whether desktop continuous and mobile replayable have the same caliber.

## Current statistics

| Indicators                            | Quantity |
| ------------------------------------- | -------: |
| Recovery/Isolation cases              |       21 |
| Recovery/Isolation protocol questions |       21 |
| answered                              |        0 |
| unanswered                            |       21 |

## General decision dimensions

| Dimensions              | Must confirm                                                                                                                |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| User visible status     | How to use inline error, toast, task list badge, workspace banner, read-only mode, and settings page errors respectively    |
| Running state           | Whether the current turn continues, fails, interrupted, notReady, or only records warn                                      |
| queue / draft           | queue, composer draft, pendingAction, pending permission whether to retain                                                  |
| Recovery strategy       | Automatic recovery after reload/relaunch/reconnect, display recovery failure, or require the user to manually retry         |
| Operation capabilities  | Whether continue sending, retry, edit, fork, compact, stop, and setting save are available                                  |
| Persistence             | How to deal with user/assistant/timeline/error that has been displayed but not written to disk                              |
| Multi-terminal boundary | Whether desktop continuous and mobile replayable have the same caliber; whether workspaceIdentity needs to be distinguished |

## P1/P2 protocol question index

This table is the case-level protocol surface read by the audit script. `Status=unanswered` means the fault case still cannot be written back as `accepted`, and stable E2E assertions cannot be written either; in that case `Product Conclusion` must remain `To be confirmed`. After product confirmation, first write the explicit product conclusion, then change the corresponding row to `answered`, and finally write back to the fault catalog / coverage matrix.

| Question | Case | Status     | Product Conclusion | Confirmation Required                                                                                                                                                 | Verification Keywords                                                                | Write-back Goal               |
| -------- | ---- | ---------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------- |
| D01.1    | D01  | unanswered | To be confirmed    | UI alarm, memory state, queue, relaunch semantics after session history is written to ENOSPC                                                                          | sqliteRun fault, DB, queue, relaunch                                                 | fault D01, fault coverage D01 |
| D02.1    | D02  | unanswered | To be confirmed    | tool tool block after failure to write workspace file, assistant follow-up, current round status, retry entry                                                         | workspace parent directory creation/non-atomic write fault, tool block, file content | fault D02, fault coverage D02 |
| D03.1    | D03  | unanswered | To be confirmed    | provider/settings form error after failed save, input retention, configuration rollback, sending blocking                                                             | settings/provider fault, form state, config file                                     | fault D03, fault coverage D03 |
| D04.1    | D04  | unanswered | To be confirmed    | Bad DB/snapshot Whether to skip, quarantine backup, block entry or display recovery errors when initiating recovery                                                   | corrupt DB, workspace init, restore UI                                               | fault D04, fault coverage D04 |
| D05.1    | D05  | unanswered | To be confirmed    | Whether the log/artifact writing failure is visible to the user, whether the main process continues, whether the truncation fallback is accepted                      | log fault, artifact fallback, warn                                                   | fault D05, fault coverage D05 |
| L01.1    | L01  | unanswered | To be confirmed    | Switch to other apps/agent/SSE after minimizing, whether to continue, return to the front desk to follow the stream and prompt unread                                 | background, foreground, stream, draft                                                | fault L01, fault coverage L01 |
| L02.1    | L02  | unanswered | To be confirmed    | close/hide window time host/agent Whether to continue, how to restore by reopening the window, and how to deal with platform differences                              | window close,host lifecycle,task restore                                             | fault L02,fault coverage L02  |
| L03.1    | L03  | unanswered | To be confirmed    | running turn after quit/relaunch is interrupted/failed/notReady/replay resume, how to resume queue                                                                    | app quit, snapshot, queue, timeline                                                  | fault L03, fault coverage L03 |
| L04.1    | L04  | unanswered | To be confirmed    | How to recover continuous link, queue, activeInputId after renderer reload/crash                                                                                      | renderer reload, store rehydrate, snapshot                                           | fault L04, fault coverage L04 |
| L05.1    | L05  | unanswered | To be confirmed    | Whether the host process will be automatically rebuilt after a crash, how to handle the UI status and pending permission/queue                                        | kill host, owner lost, workspace notReady                                            | fault L05, fault coverage L05 |
| L06.1    | L06  | unanswered | To be confirmed    | Error code after agent process crash/exit, automatic restart, current round and queue retention                                                                       | kill agent, PROCESS_EXIT, queue                                                      | fault L06, fault coverage L06 |
| L07.1    | L07  | unanswered | To be confirmed    | Continue to wait after sleep/wake, automatically fail, automatically reconnect or prompt manual recovery, timeout threshold                                           | sleep/stall simulation, transport close                                              | fault L07, fault coverage L07 |
| L08.1    | L08  | unanswered | To be confirmed    | How to restore marker, pendingAction, and queue after the app exits during compacting                                                                                 | compact quit, marker, pendingAction                                                  | fault L08, fault coverage L08 |
| W01.1    | W01  | unanswered | To be confirmed    | workspace missing, history, file tree, tool call is read-only/locked/allowed to fail                                                                                  | workspace missing, composer, file tree                                               | fault W01, fault coverage W01 |
| W02.1    | W02  | unanswered | To be confirmed    | tool error after external changes to the target file during tool reading and writing, whether the assistant knows the failure, whether to reread/retry with one click | stale write, not_found, assistant                                                    | fault W02, fault coverage W02 |
| W03.1    | W03  | unanswered | To be confirmed    | Whether the UI automatically detects git repo missing or dirty state changes, and whether the agent refreshes git context in the next round                           | git capability, action menu, env context                                             | fault W03, fault coverage W03 |
| W04.1    | W04  | unanswered | To be confirmed    | How to display, reconnect, and retain desktop continuous and mobile replayable after remote disconnect respectively pending                                           | remote disconnect, clientMode, workspaceIdentity                                     | fault W04, fault coverage W04 |
| W05.1    | W05  | unanswered | To be confirmed    | pending permission retained when switching/closing/disconnected, expired, automatically rejected or bound active session                                              | permission queue, task store, response routing                                       | fault W05, fault coverage W05 |
| X01.1    | X01  | unanswered | To be confirmed    | A When the background master request fails B Is it completely indifferent? Is it global? toast,A item How to mark                                                     | inactive failure,active DOM,task list badge                                          | fault X01,fault coverage X01  |
| X02.1    | X02  | unanswered | To be confirmed    | A Backstage compact on failure B toolbar/sidebar Whether to isolate?A marker and how to display global prompts                                                        | inactive compact failure,switch back                                                 | fault X02,fault coverage X02  |
| X03.1    | X03  | unanswered | To be confirmed    | from B switch back A error hour error,queue,buttons,restore failed Distinguish how to recover                                                                         | switch back,error detail,buttons                                                     | fault X03,fault coverage X03  |

## D. File system/storage failure

| ID  | Failure                                                           | Current Code Observations                                                                                                                                                                                                                                                                                                                                                                                                  | Product Conclusions That Must Be Confirmed                                                                                                                                                    | Suggested E2E/Assertions                                                                                           |
| --- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| D01 | session history is written to `ENOSPC`                            | SQLite can inject fault before writing; it will not fall into the corresponding message table before failure                                                                                                                                                                                                                                                                                                               | Whether the UI alarms; whether the memory state continues; whether the queue is retained; it is not written after restarting whether the turn is lost, failed to recover or marked abnormally | `sqliteRun` fault; asserts UI, DB, relaunch, queue                                                                 |
| D02 | The tool disk is full/no permissions when writing workspace files | Workspace file writing errors will be normalized to `io_error` / `permission_denied`; current fault injection covers parent directory creation, non-atomic writing and deletion boundaries. By default, atomic temp/rename is not injected; after the atomic path fails, temp will be cleaned up and fallback to `O_TRUNC`. Non-atomic write, may truncate the target file, currently accepted as the established behavior | tool block failed, whether the assistant continues to explain the failure, whether the current round failed, whether to provide retry/open file entry                                         | workspace parent directory creation / non-atomic write fault; assert tool block, file content, assistant follow-up |
| D03 | provider/settings save `EACCES/ENOSPC`                            | settings/provider writing will reject; failure will not create a new file or clean up temp                                                                                                                                                                                                                                                                                                                                 | settings page inline error/toast; whether the form input is retained; whether to roll back the old configuration; whether to prevent further messaging                                        | settings/provider fault; assert form, file, model selection status                                                 |
| D04 | DB/snapshot is corrupted when starting recovery                   | DB open/migration failure has structural errors; startup opener does not have a bad library isolation policy                                                                                                                                                                                                                                                                                                               | Skip bad sessions, isolate backups, prevent entry to workspace, or display recovery errors; whether to allow exporting logs/rebuilding the library                                            | corrupt DB fixture; assert task list, workspace init, recovery entry                                               |
| D05 | Failed to write log/artifact                                      | Log sink swallowed error; tool artifact failed to fallback and truncate inline and the tool succeeded; checkpoint artifact failed warn                                                                                                                                                                                                                                                                                     | Which artifact failures must be visible to the user; whether the log is missing; whether to prompt for missing logs; whether large output truncation fallback is acceptable                   | artifact/log fault; assert that the main process continues, warn, inline truncation                                |

### Group D answer template

```text
D01 = UI alarm / memory status / queue / relaunch:
D02 = tool block / assistant whether to continue / current round status / retry entry:
D03 = Settings page fault / form retention / configuration rollback / whether to block sending:
D04 = Bad DB/Bad session recovery strategy/Log export:
D05 = Log-artifact failure is visible to the user/whether the main process continues:
```

## L. App life cycle/process failure

| ID  | Failure                                          | Current Code Observations                                                                                                   | Product Conclusions That Must Be Confirmed                                                                                                                           | Suggested E2E/Assertions                                    |
| --- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| L01 | Switch to other apps/minimize                    | composer draft will be saved in blur/pagehide/freeze/hidden; there is no pause running session logic                        | Whether to continue agent/SSE in the background; whether to chase streams/complement snapshots when returning to the foreground; how notifications and unread behave | background/foreground; assert stream, draft, unread         |
| L02 | Close the current window but do not exit the app | macOS close defaults to hide; dispose host only when it is really closed; Windows close-to-tray has other configurations    | close/hide whether to continue running; how to restore when reopening the window; whether the last window is distinguished from the non-last window                  | window close/open; assertion host/agent, task runtime, logs |
| L03 | Re-open after exiting the app                    | quit will wait for the host/agent dispose; more like actively recycling the running agent                                   | Is the running turn after relaunch interrupted, failed, notReady, or recovery replay                                                                                 | quit/relaunch; assert snapshot, timeline, queue, network    |
| L04 | renderer reload/crash                            | dom-ready will rebuild the host; historical tasks will resume/snapshot; restore failure is set to notReady/workspace failed | whether the queue/activeInputId is retained during reload; continuous whether to supplement the snapshot or interrupted                                              | renderer reload; assert store rehydrate, snapshot, queue    |
| L05 | host process crash/restart                       | host unregister will fail pending owner/session deliveries, release lease concurrent snapshot invalidation                  | whether to automatically rebuild the host; whether the UI is a global error or workspace notReady; how to handle queue/permission pending                            | kill host; assertion taskRealtimeBus, UI, logs              |
| L06 | agent process crash/exit                         | stdio close will reject pending request; process manager removes the client; the UI may only see protocol close             | whether to automatically restart the agent; whether the error code is uniform `PROCESS_EXIT`; whether the current round/queue is retained                            | kill agent; assert task_error, queue, retry                 |
| L07 | System sleep/wake                                | No special `powerMonitor` processing; rely on stall/transport close/restore to find out                                     | Continue to wait after sleep, automatically fail, automatically reconnect, or prompt manual recovery; timeout threshold                                              | sleep/stall simulation; assert reconnect, timeout, stop     |
| L08 | The app closes/exits when compacting             | There is no special compact quit path; it depends on the marker writing and recovery snapshot before exiting                | whether the compact marker is failed, interrupted, unknown or removed; how to recover the pendingAction/queue                                                        | compact quit/relaunch; assert marker, queue, request        |

### L group answer template

```text
L01 = Whether to continue in the background / return to the foreground to chase the stream / unread:
L02 = hide/close semantics / host-agent whether to continue / reopen recovery:
L03 = Running turn status after quit / queue / User prompts:
L04 = continuous recovery after renderer reload /queue/activeInputId:
L05 = UI after host crash/auto-rebuild/pending:
L06 = error code after agent crash/automatic restart/queue:
L07 = sleep-wake policy/timeout threshold:
L08 = marker / pendingAction / queue after compact quit:
```

## W. Workspace / Tool external changes

| ID  | Failure                                                                        | Current Code Observations                                                                                                              | Product Conclusions That Must Be Confirmed                                                                                                     | Suggested E2E/Assertions                                                      |
| --- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| W01 | The workspace directory is deleted/renamed                                     | Missing files/directories will become `not_found` when called; Git missing cwd is downgraded to a non-warehouse                        | Whether to lock input, prompt for reselection, retain read-only history, or allow to continue but tool fails                                   | fs mutation; assert composer, file tree, tool, history                        |
| W02 | The target file is externally modified/deleted during tool reading and writing | Write returns unread (errorCode 2) / expired (3); FS revision mismatch is `stale_write`                                                | How to display the tool error; whether the assistant knows the failure; whether to reread/retry with one click                                 | external file mutation; assert tool block, file, assistant                    |
| W03 | git repo does not exist or dirty state changes                                 | Git resolve distinguishes between unavailable/non-repo; Git action menu depends on `isRepository`; agent git context is start snapshot | Whether the UI automatically re-detects; whether the agent refreshes the git context in the next round; whether the old round retains snapshot | git repo mutation; assert action menu, context, tool/log                      |
| W04 | remote SSH/WSL/Docker connection disconnected                                  | remote host dispose and exit; realtime bus sends owner lost invalidation; remote attachment requires workspaceIdentity                 | desktop continuous and mobile replayable show what respectively; whether to automatically reconnect; whether queue/permission is retained      | remote disconnect; assert clientMode, workspaceIdentity, snapshot invalidated |
| W05 | Switch/close when permission request is pending                                | permission request is a task-level queue; snapshot will replay pending; client close cleans up service pending                         | pending permission should be retained, expired, automatically rejected, or bound to active session; how to synchronize cross-end responses     | pending permission; assertion task store, notification, response routing      |

### W group answer template

```text
W01 = workspace missing then enter /history/file tree/tool:
W02 = stale write / not_found after tool/assistant/retry:
W03 = git capability auto-refresh/agent context:
W04 = remote disconnect desktop/mobile policy/reconnect/pending:
W05 = permission pending switching/off/disconnection strategy:
```

## X. Cross-session fault isolation

| ID  | Failure                                         | Current Code Observations                                                                                         | Product Conclusions That Must Be Confirmed                                                                                     | Suggested E2E/Assertions                                              |
| --- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| X01 | A running, B active, A main model request fails | runtime/error/messages are written by workspaceIdentity + taskId; terminal drops old input by activeInputId       | Is B completely unaffected; is a global toast allowed; does A's list item show an error badge                                  | inactive failure fixture; assert active DOM, A list item, switch back |
| X02 | A compacting, B active, A compact fails         | compact marker belongs to the task timeline and is restored by taskId                                             | Are B's toolbar/sidebar completely unaffected; is A's marker shown only after switching back to A; is there a global prompt    | inactive compact failure; assert B DOM, A snapshot, switch back       |
| X03 | A error,B active,switch back A                  | restore/snapshot according to taskId backfill pending/runtime/messages;The complete error object is in task store | switch back A back error banner,queue,retry/edit/fork/compact How to recover;restore failed and task failed How to distinguish | switch-back error;assertion buttons,queue,error detail                |

### X group answer template

```text
X01 = Is B indifferent / global toast / A item badge / switch back to A:
X02 = B toolbar-sidebar / A compact marker / Global prompt:
X03 = error / queue / buttons / restore failed after switching back to A Distinguishing:
```

## Verification layering

| Layers           | Assertions                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------- |
| UI               | chat view status, workspace banner, task list badge, error block, permission dialog, action buttons           |
| Runtime/Store    | taskRuntime, taskUi error, queue, permission queue, workspaceInitState, activeInputId, stopRequested          |
| Process/Protocol | host exit, agent exit, owner command failure, session message delivery failure, snapshot invalidated          |
| Files            | DB/session snapshot, workspace file, settings/provider config, logs/artifacts                                 |
| Network          | running/compact request whether to continue, interrupt, and retry; capture before and after remote disconnect |
| Multi-client     | Whether desktop continuous and mobile replayable are separated according to clientMode / deliveryKind         |

## Recommended landing order

1. `D03`:settings/provider Failed to save, closest to normal UI Form, it is easy to close the loop first.
2. `D02/W02`: tool file writing failure and external modification, existing fs fault and tool block can be reused.
3. `X01/X03`: Cross-session error isolation, directly compensate for the reverse fault of the current multi-session forward use case.
4. `W05`: permission pending switching/closing, store/runtime monitor single test basis is available.
5. `L01/L04`: background/reload, give priority to verifying UI recovery, and do not touch the real process crash first.
6. `D01/D04/D05/L02-L08/W01/W03/W04/X02`: Complete the heavier relaunch, host/agent, remote, and compact disconnections in sequence.

Write back the rules after confirmation:

1. Update `docs/testing/conversation-session-environment-fault-catalog.md` to the product expectations and Review corresponding to the case.
2. Update `docs/testing/conversation-session-decision-backlog.md`, remove the confirmed lines or mark them as accepted.
3. Add the fault spec abbreviation in `docs/testing/conversation-session-e2e-coverage-matrix.md`, and move the corresponding fault case from decision-needed to `missing/covered` tracking.
4. Write fault fixture / WDIO spec / necessary unit helper.
5. Run `pnpm audit:conversation-session-coverage`, target spec, `pnpm typecheck`, `pnpm lint`.
