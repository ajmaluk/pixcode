# Provider settings page

> State: Current Effective Design
>
> Recently updated: 2026-09-08

The Provider settings page edits Personal Config and interacts with the Config,Registry of the target environment via the Provider Settings Service in Host. The page is saved automatically: the input process retains the localdraft, and once the editing action is completed, the personal provider draft is submitted; the host confirms the success of the page after the persistence and refresh of the Registry.

```text
Renderer Draft
      |
      | Edit action completed
      v
Provider Settings Service
      |
      | The Atomic Energy Commission Personal Config
      v
Provider Config Service
      |
      | invalidation + refresh
      v
Provider Registry
      |
      | Back to the latest Settings View
      v
Renderer displaysavesuccess
```

The settings page does not read the physical configuration file, nor does it perform overlay, integrity validation or Registry member judgments in the Renderer. The remotesettings page calls the same Service as the target Environment; Desktop does not consider the native Provider configuration to be remote fact.

## Automated saving

### The account plan failed and the connection switched to (Todo 93)

2026-09-08 Resolution: A prompt with the same account, with the complete connection from available/pending to explicitly unavailable, and a switch to the specific plan key button; only after user click, revalidation and conditionwritesuccess can the actual connection be changed. Unknown incorrectly deactivated, and again deactivated after restore is a new event. The first time the boot/switch identity is based on the baseline only, not on the state of the different plan; the manual selection of the unopened personal plan does not automatically bounce back. Preserving initial and old connection migration protection from first-time non-selection.

Observation records are maintained only in root memory, not in the newpersistencefield/migration. AccountProviderState.connectionKey is a summary of the same round of account status as the full connection, and is for observation only, not for Config Overlay. The settings page manual selection remains the same with the original saveentry point, Start connectionentry point filtering and Provider visibility, without bypassing the model execution block. For details, see [Todo93](../../steps/todo-93-account-plan-loss-manual-switch.md), the old recommendation failed and test boundaries. It replaces the automatic switching resolution of Todo 88 R 06; current is only achieved after clicking and re-verifying conditionwrite.

### The final decision was made by the government of the country. 90 92

2026-09-08 has been implemented and received by Pro jointly by this section; evidence is provided by Todo 90 / 92 record, which is referenced in this section when describing conflicts with the context history of the restoredefault array and focus boundary.

- Save/cancel the synchronized switch, and the display name is changed to the Intelligent Configuration Note. Explanation: The model ID allows for individual modifications based on the automatic matching recommended configuration. Oh, my God.
- Open: matched by model ID and inherited recommended configuration, allowing personal coverage; close: fill in the current valid draft in full, all configurations are required, no longer matched by ID or supplemented by recommendation, no display of personal coverage style.
- Restart the model configuration coverage, recommended by current ID restore; subsequent new edits remain. All switches are draft-only, save in effect, cancel abandon, and do not change ID/activation/member attribution. The existing mode field is retained, not new migration.
- The border is only expressed as uncovered/covered, with neutral/lightly emphasized colored border; save reopen the reserved source tag. The values, models, capabilities, MFJS are independent; all level boxes are highlighted when changing the level name, number, order, and Mapping is highlighted separately. The outer container is not bright.
- Hover shares a slight background change with Focus, no edge changes, no additional focus outlines; option open/close bottom colors and keyboard focuses are still recognizable. Only modify the modeleditor, not the overall change in shared base components.
- MFJS uses the same button style as capabilityoption, with no icons, no pre-set selection boxes; completely deletes the iconless array to render the visual branch of the selection boxes array, retaining accessible semantics.
- Keep the external logic container and the level/Mapping internal editing area, remove the repeated logic settings; and keep the headings and containers in the advanced settings. There is no custom font, no group-level or universal restoredefault button.

The implementation and acceptance of [Todo90](../../steps/todo-90-model-add-edit-shared-recommended-draft.md) and [Todo92](../../steps/todo-92-model-smart-config-and-override-feedback.md) respectively.

To achieve attribution: Add/edit shared editdraft hook; the source tag of the personal field belongs to the edit intent, not the entire form validationresult. Host returns the recommended baseline, and the UI only projects uncovered controls to the baseline, not making rule matches itself. Fixed mode stop recommendation request;Host writecheck completeness, running the analysis using its full personal configuration only (enabled, still handled by independent activation rule), cannot be borrowed from Built-in add-ons).

### The first is to write with edittransaction. 89

The internal/account provider may not have a Personal Provider record. Smaller coverage is required by Config Service when modifying members or orders; editmodelconfiguration does not require or create additional Provider record. Member source unified from the same snapshot as Facade, and cannot be changed using an executable Registry or static list. Newmodel maintains the relative order of existing members and adds new members. After deleting the Personal-only Provider, save is not delayed until you create it again.

The model activates the independent leaf update, reads the latest personal configuration in the atom transaction, only changes enabled, retains the configuration mode and the rest of the field. Provider expressions are submitted only by edited configuration items, and fields such as untouched headers are retained; no edit cannot triggersave.

Fix the original model, draft and revision of the current edit when modeldialogopen is used. External View update does not cover this draft, save still checkversion; conflict or failure retains input, cancels and reopens until the latest value is loaded. Incomplete configuration models still provide edit repair and activate entry points; individual members can be deleted, and successor members cannot be deleted or renamed. The validation of the integrity of the registry remains unchanged.

Model members and configuration directly display the returned View Host, no longer maintaining a copy of the complete table roll back when an add/delete failure occurs; drag-only retains the already optimistic order. Add dialog waiting for actual save to complete until closure, failure retry in the original draft; explicit dialog does not provide notification retry operation of the detachment from the draft. The account is shared with the standard provider details and the same modelwrite feedback group. When the Start Plan snapshotconfirm is available, the temporary blank state of the quota/plan card requery cannot unload the modeledit zone; it does not allow the unobtained Start Plan display model, nor does it modify the authorization query cache, switch the plan or execute access blocks.

Text input only changes Draft within the component during the editing process. Continuous 1200 ms automatically submits when no new input is made; the input box loses focus; users press Enter, or immediately submit a Personal Provider Draft update when switching to another Provider. Selection box, switch and drag submit immediately after the operation is completed.

```text
input characters
├─ updatelocal Draft
└─ 1200ms No new input -> Automated saving

Lost focus / Enter / Changing Provider
├─ Provider field: save Personal Provider Draft
└─ Model field:save the model Personal Exact Draft

selection API Format / Changing Enabled / The drag is over
└─ Save the operation immediately Personal Draft
```

The text idle-trigger only saves one save of the current Provider Draft; each time a new input is canceled on a timer, the continuous input saves only the final value. Defocus, Enter and Switch Provider will cancel the timer and flush it immediately. Automatic save cannot create a second accepted queue; expired response continues to be isolated by the Provider Draft revision.

The new and editmodel IDs use the same 1200 ms idle-trigger to tune in `resolveModelConfig()`. This method only solves `inheritedConfig/effectiveConfig/issues` by current Provider and unsaved rare Model Draft, without persistence, without changing Registry revision. Instant flush: Enter or explicit save; save button waiting for current resolution to be submitted in the same operation.

Recommended settings matched for this model, no longer called the loaded model default configuration. This is a text-only adjustment of the prompt, without changing the analysis, prompt time or save behavior.

Save only the Personal Draft that is associated with the operation, instead of the pagecurrent collection when Repository snapshot: Provider field only writes Provider Config; Model field only writes the model's `type="provider-model"` exclusive Rule. New Personal Model Atomwrite `modelIds` members, complete `modelOrder` exclusive to the original `enabled=true` Rule; delete, rename and sort using their respective domain atom operations. No ordinary save will override or replace other Model Rules from the same Provider, nor will it reverse-copy Effective Config into Personal. A configuration item that is fully exposed submits a complete substitute value after being modified by the user; unmodified inheritance values are not materialised by single-loading or unrelated fieldsave. The Provider Settings Facade uses the same revision Effective Built-in and Personal to generate Settings View for input, and is configured by Personal Repository Atom Update configuration. The save method waits for the corresponding Registry refresh to return after completion, so the success response simultaneously states:

1. Personal Config has been persisted;
2. The current process Registry has already observed this version;
3. Settings View returned corresponds to the fact that this was submitted afterwards.

The settings page shows, locks or hides a field, but only the UI product decision, not the config Schema permission boundary. The official UI may not open the Account Access, Built-in Model ID, PDF/Audio, etc. fields, but Schema does not add the source validation that users must write to the plugin. The user manual edit Personal Config still uses the same overlay, structure and integrity rules; the business invalid but structured complete account connection is taken over by Request Auth or the service end requestfailure.

The model format Draft directly maintains `properties.input_format` / `properties.output_format`. The input page only shows locked text with editable Image, Video, PDF; Audio hide but must be kept as it was. The output page only shows locked text. Facade does not generate Personal Rule from the built-in baseline in reverse. Effective Config is built-in with the existing Personal Overlay authority Effective Config; Renderer only submits the user's actual modified logarithmic sheets, and the hidefield does not produce new coverage when not touched. The first is the [`../model/input-output-format.md`](../model/input-output-format.md).

View is available for read only `templateConfig?`, `effectiveBuiltinConfig?`, rare `personalConfig` and authoritative `effectiveConfig`; Template create Personal Provider does not counterfeit `effectiveBuiltinConfig`. Renderer only copies `personalConfig` as Personal Draft. The inheritance value can be used as a control display value, but only when the user touches a certain configuration item, the item is materialised into the Draft. Normal fields can be deleted by restoring the default default to the corresponding Personal field; the `enabled` switch in the modelist does not provide the default default default to the restoredefault operation, and the user saves the specified Personal Bul value each time the switch is made. Renderer does not call Effective → Personal diff, nor does it automatically combine members or calculate conflicts.

Page maintains incremental revision for each Provider Draft. Only when the response revision is consistent with the current Draft revision can the currentinput display be saved; the delay response to earlier requests cannot cover the new input, nor can the errorisplaysuccess. The Provider/Model/Member Writing of the same Provider is executed in the order in which it occurs; the rename is waiting for the old ID to be operated and the subsequent identity is changed; the delete is the termination of the operation; the connectiontest is waiting for the relevant save. External View update refreshes only unedited editfield, dirty field retains localinput; savefailure retains input and retryentry point.

## Save feedback

The Renderer continues to use the Draft revision to distinguish between localedit, on-demand saving and expired response, but does not display the `dirty` file to the user, nor does it retain another set of savings in the Provider content area. Save operation only projects a notification at the bottom of the window and replaces it with the same stable key:

```text
savingIt doesn't disappear automatically.
  |
  +-- success -> The same key The first is the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop" of the "Stop".
  |
  `-- failure -> The same key Replacement, extension and retry/close
```

The save button in the model dialog is still displayed during the request and Spinner is prohibited from repeated submission; this is the operating control state, not the second set of save feedback. Only after the corresponding revision can Host confirm save with success. The delay in response to earlier requests cannot cover current operations, and failure information cannot be expressed in color alone.

## Provider identity and name

`providerId` is an executable identity that cannot be changed after creation; `label` is a display name that can be edited. The two are no longer renamed. The following is a list of the current unused IDs that are missing when creating Personal-only Provider:

```text
new-provider
new-provider-2
new-provider-3
```

The name of the settings page is changed to Personal `label` Overlay. The blank label indicates restore inheritance; all Effective Provider labels must be unique after neglecting the size of the type, to avoid the identical entry point that cannot be distinguished from the settings page and model selection device. `providerId` continue to be empty, remove the end empty and the only one in the whole. The internal state and cross-process protocols use structured `ModelSelection`; the `provider/model` in Prompt CLI is just a human input shortcut at the Entry border.

The PixCode Built-in and Account Built-in Provider IDs are not renamed by the PixCode Built-in Provider Config management. They are still available with a built-in Config only to read `label` and brand information; `providerId` is always a back-up display of executable identity and unlabeled.

`visibility` is a product visibility fact of Provider Config, not a settings page controller. The Provider Settings Facade returns only the Provider of `visibility = "visible"`; the hidden Provider does not appear on the settings page, nor does the page provide the operation of switching this field. hide only affects product entry points, not Registry members, integrity validation or internal execution.

Model Config no longer has an independent `visibility`. The model is displayed in the standard selector by the Provider visibility, Model enabled and integrity; Settings still display disabled models, for users to edit or reenable.

## Provider group, new and delete

The settings page only shows the actual Provider; the template only appears on the right-hand side of the Template selection page:

```text
zai-family / account-provider-family
└─ Fixed Account Family Regional
   ├─ Start Plan
   ├─ Individual Coding Plan
   └─ Team Coding Plan

Provider Templates
└─ The top“Added Provider”Open the create baseline
   ├─ Z.AI API / account provider API
   ├─ DeepSeek / Moonshot / MiniMax
   └─ Other official templates

standard-personal
└─ The common has been created Personal Provider
```

Providers do not save additional `builtin` logos or top-level `enabled`, nor do they rely on Provider ID to infer white list subgroups. Template is not Provider, and `providerId` is not running.

The top level of the head action of the top operation is to replicate the Subagents settings page: refresh in front, using `outline + icon-md`; add the provider button in the back, using the `default + default` main operating button with the Plus icon; both align to the right and keep the `gap-2`. The navigation on the left side of the Provider is unchanged after clicking on the right side of the page. Selection pages directly consume the `ProviderSettingsView.providerTemplates` of the target host, display fixed height in release order, Template cards with up to two lines of names, without creating a catalog, search, ID sorting table or Renderer brand list. The page provides feedback, and after createsuccess, enters the new Provider details. The full name is displayed through Tooltip when the name is longer than two lines. `ProviderTemplatePicker`

The model string in the Provider details is a secondary create operation from the current Provider, using the `secondary + default` button with the Plus icon; the button is kept on the right side of the `mb-1` Q modelist string title line, and the title barrel container uses `4px`, keeping the distance from the list subject, and cannot be hung or covered by the list border.

The selection page has two instantly effective createentry points:

```text
Added Provider
└─ selection Provider Template
   └─ Create a new one every time Personal Provider Examples
      ├─ record templateId
      ├─ UI Currently Locale From Template nameMap The analysis label Seeds
      ├─ Host Create Atom Update is the only one to be generated providerId / label
      └─ Atomic writing Personal Config with providerOrder

createcustomprovider
└─ Create a non-reference immediately Template of Personal Provider
   ├─ Writing group=standard-personal,access.type=api-key
   │  └─ API Key Allowing temporary absenceAccess The field can't be missed
   ├─ I don't know. API type,Endpoint or model
   └─ Access to the full customdetails
```

`standard-personal` current only supports `api-key` Access. Renderer can only make a set of UI inferences based on the Effective `access.type` selection matching settings table, and not based on the Provider group. Template create and create blank uniquely call `createPersonalProvider({ templateId?, label?, initialConfig? })`; `initialConfig` is not allowed to carry `label`, to avoid past overloads. Template names are only used as create seeds; Personal `label` after creation is stable, editable, and does not change automatically with the interface language or template update. The Welcome API Key entry point also calls for the same atom-create operation, and cannot maintain a fixed `zai-api`/`account-provider-api` when running Provider or dedicated save interface.

An incomplete new Provider can appear in Settings View and display integrity issues, but will not enter the Registry. The structured draft of Personal-only Provider allows save: empty Base URL, empty API Key or empty model members should not block persistence; empty values should not be written as illegal fake URLs, but should be kept in the corresponding field missing. Host still does not execute the Provider logo under the official integrity rule. URLs with non-empty but format errors continue as a fielderrorreject, avoiding the inputerror error as a default default to the unconfigured URL.

Provider settings page does not provide general activation controls. Account plan eligibility is shown read `access.entitled`; the usual Personal Provider is expressed by its Personal Root Definition. Both can no longer be inferred from the Provider top layer `enabled`.

The release order of the Provider Template determines the default order of the menu to be added. In the past, the domestic model services such as Intel, Moonshot, MiniMax, DeepSeek, Alibaba Model Studio, Xiaomi were ranked among the overseas services like OpenAI, Anthropic, xAI, and so on; renderers no longer have a separate menu-specific ranking.

Provider navigation, details, template selection pages and account details read the structured `logo` reference of Provider Config, which is mapped to the packaging material by the UI resource analyzer. Missing, unknown key or resource loading failure are returned to the General Package icon; Renderer does not deduce the brand name of the Provider ID. The company is currently offering a new logo for the new Custom Provider. `logo.key + Current actual topics`

delete the Personal Provider root definition and its Personal `provider-model` Rules when the Common Provider is deleted; Template is not affected and new instances can be created again later. Account Family Provider does not provide deleteentry points, accountstate is updated by Account Overlay. The General Personal `match` Rules do not follow the Provider delete.

## Modellist and edit

The modelist takes care of browsing, activating, testing, editing, personal model delete and the entire membership. The list must show the `enabled` state and operating button directly; the content such as model ID, Properties and Option Specs are modified in the independent modeledit page, and the list does not provide an in-line name edit.

```text
Modellist going
├─ Model ID
├─ context window The following is a summary of the results: Model ID Left to right
├─ State: Normal / Closed / Configuration is incomplete
├─ Properties Summary
├─ test
├─ I'm not sure. Personal)
├─ edit icons -> Model editdialog
├─ enabled The switch is fixed to the far right, not provided“restoredefault”)
└─ Model ID The entire row of drag can be started with non-interacting spacesBuilt-in with Personal)
```

Model ID is part of the `providerId/modelId` identity. Built-in Model ID is read-only; edit pages perform a clear atom renaming operation when modifying Personal Model ID, rather than using it as normal display text.

`enabled` switches on display Effective Model Config, switches on afterwrite Personal `type="provider-model"` exclusive Rule, and maintains a specified bul value; the modelist does not provide delete the default restoredefault entry point for the sheet. disabled modelcontinueddisplay on the Provider page, but hidden from the normal model selection device. Switching is not the same as `selectable`: Provider configuration is incomplete. Account not authorized or Provider hidden may make an enabled model still unselectable.

Normal Personal Provider navigation does not display separate drag blocks; Provider names, icons or non-interactive spaces are all in the same whole row drag area. Click still selection Provider, drag beyond the activation distance to enter the ranking, to avoid misjudging ordinary clicks as drag. The real buttoncontinue in the line excludes the drag-activated area; drag-like text prevents browser text selection, and false drag-like modes that do not filter the text but do not sort the string cannot appear.

`executable` and `selectable` are the result of the Host derivative, not the savefield: the former is determined by Account entitlement (account type) ‒Provider integrity,Model enabled and membership; the latter requires Provider visibility to be visible. hidden is not the same as disabled.

The `builtinModelIds` and `modelIds` were renamed with Built-in-wins: only one built-in model was produced that could run properly. Normal UI prohibits creating replicated members; manual configuration replicates are standardized at the next relevant save. The system does not create conflict DTOs, suspended identities or a second model of the same name. Host still explicitly returns `builtin`, only read and delete permissions for Model ID, and the renderer does not guess from the source of ID or directory.

Model edit uses local draft and manual save. Model Config field: enabled, context, input output format, capability buffer value, MFJS, reasoning level, reasoning mapping and maximum output token. Reasoning Mapping uses a fixed-level technical text box: Personal Map is a value, Inherited Map is a placeholder, and the empty space represents the restore inheritance. Max Output Map does not open the second editentry point, save other fields must be kept intact. enable switches with Model ID in common with the first line, not a single state card. The main field sequences are fixed to `Model ID/enable -> context -> Maximum output Token -> Type of input -> output type -> modelcapability`, with complex JSON and MFJS following these commonly used fields. The context, the largest output token and the two complex JSON slots only cover Personal as input value; the current inheritance/effective display is a placeholder in the same input box, no longer read-only previews, nor can the inheritance value be pre-filled as user input. The blank represents inheritance, and the clearly filled Map expression represents the Personal leaf cover. The JSON/Map edit area retains only the text box's own borders, fixed heights and internal rolling, and no longer has a second layer boundary container; other settings are used to block group headings before switching to MFJS, avoiding the complex JSON and subsequent bullet settings being visually attached. The maximum output number `N` is directly expressed as `optionSpecs.maxOutputTokens.max=N`, and no longer save Option Default. The dialog bottom always provides a complete restoredefault folder, disable when no Personal Overlay is available; once the model is removed, all Personal Model Config is covered except for the identity/member; save still writes only the rare Personal Rule relative to Effective Built-in that actually changes. cancel, X and Esc do not produce Mutation. The PDF/Audio field is not displayed in the UI, but any other edits must retain their values. During dialogopen, both the dialog content and the shading must be excluded from the model row drag activation zone; the React event bubble of the Portal cannot penetrate the dialog to start the background model sequence. The desktop dialog maintains its maximum average height, while the long form only rolls in the content area, not closing to the bottom edge of the window to form a nearly full-screen vertical vertical overhead layout; the narrow screen still shrinks according to the available viewpoints.

The input/output format, capability, and MFJS use the same Boolean Model Option. The presence of the rare Personal leaf is expressed by a higher density of the outer frames and the Checkbox edge, does not display the default/modified font, nor does it evaluate whether the value is equivalent to the Built-in inference source. Text is uneditable.

In the new Personal Model, the Model Config Resolution of the Host is the successor to the `providerId/modelId/api.type`. Renderer displays the numbers and JSON as a placeholder, and format and capability buffer caches as a form state; the display caches do not belong to Personal Config, and late Resolution cannot cover the field that the user has already touched. While save still generates a rare Personal Overlay on the inheritance line, it prohibits reverse materialising the default facts of PixCode Built-in Model Config Rules.

The provider/model save and modelconnection feedback uses a window-level Toast application, fixed at the bottom of the viewport; different objects stacked upwards, saving, success, failure of the same object, replaced by key. Save or connection failure stays longer than success and provides the necessary retry or closeentry point. Model message must contain Model ID and Provider identity when necessary. The static position of the toast can only be determined by `top`/`bottom` inset; the Y axis transform is only used for the input animation of the message itself, and the bottom container must not be flattened out of the viewport.

The full UI, state attribution and acceptance case see [`model-membership-and-enablement.md`](./model-membership-and-enablement.md).

The left-handed crank container of the Provider settings uses a stable height, not higher than the Provider number, Model number or right-handed form length. The outer card cuts out, and the Provider navigation on the left and the Provider details on the right have separate vertical scrolling zones; the long modelist cannot drive the Provider navigation when scrolling, and vice versa. Both side rolling zones must have `min-height: 0`, ensuring that the Grid/Flex subjunct actually shrinks and produces internal rolling, rather than continuous high page. The modelsettings page uses a wider content column than the regular Settings tab, leaving enough horizontal space for fixed Provider navigation and complete details tables; the right-hand scrolling area must not produce horizontal scrolling bars. The narrow screen still receives the navigation text and allows the detailsfield to be switched or intercepted, without relying on horizontal drag to accessfield.

The Template create Personal Provider uses the same set of details information levels as the fully custom Personal Provider. The template's base URL and API Schema must be visible, but only read controls or equivalent freeze-demo; users can still edit API Key, model configuration and allow coverage of Personal fields. Provider ID and Built-in Model ID are read-only. You can't hide the entire connection fact area because the Endpoint is read-only, nor can you create a Template-specific details DTO.

The Personal Model Config Rule does not determine whether the field can be edited, it is merely the result of the user's explicit modification of the rare persistence. The settings page is determined by the field ownership and product interaction; once allowed, the built-in/personal model is covered by the same Personal Rule save. The member's decision whether to allow the name change or delete is independent of the member's source. Builtin Model ID is read-only and cannot be deleted.

The individual/team coding plan is the product exception to the general display rule above: the settings page completely hides the endpoint with the API Schema, showing only the planstate and Effective model configuration. hide does not represent Config's missing field; the Endpoint/API Schema is still retained in the Effective Provider Config and is consumed by Registry,ModelFactory and Runtime normally. Renderer does not cut or rebuild Account Provider Config for this purpose, nor does it allow plan, quota, credential or requeststerror to determine whether the model configuration area exists.

## Provider and model alignment

Both the Provider and Model use explicit Personal order fields, not relying on Map insertion. Family Provider is fixed at the front and does not participate in normal order; two fixed create operations follow Family; all `standard-personal` Providers are located after operation and can be dragged together. Provider order is determined by the valid member of `providerOrder` and the unordered Personal tail section.

```text
Personal:       [A, B, C, X, Y]
providerOrder:  [C, X, A, Y, B]

The user is X I'm dragging it in. Y In front of you.

Save the full providerOrderRepeat and delete staleThe missing link
```

All Effective Built-in/Personal Model members can drag; Builtin only does not allow delete. Drag save the entire `modelOrder`, but does not change the member ownership of `builtinModelIds` / `modelIds`, nor does it change the ModelConfigRules priority. The model line is a drag activation area, and the switch, test, edit and delete must be excluded; drag text prevents browser text selection. The pointer uses a mobile threshold, the touchscreen retains the longitudinal rolling, and the keyboard provides equivalent ranking capability.

Drag and drop with optimism: save;savefailure instantly after the operation and restore the original order to match listdisplayerror.

## Connectivity test

Connectivity test is the capability of Provider Settings provided by Host to Renderer. Automatic save allows the test to not maintain a temporary Registry folder or an unreleaseable execution snapshot:

```text
clickmodel“test”
        |
        v
submitcurrent is not saved Provider with the target Model Draft
        |
        v
Wait for it. Personal Config Write with Registry refresh
        |
        v
Registry According to providerId/modelId Create officially Model
        |
        v
Model.streamText() The smallest real request
        |
        v
Officially Adapter / Request Auth / Provider API
```

The test button can provide normal UI state with the `executable` model, but the Host does not copy the Registry access algorithm. disabled, configuration incomplete or single-set repeat models cannot be tested; Built-in X tests normally executed when the collection is renamed.

Renderer is not a preparation security validation header, not a spelling of Endpoint, Reasoning parameters or protocolrequest object. Registry uses the official ProviderConfig, ModelConfig and Model Options create Model; request attempt to obtain dynamic authenticationmaterials such as API Key, JWT, Runtime Key, one-time security validation Header, and more through the official Request Auth Service.

The settings, rights and Usage entry points of the account provider are also available only from the static `access: { type: "account", family, mode }` of the Settings View read Registry. Renderer does not parse the field using a dynamic Account Access Schema, nor disguises currentplan or Team scope as Effective Provider Config:

```text
Provider Settings View.access { family, mode }
                    |
                    v
Host Account Request Auth Service
                    |
                    v
currentconnection { planKind, productId?, organizationId?, projectId? }
                    |
                    v
Entitlement / Usage / Reset / Model Request
```

Dynamic account facts are analyzed by the target environment account service when called. Team usage list can combine a query scope to respond to a subscription product with static `team-coding-plan` mode, but cannot write that scope back to Personal Config,Account Overlay or Registry.

The test uses the same flow-like Adapter path as the Agent, which is fixed to send two messages: system `You are PixCode connectivity probe.`, user `hi`, and consumes the entire flow. Text, roles, sequences are whitelisted contracts, without adding history, tools, additional systems or international text (Todo 91); without affecting other assistance requests. The connectiontest uses the 512 Token output budget independently and is restricted by modeloutputlimit: the actual budget is `min(512, maxOutputTokens.max)`, avoiding rejecting the legitimate small capacity model during the localbinding phase. Reasoning The 5,000 Token budget, which is explicitly used in order level, no longer generated with auxiliary content (Todo 159, replacing the Todo 144 1 Token policy). Normal finish (including length) is success, without requiring the correct spelling; flow exception or lack of finish is still failure. The testpath does not rely on a deleted Option Default, nor does it assume that the Model has been binding implicit default Options. Timeout, authentication, budget parameters, model rejects, no-existence, flow limits, service end errors and response resolutions are unified by the formal Model/Adapter error boundary, and projected as settings page results without automatically adding or replacing the model.

The official Model after save is a testsuccess that allows a real request to be made, rather than just a separate HTTP Probe receiving the successstate code. Start Plan, Coding Plan and ordinary API Providers use the same entry point; their differences end up in the Provider, Request Auth and Adapter.

A single test returns only one success/failure joint result, with no single element `results[]`, Endpoint aggregation or Host-end API type inference. The final access is completed by the ModelFactory of the target Environment current Registry; the test does not modify any model selection or Active Model.

## Implementation of the borders

Renderer, Host, Local and Remote Environment use the same Settings Service contract. Settings page does not establish a temporary Registry, Connectivity Probe Adapter or a second set of Overlay/Integrity algorithms.

## Provider forms save and feedback

Provider details main forms use the same set of automatic savesemantics: after changes in text input, the user stops input for a short time, submitting the latest complete Provider Draft; unfocusing, entering, switching Provider or flushing immediately upon unloading. The same Provider's continuous input shares a debounce, without field-generated multiple save. Selection, Switch and the separate operation continue instant save.

```text
Continuous input --Reset the timer--> Stop the devaluation --Save the latest full Draft
     |
     +-- blur / Enter / Changing --> Cancel the timer --> Save it now
```

Model Metadata Dialog is still an open transaction: only click save files are submitted, and cancel files must be able to abandon the entire draft, so they do not automatically save when the Provider is not involved in the main file.

After adding and editsubmitting, do not accept re-submitting, Esc or cover closing before saving returns, to avoid the old request ending the new draft that reopened. savesuccessclosedialog; failure to retain input, restoreedit/cancelcapability, and retry in the original draft without re-starting the save from outside notification.

Save and model connectivity feedback is a current Provider details file, not a global viewport Toast. The reverse-rolling container is fixed to the bottom of the right-hand side details, not rolling with the Provider or Model long list; different objects are stacked upwards, replacing the saving/success/failure origin of the same object. Use successsuccess color banners with a longer stay and retrievable or close to the column, failure, or column.
