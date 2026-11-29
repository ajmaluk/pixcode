# 13 – Setup of page device cards, uncompleted connections and updates

Status: done

** Father specification:** [Remote connection interaction and visual experience optimization](./01-remote-connection-ux-optimization.md)

** Blocked in:** [03 — Remote connection demonstration models, 5 states and terms](./03-presentation-model-states-and-glossary.md),[06 - Interactive prototypes and reviews](./06-interaction-prototype-review.md)

** Conduct to be delivered:**

- **Equipment card**:
  - First row: Connector icons, device names, status, master operations, and "editing" and "more". The main operation is determined by the demonstration model.
  - Second line: Connection description. The color of the connection type only appears here.
  - Line 3: List up to three project names, open by clicking; Over and over show "+N".
  - The "More" menu contains device information (version, hostname, system user, device ID), copy device ID and remove device.
- **Other connections**:
  - Marks which article is currently being used, which one is defaulting and can be reset.
  - Operating buttons are permanently displayed and do not need to be suspended; Wrap lines under a narrow screen.
  - Remove the double border of the card set.
- ** Unfinished connection**: never even passing a connection is no longer shown as a device card, but is classified as an "uncompleted connection" at the bottom of the page. This is a default fold that can be retried, deleted or cleaned with one key.
- ** Update reminder**:
  - Optionally, update without playing toast, displays only small dots on the "Language Device" that sets the navigation and shows neutral colour banners on the device card.
  - Press "Equipment + Target Version" to heavy and permanently save. Do not come back after reconnecting, network shaking or restarting applications.
  - The term "later" will only be valid during this operation.
  - The update phase and progress is shown when the user initiates the update. It's a success toast; Failed tost with "See Details".
  - Lists the running tasks before mandatory updating.
- ** Migration report**: Interrupted path, full content when suspended.

The device cards, other connections, uncompleted links, and the Updatetips section of the parent specifications for the "Setting Page" section. The orientation of updates when this version is old is by [03](./03-presentation-model-states-and-glossary.md) Responsible; Operational protection and role domain labels by [05](./05-settings-safeguards-edit-and-scope.md) Responsible.

** Prototype evaluation findings**[\* The present report is being issued without formal editing.](./06-interaction-prototype-review.md#comments)): The interface is implemented according to the prototype adopted by the review, and the following points are based on 06.

- The master operation on the device card is uniform using the border-mark button, and the emergency level is expressed by the status label and the card banner; Sets the page only the New Connection is a solid main button.
- Update must be made: Status label + Warning Band-in version and impact + Update Far-Wide on the top right corner of the card, without repeating buttons in the banner. Optional update: a neutral banner with " Later/ Update".
- Other connections: Card second row marked "Current. Default"; Shows only the remaining links in the spread area, set as default/ delete.
- The device status label is written as " Status. Reason phrase "; Connection description using normal case `Docker · …`.

Acceptance and acceptance criteria:

- [x] The layout of the equipment card is the same as the prototype, with components tested and a screenshot attached.
- [x] After trying to connect with an unoccupied port, this failed attempt did not occur in the list of devices to set the page, but only in the "uncompleted connection", yes. E2E Overwrite.
- [x] (a) The weight of the updated hint remains valid after simulation of reconnection and restart; "Lately" will be valid only during this period of operation; Optional to update without playing toast. These are all tested with updated tips.
- [x] The mandatory updated confirmation box lists the active tasks.
- [x] A screenshot of light, dark themes and narrow screens is provided.
- [x] Update UX specifications and synchronize them E2E Use example directories.
- [x] `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`\* The present document was not edited before being sent to the United Nations translation services. E2E After all is adopted, local submission.

## Validation records (2026-09-29)

- Starting point `1bc73f709887b4882978f55de3d9177d57a9192d`, initial clean-up of the work area; Not carried. Device cards, current/default connections, uncompleted connections, updated preferences/feedbacks, running task confirmations and path tooltips have been achieved; The item opens a connection with a clear connection + directory and does not require an attachment.
- Standards and Spec two-way review found and repaired: current connection defaulted, incomplete connection log, no contact project opening/blindly overlayed, panel unmounted to update last 's detailed navigation. There are no remaining issues regarding the review.
- `pnpm typecheck`,`pnpm lint`(64 stock warnings, 0 errors), `pnpm architecture:check --changed`Desktop E2E Type check, fixure check and diff check passed.
- Impact testing: 559 test documents were obtained based on starting point, including previews of non-submitted and additional documents. Automatically parses the existing `.mp3` and `.html?url` Resource side report incomplete; Both documents exist and remain unchanged. Manually identified as static resource leaves, approved by a clear list of output tests `test:unit:affected --files-manifest` Execute, do not reverse full volume. The two old layouts of the 556 Vitst file and 555 adopted and 1 document asserted failure; Another 17 of 3 Node files were adopted. The old claim has been updated in three rows and the project status has been replaced; This change and the evaluation of the eight documents that were repaired, and 130 of the documents that were affected, were all returned to pass. Lists and logs are kept in the following artifact; Do not claim full authentication.
- Real. macOS Electron Independent Linux SSH Containers: Add RDUX-13 By way of example, include equipment information, click on the item after disconnection, failure of unoccupied ports is classified only in the default folding area, and confirmation of retention of equipment after clean-up. Previously the initial timeout and test wait/selection questions were located and repaired and finally passed through run: `desktop-e2e-20260928211106956-p24417-7952ff47932db52d`.
- Yes, I do. RDUX-05 Set protection examples to pass on final product construction, run: `desktop-e2e-20260928210923472-p23086-df79c48fd72ebf81`; The new use in the run has failed because of the test constant leakage and has been covered by the above-mentioned individual final regression.
- Screenshot:`packages/desktop/.e2e-artifacts/desktop-e2e-20260928211106956-p24417-7952ff47932db52d/device-cards-{light,dark}-{1440,900,480}.png`, the theme and narrow screen layout have been checked; 480px is a desktop window, not a physical phone. Cellular Devices Manage Door Interdictions continuous/replayable The code has not been changed, and the relevant items are individually measured in the impact list, and are not operational or Windows/WSL Real-time validation. New example to maintain pending without automatic manual correction.
