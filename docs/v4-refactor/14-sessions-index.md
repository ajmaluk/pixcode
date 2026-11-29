# sessions-index Topic Current Specification

Update: 2026-07-22

`sessions-index/<workspaceId>` is the session activity and real-time details data source for the sidebar and tasklist. Last task line assemble by `tasks-index.sqlite` (b) Decisions; The lack of summary means only that real-time details are not yet available and cannot be used to delete the left line. Schema at `packages/shared/src/pixcode-protocol-v4/sessions-index.ts`; CLI projection/publisher With UI store/transport I've put it in the main link.

## Positioning

- CLI Authority, client read-only: list does not scan reviewrows extrapolate session status; This authority only covers the session activity and details fields, and does not cover the duration of the list line existence.
- Workspace dimensions: `workspaceId = workspaceIdentity?.trim() || workspacePath`.
- Confrated state of update: the same session updates only the final summary; Breakline press snapshot to resume, not treat it as a full event log.
- With respect to review topic: index provides a summary of the list. `conversation/<sessionId>` Provides complete rows, config, control and action.

## Schema

### Summary of closed-protection activities (2026-11-12)

`SessionSummary.hasCompactWork` It's an optional Boolean field. It's currently snapshotd. `control.activeWorks.some(work => work.kind === "compact")` Pumpkin. New CLI Always write a boolean value; When the old frame is missing, read in false, and the cold storage summary does not resume running compact. This field is involved in summary adjudication, and both the beginning and the end of the field must result in the output upsert.

Desktop close protection by ssession heavy: `phase` Yes. `prewarming`/`running`,`hasBackgroundWork === true` or `hasCompactWork === true` Either is active. Do not change the meaning of the face, list spinner or permanent task status. I'm going to make sure that you're going to be all right. activeWorks, manual terminals and future automated missions do not add additional protection conditions.

Most's established. task-index Syncer Number of spin-offs after application of full snapshot/Incremental batch, reuse taskRuntimeReporter Report to Main. Initial snapshots must also be reported on current activity and should not be omitted from the quiet library; The same session is counted only once at the same front/backstage/compact. (b) Runtime unviable to withdraw the intergenerational contribution and the old frame cannot be revived; New snapshots such as new generations set a baseline and dissose releases zero. Retrieve the recently confirmed count and should not pretend that the task is over by resubscription for a short time.

```text
CLI session snapshot -> sessions-index summary -> Host syncer atomic reduction -> Main activity count -> Existing exit confirmation
```

I'll see you at the closing and receiving border. [Session activity exit confirmation](../desktop/session-activity-close-confirmation.md).

`SessionSummary` Current includes session identity, workspaceId, Facebook, title and title source, parent session, creation/activity time, usage summary, and permission/user-input is the lightweight count. It cannot carry complete input payloads or tasks-index Organizational state.

Frame-compliant V4 topic 5 sets:

- subscribe / unsubscribe;
- snapshot;
- delta(`session.upserted` / `session.removed`);
- seq/logEpoch;
- resync.

schema boundary:

- **sessions-index Pure session status**,** excluding pin/archive/groups**: Organisation (user-to-list labels) by host side tasks-index.sqlite Slim CRUD(pin/archive/groups Three sides), sidebar status layer ** client join** - belongs to M52, does not enter topic, does not damage schema freeze.
- ** Unread schema**: Unread belongs tasks-index Organizational state, in `unreadAt` and pin/archive Parallel queries and on clientjoin; `lastActivityAt` It is only responsible for the sorting of activities, and changes by unreading or writing are prohibited.
- **Strategic identity does not enter schema**: `cronAutomationId` belong to tasks-index Sustained metadata, continue with `tasks.meta_json` / `cron_automation_id` To authority. All sessions-index The derivative list must be pressed while the client is meeting the top job `taskId` Fill the field back for workspace, grouped, Timeline and pinned/archived Unanimous judgement. It's forbidden to rely on only `SessionSummary` It's also forbidden to destroy frozen ones for that reason. sessions-index schema.
- ** Block interactively into light summary**: sidebar needs to be synchronized permission/userInput Attention, but do not subscribe to full-text conversionrows. Summary only carries options kind/count Summary; Fulling investment payload still belongs only to conversion snapshot.
- **archived not to enter sessions-index**: Archiving lines and partitions attributed by tasks-index Provides that the session is available for the client to rejoin.

♪ With a lot of water, water, water, water ♪ `isDraftSession` Filters, without entering the sidebar; Event after first input raised to full session fan-out Just add it to the index.

## CLI Write Side

```text
session runtime/product projection event
  -> SessionsIndexProjection.deriveSessionSummary
  -> SessionsIndexPublisher upsert/remove
  -> conflation + seq/logEpoch
  -> owner subscription wire frame
```

### Events fan-out rhythm

Default for each session event fan-out Once: A summary changes, and flashes to the list subscriber. The high frequency event stream must be down in advance, otherwise the subscriber to the list will recalculate the tab line according to the frequency of the event:

- `ModelStreaming`(The volume flow increment) does not trigger any list recalculation at all, previews are updated at turn-off or other events;
- `DynamicWorkflowRunProgress`(workstream running progress, running hundreds of times per second) Press the leating + trailing window to release immediately after silence. `WORKFLOW_PROGRESS_INDEX_FANOUT_MS`(250 ms) Follow-up progress in the window is consolidated into one release at the end of the window. Sidebar Run Rows `workflowActivity`) therefore no more than 4Hz, the final operating condition is still delivered in one window;
- The rest of the events are published immediately. Any instant release that occurs in the window satisfies the pending tripling and cancels it without repeating the frame.

The rhythm changes only the frame rhythm: `record.updatedAt` / `lastActivityAt` The semantics and the order of deltas remain unchanged. The window timer is held by a session, and the session cleans up with the Gateway device must be removed and the process must not be stopped.

Cold subscription first constructs a light summary from a persistent session store, then overwrites it with the live program of the current book session. Remote workspace reading must resolve the complete character to the actual directory execution path, and press the full `workspace_id` Exact filter:

- Local session continue with path + `workspace_id is null`;
- Remote session writing complete `workspaceIdentity`;
- Old `workspace_id is null` Data cannot automatically use the same path to form a certain distance;
- Different path. SSH/WSL/Docker I can't see each other out there.

### 3.3.6 SSH/WSL History Session Upgrade Compatibility

3.3.6 When creating a remote session, CLI session store has not been sustained `workspace_id` but remote host's `tasks-index.sqlite` Full Pressed `workspaceIdentity` Segregation missions. Therefore 3.4+ Initial subscription SSH or WSL `sessions-index` Allows host to test index of the current education `taskId` As limitedlist with subscribe CLI. CLI Only one-time attribution migration can be made for a session that simultaneously meets the following conditions:

- `session.id` In allowlist provided by host;
- `session.directory` This is exactly the same as the actual path that you will solve;
- `session.workspace_id is null`;
- The current topic is a legal remote workspace information.

Migration must write the current atom to the full `workspaceIdentity`, then construct snapshot under normal strict conditions. The coverage of the session is already forbidden with other opinions; Local routing prohibits consumption of the allowlist; Empty empty listlist prohibits degradation to path-based acceptance. Allowlist by host press exact `workspaceKey` From tasks-index Read, only undeleted GLM task, limit to sessions-index Maximum of single cold seeds, avoiding different paths SSH A string reading or no bounds magnifying protocol frames. tasks-index If you cannot read, you must abandon the migration of old data and continue to subscribe strictly to it, and the current session list must not be blocked by compatible logic.

You can't be tied to a migration opportunity. `sessions-index` The first construction of the publisher. It's the same thing. `workspaceId` The cold seeds and the migration must be symmetrical; Following subscriptions must be re-executed with claire et al. and re-compressed to read story after completion of claim. Even this one. `claimedCount = 0` It is also important to complete the rereading, as the last implementation may have been successful, claim, but failed before reading or merging the summary. After reading successfully, the previously missing summary must be merged into the existing publicsher and as normal `session.upserted` delta pushes to existing subscribers; Migration or reading failed only to allow the current subscription to follow the current strict snapshot and not to leave a " migrated " mark, with subsequent subscriptions still available. Rereads only the previously missing stock digest from publicsher added to index, existing live or old torrent summaries continue to be updated by the existing event projection and cannot be covered by cold storage default downgrades.

```text
Same as workspace subscription A (no allowlist) -> strictly read/initialize publisher
                                      |
                                      v (serial boundary)
Same as workspace subscription B (with allowlist) -> idempotent claim -> strict reread -> merge + delta
```

Local workspace does not consume alllist and does not enter the migration branch. `workspace_id is null + directory` There are already queries and life-cycle synonyms for the publicsher.

3.4.2 Used to show usr WSL identity(`remote:wsl:<distro>:<user>:<path>`) Error parsing to execute path, resulting in partial persistence of session `directory/path` to be written in itself, or `<workspacePath>/<workspaceIdentity>`. The cold must be repaired before it recovers before it can be changed to a certain, reversible historical pattern:

- `workspace_id` Accept only legal remote idity when it exists and restore the two contamination patterns to the identity `workspacePath`; Normal path, legitimate subdirectories are not rewritten; Contains data from an unknown form. fail-closed;
- `workspace_id is null` At that time, only the current legal restoration of workspace can be fully demonstrated from the pollution pattern described above; The restoration must be written atoms. `workspace_id + directory + path`; Write to unhit must read again, only the simultaneous request has been written to the same character and true `directory/path` , and then continue with the recovery session fail-closed, proscribe materialisation runtime;
- The path fixer for which an active is already available must only be updated `directory/path` & & & Quick Quick `time_updated` The narrowness CAS forbids re-use generics that send facts back together with Title, Summary, Mission, River, Archive, etc. `updateSession`; CAS Reread and re-decide upon failure to hit the temporary writing disc, which may exceptionally continue this recovery and preserve the opportunity for a subsequent re-test using the same certainty memory result;
- The repair must not depend on the client mode or change the desktop `continuous` With Mobile `replayable` The news is that the border has been restored.

```text
host task allowlist + clean path + null identity -> atomic claim -> strict sessions-index read
known polluted path + proven remote identity     -> path repair -> runtime materialize -> resume
unknown/mismatched shape                         -X-> no claim / fail-closed
```

Remote analysis must fail-closed: Any by `remote:` None of the first workspace ids that do not match the uniform parser can retreat to a local path. This fixes the root cause of 3.4.2's error, rather than adding a lid to the sending button.

Achieved entry:

- `packages/services/src/pixcode-agent/pixcodeAgentService.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/v4-bridge.ts`
- `apps/pixcode-cli/packages/adapters/src/storage/session-store/repositories/sessions.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/sessions-index-projection.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/sessions-index-publisher.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/sessions-index-publisher-registry.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/v4-gateway.ts`

## UI Read Side

`agentSessionsIndexTransport` Transfer the service V4 frame to `SessionsIndexStore`. Store atomic application snapshot, requesting continuous delta; Gap, Runtime General Change or Fire Assembly Fall trigger response, when restoration fails fail-closed.

\_Other Organiser `existing-only` runtime policy.(c) scope acquire only for observation; workspace Agent Still not running, store enter `dormant`, do not start spawn, don't count as hydration, and don't live previous `running` Consider it current activity. The continuation of the campaign tasks-index Show. Show draft preheating, opening session, sending commands or other real running entrances are only available when domant store Host task-index The syncer dormant state must install a workspace level before the first avalable sessions-index/workspace-config frama listner, launch subscribe to ensure that the same stdio read ACK After the promise resolve continuation/subscription The intimacy route that arrived before the effect was effective is not lost. Follow-up runtime extension to reuse the same group of listners, only resubscribe; Runtime unviable Unsubscribe and retry and return to dormant.

```text
restored inactive workspace -> tasks-index row + dormant observer -X-> Agent spawn
explicit runtime operation  -> runtime available -> install listener -> fresh subscribe -> live detail
runtime unavailable         -> clear live ownership/retry -> dormant -X-> implicit restart
```

`start-if-needed` (a) Only for access with a clear user/system implementation intent; , grouped/timeline/pinned/archived Consumers and Host task-index Syncer can't use it. Runtime Lifecycle and Subscription both press `workspaceIdentity?.trim() || workspacePath` Segregation.

Main's local cold-start preheat list is another clear system intent: when restoring multiple local workspaces, select only the last workspace (ceiling 1) that was activated for the first time `InitLocal` Hand it over to the same Host. Host has completed the re-use of this target `initializeWorkspace` Paths;`recentProjects` Keep it with the other resourceed workspaces. Preheat failure is not filled with other workspaces, renderer reload only reattach has host, far away shared-host/mobile Attachment doesn't consume or expand this local list.

Same endpoint + workspaceKey The multi-consumer pass. `sessionsIndexRegistry` Share store/Subscriptions and quotes. Multiendpoint `workspaceSessionsIndexSubscriptionSet` Scope:

```text
Already has local-A + remote-A
  -> Added remote-B: retain A's store/subscription, only acquire B
  -> Delete remote-B: only release B
  -> service generation replacement: only replace the affected scope
```

This rule avoids breaking the list of ready when new remote endpoint hydrates. Remote pane must use its own endpoint service, not local `__base__` Query the same path session.

Achieved entry:

- `packages/ui/src/v4/agentSessionsIndexTransport.ts`
- `packages/ui/src/v4/sessionsIndexStore.ts`
- `packages/ui/src/v4/sessionsIndexRegistry.ts`
- `packages/ui/src/v4/useSessionsIndex.ts`
- `packages/ui/src/v4/useWorkspaceSessionsIndexItems.ts`
- `packages/ui/src/v4/workspaceSessionsIndexSubscriptionSet.ts`

## and tasks-index # The Join

tasks-index It is not an easy task for us to be able to get a better understanding of what we are doing in the world. sessions-index Just press `workspaceKey + taskId(sessionId)` Overwrite real-time field of life:

- pinned / archived / group membership;
- unreadAt;
- The search text or slim metadata is required for compatible list queries.

Client Projection Use task-index Row left watch: summary hit to patch up case, lastActivityAt, Background work, sending input and session titles; Summary to keep a long line and forbid from history when missing `status=running` Inducing spinner. New but not yet stored task is only available by Enderer optimistic/live Overlay is shown on a temporary basis.

Organisation does not change sessions-index# And so # `taskListMembershipVersion.ts` Visible triggers for membership relapsing; Can't wait for a non-existent index delta. Job creation will change as well. tasks-index \_Other Organiser `task_created` I'm gonna have to replace it with that. task-row/membership Read. You can't just update the session activity, otherwise the old membership project will continue to block the new line after it's down. Project/Timeline/Grouped Outside.

## Restore with multiple-end borders

- Desktops online limitable access can consume the same index authority, but individual access exists independently.
- relay/main Do not cache index, do not put a client saturated/resync Status broadcast to other clients.
- snapshot is the overall replacement for the current workspace; The old frame must be discarded.
- Inindex's seq serves only the continuity of subscriptions and does not represent a business history that can be replayed permanently.

## Test Borders

Evidence should be provided at least at the following levels:

- @salms: session Summary / snapshot / delta / topic schemea and free codec;
- CLI: projection, publicization, cold seeds, draft filtering, remote education;
- UI: snapshot/delta/gap, store quotes re-used, multiendpoint differential life cycle, listjoin;
- WDIO: New, open, renamed, archived/deleted list visibility, and remote list without strings.
- : single window restores multiple local workspaces only allows active workspaces selected on start-up this 1 visible preheat runtime; Expand Any task-list View cannot be added Agent Number; Outside of the list workspace can only be started by opening/ sending/backstage task portal in a visible manner, runningtime unviable after passive observer cannot be pulled back up.

Existing tests in the overlay matrix are automatically overwritten; History M5 list or suggested file name cannot replace test evidence.
