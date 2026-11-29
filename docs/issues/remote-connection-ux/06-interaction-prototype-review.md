# 06 - Interactive prototypes and reviews

Status: done

** Father specification:** [Remote connection interaction and visual experience optimization](./01-remote-connection-ux-optimization.md)

** Blocked on: ** None, can start immediately.

** Conduct to be delivered:**

Yes. `pnpm dev:web` It has a temporary prototype page in which users will judge whether the new interactive "is good or not" before it is officially realized.

- ** Practice**: Prototypes directly use the real design of the project token and base components, all of which are written dead, toggle light and dark themes, sidebar 264px width, 900px windows.
- ** Use**: evaluation findings decided [10](./10-three-screen-wizard-and-selection.md)～[13](./13-settings-device-cards-and-updates.md) It's done in what way.
- ** Inconsistent**: Prototype code is not fit.

Scope:

- ** Three Screen Wizard**: Selection, Connecting, Selected Catalogues, Three Screens, with the following status:
  - Synchronising folder
  - Installation confirmation
  - Authentication Failed
  - Deny connection
  - Deployment phase failed
  - Reused online
- ** Sidebar**
  - 5 status and details of project lines
  - Sidebar progress line after the close wizard
- ** Session**: breakwire banners and input box
- ** Set-up page**:
  - Device card
  - Unfinished Connections
  - Update banners (optional updates and each must be updated)
- ** Interceptional comparison**: The dev of the machine is still in place and can be compared with the interrogator.

Acceptance and acceptance criteria:

- [x] The prototype page covers all the interfaces and states listed above.
- [x] The screenshot covers both light and dark themes, as well as the sidebar 264px, the window 900px dimensions, and is compared with the side-by-side screenshot. The screenshot is stored in a temporary directory and is not stored in the library.
- [x] User review passed. The evaluation findings are added to the end of the promissory notes. `## Comments`.
- [x] If the evaluation changes the already established interactive decision-making, the corresponding factual specifications are updated simultaneously and are indicated in the affected ballot papers.
- [x] The prototype code does not enter any submissions and the working area is kept clean.

## Comments

### Evaluation findings (2026-09-27, adopted by users as a whole)

The prototype is hanging on `pnpm dev:web` It's... `?prototype=remote-ux` Temporary access, covering all interfaces and states in the range: 8 states in the sidebar, 12 states in the wizard, 4 states on the set page. The screenshot covers the deep theme 1440 window (sidebar 264px)/ 900px window with 96 copies, and 24 cross-references to the screenshot are placed in its own temporary directory, which is not in the library. The prototype code after the evaluation was deleted and no submission was entered.

** The layout, level of information, spacing and semantic colours achieved by prototype** are based on the prototype, as follows:

- ** Wizard**: Top three-part progress hint (select device connection selection directory); Altitude adapts to the content, and the list scrolls in the bullet window when it is too long.
- ** Select Screen**: a searchable list by "Saved Devices /" SSH Host / Config WSL Distribution (Windows only)/ Running packagings "groups; The right display of the saved device, below which the latest directories are listed by chip; Bottom is "New" SSH Connect" and manual input entry; A keypad operation.
- ** New SSH Form**: Host in a single row, with user name and port lined; (a) The method of authentication uses a segment button; (a) Password frame display/hidden; (a) The " Advanced Options " folding; To the left of the footer, Return List, Right Connect.
- ** Midscreen connection**: entitled Equipment name plus type label, square address in the following line; Phase with vertical lists of links to show time-consuming and thicker current entries; Re-list substeps during installation, showing progress bars, pass size, speed and remaining time when uploading; The wait points (cipher, installation confirmation) and errors are directly embedded below the corresponding stage; The log default folds and expands when it fails, before the " Copy Log " appears.
- **Select Bibliography Screen**: Boundary description is a line of instructions to close; Two rows of "Recent / Far End Record" Chip; Pathbar plus list of directories, with "will open the full path" at the bottom; Left of the footer "Selection later ", right " Open this directory "; Under the heading you can rename the device directly and save the message " Saved ".
- ** Sidebar**: only one status icon for project rows; Displays the name of the device with a minor text colour on-line and replaces it with a short-state capsule with a semantic color when off-line; End-of-line operations occur only when suspension or focus occurs. Detailed card anchoring, ejecting from the right side of the sidebar, without blocking the end of the line: the status label is on the right side of the heading line, and the cause block, partition line, device/connection/path and line of operation is below.
- ** Session**: top banner entire block using semantic colour base; The neutral status title is in the main text colour; Enter the box to keep the draft and send the button by stating the reason why it cannot be sent.

** Different from the father ' s specifications, subject to this conclusion**

1. ** The step line after the start** should read two rows of small cards: the first line should read "Connecting < the name of the device > " and percentage, the second line should be the current phase, and the next line of progress. 264px Sidebar does not leave a single line writing. Saves a dangerous colour card after failure, indicating the reason and allowing access to it. Impact [10](./10-three-screen-wizard-and-selection.md).
2. **Certification failed,** re-enter passwords or private key passwords on the link screen in place, and interact with "need passwords" in the same manner; returns to the form only if you need to change the user name or private key file. The error classification table for the UX specification has been updated simultaneously. Impact [11](./11-connecting-and-directory-screens.md).
3. ** Phase name**: "Recognition of connection" read "Identification equipment", as the original name appears to be on the waiting list; Removes the Connect Ready phase and, after success, enters the selected directory screen or opens the item as intended. Impact [11](./11-connecting-and-directory-screens.md).
4. ** Minor operations in case of failure to deploy ** text sheet to read "Reversion to direct downloading of equipment". Synchronizes UX specifications. Impact [11](./11-connecting-and-directory-screens.md).

** Existing realization needs amendment** (protocols are prepared in target format)

5. The device status labels combine the status and recovery progress directly and show it as " the connection is automatically restoring the connection 2/3 "; It should be written as "Connecting. Autorecovering 2/3". Impact [12](./12-sidebar-header-and-menus.md),[13](./13-settings-device-cards-and-updates.md).
6. The project line requires a short restoration of the text "Auto-Recovery 2/3"; The full sentence is only for details of Kari. Impact [12](./12-sidebar-header-and-menus.md).
7. Connection Description Current Output `DOCKER · …`, normal case `Docker · …`. Impact [12](./12-sidebar-header-and-menus.md),[13](./13-settings-device-cards-and-updates.md).

** The visual trade-offs were confirmed**

8. (a) The main operation (connection, re-trying, upgrading of the remote end, etc.) on the device card is uniformly applied with the side button, with the emergency level expressed by the state label and the card banner; Sets the page only the New Connection is a solid main button. Impact [13](./13-settings-device-cards-and-updates.md).
9. ** Must be updated **: status tag + warning colour banner description version and effect + "update remote" at the top right corner of the card; does not repeat buttons within the banner. ** Optional update**: neutral banner, with "later" / updated. Impact [13](./13-settings-device-cards-and-updates.md).
10. **Other connections**: Card's second line marked "Current. Default"; Shows the spread area only for the rest of the connections, set as default / delete, to be permanently displayed, and does not depend on the suspension. Impact [13](./13-settings-device-cards-and-updates.md).
11. ** Two displays of session area**: when connection failed or reconnected, content is loaded to remain in a faded read-only format (which is still bound by "no new cache owner"); When you are actively disconnected and you have no loaded content, you show that "the device is not connected and continues this session after the connection ". Impact [08](./08-disconnect-experience-and-in-place-reconnect.md).

** Prototype not covered**: English interface, screen selection keyboard navigation, WSL And Docker's Phases. SSH), by [11](./11-connecting-and-directory-screens.md),[14](./14-visual-polish-and-accessibility.md) Deal.
