# Usage Stats E2E Coverage Matrix

This matrix tracker [Usage Stats E2E Case Catalog](../usage-stats-e2e-case-catalog.md) In a contract of conduct. `existing-partial` Only indicates that the existing spec hit partial assertion does not mean that case is covered.

## Existing evidence

| Spec                                                                           | It's proven.                                                                                                                                        | Not proven                                         |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `packages/desktop/test/e2e/coding-plan/account/coding-plan-team-usage.test.ts` | Team starting cold, connecting, personal/Team credit, range, error isolation and recovery, access crisis, access visibility, viewport/theme         | App Usage; Cell phone. `/remote` UI (Change by D1) |
| UI/services/CLI focused tests                                                  | Mapper, Date, Statistical Consistency, Hooks Status, in-flight/backoff, Coding/Start ♪ Crusade each other, ♪Z. AI Source isolation and error branch | Do not repeat Electron navigation                  |

## Can not open message

| Spec abbreviation  | Candidate path                                                   | Cases                                                 | Timing                           | Status       |
| ------------------ | ---------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------- | ------------ |
| `UA`               | `test/e2e/usage-stats/application/usage-stats-app-usage.test.ts` | US-AU-01..05                                          | fast-text                        | formal-green |
| `UP`               | existing `coding-plan-team-usage.test.ts` plus focused extension | US-CP-01..07,09; US-RF-01; US-SY-01..03; US-CM-01..02 | fast-text/fault HTTP             | formal-green |
| `UI-focused`       | existing UI hook/component tests                                 | US-RF-02..05, US-SY-04, US-SP-01..04, Z. AI isolation | deterministic state tests        | green        |
| `remote-invariant` | existing desktop shared-host/attachment tests                    | US-CM-03                                              | deterministic architecture tests | green        |

## Behavior Overwrite Status

| Area                             | Cases              | UI automation                                         | Runtime/service evidence                        | Formal        | Coverage status        |
| -------------------------------- | ------------------ | ----------------------------------------------------- | ----------------------------------------------- | ------------- | ---------------------- |
| App Usage                        | US-AU-01..05       | 2 tests / 5 case IDs green                            | focused tests + SQLite fixture                  | formal        | covered                |
| Personal credit usage            | US-CP-01,03..05,09 | CTP-04B/05/07 green                                   | services/UI focused tests                       | existing spec | covered                |
| Team usage                       | US-CP-02           | CTP-01..06 green                                      | mock request log + UI                           | existing spec | covered                |
| Failure isolation/recovery       | US-CP-06..08       | CTP-09 optional + CTP-11 fatal failure recovery       | services/UI focused tests                       | existing spec | representative-covered |
| Access refresh/in-flight/backoff | US-RF-01..05       | CTP-09/10/11 Refresh, freshness, recovery of failure. | hooks focused tests cover in-flight/backoff     | mixed         | covered-by-pruning     |
| Cross-surface synchronization    | US-SY-01..04       | CTP-03 sidebar→Usage, CTP-10 Context access           | hooks focused tests                             | existing spec | representative-covered |
| Coding/Start mutual exclusion    | US-SP-01..04       | no duplicate GUI matrix per D3-style pruning          | hooks focused tests                             | focused       | covered-by-pruning     |
| Compatibility/invariants         | US-CM-01..03       | CTP-08 narrow viewport + dark theme green             | shared-host/attachment 3 files / 20 tests green | mixed         | representative-covered |

## Verified running evidence

| Run ID                                  | Result                                                     | Scope                                                                                                                  |
| --------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `usage-app-coverage-green-20260817`     | 2/2 pass, renderer/main/host/CLI Coverage Product Complete | US-AU-01..05                                                                                                           |
| `usage-team-failures-rerun-20260817`    | 9/9 pass                                                   | CTP-01..08 Personal/Team credit, range, narrow screen                                                                  |
| `usage-combined-green-20260817`         | 13/13 pass, Quadrant `complete=true`                       | CTP-01..10 + US-AU-01..05                                                                                              |
| `usage-team-fatal-recovery-20260817`    | 12/12 pass                                                 | CTP-01..11, with quata fatal failure resuscitation                                                                     |
| `usage-final-coverage-20260817`         | 14/14 pass, renderer/main/host/CLI All `complete=true`     | App Usage + Coding Plan Merge coverage                                                                                 |
| `remote-shared-host-invariant-20260817` | 3 files / 20 tests pass                                    | D1: Phone reuse, Windows Host, credible `web-remote-replayable` Attachment and life-cycle isolation                    |
| `usage-app-formal-20260817`             | 1 formal spec / 2 tests pass                               | No, I don't. manual-review Switch Execute US-AU-01..05, the default official entrance after the promotion is certified |

Finally earmarked core document coverage: `AppUsagePanel` 97.22%,`CodingPlanUsagePanel` 80.89%, `UsageHeatmap` 96.70%,`UsageHeatmapCells` 100%,`UsageStatsErrorNotice` 80%, `useUsageEntitlement` 91.05%,`useUsageStats` 58.53%,`CodingPlanContextUsage` 90.74%. About 20% of the entire UI Renderer start-up coverage was not misreported as a specific coverage of this branch.

## Coverage Collection Contract

1. Use `PIXCODE_E2E_COVERAGE=1` Collection renderer/main/host/CLI Four Run Fields, any relevant domain is `incomplete` Coverage cannot be reported as complete.
2. Here. `origin/staging...HEAD` to implement changes, docs, tests, type statements and `.gitignore` Do Not Enter changed-code The denominator.
3. Prioritize user-observable, high-risk changed line/function/branch; The reasons for the non-stable and purely defensive branch record are not to create the vulnerability of numbers. GUI Operation.
4. Quadrilateral report, do not use renderer with host/CLI The percentages add up.
5. Keep each round of artific id, case pass/fail, Quadrant integrity, unfailed list of relevant change documents.

## User Clitches Confirm

Vendor set-up supplements: CTP-12 `packages/desktop/test/e2e/settings/providers/provider-family-responsive.test.ts` Overwrites the long, narrow layout, Start tooltip, shortcut switch and settings of the real application. Status: Formal, user 2026-09-04 confirmed positive; Official entrance 1 passed, evidence `packages/desktop/.e2e-artifacts/desktop-e2e-20260904060754282-p39563-0c1b2374a55285ca/summary.json`; Formal coverage as a provider does not extend the use of statistical business coverage nor does it represent remote mobile phone validation.

| Decision                                                                                 | Proposed answer | Status              |
| ---------------------------------------------------------------------------------------- | --------------- | ------------------- |
| D1 Desktop Full Cover, Cell Phone `/remote` Authentication Only shared-host No Variables | yes             | answered 2026-08-17 |
| D2 account projecter/Team complete, Z. AI Only a sample of origin isolation.             | yes             | answered 2026-08-17 |
| D3 Date/mapper extreme group is dominated by foused tests and not copied into GUI E2E    | yes             | answered 2026-08-17 |
| D4 viewport/theme/locale Each of them represents a sample, not a full combination.       | yes             | answered 2026-08-17 |

User confirmed D1-D4; Coding Plan With the App Usage examples have all fallen into form. App Usage promoted after user confirmed manual review and continued to use SQLite fixture without relying on provider replay.
