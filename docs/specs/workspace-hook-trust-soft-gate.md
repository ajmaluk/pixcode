# Workspace Hook Trust Soft Gate Design

> Status: Implemented. 2026-08-13 Simplified and sustained trust [`workspace-hook-trust-persistent-only.md`](./workspace-hook-trust-persistent-only.md) Definitions; This is about `allow_once`,`keep_blocked`, the old description of the independent audit panel and the SsessionStart replenishment was replaced by that specification.

## 1. The principle of firstness

Proceeding from the basic principles of safety and product equity, rather than from existing realizations:

1. ** The code will never be executed without trust.** default-deny It's the bottom line, and no interactive design will relax it.
2. ** Dialogue cannot be hijacked by security decision-making. ** The blocked users will point to "total trust" for the purpose of understanding the locked conversation — coerced consent is not consent (consent fatigue counter-model). Trust decisions must be made in a stress-free scenario.
3. ** The strategy changed behaviour and must be visible. ** Hook is out of date, and users must be able to see "why didn't it work" and "where to process it."
4. ** Trust is an act of hiccup, serves the future, does not trace the past. ** There is no semantic "turn stop and wait for the results of the review"
5. ** The complexity of the implementation point remains on the access level. ** Not spreading the safety machine to the protocol RPC, queue, UI jump, and so on.

Launched by Justice 2+4: **turn never ceases to wait for review**; launched by Justice 1: **pending Hook directly skipping (blocked)**; launched by Justice 3: **compaper icon alarm + one key to review**; launched by Justice 5:** Deleted parked-turn Full set of protocol mechanisms**.

## 2. Behavioural comparisons

```
Old (hard access):
  user prompt ──ACK──> turn stops at activate() ──forced to open Settings/Hooks──> the user is forced to make a decision
                        │                                                    │
                        └──── 10min watchdog / turnStartTimeout (do not write Trust after timeout) ────┘
                        (turn will continue after the review is completed; the user is left on the settings page)

New (Soft Access Control):
  user prompt ──ACK──> turn is executed immediately, pending hooks are skipped (HookRunBlocked)
                        │
                        └─> Event: WorkspaceHookAdmissionUpdated { pendingCount>0 }
                              └─> snapshot.workspaceHookAdmission
                                    └─> Hook icon on the right side of composer permissions + unread points → Click on the floating layer [N Hooks to be reviewed] [Go to review] [Ignore]
                                          └─(User actively clicks)─> requestWorkspaceHookReview
                                                └─> controller opens review flow (supervised by supervisor)
                                                      └─> Settings/Hooks Untrusted row displays [Trust]
                                                            └─> exact persistent trust placement, revision bump
                                                                  └─> Only affects naturally occurring Hook events in the future
```

Time series (trust effective link, state sync, standard drawing):

```
Renderer                     V4 Server(bootstrap)                Core Runtime
   │                              │                                   │
   │ prompt #1                    │                                   │
   ├─────────────────────────────>│ startPromptTurn                   │
   │                              ├──────────────────────────────────>│ activate(): pending → skip
   │ │ WorkspaceHookAdmission │ Log skippedSessionStart
   │<── snapshot{pendingCount:2} ─┤<──────── Updated(2) ──────────────┤ + securityRevision R1
   │ [Hook icon appears] │ │ turn normal execution (no hooks)
   │                              │                                   │
   │ Click [Go to review] │ │
   ├─ requestWorkspaceHookReview >│ openReviewFlow + supervise        │
   │<── ReviewRequested ──────────┤                                   │
   │ Click [Trust] within the line │ │
   ├─ respondWorkspaceHookReview >│ exact grant → placement → revision R2 │
   │<── ReviewSettled ────────────┤                                   │
   │<── snapshot{pendingCount:0} ─┤<──── AdmissionUpdated(0) ─────────┤
   │ [Hook icon disappears] │ │
   │ prompt #2                    │                                   │
   ├─────────────────────────────>│ startPromptTurn                   │
   |
   │ │ │ Only subsequent natural events use the new Trust
```

## 3. Design decisions

### D1. Access Layer: Pending is skipping, no more running, no more waiting (core)

`workspace-hook-runtime-admission.ts`:

- Delete `reviewPendingSnapshot()` ♪ And the rest of it ♪ `activate()` call, call, `reviewActivation` Status, `review` The port's waiting for use.
- The run-time syntax of the pending declaration is exactly the same as the existing headless path**: runner by article** `HookRunBlocked`(`errorCode: workspace_hooks_pending_trust`), turn is implemented as usual. Desktop is fluent with headless semantics, no more forks.
- `activate()` Calculating sending snapshots, reporting through a new port `{ pendingCount, bundleDigest, workspaceIdentity }`(see D.2).
- `waitForWorkspaceHookAdmission` Reservations trust-store Bootstrap is still needed), only delete the call point that is waiting for.
- fail-closed Path (%1)`bootstrapFailed` / `invalidatedReason` The semantic is the same.

### D2. Session status carrier: snapshot attachment field (shared + Bootstream)

- `conversationSnapshotSchema` New additive field (** must be taken) `default: null`** Compliance snapshot.ts Freezing rules:

  ```ts
  workspaceHookAdmission: {
    pendingCount: number; // configuredEnabled && admissionClass === declaration number of "pending"
    bundleDigest: string; // Idempotent key for icon read/ignored
    workspaceIdentity?: string;
  } | null
  ```

- New Session Event `WorkspaceHookAdmissionUpdated`(with `WorkspaceHookReviewRequested/Settled/Superseded` The projection layer writes/ emptys the snapshot fields accordingly (of the homogeneity)`pendingCount === 0` # Put it all away. #
- Trigger point:
  1. `activate()`(startup/resume) upon completion of the assessment;
  2. Re-evaluated and published by controller, after the exact user trust;
  3. After the reconstruction of the bundle, revoke.
- ** Not needed** `pendingInteractions` Carrying admission. load-bearing Semantics: hide coposer, pressure spinner, notification, sidebar); `hooksService.loadHooks` Only for the Settings Static Endurance Trust view. snapshot takes the V4 protocol, desktop/Web remotely controls natural homogenes and meets multiple end limits.

### D3. Audit on a needs basis flow: New Command `requestWorkspaceHookReview`(shared + bootstrap)

- Command Shape Cloning `revokeWorkspaceHookTrust` It's... non-flow target variant (%2)`sessionId + workspaceIdentity + bundleDigest` None interactionId).
- Handler, controller, ready. `openReviewFlowForNewPendingItems(getCurrentSnapshot())`; used when active blow is already in place (`openOrReuseFlow` I'll be right back.
- ** We have to go. `superviseFlow`**--or we'll repeat "Applicing the back board forever."UAT Bug (see `workspace-hook-review-supervisor.ts` Headnotes).
- Flow deadline only makes immutable request expired and sent `ReviewSettled(timed_out)`; Do not create Trust, do not write negative decisions, and do not clear the mission pending. The user can rerequest a new source from the icon float.

### D4. UI: Composer Hook icon alarm + click on the float (2026-10-26)

- `WorkspaceHookPendingIndicator` Put it on. `ConversationComposer` Permission Selector Right-Standing CUA (b) The left side of the entrance; Remove the permanent banner above the coposer.
- The only operational data source remains `snapshot.workspaceHookAdmission`. Only actual sessions `pendingCount > 0` And for the moment `sessionId + bundleDigest` Display icons when they are not ignored; Draft, no pending, read-only sessions do not appear.
- Icon to reuse the Hooks Page `Anchor`, use the coposer standard 28px icon button. Top right Sky dot for unread, reuse `workspace-admission-unread` Token (Slight colour) sky-500Dark sky-400) does not change with the black and white brand colour; buttons are used with localised names and pending descriptions, and the alarms cannot be sent by colour alone.
- Click, click. Enter/Space or touch open the light Popover above the icon (products are shown as clickable tooltip). Floats include original cases, original "to examine" and "to ignore" buttons; Over is not automatic. Esc, external or re-click icons to close, and they can be reopened after closing.
- Mark current when first expanded `sessionId + bundleDigest` Read, dots disappear, icons remain. Read/ignored the shared memory, toggle the session back and keep it, and refresh and reset it; bundle change is read again unread. Business admission and Trust are not affected by read.
- (a) Float development only for the current component; Closes a session or a bookle when it changes, avoiding the automatic display of new content on the old float. snapshot pending removes the icon after zero with the float.
- [ Go Auditing ] Turn off the float, go on. `setPendingSettingsSectionIntent("hooks")` + `openSettingsTab()` + Existing command binting `requestWorkspaceHookReview`; Command failed to continue with the existing Warn log without adding a retry or scheduled sync.
- [Not] Close the float and hide the current key icon, do not write Trust; Follow-up new bookle / new session re-alert.
- Popover uses existing themes token and shared components; The narrow screen is restricted to the viewport, the file line is changed, and both operations are always available. Supporting Chinese, English, Chinese PixCode Light/Dark And, desktop shares the company with a cell phone.
- `workspaceHookReview` Continues to block coposer and does not automatically jump settings. Still, Settings is a long-standing trust, one by one. Do not add audit operations or change Hook enforcement rules.

```text
Runtime admission → V4 snapshot → Composer Hook icon
                      │ │ Click
                      │                 v
                      │ renderer read + open floating layer
                      │ ├─ Go to review → Existing review command → Hooks settings
                      │ └─ Ignore → renderer hides current session+bundle
                      └─ pending=0 → icon and overlay removed

desktop continuous / mobile replayable → same snapshot semantics
renderer read, ignore, floating layer switches do not participate in remote Trust synchronization
```

There's an extension for acceptance. HK05–HK07 Right-hand location, no old banners, first unread, open read, close to reopen, keyboard exit, go check, ignore not writing Trust, reread new messages, and printing zero. Desktops/seismic screens, medium English and two themes to verify that floats do not cross borders; The real mobile phone is a remote-controlled link that records the border separately. Pending zero, bookle changes and session read-segregated by the true acceptance of shared components:

```bash
node --test packages/ui/test/browser/manual-review/pending/workspace-hook-pending.test.mjs
```

2026-10-26: Desktop Hook Trust E2E 3/3, Chromium desktop/touch acceptance 8/8, adopted, covering English and two themes; I'll see you in full. `docs/testing/conversation-session-e2e-coverage-matrix.md` HK05–HK07.

### D5. SessionStart does not run

- When the first real SessionStart arrived, the untrusted statement was skipped, and the event ended.
- Next prompt can't disguise a closed session Stat as catch-up Re-enforcement.
- The Trust created in the current desktop only affects the follow-up of natural events; SessionStart is the first new one. task/session Entry into force.
- Deleted skipped digest, revision-at-skip and catch-up Filter state to avoid a trust action triggering the historical code execution in reverse.

### D6. Delete List on Protocol Layer (bootstream)

After the disappearance of Parked Turn, the following mechanism was completely decommissioned (near term) deadlock/Overtime monitoring of the bug's high-haired area:

| Location            | Remove Contents                                                                                                                                                                                                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prompt-turn.ts`    | Review observer package (%2)`workspaceHookReviewProgress`, deferred/waiters,`observeWorkspaceHookReview` Wait, wait. early-ACK Branch(s)`requestAuthority: "workspace_hook_review"`),`monitorTurnStartedAfterWorkspaceHookReview`,`admittableHookTimeoutMs` Delay, `WORKSPACE_HOOK_REVIEW_SETTLE_GRACE_MS` the type of authority and the headnote |
| `prompt-turn.ts`    | `observeAcknowledgedPromptInputFailure`(review-only,3 callsite clean-up)                                                                                                                                                                                                                                                                          |
| `handlers/queue.ts` | `finalizeReviewedQueuePromotion` review branch (no other caller confirmed and deleted)                                                                                                                                                                                                                                                            |

Reservations: review flow/controller/supervisor(to generate an immutable operating snapshot on demand)`WorkspaceHookReviewRequested/Settled/Superseded` Events and projection. Delete Independence Panel, once/user-block Branches; Flow timeout only expires.

### D7. Compatibility

- The snapshot field additive + default old channel resolution is unaffected.
- `requestWorkspaceHookReview` Only sent by the new UI, desktop endserver bound to the same version of UI, without additional consultation; `workspaceHookReview` Capability stays the same.
- headless CLI Behavior unchanged (already skip + diagnosis); desktop is fluent to its semantics.
- web-remote: Icon data source is V4 snapshot, replayable link natural; no touch stream/queue/blocking semantics.

## 4. Test plan (first written test)

- **core**: admission kip semantics (pending without waiting, port reporting) pendingCount); SessionStart does not run after Trust changes -- regression tests.
- **shared**: snapshot field default resolution; `requestWorkspaceHookReview` schema.
- ** Bootstrap**: command handler (re-use low, subject to supervise); settle/toggle/revoke Back `WorkspaceHookAdmissionUpdated` recalculating; projecting to write/ empty snapshot fields; prompt-turn No more park (rewrite) `v4-native-commands.test.ts:968` Five cases. `v4-native-queue.test.ts` The three cases are "direct + Admission Updaed".
- **ui**: icons and floats invisible, read/neglected, key, to verify actions; The Hook line only displays "trust" when untrustworthy and matches the power, and it disappears after success; Old panel/(b) The status badge is not rendered; i18n zh/en parity.
- Handbooks: `docs/testing/workspace-hook-trust-manual-acceptance.md` § 1 Rewritten as house arrest and inspection.

## 5. Discrepancies (current period)

- Send session when it is created (before the first program) pendingCount— The first assessment still occurs in practice(); the icon first appeared after the first message and coincides with the time of interception of the old act.
- Batch selection, selection and setting page to unload the entry.
- Distinguishing the difference between "locally edited hook" and "storehouse brought hook" confirmed.
