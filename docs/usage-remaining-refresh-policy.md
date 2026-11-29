# Usage Remaining Refresh Policy

Date: 2026-06-13 (updated 2026-08-14 to on-demand access refresh)

## Background

The footer plan badge, the Coding Plan remaining quota in the input-box context panel, and the Start Plan balance all come from `useUsageEntitlement`. These data affect whether the user judges they can still start a task, so a unified refresh policy is needed to avoid inconsistent refresh timing across entry points and to avoid amplifying quota / billing requests when multiple components mount at the same time.

## Policy

- Remaining usage is unified as "cache first + correction on user access": the conversation Context triggers on hover/open, and the model-provider plan card and the Usage page Coding Plan tab trigger on open. The sidebar footer plan badge is a resident entry point and triggers the same access probe when visible/mounted, without depending on the user first visiting another entry point to warm it up.
- All three entry points immediately echo the cached snapshot for the same account/plan scope on the first frame; background correction does not block panel display; loading is shown only when there is no cache.
- Automatic access refresh shares a 1-minute freshness window keyed by `usageStatsService + providerId + organizationId + projectId + provider credential fingerprint`. If any entry point has just requested, repeated hovering or opening other entry points within 1 minute does not repeat the request.
- Usage refresh must execute according to the entitlement scheduling state:
  - `unknown` / `active` / `none` / `unavailable` all allow user-access-triggered correction, subject to the shared 1-minute freshness window.
  - Manual user refresh, login/token/provider fingerprint changes, and successful purchases may force-bypass the freshness window to re-probe `none` or `unavailable`.
- When the same brand account has both Coding Plan and Start Plan entry points, entitlement scheduling must be mutually exclusive:
  - As long as a Coding Plan provider is configured, query Coding Plan first.
  - When Coding Plan already has quota / subscription / remaining, handle only Coding Plan and no longer query or display the same brand's Start Plan balance.
  - Only when no Coding Plan provider is configured, or the server explicitly returns `no_plan`, may the same brand's Start Plan serve as the fallback entry point.
  - Coding Plan querying, network errors, token expiry, or the `unavailable` state must not degrade to Start Plan, avoiding misjudging "temporarily unavailable" as "no Coding entitlement".
- Remaining usage is no longer refreshed because a task starts, completes, fails, or stops, and the 5-minute / idle-30-minute polling and the `nextResetTime` timer no longer run.
- Each time Context transitions from closed to open it calls `reason=access`, `silent=true`; repeated hovering must not reset or extend the panel display, and only the shared freshness window decides whether to send a request.
- The model-provider plan card, the Usage page Coding Plan tab, and the sidebar footer call the same `reason=access`, `silent=true` when opened/visible; Usage trend data also uses the 1-minute access freshness window under the same scope.
- Manual user refresh, successful login, token/provider fingerprint changes, and successful purchases can re-probe the `none` state; these explicit actions handle scenarios where the user has just purchased or the login state has just recovered.
- Backoff after request failure: 30 seconds, 60 seconds, 120 seconds, 300 seconds, reset to zero on success.
- The same service instance, the same provider request parameters, and the same provider fingerprint share one latest snapshot; after any entry point refreshes successfully, other mounted entry points display in sync.
- Identical requests at the same moment continue to reuse the in-flight Promise, avoiding concurrent duplicate requests.

## Boundaries

- The Coding Plan Usage panel's quota is core data: a quota network failure errors the whole panel; activity / usage-detail / model-performance-day are optional data planes, and a single network/HTTP failure only clears the corresponding region and logs a warn at the service layer, without bringing down the whole panel. An HTTP 200 with a failed business envelope (such as token expired) still throws overall, avoiding disguising an authentication error as empty usage.
- `nextResetTime` indicates the quota reset time, not the data generation time.
- `UsageEntitlementSnapshot.generatedAt` indicates the time the local snapshot was generated.
- A cached `no_plan` can be used to stop automatic, polling, and task-lifecycle refreshes, but must not permanently block re-probing after manual refresh, login/token/provider fingerprint changes, or successful purchases.
- The Usage page Coding chart's open-time automatic refresh is limited by the 1-minute access freshness window; a user clicking refresh still force-fetches.
- Both desktop and Web trigger service-layer dependency injection through UI hooks and do not directly access local files or credentials.
- Desktop `desktop-continuous` and mobile `web-remote-replayable` are both triggered only by user access in their own renderer. Quota state remains in the UI / shared host service; it does not sink into the relay or desktop main, and does not change either side's stream recovery boundary.
