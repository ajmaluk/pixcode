# 3.12.2 Chat configuration awaiting isolation

Baseline: `origin/hotfix/3.12.2`,`5f7d77dac3`. This record only describes the present restoration; Here's 2026-09-14. macOS Arm64's results on site.

## Feature Summary

| Item                | Decision-making                                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Intent / Capability | Chat creation and cold recovery do not depend on an optional remote configuration; OffPeak tool access when actually called |
| Level / Mode        | Validation, recovery, run-life defaults; implementation-handoff                                                             |
| Primary seeds       | createPixCodeAgentService, getModelContextBudgetStrategy, AgentRuntime, getAutoCompactThreshold                             |
| \_Other Organiser   | Duplicate creation, MCP Start, configure network failure per se, page ashscale, quota/cost algorithm                        |

## UI Surface Matrix

| scene / UI                    | Local Status / Command             | Share owner                          | Behaviour/ Boundary                                                 |
| ----------------------------- | ---------------------------------- | ------------------------------------ | ------------------------------------------------------------------- |
| Cold / Composer               | Renderer draft → V4 createSession  | Host capability → CLI Runtime        | Local registration tool; Configure sending without blocking sending |
| Organisation                  | sendText                           | The same. CLI Runtime                | No new budget to read; FIFO No change.                              |
| The sidebar is back cold.     | subscribe → resumePersistedSession | workspace capability → createRecord  | Retain the old workspace policy channel, restore history and tools  |
| Create tool for idle hours    | approval → OffPeakCreate           | Host handler → OffPeakTaskService    | Check ashscale/set/model when called before calling/deposit         |
| Busy Query Tool               | OffPeakList                        | Host local task repo                 | workspaceKey Segregation; No remote query added                     |
| Cell phone / remote workspace | trusted attachment → preferences   | Existing shared-host/remote bridge   | The same fixed budget; Remote still not registered idle tool        |
| Free Time Pages               | Original stock / form              | original subscription + task service | Page greyscale and access rules remain unchanged                    |

## Shared And Divergent Behavior

Both of them returned directly to the same shared budget constant; CLI Enter at Runtme with the protocol physical border. Tool registration only indicates that this machine is available for call and that access account numbers are available at the moment of creation. Page visibility is independent and open without registration.

## Relationships / Owners / Invariants

| Rank           | Relations                                                         | own / sink / prove                                                         |
| -------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------- |
| must-inspect   | Workspace Sync with legacy/V4 Create a tool register              | Host local capacity; Policy Tests and SCB01/02                             |
| must-inspect   | OffPeakCreate Verify createTask                                   | Host handler; SCB03 When rejecting createTask= 0, allowed path             |
| must-inspect   | Runtime Build compact / output cap / sub Agent                    | Core unified; SCB04 / OTB / subagent                                       |
| invariant-only | trusted clientMode, workspaceIdentity, owner/FIFO                 | Original attachment/CLI Authority, do not create queue or host             |
| invariant-only | client-config Successful cache/compulsory refresh/other consumers | The old provider owner; No caches added, timers added, backstage refreshed |

No new database/Settings ongoing; Compatibility agreement still accepts legacy, and the new Runtme does not use the old algorithm.

## Codegraph / Graph Drift / Delta

New worktree None `.codegraph`, without indexing as agreed; Check host & configuration for depth 2 through precise functions/call points CLI Runtume compact, output cap path. No codegraph scan is claimed. The lack of a chat start in the spectra cannot wait for these two configurations, already conversation-runtime and off-peak-model-execution Adds a non-variant to the user-recognized node. Other nodes/sides and durable structures remain the same.

## Planning Handoff

User final confirmation: Local tools are always registered and greyscale is only checked when actually created; Budget fixed preflight-v1, cancel the remote retreat. SCB01- 05. setup/action/assertion With evidence layers written first on case catalog and charge matrix. Network delay parameters are not in full order: pending barriers represent the worst of waiting; Configure rejections by a single measurement of Host; The old process heats up the cutting. No outstanding product items. Add E2E Still manual-review/pending, is not marked as manual review or Docker has access.

## Validation

### Run links and timing

```text
Enter -> Host local capabilities + fixed budget -> CLI acceptance -> Page binding/user message -> provider HTTP
               client/configs is always pending and does not participate in the above waiting
OffPeakCreate -> Existing Approval -> Host Grayscale/Package/Model -> createTask -> Get Number/Load into Database
```

The same segregated configuration gateway, the same fixture; Based on the interim restoration of the baseline production source code, the re-engineering test was followed by full restoration. The following is a single sample (ms) and does not represent the number of points on the line. HTTP Dot for local provider proxy to receive request, accept point CLI It's... `v4 prompt admitted` Logs; Page binding and user messages are visible by DOM Observer record.

| scene                                  | CLI Admission | Page binding | User message is visible | HTTP Request |
| -------------------------------------- | ------------: | -----------: | ----------------------: | -----------: |
| Baseline cold                          |         39444 |        39486 |                   40081 |        40091 |
| Fix Cold                               |           591 |          613 |                    1259 |         3373 |
| Refurbishment of session               |            16 |            0 |                     115 |           36 |
| Resuscitate cold recovery and send it. |            45 |            0 |                     113 |         1476 |

Page binding 0 for extension/restoration indicates that the session has been opened before Enter. The baseline has 8 configuration requests and 0 responses, which failed when sent because the tool list does not have OffPeakCreate; 6/6/10 for the three phases of rehabilitation, always 0 for response. The original evidence is in the work area. `packages/desktop/.e2e-artifacts/scb-baseline/` and `scb-final/` Each of them `timing-reviewed.json` Keep the session id associated with the original time stamp, runtime-logs Keeps the admission log.

Add a new example to further request Enter to HTTP Less than the current single configuration is timed out for 15 seconds and cannot be passed by "waiting for final success after timeout". Run independently. `scb-guard-isolated/` Passed, cold/renewal/recovered HTTP As 2743/87/218 ms, configuration remains unresponsive.

### Automation results

- Targeted services/host 4 files 91, Core 6 files 59, Session protocol 2 documents 90 were adopted.
- shared-host Text, remote workspace Bridge, document 3 was adopted.
- Free-time tools, real ad hoc database/simulation gateway integration, task service 3 files, 29 passes.
- Desktop Actual Electron E2E: Configure waiting for quarantine, model-output-token-budget, model-output-token-preflight Three specs passed; Compact 94K threshold, 21K reserve, Summary 20K and request-by-request caps Runtime/HTTP.
- root `pnpm typecheck`, Desktop `typecheck:e2e` By Core typecheck; root lint 0 errors, Core/bootstrap/contracts It's an independent 0 error; Structure check 0 for new questions.
- `PIXCODE_AFFECTED_TEST_BASE=origin/hotfix/3.12.2 pnpm verify:pre-push` Adopted: By baseline `5f7d77dac3` Runs the lint, structure, change order measurement, and relayed single measurement to achieve the real difference of the group, and is not a skipping result without the difference being submitted. Eventually, only this is to be added to the record and D49 Document format, production code and test remain unchanged.
- -Fixture metada check through. New case reservation manual-review/pending, does not claim manual review or Docker access.

### Failure to pass the border

- The Bootstream protocol test 109/111 was passed, and two failures were repeated in the original baseline: the array/object contract of Remote Cron denylist, Account Config witnesses. These acts were not modified accordingly.
- The global review level 9 errors are consistent with the original baseline: I74/I75 Quoted, 4 statistics, 3 generation documents are old. graph YAML Resolvable and non-repeated id; The four suspended edges are consistent with the original baseline and only two additional non-variables have been added for this time.
- Attach `conversation-session-offpeak-create` E2E Yes. beforeSession Read available arrays by object due to mock configuration code, report missing `account:pixcode-offpeak-idle-plan.api`, does not enter the test body, does not count through. The pick-up/deposit normal path is validated by the service integration test.
- Additional configuration at a time E2E Host during the capture model switch `runtime is not running`, no user messages were submitted; \_Other Organiser `scb-final-guard/`. This unprocessed model switch/repeat draft competition; Independent runback does not interpret this failure as configuration waiting, nor does rerun claim that the race has been repaired.
- Cellular link confirmed this time. shared-host/remote Bridge protocol and service level, unrun machine phone, SSH/WSL/Docker Full GUI; Not implemented Windows/Linux Desktop.continuous/replayable, owner with the code unchanged.
- CLI The top level lint wrapper lacks available turbo configuration; The above-mentioned packaged lint is the actual results of implementation.
- Unmodified configuration network/MCP Start the root cause and no new caches or background refreshs are added; Use its own algorithm until the old running process has been upgraded.
