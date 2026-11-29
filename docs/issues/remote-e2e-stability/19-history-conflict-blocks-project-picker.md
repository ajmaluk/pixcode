# The entire remote project selection page is blocked by historical conflicts in individual workspaces

Status: ready-for-human

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5`, test patch 07. Batch `r3-server-20261011125749338-152f05` It's... `history-conflict`: the old program naturally generates two lines of history, and the test is only injected in an A directory canonical/source Job identification conflicts, then you can cut back to the current program connection. The original example failed after 880.0 seconds because of the Helper's 'SSH Deployment/connection is not complete". Same amount `history-conflict-sources` The same waiting time after 865.2 seconds; The video of its independent failure also shows A's `SourceServerWorkspaceIdentityConflictError`, empty list and disabled new buttons. Both injections were blocked during the project selection phase of the first regular directory B and have not yet entered into subsequent conflict management operations.

Test first to request the opening of an unconflicted B directory. The read-only WebDriver probe that is actually running confirms after 21:46: SSH Connection wizard closed, add remote items page display `SourceServerWorkspaceIdentityConflictError: Source Server workspace task identity conflict`, error pointing to A; The New Item button is disabled, and no items are optional. Thus, the use of the example of a conflict management page, retrying or abandoning the merger claim, which has not yet reached A, does not prove that B can still be used independently.

```text
Only A history injection conflict → Source connection successful → read the entire project tree
  → A conflict causes project tree request to fail → Project list is empty, new is disabled
  →Cannot open normal directory B first
```

[R3 Removal contract](../../architecture/r3-source-server-remote-architecture.md) Requires failure to prevent opening by workingspace particle size and not blocking connection; Current project models still need to provide access routes for non-conflict-free projects. `RemoteProjectPicker` It's... `service.readTree` Shower only yourror and disable the new one after the whole failed; The remote project tree should be checked to read to the boundaries of the inert historical migration and not recover availability by ignoring conflicts or deleting old history.

No business changes were made during the current round. Test helper to report the original cause as soon as the project page has a clear error, avoiding miscalculation of the permanent disablement as still being loaded and empty for 10 minutes. Batch of Patch 08 `r3-server-20261011143037600-31012b` Validation of optimization: same `history-conflict` The scene ends in 328.2 seconds and clearly reports the above-mentioned identity conflict, with the original batch of 880.0 seconds. Both times, the natural history and conflict trap is preserved, and business failures are still recorded. FAIL; The total time-consuming differences between different batches are not equivalent to a comparison of performance at the fixed installation stage. Same patch `history-conflict-sources` It is 304.8 seconds and the original batch is 865.2 seconds, and it is also immediately reported that the same item page conflicts are reported.

Evidence: above batches `history-conflict` # The run logs, `upgrade-history.json` (b) Videos of failures; Read-only probe returns picker=true, disabled=true and the above page text.
