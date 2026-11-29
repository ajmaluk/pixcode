# Coding Plan Five-Hour/Weekly Quota Reset Client Integration Spec

## Background and Conclusion

The client already has UI for "reset opportunities, manual reset, and automatic/operations reset completion notices". This integration connects PixCode Server's latest reset APIs so both Personal Coding Plan and Team Plan take server state as the authoritative source.

Backend document: `coding_plan_reset_mechanism_design.md` (2026-08-11 version).

The product semantics are confirmed: **reset opportunities are judged and granted by the server; the client makes no local eligibility judgment**. The latest backend contract requires the client to call `/opportunity` to trigger one server eligibility judgment; that call is not a user "apply for an opportunity" interaction. In this phase the client calls:

- `GET /api/v1/coding-plan/reset/status`
- `POST /api/v1/coding-plan/reset/opportunity`
- `POST /api/v1/coding-plan/reset/use`
- `POST /api/v1/coding-plan/reset/history/read`

`GET /status` only reads already-granted opportunities and does not create opportunities. When status has no valid opportunity (FIVE_HOUR or WEEK) and no just-discovered completed history, the client calls `POST /opportunity`; `/opportunity` is a scope-level request that covers both five-hour and weekly opportunities in one call. The backend decides whether to grant based on usage, time windows, and the day's count. The client shows no "Apply for opportunity" button and does not judge or grant opportunities by local quota thresholds.

## Scope

- Only Personal Coding Plan or Team Plan scopes enter opportunity judgment; the reset entry is shown only when the server `status` returns a valid opportunity.
- Five-hour and weekly quotas each independently carry manual reset and automatic/operations reset completion notices; the opportunity badge merges into one, with the two opportunity counts added and the countdown taking the earliest-expiring tier. The "Reset" button beside quota titles in "Settings → Usage Statistics", the model Provider status card, and the input box Context usage panel only opens the unified reset dialog; it does not redeem directly and does not filter by clicked type. The real `/use` is triggered only by the corresponding type's "Reset" button inside the dialog. A weekly quota manual reset sends `reset_type: "WEEK"` and, after completion, optimistically rewrites the next reset time by 7 days.
- Personal and Team isolate state by full source scope; a Team key must include organization + project and cannot be keyed by provider id alone.
- Processing is shown during a manual reset; after success, status and the real entitlement/quota are refreshed.
- An automatic/operations reset shows completed after polling discovers a change in `latest_five_hour_reset_history.used_at` or `latest_week_reset_history.used_at`. The backend has no processing field, and business judgment and quota correction depend only on the server `used_at`; the Composer trigger synthesizes only a short "Resetting" feel on the client (about 1 second) before switching to "Reset", and that synthesized phase is purely frontend visual and rewrites no server state.
- Completion time uses the server Unix-millisecond `used_at`; the client `Date.now()` is not used as the completion basis.
- `observed_at` represents only the moment the client first observed the current `used_at`, ensuring that an automatic/operations reset discovered by 5-minute polling can still play the short notice in full; hover/focus display and business judgment still use only the server `used_at`.
- After `has_unread_history=true` and the completion notice has been written into client state, history read is reported.
- Desktop, Web, mobile `/remote`, light/dark, Chinese/English, and reduced motion are supported.

Not in this phase:

- The client locally judging reset eligibility or quota thresholds.
- Server processing/SSE/WebSocket; the backend provides no such contracts.
- Writing reset state into relay, desktop main, Agent runtime, or session/task realtime streams.

## Service and Process Boundaries

```text
Desktop renderer / Web remote renderer
              |
              | hook call; does not read credentials or fetch directly
              v
       IUsageStatsService (existing Host RPC)
              |
              | reads pixcode JWT + current Coding Plan credential
              | constructs Personal/Team scope headers
              v
       PixCode Server /api/v1/coding-plan/reset
              |
              | status / opportunity / use / history-read
              v
       Zustand window-local reset state
         |             |             |
         v             v             v
   Composer       Provider settings      Usage page
```

- Desktop local windows continue to use the window-scoped Local Host.
- Mobile `/remote` continues to use the desktop's existing host service through shared-host attachment, without creating an independent Agent, local host, or remote runtime.
- This feature does not modify task/session streams, snapshots, queues, or owner/lease; therefore it does not change the desktop `continuous` and Web remote `replayable` boundaries.
- The UI accesses `IUsageStatsService` only through hooks; the Service layer does not reference concrete Runtime implementations.

## API Contract

### Scope Requests

```ts
interface CodingPlanResetScopeRequest {
  preferredProviderId: string;
  organizationId?: string | null;
  projectId?: string | null;
}
```

The Service constructs by scope:

```text
Authorization: Bearer <pixcode_jwt>
X-Account-Authorization: <current_provider_business_jwt>
Account-Target-Type: PERSONAL | TEAM
Account-Organization: <TEAM only>
Account-Project: <TEAM only>
```

Constraints:

- The JWT is read from the credential service's `pixcodejwttoken`.
- `X-Account-Authorization` carries the business JWT corresponding to the current Coding Plan provider family, passed directly without a `Bearer` prefix; it is **not the Coding Plan API key**: the PixCode family uses the credential service's `oauth:zai:access_token`, and the account provider family uses `oauth:account-provider:access_token`. The two credential types must not fall back to each other, avoiding cross-use between the current provider identity and the identity the server validates (2026-08-14 PixCode reset authentication fix).
- Coding Plan provider resolution is used to confirm the plan is configured, select the business JWT consistent with the provider family, and derive the Personal/Team scope; Team scope is carried entirely by the `Account-Organization` / `Account-Project` headers, and the client no longer copies the team project API Key for reset requests.
- Credential values must not be written to logs, enter the UI store, or be persisted.
- URLs use `buildRuntimePixCodeApiUrl(env, path)` and switch with test/production/custom endpoint settings.

### Status Mapping

```ts
interface CodingPlanResetStatusSnapshot {
  availableFiveHourResets: Array<{ expireAt: number }>;
  availableWeekResets: Array<{ expireAt: number }>;
  latestFiveHourResetHistory: { usedAt: number } | null;
  latestWeekResetHistory: { usedAt: number } | null;
  hasUnreadHistory: boolean;
}
```

The service layer must validate the envelope and fields at runtime and must not trust remote JSON; the client must not branch on `msg`.

### Opportunity Judgment and Idempotency

```ts
interface CodingPlanResetOpportunityRequest extends CodingPlanResetScopeRequest {
  idempotencyKey: string;
}

interface CodingPlanResetOpportunityResult {
  granted: boolean;
  nextTryAt: number | null;
}
```

The request body is fixed as:

```json
{
  "idempotency_key": "<uuid>"
}
```

- Each new server eligibility judgment generates a new UUID, no longer than 64 characters.
- Simultaneous calls for the same service + scope are merged by client single-flight, and one network request uses one idempotency key.
- After `granted=true`, `nextTryAt=null` and `/status` is force-refreshed immediately, taking the opportunity content returned by the server as authoritative; the Coordinator waits at least 10 minutes before the next eligibility judgment.
- Business code `3301` must return `granted=false` and the Unix-millisecond timestamp `next_try_at`; the Service maps it to `nextTryAt`, the Coordinator saves that server time, and before it expires only status is polled.
- When the server returns no valid `nextTryAt`, a 10-minute fallback is used; a past time is delayed by at least 5 minutes to avoid repeated judgments in a short period. An existing opportunity of one type does not permanently block scope-level judgment; after expiry the server may still evaluate the other type.
- `granted=false` / `3301` keeps the entry hidden without an error toast; transient errors such as `code=2007`, network interruption, and timeout retry after a fixed 5 minutes and reuse the failed request's idempotency key.
- When requests are too fast or grant-lock contention occurs, the backend may return a bare HTTP 429 directly (no 3301 envelope, no `next_try_at`). The Service maps it to the stable error `coding_plan_reset_opportunity_throttled`; the Coordinator cools down for a fixed 10 minutes before generating a new key to judge again. Stable errors such as authentication, business rejection, and protocol parsing likewise wait 10 minutes and generate a new key, avoiding high-frequency empty polling and production warn flooding when credentials are missing.
- The client must not skip or fabricate granting based on thresholds such as whether current five-hour usage is below 80%; the backend is the sole source of eligibility judgment.

### Use Idempotency

```text
new user click -> generate new UUID (<= 64 characters)
same request fails -> keep UUID
user clicks retry   -> reuse original UUID
used=true succeeds -> clear UUID
```

The request body is fixed as:

```json
{
  "idempotency_key": "<uuid>",
  "reset_type": "FIVE_HOUR"
}
```

## State Model

```text
                status: no opportunity, no new history                 opportunity: granted=true
HIDDEN / IDLE ------------------------------> CHECKING ------------------------+
     |                                                                         |
     | status: has valid FIVE_HOUR opportunity                                    v
     +------------------------------------------------------------------> AVAILABLE
     ^                                                            |
     | opportunity: false / 3301 + next_try_at                    | page button opens dialog; click a type's "Reset" in the dialog
     | (during cooldown only poll status, no further POST opportunity)              v
     |                                                      CONFIRMING(type)  ← confirmation page in dialog, sends no request
     |                                                            |
     |                       cancel / back / Esc / close dialog / target invalid -> back to list (still AVAILABLE, no redemption)
     |                                                            | click "Reset" 500ms after entering confirmation page
     |                                                            v
     |                                                      LOCAL_PROCESSING
     |                                                            |
     |                                     use fails (keep key)    | use used=true
     |                                      +---------------------+
     |                                      |                     v
     |                                      +--------------- REFRESH_STATUS
     |                                                            |
     |                             status latest used_at updates       v
     +-------------------------------------------------------- COMPLETED
                                                                  |
                                                                  | after showing completion notice
                                                                  v
                                                          history/read
```

COMPLETED is orthogonal to opportunity balance (the same status snapshot gives both kinds of information):

```text
completion dimension  used_at / observed_at / quota_override_pending / next_reset_at
          └─ reset notice, 100% optimistic override, reset-time fallback
opportunity dimension  opportunity_count / opportunity_expires_at (valid opportunities remaining in the same snapshot)
          └─ badge count, "Reset" beside quota title, dialog row count and countdown, reset() admission

COMPLETED(0 remaining) ── "Reset" beside title; dialog row collapses after success feedback
COMPLETED(N remaining) ── "Reset" beside title; dialog row retained showing N and next countdown
      │
      └─ click reset again in dialog ─> CONFIRMING ─> confirm ─> LOCAL_PROCESSING ─> /use ─> status new used_at ─> COMPLETED(N-1 remaining)
         (no need to wait for the next poll to yield back to AVAILABLE, and no need to reopen the dialog)
```

Rules:

- AVAILABLE comes from the server's unexpired `available_five_hour_resets` / `available_week_resets`, each taking the earliest valid `expire_at` as its countdown; five-hour and weekly quotas do not affect each other.
- `has_unread_history` is a single cursor shared by five-hour and weekly, but `latest_{five_hour,week}_reset_history` are independent of each other. A type "owns" that unread marker and enters the completed state only when its `used_at` is the latest of the two types: `ownsUnread = has_unread_history && latestUsedAt != null && (otherUsedAt == null || latestUsedAt >= otherUsedAt)`. Thus when a weekly reset flips the shared marker, expired five-hour history is not misjudged as just completed (and vice versa).
- The button beside the page quota title only opens the unified reset dialog; it does not enter LOCAL_PROCESSING and does not call `/use` directly. LOCAL_PROCESSING is triggered only by the "Reset" button on the confirmation page inside the dialog, and the dialog button shows loading/disabled.
- In-dialog second confirmation (same flow for five-hour and weekly quotas). Bugfix: redemption is irreversible, and previously clicking a row's "Reset" once called `/use` directly, wasting an opportunity on a misclick.
  - Clicking a type's row "Reset" only switches to that type's confirmation page (`CONFIRMING(type)`) and sends no request. The confirmation page replaces the list, with the title "Reset 5-hour quota?" / "Reset this week's quota?", showing that type's current remaining → 100% and stating the expiry date of the earliest-expiring opportunity that will be consumed (the server `/use` always redeems the earliest-expiring one).
  - The confirmation page's "Cancel", top-left "Back", and Esc all only return to the list without redeeming; Esc on the confirmation page does not close the whole dialog. Closing the dialog likewise does not redeem, and reopening returns to the list.
  - The confirmation page's "Reset" is near the row "Reset" position: confirmation clicks within 500ms of entering the confirmation page are ignored, preventing click-through from repeated clicks becoming a redemption. That timestamp is recorded only when entering the confirmation page by clicking the row "Reset".
  - Confirmation target invalidation: if during confirmation that type's opportunity expires or is redeemed elsewhere (`isResetItemUsable` false), or another entry initiates redemption and enters processing, the confirmation page immediately returns to the list and clears the confirmation type, with the list row showing the in-progress state; no clickable-but-ignored confirmation button is retained. This page's own confirmation clears the confirmation type before entering processing and is unaffected by this rule. If an opportunity of the same type appears again later, the list is still kept; the user must click the row "Reset" again to enter the confirmation page and go through the 500ms anti-click-through again. Bugfix: the old implementation only derived the confirmation target to empty while the confirmation type lingered, so when the opportunity reappeared it automatically jumped back to the old confirmation page reusing the old entry time, and one click redeemed.
- The action beside the quota title takes its state by "still redeemable": when that type still has a redeemable opportunity it shows a clickable "Reset" (opening the dialog); otherwise COMPLETED shows "Reset" with the server completion time. When an automatic/operations completion occurs while the same type still has remaining opportunities, the panel has no "Reset" anchor; the confetti replay is skipped, the arm is retained until the completed state yields and is then cleaned up, and completion feedback is carried by the Composer trigger Tooltip.
- After a manual reset moves from LOCAL_PROCESSING to COMPLETED, the button first shows a 600ms success check and plays button fireworks once, then switches to "Reset"; no "Resetting" or "Reset" Tooltip is shown.
- The manual redemption trajectory is shared across multiple UI entries by service + scope. After any entry clicks reset, when other entries observe the same new `used_at` they must also recognize it as a manual completion and must not mis-trigger the input box's automatic/operations reset notice.
- An automatic/operations reset has no server processing signal: polling discovering a new `used_at` enters COMPLETED directly. The Composer trigger accordingly synthesizes a short "Resetting" (about 1 second, purely frontend visual) and then switches to "Reset"; that "Reset" Tooltip is retained until the user hovers the trigger to expand the quota panel, then it collapses.
- COMPLETED uses the server `used_at`; the synthesized "Resetting" for an automatic/operations reset starts from `observed_at`, when the client first observed that `used_at`, and repeated polling of the same history must not replay or extend it. When hover expands the quota panel, confetti is replayed once from the "Reset" reset-item position inside the panel (the same position as a manual reset), deduplicated by `used_at` and played only once. The "Reset" action and hover/focus time continue to use the server `used_at` until later status/quota correction.
- The confetti arm for an automatic/operations reset may be consumed only after the "Reset" DOM inside the panel is mounted and the confetti function is actually called; if the anchor is not ready when the popover first opens, the arm must be retained and replayed after the anchor mounts, without marking it played early.
- The Root Store records, by source + type, the `(used_at, auth_session_seq)` at the **first observation** of an automatic completion. Later polling of the same `used_at` must not rewrite the observation record to the current authentication session; after the settings page or Usage page writes the completed state first within the **same authentication session**, a later-mounted Composer must still show that new automatic reset. Only when the user re-enters the logged-in state from not logged in, `auth_session_seq` has changed, and `used_at` is still the same is `observed_at` cleared, avoiding replaying the old Tooltip/confetti after logout and login. Refreshing user info or connecting an additional provider while logged in does not advance that sequence; asynchronous status write-backs from the previous authentication session that have not completed must be atomically rejected by the Store.
- The automatic completion notice plays only once across **multiple windows of the same desktop app** (Bugfix: the `has_unread_history` cursor cleanup has second-level lag, and independent polling by multiple windows would replay it). A status write means only "completion observed"; non-Composer entries such as the settings page and Usage page must not occupy playback eligibility on that basis. Before the Composer prepares to show the Tooltip/confetti, it must request a tokened temporary reservation from BroadcastHub with `(sourceKey, reset_type, used_at)`; only when the component confirms it is still mounted, the source/candidate still matches, and it is about to display does it commit the reservation into a permanent claim, simultaneously writing played, entering the synthesized processing/completed Tooltip, arming confetti, and broadcasting played. If during the reservation wait the component unmounts, the source switches, or the candidate becomes invalid, the winner must release with the token; Main must also reclaim uncommitted occupancy when a host unregisters or the reservation TTL expires. Claim busy means only that another window is preparing to display; the loser must not write played or clear `observed_at` on that basis, and can only wait for the real played broadcast or retry after the temporary reservation is released/expires. BroadcastHub stores only bounded opaque reservations/claims and carries no Coding Plan business state; in Web/no-parentPort environments, the broadcast service's in-process reservation provides the same semantics. The played broadcast lets other windows collapse notices observed but not yet played, and its merging must increase monotonically by `used_at`; a late old broadcast must not overwrite a newer record.
- After an opportunity expires it is hidden immediately, and the next status corrects it.
- As long as that type holds an unexpired valid opportunity, all three entries (opportunity badge, "Reset" button beside the quota title, dialog reset row) must be shown with the remaining count; quota remaining at 100% is no longer a hiding condition. Bugfix: redemption optimistically rewrites the corresponding quota remaining to 100% (see next item); if entries were hidden by "remaining 100% means reset has no benefit", a user who just used one card would also lose sight of the remaining opportunities and think the cards were swallowed. Opportunities are user assets; whether to redeem at full quota is the user's judgment, and the "Reset" button stays clickable. Entries disappear only after opportunities are exhausted or all expired.
- COMPLETED is retained within the same `used_at` cycle (repeated polling does not clear the completed state); but when the backend issues a valid opportunity again within the same cycle, the completed state yields back to AVAILABLE (treated as a new cycle beginning), otherwise the new opportunity would be permanently obscured by the completed state. A just-discovered unread completion still takes precedence over a new opportunity for one round, and manual `/use` processing reconciliation is unaffected.
- COMPLETED likewise carries the valid opportunities remaining in the same status snapshot (count and earliest `expire_at`). There is a single determination of "still redeemable": not LOCAL_PROCESSING, count > 0, and earliest expiry later than the current time; both AVAILABLE and COMPLETED use it to decide badge count, "Reset" beside the title, dialog rows, and whether `reset()` is admitted. Remaining opportunities in the completed state can be redeemed again directly (COMPLETED → LOCAL_PROCESSING, generating a new idempotency key), and cross-entry double-redemption forced reconciliation still runs. Bugfix: the old implementation zeroed count/expiry on entering COMPLETED, so remaining cards recovered only at the next status (≤5-minute polling, or immediate correction triggered by reopening the dialog or remounting an entry); meanwhile the dialog row rendered the empty expiry as "expires in 0m 0s", and clicking again was silently ignored by `reset()` while still playing success feedback. The local count reconciliation the dialog maintained to work around this is a second data source and is deleted with it.
- When completed, the UI may first optimistically override the corresponding quota remaining to 100% and mark `quota_override_pending=true`, while force-refreshing entitlement; after the real quota refresh succeeds the marker is cleared, and later repeated polling of the same `used_at` must not reopen the override, with the UI following the server quota. The optimistically rewritten next reset time is computed by type: five-hour quota as `used_at + 5h`, weekly quota as `used_at + 7d`.

```text
manual click: AVAILABLE -> LOCAL_PROCESSING -> SUCCESS(600ms) -> COMPLETED
UI feedback:  reset button     button loading         success check+button fireworks    "Reset"
Tooltip:  closed         closed                 closed                closed

automatic/operations: HIDDEN/AVAILABLE ----polling discovers new used_at----> synthesized "Resetting"(~1s) -> COMPLETED --hover trigger--> collapse Tooltip
UI feedback:                                              trigger synthesized spinner           trigger "Reset" persistent   panel replays confetti at same position as manual
Tooltip:                                              "Resetting"              "Reset"(persistent)       closed
```

## Polling, Sharing, and Timing

Within one Renderer, a shared Coordinator is established by `authSessionSeq + usageStatsService + preferredProviderId + organizationId + projectId`. The Composer trigger, Composer HoverCard, settings Provider card, and Usage page only subscribe to state; they do not each create timers or directly drive periodic requests. Different personal/team scopes poll separately; different windows do no frontend leader election in this phase and still rely on server idempotency and rate limiting as the backstop.

```text
Composer Trigger ───┐
Composer HoverCard ─┤
Provider Card ──────┼── subscribe ──> scope Coordinator
Usage Page ─────────┘                     |
                                         | document visible: first immediately + every 5min
                                         v
                                  GET /reset/status
                                         |
                          processing / completed this round?
                              | yes              | no
                              |                  v
                              |          now >= nextOpportunityAt?
                              |             | no       | yes
                              |             |          v
                              |             |   POST /reset/opportunity
                              |             |          |
                              |             |     granted / next_try_at
                              |             |          |
                              |             |     update shared scheduling time
                              |             |          |
                              |             |   force GET status when granted=true
                              v             v
                             Zustand shared state projection
```

```text
subscribers 0 --first entry mounts--> 1: bind visibility + start the sole 5min timer + immediate correction
subscribers N --other entry mounts--> N+1: subscribe only, no new timer, no immediate network amplification
subscribers 1 --last entry unmounts--> 0: stop timer + remove visibility; retain scope scheduling time
subscribers 0 --entry remounts--> 1: query status immediately; do not query opportunity before nextOpportunityAt
```

- When the document is visible, the Coordinator queries `/status` immediately the first time and then every 5 minutes; when hidden it stops network requests and corrects immediately after becoming visible again.
- The same service + auth session + scope has only one periodic polling owner; `/status` and `/opportunity` still merge in-flight requests separately, and manual reset reconciliation may bypass status freshness to force a refresh.
- Each round reads status first. Opportunity is skipped during manual redemption processing or when completed history was just discovered this round; in other scenarios (including one type still holding an opportunity), scope-level judgment continues after the shared schedule expires, avoiding weekly opportunities starving five-hour opportunities over the long term.
- When `granted=false` and the server returns a valid `nextTryAt`, it is saved as that Coordinator's `nextOpportunityAt`; before expiry only status is queried and eligibility judgment is not retriggered. A past time is delayed by at least 5 minutes to prevent the opportunity API from judging repeatedly in a short period.
- After `granted=true`, status freshness is bypassed for forced reconciliation, and opportunity is checked again after at least 10 minutes.
- When the server returns no valid `nextTryAt`, a 10-minute fallback is used; 429 uses a fixed 10-minute cooldown.
- Network/dependency errors use a fixed 5-minute retry without exponential backoff; the retry reuses this round's opportunity idempotency key, clears the key after a definite business result, and the next eligibility judgment generates a new key.
- When `authSessionSeq` changes, a new Coordinator key is used; the old login session's cooldown, idempotency key, and polling must not leak into the new login session.
- The Coordinator stops its timer when the subscriber count reaches zero but retains scope scheduling state, avoiding an immediate repeated opportunity call when a HoverCard closes and reopens.
- At manual `/use` start, the service + scope-level trajectory and the pre-click `used_at` are recorded; when a new `used_at` arrives, that completion time is bound for the Composer, settings page, and Usage page to recognize jointly. When a different `used_at` appears later, the old trajectory is cleared and handled as an automatic/operations reset.
- LOCAL_PROCESSING enters COMPLETED only when status returns a `used_at` **different from the pre-click baseline** (that is, the trajectory above binds to the new completion time). While status still reads the baseline `used_at`, even if `has_unread_history` is still true (the previous card's history/read has not taken effect), it stays in LOCAL_PROCESSING and continues reconciliation; if none of the 4 reconciliations after `/use` sees a new `used_at`, it goes through failure recovery. Bugfix: the old determination required only processing and a non-empty `used_at`. When redeeming again from COMPLETED(N remaining), the baseline is the previous card's `used_at` from seconds ago; with slight server read lag, the first reconciliation treated the old history as this completion: the dialog played success feedback before server confirmation, the row count stayed at the pre-consumption snapshot, and clicking again was silently ignored because the trajectory was unbound while playing success feedback again.
- When reset is clicked and a manual redemption trajectory already exists for the same service + scope + type (initiated by another entry in this window), forced reconciliation runs first: if the other `/use` is still in progress, or after reconciliation this entry is no longer available (quota already redeemed), no second `/use` is initiated, avoiding duplicate redemption with a new idempotency key; only if it is still available after reconciliation (a new opportunity has been granted) is it admitted as a new redemption. Multiple windows and mobile `/remote` do not share that trajectory; cross-window concurrency is backstopped by the server redeeming by opportunity.
- After manual success, bypass freshness and refresh status immediately.
- After discovering a new `used_at`, each source plays the completion animation only once and force-refreshes entitlement/quota.
- After observing a `has_unread_history` completion, report history/read **immediately** without waiting for the entitlement forced refresh to complete (Bugfix: the old implementation awaited the seconds-long entitlement refresh before marking read, stretching server cursor cleanup and widening the multi-window replay window; a refresh failure must not block the read report either).

```text
Window A Composer              Main BroadcastHub              Window B Composer
      | status(T)                    |                             | status(T)
      | write observation only             |                             | write observation only
      | acquire(key=T) ------------->|                             |
      |<-- reservation(token=A) -----|<------------- acquire(key=T)
      |                               |------------- busy(retryable) ->|
      | mounted/source/candidate OK   |                             | retain observed_at
      | this component enters about-to-display boundary         |                             | wait for played or retry later
      | commit(token=A) ------------>|                             |
      | write played(T) + broadcast           |                             |
      | show Tooltip / arm confetti       |                             |
      |---------------- played(T) ---------------------------------->|
      |                               |                             | write played / observed_at=null

Window A unmounts or switches source during acquire wait
      | acquire(key=T) ------------->|
      |<-- reservation(token=A) -----|
      | mounted/source/candidate invalid |
      | release(token=A) ----------->|
      |                               | delete uncommitted reservation
      |                               |<------------- Window B retries acquire
      |                               |------------- reservation(token=B) ->|
      |                               |                             | commit + played + display

Non-Composer (settings page / Usage page)
      status(T) -> write observation / completed state / quota refresh only, no acquire call
```

```text
Settings page discovers automatic completion first (same login session)
    status(new used_at) -> Store(entry + auth_session_seq=N)
    Composer mounts later     -> seq still N -> retain observed_at -> play normally

Log out and log in again
    setUser(null) -> setUser(user) -> auth_session_seq=N+1
    Composer/status reads the same used_at
        -> Store record still N
        -> mute old observed_at and advance observation record to N+1
    Later new used_at -> completedAt differs -> play normally
```

## Error Handling

| Scenario                                                         | Client behavior                                                                                                              |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 401                                                              | Do not show opportunities; log warn and wait for login/credential state to recover                                           |
| 400 / code 3001                                                  | Hide the entry for the wrong scope; do not auto-rewrite scope                                                                |
| 403 / code 3101                                                  | Show a reset-failed notice and wait for account binding/credential repair                                                    |
| 429 / code 3002                                                  | Return to a retryable state, keeping this idempotency key                                                                    |
| 500 / code 2001/2002/2007                                        | Return to a retryable state, keeping this idempotency key                                                                    |
| malformed response                                               | Treat as a protocol error; do not enter completed                                                                            |
| status failure                                                   | Retain the last displayed state; background polling continues to correct                                                     |
| opportunity `granted=false` / code 3301                          | Save `next_try_at`; before it expires query status only, and the first visible poll after expiry judges again with a new key |
| opportunity `2007` / network interruption / timeout              | Retain status; retry after a fixed 5 minutes reusing this round's idempotency key                                            |
| opportunity 429                                                  | Retain status; fixed 10-minute cooldown, using a new idempotency key                                                         |
| opportunity authentication / business rejection / protocol error | Retain status; fixed 10-minute cooldown, using a new idempotency key, avoiding high-frequency empty polling on stable errors |

If a non-2xx response still carries the unified envelope, the client must preferentially extract `code` and convert it to the stable error identifier `coding_plan_reset_api_error:<code>`, without depending on `msg` copy. Thus when the test environment returns `HTTP 403 / code=3101`, logs and retry judgment do not retain only the unstable `coding plan is required` string.

## 2026-08-10 Test Environment Integration Record

The old client runtime path reached only the reset status API, and status itself does not grant opportunities:

```text
renderer
  -> IUsageStatsService RPC
  -> Local Host account providerUsageQuotaProvider
  -> GET /api/v1/coding-plan/reset/status
  -> code=0, available_five_hour_resets=[]
```

The root cause was the client missing the `POST /opportunity` call; the backend received no eligibility judgment request, so `/status` could only keep returning empty opportunities. This fix adds the opportunity call; the client still must not fall back to an ordinary API Key, a personal key, or locally fabricated opportunities.

Logs:

- Service lifecycle/failures use `createServiceLogger("usage-stats")` and must not log tokens or API keys.
- UI high-frequency polling details use only `debug` from `packages/ui/src/logger.ts`; failures use `warn`.

## UI and Responsiveness

- Reuse the existing `Button`, `ControlHintTooltip`, Lucide icons, and usage chart tokens.
- All font sizes use `text-ui-*`, with no added hard-coded theme colors.
- During processing the button is disabled and shows a spinner to prevent duplicate submission; the manual flow shows no processing Tooltip.
- Button fireworks play only after use succeeds and status returns the server history; the button success check lasts 600ms before showing "Reset", the manual flow shows no completed Tooltip, and a failed request plays no confetti.
- For an automatic/operations reset, the Composer trigger first synthesizes about 1 second of "Resetting" and then switches to a persistent "Reset" Tooltip retained until the user hovers the trigger; hovering to expand the quota panel collapses the Tooltip and replays confetti once from the reset-item position inside the panel (the same position as manual).
- Reset hover/focus shows the server completion time.
- When the total opportunity count is 1, keep the compact entry: show "1 reset quota" and that opportunity's countdown, with a single "Reset" action beside the quota bar.
- When the Composer automatically shows a reset quota opportunity reminder, clicking the reminder trigger or reminder content keeps it shown; clicking elsewhere on the page marks the current stage read and closes it. An outside click in the initial stage does not prevent the same opportunity from showing an urgent reminder again after entering its last three minutes.
- When the total opportunity count is greater than 1, the merged entry becomes a clickable "You have N reset quotas", where N is the current valid opportunity total; the entry itself shows no countdown, and clicking opens the "Resettable quotas" dialog. The settings Usage page and Composer HoverCard must both retain their own "Reset" buttons beside the five-hour/weekly quota titles, allowing direct redemption of the corresponding type without forcing entry into the dialog first.
- The multi-opportunity dialog takes current server state as its sole data source: the title keeps only the "Resettable quotas" copy and no longer summarizes opportunity counts; "Remaining usage" shows the current five-hour, weekly, and tool quotas; "Resettable quotas" lists only `FIVE_HOUR` / `WEEK` types that are actually redeemable now and beneficial after reset, each calling the existing `reset()`.
- Each reset item in the dialog shows the independent expiry countdown of that type's earliest opportunity; when the same type holds multiple opportunities, an "N" count pill (in the same confirmation color as the badge) is shown beside the type name on that row, and the countdown copy is labeled "soonest …" to avoid misreading it as a unified deadline; a single opportunity shows no pill and keeps the original countdown copy. Manual redemption still takes a new `used_at` in status after `/use`, different from the pre-click baseline, as the success basis; after success, confetti plays once from the clicked button without triggering the automatic/operations reset Tooltip. When the success feedback (600ms) ends, the latest server projection decides retention: if the same type still has redeemable opportunities, the row is retained, directly showing the remaining count and next countdown with "Reset" clickable again, without closing or reopening the dialog; only when opportunities are exhausted does the row collapse, and during the collapse animation the countdown row stays empty without rendering the empty expiry as "0m 0s". The dialog maintains no local count reconciliation.
- When the Composer HoverCard opens the dialog it keeps itself mounted; after the dialog closes, the HoverCard collapses, avoiding the Dialog Portal closing instantly because the parent popover unmounted.
- The mobile Web dialog width does not exceed `calc(100vw - 2rem)`; remaining-usage cards stack vertically, buttons are focusable and clickable, and no horizontal overflow occurs.
- Under reduced motion, confetti and non-essential animations are skipped.

Multi-opportunity interaction states:

```text
Server status
    |
    +-- valid opportunity total = 1
    |      └─ compact badge + single-opportunity countdown
    |             └─ single "Reset" beside quota bar -> corresponding reset(type)
    |
    +-- valid opportunity total > 1
           ├─ "You have N reset quotas" (no entry countdown)
           │      └─ click
           │          └─ Resettable quotas Dialog
           │              ├─ FIVE_HOUR row -> resetUi.reset()
           │              └─ WEEK row      -> resetUi.week.reset()
           └─ settings Usage page and Composer HoverCard retain direct actions beside quota titles
                  ├─ five-hour "Reset" -> resetUi.reset()
                  └─ weekly "Reset"     -> resetUi.week.reset()

Click reset in Dialog
    -> POST /use
    -> forced status reconciliation
    -> server used_at updates
    -> button success feedback + confetti (no automatic reset Tooltip)
    -> latest projection decides row retention
         ├─ same type N remaining -> row retained, showing N and next countdown, button back to "Reset" (directly redeemable again)
         └─ 0 remaining       -> row collapses (countdown row empty during collapse)
```

## Acceptance Cases

| ID        | Scenario                                                                                                                                      | Expected                                                                                                                                                                                                                                                                                                                                                                       |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| QR-INT-01 | Personal status returns 1 FIVE_HOUR opportunity                                                                                               | The three entries jointly show 1 opportunity and the expiry countdown                                                                                                                                                                                                                                                                                                          |
| QR-INT-02 | Team status query                                                                                                                             | The request includes TEAM, organization, and project; state is isolated by full source key                                                                                                                                                                                                                                                                                     |
| QR-INT-03 | No subscribed plan                                                                                                                            | Empty opportunities and empty history; no reset entry shown                                                                                                                                                                                                                                                                                                                    |
| QR-INT-04 | Click reset                                                                                                                                   | Button processing; no Tooltip shown; request body contains FIVE_HOUR and a new idempotency key                                                                                                                                                                                                                                                                                 |
| QR-INT-05 | Retry after use dependency failure                                                                                                            | Returns to clickable state; retry reuses the original idempotency key, with no confetti                                                                                                                                                                                                                                                                                        |
| QR-INT-06 | use succeeds                                                                                                                                  | Force-refresh status + entitlement; completes with the server used_at; the button shows a 600ms success check and confetti, then shows "Reset"; no completion Tooltip                                                                                                                                                                                                          |
| QR-INT-07 | Automatic/operations reset                                                                                                                    | Polling discovers a new used_at; the trigger first synthesizes about 1 second of "Resetting", then switches to a persistent "Reset"; hovering the trigger collapses the notice and replays confetti once from the same in-panel position as manual                                                                                                                             |
| QR-INT-08 | has_unread_history                                                                                                                            | history/read is called after the completed state is written                                                                                                                                                                                                                                                                                                                    |
| QR-INT-09 | Multiple entries mounted simultaneously                                                                                                       | Status requests for the same scope merge; no 3–4x requests appear                                                                                                                                                                                                                                                                                                              |
| QR-INT-10 | Opportunity expires                                                                                                                           | The entry hides after the local countdown expires, and polling corrects it afterward                                                                                                                                                                                                                                                                                           |
| QR-INT-11 | Mobile `/remote`                                                                                                                              | Reuses the shared host service; creates no new runtime and does not affect replayable recovery                                                                                                                                                                                                                                                                                 |
| QR-INT-12 | Chinese/English / dual themes / reduced motion                                                                                                | Copy, colors, interaction, and animations comply with DESIGN.md                                                                                                                                                                                                                                                                                                                |
| QR-INT-13 | The automatic reset's `used_at` is 5 minutes earlier than polling discovery                                                                   | After first discovery, synthesized "Resetting" → persistent "Reset" runs from `observed_at`; hover time is still the server `used_at`; repeated status does not replay the synthesized phase or confetti                                                                                                                                                                       |
| QR-INT-14 | HTTP 403 envelope returns `code=3101`                                                                                                         | The client error is `coding_plan_reset_api_error:3101`, without branching on `msg`                                                                                                                                                                                                                                                                                             |
| QR-INT-15 | Status has no opportunity and no new history                                                                                                  | Call opportunity; `granted=false`/3301 keeps it hidden without a toast                                                                                                                                                                                                                                                                                                         |
| QR-INT-16 | opportunity `granted=true`                                                                                                                    | Force-refresh status immediately and show the entry with the returned valid FIVE_HOUR opportunity                                                                                                                                                                                                                                                                              |
| QR-INT-17 | Four entries mount the same scope simultaneously                                                                                              | The same auth session + service + scope starts only one 5-minute poll; the first time sends status/opportunity only once                                                                                                                                                                                                                                                       |
| QR-INT-18 | Status already has a single-type opportunity or just discovered completed history                                                             | A single-type opportunity does not block scope judgment after expiry; opportunity is skipped when this round just completed                                                                                                                                                                                                                                                    |
| QR-INT-19 | opportunity 3301 returns a future `next_try_at`                                                                                               | The entry stays hidden without a toast; before expiry the Coordinator polls status only, and the first visible poll after expiry judges with a new idempotency key                                                                                                                                                                                                             |
| QR-INT-20 | After a manual reset on the settings/Usage page, the Composer polls the new history                                                           | All entries recognize it as a manual completion by service + scope; the Composer shows no automatic reset Tooltip and plays no confetti from the trigger                                                                                                                                                                                                                       |
| QR-INT-21 | Click reset while another entry in the same window has a manual redemption in progress or just completed                                      | Forced reconciliation replaces a second `/use`; no duplicate redemption and no extra opportunity consumption; clicks after a new opportunity is granted proceed normally                                                                                                                                                                                                       |
| QR-INT-22 | The settings page discovers an automatic completion first, and the Composer mounts later in the same login session                            | `observed_at` is retained, and the Composer plays that "Resetting→Reset" and confetti normally, without misjudging the shared Store as old login history                                                                                                                                                                                                                       |
| QR-INT-23 | Log out and log in again; status still returns the same `used_at`                                                                             | `auth_session_seq` has changed and the old completed state is muted; a later different `used_at` plays normally                                                                                                                                                                                                                                                                |
| QR-INT-24 | Valid opportunity total is 1                                                                                                                  | The three entries continue to show the single-opportunity countdown; the multi-opportunity dialog does not open                                                                                                                                                                                                                                                                |
| QR-INT-25 | Valid opportunity total is greater than 1                                                                                                     | The three merged entries show a clickable "You have N reset quotas" without a countdown; the settings Usage page and Composer HoverCard simultaneously retain the corresponding "Reset" buttons beside the five-hour/weekly quota titles, allowing direct redemption or clicking the merged entry to open the dialog                                                           |
| QR-INT-26 | Multi-opportunity dialog data                                                                                                                 | The title does not summarize counts; when the same type holds multiple opportunities the row shows an "N" pill and a "soonest" countdown, and a single one shows no pill; only FIVE_HOUR/WEEK with real quota and valid opportunities are listed (including remaining 100%), and remaining usage and progress bars use the current quota                                       |
| QR-INT-27 | Click a type's reset in the dialog                                                                                                            | First enters the confirmation page without sending a request; cancel/back/Esc does not redeem; confirmation clicks within 500ms after entry are ignored; after confirmation only the corresponding type's reset is called, and after used_at confirmation there is success feedback, confetti, and the item collapses, without triggering the Composer automatic reset Tooltip |
| QR-INT-28 | Open the multi-opportunity dialog from the Composer HoverCard                                                                                 | The HoverCard does not unmount while the Dialog is open; the dialog interacts normally, and the HoverCard collapses after it closes                                                                                                                                                                                                                                            |
| QR-INT-29 | Open the multi-opportunity dialog on mobile Web                                                                                               | Width does not exceed viewport minus 32px, quota cards stack vertically, and the reset list scrolls without horizontal overflow                                                                                                                                                                                                                                                |
| QR-INT-30 | Composer unmounts, switches source, or candidate changes during reservation wait                                                              | No played is written, no broadcast, no display; the token reservation is released (or reclaimed by host unregister/TTL), and other still-valid windows can continue competing and complete display                                                                                                                                                                             |
| QR-INT-31 | acquire returns busy and no played broadcast has been received yet                                                                            | `observed_at` and the candidate are retained; busy is not treated as played; the temporary reservation can be retried, and a permanent claim waits only for a real played/local played cursor suppression                                                                                                                                                                      |
| QR-INT-32 | HoverCard closes and reopens                                                                                                                  | The original Coordinator scheduling time is reused; status may correct immediately, but opportunity is not called again before `next_try_at`                                                                                                                                                                                                                                   |
| QR-INT-33 | Recovery after an opportunity network/dependency error                                                                                        | Retry after a fixed 5 minutes reusing the failed request's idempotency key; after a definite business response the next round generates a new key                                                                                                                                                                                                                              |
| QR-INT-34 | opportunity returns 429                                                                                                                       | opportunity is not requested again within 10 minutes; status polling is unaffected                                                                                                                                                                                                                                                                                             |
| QR-INT-35 | Log out and log in again with the same provider/scope                                                                                         | `auth_session_seq` isolates the old Coordinator, and the new session immediately runs its own first correction                                                                                                                                                                                                                                                                 |
| QR-INT-36 | opportunity authentication, business rejection, or protocol error                                                                             | opportunity is not requested again within 10 minutes; after cooldown a new idempotency key is used, and status polling is unaffected                                                                                                                                                                                                                                           |
| QR-INT-37 | HoverCard unmounts and remounts before the old entry's refresh completes                                                                      | The new entry immediately reuses the shared in-flight/cache to complete its own state projection, without waiting for the next 5-minute tick and without adding an opportunity request                                                                                                                                                                                         |
| QR-INT-38 | After redeeming one, quota remaining is 100% and the same type still has remaining opportunities                                              | The three entries continue to show that type's entry and remaining count (including the case where only 1 remains), and the "Reset" button stays clickable; they hide only after opportunities are exhausted or all expired                                                                                                                                                    |
| QR-INT-39 | Same type has multiple opportunities; redeem one in the dialog without closing it                                                             | The row immediately shows the remaining count and next countdown (no "0m 0s"), the title side shows a clickable "Reset", and the badge counts the remaining; clicking again really sends `/use` and completes redemption, and after opportunities are exhausted the row collapses                                                                                              |
| QR-INT-40 | Redeem again from COMPLETED(N remaining); after `/use`, status still returns the previous card's `used_at` (including unread not yet cleared) | Stay in processing without playing success feedback; complete only after reading a new `used_at` and show the remaining count from the new snapshot; if none of 4 reconciliations sees a new `used_at`, go through failure recovery without silent success                                                                                                                     |
| QR-INT-41 | That type's opportunity becomes invalid on the confirmation page and later reappears                                                          | Invalidation returns to the list immediately; after the opportunity recovers it stays on the list without sending `/use`; the row "Reset" must be clicked again to enter the confirmation page and redo the 500ms anti-click-through (E2E: QR-E2E-16)                                                                                                                          |

Verification record (2026-09-28, QR-INT-39): new unit tests for lib / hook / dialog / title-side actions plus existing related unit tests total 18 files and 429 tests passing. macOS Electron ran the full `coding-plan-team-usage.test.ts` file with 26 tests passing, no skips and no retries (including the new QR-E2E-14 and QR-E2E-03 after the dialog-state helper adjustment), run record `desktop-e2e-20260928035551264-p84306-4690b59ecaa7b158`. typecheck (including the e2e tsconfig), lint (0 errors; 62 existing warnings not on changed lines), and `architecture:check --changed` pass; Windows/Linux and real mobile devices were not run.

Verification record (2026-09-30, QR-INT-40): lib added lagging-snapshot cases, and hook added "read lagging twice (unread not cleared / cleared)" and "all 4 reconciliations lagging go through failure recovery" cases; 4 failed before the fix and 45 lib + hook tests pass after; 156 tests in 12 reset-related UI test files pass. macOS Electron added QR-E2E-15 (mock `/use` result visible in status only after a 600ms delay): it failed before the fix, with the five-hour row stuck at "expires in 1h 59m / Reset" clickable; after the fix the full `coding-plan-team-usage.test.ts` file passes 27 tests with no skips and no retries, run record `desktop-e2e-20260930-032927-012`. typecheck, lint (0 errors), and `architecture:check --changed` pass; Windows/Linux and real mobile devices were not run.

Verification record (2026-10-29, QR-INT-27 / QR-INT-41): QR-E2E-16 was added (mock `weekToggle` switches WEEK opportunity visibility, triggering a status refetch through visibilitychange): it failed before the fix, with the dialog automatically jumping back to the weekly quota confirmation page after WEEK recovered; after the fix, macOS Electron ran QR-E2E-03/14/15/16, 4 tests passing, run record `desktop-e2e-20261029123054115-p68343-102636a77ba4028c`. Windows/Linux and real mobile devices were not run.

## Integration Risks

1. Backend status has no processing field; the Composer trigger's "Resetting" is a purely frontend synthesized feel (about 1 second) and does not represent a real server processing phase; business judgment and quota correction still depend only on the server `used_at`.
2. `/opportunity` is "trigger a server judgment", not a client application or local judgment; if the backend later changes to scheduled proactive granting, that trigger call needs to be deleted in sync.
3. `history/read` is a cursor shared across all of the user's scopes; reporting from any entry simultaneously clears unread in other scopes, which is part of the current backend contract.
4. If the test environment's CORS does not allow headers such as `X-Account-Authorization`, the Web side fails; Desktop host direct connections are not subject to browser CORS limits.

## Composer Reminders Under the Settings Overlay

- When a settings tab is open, the workspace stays mounted, but its Portal reminders must not penetrate the settings page. First-opportunity, near-expiry, and reset-state Tooltips share the workspace visibility threshold.
- During settings, the Composer reminder's outside-click read listener is paused; hidden does not mean read, and after returning to the workspace, display is decided by the current valid opportunities and original read state. The settings page's own opportunity Badge/Dialog is unaffected.
- Reason: the workspace's opacity/inert does not apply to a Tooltip Portal mounted on body, and the original display condition checked only business state. The same active-settings-tab determination as Root is reused, without changing service requests, reset execution, desktop continuous, or mobile replayable paths.
- Regression: extend QR-E2E-09/10 — after a first/near-expiry reminder appears, switch to settings, click settings content, and return to the workspace; verify the popover disappears in settings without being wrongly marked read. Unit tests cover an opportunity first arriving during settings, layer switching without unmount, and read-listener recovery.

Verification record (2026-09-11): two new component regressions failed first and then passed; 19 related unit tests pass. macOS Electron QR-E2E-09/10 both pass with no skips, run record `desktop-e2e-20260911-042939-508`, using real settings navigation state to verify Portal disappearance, settings clicks not misreading, and return recovery. typecheck, typecheck:e2e, and lint pass (44 existing warnings); Windows/Linux and real mobile devices were not run, and this change does not claim coverage of the whole quota flow.
