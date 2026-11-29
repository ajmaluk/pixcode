# Todo 58: Model Option Default Retired with Enum editor

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> state: implementation completed; graphics E 2 E available for display environment run again
>
> The date of the event is 2026-09-01
>
> Pre-set: ToDo 42 / Bugfix 08 has fixed Reasoning level from low to high and auxiliary calls use `values[0]`; ToDo 54 has moved the mapping gate of each Option to the original Request Body to the Option Spec itself. This Todo does not change the design of Option Map, Provider Template, Access, Account, model member or request authentication.
>
> Subsequent ruling: The option of Reasoning Spec and the conclusion of Mapping hide have been covered by Todo 60; current design requires each Effective Model to have a full Reasoning Spec and to open the Settings page Reasoning Mapping.

## 1. Target

delete all `default`s in Model Option Spec, so that Option Spec only describes the valid value domain, order, limit and request mapping; the specific execution value must be explicitly provided by the model selection or the execution caller.

```text
Model Option Spec
├─ enum  -> Legal value + Order of the day + map
└─ limit -> Hard limits + map

Model Selection / Model Request
└─ This is the real use of Option Value
```

The order of Reasoning Enum is the only missing policy source:

```text
values[0]                         values.at(-1)
   |                                   |
   v                                   v
The lowest public level                          Highest public level
Clear low-cost assistance calls                  The normal selection is missing.
```

The new `reasoningLevelPolicy`, `defaultPolicy`, `preferredValue`, `initialValue` or any other option DTO.

## 2. Problems with root causes

Current structure combines the current model support with the current model when the caller does not decide which model to choose:

```ts
interface EnumOptionSpec {
  type: "enum";
  values: readonly string[];
  default: string;
  map: string;
}

interface LimitOptionSpec {
  type: "limit";
  max: number;
  default: number;
  map: string;
}
```

`default` current is re-materialized in multiple layers:

```text
Config / Built-in Rule
        |
        v
Model constructor I'm going to fill it out.
        |
        v
Adapter bindModel I'll try again.
        |
        +--> Runner / Bootstrap continue fallback
        |
        `--> UI / Bot The lack of reasoning I'm going to go again. fallback
```

These consumers show that current implementation allows for incomplete Option flow, not that `default` is a model static fact.

- `maxOutputTokens.default` is not a model of hard capability. The real need for the Agent is `max`, which has an output budget of execution selection.
- `reasoningLevel.default` should not participate in any existing Session, recent selection and manifest model switching; these states should save specific levels.
- The normal entry point is the last point of the orderly Enum when there is no reasoning; the auxiliary low-cost call continuum is the first point of the order.
- The current Provider modelsettings page uses JSON edit Reasoning Enum, while the largest output Token for real binding is `default`, without accurately expressing configurationsemantics.

### Max Output error reported by 2.1 Air confirms the official package

The 2026-09-01 confirmed the following stability in the official packaging of the `3.10.1` for MacBook Air:

1. The new model in Personal Provider;
2. input a model ID without a hit specific numerical limitrule, such as `claude`;
3. The following text is inserted in the following window: `10000`
4. The maximum output Token for the token is the `1000`,
5. save still suggests that the maximum output token must be a positive integer.

This is not an input format, Air local configuration or model API error. The real link to current implementation is:

```text
UI “Maximum output Token” = 1000
              |
              v
maxOutputTokensValue Explained as Personal default
              |
              v
submit logical requirements inherited maxOutputTokens.max It already exists
              |
              +-- The existence --> Use inherited max Construction Limit Spec
              |
              `-- It doesn't exist. --> resolvedMaxOutputSpec = null
                                   |
                                   v
                         error is classified as maxOutputTokens
                                   |
                                   v
                         “It must be a positive integer.”Misleading documents
```

The general API rule can only provide `map`; when there is no specific model rule hit, the Inherited Option Spec may therefore not have `max`. `1000` has been solved by positive integers, and the real failure is that the old implementation cannot construct its own Limit Spec without the Inherited `max`.

The root is composed of two layers:

- Data semanticserror: The input box called the maximum output box actually saves `default` and takes `max` as the external prerequisite that must be inherited.
- error classification error: Structural missing and input format are illegally folded into the same `maxOutputTokens` fielderror.

This Todo does not add compatible branches to the older `default` model. After delete `default`, the input box directly edits `max`, allowing the legitimate positive integers to form the Personal `max` Overlay independently; only when the null value and all succession layers are missing `max` is the Effective Model Config incomplete.

## 3. The contract has been confirmed

### 3.1 Option Spec

The final structure:

```ts
interface EnumOptionSpecConfigInput {
  type?: "enum" | null;
  values?: readonly string[] | null;
  map?: string | null;
}

interface EnumOptionSpec {
  type: "enum";
  /** The power of semantics from low to high */
  values: readonly string[];
  map: string;
}

interface LimitOptionSpecConfigInput {
  type?: "limit" | null;
  max?: number | null;
  map?: string | null;
}

interface LimitOptionSpec {
  type: "limit";
  max: number;
  map: string;
}
```

The following is a list of the top 10 most popular websites in the world:

- Enum `values` is not empty, weighted, ordered from low to high; the client does not guess the intensity of the string.
- Limit `max` is a legitimate positive integer and is the model-allowed hard limit.
- `map` continueseread this Effective Option value, generating the original Request Body JSON Merge Patch.
- Personal Rule continue to overlay the `type / values / max / map` as a sheet; `values` as a complete array of sheet replacements, not merging items.
- Effective Model Config no longer requests or exposes any Option `default`.

### 3.2 Reasoning selection

The rule of thumb:

```text
Legal Provision by the Calling Party reasoningLevel
└─ Used as a first

The call-in party did not provide, the model had Reasoning Spec
└─ The normal selection is values.at(-1)

Clear low-cost assistance calls
└─ Use of the word values[0]

The call is illegal reasoningLevel
└─ The problem is that the government is not doing anything.

The model does not provide reasoning capability
└─ Use of values=["disabled"]、map="{}" The whole Spec
```

The standard default is to complete the border only once in Standard Model Selection. The `preferredSelection`, recent selection, Session Selection and Active Model are all fully compliant with specific reasoning, and do not allow any UI, Service, Model or Adapter to fall back.

The `resolveInitialModelSelection`'s behavior is summarized as follows:

- The configuration's preferred selection is complete and valid: used as before.
- The configuration preference selection lacks reasoning, while targetmodels support reasoning: supplement `values.at(-1)`.
- Registry fallback selection When the first model is visible: if models support reasoning, then add `values.at(-1)`.
- Clearly carrying but not supported reasoning: configurationselection is invalid and cannot mask the error with the highest grade.
- Models that do not support reasoning use only `disabled` levels and empty patches; there is no lack of Reasoning Spec's Effective Model.

The most recent selection and UI model switching must be complete selection:

- When the old rare recent selection enters current view, it is reused and persistence after the same rule is added.
- When a user selection model is used, the Reasoning selectioner must sync to obtain a specific legitimate value; without a history value, the display is highest.
- Session continue has inherited and frozen its own specific reasoning, not drifting with Registry or Built-in update.

### 3.3 Max Output

```text
Model Option Spec.max
└─ The model hard limit

Selection binding value or this time Model Request.maxOutputTokens
└─ Budget implementation
```

- delete `maxOutputTokens.default` and all code from its materialized request value.
- The final entry to the Model Executor must be a legal `maxOutputTokens` and must meet the `0 < value <= max` requirements.
- The value can be provided by Selection Options that are already binding, or explicitly provided by this request; neither can be reported before network I/O.
- Request Continuous represents the Selection value that is already binding.
- The adapter only consumes the Effective Options that have been validated, not budgeted, not clamped, not returned to `max`.
- This Todo does not consider `max` as an implied request value; `maxOutputTokens = max` is only established when the caller has explicit selection.

### 3.4 Active Model and the Execution Border

```text
Full Model Selection
        |
        v
ModelFactory
        |
        v
Active Model
├─ optionSpecsValue field / max / map
└─ bound options: Selection Defined value
        |
        v
Model Request Specify the remaining execution value
        |
        v
prepareRequest Completeness and scope validation
        |
        v
Adapter / Option Map / Request Signing
```

- Active Model continue to freeze Provider, Model Config, Option Specs and already binding Selection Options.
- Registry update does not modify the Model that has already been created.
- `Model.prepareRequest()` is the final integrity throat before entering the Executor; it cannot push the missing Option to the SDK, network layer or Provider service end.
- `ModelExecutor` only accepts the full Effective Options.
- Option Map sequence, original Request Body observation points and signature application sequence keep Todo 54 as it is.

## 4. Enum Option Spec GUI

### 4.1 Target form

Replace Reasoning Option Spec JSON with a compact sortable tag editor:

```text
The reasoning level: from low to high

[ low ] [ medium ] [ high ] [ max ] [+]
```

The lowest and highest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest levels of the lowest.

### The 4.2 interaction

- Each label shows a primitive string value of Enum.
- The entire tag can be sorted by dragging, and the sorting result is `values` after save.
- Click or activate the tag on the keyboard to enter the common text inputedit.
- Each editable tag provides a delete operation; `＋` adds new values ​​at the end and focuses.
- Prohibit blank and repeat values; errors are displayed on the ground and invalid arrays cannot be saved.
- At least one value is retained; the last value cannot be deleted directly to the empty array.
- Dragging prohibits text selection, and drops directly after the optimistic order, without flashing back to the original location and jumping to the new location.
- The support keyboard completes focus, edit, submit, cancel and sequence adjustments; it cannot rely solely on mouse drag.
- The desktop edge remains single-line tight; when space is lacking, it switches naturally, without creating a horizontal page scrolling bar.
- Web, mobile layout and touch target are similar; the existing design size constraints are met.
- The Chinese and English textbooks use existing Tokens and internationalization mechanisms.

### 4.3 Overlay and Draft

- The GUI shows Effective `values`, and localdraft only records Personal `values` Overlay after the user has made clear changes.
- The Personal Rule does not copy the succession array when it is not modified.
- The modified version uses the existing Personal Override override and border style, with no new override default/ modified override text.
- The complete restoredefault folder clears the Personal `values` Overlay and re-displayes the inheritance value.
- The `map` of hide must be preserved as it was; edit `values` cannot be covered or empty `map`.
- Canceldialog does not submitdraft; save still runs the existing revision validation and atomic Personal Model Rule save links.

### 4.4 Max Output GUI

- Current Q is the largest output Token Q is the current output of the current Q. `optionSpecs.maxOutputTokens.max`
- The input box value/placeholder is used to inherit Personal `max`, and is no longer read or save `default`.
- The legitimate positive integers that the user fills can be directly established by Personal `max`, without requiring the Inherited Config to pre-exist with `max`.
- Delete Personal `max` Overlay and restore the inheritance value when the blank input is deleted; if there is no `max` at the end, it cannot be disguised as a digital format error if the Effective Model Config is incomplete.
- The maximum output token for non-digital, non-integer or less than zero display must be a positive integer token.
- The Model Config page does not include the output Token or execute budget settings.

### 4.5 Dialog feedback banner

CurrentDialog has two different feedback sets:

```text
default configuration matches success
└─ Full green banner below the content area

draftvalidationfailure
└─ Red lines at the end of the scroll
```

The closure is a feedback component and fixed feedback slot in a dialog:

```text
The configuration content can be scrolling
        |
        v
Dialog Feedback Slot
├─ successGreen semantics + I'm not. + successmessage
└─ errorRed Semantics + The error icon + failuremessage
        |
        v
restoredefault / cancel / save
```

The requirements:

- success and failure replicate the same container structure, round corners, borders, spaces, characters and icon sizes, switching only semantics colors, icons and texture.
- Design Token is used to make the components hardcoded in color; the deep-sharp theme is consistent.
- The counter-slot is located outside the rolling zone, above the Footer, and cannot be pushed to the bottom of the rolling zone or invisible due to the length of the form.
- The validation failure immediately covers the loaded model default configuration.
- The default configuration mode is loaded only when the current changes to the new parsing result without touching the field. The same result is repeated and not repeated.
- success prompt to keep current short; error continues until the user modifies the corresponding field, restoredefault, resubmitsuccess or closedialog.
- The error document must match the cause of the actual failure. Format error, JSON Schema error and Effective Config are incomplete and cannot share error text.
- Reverse-tank banners provide accurate accessible semantics of `role="status"` or `role="alert"`; they cannot rely solely on the result of color expression.
- No new global Toast, nor does the dialogdraftvalidation mix with the save/connectiontest feedback queue at the bottom of the Provider page.

## 5. UI Surface Matrix

| The scene                                     | Current value/draft owner             | New Missing or Inherited                                     | Submit/Execute the landing point | The whole thing is done.                                                       |
| --------------------------------------------- | ------------------------------------- | ------------------------------------------------------------ | -------------------------------- | ------------------------------------------------------------------------------ |
| Provider modelconfigurationdialog             | Renderer local Model Rule draft       | Built-in/Template/Provider/Personal Effective Model Config   | Personal Model Config Rule       | Enum Tag Editor; Max edit `max`                                                |
| The new conversation and draft                | Renderer draft + Model Selection View | Recently completed selection, otherwise `preferredSelection` | Session Model Selection          | The lack of reasoning, the highest level of the rating and the specific values |
| There is a Session                            | Agent Session Selection               | The session itself is frozen                                 | Active Model / Follow up request | Not read Spec default                                                          |
| Model switching                               | Composer localselection               | Current legal value, otherwise the target model is highest   | `session/setModel`               | Submit full reasoning selection                                                |
| Automation                                    | Automation editdraft                  | The specific value of Target Host `preferredSelection`       | Automation record                | Create time save specific reasoning                                            |
| Repo Wiki                                     | Workspace generation draft            | Its independent selection/Target Host View                   | Single-use execution of the Wiki | The draft is not a single session.                                             |
| Subagent                                      | Form or Markdown configuration        | Pattern inheritance or explicit targetselection              | Subagent config / child Model    | Successful values; explicit selection complete                                 |
| Bot                                           | Bot draft / active task               | Selection specific                                           | Bot task execution               | delete `spec.default` fallback                                                 |
| Title / Goal / Commit / Memory / Connectivity | Support calls                         | `values[0]`                                                  | Single binding or Request        | Keeping the lowest level, not changing the Session                             |
| Model is executed                             | Active Model + Model Request          | No implicit default provided                                 | Model Executor                   | Missing value in network failure                                               |

Shared candidate sources are not equal to shared states. Automation,Repo Wiki,Subagent,Bot and the regular Session maintain their own draft, persistence and submit boundaries.

## 6. Implementation phase

### Stage A: Spec, Failuretest and Configuration Agreement

1. The following are the most commonly used methods for the creation of a model:
2. update Feature Graph:
   - Reasoning `values` continue from low to high;
   - The last item is usually not saved;
   - Low-cost assistance is the first;
   - Option Spec no longer owns the `default`.
3. Write a failures test to fix new Schema, Overlay, integrity and order semantics.
4. delete Built-in and all Option Spec `default` in test Fixture.
5. Strictly Schema no longer accepts `default`; this feature has not been officially released and does not retain dual-reading, compatiblefield or Runtime fallback.

### Phase B: Model Selection is complete

1. Registry validation requires selection to have legitimate reasoning when modelsupporting.
2. Complete the default top-level filler in the existing Initial Selection Resolver, without new Policy objects or a second set of Resolvers.
3. Closed configured default, Registry fallback, recent selection and model switching specific value constructions.
4. The following is a list of the most commonly used tools for the development of the `?? spec.default` in the database:
5. The following is a list of the most common types of error:

### Phase C: Model and Adapter Full Execution

1. delete Model constructor, Adapter `bindModel`, Runner, Bootstrap and all Option default objects in the system.
2. Active Model only binding Selection explicitly provides Option.
3. Adjusted Model Request/Execution Contract to complete Effective Options before the Executor.
4. `maxOutputTokens` source that is specified for each actual execution entry point; no new uniform number fallback.
5. Keep the Request value in the order of binding, limit validation, option map and request signing.
6. Confirm the default helper, type, test Fixture and export to zero using a reliance on reference audit.

### Step D: Provider settings GUI

1. First write the components and interact with the failures test, and then implement the compact Enum tag editor.
2. Reasoning Option Spec JSON draft, analyzer and textarea are replaced.
3. Max Output input is changed to `max`, and delete the old branch of Personal values that relies on Inherited `max` to save legitimate data.
4. Extract dialog feedback banners, unify the structure, location and lifecycle of the default configuration loading success and draftvalidation failure.
5. The split field format error with Effective Config is incomplete, ensuring that the Air replay can save `max: 1000`.
6. verify overlay, restoredefault, cancel, save, revision, conflict and hide `map` are saved.
7. Adding desktop and mobile E 2 E to cover drag, keyboard, feedback banner, theme, internationalized and narrow-width layout.

### Phase E: Document and Mechanical Cleaning

1. Update Bugfix 08: Common Request no longer uses `default`, only retains the auxiliary `values[0]` decision.
2. Update Todo 54 and the old invariant of Feature Graph, delete default remains ordinary request default.
3. Full store search Option Spec default read, Fixture, Schema, document and JSON, making sure there is no second set of default values.
4. The legal concept of `default` in other fields is not mechanically deleted.

## 7. Test plan

### Config / Schema

- Enum/Limit Spec does not accept `default` and strictly supports JSON round-trip.
- Enum `values` is not empty, weighs; Limit `max` is a positive integer.
- Personal `values`, `max` and `map` sheet overlay, `null` clearing and backing coverage correctly.
- Built-in, each Effective Model Config is given a complete `values/max/map`, with official JSON no longer appearing in Option Spec `default`.

### Model Selection

- Supporting reasoning model: explicitly valid value passes, explicitly illegal value fails, missing value completes the last item at normal initialization.
- Model that does not support reasoning: does not generate values, explicit input error.
- configured default, Registry fallback and rare recent selection are both added to the highest rank and persistence integers.
- The model switches syncsubmit specific reasoning; Session continue has inherited its own value.
- Built-in Rule update only affects the selection/Model created later, not the Active Model.

### Runtime / Adapter

- Model/Adapter does not synthesize any Option from Spec.
- When the final `maxOutputTokens` or reasoning is not available, prior to network I/O, identify the default.
- The explicit request value covers the binding value, exceeds `max` failure and does not clamp.
- Generate uses the same integrity, mapping and errorsemantics as Stream.
- Option Map still observes the final Effective value, generating the correct original Request Body.
- Title, Goal, Git Commit, Memory Recall, Provider Connectivity continue to use `values[0]`.
- The usual Session, Compact, Subagent, Repo Wiki, Automation, Bot use their specific selection and do not read back the Spec default.

### UI

- Enum tags correctly display the inheritance value, new, edit, delete, drag and save keypad order correctly.
- The empty values, the repeat values and the empty array cannot be saved.
- After drag drop, no flashes, no text selection.
- Personal Modified style, complete restoredefault, canceled not submitted and hidden `map` remain correct.
- Max Output edit `max`, which no longer produces `default` Overlay.
- The legitimate positive integers can be saved to Personal `max` when there is no Inherited `max` input; the same value is displayed after reopening.
- Non-digital, non-integer and non-negative display format errors; the inheritance chain eventually lacks an accurate configuration of the `max` display incomplete error.
- defaultconfigurationloadingsuccess uses the same feedback banner component as draftfailure; success/failuresemantics colors, icons, reciprocity and lifecycle correct.
- The reflective banner is fixed outside the rolling area; it is visible only at the end without having to roll under the long sheet and narrow window.
- The default configuration repeats the same default configuration and does not repeat the same prompt; the default configuration is not displayed when the draft is not changed.
- Desktop/Web/Mobile, deep theme, Middle English and narrow width, non-vertical page rolls.

### E 2 E / regression

- Edit Reasoning in Provider settings: the order, save, restart, and runtime are consistent.
- In Personal Provider, the `claude` of the new uninitialized Max Rule can be saved after filling in Context `10000` and Max Output `1000`; Personal Rule only writes `max: 1000`, not `default`.
- Displaysuccess banner when newmodel hits defaultconfiguration; then it is immediately replaced by the same location error banner when validationerror is made, and the error disappears after the correct field.
- The new session does not have a recent selection, but uses the target model top-level; the current session is not drifting.
- Submit the legitimate specific values when switching to another set of Reasoning values.
- Automation,Repo Wiki and the selection of Subagent do not contaminate the normal Session.
- The Session Selection/restoresemantics of desktop continuous and mobile replayable remain unchanged; no new snapshots or restorefields are introduced.

## 8. Invariant and non-target

- `values` is always based on reasoning intensity from low to high.
- The normal shortfall is `values.at(-1)`; the low-cost assistance is `values[0]`.
- The first is that the semantics are not based on string guesses like `off / none / nothink / low / max`.
- No new Option Policy, Capability DTO, run the Registry or runtime hardcode according to the specific model ID.
- The user interface is not changed by the user, and the user interface is not changed by the user.
- It does not change the model members, model enabled, provider ranking, queue, compact, restore and remote Workspace lifecycle.
- Option Map GUI is not open, and there is no general JSON Request editor.
- Do not convert the Model Config page to the budget settings page of this request.

## 9. Finished the standard

- The Config, Effective Model Config, Registry DTO, Active Model and Runtime Option Spec are not available in `default`.
- Built-in Config and Personal Rule Schema do not read and write Option Spec `default`.
- All support Reasoning's Common Model Selection has a specific legal level before submission/use.
- The standard default of the highest and lowest auxiliary files is only direct implementation based on the orderly `values`, with no Policy abstraction and string specification.
- Each time a Model executes it has full legitimate Options before entering the Executor; the missing does not reach the network layer.
- Reasoning JSON editors have been completely replaced by tightly ordered tag editors, and Max Output pages only edit `max`.
- The official Air Package Legal Max Output error report has been permanently covered by the Single and Desktop Interaction Test.
- There are no separate visual implementations for dialog success and failure feedback, and feedback is always visible under long content and the error causes are accurate.
- The targeted single-point measurement, E `pnpm typecheck` E, `pnpm lint`, `pnpm test:unit`, 2, Desktop E 2 E typecheck and related containerverify is passed.
- `git diff --check` and the modified file format check were passed.
- The review is completed, confirming that there is no default fallback, second selection fact or model hardcoding.
- The following is the text of the Conventional Commit; the following is the text of the Todo Recommendation: `refactor(provider): require explicit model option values`

## 10. Relation to currentworkspacework

- Currentworkspace is implementing a modification of the Todo 55 Provider Template. This Todo file is a standalone disc, without modifying or organizing the existing workspace changes of Todo 55.
- Todo 58 should be implemented after the Todo 55's Config/Resolver Schema is stabilized to avoid conflicts with the Settings baseline when modifying the Built-in Release, Model Rule Schema and Settings baseline simultaneously.
- When implemented, the effects scan is re-executed with the latest workspace at the time; if the physical grouping of the Model Rule is changed, only adjust the configuration landing point, without changing the Option semantics in this text. 55

## 11. 2026-09-01 Implementation of the record

The round is over:

- Config, Schema, Built-in Release, Registry DTO, Active Model and Option Spec `default` in Runtime are all retired; strictly Schema will reject the old field;
- Normal Selection In the absence of reasoning, the Unified Parsing boundary is supplemented by `values.at(-1)`, which helps to use the `values[0]` explicitly for low-cost call continuum;
- Active Model no longer executes from Spec Logistics; final request for full reasoning and max output in network I/O prior to validation;
- The Provider modelsettings page uses a compact, sortable label edit Reasoning Enum, with the maximum outputinput directly edit `max`;
- Built-in and test Fixture no longer retain the old Option Spec `default`. The full-scale accuracy scan is only a strict negative direction test of the old Schema reject field.

The evidence is verified:

- `pnpm test:unit`: 1501 Test Files are skipped through ∙ 1 is skipped through ∙ 12803 Tests are skipped through ∙ 25 is skipped through ∙
- The `pnpm typecheck` is approved;
- `pnpm lint` is approved, with only the existing warning reserved for warehouses;
- The `pnpm --filter @pixcode/desktop typecheck:e2e` is approved;
- Modified file format check with `git diff --check` passed;
- The full-service `pnpm fmt:check` is still blocked by both the `apps/pixcode-cli/tests/gb2312.js` read problem and the Electron documentation HTML example;
- `MP-UI-06` has completed case and type validation; the current Linux environment lacks `xvfb-run`, and Chrome exits before entering the test body, so the actual WDIO is marked as `blocked-environment`, not written as passing.

## 12. Subsequent ruling supplemented by 2026-09-05)

- All ModelSelection that actually enters ModelFactory/Runtime must be validly reasoned; the missing is not the default value of the execution layer.
- If only the Provider/Model is left with no reasoning, or reasoning is no longer part of the current Spec, the Composer retains the model identity and clears the empty level, requiring the user to re-select; silently adds the top file, and does not release the generalized default notification.
- New draft can still be taken with the normal entry pointrule `values.at(-1)` without a reliable history value; this is a double scenario with fixing a defective persistence selection.
- Clear low-cost auxiliary calls such as Title, Goal, Memory, Connectivity still explicitly use `values[0]`; the policy is not a standard ModelSelection default, and connectiontest follows this low-cost policy.
