# 11 — Rewrite to connect middle screens and selected directory screens

Status: done

** Father specification:** [Remote connection interaction and visual experience optimization](./01-remote-connection-ux-optimization.md)

** Blocked in:**

- [03 — Remote connection demonstration models, 5 states and terms](./03-presentation-model-states-and-glossary.md): The error classification display relies on it.
- [10 – Three-screen Wizard: Bones, Unified Selection Screen and Collection Progress Line](./10-three-screen-wizard-and-selection.md)

** Conduct to be delivered:**

** Connected to the middle screen**

- ** List of top and stages**:
  - Displays the name of the device and the connection label at the top.
  - The stage lists are generated separately by means of connections; The current stage is thicker and shows the time taken.
  - The upload and download phase shows the progress bar and speed.
- ** Information requiring user confirmation**, all directly on the list, with no alternative bullet windows:
  - Installation of new components: displaying the true version, location and occupancy space.
  - Equipment has been re-installed: used as new equipment after confirmation.
  - There are still tasks in operation when the update is mandatory: list these tasks.
- ** Logs and errors**:
  - Log default folding, automatically expanding when failure occurs.
  - Errors are shown by 03 classification: title, cause, repair operation, and copyable details.
- ** Bottom and removal items**:
  - The bottom left is "continue in the background" and the right is "Unconnected".
  - Remove the link map and the device short ID.

**Select Bibliographic Screen**

- ** Path and Jump**:
  - Shows the full path.
  - Click on the chip in the "recent" or "remote" log, and the directory browser will jump in parallel.
- ** Error with later selection**:
  - Use friendly writings when the directory cannot be opened.
  - Reservations [08](./08-disconnect-experience-and-in-place-reconnect.md) Add "selection later".
- ** Boundaries Note**: "Land offline, job running as usual" is replaced by a line to close on the page, showing only once.
- ** Statusbar and change of name**
  - The statusbar does not repeat the name of the device.
  - Changes the name of the device and gives a saved feedback.

The second, third and middle screen layout of the parent-specific Connect Wizard (three screens) section.

Scope:

- **Contributed defects**:
  - Install to confirm the location of the fake version, writing the dead.
  - . The first of the stage lists is blocked.
  - Placeholder appears in the successful banner.
  - There was no feedback after changing the name of the device.
  - Boundary description interrupts the connection in the form of a bullet box.
- ** Download progress**: Follow up on existing progress events.

** Prototype evaluation findings**[\* The present report is being issued without formal editing.](./06-interaction-prototype-review.md#comments)): The interface is implemented according to the prototype adopted by the review, and the following points are based on 06.

- (a) Re-entry the password or private key password on the screen on site when authentication fails, with the same interaction as "needs a password "; returns to the form only if you need to change the user name or private key file. The error classification table for the UX specification is synchronized.
- The name of the phase should read: "Recognition of connection"Removes the Connect Ready phase and, after success, enters the selected directory screen or opens the item as intended.
- The secondary operational file that failed to deploy was "Replace the device for direct download". UX specification is synchronized.
- The list of phases to connect the middle screen, the embedded waiting points and error blocks, the log folding rules, and the layout of the selected directory screens, as prototypes.

Acceptance and acceptance criteria:

- [x] The elements connected to the middle screen are covered by a wizard test; E2E The installation confirmation chain assertion shows the true version and location of the installation.
- [x] The upload and download phase shows the progress bar and speed.
- [x] The failure of authentication, denial of connection and failure of the deployment phase can demonstrate errors and corresponding repair operations; There's one in the first two. E2E Overwrite.
- [x] The full path of the selected directory screen, the Chip jump, the directory error file, and the "Selection later" are all covered by the test.
- [x] Boundary statement no longer interrupts the connection in a bullet frame, yes E2E Overwrite.
- [x] (a) Contrast with the prototype; Take screenshots from the light, dark theme and 900px window.
- [x] Update UX specifications and synchronize them E2E Use example directories.
- [x] `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`\* The present document was not edited before being sent to the secretariat. SSH E2E After all is adopted, be submitted locally.

## Comments

### Implementation and validation (2026-09-29)

- (a) Harmonizing passwords/private key passwords, installation previews, reload confirmation of equipment and mandatory update confirmation of running assignments during the connection phase; (b) The intention of the reservation to withdraw, close and recapitulate. Phase time-consuming coverage of ordinary cross-seconds and midnight; Uploading/downloading includes speed, size and expected remaining time, and logs continue to consolidate progress. Real. SSH The Chinese authentication error was correctly entered into the preflight package.
- Catalogue Chip Synchronise Navigation and discard late arrival requests and cannot open unrecognized directories during loading/mistake; Full path, friendly error, later selection, name saving/failure feedback, and one-time non-stop alert are all on the ground. The directory status bar does not repeat the device name.
- The technical findings of the two-axis review by Standards and Spec were repaired and reviewed. ** User has confirmed scope extension **: allow management of read-only installation previews and running task lists in snapshots, and `running-tasks --json`. Parent specification synchronized, without changing the Durable Status format, task owner, identity isolation or continuous/replayable.
- `pnpm typecheck`,`pnpm lint`(64 stock warnings, 0 error), `pnpm architecture:check --changed`Desktop `typecheck:e2e`, three screen fixure check through. • Finally affected returns, 32 documents, 356 adopted; Then the Chinese authentication/ waiting icon/ status bar returns 67 passes.
- The full measure required by implement has been implemented: 18,718 passed, 14 jumped, 5 failed. 1 The terminological assertion, which was replaced by decision-making on 06 "Identification equipment", has been updated and has been reviewed for approval; The rest is as `desktopResourceTelemetry` 1 item,`r3RemoteProcess` 2 items, `settingService` 1 Timeout/sub-process exit issue, unmodified, and all 66 separate serial review related to pass. The first round was not declared to be fully green and the entire implementation package was not repeated.
- It's true at last. SSH E2E **4/4 spec adopted**: `desktop-e2e-20260928171512189-p86116-9ec1bbe80ceb67aa`Ham RDUX-10/11 initial/directories, SSH-P0-CONN-01/02 Authenticate retest, CONN-06/07 Lack of documentation and online reuse, RDUX-LOG Rejects the connection. Initial as **4 clicks, 1 input**, authentic version `3.12.2` The location of the installation at the far end is confirmed. Installation/directories, selection screens and failed cards with a total of 24 shallow/dark x 1440/9000px screens, with additional denials of connections; Checked against prototype 06. The screenshot is kept in the local artifact directory of this run.
- Synchronizes the case directory with coverage matrix. Pending does not use the example of auto-correction or access CI. Cell phone. `/remote` (b) The failure to manage the access points and to return to the full extent available; Unrealized mobile phone relay, physical phone or WSL/Docker Real machine, the last two stages of the case. DOM Come back.
