# Subagent Navigation And Directory Implementation Plan

> Status: Product boundary confirmed and is being implemented independently of worktree. This text has been merged side-pane-only Planning and Subagent Session The Directory project; The current code is not a semantic source of the product.

**Target:** in parent dialogue stream Agent/Task Tools always keep a single line summary and no more Prompt, output, activity or sub-tools. Existence `childSessionId` , click on the summary line on the desktop/normal Web to open the right read-only tab, on the cell phone `/remote` Opens the existing right drawer; does not exist `childSessionId` , and then click on the Desktop/ Normal Web Abstract provides the current parent Session , grouping in active/completed groups and breakout pages. The reason for the failure is kept in the parent ' s summary state and current child details, but does not add child details for child or Timeline row.

** Structure Direction:** Re-use V4 `SessionPane`, conversation projection, workspace side-pane State and mobile phones are available Drawer. Add read-only `session/subagents` Query, grouping the parent active transformation into a single projection with a persistent child session and runtime overlay; No new database table is added. UI Side-Effort Distinguishing Top Task Identity `rootSessionId`, direct parent session `parentSessionId` and objectives `childSessionId`. Desktop maintenance `desktop-continuous` Keep your cell phone on. `web-remote-replayable`; Relay, desktop Main and Host do not hold directories.

** Non-target: ** This time do not restore the runtime capacity of subagent born subagent, do not add child error persistence, do not change permission/AskUserQuestion ♪ Attribution, unchanged ♪ side-pane A permanent or subscription life cycle for tab, without adding a database table or Agent Tool field, without modification Workflow, not to provide a directory on a mobile phone, and not to create another cell phone Host/Agent runtime.

## 1. Feature Summary

| Fields                        | Contents                                                                                                                                                                   |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change Type                   | Existing behaviour to correct and return protection; Harmonization foreground/background/mobile \_Other Organiser                                                          |
| User Visible Entry            | Father Session Agent Summary row, Running Subent status line, desktop/ordinary Web tabs, cell phones `/remote` Right drawer, phild, only session.                          |
| Current Master                | `docs/subagent-session-side-tabs.md`,`docs/agent-tool-call-renderer.md`                                                                                                    |
| Existing catalog/matrix       | `docs/conversation-session-case-catalog.md` SAT01-SAT23, BG26, Z01;`docs/testing/conversation-session-e2e-coverage-matrix.md`                                              |
| Major UI owner                | `ConversationAgentToolCallRow`,`SessionPane`,`SubagentSessionSidePane`,`AnimatedSidePanePanel`,`workspaceSidePane`,`WorkspaceShellLayout`                                  |
| Main test owner               | `packages/ui/test/subagentSidePane.test.ts`, pending SAT E2E, BG26 E2E, Z01 pending E2E                                                                                    |
| A boundary that doesn't sink. | CLI projection/runtime (b) Continue to hold summaries and withdraw their authority; Do Not Move to relay/main Most attachment, owner/lease Que or workspace exception path |

## 2. Clarification Log

| Round | Problem                                                                 | User Answers                                                                     | Fixed borders                                                                                                  | Follow-up                                         |
| ----- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 1     | From Father's Dialogue. Agent Whether to continue the in-line expansion | No longer in the stream of dialogue; Click on the whole line to open the sidebar | Parental dialogue only carries state summaries and details entry                                               | accepted                                          |
| 1     | Subagent, where's the error report?                                     | The parent summary line will be sufficient; You can also show details in         | Fathers keep "failure" and root causes hover/focus; Show current error when child is available                 | accepted                                          |
| 1     | Nothing. `childSessionId` How does it work?                             | No Click                                                                         | Do not create temporary error tab, do not keep inline fallback                                                 | accepted                                          |
| 1     | Whether embedded subagent allows recursive opening                      | Allowed to leave a message; Runtime is no longer available                       | UI Identity model and callback support; Real runtime E2E Cut the branches for now.                             | accepted + runtime-pruned                         |
| 1     | How do you show your cell phone?                                        | No interconnectivity. Use the right drawer.                                      | Reuse Existing Mobile side-pane Overlay, no new moving page                                                    | accepted                                          |
| 2     | Child permission/AskUserQuestion Whether or not to jump specifically    | No special treatment.                                                            | Do not automatically close drawers and do not add a "Return to Talk" hint                                      | accepted                                          |
| 2     | Child whether an error is a persistent timeline content                 | It doesn't have to last. It'll show.                                             | Direct Consumption Current `snapshot.control.lastError`; Do Not Add row/schema/storage                         | accepted, overwrite previous round of B selection |
| 3     | Whether to add a new database table to the directory                    | Do Not Add                                                                       | Reuse active transition, SQLite child session and runtime overlay                                              | accepted                                          |
| 3     | Contents Scope                                                          | Current active brancy; Workflow.                                                 | Agent Compatibility Task alias; Show only reliable and durable child                                           | accepted                                          |
| 3     | Status & Page Break                                                     | Running without pages; Ended 20 per batch                                        | terminal success/fail/cancel/lost Same group, keep specific status                                             | accepted                                          |
| 3     | Multi-end                                                               | Desktop/normal Web has directories; Cell phone only keeps the details drawer.    | Cell phones don't provide catalogues.                                                                          | accepted                                          |
| 3     | mini/expanded                                                           | Mini does not show ended; I'm sorry, excepted, ended count                       | ended-only Do not enforce Mini; Expanded count Into Smart Collapse, click Count to open directory              | accepted                                          |
| 3     | Branch Life cycle                                                       | edit/retry Invalid, effect reservation, fork inheritance ended reference         | Automatically close invalid details tab and do not enter the recently closed                                   | accepted                                          |
| 4     | Agreed boundary                                                         | Allow read-only `session/subagents` Query                                        | Do Not Add Agent tool/error Fields or Database Tables                                                          | accepted                                          |
| 4     | Cell Phone No Child Complete Error                                      | Save only short errors this time                                                 | Do not add a full-time entry for Touch                                                                         | accepted                                          |
| 5     | Child details support the withdrawal of the summary file                | Support                                                                          | (b) Maintaining the dialogue as read-only; Open List Only Turn workspace-only Yes, father, it's still running. | accepted                                          |

## 3. Product Contract

### 3.1 Summary Line Status Machine

```text
Agent tool summary row (never expanded)
│
├─ childSessionId available
│  ├─ foreground / background
│  ├─ running / success / failed / cancelled
│  └─ click / Enter / Space
│ ├─ desktop-continuous -> Create or activate the read-only tab on the right
│ └─ web-remote-replayable -> Create or activate the tab in the drawer on the right side of the phone
│
├─ childSessionId has not arrived yet
│ ├─ Summary currently remains unclickable
│ └─ childSessionId arrives later -> becomes clickable; details must not be opened automatically
│
└─ childSessionId never exists
   ├─ provider/model/config/tool ​​failed before starting
   ├─ Summary display of terminal status and existing error status entry
   └─ Cannot be clicked, do not create temporary tabs, do not display inline details
```

### 3.2 Interactive non-variant

1. Agent Summary line does not show an open arrow in V4 conversion `aria-expanded` Or Collapsible content.
2. When there is a child target, the entire summary is a single detail action that supports mouse, Enter and Space; Repeat activated focus only already tab, not switch to close.
3. No child target, no summary `role=button`,`tabIndex=0` or details of action test id.
4. Foreground and background no longer separate details; `backgrounded` It affects only the life cycle and state of runtime and does not affect the opening of the child.
5. Cell phone. `compactForRemoteControl` Discontinues as a prohibition for subagent detail; It can continue to constrain irrelevant capabilities such as embededbrowser, external App, screens, etc.
6. Running status par and conversion Agent Reuse the same open request and tab identity; stop/cancel Controls continue to prevent bubbles.
7. Child, keep the conversation read-only: no contact, retry, edit, fork, stop, permission/elicitation response; Single turn workspace-only File rewind is the only notable exception, opening child and executing revocation `activeTaskId` Or the history of father-to-father dialogue.

### 3.3 Document avoidance of protracted and time-series contracts

```text
child live runtime(seq 1..N) -> detached publisher(raw=N)
child runtime released       -> checkpoint/session_entry
preview/apply cold resume    -> SessionResumed(new raw epoch)
                              -> RewindTriggered
                              -> workspace_file_rewind/session_entry
                              ->publisher transport seq continues N+1..
```

- Checkpoint Link to workspace-only Rewind status is used now. `session_entry`, do not add a table or migration.
- `SessionResumed` Reset only the gateway Raw Cursor, not back to the outside zone; Save child turn after refreshing `reverted` And father Agent Lines, father ask age and chat history is unchanged.

### 3.4 Error presentation contract

```text
Parent Agent tool projection.error
  -> Parent summary "Execution failed"
  -> Existing hover/focus/copy root cause

child current snapshot.control.lastError
  -> Error notice in child read-only details
  -> Only show errors provided by the current projection
  -X-> Do not add a new turnError row
  -X->Do not add protocol schema
  -X-> Do not add session/task persistence
```

- Father's summary continues to use the closest root cause's structural error and cannot be degraded to `Turn execution failed`.
- Child Details Error Note does not include coposer because read-only pane doesn't render coposer.
- If there's an existing cold snapshot, it's exactly what it's supposed to be. `control.lastError`, can be shown as usual; This paper does not define "child detail errors that are necessary" as new contracts.
- BG26 Continue to verify father Agent Stay behind + error; Child details only requested live/current The program is visible and no new restore assertion is added.
- Child failed in-house single tool but full Agent The father ' s summary shall not be mislabelled when the final success is achieved; Internal failure only remains with child timeline.
- `cancelled/stopped` and `failed` Continues to separate and does not actively stop rendering as provider error.

### 3.4 Recursive drilling identity

Existing `parentSessionId` At the same time, take on the "direct parent" and "tab" with which top level the task is hidden, only for class one Child. The future of retrogression must be broken:

```text
root task A
└─ child B
   └─ child C

Open C:
  rootSessionId = A #tab grouping, task switching, recent activation records
  parentSessionId = B # Directly subordinate to lineage, used for future breadcrumb/diagnosis
  childSessionId = C #Details subscription target

tab stable id = workspaceKey + rootSessionId + childSessionId
workspaceKey  = workspaceIdentity?.trim() || workspacePath
```

- First class use `rootSessionId === parentSessionId`, the existing tab id text is therefore compatible.
- `SubagentSessionSidePane` Inside Agent \_Other Organiser `SessionPane` Same sum action; Only host wrapper inherits `rootSessionId`.
- The current runtime does not allow subagent to be born, so only UI type, tab reducer and callback contract; No fake real thing, provider. E2E Overwrite.
- No add-ons breadcrumb UI; Save Direct `parentSessionId` Just avoid mixing the lineage again with the visible grouping.

### 3.5 Multi-end and rectangular borders

```text
Desktop renderer attachment                  Mobile /remote attachment
{desktop-continuous}                         {web-remote-replayable}
        │                                             │
        ├─ parent conversation subscription           ├─ parent replayable subscription
        └─ child side-tab subscription                 └─ child drawer replayable subscription
                         \                            /
                          existing shared Host / CLI

relay / desktop main:
  Only attachment, authentication and rpc-frame transparent transmission are done
  Does not have tab, conversation, error, snapshot, or child state
```

- The cell phone must be reused. `WebRemoteControlMobileShell` There is an overlay on the right; Continue background chat while opening.
- Cell phone opens child without creating independent local host, remote host, SSH/WSL/Docker session or Agent runtime.
- Request cross-check `workspaceIdentity` and `remoteSessionId`; I can't just use it. `workspacePath` Create tab/Connect to key.
- Do not modify the current side-pane force-mount/lease Life cycle. Whether to let your cell phone hide tab releases subscriptions as performance optimization, stay in the backlog and cannot change the syntax of replayable.

## 4. Current-Code Conflict Map

| Conflict                                           | Current facts                                                                                                                                    | Target judgement                                                              | Classification     |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | ------------------ |
| background Agent It's forbidden to drive straight. | `9ebfe37525a` Yes. `openSubagentSessionFromSummary` Increase `backgrounded` Guard, and put `canOpenChildSession` Tie `showSubagentOutputPreview` | Violations SAT01 With this confirmation, foreground/background Coherence      | bug-candidate      |
| BG26 Force Expand                                  | BG26 E2E Click `TID_TOOL_SUMMARY_TRIGGER` Waiting inline output                                                                                  | should read parent failed + straight-on child + child current error           | spec/test conflict |
| SAT11 inline fallback                              | Current spec expand without child, start failure, embedded and mobile phone inline                                                               | Cancel all inline; No child static. nested/mobile Take the details container. | spec conflict      |
| Cell phone detail callback. Breaking off.          | mobile `V4ChatPane` Nothing. `onOpenSubagentSession` prop, Agent Line context gets `undefined`                                                   | Link back with existing DI app-shell handler                                  | bug-candidate      |
| cell phone                                         | Agent Row with Status Panel `compactForRemoteControl` Do not provide access.                                                                     | Subagent detail should enter the existing right drawer.                       | bug-candidate      |
| Child pane No callback                             | `SubagentSessionSidePane` Not received/released `onOpenSubagentSession`                                                                          | Drop your hair belt. root/parent/child Identified wrapper                     | capability gap     |
| read-only pane Throw error                         | `control.lastError` It's only for the company; read-only Hide Composer                                                                           | Yes. read-only Shows current error directly inside SessionPane                | bug-candidate      |
| Inline preview data coupling                       | `showSubagentOutputPreview`,`SubagentDrilldown`,`agentOutputPreview` and Agent `content` Bridge, inline.                                         | Remove V4 inline path and unconsumer bridge                                   | cleanup            |
| root/parent Mixed                                  | tab visibility, stable id, last-active Map is all used `parentSessionId`                                                                         | Split into root grouping and immediate lineage                                | design defect      |

## 5. Domain Scope And State Owners

### 5.1 Primary domains

| Domain                            | Inclusion      | Reason                                                                                                        | Main sources                                       |
| --------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Conversation/session behavior     | yes            | Agent Lineguard, tool technical state, child target time series, error prevention                             | conversation protocol, SAT/BG/Z catalog            |
| Permission/tool/subagent UI       | yes            | ToolLayout action/inline ♪ Crusade each other, ♪Agent renderer, nested child                                  | `docs/agent-tool-call-renderer.md`, ToolCallBlocks |
| UI shell/responsive               | yes            | Asktop tab to use the same data as the Mobile Drawer side-pane state                                          | `DESIGN.md`, WorkspaceShell, MobileShell           |
| Mobile remote/replayable          | yes            | I have to keep it. shared-host/replayable Boundary                                                            | web remote architecture, task realtime sync        |
| Workspace identity/remote runtime | yes            | tab/connection Segregation requires identity + remoteSessionId                                                | workspace constraints, workspaceSidePane           |
| Persistence                       | limited        | Reuse existing parent transcript/event With child session; Do not add a watch, tabs are still renderer memory | directory/ side-pane spec                          |
| CLI/runtime/protocol              | yes, read-only | Add `session/subagents` Query and active-branch Projection; No restored rantime, no change workflow           | protocol schema + query unit                       |

### 5.2 State owners

| Status/facts                           | Authority                                           | UI mirror/cache                             | Method of proof                   |
| -------------------------------------- | --------------------------------------------------- | ------------------------------------------- | --------------------------------- | ------------------------------ | --------------------- |
| Agent tool status/error/childSessionId | CLI ProductProjection `ToolCallRow` + `SubagentRow` | ConversationProjectionStore, legacy adapter | snapshot/delta + DOM              |
| Child Current `control.lastError`      | child conversation projection                       | SessionDataLayer lease/store                | child snapshot + read-only notice |
| side-pane tabs/active tab              | renderer `useAppPanels`/workspace side-pane state   | current workspace shell memory              | reducer unit + DOM tab count      |
| root task visibility                   | shell `activeTaskId`                                | last-active subagent map                    | task switch unit/E2E              |
| workspace isolation                    | `workspaceIdentity?.trim()                          |                                             | workspacePath`                    | tab id/connection registry key | same-path remote unit |
| delivery profile                       | trusted Host attachment                             | transport/session layer                     | clientMode/deliveryKind evidence  |
| mobile drawer open/inert               | renderer MobileShell                                | DOM overlay state                           | UI integration test/manual remote |

## 6. Dimensions And Equivalence Classes

| Dimensions         | Value/Equivalent Category                                                | Whether to expand | The reason for cutting.                                           |
| ------------------ | ------------------------------------------------------------------------ | ----------------- | ----------------------------------------------------------------- |
| child target       | present, temporarily absent, permanently absent, present but unavailable | yes               | Directly determine action, static line and pane error             |
| Agent execution    | foreground, background                                                   | pairwise          | Target behaviour is the same, but review is from background guard |
| terminal status    | running, success, failed, cancelled                                      | representative    | An action equal; failed/cancelled Separately.                     |
| client/surface     | desktop/ordinary Web side tab, mobile drawer                             | yes               | The container is different from the Delivery kind                 |
| nesting            | root child, nested child future capability                               | yes               | Different identity models; runtime E2E Cut the branches.          |
| open lifecycle     | first open, repeat open, task switch, closed/reopen                      | representative    | stat id and parent group risks                                    |
| data source        | live child publisher, cold child store, subscribe error                  | representative    | Details are not available but not returned inline                 |
| workspace          | local, remote same path/different identity                               | pairwise          | identity/remoteSessionId Strength or no variable                  |
| error source       | parent tool error, child control.lastError, inner child tool error       | yes               | Prevent confusion of error levels                                 |
| theme/locale/input | light/dark, zh/en, pointer/keyboard/touch                                | pairwise          | UI/i18n/a11y I'll check and check, not put it in full.            |

## 7. Candidate Classification

| Candidate | State + event                                      | Expected effect                                                                                            | Status                 | Notes                                              |
| --------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------- | -------------------------------------------------- |
| SDS-C01   | desktop foreground + child present + activate row  | open/reuse right read-only tab; no inline                                                                  | accepted               | Update SAT01                                       |
| SDS-C02   | desktop background + child present + activate row  | Same as foreground                                                                                         | accepted               | Rehabilitation `9ebfe37525a` regression            |
| SDS-C03   | any client + child permanently absent              | static summary; no tab/no inline                                                                           | accepted               | Update SAT11                                       |
| SDS-C04   | child temporarily absent then arrives              | static -> action; Do not automatically open                                                                | accepted               | SAT11 Organisation                                 |
| SDS-C05   | mobile replayable + child present                  | open existing right drawer with child tab                                                                  | accepted               | Update SAT10                                       |
| SDS-C06   | failed child + current lastError                   | parent hover + child read-only error notice                                                                | accepted               | Update BG26; No new permanence                     |
| SDS-C07   | failed child + renderer/task restore               | parent failed/error restore; Child notice non-necessary contract                                           | accepted               | Reservations BG26 parent restore                   |
| SDS-C08   | child pane contains nested Agent target            | inherit root, record immediate parent, open/reuse nested tab                                               | accepted UI contract   | runtime E2E pruned                                 |
| SDS-C09   | I'm sorry, but... subscribe/hydration Failed       | pane displays connection/subscription errors; Father line does not return inline                           | accepted               | Use existing URL                                   |
| SDS-C10   | cancelled Agent                                    | Maintain to open already child; Status Display stopped/cancelled, do not show value tooltip                | accepted               | focused unit                                       |
| SDS-C11   | Running status item on desktop/mobile              | Use same tab/drawer request; Cancel, stop the bubble.                                                      | accepted               | Update SAT12 mobile gate                           |
| SDS-C12   | Mobile no child + needs to see full original error | Currently only confirm that rows are non-clickable and unconnected; Touch Special Error Entry Unrecognized | undefined              | Do not block desktop main path, see backlog        |
| SDS-C13   | mobile drawer closed/inactive tabs                 | Maintain existing lease/forceMount Behaviour                                                               | ignored in this change | Performance follow-up, do not change the semantics |
| SDS-C14   | Netted runtime real generation child-of-child      | Current product capacity does not exist                                                                    | pruned                 | UI only request/reducer contract                   |
| SDS-C15   | Create for startup failure toolUseId Temporary Tab | Ban                                                                                                        | pruned                 | Unable to click when user expressly has no child   |
| SDS-C16   | Write Child error timeline/schema/store            | Ban                                                                                                        | pruned                 | User explicitly "do not last"                      |

## 8. Pruning Decisions And Backlog

| ID  | Cuts/Unsolved Group                                 | Guard/No Variables                       | Processing                                                             |
| --- | --------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------- |
| P01 | All Agent inline Prompt/output/activity/child tools | `agentSummaryNeverExpandsInConversation` | Delete V4 inline path, do not keep fallback                            |
| P02 | Temporary details when no child                     | `childDetailRequiresChildSessionId`      | Static summaries; I can't. toolUseId I invented a second identity.     |
| P03 | Cell phone is on the way. runtime/host              | shared-host attachment invariant         | Reuse existing MobileShell+ Host/CLI                                   |
| P04 | nested provider E2E                                 | current runtime capability guard         | Just do it. UI/reducer unit; Recoverable when capacity is restored E2E |
| P05 | Child Add Endurance                                 | user decision                            | Only currently consumed control.lastError                              |
| P06 | permission/AskUser Special Jump                     | user decision                            | No new UI/Organisation                                                 |
| P07 | mobile hidden-tab Please optimize                   | Non-interactive semantic fixes           | Keep the status quo and separate performances                          |

### Unsolved without blocking the realization of the Lord

| Question                                                               | Current Default                                                                           | Impact                                                                                                                                                 |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| How to view a complete original error with a failed line with no child | Do not add an independent tap/popover; Keep short-state waiting for product replenishment | The outstanding item cannot be reinstated inline; Allow only the independent error status portal if follow-up is required, and no child tab is created |
| Release your cell phone drawer after closing                           | Maintain existing side-pane Life cycle                                                    | Follow-up decision-making based on relay bandwidth, memory and restart delay data alone                                                                |

## 9. Accepted Case Plan

| Catalog mapping | Setup                                                    | Action                                          | Assertions                                                                                                                    | Evidence                            | Status after doc backfill   |
| --------------- | -------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | --------------------------- |
| SAT01           | desktop/ordinary Web; Foreground and background. childId | click, Enter, Space                             | Same right tab action; None aria-expanded/chevron/inline; Repeat to start to reweight                                         | DOM + side-pane reducer             | planned                     |
| SAT02/SAT03     | 6+ child tabs, at least two streading                    | Open & & Switch                                 | 6+ stabilization tabs; continuous update                                                                                      | DOM + child topic seq               | pending/manual review       |
| SAT05           | tab closed/reopened; renderer refresh                    | reopen                                          | Title and stability id to maintain existing contracts; Not recovered tabs                                                     | reducer + hydration                 | covered/focused             |
| SAT06           | same path remote identity A/B                            | open children                                   | tab/connection No strings; remoteSessionId Send as it is.                                                                     | reducer + connection key            | covered/focused             |
| SAT10           | mobile `/remote` replayable, childId present             | tap Agent row/Running row                       | (a) Existing right-hand Drawer Opens; Chat; inert; No inline; No change in the current situation.                             | mobile DOM + scoped request         | planned                     |
| SAT11           | childId absent/start failure; Also Deplayed childId      | activate before/after target                    | absent is not available; (a) target can be clicked but not automatically opened upon arrival; Never inline                    | DOM + request spy                   | planned                     |
| SAT12           | Running Panel subagent/bash/no-id Mixed                  | activate/cancel                                 | subagent desktop/mobile Opens the same details; bash/no-id Do not open; cancel stop only                                      | DOM + request spy                   | planned                     |
| SAT13(new)      | I've got a new one. I've got one. lastError              | open child                                      | read-only pane displays original errors; Do Not Create Timeline Error Row                                                     | snapshot + DOM                      | planned                     |
| SAT14(new)      | synthetic nested row contract: A -> B -> C               | Activate C in Bpane                             | request/root=A, parent=B, child=C; Tab with A; Repeat to Heavy                                                                | unit/reducer                        | planned, runtime E2E pruned |
| BG26            | background child provider 429                            | terminal notification, hover, open, task switch | parent failed/hover; click opens child; I'm sorry, but I'm sorry, but I'm sorry. (a) Maintain the parent condition; No inline | provider fixture + projection + DOM | planned update              |
| Z01             | Agent Before Child is created provider/model Failed      | View and try to activate failed lines           | The root causes are visible; No child action, no inline; sibling Agent Normal                                                 | runtime tool_result + DOM           | planned update              |

## 10. Implementation Tasks

The order of implementation must remain: spec/catalog/matrix -> failing tests -> source -> runtime evidence -> full checks -> commit.

### Task 0: Backfill Source-Of-Truth Specs Before Code

**Files:**

- Modify: `docs/subagent-session-side-tabs.md`
- Modify: `docs/agent-tool-call-renderer.md`
- Modify: `docs/conversation-session-case-catalog.md`
- Modify: `docs/testing/conversation-session-e2e-coverage-matrix.md`
- Reference only: `docs/superpowers/plans/2026-07-10-background-subagent-failure-detail.md`"History completion plan, no change"

**Steps:**

- [ ] Replace "not able to open directly" with "no child static"There is a child uniform detailed packaging".
- [ ] Update SAT01, SAT10, SAT11, SAT12, add SAT13/SAT14; Record mobile Bravo, root/parent/child Identity and no-persistence error.
- [ ] Rewrite BG26 UI action: delete the extension assertion and add child tab/error notice; Keep the parent line restore.
- [ ] Update Z01: No child startup failed card cannot be clicked and inlined.
- [ ] The undefeated target in the Matrix `planned` or `missing` No advance writing. `covered`.
- [ ] - Yes, sir. E2E Yes. capability-pruned, mobile no-child Touch original error is undefined.

### Task 1: Write Focused Failing Tests

**Files:**

- Modify: `packages/ui/test/subagentSidePane.test.ts`
- Modify: `packages/ui/test/workspaceSidePane.test.ts`
- Modify: `packages/ui/test/agentToolCallBlock.test.ts`
- Modify: `packages/ui/test/v4AssistantWorkRenderItems.test.ts`
- Modify: `packages/ui/test/v4ToolCallRowAdapter.test.ts`
- Modify: `packages/ui/test/v4SessionPaneLayoutParity.test.ts`
- Modify: `packages/ui/test/workspaceShellRemoteMobileLayout.test.ts`
- Modify: `packages/ui/test/webRemoteControlMobileShell.test.ts` only if new integration assertion is needed

**Steps:**

- [ ] First. background/mobile/nested From `openSubagentSessionFromSummary` Blocked set remove, only missing child/root/callback I'm just going to go back to false.
- [ ] No claim child Agent Summary is static: no action, no toggle, no inline content.
- [ ] The assertion. foreground/background # The same action test id, Enter/Space Go the same callback.
- [ ] The assertion. request/tab Save it simultaneously `rootSessionId`,`parentSessionId`,`childSessionId`;♪ We're gonna be all right, we're gonna be all right ♪ last-active Just press root.
- [ ] Mobile `V4ChatPane` Copy that. `onOpenSubagentSession` and `remoteSessionId`, drawer continues to be right overlay and background inert.
- [ ] The assertion. read-only Child. `control.lastError` Show when it exists; Normal child doesn't show.
- [ ] The assertion does not create new conversion row, nor does it require that a new post-up error still exist.
- [ ] I'm not sure I'm going to be able to do that, but I'm not going to do that. Agent Output is no longer needed `content` Connect as "active body of activity".
- [ ] Run targedVitest, confirm RED The reason for this is... background/mobile Gate, inline fallback, mixed identity and read-only Error surface is missing.

### Task 2: Separate Root Grouping From Immediate Parent

**Files:**

- Modify: `packages/ui/src/lib/workspaceSidePane.ts`
- Modify: `packages/ui/src/hooks/useAppPanels.ts`
- Modify: `packages/ui/src/app-shell/types.ts`
- Modify: `packages/ui/src/v4/conversationRowContext.ts`
- Modify: `packages/ui/src/v4/SessionPane.tsx`
- Modify: `packages/ui/src/app-shell/SubagentSessionSidePane.tsx`
- Modify: `packages/ui/src/app-shell/AnimatedSidePanePanel.tsx`
- Modify: `packages/ui/src/app-shell/WorkspaceShellLayout.tsx`

**Interfaces:**

```ts
interface OpenSubagentSideTabRequest {
  rootSessionId: string;
  parentSessionId: string;
  childSessionId: string;
  subagentType: string;
  title: string;
}
```

**Steps:**

- [ ] Extension request/tab type, save root + immediate parentent; Level 1 entrance also fills the current session.
- [ ] stable tab id, visible group, last-active Map conversion `rootSessionId`; Immediate `parentSessionId` Do not participate in grouping.
- [ ] Yeah. HMR/Old renderer-memory Tab Usage `rootSessionId ?? parentSessionId` Compatible, no new disk migration.
- [ ] `SubagentSessionSidePane` Receive DI callback; Yes, yes, yes. tab.root, use the current child as immediate parentent.
- [ ] `AnimatedSidePanePanel` Only open the intent through the air, not directly. session/runtime.
- [ ] Remote reserve `workspaceIdentity` and `remoteSessionId`; Tab key not using nudity `workspacePath` Expression of identity.
- [ ] Run reducer/request I've got to get to the house. GREEN.

### Task 3: Make Agent Summary Side-Pane-Only

**Files:**

- Modify: `packages/ui/src/v4/ConversationAgentToolCallRow.tsx`
- Modify: `packages/ui/src/v4/conversationAssistantWorkItems.ts`
- Modify: `packages/ui/src/ToolCallBlocks.tsx`
- Modify: `packages/ui/src/ToolCallBlocks/fileSummaryTypes.ts`
- Modify: `packages/ui/src/ToolCallBlocks/renderers/agent.tsx`
- Modify: `packages/ui/src/ToolCallBlocks/ToolSummaryRow.tsx` if needed to remove static `aria-expanded`
- Modify: `packages/ui/src/v4/toolCallRowAdapter.ts`
- Delete after reference audit: `packages/ui/src/v4/SubagentDrilldown.tsx`

**Steps:**

- [ ] `canOpenChildSession` It's only effective. child/root/callback, don't rely on foreground/background, Mobile Compact or old inline preview flag.
- [ ] Visible transmissions when no child `canToggle=false`; Static summary is on hold. `role=button`, keepboard handler, Chevron or `aria-expanded`.
- [ ] The act that keeps the child and then ends "only action mode, not automatically open".
- [ ] Delete V4 `showSubagentOutputPreview`,`agentOutputPreview`,`SubagentDrilldown` and `inSubagentDrilldown` The data chain.
- [ ] Delete only for background inline activity Agent `content` adapter bridge; Reservations `error` and `output` . The generic programme map.
- [ ] Do Not Delete Agent Common for renderer prompt/activity Helper, unless `pnpm dep:refs` and `rg` Proof that all non-V4 consumers have also disappeared; This time only guarantee V4 cannot be expanded.
- [ ] Maintain Failure tooltip/copy button to stop bubbles; Normal row area activates details.
- [ ] Update the Chinese bugfix comment to indicate the root cause of the return E2E The old expectation is to wrongly bind background lines back into line fallback.
- [ ] Run Agent renderer/work-item/adapter I've got to get to the house. GREEN.

### Task 4: Show Current Child Error In Read-Only Detail

**Files:**

- Modify: `packages/ui/src/v4/SessionPane.tsx`
- Optional create: `packages/ui/src/v4/ConversationReadOnlyErrorNotice.tsx`
- Modify only if new copy is unavoidable: `packages/ui/src/i18n/locales/zh-CN.ts`, `packages/ui/src/i18n/locales/en-US.ts`

**Steps:**

- [ ] From Existing `snapshot.control.lastError` And there's an established birthplace to show the news, and no other store.
- [ ] `readOnly && controlLastError` ♪ When ♪ timeline/detail Close semantic error in surface; Can't rely on hidden coposer.
- [ ] Use DESIGN tokens,`role=alert`/Readable text, long error breaks and replicable behaviour; Authenticate simultaneously light/dark and zh/en.
- [ ] Do Not Add `TurnErrorRow`, V4 row schema, CLI projection event, task/session I'm sorry, sir. I'm sorry.
- [ ] No, it's not. permission/AskUserQuestion Add automatic shut-down, jump-up or extra banner.
- [ ] Subscription error continues to use the existing filectered case; Operations `control.lastError` Not one of the same types as the transport subscribbe error.
- [ ] Run SessionPane/read-only I'm sorry, sir, but I'm sorry, but I'm sorry. GREEN.

### Task 5: Wire Mobile Main Chat To The Existing Drawer

**Files:**

- Modify: `packages/ui/src/v4/V4ChatPane.tsx`
- Modify: `packages/ui/src/app-shell/WorkspaceShellLayout.tsx`
- Modify: `packages/ui/src/v4/SessionPane.tsx`
- Modify: `packages/ui/src/v4/ConversationStatusPanel.tsx` only for the current mobile gate
- Test: `packages/ui/test/workspaceShellRemoteMobileLayout.test.ts`
- Test: `packages/ui/test/webRemoteControlMobileShell.test.ts`

**Steps:**

- [ ] Here. `V4ChatPane` Increase `remoteSessionId` and `onOpenSubagentSession` DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props, DI props `SessionPane`.
- [ ] WorkspaceShell Call in `workspaceRemoteSessionId` and existing `handleOpenSubagentSession`.
- [ ] Only remove subagent detail `compactForRemoteControl` gate; Do not let go of the split screen, embeddedbrowser, extranal app, etc.
- [ ] Running status subagent row is also allowed to open the drain; bash/no-child Item stays open.
- [ ] Reuse `setIsSidePaneCollapsed(false)`, workspace side-pane state and `WebRemoteControlMobileShell` Right overlay; Do not create a new Drawer Component.
- [ ] Verifying opend Drawer does not change, does not bypass replayable subscription, does not trigger new runtime/host creation.
- [ ] Maintained charface inert, Backdrop close and existing tab strip behavior.

### Task 6: Rewrite Conversation E2E Contracts

**Files:**

- Modify: `packages/desktop/test/e2e/conversation-session/subagents/conversation-session-subagent-side-tabs.test.ts`
- Modify: `packages/desktop/test/e2e/conversation-session/background/conversation-session-background-subagent-rate-limit.test.ts`
- Modify: `packages/desktop/test/e2e/conversation-session/tools/conversation-session-tool-error-surface.test.ts`
- Modify/create case-local fixtures and manifests only as required by the changed assertions

**SAT manual-review steps:**

- [ ] Keeps 6+tab, repeats the load-opening, child live growth and workbench pane unaltered assertion.
- [ ] Add conversion base Agent Straight-open coverage, not only the Running status panel.
- [ ] foreground/background Summary says nothing. `aria-expanded` No Chevron, no inline present.
- [ ] Increase delayed/missing Clickability of Child; Not to impose expensive increases for pure UI guard unless it can be constructed with a stable fixure E2E.

**BG26 steps:**

- [ ] Remove Click `TID_TOOL_SUMMARY_TRIGGER` Expand and wait inline `EXPECTED_RESULT` The logic.
- [ ] "Accusations of the use of "regrubated threatened substance" side-pane Action test id, parent line "enforcement failed" has remained original.
- [ ] Click on the parent line to open the corresponding child. live/current Child official notice contains original texture.
- [ ] Cut the task and come back only to repeat the father's claim that the same child can be reopened; Do not ask child error to be added for durability.

**Z01 steps:**

- [ ] Failed before startup Agent No child action, no inline content, and the father line still shows the truth. provider/model Gene.
- [ ] sibling Agent Continue successful, Father, and receive simultaneously. failed/success tool_result.

**Mobile evidence:**

- [ ] Current desktop WDIO You can't pretend to be real. `/remote` replayable; Shell integration unit + physical phone/view narrow police report.
- [ ] If there is a controlled follow-up, add a new independent SAT10 replayable E2E; Maintain before not running matrix `planned`/`manual-review`.

### Task 7: Runtime And Visual Verification

Interactive bugs cannot be read by static alone. After the first realization, the running evidence must be seized.

- [ ] Start debugging dektop, use CDP/agent-browser Inspection foreground/background Agent summary DOM: action id, no inline, click to open the child correctly.
- [ ] Revert BG26 case-local 429, record the fatherhood status of the parent line, the child certificateer notice and the desk switch.
- [ ] Use mobile phone `/remote` Or real mobile view+ shared-host Attachment Verify Right Drawer, Background Inert, Close/Reopenable catch-up.
- [ ] Check side pane before and after opening shell `activeTaskId` No change, child subscription sessionId Correct.
- [ ] Check request/tab/connection Key also contains `workspaceIdentity` and `remoteSessionId`.
- [ ] Check UI logger without adding HFinfo; If you need a diagnosis, use only `packages/ui/src/logger.ts` And the event-by-case track goes debug.
- [ ] Interception check light/PixCode Light, dark/PixCode Dark, Chinese, English, narrow-screened headers and long error row breaks.

### Task 8: Automated Verification And Closeout

**Targeted tests:**

```bash
pnpm vitest run \
  packages/ui/test/subagentSidePane.test.ts \
  packages/ui/test/workspaceSidePane.test.ts \
  packages/ui/test/agentToolCallBlock.test.ts \
  packages/ui/test/v4AssistantWorkRenderItems.test.ts \
  packages/ui/test/v4ToolCallRowAdapter.test.ts \
  packages/ui/test/v4SessionPaneLayoutParity.test.ts \
  packages/ui/test/workspaceShellRemoteMobileLayout.test.ts \
  packages/ui/test/webRemoteControlMobileShell.test.ts
```

**E2E checks:**

```bash
pnpm --filter @pixcode/desktop typecheck:e2e

pnpm --filter @pixcode/desktop e2e:fixture:check -- \
  --spec ./test/e2e/conversation-session/background/conversation-session-background-subagent-rate-limit.test.ts

pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec \
  './test/e2e/conversation-session/background/conversation-session-background-subagent-rate-limit.test.ts'
```

- [ ] Yes, pending. SAT/Z01 Press `e2e-case-lifecycle` Implementation manual/capture review, case-local Fixture sorting and promotion; No direct signup.
- [ ] If modify/delete export, run first `pnpm dep:refs --list-exports <file>`& Changed export `pnpm dep:refs <file>:<symbol>`; Use it. `rg` Supplementary checks JSX/String consumer.
- [ ] Run `pnpm typecheck`.
- [ ] Run `pnpm lint`.
- [ ] Run `git diff --check`.
- [ ] Diff review, confirm that there is no agreement, relay/main, queue, owner/lease, side-pane Unforeseen changes in the capacity of pessistence or runtime.
- [ ] Update catalog/matrix . The final coverage status and test path.
- [ ] Use Conventional Committee, e.g. `fix(ui): open subagent details outside conversation flow`.

## 11. Verification Matrix

| Surface                   | Desktop continuous              | Ordinary Web       | Mobile replayable         | Required evidence                    |
| ------------------------- | ------------------------------- | ------------------ | ------------------------- | ------------------------------------ |
| foreground Agent summary  | automated unit + SAT manual/E2E | shared unit/manual | mobile integration/manual | DOM action/no-inline + request       |
| background Agent summary  | BG26 + SAT coverage             | shared unit/manual | mobile integration/manual | row failed/hover + child open        |
| no child/start failure    | Z01 + focused unit              | shared unit        | focused unit/manual touch | static row + root error              |
| child current error       | BG26 live                       | shared unit/manual | mobile manual             | snapshot.control.lastError -> notice |
| recursive UI contract     | reducer/unit only               | reducer/unit only  | reducer/unit only         | root/parent/child request            |
| remote workspace identity | unit + remote manual            | unit/manual        | remote mobile manual      | workspaceKey + remoteSessionId       |
| accessibility             | pointer + Enter/Space           | same               | touch + drawer            | role/tabIndex/focus/inert            |

## 12. Risks And Rollback Boundaries

| Risk                                                                                  | Detection                          | Mitigation                                                                 |
| ------------------------------------------------------------------------------------- | ---------------------------------- | -------------------------------------------------------------------------- |
| No Child line is still set to expand by ToolLayout default                            | static markup/DOM unit             | V4 Clarity `canToggle=false` No, I'm not. aria-expanded/content            |
| Background output no longer inline and then lost                                      | BG26 parent hover + child notice   | Reservations row.error; Delete only the contact to open the bridge         |
| I'm sorry, but I'm sorry, but I'm sorry.                                              | root/parent reducer test           | visibility/last-active Use only rootSessionId                              |
| Mobile request drop remoteSessionId                                                   | shell prop capture + remote manual | V4ChatPane/SessionPane Visible Passage                                     |
| Mobile slow connection effect                                                         | connection/clientMode evidence     | Do not modify every provision; \_Other Organiser                           |
| read-only I'm sorry, sir, but I'm sorry, but I'm sorry, but I'm sorry, but I'm sorry. | focused snapshot tests             | Operations lastError Separated from subscribe                              |
| Delete SubagentDrilldown Error at other entrances                                     | dep: refs + rg                     | Delete only after no consumers; Otherwise save file but disconnect V4 path |
| E2E Change product code again for adoption                                            | catalog/matrix review              | spec first; BG26/SAT01 This plan shall prevail.                            |

Rollback only allows rollback this time. wiring/identity/error notice; No recovery. background/mobile Inline fallback rolls. If there's a breakdown of the child pane, it should be repaired. pane/Subscription to wrong face, rather than re-inducing parent review to take details.

## 13. Definition Of Done

- [ ] `docs/subagent-session-side-tabs.md`, catalog and matrix are consistent with the user's ruling.
- [ ] All V4s Agent There's no such thing as a "submary" inline detail path.
- [ ] foreground/background Directly open the same desktop when there is a child tab/mobile drawer.
- [ ] Lines are not clickable when there is no child. Do not create temporary tab.
- [ ] Child target does not automatically open details after.
- [ ] (b) The root of the reservation; Child's current error is visible and no new permanence/schema has been added.
- [ ] Ned UI contract correctly distinguished root/parent/child, real runtime case clearly cut.
- [ ] Mobile reuse shared-host Replayable + existing right-hand drawer, active task and desktoop continuous.
- [ ] BG26 No more by extension Agent The card proved wrong to be visible.
- [ ] targeted tests, E2E evidence,`pnpm typecheck`,`pnpm lint`,`git diff --check` All through.
- [ ] Finalizes the use of the Convention Committee and lists the mobile replayable boundary with the last runtime in the submission.
