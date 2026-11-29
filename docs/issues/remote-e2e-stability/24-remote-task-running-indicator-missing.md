# Remote sessions are being generated, and the sidebar task line is not marked

Status: ready-for-human

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5` The patch is 08. Batch `r3-server-20261011143037600-31012b` It's... `p0-main` Failed in 150.8 seconds.

Back-to-back with a fixed 1200 ms response, with the possibility of missing the running state. This time it's changed to a visible gate: after the first part of B returns the output, the end frame is waiting for the lateral assertion to be completed before release. Waiting for 30 seconds, the task line status is always as `exists=true, inProject=true, active=true, error=false, running=false`. The main area in the failed video shows " 31 seconds working ", the generation indicator and the stop button, and line B does not have a running indicator. This time, therefore, the response has been ruled out as having been completed earlier, without a mandate line, or as having been wrongly attributed.

```text
B first section output → playback gate blocking ends → main area continues to work
  → B sidebar row active, no errors → no running icon for 30 seconds
```

Current Line Use `deriveTaskLeadingIndicator` Determines the loating icon. Checks the project line projection for remote TaskActivity, but the only root cause has not yet been positioned for specific subscription or cache. Business code unchanged. The test reservation failed, but the non-route prefix display differences were aggregated to the end to continue validation A/B Four rounds of historical isolation and telemetry; The line affiliation, activity or error abnormality continues immediately. The second half of the current instalment has not yet arrived, and a subsequent review is provided separately.

Patch 09, Batch `r3-server-20261011150809016-2aeaba` Four rounds and telemetry have been completed, eventually due to the absence of two B-line running signs. FAIL(209.1 seconds). A/B 2 items each of ant_step and 2 pieces of message_complementation, remote belonging and their respective historical isolation claims have been adopted; Both the first and second observations of B were from action=true, running=false.

Evidence: above batches `p0-main` (b) Run logs and failed videos; Four real. HTTP The focus test for the backgate has passed.
