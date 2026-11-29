# Remote RPC The device management page could not show existing equipment and disconnect access at standstill

Status: fixed; real SSH E2E verified (2026-09-26)

## Projected versus actual

When the remote request has not yet returned, the user will still have to perform a manual disconnect through the record of the kept equipment. The current branch, after entering the " Remote Connection " settings page, shows only a connection preference and a new connection button, and the list of existing devices is empty and cannot be disconnected from the source.

The problem is blocked. R3A-PRV-13 The real "sync is disconnected when it has not returned" acceptance. You cannot release the package before clicking on the disconnect, or you cannot pass the path after calling the UI.

## Practical evidence

- Operational baseline: `54ece08f23f79ae54aea1f51e0d941497d627392`, business realized without modification.
- Batch: `r3-server-20260924172343371-384821`, test source list `0fa28903814184a7dedf86882691a963d75096178722f4369add693a7f858462`.
- Source actually deleted the designation Provider; Desktop Product SSH The package was withheld by proxy for 11772 bytes, and the model was placed back in a tunnel and the control probe was used using an independent direct company.
- The number of synchronized results for Main was 7 both before and after submission, and the results have not yet been received; Original remoteSessionId Still tied.
- The "disconnect" portal for the saved device was not found in 30 seconds after opening the device management, and the test failed.
- [Video frame about 20 seconds before failure](../../../packages/desktop/.e2e-artifacts/remote-stability-20260924/provisioning-management-stalled.png) Displays the equipment area as empty. The frame is before the cleanup, no. `clearAppData` The empty state after that.
- [Original Video](../../../packages/desktop/.e2e-artifacts/remote-stability-20260924/provisioning-failure-smoke-01.webm)and [Controlled injection of facts](../../../packages/desktop/.e2e-artifacts/remote-stability-20260924/provisioning-failure-smoke-01-facts.json) The failure process was preserved.
- Independent batch `r3-server-20260924181553216-617c6a`(test list) `dd76d5be828b2dc4014c4fafc7b4c44630a963ecb1ad7b02ffeb7068d634964b`) Prove that there are equipment and break buttons available under the health chain. 17200 bytes were subsequently withheld, and the number of Main results remained at 18; 31.247 seconds later, again failed. Failed site confirms that the log is still available, while the page is only connected to the new one.
- [Health Link Page](../../../packages/desktop/.e2e-artifacts/remote-stability-20260924/provisioning-management-before-hold.png)and [Staple Pages](../../../packages/desktop/.e2e-artifacts/remote-stability-20260924/provisioning-management-pending-failure.png) Both were collected directly by the use of examples prior to clearance;[Full facts.](../../../packages/desktop/.e2e-artifacts/remote-stability-20260924/provisioning-failure-smoke-03-facts.json) And prove it. PRV-12 The writing of the failure is only a warning, a successful feedback from the operator, and a reuse after the connection has been maintained and restored.

## Code Positioning

1. `packages/desktop/src/host/sourceServerManagementService.ts:getSnapshot` Read your own directory and wait. `readMigrationCounts` And then it's back to the whole snapshot.
2. `readMigrationCounts` OnlineSource Waiting `getFailedPathCount()`,`getAbandonedPathCount()` Two remotes. RPC; This reading has no independent cut-off or downgrade result.
3. `packages/ui/src/hooks/useSourceServerManagementSnapshot.ts` The initial snapshot is nul, only the whole. `getSnapshot()` Show data after completion.
4. `SourceServerManagementPanel` Existing equipment is generated from snapshots and thus is blocked by incomplete requests for migration statistics.

The above-mentioned call chain is consistent with the list of measurements; Only one source is currently measured and the range of impacts at the time of multiple sources has not yet been validated.

## Rehabilitation of borders and acceptances

The directory and connection should be readable, and remote migration statistics should not be used without blocking the manual disconnection. The state of statistics needs to be explicit in stating that data are not available and cannot be forged to zero. Reactivate the case of a controlled return package after repair, retain the prefix that Source has submitted and Main has not yet received the result, then disconnect and verify the old by real UI RPC Released, offline modified and reconnected with the latest configuration.

## Root restoration and validation (2026-09-26)

The user explicitly authorized the root to be removed after repairing it. `getSnapshot()` Waiting for remote statistics. Host management services first return the same snapshot of the current Directory and Manager;[Statistical Projection](../../../packages/desktop/src/host/sourceServerMigrationCounts.ts) In the current physical connection, the numbers are read independently. `loading` / `unavailable` / `requires-connection` None of the fake zeros were carried. Just... `available` Includes true counts verified by schema, and the totals for the top layer only summarize these known items.

```text
Directory/Manager → Native Consistent Snapshot → Device List and Disconnect Button
Statistics for the current connection RPC → Standalone completion → Check that the connection and projection are still valid → Generation/directory events → Completion statistics
```

(a) The same set of statistical requests connecting up to the same set is in transit; One failure also awaits another closure of the group. Could not close temporary folder:%s Replace, delete, and do not publish the old results after; Catalogue changes and migration Retry/renunciation will invalidate the count. A graphic entry or refreshing page requests an update of the statistics, and the event triggers a new read-only projection, which avoids a feedback round. The optional request parameters and the state of return are strictly verified in the shared contract.

The repairs haven't changed Provider Apply, identity sustainability, remote end. Server/Agent Protocol or desktop continuous/ mobile replayable route. Statistical projection exists only in the Host memory, without adding to the durable format or migration; The rollback requires the cancellation of the Host Realization, Shared Management Contract and UI Hook, which restores the risk of remote statistical blocking.

Validation of evidence:

- Valid. UUID Plugins run on old management services, and 4 returns failed; A total of 121 test documents were passed for the 10 relevant post-rehabilitation documents. OverwriteSource does not block another source, manually disconnect, read merge, wrong state, visible refreshing, re-combining, connecting, remove, dissose and belated. It was not valid. UUID The failure caused by the clamp is not counted as evidence of its root causes.
- Type check, E2E Type check, structural check passed; lint is 0 errors, 65 original warnings.
- Final version with operational baseline `362a5dd23304d1aed78d8e961bc12e3205123909` Add fixer patches to execute, enter list SHA-256 Yes. `bd8b2ccd0a86748a035cb2c7794df41ce3d25512c616035141158c529aa9c22c`. Batch `r3-server-20260926013327721-60bf25`,`r3-server-20260926014117100-b67658`, `r3-server-20260926014430621-fefb7b` It's... `provisioning` All PASS about 215, 187, 184 seconds. The first batch was verified simultaneously. `devicerow`,`uninstall` Average PASS.
- Three rounds confirmed that Source had been submitted, that the number of Main results remained unchanged and that the agent still held around 17 KB back. Then it was manually disconnected by the original UI. The original example did not change the assertion or release the package earlier, without any offline modification, double-step revision, A/B Workspace restoration and PRV-12 Could not close temporary folder:%s

Real. E2E Covers two workspaces in a Source; The isolation of multiple Sours is evidenced by a single measurement of real management services. Logical disconnection still allows the agent to forward the previously buffered encryption SSH bytes, which cannot be described as "all transmissions are discarded"; Old RPC Refusal of life-cycle contracts as an alternative `serverRemoteConnectionLifecycle.test.ts` The real connection test covers. The repairs did not claim that other operational issues or the original editor platform coverage had been completed.
