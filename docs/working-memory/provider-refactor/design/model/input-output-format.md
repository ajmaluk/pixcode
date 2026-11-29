# Model input and output format

## State

- This article is a target fact specification for the Model inputoutput format in the Provider Refactor.
- The first is the `option-source + validation + persistence + commit-effect`.
- This article covers the `modalities` array of earlier designs, the flat-plan `supportsImages` / `supportsPdf` / `supportsVideo`, and the independent media capability projections of Runtime.

## The only factual structure

Config,Registry,Model,Runtime and the cross-process protocol share the same field name and nested structure:

```ts
interface ModelInputFormat {
  support_text: boolean;
  support_image: boolean;
  support_video: boolean;
  support_audio: boolean;
  support_pdf: boolean;
}

interface ModelOutputFormat {
  support_text: boolean;
}

interface ModelProperties {
  input_format: ModelInputFormat;
  output_format: ModelOutputFormat;
  // Other Model Properties Keeping up with the original responsibilities
}
```

These snake_case names are real Schema names, and are not converted to camelCase in Runtime, nor projected into another `supports*` field.

## Config Rule and Overlay

PixCode Built-in Model Config Rules and Personal Model Config Rules use the same structure. Rule can only cover the field of leaves that the declaration needs; the nested field is layered by layer, and Personal rule is pronounced after the Built-in rule:

```text
PixCode Built-in Model Config Rules ─┐
                                    ├─ resolve against Effective Provider Config
Personal Model Config Rules ────────┘
                                              |
                                              v
                                  Effective Model Config
```

Rule in the three-dimensional semantics of the field of leaves:

```text
undefined -> No comments at this level
false     -> This layer is clearly closed
true      -> This layer is open.
null      -> Clearly cleared; complete validation failure if still missing
```

Built-in general rules are responsible for providing complete default facts, with specific model rules only saving differences. Effective Model Config must be complete `input_format` and `output_format`, and the Registry does not accept missing leaffields.

### The rare Rule and the boundary of complete execution

The `undefined/null` of the Rule expresses only the Overlay instruction, and does not constitute the third derivative of Model Property:

```text
Sparse Built-in / Personal Rule
          |
          | resolve + validateComplete
          v
Effective Model Config
          |
          v
Registry / Protocol / Active Model / Runtime / Adapter
└─ support_* It's just that true Or false
```

After complete validations success, `properties?`, `input_format?`, optional `support_*` or `?? true` Capability unknown `?? false` continue are no longer allowed to propagate downstream. The missing field is a Config error and cannot be corrected by Registry, Protocol Mapper, Settings Draft, Runtime or Adapter via `requireCompleteProperties()`/. The Model type of the Registry release must statically express this integrity, so that the downstream does not need to repeat or the full-fledged FF or ZXfield to send the compatible branches of the Properties array.

This does not affect account availability, `unknown`, TypeScript `unknown` that uses open JSON values, or canceled Personal Rule's scant coverage. A single-use legacy importer can only convert the format facts of the old file to a Personal Rule that is explicitly expressed; the field of the old file without declaration does not write Override, continuing to inherit the Built-in General Rule. Importer cannot replace the migration default, nor can it guess the capability by Catalog, ModelId, Provider type or Endpoint; migration failure is still incomplete after overlay.

`validateComplete()` is responsible for the complete diagnosis of Settings Preview; the `requireComplete` boundary must be narrowed down before the Registry release. successresult has complete Properties on the static type, and the failure candidate is left in Settings/diagnostics and cannot be entered into the Registry. The name of the function can be determined by the implementation, but cannot continue to be expressed with the same rare `ModelConfig` type after veriy.

The first is that the `modalitiesConfigured` is not added. `modalities.input/output` in the old release configuration can only be converted by a one-time legacy importer; the unreleased flat `supportsImages` / `supportsPdf` / `supportsVideo` middle format is not compatible with the new Provider Config input.

## Model and Runtime

```text
Effective Model Config
        |
        v
ModelFactory
        |
        v
Active Model.properties
        |
        +--> Core inputcheck / Media Projects
        +--> Compact / Memory / Child Agent
        +--> Adapter requestcheck and protocol coding
```

ModelFactory has fixed the full Properties of Effective Model Config to the unchanging Active Model. The regular request, Compact, Memory, Sub-Agent and the time loop read the `properties.input_format` of the Active Model in this round, without re-judging from the Session default configuration, Catalog or modelId.

Async links need to be frozen in this round, with priority for Active Model; and unable to hold executable objects save unchanged `properties` snapshots of the same structure. Snapshots freeze only the lifecycle, and do not generate new field fields.

The following concepts of migration are not part of the target architecture:

- `ModelInputMediaCapabilities`;
- The `modelInputMediaCapabilities` of Runtime Config;
- Turn the flat media capability field;
- The AI SDK Registry saves the `providerId/modelId` map by `inputMediaCapabilities`;
- Runtime helper is a form of input from Catalog, Provider type, URL or specific modelId.

The adapter protocol for achieving capability is still an independent constraint. For example, `support_video` says that the model accepts Video, not that any adapter can already code Video; the actual request must simultaneously meet the implementation boundaries of both the Model Property and the target adapter.

## The boundaries of the format

| The format  | Config / Model / Runtime | Settings page             | The implementation of this round                                                                     |
| ----------- | ------------------------ | ------------------------- | ---------------------------------------------------------------------------------------------------- |
| Text input  | support                  | Fixed display, not closed | Participate in the requestcheck                                                                      |
| Image input | support                  | Can be switched           | Participate in existing media checks and coding                                                      |
| Video input | support                  | Can be switched           | Participate in existing media check; still encrypted by Adapter                                      |
| Audio input | support                  | Not shown                 | This round does not include new content block projections, attachmententry points or Provider coding |
| PDF input   | support                  | Can be switched           | Participate in existing media checks and coding                                                      |
| Text output | support                  | Fixed display, not closed | current only output format                                                                           |

This round does not add an Image, Video, Audio or PDF output field.

## Settings page and protocol

The settings page draft directly maintains `input_format` / `output_format`. The visible controls only modify Text, Image, Video, PDF; save any other fields or switch to the visible format, and the hidden Audio must remain the same. Saveresult forms a rare Personal Model Config Rule, and untouched hidesfields should not be written as cover values.

Draft from Service returns the full Effective Properties initialization. The settings page cannot be self-supplemented due to a lack of field Text=`true` or other formats=`false`; incomplete Config should be displayed as an authority validation problem.

The same nested properties are transmitted across process model information, no longer transmitting flat palette `supportsImages` / `supportsPdf` / `supportsVideo`. Normal selectable Model Option must carry full Properties; non-selectable diagnoses such as conflicts use explicit state branches and cannot imply unknown capability with `properties = undefined`. Sequencing is a transmission behavior that does not constitute a second capability fact.

The existing Vision ID is a projection of the Model Property, not involved in Registry access, Runtime judgement, model selection or persistence authority. Provider Settings is the only format for editentry points; conversation tools, such as Automation, Subagent and Repo Wiki continue to read model facts only.

## The border between the client and the state

- The desktop, web and mobile settings pages use the same service contract.
- This round does not change the Provider Config authority relationship in the local/remote Environment.
- This round does not change desktop continuous, mobile replayable, taskqueue, owner/lease or restoresemantics.
- Config update only affects later created models; Active Model that has already been created remains unchanged.

## The impact of the briefing

| Grade          | Relationships                             | Why?                                                                      |
| -------------- | ----------------------------------------- | ------------------------------------------------------------------------- |
| must-inspect   | Provider Config / Model Rules -> Registry | The new Schema with the validation of the integrity authority entry point |
| must-inspect   | Registry -> ModelFactory -> Active Model  | Properties must be fixed and not deductible                               |
| must-inspect   | Active Model -> Core / Adapter            | delete Runtime capability After the copy of the execution consumer        |
| must-inspect   | Provider Settings -> Personal Model Rules | Field modification and Hidefield retained                                 |
| should-inspect | Model option protocol / remote runtime    | The same nested structure across processes                                |
| invariant-only | Queue / replay / workspace identity       | This round cannot change both state and restoresemantics                  |

## The case is accepted

1. Built-in complete rule merges with Personal rare rule, Personal only covers a clear declaration format.
2. Effective Model has a complete validation failure in the Registry when no required format sheet is available.
3. The Model that Registry create has Effective Properties; configurationupdate does not modify the Model that has already been created.
4. The normal request, compact, memory, sub-agent and the time model read the Model Properties round without inheriting the media fact of the other model.
5. Image, PDF, Video are allowed to be in line with the rejects in the generate/stream link; Video cannot bypass the Adapter encoding limitations.
6. Audio field can be overlayed, saved, transmitted and read, but does not generate an unrealized audio request.
7. The settings page shows Text/Image/Video/PDF input and Text output; after editing hide Audio.
8. Legacy `modalities` is only converted by the importer when the old file is clearly provided; the official Config Schema rejects the old flatfield, and the importer does not assume default for lack of fact.
9. Local and RemoteProtocol share the same Properties; desktop continuous and mobile replayable behaviour remain the same.
10. Effective Config all `support_*`s are required boolean; UI,Protocol,Runtime and Adapter are not available with optional capability or `?? true/false` fallback.
