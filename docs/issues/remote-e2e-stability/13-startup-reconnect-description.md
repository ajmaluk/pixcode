# Autoreconnect settings still describe cancelled 7-day filter

Status: ready-for-human

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5`. Batch `r3-server-20261011105317614-4a6780` It's... `version-optional` The run log actually reads to the settings page description: "Silent reconnecting devices that have been online in the last seven days at start-up". This is the visible setup file, not the expected string in the test kit.

[Current contract reinstatement](../../remote/desktop-remote-session-renderer-reattach.md) Explicit: All save connections are sorted according to the latest online time, tried once each time, no more 7-day filtering; The global switch is closed and the restriction of access to silently documented evidence is retained. Setup instructions therefore make users mistakenly think that devices that exceed seven days will not be automatically connected.

The description should be changed to the current scope and ranking rules, while checking the English language. The earlier R3 master specification and case catalog still have seven days of entries, which should be synchronized with the current resumption contract as described above, rather than reverting the product logic back to the old filter conditions. This round is recorded only and there are no changes to the business case or logic.

This statement is not consistent; `version-optional` The actual failure is that the updated hint is not available at the first reading and this record cannot be used as a substitute for the failure to continue the consultation and review.

Supplementary empirical evidence: batches `r3-server-20261011125749338-152f05` It's... `recov/recovery-guards.json` Records Source.lastOnlineAt Set to 8 days before and after the cold starts new remoteSessionId, hostCount=1, dialogShown= false, which proves that the connection was not actually excluded by 7 days. The case after-action manual recovery failed, and this record refers only to the cold start-up phase that has reached, and does not account for the whole case PASS.
