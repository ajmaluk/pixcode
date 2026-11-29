# GLM-5.3 Model fit design

## Background

GLM-5.3 Published by App Dynamic Programer configuration. The supplier may either use the official model ID directly, or collide the ToB route sign back and forth, so the following IDs represent the same capacity identity:

- `glm-5.3`;
- `toB-glm-5.3`;
- `proxy/GLM-5.3-cc`.

The recognition rules are not sensitive to case inclusion `glm-5.3`, but the token can't follow the decimal number and avoid putting `glm-5.30`,`glm-5.31` When the future model is misidentified GLM-5.3. Model ID is used only for capability recognition, and eventually the programr requests to retain the original ID in the configuration.

The current catalog default configuration is:

- Model ID: `glm-5.3`;
- Context window: 1,000,000 tokens;
- Maximum output: 128,000 tokens;
- Input/output mold: text-> text;
- Reasing slot: `low` / `high` / `max`Default `max`.

These context, output and modulate values are the default metadata of the catalog for the exact model, not the mandatory coverage of App dynamic provider. App creates and reads models that first integrates missing or illegal context into 200K and attempts to parse max output from known metadata; The user's subsequently modified context, max output and input mode continue to be used as a visible configuration. Readout datalog enrichment does not participate in context coverage; max output fill-only, valid values are always kept and the catalog values are added when fields are missing; Catalog does not match outputs with 32K runtime fallback.

CLI The default policy and workspace dynamic projection requires that the above model identity be given the highest priority and that the three official slots be re-established by real transport before reading a possible missing or obsolete entry site. Otherwise, DeepSeek, Claude, GPT Other token's paths may be covered by aliases.

App catalog metadata environment maintains a narrower and lasting boundary: insensitive to case only `glm-5.3` ID fills out missing canonical metadata. The true path id with the path, prefix or suffix is not associated in App store canonical metadata, unattended to CLI Default policy and workspace dynamic overlay recognition.

GLM-5.3 Image capability use GLM-5.2 Existing provider-aware Judge, not die by model identity:

- , which is clearly sent by the programr registry or catalog `supportsImages=true/false` Priority;
- When Unknown Capability Pressed by OpenAI Chat Transport text-only Processing;
- Unknown `glm-5.2-*` / `glm-5.3-*` (a) The real suffix variant retains unknown, determined by a visible configuration or provider; The final model section, after integration, is exactly as `glm-5.2-highspeed` or `glm-5.3-highspeed` Exceptions, case unsensitive press text-only Processing; OpenAI Chat still press text-only Processing;
- Unknown capability is officially GLM provider/host ..and keep unknown while you're in the middle of the day. provider-side Media link processing;
- Other unknown third parties GLM No, no, no, no, no.

[Official common parameter document for the spectrograph](https://docs.anthropic.com/cn/guide/start/concept-param)Confirmed. GLM-5.2 Use of models and above `reasoning_effort` Expressing the depth of reasoning.

## Objective

- It's in the Chinese model catalogue. Z. AI"Account program" and "Coding." Plan Registered in provider `glm-5.3`.
- In the bundled models.dev The four of the catalog OpenAI-compatible Registered in provider `glm-5.3`.
- CLI Default policy is the same as workspace dynamic overlay GLM-5.3 Identity determination: Scrutiny and insensitive `glm-5.3`, and can't follow the numbers after token; GLM-5.3 Determines before all broad model policies, or as the final override item in the sequenced list of policies.
- App Catalog is only insensitive to the case `glm-5.3` ID completion missing metadata; ID with path, prefix or suffix does not do canonical enrichment. The 200K or other valid constext of the exact model is also considered as a visible configuration and does not upgrade to 1M of the catalog.
- Catalog and Override CLI Default capabilities are 1M context, 128K output and text-> text; App dynamic program that retains the enter station or user configurations context, max output and input mode only for unified reconstruction `low` / `high` / `max` Level three, default. `max`.
- GLM-5.3 Reuse when missing image metadata GLM-5.2 It's... provider-aware Judge, not all of them. GLM-5.3 It's always considered by a different name. text-only or vision-capable.
- OpenAI-compatible Request to project the selected slot to `openaiCompatible.reasoningEffort`, the endwire field is `reasoning_effort`.
- Anthropic dynamic projecter projector `anthropic.effort` With fixed thinking butt.
- Do not rewrite the original model ID to ensure that ToB projecter still receives its true route name.

## Non-target

- No, I won't. GLM-5.3 Increase `off`,`none`,`nothink`,`medium` or `xhigh` Staple.
- No change. GLM-5.2 It's... `max` / `high` / `nothink` Semantics.
- Do Not Change Other GLM Model `enabled` / `disabled` thinking toggle.
- I'm fine. GLM-5.3 Model identity overwrites the user-specific configurations 'context, max output or image capabilities.
- Do not change the remote entitlement, default model or visible decision-making for the biltin program.
- Do not change UI, model selection syntax, session/task Status or desktop continuous/ web remote replayable border.

## Capacity and request links

```text
Chinese model directory bundled models.dev snapshot
  Anthropic providers               OpenAI-compatible providers
  glm-5.3                            glm-5.3
  context=1,000,000                  context=1,000,000
  output=128,000                     output=128,000
  low/high/max                       reasoning=true
          │                                  │
          └──────────────┬───────────────────┘
                         ▼
                 CLI model catalog
                         │
          shared GLM-5.3 identity matcher
              contains glm-5.3, next != digit
                         │
                 default policy convergence
                 levels=[low, high, max]
                 default=max
                         │
          session.settings.thoughtLevel
                         │
                         ▼
 OpenAI-compatible: reasoningEffort=level
                         │
                         ▼
 provider wire: reasoning_effort="low|high|max"

App dynamic provider (including ToB alias)
          ├─ context/output/media: preserve explicit configuration
          │                         │
          │ └─ image reuse GLM-5.2 when unknown
          │                            provider-aware fallback
          │
          └─ shared identity matcher
             Rebuild official third gear before inbound reasoning
                          │
                          ▼
             anthropic.effort + thinking budget
                          │
                          ▼
             provider wire: output_config.effort + thinking
```

Modelling capacity remains a factual source of reflection. Existing UI render and switch slots according to the competency list, no increase `glm-5.3` Model ID branch.

## Achieved

1. Yes. `reasoning-policy.ts` Add GLM-5.3 I'm not sure I'm gonna be able to do that. OpenAI-compatible factory.
2. Add a uniform model identity judgement to the share `default-policy.ts` Use; The policy is placed after all broad model policies, as the sequenced final cover item. In Kimi, DeepSeek, Claude, GPT Let's wait for the model to judge. GLM-5.3.
3. Update `models_catalog_china_llm_pixcode_2026-06-03.json`, for four Anthropic projects GLM-5.3, the slot corresponds to the current dynamic Anthropic request.
4. Update `apps/pixcode-cli/api.json` Four of them correspond to provider, and regenerated `models-dev-snapshot.ts`.
5. App Catalog is only a model ID with an insensitive precision equal to `glm-5.3` , and use a canonical catalog metadata; The path with the path, prefix or suffix is not linked by ID.
6. Workspace dynamic overlay in universal GLM Branch recognized before GLM-5.3Press OpenAI-compatible Or anthropic transport to rebuild the official third tranches and provider options; Do not cover the station constext, max output or media capability.
7. GLM-5.3 Default reporting strategy not to be declared `supportsImages`; Runtime Media Skills Missing GLM-5.2 Shared provider-aware Fallback, and put `glm-5.3-*` The suffix variant incorporates the same unknown syntax; Exact Highspeed Except for variants, which are known text-only variant failed.

## Test

- shared/default policy: Official ID, case, provider path, arbitrary prefix and non-digit suffix average hit 1 M/128K/- Third tranche; Even with DeepSeek, Claude, GPT Or Opus token GLM-5.3 Whichever is applicable;`glm-5.30`,`glm-5.31` and GLM-5.2 Not by mistake.
- All three slots generate only the corresponding ones. `openaiCompatible.reasoningEffort`Default `max`.
- models.dev snapshot: four projects contain GLM-5.3 Basic capacity.
- China model directory: four providers contain GLM-5.3 3rd class researching with Anthropic Patch.
- wire: OpenAI-compatible It's... `low` / `high` / `max` Generate top layers `reasoning_effort`.
- App catalog:`glm-5.3` / `GLM-5.3` Completing missing outputs and so forth metada and expanding canonical resonation; Missing contact using the 200K default for App and other valid settings remain unchanged; The ID with path, prefix or suffix does not do canonical enrichment, non-director customizing remains unchanged.
- dynamic overlay: no reading metadata or universal toggle GLM-5.3 The alias are still being rebuilt. `low` / `high` / `max`, and generate parameters by real translation; The visible context, max output and media configurations remain unchanged.
- runtime media: GLM-5.3 and GLM-5.2 Keep visible as usual `supportsImages`; Overwrite OpenAI Chat, official Anthropic, third-party provider and suffix variants when missing provider-aware Branches; Exact Highspeed Yes. text-only, longer suffix still holds unknown.

## Impact briefing

### Feature Summary

| Field            | Value                                                                                              |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| Developer intent | Complete with Kimi K3 layered approach GLM-5.3 and with GLM-5.2 Common media competency assessment |
| Capability       | Model capabilities / provider catalog                                                              |
| Change layer     | option-source, validation                                                                          |
| Operating mode   | implementation-handoff                                                                             |
| Primary seeds    | matcher, catalog, dynamic overlay, reasoning policy, runtime media resolver                        |
| Out of scope     | UI, session/replay, builtin entitlement                                                            |

### Shared And Divergent Behavior

| Concern              | Shared across surfaces                      | Deliberately different                                                | Why it matters                                            |
| -------------------- | ------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------- |
| Option source        | Models choose to consume the same input     | Keep existing filters and defaults at all entry points                | UI hard encoding is not required after catalog completion |
| Reasoning capability | low/high/max Default max                    | OpenAI-compatible Mapwire parameters with Anthropic                   | Cannot mix namespace                                      |
| Media capability     | Visible provider/catalog Metadata priority  | Press when missing GLM-5.2 provider-aware fallback determination      | Avoid error strip or mistransmit pictures                 |
| Persistence/recovery | Keep it in place. provider/session Enduring | Disktop continuous and web replayable to each of the original borders | Do not include sync status this time                      |

### Feature Relationships

| Rank           | From                   | Semantic edge                    | To                             | Condition                    | Evidence                      |
| -------------- | ---------------------- | -------------------------------- | ------------------------------ | ---------------------------- | ----------------------------- |
| must-inspect   | model catalog          | projects capabilities to         | provider registry              | Load GLM-5.3                 | catalog source tests          |
| must-inspect   | default policy         | supplies missing facts to        | CLI model catalog              | Static or customised program | adapter tests                 |
| must-inspect   | thought level          | projects to                      | provider request options       | low/high/max                 | wire tests                    |
| must-inspect   | shared model identity  | classifies                       | CLI policies + dynamic overlay | GLM-5.3 aliases              | shared/adapter/protocol tests |
| must-inspect   | App catalog lookup     | enriches exact model only        | provider store metadata        | exact `glm-5.3` only         | service tests                 |
| must-inspect   | App dynamic provider   | rebuilds reasoning before        | workspace catalog overlay      | GLM-5.3 aliases              | protocol tests                |
| must-inspect   | runtime media resolver | classifies unknown image support | provider request projection    | GLM-5.3 Metadata missing     | model-selection tests         |
| invariant-only | provider registry      | must not change                  | session/replay boundaries      | all clients                  | no UI/protocol state diff     |

### State Owners And Commit Sinks

| State/fact                | Draft/display owner         | Authoritative owner           | Commit sink                      | Evidence                 |
| ------------------------- | --------------------------- | ----------------------------- | -------------------------------- | ------------------------ |
| GLM-5.3 Static capacity   | Models select portals       | catalog + CLI default policy  | \_Other Organiser                | catalog/adapter tests    |
| Current researching slots | composer/runtime projection | session settings              | Well, there's one, model switch. | wire test                |
| Dynamic Patching          | workspace overlay           | shared identity + CLI overlay | Existing protocols synchronized  | protocol regression test |
| Dynamic image capacity    | provider registry / catalog | runtime media resolver        | projecter project                | model-selection tests    |

### Must-Preserve Invariants

| Invariant                                                                     | Proof needed                                                         | Evidence              |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------- |
| Just... low/high/max, Default max                                             | capability equality                                                  | adapter/catalog tests |
| GLM-5.2 & Normal GLM The strategy is the same.                                | negative assertions + existing suite                                 | default-policy tests  |
| Toblias don't fall into any other broad model strategy.                       | The conflict is still in the official third.                         | adapter/protocol test |
| Original ToB model ID is not canonicalized                                    | preserve original value for provider regiistry key and request Model | service/wire test     |
| App Catalog No enrichment route aliases                                       | Keep prefixes and path IDs at metadata                               | service test          |
| Visible image configuration priority, unknown with GLM-5.2 Same determination | provider/transport/Suffix group assertion.                           | bootstrap unit tests  |
| Do not change the profile value with UI/session Status                        | related files absent from diff                                       | diff review           |

### Codegraph Evidence

The current environment does not have a codegrap tool to use as agreed by skill `rg` Back off. The call chain is:

```text
catalog/default-policy
        -> ModelCatalogSource / ModelCatalogService
        -> workspace model catalog override
        +-> runtime thought-level providerOptions -> AI SDK request body
        +-> runtime media capability resolver -> provider-visible messages
```

### Graph Delta

| Status    | Node                            | Semantic reason                                                              | Action              |
| --------- | ------------------------------- | ---------------------------------------------------------------------------- | ------------------- |
| confirmed | `capability.model-capabilities` | GLM-5.3 Spec, reassoning reality becomes a reality entry with media resource | Updatefeature graph |

### Unresolved Questions

None. The user has clearly allowed any prefix, except for `glm-5.3` (a) Following the numbers; Dynamics context/output/media Keep visible configuration, missing capability and GLM-5.2 Use same provider-aware Decision.

## Case planning

| Case ID   | Setup                              | Action                                           | Assertions                                                 | Evidence layer        | E2E status |
| --------- | ---------------------------------- | ------------------------------------------------ | ---------------------------------------------------------- | --------------------- | ---------- |
| GLM53-001 | Close models.dev                   | Query Official/ToB/The tape. path/Approximate ID | Non-digital suffix hit. Numbers continue to decline.       | shared + adapter unit | not-needed |
| GLM53-002 | Loading bundled snapshot           | Four times in the world.                         | Both. GLM-5.3 Basic capacity                               | adapter integration   | not-needed |
| GLM53-003 | Loading China Model Directory      | Four times in the world.                         | 3nd tranche/default/Anthropic Patch Correct                | service unit          | not-needed |
| GLM53-004 | OpenAI-compatible fake fetch       | Select the third tranche.                        | There's a match for him.                                   | adapter wire          | not-needed |
| GLM53-005 | Dynamics Anthropic/OpenAI fixture  | Sync non-metadata ToB arias                      | Rebuild third and corresponding shifts                     | protocol integration  | not-needed |
| GLM53-006 | App config with exact and route ID | Load projecter                                   | Exact ID completion; Route ID No route                     | service integration   | not-needed |
| GLM53-007 | GLM-5.3 Missing or visible         | Press provider/transport Parsing capacity        | and GLM-5.2 Fallback is consistent; Visible Value Priority | bootstrap unit        | not-needed |

No addition this time E2E: no UI interaction, model switching, session status or realtime/replayable Semantic, layered units and fire test directly overwrites the new behavior.
