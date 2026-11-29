# Keep the project editor open when it is received

Status: needs-triage

## 2026-11: core path cancelled

The project settings only drafts, directories, equipment and undisclosed creations, and no longer requires Escape. Replaces the wizard with the editor with the off/off button. Toggle confirmed original pointer click on `local-docker-20261111020715-98cd48` It is also blocked by error layers, so this step is clearly defined as: DOM click triggers the same button to revert and then validates the full business status. This example does not cover the keyboard route or pointer of the confirmation box, and the product problem has not been repaired. Adjusted candidate `local-docker-20261111021015-02cf7c` Adopted in its entirety; The example of an independent keyboard remains unchanged.

Current usage has been corrected: `conversation-session/projects/conversation-session-project-settings-return.test.ts`. Isolate back. `local-docker-20261111021455-36591e`Default Playback `local-docker-20261111021619-02a0c2` All adopted. Issue continues to track unrecovered layer input problems; The next historical record does not change the current contract.

## History: 2026-11-10 keyboard path independently running through

`conversation-session-remote-accessibility.test.ts` Run in single window without diagnostic code at current baseline `local-docker-20261110114708-6defec` , including Esc to close the editor and subsequent sidebar, settings, and reconnect steps. Previous read-only probe running `local-docker-20261110114336-9bbef4` Also passed: Only one editor layer is available before the key is pressed, and Escape is consumed by that layer. There was no change in the product code between the two operations.

The result indicates only that the current keyboard path is complete and that the historical cause of failure is not being recovered; The confirmation level for the next item to and from remains a problem, and the loss of focus due to the mouse menu is retained in the independent record. The formal replay of the evidence can be found in the overlay matrix.

## Historical records: 2026-11-10 Project to confirm root causes confirmed

`conversation-session-project-settings-return.test.ts` Again failed at the current baseline: `local-docker-20261110103210-8111c4`. Keep the original run-time probe twice `local-docker-20261110103426-81c2f4`,`local-docker-20261110103542-05c54c` Re-emerging; The latter. `escape-probe.json` Reads the actual layer of Radix.

- `ProjectCreation` Adding devices to complete rollback first `setAddingDevice(false)`, then wait for it. `changeDevice` . You can switch to confirm. Restores the editor to the same react update as the display confirmation box.
- The actual layer of registration order is "Creating Connection Switching Device? • Create projects."The visual confirmation box is still ahead, but the last registered project editor has Escape; Focus also falls on the editor 's name input box.
- Keys to position the inn to `@radix-ui/react-dismissable-layer` The highest level shuts down the branch, without hitting the global shortcut to intercept. Escape closed the project editor and confirmed that the box and connection wizard were still in place.

```mermaid
sequenceDiagram
  participant P as project creation owner
  participant E as project editor
  participant C as toggle confirmation box
  participant R as Radix layer collection
  P->>E: Restore the editor first
  P->>C: Wait for changeDevice confirmation
  C->>R: Registration confirmation layer
  E->>R: Then register the editor layer
  R->>E: Escape is handed over to the last registration layer
  Note over C: Confirmation layer still open, assertion failed
```

The candidate for fixation only adjusts the order of the original completed callback: restores the editor after the equipment has been switched to confirm settlement and continues with the same project draft and original `changeDevice`, does not add timeout or a second state. The batch did not modify the product as required at the time, and the candidate remained in the pending position; This state has been replaced by a top-to-record conversion record. The reason for this is that only the project round-trip confirmation scene is explained; It's independent. `remote-accessibility` The failure of the editor still requires separate evidence, which cannot be used to claim the same cause.

## Historical evidence (2026-10-17)

`conversation-session-project-settings-return.test.ts` In reality. SSH "Toggle device? & Level confirmation, interface clearly shows the unset shortcut `esc`. Sending an Escape and waiting for the confirmation layer to disappear is still a failure. Keep it on site. SSH The progress wizard and equipment switch recognition layer have not been restored. Evidence:`r3-server-promotion-20261016-confirm-current-project-settings-return` It's... `failed-page.txt`, `failed-project-settings-return.png` And failed video. This test has been ruled out to read the project name directly before the phase-out is complete: the failure point is that the confirmation layer itself is not closed. Whether or not the same cause as the editor Escape is still to be located and does not replace it with the mouse unavoided circumvention.

2026-10-17 Turning back to release found. Only business behaviour anomalies are recorded as required by the user, and retention failures assert that business performance is not changed.

- Example:`conversation-session-remote-accessibility.test.ts`.
- Revert: Created through keyboard SSH Connects, selects and saves items and opens the editing menu of items; Toggle the English, Chinese, deep and shallow themes and 1400,900 px view, press Escape once.
- Actual: The project editor is still visible and the input box remains focused. Keyboard Event Record Shows Real `keydown/keyup` Both reach window and document with the key value `Escape`, Ctrl/Meta None of them were pressed; Keydown uncancelled at window capture, by document capture `preventDefault`. So it's not the tests that didn't send Escape or the window's out of focus.
- Evidence:`packages/desktop/.e2e-artifacts/r3-server-promotion-20261016-keyboard-events-remote-accessibility/project-editor-escape.json`(b) The same failed video and layout screenshot; Previous `r3-server-promotion-20261016-keyboard-remote-accessibility` Same failure.
- To locate the boundary: upon the arrival of the key, the shell layer closes back or the event intercepts fail to complete the editor's closure; No specific interceptors have been identified at this time, and they cannot be relied upon alone. `defaultPrevented` Attribution to a component.
- Specifications:[Remote keyboard and accessibility](../remote-connection-ux/14-visual-polish-and-accessibility.md). Could not close temporary folder:%s

```mermaid
sequenceDiagram
  participant K as WebDriver keyboard
  participant W as Window capture
  participant D as Document capture
  participant P as project editor
  K->>W: Escape keydown, not canceled
  W->>D: Escape keydown, canceled
  K->>D: Escape keyup
  Note over P: The editor is still open and the input box still has focus
```

Acceptance: Escape closes the top-level project editor in the above-mentioned keyboard process and focuses on returning to the portal according to the existing bomb-layer contract; Keeps the theme/language/face-to-face coverage. Real remote connectivity is not equal to subsequent keyboard paths.

2026-10-20, staging `52cd1bc1d3` It's... `r3-server-pending-52cd-a-pending-accessibility` Once again, closure claims after Escape failed. `project-editor-escape.json` Displays the focus of the pre- and post-operation windows, the name input box remains active, and there are no residual menus; The same keydown received from Windows Capture has been cancelled. Keeps a complete keyboard dissemination record and video, and does not treat input events as successful for window closure. Specific interceptors remain to be located.

Same baseline `r3-server-pending-52cd-a-pending-projectreturn` This post is part of our special coverage Global Voices 2011. `failed-page.txt` Retain expressly the words "to switch equipment? , Cancel esc and Confirm controls, bottom SSH The wizard is still in place; Not the first introduction page has not yet been confirmed. The scene remains separate and evidence is not presumed to share the same interceptor with the editor.
