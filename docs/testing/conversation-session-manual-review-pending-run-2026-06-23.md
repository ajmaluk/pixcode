# Conversation Session Manual Review Pending Run - 2026-06-23

This record is used for succession. `packages/desktop/test/e2e/conversation-session/manual-review/pending/` Review migration by article: running sending spec first, passing the entire document and asserting that semantics are suitable for the default acceptance before moving back `packages/desktop/test/e2e/conversation-session/`.

This is a historical run record of 2026-06-23 to 2026-06-24, which does not mean that these specs are still formal armed. Follow-up V4 migration has included `conversation-session-turn-steer-probe.test.ts` History re-downgrade to `manual-review/pending`; Current Physical Path and Formmate Status As [conversation-session-e2e-coverage-matrix.md](./conversation-session-e2e-coverage-matrix.md) Yes. Below is the "Transformation to Default Conversion" E2E It is not an option for the government to take action on the issue, but rather for the issue of promotion and running back.

## Run commands and products

One run:

```bash
PIXCODE_E2E_MANUAL_REVIEW=1 pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/manual-review/pending/conversation-session-compact-auto.test.ts'
```

- Summary: `packages/desktop/.e2e-artifacts/desktop-e2e-20260623-153459-510/summary.md`

Batch sequence running:

```bash
PIXCODE_E2E_MANUAL_REVIEW=1 PIXCODE_E2E_SPEC='<remaining pending specs>' pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts
```

- Summary: `packages/desktop/.e2e-artifacts/desktop-e2e-20260623-154027-061/summary.md`
- Wrapper log: `tmp/manual-review-run-20260623154025/wdio.log`

I found it after a run.

```bash
PIXCODE_E2E_MANUAL_REVIEW=1 PIXCODE_E2E_SPEC='./test/e2e/conversation-session/manual-review/pending/conversation-session-running-send-now.test.ts' pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts
```

- Summary: `packages/desktop/.e2e-artifacts/desktop-e2e-20260623-160950-505/summary.md`

Manual interference confirmed runback

```bash
PIXCODE_E2E_MANUAL_REVIEW=1 pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/context/conversation-session-compact-interrupted.test.ts'
```

- Summary: `packages/desktop/.e2e-artifacts/desktop-e2e-20260623-163701-534/summary.md`

Erasing postretry confirmed pending spec:

```bash
PIXCODE_E2E_MANUAL_REVIEW=1 pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/manual-review/pending/conversation-session-compact-auto.test.ts'
```

- Summary: `packages/desktop/.e2e-artifacts/desktop-e2e-20260624-042921-602/summary.md`

Adding pretentious and positive statement:

```bash
PIXCODE_E2E_MANUAL_REVIEW=1 pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/editing/manual-review/pending/conversation-session-edit.test.ts'
```

- Manual summary: `packages/desktop/.e2e-artifacts/desktop-e2e-20260624-064810-462/summary.md`
- Manual result: 2 passed. Confirmed `held queue + compacting Repeat in /compact` Scene passed: Repeat `/compact` You can't compress, you can't join, you can't add a command request, you can't display it as a regular user message.
- Default path repeat:

```bash
pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/editing/manual-review/pending/conversation-session-edit.test.ts'
```

- Default summary: `packages/desktop/.e2e-artifacts/desktop-e2e-20260624-070956-672/summary.md`
- Default result: 2 passed. Moved `manual-review/pending`, switch to default conversion E2E.
- Capture note: D10 , stop break windows depend on slow flow; Real DeepSeek Capture may have been completed at the time of the first visible delta appearance, not as stabilizing stop date. edit rerun special default fixture, with different responses `upstream-e2e-edit-rerun-ok` Prove that after edit did trigger a new query.

Turn Steer trackback by default after turnback:

```bash
pnpm --filter @pixcode/desktop test:e2e -- --spec './test/e2e/conversation-session/execution/conversation-session-turn-steer-probe.test.ts'
```

- Summary: `packages/desktop/.e2e-artifacts/desktop-e2e-20260624-070258-617/summary.md`
- Result: 3 passed. Moved `manual-review/pending`, switch to default conversion E2E. The spec explicitly cut back `queue` Interactive behaviour overwrite M01-M05;`guide` Mode continues by `conversation-session-running-guide-steer.test.ts` Overwrite.

Runtime response single:

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-compact.test.ts -t "retries auto compact up to three attempts before continuing the turn"
```

- Result: 1 passed

## Moved

The following spec whole file is passed and reruns after moving to the default path are still passed and moved to `packages/desktop/test/e2e/conversation-session/` , and write back over the matrix path.

| Spec                                                   | Result                                                                                       |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `conversation-session-compact-manual-queue.test.ts`    | pass                                                                                         |
| `conversation-session-compact.test.ts`                 | pass                                                                                         |
| `conversation-session-config-and-multisession.test.ts` | pass;2026-06-24 Amend completed session after miscalculation failed, default path is runback |
| `conversation-session-first-send.test.ts`              | pass                                                                                         |
| `conversation-session-goal-queue.test.ts`              | pass                                                                                         |
| `conversation-session-queue-operations.test.ts`        | pass                                                                                         |
| `conversation-session-running-guide-steer.test.ts`     | pass                                                                                         |
| `conversation-session-stop-empty.test.ts`              | pass                                                                                         |
| `conversation-session-stop-held-queue.test.ts`         | pass                                                                                         |
| `conversation-session-turn-steer-probe.test.ts`        | pass;2026-06-24 Reruning Default Path After Filling Que Pre and Slow Tool Final Fixture      |
| `conversation-session-edit.test.ts`                    | pass;2026-06-24 Completion D10 Stop gate with edit rerun fixure                              |

## Passed but not moved

| Spec                                                       | Reason                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conversation-session-compact-auto.test.ts`                | 2026-06-24 Run through. G01 The first successful primary path of the campaign has been severed. G08-G10 Retry overwrite by `apps/pixcode-cli/packages/core/tests/runtime-compact.test.ts` (b) Undertaking; The default path migration and the default date runback have not been executed.                                                                  |
| `conversation-session-compact-timeline-projection.test.ts` | Sending path passed, but both tests directly failed when moving to default path restart: still requested inside `PIXCODE_E2E_MANUAL_REVIEW=1`. We need to get rid of it first. manual-only Move after relying on or supplementing the default replay caliber.                                                                                               |
| `conversation-session-compact-interrupted.test.ts`         | 2026-06-24 Rerun passed, confirming that the previous failure had resulted from manual interference; The default path migration and the default date runback have not been executed.                                                                                                                                                                        |
| `conversation-session-model-switch-auto-compact.test.ts`   | Sending path down, but moving to default path runback N06 Could not close temporary folder:%s Need to fill default first replay/capture The caliber is then moved.                                                                                                                                                                                          |
| `conversation-session-running-send-now.test.ts`            | 4 All the tests were passed, but the last one with the title and assertion is clearly reproducing the current bug: continuous quick clicks immediately lead to re-transmittance and consumption of unpointed items. This claim cannot be accepted as a default semantic, but needs to be changed to the desirable product semantic assertion before moving. |

## List of failures

| Spec                                                       | Lose it.                                                                                                                                                    |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conversation-session-fork.test.ts`                        | Father session goal + help queue fork scenario did not find the expected queue; After edit fork copyed the old branch text.                                 |
| `conversation-session-goal-run-cases.test.ts`              | MR-GOAL-07 Queué did not become 3; MR-GOAL-11 The immediate dispatch button for queued goal did not appear.                                                 |
| `conversation-session-goal-session-model.test.ts`          | Queued moveal current model requests for catches that do not meet expectations; DeepSeek model not returned after session switching `deepseek-v4-flash`.    |
| `conversation-session-goal.test.ts`                        | completed/running/held Queue's. `/goal` # Call it "kind" `goal`, actual `turn-steer`.                                                                       |
| `conversation-session-interrupted-actions.test.ts`         | The interrupted scene did not appear to click the stop button.                                                                                              |
| `conversation-session-model-config.test.ts`                | Session A Initial Request To Capture `deepseek-v4-pro/max`, does not match the toolbar selection.                                                           |
| `conversation-session-model-switch-compact.test.ts`        | Toggle aftersecondary did not reach `deepseek-v4-pro`.                                                                                                      |
| `conversation-session-model-switch-queue.test.ts`          | Running queue pre-consumer cut model scenario `text`, actual `turn-steer`.                                                                                  |
| `conversation-session-model-switch-tool-edit-fork.test.ts` | Tool Window Not Found `deepseek-v4-pro` Options; edit/fork Following model switch and new task click failed.                                                |
| `conversation-session-prewarming-queue.test.ts`            | Continue to enter the expected kind as `text`, actual `turn-steer`.                                                                                         |
| `conversation-session-running-actions.test.ts`             | Running disabled fork/edit The scene did not appear expected asistent text. 2026-06-24 Follow-up manual review passed and moved to the default replay path. |
| `conversation-session-running-queue.test.ts`               | Running Normal Input and `/goal` The scene expected kind of `text`, actual `turn-steer`.                                                                    |
| `conversation-session-tool-actions.test.ts`                | No match found `toolu_e2e_read_action_guard`.                                                                                                               |
