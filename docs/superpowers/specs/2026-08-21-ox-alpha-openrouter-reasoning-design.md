# ox-alpha Series OpenRouter Reassoning Fit Design

> ** 2026-08-22 M3 Port:** This record records the design background before the integration. Realization of no longer consumption at present `/client/configs.magic_name`, and does not construct a response policy by specific model ID in the source code; Valid acts have been written. PixCode Built-in Model Config Rules, sequenced by General Adapter. Conflict. `docs/working-memory/provider-refactor/steps/03-staging-integration.md` Yes.

## Background

`ox-alpha`,`GLM-x-preview-f` and `x-preview-f-free` is an open ID of the same secure multimodule model via OpenRouter route. The product will only be made public and lastly configured by the user, and will not record the name of the underlying real model in the source code, configuration, log or document, and will not be rewritten between these public ID requests.

Model settings already provide context windows, maximum output Token, and input/output type configurations, so this is not suitable for these open IDs to add the exclusive default values for contact, output, mosaic, tool call or structured output. The missing value continues to use the existing settings and the common runtime fallback; Type of input is entirely a remote de facto statement by the user or authority.

Current Unknown Model OpenAI-compatible With Anthropic transport will return to generic `enabled` / `disabled` thinking toggle. These IDs actually support `low` / `high` / `max` Level three, default. `max`, needs to recreate the real transformation after the model identity hits.

Another open ID that is not predefined by `/api/v1/client/configs` It's... `data.configs.magic_name` Dynamically down. This field is currently a normal string: it is sent in a test environment `GLM-Flash`, the production environment emptys the string. Clients cannot codify these two environmental values and only consume service-end facts.

## Qualified product syntax

- Model ID Case Insensitive Include `ox-alpha` That's it; Allows provider path, prefix and suffix.
- `GLM-x-preview-f` Each letter is not sensitive; Allows provider path, but the last path security must be exact equal to `glm-x-preview-f`, does not accept additional prefixes.
- `x-preview-f-free` and `GLM-x-preview-f` Use the same matching boundary: case insensitive, allows provider path, but last path security must be exact equal to `x-preview-f-free`, does not accept additional prefixes.
- `magic_name` Press JavaScript Regular Expression: empty after trim; Non-empty time `iu` flags compiled. One expression. `|` Matching multiple names; Ignore the matcher when the syntax is illegal. It can't be stopped. Provider Synchronize.
- User Options `low`,`high`,`max`Default `max`.
- OpenAI-compatible Chat Rules: Map to `openaiCompatible.reasoningEffort`, eventually the fire is `reasoning_effort`.
- Anthropic Messages: Map to `anthropic.thinking.type="adaptive"` and `anthropic.effort`, eventually the fire is `thinking.type="adaptive"` and `output_config.effort`.
- Anthropic Do Not Send `thinking.budget_tokens`It's not working. GLM-5.3 Official API A fixed budget.
- OpenAI Reponses currently does not enable the exclusive reflection of these IDs to avoid error of Chat Comples `openaiCompatible` option.
- Do not rewrite the original model ID in the final request.
- Do not add these IDs to the default policy of contact, max output, motitude, tool call, stuctually output or temperature.

## Request Map

```text
modelId matches a built-in pattern
or carries reasoningProfile="ox-alpha" from magic_name matching
        |
        v
reasoning levels = low / high / max
default = max
        |
        +-- openai-compatible
        |      `-- openaiCompatible.reasoningEffort
        |                  `-- wire: reasoning_effort
        |
        `-- anthropic
               +-- anthropic.thinking.type = adaptive
               `-- anthropic.effort
                           `-- wire: output_config.effort
```

| UI slot | OpenAI-compatible wire    | Anthropic Messages wire                                   |
| ------- | ------------------------- | --------------------------------------------------------- |
| `low`   | `reasoning_effort="low"`  | `thinking.type="adaptive"`, `output_config.effort="low"`  |
| `high`  | `reasoning_effort="high"` | `thinking.type="adaptive"`, `output_config.effort="high"` |
| `max`   | `reasoning_effort="max"`  | `thinking.type="adaptive"`, `output_config.effort="max"`  |

## Achieving borders

1. Shared `OX_ALPHA_REASONING_MODEL_ID_PATTERNS` Saves the internal regular rule and by `isOxAlphaReasoningModelId` Pass. `some(test)` (a) To determine whether either rule is hit; Caller for Additional Source `magic_name` Compiles a remote regular rule that no longer adds an independent judgement function to each open ID.
2. Provides for consultation OpenAI-compatible Two facts with Anthropic; Only share the slots with the default, separate the files by using the transfer.
3. The default model policy will be supplemented only by resoning capacity, and will be covered as the final consequence of the broad model family rule; Do Not Carry context/output/media Equivalent value.
4. standalone CLI All built-in public IDs are recognized before generalizing toggle.
5. App sent dynamic program even if missing metadata, or carrying obsolete `enabled` / `disabled`, workspace overlay is still reconstructing the third tranche with a unified reasoning identity.
6. Keep the pattern reading. `ModelProviderModelConfig.modalities`; Do Not Enter GLM provider-aware media fallback.
7. model-provider service from `client/configs.data.configs.magic_name` Construct additional monitors; In the middle of a mission, the remote model is stable. `reasoningProfile="ox-alpha"`. The profile is sustained with model configuration and projected through the existing provider registry protocol Agent; Agent Still recreate the program options in the workspace dynamic overlay.
8. `magic_name` Only the same. `client/configs` Sends a remote model that does not change the user 's self-constructer, does not rewrite Model ID, or adds a separate web request, a global singleton or a cross-process can be regularized.
9. `reasoningProfile` It's a remote authority model fact: the subsequent sync is no longer hit. `magic_name` , must clear the previously persistent profile, not from the local old configuration or previous version `pixcode` Expands the reverse patchback. User modified local models continue to follow existing ones `modified` (b) Protect, not accept remote coverage; No migration is required, and the next authoritative synchronization will heal the old data.
10. The code does not directly embed the above-mentioned confidential open ID string face or add the corresponding semantic token constant name; Inline matches token to be constructed while running using neutral numbers and character numbers. The Chinese comment indicates the model family with the numbering, which is easy to maintain. This constraint only applies to a simple text scan of static source code/build products without changing the protocol `modelId` Far end `magic_name` or The actual supplier request value.

## Non-target

- No, I don't. `ox-alpha` As GLM-5.3 Alias.
- Do Not Add to Public models.dev Or a Chinese model catalog.
- OpenRouter program, API Key, input or default model.
- Do not change the settings page context/output/type Default value.
- Do Not Expand audio/video/PDF Run-time attachment protocol.
- Do not modify the syntax of model selection, session, task, desktoop continuous or web remote replayable.
- Do not extrapolate unrecognized resoning arguments for OpenAI Reponses.
- Do not support the service to carry in a string `/pattern/flags` Packaging; `magic_name` Only for the actual source, the client fixes the use `iu` flags.

## Test

- (a) Shared matcher: a regular list is classified as "any hit"; `ox-alpha` Keep case, provider path, prefix semantic; `GLM-x-preview-f` and `x-preview-f-free` Overwrite all lower case, all upper case, mixed case and provider path and reject the approximation ID; Additional remotes can hit one or more remote names.
- remote config:`magic_name="GLM-Flash|x-preview-f-free"` (b) Unsensitive case-by-case to any remote-end model; Empty, missing and illegal regulars do not fight profile.
- persistence/protocol:`reasoningProfile` Keep after preset syncs, readback and provider projection; When a remote later withdraws the match, the returned value and the Durable Configuration clears the old profile while keeping local `modified` Models.
- (b) default policy: generating only; Do not generate contact, max output or image/PDF Capability.
- Researching fact: three, default `max`, draft options namespace correct.
- OpenAI-compatible wire: 3 sets to generate the top floors. `reasoning_effort`, do not generate `thinking`.
- Anthropic Wire: Three-stage generation. `thinking.type=adaptive` and `output_config.effort`, do not generate `thinking.budget_tokens` or `reasoning_effort`.
- Standalone config: Anthropic with OpenAI-compatible We're rebuilding the third tranche.
- configured fire: in mixed size `GLM-x-preview-f` Synthesizing from config capability, then entering AI SDK Final request, with the assertion that the original model ID is retained.
- Workspace dynamic overlay: no metadata and outdated toggle recreate 3-class, original model ID, context/output/modalities No change.

## Impact briefing

### Feature Summary

| Field            | Value                                                                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent | is an internal public ID with `client/configs.magic_name` The remote ID of life adds to multiple regularity matching. transport-specific Reasing slot map |
| Capability       | Model capabilities / provider runtime config                                                                                                              |
| Change layer     | option-source, validation, commit-effect                                                                                                                  |
| Operating mode   | planning / implementation                                                                                                                                 |
| Primary seeds    | shared matcher, remote client configs, provider persistence/protocol, workspace catalog overlay                                                           |
| Out of scope     | context/output/media Default, UI Model Selection, session/replay                                                                                          |

### UI Surface Matrix

| User scenario                                     | UI entry                       | Shared implementation             | Display/draft owner  | Default/inherit source    | Validation/gating                    | Commit action                   | Authority/persistence             | Mode boundary                     | Must remain isolated from              |
| ------------------------------------------------- | ------------------------------ | --------------------------------- | -------------------- | ------------------------- | ------------------------------------ | ------------------------------- | --------------------------------- | --------------------------------- | -------------------------------------- |
| Dialogue selects the level of thought for open ID | Shared Models/Thought Selector | model capability reasoning levels | session model config | CLI Overlay Default `max` | The slot must belong to low/high/max | Yes, I do. model/thought switch | session runtime + provider config | desktop/web Reuse existing links. | context/output/media \_Other Organiser |

### Feature Relationships

| Rank           | From                    | Semantic edge                 | To                             | Condition         | Why inspect it                                           | Evidence            |
| -------------- | ----------------------- | ----------------------------- | ------------------------------ | ----------------- | -------------------------------------------------------- | ------------------- |
| must-inspect   | shared model identity   | classifies                    | CLI config + workspace overlay | Hit any public ID | Both entrances must be consistent.                       | matcher tests       |
| must-inspect   | thought level           | projects to                   | provider request options       | low/high/max      | Repeat namespace not available                           | wire tests          |
| should-inspect | default policy          | supplies missing reasoning to | standalone CLI catalog         | Metadata missing  | No other capacity may be filled with it.                 | adapter tests       |
| invariant-only | model settings metadata | must remain isolated from     | shared reasoning matcher       | all transports    | User context/output/type Configure Not Overwrite         | negative assertions |
| invariant-only | provider registry       | must not mutate               | session/replay semantics       | all clients       | Expand model metadata only, do not change message status | diff review         |

### State Owners And Commit Sinks

| State/fact                   | Draft/display owner   | Authoritative owner    | Commit command/service                                                                | Persistence/cache    | Evidence                    |
| ---------------------------- | --------------------- | ---------------------- | ------------------------------------------------------------------------------------- | -------------------- | --------------------------- |
| Candidate for resoning slots | shared model UI       | CLI capability overlay | Now, I'm sure you'll find a way to make sure that you're in a good position to do so. | runtime catalog      | adapter/bootstrap tests     |
| Current thought level        | composer/session      | session runtime        | I mean, I've been thinking about it, but...                                           | session settings     | existing model switch tests |
| context/output/types         | model settings draft  | provider registry      | model provider service                                                                | config.json          | invariant-only              |
| `magic_name`                 | remote client/configs | model-provider service | preset sync                                                                           | config-version cache | service tests               |
| reasoning profile            | none (hidden fact)    | remote model config    | provider registry                                                                     | config.json          | storage/protocol tests      |

### Must-Preserve Invariants

| Invariant                                                      | Surfaces/modes       | Proof needed               | Evidence             |
| -------------------------------------------------------------- | -------------------- | -------------------------- | -------------------- |
| Just... low/high/max, Default max                              | all model selectors  | capability equality        | unit/integration     |
| Use two transports with each namespace                         | request runtime      | final wire body            | wire tests           |
| Original Model ID not rewritten                                | all requests         | catalog key/request model  | bootstrap/wire tests |
| Unfinished context/output/media                                | settings/CLI/runtime | defaults absence           | default-policy test  |
| Empty `magic_name` Do not match any models                     | production config    | no reasoning profile       | service tests        |
| Remote withdrawal matching clears old                          | provider refresh     | returned + persisted state | service tests        |
| Local `modified` Models are not affected by remote withdrawals | provider refresh     | local branch preserved     | service tests        |
| no change between desktop continuous and mobile capable        | all clients          | no protocol/state diff     | diff review          |

### Codegraph Evidence

The current environment does not have a codegrap tool to use feature graph seeds and `rg` Depth 2 Back:

```text
OX_ALPHA_REASONING_MODEL_ID_PATTERNS.some(test)
  -> isOxAlphaReasoningModelId
  -> default-policy / config schema
  -> workspace-model-catalog
  -> runtime thought level providerOptions
  -> AI SDK request body

client/configs.data.configs.magic_name
  -> trim + RegExp(pattern, "iu")
  -> isOxAlphaReasoningModelId(modelId, [remotePattern])
  -> matched remote model.reasoningProfile = "ox-alpha"
  -> config.json -> provider registry protocol
  -> workspace-model-catalog -> existing transport mapping
```

### Graph Delta

| Status    | Node/edge                                  | Semantic reason                             | Evidence             | Action        |
| --------- | ------------------------------------------ | ------------------------------------------- | -------------------- | ------------- |
| confirmed | `capability.model-capabilities` docs/seeds | Multiple open IDs shared independent access | user decision + spec | graph updated |

### Accepted Cases

| Case ID | Setup                                                          | Action                                                      | Assertions                                                                                                   | Evidence layers                                                   | E2E status |
| ------- | -------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ---------- | ---------- |
| OXA-001 | standalone OpenAI-compatible provider                          | Load `ox-alpha`                                             | 3rd /default correct with reading_effort happening                                                           | shared + adapter                                                  | not-needed |
| OXA-002 | standalone Anthropic provider                                  | Load `ox-alpha`                                             | + effort happening, no button                                                                                | adapter + wire                                                    | not-needed |
| OXA-003 | dynamic programr, metadata missing/obsolete                    | upsert registry                                             | Press Transport to reset the third tranche and keep the rest of the capabilities intact.                     | bootstrap integration                                             | not-needed |
| OXA-004 | Standalone transport                                           | Load Any Case `GLM-x-preview-f`                             | and `ox-alpha` Get exactly the same three-stage map, not inject other defaults                               | shared + adapter                                                  | not-needed |
| OXA-005 | dynamic provider / OpenAI Responses                            | upsert `GLM-x-preview-f`                                    | The first two transports are reconstructing the third tranche; Responses Unable to enable an exclusive map   | bootstrap integration                                             | not-needed |
| OXA-006 | `magic_name="GLM-Flash"`                                       | Syncing remote hybrid case matching model                   | Endurance and Projection `reasoningProfile="ox-alpha"`                                                       | service + shared                                                  | not-needed |
| OXA-007 | `magic_name=""` / Missing                                      | Sync any remote model                                       | No production, no changes existing                                                                           | service                                                           | not-needed |
| OXA-008 | dynamic projecter carried ox-alpha profile                     | Press Anthropic/OpenAI-compatible Load                      | Same as the internal public ID low/high/max Map, Original ID retention                                       | bootstrap integration                                             | not-needed |
| OXA-009 | Standalone transport                                           | Load Any Case `x-preview-f-free`                            | The same image as the existing open ID and rejection of similar ID                                           | shared + adapter                                                  | not-needed |
| OXA-010 | `magic_name="foo                                               | bar"`                                                       | Sync remote model with any name                                                                              | Both names are written in the same document, illegal and ignored. | service    | not-needed |
| OXA-011 | First time `magic_name` Hit, follow-up authority is withdrawn. | Use the same home syncs two configuration versions in order | Normal remote model returns value and write disks are removed; Local `modified` The model remains unchanged. | service                                                           | not-needed |
