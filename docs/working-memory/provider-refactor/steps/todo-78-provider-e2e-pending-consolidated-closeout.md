# Todo 78: Provider related Desktop E 2 E Untested Unified Closure

> currentstate(2026-09-09): Thisverify Todo is closed, the remaining items are taken over by [Todo102](todo-102-verification-debt-closeout.md) alone and are no longer in standalone sequence. The following state and failure are historical records, and close does not indicate that the original failure has been passed.

> state: completed ((Air is closed to execute regression; the time-out task retains the specified fixture/Account entitlement blocked)
>
> The date of the event is 2026-09-04
>
> Execute environment: The independent clean work tree `/Users/dev/Desktop/projects/z-code-e2e` of MacBook Air; all subsequent Provider/Desktop E 2 E are temporarily executed in the machine.

> Baseline: To sync the current to the work tree to veriysubmit, no longer use Air to modify the old submit or unsubmit in the original `z-code` directory.

## 1. Purpose

The Mac's real-time runtime is unified here by the previously distributed wait times in Todo 34, 40, 62, 73, 75, 77 and the time-to-task related Todo. Subsequent sequences are only judged by the list of Todo, and are not repeated in the old Todo.

This Todo is solely responsible for the actual operation, failure positioning and necessary repairs of Desktop graphics E 2 E; does not reopen the core Provider/Conversation E 2 E already proven, nor does it pass static typecheck, fixture check or buildsuccess as graphics E 2 E passes through.

## 2: The wheel has been discovered to be failing

| case                                            | currentresult | Direct phenomena                                                                          | Subsequent processing                                                                                                                   |
| ----------------------------------------------- | ------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `MP-UI-06` modelsettings Levels and Mapping     | failure       | The test is expected to be available in Chinese, but it is actually available in Chinese. | whether the verification case should be asserted in the current language; if it is anasserterror, change the test, not the product text |
| `QR-E2E-09` first chance to remind              | failure       | Page has no opportunity to tag, remind or respond to requests                             | Check the opportunity for data input and display conditions; confirm fixture                                                            |
| `QR-E2E-10`: The critical opportunity to remind | failure       | Page No critical alerts or requests                                                       | The QR-E 2 is positioned alongside the E-09 to avoid a set of preparation logics.                                                       |
| `off-peak-automations-home-layout`              | failure       | The taskcreateentry point is not displayed                                                | checkgradual rollout/mock whether the pre-set is still valid; business assert not modified before the hit                               |
| `off-peak-create-manage` Two cases              | failure       | Createentry point missing; second case not yet in the expected workspace                  | separate the confirmmentry point preposition and workspace switching problems, and confirm whether the test environment is the same     |
| `off-peak-limit-pre-gate`                       | failure       | Createentry point not found                                                               | The same entry point as other default cases, pre-set, fix or explicitly block the cause                                                 |
| `SE-01` Subagent create/editpersistence         | failure       | The Subagent Markdown produced is inconsistent with the content of the form               | Verify current forms and persistence semantics, confirm test whether the old field or old directoryysnapshot is still used              |
| `SE-02` Subagent default effort                 | failure       | Unoperated default effort still write `agents-state.json`                                 | Current product semantics judges whether actual regression or old testes are expected                                                   |
| `SE-03` delete Selected model                   | failure       | The Subagent Markdown produced is inconsistent with the content of the form               | Use the positioning result with SE-01 to avoid adding compatible branches separately                                                    |

The 30 pass from the original record, the 10 fail, the 1 skip from the pre-migration summary, cannot be directly used as the current baseline result.

The first round of 2026-09-05 completed in the MacBook Air's independent work tree:

- `settings-ui-polish.test.ts`: 7 passing, 1 skipped During the cleanup, the old language, modelenable line, capacity number and default value assert were removed; no product code was changed.
- Repo Wiki settings and generations: 2 is both a spec and a pass.
- Specifically, the functional rolloutentry point does not appear and the workspace is not switched. 3
- Subagent settings: enter business assert but 3 item failure, respectively involving Markdown fieldsnapshot and unoperated default effort whether or not writeestate; need to continue verification under current persistence contract.
- QR opportunity Full Quantity Case has not yet formed a valid result; Air's last run was blocked by the remaining Electron E 2 E process, which had to be run separately after cleanup.

2026-09-05 added QR and Subagent after the cleanup remainder process:

- `coding-plan-team-usage.test.ts`: 16 passing, QR-E 2 E- 09 / 10 failure. Both have entered Composer, but currentpage has no Context usage trigger, opportunity tag or reminder; the product code has not been modified, and the independent debug of the QR opportunity data/display conditions is retained.
- Subagent `settings-subagent-create-edit-persistence.test.ts`: The original test used the old `model` / `thoughtLevel` Markdown snapshot. The current `modelSelection` has been sequentially updatetested to the current `skipProvider` and the `max` prefix of the cancelerror; the SE-01 has been passed. The original SE-02 was expected to be the opposite of the current design: switching the model would materialise the model's catalog default reasoning. This round of verify was obtained by 03, which has been changed to verify semantics. The SE- was blocked when running independently by the modelleteentry point not finding the target model, and the UI would need to be added after diagnosis and then decide whether it was a positioning problem.
- 3 Spec: Even if the individual run is still stopped at the gradual rolloutcreateentry point pre-set, the business assert is not entered; currentrecord blocks the availability of E 2 E fixture/Account Provider, without modifying the business code while running.

The Open-Peak Blocking Runtime Proof (Air's first-round log) has been further confirmed: The Open-Peak Registry of the Host contains two hidden Off-Peak Providers, but accountconnections snapshot marks them and other account providers all as `entitled:false`; the Mock Mode of the `resolveOffPeakClientConfig` still requires that the projected Registry has a model available, and the mock only replaces the exposure/state plan, without falsifying the Account entitlement. Therefore, the entry point failure occurs at the Account Provider availability level and has not yet entered the ticket availability or task business link. The following must be completed with the independent Coding Plan entitlement fixture/availability mock if it is to continue; the UI assert or model selection logic cannot be modified only when the user is in the loop.

2026-09-05 is complemented by `coding-plan-team-usage.test.ts`: 18 / 18 Passed, containing CTP-01 11 2 ↓ QR-E 01 E- 02 / 03 / 04 / 09 / 10 / 120. To allow the opportunity to remind the case to reflect the real user path, test first selects the account provider Coding Plan through the Composer modelselection control, and then reloads the Renderer; while changing the urgent opportunity mock to each status response to provide future 179 seconds, avoiding the full Electron restart/build time to allow the 2 second opportunity to expire at fixed start time. Both were modified to E E fixture/preparation logic without modifying the production code.

2026-09-05 is running again on Air after the latest test helper from Subagent spec:

- `settings-subagent-create-edit-persistence.test.ts`: 3 / 3 is passed.
- This time only the E 2 E contract was modified: model line current is displayed by the text element with `data-testid`, delete helper simultaneously read text content and input value; current design top-level `max` is localized according to current design without explicit reasoning. The product has no running time code modified.
- After the model was selected by resultconfirmdelete for SE-03, Subagent retained the historymodel document and did not restore the candidate; previous failures were in test positioning and old assert, not in the Provider/Registry product regression.

2026-09-05 is running `coding-plan-team-usage.test.ts` again on Air (after the addition of CTP-02 B):

- `desktop-e2e-20260905-051133-051`: 19 / 19 is passed.
- CTP-02 B Independent confirm side headers image by display current Team Plan tag has been confirmed (((`Team`)). The case covers the graphicverify requirements of Todo 73; no product code has been modified.

## 3. From the range of the old Todo closure

### 3.1 Is closed

- Todo 34: Repo Wiki Three official E 2 E have been approved on the main line.
- Todo 40: Provider upgrade, Coding Plan main quota scenario and Automation createmanagement have been passed; QR-E 2 E- 09 / 10 is still being processed as above.
- Todo 62, 75, 77:modelsettings, Template create and reason level related graphics E 2 E Unified is covered by `settings-ui-polish.test.ts`; current only language assert issues for `MP-UI-06` remain.

### 3.2 Has recorded remaining environment blocks

- Todo 73: It has been independently covered by CTP-02 B and has been approved on Air; no longer as a repeat series of miscalculations.
- Todo 09 and the time-to-task closure: Three spec as an entry point gradual rollout/mock unshot and not entered business assert, kept as a fixture/Account entitlement block by the above table.
- Subagent settingspersistence: SE-01 03 has been approved on Air; no longer as a default set of repeats.

The previously recorded 45 Provider/Conversation macOS running proof continues to be valid; the real SSH Remote case remains blocked due to lack of credential and is not forged by the Todo. 57

## 4. Execute the order

1. First process test prefixes or language assert that do not involve product semantics and run independently confirm.
2. Repositioning QR with mock/gradual rollout data from the time-to-time task confirms whether testpreparation is a problem or product display conditions have changed.
3. The final verification of the completed Subagent persistence with Todo 73 side-case results; only when the evidence is clear is the production code changed.
4. After each group, check if the failure actually enters the business assert, introduce a new Provider/Selection branch, and then move on to the next group.
5. The independent work tree on MacBook Air will eventually re-execut all cases listed in Todo, and record through failure, skip and environment blocks; the unresolved project must retain the reason.

## 5. Acceptance threshold

- Each case in this Todo has a separate MacBook Air WDIO result, or a specific record blocking.
- Test failure, test pre-set unsuccessful and environment blocking separate records.
- The assert does not change the Provider, Registry, Overlay or model selectionsemantics by turning the assert green.
- The interaction code is modified to match the Desktop E 2 E and run the affected single measurements, `pnpm typecheck` and `pnpm lint`.
- After the description of the Mac running time in the old Todo was completed, the description was changed to the Todo to avoid repeated misstatements.

## 6. Current execution conditions record (2026-09-04)

- The current code workspace is for Linux; the official Desktop E 2 E is unified using the MacBook Air independent work tree, no longer using the Air's original `z-code` directory.
- The Linux static check or old submitresult is not used as graphical proof; the real SSH Remote case is still handled by the Todo 57's credential blocking record.
