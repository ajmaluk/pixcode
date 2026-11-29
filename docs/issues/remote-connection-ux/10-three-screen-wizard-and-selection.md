# 10 – Three-screen Wizard: Bones, Unified Selection Screen and Collection Progress Line

Status: done

** Father specification:** [Remote connection interaction and visual experience optimization](./01-remote-connection-ux-optimization.md)

** Blocked in:**

- [04 — Wizard bleeding and process controller extraction](./04-wizard-p0-fixes-and-flow-controller.md)
- [06 - Interactive prototypes and reviews](./06-interaction-prototype-review.md)

** Conduct to be delivered:**

Replace the connection wizard with three screens by the prototype that is evaluated for the selected directory.

- ** The overall structure**: remove the step bar on the left and replace it with a light progress reminder at the top; The wizard adapts to the content at its height.
- ** First screen: searchable consolidated list**, including:
  - (b) Equipment kept, with their respective recent directories;
  - `~/.ssh/config` The host;
  - We've detected it. WSL Release, only available on Windows;
  - The running Docker container appears only when Docker is available.

At the bottom of the list is "New." SSH Connections, and WSL and Docker's manual input entry. Click on any item to start the connection directly. The nearest directory of offline devices can also be clicked, with the effect of "connect and open".

- **Close**: When the wizard is collected, a line of progress is shown at the top of the sidebar project area, and click to restore the wizard; The result of the failure to connect will be maintained until the user has seen it.
- **Closed**: Close the wizard cancels the connection and emptys the draft; Enter the history reservation.

The overall structure, first screen, form, collection and closure section of the Connect Wizard (three screens) section of the corresponding parent specification.

Scope:

- ** Form**
  - Field level check: The port must be a number, and the host and user name automatically remove the first-end spaces.
  - You can submit it by clicking back and then move the focus to the new screen when you switch the screen.
- **Contributed defects**:
  - An alias reminder only appears when an alias is actually chosen and is not repeated.
  - Docker 's bottom selection and manual input cross-repeated and labelled; "Docker is not available" and "not running containers" are split into two hints.
  - macOS Show Up or Not WSL.
  - The official version does not show a hint for the development mode.
  - Users first used are marked as "step 1 completed" and step 2 if connections are known.
- ** State owner**: only one state in connection is an owner, which is a wizard session; The sidebar progress line reads only this state, and no copy is left.

** Prototype evaluation findings**[\* The present report is being issued without formal editing.](./06-interaction-prototype-review.md#comments)): The interface is implemented according to the prototype adopted by the review, and the following points are based on 06.

- Replace the sidebar progress line after closing with two rows of small cards: the first line is "Connecting < Name of Devices > " and the percentage, the second line is at the current stage, and the next line of progress; Saves a dangerous colour card after failure, indicating the reason and allowing access to it. This is different from the one-line formulation of the father ' s specification, which is based on the promissory note.
- Select Screen and New SSH Form grouping, layout and footer pattern.

Acceptance and acceptance criteria:

- [x] ** First SSH Connections **: Starting with config Host, a total of about 4-5 hits, 1 input through the input password, installation confirmation, selection directory. E2E Record the actual number of hits.
- [x] ** First-screen list**: List sources, search, click-on-connection work according to specifications and covered by wizard tests; A recent directory of offline devices can be connected and opened with a click on the directory, E2E Overwrite.
- [x] ** Form and defects repair**: Form validation, return submission, focus movement, and Docker, WSL, macOS These sites are covered by the test.
- [x] **Close and close**: close the rear column to show progress rows, and the failure will be preserved; The draft was emptied after closing. There's tests and... E2E Overwrite.
- [x] ** Single owner**: the sidebar progress line reads only the status of the wizard session, without a second copy.
- [x] ** Visual check**: interface is consistent with prototype screenshot; A screenshot under the light, dark and 900px windows is also available.
- [x] **Specific updating**: UX specifications and navigation specifications updated and synchronized E2E Use example directories.
- [x] ** Pre-submission inspection**: `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`\* The present document was not edited before being sent to the United Nations translation services. SSH E2E After all is adopted, be submitted locally.

## Comments

### Implementation and acceptance (2026-09-29)

- Three-top progress, one-stop search list, SSH Form layout and Docker/WSL Manual access has been achieved; The nearest directory on the offline is connected and opened along the original line. Configure, connect, and restore the catalogue screens; Directory requests unmounting to undo and close and swap drafts. Only register sidebars DOM Packaging, card is rendered directly by the only wizard session.
- Wizard DOM Article 54 of the Convention on the Rights of the Child was adopted; Overwrite WSL External preferences, consfig to read failed aliases, late response to directory, closed empty, backstage successfully closed and connected intent. Edit Connections and SSH Helper returns sync.
- RDUX-10-01~04 Real SSH E2E Adopted:`desktop-e2e-20260928160405047-p51001-d93013e144937095`. Config Host initials to open directories ** 5 buttons clicked, 1 password entered**; There are assertions about recent directories offline, failed collections, access and closing drafts. 16 light/dark x 1440/9000 px screens (select screens, saved devices, new SSH, failed card, checked against prototype 06; The screenshot is kept in the local artifact directory of this run.
- SSH CONN-01/02, CONN-03 Adopted:`desktop-e2e-20260928160027687-p49292-629542e903aac76c` 2 specs; CONN-06/07 Adopts the following: `desktop-e2e-20260928160405047-p51001-d93013e144937095`. The new example is still Pending, without manual correction or access to CI.
- Standards / Spec review unsolved.
- Additional global case cover adit D19/I74/I75 Quoting and statistics, generating document drift; Use implementation starting point `bcc1ae5fc885d451975d59925cbb3f6e75195801` It's... catalog/matrix The same error was made in the review. This new fixture contract inspection was passed without extending the existing document problems.

- Final validation:`pnpm typecheck`,`pnpm lint`(64 warnings, 0 warnings)`pnpm architecture:check --changed`Desktop `typecheck:e2e`, new fixture check through. Finally complete collection of 2,035 files, 18,726 tests, **18,712 passed, 14 originally skipped**; Two primary/sub-process loads of previously active processes have been overtimed, and their independent serial review 4/4 passed, and the final full quantity passed. Cell phone. `/remote` Uninteractive, existing single measurements return with full volume and no repeat of live running cell phones E2E.
