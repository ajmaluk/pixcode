# Start Plan Quota Bucket Reminders

## Confirmed Behavior

- Remove the 50% / 20% reminders. Compute `remaining_units / total_units` independently for each valid quota bucket corresponding to the current model; a reminder may be shown when `0 < ratio <= 10%`.
- Activity buckets and daily buckets do not mix percentages. The daily-quota copy is "{model} has {percent} of today's quota remaining ({remaining} tokens).", the one-time activity copy is "{model} has {percent} of activity quota remaining ({remaining} tokens)."; other periods use the neutral "plan quota" and do not guess the period type.
- The same `bucket_id + period_start + period_end` is actually displayed only once. The record contains no balance, model, task, or local date; a bucket serving multiple models is not repeated either. A new bucket or a new period may remind again, without requiring the balance to first recover above 10%.
- The 10% reminder can be dismissed, and the upgrade entry is retained. The current display may update with the balance, but after dismissal, switching task/model, or remounting it no longer appears; within the same period, if the balance rises again and then falls back to the threshold, it is not repeated. Multiple qualifying buckets are displayed in server order one after another, and an already-displayed bucket cannot block other unreminded buckets.
- Reminder records are stored in the current client's localStorage (saved separately by period key, storing no token or plaintext account). They persist across tasks and client restarts; different clients record independently, with no promise of cross-device sync. When storage is unavailable, it degrades to in-memory dedup in the current Renderer. Reading, registering, and expiring display records use the same snapshot.serverTime as bucket validity (generatedAt when missing); the device Date.now is not used, and the clock is not additionally advanced for cached snapshots. Dismissal only ends the display owner of an already-registered record; it does not re-judge period expiry.
- Only when all valid buckets for the current model are exhausted is "{model}'s available quota has been used up; you can switch to another model or switch to a Coding Plan subscription." shown. An exhausted activity bucket must not cause a daily bucket that still has balance to be ignored.
- When all valid model buckets are exhausted, show "The trial plan's available quota has been used up; please switch to a Coding Plan subscription or wait for the quota to recover." Total exhaustion takes priority over model exhaustion; server 1005 still directly indicates total exhaustion, and the existing concurrency/rate-limit/MCP branches are unchanged. No prompt blocks sending.
- The guidance action in the exhaustion copy is "Switch to a Coding Plan subscription" (including personal plans or team plans); the wording "upgrade" is not used: switching subscriptions does not change the trial plan (free quota), and it also avoids users mistakenly thinking that upgrading a paid plan tier increases the free quota.

## Data and Boundaries

`balances[]` in `GET /api/v1/pixcode-plan/billing/balance` already genuinely returns bucket_id, user_plan_id, period_start, period_end, and expires_at. The Service adds optional fields on the existing UsageQuotaLimit; times are uniformly converted to milliseconds. The period copy type is associated from the owning plans[].entitlements[] by user_plan_id (plan_id when missing in old data) and entitlement_id.

Only model usage buckets are read; buckets known to be expired or not yet in effect are excluded. Validity is based on snapshot.serverTime (generatedAt when missing), consistent with the server snapshot, without guessing the device date. Missing fields or non-finite numbers must not be misjudged as 0; an old snapshot missing bucket_id/a valid period does not trigger the low-quota one-time reminder, but exhaustion may be judged from an explicit remaining value. Period end and bucket expiry have independent meanings; expires_at can no longer substitute for period identity.

## State Ownership

The old dismissal key contained remainingTokens/remainingPercent, so every balance change popped it again; the old model judgment only found the first bucket, which also falsely reported model exhaustion.

Pure judgment continues to be owned by sessionQuotaBannerState; one-time display records are owned by an independent Start Plan reminder store. The original sessionQuotaBannerDismissalStore continues to handle only other errors' session-scoped dismissal and is not mixed into period persistence. Only when the Banner is actually visible is it marked; a hidden page, being covered by another error, or merely computing state does not consume a display.

```text
balance -> Service maps bucket/period/copy type -> single-bucket 10% candidate
                                               |
                                      actually visible Banner -> save period as displayed
                                               | same display instance: retain and update balance
                                               | new task/dismiss/restart: do not repeat
                                               | new bucket/period: reminder allowed
valid model bucket set -> all exhausted? -> model/total quota exhaustion (unaffected by reminded records)
```

The shared React UI covers desktop and mobile Web, Chinese and English, and light and dark themes. Only entitlement data and Renderer display state are added; the Agent protocol, queue, owner, snapshot recovery, and host attachment are not changed.

```text
desktop continuous -> original real-time path -> shared reminder UI
mobile replayable -> original recovery path -> shared reminder UI (this client's records)
```

## Verification

- Single bucket 50/48/47/20/10.1: no reminder; 10/9: reminder; the percentage is the computed value, not judged after rounding.
- A 300-million activity bucket and a 5-million daily bucket remind independently; a single exhausted bucket while another bucket for the same model still has balance does not report model exhaustion; model and total exhaustion are retained separately.
- Period dedup does not change with balance, ordering, task, or model; new periods and new buckets are independent; actual display/dismiss/remount/restart recovery and StrictMode are verified.
- Missing/abnormal numbers, unknown periods, and expired or not-yet-effective buckets produce no false low-quota or exhaustion prompts.
- Service mapping, pure state, and store unit tests; browser real hook/Banner interaction covers desktop/mobile, light/dark, and Chinese/English; a test entitlement service replaces the backend and does not write real account data.

### CR-01 Period-End Time Baseline Regression

When the device clock is ahead/behind, or the cached snapshot's period end has already been passed by local time, as long as the current snapshot still judges the bucket valid, the display must be registrable, dismissal must take effect immediately, and task switching and Renderer reload must not repeat it. After receiving a new-period snapshot, a reminder is allowed again. Unify on snapshot time; do not introduce a second dismissal state or a timeout fallback.
