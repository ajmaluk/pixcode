# Coding Plan Context Panel Display Specification

## Background

The input area context panel aggregates lightweight status for Context window, Coding Plan, and Start Plan. This is a narrow floating layer and does not carry complete usage details.

## V4 Input Area Display Boundaries

- The V4 composer context circle uses the same `ChatContextUsage` display component as the old input bar; the hover panel needs to aggregate current context capacity, Coding Plan remaining quota, Start Plan today's balance, and cache hit rate simultaneously.
- Before the first model request completes, the panel may show `0 / current model context capacity`. This value is derived by the UI only from current effective model metadata to help users confirm model capacity; it must not be written back to session usage authoritative state.
- After the first model request completes, the panel uses the v4 session snapshot/delta's `usage.contextWindow` as context capacity authority. `usedTokens` and `maxTokens` come from Agent runtime projection, with cache hit rate and breakdown also projected with `usage.contextWindow`.
- Cache hit rate shows only the main session rounds' cumulative hit rate; sidecar requests such as titles, compaction, prompt enhance, and target completion, even with usage or contextWindow, must not overwrite the input bar context meter.
- On cold-start recovery, transcript synthetic historical events and usage seeds share Registry capacity queried precisely by recovered model identity. Missing thinking tiers do not block metadata queries; without a corresponding model/effective capacity, project contextWindow=null, internally retaining real historical usage without fabricating a 200k denominator. Final water levels come from runtime / persisted messages (including Compact boundaries) and cannot overwrite new events during recovery.

## V4 State Chain

```text
ModelComplete(main_turn)
  -> Agent runtime payload: usage + cacheHit + contextUsageBreakdown
  -> ProductProjection usage.contextWindow
  -> v4 snapshot / delta
  -> V4ComposerToolbar
  -> ChatContextUsage hover panel

Renderer modelProviders / settings / entitlements
  -> current Coding Plan or Start Plan source
  -> ChatContextUsage quota sections
```

- Desktop continuous and Web remote replayable both consume only the same v4 session snapshot/delta; desktop main and external relay hold no context, quota, cache, or breakdown business state.
- Mobile `/remote` reuses existing hosts/sessions through shared-host attachment, reading only replayable snapshot/delta on recovery, without starting independent runtimes or independent quota query authorities for context panels.
- Account provider Team Plan reuses the account provider Coding Plan provider id, but quotas bind to team project sources. If the input area's current connection method is Team Plan, it must show corresponding team project quotas by sourceId, without falling back to personal Coding Plan quotas.

## Start Plan Today's Balance

- Start Plan's `Today's balance` uses the same `UsageEntitlementSnapshot` as the settings page Plan Card.
- Remaining percentages and progress bars use `quota.limits[].remaining / quota.limits[].number`, where `remaining` comes from backend `remaining_units`.
- Balance progress bar width transitions match Coding Plan quota bars: `transition-[width] 500ms ease-out`, retaining `motion-reduce:transition-none` accessibility degradation.
- The settings page Plan Card's `Today's balance` title shows plan expiry time on the right, sourced from `snapshot.subscription.details[0].expireTime`; this time expresses only plan expiry dates and does not participate in quota calculation.
- Settings page Plan Card balance mini-cards display in order "model name, remaining percentage + renew time, progress bar, remaining/total", with bottom remaining/total using full thousand-separator numbers without K/M abbreviations; input area context panels retain only percentages, renew times, and progress bars, without showing plan expiry times.
- `available_units` represents only currently available amounts after deducting in-progress reservations and is not used for `Today's balance` remaining display.

### Context Hover Refresh and Loading (Start Plan and Coding Plan Symmetric)

- Start Plan and Coding Plan connection methods are mutually exclusive; silent access refresh entries opened by context hover must cover both segments: `codingPlanUsageRemaining.onAccess ?? startPlanBalance.onAccess`, triggering `refreshCodingPlanEntitlements({ silent: true, reason: "access" })` when either exists. Start Plan must not rely only on passive sync after settings page/sidebar refreshes.
- Silent refreshes with cached snapshots do not set entitlement.loading to true; Start Plan title spinner determination is `loading || refreshing`, where `refreshing` follows this hover-triggered promise (seq anti-crossing), consistent with Coding Plan segment header refresh icon semantics.
- When `onAccess` exists, retain the context trigger even without snapshots yet, ensuring first hover can initiate the first balance request (aligning with Coding Plan segment `onAccess && entitlements.length > 0` fallback semantics).
- The 60-second access shared window and in-flight merging apply equally to Start Plan; repeated hovers must not amplify billing/balance request volumes.

## 5-Hour Quota Reset Time

- Coding Plan 5-hour quotas in context panels show only reset times, not dates.
- Even when reset times are not today, keep showing only `HH:mm`.
- Date dimensions are left to Usage pages and more complete usage panels, avoiding context panels becoming crowded in three-column quota layouts.
- Weekly quotas and monthly tool quotas still display by date.

## Start Plan Shared Balance Snapshot (2026-09-17)

Account availability checks and usage queries share `zaiStartPlanBilling`, isolated by ApiClient, credentials, and URL.
Within 1 second after requests are sent, reuse the same complete response (failures also reused); incomplete requests continue merging.
Queries after successful purchase/claim explicitly invalidate corresponding records; old request completions cannot overwrite new records.

```text
Account check -+
               +- balance single read owner - request/1-second snapshot - plans + balances
Usage query ---+                              +- account availability
                                              +- page plans and usage
```

Desktop and mobile share Host services; continuous/replayable session boundaries are unchanged.
Transport failures such as 429 must retain errors and trigger frontend backoff; confirmed subscriptions for the same identity are retained on refresh failure, showing refresh failure.
Without historical results, Start Plan still uses its own title and offers retry, without showing duplicate error cards or requiring re-login.
Acceptance: sequential/concurrent calls send only one request, refreshable after one second; credential isolation; failure reuse; re-query after invalidation; failures do not overwrite confirmed subscriptions.

## Reusing Snapshots When Purchase Entry Refresh Fails

Purchase entries determine whether complete usable data exists, without negating historical successful results due to the latest refresh error.
Authenticated snapshots for Personal/Start and successfully confirmed `no_plan` remain usable; only without valid snapshots are loading or retry shown.
Team results are isolated by family, login identity, and business credentials; after Provider view updates, re-verify credentials; same-source refresh failures retain successful results (including empty lists), while successful empty-list returns overwrite old plans.
Identity changes immediately stop using old results, and expired async requests must not write back. Errors continue recording in logs and original entitlement states.

```text
Personal/Start entitlement hook - valid snapshot -+
                                                    +- purchase entry: complete data ready, missing data loading/error
Team query -> entry hook single owner --------------+
           success: replace; failure: retain same identity; identity change: invalidate
```

Acceptance covers first failure, refreshing/failure with snapshots present, no_plan, team empty results, credential changes, and account switching.
Desktop and mobile share this hook, without changing service or session recovery protocols.

### Purchase Refresh and Old Request Ordering

Shared entitlement policies hold request generations by service instance and freshness identity. Purchase/claim refreshes first advance generations, then request services and invalidate balance caches. Old-generation successes and failures must not update components, shared snapshots, persistent caches, or backoff states; new-generation ordinary requests must not reuse old-generation in-flight requests. Different identities do not affect each other. Desktop and mobile use the same hook rules, without changing remote-control recovery boundaries.

```mermaid
sequenceDiagram
    participant A as Component A
    participant S as Shared Entitlement Policy
    participant B as Component B
    A->>S: ordinary request (generation 0)
    B->>S: purchase refresh (advance to generation 1)
    S-->>B: generation 1 new result, broadcast and cache
    S-->>A: generation 0 late result/error, discard
```

Acceptance: two hooks share an identity; after purchase results return first, old no_plan or old failures cannot overwrite new results; another identity's pending requests still take effect normally; ordinary refreshes after purchase do not reuse pre-purchase requests.
