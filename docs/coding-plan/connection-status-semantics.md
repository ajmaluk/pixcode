# Coding Plan Connection Status Semantics (Personal Plan "Not connected" Regression)

> Later ruling: this document retains the original branch's design and review history; "failed to load → sign in again" and §7.2's candidate options are superseded by [Provider Refactor Todo114](../working-memory/provider-refactor/steps/todo-114-account-status-sync-and-key-retry.md) (upstream's original Todo105). The current approach completes the sync protocol per that Todo, unifies both families' missing-Key classification, and reuses refresh retries.

> Status: spec (pending decision/implementation)
> Date: 2026-09-10
> Related: `docs/coding-plan/zai-account-provider-team-plan-symmetry.md`, `packages/services/src/model-provider/codingPlanProviderAvailability.ts`, `packages/provider/src/account-provider-state.ts`, `packages/ui/src/settings/model-provider-section/providerFamilyConnectionVisibility.ts`

## 1. Problem

**When signed in and the server explicitly answers "this account has no personal Coding Plan subscription", the settings personal-plan card shows "Not connected + Connect button", when it should show "Not subscribed; subscribe to enable + Subscribe button".**

Measured evidence (2026-09-10, production account `63821741092061425`):

- `GET https://account-provider.cn/api/biz/subscription/list` → `{"code":200,"success":true,"data":[]}`
- `GET https://account-provider.cn/api/monitor/usage/quota/limit` → `{"code":500,"msg":"The current user does not existcoding plan"}`
- `account-providerUsageQuotaMapper.ts:98` `isNoPlanMessage()` hits `"does not existcoding plan"` → `unavailableReason: "no_plan"`

The same account's team plan (`org-64faf` quota `code:200`) and Start Plan (billing/balance has an active plan) both work normally, so the phenomenon appears as "only the personal plan shows not connected".

## 2. Regression localization: behavior comparison across the rebase

Boundary: 2026-09-10 16:43 `pull origin staging` (`790884b1ce` → `fa70e89683`), bringing in `codex/provider-refactor-m2` (`90b2cf83ceb` 2026-08-20, `524f1ba2e5d` 2026-09-07). The pre-rebase base `790884b1ce` contains neither commit.

### 2.1 Why the old implementation was correct

`git show 790884b1ce:.../providerFamilyConnectionVisibility.ts` (old `resolveCodingPlanEntitlementState`) judgment order:

```
if (!hasCodingPlanProvider && loading)      → checking
if (!hasCodingPlanProvider)                 → disconnected      ← criterion = whether a local provider is configured
if (zai && !apiKey)                         → disconnected
if (snapshot.unavailableReason === "no_plan") → notPurchased     ★ key branch
if (snapshot.unavailableReason === "not_configured") → disconnected
if (snapshot.unavailableReason === "unavailable")    → unavailable
if (currentSubscription / snapshot.quota)   → purchased
default                                     → notPurchased
```

The old `useCodingPlanEntitlements.ts` query switch looked only at **whether a local provider exists**:

```ts
account-providerCodingPlanQueryEnabled =
  Boolean(account-providerProviderFingerprint) || Boolean(account-providerProvider && account-providerTeamPlanContext);
```

That is, "a local provider exists (including derived keys) → query the entitlement snapshot", regardless of account entitlement → the personal card received `no_plan` → **`notPurchased` ("Not subscribed; subscribe to enable" + Subscribe button)**.

**Conclusion: under the old implementation, this account's personal card would show "Not subscribed", and the user's observation that "it worked before the rebase" holds.**

### 2.2 Why the new implementation became "Not connected"

```
packages/services  validateSubscriptionListAvailability()
        → { kind:"unavailable", reason:"coding_plan_not_entitled" }   (reason vocabulary at this layer)
        ▼
  accountProviderConnectionResolver.ts:189  connections.push({ status: availability.kind })   ✗ reason lost
        ▼
packages/provider  account-provider-resolution.ts:63   states[id] = { availability, entitled }  ✗ no reason
        ▼
packages/ui  resolveAccountProviderInspectionAccess()  accountProviderAccess.ts:48
        if (provider.accountState?.availability === "unavailable") return null;   ✗ no longer issues entitlement queries
        ▼
  resolveCodingPlanEntitlementState()
        const canInspect = accountEntitled || accountAvailability === "pending";
        if (!canInspect) → status:"disconnected"     ✗ short-circuit, never reaching notPurchased
```

Runtime comparison (same log):

| Period | Instance code                          | Personal-scope entitlement query count |
| ------ | -------------------------------------- | -------------------------------------- |
| 15:00  | Before rebase                          | 33                                     |
| 16:00  | Old code before 16:43                  | 17                                     |
| 17:00  | After rebase (17:17 / 17:25 instances) | **0**                                  |

The new implementation never even retrieves the "server says no plan" fact, converging directly from the Account Overlay's `entitled=false` to "Not connected".

### 2.3 Net conclusion

- **Account switching** explains "why this card currently has no entitlement" (the personal plan sits on a test account);
- **The rebase's provider-refactor** explains "why no entitlement renders as not connected" — the old `snapshot.no_plan → notPurchased` path was replaced by the new architecture's `canInspect` short-circuit, with `unavailableReason` lost across layers.

## 3. Target semantics

Existing branches for `accountAvailability === "pending"` and `accountEntitled === true` stay unchanged; only the "signed in but the server explicitly has no subscription" tier is restored:

| accountEntitled | availability             | Reason                        | Card state                                   | Copy                                | Primary button     |
| --------------- | ------------------------ | ----------------------------- | -------------------------------------------- | ----------------------------------- | ------------------ |
| true            | available                | —                             | Per snapshot                                 | Current                             | Current            |
| false           | pending                  | —                             | Per snapshot (viewable while pending effect) | Current                             | Current            |
| false           | unavailable              | Explicitly no entitlement     | **notPurchased**                             | Not subscribed; subscribe to enable | **Subscribe**      |
| false           | unavailable              | Credential failure            | unavailable                                  | Failed to load                      | Sign in again      |
| false           | unavailable              | Not signed in / not connected | disconnected                                 | Not connected                       | Connect {provider} |
| false           | unknown / reason missing | —                             | disconnected (current, backward compatible)  | Not connected                       | Connect {provider} |

**Boundaries (must stay unchanged)**:

- **Start Plan does not participate**: it presents claim/paid cards through `disconnected` (`StatusCards.tsx` `disconnectedStartPlanPricingVisible`), and `notPurchased` in `buildVisibleFamilyConnectionItems` means "explicitly no entitlement → hide the entry" (`packages/ui/test/providerFamilyConnectionVisibility.test.ts` already locks this).
- **Team Plan does not participate**: team cards assemble from team entitlement snapshots via `buildTeamPlanItems` with their own copy ("Team plan not assigned", etc.), never passing through this split.

## 4. Candidate options (pending decision)

### Option A: restore the old signal (snapshot `no_plan`)

Relax `resolveAccountProviderInspectionAccess`'s interception of `availability === "unavailable"` so personal providers can still retrieve snapshots; `resolveCodingPlanEntitlementState` on `!canInspect` with `snapshot.unavailableReason === "no_plan"` → `notPurchased`.

- Pros: behavior matches pre-rebase, changes concentrate in the UI layer, no cross-package contract changes.
- Cons: reintroduces one entitlement query for "unavailable" providers (as the old implementation did); the same problem gains two authorities (availability's `not_entitled` and quota's `no_plan`), prone to future drift.

### Option B: pass through availability reasons (recommended)

1. `packages/provider`: `AccountProviderState` / `AccountProviderConnectionResult(unavailable)` gain optional `unavailableReason` (`not-authenticated` / `not-connected` / `credential-failed` / `not-entitled`); `unknown` reuses the previous State under the same rules as `availability`; enters Account State only, never Provider Config.
2. `packages/services`: `accountProviderConnectionResolver` maps `CodingPlanUnavailableReason` to that union.
3. `packages/ui`: `useModelProviderNavigation` passes through `accountState.unavailableReason`, splitting per §3; effective only for **individual** providers; missing reasons keep current behavior (backward compatible).

- Pros: single authority (the Account Overlay already computed `not_entitled`), no extra requests, direction aligned with provider-refactor.
- Cons: cross-three-package contract changes requiring added unit tests/e2e.

## 5. Testing requirements (executed "tests first")

- Unit test `packages/ui/test/providerFamilyConnectionVisibility.test.ts`: four reason branches; missing reasons fall back to `disconnected`; Start Plan with "explicitly no entitlement" keeps unchanged behavior (regression guard).
- Unit test `packages/services/test/accountProviderConnectionResolver.test.ts`: reason mapping and State pass-through; `unknown` reuses previous reasons.
- e2e: see §8's gap notes.

## 6. Impact and risks

- Option B's additive optional fields leave `available` / `entitled` judgments and model availability unaffected;
- Personal cards moving from `disconnected` to `notPurchased`: entry visibility is unaffected (hide rules apply only to Start Plan), and the "Subscribe" button (`buyAction`) already exists;
- Confirm Host↔Renderer `accountState` has no schema trimming;
- This semantic layer is shared by desktop and mobile remote control, with no `continuous` / `replayable` differences.

## 7. Out of scope (adjacent defects, handled separately)

### 7.1 Team quota swallowing business 500s as unassigned

`validateTeamPlanQuotaAvailability` on HTTP 200 + envelope `code:500, success:false` takes `hasQuotaData=false → coding_plan_not_entitled` as a definite state and writes the 24h entry cache (`codingPlanProviderAvailability.ts:381-392`). It should classify as `unknown` (no cache write). This account's `org-272fbf` project measured 11 `code:500`s on 2026-09-10.

### 7.2 Asymmetry between the two account provider families' "missing derived key" reasons (decided not to change this time, pending product confirmation)

**Trigger**: signed into the zai family (`providerFamilyDomain` resolves to zai) **and** account-level derived keys are empty (no plan to derive from, or derivation failed).

| Account state                                     | account-provider reason                                                               | zai-family reason                                                                | Display after this change                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------- |
| Not signed in                                     | `not_connected` (resolver early exit, `accountProviderConnectionResolver.ts:111-120`) | Same (same early-exit branch)                                                    | Both "Not connected", no fork               |
| Signed in + empty derived key                     | `not_connected` (call-site constant)                                                  | `auth_failed` (`resolveMissingPixCodeApiKeyReason` judges on user_info presence) | Not connected vs **Failed to load**, forked |
| Signed in + key present + empty subscription list | `not_entitled`                                                                        | `not_entitled`                                                                   | Both "Not subscribed", this fix point       |

**Root cause**: in `codingPlanProviderAvailability.ts:140-154`, the zai family passes dynamic judgment while account-provider passes a constant; `resolveMissingPixCodeApiKeyReason` (same file :657-662) also reports "no derived key" as `auth_failed`, reusing the "credentials rejected by the server" semantics.

**Fixes (not executed)**:

- A: `return userInfo ? "coding_plan_not_connected" : "coding_plan_not_authenticated"` — one-line alignment, reserving `auth_failed` for `classifyAvailabilityError`'s true 401/403;
- B: with missing keys, query `subscription/list` with the OAuth access token, bringing that state into "Not subscribed" too (requires backend confirmation that the API accepts OAuth tokens).

**Why "invisible when signed out" cannot justify not changing**: `shouldShowCodingPlanForProviderFamilyDomain` (`useModelProviderNavigation.ts:307-312`) returns true for both families when `providerFamilyDomain` is empty (both cards display), filtering by family only after the domain settles; and settled domains never reset on sign-out. The fork's audience is therefore zai-domain users in "signed in + empty derived key" states.

**This decision**: do not change (keep the zai family's new "Failed to load" copy in that state); if later judged that this copy change should not be introduced, the minimal convergence is removing the UI-side `credential-failed → unavailable` branch so it falls back to `disconnected` (equal to pre-change behavior), leaving this MR's net effect as only "no subscription → Not subscribed".

### 7.3 Other pending confirmations (from the 2026-09-10 review)

- After personal cards become `notPurchased`, `canDisconnectProvider` flips from false to true (`StatusCards.tsx:255/392/515`, `Detail.tsx:728`), exposing disconnect entries in "Not subscribed" states; product confirmation needed on whether that is wanted.
- `unavailableReason` enters `states`, while `packages/provider/src/sources.ts:61`'s revision = `hash([..., providers, states])`, so pure display-reason changes also advance Account snapshot revisions and trigger registry resync; confirm acceptability.
- `packages/provider/test/account-provider-resolution.test.ts` does not cover the new State projection logic (reason distribution / `unknown` reuse / no false carry when upper layers lack reasons).

## 8. Implementation status and e2e gaps (2026-09-10)

**Implemented** (branch `fix/coding-plan-not-purchased-status`, base `origin/staging`):

- `packages/provider`: `AccountProviderState` / `AccountProviderConnectionResult` gain `unavailableReason`, with `unknown` reusing the previous round;
- `packages/services`: `CodingPlanUnavailableReason` exports and maps to account-domain reasons, published with connection results;
- `packages/shared`: new `isIndividualCodingPlanModelProviderId`;
- `packages/ui`: `resolveCodingPlanEntitlementState` splits by `unavailable + not-entitled → notPurchased` and `credential-failed → unavailable`, personal plans only;
- Unit tests: 7 new UI case groups, 2 new services case groups, 50 tests passing total (including existing Start/Team semantic regression guards).

**Validation results**: `pnpm lint` 0 errors; `pnpm typecheck` has an **error set identical to the pre-change baseline** (all 91 are the branch's existing built-in package dist declaration staleness, unrelated to this change).

**e2e incomplete (must not be falsely reported as verified)**, because current desktop E2E infrastructure cannot express the "signed in + no personal plan" state:

- The upgrade mock can provide that data (empty `subscription/list` + quota returning `The current user does not existcoding plan`), but under that mock scenario the settings page **does not render the family connection-mode selector** (measured nav has only `preset:account:pixcode-start-plan` and two custom providers, with `model-provider-connection-mode-trigger` count 0), so the personal-plan card is unreachable;
- The team mock has only `personalOnly` / `teamOnly` / `both` scenarios, all containing plans, unable to express "no plan";
- Related existing e2e already broke from provider-refactor id changes: `coding-plan-upgrade-personal-sold-out` (and cases using the same `preset:builtin:account-provider`) fail locally at `model-provider-nav-item-preset:builtin:account-provider: missing`.

**Landing suggestion**: add a `personalNone` scenario to the team mock (or make upgrade-mock scenarios render family root cards), then add one settings-page case following `provider-family-responsive.test.ts`'s `visible()` pattern (navigation has hidden copies; visible elements must be operated); separately fix the broken coding-plan e2e test ids.
