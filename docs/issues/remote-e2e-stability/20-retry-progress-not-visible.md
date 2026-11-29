# Automatically reconnect three times, but project pages do not show retry progress

Status: ready-for-human

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5`, test patch 07. Batch `r3-server-20261011125749338-152f05` It's... `retry-budget` Failed in 122.7 seconds. Real. TCP Gate interrupts the connection and rejects the subsequent connection; `retry-budget.json` Record number of rejections of 3 for the entire retry period DOM MutationObserver didn't see anything. `1/3`,`2/3`,`3/3`. The project is finally offline and displays the wrong connection entry.

```text
Real disconnection → Three TCP reconnections were rejected → offline + error entry
  └─ Page observation: progress count is always empty
```

[Connect to show acceptance](../remote-connection-ux/12-sidebar-header-and-menus.md) Ask for a demonstration of progress such as "Auto-Recovery 2/3 ". Current `ProjectConnectionStatus` Accept only connecting/error/logs, only spinner is shown in connection; `RemoteConversationBanner` Fetching presentation does not render the full count of it. This time only confirms that the project/session page lacks progress, does not claim to have a page, and does not miss it as a back-office failed to retry.

This round will be maintained for business realization. The test moved this non-precedented presentation to the end of the scene, and retained the failure requirement, while continuing to verify the silent recovery and manual takeover after the network is released. Batch of Patch 08 `r3-server-20261011143037600-31012b` These two segments have been completed: silent recovery and manual takeovers have been given different new sessions, and the number of host has been maintained; And finally, it's because... displayedAttempts=[] Failed (276.8 seconds). The remaining deficiency, therefore, is visible progress, and independent evidence of the recovery path is available.

Evidence: above batches `retry-budget` It's... `retry-budget.json`, run log and failed video.

2026-10-15 Progress: new connection progress area at the top of the project line for remote identification details to read the status registration form `recoveryAttempt/Limit` Show AutoRecover n/3". `retry-budget` Changed to open details in connection and keep them to their final state. `hovercard-retry-20261015-r3` Observed `displayedAttempts=[1,2,3]` and PASS. (a) The project line itself is shown only as " connecting ", non-resident count, according to the confirmed design; The session banner remains undeclared and is not supplemented by manual confirmation.
