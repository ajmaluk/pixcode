# Conversation Session Decision Review Queue

Goal: Expand the conversation area cases that are still awaiting product decision-making in a fixed order, and then write back the catalog, coverage matrix and E2E after the product is confirmed.

Generate command:

```bash
node scripts/audit-conversation-session-case-coverage.mjs --check --review-queue-md
```

## Current status

| Indicator | Current Value |
| --- | ---: |
| Product case total | 232 |
| Covered | 126 |
| Product Decision to Be / Automation | 36 |
| Total number of protocol questions | 36 |
| Protocol question unanswered | 36 |
| Ready case | 0 |
| Blocked case | 36 |
| Next batch review | N01, N02, N03 |
| Current output scope | All pending product decision cases |
| Current output case | 36 |

## Usage

1. Review the case in the order of this document.
2. Write a clear product conclusion for each `Question`.
3. Return to correspondence decision worksheet,Bundle `Product Conclusion` from `To be confirmed` change it to a clear conclusion and `Status` Change to `answered`.
4. according to `write back target` update source catalog / fault catalog / coverage matrix.
5. After the product semantics are clear, write the corresponding E2E, and finally run `pnpm audit:conversation-session-coverage`.

## Review Queue

### P0-2 Model/API request failure

#### N01

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| N01.1 | The final status after 401/403, setting boot, user message and queue are retained | auth error, settings entry, queue snapshot | fault N01, fault coverage N01 |

#### N02

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| N02.1 | Is the missing provider/API Key blocked before sending or failed after sending? Whether the draft is retained | no network request, composer draft, settings entry | fault N02, fault coverage N02 |

#### N03

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| N03.1 | 429 retry strategy, enqueue during retry, status after final failure and queue | retry count, toolbar retry, queue | fault N03, fault coverage N03 |

#### N04

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| N04.1 | 502/503 Whether to distinguish, retry strategy, whether retry/edit/fork/compact is available after failure | status code, retry, action buttons | fault N04, fault coverage N04 |

#### N06

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| N06.1 | User message, disconnection status, queue rules after DNS/connection/proxy/TLS failure | network error, message retention, queue | fault N06, fault coverage N06 |

#### N07

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| N07.1 | Request timeout threshold, stop semantics, automatic failure after timeout or retry | delay fixture, stop, timeout | fault N07, fault coverage N07 |

#### N08

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| N08.1 | 200 malformed response belongs to protocol/provider/ignorable error, and whether to retry | malformed body, normalized error, log | fault N08, fault coverage N08 |

#### N09

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| N09.1 | title/sidecar failed fallback copy, whether visible to users, whether it affects the main turn | title fallback, warn, main turn completed | fault N09, fault coverage N09 |

### P0-3 SSE streaming failure

#### S01

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| S01.1 | Empty SSE disconnect whether retry/error, assistant placeholder, user message, queue how to handle | empty SSE, retry boundary, queue | fault S01, fault coverage S01 |

#### S02

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| S02.1 | Whether disconnection after message_start generates interrupted/error/no assistant, and whether the queue automatically drains | prelude close, assistant placeholder, queue | fault S02, fault coverage S02 |

#### S03

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| S03.1 | Is partial retention after text delta interruption, final state, fork/edit/compact available | partial text, failed/interrupted, buttons | fault S03, fault coverage S03 |

#### S04

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| S04.1 | malformed SSE event is terminated, ignored or recovered, and log classification | bad event, protocol log, event ordering | fault S04, fault coverage S04 |

#### S05

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| S05.1 | SSE provider error event whether to display the original text, whether to retry, whether to generate error assistant | provider error frame, retry, assistant error | fault S05, fault coverage S05 |

#### S06

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| S06.1 | stream stall UI, timeout threshold, user stop and automatic retry/failure policy | stalled event, toolbar state, timeout | fault S06, fault coverage S06 |

#### S07

- worksheet: `networkSse`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| S07.1 | After stop, whether to ignore late SSE event, whether to warn, how to prove inputId isolation | late event, activeInputId, new turn isolation | fault S07, fault coverage S07 |

### P1-1 File system/storage failure

#### D01

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| D01.1 | UI alarm, memory state, queue, relaunch semantics after session history is written to ENOSPC | sqliteRun fault, DB, queue, relaunch | fault D01, fault coverage D01 |

#### D02

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| D02.1 | tool tool block after failure to write workspace file, assistant follow-up, current round status, retry entry | workspace parent directory creation/non-atomic write fault, tool block, file content | fault D02, fault coverage D02 |

#### D03

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| D03.1 | provider/settings form error after failed save, input retention, configuration rollback, sending blocking | settings/provider fault, form state, config file | fault D03, fault coverage D03 |

#### D04

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| D04.1 | Bad DB/snapshot Whether to skip, quarantine backup, block entry or display recovery errors when initiating recovery | corrupt DB, workspace init, restore UI | fault D04, fault coverage D04 |

#### D05

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| D05.1 | Whether the log/artifact writing failure is visible to the user, whether the main process continues, whether the truncation fallback is accepted | log fault, artifact fallback, warn | fault D05, fault coverage D05 |

### P1-2 App life cycle/process failure

#### L01

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| L01.1 | Switch to other apps/agent/SSE after minimizing, whether to continue, return to the front desk to follow the stream and prompt unread | background, foreground, stream, draft | fault L01, fault coverage L01 |

#### L02

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| L02.1 | close/hide window time host/agent Whether to continue, how to restore by reopening the window, and how to deal with platform differences | window close,host lifecycle,task restore | fault L02,fault coverage L02 |

#### L03

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| L03.1 | running turn after quit/relaunch is interrupted/failed/notReady/replay resume, how to resume queue | app quit, snapshot, queue, timeline | fault L03, fault coverage L03 |

#### L04

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| L04.1 | How to recover continuous link, queue, activeInputId after renderer reload/crash | renderer reload, store rehydrate, snapshot | fault L04, fault coverage L04 |

#### L05

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| L05.1 | Whether the host process will be automatically rebuilt after a crash, how to handle the UI status and pending permission/queue | kill host, owner lost, workspace notReady | fault L05, fault coverage L05 |

#### L06

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| L06.1 | Error code after agent process crash/exit, automatic restart, current round and queue retention | kill agent, PROCESS_EXIT, queue | fault L06, fault coverage L06 |

#### L07

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| L07.1 | Continue to wait after sleep/wake, automatically fail, automatically reconnect or prompt manual recovery, timeout threshold | sleep/stall simulation, transport close | fault L07, fault coverage L07 |

#### L08

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| L08.1 | How to restore marker, pendingAction, and queue after the app exits during compacting | compact quit, marker, pendingAction | fault L08, fault coverage L08 |

### P2-1 Workspace/Tool external changes

#### W01

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| W01.1 | workspace missing, history, file tree, tool call is read-only/locked/allowed to fail | workspace missing, composer, file tree | fault W01, fault coverage W01 |

#### W02

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| W02.1 | tool error after external changes to the target file during tool reading and writing, whether the assistant knows the failure, whether to reread/retry with one click | stale write, not_found, assistant | fault W02, fault coverage W02 |

#### W03

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| W03.1 | Whether the UI automatically detects git repo missing or dirty state changes, and whether the agent refreshes git context in the next round | git capability, action menu, env context | fault W03, fault coverage W03 |

#### W04

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| W04.1 | How to display, reconnect, and retain desktop continuous and mobile replayable after remote disconnect respectively pending | remote disconnect, clientMode, workspaceIdentity | fault W04, fault coverage W04 |

#### W05

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| W05.1 | pending permission retained when switching/closing/disconnected, expired, automatically rejected or bound active session | permission queue, task store, response routing | fault W05, fault coverage W05 |

### P2-2 Cross-session fault isolation

#### X01

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| X01.1 | A When the background master request fails B Is it completely indifferent? Is it global? toast,A item How to mark | inactive failure,active DOM,task list badge | fault X01,fault coverage X01 |

#### X02

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| X02.1 | A Backstage compact on failure B toolbar/sidebar Whether to isolate?A marker and how to display global prompts | inactive compact failure,switch back | fault X02,fault coverage X02 |

#### X03

- worksheet: `recoveryIsolation`
- unanswered questions: 1

| Question | Confirmation required | Summary of candidate answers/verification keywords | Write-back target |
| --- | --- | --- | --- |
| X03.1 | from B switch back A error hour error,queue,buttons,restore failed Distinguish how to recover | switch back,error detail,buttons | fault X03,fault coverage X03 |
