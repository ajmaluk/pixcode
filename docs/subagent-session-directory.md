# Subagent Session Directory

## Goals

Parent Session subagent state uses one read-only projection driving Activity capsules and overlays, subagent directories, and invalid-tab cleanup together. The directory shows only Agent/Task calls in the current valid conversation branch reliably associable with persisted `subagent_child` sessions, without creating placeholder sessions or new database tables.

Workflow activity does not enter this projection, and existing Workflow data structures and interactions remain unchanged.

## Authority and Queries

```text
child runtime ── persist subagent_child session ── SubagentSpawned/status/stopped
                                                   │
                                                   ▼
CLI ProductProjection V4 snapshot.subagents
├─ revision
├─ childSessionIds[] (current branch manifest)
├─ running[] (complete, unpaginated)
└─ endedTotal
       │
       ├─ desktop-continuous ────────────────┐
       └─ web-remote-replayable snapshot/gap ├─ UI pure consumption
                                             └─ UI queries ended paginated details only via session/subagents
```

- V4 `snapshot.subagents` is the sole runtime authority for the current branch; composer counts, status summaries, running items, and child-tab invalidation cleanup all consume this projection directly, without issuing separate `session/subagents` queries to rebuild running state.
- The UI consumes only ended-detail keyset pagination from `session/subagents`, without participating in running-member counts or tab manifests; old running/manifest fields in responses serve only protocol compatibility and CLI cold-recovery validation and are no longer renderer authority.
- Before `SubagentSpawned` becomes externally visible, child sessions must already persist and be readable as `taskType=subagent_child`. Run, background start, and resume use the same order, without projections announcing nonexistent children first or self-healing through renderer delays, polling, or Session switching.
- One CLI projection commit atomically updates `childSessionIds`, `running`, `endedTotal`, and corresponding Agent rows; the UI does not re-stitch between events and queries. `revision` increments only with that projection commit, and late or duplicate deltas must not roll back state.

- Active branches use append-only transcript `keptMessageIDs + branchCutAfterMessageID` semantics; compact compresses only provider context without deleting directory members.
- Children on old branches removed by edit/retry immediately leave projections; forks inherit reliable ended `childSessionId` references copied in transcripts, without inheriting original Sessions' runtime state.
- Association preferentially reads `childSessionId` from tool output/metadata; when foreground completion results have only stable `agentId`, construct by the Agent runtime's formal `sess_subagent_{agentId}` identity rule and re-verify that corresponding sessions exist with `taskType=subagent_child`. Running foreground uses parent event log `parentToolCallId -> childSessionId` relations and must still hit active-branch tool calls; do not guess by titles, times, or list positions.
- Already-running children usually persist after model requests, tools, or cancellation failures; if failures occur before first persistence, or historical records cannot reliably prove child associations, do not show stubs.
- `running` includes foreground, background, blocked, and waiting; success, failed, cancelled, and lost uniformly belong to `ended`, each retaining its specific status.
- Children still running when previous-generation runtime processes exit (started before this process, no live facts in this process, child not persisted after this process started) no longer count as running; terminal states written by old processes in output-directory `metadata.json` (stops, failures, completions at normal shutdown) still display as cancelled / failed / success, with stateless ones marked `lost`. For criteria and interruption reminders to models, see [Subagent Tool "Agents Left by Previous-Generation Runtimes"](../apps/pixcode-cli/docs/design/v2/tool/07-subagent.md).
- Cold recovery first rebuilds rows from persistent transcripts, then validates membership with verified `taskType=subagent_child` facts in session stores; fuzzy, unpersisted, or branch-cut-removed references in old history cannot enter `snapshot.subagents`. Running recovery state is completed by runtime overlays, without guessing from historical titles or times alone.
- Ended query responses carry independent query `revision`, using stable keyset cursors, 20 items per page, newest first. `snapshot.subagents.childSessionIds` is the current branch's tab invalidation list, not a second display dataset.

## UI Contract

```text
Activity capsule
├─ Running items: Bash / standalone Subagent / Workflow top-level counts; Workflow-internal Agents deduplicated
└─ All in this batch ended: retain results until next successful send

Activity overlay
├─ Current running items and this batch's ended items; details openable, controllable running items provide Stop
└─ Subagents · N -> open or reuse Subagent directory tab (N is the complete ended total)

Subagent directory (desktop / ordinary Web)
├─ Running (unpaginated)
└─ Ended · N
   ├─ newest first
   └─ Show 20 more
```

- Activity running counts total Bash, standalone Subagent, and Workflow top-level items, displaying "Activity N"; `snapshot.subagents.running` includes foreground, background, blocked, and waiting together and cannot narrow to "background". Workflow-internal Agents deduplicate by protocol identity.
- After all in a batch end, retain completion/stop/failure summaries; next successful sends clear them, failed sends retain them. Show no capsule when only cleared history exists, without adding resident capsules for directories.
- Historical directory entries sit at Activity overlay list bottoms, without establishing "Agents" collapsible sections.
- Activity running items use V4 `snapshot.subagents.running` as the fact source for child identity, display, and Stop capability. Only when runtimes confirm current executions support single-item stopping do running items carry `stopControl` (`taskId` and this execution's `executionId`); the UI no longer associates `backgroundWorks` to infer Agent Stop or guesses by agentId, titles, or times. Clicking sends the parent session's `stopSubagent`, with that session's runtime validating task ownership, execution identity, and unfinished state; late commands cannot stop new executions of the same agentId resumed via `SendMessage`. Without capability fields, show no Stop. Buttons prevent detail-click bubbling; disable duplicate operations during requests, make failures visible, and after success wait for authoritative projections to remove running items without UI pre-deletion. `cancelBackgroundWork` still serves existing Bash/Workflow controls without expanding its semantics.
- Stop ends only target children, without cancelling parent turns or other children. Foreground cancellation returns stop results through original Agent tool calls, without background terminal notifications or rewriting stopped tasks as failed; background follows killed notifications and `SubagentStopped(stopped)`. Artifact-write or notification-enqueue failures still cancel targets and publish end events, then explicitly report failures without rolling back killed. End events carry `executionId`, with projections rejecting late terminal states from old executions. When completion and stopping race, commit only the first-arriving terminal state, without the other side overwriting or duplicate-notifying.
- `stopControl` is current runtime capability and does not persist as historical permission. Cold recovery rebuilds only membership and display; old events, invalid children, ended tasks, and running rows without live-runtime proof provide no Stop. Desktop continuous and mobile replayable consume the same projection, with runtime validation still performed at command execution.
- Directory items use 20px `WorkflowAgentFace` (completion badges scale proportionally with the same SVG), following agent configuration colors (absent colors by type name). Running uses running expressions, waiting/blocked waiting expressions, success completion badges, failed failure expressions, cancelled/lost static display; completion states show only avatar completion badges without repeating status text; other states retain localized text.
- Avatars vertically center with first-line content, aligned by actual line height without fixed top offsets. Titles, statuses, and relative times occupy first lines, summaries or errors second lines; titles `text-ui-base`, statuses, summaries, and times `text-ui-sm`. Remove duplicate in-page titles; hide running groups and their empty states when no running items exist, with ended lists directly at top. Directories are read-only without new stop/cancel controls; data, ordering, pagination, and original-session navigation remain unchanged.
- Live completion moves the same items out of running and updates `endedTotal` through V4 projections; directories then merge those items to tops through ended-only queries, retaining loaded pages and scroll positions.
- Directory tabs use 16px neutral static `SubagentCollectionIcon`, vertically centered with titles, without showing individual agent states or completion badges.
- Directory tab stable identity is `subagent-directory:{workspaceKey}:{rootSessionId}:{parentSessionId}`; child tabs are `subagent-session:{workspaceKey}:{rootSessionId}:{childSessionId}`.
- Clicking directory items reuses unified child-detail open requests. Repeated clicks within the same root reuse; original Sessions and fork roots differ and can therefore each hold tabs pointing to the same historical child.
- When edit/retry invalidates children, automatically close corresponding detail tabs without entering "Recently Closed"; if the active tab is that tab, prefer returning to open directories, otherwise to previous visible tabs. Compact does not close tabs.
- Directory tabs and child tabs persist only in renderer memory, without cross-refresh recovery.

## Multi-Client Boundaries

- Desktop and ordinary Web provide directories and pagination.
- Mobile `/remote` provides no directory; Agent/Task and Running rows can still open child details in existing right drawers.
- Desktop continues using `desktop-continuous`, mobile continues using `web-remote-replayable`; both consume the same V4 `snapshot.subagents`, with mobile reconnection still recovering through existing snapshot/gap. Ended-only queries reach the same CLI/runtime through current trusted host attachments, without adding state in relay, desktop main, or Hosts.
- Remote workspaces carry through `workspaceIdentity` and `remoteSessionId`; identity keys are always `workspaceIdentity?.trim() || workspacePath`.

## Accessibility, Themes, and Internationalization

- Directory sections and items use semantic headings, buttons, and visible focus; status cannot be expressed by color alone.
- Use `DESIGN.md` surface/text/border/semantic tokens, compatible with PixCode Light/Dark.
- Copy goes through zh-CN/en-US locales; titles and summaries allow long-text wrapping or truncation without depending on Chinese lengths.

## Persistent Workspace and Execution Directories (2026-10-26)

- Bash `cd` modifies only execution cwd. Agent sub-runtimes inherit parent runtimes' stable workspacePath / workspaceIdentity, with body text and parent-child relations still persisted by the CLI.
- When historical auxiliary sessions lack workspace identity, allow following persisted parentIDs to directory owners, with old cwd possibly differing from owners. Allow opening only when final owners' paths and identities both match requested workspaces; explicit external identities, deletions, broken chains, and cycles all reject. Do not write children as ordinary Host tasks.
- Metadata queries, explicit resume, desktop continuous, and mobile replayable cold subscriptions use the same parent-chain determination. Host reverse callbacks consume only CLI-validated directorySessionIds, without reverse-querying blocked CLI queues.
- Regression must actually create Agents after Bash cd, inspect SQLite identities, then restart and open historical body text; historical wrong cwd needs separate coverage, without substituting new-data tests.
