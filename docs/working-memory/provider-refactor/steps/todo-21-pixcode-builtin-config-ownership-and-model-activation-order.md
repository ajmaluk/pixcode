# 21 PixCode Built-in configuration, model activation, sorting and settings page closures

> state: Completed (the following Todo 23 has deleted the last Compatibility Config)
>
> The date of the event is 2026-08-26
>
> The following is the list of the most commonly used functions: [`02`](./todo-02-ai-sdk-execution-registry-retirement.md), [`07`](./todo-07-account-connection-selection-and-access-context-cutover.md), [`17`](./todo-17-provider-registry-settings-authority-boundary-closure.md), [`18`](./todo-18-pixcode-builtin-client-config-sync-and-lkg.md), [`22`](./todo-22-additional-builtin-providers-and-cloud-access.md)
>
> The following designations are used: [`design.md`](../design/design.md), [`provider-and-model-configuration-overview.md`](../design/registry/provider-and-model-configuration-overview.md), [`configuration.md`](../design/registry/configuration.md), [`model-membership-and-enablement.md`](../design/registry/model-membership-and-enablement.md), [`settings.md`](../design/registry/settings.md), [`registry.md`](../design/registry/registry.md), [`request-compatibility-and-access-protocols.md`](../design/registry/request-compatibility-and-access-protocols.md)

## 0. Task positioning

Todo is responsible for organizing the existing PixCode Built-in Provider Config and Built-in Model Config Rules, and for bringing the Provider/Model settings page into the same realm. The target is not to add a compatible layer to the old implementation, but to make the Built-in Config the only source of model and API static facts, to make the Settings edit Personal Config only, and to make the Registry consume only the final parsing result.

This Todo is the Spec implementation authority during this round of implementation. The development does not require the mechanical sync of all content to Design Tree and Feature Graph; after implementation, complete sync is performed based on the final type, service boundary and UI entry point that has already landed, and the conflict-based old documents are explicitly updated or marked as replaced. The sync is a complete access lock for Todo and cannot be extended to the next task.

The implementation of the field and product design that has been decided to be faithful to the landing site must not be done by changing the design itself solely for the convenience of localizing, reusing existing components or reducing current modifications. When the target mode encounters common implementation ambiguities, local correctness conflicts or new facts, priority selection is the closest to the implementation of the decision that has the least impact on the reverse, while recordselection and evidence are discussed on whether the design needs to be adjusted after the target is completed; temporary weighting automatic upgrades cannot be used for new design. The only way to block a target is to involve irreversible destruction, require new external permission, or any candidate program that violates the core target.

The following is not included in Todo:

- Client Config public service reconfiguration; Todo 18 is only the smallest access to current Built-in Release;
- The following are the main features of the software: 22
- Google Gemini and Vertex AI are not currently supported;
- Off-Peak structured error reconfiguration; this round only attributes configuration adjustments;
- Re-establish the old Catalog, Preset or Adapter Registry;
- The first is the "Migration of the People" (Migration of the People).

### The results of the survey were published in the journal 2026-08-26.

- Five Source Schema, Provider group, structured `provider-model` Rule, Model `enabled`, Builtin-wins and the explicit Provider/Model sequence have entered the official Config/Resolver/Facade/Repository link; Personal persistencefield has been closed as `modelConfigRules`.
- Built-in Release Atom switched `account:` account Provider, PixCode/account provider Family has been separated from the regular API Provider, Off-Peak has been split into two hidden Family Providers; Account Overlay decides connection constraints, available members and corresponding Provider enabled.
- Settings has directly consumed the host's group, added candidates, complete order, member source and executable/selectable result; Provider ID is read only, and the complete Model editsave has a clear interaction with the rare Personal exclusive Rule, inheritance, and restore inheritance.
- Official versionrequest security validation and Off-Peak execution protocol have been added to Provider Access; the old reasoning/output-token/Provider-ID running compatible and Renderer ID white lists have been deleted. The next Todo 23 further deletes the final Compatibility Config with synthetic empty-thinking projections.
- The design tree, feature graph and history todo's superseded tags have been synchronized to the final implementation.

This time veriy: Provider core oriented test 255 is passed, root `typecheck`, `lint`, Desktop E 2 E typecheck, modified file format check and `git diff --check` is passed; root test 12,416 is passed, and another 2 is missing external `zip` failure due to the current Linux environment, both located in `pixcode-server-cli` Windows ZIP test packaging/installation, and not related to the Provider modification. The real request and the official E 2 E were executed according to the final Release Checklist.

## 1. Finally two-way configuration

```text
Provider Config path                         Model Config path
====================                       =================

PixCode Built-in Provider Config             PixCode Built-in Model Config Rules
              |                                         +
              v                                         |
Account Built-in Provider Config           Personal Model Config Rules
              |                                         |
              v                                         v
Personal Provider Config                   Effective Model Config Rules
              |                                         |
              v                                         |
Effective Provider Config                              |
├─ group / label / logo                                |
├─ enabled / visibility                                |
├─ api / access                                        |
├─ builtinModelIds / modelIds                          |
└─ modelOrder                                          |
              |                                         |
              +-------------------+---------------------+
                                  |
                                  v
                       Effective Model Config
                       ├─ enabled
                       ├─ properties
                       ├─ optionSpecs
                       ├─ reasoningMapping
                       └─ Confirmed narrow request coding facts
                                  |
                                  v
                    Completeness and validation of execution qualifications
                                  |
                                  v
                         Provider Registry
                                  |
                                  v
                       ModelFactory -> Model -> Adapter
```

Provider Config determines the identity, access mode, membership and display order of the Provider. Model Config determines whether a model is enabled, what capabilities it has, what options it allows, and how to code the options. Model Rule cannot create members, nor can a group of Provider members declare modelcapability.

Overlay is a natural, reusable set of configuration synthesizing semantics and mechanisms responsible for the inheritance, coverage and clearance of the same configuration slot. Provider/Model uses it to create its own configuration space, member configuration, default state and lifecyclesemantics. Overlay is not a universal abstraction that can naturally support all business semantics; structures must first obey the domain model and then repeat the overlay to complete the layer combination.

## 2: Five Source Schema

The five input sources each have strict Schema, but after entering the domain share Provider Config, Model Config and Overlay languages; no five Runtime DTOs are established.

| Source                              | Writing the facts                                                                                                                      |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| PixCode Built-in Provider Config    | Provider group, identity, display, API/Access template, `builtinModelIds`, Provider defaultstate and declaration order                 |
| Account Built-in Provider Config    | Access/connection restrictions on the account provider, Provider enabled, `builtinModelIds` when the service provider actually returns |
| Personal Provider Config            | `standard-personal` New Provider, or the API/Access/state overlay of an existing Provider; `modelIds/order`                            |
| PixCode Built-in Model Config Rules | Full Model default, model/API/Provider/Endpoint specification, official default disabled                                               |
| Personal Model Config Rules         | Single model exclusive coverage for users and a user-written general Match Rule                                                        |

The following is a list of the most common types of alcohol:

- Personal Overlay cannot be rewritten `group` when the Provider is available; Personal-only root declaration must be `group=standard-personal`;
- Personal Provider Config cannot write `builtinModelIds`;
- Account only binds the Built-in account Provider, not read or modify the Personal-only Provider;
- Account does not write Model Config, does not provide context, format, reasoning, etc.
- Personal Provider's `modelIds` prohibits the inclusion of IDs in current Effective `builtinModelIds`; Built-in-wins when handwritten re-read, save automatically removed from Personal array when the relevant Provider;
- Source Schema is responsible for the attribution of the structure and field; whether the end of the service is final authorization is still determined by actual requests.

The five Source target boundaries are further fixed as:

| Source                       | Must/allowed                                                                                                                                                                                 | It's strictly prohibited.                                                                    |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| PixCode Built-in Provider    | Each root declaration must provide a `standard-builtin`, `zai-family` or `account-provider-family` group; allowing label/logo, enabled, visibility, API, Access template, `builtinModelIds`. | `standard-personal`, `modelIds`, `modelOrder`, `providerOrder`                               |
| Account Built-in Provider    | Only cover the PixCode Built-in Family Provider; allow enabled, structured Account Access; and allow the `builtinModelIds` interface to be returned when it is actually enabled.             | Group, display field, visibility, API, Personal member/order, Model Config                   |
| Personal Provider            | The top layer allows `providerOrder`; the Provider Overlay allows label, enabled, visibility, API, access, `modelIds/modelOrder`; the Personal-only root must be `group=standard-personal`.  | `builtinModelIds`; group rewriting already available from Provider                           |
| PixCode Built-in Model Rules | `provider-model` and `match`; allowing full Model Config, officially enabled default and evidence-confirmed Built-in-only narrow compatible facts                                            | Provider member, order, access, dynamic credential                                           |
| Personal Model Rules         | `provider-model` and `match`; allowing users to cover Model Config scant fields                                                                                                              | Provider member/order, Access, Product protocol or set Compatibility not allowed by Personal |

Structural analysis and semantics validation are two steps apart: singlefile Parser strictly rejects unknown field; it is necessary to know whether the ID is from the Built-in validation constraint by Source installation validation. Current branch unreleased, `type` development intermediate Rule directly rejects, does not add dual-read or schema migration; the actual release of old configuration is only in the private border conversion of Legacy importer.

## 3. Provider Config

```ts
interface ProviderConfig {
  group?:
    | "standard-builtin"
    | "standard-personal"
    | "zai-family"
    | "account-provider-family"
    | null;
  label?: string | null;
  enabled?: boolean | null;
  visibility?: "visible" | "hidden" | null;
  api?: ProviderApiConfig | null;
  access?: ProviderAccessConfig | null;
  builtinModelIds?: readonly string[] | null;
  modelIds?: readonly string[] | null;
  modelOrder?: readonly string[] | null;
}
```

Provider top layer `enabled` is executing access blocks: disabled Provider does not enter Registry, fallback, selection or precise create. `visibility=hidden` only hid ordinary Settings/Selection; the complete and enabled hidden Provider is still available for use by internal products with the exact ID. The provider does not save `selectable`.

`group` is a simple, explicit fact of Provider product organization, not an execution of capability, access type or visible alternative:

```text
standard-builtin
└─ PixCode The user interface is simple and easy to use. Provider
   └─ Participation“Added Provider”Candidates and the general providerOrder

standard-personal
└─ The user creates from zero Personal-only Provider
   └─ Participation in the Common providerOrder

zai-family / account-provider-family
└─ Fixed to correspond account Family products Provider
   ├─ Not participating in the ordinary Provider Drag and drop
   └─ Settings UI Not provided Provider enable/Operation shutdown
```

Renderer no longer uses the Provider ID white list, Access type or Endpoint inference grouping. PixCode Built-in Root Declaration must explicitly provide a non-Personal group; Personal-only Provider fixed to `standard-personal`; Account/Personal Overlay has no right to change existing Provider groupings. Provider no longer saves the additional `builtin` boolean; the complete `group` has been expressed simultaneously as a common Built-in, Personal-only and two Family accounts. `visibility` continue independent expression is available to ordinary users, and `enabled` continue independent expression can be executed.

The default external Built-in Provider is `enabled=false`. When the user adds it from the Provider Selection menu, they immediately create Personal Overlay and write `enabled=true`. Built-in only means that it is maintained by PixCode, not that you are using a PixCode account, but that you already have a credential or default.

The first is that the `enabledModelIds` is not used. The provider maintains only the model members in order, and the model is activated by the Model Config.

## 4. Model members with Built-in-wins

```text
builtinModelIds
└─ PixCode/Account Built-in Members

modelIds
└─ Users owned Personal Members
```

The members of the group are made up of only two members. Builtin retains only one Built-in member when it is associated with Personal and ID; the single array retains the first appearance repeatedly. When read, the certainty ignores the repeating afterword, does not create a conflict DTO, nor blocks the Built-in model. Normal UI prohibits create duplication; save automatically standardizes duplication and disabled members when relevant Provider.

delete Built-in Model Not allowed, list not display delete button Personal Model can be deleted or modified ID. Provider ID cannot be changed under any circumstances; Provider Name/label can be changed and trim size is the only non-sensitive type.

## 5. Model Config `enabled`

```ts
interface ModelConfig {
  enabled?: boolean | null;
  properties?: ModelPropertiesConfig | null;
  optionSpecs?: ModelOptionSpecsConfig | null;
  reasoningMapping?: Readonly<Record<string, ReasoningParameters>> | null;
  requiresMfjsToolSchema?: boolean | null;
}
```

The model no longer has an independent `visibility`. The only semantics of `enabled` are the model execution blocks:

```text
Effective Provider enabled
AND Provider complete
AND The model is Effective Provider Members
AND Effective Model Config enabled
AND Model Config complete
        |
        v
Executable ModelThe entrance Registry)
        |
        + Provider visibility=visible
        v
Selectable ModelGo to the normal selector
```

disabled model remains in Settings, retaining configuration and ordering, but cannot test, fallback, accurately create or be bypassed by any internal task. The unchanged Model that has been created is not affected by the configurationrefresh; the subsequent create complies with the new state.

The built-in General Rule must provide the full default `enabled=true`. The official release can be set to `enabled=false` with a more specific and more reliable Built-in Rule. Personal Rule is always covered after Built-in Rules, and users can clearly restore and delete the Personal `enabled` leaf and re-inherit the Built-in.

In the normal new Personal Model, members, sequences and exclusive Rule `enabled=true` save atoms. This means that the user's new model immediately expresses a clearenable intent, while the user's handwritten, unproduced member of the exclusive Rule is still resolved in a built-in full-frame format.

## 6. Provider/Model exclusive rule and general match rule

```ts
type ModelConfigRule =
  | {
      type: "provider-model";
      providerId: string;
      modelId: string;
      config: ModelConfig;
    }
  | {
      type: "match";
      providerMatch?: string;
      modelMatch: string;
      apiMatch?: string;
      baseURLMatch?: string;
      config: ModelConfig;
    };
```

`provider-model` can be either Built-in or Personal Source:Built-in with its declaration of an exact Provider/Model combination; Personal uses it to carry the settings page for the exact coverage of Built-in or Personal Model. The following rules are used to determine the user lifecycle:

- When switching enabled, edit Properties/Options/Reasoning create or update;
- Personal Model moves atoms with members and sequence when renamed;
- Delete when Personal Model delete;
- Delete the entire exclusive rule of the Provider when deleting the Provider Personal Overlay;
- Restore the last covered field, then empty Rule delete.

`match` can be either Built-in or Personal Source for a set of targets. Provider/Model delete, rename, and debug do not automatically overwrite or delete any Match Rule, nor modify any Built-in exclusive Rule. The exclusive Rule uses structured IDs, without the exact routine expression of the string, and does not introduce the ambiguous `exclusive` boolean.

Rules continue to use matcher and can be set to the minimum of full conditions by model, provider, API or standardised baseURL real difference selection.

## 7. Model and Provider order

The basic order of the model is fixed in three parts:

```text
Not found modelOrder of Built-in Model
                  +
modelOrder All members still active
                  +
Not found modelOrder of Personal Model
```

Therefore, the new online configuration release but the Built-in Model default that users have not yet sorted is at the forefront. Normal UI new Personal Model will localize all current valid members to `modelOrder`, so the unordered Personal array only handwrites or exception inputs the user.

The first is that the user can save the data.

1. Keep current active members;
2. delete stale with repeat ID, and retain it repeatedly for the first time;
3. Add all missing members;
4. I'm not sure what I'm going to do. `modelOrder`

Disabled models are still in the Settings order; Selection filters keep the rest of the model in relative order.

Providers use the Personal top layer `providerOrder`, and no longer rely on the trick of inserting the order into Map. It uses the same unordered builts built-in in the previous, explicitly in the unordered personal in the back; each new or ordered one materializes the current complete ordinary provider order. PixCode/account provider Family maintains a fixed product organization and is not involved in regular Provider drag.

The personal persistence outdoor target is:

```ts
interface PersonalProviderConfigFile {
  schemaVersion: 1;
  providerOrder?: readonly string[];
  providers: Record<string, PersonalProviderConfig>;
  modelConfigRules: readonly PersonalModelConfigRule[];
}
```

`providerOrder` is a collection of semantics owned by Personal Source, which is not involved in Provider field Overlay. PixCode Built-in Provider Basic sequence Continues from the Declaration sequence of the Provider Map in Release; Account does not provide sequence. Current branch unreleased, existing meaning obscure `models` storagefield is directly renamed `modelConfigRules`, without adding migration to the development of the intermediate format; Legacy importer output final field.

## 8. Settings: Provider Add, Enable and Delete

The fixed order in the Provider navigation is: PixCode/account provider Account Family is at the top; the `standard-builtin` Provider list is located after the operation. Both operations are not involved in `providerOrder` or drag. `standard-personal`

```text
Added Provider
└─ Candidates = visible + group=standard-builtin - Personal Provider Map keys
   └─ Create immediately after clicking Personal Overlay(enabled=true)and enter edit

createcustomprovider
└─ The only and irreversible providerId The only label
   └─ Create immediately group=standard-personal,enabled=true of Personal-only Provider
      ├─ access.type=api
      ├─ Not pre-filled api.type,baseURL or model
      └─ The first step is to get into complete customedit and no longer need a second time.“create”
```

The fact that the authorization that the server has added is only the existence of the provider ID on the Personal Provider Config Map. It is not related to API Key, enabled, executable, selectable. Provider enabled is a separate switch in the configuration page: disabled remains in the configuration area; only delete Personal Overlay will re-enter the candidate added.

The domain semantics of the UI delete Provider deleting is always delete Personal Overlay:

```text
standard-builtin
└─ delete Personal Overlay + The Provider of Personal Exclusive Rules
   └─ Effective Provider Back to the drawing board Built-inRe-entry“Added Provider”Candidates

standard-personal
└─ delete Personal Overlay + The Provider of Personal Exclusive Rules
   └─ Natural disappearance due to lack of other definitions

zai-family / account-provider-family
└─ delete Personal Overlay + The Provider of Personal Exclusive Rules
   └─ Effective Provider Back to the drawing board Built-in/Account State, continue to remain fixed Family Regional
```

The system never deletes PixCode Built-in Config. The General Personal Match Rules do not follow the Provider delete. Family does not enter the standard plugin add provider plugin candidate, nor does the UI provide Provider enabled switches; the bottom field is still available for Built-in/Account installation, and the user manual configuration modification special state is not included in the product warranty of the Settings UI.

Host Settings contracts provide at least the following authoritative results:

```text
ProviderSettingsView
├─ revision
├─ addableProviders[]
│  └─ visible + group=standard-builtin + Not yet Personal Overlay
├─ providerOrder[]
└─ providers[]
   ├─ providerId / group / label
   ├─ effectiveBuiltinConfig / personalConfig / effectiveConfig
   ├─ enabled / issues / executable
   └─ models[]
      ├─ modelId / builtin
      ├─ effectiveBuiltinConfig / personalExactConfig / effectiveConfig
      └─ enabled / issues / executable / selectable
```

No more returning `isPixCodeBuiltin`, `canReorder`, DTO of member conflict or naming the Provider executable as selectable. Renderer is configured according to `group` organization, but the candidate, sequence, member source and all derivative states are generated by Host.

Host Mutation must cover the following areas of operation, specific function names may be code-style, but not mergesemantics:

- `addBuiltinProvider(providerId)`: create a Personal Overlay of `enabled=true` and materialize the entire `providerOrder`;
- `createPersonalProvider({ providerId, label })`: immediately after validation status create a blank API Provider, and materialize the order;
- `savePersonalProvider(providerId, sparseConfig)`: save label/enabled/API/Access and other overlay without modifying ID;
- `deletePersonalProvider(providerId)`: delete Personal Overlay with the Provider's Personal Exclusive Rules;
- `reorderProviders(completeProviderOrder)`;
- `addPersonalModel`, `renamePersonalModel`, `deletePersonalModel`, `reorderModels`;
- `savePersonalModelConfig` with a restoredefault according to the leaves;
- `previewPersonalModelRename`: First move exclusive Rule, then parse the new Built-in default;
- `testModel`: Save and refresh and execute through the official Registry/ModelFactory.

All Mutation success responses must correspond to the same revision that has been persisted and observed by the Registry. Local and remote use the same service contract, but service instances are targeted to the Environment Host.

## 9. Settings: Model edit

The modelist uses a compact information bar, no longer renders the editable Model ID input box in the list, and does not display the Built-in/Personal source tag for the time being. The source is still provided by the Host DTO's explicit `builtin` for deletepermission and domain operations; Renderer does not use ID white listing or Preset/Catalog inference.

The model line directly displays the Model ID, the necessary summary, Effective enabled state, test, edit pen and delete operations. edit pencil continuum exhibit; deletecontinue exhibit in Personal Model, Builtin Model does not display delete Enable the displaycurrent Effective state control, but list does not emphasize that it comes from Built-in default or Personal coverage.

When the Provider can edit, all Effective Built-in/Personal Model members can be sorted; Builtin Model only does not allow delete, and cannot drag the current thread along the Personal Model only. The sorted model will use the entire row as a drag-activation area, no longer displaying independent drag blocks; the controls in the row such as edit, delete, activate, test must be excluded from the drag-activation range. The pointers move thresholds are used to distinguish between ordinary clicks and drag, touch screens need to avoid collisions with list rolling, and keyboards still need to provide equivalent ranking capability. The normal clickmodel line does not open editors, nor does it produce configuration operations; only the outwardly displayed edit pen enters the Model editor.

The modeledit page allows you to edit the entire Model Config field set, but persistence always forms a rare Personal Rule, only writing the pages that the user explicitly modifies or removes:

- `enabled`;
- context/max output;
- input/output format;
- tool call, structured output, native web search, MCS;
- Option specs and reasoning mapping;
- The request code field that allows Personal to be covered has been confirmed;
- `requiresMfjsToolSchema` is placed last.

Modeleditors must distinguish between the following facts, and cannot assume that each field has a Built-in default value:

```text
No, not at all. Personal The leaves + Upstream value
└─ inheritance of the value

No, not at all. Personal The leaves + Upstream is not valid
└─ Unsettings; not displayed“defaultclose”or fictitious nulls

The existence Personal The leaves
└─ Clearly Covered by Users

Personal Clearly clearfield when allowed
└─ Clearly clear upstream
```

The field controls follow the following unified visual semantics:

| state                                          | Visual and interactive                                                                                                                                                |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Upstream values, Personal not covered          | display true Effective result, but with low emphasis on text, filling or drawing; no restore operation                                                                |
| Uploads are not valid, Personal is not covered | display neutral short horizontal or non-settings closed placeholder, not disguised as closed or empty default value                                                   |
| Personal clear coverage                        | Using normal control emphasis; providing low interference with the withdrawal icon, the desktop display when hover/focus, and the touch screen end remains detectable |
| Personal Clear                                 | display Clear unsettings/clear state; not to be confused with Personal leaf litter without a leaf litter                                                              |
| validationerror                                | Using standard error text and semantics colors, not mixed with inherited/covered visual weakness                                                                      |

Text and numeric values are displayed as a placeholder when there is a heritable value, not replicated in Personal; display is not settings when there is no upstream value. The clean personal input restore inherits the field, which does allow for narrow, clear clearance operations when explicitly clear. Listing continues using existing Select language: display Effective result when loaded; differentiates between the menu of the string inheriting the existing value string to keep the string unsettings explicitly cleared of string (field permitted) and explicit listing values, but not stacked in the trigger.

The `enabled` used a compact Switch. Input/Output Format, and tool call, structured output, native web search, MCS, and other capabilities such as Boolean, use Toggle Chip/Selectable Tag:Outline Button, which is coordinated with existing Modality controls, and includes a set of slips and short tags, which can be switched to a row of switches instead of switches. Succeeds the opening using the low-emphasis option Tag, explicitly opening using the normal-emphasis option Tag; succeeds the close using the low-emphasis and normal drawing sides respectively; upstream uses neutral short lines with no value. The selected state uses a short line for the column, unsettings are used, and the Personal coverage also has a revoked entry point and accessible name, so the state cannot be distinguished by color alone. Text, etc. to lock facts continue using existing lock icons and disablesemantics. PDF/Audio is not currently displayed, but it is not related to edit.

Option Specs and Reasoning Mapping are advanced configurations that use multiple independent, high-light or at least as wide-width fonts and automatically formatable JSON text editors, without developing a complete `optionSpecs` editor, template, step-by-step Mapping or visualized Builder. The first edition includes at least:

```text
Reasoning Level Option Spec JSON
└─ Direct coverage optionSpecs.reasoningLevel

Max Output Tokens Option Spec JSON
└─ Direct coverage optionSpecs.maxOutputTokens

Reasoning Mapping JSON
└─ It's a direct coverage of the whole reasoningMapping
```

Each editor corresponds to a separate configuration slot; the editor provides JSON to directly replace the upstream value of the slot, and the empty Personal editor represents delete the slot covering and retrieving it. The `optionSpecs` outer layer in a personal file can only contain the subfield covered, but the individual editor no longer performs more subtle overlay within the personal file; `reasoningMapping` cannot be implemented by key merge in the UI either. Effective JSON in each slot can't be copied first and saved as Personal by reading previews, folding zones, or page tabs. A strict Schema validation of JSON and corresponding slots before save, where the error is located as far as possible in a row or fieldpath.

Page must not have a remarkable restoredefault button next to each field. Restore Succession through blank input, Select's succession/unsettings items, Toggle Chip's low interference cancellation of entry points or JSON Personal content.

All of the above controls must replicate `DESIGN.md` and the size, angle, focus, menu and semantics Token of existing components. Hard-coded light/dark values or only transparent guessing themes are prohibited; at least cover PixCode Light, PixCode Dark, Keyboard Focus, Hover, disable, error and no Hover state on the touchscreen. The interface uses `text-ui-*` font levels, Model ID and JSON fonts, and long Chinese text and narrow screen allowing reasonable switching.

Model editcontinue uses dialog, not switching to the right-hand side of the details or settings page. With the existing `max-w-xl` space inadequate, Desktop will expand the dialog file to use the existing size level near `max-w-2xl` as a starting point, rather than extending it into a horizontal workbench or a hyper-wide dialog near the full screen. The field growth is mainly carried out through vertical partitions; dialog width needs to be maintained in coordination, header and footer fixed, with only one content scrolling area in the middle, avoiding the multi-page scrolling of the dialog with the JSON editor. Narrow screen and Mobile use a wide range of available security within the safe range, but without changing field, inheritance and savesemantics. The actual width can be modulated within existing size levels, and the field that Hide has requested to open cannot be used to maintain the old size.

Model edit dialog explicitly uses manual save, which is a borderline exception to the automatic save mindset of the settings page. When opendialoging, create a local draft based on current Host View and revision; modify Model ID, Properties, Option Specs, Reasoning Mapping, etc. fields only update the draft, without field persistence, or trigger Registry refresh. The operation of single fields in the list, such as shutdown, sort, delete, continue their respective instantaneous, atom saving, and are not included in the dialog Draft.

```text
Host View @ R1
      |
      v
opendialog -> Local Model Draft @ R1
                 |
                 +--> editfield --------> Just modify it. Draft
                 |
                 +--> cancel / X / Esc ---> I'm going to throw it away. DraftNot writing configuration
                 |
                 `--> save
                        |
                        +--> Full validation failure ----> Keeping dialogue with DraftShow the error
                        |
                        `--> One atom Host Mutation
                                  |
                                  v
                          Persist + Registry @ R2
                                  |
                                  v
                              closedialog
```

The save button cannot be triggered again when the Draft is invalid or is being submitted. The rare Personal configuration expressed in the entire Draft must be saved once and validation must be submitted; the members required to modify the Model ID, the order and the exclusive Rule migration are also at the same atomic Mutation. Only the Host confirmpersistenceresult has been observed by the Registry before closedialog; savefailure keeps the user input and cannot be returned to field-by-field automatic save.

When modifying Personal Model ID, the model must first move the `provider-model` exclusive Rule in the preview semantics, then re-parallel the Built-in Rules using the new ID, Effective API and Endpoint, and finally superimpose the original Personal scarcity value. This will inherit the default update, and the user's specified value will remain the same.

## 10. Built-in configuration

Providers are ranked by product source: Direct API with account/subscription/Off-Peak in front and external mainstream providers in the back. The default external Built-in Provider `group=standard-builtin`, `enabled=false`, `visibility=visible`, provides protocols, endpoints, access templates and recommended members; Personal Config fills in the actual accessmaterials.

PixCode/account provider retains two distinct API Key product identities:

```text
Family API Key Provider
├─ account:pixcode-api-key       -> group=zai-family
└─ account:pixcode-api-key  -> group=account-provider-family
   └─ The account plan is fixed with the account plan Family UI management

It's normal. API Provider
├─ zai-api           -> group=standard-builtin
└─ account-provider-api      -> group=standard-builtin
   └─ From“Added Provider”Log in and fill in independently API Key
```

The two groups of providers, even if the endpoint, API Schema and recommended model are the same, have different provider id, personal overlay, enabled, API Key, model members and rankings. They cannot share or silently copy credentials. Repeat static model factscontinue to repeat matcher of Model Rules; no ID specification may be added to the four providers in Runtime/Adapter.

The `builtin:` forecast for the existingaccount provider ID is changed to `account:` once and for all to align physical identity with product semantics:

```text
builtin:pixcode-*       -> account:pixcode-*
builtin:account-provider-*  -> account:pixcode-*
builtin:offpeak-idle-plan
                    -> account:pixcode-offpeak-idle-plan
                     + account:pixcode-offpeak-idle-plan
```

Current branches are unreleased, do not retain the old ID alias, dual-read or persistence migration; test, Family Spec, ModelSelection fixture and exact Provider constants must be switched atoms.

Off-Peak is no longer using an execution-time dynamic to follow the Family account's shared Provider, but is broken down into two complete Providers:

```text
account:pixcode-offpeak-idle-plan
├─ group=zai-family
├─ visibility=hidden
└─ access.executionProtocol=off-peak

account:pixcode-offpeak-idle-plan
├─ group=account-provider-family
├─ visibility=hidden
└─ access.executionProtocol=off-peak
```

Account Built-in Overlay Only enabled matching Off-Peak Provider based on current structured Family/Coding Plan connection, another obvious `enabled=false`. Off-Peak createentry points are given to the current Family to match the exact Provider; no Family sharing Provider exists to replace the Family during the request period. Savetaskcontinue holds the original `ModelSelection`: After the user switches Family, the old Family Provider disabled, the task is retained but cannot be rescheduled; restore after the connection is reset and activated. The system must not move the saved task silently to another Family, nor must it make ModelSelection an alternative to it.

Model Rules maintain a single, ordered array:

```text
The whole conservative bottom
      |
      v
Model family A
├─ Just model match The public facts
├─ model + API Specialised
├─ provider + model Specialised
└─ What is needed? Endpoint Specialised
      |
      v
Model family B...
```

The same model family's rules are placed continuously. Runtime, Adapter, UI, and other factors that are not established by the model ID, provider ID or URL are not specified. Current warehouse configuration only performs lightly correct checks: all Built-in members can parse into a complete Model Config and check whether MCS, Native Web Search, Media Formats, Reasoning, MFJS are accepted by Rules; do not restore strict history controls.

## 11. Access and Adapter boundaries

The following facts are true for Provider Access:

```text
access.executionProtocol = "off-peak"
```

Access to the official version request security validation is also provided by Provider Access, and the Adapter ultimately executes the HTTP transport boundary (specific field and implementation are maintained only in the official version). It does not enter Model properties, is not determined by modelId, and does not replace API Key authentication.

Compatible judgment:

- OpenAI-compatible reasoning relies on canonical history with SDK native coding, and deletes PixCode special playback;
- GitHub Copilot `omitMaxOutputTokens` delete;
- Snowflake Cortex current does not support and deletes `maxOutputTokensRequestField`;
- The official version request security validation and the Off-Peak failure/execution protocol are transferred from Model Config to Access; this round does not reconfigure the Off-Peak string error;
- `requiresMfjsToolSchema` is left in Model Config; when enabled to project Tool JSON Schema, project failure directly;
- DeepSeek Anthropic unified canonical replay, not synthetic empty thinking;
- PixCode text/tool signature patch that does not enter the current baseline is not compatible; support must be authenticated and the code must be re-used to play whatever it receives.

## 12. Client Config boundaries

PixCode Built-in Provider Config and Built-in Model Config Rules are released as an atomic `pixcodeBuiltin` release. The content of the warehouse/installation package is at the bottom of the drag-and-drop and fail times; each Environment uses its own Active/LKG and Registry. Remote workspace is pulled, parsed and returned to configuration by Remote Host, and Renderer does not use Local Host configuration as a remote fact.

The Todo only requires a complete round-trip of the existing minimum link along the new field of Todo 18, not to unify all `/client/configs` consumers.

## 13. Implemented in order

1. Tests are conducted to establish five Source Schema, Provider `group`, Personal Rule union, Provider/Model integrity and ranking tests.
2. Adjust the Config/Protocol/Repository type and delete the `enabledModelIds` candidate and Model visibility;
3. The `provider-model` exclusive Rule lifecycle and the normal `match` Rule isolation are achieved.
4. Model enabled, three Model/Provider orders, buildtin-wins and save standardization;
5. Organize the Provider and Rules sequence of `pixcode-builtin.json`, switch the `account:` ID one-time, split the Family/Ordinary PixCode/account provider API Provider and the dual Off-Peak Provider, and complement the modeldefault enabled with the official discontinuation;
6. migration official versionrequest security validation with Off-Peak execution protocol to Access, cleanup has decided to delete Adapter Compatibility;
7. Reconstruct Settings Facade, Mutation and UI, unify local/remote host authority sources;
8. delete Preset/Catalog source inference, old order trick, deadfield, dead helper and outdated test;
9. The end result is that the fact-by-fact sync of the Todo is done to the Design Tree, Feature Graph and the superseded old documentation.
10. Perform single checks, type checks, Lint, format checks and affected E 2 E, submit Conventional Commit.

## 14. Test plan

### Config and Resolver

- The permit/reject matrix of the five Source Schemas;
- PixCode Built-in `group` is mandatory and cannot be configured for `standard-personal`; Personal-only fixed `standard-personal`, overlay cannot be configured;
- The following are the four groups of complete and mutually exclusive built-in, personal-only, pixcode family, account provider family:
- Two Off-Peak Providers are currently inter-enable by Account Overlay as per Current Family;
- Personal prohibits writing `builtinModelIds` and preventing normal save Built-in from repeating `modelIds`;
- Built-in-wins when Built-in/Personal is with ID, the single array is retained repeatedly for the first time;
- Built-in default of Model `enabled`, official characterization, Personal backup coverage, restoredefault with JSON round-trip;
- `provider-model` exclusive Rule and `match` general Rule sequence, delete, rename and empty Rule cleanup;
- Provider/Model enabled, integrity and Provider visibility form the formula for executable/selectable.

### Ranking and lifecycle

- Model/Provider three-step order;
- The new Built-in automatically falls into the Unordered Built-in section;
- The new Personal Atom Update member, order and `enabled=true` exclusive rule;
- Save, complete, delete, and repeat the missing, and delete the stale.
- Personal Model rename/delete Atom update members, order and exclusive rule;
- Provider deletedelete Overlay and exclusive Rules, without modifying the General Match Rules;
- disabled Members are saved in Settings, excluded from Selection/Registry.

### Settings and cross-environment

- The user has added the user only by Personal Map membership; Provider disable does not return to add candidates, and delete to return to candidates;
- Add Built-in and create Personal-only to be immediately effective and write `enabled=true`;
- The normal candidates are from `group=standard-builtin` only; two Family non-ID dependent white list filters;
- Two Family are not involved in the normal sequencing, and the UI does not provide Provider enabled switches; after deleting Personal Overlay, they remain in the fixed Family area;
- When creating custom Provider, do not guess API Schema,Endpoint or model; immediately after identity confirmation create incomplete Provider;
- Family API Key is separated from the Personal Config, credential, enabled and sequential of the ordinary PixCode/account provider API Provider.
- `account:` Provider ID Full chain atom switching and unused alias;
- After switching Family, the old Family Off-Peak task is retained but not scheduled, and restore back to the previous one; silent migration ModelSelection is not allowed;
- Built-in Model No delete button, Provider ID all read only, label only;
- Effective placeholder, clear coverage and restoredefault; hidefield intact;
- Upstream is default, upstream is non-default, Personal coverage and explicit clear are not confused.
- Model enabled using Switch, capability Boolean using existing style Toggle Chip/Selectable Tag; selected, unsettings and Personal coverage with non-pure color clues;
- `optionSpecs.reasoningLevel`, `optionSpecs.maxOutputTokens` and `reasoningMapping` use separate formatted Personal JSON editors and read-only Effective previews; each editor directly replaces its own slot, not continuous overlay or key merge within the editor;
- Model edit uses a large file dialog instead of a right-handed coordinate of the details/secondary page; the desktop does not have a super-wide layout, fixed Header/Footer, only the middle content area rolls, and Mobile uses a secure viewfinder range;
- Model edit dialog uses local Draft and manual save; fieldedit cannot pre-write the configuration, cancel/X/Esc does not produce Mutation, save only initiates an atomic Mutation once, and closes the persistence result after being observed by the Registry; retains the Draft and dialog when failing;
- The Model line's start, order and delete are still instant atomic operations, not mixed with the dialog Draft;
- The Model cannot be rendered in the Model ID input box or source tag, and the external test, edit, activate and personal delete operations are retained.
- Normal click Model does not openedit; edit is entered only by pen; drag line does not trigger the inline button error, and support pointer thresholds, touchscreen scrolling and keyboard equalization operations;
- Provider fixed operations, Model list and complete Model editor covering PixCode Light/PixCode Dark, Desktop and Mobile layout and Chinese;
- Modify the Model ID by moving Personal Exclusive Rule and refresh the Built-in Preview.
- Local workspace uses Local Host, remote workspace uses Remote Host; renderer does not do local root analysis.

### Adapter and regression

- The official version request security validation and the Off-Peak according to Access routing, Model Config no longer appears in the corresponding field;
- delete Copilot/Snowflake/No Runtime fallback after the old OpenAI replay;
- MFJS starts, closes and converts failures;
- DeepSeek A/B real requestresult forms a replicable fixture and then decides to keep the field;
- The most common requests, Compact, Memory, Child Agent, Off-Peak all use only Active Model/Registry.

## 15. Finished definition

- Design Tree, overview, Feature Graph, and implementation are consistent, with `enabledModelIds`, Model visibility, or conflict DTOs no longer appearing as target designs;
- Provider only management members with order, Model Config `enabled` is the only model to execute access;
- Built-in General Rule gives a complete default, and the official can disable the old model by default via the specific Rule;
- The single modeledit of the settings page falls entirely into the structured Personal exclusive Rule; the general Match Rule is not guessing by lifecycle operation;
- Provider enabled and Provider delete are not confused semantics.
- Built-in configuration covers the current known static model/API hardcode, without creating a new Runtime second fact;
- Access product protocol and Model request compatible are correctly assigned, and the delete item has been ruled out;
- `pnpm typecheck`, `pnpm lint`, related monometry, format check and affected E 2 E passed;
- The first is the Conventional Commit submit.
