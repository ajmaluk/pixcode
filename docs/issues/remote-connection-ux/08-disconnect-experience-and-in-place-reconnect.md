# 08 — Breakline experience reconnected to the ground

Status: done

** Father specification:** [Remote connection interaction and visual experience optimization](./01-remote-connection-ux-optimization.md)

** Blocked in:**

- [03 — Remote connection demonstration models, 5 states and terms](./03-presentation-model-states-and-glossary.md): both banners and project line status are read from demonstration models.
- [04 — Wizard bleeding and process controller extraction](./04-wizard-p0-fixes-and-flow-controller.md): The wizard needs to reach the corresponding waiting point.

** Conduct to be delivered:**

- ** The session area at the time of disconnection**:
  - A banner at the top of the session, indicating the state and cause, and providing "reconnection" and "details" operations. If there are still tasks at the remote end, the banner indicates that they will continue to operate.
  - The session page is no longer a blank.
  - Enter the box to keep the draft, but it cannot be sent for the time being, and explain the reasons. No queues are held during offline, and reconnections do not automatically send them.
- ** Task view on disconnect**:
  - Offline items are kept in one row each of the views of the time line, grouping, topsetting, archiving.
  - K search shows a readable text.
- ** Reconnection**:
  - Click the reconnect to complete the project line on a full-time basis and do not eject the wizard.
  - When a reconnect fails, the project line shows the cause of the failure; Click to open the "connection" screen of the wizard and expand the log.
  - When user processing is required (e.g., additional information), the wizard stops directly at the corresponding waiting point.
- ** Uniform rules of entry**:
  - The four entrances follow the same intent rule: the reconnection button of the sidebar, the click on the offline line, the "connection" of the details of Kari, and the "connection" in the page.
  - If the entry does not contain a directory, connect to the selected directory and you can choose "Selection later".

The "talking area" section of the corresponding father's specification and the "reconnection and restoration" section reconnection and entry intent.

Scope:

- ** Content area takes place**: the content area at least shows the location of "The device is not connected and continues the session after the connection". (a) The contents of the loaded session are retained only on a read-only basis when the current owner is still in possession; Do not add caches for this.
- ** Sending failed in competitive mode**: displaying misfiles after classification and providing "reconnection". The feedback classification cannot be written as "model calls for error".
- ** "Selection later" **: Add this option to the existing list of options,[11](./11-connecting-and-directory-screens.md) Keeps the selected directory screen when you redo it.

** Prototype evaluation findings**[\* The present report is being issued without formal editing.](./06-interaction-prototype-review.md#comments)): The interface is implemented according to the prototype adopted by the review, and the following points are based on 06.

- The session banner is based on a semantic base, with the neutral state heading in the main text colour, and the right side is the " Details " and the main operation.
- When the connection fails or is reconnected, the contents are loaded and kept in a faded read-only (no cache owner is added); When you are actively disconnected and you have no loaded content, you show that "the device is not connected and continues this session after the connection ".
- Enter the box to keep the draft and send the button by stating the reason why it cannot be sent.

Acceptance and acceptance criteria:

- [x] After the active break-up, the session page shows banners and positions, which are no longer blanks. Use it. E2E Overwrites the path where the blank page is repeated while walking.
- [x] Enter the box to keep the draft, send it unusable, and placeholder text to explain the reason; No queues, no automatic transmissions after reconnection. A session area test is required.
- [x] When the competition leads to the failure of sending, the error file and "reconnection" after the classification is shown and the feedback is correctly classified.
- [x] In each task view, offline items remain in a row and connects can be initiated from here.
- [x] K, no more in the search. `PIXCODE_REMOTE_WORKSPACE_DISCONNECTED`.
- [x] Full-time reconnection: no-bombing guide, project line displays "connection" without disturbing the user after success. Use it. E2E Overwrite.
- [x] Repeating failed, or requires user processing, the wizard falls on the right screen and at the waiting point. Wizard testing is required.
- [x] The rules of intent at the four entry points are consistent; Enters the selected directory after setting the page connection and can "select later". Use it. E2E Overwrite.
- [x] Update the corresponding paragraphs in the UX specification and the navigation specification and synchronize them E2E Use example directories.
- [x] The following check was made locally: `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`\* The present document was not edited before being sent to the United Nations translation services. SSH E2E.

## Implementation and certification records (2026-09-28)

- Breakout session banners, read-only content/drafts, send-off door-bar, task view location, sorting feedback and unified reconnection portals were achieved. Common failures and logs are kept at the current owner; You need to give it to the only wizard when you interact, so you keep the original directory intent.
- The cell phone has been completed and the logout is cancelled after the breakup, servicees are maintained, Root is maintained and the path for replayable Bridge is rebuilt. (a) The visible reconnection was successful in re-checking workspace after the old recovery, avoiding loss of recovery awakening or cross-project recovery; Corresponding competitive regression tests are red and green.
- There are no remaining issues with the double-line review of norms and specifications. `pnpm typecheck`,`pnpm lint`(0 error, 64 existing warnings)`pnpm architecture:check --changed`(0 violations), E2E Type passes with fixture check; Directed single detector passes. Full single measurement of supply from warehouse `PIXCODE_TEST_POOL=forks pnpm test:unit` Run: 2,033 files / 18,694 passed and 2 files / 14 jumped by configuration; The two old assertions of the only failed document still require the sidebar to open the wizard directly. Once the contract has been renewed as the unified project re-entry by promissory note, the final total changes were made to the single and failed document serial detection: 20 documents / 294 were adopted. Finally, only the test assertions and initialization errors were modified, the production code remained unchanged and the full set was not repeated; Do not write the first full-volume exit code as a success. Neither was the previous default spill of the thread pool evidence.
- Local Electron RPN E2E PASS:`desktop-e2e-20260927163345863-p2314-13cd15bfd21db756`, covering grouping, time lines, roofing, offline location of the archive, equipment details and proof of waiting for entry.
- Real. SSH E2E PASS:`r3-server-rdux08-visual-20260928-04`, overwrites the original blank page path, the draft is kept and not submitted, reconnects in full, and sets a "later selection" after the page is connected; Desktop 1400/480px: Passed by a deep thematic screenshot.
- Relay + SSH E2E PASS:`r3-server-rdux08-mobile-20260928-11`. Override desktop running, replay recovery, double-end FIFO No loss, no increase Host/SSH/Agentand SSH After the break-up, the mobile phone banner, the draft is off-limits, the mobile phone is reconnected in situ and 390px is a shallow theme.
- SSH Parameters by Repository [harness](../../../harness/remote/README.md) Create containment containers, generate and inject temporary proofs. The first bypass of the portal resulted in a lack of environmental variables and did not represent a need for user matching. Test account numbers sell bullet windows on the existing account mark line and complete initialization of first-direction preferences through normal UIs. Test Environment As macOS Desktop Zero, Linux Docker container with a cell phone called Chome Mobile View + real best play; Entity mobile phones or overlines not covered WAN.
- Candidates E2E Keepping; No manual correction or Docker CI access. The necessary checks, failed re-examination and self-inspection of diff are completed and are submitted locally as agreed, and not forwarded.
