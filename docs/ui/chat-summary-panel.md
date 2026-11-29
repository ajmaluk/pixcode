# Chat Status Panel

> ** Dedicated status (2026-11-09)**: four types of capsules have been plugged into Composer, replacing the top right corner of Status and the original backstage logo. The following are the current specifications. The browser candidate has been approved and the desktop development version has been completed for real session smoke; Cell phones live, reconnect and CI are not being implemented in this round.

## New Status Bar Specification

### Objectives and scope

Aligns the top right corner of the dialogue with the status bar above the input box for the Status content and the contact backstage activity entrance. Errors, amounts and initialization failed to retain the original independent banner.

The fixed order is **Goal Todo Git change backstage activity**. The content of each category shows that there is no place for content and that all are empty-time status columns that do not have heights.

| Category             | Collapse                                                   | Expand content                                                                                      |
| -------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Goal                 | Short Target Title and Status                              | Complete target, cumulative time-consuming, available rounds of information and suspension/recovery |
| Todo                 | Status and number/total completed                          | Full Authority Todo List                                                                            |
| Git Change           | Number of files, total new/deleted lines                   | Workspace failed file list and Git operation                                                        |
| Backstage activities | Headers/ icons, priority status and corresponding quantity | Current running list of terminals, Subagent, WorkFlow                                               |

### 2. Layout and public interaction

```text
Conversation content
Recovery prompt to be sent (on demand)
Message queue (on demand)
Pending interactions (on demand, using original blocking rules)

             The details overlay of the current capsule
┌────────────────────────────────────────────────┐
│ Content area: height limit, long list internal scrolling │
└────────────────────────────────────────────────┘
[Goal] [Todo] [Git changes] [Background activity]
┌────────────────────────────────────────────────┐
│ Project/Branch (draft on demand), editing tips, attachments, citations │
│ Text editing area │
│ Mode Hook / MCP Computer Use Send │
└────────────────────────────────────────────────┘
```

- The status bar follows the width of the current Composer main column and no longer occupies the upper right corner of the dialogue, nor squeezes the message or enters the box by the float switch. Removes the horizontal and top-heavy pass of the old Status screen exclusive, and retains the rest of the dialogue layout rules.
- Keep normal user message rounds (first round with sessions) `pt-14`(56px); Do not pass through the old Timeline status bar to avoid marking zero first wheel spacing. Workflow notifications without a user bubble remain the same as the original rule. `pt-0`.
- The capsule is kept in the middle of the relative input box horizontally, with single lines, no line breaks, and no horizontal scrolling; The narrow screen further shrinks the rules to be confirmed. Four classes of capsules don't contain unusual tips.
- Click on the capsule to expand upwards, click on the same capsule, external area or press Escape to close; Click another capsule to switch the details directly and open up to one.
- The float relative to the capsule is in centre (`align="center"`), uses shared Popover default atfset (current 4px), not individually overridden; Use shared Popover for face-to-face collision treatment. Four-class float widths are unified to 320 px (`w-80`), with a maximum width of 24 px. (a) Float is subject to the current wideness of the visual mouth and is scrolled internally within the long list; Fixed titles and main operations cannot be reduced.
- Four categories of detailed panels to remove duplicate headings of the classification; Keeps the target body, list item names and suspension/restoration operations.
- The four-class detailed panels are used together. `--shadow-status-panel` Soft external projection (small deflection, wide diffusion, low transparency) and external projection when the panel itself is focused; The global focus does not remove this container shadow.
- Goal, Todo, Git, common use of backstage capsules `0.5px` Borders, `border-input-border` Borders, `bg-input bg-clip-border` Background (default is consistent with input box); The background overwrites below the border and does not inherit the base buttons padding-box Crops, shares with input frames `--shadow-composer-soft` Shadows, tight rounded capsule shapes and existing borders token; Details Float Press [DESIGN.md](../../DESIGN.md) , the packaging ' s round, hierarchy and shade rules are fulfilled, and the capsule round and frame width are not copied directly to the details.
- The capsule text is used uniformly. `text-ui-base`, follow the global base sign (default 14px), not using downgrade level `text-ui-sm`. Use the existing semantic and localized scripts; Support PixCode Light／PixCode Dark, Chinese English, desktop and cell phone touch. Color is not the only status statement.
- The title is cut off and the details are kept in full text. buttons have access to names, spreads and keyboard focus; Enter/Space can open and Escape returns the trigger after it closes. Desktop over indicates that the only operational entry is not assumed.
- Float switches belong to the current pane local display; Toggle the session/workspace to close without bringing old details to a new session. When an active category disappears as its content is emptied, it closes the float.
- The four categories of the general set of displays follow the real sessions and do not create false activity by preheating the draft. The anomaly still covers the failure scene of the current draft sent/initialized. Read-only, pending confirmation that the interactive and floating window mode continues to comply with pre-existing capabilities and the apparent boundaries of Composer, without additional open writing.

### 3. Abnormal reminder (restoration of independence banners)

Session/send error, amount and service limitations, failure to initialize into a state capsule. Restore the display location, banner style and conditions before the adaptation:

- Session/Send error `ChatErrorBanner`, the banner border is `0.5px`, the color continues to be used `border-border`, Closebuttons `ghost`, other operations buttons are used uniformly `secondary`. Copy buttons only show locally-defined text, and not icons. The inner width of the banner is `py-2 pl-3 pr-2`(8px top-down, 12px left, 8px right) and displayed directly above the input area; No need to click on the capsule to look at it. The ability to follow error priorities, model failure and level takeover, retry/reconnection/reproduction/result/neglect.
- Amounts and service restrictions `ConversationQuotaBanner`, in the block before the restoration hint and queue; Keep the hidden, exposed, closed and sent door prohibitions. Interact with Composer's obstructions to secede. Banner Background Participation/Emphasis Unified as `bg-surface backdrop-blur-md`, avoid rolling messages into a semi-transparent context; button styles remain as they are. There is no left padding on the outer part of the banner, and the same width is maintained for the speaking/transmitting wrong banner. Banner Use `border-[0.5px] border-border` and `py-2 pl-3 pr-2`; Upgrade buttons keep the parent button and the active gradient style, and close buttons keep the original ghost style.
- Failed to initialize to keep independent hints and retry buttons in Computer; Visual conferencing/ sending error harmonization: `bg-surface`,`rounded-xl`,0.5px `border-border`,`py-2 pl-3 pr-2` 16px Info icon, text `text-ui-base font-medium text-foreground`, retry the small button; Initialization is ongoing without additional hints.
- Session/send error and failure to initialize banner closed button `ghost`, other buttons (including upgrades, configurations, details, copying, feedback, retrying, reconnection) `secondary`; Upgrade the entry to remove the gradient background that overwhelms the surface of the secondary button, and keep the active logo with the previous operation.
- Removes the abnormal capsule, the abnormal sum, the details of the two lines of error in the capsule and the specific style. The other four types of status capsules are retained.

### 4. Goal

- Goal capsule displays icons and actual target short titles (use complete targets when short titles are not available); On the right side of active `text-ui-sm` and secondary text colours show cumulative time consuming (in Chinese) `14point 5Second` English `14m 5s`) does not show "ongoing" text. When the title exceeds the width available, use the right-hand mask to fade out, without ellipses; Short title does not fade out, and the right side is time-consuming/state-completed. The verified status shows only green completed icons and target headings consistent with the panel and does not show " finished " text; The rest of the nonactive status displays secondary style status text on the right side.
- Expands the full target body as the first line, with the "run {duration}" displayed on the left side of the row below, and the localized unit format with capsules (in Chinese) `14point 5Second` English `14m 5s`) with prefixes to be changed by language, and right-hand suspension/restoration; Do not repeat short target headings and do not show place-to-place shifts when no actual turnover data are available. Retains the current Goal's available rotation/ progress information and does not discard the originally accessible target content in the migration. The reasons for the validation continue to be carried out by the original dialogue and there is no separate set of target histories.
- The Pause/Recover button displays icons and localized short text files (in Chinese, " Pause/continue ", without adding " Targets ") and only places them in detail, continuing to use target control orders and existing capabilities to determine whether or not to use generic stoppages. Button operations shall not trigger both a float closure or other navigation.
- Goal is a session-level state; Continue to display after completion and after successful transmission until the new target is replaced. Keeps the current target, rotation and validation records and does not add a new destination directory. Live uses the same projection rule as cold restoration, ignoring old versions summaryHidden Show the mark.
- Do not generate a surmised percentage. Goal act Agent It is currently being exported, and busy animations cannot be played on an ongoing basis just because they are not complete.
- (a) The target is measured using the accumulated values and active starting points; Freezes after suspension and completion, and interfaces are refreshed to not become a source of business status.

- Status capsules and details are commonly used in registered semantic colour classes (e.g. `text-success`,`text-foreground-subtle`,`border-border` No more use. `text-[var(--color-…)]` , and so on.

### 5. Plan(No status bar)

Statusbar is no longer displayed Plan The capsule and plan catalogue float. The plan generation, the interaction to be confirmed, the planned access to the message and the details of the plan, if any, remain unchanged; The only plan that exists does not produce a state capsule.

### 6. Todo

| Status                          | Summary                            |
| ------------------------------- | ---------------------------------- |
| Not started                     | `Pending 0/4`                      |
| Ongoing                         | `Processing 1/4`                   |
| Partially completed and no item | `Completed 2/4`                    |
| All completed                   | `Completed 4/4`, complete the icon |

- Follow the current Goal's latest rotation selection rules for Todo, live plan and session Todo. The current Goal rotation does not return to display the old list when Todo is not available.
- Todo Float does not show the top "Procedure/Progress" title and the number of completeds, which are retained only in the capsule summary.
- When Todo is all finished, the capsule completes the icon `text-success`, consistent with the Goal completed state colour; Status text and count are kept at the respective text level.
- The capsule status text uses the main text color and `text-ui-base`; Number of completed/total used `text-ui-sm text-foreground-subtle tabular-nums`, the distance between the two is 6 px, without separator. Icons, capsule sizes and status determinations remain unchanged.
- (a) The current list of authorities is fully reciprocated and the original order is maintained; Replaces the three focus windows of the old panel and hides the group preview, instead of the second-level cover to see the complete list.
- pending, inProgress, used the corresponding icon; Highlighted and weakened. Long text can be swung and read by scrolling through the list.
- Opens the current item for the first time; Shows no item from the top when you do not have an item. The status update does not repeatedly seize a user ' s scroll position during opening.
- (a) Not provide manual ticks, the status is updated by the original TodoWrite projection; Do not allow Goal pause to replace Todo entry status.
- (a) Keep the session on completion, follow-up real user messages, failure to send and system running; New TodoWrite replaces the current list. Empty list hidden, do not show `0/0`.

### 7. Git Change

** Statistical scope confirms unsubmitted changes to the current working directory: not held + is held, does not attribute to the current session, does not include the differences submitted but not sent.**

```text
Git repository data source
   ├─ unstaged files and the number of added and deleted lines ─┐
   └─ Staged files and the number of added and deleted lines ───┴→ Total summary and reviewable file list
                                      ├→ File Diff
                                      ├→ Branch switching
                                      └→ Submit/Push
```

- Number and total of capsules shown `+added -removed`; Line numbers follow two sources and are not changed by the source selected for the Git panel.
- The number of files is heavy as the only file in the current warehouse; Do not count as two documents when the same document is intermingled/unstaged. Retain the stable identity of each source in order to open the correct Diff.
- List single line displays the existing file type icon for the item (`FileDisplayIcon`) filenames, right side pairs of lines added or deleted; Do not show the inside state of the line and the text of the temporary source, which is distinguished by suspension tips and accessible names; A complete directory of files with the same name is accessible. When there are dual sources, clearly mark in suspension tips and barrier-free names, and use the existing source selection to view the corresponding difference and to lose one of them without silently.
- Click on the line to open an existing Git review/Diff path, suspending the weak background feedback. Add, delete, rename and binary to the existing Git data syntax; Do not forge when you cannot count. `+0 -0`.
- Keep branch toggle and submit/rept the relevant entry at the bottom of the file list to reuse the existing one `GitBranchSwitcher`,`GitActionMenu` Capacity and validation processes; They do not come out of accessible areas with a long file list.
- When there is a file change, even if only binary or zero-line changes are renamed; It's a substitute for the old. `added + removed > 0` The threshold of the show. Clean or non-Git workspace hidden. Only the submission is pending and the capsule is not retained alone.
- Update the updated unsubmitted data after submission and hide them; It is not assumed in advance that all documents have been submitted. Reading failure is not interpreted as "no change", following existing sources of error and recovery paths.

### 8. Back-office activities

Merge terminal backstage tasks, Subagent and WorkFlow. The capsule will give priority to the current stacked header of the Subagent/ Workflow actor (up to 3 and heavy by session identity); Show single when no header available SVG Monitor activity icons, displaying the contour of the monitor and the active wave shape on the side, without supersing the icons with the background. Showing the number of top level activity enantiomers according to the following priority levels, expands into a list without requesting users to expand three partitions.

| Type     | Show Fields                             | Click Behaviour                        |
| -------- | --------------------------------------- | -------------------------------------- |
| Terminal | Icon, authoritative title, running time | Opens an existing output view          |
| Subagent | Headers/ icons, titles, running hours   | Opens the existing sub-session details |
| Workflow | Icon, name, stage/state, running time   | Open Workstream Details                |

- Counts and activity lists use the same normalized results. Terminals and Subagents follow the existing running determination, and Workflow follows the pending/running determination; Closed items are not included in current activities.
- WorkFlow merges with the backstage work according to the existing stable ID; WorkFlow internal Subagent does not duplicate top level activity and is viewed in the details of the workFlow.
- ** The authoritative attribution field for the WorkFlow and Subagent must be verified before it is realized. ** Not extrapolated by name, proximity or list location; Do not hide a separate item when attribution cannot be established. Where existing agreements lack the necessary linkages, the evidence is presented before the minimum contractual option is confirmed, and no agreements are extended clandestinely or coordinated over time.
- The top-level list is stable in the order in which it is launched; Maintains a stable sequence of data sources when time is missing, eliminates ambiguity in a stable identity and does not create a false time. Status update does not reset existing entries.
- Discontinuation of the operation by showing the availability/control handle and platform capability, and disableing the use of duplicates; Stops only controlling the corresponding entry and does not bubble open details.
- Click on the backstage active capsule to always open the unified list and no longer keep the old entry branch "One WorkFlow Only Jumps Direct Details ". Click on the specific line to navigate.
- Hide a description line if the completed activity is described in the same way as the header after the end blank; The blank description is also hidden. The different descriptions are presented in the original language and the title, the outcome state and time-consuming. This display is shared by the terminal, Subagent and WorkFlow and does not change the authoritative record.
- (a) The entry is converted to this instalment after completion of the operation and is retained; The base of the float provides access to the Subagents / Workflow Runs historical directories, with the full history maintained on the separate directory page.
- (a) Headset group is calculated separately from summary text: when active, while keeping running/waiting with the completed agent, successful entries are maintained to complete the logo; Also saves completed actor in WorkFlow. Text and quantity are still selected only by active > failure >, without changing by number. (a) Reweighting in a stable capacity, with the head of the operation first occupied and, second, waiting for the head of the operation, with the remainder being filled by the completed header, for a total of up to three; Displays the order after selection as completed on the left, running/waiting on the right, and remains in the same order. Three or more running/waiting headgear full without showing completed headgap; Use active icons when no header is available. No running activity follows the failure/complete summary header rule, with details still showing the true state of affairs.
- Share the independent Subagent capsule, running/end details with the image `ToolPresentationCapabilities.agentColor` Configure identity colours; Press original when not configured `subagentType` Use the hash rule of the same name. Colours are only for identity and not for active status; Workflow actor maintains his current identity.
- The capsule displays only the highest priority state: P0 `Active {activeCount}` → P1 `Failed {failedCount}` → P2 `Completed {completedCount}`; Quantities are measured only for the corresponding state and are not commingled in other states. Prefix follows the header group/activity icon.
- Could not close temporary folder:%s The next real user message is accepted and re-entitled. `activitySummaryDismissed` (a) Collect the last set of closing details and the number of failures is zero; The Subagent/Workflow successfully completed records continue to be counted as completed, and the backstage Bash successful numbers are only for the current round, and the next entry is for admission and clearance; Sending failed, draft editing and systems running uncleaned. Newly concluded activities are counted as new batches. Desktop continuous and cell phone snapshot/replay Use the same projection without setting UI count caches.
- Cross-cycle success by CLI Authority projection `completedActivityCount` Provided: by child/run The latest status count of identity, which includes successful independent and completed workforce, precludes duplicate counts of workforce actor. The success of the current round is still UI by uncollected result. 100 Subagent/8 Workflow limits the preview of details and images only and cannot limit the total number of successes; The number of directories contains failures/stoppings and is not the same calibre as the number of successes.
- CLI Rebuild the whole Child seed count from existing events and cold recovery; WorkFlow Restore the full identity/state/sequence and actor of journal sessionId Summary, not affected by the eight detailed replay ceilings, without reading scripts, nodes or the main text of the result, and status index submitted/rolled with atomic projection services; Successful collections are carried out when the same identity is back in operation and only once after the resumption is successful. WorkFlow rejects old count updates with run-in security; journal Summary water levels are separated from water levels of already consumed events, and summary buffer arriving during reading still needs to update the preview and cannot be swallowed up by a more recent count of water levels; Repeated incidents are not cumulative. The new input only clears the current round hint and does not clear historical success; Interlocutory independence. Desktop continuous consumes the same as a mobile phone snapshot/delta, no new query or timing sync. Old CLI Keep old preview count compatible when this optional field is not available, only upgraded CLI Provides the full total.
- Return: 9 after 9 successes and 9 after failure/stop is still 9; 105 successful Child over 100 previews remained 105; Replaying, restoring and reconnecting with identity, cold recovery, refusal of services, double delicacy and reconnection. The header only uses the available preview and does not expand the size of the snapshot.
- (a) Retain the stop summary when all is discontinued; Stop counting as success. Show only history directories `Completed {Completed quantity}`, do not retreat "active" anymore; If no successful entry is `Completed 0`, does not count failure or cessation as success. Expands the list to keep the real results.

```text
Real input is accepted → Authoritative projection marks the last batch ending identity → UI collapses the old ending details, excludes the old failure count, retains the Subagent/Workflow success count, and clears the Bash success count
Current running and uncollapsed results → Active number > 0 ? Active N
                    →Number of failures > 0 ? Failure N
                    → Number of completions > 0 ? Completed N
                    → Original stop summary/completed 0 historical entries
```

- Platforms without detailed capabilities can still view the state and the operation they already have, without drawing invalid navigation buttons; The mobile phone is remote-controlled and cannot access the border through existing sub-conferences because of the new layout.

### 9. List of relocations

| Old                                                             | New location/processing                                                                      |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| ChatErrorBanner, level tip, initialization failure              | Restoration of former independent banners, location and conditions of presentation           |
| Top right corner Goal, Todo, Git, backstage resources           | Corresponding capsules; Remove the old top right, Status shell and its exclusive sanctuaries |
| Input Box leadingActions Backstage number of entrances          | Backstage activity capsules; Remove Repeated Entry                                           |
| Git branch/submission/referral                                  | Git floor; Do not delete any other existing area entrances                                   |
| Mode, Computer Use                                              | Keep original position                                                                       |
| Hook／MCP Pending review                                        | Keep original position and Sky unread point, do not enter this status bar                    |
| Message Queue, To Send Restore                                  | Keep independent displays and original operations                                            |
| Permissions, questions and answers, confirmation of plans, etc. | Keep the original interactive and input box hidden rules                                     |
| Attachments, references, editing tips, references limit tips    | Keep the input box in its original position                                                  |

Old `panel`／`mini`/ Auto-form preferences no longer drive the new status bar, do not migrate to a new business state and do not write back to a remote end. Sets toggle and float changes shall not lead to animation of the width of the message column.

### 10. State of ownership and simultaneous restraint

```text
CLI Goal/Plan/Todo/Activity Fact ─→ Conversation Authority Projection ─┐
Git repository service ───────────→ Git data set ───┼→ summary/list of the current pane
                                                         ↓
                                        Mutually exclusive details floating layer (local display status)
                                                         │ User operations
                                                         ↓
                                      Original commands/Git operations/details navigation
                                                         │
                                               Authoritative result postback update

desktop continuous ── ordered delta ─┐
mobile replayable ── snapshot/replay ┴→ Same facts and display rules
```

- Retain the existing owner of each of these facts. The new layer will be used only to display grouping, abstracting and evidence-based weights, not to copy accepted status, and not to create a separate business cache, database or global rotation.
- (a) Timeout, resumption, re-testing and cessation of the use of existing access points; Local status must not be modified to be declared successful.
- The current rules of segregation are followed for sessions, workspace, Goal target and activity stabilization, and late results do not update the transitioned floats. The protocol is reconnected and recovered from the current projection without extrapolating the operational status from the local capsule count.
- Run time-consuming refreshing only to display, without timeout solving the status sync; Closes/ unmounts to clean resources with existing life cycles.

### 11. Receiving and inspection scene

Maintenance of existing at the time of implementation E2E Case/spec, modified for interactive realization; Do not add an App business monometer. Re-use real component browser scenes and desktop/cell paths and cannot be described as real machine acceptances.

| Numbering | Repetitive scenes that must be covered                                                                                                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ST01      | The four categories appear at the same time, are random sub-sets, and are all empty; The sequence is correct, empty seats and repeats old entrances.                                                               |
| ST02      | Click to switch, click again, click externally, Espape, keyboard, touch; At the same time, only one detail, toggle the content of the session                                                                      |
| ST03      | PixCode Light/Dark, Chinese English, wide/ narrow desktops, mobile phones; Long title, no horizontal scroll, float collision, internal scroll, input box and message bar not squeezed                              |
| ST04      | Three types of original banners are displayed directly, the amount is equal to the source weight, allows for neglect/non-negligible, and recovery fails; Keep the door closed and don't generate abnormal capsules |
| ST05      | Goal active／verifying／paused／notSatisfied/verified, suspended recovery, target replacement, rotation and timing; Complete retention until next successful dispatch, no false percentage                         |
| ST06      | Plan No capsules/single/manufactured; The plan and details are still interactive.                                                                                                                                  |
| ST07      | Todo empty/not started/in progress/partially completed/completed, long list, original order, first positioning, updates without rolling, Goal rotation not to show old list                                        |
| ST08      | Git unstaged/staged/same file, same name path, binary, renaming, reading failure, submitting emptying; Number of files to weigh, Diff source to reach, see all changes and submit operation reservations           |
| ST09      | Three types of activity are separate/mixed, work-based, internal Subagent is supported by evidence and unknown attribution is not mistakenly hidden; The capsule count corresponds to the top floor list.          |
| ST10      | Activity completed, stopped pending/failed, history only, lack of historical capacity, stable sequencing, details open and stop without triggering each other                                                      |
| ST11      | Disktop continuous and mobile replayable: reconnected/scanning restored, working area talkover, late update isolation; No new questioner or second status source                                                   |
| ST12      | Queue, to be sent back, to block interaction, attachment citation, editing mode, read-only, draft, float windows; Retention of original act, Hook/MCP/Computer Use not to be migrated                              |

Completion criteria: relevant type, Lint (including Hooks diagnostic review), structure, impact inspection and acceptance approval as applicable; Unexecuted, simulated and on-site validation reports. Updates the status of this document after implementation has been completed, and removes invalid migrations before displaying instructions and retaining the data compact that remains in force.

## Achievement and validation of records

- `ConversationStatusPanel.tsx` (b) Provide details of the capsule line, the cross-repeated bomb layer and the four types of session; The three categories used the original stand-alone banner exceptionally. The session/workspace switches by displaying the key to clear the bomb layer without clearing the operational status.
- Reuse Git File List `App` held `useGitRepository` Data, injected through Context, does not add a new warehouse to the questionnaire. Document Diff requests to accept only the result of the current working area, which is currently being clicked. The Office mode follows the old Git hidden rule.
- WorkFlow is only active run-off `actors[].sessionId` (b) Eliminate repeat entry for the same sub-agent; Independently when there is no identity association. The activity stabilization of the missing start-up time follows the known time.
- Goal retains the current rotational summary, Todo preview and timing functions; The Todo list retains the projection order. The choice of current targets and historical cycles is still determined by existing models.
- The exposure return of the scale hint continues by `ConversationQuotaBanner` Visibility detection triggers; Independent banners are reported on time and do not change the level of prohibition.

Browser candidate:`packages/ui/test/browser/manual-review/pending/composer-status-capsules.test.mjs`. Run:`node --test packages/ui/test/browser/manual-review/pending/composer-status-capsules.test.mjs`. 2026-11-09:12/12 adopted; Caption Directory `packages/desktop/.e2e-artifacts/composer-status-capsules-browser`. Cover desktop 390px touch viewer x Deep theme x Chinese English, and real Goal control, Todo, Plan The directories, Git dual-source, abnormally restored back-to-back, and Workflow sub-agents take heavy weight. Candidatures remain manual-review/pending, do not automatically enter the CI.

Desktop development using existing sessions to check Goal, Todo, Plan, historical activity, real Git file list and error details. No new pageerror was observed. Failure to carry out the submission/referral, genuine suspension of the mission or payment of an upgrade; The control validation in the browser uses an isolated loop, which does not represent host command chain end-to-end coverage. Not all of the above-mentioned evidence ST01–ST12 Covered, mobile remote-controlled reconnection, full multi-platform and mobile phone live machines are still awaiting specific inspection.

Static inspection: `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed` Pass. Lint is 0 errors and the repository has been preserved with warnings; The five logical documents involved in this exercise are: HEAD Compare, no new Hooks diagnosis. The modified source code and browser is checked in a case format and passed by a diff blank check.

2026-11-09 Alteration of error details: use of real `ChatErrorBanner` Add 390/1200px x Deep Subject x 8 groups of browsers in English asserted that the authentic body is uninterrupted, the button is below the body and the inner layer is unbridled; Candidatures total 20/20 adopted. The original banner scene is maintained in the original layout and the ability to restore and ignore the operation is determined to be the same.

2026-11-09: Restoration of original banner logic and styles for three types of anomalies as requested by the user; Previously, the abnormal capsules and their layouts were only historical records and no longer defined current behaviour.

Reconfirmation: Type, Lint (0 error), structural check and existing browser candidate 19/19 passed; The real desktop session confirms that the wrong banner is directly visible and is free of abnormal capsules. (a) Failure to initialize and recover before the amount conditions, rotations and locations are modified; No real amount of depletion or initialization failure was triggered.

2026-11-10 Todo Life Cycle Validation: The source code and post-compilation Bootstream projection have been returned by 15 returns (including retention after completion, next real input clearance, incomplete retention, new list replacement consistent with cold recovery). Rebuilded Desktop Agent , and verify CLI (a) Entry start; This record is not considered to be a real desktop send-to-end acceptance.

### Queue & Queue & Queue & Queue

Status capsule message queue input box. Message queue border is 0.5px. Queue through Composer queueContent After the slot is rendered in the status bar, the negative lower margin is tied only to the input box and no longer crosses the status capsule. The queue status, editing, deleting, sorting and sending callbacks immediately is still provided by the SsessionPane without changing the time order for sending messages. Desktops share this structure with mobile phones.

### Activity item

Use Lucide in a single stop button for backstage jobs, WorkFlow and Subagents `CircleStop` Line box icon, keep the size, and stop writing and operating behavior.

Terminals and Independent Subagents: First row 16px icons/headers and ui-base Title, Last Line ui-sm Secondary color time-consuming and independent stop buttons. Workflow: First row status dots and titles, second row side by side 16px Agent The head, end-line time with stop buttons. Headshots straight through. runId Read Existing workflowRuns project, no new status sources or rounds. All subsequent rows align to the left of the title, stop buttons do not suspend replacement time, and preserve the original ability to judge and revert.

Active and Workflow status dots to reuse workstream cards stationLampClass:10px, running warning colour with breathing luminousness, stopping the space of the state, completing the state access colour, wrong state destruitive colour; Compliance reduced-motion.

### Activity Retain Results and History Directory

Activity capsule displays the current session run item and the end of the round; The next successful input closes the details. Provides access to the Subagents and Workflow Runs historical directories based on the two types of historical identity that have been collected, free of the detailed consequences of the end of the round: authoritative queries and navigations on the duplicate directory page are shown when the total number of closed sessions is greater than zero, when the current session identity is available and the host opens the callback. (a) Directory counts do not enter the running quantity; Only the history directories are open to display " completed " and complete success figures according to the stage table below, with zero values known to be 0 and no figures shown for the unknown totals. Cell phone remote control does not show invalid entry when there is no directory host.

Queued area during blockage of permission or question/answer pending-guide Visible teams after filtering are included; The deletion of the last item is accompanied by the removal of the Queue content and its outer spacing, and the existence of the React element cannot be used to substitute for the visible item.

Acceptance and acceptance: existing historical directories can be opened in operation and upon completion; The directory corresponds to the current session and repeats the click to repeat the same label; (a) keep the cataloguing record after successful transmission and the old end is not revived; Keeps the completed summary as specified in the stage table when only the directory is available. The simultaneous Subagent capsule count, real float rows and dialogue tool portals are separately verified and the same attribute cannot be read over and over again as cross-check.

### Fold your head to the side.

Activity Stackhead Use SVG This is a rounded path to draw a visible side view of the outer side of the 1px, coloured input, which corresponds to the default capsule background; We'll share the rpx with the head, not the outer layer. CSS Ringing a stand-alone corner. The size of the header and the spacing of the stacks remain unchanged.

### Unified capsule structure

The four classes of capsules are unified to 16 px icon slots, shrunk ui-base Main text, non-restrictible ui-sm Secondary information slots. Main text overflows with flash out; Use secondary text colours and tabular-nums, Git adds or deletes the semantic colour. The Goal time-consuming and suspended status, Todo progress, Git additions and deletions, and Activity numbers are used in secondary information cells. The capsule allows contraction, maintains single lines and does not scroll horizontally.

### Uniform capsule acceptance and execution (2026-11-10)

Retain the existing 26 browsers back and add the width/thematic/linguistic matrix of the four real categories of content, long headers, mask, 32px height, 16px icon, 12px secondary information, 0.5px border, input box token alignment, SVG I'm not sure if I'm going to be able to do this, but I'm going to do it. Add a new example to unmarked until executed. Browser's kit status update does not mean real Agent Life cycle; Desktop command links and physical mobile phones are recorded separately.

(a) The distance between the inner and the capsules of the narrow packaging (less than 640 px) is reduced to 4 px; The inner margin remains 8px/10px; icon and secondary message. The capsule uses three columns of icons/compressable headings/minor information, the smallest width must contain a fixed slot and not just the outer frame to allow the content to spill.

#### Evidence of acceptance and boundary for this round

- The early five capsule version browser returns 40/40 by 26 items + 12 geometric matrices + 2 projectors; `acceptance-before.log` and `acceptance-final.log` Retain the results before and after. Type, Lint (671 with alarms, 0 errors), Structure and E2E Type checked through.
- Browser evidence catalogue: `packages/desktop/.e2e-artifacts/composer-status-capsules-browser/`,`geometry-*.json/png` In the last few years, the country has been able to save the boundaries, dimensions and screenshots of the five types of content at the time. `*-focus.json` Record the actual focus before Escape and the tooltip level.
- New geometry check for replicability screen defects: 390px packagings with width 358px, row scrollWidth is 366 px; Multiple capsule frames are smaller than fixed icons and numbers, and content is covered with each other. (b) The white compression of the container at the time fixed to Grid fixed slots with minimum width and narrowness; The final inner margin is as specified at the end of this paper. No protocol or status source changed.
- Escape is not a panel closing defect: tooltip was opened when the Goal Auto Focus Pause button was activated, first Escape closed tooltip, second closed panel. Tests are accepted and accepted at the actual level without increasing the number of business events processed or overtime.

| Receiving and Inspection                                                                   | Evidence and results                                                                                                                                                                     | Border not covered                                                                                                                                |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unified structure, dimensions, fonts, background/boundary/shading token, profile of header | New 12 real group geometry scenario, 390/600/1200px x PixCode Deep theme x English in Chinese; 12/12, pass.                                                                              | The phone is a browser touch viewer, not a physical remote control.                                                                               |
| Todo, the real link.                                                                       | TodoWrite: 1/3 ongoing 3/3 completed; (a) To be retained after the end of this cycle; The next user message is accepted and the capsule disappears after reply.                          | Sending failed, refreshing restored, cross-reconnection not accepted                                                                              |
| Backstage mission stopped real.                                                            | The terminal actually starts a background job every 5 seconds; Activity 1 appears, panel displays time-consuming; Click on the stop back capsule and panel to disappear                  | The natural end, failure, failure, unaccepted chain of command for hybrid activity.                                                               |
| Goal's real link                                                                           | Block: Current model returns no Goal tool; No target created or forged                                                                                                                   | No real experimental collections after paused/continuing/completed/send                                                                           |
| Plan True link with Git                                                                    | Unlocked to verify the time Plan (a) A display of the details of the entrance, the temporary Diff source and the renaming; Interim warehouse changes have been submitted for liquidation | The binary file does not appear in the capsule list for reasons not confirmed; Hide unaccepted after emptying. Plan The capsule was removed after |
| Cell phone remote control.                                                                 | Connected Android Entity Devices Found                                                                                                                                                   | No login matching, touch commands, refreshing and breakline recovery performed; You can't mark it as a pass.                                      |
| Queue, attachment, editing, read-only and sending failed coexistence                       | (a) No complete portfolio was implemented for the current round; Original error banner browser scene reserved                                                                            | Still ST11/ST12 Pending receipt and inspection                                                                                                    |

User has stopped subsequent run-time testing. Remove Plan history 40/40 does not mean that the current version has been adopted.

Partial / manual-review pending; Do not automatically correct or incorporate CI. The component callback test is not written as complete end-to-end before the real desktop and cell phone check-in is completed.

The state capsules are unified at the inner margin below all packaging widths. `pl-2 pr-2.5` 8px on the left, 10px on the right, with narrow packagings that do not cover the inner margins; The rule of other spacing shrinks remains unchanged.

Unified use of the outer layer of the status bar `px-3`(c) 12 px each, with the capsule group within the width of the remaining content; The capsule itself is not affected by its inner margins.

Status capsule use `backdrop-blur-md`, keep transparency in the original background while blurring the content of the back message.

A separate 0.5px partition line with 4px space above and below is used between the Git capsule file list and the bottom operation; Hides a partition when there is no file list. The bottom operating layout remains unchanged.

Git capsule floats show all changes, current branches, submission/send in turn under the file list partition line. Reuse Real gitSummary Parsing with existing branch labels, detached HEAD (b) Use of existing international literature; The entire line uses the existing GitBranchSwicher to open the branch switchboard, and the right side lowers the arrow to the right, and uses the secondary text colour to match the right to the number of all changes; Toggle existing services, confirm and refresh links. The branch line is harmonized with the operating line to 32px high, 16px icon, ui-base (a) The font, the 8px horizontal inner margin and the text spacing; Long name single-line tailoring and fading when spilling, without ellipses; Left and right icons do not shrink, bitle keeps the full name. The float is used alone. `gap-0`, avoid sharing Popover's 16px spacing and dividing lines in white folding; 4px each above and below the dividing line.

Git Float Separator Color Use `border-border/50`(50% transparency of border language).

(a) The floor of the Git float displays the FileDiff icon and the Viewallchanges button above the submission/referral entrance, reverting to the source identity with the current working area Git Review; Disable if no opening capability. button to show the same number of deweight files as the capsule, using ui-sm (b) Secondary text colour; The labels represent the remaining space and are not constricted.

### Banners and Statusbars

The whole status bar and the open status float are hidden when the session/send error, the amount and service limitation, the initialization failure banner is actually displayed. None of the three types of banners show the restoration of the eligible capsules. (a) Re-use banner rendering conditions without clearing the operational status of Goal, Todo, Git, Activity; Filtered or closed error does not hide the status bar. This rule is shared with the desktop and mobile phone.

### The capsule main file was spilled.

Todo status files, Git file files and Activity names are hidden, uninterrupted or faded when they are not fully displayed; icon and minor numbers to keep displayed. Goal title continues to fad out. Remeasure and restore the packagings after they have become wide or the case has changed, as judged by the width of the actual text and the width of the available text; When you hide the text from the layout, remove the text slot and the extra space, and the capsule shrinks. Recovering the width required for the full file to avoid the visible cycle of a post-fold width echo.

### Vertical spacing of the status bar

With Timeline existing input box bottom `pb-4`(16px) is the baseline: the scroll bottom button follows the top anchor of the input area, using `mb-4`(16px); Status bar only reserved `pb-4`(16px), no top padding. Normal input state: buttons to capsules, capsules to input frames, input boxes at the bottom of 16 px; The status bar is not high when there is no capsule, and the button to the input box is 16px. Button sizes, internal padding, bottom safety zone and float windows are the same layout.

Keep the 28px size and 16px icon with the same look as the status capsule: 0.5px `border-input-border` Borders, `bg-input bg-clip-border backdrop-blur-md` Background and `--shadow-composer-soft` Shadows, continue outline over; button to keep the circle.

### Activity Session Ends Retain

(a) Header regression constraints: Workwork, which is still visible in this round, can enter the header group and retain itself to complete the logo, even if it is stopped or unusual; and not the next round of detail that will be gathered. The three slots are selected in the order in which they are running, waiting and ending, after which they are selected and displayed left and in progress; Text and number of priorities remain the same. Browser covers stop/ abnormal parent run and finish actor, three wait actor and a running independent agent, with 390/1200 vision, deep and shallow themes.

Activity reserves the true end state of the terminal, Subagent, Workflow according to the current session; The subsequent successful input is only detailed and converted to a usable history catalogue. Run entry priority, all ending to show result status. Desktop & Remote Sharing snapshot/delta, do not add UI cache. Subagent preview still has a maximum of 100 articles, heading 256, type 128, results 4096 UTF-16 code unit; Full results and totals are available through the history catalogue.

### Review regression: continuous clearance and blocking interactive queues

- (a) Accessy closed abstracts are collected after subsequent successful input and authoritative records and historical directories continue to be maintained; Updates the corresponding record of the same child's new implementation. Keeps the same results for successive input, unrelated events and process restarts.
- Permissions/questions await only the input area; The queue has been accepted and is shown independently and can be deleted. Normal layout keeps the status bar Queue Queue input box; The blockage queue is still in the bottom interactive area without changing the queue owner or command to return.

### Activity End logo (2026-11-11)

The panel image is the same as the capsule polymer emblem. SVG: Bottom left corner, by the equivalent of 11 centimetres in 20 headers; 16px header corresponds to approximately 8.8px logo. Finishes the success base and contrast, stops the grey solid circle base and the contrast small square and the abnormally destruttive circle base and contrast exclamation mark. Follow background colour separation of the outer strip. A single head image is a mere self-result; The capsule is stacked with only one polymeric result logo and does not show the end logo during its running. WorkFlow Internal Completed Agent Keeps the finish ticker instead of stopping with the WorkFlow. Maintain the existing status priorities and life cycle without changing the agreement.

Visual acceptance: `composer-status-capsules.test.mjs` It's... `activity badge parity` 12/12 Passed, covering three results x 390px Touch/1200px desktop viewer x PixCode Light／Dark. Validation share SVG Content, 16px header, lower left angle position and stop squares, and save `packages/desktop/.e2e-artifacts/composer-status-capsules-browser/badge-*.png`. This is a shared component browser acceptance, which does not mean that the real cell phone is remote or tool life cycle. E2E.

Ending face expression: stop using ordinary eyes and stop animation; Failed to use an existing failed sad face, cannot pass undefined back three o'clock. The panels and capsules comply with this map; The capsule ends with a static head and waits for three o'clock only for the waiting state.

Emoticons return: Stop-state browser claims reproduce before repair `dots` Not `pill`;12/12 passed after repair and overwhelms the run-to-completion/stop/fail transition, confirming that the old animation cleanup does not cover the current result expression.

## Status capsule E2E Entry migration (%2)CR-01, accepted)

The old unified panel has been removed. Formal E2E Use `data-status-capsule` Open Goal, Git, Activity, again. `data-status-capsule-content` Validates the original operation in the float. Float is rendered through Portal and cannot be found in the SsessionPane subtree. Goal status is read from the currently read-only projection properties of the pane; Activity count to read the capsule corresponding to the go-live item and not to treat closed summaries as operational items. Plan Follow the dialogue stream card entrance for details. No resumption. Plan The capsule. The original left and right offset layout asserts that the migration is no deviation from the status line above the input box and the message bar.

Retention of suspension/continuation, individual suspension of identity, Git source, sequence of plans and isolation of sessions. This time, the life cycle of the product is not changed. The history directory entry has now been restored to the "Activity Retain Results and History Directory ". The migration certification status: partial, 14 local recyclables passed. SSH Goal has not been implemented; Evidence and audit impediments are covered in this section of the matrix. Do not run Docker according to user requirements.

We'll see what we can do with the migration. [E2E Overwrite Matrix](../testing/conversation-session-e2e-coverage-matrix.md). Goal read-only diagnostics belong to SesionPane; Activity Run Counts and Rendering Shares the weight model. Unfinished remote validation and baseline audit errors were identified separately.

Migration clean-up: The message bar uses the same normal width as the input area; No longer transmits old summary layout parameters that are fixed to none, nor does the inline offset branch remain. Old partitions and folds were deleted, the actual use was retained and all changes were viewed. The current layout of the narrow window and the mobile phone is responsible for preventing the reversal of the recovery.

### Summary Identity after WorkFlow Recovery

WorkFlow Use the same runId Updates the original record when restored, and other sessions remain active. Once you have finished, you can continue to show the results, and live share this rule with the hydration.

Migration cleanup supplement: delete the six multi-language keys from the old Composer back entrance, unconsumed workstream logo up-to-date/wording auxiliary functions, and old Plan The capsule. sessionPlans Models with props. The dialogue stream data and details of the plan are maintained.

Branch entrance returns (2026-11-12): Real desktop `conversation-session-git-review-entry` 2 Passed, covering the open branch list, Escape closed and continued access to change reviews; Products `packages/desktop/.e2e-artifacts/desktop-e2e-20261112024516477-p36510-654f164723258622`. Browser's deep theme x 390/1200 width 4 items verify long name mask, incognito and fixed icon sizes. Cell phones live. Windows/Linux Not implemented.

### Git File List Scroll Border

The maximum height of the file list 256 px, with the scrolling view extending to the internal boundary to the left and right of the float, and the file line remaining the original edge; The scrollbar is on the right side of the panel. Re-enacting ScrollFadeViewport: no spills, fading at the bottom of the top, fading at the middle, fading at the top, fading at the top. Branches and operating areas do not participate in scrolling lists; The turn to the border does not pass to chat.

### Git refreshing after a full round

The current operational session enters from running in the same live projection and log generation completedSuccess Call Existing onRefreshGit, immediately retrieve Git digests, file lists, additions, deletions and branches. Just observe the whole wheel, not press tools or subs. Agent Complete trigger; This is a new refreshment that is not triggered by cold history mounts, toggles, breaks-in subscriptions, failures and stops. The original file watcher's 60 seconds of tremor resistance and Git operation will remain unchanged.

Validation (2026-11-12): Old construction did not show new files within 15 seconds of the success of the controlled round, red evidence `packages/desktop/.e2e-artifacts/desktop-e2e-20261112031535993-p57477-bd58c7bc81be613e`. Rehabilitation after rehabilitation App/Agent,`conversation-session-git-review-entry` 3 adopted, products `packages/desktop/.e2e-artifacts/desktop-e2e-20261112031644793-p58417-26babb11f063f0e7`; Adds a new completed refreshing example to read to file before watcher is shaken. Type, lint, structure and fixure validated; Cellular live and mobile Windows/Linux Not implemented.

### Branch Menu Open Git Graphics

When the branch menu in Git capsules opens the map, the same operation closes the branch menu and the outer capsules. (a) The spectra is held by the session outside the status bar, Git Operator Ceiling, avoiding the unloading of the spectra when the capsule is off; Do not automatically reopen two layers of menu after closing the scheme. Other branch entrances continue to use the original pattern, not by improving the overall situation. z-index Covering the life cycle of the nested float.

Spectro-mobilization (2026-11-12): Old construction `desktop-e2e-20261112033327465-p66461-9546c59277bd9a9c` The Git capsule was not removed after the replica was opened. After repair `desktop-e2e-20261112033741769-p72296-56d245e960681d68` By opening the map, disappearing from two-layer menus, closing Escape and re-entering the change review; With the other two constructed Git returns in `desktop-e2e-20261112033449266-p67591-a1ced37903e3ed9e` Pass.\_Other Organiser `packages/desktop/.e2e-artifacts/`. Type, lint, structural check passed; Windows/Linux It's not implemented with the cell phone.

Git area E2E Returns (2026-11-12): See all changes to use stable test id positioning, verify that the dyslexic recount corresponds to the capsule, the order of operation, the right alignment of arrows and the number of numbers, and the secondary colours. Desktop entrance pass, product. `packages/desktop/.e2e-artifacts/desktop-e2e-20261112051237469-p10610-d52261764416896f`; The tasks built to refresh and remix the memory of the big document in `desktop-e2e-20261112050817003-p5005-35a0b7881f12be98` Pass. It was previously attempted to wait for the withdrawal of the animation to be opened. Follow-up Windows CI has demonstrated that the measure is inadequate and that the actual focus on recovery and rehabilitation is set out below. Cell phone live with Windows/Linux Not implemented.

When the branch menu in the capsule is closed, Radix returns focus to branch trigger buttons, without calling the input box focus path of the toolbar entry. Exiting animated ends does not mean the end of the walk-in focus; The previously late input box focus closes the reopened menu. Keeps the original input box focus at the branch entrance of the separate toolbar.

Focus returns (2026-11-12): Windows log for CI shows a second search box created and unmounted; Local event logs are highlighted and the focus enters the input box again. Real desktop after repair Git three E2E Adopted during the same cycle: `packages/desktop/.e2e-artifacts/desktop-e2e-20261112060213251-p30241-cee8ce4053678c65`. Using example to assert directly that Escape is followed by focus back to branch buttons. Type, E2E Type, Lint and structure check passed; This version of Windows CI ' s follow-on rerun passes do not represent that the following stabilization of the host has been completed with Windows verification and the cell phone was not implemented.

### Git operation stabilize host

Branch controller and all branches confirm that the bullet window, Git spectra is held by the SsessionPane steady Git Operator Cemetery, press workspaceIdentity, session and gitCwd Segregation.(b) The capsule only carries the portal view of the controller; Closes the two-storey menu when entering a molar process. The number of files is zero, the error/initialization failed/the amount banner hides the status bar does not unmount the operator. When you have successfully refreshed to zero, the error and restoration interface that has failed must be preserved. A visible close or switch session/director release interface cannot be returned to the capsule tree.

(a) Receiving and inspection: the real component browser covers the new branch, cancels when blocked, the transition failed after the submission of the controlled delay and retains the spectrograph during the error/level of concealment of the entry; Existing Git entrance and refreshing desktop E2E Come back.

The pending input box during a session connection should not automatically focus on the open Popover/Dialog; When the focus is delivered, if the focus is on the float, then the old request is cancelled. This check takes place before the actual focus, and does not require overtime or reopening the menu compensation.

Steady host return (2026-11-12): 10 acceptances of new real component browsers were adopted covering shallow themes, 390/1200 px; Errors can still be processed when the controlled service is submitted successfully, and when the switch fails, hidden behind the status bar DOM Keeps with loading. Evidence `packages/desktop/.e2e-artifacts/git-action-lifecycle-browser/`. This is a component and structural offload verification, which does not represent a real error/limit service-end event or remote control of a mobile phone. There are 64 passages through the capsule browser.

The new desktop is built three times: `packages/desktop/.e2e-artifacts/desktop-e2e-20261112074805483-p96073-986c3cffda268120`, containing real new branches, keeping Git floats, branch menus when connected ready Escape/Reopening, mapping and change reviews, successful job updating and large document memory checks. Upon repairing pre-events and calling the stack to restore the connection `flushPendingFocus` Fulfilling old intentions, with active focus input frames leading to the closure of the float; The repairs retain the focus of the float before the actual focus, and do not try again with any delay. Root type, desktop E2E Type, Lint, structure and fixture check passed, Lint as an established alarm; This edition Windows/Linux The cell phone and Docker were not executed.

Git quarantine only reset controllers, not by siege paneContent . React key resets the input box and the time line. Initial promotion, pane cut and walk cwd update to maintain subtree node identity; The old scope's step-by-step Git's response cannot be written to a new scope; Confirmed submission/switch continues to be completed in the source directory and maintains the original syntax. New branch submission buttons use form submit semantic positioning, without relying on the Chinese-English button text.

This Git scope fixes validation: 14 acceptances of the real component browser passed (create branch, session/catalogue and old response isolation with Chinese and English); Desktop E2E `conversation-session-git-review-entry.test.ts` 3 passes, running records `desktop-e2e-20261112090850482-p56991-76d518ce6fab5bcc`. Windows CI needs to be independently confirmed after delivery, not locally macOS Replace the result.

Spectrograph requests isolation: only Git scope is used to recreate the spectra tree, while the chat area nodes remain unchanged. The result and error of the first load, refresh, page break and error of the previous round after the pattern closes, reopens or scope changes are invalid and cannot override the current submission, selected item, page break state or popup error hint. Receiving and inspection uses real components and controlled delayed response, overriding directory ABA, directory switching, closing to reopen and old page/renovation failed.

Spectroscopy isolation returns (2026-11-12): real browsers before repair recreate the old first load to cover the current history; 20 of the restored life cycle browsers were passed, 6 of which were controlled and disordered to cover the previous first load success/failure, refreshing failure, page break, directory switch-off and closing to reopen. New build desktop 3 passes, records `desktop-e2e-20261112092219804-p74164-8e751acf3220226d`; Type, Lint (with 669 alarms, 0 errors), structure, format check passed.

Session column width: Unique use `w-full max-w-6xl`, removes the 864px and 1280px breakpoint button rules. Fill in the width available, one-size-fits-all. `max-w-6xl` The ceiling is limited and follows the existing middle layout. The width of the blank new dialogue and the text/input area will remain unchanged.

### Session-level capsules (2026-11-13)

Goal, Todo, Activity. Agent \* The meeting was authoritatively projected. Goal and Todo permanent, replaced by a new target/list; Activity is displayed as detailed below/historical entry, and the closing records are not deleted. Subagent still keeps the most recent 100 previews of history from a directory to avoid the unlimited expansion of snapshots. Toggle the unstrength of the session and to refresh and freeze the restoration of the restoration to the same event; Git keeps changes to display.

```text
Session events → Agent projection → snapshot/delta → desktop and mobile
New message → Keep Goal/Todo, Activity close old details and show available directory
Goal or list update → Replace corresponding content
Activity events → Update running and end records
```

(a) Acceptance and inspection: two consecutive deliveries after completion may still be carried out; Failure to send unchanged status; Refresh/restart retention; New target and Todo replacement; Activity Same child/run (b) Recovery from duplication; Session segregation and 100 caps remain unchanged.

Current round of validation: CLI Projection and associated regression 289/289, real component browser 64/64 (Chinese, English, deep subject, narrow and touch view); Desktop Subagent/Workflow 2/2, see `desktop-e2e-20261113-082400-552`, terminal fixes updated and awaiting 1/1. See `desktop-e2e-20261113-082757-520`. The previous terminal failed to test the incorrect correction of the new draft quarantine assertion, followed by the updating of the claim and the waiting for the pane to be mounted without a snapshot. Root and CLI Type of check, E2E Type, Lint and structure adopted; CLI The summary commands use the typecheck and temporary pnpm JS to forward run-in bint access without modifying the project script. Goal/Todo No real model to end check, no cell phone implementation.

### Activity Detailed and Historical Entry Phase (2026-11-13)

This rule replaces the end-of-activity detailed permanent presence; Goal, Todo resident rule remains unchanged.

| Phase                                        | The capsule.                                                                                              | Float                                                                                                                         |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Current wheel has run-off                    | (a) The header is given priority and displays completion on the left and right; Active N                  | Current run and end of current cycle                                                                                          |
| The current wheel is all over.               | (a) The header/ icon and the respective result logo; Failed N over finished N, all stop summaries stopped | Details at the end of the current cycle; Show corresponding directories while previous history is in place                    |
| Next real user message successfully accepted | The collection was closed; Still running entry reservations                                               | Show open directories according to collected sub-intellectual/workstream identities, which coexist with this round ' s detail |
| History Directory Only                       | Completed N (no success 0); Keep a successful header and logo                                             | Directory only, no top blank dividing lines                                                                                   |
| Terminal history only, no directory open     | Hide                                                                                                      | Do not generate empty panels                                                                                                  |

Agent The complete data and directory records are not deleted from the actual entry of the acceptance event to record the active identity of the activity. Sending failed, systems continue without advancing the border. (a) Re-examining the breakdown of this round after new execution or restoration of the same identity; Desktop, cell phone through the same snapshot/delta Restore. The directory entrance is subject to host capacity and does not display a non-operational entrance. History counts do not enter running numbers. Two directories that have entered history are shown independently; A new run item or closing detail for this round cannot hide an existing directory. Only the current round of records and no archived identity are shown in advance.

```text
Results of this round → Next successful entry → Hide completed details → History directory entry
Still running → keep running status → new results → results of this round
```

Acceptance and inspection: the stage of completion/stop/failure of three types of results; (b) Continuous, failed, refresh and restart; (a) Operation and history mixing; The same child/run Recovery; No directory host/ terminal-only does not appear empty capsules. Authentication by: Agent Projection and related returns 289; Real Component Browser 67 items (including deep subject matter, narrow/touch view and uncatalogue boundaries); Desktop Terminal/SubagentSee `desktop-e2e-20261113-084740-671` See, Workflow. `desktop-e2e-20261113-085159-611`. The first round of the Workflow failed, after which the old example was checked for cataloguing at the current outcome stage, claiming that the migration passed. Root/CLI Type, E2E Type, Lint, structure, format check passed; The cell phone was not implemented.

### Restoration of the historical entrance to coexistence with the current round (2026-11-13)

Roots: unified `endedActivities.length === 0` Conditions to hide the last round of the historical catalogue from the current or newly completed cycle. The directory should read separately Agent \_Other Organiser subagentIds / workflowRunIds, in combination with the existing catalogue count and the host's abilities. The historical entry points continue to be displayed after the new results are added to the current round; First time complete without showing directories in advance. Keeps a line of separation between the particulars and the first directory, with no upper part of the directory only. No history, no support for directories, running quantities and result logo rules remain unchanged.

Returns: previous round of double directories + current terminal completed; Only one type of archive does not display another type of directory in advance; Two directories can be clicked, broad screens and deep themes. Browser 72 passes; Desktop Workflow returns pass, evidence `desktop-e2e-20261113-091404-466`. The cell phone was not implemented.

CR-01 Cold restoration to old child: Agent Seed also completes the archived identity that has been accepted into the border and maintains a historical record. UI continues to consume the same archive projection, the old results are accessed only by catalogue and the post-border results still show the details of the round; Enter consecutively and restore cold again without changing the filing phase.

Activity is used in Chinese-language content, which is still active in English. Adjustments only `chat.capsule.activityLabel`, does not change the semantics of the other activity areas.

CR-01 Authentication: CLI Projection returns 345 items, browser 78 items, desktop Subagent life cycle, and reboot passes twice (`desktop-e2e-20261113-094900-803`). Root type, CLI Type of package, root/CLI lint, structure and format check passed; CLI The main entrance is restricted by the lack of an in-house Turbo and pnpm implementable format, using the original type of script of the packages and the same Lint entrance. Exactly isolated seed scene by CLI Test coverage; The cell phone was not implemented.

### Activity Header Independence (2026-11-13)

The capsule image corresponds to the Subagent or Workflow actor state, removing the header group shared result logo. Independent Subagent completes/cancells/fails using a tick/ grey box/exclamation sign, respectively; Workflow actor following protocol waiting/running/completed Tri-state, completed indicates that the job is settled and does not run from the result deduce an actual level error or stop. The logos are drawn using the same proportion within the existing 16px header, stacked from the left to the right incremental layer and allowed spills to avoid covering the front and back of the logo. The headless terminal is still in place. monitor-activity Result logo. The number of capsules, state text and life cycle remain unchanged.

Activity Independent Emblem Acceptance and Acceptance: 86 items of the real component browser were adopted, consisting of three headers completed individually, each visible, mixed completed/run/waiting, independent Subagent three types of results and deep-seated themes; The screenshot is on `composer-status-capsules-browser/all-actor-badges-{light,dark}.png`. Type, Lint, structure and format checks passed; The mobile phone was a browser touch viewer and was not physically checked.

All-wide session layouts reserved `w-full max-w-6xl`. The range of clickable range of the left-hand wheel navigation must be in the left-left reserved space of the body, and no line-clicks or text selection may be intercepted; does not restore the width of the old response body for navigation. (b) A single left alignment of the line, with the left being the scaling of the original point extending to the right; Navigation distance 12 px left of session session, with 24 px maintained in the hit zone, with the largest line 24 px, and the left edge moved without change in length. (a) When the screen is wide and at least two querys exist and the navigation is not shared with the selection hidden, the text scroll area adds 12 px left to the white and avoids retrieving the body of the navigation after the space has been restored; Cell phones don't add white.

## Capsule navigation and catalogue loading (2026-11-13)

- Opens the output, sub-intelligence, workflow or history directory from Activity, and opens the file/all changes from Git, first closes the current capsule layer and then navigates. The sub-session label is hidden but is still mounted and cannot be cleared of the float by unloading.
- Navigation does not change the task status or output attribution. The in-situ operation is suspended, continued and stopped.
- Workflow catalogues distinguish between loading, success (empty list) and non-available; Displays a generic file file file when the query is not completed, and does not show a hint that is not available. Expiry requests should not overwrite current session queries.

### Cold recovery of faulty borders (2026-11-18)

- When the orphan runs down to the journal line, the cold release settlement is a synthetic state, not a real journal event. It can update stop previews, but may not take the next real event number or advance the real event to the heavy water level; Reactivate the same run-starting event must enter the projection, and the operational and de-activated operation immediately resumes, and ultimately succeeds only once.
- Full activity summary reading failed only to affect the full count and cannot prevent transcript, detailed runback and live buffer recovery. Bridge, the tape. sessionId \* of the edible; `completedActivityCount: null` The full number is unknown and the preview number or 0 cannot be considered a full success. The summary is completed without the number, and the current number of running/failures remains the same as the end semantic; Fields missing only old CLI Compatibility. Restores the number after retrieving the full torrent without counting or UI caches.
- Returns: SQLite break only reopens and resumes the same run, validates start-up, stop-entry and one success; Injection of summary reading anomalies, validation of history and real-time tail retention, warn positionability, snapshot/delta Keep unknown until complete recovery. Desktop continuous shares a projection with a mobile phone, and the browser validates the unknown count in two themes and in a narrow view.

The cold restoration of the frame and mixed results (2026-11-18): Long-standing but unruntime record history-first (a) The initial frame, which shall be marked in a visible manner and in full unknown count; New empty session is still 0. Failed to initialize and reconnect to keep unknown and historical text, ready restores the exact value from the full torrent. Whether the total is known not to determine the observed success state: no run/fail and no "completed" when successful results are available and no number when unknown; Only if all is stopped and no success is known will the stop summary be retained. The number of failures continues to be indicated in the priority given to them. Returns the frame/failure/retry for covering two sets of settings, and unknown + successfully stop mixing/stop/fail.
