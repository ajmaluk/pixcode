# 20: Create project round-trip settings and restore drafts

Status: done

**Parent:** [#15 — Project creation separated from remote connection management](15-project-device-selection-and-connection-management.md)

**What to build:** User clicks "Add Remote Devices..." under the device to create the item to enter the category addition window set; If the front desk is successful and returns to the same project draft and selects new equipment, the original selection is restored if cancelled. The project name and catalogue will not be lost over pages, and the existing catalogue will still need to be confirmed by changing equipment.

**Blocked by:**

- [#17 — Add by Type SSH／WSL／Docker](17-typed-remote-device-addition.md): Provides a complete addition path to the settings.
- [#18 — Direct creation of items and selection of existing devices](18-direct-project-creation-and-device-selection.md): provide forms, single drafts and equipment switching confirmations to be restored.

**Spec coverage:** Q1, Q7, Q10, Q12; RDUX15-04 Project portals, RDUX15-11, RDUX15-12, RDUX15-13and RDUX15-20 (b) Protection of drafts across pages; RDUX15-23 24/25 Cover focus, layout and capability doorbar.

```mermaid
flowchart TD
    A[Original project draft] --> B[Settings: Add remote device]
    B -- Frontend successful --> C [Restore the same draft]
    C -- No directory selected --> D [Select new device, keep name]
    C -- Existing directory --> E [Confirm whether to switch devices]
    E -- Accept --> D
    E -- Reject --> F [Original device and directory remain unchanged, new device has been added]
    B -- Cancel --> G [Restore original name, device and directory]
```

## Acceptance criteria

- [x] (a) The new entrance to the project device drop-down closes the original menu and enters the "Setting remote devices" and opens the category #17 addition window directly; The settings only consume this navigational intent once when they have been opened or remounted.
- [x] Keeps a single owner of the original draft of the item, the name, device and source folders over the page; The navigation only carries the launch location and the draft reference, does not copy another written draft and does not save the password in the return intent.
- [x] Return the same creation form and retain the name when the front desk connection is successful and the original intent is still valid; When the original draft does not have a catalogue, select the new device and the number of items and tasks prior to creation has not increased.
- [x] When the original draft has a catalogue, the return must be confirmed by a switch to the normal device. (b) Accept and catalogue and select new devices; Retains the original device and directory after rejection, and the new device has been added and can be selected later.
- [x] (a) Cancel it by adding forms, connecting or waiting for confirmation of the certificate/installation, returning the original draft and restoring the original value; The cancellation is not interpreted as abandoning the draft project without deleting the record of the maintained connection and keeping other project sharing links open.
- [x] Adds failed to the addition process, configures and interpretable error reservations, and can fix the retry; The ultimate success or cancellation is the return to the same effective initiation intent.
- [x] Late connections and navigational set-ups cannot reopen old forms or overwhelm new drafts after the original draft has been expressly abandoned, replaced or the original process has lapsed; The clean-up will only serve the sole purpose of this exercise.
- [x] Only one round trip is resumed; There is no delay in jumping, overtime or Query to restore the page sequence, nor is there any additional protracted cross-restoration drafts.
- [x] Keyboard, esc top semantics, return focus, Chinese/English, current sub-themes and narrow windows can be completed for front desk round-trip and switch confirmation; Platforms without equipment management capability do not expose uncompleted jumps.
- [x] I'll fill the real entrance first. E2E Re-entry to navigation with the necessary time-series integration tests; Confirms that other callers are still available before removing the independent new connection that has been replaced at this portal.

## Verification

- New equipment is added from the true list of items, with empty catalogues and existing draft directories, successfully executed, refused to change equipment, accepted replacement equipment, failed retesting and cancellation of the various waiting stages, checking the original value, the state of the equipment and the number of items.
- Do not use the directly open addition window to bypass the pending navigation; Checks the settings for first-time mounted and open partition switching to prevent double consumption and wrong returns.
- Delays in connection with existing services/based on the results of proofs, the release of the original draft, with the assertion that the old forms will not be revived, without prejudice to new drafts or shared items.
- Implementation through type check, Lint, architecture door-bar, impact single, corresponding to Desktop E2E and applicable platform/theme regression; Record real remote evidence and unverified items.

## Scope and handoff

- This note is for the front desk, not dependent on the draft project. [#19](19-add-existing-remote-project.md) List of existing items or [#21](21-chat-settings-round-trip.md) ; It can be advanced by meeting pre-conditions.
- Backstage success only suggests and requires a user to continue the branch by visible means [#22](22-background-connection-and-explicit-resume.md) Done. This note does not connect to a mission-based protocol with the intention of moving to a task, and does not modify the Host's connection status.

## Implementation notes

- `ProjectEditor` Maintain the original example and the only draft; `ProjectCreation` Saves only this return reference and collection status. Sets that navigation does not copy names, directories or documents.
- Root, pass. `returnTarget` Saves original homeer citation and precision pagemark/workspace identity; Successful and definitive cancellation of first-use references before returning. Invalid owner, page sign or workspace do not resume. The connection is not cancelled and the backstage continues with #22 access.
- The new equipment returned is still in service. `changeDevice`, the reuse directory confirms. After the old draft was unloaded, the late results of the equipment and the registration of the project entry should not affect the new draft.
- New candidate with no account E2E Commencement of contracts; The fake Oouth triggers the real control front log-in window to block the project entrance. The project returns only until the connection window is completed, and the subsequent normal change of equipment is not confirmed as failure.
- TODO(User confirmed hold): True WSL Remote control with cell phone. Not on the machine. SSH or share component test alternatives.

## Verification results

- `pnpm typecheck`,`pnpm lint`(0 errors, 208 have warnings, architecture doors, E2E Type and fixture verified.
- Operational impact tests from the implementation of baseline: 405 documents, 4589 tests passed; Test selection tool support package passes. Add a new unaccountable startback 26 test, and the project draft and connection time series orientation test is passed.
- macOS It's real. SSH E2E Adopted:`desktop-e2e-20261012110624292-p87138-e361604dfca379e7`. Covers the real project entry, cancels the form, removes the hand in hand, correct password correction, denial/receipt of equipment confirmation after successful return, draft without catalogue and creation of a non-hidden project.
- CEFX Deep and shallow theme x 1440/480px 8 Front desk, focus and button availability passes, and screenshots are collected and checked after transition. The test remains pending, not corrected or incorporated into CI.
