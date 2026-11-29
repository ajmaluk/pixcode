# 3.9.0 Model modal setting implementation plan

> This plan uses `docs/superpowers/specs/2026-08-21-model-provider-modality-settings-design.md` as the product boundary. The interaction semantics have been confirmed and can be implemented according to testing first.

## Change classification

- `presentation`: Cancel advanced folding and tile all fields; add input type selection and fixed Text output display, Audio/PDF will not be displayed for the time being.
- `draft-default`: New models default context=1M, maxOutput=128K, input/output=Text; old models echo input facts and retain unknown sources.
- `validation`: ID is required, the numeric field is a positive integer, the input Text is required and cannot be canceled, and the output Text is fixed.
- `commit-effect`: Modal and explicit source atomic writes to provider model config.
- `persistence`: OpenCode config's `modalities` + `pixcode` source tag round-trip.
- `recovery`: does not add a new recovery status; only verifies that the provider registry hot update is explicitly synchronized with the remote end.

## Impact rating

| Level          | Relationship                                     | Reason                                                                                         | Primary evidence                                                |
| -------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| must-inspect   | `ProviderModelMetadataDialog` / draft helpers    | Directly add interactive, default and submission fields                                        | `packages/ui/src/settings/model-provider-section/*`             |
| must-inspect   | shared model provider type/schema                | modalities exist but lack explicit source semantics                                            | `packages/shared/src/model-provider-types.ts`                   |
| must-inspect   | provider storage                                 | All models will write modalities, and currently the source cannot be determined from the array | `modelProviderServiceStorage.ts`                                |
| must-inspect   | provider -> PixCode protocol projection          | The boundary between custom legacy unknown and explicit false is here                          | `packages/shared/src/pixcode-protocol/index.ts`                 |
| must-inspect   | active session registry refresh                  | It will take effect without cutting the model after saving                                     | bootstrap provider registry tests                               |
| conditional    | desktop-attached remote sync                     | remote runtime relies on local provider snapshot                                               | `remoteWorkspaceProviderSync.ts` and architecture documentation |
| should-inspect | chat/automation/Subagent/Repo Wiki model options | Shared registry, but commit sink must remain isolated                                          | feature graph model surfaces                                    |
| invariant-only | mobile replayable / task snapshot / queue        | Modal settings should not be carried or restored                                               | web remote architecture constraints                             |

## Implement slicing

### 1. Update the spec and test directories first

- Completed: Updated `2026-06-04-model-provider-model-editor-design.md` to include tile fields, default values, and modal rules in the current model editor spec.
- Updated feature graph's provider settings / model capabilities relationship and new code seed.
- Add stable case ID to desktop local provider P0 case catalog; mark remote integration coverage and invariant reasons not to implement mobile E2E.

### 2. Shared schema and persistence: write failure tests first

The test first covers:

- `ModelProviderModelConfig` can express explicit sources, but this field is not required for old objects.
- `createModelProviderModelConfig` preserves/normalizes input/output and sources.
- OpenCode config is written to `modalities`, source is written to `model.pixcode`.
- Read and write round-trip without losing sources; old configuration remains `undefined` when missing sources.
- Only modifying context/max token will not upgrade legacy text-only to explicit false.

Implementation file:

- `packages/shared/src/model-provider-types.ts`
- `packages/services/src/model-provider/modelProviderServiceStorage.ts`
- Corresponds to shared/services tests

### 3. UI draft and selector: write failing tests first

The test first covers:

- add draft defaults, edit draft echo, fixed sorting and deduplication.
- context=1M, maxOutput=128K default values, input Text locking and output Text fixed rules.
- `modalitiesTouched=true` after modal change; editing other fields does not touch the source.
- Cancel without submitting; save and submit the complete model draft in one go.
- All fields are tiled, the three input type options Text/Image/Video are directly visible and line-wrapable, the small-screen pop-up window is scrollable, the keyboard is operable, and the Chinese and English copywriting is complete.

Implementation suggestions:

- Extend the draft and commit resolvers of `ProviderModelMetadata.ts`.
- Create a new partial shared component `ProviderModelInputModalityOptions.tsx` to reuse existing design tokens for tiled checkbox/pill and lock Text; do not use Popover.
- Remove Collapsible from `ProviderModelMetadataDialog.tsx` and tile max output, input modalities, and fixed Text output.
- Updated add/edit draft wiring of `ProviderCardSections.tsx`, `ProviderFormControls.tsx`.
- Update `en-US.ts`, `zh-CN.ts`.

### 4. Capability projection closed loop: write failure tests first

Test matrix:

| source                      | input          | expected protocol capabilities              |
| --------------------------- | -------------- | ------------------------------------------- |
| legacy custom, not explicit | `[text]`       | image/pdf are omitted, keep unknown         |
| custom, explicit            | `[text]`       | `supportsImages=false`, `supportsPdf=false` |
| custom, explicit            | `[text,image]` | `supportsImages=true`, `supportsPdf=false`  |
| custom, explicit            | `[text,pdf]`   | `supportsImages=false`, `supportsPdf=true`  |
| catalog-backed              | existing facts | maintain current authoritative projection   |

The implementation focuses on the source judgment of `shouldProjectProtocolMediaCapabilities`, does not regard `modified` as the source of capabilities, and does not extend the audio/video protocol.

Supplemented active-session test: When provider registry revision update hits the current model, `modelInputMediaCapabilities` is hot updated; after switching to text-only, subsequent provider-visible request media is textualized, and the real session history remains unchanged.

### 5. Remote and multi-end boundary verification

- local desktop: local runtime uses new revision after saving.
- SSH/WSL/Docker desktop-attached: The local authoritative snapshot is delivered according to `workspaceKey` and `remoteSessionId`, and the remote end does not read/write its own provider config as authoritative.
- Web/mobile: Set the UI to remain responsive if reachable; there are no field or behavior changes for tasks continuous/replayable, snapshot, queue, owner/lease.
- Windows/macOS/Linux: No platform APIs are introduced, only generic Popover/Dialog interactions are verified.

### 6. E2E and final quality gate

Desktop E2E reuses the real model provider setting link, which at least covers:

1. Add a new custom model, verify the default value of 1M/128K/Text, select Image/Video, save and configure round-trip.
2. Edit the same model and cancel the Image. After saving, the revision changes and the provider request no longer contains the image block.
3. Close the pop-up window without saving.
4. The echo is consistent after restarting the application.

After the implementation is completed, execute in order:

```text
focused unit tests
        |
        v
provider settings desktop E2E
        |
        v
remote provider sync integration/E2E
        |
        v
pnpm typecheck
        |
        v
pnpm lint
```

## Candidate Cases and Pruning

| ID          | Scene                                                                          | Status   | Processing                                                                                |
| ----------- | ------------------------------------------------------------------------------ | -------- | ----------------------------------------------------------------------------------------- |
| MOD-SET-001 | New model defaults to 1M context, 128K max output, Text input/output           | accepted | UI + draft unit                                                                           |
| MOD-SET-002 | Edit explicit image/video and save, old audio/pdf hidden values ​​are not lost | accepted | UI + storage + protocol                                                                   |
| MOD-SET-003 | legacy custom only change context                                              | accepted | must remain unknown                                                                       |
| MOD-SET-004 | Current session receives negative capability hot update                        | accepted | bootstrap/runtime integration                                                             |
| MOD-SET-005 | desktop-attached remote synchronization                                        | accepted | remote integration                                                                        |
| MOD-SET-006 | audio/video input enters the request immediately                               | pruned   | Video only saves the facts, Audio is not displayed yet; protocol/runtime is not supported |
| MOD-SET-007 | Non-Text output options and rendering                                          | pruned   | Output fixed Text                                                                         |
| MOD-SET-008 | mobile replayable restore modal settings                                       | pruned   | app-global registry fact, not part of task snapshot                                       |
| MOD-SET-009 | pure non-text Agent model                                                      | pruned   | input/output Text fixed existence                                                         |

## Risk and rollback

- The biggest risk is that legacy unknown is mistakenly narrowed to false; locking must be tested with absence-of-source.
- The second risk is that users edit the built-in model and block remote authoritative updates; read-only boundaries and `modified` merge rules must be maintained.
- The third risk is that the UI implies that audio/video is already available to the Agent; this must be addressed with scope copy or narrowing options.
- Writing to explicit sources can be stopped when rolling back the UI; saved source fields must be backwards compatible and ignored by older versions, user modalities cannot be removed.

## Implement completion definition

- Product boundaries confirmed and written to spec.
- Cell, integration, desktop E2E and remote synchronization fully documented.
- `pnpm typecheck`, `pnpm lint` passed.
- The feature graph and test case catalog have been updated.
- Commits follow Conventional Commits, do not use `--no-verify`.
