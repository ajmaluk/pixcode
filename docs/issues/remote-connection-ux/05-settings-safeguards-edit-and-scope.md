# 05 — Set up page protection, edit connections and field references

Status: done

** Father specification:** [Remote connection interaction and visual experience optimization](./01-remote-connection-ux-optimization.md)

** Blocked on: ** None, can start immediately.

** Conduct to be delivered:**

- ** Hazardous operations are safer**:
  - Disruptive confirmation box default focus "cancelled" and pressback does not trigger confirmation.
  - The confirmation box for removing the device indicates which opened items, headings and buttons are identical.
  - Disconnect the device without a confirmation box, but with the indication that "the mission will continue"
- ** Operational feedback is clearer**:
  - button cannot repeat the click.
  - Do not display empty state until loading is completed; The empty state provides the "New Connection" button.
  - Roll back when switch saves failed.
  - "Recently online" accurate time.
  - "Show in the sidebar" exits the setting and activates the open task area of the device; No sidebar expansion, scrolling or automatic focus is required.
  - "Re-installed and connected" will bring the information on the device.
  - The same error does not show twice.
- ** Edit connection**:
  - Edits the fields and controls of the bullet window to be consistent with the new form.
  - Connection name and device name are edited separately.
  - Saves with a load state, displays the real reason when failure, and the text is "effective next time the connection takes effect".
- **Range domain label**: Only the name of the device is maintained in the field menu; Sets the partition and edit forms to remove the " Editing " hint line.

The `Setting Page' section in the parent specification (results and status, confirmation box, role field indication) and the `Connect Wizard' section to edit the section connecting to the bullet window.

Scope:

- ** Changes affecting full application**: Default focus and return behaviour of the destructive confirmation box, effective for all destructive confirmation boxes in the application.
- **Role domain label coverage**:
  - General, plugins, MCP, skills, commands, hooks and sub-intelligences do not display independent machine tips.
  - The Docker workspace also applies.
  - Desktops are applicable to mobile phones, shallow themes, and Chinese English, and lists are consistent with editing forms.
  - The field menu writes the name of the device, and the monitor icon is no longer used in the remote workspace.
- ** The rules of the domain remain unchanged**: the rules of attribution of the divisions to which machines they follow will not be changed at this time.
- ** Edit connected fields**: Includes host, authentication sub-button, aliases, resource downloads and private key file selection.

Acceptance and acceptance criteria:

- [x] ** Disruptive confirmation box**: the default focus is "cancelled" and no trigger confirmation is triggered by press-back. Need to confirm box-test coverage and re-enter other destructive confirmation boxes in the application.
- [x] ** Removes and disconnects**: removes the confirmation box for the item that will be disconnected, consistent with the words; Do not click the confirmation box upon disconnection, and replace it with an inline description.
- [x] **Buttons and state feedback**: The implemented buttons show a busy state and cannot repeat the clicks; (b) A clear distinction between load and empty states; Switch save failed to roll back and give a hint. You need to set the component test coverage for the panel.
- [x] **Returns and reloads**: "Shows in the sidebar" exit setting and activates the open task area of the device, does not depend on the device ' s online status and does not require sidebar expansion, scrolling or automatic focus; "Re-installation and Connection" will prefill the information on the equipment; "Recently online" accurate time.
- [x] ** Edit bullet windows**: fields are consistent with new forms; The name of the connection will not be changed to the name of the device; Saves with a load state, showing the real reason when you fail.
- [x] **Role field label**: The partitions and forms do not show the " Editing " hint line, and the name of the device is maintained in the field menu. Component and E2E The assertion is synchronized with the act.
- [x] ** Updated specification**: the paragraphs in the UX specification setting pages and editing connections are updated to the latest behavior; Sync Setup Page Related E2E Example.
- [x] **Run-checked**:`pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`\* The present document was not edited before being sent to the United Nations translation services. E2E After all is adopted, local submission.
