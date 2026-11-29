# Unmount reloaded identity changed to lacked identification access

Status: done

> Historical validation baseline: 2026-09-25. This paper recognizes the value of re-engineering the portal, but the premise that "retention of data reload will necessarily create a new identity" has been created by [Issue 08](08-reinstall-history-visible-in-new-device.md) In 2026-10-10, the user decision is replaced. The current identity and history of the reloading of the equipment; Confirmation/cancellation/archivation is only verified if the independent data environment is replaced. The following batches do not represent the new syntax.

## Current evidence

Operational baseline `54ece08f23f79ae54aea1f51e0d941497d627392` Server Batch `r3-server-20260924033117390-ff1bf4` It's... `uninstall` Previous reports PASS But it's... [Run Fact](../../../packages/desktop/.e2e-artifacts/remote-stability-20260924/uninstall-full05.json) Another path was recorded:

1. It's a first-in-a-kind suit with a formal guide. CLI Double DELETE Unloading; Run file delete, config and user data sentry keep.
2. Reconnecting hint to confirm identity change.[Source Install Identity Boundaries](../../architecture/r3-source-server-remote-architecture.md).
3. Sets the page " Reinstalled and Connected " to click. The directory panel is still available 30 seconds later, the original project button is disabled, and no errors are made.
4. The old test then delete all connections and recreate them SSH Connect, get new installationId I'm the one who's going to get it. PASS.

Step 4 proves that the complete new installation is available, but does not prove that the re-entry of step 3 is available. The old example therefore covered up the access problem.

## Test fixes and pending validation

Already. `conversation-session-r3-uninstall.test.ts` Change to wait directly for the entrance to complete installation, select the original directory and restore the session. Failed to keep directory panel and installation fact, direct FAIL; Do not delete device for pass-through.

Round 10 `r3-server-20260924063933344-38f7b4` In the Wizard's step 1 waiting until time is out, a new one has been created at a remote end. installationId. Further check the code found: Set page calls without Profile `onCreateConnection`, only opens the wizard; What really submitted the connection was the wizard card. `onSelectProfile(preferred)`. The vessel omitted the option to save the line and could not be characterized as a direct operational flaw in the timeout. The action has been completed. Round 11 `r3-server-20260924070140735-f6bd8f` It's... [Run Fact](../../../packages/desktop/.e2e-artifacts/remote-stability-20260924/uninstall-recheck11.json) Confirms that access and preservation lines have been clicked, and then again, during the establishment of the link, indicates "please confirm identity change in connection management". Far `current.json` & New installationId Existing, config and user data sentry retained; The failure point is to restore the connection, which cannot be described as a total failure to execute the installation.

Additional evidence obtained `r3-server-20260924091134245-eb60d2` When an identity error is received again, the wizard is actually closed and returned to the connection management. [Run Fact](../../../packages/desktop/.e2e-artifacts/remote-stability-20260924/uninstall-coverage-next.json) Shows that the page is still marked " Far-Wide Unmounted " and that only " Re-installed and Connected " and " Remove All Connected " operations are visible, and that there is no identity change confirmation portal. This and the confirmation button in the source code is in the File Line List, and `installState === "uninstalled"` , and then hides the same list. Recovering processes requires identification, but there is no available access to the specified page; Operational evidence obtained and no product modification achieved.

The acceptance should be maintained at the same time [R3A-UPG-09](../../testing/r3-remote-automation-case-matrix.md) ♪ Allowlist, allowlist, allowlist, allowlist, allowlist, allowlist, allowlist, allowlist, allowlist, allowlist, allowlist, allright, allowlist, all right, all right, all right, all right, all right, all right, all right, all right, all right, all right, all right, all right, all right, all right, all right. preservedPaths New installationId Aligns with user data and validates the restoration action of the settings page itself. No operational changes were made.

## Root restoration and validation (2026-09-25)

This section replaces the "no-change business realization" status during the survey period above. The user has given a clear mandate to repair the problem.

The root causes are in [SourceServerManagementPanel](../../../packages/ui/src/settings/SourceServerManagementPanel.tsx): Confirm button exists only in line lines, unmounts source hidden lines, preferred lines are not in folding other lines, resulting in Host reported `identity-change-pending` The entrance is still not confirmed. Host ' s identity protection and the atomic replacement contract itself need not be changed.

The equipment card now gives priority to the confirmation of the actual pending route, with multiple lines to be identified directly visible. All access points are back to the original. `management.confirmIdentityChange`; Unset, failed to show errors and keep access, successfully consuming a snapshot returned by Host. It didn't work out. `installState`, remove old equipment, automatically accept new identities or retest to circumvent security borders.

```text
Before: new installationId → Host identity-change-pending → UI hidden confirmation → Unable to restore
Now: New installationId → Device Card Confirmation → User Acceptance → Host Atomic Replacement → Directory Select from New Device
```

The regression test first proved 5 failed on the original component and 18 passed; The repair resulted in additional multi-line coverage and the adoption of 125 related UI, Host catalogues, connection management and services. Cancel, request disabled, failure not automatically retry, preferred and non-preferred lines, installed/uninstalled There are behavioural assertions. Type check, E2E Type check, structural check passed; Int is 0.

True testing uses a dedicated test server, independent Linux SSH Containers, operational baseline `54ece08f23f79ae54aea1f51e0d941497d627392` Gabin fixes. Valid batch `r3-server-20260925030830182-0375bb` It's... `uninstall`,`devicerow`,`uipairwise` Average PASS; Full Input List SHA-256 Yes. `55c831c21489c120f7a3e82ba8346c389892bade3121890c39d2b8e69263d596`. `uninstall` Validation of unremoved circuits, confirmation of old line archive and old history retention, new installationId, new session, configuration/user data retention, and selection of the original directory from the saved new line. The device is not deleted.

The same input version is in `r3-server-20260925031220129-dab784`, `r3-server-20260925031504324-c14318` The whole new container goes through once, three times in total. PASS, takes approximately 203, 158, 158 seconds (first round goes side by side with example).

First candidate `r3-server-20260925030033171-139169` We've crossed the ID, but... E2E Added Menu DOM click does not trigger the Radix menu, whole FAIL Retained. Press Existing SSH (a) The full batch above is approved by the helper after the WebDriver click; No business trails were added for this test error.

The domain only manages UI for desktop connections; `SettingsPage` It's... `isDesktop` Door-bans make cell phones replayable paths without using that panel. Non-reform agreement, sustainability of identity, Host/CLI Or rules for data migration. The rollback will only be cancelled for this UI fix; No change in the data format that needs to be moved will occur, but the problem of the original confirmation entry is resurfaced.

## 2026-10-20 New baseline rollback

staging `52cd1bc1d3` It's... `r3-server-pending-52cd-a-isolated-identity-replacement` Cancelled, new identification and old line archiving have been completed and subsequently failed to test access to blank "new connection" forms and to search for decommissioned retention devices cards. `uninstall.json` The identity replacement fact was saved and the failed video showed a blank link form. This failure is not the recurrence of the acknowledged entry defect in this paper.

Test to Reuse `openSSHSourceDirectory`, selects the new equipment from the list that corresponds to the unarchived line and does not refill the connection or delete the old device. `r3-server-pending-52cd-b-{isolated,default}-{uninstall,identity-replacement}` All four rounds are 1/1 passed, no skipping or frame retrying. The new environment is empty, the old history is stored in a storage directory, the new session corresponds to the newly installed identity, and the previously retained data reload branch is also passed; Business delivery remains the same as the baseline.
