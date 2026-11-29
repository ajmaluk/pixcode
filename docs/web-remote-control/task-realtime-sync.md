# Task Realtime Sync

> Status: V4 wire v3 is currently valid. Desktop and cell phone, attach to the same. host/service/CLI Runtime, but connect, subscribe and separate. `TaskRealtimeBus` Carry on, owner please, stale-run With a route that crosses the host command; It does not save a second status queue, protocol or replayable business state.

Description PixCode task/session Subscriptions, subscriptions, subscriptions snapshot/resync, cross-end input and breakline restore boundary.

## Core non-variant

- Local desktops with SSH/WSL/Docker Desktop window fixed to `desktop-continuous`, go the complete direct data stream.
- Cell phone. `/remote` Fixed with Web remote `web-remote-replayable` Come on, let's go. gap/snapshot Resume flow.
- `clientMode` And profile from a trusted injection by a host attachment; UI-facing Subscribe cannot choose or overwrite.
- Each connection has independent options, butler, fragment assembly with resonc lifecycle.
- All the parties have submitted busy/running Enter Press CLI Serial admission into one order `CommandInbox` FIFO.
- relay/main And only for recognition, pairing, heart beating, `rpc-frame`/app payload with connection-level stream-controlled signals.
- owner/lease/stale-run Continues to guarantee that singles, blocking requests and hindsights are correct, but do not possess conversion facts.

Final input is not variable: each submission must and can only be made `queue / guided row / transcript / explicit rejected|failed|discarded` One.

## Process Model

```text
Desktop attachment A                       Mobile /remote attachment B
{connectionId=A, desktop-continuous}       {connectionId=B, web-remote-replayable}
            │                                           │
            │ MessagePort                                │ relay rpc-frame
            └─────────────────┐             ┌────────────┘
                              v             v
                    one Window Host owning local/remote workspace scopes
                    ├─ connection facade A -> sub-a*
                    ├─ connection facade B -> sub-b*
                    ├─ owner / lease / stale-run routing
                    └─ services -> one CLI runtime
                                      ├─ event log / projection
                                      └─ CommandInbox FIFO
```

Cell phone exists only in an attach to the only Windows Host window of the target desktop local/remote workspace scope; There's no other way. Agent Runtime, Host or SSH/WSL/Docker session. Cell phones are offline to release short life cycles. Attachment. Host/CLI.

Remote workspace link must pass through `workspaceIdentity` and `remoteSessionId`. Identity key use `workspaceIdentity?.trim() || workspacePath`; Cwd only for file reading, writing and process `workspacePath`.

- Relay, just make pairs, heartbeats and... `data.payload` Passage, does not solve the questions, sessions, sstream, mission or snapshot.
- Only workspace Bridge, MessagePort attachment, RPC frama route coordinated with realtime bus, does not read and write directly.
- The cell phone was released over a short life cycle. `BridgeAttachment` Can't destroy what's still running. `HostEntry`, servicees or Agent runtime.
- Only real windows, appquit, popdate enter host shutdown barrier; Minimise to the tray and cell phone attachment unconnected.
- Local workspace and remote workspace both attach to the single window Host; Remote scope first `remoteSessionId + workspaceIdentity/workspaceKey` Positioning logical session, validated by Host verification path/identity. Multiple SSH A logical session can share a connection in a window Host, but a cell phone cannot cross a logical session to access another workspace or create new ones SSH/WSL/Docker session.
- Window Host in `TaskRealtimeBus` Only one registration `hostId`; owner/lease/session Keep pressing. `workspaceKey + taskId` Segregation, session bind/detach , do not sink the replayable state to the Main.

## Trusted Connection And Owned Subscription

Most allocates independence for each attachment `connectionId` and injects a credible connection context into V4 service facade:

| attachment                          | trusted clientMode      | profile      |
| ----------------------------------- | ----------------------- | ------------ |
| Local/SSH/WSL/Docker Desktop Window | `desktop-continuous`    | `continuous` |
| Cell phone. `/remote` / Web remote  | `web-remote-replayable` | `replayable` |

`hello/clientHello` For consultation, wire v3, identification of connections and stabilization of records `clientId`; Client login cannot override host injections connection/profile. At least maintain:

```text
connectionId -> subscriptionId -> {topic, profile, state}
subscriptionId -> owning attachment port
```

By linking the ability to negotiate with `clientMode` Take the same injection path: host in `hello` Declaration `workflowRunDeltas`, the client only declared post to be obsolete `clientHello` Declare that facade then injects the conclusion into the connection's subscribbe. It's with `clientMode`/`deliveryKind` Deal--`continuous` and `replayable` It may be the author of the declaration or the non-declared party. Undeclared subscriber (e.g. version guard has not changed the user to a new old phone page) continues to apply the consolidation button `workflowRuns`, and follows the old run 256-line pliers, so its strict frame check is regularly passed. \*\* The remaining ones are: not in status. `completed` , the actual and unsolved node stays, the balance is indexed to the earliest entries, and the output is still in the original order.[presentation.md](../dynamic-workflow/presentation.md)「The run state the pane draws」).

The same connection resubscribes the same topic to replace only its own old subscription. CLI Next line only write to owning port, ban workspace broadcast and press the cell phone subId Drops the desktop frame. port unsubscribe for one time all subscription of this connection and release buffer/assembly. A slow cell phone subscription cannot affect the desktop or another pane.

## Buffer, Frame and Resync

publisher calculates each subscriber's buffer:

- `<= 500 ops` and `<= 1 MiB`: Normal dry.
- Either upper limit exceeds: the subscriber buffer, tag resync is emptied immediately, and only the latest snapshot is sent next.
- Every physics. JSON/RPC ♪ Frame company requires ♪ `<= 1 MiB`; Magnificent logical snapshot/resume Use the fraction.
- Yeah, that's right. CLI NDJSON, Channel/Socket with mobile play case64 outer JSON , and therefore desktop continuous and mobile replayable will not receive more than 1 mib topic notification.
- fragment assembly upper limit 16 MiB / 1,024, with a maximum of 32 co-opts per consumer, 32 MiB stagging, 30s; Every subscription `logicalFrameOrdinal` Quietly monotonous, the old ordinal replay silently abandoned, clashed with ordinal for id, fault/timeout tombstone; ♪ Short film, conflict ♪checksum/schema Discard the entire assembly, prohibit the part which is applied.
- Use publisher non-destructive (a) Reservation: all PHysical wires are accepted by the transfer before the level of the water is reached; Failed to try again the same logical id/content No new incidents will be cleared up.

`onSaturated/onDrained` It's a connection level signal. Cellular links are good. relay/main Passing to owning attachment, but relay/main Do not explain topic, seq or snapshot. Only the letter that you're going to write about is the letter that you're going to write about. `connection-flow-v1` sideband; Most scope serials, after heavy, to be trusted `connectionId` Rotation `v4/connection/flow`. CLI Saturad only skips that connection reserve/flush, ingest and desktoop continous sibling; Recovered only that connection, cleaned up pause and was withdrawn by the owned registry.

Client apply rule:

1. snapshot complete assembly after whole replacement, never merge.
2. `toSeq <= localSeq` late/ repeat frame silent abandonment.
3. `fromSeq != localSeq` Only one is launched. same-sub ♪ On the way ♪ `v4/conversation/resync`; I'm not sure if you're going to do it, owned decision. topic/profile, the client cannot overwrite.
4. All right, continue flight until logical flight is successful. Once again, resummation upgrades in the same flight `forceSnapshot` No, it's not. ACK Time is clear bright or unlimited.
5. reconstruction or CLI `logEpoch` Change to automatically resubscribe to all active topics.

subscribe ACK It's... `logEpoch` Only admission metadata, does not create base; Only ACK=`resume` And keep it with epoch. ACK=`snapshot` It's gonna disable it to the full snapshot apply. No valid base delta seems to be. fault/overflow Yes, I must. `base:null + forceSnapshot:true`; Full online snapshot is still available base. ACK 30s complete update once force, Force and time out UI is clear ERROR, task-index topic-local fresh-subscribe. After every apply, the same batch of regular online laps will start.

conversation, sessions-index and workspace-config Use of independent water levels and water; A phone topic. gap/fault Do not suspend desktop sibling or empty healthy index/config topic.♪ Runtime restart only old ♪ runtime/subscription, which carries the workspace scope Local/Remote Host flight emiter to stay alive and make the existing listener drive full re-subscribe; The real workspace teardown releases emiter.

## Blocking Events And Owner Routing

Permission, exclusion, terminal and snapshot invalidation can block runtime or decide UI shut-down, which must be visible through an owned subscription to an online connection to the task, or trigger snapshot alignment, not normal owner-only The content filter swallows.

Commands for route to runtime owner include:

- `stop_generation`
- `respond_permission`
- `respond_elicitation`
- /Bot /proxy fallback contact

You must carry your own mand `workspacePath`Options `workspaceIdentity`,`workspaceKey`,`taskId` and current `runId`.-Main `workspaceKey + taskId` Find case and reject stale run. shared-host Main path usually hits the same host manager directly, but cannot be deleted. owner/lease; Now, I'm not sure what you're talking about, but I'm sure you're gonna have to do something about it. bot/proxy And blocking the response still depends on it.

## Canonical Input Queue

V4 Queue no longer by end:

```text
desktop send ─┐
              ├─> CLI serialized admission -> CommandInbox FIFO
mobile send ──┘                  |
                                  ├─ queue item
                                  ├─ guided row
                                  ├─ transcript
                                  └─ explicit rejected/failed/discarded
```

Cell phone V4 bypassed. `IPixCodeTaskService.enqueueTaskCommand` I'm sorry, I'm sorry. Desktop listed busy input will not be left renderer-local queue. The only thing that matters is sending the company to the right place. CLINo change. CLI Order of admission. Every one `ConversationInputIntent` Self-include Save `sourceCommandId`,`queueItemId`,`clientId`, kind, original, attachments, Delivery, sequence and steer/dispatch Status.

guide not applicable, with attachments, compact/verifier Normal Queue in original field when you are busy or runtimer project. empty, limit or runtime project returns visible `rejected/failed`; UI Reservations text and annexes. `editQueueItem` Update in situ, keep ID, location, attachments and source code.

`sendQueuedNow` Fixed execution:

```text
reserve(item) -> stop barrier -> start/promote(item) -> remove(item)
     |                                  |
     └─ timeout/failure -> release ─────┘ # Keep the original item in place
```

Multiple or consecutive clicks on the same item only one request owner.

## ACK Reconciliation and process restart

UI retains 24 hours after QueueItem appears pending-command records until transcript, cancel, fail or discarded. Normal text/goal Saveable for re-issuance Sensitivity saves only digest.

ACK UI call when lost or reconnect `commands/query` 64 at a time `{sessionId, commandId}`. CLI Find order is:

```text
in-flight pinned -> live queue/guide pinned -> settled LRU (512/session)
  -> transcript / message anchor sourceCommandId
  -> timeline marker sourceCommandId
  -> fork child metadata sourceCommandId
  -> discarded input ledger
  -> unknown
```

Same key query and execution single-flight, avoid repeat side effects from the structified window.

`commands/query` shared with execute `keyGate(sessionId|null, commandId)`; New commands are obtained in fixed order. per-session admission gate.in-flight Not with live input LRU Phase out, only settled commands can be eliminated and returned; With session assignment, different sessions can go in parallel. Enduring index constructed by session inert, updated incrementally and used `workspaceIdentity?.trim() || workspacePath` Blocked, full scan of every query is forbidden.

queue only for the current CLI It's reliable within the process. CLI Restart was not entered after transcript/Finaled input returned explicitly `fault.command.inputDiscardedOnRestart` and sustainability `delivery`;`queue/guide` Quiet settlement after the old runtime lapse, only those that do not enter transcript `startNow` or `unknown` Reminds the user to confirm re-isputation and never automatically restores or re-plays it. Normal network breakup still restores current runtime authority Que; Relay, Main and host don't cover the border through private queues.

## Running Stable Fork

Fork earlier when you're going to have your time, you're going to have your time, you're going to have your time. `completedSuccess` The last part of the regulation turn was programmed; Compact remains operation lock.

Running fork only stable transfer, forrk point configuration and goal state before fork point, not copy Que, active/background Work or submission inbox, not shared workspace; Father session continues as it is. The same. `sourceCommandId` Try again to return the same child. completed/idle The existing workspace checkpoint behavior does not expand.

## Current Implementation Boundaries

Key locations:

- `packages/desktop/src/main/webRemoteControlSharedHostAttachments.ts`: Cell phone attach to already host.
- `packages/desktop/src/host/windowRemoteConnectionRegistry.ts` Remote end of window connection/logical Order authority.
- `packages/desktop/src/host/windowHostAttachmentRegistry.ts`\_: credible clientMode with scoped attachment life cycle.
- `packages/desktop/src/main/taskRealtimeBus.ts`: owner lease, stale-run And cross the host route.
- `packages/shared/src/pixcode-protocol-v4/`: V4 fire, topic, command and runtime scheme.
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/`: gateway, publisher, program and ComandInbox.
- `packages/services/src/pixcode-agent/`: connection-scoped V4 service facade.
- `packages/ui/src/v4/`: owned subscription client apply, pending-command Reconciliation with prevention story.

relay/main No additions session/task stream, queue, snapshot or fork state of business; These states must be able to be met. CLI projection/event Log with command lookup restored.

### 2026-09 Virtual Project Directory Navigation

The final navigation position of Web is separated from the actual viewing status: `mobileViewState` It's still being used for recovery. `mobileTaskView` Only the complete task address that is currently displayed by connecting to the front desk. I'm not sure what I'm talking about. Home/Immediate cancellation of backstage/draft/covered or disconnected; The new pair and the Bridge intergenerational rejection of the old news, reconnecting requests for a new declaration. Main saves only instant connection/sees facts and sends them, without writing unreading the task. The only writer that works with the full address to complete and view the event, following the original tasks-index marker CAS (b) Detoxification; See you at the contract. `../task-list-refresh-semantics.md` is connected to a Web view status.

The remote replayable Bridge sidebar directory uses a visible consultation window directory service group (`window-project`,`window-remote-projects` Read-only `window-project-changes`). Business owner remains the same Windows Host; Original in the workspace project/broadcast The passage is still Source. The consumer of a directory chooses to read, write and change events at the same time, instead of replacing the file, configuration, reference, etc. in the window directory. (a) The capability group is missing to retain the old end path; A statement of support for a readiness failed to make a manifest error. The ability does not add attachment, real-time copy or Agent. See you on the full contract. `wide-screen-task-list.md` . The current project directory boundary.

(a) Mobile phone home reuse ProjectSidebar, which is read through the current base entry line collection for the Host project; Cell phone, shell, only owned home/chat Returns the status with the browser.`workspace-bridge-open.project` It's strict. projectId/hostId Intent, projectService of the window Host is ready to execute the directory by mail. It allows the creation or reuse of directories on online physics, logical scope, and does not allow the creation of hidden new physical connections, host or Agent. Preparation of pre- and post-censorship checks of intergenerational, project entry and physical connectors of members; Only keep the current navigator. RPC Promise, retesting the distribution directory without repetition for the same Bridge information, canceling/ closing/subsequent navigation and rendering late results invalid.

Host returns trusted workspaceIdentity, remoteSessionIdCwd Backwards shared-host Attachment creates a mobile phone that is available Bridge. Item/provider/The initial input will only be transmitted during the Root interface in Web, the Main without a draft or task business status. Desktop direct continuous, mobile snapshot/gap Recovery, owner/lease and CLI The stand-alone rule for ComandInbox remains unchanged.

Renderer has existing coposer persistent: press workspaceKey It's... `__draft__` scope Save Optional projectId, with text/model. Root rebuilds or pages restore this choice before prewarm; New uncategorized draft writing for visible NULLClear. taskId History opens first. Not after a long mission. projectId Copy to session partner scope; Attribution of submitted tasks is still only owned by the Host app library. Main, Relay and shared-host None of the drafts are held.
