# Coding Plan Quota Reset Branch Review and Integration Record

> Branch: `codex/feat-quota-reset-ui` (base `staging`)
> Review date: 2026-08-12 | Reviewers: team members + PixCode agent
> Status: **Branch review record** (updated with integration and fix progress)

## 0. Scope and Method

- Full diff: 30+ files, +4798/-58 (services / shared / ui / tests / spec)
- Method: layered diff close reading + full core source file verification + historical commit tracing (`git log -S`) + live run verification
  (provider/hook/lib/component tests 29+52 cases, `pnpm typecheck`, `pnpm lint`)
- Automated verification conclusion: branch-related tests all green, typecheck passed, changed files lint 0 warnings 0 errors

## 1. Architecture Snapshot (Current Implementation)

```text
UI components (packages/ui/components/coding-plan-quota-reset/*)
  └─ useCodingPlanQuotaResetUi (hook, 60s polling + inflight deduplication + 1.5s cache)
       ├─ zustand in-window shared (codingPlanQuotaResetUiBySource, no broadcast no persistence)
       ├─ lib/codingPlanQuotaResetUi (state machine pure functions available/processing/completed)
       └─ IUsageStatsService ── account providerUsageQuotaProvider
            ├─ Authorization: pixcode JWT (credentials["pixcodejwttoken"])
            ├─ X-Account-Authorization: MaaS login-state JWT (credentials["oauth:account-provider:access_token"])
            ├─ TEAM scope: Account-Organization / Account-Project
            └─ GET /status  POST /opportunity  POST /use  POST /history/read
                   base: /api/v1/coding-plan/reset  (snake_case envelope, Unix milliseconds)
```

## 2. Integration Contract Change Record (Chronological)

| Date  | Change                                                                                                                                                         | Commit       | Description                                                                                                                                                          |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 08-12 | `X-Account-Authorization` changed from Coding Plan API key to **MaaS login-state JWT** (`oauth:account-provider:access_token`, passed directly without Bearer) | `6a06e7e8dd` | Backend identifies users by JWT; provider parsing retains only "confirm Coding Plan configured + derive Team scope" purposes; Team no longer copies project API keys |
| 08-12 | Envelope business error messages append ` (x-request-id:xxx)`                                                                                                  | `3cc99c4f69` | RPC FAIL logs and UI warns can reconcile with backend directly by request-id; prefix contract unchanged; without that header messages remain as-is                   |

## 3. Integration Runtime Observations (`~/.pixcode/v2/logs/2026-08-12.log`)

- 500+ `[coding-plan-reset] status refresh failed` that day, **not one success**.
- Error evolution: `account-provider_coding_plan_api_key_required` (11-13h, key not ready) -> 2007 (main) + 3101/429/pixcode_jwt_required mixed.
- **After JWT fix (16:07 bundle / 16:14 process), 2007 persisted** (41 entries, including latest 16:26:28.680),
  with 0 `maas_jwt_required` (guard not triggered) => requests were sent with MaaS JWTs, **2007 is a backend -> MAAS chain issue**, pending backend investigation by request-id.
- 429 occurred 11 times: with four-interface rate limiting, 60s polling should not trigger it; suspected multi-entry/multi-tab concurrent replay, low frequency, not blocking for now.

## 4. Static Review Issue List

### ✅ Fixed This Round (1)

1. **Spec-implementation divergence** — fixed
   `docs/coding-plan-quota-reset-ui.md` now reflects current facts: the UI maintains no `nextTryAt` or bare-429 local cooldown;
   without opportunities, the next 60-second visible poll re-determines. Services retain `nextTryAt` mapping as interface contract and integration observability fields.

### 🟡 Recommended Fixes (4)

2. **Use accepted but unconfirmed after 2.5s -> false "reset failed" report** — `useCodingPlanQuotaResetUi.ts:653-676`
   Backend already redeemed, only status confirmation timed out yet takes the failure branch (toast + restore available), then 60s polling completes again.
   Recommend distinguishing `useAccepted` branch copy/duration from failure branches.
3. **Optimistic 100% override dwell depends on `onEntitlementRefresh`** — `codingPlanQuotaResetUi.ts:272-284`
   `quotaOverridePending` clears only on refresh success; when callers pass no callback or refresh chains fail,
   quota cards continuously override to 100% remaining during completed (fake data). All mount entries' wiring needs verification.
4. **Unread old history "late completed"** — product semantics confirmation item
   `has_unread_history` does not distinguish seconds-ago/overnight; overnight first mounts still enter completed (hint + brief 100% override),
   while lib's existing bugfix only guards pure old history with `has_unread_history=false`.
5. **Bare-429 cooldown fallback wholly removed client-side** (`a80ef94c6d`) — needs written backend confirmation:
   client retrying /opportunity every 60s with new idempotency keys is accepted by the backend (timeout duplicate-issuance quota risk borne by backend).

### 🔵 Optional Optimizations

6. `buildTypeController` rebuilds objects per render (`useCodingPlanQuotaResetUi.ts:686-705`) — current consumers only destructure fields, harmless; recommend useMemo or comment conventions.
7. Confetti `zIndex:"100"` hard-coded (`codingPlanQuotaResetConfetti.ts:30`) — not tokenized per DESIGN.md layers.
8. `formatCountdown` `locale === "zh-CN"` hard-coded (`CodingPlanQuotaResetOpportunity.tsx:16`).
9. Hook 700 lines + `eslint-disable max-lines`; recommend adding 1 regression test for "polling uninterrupted after 429/3301, terminal states correct".
10. At coupon expiry instants, clicking use within the 60s window between local clocks and next status filtering is rejected by MAAS (2007 toast).

### Checks Passed

- Tests/typecheck/lint all green; i18n en-US/zh-CN keys fully aligned; logging conventions compliant (UI->`@/logger.js`, services->`createServiceLogger`);
  DESIGN.md token compliant, confetti dual themes + `prefers-reduced-motion` defense;
  effects dependencies/cleanup complete, WeakMap caches leak-free, UUID three-level degradation correct;
  FIVE_HOUR/WEEK dual-type `ownsUnread` ownership logic correct; layer boundaries violation-free; commits follow Conventional Commits.

## 5. Residual Risk Projection After Interfaces Normalize (2026-08-12 Analysis)

The main flow loop holds; below are issues still potentially exposed when all interfaces are normal, already included in Section 4, listing only integration case priorities here:

| Priority | Case                                                          | Expected Verification Points                                                                                               |
| -------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| P0       | Click "Reset" -> immediately send message                     | Whether new quotas are immediately consumable after MAAS redemption (UI optimistic 100% vs real rate limiting consistency) |
| P0       | Use succeeds but status confirmation slow                     | Whether "failure toast then completed" contradictory feedback reproduces                                                   |
| P1       | Overnight unread history first mount                          | Whether completed determination and 100% override flicker match product expectations                                       |
| P1       | Dual windows simultaneously click "Reset" (2-coupon scenario) | Whether MAAS earliest-expiry redemption causes dual-coupon consumption, product semantics confirmation                     |
| P2       | Status near-expiry coupon click                               | Toast experience when use is rejected by MAAS at expiry instants                                                           |

## 6. Backend Alignment Legacy Issues

1. Manual/auto redemption sources: status interfaces cannot distinguish (MAAS queries carry no source, PixCode status does not read from MySQL ledgers).
   If products require source display distinction, the design is "query latest use ledger by scope + used_at exact equality matching + null fallback";
   backend says "hard to distinguish", pending continued advancement per true/false difficulty lists (see conversation records) or degradation to frontend local derivation.
2. 2007 localization: awaiting backend gateway log checks by 16:26:28.680 / `GET /status` / personal scope;
   after new commit `3cc99c4f69`, reconciliation can use x-request-ids in logs directly.
