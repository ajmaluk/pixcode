# 3.16.2 Remote (remote)SSH) Talk to Carden: Roots and Optimization

Status: in-progress

P0-1 Implemented (see below) P0-1 The results of the project are being implemented. P0-2, P1-2 The project is still pending the product decision in the "Pilot confirmation decision" below, which will be implemented in the order in which it was achieved by spec testing.

## Scope

- Symptoms: Upgrade to 3.16.2, remote (SSH The session was clearly a Carton. We're not gonna get out until we get back to the car, about 200 ms. Clients are in the same Intranet as servers, 3.15.3 without the problem.
- This paper only covers performance issues. Separate follow-up is outside the scope of the present document.
- Comparative version: `v3.15.3` → `v3.16.2`.
- The fix may be published as hotfix. Code Line Number by `release/v3.16.2` It's... `2469e25346` Yes. Fixing the combination will synchronize back to status, stagging with different lines.
- Evidence:
  - Windows client logs (2026-10-19-10-21, including main, host, renderer) are provided by users. 10-20 21:42 From 3.15.3 to 3.16.2, direct comparison is possible.
  - Remote host pixcode-cli . The genent log. Only angent events, no Server Core service log.

## Conclusions

1. Cardon came from two separate issues at 3.16. The common denominator is that the cost of one round trip to and from the far end is placed in the HF path.
   - ** Question 1**: one remote query before sending 2 lines SSH To get to the project ID.
   - ** Question 2**: The sidebar is frequently and fully reading the remote project tree. After each reading, the remote working area identity is also checked for each path.
2. The largest gain and the smallest change is registered at the desktop end as a remote Cache Cache\*\*P0-1). It does not change the protocol, nor does it change the behaviour of the interface, while mitigating problems 1 and 2.
   - Source: Remote return identity is local. `serverId + workspacePath` Prefix(s)`packages/desktop/src/host/index.ts:3901-3916`). Remote calls are only made for the registration of stable canonical maps `packages/services/src/node.ts:3237-3244`). This map is in the same service-end process, but it is now re-registered every time you read the sidebar and send it.
3. The sidebar is read to take over the channel of dialogue and there is only evidence of relevance and no proof of cause or effect. The reason is as follows: "Logbook statistics".

## Evidence

### Code

** Question 1: Send path**

- 3.16.2 `dispatchCommand` Execute before creating internationale `await projectService.resolveSessionDirectories(...)`(`packages/ui/src/v4/SessionPane.tsx:2094`). Create envelope in `:2118`, displaying sending in `:2194`.3.15.3 does not follow this step in the same function.
- One resolve internal two series of long-distance trips:
  1. Remote repo query.
  2. `bindRemoteProjectIdentities` Medium `resolveIdentity`(`packages/services/src/project/index.ts:320-327`).
- UI, just go back. `projectId`,`workspaceIdentity` Abandoned.
- Relevant submissions:
  - `6fe6cc1450`: Introduction of interfaces.
  - `1204890243`: an identity check has been added to the list to form the second round trip.
  - `3d4ff234f0`: Segregate the draft by project and wait for this query before sending it.
  - `1109f0fa9f`\_Other Organiser rootSessionId query.
- I'll see you at the design. [Life cycle of the project and the draft of unclassified tasks](../../ui/project-task-draft-lifecycle.md)"Default Configuration" section: Recent Segregates by Item.

** Question 2: Sidebar Read Path**

- Reader: `readProjectSidebarTree`(`packages/ui/src/project-sidebar/project-tree-reader.ts`). Each round will do the following:
  - Read local trees, read again** all ** remote host trees ()`:17`) includes offline hosts. The failure of the offline host was ignored.
  - The tape. `includeDeletedTasks: true` Read.
  - Serial call for each remote entry after reading `refreshEntry`(`:38`).
  - Read it back and forth. `readDirectory`.
- Cost of single remote reading: far readTree Once returned, send each of the N-declining Paths (project roots mission cwd) `resolveWorkspace`♪ With ♪ `Promise.all` Side-head, no cache (`packages/services/src/project/index.ts:287-306`).
- Every time in the far end `resolveWorkspace`(`packages/services/src/session/sourceServerWorkspaceAliasRepo.ts:344-511`) Both:
  - Sync `new DatabaseSync()` Opens the task library and session library.
  - Implementation `runTasksDatabaseMigrations` and `runSessionDatabaseIdentityMigration`.
  - I've been doing a lot of inquiries, one time. `markFailedPathResolved` Write.
- Trigger source (%1)`packages/ui/src/project-sidebar/useProjectTree.ts`):
  - `version`,`tabs`,`directoryRevision`(`:244`)
  - focus(`:304`)
  - Project Change Broadcast (PACT)`:314`)
  - Unread and written `latestRefresh()`(`useProjectUnreadSignals.ts:113/156/217/341`)
- The merger mechanism is only single-flight Add a ditty tag, which is not read with the host increment.
- Unreserved triggers identified:
  - `ensureWorkspaceTab` And back when the content hasn't changed. `tabs` Numeric (%1)`packages/ui/src/store/tabStore.ts:378`).
  - There's no living activity of the Controller line, `updatedAt`,`status` It'll increase as soon as it changes. `directoryRevision`(`packages/ui/src/v4/windowControllerTaskListRegistry.ts:44-55`).
- Shared resources: each source connection is one SSH channel on a WS, no priority. Remote items read, lias repo and dialogue frames are transmitted in the same Node event cycle.
- Relevant submissions:
  - `6fe6cc1450`: Full reading and task-by-mission identity check.
  - `3cb3fb8898`: Query scope extended to item roots, adding unread, read triggers.
  - `ba805061e7`: Far from lias repo, every call to open the database.
  - `dc16292fa1`: Every call is made to perform a relocation inspection.

### Log statistics (3.16.2, approximately 12 hours)

| Item                        | Actual                                                                                                          |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `project.readTree` Total    | 1453 times = remote 504 + local 370 + offline failed 579                                                        |
| Far readTree Time-consuming | p50 103ms, p90 121ms, max 171ms                                                                                 |
| Sidebar Read Wheels         | 210 triggers generate 370 round readings                                                                        |
| Repeat.                     | 70% of the rotation falls within 1.5 seconds (two to six rounds per round); Up to 12 rounds per minute          |
| Far end per wheel readTree  | On average, 1.36 times (sometimes both hosts are online)                                                        |
| Offline Host Read           | 579 times, all directly failed locally. `project.host-offline`) is invalid call                                 |
| `resolveSessionDirectories` | 36 times, p. 50 89ms (88-97ms); 3.15.3 No call                                                                  |
| Typical serial.             | This is the end of the dialogue. `window-controller.mutateTask` After (written unread) 600ms read 3 rounds full |

The nearest before the re-issue. RPC(Innocence attribution, need confirmation of renderer log):

| Previous RPC                           | Number |
| -------------------------------------- | ------ |
| `window-controller.listTaskList`       | 64     |
| `window-controller.mutateTask`         | 63     |
| `pixcode-task.getTaskMeta`             | 47     |
| `source-server-management.getSnapshot` | 27     |
| `task-groups.admit`                    | 14     |

** Squeeze the relevance of the dialogue. ** Is there a remote end at the start of the request readTree "In transit" group, contrast to the far end. RPC time-consuming:

| Call                        | Yes. readTree On the way. | None readTree On the way. |
| --------------------------- | ------------------------- | ------------------------- |
| `sendConversationCommandV4` | n=6, p50 891ms            | n=50, p50 59ms, p90 96ms  |
| `conversationRowsRangeV4`   | n=3, p50 89ms             | n=66, p50 45ms            |

This group of data has a disturbance factor. More than 900 ms were sent on several occasions when a new task was created or a working area was switched. At the same time, there were a number of requests at the same time. `subscribeSessionsIndexV4` I'm not sure if I'm going to do this. `readWorkspacePresentation` About 850ms, `client-scenes.list` About 300 ms. readTree Just one of them. So it can only be said that the sudden and slow transmissions on the remote single channel, where sidebar reading is the most frequent participant. Remote subscriptions slow (p90 from 171 ms to 789 ms) and readTree There is no apparent link between the journey and the reasons to be found (see P2).

## Chain

### Question 1: Send

```text
Now (3.16.2)
  Enter
   └▶ await resolveSessionDirectories
        ├─SSH─▶ Remote repo query item ≈45ms
        └─SSH─▶ Remote resolveWorkspace ≈45ms (the returned identity is discarded)
   └▶ Create envelope → Register recovery ledger → Show sending
   └▶ send ─SSH─▶ ack                        30–70ms
   └▶ accepted followed by Recent

After P0-2
  Enter
   └▶ Synchronously read the projectId of the task from the window directory tree (0 round trips; return to remote query only when the directory tree is missing rows)
   └▶ Create envelope → Register recovery ledger → Show sending
   └▶ send ─SSH─▶ ack
   └▶ accepted followed by Recent
```

### Question 2: Read the sidebar

```text
Now (3.16.2)
  Trigger: write unread/read · Controller delta · focus · tabs · Project changes
   └▶ refresh (single-flight + dirty; one after another in bursts)
        ├ readDirectory
        ├ Local readTree
        ├ readTree for each remote host (offline host: local direct FAIL)
        │ └ After the remote end returns, resolveWorkspace is sent once to each of N paths.
        │ └─SSH─▶ The remote end opens 2 libraries + migration check + 1 write each time
        ├ refreshEntry per remote entry (serial)
        └ readDirectory

Target
  The same thing only triggers one round → read only online hosts (press delta to read only the affected hosts)
   └ Remote readTree ─SSH─▶ 1 round trip
   └ resolveIdentity: The registered path of this connection directly hits the cache; only the new path is sent to the remote end
```

## Optimization of programmes

### P0-1　Desktop-end register as a connection cache

- ** Practices**
  - Yes. `resolveProjectHostService` Pass it. `bindRemoteProjectIdentities` It's... `resolveIdentity` Extra Cache (Purpose)`packages/desktop/src/host/index.ts:3872`,`:3901`).
  - The cache key is the current online connection object, the value is `Map<workspacePath, Promise<identity>>`.
  - Delete this cache when calling failed, and try again next time. Failed semantics are the same as now: when any path fails, the host 's readTree Failure.
- **Why is it safe? **
  - Every physical connection will release a new one. `OnlineConnection` Object `packages/desktop/src/host/sourceServerConnectionManager.ts:1120`) The old cache is automatically disabled after reconnection.
  - The service-end process restart will always be disconnected WS, so it will also change objects.
  - Canonical key remains unchanged once the map is created `resolveCanonicalWorkspaceKeyInternal` The existing branch of the law).
- ** Proceeds**:
  - Far readTree Only one round trip per wheel is available, and the database is no longer frequently opened at the remote end.
  - `resolveSessionDirectories` From 2 series of trips down to 1 (approximately 89 ms approximately 45 ms).
  - `prepareSession` It's just as good.
- ** Behavioural change (required confirmation)**: Same path written by the old version of the client, Legacy variant, merge time from "the next sidebar" to "the next connection". Only a new and old version of the client can be encountered if it is connected to the same host at the same time.
- **Implementation results (2026-10-21)**:
  - Rule writing [Remote navigation §2.1b](../../remote/project-first-remote-navigation-spec.md) and `packages/services/src/project/CONTRACT.md`."Accomplishment is" `createRemoteIdentityRegistrationCache`(`packages/services/src/project/index.ts`)..... `resolveProjectHostService` Two branches of assembly.
  - Two amendments to the original scheme: 1. Cache key with physical connection (Registry branch) `physicalOwner()`, Manager Branch `connection.services`). Registry's handle does not change objects after reconnecting with Souse `host/index.ts` It's... `onDidReconnect` Replaces only internal contents. If you use handle as key, Core restart new map sheet will not be registered. The real module probe confirms this: the new Core map is 0. 2. The two branches are separate caches. Legacy hint, Manager branch of the Host directory is not with. The shared cache may skip that registration with the hint.
  - Behavioural changes are smaller than those mentioned above: Open the workspace (`prepareWorkspaceIdentity`) without Cache, still press R3 §9.2 to merge on opening. So the time to merge is "the next time the workspace opens or the next time it connects."

### P0-2　Send no longer waiting for a remote query

- ** Practices**
  - `SessionPane` I got it. `useOptionalProjectDirectory()`(`SessionPane.tsx:1908`). It's... `factTree.tasks[].projectId` From Host authoritative organizational state.
  - Synchronize reading at task address at sending projectId. Auxiliary dialogue is still held. `rootSessionId` Query for the main session.
  - Only when this task is not found in the catalogue tree will it be returned. `resolveSessionDirectories`.
- **Sequence**: attribution freezes simultaneously at the moment of dispatch and then registers the restoration of the books. This is enough to "must be ahead of the first move."`SessionPane.tsx:2133`). Cut pages and belated ACK Can't rephrase attribution.
- ** Not used**: Queries moved to ACK This will be followed by parallel implementation. Recovering the book requires solidification of the scope before the first move, which would result in an additional "scope undetermined" status, and additional processing after the retrofitting process.
- ** Behavioural change (requires confirmation)**:
  - [Draft life cycle](../../ui/project-task-draft-lifecycle.md) It's now written "Reading belonging from an authoritative organizational state."`:47`). To read "Read the authoritative organization of the window directory already received; Ask the host when the directory is missing.
  - Cost: After the task has just moved between two items, within a reading cycle (about 100 ms), Recent may be remembered for the old item.

### P1-1　Read only online hosts in sidebars

- ** Practices**`readProjectSidebarTree` Only `connectionStatus === "online"` \_Other Organiser readTree.
- The offline host used to display the entry cache (in the past)`mergeProjectTrees` Use the entry cache to complete the host that is not read.
- Difference to status: read failure of offline host will also be recorded on `errors`(`project-tree-reader.ts:28-33`). Stagging by `550995edea` Changed to only record the online mainframe at the start of the reading, to replace "the failure of the connection during the course of the connection". After skipping the offline host, the offline host no longer produces a failed record, the effect is to `550995edea` Fix it. at the end of `550995edea` , the spec semantic of which does not conflict when the two are merged to status.
- ** Presupendance**: Hosts must trigger a reading (Controller workspaces topic or project change broadcast). This is to be locked with a single test at the time of implementation, otherwise the offline host will not display the tree until the next trigger has passed.
- ** Proceeds**: 579 invalid calls (12 hours) removed.

### P1-2　Combining Repeated Read

- Seventy percent of the re-issues, the same thing has multiple triggers. For example, at the end of a conversation, after writing, `latestRefresh()`, Contractor delta and Focus each triggers one.
- Don't be stunned. The direction is to find the only data source:
  - When the transfer has been made, remove the repetition after writing. `refresh`.
  - Press delta's host to read only the affected host.
  - `ensureWorkspaceTab` Returns the original array when there is no change.
- ** Pre-steps**:
  1. In renderer. `packages/ui/src/logger.ts` It's... `debug` Every time you record `refresh` the trigger source.
  2. The remote tester is reproduced in the development of the construction, confirming the actual trigger distribution and then resetting the scheme.
- ** Projected**: reading wheeled down from 370 to approximately 210 (estimated on a re-issued combined basis).

### P2 Follow-up

- ** Far `SourceServerWorkspaceAliasRepo`** Re-entry database connection, migration check done only once. Got it. P0-1 Thereafter, only the first reading after the connection is affected, so priority is reduced.
- ** Remote Subscription**`subscribeConversationV4`(`packages/services/src/pixcode-agent/pixcodeAgentService.ts:5978` Start) has 3 lines waiting: sync, parent chain `sessionList`, cataloguing. Jack already has it. `openTiming` Divisional data, but not recorded in the log. Write down every subscription first `openTiming` And then we'll judge the bottlenecks.
- ** Unverified guess**: LAN remote end RPC It's about 40 ms at the earliest, both versions, so it's not the return. Maybe. SSH exec channel and `proxy-stdio` The loopback socket is not closed on Nagle (`packages/pixcode-server-cli/src/server-core/proxyStdio.ts:39` No Settings `noDelay`). You can do a single test test.

## Expected impact (estimate)

| Path                                 | Now.                                         | Optimised                                                   |
| ------------------------------------ | -------------------------------------------- | ----------------------------------------------------------- |
| Returning to display sending         | ≈90ms                                        | 0ms (about 45ms when the catalogue tree is missing)         |
| Far-end expenses per wheeled sidebar | 1 + N RPC, open 2N databases at a remote end | 1 time RPC                                                  |
| Offline Host Read                    | 579 / 12h                                    | 0                                                           |
| Sidebar Read Wheels                  | 370                                          | Approximately 210 (to be determined) P1-2 Log confirmation) |

## To be confirmed

1. **P0-1**: Implemented in accordance with user requirements. The time to merge is "The next time the workspace opens or next connection", see P0-1"The results of the implementation."
2. **P0-2**: Recent belongs to the synchronised reading window directory tree (Host only when no lines are available) and updates the draft life cycle spec, acceptable?
3. **P1-2**: Can you accept the option of combining the source log first, re-emerging on a remote tester and then deciding on the option?

## Implementation and validation of the plan

- Order: P0-1 → P0-2 → P1-1 → P1-2 → P2. Each of them changes the spec, then write the test, and finally it's done.
- **P0-1**:
  - (a) Single-locked three points: only one remote-end registration is sent within the same connection to the same path; Failures are not slow; Re-registration of new connectors.
  - Run-time contrasting remote readTree and `resolveSessionDirectories` Time-consuming.
- **P0-2**:
  - Single-locked time series: not called before sending when hit in the directory tree `resolveSessionDirectories`; Revert queries when you are missing.
  - Completing remote transmission path E2E.
  - Use it. CDP or the log actually returns the car to show the time spent in sending.
- **P1-1 / P1-2**: single-detection lock "No offline host" readTree"and the same thing only read one round."
- In each case: `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`,`pnpm test:unit:affected`. Interactive and corresponding E2E.

## Statistical methodology

- Press `electron initialized env=prod version=` Splits the version segment.
- Use regular `\[rpc:call\] (\S+) (OK|FAIL) \(([\d.]+)ms\)` The extraction method, the result and the time-consuming, starts with the host inner time stamp less time-consuming.
- `project.readTree`:
  - OK and more than 30 ms is recorded as far away, less than or equal to 30 ms as local, FAIL Note as offline host.
  - Every time local readTree Count as a round of sidebar reading.
  - Two rounds adjacent to each other at intervals less than 1.5 seconds count as the same re-entry.
- "Yes, I do." readTree At the "way", group as requested at the beginning, not as overlapping. Clustering on an inter-temporal basis tends to favour time-consuming requests, leading to a distortion of results.

## Comments

### 2026-10-21 P0-1 Root confirmation and authentication

- GEN:`resolveProjectHostService` Every call is new caller, no memory. `bindRemoteProjectIdentities` Every time. readTree,`resolveSessionDirectories`,`prepareSession` Center, re-launch the remote end of each path `resolveWorkspace`. This registration is only included in the map sheet within the Core process, and the duplicate registration within the same connection is et cetera. Include submission: `6fe6cc1450`,`1204890243`,`3cb3fb8898` It's all here. v3.16.2 I'm sorry.v3.15.3 Nothing.
- Recapturing: Real Modular Probes (Performance)`bindRemoteProjectIdentities` + `SourceServerWorkspaceAliasRepo` + `createSourceServerWorkspaceService` + `SourceServerWorkspaceIdentityMapper` SQLite, simulation RTT 40 ms, 6 paths).
  - Pre-recovery: 10 rounds readTree Add 5 times `resolveSessionDirectories` A total of 65 long-range registrations. readTree p50 92–103ms,`resolveSessionDirectories` p50 86-100 ms, consistent with user logs (103ms / 89ms). After re-registration `workspace_alias` No change. Service-side single sync execution p50 8.9 ms.
  - After repair (real helper): The same connection is registered only six times and then 0 times. readTree and `resolveSessionDirectories` P50 Both 41ms (1 round trip). New connections will be re-registered; If you fail, you try again.
- Authentication:`pnpm typecheck` Adopted;`pnpm lint` 0 errors; Change document `oxfmt --check` Adopted;`pnpm architecture:check --changed` OK;`pnpm test:unit:affected --base 2469e25346` 105 documents, 1402 tests passed.
- Unverified: End-to-end on the real user host (bottom) E2E Simulate the remote end with the local Docker.

### 2026-10-21 P0-1 SSH E2E Authentication

- Environment: macOS arm64 Desktop; Far away. `harness/remote` Mirror `pixcode-remote-ssh:test` New packagings (each run for reconstruction); Example `conversation-session-ssh-remote-p0`(A/B Two workspaces, four times in total). The baseline is `0da8590ddb~1`♪ Fixing is ♪ `0da8590ddb`. Both editions were actually sent out the same provisional log in the remote registry in Host and were deleted.
- Turn. A/B(Front company, same time period): repair 4/4 passed; Baseline 3/4 adopted.
- Number of remote registrations per example: baseline 49-51; Three times (one for each physical connection, branch, path).
- Simulation of the local area network is delayed (20 ms each after installation, RTT About 40ms:

  | Indicators                              | Baseline   | Rehabilitation                      |
  | --------------------------------------- | ---------- | ----------------------------------- |
  | Far `project.readTree` p50              | 98–99ms    | 45–54ms                             |
  | `project.prepareSession` p50            | 90ms       | 45ms                                |
  | `project.resolveSessionDirectories` p50 | 122ms(n=2) | 90 ms (n = 2, non-rotation samples) |

- Failed analysis: Both versions have had the same failure, for reasons unrelated to this change.
  - Remote projects are automatically opened when they are created; If the automatic opening does not yet receive a newer attachment, the user (or, for example), clicks on the "New Job", the second opening will add the same root. `desktopRemoteSessions.ts` It's... `waitForRendererAttachmentReady` Immediately refused ("not available renderer attachment") and then shared sessions were released, and the work area remained open. Both the baseline and the rehabilitation have been replicated. This is another issue that has not been dealt with at this time.
  - After delay, when you cut back the mission `remoteSessionId` It's been rebuilt. `waitForRemoteTab` Don't take it easy. Baselines and rehabilitations each occurred one time.
  - Earlier failures came from default 120s to use the case ceiling (must be set as inharness) `PIXCODE_E2E_MANUAL_REVIEW_HOLD_MS`) and SSH Could not close temporary folder:%s None of this relates to the code path of this change.
