# Coding Plan client configs Integration Cases

Date: 2026-07-23

## Feature/change summary

| Field                 | Value                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------- |
| Change                | "Upgrade Coding Plan" uniformly consumes `client/configs` personal, team, and Start Plan static data    |
| User-visible surfaces | Upgrade page plan selection, personal cycle selection, team plan selection, Start Plan cards            |
| Existing docs         | `docs/account-provider-coding-plan-subscription.md`, `docs/coding-plan-purchase-panel-flow.md`          |
| Existing code owners  | host `codingPlanSubscriptionService`, UI purchase hooks/panel                                           |
| Out of scope          | Payment protocol, order creation, entitlement, provider registry, and realtime pricing protocol changes |

## Clarification log

| Round | Question                                       | User answer                                                                | Boundary fixed                                                                 | Follow-up needed |
| ----- | ---------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------- |
| 1     | Where are static plans and copy obtained       | Use `client/configs`                                                       | configs is the static catalog authority                                        | no               |
| 2     | How does local development read test data      | Use `PIXCODE_ENV=test`                                                     | Connect to PixCode test environment endpoint                                   | no               |
| 3     | How are providers isolated                     | Team distinguishes Z.AI/account provider; Z.AI currently has no team plans | Provider keys match strictly, no cross-brand fallback                          | no               |
| 4     | How is Start Plan handled                      | Add complete configs                                                       | Retain provider-neutral `startPlanPreview`                                     | no               |
| 5     | Personal plan description copy after migration | `description` restores pre-migration card copy                             | Restore descriptions only, without reverting products, prices, or entitlements | no               |

## Boundary decisions

| Boundary         | Decision                                 | Includes                                                     | Excludes / prunes                 | Source        |
| ---------------- | ---------------------------------------- | ------------------------------------------------------------ | --------------------------------- | ------------- |
| Static catalog   | configs as authority                     | Product identity, names, cycles, static prices, card copy    | Local constants overriding remote | user          |
| Missing copy     | Keep empty                               | Personal/team entitlements, descriptions, and Start copy     | Frontend hard-coded copy fallback | user          |
| Real-time state  | preview/pricing overrides dynamic fields | Actual prices, purchasability, sold-out, subscription status | Overriding remote card copy       | existing spec |
| Test environment | `PIXCODE_ENV=test`                       | Remote test environment `client/configs`                     | Local development mock            | user          |
| Team provider    | Exact provider key                       | account provider 8 SKUs, Z.AI empty array                    | account provider -> Z.AI fallback | user          |
| Start            | Independent preview                      | planId/name/entitlements                                     | Disguising as payment SKU         | existing spec |

## Domain scope and high-risk cross-products

| Domain                        | Include? | Reason                                                            |
| ----------------------------- | -------- | ----------------------------------------------------------------- |
| Model/provider config         | yes      | provider key, static catalog, real-time merging                   |
| Architecture/process boundary | yes      | renderer obtains host config through service                      |
| UI locale/responsive          | yes      | account provider Chinese, Z.AI English; layout unchanged          |
| Mobile remote/replayable      | pruned   | App-global config service does not change task realtime semantics |

High-risk combinations are `provider x audience x config result x realtime result`. Mock and production endpoints
only change config sources, not merging algorithms.

## State owners

| State / fact             | Authority                                     | Cache/mirror                      | Evidence                 |
| ------------------------ | --------------------------------------------- | --------------------------------- | ------------------------ |
| Personal static catalog  | `client/configs.codingPlanStaticProducts`     | host + UI one-day in-memory cache | service result / UI card |
| Team static catalog      | `client/configs.codingPlanStaticTeamProducts` | host client-config cache          | service result / UI card |
| Start Preview            | `client/configs.startPlanPreview`             | host + UI cache                   | service result / UI card |
| Personal real-time state | `batch-preview`                               | UI hook snapshot                  | network + card action    |
| Team real-time state     | enterprise pricing                            | UI hook snapshot                  | network + card action    |

## Candidate combinations and pruning

| Candidate ID | Setup                                              | Expected effect                                        | Status              |
| ------------ | -------------------------------------------------- | ------------------------------------------------------ | ------------------- |
| CPCFG-01     | account provider personal config + preview success | Static copy retained, real-time prices/status override | accepted            |
| CPCFG-02     | Z.AI personal config + preview failure             | Retain Z.AI static cards, no cross-brand               | accepted            |
| CPCFG-03     | account provider team config + pricing success     | Merge static copy and real-time state by productId     | accepted            |
| CPCFG-04     | account provider team config + pricing failure     | Retain static team cards and show refresh error        | accepted            |
| CPCFG-05     | Z.AI team empty array                              | Do not show team products                              | accepted            |
| CPCFG-06     | Start Preview exists                               | Compute quota from entitlements                        | accepted            |
| CPCFG-07     | Start Preview missing                              | Hide Start Plan                                        | accepted            |
| CPCFG-08     | mock not explicitly enabled                        | Access normal runtime endpoint                         | accepted            |
| CPCFG-09     | Production build sets mock env                     | Ignore mock, prohibit local config entering production | accepted            |
| CPCFG-10     | desktop/mobile/remote workspace                    | Use same App-global service results                    | pruned by invariant |

## Accepted case list

| Case ID  | Setup                                          | Action                     | Assertions                                                           | Evidence layers       | Status   |
| -------- | ---------------------------------------------- | -------------------------- | -------------------------------------------------------------------- | --------------------- | -------- |
| CPCFG-01 | account provider config + preview fixture      | Open personal upgrade page | Names/copy from config, prices/buttons from preview                  | unit + E2E network/UI | planned  |
| CPCFG-03 | account provider team config + pricing fixture | Switch to team             | Two equity lines and description from config, real-time state merged | unit + E2E network/UI | planned  |
| CPCFG-04 | Team pricing fails                             | Switch to team             | Static cards still exist and show error                              | unit                  | planned  |
| CPCFG-05 | Z.AI team `[]`                                 | Open Z.AI upgrade page     | No cross-brand team cards                                            | unit                  | planned  |
| CPCFG-06 | Start fixture                                  | Open upgrade page          | Start name and 5M entitlement summary correct                        | unit + E2E UI         | planned  |
| CPCFG-08 | `PIXCODE_ENV=test`                             | Request configs            | Use test environment endpoint with client parameters attached        | unit                  | verified |

## E2E handoff notes

- Provider fixture: reuse `packages/desktop/test/e2e/fixtures/coding-plan-client-configs.json`; copying product arrays is prohibited.
- Timing: App client-config cache tests must explicitly clear.
- Desktop/mobile: purchase pages already have responsive implementations; this round adds no conversation realtime state.
- Review risk: when merging team pricing by `productId`, raw enterprise products must be retained, with payment parameters still taken from realtime products.
