# 16: Independent connection completed in settings

Status: done

**Parent:** [#15 — Project creation separated from remote connection management](15-project-device-selection-and-connection-management.md)

**What to build:** Users are no longer required to select a directory or create items after they have been successful in adding or connecting the device from settings, authentication, necessary installation confirmation and connection, and have left the remote device page and located the device. The operation to explicitly open an existing project is back to the original project. This is a runable, acceptable path to be completed first, adding the same connection process to the subsequent classification and reuse the project portal.

**Blocked by:** None (can start immediately).

**Spec coverage:** Q1, Q8, Q12; RDUX15-10, RDUX15-18, RDUX15-21, RDUX15-22and RDUX15-20 . The connection process is disabled. RDUX15-23 24/25 Covering promissory notes involves the setting of interactive, visual and capacity boundaries.

```mermaid
flowchart TD
    A[Settings: Add or connect device] --> B[Authentication/Required Confirmation/Connection]
    B --> C [Device connection completed]
    C --> D[stay in settings, target device]
    E[Explicitly open an existing project] --> F[Same connection process, retain project intent]
    F --> G[Continue original project]
    B --> H[Failure: Keep configuration and reason, can try again]
    B --> I[Cancel: Cancel this request and keep the original page]
```

## Acceptance criteria

- [x] The completion of the existing connection is first organized, distinguishing between equipment management, continued cataloguing selection, continued project selection and restoration of original project intent. Retain existing authentication, installation, upgrading and connectivity capabilities without creating a separate physical link or task owner; The old caller was able to do it as intended before moving.
- [x] (a) Maintaining the remote device page and locating the device successfully from the settings of the normal connection entry for new and existing equipment; Directory Selector, project editor, and the number of items and chats are not automatically opened.
- [x] Clear project operations, reconnection of sidebar items and start-up restoration of the original project and directory are set up; Compensation, installation, upgrade and re-testing will not be converted into equipment management completed or new projects.
- [x] Failed to retain the current configuration and understandable error and allow modification to be repeated; Closes, cancels, or connects to the interactive layer Esc only cancels the process that is not completed this time. The lower and lower layers still consume their own Esc, and not once close multiple layers.
- [x] Cancel the device connection that has been saved for connection records and does not close other items shared; The interface is kept online after the connection has been successful. This monopolistic temporary attachment is released over the established life cycle.
- [x] Late certificates, installation confirmations and connection results cannot reopen interfaces, switch items or submit old navigations after the intention to cancel or launch has lapsed; No overtime compensation is required for determination of claim for attribution.
- [x] Failure, cancellation or re-entry of online connection to save this password or overwhelm is documented; The reuse of the same source does not generate duplicate equipment.
- [x] (a) Success, failure, need for treatment in a state consistent with the fact of the equipment; Keyboard focus, status text, Chinese English and current shallow themes are available. The door is not opened for the equipment management of Web/cellular phones.
- [x] (b) The additional tests and the recodes, which complete the following validations and record the actual evidence; The specifications and test assertions were updated with the completion of the promissory note and the objective of not remaining responsible for the follow-up ticket was stated to have been achieved.

## Verification

- Performs new, existing Profile connections and explicitly opens the original item from the real settings entry, asserting the final page, the state of the device and the number of items/tasks. The existing real remote testing chain is used to prove the connection successful, the supporting documentation, the installation confirmation and the restoration of the original project.
- (b) The cancellation and lateness of the existing UI/service seam control and the assertion that navigation and project side effects can be observed; Re-use certificates and shared connection contracts to verify that unused certificates do not overwhelm existing values.
- Cover current light/dark, medium English and narrow windows to record actual execution SSH, WSL And Docker and the operating system range. A component double or an old run result is not a substitute for real chain evidence.
- Implementation through type checks, Lint, structural door closures, impact measurement and response within the mandate Desktop E2E.(a) A shared module to complete the applicable return when it touches a Web/cell phone; Unverified entries are listed when the environment is blocked and do not mark doe.

## Scope and handoff

- (a) the necessary completion is intended to be done first on this ticket and is accepted by setting a complete path for the connection; Do not deliver a set of new abstractions without actual callers alone, and do not add "Save Only Profile"API, database migration or workspace identity format.
- Add Interface to Category by [#17](17-typed-remote-device-addition.md) Delivery, direct creation of project by [#18](18-direct-project-creation-and-device-selection.md) Delivery. The existing access points are maintained during the migration, and the process on which the follow-up notes are still dependent is not removed from the list at any time.
- Backstage progress position and visible interaction continues [#22](22-background-connection-and-explicit-resume.md) Delivery; The cancellation of the front desk of the promissory note, the protection of the documents and their late arrival must be completed independently and cannot be postponed.

## Implementation of borders and to-dos

- Sets the current directory history of the device card to contain only source and path, not an existing list of items with original item ID. The promissory note maintains its compatible catalogue path; Make it clear that the original project reconnection continues to be used `preferredProjectEntryId` / `preferredWorkspaceTabId`. Not extrapolate items from the same directories; There is a formal project selection by #19.
- TODO: As mandated by the current round, WSL The real link with the phone is not verified. (b) Retention of capacity to prevent return; It is not reported as a genuine link.

## Validation records (2026-10-12)

- macOS Native E2E:`conversation-session-settings-connection-completion.test.ts` 2/2 Adopted. SSH New, normal Profile reconnection, online reuse of new passwords, Docker independent user environment, Esc cancellation, device location and original project restoration are all linked by real connection. The Host public read interface confirms that the equipment is still 1 local project, 0 jobs, before and after operation.
- Equipment and cancelled evidence: `packages/desktop/.e2e-artifacts/desktop-e2e-20261012101254815-p39412-0d279d20ad5c072b/`. Eight screenshots containing the Chinese English x the underlying theme x 1440/480px have been examined for the representative. (a) The final running of the construction product that is matched by the document-by-file reconciliation with the source map; No connection, installation or host is replaced.
- There is evidence of a return: `conversation-session-ssh-remote-wizard-credentials.test.ts` 1/1 Through coverage of non-substantiated documents backfilled after cold reloading and reused online. Evidence:`packages/desktop/.e2e-artifacts/desktop-e2e-20261012101356498-p39966-214ee0d1c7e9b02c/`.
- Single measure: by baseline `e98b230336` 659 test files selected, 6358 passed, with 34 Node scripts checked; The subsequent addition of an account-free startup configuration to perform the affected validation by document is passed. Connecting process 32 and initiating 24 direct regressions.
- `pnpm typecheck`, Desktop E2E Type check,`pnpm lint`, structure doorbar, fixure check, change code format and diff check pass. Lint retains 208 baselines warning, no new error.
- The real scope of this round is macOS Desktop + Linux container SSH/Docker. WSL (a) With mobile phones suspended on the basis of user authorization; Windows/Linux The desktop is not real E2E, not included in the range of adoptions.
