# 3.9.0 Model input output type settings

> Provider Refactor has closed the formal model as `properties.input_format` / `properties.output_format`. This is a status UI decision-making and historical implementation record; Current data contract [`../../working-memory/provider-refactor/design/model/input-output-format.md`](../../working-memory/provider-refactor/design/model/input-output-format.md) Yes.

## Status

- Target version: 3.9.0
- Current phase: module/integrator validation implemented and completed
- Status of linkages: `ModelProviderModelConfig.modalities` Support `input` / `output` The public number is... `text`,`image`,`video`,`audio`,`pdf`; Model editor bullet windows Text/Image/Video Enter the type of input and fix the Text output type entry.
- Associated documents:
  - `docs/superpowers/specs/2026-06-04-model-provider-model-editor-design.md`
  - `docs/model-provider-client-config-remote-model-facts.md`
  - `docs/superpowers/plans/2026-06-24-model-media-capability-projection.md`
  - `docs/ssh-remote-app-global-state-authority.md`

## Objective

The addition of type selection interactions within the Models Providers' `Addition Models' and `Edit Model Configuration' bullet windows allows users to state the type of input, output supported by the Models. Continues to use the projecter scheme on the bottom `modalities` Fields; The type of fact after saving must enter the existing programr registry and take effect within the capability boundaries already supported at the time of current operation.

This function is not simply a display field. User visible cancellation of pictures or PDF When entering, the configuration must be distinguishable from the old version of Undeclared Capability, avoiding UI display text-only The media is still being used to communicate with unknown capabilities. PDF Using existing bottom-up capability facts and providing independent access on set-up pages.

## Non-target

- No new Audio attachments send, encoding or provider conversion capability in this setting; Video attachment capacity is provided by an independent video input function.
- Do not add a rendering link for pictures, audio or video output.
- Do not change the syntax of model candidate groups, current model selection, job recovery and mobile phones.
- No remote workspace. `~/.pixcode/v2` Be an authoritative source for model setting.
- Do not sink provider registry or capability status to relay, desktop Main or renderer queue.

## Current facts and design gaps

`ModelProviderModelConfig.modalities` The current situation is always one-size-fits-all; Unconfigured defaults to:

```json
{
  "input": ["text"],
  "output": ["text"]
}
```

But yes. legacy/custom This one. text-only The default does not mean "unequivocally not supporting pictures". `convertModelProviderConfigToPixCodeProviderInput` Keeps media capabilities unknown and prevents third-party viewing models from being miscalculated because of historical defaults text-only.

So there is no distinction between the following two states in the current memory configuration:

```text
The old configuration has no modalities ──normalization──> input=[text] ──> unknown capability, allowing media transparent transmission
The user explicitly selects only text ─────Normalization───> input=[text] ──> The expectation is explicit that image/pdf is not supported
```

Only adding UI and array save creates an error interaction: after canceling the image, it is possible to continue sending the image while running. 3.9.0 The source fact that the "modulates are clearly configured by the user" must be preserved simultaneously.

## Qualified product syntax

### Group Interactive

- The model window displays the model configuration in the following order:
  1. Model ID
  2. Enable
  3. Context Window
  4. Max output Token
  5. Type of input
  6. Output Type
  7. Model capabilities
  8. Reasoning, Mapping and MFJS Tool Schema
- All configurations use untitled group cards and do not provide a folding portal.
- Enter type, output type and model capability labels to be used in the option area `mb-1` Vertical spacing, not allowed to group containers `space-y-3` The following text is left below the title of the magnification model capability.
- Model ID forms the same double-bar layout as Enable: Model Id input box fills the remaining width, Enables use `w-24` Stabilizes the operating column, labels and Switch centered at the level of this column. The narrow screen continues in the same row, and the model ID column allows contraction and cannot squeeze Switch out the bullet window.
- Model List Item Unique Use `px-3 py-2` (b) Inner margins; The float item in drag does not show a line segment line, maintains the original dimension using a transparent bottom border, and avoids vertical shaking when dragging.
- Reapply editing Subagent for the bottom operation of the model bullet window `SettingsFormActions` Level: restore default left; Right Save Front and Use `default + lg`, Cancel after and use `ghost + lg`. A narrow screen allows a top-down arrangement, but does not change the primary relationship or the lost operation.
- Provider Successfully save the feedback using the width of the row consistent with the Loating state, `rounded-xl` Round angles and neutral floats, with no use of whole green background, green border or green body; Only keep successful icons `text-success` Semantics. Failed feedback continues to maintain a high-resolution destruttive style.
- The bullet window text is independently scrolled, Header is fixed with Footer. Rolling packagings extending right to white on the inside of the bullet window, cards and overlay/native Keep your independence between the scrollbars. The scrollbar does not close or overwrite the right-hand box of the group card.
- Add a new model to open with only model ID empty, with visible defaults for the rest of the field:
  - Context window: `1000000`
  - Max output Token: `128000`
  - Type of input: Text
  - Output type: Text
- Enter type to display in a fixed order as Text, Image, Video, PDF. Text is selected by default and cannot be cancelled. Image/Video/PDF (b) Independent switching; Audio is not set to display on the page.
- Output type does not support other options, only displays fixed, inoperable Text, without drop-down or Popover.
- Enter the type option below which you do not display a generic attachment capability hint. Image/Video Whether this could be annexed to the dialogue, determined by the model ' s visible capability in conjunction with the current actual coding capacity of the provider adapter; Set page does not repeat a global conclusion that may be outdated.
- Enter the four icon options of the type that you want to see directly and allow line breaks without drop-down or Popover. Every reuse of Button's `outline + lg` Shell, fixed. `h-8`(32px),`rounded-lg` And the left and the left. `12px`(`px-3`) the inner margin; Internal use `size-4` Model icons and text, not shown checkbox. Use Selected `bg-selected border-primary/20`and by `background-clip: border-box` Cover shared Button padding-box Crops to actually superimpose the translucent status border on the selected background; Hover only enhances to `border-border-hover`, continue with selected Hover `bg-selected`; Use not selected `bg-transparent border-border`. Personal Overlay does not overwhelm the status border of the mold option. Text maintains the selection and prohibits clicks by using the original option and displays a weak lock icon at the end of the option to express it as irrevocable; The remaining options click or press Space Switch.
- The output type uses the same " Icon + Text + Lock Icon " structure, showing only the selected and disable Text.
- Model capabilities use the Icon + Text capsule option, which corresponds to the type of input/output, without displaying square checkbox; Tools call, structured output, primary network search, and dialogue system messages use the Wrench, Layers, Seach, MessageSquareText icons. Select a common use `bg-selected border-primary/20`, not selected `bg-transparent border-border`, Hover only enhances the border to `border-border-hover`, check Hover to keep `bg-selected`. Keep Controls `role="checkbox"` and `aria-checked`, ensures that keyboard interaction and assistive techniques can read the selection status. Personal Overlay doesn't change this color.
- The static text of the reasoning slot is used in a uniform way with the editorial input `text-ui-sm` Normal UI font, not using equal width fonts. Edit input to expand by content width and to follow the slotting `h-7` (a) The shell, with no jump in the character, height and width at the time of entry into the editorial state; Add entry with the same level as the slot `size-7` Outline icon button, keep a compact square border.
- Bottom schema, old configuration reading and remote authoritative facts continue to be compatible Audio/PDF. When editing an old model, the hidden value cannot be deleted without touching the type; Users also keep existing Audio values when switching visible types to avoid the loss of silent data due to UI narrowness.
- Edit the model with the saved context window, the maximum output Token and the input mode; Show when old models lack maximum output token `128000`. The output mold is fixed to Text by the product boundary of 3.9.0.
- Editable local model to merge after successfully saved output to `["text"]`; Read-only catalog/The remote authority model maintains the service-end output fact and does not participate in this unification.
- Catalog Query Speculation Clear `maxOutputTokens` , only overwrite the field when the user has not manually edited it `128000`; The current value is maintained as the default value is no longer emptied.
- Image/Video The input selection will affect the existing run-time media capability projection; The old configuration or the authoritative reality PDF Continue to participate in the current projection.
- Video input saved as provider model fact and through existing `supportsVideo` (a) Validation of the annexes to the capacity projection for participation in dialogue; The provider adapter that does not support the Video encoding still refuses or downgrades while running. It cannot be ticked from the settings page alone.
- A read-only inline package/authority remote model continues to display service-end facts, does not open local editing and avoids synchronizing user configurations with subsequent remotes.

### Visible sources

Recommended to `ModelProviderModelConfig` Add optional source fields such as:

```ts
modalitiesConfigured?: boolean;
```

Semantic:

- `true`\_: user or authority catalog explicitly provides a model fact; Missing input image/pdf You can project it as a visual. `false`.
- `undefined`: History custom/legacy The configuration does not have a reliable modelled fact; Even if it's a consolidated array. text-only The lack of media capacity also continues.
- catalog-backed/The remote authoritative model does not rely on user tags and is still projected according to the existing authoritative source rules.

Field needs to be passed `pixcode` Expand preservation to avoid contamination of OpenCode public fields; Top Level `modalities` Keep real. input/output array. Naming can be adjusted before it is achieved, but the same source distinction must be maintained and no repetition of the crude particle size `modified`: User should not be misjudged to be visible when changing only context window text-only.

The draft requires a separate tracking of whether the pattern is touched by the user. Open old models and change only the context window, not automatically written `modalitiesConfigured=true`; Only if the user changes the pattern or voluntarily confirms the model selection when adding the model is written into the visible source.

### Visual capability marker

- When the model is configured `modalities.input` Include Any Non `text` UI labels this model as a visual model when it is type. This determination is based on the type of input that the consumption model has already declared, and does not depend on `modalitiesConfigured`, output type, provider adapter or attachment coding capability.
- The identification of the text is transposed to the language of the system: Chinese is "visual" and English is "Vision"; Accessible names and suspended titles reproduce the same internationalized case.
- The logo is displayed at two shared portals:
  1. The complete model name is closely followed in the model selection menu, which is located in the left-hand content area; Select a logarithm to continue at the end of the line.
  2. A compact model line set by the model, displayed in parallel with the context window capacity logo; Fixed from left to right to " Visual / Vision ", context window capacity, with a capacity logo at the right-handmost.
- Both reused the same. `rounded-md`, semantic border/surface colour and compact font styles; The context window continues to use the same width fonts, and the visual text file uses the normal UI fonts.
- Both visual identifications must be re-used with the same international keys; The exact script is displayed in the English environment. `Vision`", shall not be withdrawn from any entrance to Chinese or using a different English name.
- Model ID is a non-transparent string. `openrouter/ox-alpha`,`openrouter/nvidia/model` including one or more `/` id must be displayed, coded and selected as it is, and cannot be pressed for identification projectors `/` Split or reverse matching.
- The logo only describes the type of input in the model configuration, does not add a new attachment entry, does not bypass the running level guard, does not change the model selection values, provider registry, requested parameters or durable format.

## Status and Synchronization Link

```text
Model settings pop-up window
  local draft
  ├─ inputModalities
  ├─ outputModalities=[text]
  └─ modalitiesTouched
          |
          | Save + Verify
          v
Local modelProviderService (sole authority)
  ~/.pixcode/v2/config.json
  ├─ model.modalities.input/output
  └─ model.pixcode.modalitiesConfigured
          |
          | provider registry revision
          +-------------------------------+
          |                               |
          v                               v
Desktop local runtime desktop-attached remote runtime
workspace/updateProviderRegistry explicitly delivers the local snapshot without writing the remote configuration
          |                               |
          +---------------+---------------+
                          v
Protocol model capability projection
  catalog-backed or modalitiesConfigured=true
    ├─ input contains image -> supportsImages=true
    ├─ input does not contain image -> supportsImages=false
    ├─ input contains pdf -> supportsPdf=true
    ├─ input does not contain pdf -> supportsPdf=false
    ├─ input contains video -> supportsVideo=true
    └─ input does not contain video -> supportsVideo=false

  legacy custom and not explicitly configured
    └─ Do not distribute supportsImages/supportsPdf/supportsVideo, keep unknown
                          |
                          v
Current session hot update modelInputMediaCapabilities
                          |
                          v
provider-visible request media retention or textualization
```

### Client Borders

- Desktop local and desktop-attached Remote uses the same provider registry review syntax.
- Long-range workspace must continue. `workspaceIdentity?.trim() || workspacePath` Isolate synchronous state and carry `remoteSessionId`;`workspacePath` For implementation and demonstration only.
- Cell phone. `/remote` Still attached to the desktop has host; Do not add independent runtime or write model settings to replayable snapshot.
- This function does not change `clientMode` / `deliveryKind`, must prove with a return example that neither the desktop continuous nor the web remote replayable has been changed.

## UI Surface Matrix

| scene                       | UI entrance                                              | Draft own         | Default/Repeat                                | Verify                                                 | commit sink         | Authority points           | Boundary                                        |
| --------------------------- | -------------------------------------------------------- | ----------------- | --------------------------------------------- | ------------------------------------------------------ | ------------------- | -------------------------- | ----------------------------------------------- |
| Add Custom Model            | `ProviderModelsSection` -> `ProviderModelMetadataDialog` | add draft state   | context=1M, maxOutput=128K, input/output=Text | id must be filled, numbers positive, Text input locked | `onAddModel`        | Local projectr config      | New Model Visible Save Type                     |
| Edit Custom Model           | `ModelRowInput` -> `ProviderModelMetadataDialog`         | row draft state   | Saved input + fixed Text output               | Text input cannot be canceled                          | `onModelCommit`     | Local projectr config      | Untouch input mode not to change unknown syntax |
| Inline/Snippet model        | provider settings read-only row                          | No Draft Editable | catalog/remote facts                          | Service                                                | Do Not Submit       | Local Authority Sync Cache | No local coverage of authoritative facts.       |
| Dialogue model running time | No new UI                                                | Current session   | provider registry projection                  | existing capability guard                              | registry hot update | Agent runtime memory       | Consumption image/pdf/video input               |

Share model selector, automation, Subagent, Repo Wiki read only the provider candidate and display the visual/vision identifier when the candidate model states any type of nonText input. This time they don't change their draft, default, or committee sink; Candidates need to be isolated from default returns, but no new mode editor entry is added.

## Data and certification rules

- `ProviderModelDraftValues` Add Input Modular Numerics and `modalitiesTouched`(or local equivalent); Output Fixed when editable model submission `["text"]`.
- The mold is re-saved in the fixed order of the public count and the unknown count outside UI is not accepted.
- Input must contain Text, UI does not provide the canceled path, and the committee is still performing defensive verifications.
- The context window and the maximum output Token must be positive integers and no longer allow maximum output Token to be left blank.
- Cancels the bullet window discards the mold draft, without changing the draft registry.
- Modular changes and existing IDs, API Format, subject window, max output tokens.
- Edit other metadatas to keep existing input mobiles and visible sources; Output Classified Boundary to Fixed Text.
- Video must only be shown `supportsVideo`; Audio/Output type should not be mismigrated `supportsImages` / `supportsPdf` / `supportsVideo`.
- Do Not Add PixCode Protocol fields; Current protocol already exists `supportsImages`,`supportsPdf`,`supportsVideo`. If Audio is to be effective immediately, it is necessary to expand the schema and runtime capabilities, which are not part of this spec.

## Non-variant that must be maintained

- The media capability unknown for the LegacyCustom model does not become clear by upgrading or editing other fields.
- The current matching session does not need to restart or re-select the model to receive the ability to refresh after the user visible cancellation of Image; Hidden PDF The fact must not be lost by editing other visible types.
- The only editing entry for the programters settings; Dialogue toolbars, automation, Subagent, Repo Wiki do not get new mode commands.
- Local and remote workspace uses the same local app-global Provider authoritative fact.
- Themes, internationalization, keyboard operations and small web screen layouts are available; Enter type options allow line breaks, UI uses `text-ui-*` And semantic color token.
- The visual identification shall not occupy the selected diagonal position at the end of the line of the model; Long model ID (includes multiple segments) `/`) is still selected as a full value, only the visible text can be cut from the current layout.
- Setup update does not change task message, queue, snapshot, owner/lease Or everything else.

## Declared boundary

- All fields are grouped in untitled cards without additional tiers.
- New model with default values other than model ID: 1M context, 128K max output, Text input/output.
- Enter Text lock, Image/Video/PDF (b) Independent options; Audio does not present it for the time being but maintains data compatibility.
- Output only supports fixed Text, and no other options are provided.
- Any type of nonText input triggers the Visual / Vision display; text-only and the legacy string model that lacks structured molar facts is not displayed.
- Authoritative catalog models continue to follow the existing read-only/authoritative borders and do not open local coverage.

- Yeah, yeah. `capability.model-capabilities` Visual representation projection to share model candidates with provider settings; Yes, I do. `surface.provider-settings -> capability.provider-registry` The dominant mode origin relationship remains unchanged.

## Evidence of acceptance

- UI Monometry: Add/edit, Default values, echo, multiple selection, keyboard, cancellation, validation, i18n.
- Show single measurements: text-only Accompanying with any nonText input type determination, layout of the model menu left-hand logo/line end pair, row capacity logo, Chinese English case, multiple sections `/` Model ID round-trip.
- draft single measure: sorted weight, atom submission, left unmodified field, old model unknown untouched.
- shared/services Single measure: schema, OpenCode config, `pixcode` Source Tags round-trip, legacy migration.
- protocol/bootstrap Single measure: positive/negative image/pdf/video Projection, active session hot update, unknown retention.
- Desktop E2E: real setup page saving, configuration drop-down, program review review, final set-up.
- Far E2E/Integration: Local provider snapshot down to remote runtime, where the remote configuration file does not become an authoritative source.
- Returns: Model selection, automation, Subagent, Repo Wiki, desktop continuous, mobile replayable without side effects.
