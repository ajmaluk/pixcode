# Auto-rinsing error in plugin directory discarding added source

Status: needs-triage

2026-10-17 Turning back to release found. Recording only as required by the user, without modifying the business to achieve it, without avoiding the simultaneous issuance by delaying.

- Example:`plugin-management-recoverable-failures.test.ts` It's... PLM-LC-008.
- Revert: Add non-existent local sources as soon as you enter the plugin market. Backstage. `Marketplace source path does not exist`, the bullet window retains the input, but there is no error hint.
- Evidence:`packages/desktop/.e2e-artifacts/pending-promotion-repair-finish-1-8-20261016-02001f1247/` . The default video and desktop log. 12:15:33.279 Adding source failed, time consuming 1744.9 ms; 12:15:33.632 Automatic update completed, timed 365.2 ms. Starts with an automatic update that is known to take time to call before the addition fails.
- GEN:`PluginStorePage` Automatically call after accessing official directory `updateMarketplace`; It's with `addMarketplace` Shared `runWorkspaceOperation` It's... `operationVersion`. After starting a new and incremental version of the backstage, add the source's catch because `ownsVisibleOperation()` Discards errors for false. `handleAddMarketplace` No error can be read from the store, and therefore the bullet window does not display a hint.
- Specifications:[Plugin Market Interactive](../../plugins/plugin-market-interactions-scope.md) Requesting failed feedback is visible, and refreshing in the background does not override the current view operation error.

```mermaid
sequenceDiagram
  participant U as add source pop-up window
  participant S as plug-in management Store
  participant A as automatic directory refresh
  U->>S: addMarketplace, version n
  A->>S: updateMarketplace, version n+1
  S-->>U: Add failed, version does not match, not saved error
  Note over U: Input is preserved but no error message is given
```

Acceptance and acceptance: When the two operations overlap, the error of adding the source is still shown against the bullet window; Backstage refreshing finished without cleaning it up. Modifys the input and re-transmits it successfully, and the error is cleared according to normal operations.

## 2026-10-20 Rerun Evidence (staging 52cd1bc1d3)

`pending-resume-52cd-extra-a-921-pending-20261019` Once again, there was a source error that was invisible. Host's here. `00:27:19.797` Back addPluginMarketplace Failed (1100.2 ms) `00:27:20.844` Back updatePluginMarketplace Success (1059.2 ms). Backstage refreshing starts before adding failed 12 ms, and overlaps follow the root causes; The bullet window error control never appeared.
