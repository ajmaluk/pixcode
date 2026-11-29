# Todo 99 Reviews and Verify accounts

The date is 2026-09-09. Baseline `86bbe157c88e8e599694afb53c39f6dac125ac08`; implemented in recovery worktree, not covering other Provider documents/migration changes that existed simultaneously. The scope is determined by the [Todo99](../steps/todo-99-worker-account-selection-repair.md) contraction decision.

## 1. Impact on state ownership

This round has no newpage, menu or ModelFactory. The UI still consumes the same view of the target host; changes include Host/Worker delivery, explicit subtask resolution and Bot/attachment sending. The display surface of desktop and mobile phones is the same, which does not mean that delivery or workspace can be confused.

```text
settings/Identity/Rights -> Account result -> Host Applied Registry
                        |
                  Both Client queueread + RPC)
                        |
                 Worker Source: received
                        |
             Configuration source matching -> Registry The whole thing applied
                        |
           Public Facade + Original selection -> Temporary valid selection
                        |
                submit/Send a fixed selection
                        |
                ModelFactory Accurate validation
```

| state                                  | The only owner                            | This is not a clear move.                                                           |
| -------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------- |
| The original permanent selection       | Session, task or profile original storage | Not write blank when query/refresh; not create Bot binding                          |
| Account current/interest/dynamic model | The same result as Host Account Source    | Not to write current Provider configuration; not to extend to normal Provider/Table |
| Worker can execute the set             | Worker has already applied Registry       | Do not accept Source as already used                                                |
| This time model                        | Admission Fixed Selection / Active Model  | Factory not remaped, not replaced by a fixed request due to background update       |
| Mobile phone connection and restore    | Shared-host attachment / replayable       | Do not switch on the host/agent phone, do not change the desktop continuous         |

## 2: Five repairs and reviews

| project                     | Implementation and Evidence                                                                                                                                                                                                                                         | Most of the                                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| P 100 - 01 Full states      | Shared strict schema, Host sequencing, Worker parse/source fully portable; regular hosting account entitled=true, missing current, rejected. Real Built-in test Individual→Team→Personal Registry Collection with Facade result                                     | Back and forth in single process is not equal to real SSH deployupgradeverify                                                               |
| P 100 - 02 Received/applied | The default version is received revision; failure not record received success. The equivalent of replace=false is still refresh. Protocol Server modifies the production and delivery method Verify Source B/Registry A and support configuration B applications    | The newest barrier is to ensure/queue, without rebuilding lifecycle or new latest barrier.                                                  |
| P 100 - 03 Obvious child    | Node Facade constructor shared by Host/Worker; passed to Core, Workflow, Script via DI. override Priority; explicit failure cannot be inherited; implicitly retain parent Active Model                                                                              | The current configuration of the normal child and Script child is disable again create Subagent, which cannot be used for the test fiction. |
| P100-04 Bot                 | binding after reading Session complete original selection→ same View→send transmits valid selection; invalid does not send, does not change the original intent.. `/model` and reasoning instantly save the same Session, complete setter pre-validation save after | Synthetic Bot Harness is not a replacement for Flying Books/Real Worker Request                                                             |
| P 100 - 05 attachment       | Task adapter, Agent parameters, strict protocol and Core intent all carry Selection/modelExecution; execution of credential is only non-permanent dependence. legacy backdrop waiting for real completion and release of this round of attribution/controller       | The legacy send configuration does not create a new V 4 replay/ACK path                                                                     |

Real create chain new evidence: `workflow-effective-selection.test.ts` runs a real Workflow child, with its Agent tool running the obvious Subagent, asserting the final model execution using the new Provider, parent Session and profile unchanged.

`session-selection-cold-resume.test.ts` create real-world Session, complete setModel after closing App/SQLite, reopendatabase and App resumes, final model execution observed to the same Provider/model/high; illegal complete selection left no half-modification left. Model executors are isolated alternatives, and therefore are integrated when running, not written into the model line or the cross-end E 2 E.

## 3. Conclusions by consumption entry point

| entry point              | Check results / decisions                                                                                                                                                                                                                                                                                                          |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Composer                 | `useModelSelectionView` subscriptiontarget service; consumers with original intentions read it after the event, not receiving the broadcast result of non-callers' intentions directly; generation/requestId discarded the old backpack. Readfailure keeps the ready view. Tests are already passed; React is not changed          |
| scheduled task           | `automationModelSelection.ts` in the new submit boundary getView ((selection), there is an issue/missing levelfailure, returning effectiveSelection; preferred is used in unspecified selection. Fixed run not re-parsed. Both tests passed                                                                                        |
| Wiki                     | `RepoWikiModelClient.readConfig(resolveIntent)` clearly distinguishes between newly generated and fixed post-filled pages. The former carries selection to get a valid value, while the latter keeps the configuration fixed; workspaceIdentity is passed to targetread. The existing test passes                                  |
| Sub-titles by Sub-titles | Clearly running Worker local public port; implicit, internal override, execution range not remaped. The actual Agent tooltest and restore child and the re-inputtest both have requestassert.                                                                                                                                      |
| Workflow                 | The actual Workflow subset Runtime's explicit profile has been verified; the parent Workflow inherits the original Session execution schedule itself, not automatically selecting the model for it                                                                                                                                 |
| Script                   | `agent(..., opts.model)` is an existing open-source program that calls parameters, accurate provider-qualified selection; no parameters inherit parent selection. Script child banned the reboot of Subagent, but DI still transmitted it. This is not a change in the program interface semantics                                 |
| Title / Goal Title       | Sidecar uses explicit title configuration or Session selection, and after accurately creating applications already have an assisted low-cost option; not arbitrary UI draft consumption. No new UI independent entry point, this round does not change its contract, and does not claim to have automatically followed the account |
| Compact                  | Input Active Model is preferred in runtime; separate paths are missing for Session-specific create. The new user intends to not compress the inside every time the request is made; this wheel is kept, not stolen from the factory.                                                                                               |
| Memory                   | Extraction captures the Model that generates work; Dream lacks the precise create from Session. `captureProjectMemoryAgentContext` fixed model and above context; this round does not redefine Dream Scheduling Contracts                                                                                                          |
| Off-Peak                 | Ticket/selectionScope/requestAuth fixed with input; attachment replenished depending on the original Ticket not crossing account migration; internal override blocked due to profile failure                                                                                                                                       |
| Bot busy/Guide/queue     | This round of analysis is only added to the new input branch of the blank. Both busy branches maintain CommandInbox/ have accepted inputsemantics, and no queue remap or second accepted queue                                                                                                                                     |
| The phone/SSH            | The new read uses the task target workspaceIdentity; Session setter/attachment protocol replicates the original service, without changing attachment,owner/lease or deliveryKind. Real deployment/multi-end and Session still need separate product proofs                                                                         |

The fact that the plug-in is still plugged does not mean that all the history support features have been implemented in future multi-account products; it only means that it is not confused with the new intent/freeze of the Todo 99's decision to implement the border. The Todo 101 is not in this range.

## 4: Two local competitions

### R 100 - 02: Recovered and locally repaired

The controllable Source.read delay makes the old log delivery order to account-4 →account-3; the original queue is only serial RPC, no serialread. Read will be moved to the same client original queue, test before failure passes, and complete Host providerRegistry test 14 / 14 passes. The new mergequeue/clock/retry is not new.

### R 100 - 01: Observable domain switching has been restored and local protection

ReadSettings is a memory isolation experiment: readSettings is first selected by A, then by B, then by Team; the identity/API query uses B, but outputs the current=true,Team current=false. The first is that the syntax of the syntax is not a problem.

Resolver now copies the settings of this round, and reads the identity and settings at the end; changes can be observed to reject the result of this round. In particular, it is guaranteed that previousScopes will not be updated before the rejection, otherwise unreleased B will contaminate the last-known-good judgment. The first two switching tests (Connection, ID) are passed after failure, and the next success cycle can still be reset correctly.

Limitations: No universal single-mode account generation is introduced, and no claim can be made to solve all A→B→A or cross-service atoms that are switched after the query is completed. The account is temporarily available alongside the original AccountService event/failurerestore, allowing for the full old snapshot; future global account installation will alter alternative processing.

## 5. Verify accounts (continued additions, not completed in part by pretending)

The wheel is running:

- Bootstrap account, protocolselection, session facade, provider runtime, workflow: 6 file 28 is passed; another new SQLite cold restore 1 is passed.
- Core/Subagent/Script/Workflow/Protocol whole group: 167 article passed through, 1 article failed. failure is a baseline distant Cron denylist, see below; not all-green.
- Host providerRegistry: 14 article is passed, containing delayed read reverse regression.
- Account Resolver + AccountService: 24 article was adopted.
- Composer hook, timely sending, Wiki client/target, AccountService: 5 file 38 is passed.
- Root `pnpm typecheck` is passed; bootstrap `tsc --noEmit` is passed; `pnpm lint` 0 error, 39 has a warning. The above check should be run again after the final increase.

Test fixing: old template in process-provider-registry-runtime missing nameMap/config External layout, model missing required reasoningLevel, Personal fixture, carries discarded matchRules that lead to 4 case failure. Only testinput is aligned, Schema is not produced, and the format is not compatible; the complete 10 example restore is passed.

Productverify: Air Newly built isolation directory `/Users/dev/pixcode-todo99-e2e.AurUlf`, untouched running daily App; offline installation due to private CUA Git reliance on still trigger keystrokes - 25308 failure. The user has changed his authorization to Pro, management SSH is available, and the directory `/Users/dev/pixcode-todo99-e2e.1lO3PN` is isolated. W 99 - E 01.. 06 remains pending until the corresponding request/process/cross-end proof is obtained; no direct promotion can be achieved with this page's integrated test.

### The discovery of the other is already a failure.

`pixcode-protocol.test.ts`'s 4 remote SSH/WSL default disable All Cron files are still failure: actual denylist is only Bash, expected with another Cron. The baseline has the same differences; the production source code retains the unused remote tool constant/identity import. The original disable contract must be verified separately for the purpose of the complete green deleteassert and the Cron product semantics.

## 6. Correction of documents and graphs

Codegraph current is not available; the actual symbol/call chain review does not claim full stock indexing. The old plug-in display in the functional map Subagent is still waiting for the protocol design plug-in to be updated with the actual DI installation in this round; add Node Facade,Subagent resolver codeSeeds to the Todo 99 link. Lifecycle unification, independent CLI, migration and Todo 101 are not clearly included.

At the same time, correct the old paragraph of the Agent tool link document: Markdown official field has been ruled by Todo 97 back to `model` / `thoughtLevel`, cannot continue to write the unlaunched `modelSelection` double-read priority; this is a document correction, this round has no newmigration code.

## 7. Pro is the final installment of 2026-09-09.

Test directory `/Users/dev/pixcode-todo99-e2e.1lO3PN`, Node 24.14. 0, Electron/Chrome 146; using a separate copy of the current worktree source code, not changing Pro routine data or Git checkout, and not operating keystrokes. The code base line is the page header, and changes to Todo 99 are to be submitted. When `.git` is missing, the source of the record cannot be replaced by the built-in version.

| case / run                                                                                                         | Results and evidence                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conversation-session-model-provider-effective-selection`, `desktop-e2e-20260909104713317-p13081-192c13543a9c637f` | 2 / 2 By: not sent original selection reserved, Team/high actual request, old timed selection actual sent                                                         |
| `conversation-session-worker-effective-selection`, `desktop-e2e-20260909111544019-p19700-8c54b26069ee4be6`         | 3 / 3 is passed by: W 99 - E 01, E 02 / E 03 / E 06, see the following evidence columns: 04                                                                       |
| `bots/manual-review/pending/bot-effective-selection`, `desktop-e2e-20260909112059410-p20639-1fd964b954aa4d72`      | 5 / 5: available/not available after binding, active settings top-level, first-time send/menu retains original intent; this group is still synthetic task harness |

The `summary.json`, `summary.md`, `test-results.ndjson` are located in the `packages/desktop/.e2e-artifacts/<run>/` of the above test directory; model request proofs are also available in `network-capture/coding-plan-data-plane.json` and `upstream-provider.json`. The majority of WDIO logs are not in Git.

- E 01 uses the real Electron,Host,Agent tool and child Runtime to capture the adapter model-io:profile Original Personal Provider→ Actual Team is the same model/high, the parent session still uses DeepSeek, Markdown bytes unchanged.
- E 02 /E 03 /E 06 is a virtual Node Host→ real stdio worker, which is not a fake name for the mobile page. Bot entry point duplicates the Task adapter; only IM and account upstream/model HTTP are isolated. The next round of request Team/high, `/model` instant max, `/think low` instant save, dispose Worker resume keep low; attachment use execution/high and FIRST/SECOND order, Session low is not covered.
- E 04 controlled to keep Worker A, Host B; original test exposed real flaws rather than just fixture issues: ModelFactory internal turn catch external failure, only recordlog, no turnError/V 4 error. The new Core Red Light Test proved the event to be 0; the catch of the locally fixed Create Model, reused after the same outcome, and the Pro was passed. Acceptance includes `turn.failed`, V 4 `phase:error`, no new model request, Session original selection unchanged, and actual success is re-submitted after delivery B. There is no new syncbarrier.
- 3 is not a new case that is directly classified as formal. Fixture check: Account request is processed by an independent coding plan mock data; the rejection marker should not be sent HTTP; `E2E_PLAN_NON_DEFAULT_MODEL` is a constant name; PARENT_DONE is the response text. DeepSeek's two parent requests are recorded as synthetic/fast-text in the case-local manifest. Subsequent Docker/formal upgrades must align with the original manual process according to the corresponding fixture, without current warning when producing requestexception.

The final check: Root `pnpm typecheck` passed; `pnpm lint` 0 errors; 39 has both warnings; Core build,Bootstrap typecheck,desktop typecheck:e 2 e passed. Host/shared 7 file ** 257 article passed**, Agent/Core/Bootstrap directed 10 file ** 81 article passed**, both desktop/remote/web service regression 6 file ** 42 article passed\*\*\*\*** These counts are rounded, without adding the repetition to the number of independent cases. The existing Cron failure of the previous full protocol group is retained in section 5, without the full green-colored assumption.

** Final second ruling:** User reply is not yet available, you have taken the lead, and explicitly suspend the same version Web page and the W 99-E 05 mobile shared-host+SSH joint laboratory. This round of implementation can be concluded with a review without declaring the article's approval. Synclifecycle, A→B→A Global Transaction, Independent CLI, and Todo 101 are still not in compliance with the original ruling. Host/Worker release must use the same set of protocol products; this round does not replace the user deploy Web package.

### Independent verification of the submitted source code

Implemented Submit: `b4ffe44db0` (`fix(provider): complete worker account selection repair`), not forwarded. Submit and isolate the other unsubmitmigration source/test from the Pro copy into the submit file, without changing the local workspace. Rebuild Desktop and Agent, Worker Effective Selection Spec ** 3 / 3 Again through**: `desktop-e2e-20260909112629814-p20925-4b9a692d8243878d`, the artifact pathrule is up.

`packages`:** 6,754 file is consistent with implementation submission, 0 difference\*\*** The first and only difference is the new unsynced Core monometer, then the patch; does not affect the previous executable). This avoids mixing testresults with other dirty production source code for this submission backlog. Deploy packet version unknown, buildcache or old through record is not proven as source. `apps/pixcode-cli` `config` `.ts/.tsx/.json/.mjs/.cjs/.yaml` 1
