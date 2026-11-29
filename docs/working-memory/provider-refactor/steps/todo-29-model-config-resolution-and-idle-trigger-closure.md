# Todo 29: Model Config Resolution and settings page Idle Trigger

> State: Finished
>
> The date of the event is 2026-08-27
>
> Source: Provider settings page Real experience feedback
>
> The following is the list of the most commonly used names for the name of the country: [`Todo 23`](./todo-23-provider-refactor-decision-gap-closure.md) [`Todo 27`](./todo-27-provider-settings-dogfood-closeout.md) [`Todo 28`](./todo-28-model-rule-precedence-and-order-canonicalization.md)

## 1. Problem Location

The newmodeldialog has been solved by Host based on the `providerId/modelId/api.type/baseURL` Model Config Rules, but Renderer uses three different projections for the same parsing result:

```text
Model Config Rules Resolution
├─ context/max output ──> inherited placeholder
├─ boolean properties ──> Copy to local Draft
└─ reasoning JSON ──────> The error display is“-”
```

Thus `GLM-5.3-Flash` has actually hit 1 M context, 128 K max output, Image/Video and reasoning rule, while dialogue only fully shows some of the default facts. At the same time, newmodel resolution uses 300 ms debounce, editmodel ID resolution uses 180 ms debounce, Provider text save uses 800 ms idle save; short pauses frequently triggerrequest, field jump, configurationwrite and Registry refresh.

This Todo is a complete default configuration analysis, scant Draft, success feedback and text idle-trigger. It does not change the priority of Model Config Rule, the Provider/Model Overlay sequence, Registry integrity or Active Model freeze semantics.

## 2. Unified domain name

The settings page no longer uses the near-concepts of `previewModelConfig`, `previewPersonalModelDraft`, `resolvedDefaults`, and so on. The only operation named `resolveModelConfig`:

```ts
const resolution = await providerSettingsService.resolveModelConfig(input);
setResolution(resolution);
```

- The first is the "Class of the Century". `resolveModelConfig`
- The following is a list of the most commonly used methods of calculating the value of a currency. `ModelConfigResolution`
- The Renderer Local State: `resolution`;
- The content is returned with the continuum `inheritedConfig/effectiveConfig/issues`;
- newmodel can only parse current candidate IDs; editmodel can carry Personal Exact Draft and original Model IDs that have not been saved, but not write Personal Config, not change Registry revision.

`resolve` is expressed as a configuration result according to current Rules; whether persistence is determined by an independent savecommand is no longer used as a domain name. `preview`

## 3. Draft and Legacy Facts

Both new and editmodel follow the same overlay display chain:

```text
PixCode Built-in + Personal Match Rules
                 |
                 v
        inheritedConfig
                 +
     sparse Personal Draft
                 |
                 v
        effectiveConfig display
```

- Renderer can display the buffer value of cache Resolution in the state of a table, but the cache is not Personal Config;
- The user clearly records the fields that are touched separately, and the late resolution cannot cover these fields;
- The values of numbers, bul and JSON are all derived from the same resolution;
- context/max output and reasoning JSON using the inherited/effective placeholder;
- The display `Personal Draft?? inheritedConfig` is controlled by the Bull, and only when the user explicitly modifies the display Personal Override style;
- In the General Rule, `false` is a complete default fact, not a default value string.
- Save only the Personal model members of the new Provider and the real-life rare Exact Rule, not the reverse-logic Effective Config.

## 4: Unified Idle Trigger

Provider text save, new model configuration and editmodel configuration resolutions using an idle-trigger to reset semantics:

```text
onChange
├─ Updatelocal immediately Draft
├─ Cancel the last timer
└─ 1200ms No new input
       |
       v
  Execute current actions
  ├─ Providersave Personal Provider Draft
  └─ ModelThe analysis Model Config

onBlur / Enter / Clearly save
└─ Cancel the timer and instantly flush Current action
```

- The Unified Idle Time is 1200 ms;
- The last time continuous input is executed;
- The IME composition does not trigger during the IME composition;
- Resolution request uses a single-order serial number or equivalent identity validation, and expired responses cannot update current Model ID;
- If the analysis is still scheduled/in-flight, it must be flushed immediately and wait for the click model save to be completed, then save in the same click, without requiring the user to click again.
- Provider blur/Enter/Pre-Switch save and Unload protection remain unchanged; only timed scheduling is replaced, no second savequeue is created.

## 5. Resolution success banner

The modeldialog does change the configuration of the inheritance in the new Resolution.

> The default configuration is loaded

```text
Resolution Completed
├─ inheritedConfig The current has the same result as the current applied
│  └─ Silence: No updatefield, no banners displayed
└─ inheritedConfig What Changes Really Happen
   ├─ Atomic Update is a full-fledged exhibition
   └─ display a success banner
```

- The first successful configuration load is displayed;
- Refocus, re-parse, only change the size of the write but the same configuration, and not display when different IDs are inherited with exactly the same configuration;
- failure, expired or incomplete Resolution does not displaysuccess banners;
- The banner is located in the fixed feedback position of the modeldialog content area, using existing semanticssuccess colors, and is internationalised, without scrolling content to move out of the field of view.
- The same stable key is replaced with the same key, and no more than one key is stacked with the same feedback.

The loaded version of the code only indicates that a rule parsing baseline has been obtained; the `modelMatch: ".*"` can also provide default configuration, without the document declaring that the server has identified or authorized the model.

## 6: affecting the border

| Levels        | This time it's done.                                        | Keeping the same                                   |
| ------------- | ----------------------------------------------------------- | -------------------------------------------------- |
| draft-default | The United States has a very limited number of countries.   | Rule content and coverage priorities               |
| presentation  | Newsuccess banners eliminate missing JSON misrepresentation | Model field order and editable range               |
| commit-effect | The first is the 1200 ms idle/blur flush.                   | Host save, Registry refresh and revision authority |
| validation    | Save until current resolution                               | Integrity rules and adapter compatibility          |
| persistence   | Provider text is still automatically saved                  | Personal Config Schema and physical location       |

No changes to model selection, connectionontest, account plan, remote provisioning, desktop continuous, mobile replayable, queue or restore links.

## 7. Test plan

1. `GLM-5.3-Flash + anthropic-messages` shows 1 M, 128 K, Image/Video, reasoning specs and mapping;
2. Built-in `false` capability as a succession value display, but not write Personal Rule;
3. JSON reasoning uses a Resolution placeholder, no longer a displayerror;
4. Continuous input in 1200 ms does not call Resolution/Provider save, only once after stabilization;
5. blur/Enter instant flush, clicksave waiting for Resolution and then complete;
6. Delayed until Resolution was discarded; the same inheritedConfig does not repeat updatefield or display banner;
7. The banner displayed once when configuration changed, failure and incomplete result not displayed;
8. Provider name/baseURL/API Key idle save changed to 1200 ms, blur with save without regression before switching;
9. Only save members and the necessary rare Personal Rule when newmodel has not touched the field;
10. In Middle English, light/dark themes, keyboards and banners under a narrow window are available.

## 8. Finished the standard

- Settings Only a `resolveModelConfig` domain name and a Resolution state;
- The entire inheritance field of the new/edit dialog comes from the same Resolution;
- Renderer does not log the inheritance bul value as persistence Personal Config;
- The text idle-trigger is unified to 1200 ms, actively ending the edit will flush instantly;
- The success banner only appears when the configuration of the inheritance changes;
- The following are the features of the design, feature graph, single measurement, typecheck, lint and format checksync.
- After completion, submit the Conventional Commitment.

## 9. Implementing the result

- Settings Facade and Service delete two sets of `preview*` interfaces, unified into `resolveModelConfig()`, `ModelConfigResolution` and Renderer `resolution` state;
- new and renamed dialogues share 1200 ms idle-trigger, blur,Enter and save flush immediately; save no longer requires a second click due to the parsing process;
- The numbers, bul, Reasoning Option Spec and Reasoning Mapping are all displayed in the same resolution;
- The newmodel table has individually recorded the field, the late Resolution does not cover the user input, and the Personal Config continue remains scarce.
- The loaded model default configuration of the mouse is displayed only when the complete `inheritedConfig` is actually changed; repeatedly unsolved, unstacked;
- Provider name, Base URL and API Key stopinputsave uniformity extended to 1200 ms, blur/Enter/save unchanged before switching;
- Real Built-in Config, Facade, Provider Automatic Save, Modeldialog, Late Response and Smaller Submits have all been shown to be oriented regression.
