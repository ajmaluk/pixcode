# v4 Session Workbench Groups

Status: **Creation entries all offline (2026-10-16)**. Task lists dragged to conversation-area edges and right-click "Open in split view" no longer create or extend groups (see `docs/v4-split-pane-workbench.md`); existing groups still restore, focus, close panes. Below retains original designs as existing groups' behavior contracts.

## Feature Summary

| Field                 | Value                                                                                                                                                                                                     |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change                | Left sessions drag into middle v4 workbenches, creating split views by target panes' up/down/left/right drop zones; multiple sessions form retainable, restorable workbench groups (user term: "shells"). |
| User-visible surfaces | Left session lists, v4 middle chat workbenches, workspace headers, Git branch entries, pane chrome, drag previews.                                                                                        |
| Existing docs         | `docs/v4-split-pane-workbench.md`, `docs/v4-refactor/06-ui.md`, `docs/testing/conversation-session-e2e-coverage-matrix.md`.                                                                               |
| Existing code owners  | `packages/ui/src/v4/paneLayoutStore.ts`, `packages/ui/src/v4/paneLayoutTree.ts`, `packages/ui/src/v4/V4WorkspaceChatArea.tsx`, `packages/ui/src/v4/WorkbenchPane.tsx`, left task/session item components. |
| Out of scope          | Mobile Web, `/remote` web-remote replayable (must wholly bypass group lifecycles), agent/protocol/schema changes, main/relay business-state sinking, cross-device group-state synchronization.            |

## Product Semantics

Users want not one-off "Open in split view" but IDE editor group mental models:

```text
Left session lists
   drag session C
       |
       v
Middle current workbench groups
+-------------------+-------------------+
| session A         | session B         |
|  top/left/right/  |  top/left/right/  |
|  bottom drop zone |  bottom drop zone |
+-------------------+-------------------+
       |
       v
After successful drops session C moves into these groups, splitting new panes in target panes' specified directions.
```

Groups are renderer-side "shells":

```text
Group G1
+-----------+-----------+
| session A | session B |
+-----------+-----------+

Group G2
+-----------+
| session C |
+-----------+
```

Left-clicking sessions first checks `sessionId -> groupId`:

```text
Click A -> activeGroupId = G1 -> focus A's pane
Click B -> activeGroupId = G1 -> focus B's pane
Click C -> activeGroupId = G2/implicit single pane -> focus C
```

If sessions belong to no multi-pane groups, clicking retains old semantics: displaying single-pane views via original session-opening paths. If later dragged into existing groups, they migrate from original implicit single-pane shells to target groups.

## Clarification Records

| Round | Question                                                                                                              | User answer                                                                                                                       | Boundary fixed                                                                                                                                                                                                 | Follow-up needed                                                                                                                            |
| ----- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| 1     | Should center drop areas replace current panes, focus existing panes, or reject?                                      | Centers reject drops, allowing four-direction splits only.                                                                        | Only up/down/left/right four drop zones; centers show no droppable states.                                                                                                                                     | no                                                                                                                                          |
| 2     | Cross-workspace sessions supported?                                                                                   | Supported.                                                                                                                        | Drops use dragged sessions' own `workspacePath/workspaceIdentity/remoteSessionId`.                                                                                                                             | no                                                                                                                                          |
| 3     | Sessions already open in current views dragged again?                                                                 | Undraggable; or dragging triggers no translucent areas.                                                                           | Same-group existing sessions forbid duplicate joining; sources forbid dragging, drop targets guard again.                                                                                                      | no                                                                                                                                          |
| 4     | Four-direction drop anchors target panes or whole workbenches?                                                        | Target panes.                                                                                                                     | Dropping on panes' edges splits relative to those panes.                                                                                                                                                       | no                                                                                                                                          |
| 5     | Pane cap 4 meaning?                                                                                                   | Total pane counts; full forbids splitting.                                                                                        | One group max 4 panes, horizontal, grid, or nested combinations.                                                                                                                                               | no                                                                                                                                          |
| 6     | Drop preview forms?                                                                                                   | Translucent-area demonstrations.                                                                                                  | Use target panes' corresponding half-area translucent previews without center replacement states.                                                                                                              | no                                                                                                                                          |
| 7     | Enabled client scope?                                                                                                 | Desktop usable, ordinary Web App usable; mobile and web-remote must not.                                                          | Enable `desktop-continuous` and ordinary Web App v4; disable mobile and `/remote` web-remote replayable.                                                                                                       | no                                                                                                                                          |
| 8     | After dragging in cross-workspace sessions do header/sidebar follow?                                                  | Change by active session.                                                                                                         | `focusedPaneId` derives current active contexts; workspace headers, branches, left highlights follow focused panes.                                                                                            | no                                                                                                                                          |
| 9     | "shells" click semantics?                                                                                             | A/B in one shell: clicking A/B shows that shell activating corresponding sessions; unsplit sessions open new shells by old logic. | Introduce group concepts; session clicks first locate groups, then focus panes.                                                                                                                                | no                                                                                                                                          |
| 10    | Groups retained?                                                                                                      | Retained.                                                                                                                         | After switching to other sessions/groups, original group layouts retain, restorable by clicking any member.                                                                                                    | no                                                                                                                                          |
| 11    | Can one session belong to only one group?                                                                             | Yes.                                                                                                                              | `sessionId` uniquely belongs to one group; cannot open duplicated across groups.                                                                                                                               | no                                                                                                                                          |
| 12    | When do groups dissolve?                                                                                              | 1 session remaining degrades, 0 deletes.                                                                                          | Groups' special identities retain only at 2+ sessions; after closing/removing GC by member count.                                                                                                              | no                                                                                                                                          |
| 13    | Groups persisted?                                                                                                     | Yes, renderer layers suffice, e.g. localStorage.                                                                                  | Renderer-local persistence; refresh/restart restoration, entering no agent/protocol.                                                                                                                           | no                                                                                                                                          |
| 14    | Ungrouped C dragged into G1, original shells handled how?                                                             | C moves into G1; original implicit single-session shells disappear.                                                               | Session moves are unique-ownership migrations; old implicit groups unretained.                                                                                                                                 | no                                                                                                                                          |
| 15    | Subagent inline "open on right" replaces main sessions?                                                               | No replacement; details belong to workspace right tabs.                                                                           | Children no longer create workbench groups/panes; show/hide by parent sessions, full semantics see `subagent-session-side-tabs.md`.                                                                            | no                                                                                                                                          |
| 16    | Side-opened subagent children can continue input?                                                                     | No; read-only observation views.                                                                                                  | Subagent-split child bindings mark `readOnly`; panes render no composer/input nor new prompt entries.                                                                                                          | no                                                                                                                                          |
| 17    | Current centers in draft states, can sessions drag in splitting?                                                      | Yes.                                                                                                                              | Drafts are not sessions, building no workbench groups; after drops retain primary drafts, dragged sessions entering non-primary panes.                                                                         | no                                                                                                                                          |
| 18    | Read-only subagent children focused, sync left active tasks?                                                          | No synchronization.                                                                                                               | ReadOnly panes have workbench-local focus only; shell active tasks, left highlights, task-list optimistic active do not switch to child sessions.                                                              | no                                                                                                                                          |
| 19    | Closing currently focused panes, outer active tasks retain whom?                                                      | Post-close workbenches' navigable focused sessions.                                                                               | 2-pane closing children returns primary/main; closing non-focused panes changes no shell active.                                                                                                               | no                                                                                                                                          |
| 20    | `Cmd/Ctrl+N` in split views creates new tasks where?                                                                  | Currently focused panes' workspaces.                                                                                              | Subagents no longer enter workbenches; ordinary focused panes take `workspaceScope` only, creating those workspaces' draft-state sessions.                                                                     | no                                                                                                                                          |
| 21    | `Cmd/Ctrl+N` splits another draft within current split views?                                                         | No.                                                                                                                               | After creation exit current active workbench groups, pane layouts returning single primary panels; historical groups retain, later member clicks restore.                                                      | no                                                                                                                                          |
| 22    | Deleting groups' primary sessions shows whom?                                                                         | Return current workspaces' drafts.                                                                                                | After CLI accepts deletions dissolve groups clearing shells' deleted sessions; no implicit secondary promotion.                                                                                                | no                                                                                                                                          |
| 23    | `/remote` hiding group UI only sufficient?                                                                            | Not enough.                                                                                                                       | Remote renderers must not restore, create, persist, or consume groups; sidebars and new tasks bypass group stores.                                                                                             | no                                                                                                                                          |
| 24    | 2026-07-13 closes whole split views or explicit buttons only?                                                         | Explicit buttons only; Task lists still drag to conversation areas splitting.                                                     | Pane chrome renders no split buttons; drag drop zones, group states, cross-workspace isolation remain formal contracts.                                                                                        | no                                                                                                                                          |
| 25    | Draft A beside dragged-in existing task B, A first-send upgrades how?                                                 | A binds in place to first-send-created new sessions; focusing B retains A.                                                        | On `createSession` accepted first bind primary drafts as A′ atomically promoting whole layouts to groups, then sync shell active; later pane focus changes active contexts only, never reverting A′ to drafts. | no                                                                                                                                          |
| 26    | Right-click target sessions already in other workbench groups: duplicate split or switch?                             | Switch.                                                                                                                           | "Open in split view" first checks existing panes/groups by `workspaceKey + sessionId`; hitting other groups activates focusing existing panes without copies.                                                  | no                                                                                                                                          |
| 27    | Draft primary beside right-click-opened B, then ordinary-clicking ungrouped C: exit split views or replace some pane? | Retain split views; C replaces currently focused B, resulting in `[draft A                                                        | C]`.                                                                                                                                                                                                           | Ordinary session clicks in draft temporary layouts rebind focused non-primary panes only; primary drafts do not participate in replacement. | no  |

## Boundary Decisions

| Boundary                   | Decision                                                                                                   | Includes                                                                                                                                                                      | Excludes / prunes                                                                                                                                   | Source                                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---- |
| Drop target                | Accept four-direction edge areas only.                                                                     | top/right/bottom/left half preview and split.                                                                                                                                 | center replace, center focus, drop-to-nowhere.                                                                                                      | user                                                    |
| Anchor                     | Split relative to panes under mice.                                                                        | Insert new panes above/below/left/right of target panes.                                                                                                                      | Whole workbenches' outermost fixed insertion.                                                                                                       | user                                                    |
| Cross workspace            | Supported.                                                                                                 | Local, SSH/WSL/Docker, whenever session meta carries complete scopes.                                                                                                         | Overwrite dragged sessions' scopes with current shell workspaces.                                                                                   | user + `docs/v4-split-pane-workbench.md`                |
| Duplicate session          | One session belongs to one group only.                                                                     | Already in groups sources forbid dragging; drop guards show no previews.                                                                                                      | Same-session multi-copy views.                                                                                                                      | user                                                    |
| Group lifetime             | 2+ sessions form groups; 1 degrades; 0 deletes.                                                            | Clicking any member restores groups.                                                                                                                                          | Retain empty groups, retain 1-member special groups.                                                                                                | user                                                    |
| Pane limit                 | Each group max 4 panes.                                                                                    | Horizontal 4, grid 4, nested 4 all allowed.                                                                                                                                   | Continue splitting beyond 4.                                                                                                                        | user + current `MAX_WORKBENCH_PANES`                    |
| Active context             | Focused panes derive header/sidebar.                                                                       | Workspace headers, branches, sidebar highlights follow focused sessions.                                                                                                      | After drops change panes only not active contexts; or directly switch shell tabs breaking groups.                                                   | user                                                    |
| Subagent split entry       | Open children beside current panes only.                                                                   | Child sessions enter side panes; primary panes continue showing parent sessions; child panes are read-only observation views.                                                 | Reuse old global split opens causing child focus to backfill shell active sessions as primary; or display children as ordinary sessions with input. | user                                                    |
| Draft drop entry           | Draft panes also accept four-direction drag splitting.                                                     | Primary retains drafts; dragged sessions enter `paneLayoutStore` non-primary panes; later draft first-sends still bind in place.                                              | Forbid preview/drop for `sessionId === null`; or force groups requiring draft sessionIds.                                                           | user                                                    |
| Drop preview layering      | Translucent previews cover whole target panes.                                                             | Preview layers above composer dock/input and pane content.                                                                                                                    | Covered at bottoms by composer/input sticky `z-20`.                                                                                                 | user                                                    |
| Pane focus vs shell active | ReadOnly pane focus ≠ shell active tasks.                                                                  | Ordinary pane focus/closing syncs shell active; readOnly child focus changes workbench focus only.                                                                            | Child sessions appear in left-list highlights or optimistic task active.                                                                            | user                                                    |
| Close focus repair         | After closing focused panes sync remaining navigable sessions.                                             | Focused children closing returns primary/main; 3+ panes sync by post-close workbench focus.                                                                                   | Force active switches when closing non-focused panes.                                                                                               | user                                                    |
| New task shortcut          | `Cmd/Ctrl+N` creates focused-pane workspaces' single-panel drafts.                                         | Desktop menus `NewTask`, ordinary Web `Cmd/Ctrl+N`, top buttons reuse Root task-creation entries; target workspaces from workbench focused panes including readOnly children. | Split drafts in current groups/paneLayouts; create by shell active tab workspaces only.                                                             | user                                                    |
| Persistence                | renderer-local localStorage.                                                                               | Group layouts, pane bindings, focused panes, session-to-group mappings.                                                                                                       | agent/runtime/main/relay persistence, cross-device synchronization.                                                                                 | user                                                    |
| Client modes               | Desktop and ordinary Web App enabled.                                                                      | `desktop-continuous`, ordinary web v4.                                                                                                                                        | Mobile, small screens, `/remote` web-remote replayable.                                                                                             | user                                                    |
| Explicit split buttons     | Pane chrome split buttons offline.                                                                         | Task lists drag sessions to conversation-area edges.                                                                                                                          | Pane chrome's "Split right / Split down" buttons.                                                                                                   | user                                                    |
| Primary draft promotion    | Draft + existing session temporary layouts atomically upgrade at draft first-sends.                        | Primary drafts' new session bindings, secondary bindings, root/focus transfer to groups at once; shell active updates with new sessions.                                      | Update shell `activeTaskId` only leaving primary depending on it; focusing secondary resets sent primary to drafts.                                 | user                                                    |
| Context-menu split parity  | Left right-click "Open in split view" and dragging share pane/group owners.                                | Single sessions create groups; existing groups append panes; drafts use temporary paneLayouts; other groups' existing sessions switch/focus only.                             | Menus directly unconditionally write global paneLayouts; duplicate-open same sessions; existing groups create second views.                         | user                                                    |
| Current-session guard      | Currently focused panes already showing target sessions disable menu items.                                | Ordinary single panes, group focused panes, draft temporary layouts' focused secondary panes.                                                                                 | Judge by shell `activeTaskId` only, missing group/pane local focus.                                                                                 | user                                                    |
| Draft focused replacement  | Draft temporary layouts ordinary-clicking ungrouped sessions replaces focused secondary bindings in place. | `[draft A                                                                                                                                                                     | B] --click C--> [draft A                                                                                                                            | C]`, replacing workspace scope with sessionId together. | Directly feed shell `activeTaskId=C` to primary; replace drafts; unintentionally add third panes. | user |

## State Model

On existing pane layouts add renderer-local group stores. Cores are not changing protocols to groups but UI layers maintaining "which restorable workbench group sessions belong to".

```text
WorkbenchGroupState
  activeGroupId: string | null
  groups: Record<groupId, WorkbenchGroup>
  sessionIndex: Record<sessionKey, { groupId, paneId }>

WorkbenchGroup
  id: string
  root: PaneLayoutNode
  panes: Record<paneId, PaneBinding>
  focusedPaneId: string
  updatedAt: number

PaneBinding
  workspaceScope: {
    workspacePath: string
    workspaceIdentity?: string
    remoteSessionId?: string
  }
  sessionId: string
  readOnly?: boolean  // subagent inline side-opened child sessions: read-only, rendering no composer/input
```

`sessionKey` must include workspace identity boundaries:

```text
sessionKey = `${workspaceIdentity?.trim() || workspacePath}::${sessionId}`
```

`workspacePath` continues path display and execution; identity/isolation semantics uniformly use `workspaceIdentity?.trim() || workspacePath`.

### Single Sessions and Groups Relationship

Ordinary unsplit sessions need no advance group-store writes. Clicking ungrouped sessions displays single panes by old logic. Only below actions create/retain groups:

- Drag ungrouped sessions beside other sessions/panes forming 2-pane groups.
- In existing groups continue dragging new ungrouped sessions forming 3/4-pane groups.
- Restore localStorage groups with 2+ valid members.

When groups retain 1 valid member:

```text
remove group
remove remaining session from sessionIndex
Next clicking those sessions opens by ordinary single-pane logic
```

## Event Order

### Left-Clicking Sessions

```text
User click sidebar session
        |
        v
build sessionKey(workspaceIdentity?.trim() || workspacePath, sessionId)
        |
        +-- sessionIndex hits groups
        |       |
        |       v
        |   activeGroupId = groupId
        |   focusedPaneId = indexed paneId
        |   active context = focused pane binding
        |
        +-- misses
                |
                v
            Old logic: open single-session views
```

Draft temporary layouts are explicit exceptions to above "old logic": no draft sessionIds writable to group indexes, yet must retain editor-group focused-pane semantics.

```text
paneLayout = [draft A | B], focused=B
        |
        | Ordinary-click ungrouped C
        v
Atomically replace pane B's complete bindings (workspaceScope + sessionId)
        |
        v
paneLayout = [draft A | C], focused=C

Forbidden paths: shell.activeTaskId=C -> primary reads C -> [C | B]
```

### Right-Click "Open in Split View"

```text
drag / context-menu / sidebar-select target T
        |
        v
workbenchSessionPlacement resolver (decisions only, no store writes)
        |
        +-- T == currently focused sessions -> disabled / no-op
        +-- T already in other groups/panes ------> context focus existing; drag reject duplicate
        +-- Current ordinary sessions A ------> create / extend group
        +-- Current primary drafts -----> split temporary paneLayout
        `-- draft split ordinary clicks -------> replace focused secondary
        |
        v
executor: commit pane/group owners first, then sync shell active
```

### Dragging into Split Views

```text
dragstart sidebar session
        |
        +-- sessions already in any group -> draggable=false / no payload
        +-- pane count full in current target groups -> payloads may exist but targets show no previews
        v
dragover target pane
        |
        +-- clients unsupported -> ignore
        +-- target group full -> ignore
        +-- dragged sessions already in target/current groups -> ignore
        +-- pointer in center -> ignore
        +-- pointer in edge zone -> show preview
        v
drop
        |
        v
split target pane by direction
bind new pane to dragged session workspaceScope + sessionId
sessionIndex[sessionKey] = { groupId, paneId }
activeGroupId = groupId
focusedPaneId = newPaneId
persist localStorage
```

### Recovery After Closing Panes / Deleting Sessions

```text
close pane or restore guard removes missing session
        |
        v
remove pane binding + sessionIndex entry
        |
        +-- group pane count >= 2 -> keep group
        +-- group pane count == 1 -> collapse to ordinary single session, delete group
        +-- group pane count == 0 -> delete group
```

Deleting primary is independent session-lifecycle events: group stores' GC and shell session navigation must atomically close out.

```text
delete primary A accepted
        |
        +-- remove group/session index
        `-- shell.onSessionDeleted -> activeTaskId/sessionId = null -> workspace draft
```

`web-remote-replayable` does not merely hide split affordances. While remote shells enable, all sidebar/new-task entries must bypass group contexts, renderer reading or writing no `workbench-groups:v1`; old residual states cannot become workspace targets.

### paneLayout → Group Unique Ownership

```text
draft / ungrouped split: paneLayout:v2 owns root
        |
        | secondary pane binds a normal session and promotion succeeds
        v
session group: workbench-groups:v1 owns root
        |
        +-- consume/reset paneLayout source to single primary
        +-- divider ratio writes group.root
        `-- group GC falls back to the consumed single primary
```

Promotions are not copying layouts retaining dual writes. After success old paneLayout splits must consume; else dividers write ratios to invisible owners, group close reviving old secondary panes. Workspace scopes/bindings retain as-is in ratio updates, isolation keys still `workspaceIdentity?.trim() || workspacePath`.

### Subagent Detail Migration Boundaries

```text
User click "Open on right" on subagent child
        |
        v
row context provides parentSessionId + childSessionId + subagentType
        |
        v
open/reuse workspace side tab keyed by workspace + parent + child
        |
        +-- workbench group/pane count unchanged
        +-- child tab is full readOnly SessionPane
        v
activate child tab, but shell active task remains parent
        |
        v
all open child tabs keep live leases; parent switch only filters tab triggers
```

This entry no longer enters `paneLayoutStore` or workbench groups. Restoring historical localStorage, old groups containing `readOnly` child bindings discard; ordinary session groups retain original restoration semantics. Simultaneously, child panes cannot act as ordinary inputtable sessions: subagent child sessions arise from parent-session orchestration; inline side-opening only views their execution processes and results, never allowing users to continue inputting new prompts in child panes.

## UI Design Constraints

- Drag previews are target panes' corresponding half-area overlays using design tokens:
  - Backgrounds: brand/accent low-opacity expressions;
  - Borders: brand or focused borders;
  - No hardcoded blue, compatible light/dark/PixCode themes.
- Multi-pane, non-focused panes use weak masks expressing "non-active" states:
  - Masks use background tokens' low-opacity blends without directly reducing pane content opacity, avoiding text, code blocks, images fading together;
  - Masks `pointer-events: none`, clicks/focus still received by pane shells;
  - Drop preview layers must exceed non-active masks; drag demonstrations cannot be covered;
  - Single panes show no masks, avoiding meaningless darkening in drafts/ordinary single sessions.
- Center areas show no previews nor trigger drops.
- Session items belonging to any group show no draggable affordances; if browsers still trigger dragover, workbenches show no previews.
- At 4 panes, show no drop previews, trigger no splits.
- Headers and left highlights follow focused panes' active contexts:

```text
focused pane binding
        |
        +--> workspace header path/remote label
        +--> Git branch switcher workspacePath
        +--> sidebar workspace/session highlight
        +--> focused pane command routing
```

- Cross-workspace panes' branch/status must not reuse shells' current workspaces' Git summaries. If target workspaces' Git summaries unloaded, first show workspace badges/paths, branch entries loading independently per workspace or degrading to empty states.
- Mobile and `/remote` web-remote enable no drag splitting; corresponding entries hidden, drop targets unregistered.

## Domain Scope

| Domain                            | Include? | Why it can change behavior                                                                    | Primary sources                                                                        |
| --------------------------------- | -------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| UI shell/theme/locale/responsive  | yes      | Drag affordances, drop previews, header/sidebar active contexts are UI shell behaviors.       | `DESIGN.md`, `packages/ui/src/v4/*`                                                    |
| Conversation/session behavior     | yes      | Session clicks, focus, pane command routing affect current active sessions.                   | `docs/conversation-protocol-declaration.md`, `packages/ui/src/v4/SessionPane.tsx`      |
| Workspace identity/remote runtime | yes      | Cross-workspace groups must maintain `workspaceIdentity` isolation and remote session scopes. | `docs/v4-split-pane-workbench.md`, `docs/remote-workspace-session-unified-settings.md` |
| Persistence/index/snapshot        | yes      | Group layout localStorage restoration, cleanup after deletion/archiving.                      | `packages/ui/src/v4/paneLayoutPersistence.ts`                                          |
| Mobile remote/replayable realtime | limited  | Only explicitly disabling `/remote`, avoiding replayable semantics spreading.                 | `docs/web-remote-control/web-remote-control-architecture.md`                           |
| Protocol/agent runtime            | no       | Groups are renderer-local UI states not changing v4 protocols.                                | `docs/v4-split-pane-workbench.md`                                                      |

## High-Risk Cross-Products

| Cross-product                                | Candidate risk                                                                 | Initial handling                                                                                                    |
| -------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| focused pane x header/sidebar active context | Headers show A but commands/highlights still point to B.                       | Active contexts must derive single-source from focused pane bindings.                                               |
| cross workspace x Git branch switcher        | Non-current shell workspace panes reuse wrong Git summaries.                   | Branch/status reads must use focused pane workspace scopes.                                                         |
| group persistence x deleted/archived session | localStorage restores nonexistent sessions.                                    | After restoration validate by sessions-index; invalid members remove GCing groups.                                  |
| duplicate session x drag preview             | Already-open sessions still see droppable blue areas.                          | Drag sources and drop targets dual-guard.                                                                           |
| desktop/web x web-remote replayable          | Mistakenly sink group states into replayable remote chains.                    | Client gates: ordinary desktop/web only; remote/mobile disabled.                                                    |
| pane limit x dragover                        | Full 4 still previews but drops fail.                                          | Full 4 shows no previews, accepts no drops.                                                                         |
| context menu x current/group ownership       | Current sessions still clickable, or other-group sessions duplicate-created.   | Focused targets disable; other owners hit activate/focus only.                                                      |
| draft paneLayout x sidebar navigation        | Ordinary-clicking C overwrites primary drafts via shell session single values. | Atomically rebind focused secondary first, then commit shell navigation; primary drafts always session-bindingless. |

## Candidate Combinations

| Candidate ID | State                                                                                                       | Event                                                               | Target/surface        | Expected guard/effect                                                                                                        | Initial status                                                                    | Notes                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------- | --------------------------- |
| SWG-01       | Single-pane session A, session B ungrouped                                                                  | Drag B to A's right                                                 | desktop/web workbench | Create G1, A/B left-right split, focus B.                                                                                    | accepted                                                                          | Basic paths.                                                                     |
| SWG-02       | G1 has A/B                                                                                                  | Left-click A                                                        | sidebar               | Show G1, focus A, header/sidebar follow A.                                                                                   | accepted                                                                          | Group restoration semantics.                                                     |
| SWG-03       | G1 has A/B, C ungrouped                                                                                     | Drag C below B                                                      | pane B bottom zone    | C moves into G1, splits below B, original implicit C shells disappear.                                                       | accepted                                                                          | Unique-ownership migration.                                                      |
| SWG-04       | G1 has A/B                                                                                                  | Drag A into workbenches                                             | sidebar/workbench     | Sources undraggable; if dragover occurs, no previews.                                                                        | accepted                                                                          | duplicate guard.                                                                 |
| SWG-05       | G1 has 4 panes                                                                                              | Drag E into any pane                                                | workbench             | No previews, no splits triggered.                                                                                            | accepted                                                                          | pane limit.                                                                      |
| SWG-06       | Pointers in target pane centers                                                                             | dragover                                                            | workbench             | No previews, no drops triggered.                                                                                             | accepted                                                                          | center disabled.                                                                 |
| SWG-07       | G1 A/B cross-workspace                                                                                      | focus B                                                             | header/sidebar        | Headers and left highlights show B's workspace/session.                                                                      | accepted                                                                          | Active-context derivation.                                                       |
| SWG-08       | web-remote/mobile                                                                                           | Drag sessions                                                       | remote shell          | No drag split affordances, drop targets unregistered.                                                                        | pruned                                                                            | Explicitly disabled.                                                             |
| SWG-09       | localStorage restores G1 but B deleted                                                                      | restore                                                             | renderer boot         | Remove B; A only remaining groups degrade-delete.                                                                            | accepted                                                                          | restore guard.                                                                   |
| SWG-10       | Session A's foreground subagent child B generated                                                           | Click "Open on right" beside Agent expansion areas' `Prompt` titles | Agent tool blocks     | Create no workbench groups; workspace right activates B's complete read-only tabs, A still main sessions.                    | migrated-to-SAT                                                                   | Current semantics see `subagent-session-side-tabs.md` and SAT01-SAT10.           |
| SWG-11       | Primary panes draft states, session B ungrouped                                                             | Drag B to draft panes' right                                        | workbench draft pane  | Show complete right-half previews; after drops primary still drafts, B in right panes; create no groups.                     | accepted                                                                          | Drafts are not sessions, using paneLayoutStore.                                  |
| SWG-12       | Historical states contain readOnly subagent child B panes                                                   | renderer restore                                                    | workbench migration   | Discard old readOnly groups; B reopens only from parent Agent rows as right tabs.                                            | migrated-to-SAT                                                                   | Ordinary session groups unaffected.                                              |
| SWG-13       | Session A primary + session/subagent B focused panes; if draft splits promoted, paneLayout sources consumed | Close B panes                                                       | workbench close       | Workbenches return A; shell activeTaskId/sidebar highlights sync back A; group GC must not revive B from shadow paneLayouts. | accepted                                                                          | After close retain no closed sessions; visible layouts have one owner at a time. |
| SWG-14       | Workspace A main sessions + historical workspace B readOnly subagent panes                                  | renderer restore                                                    | migration             | Old readOnly subagent groups do not restore nor participate in `Cmd/Ctrl+N` focused-pane routing.                            | migrated-to-SAT                                                                   | New subagent right tabs change no shell active workspace/task.                   |
| SWG-15       | Currently focused panes already show session A                                                              | Right-click A                                                       | sidebar context menu  | "Open in split view" remains visible but disabled; writes no paneLayout/group/shell.                                         | accepted                                                                          | Current guards must judge by focused owners.                                     |
| SWG-16       | Session B belongs to non-current G2                                                                         | In current single panes/G1 right-click B                            | sidebar context menu  | Activate G2 focusing B's existing panes; pane counts and unique membership unchanged.                                        | accepted                                                                          | Users confirmed "Switch".                                                        |
| SWG-17       | Primary draft A, B ungrouped                                                                                | Right-click B selecting "Open in split view"                        | sidebar context menu  | Like dragging forms `[draft A                                                                                                | B]` temporary paneLayouts, focus B; creates no real sessions or duplicate groups. | accepted                                                                         | Menus and dragging share owners/actions. |
| SWG-18       | Temporary layouts `[draft A                                                                                 | B]` focus B, C ungrouped                                            | Ordinary-click C      | sidebar                                                                                                                      | Replace focused secondary complete bindings in place yielding `[draft A           | C]`; pane counts unchanged, draft A uncovered by shell sessions.                 | accepted                                 | This round's bug-candidate. |

## Accepted Cases

| Case ID    | Setup                                                        | Action                                                         | Assertions                                                                                                          | Evidence layers                                  | E2E status                                                   |
| ---------- | ------------------------------------------------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------ | ------- |
| SWG-E2E-01 | Ordinary desktop/web, A current single panes, B ungrouped.   | Drag B from sidebars to A right zones.                         | Right-half previews appear; after drops A/B two panes; focus B; localStorage has G1.                                | UI + localStorage + v4 pane testids              | planned                                                      |
| SWG-E2E-02 | G1 A/B exists.                                               | Left-click A, then B.                                          | Middles rebuild no groups; focused panes switch; header/sidebar follow corresponding sessions.                      | UI + store probe                                 | planned                                                      |
| SWG-E2E-03 | G1 A/B, C ungrouped.                                         | Drag C to B bottom zones.                                      | Targets below pane B; G1 three panes; C from ungrouped becomes G1 members.                                          | UI + localStorage                                | planned                                                      |
| SWG-E2E-04 | G1 A/B.                                                      | Attempt dragging A.                                            | A items undraggable or dragover shows no previews; pane counts unchanged.                                           | UI                                               | planned                                                      |
| SWG-E2E-05 | G1 four panes.                                               | Drag E to any pane.                                            | No previews; drop no-ops.                                                                                           | UI + store                                       | planned                                                      |
| SWG-E2E-06 | G1 A/B persisted.                                            | Reload renderer then click A/B.                                | G1 restorable; focus corresponding panes.                                                                           | UI + localStorage restore + sessions-index guard | planned                                                      |
| SWG-E2E-07 | Mobile or `/remote` shells.                                  | View session lists/workbenches.                                | No drag-split entries; existing click behavior unchanged.                                                           | UI                                               | planned                                                      |
| SWG-E2E-08 | Session A timelines expand subagent child B.                 | Click "Open on right".                                         | Add no workbench panes; right child tabs completely read-only, left active tasks still A.                           | UI + store probe                                 | migrated-to-SAT                                              |
| SWG-E2E-09 | Primary panes new-session drafts.                            | Drag session B to draft pane edge zones.                       | Previews uncovered by input; after drops draft+B two panes; workbench groups still empty.                           | UI + store probe                                 | planned                                                      |
| SWG-E2E-10 | Session A opens subagent child B on right.                   | Activate, close B tabs.                                        | Left always highlights A; closing releases child tabs/leases only without main-area changes.                        | UI + store probe                                 | migrated-to-SAT                                              |
| SWG-E2E-11 | Workspace B has hidden subagent child tabs.                  | `Cmd/Ctrl+N` / New task menu.                                  | Shortcuts still route by shell/workbench focused ordinary panes; hidden child tabs become no task-creation targets. | UI + store probe                                 | migrated-to-SAT                                              |
| SWG-E2E-12 | Current single-pane/group focused session A.                 | Right-click A.                                                 | "Open in split view" disabled; pane/group snapshots retain original references.                                     | UI + store probe                                 | planned                                                      |
| SWG-E2E-13 | B in other group G2.                                         | In current views right-click B selecting "Open in split view". | Directly restore G2, focus B; no new pane/session membership.                                                       | UI + localStorage + store probe                  | planned                                                      |
| SWG-E2E-14 | Primary draft A; B/C both same-workspace ungrouped sessions. | Right-click B open in split view, then ordinary-click C.       | First yield `[draft A                                                                                               | B]`, then `[draft A                              | C]`; pane counts always 2; primary sessionIds always drafts. | UI + paneLayout store + v4 pane testids + UI debug log | planned |

## Implementation Recommendations

Recommend scheme B: add `workbenchGroupStore`, do not stuff group concepts into existing single `paneLayoutStore`.

```text
packages/ui/src/v4/workbenchGroupStore.ts
  - activeGroupId
  - groups
  - sessionIndex
  - openSessionFromSidebar(scope, sessionId)
  - splitSessionIntoGroup(targetPaneId, direction, draggedSession)
  - closePane(groupId, paneId)
  - focusPane(groupId, paneId)
  - restore/persist localStorage
```

Existing `paneLayoutTree.ts` pure functions reusable: binary split trees, `splitPaneAt`, `closePane`, `setSplitNodeRatio`, `effectiveFocusedPaneId` etc. still hold. Implementation elevates "one global layout" to "one layout per group".

Drag payloads carry UI-needed minimum facts only:

```ts
type DraggedSessionPayload = {
  sessionId: string;
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
};
```

Drop targets must revalidate payloads from stores, never trusting drag sources:

- Whether sessions already belong to any group;
- Whether target groups exist unfilled;
- Whether client modes allow;
- Whether pointers fall in edge zones;
- Whether workspace scopes complete.

## Matrix Backfill

| File                                                       | Change                                                                                                                               |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `docs/conversation-session-case-catalog.md`                | Add product case entries for session workbench groups / drag split.                                                                  |
| `docs/testing/conversation-session-e2e-coverage-matrix.md` | Add SWG-E2E-01 through SWG-E2E-07, initially marked planned.                                                                         |
| `docs/v4-split-pane-workbench.md`                          | Implementation stages must update the current "single workbench layout" state to group-aware workbenches and point to this document. |

## E2E Handoff Notes

- Provider fixture: reuse v4 conversation fixtures; no special provider responses needed.
- File-system fixture: at least two workspaces covering representative local + remote identity cases; real remote-device regression can be added later.
- Timing strategy: dragover previews use Playwright mouse move + data-testid assertions; after drops wait for pane testids and focused states.
- Docker preset: not required; remote workspace coverage can use existing SSH/WSL/Docker specialties.
- Review risks:
  - Header/sidebar active contexts cannot be crudely implemented by modifying global `activeTabId`, or group-retention semantics break.
  - Ordinary Web App usable, but `/remote` and mobile disabled; client gates must be testable.
  - localStorage restoration must tolerate session deletion, workspace disconnection, schema corruption.
