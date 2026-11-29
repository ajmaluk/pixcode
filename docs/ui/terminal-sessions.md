# Terminal Sessions

The terminal panel supports a workspace with multiple terminal tabs, and worksspace isolation.

## Cellular keyboard input (2026-10-23)

The following input contract is shared at the bottom with the sidebar terminal. iOS / Android Keyboard `keydown(229)` Unsure that text has entered texturea; Submitted `input(insertText)` It has to be delivered in sequence, exactly once, to the existing xterm `onData → terminalService.write` Link, cannot rely on the time interval between two events. The same letters, spaces, entire text and emoji shall apply.

Evidence of failure: xterm 5.5.0 read old texturea after keydown and then ignored post. The real xterm and historical input processing code synthesis events are being played back. `abcdefgh` Service only `ad`. This is an identified input processing defect; No original incident records of the feedback cell have been obtained and the synthesis returns cannot be marked as a real-time recurrence.

The cell phone fit only to take over the 229 input service for the non-combined state: prevent the keydown from entering the xterm time reading path, with subsequent submission input written once. `compositionstart` Return the matter to xterm; Candidate text not written in advance, submitted by the original position link. Non-empty `compositionend` Later on, wait for xterm to send `onData` The next entry is taken over, so that the next letter of the same round is not empty of the Chinese that has not yet been submitted. If the candidate is rejected, he is released directly. PTY Status query ESC Response does not count as group submission. Normal physical keys, shortcuts, pastings, using the original link. The keyboard removal must be retrospected and cannot be invalidated because the texturea has been emptied.

The keyboard could also be used. `keydown(229) → input(insertLineBreak)` Hand it over and don't send it back. `keypress`. The cell phone input service has to convert the line change to one. `\r` It's still true. `onData` Writing PTY. If the same matter has arisen that can be handled by xterm `keypress`, return the input processing rights, and follow-up input may not be duplicated. The root is the only text and deletion that is processed after taking over 229, leading to the loss of the original xterm reading path without the keypress.

```text
Before repair: mobile phone keydown(229) → xterm reads the old value regularly → input is ignored → lost words
After repair: mobile keydown(229) → mobile input transaction → submitted input → xterm.input → original onData → PTY
                                      └─ compositionstart → xterm original composition input link
Desktop: original keydown / input / composition → xterm → original onData → PTY
Enter: mobile phone keydown(229) → insertLineBreak → xterm.input("\r") → original onData → PTY
                       └─ keypress → return xterm → subsequent input will not be sent repeatedly
```

The proper homeer for listening is an example of xterm. Sidebar detach/reattach does not add a new listening; Eventually detached on dispossess, not old PTY Write. Platform operates environment based on browser, not remote PTY Operating system or screen width. Windows has input reimbursement and redacted. Linux desktops do not allow for cell phone matching or restart Windows compensation. Do not rely on the version, Host / play, terminal owner or durability protocol.

Return:`packages/ui/test/browser/manual-review/pending/terminal-mobile-input.test.mjs` Driver RealSecret DOM Watch. terminalService Writing and terminal echoes; Covers two terminal life cycles, cell phone 229 event sequence, repeat letters, spaces, emoji, Chinese group submission, deletion, normal keyboard, and Windows/Linux Contrast. Existing `conversation-session-web-remote-terminal.test.ts` Add cell phone keyboard events to reality PTY Implementation assertion. TMI11/TMI12 Covers the bottom and sidebar return without keypress, single return with keypress, and regular Enter; MRO04 The cell phone keyboard command is also 229+. insertLineBreak Submit, no normal Enter can replace the regression path. Browser UA / Platform Simulation does not equal Windows/Linux Original input method or physical mobile phone acceptance.

## Summary of functional changes

| Fields                | Contents                                                                                                   |
| --------------------- | ---------------------------------------------------------------------------------------------------------- |
| Change                | First term tab does not show `1`; Follow Tab from `2` Start; Close or PTY Synchronize close to tab on exit |
| User Visible Location | Tab strip of the Terminal panel                                                                            |
| Status owner          | `Terminal` Renderer local status; PTY Life cycle by each `TerminalSession` Management                      |
| Not within range.     | Side pane Terminal tab, chat session/task Realtime, protocol and Host/Agent runtime                        |

## Product behaviour

Core rules:

- Use workspace key `workspaceIdentity?.trim() || workspacePath`, only for terminal session isolation.
- `workspacePath` Act only PTY cwd to `terminalService.create()`.
- Close or Switch Terminal Panels workspace/task No dispossess already created terminal tab.
- Any triminal tab off button removes the corresponding session and unmounts it `TerminalSession`, and thus dispossess backend PTY; Closes the last tab while closing the empty panel.
- Terminal panel closes the button at the top right corner of the panel only and does not unload the session. Reopen the panel to continue with the original session.
- Tab uses the same ghost style as Side Header: no border, no background selected, no length, 4px space; The content spills out with a mask, without an ellipsis. Turn off buttons into a normal flex layout, only selected, covered or focus-within , and keep the place when hidden; Mask does not move with the button to show the status. The terminal title remains as it is, and the shell name is used as a generic aided text without the pill style.
- shell/PTY automatically closes the corresponding tab when the session exits itself; Normal sub-orders return non-0 but not close when shell is still alive.
- The backstage session of more tabs only removes itself and does not change the current activity tab; Active session exits by using manually closed adjacent tab fallback.
- Removes the closed session and closes the entire Terminal panel on the exit of the current workspace last session; Next time you open it, you're lazy to create a new session, not to keep it. `[Process has exited]` tab.
- The last session that hides a workspace exits only cleans the workspace's terminal state without closing the current workspace's Terminal panel.
- Could not close temporary folder:%s PTY exit; Can not delete folder:%s: No such folder
- When workingspace tab is closed, the panel will hide the terminal based on the still open workspace key to avoid the backstage PTY Leak.
- The currently visible xterm must automatically get the keyboard focus after opening the terminal panel, switching the terminal tab, or creating a new terminal tab; Hidden workspace/session Don't grab the focus.
- xterm fit and backend when drag to adjust bottom terminal height PTY Reese can't press every one. `ResizeObserver` (a) Relay synchronized execution; Drag and press `TERMINAL_RESIZE_DRAG_THROTTLE_MS` Low-frequency preview, immediately after release flush final size, for the same `{ cols, rows }` Go heavy, avoid Windows / PowerShell continuing to jam the UI.
- tab displays the name of the cwd leaf used for the session; First Number `1` Do not show, for example `z-code`. Numbering `2` Show as & Later `z-code 2`,`z-code 3`.
- The name of the tab remains the same after it was created. Turning off other tabs will not trigger existing tabs to rename.
- New tab uses the current workspace with a minimum positive integer number. Close `z-code 2` , then recreated, the name remains `z-code 2`.
- in terminal output `http://` / `https://` Show underline and hand type when the explicit link is recognized by xterm link programr, hover, click and reuse of UI layer `onOpenBrowserUrl` Open right browser; Webend still leaves the existing new label fallback.

Status and sequence of events:

```text
Open for the first time New
Panel close ──open──> [z-code] ──────────────> [z-code] [z-code 2]
                       │ tab close                 │ close z-code 2
                       ▼                           ▼
                  Delete session [z-code]
                  dispose PTY                       │ new
                  Panel close ▼
                       │ reopen              [z-code] [z-code 2]
                       ▼
                   New [z-code]

Panel open ──panel close───> Panel closed (session / PTY keep alive)──reopen──> original session

[z-code] [z-code 2] ──close z-code──> [z-code 2]
                                         │ new (the existing name remains unchanged, and the minimum reuse number is 1)
                                         ▼
                                   [z-code 2] [z-code]

[z-code] [z-code 2] ──PTY exit 2──> [z-code]
         │
         └─PTY exit 1 (last one)──> Delete the ended session ──> Close the panel
                                                            │ reopen
                                                            ▼
                                                     New [z-code]

Subcommand exit code != 0 ──shell is still alive──> tab remains unchanged
```

## Clarification of records

| Round | Problem                                    | User Answers                                                                        | Fixed borders                                                                                  | Follow-up |
| ----- | ------------------------------------------ | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------- |
| 1     | Status after single tab                    | Close the entire terminal page                                                      | Delete last session and release PTY, then close the empty panel                                | Yes       |
| 1     | tab base name and number                   | Current workspace name; The second is workspace plus `2`                            | Numbering `1` Do Not Show, Numbering `2` Start Display                                         | Yes       |
| 1     | Whether to rename after closing other tabs | No name changes once created                                                        | Name is stable with session life cycle                                                         | Yes       |
| 1     | Close Number `2` New after                 | Still is terminal `2`                                                               | Use the current minimum number                                                                 | Yes       |
| 2     | Which exit automatically closes tab        | Only at the end of the metinal session itself                                       | (a) The failure of the sub-command is not triggered; Normal and abnormal. Shell exit triggers. | Yes       |
| 2     | Whether to keep a hint after an exit       | Do Not Keep                                                                         | Copy that. PTY Remove tab immediately after exit                                               | Yes       |
| 2     | Last session exit                          | Close the entire panel and next time open a new panel                               | Do not keep an exit session and do not immediately pick up a new one in the background PTY     | Yes       |
| 2     | Backstage and active tab exit              | We can only remove ourselves from the background. Active tab switch to adjacent tab | No backstage tab exit focus                                                                    | Yes       |
| 2     | Terminal startup failed                    | Can not open message                                                                | Failed to start without pressing PTY exit automatically closes                                 | Yes       |

## Cross-cutting areas and high-risk items

| Area                                | Whether to include        | Decision-making                                                                                                   |
| ----------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| File/Git/Terminal UI                | Yes.                      | Modify the local name, close and assign to the bottom of Terminal Tab                                             |
| UI shell / responsive               | Yes.                      | Desktopend shared with cell phone Web `Terminal` Component, consistent behaviour, no additional single-end branch |
| Workspace identity / remote runtime | Representation Validation | Workspace employment priority for workspace path; `workspacePath` Still only for cwd and name display             |
| Mobile replayable / conversation    | Cut the branches.         | Do Not Modify session/task stream, snapshot, queue, protocol or everything kind                                   |
| Side pane Terminal                  | Cut the branches.         | There is an independent tab model, not modified this time                                                         |

## Concept and state owner

| Concept                                     | Authority / Code Entry                                           | Observable evidence                                                                 |
| ------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| workspace terminal registry                 | `packages/ui/src/Terminal.tsx` "Renderer state                   | The current workspace's tab strip                                                   |
| session number and minimum available number | `packages/ui/src/terminal/terminalPanelState.ts`                 | tab header and purity monometry                                                     |
| PTY Life cycle                              | `packages/ui/src/terminal/TerminalSession.tsx`                   | tab X unmounts and removes components after deleting session PTY; Panel X Hide Only |
| Panel Switch                                | `packages/ui/src/hooks/useAppPanels.ts` It's... `isTerminalOpen` | Terminal Panel Visibility                                                           |

## State dimension and candidate group

| Case ID     | Tab Status                        | User Actions                     | Expected impact                                                         | Classification |
| ----------- | --------------------------------- | -------------------------------- | ----------------------------------------------------------------------- | -------------- |
| TERM-TAB-01 | First created, only numbered `1`  | View tab title                   | Show workspace name, do not show `1`                                    | accepted       |
| TERM-TAB-02 | Numbered `1`                      | New Tab                          | New tab display `workspace 2`; First tab no change                      | accepted       |
| TERM-TAB-03 | Numbered `1`,`2`                  | Close Number `2` New             | New Tab Renumber `2`                                                    | accepted       |
| TERM-TAB-04 | Numbered `1`,`2`                  | Close Number `1`                 | Numbering `2` Keep the original name and do not change to the base name | accepted       |
| TERM-TAB-05 | Only one tab                      | Click on tab to close the button | Delete Session, Dispose PTY And close the empty panel.                  | accepted       |
| TERM-TAB-06 | More than one tab                 | Close Any Tab                    | Release target only session; If off active tab, select next tab         | accepted       |
| TERM-TAB-07 | More tab, backstage. PTY Survive. | Backstage. PTY exit              | Remove exit tab, active tab and focus                                   | accepted       |
| TERM-TAB-08 | More tab, move. PTY Survive.      | Activities PTY exit              | Remove exit tab, activate adjacent tab                                  | accepted       |
| TERM-TAB-09 | Current Workspace One Tab         | PTY Edit Reopen Panel After      | Close the panel first; Create completely new base name on restart       | accepted       |
| TERM-TAB-10 | Hide workspace single tab         | Hide PTY exit                    | Only clear hidden workspace without closing the current panel           | accepted       |
| TERM-TAB-11 | Shell, survive.                   | Sub-order returns non-0          | Do not produce PTY eit, tab hold                                        | pruned         |
| TERM-TAB-12 | Could not initialise Bonobo       | Promise reject                   | tab saves startup error, does not automatically close                   | accepted       |

Cutting decision: theme, locale, desktop/cell phone report does not change name and state machine, only maintains a representative assertion of shared components; This time there is no protocol, protocol fixure, network time series or Docker quarantine needs.

## Overwrite Scheme

| Case                 | setup / action / assertion                                                                                                    | Evidence level                                   | Status                     |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | -------------------------- |
| TERM-TAB-01/02/03/04 | Construct workspace technical state, execute creation/closure and assert stable numbers and titles                            | renderer state + UI label helper                 | covered unit + runtime CDP |
| TERM-TAB-05          | Waiting for session click on tab X, assert session/workspace Delete, PTY Dispose, panel close; Reopen to create a new session | renderer state + mounted lifecycle + desktop E2E | covered unit + desktop E2E |
| TERM-TAB-06          | Multiple session triggers closing, assertion that target is deleted, fallback active session                                  | renderer state                                   | covered unit + runtime CDP |
| TERM-TAB-07/08       | Multiple session Trigger PTY exit, assert backstage/active tab deletion and active fallback                                   | renderer state + exit event                      | covered unit + runtime CDP |
| TERM-TAB-09/10       | Current/ Hide Workspace Last PTY Exit, say the panel closed the border and the lazy reconstruction.                           | renderer state + panel callback                  | covered unit + runtime CDP |
| TERM-TAB-11/12       | Sub-command failure does not produce exit; Create project keep error tab                                                      | terminal service/event contract                  | covered by invariant       |

E2E Handover: Change does not send provider request, not required replay/file fixture; Desktop E2E Directly differentiates tab X from panel X, asserting that the only tab after closing is the old xterm unmounting, the panel is closed, a new session is created when reopening, and the right side side pane Telminal is not included in the same case.

File Layer:

- `packages/ui/src/Terminal.tsx`: terminal panel, workspace session registration form, tab UI.
- `packages/ui/src/terminal/TerminalSession.tsx`: Single xterm instance and backend PTY Life cycle.
- `packages/ui/src/terminal/terminalPanelState.ts`: terminal tab/workspace status.
- `packages/ui/src/terminal/terminalLinks.ts`: terminal buffer HTTP Link recognition and xterm range calculation.
