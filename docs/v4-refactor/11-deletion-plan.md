# Delete and reuse list (historical execution record)

> ** State: V4 file-level trajectory, hard to migrate. ** The old paths, number of rows and "to be deleted" in the table are from the implementation context of 2026-07-05 to 2026-07-06; A large number of files have been deleted, re-home or downsized, which cannot be used to judge the current dependency relationship. See the current code entry and remaining boundary. [README.md](./README.md) and [06-ui.md](./06-ui.md).

The execution path at the time was: delete the link in UI holding/ extrapolating the status of the conversion by CLI Provides facts, switch directly without double-write. The deletion of the base, wave and incoming accounts is retained below to facilitate the explanation of why the existing V4 module is so layered.

There's only one verdict:

> ** The code "held or deduced status" is deleted. CLI Projection; The pure display code for "get the data out" is reserved for consumption rows.**

Associated documents:[06-ui.md](./06-ui.md)(New store / SessionPane Design)[09-protocol-schema.md](./09-protocol-schema.md)(new deal schema),[08-phasing.md](./08-phasing.md)(Former phased plan; This list is executed by the "reduced" path, with an equivalent value of prefixing the deletion action for 3/4 of the Phase and no longer retaining the old link double-write).

---

## Wave 1: UI Chat Status Management and Event Collapse Link (total deleted)

Alternatives: per-session read-only `apply()`(See 06-ui.md with 09 § delta, new code < 1000 rows is expected.

> **M52 End state (2026-07)**: final remains of the wave cleared —`pixcodeChatMessages.ts`(3,089) + `pixcodeChatMessageHelpers.ts`(781) Delete (TaskChatMessage/TaskChatToolCall Type re-home Present. `lib/taskChatMessageTypes.ts`, only for ToolCallBlocks/PermissionDialog/treemapping Retention Component type-only Consumption; Bot broadcast feed replayed by v4 conversion projection; TreemappingPane Read snapshotrows. Zustand store has not been deleted as a whole, but has been stripped of all the dead faces (taskSlice 1,752→906 / workspaceSlice 1,223 § 811 / types 860 § 480 / self-selectors 403 § 312), remaining of ** non-session content** survival face, cause of displacement obstruction and period of death: - `activeTaskId` + Navigation history: V4 No native active-session Pasta (pane level only sprit) paneLayoutStore), = shell selected v4; - Optimistic list of sidebars/not read (optimisticTaskListByTaskId/taskUnreadByTaskId/taskListCache/ taskListVersion/groupedDraftTask): sessions-index Unmount pin/archive/unread/Optimistic New Zone, still left by Legacy pixcodeTaskService(sqlite) + Ben stock optimistic level supply, dying = membership completed; - Run-state. taskRuntimeByTaskId + taskUiByTaskId(authorities/questions and answers)useBotBroadcastEffects/remoteWorkspaceSessionRuntime/ useGlobalTaskList♪ Time to die ♪ bot/remote face v4 subscription; - Profiles (Performance)configOptions/slashCommands/taskConfigOptionsByTaskId/Model switch: workspace-config Topic does not yet have a model book, V4ComposerToolbar still reading the store (time the file ends = configuration V4).

### 1.1 Bustand conversion store (approximately 5,072)

| Documentation                                                | Lines | Annotations                                                 |
| ------------------------------------------------------------ | ----- | ----------------------------------------------------------- |
| `packages/ui/src/store/pixcodeSessionStoreTaskSlice.ts`      | 2,086 | task/session Run-state slice                                |
| `packages/ui/src/store/pixcodeSessionStoreWorkspaceSlice.ts` | 1,223 | Workspace Drum + "current task" unit                        |
| `packages/ui/src/store/pixcodeSessionStoreTypes.ts`          | 961   | The above type                                              |
| `packages/ui/src/store/pixcodeSessionStoreSelectors.ts`      | 471   | Scanning the array of now-calculated pie ecology            |
| `packages/ui/src/store/pixcodeSessionStoreQueueSlice.ts`     | 205   | renderer-local Que (new structure queue in) CLI projection) |
| `packages/ui/src/store/pixcodeSessionStoreNavigation.ts`     | 77    |                                                             |
| `packages/ui/src/store/pixcodeSessionStore.ts`               | 49    | Access.                                                     |

### 1.2 The entire link to the event message time line (lib, approximately 4,680 rows)

| Documentation                                                                                                                                                                                                | Lines                     | Annotations                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/ui/src/lib/pixcodeChatMessages.ts`                                                                                                                                                                 | 3,089                     | Pathological fundamentals: renderer end event reducer                                                                                                        |
| `packages/ui/src/lib/pixcodeChatMessageHelpers.ts`                                                                                                                                                           | 776                       |                                                                                                                                                              |
| `packages/ui/src/lib/pixcodeChatMessageCleanup.ts`                                                                                                                                                           | 50                        |                                                                                                                                                              |
| `packages/ui/src/lib/pixcodeTimelineIdentity.ts`                                                                                                                                                             | 116                       | \_Other Organiser                                                                                                                                            |
| `packages/ui/src/lib/pixcodeTimelineRuntime.ts`                                                                                                                                                              | 68                        |                                                                                                                                                              |
| `packages/ui/src/lib/taskTimelineGroups.ts`                                                                                                                                                                  | 131                       | Turn Group                                                                                                                                                   |
| `packages/ui/src/lib/pixcodeTurnSteerQueue.ts`                                                                                                                                                               | 149                       |                                                                                                                                                              |
| `packages/ui/src/lib/taskStreamChunkBatch.ts`                                                                                                                                                                | 45                        | Client-to-client batch (new architecture forbids second-level mergers, only consolidation points) CLI flush)                                                 |
| `packages/ui/src/lib/taskStreamMirrorGap.ts`                                                                                                                                                                 | 61                        | Mirror gap compensation (the only action for the gap becomes resubscription)                                                                                 |
| `packages/ui/src/lib/taskRestoreRuntime.ts` / `taskRuntimeDisplayStatus.ts` / `taskRuntimePendingCommands.ts` / `pixcodeTaskRuntimeMonitor*.ts` / `pixcodeSessionTaskControl.ts` / `pixcodeTaskMetaMerge.ts` | Total approximately 1,500 | Run state extrapolation/merger/ monitoring, all by projection `control`/`availability` Alternative (chart-by-chart confirmation at execution after deletion) |

### 1.3 stream event hooks link (approximately 6,970 rows)

| Documentation                                              | Lines |
| ---------------------------------------------------------- | ----- |
| `packages/ui/src/hooks/useTaskStreamEvents.ts`             | 747   |
| `packages/ui/src/hooks/taskStreamEventHandlers.ts`         | 1,657 |
| `packages/ui/src/hooks/taskStreamEventSnapshotSync.ts`     | 955   |
| `packages/ui/src/hooks/taskStreamEventTerminalHandlers.ts` | 583   |
| `packages/ui/src/hooks/taskStreamEventConfigUpdate.ts`     | 246   |
| `packages/ui/src/hooks/taskStreamEventHelpers.ts`          | 196   |
| `packages/ui/src/hooks/taskSnapshotRuntimeStateSync.ts`    | 204   |
| `packages/ui/src/hooks/useTaskRestore.ts`                  | 2,382 |

### 1.4 Chat operations hooks (approximately 7,950 lines, delete and reset) command/projection Model Rewrite)

| Documentation                                           | Lines | To go to                                                                                                                                                        |
| ------------------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/ui/src/hooks/usePixCodeChatSendPrompt.ts`     | 2,185 | Rewrite As `sendText` Command + optimistic overlay (projected row < 200)                                                                                        |
| `packages/ui/src/hooks/useChatComposer.ts`              | 2,265 | Enter route judgement startNow/enqueue/guide) Rereading projection.inputRouting; The editor 's interactive part is integrated into the retained input component |
| `packages/ui/src/hooks/usePixCodeChat.ts`               | 1,274 | Subscription Life Cycle Rewrite As `subscribe(base)`                                                                                                            |
| `packages/ui/src/hooks/usePixCodeChatHistoryActions.ts` | 951   | fork/edit Change to Command, Available Read row.actions                                                                                                         |
| `packages/ui/src/hooks/useChatTaskControlActions.ts`    | 589   | Stop etc. read command, readable projection.control                                                                                                             |
| `packages/ui/src/hooks/useChatViewEffects.ts`           | 353   |                                                                                                                                                                 |
| `packages/ui/src/hooks/pixcodeChatShared.ts`            | 213   |                                                                                                                                                                 |
| `packages/ui/src/hooks/useWorkspaceActiveTaskState.ts`  | 180   | The concept of "global current" does not exist in the new architecture (pane binding only)                                                                      |
| `packages/ui/src/hooks/chatActionHelpers.ts`            | 122   |                                                                                                                                                                 |

### 1.5 ChatView Collapse (approximately line 11,540 with deletion rewrite by SsessionPane)

| Documentation                             | Lines  | Annotations                                                                                                                                                                                                                                                                                      |
| ----------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/ui/src/ChatView.tsx`            | 1,344  | Assumptions, for individual cases, rewrite `SessionPane`                                                                                                                                                                                                                                         |
| `packages/ui/src/ChatView/`(47 documents) | 10,198 | Turn Collapse `chatViewTurnRenderUnits.ts` 427,`chatViewMessageTurns.ts` (c) Delete all of them; Small pieces of pure display (e.g., `ChatScrollToBottomControl`,`FlipMetricValue`.............................................................................................................. |

### 1.6 Single-value navigation/cachestore (rewritten, not retained as it is)

| Documentation                                                                                                      | Lines | Annotations                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------ | ----- | ------------------------------------------------------------------------------------------------------------- |
| `packages/ui/src/store/tabStore.ts`                                                                                | 564   | `activeTabId` Single value is a direct barrier to the partition screen, press Layout/Focus Rewrite Two Layers |
| `packages/ui/src/store/taskQueryCacheStore.ts`                                                                     | 568   | task list cache, by `sessions-index/<workspace>` Topic (conflated latest subscription) instead                |
| `packages/ui/src/store/remoteWorkspaceSessionStore.ts` / `remotePinnedTaskStore.ts` / `remoteTimelineTaskStore.ts` | 609   | Remote scenario parallel cache, no reason to exist after multiple-end contractions                            |

** Wave 1 Total: approximately 36 million lines deleted.**

---

## Wave 2: `@pixcode/protocol` Rewrite

### 2.1 The body of the agreement

| Documentation                                   | Lines | Disposal                                                                                                                                                                                               |
| ----------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/shared/src/pixcode-protocol/index.ts` | 3,788 | Deletes the rewrite. New protocol = topic frame envelope + ConversationSnapshot/Row/Delta + command/query(see 09, 10) and ** only schema type + coalesce pure function, running without this package** |

### 2.2 Derivative type in package (shadow of old agreement, followed by treatment)

| Documentation                                            | Disposal                                                       |
| -------------------------------------------------------- | -------------------------------------------------------------- |
| `packages/shared/src/task-realtime.ts`                   | Delete owner/mirror/deliveryKind (Symmetrically eliminated)    |
| `packages/shared/src/pixcode-task-types.ts`              | Delete/incorporate into new schema                             |
| `packages/shared/src/pixcode-session-visible-content.ts` | Delete ("visible content" extrapolation CLI projection)        |
| `packages/shared/src/pixcode-session-task-status.ts`     | Delete (state extrapolation) projection.control)               |
| `packages/shared/src/pixcode-agent-model-state.ts`       | Assessment: Model state deleted if in the protection A section |

### 2.3 Exploding radius (rewritten agreement must be followed by a modified consumer)

- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-entrypoint.ts` and CLI Side protocol entry and exit: change to output ProdudProjection frame + code inbox (at the point of arrival of 02, 03).
- CLI Side `protocolEventSequences` Wait. per-client seq status table: Moves/reforms up by 01-topology.
- Relevant tests: `packages/shared/test/pixcodeProtocol.test.ts`,`apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol*.test.ts` \_Other Organiser The gold test (the same event sequence x two finals) is added as the test backbone.

---

## Wave 3: Death transfer/adaptation layer with protocol

These are not "UI Chat status management", but they are the consumer or parallel implementation of the old agreement, which cannot survive as it was, and are included in the same implementation plan:

| Documentation                                                                                     | Lines | Disposal                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/desktop/src/main/taskRealtimeBus.ts`(+ `packages/desktop/test/taskRealtimeBus.test.ts`) | 1,056 | Delete. owner/lease/mirror Complete elimination (01-topology), all client peer subscriptions                                                                                                             |
| `packages/client/src/webRemoteControlRelayProtocol.ts`                                            | 217   | Delete. System-wide only `@pixcode/rpc` Frame Level Reliability (05)                                                                                                                                     |
| `packages/desktop/src/main/webRemoteControlManager.ts`                                            | 1,321 | Major change: remove base64 double code, bridgeSessionId Loss of identity, degradation to byte forward + host schedule                                                                                   |
| `packages/web/src/main.tsx`                                                                       | 2,141 | Major modifications: three web links to "one company endpoint" (01 deployment down)                                                                                                                      |
| `packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts`                                | 5,871 | Delete. The reason for the size of the table (old UI speaking task language) disappears with the old UI. ** Noted order: the new UI must be alive before it's available**, last deleted from wave time 3 |
| Old Protocol Generation Directory                                                                 | —     | Old construction products, clean up + re-build just                                                                                                                                                      |

`@pixcode/rpc`(`packages/rpc/src`, 3,119 rows)** delete** and click two patches: exposure of crowding signals (`unacknowledgedBytes` + `onSaturated/onDrained`), re-enact the buffer plus boundary (see 05).

---

## M5 Port reconciliation (3-4 final, 2026-07-06)

M5 3-4 is the final cut-off wave of 2/3: the pre-sequent mapping (3-2/3-3) confirms ** zero consumption** the dead end of the old protocol (wordsheet/schema/CLI Achieves/services client/type integration) and completes the reconciliation of the old protocol's vocabulary. Execute red lines: Before every word is deleted `rg -w` A full-scale review was carried out, and one of the live consumption items was not deleted or retained.

### Full reconciliation of the vocabulary (old 56 word deleted 11/ Survivor 45)

** Deleted (11 words, table + schema + both sides have taken root)**

| Word                          | Remove face                                                                                                                          | Remarks                                                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `session/steer`               | Full Chain (Class)wire/op/agentService/sessionService/steerPrompt facade stub/PixCodeTurnSteerSendResult Type)                       | adapter steerPrompt returns unsuppled                                                                                                                                                         |
| `session/rewind`              | Full Chain +Adapter `rewindTurn`(Back-to-back call)                                                                                  | v4 edit/retry handler Directly by Native `/rewind conversation <messageId>` slash command                                                                                                     |
| `session/rewindCascade`       | Full chain.                                                                                                                          |                                                                                                                                                                                               |
| `session/previewFileRewind`   | Full Chain + UI `MessageFileRewindDialog` Delete, delete. `MessageChangeSummaryPanel` Undo props `onToggleFiles`                     | core workspace file-rewind Institutional retention (%)`/rewind` Slash consumption)                                                                                                            |
| `session/applyFileRewind`     | Full Chain +Adapter `toggleTurnFiles`(Back-to-back call)                                                                             |                                                                                                                                                                                               |
| `prompt/enhance`              | Whole cluster: wirrex4/ops/runPromptEnhanceJob/promptEnhanceJobs Context/agentService Pending Table/core `methods/prompt-enhance.ts` | Renderer only i18n text with modelTrajectory (b) Historical values display (innocent retention); I'm sorry, I'm sorry, but I'm sorry. `session/stop`                                          |
| `prompt/enhance/start`        | Ibid.                                                                                                                                |                                                                                                                                                                                               |
| `prompt/enhance/cancel`       | Ibid.                                                                                                                                |                                                                                                                                                                                               |
| `prompt/enhance/result`       | Idem (notification + host diversion)                                                                                                 |                                                                                                                                                                                               |
| `plugins/marketplace/list`    | Full Chain (Class)wire/op/agentService/interface)                                                                                    | 3-3 Zero consumption newly detected; Set Page Market Data Walking `plugins/overview` Convergence                                                                                              |
| `session/fork`(Customs chain) | agentService.forkSession/sessionService.forkSession/Interface Type                                                                   | **Legacy op + schema + free case**: v4 forkAssistant No longer calling the op; It's moving. conversation-only Core copy, temporary loan only. legacy `session/fork` Dead time is still wave 2 |

**Symmetrically deleted 3-2 dead end of path (non-word verb, but same as old agreement)**:

- `pixcodeSessionService` Die. pass-through Six pieces: `sendPrompt`/`compactSession`/`goalSession`/`stopSession`/`cancelBackgroundTask`/`respondPermission`(Performance transfer zero review; Bots Write Paths Forward pixcodeTaskService Facade v4 command, renderer go dispatchCommand).
- `pixcodeAgentService` Four dead client methods: `respondPermission`/`respondUserInput`(Condense v4 resolveInteraction; Reverse request for registration and permission.request/userInput.request The event is broadcasted on reserve. `stopSession`/`cancelBackgroundTask`(Condense v4 stop/cancelBackgroundWork; Be able to use the data, use the data and use the data.
- Old UI Control of Orphans Review: `pixcodeSessionTaskControl`/`pixcodeBackgroundTaskControl` All remaining parts of the warehouse (3-2 deleted and Benbo reviewed only).

** Survivor 45 words (retention: consumer face + dying)**:

| Phrase                                                                            | Consumption face (blocked removed live face)                                                                                                                                                                             | Time to die.                                                    |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| `session/create·resume·list·read·messages·events·subscribe·close`(8)              | Life cycle/reading path: pixcodeSessionService(desktop historical recovery/draft), daapter replayable path, `session/subscribe` Last consumption point = anadapter `onDynamicTaskEvent`(3-2 notation)                    | Wave 3 (replayable v4 read path + retirement)                   |
| `session/send`                                                                    | Adapter Attachment Back Branch (v4) sendText It's... attachmentRef Upload/stor command face not modelled)                                                                                                                | Attachment command nozzles                                      |
| `session/stop`,`session/cancelBackgroundTask`                                     | ** Client method deleted**; Only left CLI Wire case compatible (transport bypass list references) sessionStop)                                                                                                           | Old word delete wave (wave 3) and remove                        |
| `session/fork`                                                                    | op+schema = v4 fork execution (transformation hook)                                                                                                                                                                      | Wave 2 (fork record original)                                   |
| `session/compact`,`session/goal`                                                  | Aquatr replayable facade stateRevision Two sets with v4 conversion review CAS Calculator not interchangeable, 3-2 assessment)                                                                                            | Replayable v4 path wave                                         |
| `session/setModel`,`session/setThoughtLevel`,`session/setMode`                    | replayable facade / pixcodeSessionService(v4 switchModelConfig Missing runtimeModel (a) Analysis by reference; setMode Autumn range residual (3-3 label)                                                                 | v4 Model Directory/runtimeModel Command-faced waves             |
| `session/updateRuntimeModelConfig`                                                | Programr runtime heaters (request period secure) headers/Custom provider direct)                                                                                                                                         | Ibid.                                                           |
| `workspace/*` 6 Word + `workspace/generateText`(7)                                | CLI workspaceModelCatalogs Is a workspace running state fact source; generateText It's... LLM On the executive side CLI(commit message/repoWiki) (3-3 Assessment: workspace domain command requires a separate envelope) | v4 workspace command/Query face wave                            |
| `mcp/list`,`plugins/*`(13)                                                        | Platform capabilities facet: Settings UI through platform thin service consumption (3-3 down), not related to conversion domain                                                                                          | Wave 3 Review (platform v4 stand-alone item)                    |
| `usage/stats`,`session/usage`                                                     | Consumption is zero (3-3 reduction v4 usage query); Fire case stay compatible                                                                                                                                            | Old Word Delete Waves and Extract                               |
| `interaction/requestPermission·requestUserInput·requestProviderRuntimeHeaders`(3) | Reverse RPC: CLI interaction-broker Speed Face (legacy reverse vs v4 resolveInteraction)+provider heads thermal path                                                                                                     | Wave 2 Interactive Full v4 (broker reverse path decommissioned) |

### Three columns.

**1 M5 cumulative net deletion (baseline) `68bc8b702` after delete class submission total, approximation)**:

| Cluster                                                                                                                                                                     | Submit                  | Net delete (lines)           |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ---------------------------- |
| M52 store close first step ChatInputToolbar/PlanModeToolPanel Waiting for death!                                                                                            | `44a8e5e5f`             | −12,013                      |
| M5② pixcodeSessionStore Dead Face + pixcodeChatMessages Body                                                                                                                | `ac1b30356`             | −11,752                      |
| M5② usePixCodeConfig/useWorkspacePrepare Dead Path + Type re-home                                                                                                           | `e0cee071c`             | −2,592                       |
| M52 Bot, broadcast message retired.                                                                                                                                         | `0ac436b55`             | −94                          |
| 3-2 Old Protocol UI Control of Orphans                                                                                                                                      | `70e887aad`             | −506                         |
| ③-2 onDynamicSessionEvent Clean up.                                                                                                                                         | `2e5e716c0`             | −298                         |
| **3-4 Benbo (7 Submitted: Enhance − 1,048 / Steer − 288 / Rewind Family − 1,678 / fork client − 93/ marketplace-list -59 / Death pass-through −704 / Explanatory note +4)** | `dffa71e55`…`5514e5193` | **−3,866**                   |
| ** Total**                                                                                                                                                                  |                         | ** - 31,100 (31,000 lines)** |

(Branch total) `68bc8b702..HEAD` Net change approximately -3,200: delete by M545 formal UI/composer/e2e Newly expanded network hedges.)

**2 Remaining old tablets (files + lines + dead date)**:

| Documentation                                                                                        | Lines                   | Time to die.                                                         |
| ---------------------------------------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------- |
| `packages/shared/src/pixcode-protocol/index.ts`                                                      | 2,450                   | Wave 3 Deletion (list 45 above)                                      |
| `packages/shared/src/pixcode-protocol-legacy-types.ts`                                               | 559                     | Wave 3 (weight type neutral documents, 3b) re-home - It's a product. |
| `packages/shared/src/pixcode-task-types.ts` + `pixcode-task-types-core.ts`                           | 230 + 1,107             | Bott 3 (task-screeching of the concept)                              |
| `packages/shared/src/task-realtime.ts` + `task-realtime-core.ts`                                     | 177 + 474               | Wave 3 stream-mirror Multi-end Mirror Decommissioned)                |
| `packages/services/src/pixcode-agent/pixcodeAgentService.ts` + `pixcodeAgent.ts`                     | 3,375 + 464             | Wave 3 (reading path/life cycle/configuration surface/platform)      |
| `packages/services/src/pixcode-session/pixcodeSessionService.ts` + `pixcodeSession.ts`               | 512 + 240               | Wave 3 (life cycle/life cycle)desktop-continuous Noodles!            |
| `packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts` + `session/pixcodeTaskService.ts` | 5,592 + 734             | Wave 3 Final Delete (replayable path host)                           |
| `apps/pixcode-cli/.../pixcode-protocol/server-operations.ts` + `server.ts` + `plugins.ts`            | 3,808 + 455 + 402       | Wave 3 (wire completely deleted); Fork op segment with wave 2        |
| `packages/desktop/src/main/taskRealtimeBus.ts`                                                       | 1,056                   | Wave 3 owner/lease/mirror The whole layer is destroyed.              |
| `packages/client/src/webRemoteControlRelayProtocol.ts`                                               | 217                     | Wave 3                                                               |
| `packages/desktop/src/main/webRemoteControlManager.ts`                                               | 1,373                   | Wave 3 Major modifications (bytes forward + schedule)                |
| `packages/web/src/main.tsx`                                                                          | 2,177                   | Wave 3 (web link receipt endpoint)                                   |
| ** Total**                                                                                           | ** 25.4 million lines** |                                                                      |

**3 Remaining pre-list for deletion (by wave)**:

- ** Wave 2 Residues (session domain command/interface closing)**:
  1. Child reconstruction in v4 original rewrite delete transition; Remove subsequent V4 caller `server-operations.forkSession` legacy op + fork schema + wire case;
  2. The rest of the transition hooks are decommissioned (ensureModelReady/afterLegacyStateMutation/closeSession/createSessionRecord/resumePersistedSession/resolveTurnUserPrompt Data sheet;
  3. Attachment Command Node attachmentRef Upload/store) modeling delete adapter `session/send` (a) Rewinding of annexes;
  4. interaction-broker Reverse RPC Retired (v4) resolveInteraction Unique Path) delete `interaction/*` 3 Words with hostend pending registration form.
- ** Wave 3 (multi-end + old stack deleted)** 5. Replayable v4 Read path (cell phone v4 store) Query delete daapter session (Phone v4 store)read/subscribe/compact/goal I don't know, facade) and `session/read·messages·events·subscribe` (a) Words; 6. v4 Model Directory/runtimeModel Command front, click. setModel/setThoughtLevel/setMode/updateRuntimeModelConfig; 7. v4 workspace command/ query face (separate envelope design) delete workspace 7 words; 8. Platform capability face carrier migration (PABX)plugins/mcp 13 words, separate items); 9. After the above-mentioned Zero: usage/stop/cancelBackgroundTask wire compatible case remove `pixcode-protocol/index.ts`/legacy-types/server-operations/server (b) Delete altogether; taskRealtimeBus/relayProtocol/webRemoteControlManager/web I don't know what you're talking about. `pixcodeTaskServiceAdapter` Final deletion.

---

## Retain the reuse list (without deletion)

### Pure display component (reconversion rows, structure unchanged)

| Contents/Documents                                               | Size                    | Modifications needed                                                                                 |
| ---------------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------- |
| `packages/ui/src/components/ai-elements/`                        | 59 Files / 15,397 Lines | Strip the only store coupling: `message.tsx`(3 points), `mermaid-block.tsx`(2 places), read props in |
| `packages/ui/src/ToolCallBlocks/` + `ToolCallBlocks.tsx`         | 25 File / 6,237 Lines   | Strip `renderers/EditInlineDiffContent.tsx`(3 references); Enter From toolCall Row                   |
| `packages/ui/src/ChatMessage/` + `ChatMessage.tsx`               | 3,228 lines             | Strip `AssistantMessage.tsx`(1 quote); turn numbers instead of rows                                  |
| `packages/ui/src/chatMessageParts.tsx` / `chatMessageHelpers.ts` | 234 Rows                | Reservations                                                                                         |
| `packages/stream-animate/`                                       | 1,779 lines             | Keep as flowdown incremental rendering point (06 performance budget)                                 |

### Enter the editor with the local UI state (reserve, semantic fine-tuning)

| Documentation                                                                                            | Annotations                                                                                                                                |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `LexicalChatInput.tsx`,`SlashCommandPlugin.tsx`,`mentions/`,`chat-input-toolbar/`,`ChatInputToolbar.tsx` | Editor body is local UI state, reserved; Submit Action for Command                                                                         |
| `lib/chatComposerDraftStorage.ts`                                                                        | Keep, Draft press sessionKey Storage (06 Local Table of Attributions)                                                                      |
| `lib/chatSessionScrollMemory.ts`                                                                         | Keep. Scroll position to press paneId Save                                                                                                 |
| `lib/chatAttachments.ts`,`ChatMediaAttachmentPreviewDialog.tsx`                                          | Reservations                                                                                                                               |
| `PermissionDialog.tsx`,`ElicitationDialog.tsx`                                                           | (b) To preserve appearance; Data source modification `projection.pendingInteractions` Answers and corrections `resolveInteraction` command |
| `QueuedPromptList.tsx`,`TodoPanel.tsx`,`MessageChangeSummaryPanel.tsx` Pair                              | Keep Appearance, data source swapping                                                                                                      |

### Not related to review stock

`mcpStore*`,`pluginStore`/`pluginManagementStore*`,`skillStore`,`subagentsStore`,`commandsStore`,`hooksStore`,`whiteboardStore`,`alertDialogStore`,`confirmDialogStore`,`codeCommentPreviewStore`,`modelTrajectoryStore` None of this is within the scope of this session.

---

## E2E and test asset disposal (conversion session documentation network)

There are two layers of a network of documents that are bound to different fates. ** Paraphrasing: The semantic layer describing "what the product should be" is irrelevant to achievement, all alive and appreciated; It's a "how does it prove it's true" certification layer that's tied to the old UI. DOM, extensive reconstruction.**

### Semantic layer: Survive and upgraded to direct material for gold testing

| Documentation                                                                            | Disposal                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/conversation-session-case-catalog.md`(A-J main path case)                          | ** Retains, no change in authority**. Catalog expressly states "not based on current code", v4 CLI Reducer has to make these case all set. Add a new dividend: a lot of "state combinations" in case the expected behavior can sink to CLI Gold testing for Prof. Projection\*\* (sequence of pure events, projection asserted, not required GUI), only interactive/exhibit type case WDIO Layer -- this is the first source of material for the 02-projection gold test set. |
| `docs/conversation-product-state-space.md`,`docs/conversation-protocol-declaration.md`   | Reservations.product-protocol source document, v4 semantic trace chain                                                                                                                                                                                                                                                                                                                                                                                                        |
| `docs/testing/conversation-session-decision-backlog.md` + `decision-answers*.md`         | Reservations. Four. PB-:: The boundary ruling follows this process of workingheet (before the end of Phaase 1)                                                                                                                                                                                                                                                                                                                                                                |
| `docs/testing/conversation-session-environment-fault-catalog.md`                         | ** Retain and transpose two v4 gaps**: it is design-review G-12(`fault.*` reasonCode / `SessionErrorInfo.code` The raw materials, too. E-01 List of failure injections of definitive network confusion devices. Take the material from here when the new protocol is wrong. Don't start another stove.                                                                                                                                                                        |
| `conversation-session-fork/tool/goal-*-cross-product-matrix.md` Waiting for cross-matrix | (a) Retain the base dimension (the combination of the count and the cut is the semantic of the product); The overlay evidence line is zero with the authentication layer.                                                                                                                                                                                                                                                                                                     |

### Validation level: old UI scrapped, rebuilt with new architecture

| Assets                                                                                                                        | Disposal                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/desktop/test/e2e/conversation-session/`(41 specs)+ `manual-review/pending/`(11)                                     | Old UI after deleted DOM/testid The claim is all invalid. ** Not delete files, move them all in first manual-review Semantic** (repeated with existing "Automation + Manual Review" downgrade mechanism): Mark the main directory as pending when wave 1 is deleted, rewritten by catalog after the new UI vertical cut is available |
| `docs/conversation-session-ui-testid-contract.md`                                                                             | For SsessionPane, new UI ** reissued**: pane after positioning protocol to add paneId Dimensions (testid is no longer the only one in the world when it is the session, this is the contract for the new UI skeleton period, and cannot wait for the test period to be filled.                                                       |
| `docs/conversation-session-validation-matrix.md`,`docs/testing/conversation-session-e2e-coverage-matrix.md` and special items | Case retention,** overwhelms zero reconstruction of evidence** (old spec no longer counted). On the gold test/reconstruction WDIO Double-track recording evidence type                                                                                                                                                               |
| `docs/testing/conversation-session-docker-automation-plan.md`,`manual-e2e-ci.md`,`e2e-development-workflow.md`                | Method reservation (replay fixed, Docker segregated, manual-review The promotion process is also applicable to the new UI) and the path and door-ban definition is updated with the new spec directory                                                                                                                               |

### Workflow constraints (no change)

Relation E2E The existing workflow continues to be valid: **Case datalog and coverage matrix are completed before any new case is written, based on existing case pairing with user-confirmation status cutting, confirmation of the semantics of the product before writing the test code **. V4 The new gold test also follows the process -- they just take the "prover" from GUI In the alternative of the assertion being a projection, the semantic origin of the Case product remains unchanged.

## Execute Orders and Columns

> The authoritative version of the execution rhythm is [08-phasing.md](./08-phasing.md) 1-06 in this section: steps 1- 1- 1- 2- 4-M3, 5-M4/M5). The deletion of wave 1 occurs on the M3 branch; Wave 2/3 occurred in M5.

1. ** New prefix**: press 09/10 `@pixcode/protocol` New schema + coalesce pure function + type test (the old code has not been deleted at this time).
2. **CLI Side output projection**: ProjectProjection reducer+compand inbox+ `subscribe(base)`(02/03/04) All gold tests have been completed.
3. ** New UI bone start**: SsessionDataLayer + `apply()` + Single panetimeline (virtual scroll) runs a "subscribe filament sending" vertical cut.
4. ** Delete wave length 1**: new vertical cut-off can be used to delete the entire UI old link (this list 1.1-1.6), and the same batch strips the storee reference for the retention component.
5. ** Delete wavelength 2/3**: delete the old protocol body and derivative type, transfer layer constriction; `pixcodeTaskServiceAdapter` Final deletion.
6. Every wave deletes and runs. `pnpm typecheck && pnpm lint`;"conversion e2e by the previous section"E2E Execution with Test Asset Disposal - Case Catalog no change, old spec down manual-review Visible tags (silent skipping) with new evidence subject to gold test/WDIO Double-track reconstruction.

Risk tip: This path has given up the 08-phasing double-written period and removed wavelength 1 to the new UI available desktop end chat, which is not available, ** has to be completed on a stand-alone branch to be re-integrated as long as possible**; Cell phone remote control with web to keep the old link intact until wave 3 is finished.
