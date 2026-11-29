# provider-provisioning-status

Native Host service of the "Model Provider" category of the data synchronization page (`docs/remote/data-sync.md` "Model Provider (read-only)", R3 §8.3.6): Read/retry the Main coordinator's Provisioning lane by sourceServerId.

- `IProviderProvisioningStatusService` (channel `provider-provisioning-status`): `getStatus({ sourceServerId, waitForIdle? })`, `retry({ sourceServerId })`, both return `ProviderProvisioningLaneStatus` (`{ lane: "none" }` or `{ lane: "present", running, lastResult? }`).
- `createHostProviderProvisioningStatus(postMessage)` (`node.ts`): Host side implementation, request Main via `provider-provisioning-lane-request`, receive `provider-provisioning-lane-result` according to requestId; Host message loop hands the result to `handleResult`.

Invariants:

- The only data source for results is the Main coordinator's lane; this service does not cache or persist.
- Only register on the desktop local Host and do not enter the remote workspace RPC contract, source-settings service collection and mobile phone whitelist.
- No timeout: Main responds to every request (returns "no lane" when there is no coordinator).
