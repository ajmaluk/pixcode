# Windows E2E Runtime Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers: subagent-driven-development (recommended) or superpowers: executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put Windows `pnpm test:e2e` From the current 60 minutes beyond 60 minutes and easily cut by the outer layer over time, down to 40 minutes in a string and within double shard 25 minutes, while maintaining a cover of the spec status isolation and critical time boundary.

**Architecture:** Let reporter record first WDIO Life cycle phase, to be followed A/B Prove and restore stable session exits long ends; Decompressing unnecessary replay delay and introducing two independents after cleanup logic runs in isolation HOME Windows board. CI Increase light health doors and infrastructure melting to avoid the same type of start-up error over and over again consuming all spec timeout.

**Tech Stack:** WebdriverIO 9, Mocha, Electron,`wdio-electron-service`, TypeScript, Node.js, PowerShell, GitLab CI.

## Global Constraints

- Not directly. `PIXCODE_E2E_MAX_INSTANCES` From `1` Increase in size; Current worker common `.e2e-home`, and will be `beforeSession` Recursively delete.
- No sacrifice. Windows/macOS/Linux Compatibility; Windows Optimization must be maintained POSIX The platform currently has a clean-up path.
- No reduction of product claims; Case that intentionally covers the 45-second boundary goes into a visible low Lane, rather than being reduced silently.
- Each optimisation starts with the orientation spec, and ends with a full run. `pnpm test:e2e`, do not make full-scale, unsubstantiated loops.
- Implementation before completion `pnpm --filter @pixcode/desktop typecheck:e2e`,`pnpm typecheck` and `pnpm lint`.
- The current working area has unsubmitted DeepSeek V4 and edit E2E Changes; Only documents corresponding to this plan are submitted at the time of implementation, and these changes are not covered or bundled.

---

## Time-consuming analysis report

### 1. Data coverage

Main sample:

- artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260710-035131-341`
- Environment: Windows `10.0.26100`, Node `v24.18.0`, x64, 32 GB RAM, Intel Xeon Platinem 8269 CY
- Configure:`maxInstances=1`, default full mass
- working: 67 specs, of which 62 are conversion, 5 are general
- Recorded results: 111 cases, of which conversion 102, general 8, container 1

Sample control:

- Recent targeting successes: `desktop-e2e-20260710-053440-746`
- History CI: `C:/gitlab-runner/builds/yH1yP9nW3/1/codegeex/z-code/packages/desktop/.e2e-artifacts/ci-conversation-windows-232902-632167/ci-desktop-e2e.log`

### 2. calibers and limits

`test-results.ndjson` It's... `durationMs` Cover only Mocha test body, do not overwrite construction, `beforeSession`, Electron Starts, WDIO Hook and session delete. Therefore, this report is to be read in close proximity. `workers.ndjson` Timetamps back the time of the wall clock, and split the life cycle at the beginning of the first test extrapolation and the end of the last.

Not the latest full amount. `summary.json`:

- Run Start: `03:51:31.341Z`
- First worker: `03:53:13.810Z`
- 67th workingr: `04:51:18.376Z`
- The 67th process sample: `04:51:23.224Z`
- 67 worker no best result

The last sample happens to be at 59 minutes and 52 seconds after the start of the run, and is missing. High confidence is assumed to be the last spec for 60 minutes of execution cap. Therefore, the current complete time can only be reported as "more than 60 minutes" and 59 minutes cannot be miswritten as normal completion time.

### 3. Current baseline

| Indicators                              |                         Result |
| --------------------------------------- | -----------------------------: |
| Full time                               | `> 60 min` 67 spec was cut off |
| First worker ready.                     |                      `102.5 s` |
| fully calculated spec                   |                             66 |
| 66 spec wall clocks                     |       `3484.4 s` / `58.07 min` |
| test body total                         |       `1320.1 s` / `22.00 min` |
| Total startup for workker               |         `470.0 s` / `7.83 min` |
| test gap total                          |                        `5.5 s` |
| Workingr exit/replacement session total |       `1689.1 s` / `28.15 min` |
| raw failure                             |                              4 |

66 complete specs time composition:

| Phase                         |      Time | Percentage |
| ----------------------------- | --------: | ---------: |
| test body                     | 22.00 min |      37.9% |
| Worker Starts                 |  7.83 min |      13.5% |
| test gap                      |  0.09 min |       0.2% |
| workingr exit/schange session | 28.15 min |      48.5% |

Key findings: exit/replacement is 6.15 minutes more than the full test determination itself, which is the primary cause; There was almost no air between the tests.

### 4. Scores

| Dimensions      |    P50 |    P90 |    P95 |     Max |
| --------------- | -----: | -----: | -----: | ------: |
| case test body  | 10.2 s | 19.6 s | 36.1 s |  94.7 s |
| spec wall clock | 44.0 s | 72.4 s | 95.3 s | 247.0 s |

Most specs stabilize outside the test body in about 30 to 32 seconds. After further split, the normal spec usually starts from 4 to 7 seconds and exits from 25.8 to 26.6 seconds.

### 5. Minimum set

| spec                                                        | Case Number | Wall clock | test body | Non test time |
| ----------------------------------------------------------- | ----------: | ---------: | --------: | ------------: |
| `conversation-session-background.test.ts`                   |          18 |    247.0 s |   211.2 s |        35.8 s |
| `conversation-session-model-switch-queue.test.ts`           |           2 |    147.0 s |   103.6 s |        43.4 s |
| `coding-plan-team-usage.test.ts`                            |           5 |     95.7 s |    65.6 s |        30.1 s |
| `conversation-session-read-session-context-timeout.test.ts` |           1 |     95.3 s |    63.9 s |        31.4 s |
| `conversation-session-edit.test.ts`                         |           2 |     87.4 s |    55.9 s |        31.5 s |
| `conversation-session-model-switch-restore-repro.test.ts`   |           2 |     77.0 s |    48.5 s |        28.5 s |
| `conversation-session-compact-actions.test.ts`              |           1 |     72.4 s |    41.0 s |        31.4 s |
| `conversation-session-config-and-multisession.test.ts`      |           1 |     67.5 s |    36.4 s |        31.1 s |
| `conversation-session-new-session-inherits-model.test.ts`   |           1 |     64.2 s |    14.1 s |        50.1 s |
| `conversation-session-fork.test.ts`                         |           3 |     64.1 s |    33.7 s |        30.4 s |

`background.test.ts` Although the total time is the highest, 18 cases share a session at a fixed cost of about 36 seconds, which is amortized efficiently. It is not a priority to split objects.

### 6. Minimum case and time syntax

| case                                                    | test body | Classification                           |
| ------------------------------------------------------- | --------: | ---------------------------------------- |
| queued text pre-consumer cut model and ato dry          |    94.7 s | Non-necessary fixture long delay         |
| ReadSsessionContext space extracts more than 45 seconds |    63.9 s | Intentionally covering the time boundary |
| edit + held queue                                       |    45.2 s | Eat full of windows after failure        |
| compacting actions                                      |    41.0 s | Failed/competing magnification           |
| Multiple session and Switch                             |    36.4 s | Real interactive cost                    |
| background queue drain                                  |    36.1 s | Controlled backstage process             |

`conversation-session-model-switch-queue.json` And both of them have their tails on each other. `90000/90100/90200 ms`. The second case has to wait until the end of the first round to verify the autumn, so 94.7 seconds is almost entirely determined by the 90.2 second fixture clock. It does not take 90 seconds to prove that the switch occurred in the running window.

`conversation-session-read-session-context-timeout.test.ts` , setting out the following:

- lite fixture `delayMs = 55000`
- 46 seconds to be determined still
- The target is to overwrite history 45 seconds timeout

This 63.9 seconds cannot be processed through the normal "accelerating fixture "; Semantics should be retained and explicitly inserted slow-time-boundary Category.

### 7. Fixed construction costs

The total time taken for the recent successful orientation is `97.7 s`, WDIO spec output is as `29.3 s`♪ The best body only ♪ `1 ms`. Approximately `68.4 s` Consumed in front of the worker build/prepare. The latest full-scale cold starts to the first worker with `102.5 s`.

Current `onPrepare` Each run will be executed:

1. Legate Electron Cleanup
2. desktop `build:no-runtime-assets`
3. agent server build

This is only about 1.7 minutes for a full full volume, but it's very significant for orientation debugging. The default portal continues to guarantee the flow of fuel; Provides also visible reuse-build The entrance is more appropriate.

### 8. Session exit main cause

`packages/desktop/wdio.conf.ts` Yes. WDIO Do it yourself before webDriver session:

1. `quitCurrentElectronApp("after")`
2. `electron.app.quit()`
3. Waiting for main process for up to 1 second
4. WDIO Then execute the session delete
5. `afterSession` Scan and kill the legacy again.

The logic is... `f93a38d3c fix(desktop-e2e): clean up leftover electron processes` Introduction, to ensure Electron `before-quit` It's recycleable. host/agent. The code note also acknowledges that when the chromedriver holds session, Electron may have to wait `deleteSession` It's the only way out.

The facts are confirmed:

- Total withdrawal phase for 66 specs 28.15 minutes
- Normal spec stabilizes about 26 seconds
- `wdio-electron-service@9.2.1` Self `after()` Puppeteer session Cache, no 25-second display

Wait. A/B Single presumption of certification: `deleteSession` Call Before `app.quit()`, makes ChromeDriver enter slow-down path. Can't just delete this cleanup because it was supposed to solve orphan host/agent; The time-consuming exit and the zero process must be verified simultaneously.

### 9. Serial session to zoom in on fixed costs

111 cases distributed in 67 spec:

| Number per spec case | specs |
| -------------------: | ----: |
|                    1 |    51 |
|                    2 |     8 |
|                    3 |     3 |
|                    5 |     1 |
|                    6 |     2 |
|                   18 |     1 |

51 case size means that the vast majority of case sizes pay for the start-up and exit costs of Electron separately. WDIO Local documentation supports putting embedded spec array sequences into the same worker, but this item `beforeSession` Press spec to inject. HOME, start configuration and replay fixure, grouping must first verify fixture conflict and state clean-up, not a full and rough merger.

### 10. Parallelization of borders

Although the configuration is exposed, `PIXCODE_E2E_MAX_INSTANCES`, but for the time being:

- `E2E_HOME_DIR` Count only once when loading config
- Every one `beforeSession` Remove the same HOME
- Cleanup marker also contains sharing `APP_ENTRY_POINT` and `out/main`

So it's direct. `maxInstances=2` There will be a worker delete HOME, and one workingr's cleanup may kill another. Security has to go hand in hand. HOME, artifact, run id and narrow the process down to the shard itself HOME/run token.

### 11. Historical CI amplification

User-provided history Windows CI log:

- 62 specs, 0 passed, 62 failed
- Total time-consuming `01:27:15`
- worker P50 `125.9 s`, P90 `126.9 s`, P95 `127.4 s`
- 40 workkers timed at least 120 seconds
- After 22 workkers start crash in less than 15 seconds

120 seconds case timeout; The subsequent Electron process resulted in `DevToolsActivePort file doesn't exist`, the rest of the worker quickly collapsed. The current Windows stability submission has repaired some of them, but the CI still needs a mechanism for "health doors fail or distribution stops" to avoid the next infrastructure error zooming into a double-hour job timeout.

### 12. Optimization of programme comparisons

| Programme                                               | Projected income                                           | Risk                                            | Recommendations                     |
| ------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------- | ----------------------------------- |
| Fix 26 seconds session exit                             | Saving about 18 to 22 minutes by serial                    | Possible reintroducing orphan host/agent        | First priority, must. A/B           |
| 90.2 seconds replay to 15.2 seconds                     | One-time savings of approximately 75 seconds               | Running window short-lived competition          | Rapid returns. Targeted validation. |
| Compatible spec group reuse session                     | 10 to 20 minutes savings depending on the number of groups | HOME/fixture/Starts a state string disturbance  | ♪ Canary, gradually expanded ♪      |
| Two independents. HOME It's the one that says, "Shard." | The clock is nearly halved.                                | Double the resources. Cleanup. Kill each other. | cleanup enabled after quarantine    |
| Directly raised `maxInstances`                          | The surface is almost halved.                              | It's inevitable to delete each other now. HOME  | Ban                                 |
| Move 55-second boundary case out of default MR light    | Default Lane saves about 64 seconds                        | Lowers the border cover of every MR             | Reservations nightly/slow lane      |
| Infrastructure health gates/melt                        | A normal operation increases by about 30 seconds           | One more entrance and artifact                  | C. I. will do it.                   |

### 13. Target budget

Phase I completion criteria:

- `worker teardown P50 <= 8 s`
- Serial Full Windows E2E `<= 42 min`
- `model-switch-queue` Second case `<= 30 s`
- End of operation no residue `PixCode E2E`, host, angent and Chromedriver processes

Phase II completion criteria:

- Two, shard Windows. E2E `<= 25 min`
- Each shell produces an independent submary, combined case totals the same as the undivided
- The same infrastructure error consumes up to one healthy door and no more 62 specs

## Implementation plans

### Task 1: Records WDIO Life cycle time-consuming

**Files:**

- Modify: `packages/e2e-report/src/shared/types.ts`
- Modify: `packages/e2e-report/src/node/index.ts`
- Modify: `packages/desktop/wdio.conf.ts`
- Create: `packages/e2e-report/test/node-index.test.ts`

**Interfaces:**

- Consumes: WDIO It's... `onPrepare`,`beforeSession`,`before`,`after`,`afterSession`,`onComplete` hooks.
- Produces: `lifecycle-events.ndjson` And among the summary `lifecycle` Convergence, exit after. A/B These fields are relied upon for the budget door and for the shell merger.

- [ ] **Step 1: Writing Failed Test for Lifecycle event**

Test a fixed event model:

```ts
export type E2ELifecyclePhase =
  | "prepare"
  | "before-session"
  | "before"
  | "after"
  | "after-session"
  | "complete";

export interface E2ELifecycleEvent {
  cid?: string;
  completedAt: string;
  durationMs: number;
  phase: E2ELifecyclePhase;
  specs: string[];
  startedAt: string;
}
```

The test should be conclusive. NDJSON Addable, same `cid + phase` Consistency, absence of normal `onComplete` \_Other Organiser

- [ ] **Step 2: Run Reporter Monometric and Confirm Failed**

Run: `pnpm exec vitest run packages/e2e-report/test/node-index.test.ts`

Expected: FAIL, hint lifecycle writer/summary Fields do not yet exist.

- [ ] **Step 3: Achieve Lifecycle Writer and Cohesion**

Add to return object:

```ts
recordLifecycleEvent(event: E2ELifecycleEvent): void;
```

Summary at least output:

```ts
lifecycle: {
  byPhase: Record<
    E2ELifecyclePhase,
    {
      count: number;
      p50Ms: number;
      p95Ms: number;
      totalMs: number;
    }
  >;
}
```

- [ ] **Step 4: In WDIO Unified timing in hoooks**

`onPrepare` Call first. `e2eReporter.prepare(configuredSpecs)` Create artifact, re-enter the time; Add a helper to ensure success and anomalies:

```ts
async function measureE2ELifecyclePhase<T>(
  phase: E2ELifecyclePhase,
  context: { cid?: string; specs?: string[] },
  run: () => Promise<T> | T,
): Promise<T> {
  const startedAt = new Date();
  try {
    return await run();
  } finally {
    const completedAt = new Date();
    e2eReporter.recordLifecycleEvent({
      cid: context.cid,
      completedAt: completedAt.toISOString(),
      durationMs: completedAt.getTime() - startedAt.getTime(),
      phase,
      specs: context.specs ?? [],
      startedAt: startedAt.toISOString(),
    });
  }
}
```

- [ ] **Step 5: Run single measurements E2E typecheck**

Run: `pnpm exec vitest run packages/e2e-report/test/node-index.test.ts`

Expected: PASS.

Run: `pnpm --filter @pixcode/desktop typecheck:e2e`

Expected: PASS.

- [ ] **Step 6: Validate artifact** with two orientations

PowerShell:

```powershell
$env:PIXCODE_E2E_SPEC='./test/e2e/infrastructure/smoke/container-boot.test.ts,./test/e2e/conversation-session/composer/conversation-session-first-send.test.ts'
pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts
```

Expected: Summary contains prepare, before-session, before, after, after-session, complete; Case numbers are the same as the original specs.

- [ ] **Step 7: Submission of observable changes**

```bash
git add packages/e2e-report/src/shared/types.ts packages/e2e-report/src/node/index.ts packages/e2e-report/test/node-index.test.ts packages/desktop/wdio.conf.ts
git commit -m "test(desktop): record e2e lifecycle timings"
```

### Task 2: A/B Validate and fix 26 seconds session exit

**Files:**

- Create: `packages/desktop/test/e2e/helpers/e2e-process-cleanup.ts`
- Modify: `packages/desktop/wdio.conf.ts`
- Create: `packages/desktop/test/e2e-process-cleanup.test.ts`

**Interfaces:**

- Consumes: Task 1 of `after`,`after-session` Lifecycle indicator.
- Produces: An evidence-verified exit strategy, requesting teardown P50 No more than 8 seconds without an orphan process.

- [ ] **Step 1: Write failed tests for process filtering borders**

The test contains at least two simultaneouss. HOME:

```ts
const ownHome = "C:/repo/packages/desktop/.e2e-home-shard-1";
const otherHome = "C:/repo/packages/desktop/.e2e-home-shard-2";
```

Confirms that cleanup only returns command line `ownHome` ................................................................................................................................ `out/main` or appentry point selected `otherHome`.

- [ ] **Step 2: Run tests and confirm current failures**

Run: `pnpm exec vitest run packages/desktop/test/e2e-process-cleanup.test.ts`

Expected: FAIL, because the current marker contains shares `APP_ENTRY_POINT` and `out/main`.

- [ ] \*\*Step 3: Extract pure process filter function and narrow it down

The selection rules are fixed to:

```ts
isOwnE2EProcess = commandIncludesExactHome(item.command, e2eHomeDir);
```

And then from the selected root process along PPID Collect the subtree. `onPrepare`,`afterSession`,`onComplete` The same rule is repeated.

- [ ] **Step 4: Increase exit strategy A/B Switches**

```ts
type E2EQuitStrategy = "app-quit-before-delete" | "webdriver-owned";

const e2eQuitStrategy: E2EQuitStrategy =
  process.env.PIXCODE_E2E_QUIT_STRATEGY === "webdriver-owned"
    ? "webdriver-owned"
    : "app-quit-before-delete";
```

`webdriver-owned` Skipping only `after` Medium `electron.app.quit()`;`afterSession` Still accurate. HOME Clean up.

- [ ] **Step 5: Runs one at a time for the same group A/B**

```powershell
$env:PIXCODE_E2E_SPEC='./test/e2e/infrastructure/smoke/container-boot.test.ts,./test/e2e/conversation-session/composer/conversation-session-first-send.test.ts,./test/e2e/conversation-session/execution/conversation-session-running-actions.test.ts'
$env:PIXCODE_E2E_QUIT_STRATEGY='app-quit-before-delete'
pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts

$env:PIXCODE_E2E_QUIT_STRATEGY='webdriver-owned'
pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts
```

Compare the two Summary `after`,`after-session` P50/P95, and check the process list.

- [ ] **Step 6: Final realization by evidence**

Decision-making rules:

- If `webdriver-owned` I'm sorry, Ted. P50 `<= 8 s`, all specs can be proved by the Main log host/agent Normally closed and `afterSession` No later than HOME process, remove permanent A/B Switches and uses `webdriver-owned`.
- If orphan or host/agent Keep the current without cleaning `app.quit` (a) Policy, without speculative deletion; Shifting to priority implementation Task 4 Session Grouping with Task 5 Shard, and records the slow closing of the ChromeDriver as pending upstream processing.

- [ ] **Step 7: Run Test**

Run: `pnpm exec vitest run packages/desktop/test/e2e-process-cleanup.test.ts`

Expected: PASS.

Run: `pnpm --filter @pixcode/desktop typecheck:e2e`

Expected: PASS.

- [ ] **Step 8: Submission exit optimization**

```bash
git add packages/desktop/test/e2e/helpers/e2e-process-cleanup.ts packages/desktop/wdio.conf.ts packages/desktop/test/e2e-process-cleanup.test.ts
git commit -m "test(desktop): reduce windows e2e session teardown"
```

### Task 3: Compressed unnecessary 90.2 seconds

**Files:**

- Modify: `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-model-switch-queue.json`
- Modify: `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-model-switch-queue.json`

**Interfaces:**

- Consumes: `conversation-session-model-switch-queue.test.ts` There are claims of running, queue, model capture.
- Produces: The cut-off model is still stable, but the end event ends in 15.2 seconds, contorted stream.

- [ ] **Step 1: Maintain the pre-failure baseline**

Record the current second case from artifact `durationMs = 94706` as a baseline before optimization; No more extra 90 seconds case.

- [ ] \*\*Step 2: Shorter two case-local ♪ And I'm not sure I'm gonna be able to do it ♪

Put two groups:

```json
[0, 250, 8000, 16000, 24000, 90000, 90100, 90200]
```

was replaced by:

```json
[0, 250, 1500, 3000, 5000, 15000, 15100, 15200]
```

15 seconds is still significantly greater than the normal interactive window to start request, send queue and cut model, saving about 75 seconds.

- [ ] **Step 3: Update metadata**

In case possible. `syntheticReason` It states that this sequence only needs to overwrite " the action is still running at the time it occurs ", without overwhelming 90 seconds out; The real time-out boundary is dedicated. slow-time-boundary Case responsible.

- [ ] **Step 4: Verify fixture**

Run: `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-model-switch-queue.test.ts`

Expected: PASS.

- [ ] **Step 5: Run a orientation once E2E**

Run: `pnpm --filter @pixcode/desktop test:e2e -- --spec ./test/e2e/conversation-session/models/conversation-session-model-switch-queue.test.ts`

Expected: 2 passing; The second case does not exceed 30 seconds; still second-level model/thought.

- [ ] **Step 6: Submit fixture optimization**

```bash
git add packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-model-switch-queue.json packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-model-switch-queue.json
git commit -m "test(desktop): shorten model switch queue replay"
```

### Task 4: Accompatible spec group to spread session fixed cost

**Files:**

- Create: `packages/desktop/test/e2e/spec-groups.ts`
- Create: `packages/desktop/test/spec-groups.test.ts`
- Modify: `packages/desktop/wdio.conf.ts`

**Interfaces:**

- Consumes: WDIO Embedded `specs` Numerical capacity and existing `beforeSession(specs)` ixture merge logic.
- Produces: Visible, auditable compatibility groups; Default Orientation `--spec` Behavior remains unchanged.

- [ ] **Step 1: Writing Group Selection Failed Test**

First canary fixed to pure UI/Presentation category:

```ts
export const WINDOWS_E2E_COMPATIBLE_SPEC_GROUPS = [
  [
    "./test/e2e/conversation-session/presentation/conversation-session-markdown-table-enhanced-scroll.test.ts",
    "./test/e2e/conversation-session/presentation/conversation-session-markdown-table-layout.test.ts",
    "./test/e2e/conversation-session/presentation/conversation-session-status-panel-inline-layout.test.ts",
  ],
] as const;
```

Tested assertion: not grouped by default; Visible Switches As `1` And allow grouping when complete hits; (a) To remain independent only when it hits a subset of canary; The order and number of specs are not grouped.

- [ ] **Step 2: Run test and confirm failure**

Run: `pnpm exec vitest run packages/desktop/test/spec-groups.test.ts`

Expected: FAIL, the group function does not yet exist.

- [ ] **Step 3: Achieved opt-in Cluster**

```ts
const groupCompatibleSpecs = process.env.PIXCODE_E2E_GROUP_COMPATIBLE_SPECS === "1";
```

Grouping functions only generate nested arrays when all members of a group are included in a group; Independence is maintained when only part of the membership is struck. Reporter's list of files after flatten is used for the configured spec count; WDIO `config.specs` Keeps a nested array.

- [ ] **Step 4: Run single measurements and typecheck**

Run: `pnpm exec vitest run packages/desktop/test/spec-groups.test.ts`

Expected: PASS.

Run: `pnpm --filter @pixcode/desktop typecheck:e2e`

Expected: PASS.

- [ ] **Step 5: Run canary grouping once E2E**

```powershell
$env:PIXCODE_E2E_GROUP_COMPATIBLE_SPECS='1'
$env:PIXCODE_E2E_SPEC='./test/e2e/conversation-session/presentation/conversation-session-markdown-table-enhanced-scroll.test.ts,./test/e2e/conversation-session/presentation/conversation-session-markdown-table-layout.test.ts,./test/e2e/conversation-session/presentation/conversation-session-status-panel-inline-layout.test.ts'
pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts
```

Expected: The three files are executed sequentially in one worker, the total number of case is the same, only once before-session/after-session, no fixure mismatch or state-of-the-art disturbance.

- [ ] **Step 6: rules of access for extended clusters**

Follow-up group only if the following conditions are met:

- `after` Yes. `clearAppData()` Or the equivalent.
- Not dependent on each other.
- case-local No generic matcher conflict after merging
- Run alone in line with the number of rest Captures running in groups

For each new group to be submitted separately, 51 single case specs are not merged.

- [ ] **Step 7: Submission canary**

```bash
git add packages/desktop/test/e2e/spec-groups.ts packages/desktop/test/spec-groups.test.ts packages/desktop/wdio.conf.ts
git commit -m "test(desktop): group compatible windows e2e specs"
```

### Task 5: Increased secure double shard Windows entrance

**Files:**

- Create: `packages/desktop/scripts/run-windows-e2e-shards.mjs`
- Create: `packages/desktop/test/windows-e2e-shards.test.ts`
- Modify: `packages/desktop/package.json`
- Modify: `package.json`
- Modify: `.gitlab/ci/20-test.yml`

**Interfaces:**

- Consumes: Task Two. HOME Exact process clean-up, WDIO `--shard=x/y` Developments mock/replay Port.
- Produces: Two independents. HOME, run id, parallel shard; Any failed entry returns non-zero.

- [ ] **Step 1: Write the shell environment generation failure test**

Each shell must generate:

```ts
{
  PIXCODE_E2E_HOME_DIR: `.e2e-home-${runId}-shard-${index}`,
  PIXCODE_E2E_RUN_ID: `${runId}-shard-${index}-of-${total}`,
  PIXCODE_E2E_SKIP_BUILD: "1",
}
```

The test says two shards. HOME The command contains a different number of commands. `--shard=1/2` and `--shard=2/2`.

- [ ] **Step 2: Run test and confirm failure**

Run: `pnpm exec vitest run packages/desktop/test/windows-e2e-shards.test.ts`

Expected: FAIL Runner doesn't exist yet.

- [ ] **Step 3: Achieved build-once + two-shard runner**

Runner is fixed to:

1. Implementation `pnpm --filter @pixcode/e2e-report build:node`
2. Implementation `pnpm --filter @pixcode/desktop build:no-runtime-assets`
3. Implementation `node scripts/build-desktop-agent-cli.mjs`
4. Start two in parallel. `wdio run wdio.conf.ts --shard=x/2`
5. Waiting for two subprocesses
6. Any non-zero total entrance is not zero
7. Output two artifact paths, not covering each other

- [ ] **Step 4: Add Script Entry**

`packages/desktop/package.json`:

```json
"test:e2e:windows:sharded": "node scripts/run-windows-e2e-shards.mjs"
```

Root `package.json`:

```json
"test:e2e:windows:sharded": "pnpm --filter @pixcode/desktop test:e2e:windows:sharded"
```

- [ ] **Step 5: Runner Monometric**

Run: `pnpm exec vitest run packages/desktop/test/windows-e2e-shards.test.ts`

Expected: PASS.

- [ ] **Step 6: GitLab Windows job with two shard**

Add:

```yaml
parallel: 2
```

Run id must contain `$env:CI_NODE_INDEX`, WDIO Command added:

```powershell
--shard=$env:CI_NODE_INDEX/$env:CI_NODE_TOTAL
```

Every Gitlab job checkout natural isolation HOME; The directory still contains a shell index, avoiding uploading.

- [ ] **Step 7: Submit shell portal**

```bash
git add packages/desktop/scripts/run-windows-e2e-shards.mjs packages/desktop/test/windows-e2e-shards.test.ts packages/desktop/package.json package.json .gitlab/ci/20-test.yml
git commit -m "ci(desktop): shard windows conversation e2e"
```

### Task 6: Increase CI Health Gate, Slow Lane and Time-consuming Budget

**Files:**

- Create: `packages/desktop/scripts/check-e2e-duration-budget.mjs`
- Create: `packages/desktop/test/e2e-duration-budget.test.ts`
- Modify: `.gitlab/ci/20-test.yml`
- Modify: `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-read-session-context-timeout.json`

**Interfaces:**

- Consumes: Task 1 lifecycle summary, Task 5 shard summaries.
- Produces: Infrastructure failure quickly stops, slow case visible classification, performance returns budget.

- [ ] **Step 1: Writing budget check failure test**

The budget is fixed as follows:

```ts
const WINDOWS_E2E_BUDGET = {
  caseP95Ms: 30_000,
  prepareMs: 120_000,
  teardownP50Ms: 8_000,
};
```

Allow `timingPolicy: "slow-time-boundary"` Case More than Case P95 The ordinary budget, however, must be counted separately and the reasons given.

- [ ] **Step 2: Run test and confirm failure**

Run: `pnpm exec vitest run packages/desktop/test/e2e-duration-budget.test.ts`

Expected: FAIL The budget script does not exist.

- [ ] **Step 3: Mark ReadSsessionContext slow-time-boundary**

The reason for this is: `55s` Replay to prove beyond history `45s` Timeout continues to be the same turn after, not replaced by normal fast Lane.

- [ ] **Step 4: Run the health door in front of Windows CI main unit**

The health door only runs:

```text
./test/e2e/infrastructure/smoke/container-boot.test.ts
```

The health gate is responsible for the completion of the work; Main Suite Settings `PIXCODE_E2E_SKIP_BUILD=1`. The health door exits when it fails, and no follow-up review is sent.

PowerShell saves the master artifact and uses a separate directory for the health portal:

```powershell
$mainArtifactDir = $env:PIXCODE_E2E_ARTIFACT_DIR
$mainRunId = $env:PIXCODE_E2E_RUN_ID
$mainSpecs = $env:PIXCODE_E2E_SPEC

$env:PIXCODE_E2E_ARTIFACT_DIR = "$mainArtifactDir-preflight"
$env:PIXCODE_E2E_RUN_ID = "$mainRunId-preflight"
$env:PIXCODE_E2E_SPEC = './test/e2e/infrastructure/smoke/container-boot.test.ts'
pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$env:PIXCODE_E2E_ARTIFACT_DIR = $mainArtifactDir
$env:PIXCODE_E2E_RUN_ID = $mainRunId
$env:PIXCODE_E2E_SPEC = $mainSpecs
$env:PIXCODE_E2E_SKIP_BUILD = '1'
```

- [ ] **Step 5: Master shell execution budget script**

PowerShell:

```powershell
node packages/desktop/scripts/check-e2e-duration-budget.mjs "$env:PIXCODE_E2E_ARTIFACT_DIR\summary.json"
```

Expected: Summary Full, Normal Case P95 And teardown P50 Within the budget; slow-time-boundary Separate report.

- [ ] **Step 6: Run a single test**

Run: `pnpm exec vitest run packages/desktop/test/e2e-duration-budget.test.ts`

Expected: PASS.

- [ ] **Step 7: Submit CI protection**

```bash
git add packages/desktop/scripts/check-e2e-duration-budget.mjs packages/desktop/test/e2e-duration-budget.test.ts .gitlab/ci/20-test.yml packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-read-session-context-timeout.json
git commit -m "ci(desktop): add windows e2e runtime budgets"
```

### Task 7: Final validation and baseline update

**Files:**

- Modify: `docs/superpowers/plans/2026-07-10-windows-e2e-runtime-optimization.md`

**Interfaces:**

- Consumes: Tasks 1-6's artifact and Summary.
- Produces: Complete new baselines, actual savings and residual risks.

- [x] **Step 1: Perform mechanical inspections**

Run: `pnpm --filter @pixcode/desktop typecheck:e2e`

Expected: PASS.

Run: `pnpm typecheck`

Expected: PASS.

Run: `pnpm lint`

Expected: PASS; Wwarning has been reported separately from the new situation.

- [x] **Step 2: Run a full Windows E2E**

Run: `pnpm test:e2e`

Result: Windows default entry has been switched to build-once + two-shard. Run only once, and both shards generate complete summary; None after completion E2E orphan process.

- [x] **Step 3: Authentication double E2E**

Run: `pnpm test:e2e`

Result: The latest user constraint requires that full quantities not be recycled, and therefore no second run of the arias is performed. Default Windows `pnpm test:e2e` It's already been implemented. two-shard and produced two independent summary and father-manifest.

- [x] **Step 4: Updates the results of this report**

Replace the projection with run id, total time-consuming, prepare, startup, best body, teardtown, low light and failed; The old baseline is retained for comparison.

- [x] **Step 5: Submission of final baseline**

```bash
git add docs/superpowers/plans/2026-07-10-windows-e2e-runtime-optimization.md
git commit -m "docs(testing): record optimized windows e2e baseline"
```

## 2026-07-11 Implementation and full measurement

### Implemented

1. Livecycle reporter log `prepare`,`before-session`,`before`,`after`,`after-session`,`worker` and `complete`.
2. `app.quit` and WebDriver-owned Tedown did the same thing. A/B: worker `34,911 ms` and `34,959 ms`. Skip `app.quit` You can only move the waiting position and no gain, so you keep the original semantic.
3. Windows cleanup to match only current run/shard HOME Marker, and then revert to the recovery of its child process; No longer use shared product names, app entry or `out/main` As root marker.
4. Windows `pnpm test:e2e` \_Other Organiser desktop/agent Once, and then two independents. WDIO shard. Every shell uses independent HOME, run id, artifact and network directory.
5. GitLab Windows conversion job increase `parallel: 2`, each job continues to retain the independent contract.

### Full result

Run id: `desktop-e2e-optimized-full-20260711-final`

Artifact: `packages/desktop/.e2e-artifacts/desktop-e2e-optimized-full-20260711-final`

| Indicators                             |                                                                        Actual |
| -------------------------------------- | ----------------------------------------------------------------------------: |
| Father Runner Wall clock               |                                         `2,926,331 ms`(48 minutes 46 seconds) |
| shard 1                                |                        `2,608,448 ms`(43 minutes 28 seconds), 42 spec workers |
| shard 2                                |                        `2,824,532 ms`(47 minutes 05 seconds), 41 spec workers |
| Full Scope                             |                                                     83 spec workers,184 tests |
| Pass / Failed                          |                                                   177 / 7, pass rate `96.20%` |
| infra / flaky                          |                                                                         0 / 0 |
| test body total                        |                                         `2,581,448 ms`(43 minutes 01 seconds) |
| Readable worker hooks total            |                                            `203,017 ms`(3 minutes 23 seconds) |
| Non-attribution session/WebDriver Cost |                                         `2,632,773 ms`(43 minutes 53 seconds) |
| worlder total                          |                                         `5,417,238 ms`(90 minutes 17 seconds) |
| Two Child serial estimation            |                                         `5,432,980 ms`(90 minutes 33 seconds) |
| build-once + parent fixed cost         |                                            `101,799 ms`(1 minute, 42 seconds) |
| Serial estimates relative to range     | Savings `2,506,649 ms`(41 minutes 47 seconds) Wall clock drops around `46.1%` |

The old baseline was only 66 specs completed at 60 minutes outer time and the last spec was cut off. New result covers 83 spec workers and closes them completely, so cannot put `48:46` Directly treated as the same range `60 -> 49`; Based on the actual cumulative length of the two Childs in this period, a series of engagements with the range `90:33`, two-shard It is close to halving the theory.

### List of failures

This 7 failures have been classified as products/claims failed, and the government has not been able to report them. `infraFailureCount=0`:

| Spec                                                               | Summary of reasons                                                   |
| ------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `conversation-session-background.test.ts`                          | Background child submission request not entered in parent model      |
| `conversation-session-compact-actions.test.ts`                     | Uncaptured DeepSeek Request Body                                     |
| `conversation-session-composer-prefix-routing.test.ts`             | `/` Skill candidate is not open                                      |
| `conversation-session-deepseek-v4-reasoning-request-shape.test.ts` | The current reflection slot is still in place. `high` Not cut. `max` |
| `conversation-session-edit.test.ts`                                | Stop followed by active turn unreleased                              |
| `conversation-session-markdown-table-enhanced-scroll.test.ts`      | Resize Unenabled Left                                                |
| `conversation-session-model-switch-restore-repro.test.ts`          | Synchronising folder failed:%s:%s                                    |

Of which DeepSeek V4 and edit spec are unsubmitted changes that are already in the pre-run working tree; This optimization does not modify or submit these two cases.

### Run-time conclusion

- Two shards running all the way to the same time, all of which are finished summary; After the end, no Electron, Chromedriver, host or angent residual processes were found.
- The time-consuming balance of the two Childs is closer than that of the three minutes and 37 seconds. Even with total weight, theoretically, it can only be reduced by about one minute and 49 seconds, and cannot achieve the 25 minute goal alone.
- Original plan assumptions P50 It can be reduced from about 26 seconds to 8 seconds; A/B Deleted. `app.quit` This path. This data further indicates no attribution session/WebDriver The cost is approximately 43.9 minutes, equivalent to the test body 43.0 minutes, and is the main cost of the next phase.
- `tool-cross-product` Spec workker `556,880 ms` But it contains 51 real cases; It cannot be compressed by changing its assertions or the synonym of the fixure.

### 2026-07-16 GitLab Windows Quadrilateral promotion

Windows conversation-session Automatically returns from two GitLab originals to four. The official link only uses GitLab `parallel: 4` and WDIO Native `--shard=$env:CI_NODE_INDEX/$env:CI_NODE_TOTAL`:

```text
GitLab parallel: 4
  ├─ CI_NODE_INDEX=1 ──> WDIO --shard=1/4 ──> independent run id / artifact
  ├─ CI_NODE_INDEX=2 ──> WDIO --shard=2/4 ──> Standalone run id / artifact
  ├─ CI_NODE_INDEX=3 ──> WDIO --shard=3/4 ──> standalone run id / artifact
  └─ CI_NODE_INDEX=4 ──> WDIO --shard=4/4 ──> independent run id / artifact
```

This promotion does not change the official spec, fixture, product code or WDIO The session life cycle does not bring the resource sampling, historical weights, visible spec partitions and evaluation reports used locally. `CI_NODE_INDEX/CI_NODE_TOTAL` Continue to be involved in run id, ensuring that four job-based summary, network Capture and failed evidence are not covered. Focus, CI. The contract test must be both determined and determined. `parallel: 4`(b) Segregation of fractional parameters and shard identity; Rollback point if runner capacity increases the failure rate of infrastructure, only for the job `parallel` Number, no change conversation-session Test contract.

After the part, summary covers must be used with WDIO 9.27 The same orderly distribution does not allow individual summary to continue to cross-check complete `PIXCODE_E2E_SPEC`. Prechecking is still complete, then run by sorting in the configuration in the order in which you have the Glob, in which you have to use it again `specsPerShard = max(round(totalSpecs / shardTotal), 1)` and continuity `slice` Gets the exact set of expectations for the current shard:

```text
Complete formal spec glob ───> WDIO ordered spec list ──> shard i/N ──> summary i
                              │                                  │
                              └──Same algorithm as round + slice ──────────┘
                                             exact set comparison
```

Every shell must execute at least one test and Summary cannot leave out a copy of the shard spec, nor mix it into any other shard. When the four Gitlab parallel jobs are all passed, the combination of the four mutual shards is the complete formal collection obtained by pre-screening; Therefore, there is no addition at this stage to the fifth job, which is solely responsible for merging the submary.

### Follow-up optimization plan

1. Based on this `worker` (a) The event creates historical spec weights, which are used only to stabilize the fraction distribution; Do not change the base content. The expected revenue is about 1 to 2 minutes.
2. Yes, webDriver session creation and `deleteSession` Add a more finer particle size event, distinguishing between Chromedriver, CDP Bridge, Electron process exit and host/agent Exit, position 43.9 minutes unattributed cost.
3. Only specs that are clearly compatible with the status contract Each group still has to execute the original case, original assertion and inter-group enforcement HOME reset. Gains will need to be increased by the total number of case and through mechanical validation of the rate.
4. CI Add separate `container-boot` (a) The health door, which no longer sends the whole shell when the infrastructure fails; This drop failed to magnify and does not change normal case syntax.
5. Reservations `ReadSessionContext >45s`, title sidecar `>15s` and 90 seconds model-switch Wait for the boundary case, not by shortening the fixture to change the sexual judgment.

## Expected income

Based on current 66 complete spec:

1. teardown P50 From about 26 seconds to 8 seconds: saving about 19 to 20 minutes.
2. model-switch Que shrink from 90.2 seconds to 15.2 seconds: saves about 75 seconds.
3. After expanding the group, every reduction session continues to save about 15 to 33 seconds depending on the teardown A/B Results.
4. Two safe shards: a further half of the wall clock based on the optimization of the line.

The initial target is 38 to 42 minutes, double shard 20 to 25 minutes. Actual two-shard 48 minutes 46 seconds, below the 25 minutes target; The reason is that the current full scope is expanded to 83 spec workers and exits A/B Proof. `app.quit` Can not delete folder:%s: No such folder The next phase must be reduced as a matter of priority. session/WebDriver Fixed cost, cannot simply increase the shell or shorten the case fixure.

## Self-inspection

- ..has covered normal full mass, orientation debugging, history CI infrastructure failure and slow-time-boundary case.
- No direct increase recommended `maxInstances`.
- The 55-second border case is not deleted as a normal slow fixture.
- All performance conclusions distinguish between " log confirmed" and "need" A/B Prove it".
- Implementation tasks include precise documents, interfaces, certification orders, success criteria and submission boundaries.
