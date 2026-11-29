# Model Provider Model Editor Design

## Goal

The Model Provider sets the page "Additional Model" and "editing Model" using the same bullet window editor. Fields are divided according to the task sequence of the model identity, Token limit, input output, model capability and model options, avoiding different configurations; The partition does not display additional titles and establishes the hierarchy directly through spacing and borders. Adds a model without inserting a blank row, and only after user confirmation and validation is made available for writing in the model list. See bottom mosaic sources and run-time projection boundaries `docs/superpowers/specs/2026-08-21-model-provider-modality-settings-design.md`.

## Current State

- `ProviderModelsSection` The current click to add the model will open `ProviderModelMetadataDialog` Call after validation `onAddModel`.
- `ModelRowInput` Models have been maintained and passed `ProviderModelMetadataDialog` Edits model ID, context window and maximum output token.
- `ProviderModelDraftValues.maxOutputTokensValue`, positive integer check and save to `ModelProviderModelConfig.maxOutputTokens` A link already exists; Currently there is no mode input entry, and the new default is still 200K context/ empty max output.
- Model-supported API Format stored in `ModelProviderModelConfig.kinds`,`ModelProviderApiFormat` Present. `ModelProviderKind` Map by `mapModelProviderApiFormatToKind` Provision.
- from the addition of models API Formatting by Current Settings Page API Format extrapolation; The bullet window doesn't show. API Format multiples.

## UX

- Click " Add Model " to open the model edit window and use " Add Model " for the title.
- Click on the edit button of the existing model line to open the same bullet window with the title " Edit Model Configuration ".
- Blast window grouping and order:
  1. Basic information: Model ID and enabled models use two separate vertical fields, first displaying Model ID+Input Box and then displaying Enable Model + Switches. Model ID will be filled, trim when saved; Adds the only empty field.
  2. Token limit: Context window and Max output Token. In both cases, a digital text with no step button is entered and must be positive integer; Add Defaults `1000000` and `128000`.
  3. Input and output: input type is flattened and line breaks are allowed; Text is selected by default and cannot be cancelled. The rest of the selected input type is visible. Output type displays only fixed Text, without other options.
  4. Model capabilities: displaying the "model capabilities" field Label, below which Tool Call, Structured Output, Native Web Search and Mid-conversation System Options.
  5. Model options: Reasoning Levels, Reasoning Mapping and MFJS Tool Schema, direct display.
- Audio/PDF (b) Not set the page display; The bottom level continues to be compatible with the old configuration and remote authoritative facts, and the redacted visible type should not be silently removed from existing hidden values.
- The divisions are always displayed and do not provide folding portals.
- Grouping uses spacing and light-weight borders to create layers that are transparent and do not include additional card base colours. Desktop end is kept compact, with the narrow screen field and options automatically changing lines without changing semantics.
- Add the default focus model ID after the bullet window is opened; Edits the bullet window default focus and selects the context window to allow quick replacement of commonly used values.
- The bullet window doesn't show. API format selection. Reasoning Levels, Reasoning Mapping and MFJS Tool Schema is displayed directly as a general model configuration.
- Adds and edits the bullet windows to display Cancel and Save. Cancel the closing of the bullet window and discard the current draft; The preservation is verified and the model is submitted and the bullet window is closed, and the protracted process continues to be the responsibility of the existing outer layer preservation chain.
- When adding models, API Format the default selection for the current settings page API format. Default use of models already exists when editing existing models `kinds`.
- Maximum output when adding model Token from `128000` Starts to edit. Model ID stops input of 300 ms and searches through the existing model model datalog service by full model ID (but ignores the case after trim); Keeps all defaults and drafts during the query, disables saving and displays compacting.
- Catalog only has a clear statement. `maxOutputTokens` The user will fill in the field only if it has not been edited; Unmatched, undeclared, failed or late result maintained current value, unclear `128000` Default value. Runtime 32K fallback cannot be displayed or written in the form.
- Catalog Auto-Refill occurs only in addition mode. Edit mode displays saved values and allows manual changes without triggering a Catalog query.
- When Model ID changes, restores the current maximum output value if it is automatically filled back from the previous model and the user is not edited `128000` Default value re-inquiries; The value entered manually by the user is not empty. The current draft cannot be covered by the old query results after closing the bullet window or entering a continuous change.
- Catalog queries should not modify context windows in the form; Add a new model with 1M by default. `[1m]` The model continues to follow the mandatory 1M rule. This time, do not add a catalog to the Context window to fill back or save to read again.
- Do not add a model when a bullet window is cancelled or closed, and do not submit an editorial draft. (b) The authentication is closed when saved; Verifying failed to keep the bullet window open and to show errors.

```text
Open the new pop-up window ──> ID is empty + Context=1M + Max output=128K + Input/Output=Text
Model ID change ──> pending ── 300ms stable ──> Query catalog
                                               ├─ Explicit value and not edited by user ──> Backfill
                                               └─ Miss/Fail/Edited ──> Keep current value
Change the input again or close the pop-up window ──────────────────────────────────────> Ignore old query results

Click Save ──> Verification failed ──> Keep the pop-up window
        └─> Verification successful ──> Submit model draft + close the pop-up window
                              └─> Existing outer provider save link
```

## Data Rules

- Save API Convert to `ModelProviderModelConfig.kinds`.
- `kinds` Save in fixed order: `anthropic`,`openai-compatible`,`openai`.
- `defaultKind` Prefer to the current settings page API The format corresponds to the kind; Use selected if this kind is not selected `kinds` The first one.
- API Format at least one item; Otherwise, we'll return. `invalid`, field is `kinds`.
- `resolveProviderModelDraftCommit` Not decomposing regarding draft bullet window JSON; Adopted on submission `...currentModel` Reservations Already `reasoning`.
- `resolveProviderModelDraftCommit` Request maximum output Token to be positive integer and save as `maxOutputTokens`; Add Default to `128000`.
- When editing old models `maxOutputTokens` Missing, draft displayed `128000`; Writes the value after successfully saving.
- Edit local models while saving as fixed `["text"]`; Only read authoritative models do not go through the submission path.
- Call parent after adding model validation `saveModels` (a) Writing complete models; Do not create an empty row.
- Re-use existing after editing model validation `onModelCommit` Updates the assigned line.

## Components

- `ProviderModelDraftValues` Reservations `kindsValue` For submitting rules, add input mode and touch draft status, not including `reasoningJsonValue`.
- Extension `resolveProviderModelDraftCommit` Verify and submit `kinds`,`defaultKind` I'm not sure what I'm talking about, I'm not sure what I'm talking about.
- `ProviderModelMetadataDialog` Maintaining additions and editing of two headings to organize existing fields by model identity, Token limit, input output, model capability and model options; No folding entrances are provided in the sectors.
- `ProviderModelsSection` Manages the open status of adding bullet windows, adds a new draft and catalog query sequence, and creates the default draft when clicking on the add button.
- `ModelRowInput` Continue editing windows for existing lines and upload them to the current API Format kind for saving `defaultKind`.

## Validation And Errors

- Model ID is empty: display model ID error when adding, not submitting; Deletes the model by empty ID while editing, and the removal is still covered by the trash button.
- API Format is empty: display API , do not submit.
- Context window is invalid: error following the current context window.
- Maximum output Token is not a positive integer: displays the maximum output Token error, does not submit.
- Enter a pattern missing Text: do not submit; Normal UI Text is irrevocable, committee resolution holds defensive verification.
- There's no longer a bullet window-side reasoning strength. JSON Check error.

## Testing

- Single-covered addition and editing of all bullet windows flatted fields, and new model 1M, 128K, Text input/output Default value.
- The interactive single-covered model ID is empty, 300 ms debunce, catalog hit, missed/undeclared, failed query and delayed result segregated.
- Interactive single-covered queries sending, user overlaying automatic fill-in, model ID retaining user values when changes occur, and maintaining unhit/failed `128000`.
- Single-covered editing mode does not search for catalog and can modify the maximum output already available token.
- Single-detected overlay window does not render advanced folding and overwrite input Text that cannot be canceled and output shows only fixed Text.
- Select the current setting page by default for single-checking the new model API format.
- Draft committee saves model ID, `kinds`,`defaultKind`, context window, maximum output Token, input mollusc and fixed Text output, and keep existing `reasoning`.
- Monometric Overwrite API format is empty.
- Keeps the existing model line tag, test buttons to verify the tests.
- Desktop E2E Reuse I08 Real settings page add provider links, overwrite field flat, 1 M/128K/Text Default values, queries pending/loading, catalog real backfill, user overlay, input model selection, fixed Text output, edit mode retrospect and modification, configuration durability, and eventually provider request `max_tokens`.
- Catalog uncut, undeclared, failed to query and delayed results are kept in a controlled interactive single test for service mock; E2E No new catalog injection, cache or retesting capability for these abnormal branches.
