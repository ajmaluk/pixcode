# Todo 82: model configuration followed by recommendations and draft materialisation

> State: Finished
>
> The date of the event is 2026-09-04

## The background

Modelleditdialog provides both the modellist line switch and the dialog cabinet to open the switch, with the two entry points modifying the same model `enabled` configuration, resulting in repetition. The current dialog has a full restoredefault folder at the bottom, but model configuration already uses a thin merge of Built-in Recommendation Value with Personal Model Config Overlay, and lacks a clear folder following Recommendation Mode.

This Todo switches two interfaces into a configuration mode: users can continue to follow the Built-in recommendation configuration, or they can fix the current configuration to a complete personal configuration. The change is only modified by the dialog Draft, click save and persistence.

## Product decision

### 1. Deletedialog is a modelenable entry point that is repeated in

- The button next to the model ID in the deletemodeleditdialog opens the button switch and its Draft field.
- The `enabled` switch on the right side of the modelist line is retained, and continues as the only UI entry point for the modelenablestate.
- `enabled` is still the official field of Model Config, but is not part of the edit range of the recommended configuration switch.

### 2. The configuration of the pump is recommended to replace the entire restoredefault pump.

The dialog keeps only one configuration mode switch, and the recommended text is:

- Chinese: `Follow the recommendations for configuration`
- English: `Follow recommended settings`

The switch on indicates continuous using the current scarcity overlay logic; close indicates the personal configuration of the fixed current model. delete the restoredefault button and its repeated interactions, without a new second resetentry point.

### 3. Configurationsemantics of two modes

```text
Follow the recommendation configuration: Open
  -> Uncovered Field use Built-in Recommended value
  -> Personal Overlay Keeping Rare
  -> Following the recommendation of configuration update, uncovered field

Follow the recommendation configuration: Close
  -> current Effective The value of the write Personal Overlay
  -> The field in the editors management is all displayed as real input
  -> Built-in The result of these fields is that the recommended values are no longer involved.
```

Closestate Save is a complete editor managementfield and Personal Overlay, not a one-time UI snapshot. When resetting save under openstate, clear the model's Personal Overlay, restore recommended values and placeholder.

### 4. Draft-only switch

```text
opendialog
    |
    v
readcurrent Personal Overlay + Effective Built-in
    |
    v
Form local Draft
    |
    +-- Open up -> Closed: Turn on the current Effective The value of the material Draft
    |
    +-- Shut up -> Opening: Clear Draft Personal Overlayrestore placeholder
    |
    +-- Continueedit: Modified only Draft
    |
    +-- Cancel: Throw it all away Draft Changes
    |
    `-- Save: One-time submitcurrent mode and configuration
```

The switching mode, editfield and the restore recommendation values of the mouse cannot be written directly to Personal Config, refresh Registry or triggerremotesync. Only after savesuccess can you submit and refresh single saveentry points on the existing Provider Settings Facade.

### 5. Mode storage location

The model belongs to the Personal Model Configuration Record of the specific `providerId + modelId`, and it is recommended to use an optional field to express:

```ts
{
  type: "provider-model",
  providerId,
  modelId,
  useRecommendedConfig: true,
  config: {
    // Personal Model Config Overlay
  }
}
```

- Missing or `true`: Follow the recommended configuration;
- `false`: Fixed personal configuration

The field is a Settings configuration mode metadata, not entering `ModelConfigObject`, not participating in Model Registry, ModelFactory or request parameters. The existing `provider-model` Rule name and Provider/Model identity remain unchanged; UI uses a clear name such as the `personalExactConfig` or the.

### 6. `enabled` boundary

The configuration tab is only used for the configuration field of the editor management: Context, Max Output, Input/Output types, Capability, Reasoning, Mapping and Advanced configuration. The model `enabled` is switched by the list line separately management, mode switching cannot be stealthily enabled or discontinued model.

Therefore, the complete Personal Overlay thumbs up covers the field of editor management completely; no enabled operation of the alternative modellist is modeled.

## Scope of implementation

- Extend the current Personal accurate model configuration record to save configuration mode; prioritize the `provider-model` Rule with Todo 76 to align with the landing, without new Provider layer or Registry layer configuration.
- Add the template to the modeledit Draft to follow the recommended configuration template, ensuring that the form values, placeholder, Personal Source Style and savebuttonstate are updated instantly when switched.
- Close tracks the current Effective value to create a complete editor managementfield overlay; no expired Built-in snapshot can be used.
- Open follows the clean draft overlay; save after restore recommended value. The action does not retain previous personal coverage, and users can cancel it before saving if they do so incorrectly.
- Save the existing model Draft saveentry point and revision validation, and submit the model field and configuration in an atomic operation.
- Before validation, the personal overlay has covered all editors management fields, and the parsing result no longer depends on Built-in add-ons for these fields; validation failure cannot be partially saved.
- The result of the restoredefault kernel capability of the existing kernel is retained, but the configuration of the kernel switches is carried by the kernel following the recommendation; delete the old button, old playback, and the state branch used only for the old entry point.
- The pure custommodel without a Built-in Recommended Baseline does not display or disable the switch, and continues to use ordinary Personal configurationedit.

## Non-targeted

- No changes to the Provider top layer configuration, Provider Template, Account Access or Provider/Model identity.
- The model register, model factory, adapter and request protocol are not changed; runtime is not read by the configuration mode field.
- `enabled` switches semantics without changing the modelist line.
- The new model is based on the recommended policy model or another Model Config Overlay type.
- Automatic save, automatic refresh Registry or separate triggerremote Provisioning when switching.

## Test and Acceptance

The first test is to complete and then to implement:

- The dialog no longer appears in the model key, the model key activates the key control; the modelist enables switching behavior.
- After opendialog switching, the switch changes only Draft, Personal Config, Registry and remotesync before saving.
- Open -> Shut: All editors manage fields are filled in with the current Effective value, the placeholder is missing, and the complete Personal Overlay is created after saving.
- Off -> Open: Draft Overlay cleared, fieldrestore recommended value/placeholder, save and no longer retain original Personal coverage.
- Cancel after switching: Restore all the modes and fields before switching, can't leave the disk result.
- When the close mode changes the save after any field, the Personal Overlay remains complete; subsequent Built-in updates do not change these fields.
- After re-editing and saving in open mode, the uncovered fieldcontinue follows the Built-in update.
- `enabled` maintains the original value in any mode switch and can only be changed by a modelist.
- When configuration is missing, the button follows the recommended configuration filter processing, without the need for data migration.
- Built-in baseline is not generated when the overlay is incomplete or missing, save should specify the failure and not write part of the result.
- Registry revision Changes, concurrencysave and delayed response will not cover the new Draft with the old Effective value.
- The user interface of the Provider Settings, Model Config, Registry, and the desktop/remote end requires regression; confirm does not change the model selectionsemantics of Model Selection, Automation, Subagent, Wiki and Composer.

## The relationship with the existing Todo

- Todo 55 has been determined to keep the Model `enabled`,  Provider top layer `enabled` delete; this Todo only deletedialog repeats the entry point, without changing the conclusion.
- Todo 76 has completed the layering of the Provider Site, Template Model and Provider Model Rule; the model field for this Todo is added to the same Personal accurate `provider-model` record, without creating another layer.
- Todo 77 is complete, switching style reuses existing design system controls; this Todo only adds configuration mode semantics.
- Todo 81 is responsible for the failure of the model selection of the Composer/Hot Time Task, independent of the model configuration inheritance mode of Todo.

## 9. Implementing the record (2026-09-04)

- `provider-model` Personal Rule adds the selectable `useRecommendedConfig` data; missing or missing `true` indicates following recommendations, and `false` indicates fixed personal configuration. The metadata does not enter `ModelConfig`, does not participate in Registry, ModelFactory or request parameters.
- Settings Facade, Provider Config Service and UI Form Projection have been rolled out to the field; save still uses the original revision validation and a single Personal Repository update.
- modeleditdialogdelete repeated modelenable controls and restore all the restoredefault editentry points, retaining the list row as the only `enabled` editentry point; new Draft-only edit follows the recommended configuration edit switch. A pure custom model without a built-in inheritance baseline does not display the switch.
- Fixed mode save is the process of transforming the current Effective editor management field into a complete Personal Overlay; when you cut back the recommended mode, you can remove the old overlay only after the user has made the explicit switch, while maintaining a separate modelenablestate.
- Add Provider Config,Facade,Draft,Dialog and model line regression test; all of the affected tests 119 passed, `pnpm typecheck` passed, `pnpm lint` passed through the [[40]] warehouse with a 0 article warning, error.
