# 24: Clear selection for multiple items in the same directory

Status: done

**Parent:** [#21 — You must choose a remote folder and enter the item after the chat connection](21-chat-settings-round-trip.md)

**What to build:** Users connect from chat to remote and confirm folders, if the directory corresponds to multiple existing projects, see them and select one clearly. (a) A new draft of the tasks to be entered into the selected project upon completion, with the first message using its original identity and directory; Cancel the whole process and restore the original chat target.

**Blocked by:**

- [#23 — Select the folder and enter the only matching existing item](23-chat-remote-folder-existing-project.md): Provides a real chat portal, remote directory confirmation, entry and dispatch/removed constraints.

**Spec coverage:** RDUX21-06; RDUX21-09, RDUX21-11–12, RDUX21-14, RDUX21-16 the multi-project branch. RDUX21-22–24 Verify with the routing of the promissory notes.

```mermaid
flowchart TD
    A[User confirms remote directory] --> B[The exact directory of this device matches multiple items]
    B --> C [User explicitly selects items]
    C --> D [Retest items and equipment identity]
    D --> E[Enter a new draft of the selected item; allow manual sending]
    C -->|Cancel the entire process| F[Restore original chat target]
    D -->|Project invalid or device disconnected| G[Display error; remain unsendable]
```

## Acceptance criteria

- [x] Use the same chat connection and directory selection process as #23; Only after the user has confirmed the directory will the existing, undeleted items matched by real target equipment and accurate root displays.
- [x] Maintaining different identities with multiple items in the directory, presenting differentiated information and choosing with real project ID; Automatically select, merge or create items without the same name, recent use, list order or path.
- [x] After the user selection, the request, Host membership, project and directory remain valid and the new draft task is re-used for public registration and preparation pathways into the project. The project ID, historical tasks and their attributions remain unchanged, and the actual first message is sent to the selected remote project.
- [x] buttons and keyboards cannot be sent to the original target when the project is not selected or the work area is not ready to be completed; Not automatically upon completion. Double-click on the selection, repeat response, and not repeat, open or send.
- [x] Top-level projects choose to cancel, close or corresponding levels Escape to undo the whole remote switch, restore original chat objectives and drafts that are still valid, and display the attribution of the target; Embedded tiers are handled by the original closure rule and are not submitted by mistake.
- [x] The item has failed to read, the candidate has been deleted/changed, the directory has failed, the member has been removed or the device has broken down, the error has been shown and reread/chosen or cancelled; Do not automatically select another candidate and do not create as zero the failure.
- [x] The old list cannot navigate, overwrite new targets or clean up other tasks when the user cancels, cuts, changes equipment or starts a new request.
- [x] The same path of the two devices, the same name project and the parent/child catalogue project will not be mixed with the matching candidate; Existing projects that read only the old far end are still available according to existing capabilities and cannot trigger illegal new construction.
- [x] From the Real Chat menu to the two directories E2E(b) Selecting different items and reconciling the identity of the original project with that of the historical mission; Overwrites the candidate for cancellation and expiry. Write the test, then realize the branch.
- [x] This note completes the list of long names, keyboards, focus, medium English, deep themes and narrow windows; Share UI Respects existing Web/cellular door restrictions and records evidence by physical remote type and platform.

## Verification

- Re-use dual project data and task history for which a remote project has been selected and connect to the new chat portal; Validates the results with actual items, tasks and directories, and not only check list lines or call times.
- The list is late, the selection of a member is difficult to control, etc., by using the existing UI/service port; Cancels the number of pre- and post-entry controls and the availability of shared connections.
- Type check completed, lint, architecture doorbar, impact single, promissory note E2E and apply shared UI returns; Maintains consistency of case/cover matrix. The non-implementation environment is not recorded as approved and the candidate is not automatically corrected.

## Scope and handoff

- Expands the multi-matching branch #23 only, without changing the storage rules for zero-matching created, global project uniqueness or homogenous multi-folder items.
- Not dependent on #25 or #26; Backstage recovery that has access to the public directory process naturally uses the same project selection results without maintaining the second backstage selection.
- The draft/annex does not cover equipment migration and conflict management. Do not modify or close the father Issue; Only promissory notes are recorded to complete the evidence.

## Implementation and evidence — 2026-10-14

- After confirming the directory, several candidates will show only the host 's precise list root, undeleted items; The name and the real item ID are visible, while the keyboard focus is on the list of candidates. Use Public `enterProject` , and without separate registrations or navigation paths.
- The item selects the sync in the path lock. (a) Read or prepare to fail to keep the ban on hair-triggers; Only one reread still requires a visible choice, and the remaining items cannot be used as a substitute for the original user selection. Reselect directory to top cancellation to maintain the already owner and resource attribution.
- TDD:`chatRemoteFolderChoice.test.ts` The first test failed because of the lack of candidates for multiple projects; When achieved, 9 UI/service port tests were passed. Overwrites the ID distinction, double-click, candidate deletion/replacement root/offline, cancellation/expiring request/member change, precision Host and root, read-only, read-only, not automatically re-elect and focus.
- Desktop E2E GREEN:`desktop-e2e-20261014053401905-p70011-e4130be481e13bf0` Candidates `conversation-session-chat-remote-project-choice.test.ts` 1/1 Adopted. Real Chat Menu Access SSH, selects the first dispatch of the two items of the same directory; Checks each mission, project, host, cwd and workspace identity, keeping the existing attributions and not duplicate registrations. The actual project name follows the existing discriminatory rules of service; Full name candidate validated by UI port test.
- The same. E2E Verifys that the father/son directory and the soft strike item are not mixed, that the original draft is banned and that the Escape is restored, that the pre-selection item is deleted to show errors, and that the Chinese/British x deep theme x 480px and 1440px desktops are deleted. `choice-identities.json` The results of the identity are kept and the representative's intercept has been reviewed. The first environmental attempt was not adopted because of inconsistencies in the old source data covering construction products, exclusive of fixture; Rebuilds and resets the test data and runs again. Tests have been extended to the visible sidebar by the existing narrow window sidebar rule.
- Required check: root `pnpm typecheck`,`typecheck:e2e` In addition, the following are some of the most important aspects of the project: `pnpm test:unit:affected --base 833e6dcb4b` Official selection 608/2616 documents, 6850 passed, 1 existing skip; Not run full single measure.
- Actual range is macOS Desktop → Linux arm64 SSH; Docker Only SSH fixture, does not represent Docker transfer. Windows/Linux Desktop, WSL(b) Docker transmissions and physical mobile phones were not implemented; Shared UI shell capacity doors are restricted to affected regression, and after integration, evidence of a cell phone link is recorded by the parent mission. Candidatures are maintained, not automatically correct or added to the container CI.
