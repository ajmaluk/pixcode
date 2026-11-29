# 22: Backstage connection and visible recovery

Status: done

2026-10-14: Promissory notes retain completed back-office life cycle contracts. Chat Source Retweet Target After Remarking [#21 Pending revision](21-chat-settings-round-trip.md): Show the remote folder selection and determine the item before entering; The old evidence of the promissory note did not cover the new target process. The backstage completion of no-navigation navigation, request failure and shared connection protection continues to be effective.

**Parent:** [#15 — Project creation separated from remote connection management](15-project-device-selection-and-connection-management.md)

**What to build:** When a user connects to a device, you can choose to "continue in the background" and view progress, errors and pending items of the same operation in the installed device card or in the uncompleted connection. Success will only indicate completion and provide access without taking over the current page; When the user continues with a visible display, restores the item with the valid original intent, the existing item list or the chat follow-up.

**Blocked by:**

- [#19 — Add an existing remote item](19-add-existing-remote-project.md): Backstage recovery requires the retention of the intention to continue with the existing list of items and cannot be mistaken for new items.
- [#20 — Create project roundup settings and restore drafts](20-project-draft-settings-round-trip.md): provide a return and equipment switching confirmation of the draft project.
- [#21 — You must choose a remote folder and enter the item after the chat connection](21-chat-settings-round-trip.md): provide completion targets for the source of the chat; The promissory notes were originally completed in their original version and new targets would have to be verified separately.

**Spec coverage:** Q12, and Q9/Q10／Q11 (b) Backstage extension; RDUX15-19, RDUX15-20, and check RDUX15-13 14/15/18/21 related back-office branch. RDUX15-23 24/25 Covers progress, visible recovery and multiple-end borders.

```mermaid
stateDiagram-v2
    Foreground connection --> Background connection: Continue in the background
    Background connection --> Background pending: Credentials or confirmation required
    Background pending --> Foreground connection: User explicitly views and processes
    Background connection --> Background failure: Failed
    Background failure --> Frontend connection: User explicitly corrects and tries again
    Background connection --> Completion prompt: Success, no automatic page jump
    Completion prompt --> Restore original intention: The user continues explicitly and the original intention is valid
    Completion prompt --> Keep current page: original intention invalid
    Frontend connection --> Canceled: Close / Cancel / Connection layer Esc
```

## Acceptance criteria

- [x] "Continuing in the background" is only interactive and does not cancel requests, lack clarity about the configuration and the intent to launch; The equipment identified is carried by the set-up card, the unrecognized connection is carried by the uncompleted link and does not forge the identity of the device.
- [x] The bullet windows, equipment cards and uncompleted links display the true progress, errors and state of processing required for the same operation. The device is correctly assigned to the corresponding device after identification or reuse and does not duplicate the connection or copy log/state owner.
- [x] After the user has manually left the settings, the background successfully does not open the directory page, the project form or the original chat, nor does it change the current task device; Only hints to complete and provide a visible continuation portal suitable for the source.
- [x] When the original intent is still valid, the user will continue visiblely to restore the continued operation of the directory selection, the existing list of items, the original draft item or the source of the chat; A directory of items still needs to be converted to confirm, without bypassing the #20 protection, without automatically creating an item or task.
- [x] When a back-office process is in use of the connection entry, the same process is restored by re-opening the normal connection button that sets the " New connection " or another device. The backstage tags are removed while the connection is en route, and the subsequent results are completed by the front desk; Consumes the original completed action at a time when the connection is complete, without repeating dials, on an empty link progress page. Closures, cancellations and reinstatements remain at the same level as originally requested.
- [x] Direct backstage connections initiated from settings can be returned to the corresponding equipment management status and are not brought into project creation; Closing the hint or interface after completion of the backstage is not the same as disconnecting the device.
- [x] Backstage failure and the state of access that needs to be backed up/confirmed is accessible, and users can view details, amend, retry or cancel; The failure window is not forced to pop up, nor is the real failure rewritten as a voluntary cancellation.
- [x] Close or cancel this incomplete connection by using the original syntax of the request lapsed; A clear distinction continues to be made between cancellations. Elimination of record-keeping without prejudice to the sharing of other items, and temporary resources are cleared only on the basis of this attribution.
- [x] When the original draft item/chat has been abandoned, the original entry has expired, the request has been cancelled or replaced, the old interface is not revived late and the old operation does not cover the new draft or grab the navigation. Repeated viewing or clicking continues without reconnecting, saving or submitting completion results.
- [x] Time lines for front-office access, identification of equipment, restoration of pending and successful alerts are driven by existing requests and completed events and are not synchronized with timers, independent rounds or cross-restoration of drafts to fill in.
- [x] Progress items, errors, pending and continuing operations are available under keyboard, Chinese/English, current sub-themes and narrow windows; The hint is not expressed in colour, the focus of the restoration is reasonable, and the long device name and error do not block the main operation.
- [x] Desktops and mobile phones are still using the old Host and continuous/replayable border; Back-office connections do not create independent sessions for mobile phones, and do not expand Web/cellular management capabilities by sharing UI displays.
- [x] The complete path of the backstage and the time-series test before it is completed and the definitive resumption of acceptance from the respective sources is completed; Once the old sidebar has been closed to the progress entrance, no double cards will be left behind, no re-entry will be repeated or no-consuming old lines will be identified.

## Verification

- (a) Launch connectivity and turn backstage from setting up, creating projects, chatting and selecting paths for existing projects; After the user leaves the settings, the operation is successful, failed or needs to be processed, asserting that the current page and the input remain unchanged and that the status is accessible.
- (b) Continue to identify effective sources, checking recovery targets, original drafts and equipment switching confirmations; For failed sources and repeated operations, it is asserted that there are no side effects of old navigation, new or duplicated connections to the project.
- Successful after cancellation of existing UI/service port controls, late submission of supporting documents, late installation confirmation and failure of source, reuse of real SSH/WSL/Docker link validates actual progress and installation waiting; Record the true scope of implementation of the various types and operating systems.
- Implementation through type check, Lint, architecture door-bar, impact single, corresponding to Desktop E2E, apply web/cell phone regression and visual/keyboard checks. New E2E Maintain evidence in the original candidate process and do not equate the completion of promissory notes with access to form/CI.

## Scope and handoff

- The promissory notes are the complete delivery of the conduct in the background and are not a single counter-measure for the preceding votes. #16–21 Front desk must be cancelled, evidence-based isolation, late outcome protection, theme and platform return must be completed at the time of their acceptance.
- (b) To consolidate only the backstage of the accepted sources for the current round and continue to recover; Do not redo the physical connection status machine, remote task running, message recovery protocol or device card for all visuals.
- (a) Evidence of the completion of the record that only promissory notes are actually realized and enforced; Do not automatically close or modify the parent #15, do not turn the previous ticket on PASS Could not close temporary folder:%s

## Completed records (2026-10-12)

### Achieved

- The project directory, the list of existing items, the add-on device, the chat-adding device and the set-up of a common Root connection flow. Delete no production call `ProjectConnection` With old sidebars slot; Static `dep:refs` For 0, the old temporary attachment test moves into a uniform blow.
- Only the original request and the one-time completed action will be retained in the background. The equipment management succeeded in immediately releasing the exclusive attachment; Other sources retain the necessary session. Remarkable press entryEpoch and real-time source status verification; The cancellation, replacement, loss of origin or repetition continue to fail to deliver the old results, and the reuse of the other items is not released.
- Sets the card to read the same unsupported UI projection as the incomplete connection item. Publishs separation from subscriptions, avoiding projecting back-writing triggering itself; Do not add connections downer, log cache or time-temporaries. Successful notifications provide for continued closures and closure notifications do not disconnect equipment.
- Unactivated tab; The project portal keeps hidden before the user returns to the original tab, chats cancels the focus. The walk continues to be completed and the Root entrance is blocked, and subsequent additions are not blocked by the old request.

### Actual validation and evidence

| Actual                                       | Results and scope                                                                                                                                                                                                                                                                                                                                                                       | List of evidence (in thousands of United States dollars)`packages/desktop/.e2e-artifacts/`)                                                  |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS I'm a candidate from the backstage.    | 1/1 PASS Settings, new items, offline directories, existing list of items, five chat portals/follow-up branches; Real. SSH Success/authentication failure and Docker installation to be confirmed/successful; (a) No navigation, visible continuation, maintenance of project and mission identity/draft, non-restoration; CEF/two themes 480px, window notification and equipment card | `desktop-e2e-20261012113752972-p61904-ed5d187f22de48de`                                                                                      |
| Front desk #20/#21/#19 Return                | 1/1 for each of the three PASS: Original draft directory to switch confirmation, chat text attachments/items and focus, existing item identity/old list cancelled. The fourth item of the original shipment, handoff, was falsely pre-stopped by Oouth, not recorded PASS                                                                                                               | `desktop-e2e-20261012113931623-p66484-a0568e0c04891939`                                                                                      |
| Original Project Handoff Directional Runback | 1/1 PASS: Personal-only After prefixing start, the default route, backup failure and bind remove access without submitting the old navigation                                                                                                                                                                                                                                           | `desktop-e2e-20261012114148131-p72672-335281107679ef8c`                                                                                      |
| UI/flow Time series and component testing    | Backstage failure/lack of supporting documentation/installation/update waiting, late confirmation and outcome, source disconnect, repeat, shared session release, release of loops and walk-in doors, failure of source; Impact range 669 file / 6488 test PASS; Start pre-directive test 30 PASS                                                                                       | (a) A test log for the area where the promissory note is to be found; Core #185/Door-ban intercept is saved. `project-device-22-diagnostics` |

- Eventually. `pnpm typecheck`,`pnpm lint`(0 error;208 repository old warning, default `pnpm architecture:check --changed`, fixure checker, format and diff check pass. The baseline for the impact test is: `9c94409bca387d129516500cb9b60ee18c2b948f`. No early run-off failed or old tickets. PASS Enter the result of the new path of the promissory note.
- The evidence of success and return has been copied to the above-mentioned directory of integrated worktree. 10 source codes reconciled before the remote asset was reused; UI Rebuilds using this source code. Candidatures remain `manual-review/pending`, did not change or join the CI.
- TODO(User expressly suspended): True WSL Real phone/relay. Windows/Linux (a) The original interface is not running on-board; Multi-end Host/continuous/replayable Borders are returned by existing agreements and by single-impact measurements, and cannot be considered as the real machinery of these platforms PASS.
- (b) The paternity #15 status has not been changed; Only locally, does not transfer, does not create MR.

2026-10-12 Recovery Review in the current round: macOS Native Desktop + Independent Linux SSH/Docker Containers 1/1 PASS, replaces the normal settings entry with the same operation upon completion, with the result being consumed only once; Evidence `packages/desktop/.e2e-artifacts/r3-server-review-20261012-background/`. New, 1/1 after the old 3-screen synchronous migration settings with the cancellation of progress cards and displays PASSEvidence. `r3-server-review-20261012-threescreen-r4/`; The real run also found that General Helper returned to the sidebar while the old assertion was still waiting for the settings card, which was changed to operate and verify the offline status at the Source card without modifying the product.

Long-range Full Return List to add five candidates for this round, which is still pending, does not imply formal/CI Access. List back to red and green, 12/12. PASS. Finally, Desktop is built from the current source code, with five key UIs sourcemap consistent verbatim with the source code; Check ten remote source codes SHA/size. Build evidence in `packages/desktop/.e2e-artifacts/r3-server/review-final-build-source-verification.json`. The early runner parameter verification failed, the Electron session started with timeout and the migration omission failed to be kept separately, not counted PASS.

The first run for the current round of the impact test was only listed in the list, which exceeded the original 30-second limit under the parallel build/type check load, with the remaining 408 files and 4688 approved; After the load, the original command orientation line 12/12 is passed without modification of the code or timeout. Root type check, Lint, architecture doorbar and eventually Desktop E2E Type check passed; Four. E2E Fixture, all changes in code format are passed, and a new authentication fixture 2/2 is passed. Final codeint is 0 error, keep the connection low already max-lines warning.
