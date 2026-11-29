# 13: Model providers read-only classification and fail retest

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:** Add a read-only "model provider" classification and overview line to the synchronizing window of data.

- It is a list of the providers (names, endpoints, models) of the machine Personal Layer, who have been selected for the first time. API Key displays it under cover.
- Auto-down depends on Lane. This machine only exists when it opens the item on the device.
- When the device has a light, the top of the classification shows the last time and result of the automatic release. The last failure shows the reason for the failure and the "retry" and the user clicks to re-run the automatic downtime without waiting for the next automatic trigger.
- When the device does not have a light, the top of the classification shows "AutoSync when opening the item on the device" and does not provide a retest.
- This classification cannot be ticked and does not engage in "pushing the whole". The model configuration will continue to be based on this machine, with the entire package automatically being released (R3 Route A).

**Blocked by:** [04: Tracer: Data Synchronization Pages and Skills Transfer](04-data-sync-page-skill-push.md)

```text
Renderer category page ──Read──▶ Local Host ──▶ Main Provisioning coordinator
                                         (Press lane to keep the latest result in memory)
        │ ├─ With lane: return the latest result
        │ └─ No lane: Return "No lane"
        └── [Retry] (only lane and failed)──▶ ​​Local Host ──▶ Coordinator: the same single-flight lane, trailing synchronization
```

## Acceptance criteria

- [x] Main 's Provisioning Concorder keeps the latest implementation result (time, state, no cause of failure for Secret) in the light of the light (Environ Key) memory. Press sourceServerId Query, provided by Host to Renderer. The device returns "no light" when it is not lane. No new permanence; It's only flowing in this machine, not going into a remote workspace. RPC The contract does not enter the white list of cell phones.
- [x] When the device does not have a light, the top of the classification shows "AutoSync when opening the item on the device" and does not show the results or "tries again". Do not add a no-item lower-cut link, not source-settings Connect to register light.
- [x] Retry is only available when the device is lane and last failed. single-flight lane and succession follow sync, without adding a second sync link and without adding automatic retry or timeout.
- [x] list is read-only, not tickable. Data Sync pages do not appear API Key Explicit: The front end is shown with a mask, without adding a mask view to the host side.
- [x] (a) The top description is "Model configuration is based on the machine and automatically synchronized to the remote end after saving; API Key and login status synchronized with configuration."
- [x] Check boxes for this line are not available in the overview; The "discrepancies" column shows "sync failure" at the last failure, while others show "autosynchronous"; "Send All" does not include this classification.
- [x] Revision of R3 Main Specification § 8.3 (User can trigger a retest when a failure is the only exception to "Sync access without user triggers") and Provider Provisioning specification (including a description of "no new Environment error status and setting page entry").
- [x] It's all in Chinese and English.
- [x] The test is completed and the code is changed.

## Verification

- Coordinater single measure: Recent results recorded by lane and can be pressed sourceServerId Queries; Return "no Lane" when no light is left; Retrying and automatically triggering parallels only takes the same line and produces a synchronisation at a time.
- Seam 2: A demonstration of success, failure, ongoing and no lane status; Retry buttons only appear when there is light and they fail; Key mask; The overview line is not tickable.
- Seam 3 (local Docker remote runner): Open a project on the device and use docker exec to put it in the container Provider Configure the target directory to read-only, preserve the configuration of the machine once and create a failure to send it; Restore writeable and then "try again" at the midpoint of the classification, asserting that the configuration within the container has been updated and has been successfully made available.
