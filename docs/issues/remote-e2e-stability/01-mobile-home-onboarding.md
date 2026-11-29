# The home page is covered by career guidance.

Status: needs-triage

## 2026-10-11 Baseline review

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5` Full batch `r3-server-20261011105317614-4a6780`,`soakdual/mobile-initial.json` Real remote items, original task IDs and first round messages have been shown. `failures=[]`No, I don't. `onboarding-page`. This 146.2 second failure is caused by the pairing of Helper that continues to await the retirement of the "Connect to the Current Desktop Window" file, and is not the recurrence of the following old guidance problem.

The test is changed to the task/project node to be specified by the caller, and then the original case checks Desktop's cell phone connection; The empty sidebar is not a success. Draft used exclusively projectId The new mission portal continues to require zero-mode messages. (b) Single measurement of the absence of old alerts and verification of new readiness; The real cell phone trail is ten minutes long and steady to run. The old baseline evidence below retains that the current round does not directly determine that mobile phones are still being blocked on the basis of old problems.

## Projected versus actual

[Cellular remote control contract](../../web-remote-control/web-remote-control-architecture.md) Requires to scan the first page of the task and browse through the workspace and tasks of the current desktop window. In the current branch, the mobile browser has loaded the same version of Web resources and entered home-only Root, however, shows three steps of career guidance, with the first page of the mission covered by the matching status file. And this... `mobile`,`mobileperm` The task transition, permissions and offline restoration could not be continued; These paths cannot be marked through using skip-direction or seeding mobile phone status.

## Practical evidence

- Operational baseline:`54ece08f23f79ae54aea1f51e0d941497d627392`, business code is not changed.
- Batch:`r3-server-20260924051309226-ac32d1` Servers `/home/e2e/z-code-stability-20260924`.
- `mobile` and `mobileperm` Use separate Disktop HOME, the container and Playwright subject, all waiting for the head page to fail.
- Two. `mobile-pairing-1.json` All recorded. `testIds: ["onboarding-page"]`, the text is "Working direction / UI mode / Assistant preference" and the resource loads the error arrays empty.
- Independent batch `r3-server-20260924054830817-45203b` It's... `soakdual` The same page also appears, which failed in 199 seconds; No 10 minutes of observation has been made, and no stability can be claimed on this basis.
- The current branch Web build is hosted by a test host loopback. HTML and JavaScript actually returned 200; The real test play is the same as the product pairing process.
- Local evidence:[mobile](../../../packages/desktop/.e2e-artifacts/remote-stability-20260924/mobile-pairing-recheck07.json),[mobileperm](../../../packages/desktop/.e2e-artifacts/remote-stability-20260924/mobileperm-pairing-recheck07.json). Complete product on server `.e2e-artifacts/<batch>-<case>/`, does not contain public matching documents.

## Code Positioning

1. `packages/web/src/main.tsx` It's... `renderExternalRelayHomeOnlyRoot` Use `createHomeOnlyWebRemoteControlServices()`; The only thing that matters is recentProjects/locale Not provided onboardingRecordService.
2. `packages/ui/src/Root.tsx` Use it on the desktop and on the cell path. `OccupationOnboarding` Package workspace/home Content.
3. `packages/ui/src/onboarding/useOnboardingTrigger.ts` Back to when the recording service does not exist `!hasStoredOccupation`# And so # home-only Service trigger guide.

The above is a chain of call that is consistent with the results of the live machine; Not modified or attributed to relay or SSH Failure.

## Recovery and acceptance

Run on a ready remoteharness `node harness/remote/run-queue.mjs mobile mobileperm`. Fixing empty service boundaries that should retain the home page of the mobile phone, not creating a standalone for initializing the home page Host/Agent Or to connect to the workspace. Then verify that the first page of the fresh constext, re-matching and breakout of the working area can be entered and continue to complete the original task list. mobile/mobileperm/soakdual The assertion.

Another independent environmental issue is the release of testing sites `/remote/v4?app_version=3.12.2` Script 404, see. [The record of the Harness](../../../harness/remote/README.md). The same resource-directed coverage as this Issue cannot be confused.
