# Session Open: CUA Spawn decorating and cataloguing reassessment

## Baseline and scope

2026-09-10 Based on status `279907140bd7`, reapply only CUA Safe reservation tuple early return. Do not restore directory backup or old Provider Achieved. Old changes and CCR01/CCR02 Configure competitive recurrences to be fully stored in stash `38d1e293`; Those tests are for removed `readWorkspaceState`/ Configure Cache Contract, this round does not directly port, nor does it claim that the new statusing has been reproduced.

New Stagging `workspace/readPresentation` Only return mode/slash Compands, do not create temporary App. Model candidates are provided by Host Model ManagementView, Composer draft intent and session execution configuration maintained as owner. So the conclusion that the old version of the "Replacement Directory Saves About 700ms Temporary App" is no longer applicable. The remaining slash sequence, Host plan and protocol queues cannot be attributed to the catalogue calculation and the UI time series is not adjusted for this round.

## Time series and no variables

```text
CUA: start + original startup tracker
       ├─ Windows waitForTransport -> original transport_ready/deadline
       ├─ Security reservedTransport already exists and no unavailable marker -> returns tuple immediately
       └─ No reservation -> original boundary waiting, timeout check and fail-closed
```

- UI 's directory reading, Composer initialization and submission sequences are kept statusing as they are.
- CUA Keep warm heart, admission marker, failure backoff and startup tracker. Early return does not mean that Helper is available; Full start failure still limits follow-up spawn, no recycling already Agent.
- No new timer, scheduler, protocol, status owner, durable or cross-modular interface.
- Disktop continuous and mobile replayable borders remain unchanged. Remote Host and Windows transport access is not local macOS Save the fast-track replacement.

## Authentication

1. Test first: CUA Make timer does not need to advance 1s when it proves that there is a reservation; Overwrite delay reservation, Windows transfer_ready, warm health failed and original admission/The life cycle of failure.
2. Full Dependence `pnpm bootstrap` Post-production construction; WDIO Starts the independent Electron, App ready, default workspace directory ready click on the real session. The protocol phase is recorded separately, using the actual pointer click as the primary indicator in the first report.
3. Two real sessions measured five times each, reporting all samples and medians. interval/cumulative, without adding an independent median at each stage to the total median.

## Current running record

- Pure status measured: a6()Agent 657/669/986/1857/796 ms, median 796 ms; 6951 (started after click) Agent) 2919/2211/2704/24 52/2705m, medium 2704m.
- Isolated production kits, manifest, WDIO First visible row screenshots, logs and phase data: `/tmp/pixcode-session-staging-ab.KWbOnL`.
- First round of quarantine packs missing new Provider Configure path leads to startup error; Reruns when you complete the build/visibility configuration path. Failed to start smoke/control1 Not included in the baseline, control2 for preheat pre-screening, root 1-5 for official samples.
- Optimized: a6 for 721/766/862/62/628/819 ms; 6951 is 1483/1390/23 61/1272/1476 ms. The target session was visible 10 times, with the snapshot row count stabilizing at 295/25.
- Two series running, alternate session order; It's not random. A/B It's not stability. SLA. UI Two-entry file and CLI bundle Hash is the same, the only production code change is service CUA env fast road.

### Medium Contrast (ms)

| Indicators                                                          | staging | CUA Optimised | margin (post-front) |
| ------------------------------------------------------------------- | ------: | ------------: | ------------------: |
| a6 nick First visible row()Agent reused)                            |     796 |           766 |                 -30 |
| 6951 click First visible row()Agent spawned)                        |    2704 |          1476 |               -1228 |
| 6951 Comand resolved spawn preflight                                |    1051 |            60 |                -991 |
| 6951 Host prepare                                                   |    1775 |           770 |               -1005 |
| 6951 CLI request → ACK                                              |     566 |           541 |                 -25 |
| 6951 session restore(request → ACK Sub-stage)                       |     343 |           330 |                 -13 |
| 6951 ACK ~ Visible row (disabling, including gaps in burial points) |     225 |           115 |                -110 |

Each row is independent of the median and has a father-son relationship, which does not lead to peace. The end-to-end reduction of about 45 per cent is clearly attributable to Host approximately 1s fixed waiting for elimination; We can't account for the difference of about 0.2s. CUA Proceeds. a6 Existing Agent 30ms Discrepancies are not defined as proceeds. Preflight is only 60ms, Host prepare is 1429ms in the slow sample of 2361ms in 6951, and can not be judged to have expired as fast roads after long waiting for preflight.

### Same interval / cumular contrast (ms)

Take the first visible row run in the median of each group: baseline 6951 round3, optimized 6951 round5. Cumulatively, the sum of the algorithms for the same measured period, with a separate amount of time not covered between the burial sites; Visible Row Use Independence DOM Endpoints, do not pretend to be visible endpoints.

| Phase                                              | staging interval | staging cumulative | optimized interval | optimized cumulative |
| -------------------------------------------------- | ---------------: | -----------------: | -----------------: | -------------------: |
| click → acquire                                    |               55 |                 55 |                 52 |                   52 |
| Renderer prepare                                   |                0 |                 55 |                  0 |                   52 |
| Host prepare                                       |             1775 |               1830 |                770 |                  822 |
| CLI request → ACK                                  |              644 |               2474 |                526 |                 1348 |
| initial frame transport + snapshot apply           |                5 |               2479 |                  2 |                 1350 |
| React render                                       |               92 |               2571 |                 56 |                 1406 |
| paint → interactive                                |              134 |               2705 |                 35 |                 1441 |
| Undistributed burial point gap (click independent) |               11 |               2716 |                 41 |                 1482 |

Independence DOM The visible endpoints are 2704 / 1476 ms, respectively. Other rounds interval/cumulative Save in each of them `runs/<variant>-<session>-roundN/profile.md`; Original sample and summarised in `results.json`.

### read leftover space

The a6 workspace preheat is preheated and the click window does not have a directory request. 6951 There are still directories read before resume, but... `CLI request → ACK` The median difference, net of restore, is only 223 211 ms; This also includes requests for queues with other subscribe processes, which are not time-consuming pure catalogues, and cannot promise to save all of them. Host's whole paragraph `readWorkspacePresentation` Time Organisation Agent Starts, in particular, not counting the catalogue cost of about 1s of host preparation. Only subsequent independent evidence of the value of the proceeds is available before assessing the lateral order.

### Validation and Limitations

- New zero-time booster single-detection failed on the original code, optimized and passed; CUA Env, producer resolver, Helper Host, Windows Host and service dispose have 144 single-checked passes.
- `pnpm typecheck`, Desktop `typecheck:e2e`,`pnpm architecture:check --changed`, change TS format check passed. `pnpm lint` Unchanged file for 0 error /43; `git diff --check` Pass.
- `check-workspace-freshness` It's an old experiment. `origin/feat/session_opt` 1 submission error; \_Other Organiser `origin/staging` / HEAD `279907140bd7` For baseline, not submitted in the old experiment.
- Current round WDIO It's a real local session to open benchmark, no. CUA Full rights/actual tools call E2E. Windows live, mobile remote and actual CUA Call unrun, not declare full platform-to-end zero risk.
- Fast-track only applies to safely reserved traffic; Start has not released the first set-up, warm health and Windows transport_ready may still have an existing waiting list, with no additional rounds of inquiry, caches or wider access.
- This round does not automatically submit or push, old stock reservation.
