# web-remote-control-ui

Display desktop remote control status, device navigation, and forward OAuth completion events.

The TaskViewReporter is shared between wide and narrow screens, and the view statement is derived from the submitted complete task navigation, the actual chat surface and Page Visibility; the home page, draft, background, cover and uninstall clear statements. View Reporter and mobile phone Home/chat status are held by a stable Shell. Breakpoint changes only replace the layout content; the initial chat intention is not repeated with breakpoints. The final navigation position is separated from the instantaneous view, another navigation is not saved, and the task is not written as unread. Main verifies the connection with the bridge and hands it to the only writer on the desktop. For details, see [Task List Refresh Semantics](../../../../docs/task-list-refresh-semantics.md).

dialog only retains the UI projection; Main rereads credentials and the OAuth service is the only source of truth for authentication. The identity comparison must check both workspaceKey and remoteSessionId. The pop-up window is exposed through the index, and the device header and auth hook are independent entrances to avoid introducing irrelevant UI.

For complete semantics, see [Relay V2 spec](../../../../docs/web-remote-control/relay-v2-pairing.md).
