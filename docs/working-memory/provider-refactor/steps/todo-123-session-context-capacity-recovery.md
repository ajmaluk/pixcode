# Todo 123: history session capacityquery and execute selection validation

> state: 2026-09-12 implementation and review completed; new 12 project targeting test, final batch access and Pro true Electron CW 01 aluminum CW 06 passed. The mobile protocol branch is covered by Bootstrap's integrated test, which is not to be confused with the remote control lab that handles the phone.

## This round of implementation and review records

- The app adds the entry point of the query Registry only by the specified selection; the capacity takes the status of Runtime current, otherwise the restoredModelSelection is taken. The time of removal of the official Model create or restore candidate is unchanged.
- At the same time, the load returns the exact capacity for the history synthesis and usage seed to the Gateway; the restore seed then fills the live buffer without adding long-term cache or new sync. Capacity no longer synthesizes 200 k, and internal maxTokens seeds can be null, while usage remains. The protocols are continuous/mobile replayable, shared-host and workspace are unchanged.
- True SQLite + True App + Server separateverify dual clientMode Lack of level status still displays 1 M; content is readable and Runtime is not binding; unknown model is normal open and capacity null. The new event covers the old seed, once delivered, no second checks, current status prioritized and the candidate eliminated, no resurrection, and 12 were passed. The original test kit incorrectly passed the DB encoding form to the Store API, corrected it to the domain form, and reconfirmed the default level in the old query.
- Six file bundles 410 passes through ⁇ 5 failure; re-run five of the same name before submitting the repair of the independent temporary worktree e1a28f23eb, all the same failure: three old cold restore kits write old fields after migration, remote Cron denylist, old account sequencing assert. It's not repaired. The rest is covered by Compact, cache, breakdown, full selection and replenishment. Bootstrap typecheck was first adopted after the old Adapter dist declaration was affected and rebuilt by the Adapter; root typecheck/lint(0 errors/ 41 warnings)  architecture approval.
- CW 05 /CW 06 Extension with Electron E 2 E: modify the new selection field of the isolation test Session only after leaving the barrier, retaining the authentic UI create and Compact levels, and missing the test level/unknown model cold reading. 2026-09-12 was passed in the Pro isolation directory after the refurbishment of the `fc757c0ec9` build App/Agent; the report title remains CW 01 -CW 04, the actual execution contains CW 05 /CW 06. Log `/tmp/provider-20260912-pro-cold-resume.log`, remote product `/Users/dev/provider-stabilization-pro.euQzIZ/packages/desktop/.e2e-artifacts/provider-20260912-pro-cold-resume/summary.md`. Settings is accepted by the browser by not replacing this cold restore.

## Problems and targets

Air historysessiondisplay GLM-5.3 - Flash, but the upper-context capacity of the `29,908 / 200,000` appears around `1,000,000`. Built-in configurationdeclaration The model capacity is; the new session format selection lacks a thinking level.

The ModelSelection of currentrestoreentry pointreadsave returned to the upper layer as it was, but only fully executed validation by the sessionselection of Runtime. capacityquery only gets selection from Runtime, so it cannot get model status when there is no level, skips Registry query, and historyyrestore ends up using the default 200,000. The Model has not been created but lacks capacity, and the actual request cannot be defined as being limited to 200,000.

target: the capacity of the query Registry as a known model identity, which is not configuration displayed because selection is temporarily impracticable; the query does not display false 20 values or percentages when the capacity is not reached. The history token usage remains true to the source.

## Changes in the program

```text
Runtime Current session selection; available when not available restoredModelSelection
                         |
                         v
              by providerId/modelId Accurate checks Registry
                         |
             +-----------+-----------+
             |                       |
      Historyeventrestore is initialized       The seeds are re-filled
      Use of known or unknown capacity       History is used + The same capacity and results
             |                       |
             +-----------+-----------+
                         v
               V4 usage Projections / snapshot
                         v
                Desktop and mobile capacity display

Create and execute Model → The validation process is still complete.
```

### 1. Reuse as a session status and not a new permanent state

- Repeat restore code with existing `record.restoredModelSelection`, consistent with the selection source of the existing configuration seed; no repeat readaddatabase, no long-term cache or second selection state added.
- Removing the rule that restore candidates after keeping new selection in effect cannot allow old restoreselection to cover new selection or resurrect after clearing.
- Capacityquery cannot use Composer without submitdraft, without completing the thinking level, without re-mapping across the Provider, without borrowing the default model.

### 2. Only read paths are available in the Registry configuration by selectionquery

- The application layer has already implemented a Registry query that allows the capacityentry point to be configured by selectionquerymodel configuration; no selectionwrite runtime is required, nor does it create Model.
- Accurate use of the Provider/Model identity, without thinkinglevel as a metadata query threshold; Registry returns unknown when there is no corresponding model or valid capacity.
- Save/delete the Runtime session selection without adjusting the default settings, and do not change the execution and inheritance semantics of ModelFactory, Submission, Guide, Subagent.

### 3. Historyrestore with the use of refill

- Historyeventrestore is responsible for rebuilding the chat content and initial state; the usage seed is responsible for replenishing the current context level from Runtime/persistencemessage. Both can write capacity, must use the same query result, and cannot write the old subtractor back at a later stage.
- Repeat the capacityresult obtained during the cold restore process to avoid reading inconsistent configuration in two phases; this does not add sync waiting, version system or long-term state.
- Unknown capacity along existing protocols `usage.contextWindow: null`; no false capacity such as `maxTokens: 0` is introduced, no false percentage is shown. The internal usage seed/projection needs to support unknown capacity when retained with the token, and cannot lose the fact of usage because of the hidden capacity panel.
- The existing protocol allows the entire capacity object to be null without requiring the expansion of the cross-process schema. The new UI with unknown capacity display, with no additional design of the used/unknown limit.
- The restore seed cannot cover actual model/use event that was in effect during the restore; retain the existing event priority and the boundary with the modelcapacityupdate.
- Only handle the default subset of the restore display link, not completely delete all 200,000 constants, and not modify the actual compression threshold or requeststoutput budget.

## Scope and implementation order

The product code file 7 and the related test,spec are expected to be corrected for small to medium sizes, with no file number limitation. 5

1. update `docs/context-window-usage-state.md`, `docs/coding-plan-context-usage.md`'s restore fact is consistent with unknown capacity.
2. First, complete the missing levelhistory selection and unknown capacity failures test, and then implement App query, restorecapacity and internal usage seed processing.
3. Expand existing capacitycold restore E 2 E, complete batch verification and review, without repeatedly running full-volume regression for each minor modification.

This does not include database migration, account sync rebuilding, Registry capability rule, model actual execution of objects or quota services. The lost migration repair of thinking level is handled separately by the corresponding Todo; the symptoms cannot be eliminated by the addition of migration instead of acceptance.

The `desktop-continuous` and `web-remote-replayable` continue to consume the same V 4 usage fact, each maintaining the original transmission/restore boundary; no new mobile Runtime, no changing workspaceIdentity isolation.

## Acceptance and review

- [x] Model exists Capacity 1 M Selection missing level: history content open; capacity correct; tokens have been used unchanged; execution still requires a level replacement ⁇
- [x] Normal full selection: The first visible usage projection and subsequent seed replenishment are correct, not flashing back to 20; the actual execution and normal capacity update of this round are not backwards.
- [x] Model not present or capacity unknown: no fake capacity/percentage, no new exception prompt; historymessage and internal token usage not lost; correctly displayed when subsequent legitimate capacity is obtained.
- [x] New selection is effective or new event occurs during restore: old restore candidate/old seed cannot cover current facts; Composer only changes the draft without changing the already running session capacity.
- [x] Compact cold restore still uses persistent water levels after compression, not restore to precompression usage; cache/breakdown/ cumulative usage maintains original semantics.
- [x] Extend existing cold restore E 2 E, and check shared desktop/mobile display with protocol null branch; unexecuted environmentverify such as real record, unmarked has been passed.
- [x] The relevant single measurements, types, checklint, batch execution; each review selection identity source, only read the Registry query, unknown distribution, event priority and non-rewrite selection boundaries, then mark completion.

## Key code and testentry point

- `apps/pixcode-cli/packages/bootstrap/src/app/create-app.ts`: Restoreselection and execution of validation, in principle unchanged.
- `apps/pixcode-cli/packages/bootstrap/src/app/session-facade.ts`, `app/types.ts`, `app/provider-registry-selection.ts`: App only reads model configuration queries.
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-types.ts`, `server-operations.ts`: There is a restore candidate and its removal rule.
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-runtime.ts`, `v4-bridge.ts`: Capacity source and two restoreentry points.
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/transcript-hydration.ts`, `product-projection.ts`: initialization, seed use and unknown capacity spread.
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/session-mapper.ts`: real history usage read and Compact levels, verified as needed.
- `packages/shared/src/pixcode-protocol-v4/snapshot.ts`: There is already a nullable capacity protocol, which is not extended in principle.
- `packages/ui/src/v4/composer/V4ComposerToolbar.tsx`: Shared display consumption, in principle without changing layout.
- `packages/desktop/test/e2e/conversation-session/context/conversation-session-context-window-cold-resume.test.ts` and Bootstrap hydration/projection/protocol single measurements.
