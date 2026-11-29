# Embedded browser gest destroyed when cutting to new draft

Status: needs-triage

2026-10-17 Batch E2E Recording during transfer. The business logic has not been changed during this cycle.

- Specifications:[Conversation Switches with Backstage Protection](../../browser-use/2026-07-14-browser-tab-conversation-isolation-spec.md#24-visibility-and-background-keepalive-when-switching-conversations) Requires the switch itself not to unmount guest. More than 32 backstages put up for residency; Only one example is used in this case.
- Return:[BU-E2E Full link.](../../../packages/desktop/test/e2e/conversation-session/browser-use/manual-review/pending/conversation-session-browser-use-iab-full-chain.test.ts). Node. REPL Browser input, submission, screenshot and gallery have been completed and then cut from the browser session to the new draft.
- Operation evidence:`packages/desktop/.e2e-artifacts/pending-promotion-repair-browser-final-1-4-20261016-02001f1247/`. Click to create a new one, original webContentsId Not in mounted webview; Same Time Period Main Log Log Record `Object has been destroyed`,`reason=guest-destroyed`♪ Reset the attach and ♪ `guest rebind restore complete`.
- It's a normal release with the tail. CDP Different: Normal detach does not destroy guest and does not need re-navigation. The old assertion is normal, idle. DPR The false failure caused by the restoration has been repaired and this failure occurred in the verification of the identity of the survivor.
- The assembly boundary that triggers the remount of webview has yet to be located. No identity or page status claims deleted; Follow-up cutback, scaling up and cold recovery steps have not yet been adopted.

Accept and accept: to keep the original guest and page status only when the task is switched; - Hiding backstage and cutting back to the active roll-out; The window is closed and the tab is significantly closed before the page is destroyed, and the budget is hung on a stand-alone contract.

## 2026-10-20 Rerun Evidence (staging 52cd1bc1d3)

`pending-resume-52cd-extra-a-903-pending-20261019` Once again, after new drafts, find the original webContents Not in webview list. Log `00:17:00.555` Subject has been described with guest-destroyed,`.805` It's not until the gest reconstruction is completed. The steps for input, submission and library of the original browser have been adopted; Failure is when the task is switched to the guest identity is destroyed.
