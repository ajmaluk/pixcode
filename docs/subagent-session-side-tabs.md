# Subagent Session Side Tabs

## Goals

The subagent detail entry in a parent session's Agent tool block uses the workspace right-side shared panel rather than
workbench split panes. After obtaining a child session target, the user clicks the Agent summary row or presses Enter/Space
to directly create or activate a right-side tab, without first expanding tool details and then clicking a secondary button. Each `childSessionId`
corresponds to one complete read-only session tab, so it is not limited by the workbench maximum of 4 panes, while ordinary
session split capability remains unchanged.

Scope: child detail entries on desktop, ordinary Web, and mobile `/remote`. Desktop and ordinary Web
use right-side tabs; mobile
`/remote` reuses the existing right-side drawer. The subagent directory and pagination are provided only on desktop and
ordinary Web. This feature does not change owner, lease, snapshot,
queue, or replayable recovery semantics.

## State Model

```text
workspaceKey = workspaceIdentity?.trim() || workspacePath
├─ workspace shared tabs: Git / Browser / Code Viewer / Terminal / ...
├─ root session A
│  ├─ child A1 -> Explore project structure
│  └─ child A2 -> Analyze dependencies and config
└─ root session B
   └─ child B1 -> Explore source code features

Switch parent task:
  tab bar = workspace shared tabs + current parent session's child tabs
  other parents' child tabs remain mounted and subscribed, but hidden and unfocused
  switching back to a parent restores that group's order and last active item
```

- The UI explicitly distinguishes `rootSessionId` (tab grouping), `parentSessionId` (direct lineage), and
  `childSessionId` (detail subscription target). For a first-level child, root and parent are the same; a subagent tab's
  stable identity is `workspaceKey + rootSessionId + childSessionId`, and repeated clicks only activate it.
- Titles uniformly use the task `title` provided by the entry: the Agent summary row passes its visible title, and the Running panel passes
  the `session/subagents` projection title. When the same child is reopened, the latest non-empty title is synchronized; only when the title is empty does it
  fall back to the localized "Subagent", and it must not append `subagentType` or a number.
- Subagent tabs are stored only in renderer memory and are not restored across refresh. Workspace shared tabs follow the existing
  workspace-level in-memory semantics and are not changed to session level.
- Close, close others, and close all act only on the currently visible set; hidden child tabs of other parents are unaffected.
  Recently-closed records are isolated by parent session.
- All unclosed child tabs retain a `SessionDataLayer` lease. The inline preview and right-side detail of the same child reuse
  data-layer reference counting and do not establish duplicate transport subscriptions.

## Summary Row Interaction Boundaries

```text
Agent / Task summary row activation (never expands)
├─ childSessionId + open callback available
│  ├─ ordinary desktop / ordinary Web -> create or activate right-side read-only tab
│
└─ mobile /remote -> create or activate a read-only tab in the existing right-side drawer
   └─ child not yet projected or failed before startup
   └─ static single-line summary; not clickable, creates no temporary tab
```

- In direct-open mode, the whole summary row is one action entry, reusing the existing focus ring and supporting mouse, Enter, and Space.
- Direct-open mode exposes no `aria-expanded`, shows no expand arrow, and mounts no inline details; reactivating an existing tab only
  expands the sidebar and focuses that tab, without toggling the sidebar back to closed.
- When a child is not yet projected, the sidebar does not open automatically; when the target later arrives it only switches to clickable mode, and only a later explicit activation
  opens the sidebar.
- No duplicate "Open on the right" button is retained beside the inline Prompt title.
- Agent and the Claude Code-compatible alias Task use the same rule; Workflow activity is not part of this feature.

## Conversation Read-Only Details and the File Rewind Exception

The right-side detail reuses the complete `SessionPane`/conversation projection and displays the complete timeline, status, tool cards,
file summaries, and read-only diffs. The detail's conversation capability remains read-only, prohibiting composer, user manual retry, edit, fork,
stop, and permission/elicitation responses; single-turn workspace-only file rewind is the only explicit write-capability exception.
The read-only status of provider automatic retry is not a manual retry operation and may be displayed at the bottom of the current running turn.

```text
child turnHeader.actions.canRewindFiles && child availability.rewindFiles
├─ false -> rewind button disabled; send no query/command
└─ true  -> fileRewindPreview(childSessionId, turn target)
            ├─ unsafe/ignored -> write no files
            └─ safe -> applyFileRewind(childSessionId, turn target)
                       -> restore the real workspace
                       -> child RewindTriggered(scope=workspace)
                       -> session_entry persists rewind state
                       -> child file summary shows rewound
```

- Rewind strictly follows an ordinary session's single-turn, workspace-only, all-or-nothing semantics; it does not rewind the whole child
  session, does not trim or rewrite child/parent chat history, and provides no reapply.
- The gate reads only the target child's own projection/action; the parent task may still be running. Modifications to the same file by external actors or the parent task
  continue to be judged unsafe by the preview hash safety check, with no new cross-session parent busy guard.
- Apply updates only the child turn's rewind state and real workspace files; it does not rewrite the parent Agent row, the Subagent
  directory, the parent task aggregate, or the parent session timeline.
- Child cold resume establishes a new raw event epoch with `SessionResumed`; the gateway resets only the raw cursor,
  while the external transport sequence remains monotonic, ensuring a subsequent `RewindTriggered` is not misjudged as a duplicate by an old child high-water mark.
- `readOnly` cannot be turned off wholesale. The UI uses an explicit workspace file rewind capability exception, avoiding mistakenly opening
  composer, edit/retry/fork/stop, or blocking interaction responses.

The parent conversation no longer mounts a lightweight child output preview. Foreground and background subagents,
as long as a `childSessionId` exists, can be opened
through the summary row. When the child's current projection contains `control.lastError`, the read-only detail directly displays a compact
error notice; no timeline row, protocol field, or persistence contract is added for that notice.

Child details also display two kinds of child-owned model facts:

```text
Running provider retry -> snapshot.control.apiRetry -> current turn bottom x/total
Fresh child actual model -> ModelSelected(previousModelRef=null, modelRef=X)
                     -> model_change(undefined -> X) -> "Using X" with no switch arrow
```

- Provider retry lives only in current CLI/runtime memory; it disappears after effective model progress or turn terminal state and is not restored on cold start.
- The first actual model is persisted through the child transcript's `model_change` and remains visible after cold-start hydration.
- The public projection recognizes only an explicit `∅→X` model boundary and does not store or judge a Subagent-specific origin.
- Main and child reuse `SessionPane -> ConversationTimeline`; no second state component may be added for child.
- Neither fact enters the parent Agent summary card, changes the child read-only gate, or adds a parent mirror.

Child details continue to pass through the open callback and explicitly inherit `rootSessionId`; the current runtime prohibits a subagent from spawning
a subagent, so only the recursive UI identity and reducer contract are retained here, without restoring nested runtime capability.

## Real-Time Event Boundaries

Root cause: the child runtime writes raw child events into the child event store, but the original event sink converted only
some tool activity into parent mirror events. When the UI first subscribes to `conversation/<childSessionId>`, it can hydrate from the
store, but subsequent raw events do not enter the child publisher, so content stays at the snapshot from when it was opened.

```text
child runtime append
├─ raw child event -> child event store
├─ raw child sink -> route by event.sessionId -> publisher(child)
└─ selected mirror -> publisher(parent)

publisher(child) -> SessionDataLayer -> inline preview + all open child tabs
publisher(parent) -> parent timeline/index/legacy delivery
```

Implementation must satisfy:

- After a raw child event enters the bootstrap sink, it ingests only `publisher(child)` and returns immediately; it must not bump
  parent `updatedAt`, enter parent legacy delivery, or pollute the parent timeline.
- Existing selected mirror events continue to take the parent path with the parent session id.
- When a running child already has a live publisher, subscribe/rows hydration must not additionally cold-resume; only when
  neither a live publisher nor a session record exists is the historical session recovered.
- A completed historical child can still be reopened and hydrated through the parent session entry after renderer refresh.
- File summaries use the artifact reader shared by the child event log and parent runtime; a read-only child tab does not use the
  parent runtime to execute rewind.
- After a child completes and releases its live runtime, the `runtime/workspace_checkpoint` session entry must rebuild the child checkpoint event on cold resume;
  preview/apply continue to hit the child runtime and cannot restore only a lightweight summary while returning
  an empty safe/unsafe list.
- High-frequency deltas do not write production `info`; publisher registration, subscription, and cold-resume decisions are recorded only at `debug`.

## Interfaces and Compatibility

- The UI's `SubagentSessionSidePaneTab` and `OpenSubagentSideTabRequest` carry
  `rootSessionId`, `parentSessionId`, `childSessionId`, `subagentType`, and the user-visible `title`, with workspace scope injected by the
  App shell. `subagentType` is used only for type labels and search hints and does not participate in tab title generation.
- Workspace identity and cache keys must use `workspaceIdentity?.trim() || workspacePath`; path execution still
  uses `workspacePath`, and a remote workspace retains `remoteSessionId`.
- The detail itself adds no Agent/error wire fields; the directory uses an independent read-only `session/subagents` query, see
  [subagent-session-directory.md](./subagent-session-directory.md). Business state is not sunk into main/relay.
- Desktop continuous and the existing ordinary Web delivery profile remain unchanged; `/remote` enables only the child detail
  drawer, not the directory.
- When recovering an old workbench group, historical read-only subagent bindings are removed; ordinary session groups are not migrated.

## Acceptance

- The same parent task can open at least 6 child tabs, the workbench pane count does not increase, and repeated clicks do not create duplicate tabs.
- Tabs opened by the Agent summary row and the Running panel both use their respective authoritative titles verbatim; titles such as
  `Explore 1` or `general-purpose 2` (type plus number) must not be displayed.
- When a child target exists, clicking, Enter, and Space on an Agent/Task summary row directly open or activate the detail and do not expand
  inline
  Prompt/output; when a child target is missing or startup failed beforehand, a static single-line summary is retained.
- A running child continues appending text/reasoning/tool/status after being opened, and non-active and hidden parent groups are not interrupted.
- When a running child has a provider retry, the detail's current turn bottom displays a unified `x/total` status and disappears after effective progress; the input area remains absent.
- A newly created child's first turn after the change displays the actually resolved model and still recovers after a full cold start; old children are not backfilled, and Main's first turn adds no marker.
- Switching parent tasks switches only the child tab visible group; workspace shared tabs do not switch with the session.
- Child raw events do not change parent topic sequence/activity time; parent mirror status still updates normally.
- Local/remote workspace identity is isolated; desktop and ordinary Web use right-side tabs, and mobile `/remote` uses the existing drawer.
- When a child has completed and its file summary is rewindable, desktop, ordinary Web, and mobile `/remote` can all complete safe preview/apply;
  after rewind, workspace files are restored and the child summary shows rewound, while the parent task and chat history remain unchanged.

## Cold Recovery, List Isolation, and User Input Admission (3.12.2)

### Project Directory Resolution for Remote Child Sessions

A child session does not enter the main task index, so a childSessionId cannot be used to query main-task project ownership to decide whether subscription is allowed.
The Host uses the same Agent's read-only `session/list(sessionIds)` query for persisted type and parent-child relationships;
after confirming an auxiliary session type from the table below, it follows the parent chain to find the main task, then uses the existing project service to validate project, Host, and directory.
When a child session has no separately stored workspace identity, the CLI exact-ID query returns it only after the child cwd is the same and the persisted parent chain proves it
belongs to the requested workspace; an explicitly different identity is still rejected. Ordinary lists continue to exclude children, and queries do not write back identity or activate a runtime.
Each session must match the current attachment's workspace identity and cwd; missing parent relationships, cycles, or cross-workspace cases are rejected.
An ordinary remote main task must still have a project; child sessions are not identified by ID prefix or old index rows, no child task row is backfilled, and directory scope is not expanded.

| Persisted type                           | Project resolution                                                    | Main list | User input                                                                |
| ---------------------------------------- | --------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------- |
| `interactive`, `fork`, `workflow_parent` | Its own task's project                                                | Visible   | Retains original admission                                                |
| `subagent_child`, `workflow_child`       | After validating the parent chain, use the owning main task's project | Hidden    | Read-only                                                                 |
| `selection_side_chat`                    | After validating the parent chain, use the owning main task's project | Hidden    | Can chat, retaining the auxiliary conversation's own command restrictions |
| `nested_workflow_child`                  | Handled as a persisted workflow child session; no new creation entry  | Hidden    | Read-only                                                                 |

2026-10-19 regression: the original fix recognized only `subagent_child`, while workflows and auxiliary conversations still queried projects by child ID.
Project inheritance and read-only admission judge types separately and cannot be replaced by `parentID` or a single read-only switch; mixed parent chains are validated level by level,
and even if an old child index has a project, the CLI parent chain cannot be skipped. An ordinary fork may have its own project, and inheritance must stop at the fork.
When an auxiliary conversation saves Recent configuration before sending again, the UI uses the owning main session recorded in the sidebar to query the project, while the send target remains the child;
it cannot query a project with a child that is not in the main index, nor rewrite an ordinary session's or fork's Recent to the parent project.

```text
Desktop continuous / mobile replayable → same Host → Agent persisted session type
  ├─ main task → original project directory validation
  └─ child session → validate persisted parent-chain identity → owning main task project directory validation
```

Parent-child relationships are held only by CLI session storage, and project ownership only by the Host project library; queries add no cache, queue, or runtime,
and cold recovery and running subscriptions use the same path. Regression covers remote running/completed children, resubscription, both clientModes,
old child indexes, a main task with no project, and rejection for missing parent chains, cycles, and cross-workspace cases.

### Cold Recovery Types and Main List Isolation

Root cause: after 3.12.1 reclaimed a detached child publisher, opening details entered cold recovery; when bootstrap created the
record it omitted the persisted taskType, defaulting to interactive, and sessions-index broadcast the child as a main task.

The sole identity source of truth is the Agent session store's taskType. Cold recovery must pass that value before registering the record and publishing events;
runtime and protocol records are consistent. The main list projects only interactive, fork, and workflow_parent,
and visibility cannot be replaced by whether parentID exists. Transcript caches are still reclaimed under the original terminal grace / parent-session release rules.

```text
child completes → publisher reclaimed → subscribe → read persisted taskType → register subagent_child record
                                                               ├─ hydrate read-only transcript
                                                               ├─ main list invisible
                                                               └─ user input admission rejected
Desktop desktop-continuous ─ direct stream ─┐
Mobile web-remote-replayable ─ snapshot/gap ┴─ same Host / Agent identity and command admission
```

User-initiated input commands such as sendText, retry/edit, and goal continuation are rejected before session_input / input_history writes
for subagent_child, workflow_child, and nested_workflow_child; an already-activated child returns reasonCode `guard.subagentReadOnly`, while a
running child with no independent record yet follows the existing `proto.sessionNotFound` rejection and never additionally activates a runtime to send input. Normal Agent tool dispatch of a child
is still driven by the parent runtime and does not go through user protocol input admission; workspace-only file rewind retains its existing boundary.

Historical pollution repair is executed by the Host task index syncer after the workspace's first authoritative sessions-index baseline arrives:
for tasks present locally but missing from the baseline, it batch-calls read-only session/list(sessionIds), and from Agent persisted metadata
confirms the auxiliary session types hidden in the table, then marks only the corresponding task index invisible and cleans grouping/sorting references; it deletes no Agent
session, message, or part. Queries create no runtime, read no transcript, and change no ownership. Remote identity must
run through workspaceIdentity / remoteSessionId, and asynchronous results apply only to a still-valid subscription generation; when an old Agent does not support
explicit queries, a session is missing, or a query fails, the index is retained and retried at the next workspace baseline. Deletion must not be based solely on baseline absence
or parentID. Ordinary session/list continues to return only main-list types; an explicit sessionIds query returns persisted identities matching the
workspace (including hidden types), at most 64 per batch, with includeArchived retaining its existing meaning.

Complete snapshot synchronization must also not write hidden types in the table as main tasks; for an already-open old polluted read-only subagent tab, backend
admission still rejects input. The repair adds no accepted queue, timer, or owner and does not change continuous/replayable boundaries.

Acceptance: SAT27 covers detail reopening and list isolation after warm / grace reclamation / parent release / cold start; SAT28 covers user
input being rejected with no input persisted, while ordinary main tasks, forks, and Agent dispatch are normal; SAT29 covers historical index pollution convergence,
workspace identity isolation, remote failure retention, and original transcript retention. The protocol layer validates both clientModes; Electron
E2E goes through real Agent dispatch, CLI restart, and clicking details, asserting that read-only child body text is visible and there is no child on the left.
