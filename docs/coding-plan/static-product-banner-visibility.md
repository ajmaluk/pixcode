# Static plan configuration and purchase banner display

2026-09-14: Phase 1 only removes fallbacks and adds no Provider ID compatibility.

- The personal banner is decided by valid product prices of the current provider in codingPlanStaticProducts; during loading, with missing fields, key mismatch, request failure, or no valid price, it does not show. The existing display semantics of explicit sold-out are kept.
- The fixed personal 49-yuan and general team 598-yuan banners are deleted. The outer plan cards, login entry, and valid trial plans are kept.
- The team purchase banner must have a corresponding static catalog in codingPlanStaticTeamProducts; the realtime pricing catalog cannot substitute. Purchased-team status queries still use realtime pricing.
- The existing hook holds configuration state, and Detail only derives display; no cache, timer, or new API is introduced.
- Desktop and mobile Web, light/dark themes, and Chinese/English use the same display conditions; the continuous/replayable paths are unchanged.
- This phase matches existing providerIds exactly, does not modify server configuration, and adds no builtin/account aliases or migration.

```mermaid
flowchart LR
  A[Static plan configuration] --> B{Corresponding catalog and valid price}
  B -->|yes| C[Show the corresponding banner]
  B -->|no| D[Hide the banner, keep the outer card]
```

Verification: unit tests cover empty catalogs having no fixed prices, no configuration rendering no personal/team banners, and valid trial plans being kept; browser regression covers missing-configuration states on desktop/mobile and light/dark themes.

Browser case: `packages/ui/test/browser/manual-review/pending/coding-plan-no-fallback.test.mjs`. Prerequisite: not-logged-in PixCode Dev opens account provider model settings, with public configuration missing usable builtin/account product catalogs; run `node --test <case path>`, covering 390/1200 widths and light/dark themes, checking the login entry remains and personal/team banners and fixed prices are all absent. This case is a manual development-app regression and is not automatically promoted to CI.

## Phase 2: static configuration key compatibility

Compatibility exists only at the Service client/configs unpacking boundary, with personal and team catalogs both mapped by family. Prefer reading the own key builtin:{family}-coding-plan; only when that key does not exist, read account:{family}-individual-coding-plan; keys returned to the UI unify to the latter (the team catalog's existing contract is also the personal provider bucket). An explicit empty array takes priority; the two catalogs are not merged, and a new catalog does not resurrect products closed by the old catalog. Other namespaces are not compatible, and runtime Provider identity is unchanged. When neither key exists, the bucket is not created, continuing Phase 1's hide-banner rule.

Verification matrix: two configurations × two families × old-key-only/new-key-only/both-keys-conflict/old-key-empty-array/both-keys-missing; verified through the real Service API, checking no OAuth is needed.

Phase 2 online verification: with app_version=3.12.1, platform=darwin-arm64 specified, the real response parsed by Service gives personal account provider/PixCode 9 items each and team account provider 8 items/PixCode 0 items. The development environment's default configuration request returns differently from that request, with the default request missing static product fields; no claim of completed valid-product banner UI verification is made on that basis.

## Not-logged-in team catalog loading fix

Cause: the team hook's enabled depended on soldOutVisible (purchase login credentials), so not-logged-in states never read the static catalog. After deleting the fixed team banner, no real catalog replaced it.

The settings page's not-logged-in team banner uses the existing hook's staticOnly mode: getStaticTeamProducts → current provider bucket → static price grouping → banner; it requests neither public nor authenticated pricing. After login staticOnly=false, keeping the original static catalog + realtime pricing path. Missing catalogs still do not show, and clicking a static banner still logs in first. Other callers' default behavior is unchanged, and desktop/mobile data transport and caching are unchanged. Browser regression must verify not-logged-in, personal, and real team banners all show with consistent prices from the static catalog.

User confirmation: show only one "Team plan" banner. Merge all team tiers in the valid static catalog taking the lowest valid price, show no independent standard/premium entries, pass team audience on click, and preselect no tier.

Plan purchase banners do not show the 150% quota campaign badge; personal/team/trial entries present only name, actual price or quota, and description. The outer status card's badge is outside this change's scope.
