# Chat Composer Placeholder

Chat input box Placeholder now split by task status and terminal width:

- Empty, no historical messages (desktopend): `Ask PixCode anything, @ for files, folders, or whiteboards, / for commands or agents, $ for skills, # for related conversations`
- Empty, no historical news (cell phone Web remote control): `Ask PixCode anything…`
- Empty. There's history. `Ask for follow-up changes`
- In processing tasks: `Keep typing to queue follow-up changes`

Design constraints:

- New task placeholder only appears when the message list is empty
- History missions show as long as they have information and are not currently processed. follow-up Documentation
- `submitting`,`creating`,`restoring`,`streaming` Unified is treated as the state to avoid a flash of placeholder from startup
- Process state does not lock input, changes only placeholder, clearly telling users to continue entering and entering queues
- Cell phone Web, remote-controlled new mission file is kept simple and complete. `@` / `/` / `$` / `#` Capability tips are carried by the action portal below the input frame
- (a) The remote Web-controlled placeholder displays a maximum of two lines as a layout shield for the international chemical expansion; Unable to overwrite bottom toolbar
- Desktop end continues to display complete capability tips, not influenced by cell phone-side streamlining rules
- The file is currently available via i18n configuration `en-US` / `zh-CN`

## Initial Handover

Sending between authoritative input projectors, using local submitting and projet store `optimisticCommands` (a) Absconding treatment; Do not add placeholder status or delay. Process state takes precedence over "No History", avoid ACK When the text is emptied, the message projection will not arrive before flashing back the new task hint. Commands to restore the projection after taking over from the current session control state and historical news; Could not close temporary folder:%s

The command projector receives the existing store and releases the lease after the order has been completed. Sending the page returned to capture while waiting for preheating may not be available to be used to register a projection command; Nor can the cut-off register the old commands to the new page's store. The projection register and clean-up always use the same target lease.

CST01 Record real editor for placeholder DOM Change: no new task hint can be shown during the initial emptied message projection arrival; Displays a query hint after completion. Keeps the desktop complete file, the cell phone short file and the current theme/i18n.

## A projection waiting for a session to switch to (SSV01)

Existing sessionId However, the input box does not show new jobs when the current session snapshot does not yet arrive. Maintaining the same editor and draft session; Shows the running queue or history hint directly after the snapshot arrives. Sending and stopping is still determined by the current status of conversational authority, without borrowing a snapshot of the previous conversation or adding a delay. Desktops share this rule with mobile phones.

In the same waiting window, the model selects the owner not to configure the empty new task default as an existing session. Model menus to isolate displays and animations by session; Only the current session is known to show that restoring configuration does not trigger the user to change the animation.
