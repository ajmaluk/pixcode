# V4 Chat Turn Render Units

## Objective

v4 conversion program maintained `ConversationRow[]` ♪ The ♪ ♪ The ♪ ♪ The ♪The UI does not directly consider each row as a visible message, but instead produces visual turn render unit, then replays the chat interface.

The central goal is to recreate the old ChatView reading syntax:

- Our queary is above, antologist works below that ourer query.
- `turnHeader` It is the protocol boundary and the diagnostic facts, which are not directly visible to the user.
- Ansistant's research, tool, extlore, subagent, effect timeline and body are all part of the same round of ansistant work.
- Every initial input or successful injection opens an independent visual work security; The default fold of properly completed segment to 'working N seconds ', is currently running or is being forced to run with an abnormal incoming/ completed/ invalid /error security.
- Manual `/compact` It's maintenance command, not displayed `/compact` user bubble; Shows only actual timeline / anticipant work activity.

## Structure

```text
ConversationSnapshot.rows.window
  |
  | buildConversationTurnRenderUnits(rows)
  v
ConversationTurnRenderUnit[]
  |
  +-- product turn identity / final action target
  +-- workSegments[]
      +-- trigger user input (the first paragraph is the original input, and the subsequent paragraph is guided input)
      +-- history status + rows (each paragraph is folded independently)
      +-- assistant text / following rows
  +-- tail boundary rows
```

`ConversationTurnRenderUnit` UI View Model, does not change the v4 protocol fact, does not participate in the determination of common target, snapshot recovery or replayable Gap.

## `/compact` Visibility

Manual `/compact` Pass v4 `compact` Command trigger. Query:

```text
composer "/compact"
  -> command compact
  -> runtime compact turn
  -> compact timeline marker
  -> no visible user bubble
```

Runtime / protection must be provided `inputVisibility="model-only"` Or equivalent maintenance semantics so that projection does not generate visible `userInput` row. UI View Model Prohibition of Sniffing `userInput.text === "/compact"`; Old History Missing Fields By CLI Transcript hydration visibility/origin/marker Then it's going down.

Turn actions `row.actions`. Any ansistantrow with an action must replay the entry of an action; It's not working. `lastFlowRow`, turn the array position or the Last Asistant rule hides again CLI Authorized action.

## Assistant Work History

Each project turn first press guided `userInput` Splits into a list of the following rules in each category. This split affects the UI workspace only, and does not create new `turnId` / `productTurnId`:

- `latestAssistantTextRow`: The last one to turn `assistantText` Row, as the latest text.
- `historyRows`: before turning the last available text, toolCall, subagent, compact marker and earlier assistantText row.
- `tailRows`: after late late after-schooling, for example, fork notice / goal verification. They belong to the end of the cycle, but not to antist work history, which cannot be folded over the body by "worked N seconds".
- If there is no last available text, all of them are histories and must be developed to avoid an empty "worked" without content.
- Maintains the history of all security during the entire program turn run, and does not show working hours and split lines at the top; Shows the completion status and folding entrance of the respective security only after the end of the round. Still retained independence without changing the agreed boundary.
- `completedInterrupted`,`failed`,`error` An abnormal finality must be imposed even if it already exists; An abnormal context cannot be hidden in the "worked" fold. `completedSuccess` Continues to follow the default folding rule for normal completion.
- An application or a message when a cold recovery discovery fails to complete Agent Exit before turning off; hydration must integrate this orphan turn into `completedInterrupted` It's forbidden to forge. `completedSuccess` then triggers normal folding.
- The status label for ansistant work history must distinguish between running, normal completion and interruption: only the bottom of the operation shows Orbit, the "work " and the continuous count, and the top does not show the label; Normal end top display "N-seconds worked"`completedInterrupted` The end of the paragraph shows only "stopped"/`Stopped`, not incidentally time-consuming. Guide turn priority consumption `turnHeader.workSegments` (a) The time of the authoritative segment; Normal/old snapshot with no segmenting has returned to turn level `activeMs`,`endedAt - startedAt` Or run the UI clock.
- `turnHeader.executionKind` Is it there? Agent The authoritative facts of the work life cycle. `controlOnly` Wheels only carry visible control input and do not produce work status; The missing field old snapshot is only available when there is a real work row, running or working time.
- `lightBoundary`(e.g. model change) separates from antologist workrows, then calculates work status; The line of borders can't take it. control-only Query is replaced by "work/work already done".

```text
turn
  workSegment(initial)
    userInput(real user)
    historyStatus (only displays "Worked for 11 seconds" after the entire round)
    historyRows(collapsed by default)
    assistantText
  workSegment(guide-1)
    userInput(guided)
    historyStatus(independent)
    assistantText
  tailRows(always after product-turn final assistant text)
```

State link for running tabs:

```text
ConversationSnapshot.rows
  -> buildConversationTurnRenderUnits(rows, nowMs)
  -> split leadingBoundaryRows / assistantWorkRows
  -> unit.workSegments[].workStatus { state, durationMs } | undefined
  -> each segment AssistantHistoryStatus
       state=running => The top is hidden; the bottom of the whole round displays Orbit, working and continuous timing.
       state=completed => "Has been working for N seconds"
       state=interrupted => "Stopped"
       undefined => Do not render working status
```

`/goal` The visible query and real continuation are two products turned, but only the latter are executed. Agent:

```text
model A completed
  -> select model B
  -> /goal controlOnly turn
       leadingBoundary(modelChange) + userInput
       no session running / activeWorks / workStatus
  -> goalContinuation agent turn
       session running + one work segment status
```

## Virtual Scroll Border

The virtual scroll unit is turn greener unit, not raw row. Reason:

- Our query and its ansistant work can't be... `turnHeader` or tools line split.
- The explore/agent/subagent tool already has its own folding and aggregation syntax, and virtual scrolls cannot enter these aggregates.
- History collected needs to be turned / assessed work key, not transient row index.

## Excellore Aggregation and Resoning Visibility

Excelre is UI aggregate view for ansistant work without change `ConversationRow[]` is the original order. The convergence boundary must be consistent with the current news stream's visibility:

- When you start "showing the process of thinking", every reflection is visible and is also the hard border of Excelle; Read-only tools on both sides of the resoning are aggregated.
- (a) When closing "showing the process of reflection", the first line of each round shows and retains the boundary in accordance with the established rules; The rest of the hidden readings are transparent for Excelle aggregations, and successive read-only tools are merged into the same Excel.
- Transparent rules only apply to those hidden by resoning switches. See also that the current Explore is still closed by ansistant text, visible researching, non-exploring tools, subagent, timlinee marker, etc., and cannot be reordered to expand aggregation.
- It's shared UI view-model Semantics, Desktop, Web, and remote mobile phones use the same results; No changes may be made to review snapshot, `desktop-continuous` or `web-remote-replayable` Message boundary.

```text
raw rows:       Explore(A) -> reasoning(2) -> Explore(B)
                                  |
showReasoning: on                visible
render items:   Explore(A) -> reasoning(2) -> Explore(B)

showReasoning: off               hidden / transparent
render items:   Explore(A + B)
```

## Reasoning Expand Status

Whether resoningrow in the stream shows, is determined by the "Showing the thinking" setting and the first resoning rule per round; When shown, the content is spread in a uniform, low-intensity synonym:

- Streading and complete starting starts by default, displaying only the " Thinking" or "Thinking" trigger.
- (b) User click trigger to expand content; Following chunk and `streaming -> complete/interrupted` The status migration does not override the user ' s manual roll-up/take-out selection.
- `isStreaming` Still running the state file and time-consuming statistics, no longer hidden equals `open=true`.
- Expands the status of shared UI local interaction, without writing to review snapshot, or changing the order of Desktop continuous or Web remote replayable.

```text
reasoning row visible
  -> default closed
  -> user toggles open/closed
  -> streaming state updates preserve the user's choice
```

## Status Panel

v4 Chat top right corner restores the old ChatView status parel syntax, instead of a summary bills:

- Git tools: worktree change generation, brancy, commit/push/create branch actions.
- Goal: Current target status.
- Todo / Plan: Pre-use v4 `plan.items`; Follow-up if v4 snapshot `todoGroups` Go on, go on, go on, go on.
- Running:`backgroundWorks` Center Running bash/subagent.

The status panel is the UI derivatives without modifying the syntax of transformation stream, queue, own company, desktop continuous or mobile replayable.

Status panel form resets old ChatView 's Summary Panel interactive instead of a one-time fixed spread:

- Panel only `panel` / `mini` Two renderable forms; `auto` It's the user override for empty time resolution policy, not third. DOM.
- No longer measure or automatically switch the width of the chat container by JavaScript `panel` / `mini`; Default parsing without user override to `panel`, the broad layout is followed by a uniform CSS Responsible.
- Expands the top right corner menu to show " Auto" only, to put override back `null`; Manual `panel` / `mini` Still write by the panel close/ expand button, without showing the menu option " always expand / always close ".
- `mini` This is the collection of the same floating shell, displaying the most important current line summaries: ongoing todo / goal, running, Git diff, completed toal or todo progress. As long as there is content, `active`,`notSatisfied`,`paused`,`verifying` and `verified` Both must keep clickable goal summary lines, not leave empty shell; Titles and States of Commencement `summaryTitle.trim() || objective.trim()`, cannot grow objective or empty text in a rectification state.
- Expand top retention title, more menus, closing buttons; Internally press the Git / Goal / Todo / Running partition, each of which can be folded independently.
- This override belongs to the workspace shell UI preferences, along `WorkspaceShellLayout -> V4WorkspaceChatArea -> WorkbenchPane -> SessionPane` Pass, cannot enter v4 conversion snapshot.

Main chat area moving `WorkspaceShellLayout -> V4WorkspaceChatArea -> WorkbenchPane -> SessionPane`.`V4WorkspaceChatArea` Workspace Git Summary, Dirty file count, Worktree Change Summer, Active Task Change Summer, Summary Panel Variant and Refresh Handler must be placed in the Primary Park's shell bind; `WorkbenchPane` Only shell workspace pane pass workspace level Git/status Props `SessionPane`, of which active challenge change submary only passes to Primary pane. Non-primary pane that crosses the workspace cannot re-use Git submary of the current shell workspace to avoid displaying the wrong repository status in the partition.

Git Tools Only Worktree `added + removed > 0` (a) Display; Clean repositiry cannot be mounted just because it's Git repository.

## Multi-Eternity Boundary

- Desktop `desktop-continuous` Still use direct continuous main link.
- Mobile `web-remote-replayable` Still recovered from replayable snapshot / Gap, not because UI virtual scrolling draws full volume history.
- `workspaceIdentity?.trim() || workspacePath` For workspace identity isolation only; File display and command cwd still in use `workspacePath`.

## Finish state folding and bottom run feedback

The 13px Orbit squares, the working Chinese case and every 100 ms refreshed clock are displayed continuously at the bottom of the run-time, in minutes and seconds. Time with authority. workStatus.durationMs Local clocks are used for starting points only to display plugs and do not write back to business status. The feedback is 12 px between the top and the process, and an abnormal retry still uses the hint. The top status label and partition lines are not displayed and avoid duplication.

The backstage results follow the same completion pattern: no top lines are shown in operation, the process is by default closed after completion and the complete return is left outside the folding area; Anomalous or no final response follows the mandatory rules of commencement. The round of awakening is time-consuming and does not count backstage waiting times. Inside the toolExplore, thinking keep the original logic with continuous tool aggregation, and this time no secondary grouping is introduced.

The folding of backstage results and content must consume the same visible projection. Keep a time-consuming and background identity title when no historical work items can be shown, and state is only text, without arrows, clicks or empty CollapsibleContent; The text is still fully displayed when there is a final text. The sub-agent called. model-only The original text does not therefore become visible. When there is historical content, the space in front of the content is placed in the height animated layer, which cannot be used in the outer layer flex lap display: none 20px deleted at a time when it is effective. Desktop shares this rule with the mobile phone Web without adding time or rolling compensation.

```text
Background notification → Original model processing/row projection → Visible historical work items
                                  ├─ Empty: static state + title + existing text
                                  └─ Non-empty: state trigger + collapsed content with spacing
```

## Panel and Scroll Presentation

Desktop dialogue with side panel side 0.5px, dialogue with Side Pane 3px (see[Independent Panel Layout Specification](../design/workspace-independent-panels.md)) The panel uses a weak shadow. Enter the left-and-right symmetry of the frame to reserve the scrollbar space, with an additional white 8px; The normal dialogue input area follows the original sticky layout and the scrollbar follows the full scroll area; The window remains absolutely positioned, entering area at a high level of evasive and mask exemption. (a) The elimination of the regional cut-off and the resulting Queue, input frames and interactive card height budgets; Keeps the scrolls hidden in 1 second after they are shown and stopped. The input box and the user bubbles use a continuous rounded angle that supports detection, with the sending and stopping buttons in a circular shape, and the stop icon remains square.

The sidebar, dialogue, and side pane by default hide the slider, show it when rolling, fade out at 200 ms after a second has stopped; Suspend sliders to enhance colour, drag to further enhance and remain visible. Changes only the colour, not overflow or orbital width, and avoids horizontal layout shaking. Cancels animations with reduced dynamic effects preference. The mobile phone Web is re-posted but maintains the existing panelless side layout.

Backstage identity title, workflow notification card and open it run/The entry of the product remains outside the folding of the process; Stay after the final text. Missing workStatus, and therefore no folding of the entrance is mandatory. The bottom count is calculated by one tenth of a second and is divided into hours, minutes, seconds, and units are localized; The change timer is hidden from the reader and only reports stable operation. The window position is summarized in the original whole seconds and is not compared to the bottom decimal format. Use input area CSS scrollbar-gutter: stable both-edges Symmetrical reserved space does not add gutter measurement logic.
