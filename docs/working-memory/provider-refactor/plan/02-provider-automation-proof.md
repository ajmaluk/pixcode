# Phase B: Provider reconstruct automation proves the closure

> State: Automation implementation completed; key E 2 E waiting for artificial review and available graphics/Docker environment
>
> Recently updated: 2026-08-25

## 1. Target

This phase is the only way to directly demonstrate that the Provider reconstructed the correct automation evidence without modifying the entire CI, workspace, node, lockfile or formatter baseline.

```text
The truth Built-in Config Integrity
            |
            v
The truth Config I'm going to Active Model The long-term integration
            |
            v
Runtime Branch Audit and Supplementary Coverage
            |
            v
Provider The Key E2E Promoted
            |
            v
Direction and full regressionverify
```

## 2. Automation proof

1. Direct read real `config/provider/pixcode-builtin.json`, adding accessmaterials for the API Key, Account and Request Auth Provider to each of the minimum execution periods, demonstrating that each Built-in Provider and model member can be parsed into a complete Registry Config.
2. Using a real Built-in Config, overlay, Resolver, Registry, ModelFactory and Adapter are used to prove that the final Provider/Model Config is not deduced.
3. Repeat Common Request, Compact, Memory, Subagent and Off-Peak all consume the same Active Model; links to direct evidence do not repeat the test.
4. The Provider ID, Registry Cold Start, Time-out Agent and Candidate Filter four pending E 2 E to complete fixture, replay and artificial review; no promotion without artificial confirmation.

## 3. Test boundaries

- The integrity test does not fix the total number of Provider, Rule or Model, nor does it require a general Rule to hit a Built-in member.
- Built-in API Key Provider by Personal Overlay to insert test Key; Account Provider by Account Overlay to insert accessId and necessary Team scope; Request Auth to keep the request period injected.
- The test can refer to real model IDs, fixed configuration facts, and production code cannot be used according to a specific model ID branch.
- `support_pdf: false` and `support_audio: false` are confirmedput at this stage, without modifying the configuration fact.
- Remote Provisioning, real accounts, official products, history data upgrades, queues and restoresemantics are not included in this phase.

## The following is a list of the most commonly used methods of measuring the number of people who have a disability: 4 2

The first candidates were:

- `conversation-session-same-model-draft-provider-identity`
- `conversation-session-provider-registry-prewarm`
- `conversation-session-offpeak-subagent-model-inheritance`
- `conversation-session-model-provider-list-filtering`

The `model-switch-compact`, `model-switch-queue` and `model-provider-session-isolation` are not promoted at this stage. The first two have known transport/product state problems and the broader Queue cross-section respectively; the latter is left to session lifecycle specials.

The following is a list of the most commonly used artificial intelligence tools in the world: 2026-08-25

- The same model identity uses existing `same-model-draft-provider-identity`: two providers expose exactly the same modelId, using different Provider ID and Base URL; the combined selection values, menu selection mode, draft configuration and real request URL must remain with the target Provider. The old `same-model-provider-identity` actually uses different model IDs and can only be used as a common cross-provider switching coverage, without the same-name isolation certificate at this stage.
- The candidate filter E 2 E uses a representative negative sample to prove that the hidden Model, disabled or incomplete Provider under the hidden Provider, is not entered into the ordinary candidate; while the Built-in members can still be selected and sent when they are in conflict with the true PixCode Built-in Provider + Personal and modelId. Rearrangement and issue code continue by Resolver is shown by the single test, E 2 E does not duplicate the Resolver full-state space.
- In ordinary tasks, the default model is the Subagent successor to ModelFactory, the default model still creates its own Model; Off-Peak is the execution domain constraint, all foreground child must continue to use this outline Provider/Ticket/Request Auth, background child the default messengerstore user Provider after the end of the turn.
- Registry prewarm In addition to provider/model, toolbar and last-selected, the first request must be proven by the case-local Base URL to the custom Provider of the cold-started pre-configuration.

## 5. Finished the standard

- All Provider and model members of the real Built-in Config are protected by permanent test.
- API Key, Account, Request Auth all three paths have vertical evidence of real configuration to Active Model.
- Common requests, compact, memory, subagent, off-peak all have clear automation evidence.
- Four E 2 E complete an auto-executed fixture/replay verify; only cases that pass human review can enter the official directory and Docker preset.
- Provider-oriented test, associated packet typecheck, root typecheck, lint and the full quantity unit pass.
- Do not restore the old Provider/Model abstract, hardcode or second model fact source when the model is running.

## 6. Implementing the result

### 6.1 Permanent automation proof

| The proof layer                       | Automation evidence                                                                           | result                                                                                                                                                 |
| ------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The real built-in Config integrity    | `packages/provider-node/test/pixcode-builtin-integrity.test.ts`                               | The Provider, model members, accessmaterials Overlay, complete Model Config, hidden time model and old field to zero are all passed through real JSON. |
| API Key along the link                | `apps/pixcode-cli/packages/bootstrap/tests/pixcode-builtin-model-runtime-integration.test.ts` | `builtin:pixcode` is built-in + Personal Overlay and is entered as a Resolver/Registry/ModelFactory Adapter.                                           |
| Account along the link                | The same                                                                                      | Start Plan's Account membership restriction is effective, and Personal Provider Overlay remains final.                                                 |
| Request Auth along the lines of links | The same                                                                                      | When you hide, the Provider can be created by the Registry, and request Auth Source only binding for the execution period.                             |
| Request Auth is missing               | `apps/pixcode-cli/packages/adapters/tests/model.test.ts`                                      | Generate/stream returns to `ModelRequestAuthMissing` before the network calls                                                                          |
| Model Freeze                          | `apps/pixcode-cli/packages/bootstrap/tests/provider-registry-model-runtime.test.ts`           | Registry update only affects later created models                                                                                                      |

Real Built-in integrated tests only capture the Adapter's create parameters, do not send network requests, or add any Registry execution, capability DTO, Provider snapshot or test-specific production API.

### 6.2 Runtime Branch Coverage Audit

| Runtime branch | Direct evidence                                                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Common Request | `packages/adapters/tests/model.test.ts`, `packages/core/tests/runtime-model-lifecycle.test.ts`                                                                           |
| Compact        | `packages/core/tests/compact-media-capability.test.ts`, `packages/core/tests/compact-summary-model-request.test.ts`                                                      |
| Memory         | `packages/core/tests/memory-agent-loop.test.ts`, `packages/core/tests/runtime-memory-extraction.test.ts`                                                                 |
| Subagent       | `packages/core/tests/subagent-inherited-model-factory.test.ts`                                                                                                           |
| Off-Peak       | `packages/core/tests/runtime-model-selection.test.ts`, `packages/bootstrap/tests/v4-native-commands.test.ts`, `packages/services/test/offPeakModelSelectionView.test.ts` |

The above test has directly read the same Active Model or ModelFactory, and no discovery requires a new production branch or a second set of model facts. The CLI-directed set is a 9 file, and the 203 test is passed.

### 6.3 Key E 2 E Access is off state

The case-local manifest and replay fixture of the four pending cases are both validated mechanically. The existing non-blocking warning for the three title fixtures without the E 2 E marker, and the two markers for the Off-Peak fixture are not covered; they do not change the fixture contract by concluding, leaving an artificial review to decide whether to add observations.

The actual pending replay has been completed with Desktop, CLI, Adapter and Bootstrap build. First run exposed old depending on the installation state caused Zod resolution conflicts, using the warehouse standard `pnpm bootstrap` after restore; again run overbuild, but the host did not have `xvfb-run`, Docker/Podman, Chrome WebDriver session left before business page and caseassert. So here record is veriyenvironment blocker, not record as product failure, and not fake as green replay. Four casecontinue remained in `manual-review/pending`, without promotion or Docker admission.

### 6.4 Regressionresult

- `@pixcode/provider`: 13 file, 115 test passed, typecheck passed, and the file was passed.
- `@pixcode/provider-node`: 4 file, 20 test passed, typecheck passed, and the `watch-error` file was passed. The concurrency package test allowed the existing file watcher test to receive an additional, serial repeat running is stable, and the new integrity test is always passed.
- Services: 5 file, 30 test passed.
- Real Built-in Bootstrap integration: 1 file, 3 test passed through.
- The `pnpm typecheck`, `pnpm lint`, Desktop E 2 E typecheck were passed; lint retains the warehouse with both warning and zero error.
- Root `pnpm test:unit`: 1467 file is passed through 1; 12418 test is passed through 25 is passed through.

The remaining four are pending E 2 E. They need to be continuous with graphics/Docker operating conditions and not be allowed to bypass by modifying the Provider's production code.
