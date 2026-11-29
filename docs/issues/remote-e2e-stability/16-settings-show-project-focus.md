# Sets the page " Show in sidebars ", which does not locate the item focus

Status: done

## Current contract (2026-11-11)

Replace this entry with the accepted return behavior confirmed: exit setting and activate the task area where the device has been opened, without requesting sidebar roll-out, line scrolling or automatic focus. See product specifications.[Equipment set-up contract](../../architecture/remote-device-connection-ux-spec.md#menus-and-collapsing). Old DOM The location query has been deleted and the existing exit settings and workspace activation process is maintained. The following records are historical evidence of the old positioning requirements and no longer serve as an entry condition for current usage; Last check and check.[To the record.](../e2e-promotion/25-show-remote-project-in-sidebar-focus.md).

## History repeats

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5`, test patch 07. Batch `r3-server-20261011125749338-152f05` It's... `settings-safeguards` Failed after 153.1 seconds.

Real. SSH Projects are connected. Sets the page device card " More Zoom in the Sidebar ", which lasts 10 seconds after returning to the main interface, does not focus on the corresponding item. The test is already using the current `data-project-workspace-identity` Read the items to which the focus belongs; Not to continue searching for the failure caused by the old test selfctor.

`SettingsPage.tsx` It's... `onShowInSidebar` Still querying `[data-remote-project-identity]` and `dataset.remoteProjectIdentity`, and then to one of them `[role="button"]` Call Focus. Current `ProjectNode.tsx` The output is... `data-project-workspace-identity`, the item title is: `data-testid="virtual-project-toggle"` The original button. The original query could not get a new project line and subsequent scrolling and focus is not performed.

The equipment set-up contract at that time required this operational positioning to be available without relying on the equipment ' s online status. The batch did not modify the business performance and retained the positioning and focus assertion; The subsequent removal confirmation steps have not been covered since this failed.

List of evidence:`packages/desktop/.e2e-artifacts/r3-server-20261011125749338-152f05-settings-safeguards/`.

## Comments

2026-10-17 Turnback `r3-server-promotion-20261016-shape-current-remote-settings-safeguards` Again. First fix the sidebar folding from the previous narrow screenshot, real. SSH, renaming of equipment, configuration of connections and adoption of partition fields; Click to position to return to the main interface, and the target item in 10 seconds is still not focused. Failed video confirms that the sidebar has been expanded. The source code at the time was still the same old code. DOM (a) Unmatched queries and business continuity; This instalment retained the claim of failure under the old positioning contract.

2026-10-20, staging `52cd1bc1d3` It's... `r3-server-pending-52cd-a-pending-settings-safeguards` Once again, it's time-out at the center of the focus. The first set of partitions was adopted, and the second completed. SSH, change of name and field check, failed in `conversation-session-remote-settings-safeguards.test.ts` It's... `onShowInSidebar` Receiving and Inspection. At the time. `SettingsPage.tsx` Still query old ones `data-remote-project-identity`. The batch is classified as having business shortcomings and has not been modified to achieve this; Next steps such as the removal of equipment confirmation were not covered at that time.
