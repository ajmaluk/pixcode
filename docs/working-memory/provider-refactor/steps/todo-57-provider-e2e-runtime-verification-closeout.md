# Todo 57: Provider E 2 E Real-time and Regression Closures

> currentstate(2026-09-09): Thisverify Todo is closed, the remaining items are taken over by [Todo102](todo-102-verification-debt-closeout.md) alone and are no longer in standalone sequence. The following state and failure are historical records, and close does not indicate that the original failure has been passed.

> state: implemented; 45 article macOS Provider E 2 E has been passed, only 1 article true SSH Remote Environment Case due to lack of credential not run
>
> The date of the event is 2026-09-01
>
> Input: Provider E of the 52 has migrated to 2 E, Provider Template of the 55 to 2026-08-31 Final semantics, 56 regression analysis, Remote Environment Provisioning behavior of the new.

## 0. Target

Todo 52 has completed the migration of test code, Fixture and current product semantics, but the main evidence of this is E 2 E typecheck, fixture validation, monometry, lint and full-story typecheck, which is not the same as the 37 article affected Desktop E 2 E has been executed entirely through real WDIO.

After the Todo 56's production semantics were stabilized, the Todo actually started the Desktop/Electron, and then grouped it back together, repaired and ran the Provider E 2 E until it was able to provide case-level execution proof.

```text
Todo 56 Production baseline stable
        |
        v
E2E Pre-set validation
        |
        v
The single Case WDIO Running the real thing
        |
        v
Mass repair by common root
        |
        v
Provider The regression group is running
        |
        v
Containers/Verify and report the entire group
```

## 1. Verify the quality

The first is that the two are not the same.

| Evidence                       | What can be proved?                                                      | E 2 E is equal to E E is equal to E E is equal to E E is equal to E E is equal to E E is equal to E E is equal to E E is equal to E E is equal to E AAZ E is equal to E AAZ E is equal to E AAZ E is equal to E AAZ E is equal to E |
| ------------------------------ | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `typecheck:e2e`                | E 2 E TypeScript can be compiled                                         | No, not at all.                                                                                                                                                                                                                     |
| fixture check / coverage audit | Fixture, manifest, cover the matrix structure correctly                  | No, not at all.                                                                                                                                                                                                                     |
| Unit test                      | Helper/Service Local behaviour is correct                                | No, not at all.                                                                                                                                                                                                                     |
| WDIO single spec               | The setup/action/assertion of the Case in Electron is actually complete. | Yes, the case.                                                                                                                                                                                                                      |
| Docker single spec             | The case was passed in a standard isolated environment.                  | Yes, the environment                                                                                                                                                                                                                |
| Provider/Conversation preset   | Case batches that have been included in the package are approved         | Yes, the kit.                                                                                                                                                                                                                       |

Finally, the report can no longer use the hydrogen-related check via hydrogen instead of hydrogen E 2 E has been run and passed through hydrogen. Unused, environment blocks, product failures and outdated cases must be listed separately.

## 2. Current product boundaries

- Account providers Provider Family and Structured Connection Selection currentcontinue are retained; no further deletion shall be allowed to correspond to the formal E 2 E;
- The old `mode/selectedKey` unrelease compatible Case continuedelete, not restorecompatiblemigration;
- Todo 55 is already the baseline of Todo: the normal third-party provider from the template create Personal example, the PixCode/account provider's custom API is no longer Family Connection Selection;
- The Account scene is driven by the official Account API/Credential mock, not disguised as a Personal API-key Provider;
- The Personal Provider scene is written as a formal Personal Overlay;
- Model Selection uses the full `{ providerId, modelId, options }`;
- Personal Config hotupdate allows for a time difference in production rounds, uniformly waiting for 2 seconds; only when CI is still insufficient to confirm, do the same helper up to 3 seconds;
- Do not restore deleted Registry revision push, old Provider mode, old dual reasoning map or specific model hardcode.

## 3. Common testing infrastructure

Continue to the public boundaries of Todo 52, without a new Effective Registry fixture:

- `seedPersonalProviderConfig(...)` / existing equivalent helper: write only Personal Provider/Overlay;
- The official Coding Plan mock + Credential Store: upstream facts such as preparation of accounts, plans, quotas, activity, opportunity;
- Atom persisted Model Selection helper: used only for cold start/reset Case;
- `waitForSelectableModel(...)`: Model selection is available from the official Selection View;
- `waitForProviderConfigPolling()`: 2 second tolerance only for Personal Config hot-updates;
- Bot Minimum non-empty Selection fixture: Only remove the Bot execute the preset, not replace the card/terminal assert;
- Provider Family Selection fixture: Write only current structured selection, not old mode/selectedKey.

Todo 56 Remote Provisioning E 2 E helper must be installed from a real connection lifecycletrigger, not directly to the Target Store disguised user link.

## 4. Execute the grouping

### 4.1 Group One: Smoke and Infrastructure

The case with the lowest and highest diagnostic value of pre-selection proves that the standard workdirectory of the MacBook Pro can actually start the Electron, connection mock provider and complete the assert:

1. The first case is a new and first case of Personal Provider.
2. The first is a coding plan settings case.
3. The model selection restore case is a cold-start model selection restore case.
4. The first is a Bot Selection/Card Case.

If Smoke cannot be started, modify E 2 E harness,build product or test environment; the Provider production semantics cannot be modified as a result.

### 4.2 Group 2: Regression of the 37 of the 52

The following is a list of the most commonly used methods for calculating the value of a data set.

1. The following is the list of the official languages of the Republic of Kazakhstan: 4
2. CTP/QR and Upgrade WebView;
3. CW/OTB/Personal Provider Hot updates;
4. Restart/Family Connection Selection;
5. Turbo/reasoning;
6. Subagent structured selection.

Todo 55 must also be aligned and run in the following final semantics representatives:

- In the same template create multiple Provider instances, Personal Overlay is not inter-contaminated with real request identity;
- PixCode/account provider custom API through the normal Template create, without access to Account Family Connection Selection;
- Welcome API Key creates a new Personal Provider instance every time, without the fixed Provider ID;
- Template default value, Personal modification using the same Resolver baseline as the restoredefault;
- Provider top layer `enabled`, `standard-builtin` and common Built-in resurrected entry points are zeroed in UI, protocol and persistence.

Each group deals with the rule:

- Retrieve and save the full failurelog/screenshot with the original spec;
- The first is to determine whether the production of bugs, fixtures, drifting, outdated assert or environmental problems are the same.
- Production Bug: First add a test that can fix the root cause, then at least fix the production code;
- Fixture Drift: Change the setup only, without weakening the original action/assertion;
- Outdated behavior: Only when clear judgments have been made can Case be deleted or rewritten and catalog/matrix sync be made;
- When the Provider/Account/Selection product semantics needs to be changed, stop implementing and requesting a ruling.

### 4.3 Group 3: Remote Provisioning by the 56

The new or upgraded Remote Environment demonstrates that:

- The same Environment open second Workspace does not sync the second time the first time;
- After local Personal Config save, the remote is then rebuilt using a new configuration.
- Configured Default/Account/Credential changes trigger sync;
- Local Personal Config or delete allowlist credentials can be spread;
- The sync continues to save and eventually converges to the latest snapshot.
- Provisioning failure does not block Remote Workspace;
- `workspaceIdentity` routing and mobile replayable boundaries that do not affect remote Workspace.

The new case prewrite corresponds to the case catalog/coverage matrix. Interactions that require a confirmation from an artificial experience must be pre-installed with `manual-review/pending`, and must not be disguised as a formal cover until confirmed.

## 5. Real-time running process

### 5.1 Each case is a

```bash
pnpm --filter @pixcode/desktop typecheck:e2e

pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts \
  --spec './test/e2e/<path>/<case>.test.ts'
```

The Conversation Replay Case must also:

1. The following is the list of the official languages of the Republic of Kazakhstan: `e2e:fixture:check`
2. Using `common.json + case-local fixture` live running, demonstrating that it does not rely on legacy shared fixture;
3. The default replay is running again.
4. Case Docker admission proof for those who need access to container kits.

### 5.2 Batch regression

The risk-increased:

1. Provider/Account/Selection/Provisioning directed single measurement;
2. `pnpm --filter @pixcode/desktop typecheck:e2e`;
3. The first is the Smoke WDIO.
4. The six groups of Provider WDIOs above;
5. The official case for remote provisioning;
6. `pnpm typecheck`;
7. `pnpm lint`;
8. `pnpm test:unit`;
9. The corresponding preset for `pnpm test:e2e:container:conversation` or current actual receiver Provider Case.

The MacBook Pro is unified and runs from standard warehouse directorybuilds, not from worktree semi-finished builds, old Electron processes or other clone mixed products. Temporary logs and artifacts use a test framework that has a directory, without creating a second set of permanent environment configurations.

## 6: Restoring discipline

- E 2 E does not directly write Effective Provider Config,Registry Snapshot or executable tag;
- Personal Config rounds only use the unified 2 second helper, which is upgraded to 3 second when necessary;
- The user can also use the API key to access the account.
- The first is the "Migration" which is not available on the teststore.
- Capability when running without inferring the `providerId` / `modelId` hardcode;
- The first step is to ensure that the user's password is not compromised by the user's password.
- The Chinese root is preserved for comment and corresponding regression test when producing Bugs.
- After each group is completed, review diff, confirm that no manual modification of the CI/workspace baseline is done.

## 7. Resultrecord

Add an execution matrix to Todo, and each case records at least:

| Case | environment | First result | The root by the classification | Changes | The final command | The final result | artifact |
| ---- | ----------- | ------------ | ------------------------------ | ------- | ----------------- | ---------------- | -------- |

State only allows:

- `passed`: The actual WDIO/Docker execution is passed;
- `failed-product`: Confirm the manufacturing error;
- `failed-fixture`: testinput/assert drift;
- `blocked-environment`: environment cannot be started or dependent on absence;
- `not-run`: has not been implemented;
- `deleted-by-decision`: Clear product decision deleted.

## 8: Closed the door

- The Provider E 2 E retained by Todo 52 has all the actual WDIO results, no longer just static pre-set validation;
- The Environment-level sync of Todo 56 has at least one formal remote lifecycle E 2 E, and the rest of the combination is covered by unit/integrated test;
- Family official behavior continues to be tested, and the old mode/selectedKey compatible remains zero;
- All production bugs have evidence of prior failure;
- `typecheck:e2e`, root typecheck, lint, full quantity unit and associated container preset passed;
- Environment blocker is recorded separately and cannot be written without running;
- The update case catalog, coverage matrix, and the implementation state and final verification matrix of the Todo 52/56;
- Finally, submit Conventional Commit; if the production of repairs differs greatly from pure testmigration, submissions can be disaggregated according to the reviewable boundaries, but not required to return to manufacture additional abstractions.

## 9. 2026-09-01 Implementation of the result

This round does not continue to maintain the old Provider Registry fixture, but instead fixes the actual input and the actual run-chain:

- Draft Model Selection Now buttonRecent Effective Selection → current Account Provider First model → Host preferred Resolve; When Account Registry delays release, Selection View revision will allow preheated Draft refresh without obvious model intent, to avoid the fact that early DeepSeek is permanently frozen;
- Case, representing Provider Template, uses two instances of DeepSeek Templates, verify instances of identity isolation, the rare Personal Model Rule, restoredefault, and the real requestfield of OpenAI Chat Completions.
- OpenAI Chat Completions Fixture is a modification of the `max_tokens` from the old `max_completion_tokens` to the `max_tokens` that was created by the official Option Map; Anthropic Fixture continues to use;
- Coding Plan, Upgrade WebView, Subagent, cold restore, output budget, Restart, Turbo and Bot Case all retain their original business assert;
- The selected-key migration case continue for the lost product object is delete by default and does not restore old Family mode/selectedKey compatible;
- SSH-P 0 - TASK-01 Added the official Remote Environment proof: the first Workspace generates Provisioning staterecord, the second Workspace in the same SSH Environment does not generate a second first syncrecord.

### 9.1 MacOS Electron/WDIO real-time running proof

| Scope                                   | result | Artifact / state                                                                                                       |
| --------------------------------------- | -----: | ---------------------------------------------------------------------------------------------------------------------- |
| Bot automation / Feishu lifecycle       |    5/5 | `desktop-e2e-20260901-123836-685`                                                                                      |
| Coding Plan Team / quota reset          |  18/18 | `desktop-e2e-20260901-134307-916`                                                                                      |
| Upgrade WebView refresh                 |    2/2 | `desktop-e2e-20260901-140456-210`                                                                                      |
| Built-in Subagent model selection       |    1/1 | `desktop-e2e-20260901-132851-878`                                                                                      |
| Context Window cold resume              |    1/1 | `desktop-e2e-20260901-134040-202`                                                                                      |
| Model output token budget               |    1/1 | `desktop-e2e-20260901-134123-921`                                                                                      |
| Provider settings transition            |    3/3 | `desktop-e2e-20260901-134207-163`                                                                                      |
| Provider restart recovery               |    4/4 | `desktop-e2e-20260901-133355-002`                                                                                      |
| Turbo recovery                          |    3/3 | `desktop-e2e-20260901-133648-823`                                                                                      |
| Turbo switch                            |    3/3 | `desktop-e2e-20260901-133743-135`                                                                                      |
| Output-token preflight                  |    1/1 | `desktop-e2e-20260901-134931-393`                                                                                      |
| Output-token preflight smoke            |    2/2 | `desktop-e2e-20260901-135009-362`                                                                                      |
| Provider Template add/edit/restore/send |    1/1 | `desktop-e2e-20260901-140409-625`                                                                                      |
| selected-key migration                  |      — | `deleted-by-decision`                                                                                                  |
| SSH Remote Environment Provisioning     |      — | `blocked-environment`: MacBook Pro unconfigured `PIXCODE_E2E_SSH_HOST/USERNAME/PASSWORD`, not marked as a static check |

All of the above operations were performed using the same submit and standard `mise`/WDIO links in the MacBook Pro's independent clean runtime clone, without reusing the old Electron products in the workspace.

### 9.2 Warehouse is closed

- Provider/Provisioning/Selection Directional Single Measurement: 8 file, 64 is passed;
- The affected 9 Conversation Fixture check was passed in full;
- The `pnpm --filter @pixcode/desktop typecheck:e2e` is approved;
- The `pnpm typecheck` is approved;
- `pnpm lint` is approved, with only the existing warning reserved for warehouses;
- `pnpm test:unit`: 1501 Test Files, 12797 bar Tests Passed, 1 file and 25 bar test were skipped according to configuration;
- Modified file format check with `git diff --check` passed;
- The full-scale `pnpm fmt:check` is still blocked by the existing HTML grammar and `apps/pixcode-cli/tests/gb2312.js` read issues in the Electron documentation example;
- Conversation coverage audit The current round of OTB manifest/fixture has been restored consistent, with the remaining failures being for the independent Hooks Lifecycle ledger sequence/text and three already generated document expirations;
- Both the original and MacBook Pro do not have Docker CLI available, so the Conversation container preset is `blocked-environment`, not as a pass.

### 9.3 Todo 59 Follow-up correction

The current account provider is the host preferred account provider, and the recordhistory implementation is the same as the previous version. The only current rule is: valid Recent priority; `preferredSelection` of the target host is used directly when Recent is missing or failing. Renderer no longer understands the default model priorities of the Account Provider, and reasoning options are unified and carried by the Host. 59
