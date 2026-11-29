# Todo 27: Provider Settings Experience with real execution gap closures

> State: Automation shutdown completed; macOS factory testing is pending to start the latest development chain)
>
> The date of the event is 2026-08-27
>
> Relation: After completing the `access.type + access.mode` contract switching of the 26 smart spectrum, the Runtime Headers Schema in this article is dealt with. The rest of the UI and Team Plan state snippets can be implemented independently.

## 1. Target and boundary

This article concludes with a question that has not been solved and is still unresolved after the first round of the Provider Refactor macOS lab experience:

1. Effective values of Model Config Bullet leaves are expressed in a uniform visual manner with Personal Overlay sources;
2. delete all single fieldrestoreentry points, and retain all restoredefault fields in the model-level array that are always visible;
3. project savesuccess and modelconnections success uniquely to the notification area at the bottom of the window;
4. The state of the error in the Team Plan is not consistent with the Account Access protocol during the request period;
5. Automation proof and in-house regression are complementary to the above.

This article does not address the mechanism of cross-process Personal Config / Provider Registry update. The issue of Host, Agent, file watcher, revision confirm and execution preconformity should be done in independent studies with Todo and should not be added to the interim queries or UI substrate using the connectiontest.

The following experience issues have been completed and are no longer being implemented:

- History renaming no longer blocks unrelated Provider save;
- Incomplete Provider can save but cannot execute;
- Provider/Model tractor, tractor rebound and Dialog penetration tractor have been repaired;
- The Provider Activation has merged into a state button;
- The value of the Context, Max Output and JSON inheritance is the placeholder;
- JSON uses a fixed-altitude text box, which scrolls within the text box;
- The Model Dialog and Provider double-cylinder containers have a stable height and independent rolling;
- The domestic Provider is shown as a priority in the Built-in Config and new menus.

## 2. Bulfield Unified expression

### 2.1: The two are intertwined

Each editable leaf expresses two irreplaceable facts simultaneously:

```text
checked / unchecked
└─ current Effective Model Config The Bull value

Common boundaries / High bridges and borders
└─ Current is inherited as result / The existence of manifest Personal Overlay The leaves
```

The default font is not allowed. Additional characters such as modified font are not allowed. Personal Overlay is expressed only in style: when there are visible Personal leaves, the outer option box and the inner Checkbox edge use higher density; the inheritance value uses the ordinary edge.

The leaf has been modified by the Personal Model Config Rule, which is a rare example of a leaf that has not been deduced from the `personalValue!== inheritedValue`. The user explicitly writes a value that is the same as the Built-in current value, and remains Personal Overlay.

### 2.2 Components Range

The input type, output type and modelcapability are the same as the bloption components, sizes, checkbox and state styles:

```text
properties.input_format.support_*
properties.output_format.support_text
properties.supportsToolCall
properties.supportsJsonSchemaOutput
properties.supportsNativeWebSearch
properties.supportsMidConversationSystem
requiresMfjsToolSchema
```

Text that is locked cannot be edited: it retains the lock icon and the normal inheritance style, without the use of high-end and border frames disguised as Personal Overlay. PDF, Audio continuous and unaltered when editing other fields.

## 3. Model-level codes are all restoreddefault codes

delete Context, Max Output, Input format, modelcapability and other small restorebuttons next to a single field. The Model Dialog Footer retains only one fully restored default entry point and always displays the model for Built-in members and Personal Provider:

```text
PixCode Built-in Model Config Rules
                  |
                  v
       Personal Model Config RuleRare Overlay)
                  |
                  v
        Effective Model Config
```

The Personal Provider model is also broken down by the Built-in General Model Config Rules and superimposed on the Personal Rule, thus also having a restoreable inheritance base.

The buttonsemantics are fixed to: the complete Personal Model Config Overlay of the `providerId + modelId` current, which re-displays the Built-in Rules Effective values; it does not delete the Provider, Model Members, Model ID, Model Order or Provider Order. No Personal Overlay time button remains displayed but disable; any visible Personal time sheet is enabled. Clean space only modifies the dialog draft, and still performs atomic submissions by the cyan save processor; cancel cannot submit.

## 4. Window level success feedback

Provider/Model save and modelconnection feedback are unified into the notification layer at the bottom of the application window, rather than into the Provider content area, model list or page top:

```text
Application viewport
┌─────────────────────────────────────────────┐
│                                             │
│         Provider Settings scroll area       │
│                                             │
│                         ┌─────────────────┐ │
│                         │ Previous success messages  │ │
│                         ├─────────────────┤ │
│                         │ The latest success message    │ │
│                         └─────────────────┘ │
└─────────────────────────────────────────────┘
```

- The latest message is fixed at the bottom, with multiple different messages stacked upwards;
- Not displaying `dirty` text; saving, success, failure of the same savetarget using the same stable key as the default replacement;
- saving does not automatically disappear, success temporary stops, failure extends stops and provides retry/close;
- Provider savesuccess requires that the corresponding Provider is recognized; modelsave and modelconnectionmessage must display the Model ID, and the same model must display the Provider name or Provider ID when necessary;
- No change in the number of providers or models, or the rolling of the panel to the left, shall push the notification position;
- Toast containers must be located entirely within the viewport; the top headings avoid the mechanical application of the bottom container.

The notification component must replicate existing window-level feedback infrastructure; if the current infrastructure does not support stacking and replacement, the same store should be extended, without establishing a second private set of Toast states in Provider Settings.

## 5. Team Plan state must distinguish between unknown and unusable

The current Team Plan page merges the following two facts into `teamPlanUnavailable`:

```text
project API Key Defined by the service provider unavailable
                         +
Team quota No snapshot / Request is being made / requestfailure
                         |
                         v
               “Team plan not allocated”
```

This would make the drug unavailable to the public, even if it has not been misreported. What's worse, the state card used the result to block the subsequent Usage entitlement refresh, forming a self-lock: the first time no quota -> display not allocated -> no more refresh -> never allocated.

The state must divide:

```text
checking / unknown / request-failed
└─ Not to be displayed“Team plan not allocated”No rest or refresh

explicit unavailable
└─ Only the project API Key Or quota The authority response clearly states that it is not available to display“Team plan not allocated”

available
└─ Show the connection/State has purchased and allowed Account Overlay Regular release
```

The UI cannot directly force Provider `enabled=true` because of Team quota success, nor can it write Account Overlay itself. Account Resolver is still the only projector that the Provider can execute state; this clip only corrects the state machine and refresh access restrictions.

## 6. Runtime Headers use the official Schema of Registry Access

The direct cause of the Team Plan request failure is not the absence of the plan, but the Agent's runtime headers request carries the complete `providerConfig.access` in the Registry, while the App Protocol uses a different handwritten strict subset of Schema. After the two Schema drift, the Protocol sends the previous rejection parameters in the model request, and only displays `Model request failed`.

After the Todo 26 is completed, the `accountAccess` in the Runtime Headers request must directly copy the corresponding `account` branch of the official Provider Registry Access Schema, no longer maintaining the `{ type, family, planKind }` or other handwritten projections:

```text
Effective Provider Config.access
          |
          | The same official Schema / The same sequential shape
          v
Runtime Headers request.accountAccess
          |
          v
Host by family + mode Materials for the period of request
```

This piece shall not:

- The `.passthrough()` release protocol is used to swallow the unknown field.
- Maintain an Access DTO in the Adapter, Protocol and UI;
- To write the security validationmaterials, Ticket, JWT or Temporary Header back to Provider Config;
- Access Mode is inferred based on Provider ID, Model ID, Endpoint or pathname.

Runtime Headers request still only carries the static Access fact that the authentication request requires to be located and explained; the actual request period is Secret, which is returned and binding to the Model Request by the Host.

## 7. Implemented in order

```text
Todo 26: Access Type/Mode The contract exchange
                 |
                 v
Runtime Headers Schema Recycling officially Access
                 |
                 v
Team Plan Request for Regression

Bull Overlay Unified style
                 |
                 v
Model-level restoredefault
                 |
                 v
The following is a list of the topics covered:

Team State machine separation can be implemented independently and in parallel
```

Each piece is written first as a failuretest, then the production code is modified to a minimum. When testdiscovery needs to change a Config, Overlay, Registry or model selectionsemantics outside of this text, suspend implementation and request a ruling.

## 8. Test plan

### 8.1 UI with Overlay

- input, output and modelcapability use the same Boolean option DOM as the visual state;
- Checked is determined only by Effective values, and Personal is determined only by the presence of rare leaves;
- The display value is the same as the display Personal style when the inheritance value is still displayed;
- Text locks the field to maintain normal style; PDF/Audio remains intact;
- There is no single field restore button;
- All restoredefault plugins are always available on Built-in and Personal models and can be disabled without overlay;
- All restore and clear the complete Personal Model Config Rule, cancel no submission, save and re-inherit the general/specific Built-in Rules.
- Two complex JSON edit areas use only the boundaries of the fixed-altitude input box itself, without adding external boundaries, background or internal boundaries; MFJS pre-display other settings subset headings.

### 8.2 Save and success feedback

- Provider/Model save and modelconnection feedback display at the bottom of the Provider details tab on the right, not following the content rolling;
- Not render dirty; saving, success, failure using the same key, replacing, failure, staying longer and retry/close;
- modelsave and modelconnectionmessage contain the Model ID, and the model of the same name contains the Provider identity;
- Multiple messages stacked upwards and replaceable;
- The panel rolls to the left of the Provider, the long modelist and the mobile terminal layout do not change the notification point;
- In English, the dark theme and keyboard closure are consistent.
- Provider name, Base URL and API Key sharing at continuous input, save timers, flush instantaneous defocus, and no double submissions;
- Model Metadata Dialog is still controlled by explicit save/cancel, and not by default save breaks the transaction boundaries.

### 8.3 Team Plan

- The quota, loading, requestfailure does not display the team plan, and refresh is allowed.
- Unavailable authority is not assigned to display; available restore normal state;
- The state switch is not enabled by the UI to modify the Provider directly;
- Full Registry Access to `account/team-coding-plan` is validated by Protocol.
- Start, Individual, Team, Off-Peak and Runtime Headers parameters are consistent with the Mode compatibility of Todo 26.
- Team Plan request to obtain the request period materials before the model network is successfully called; when missing materials return accurate authenticationerror, not Schema error.

### The 8.4 regression boundary

- The `api-key` Provider does not enter the Runtime Headers request chain;
- Account Overlay,Start account model constraints and Provider Registry members are not modified by UI state machines;
- Desktop local and Web Remote continue are provided by the target environment host for request period materials;
- The freeze semantics of the Active Model has been unchanged;
- Provider/Model Drag, independent scroll, Dialog, shadows and fixed-height JSON editors are not returned.

## 9. Finished the standard

- All model bulb configurations in Settings have a uniform look and accurately express Personal Overlay sources;
- There is only one model-level restoredefaultentry point that is always visible;
- Save and connectionssuccess feedback stabilizes the right-hand side of the Provider details tab, with modelsuccessmessage as the identity;
- Provider text input simultaneously supports save and defocus instant save, without creating duplicate writing;
- Team Plan will no longer misreport unknown or request failure as unallocated and will no longer self-block refresh;
- Team Plan's Runtime Headers request strictly to duplicate the official Registry Access Schema and to complete the actual model request;
- The directional single measurement, `pnpm typecheck`, `pnpm lint`, affected UI E 2 E and macOS virtual regression are passed;
- The second set of Model Config, Account Access, Registry, Toast or connectionstate facts are not added.

## 10. Implementing the result

- The input/output format, capabilityfield and MFJS are all using the same Boolean Model Option; Effective values are determined by checked, the thin Personal sheets are expressed only through high-end and outer frames and Checkbox margins, locking Text without disguising itself as Personal;
- delete all single fieldrestoreentry points; model-level arrays complete restoredefault arrays always display, disable when overlay, and empty the model's complete Personal Model Config when submitted without deleting members or identities;
- The Provider/Model save and modelconnection intersect to the bottom of the Provider details bar on the right; saving, success, failure of the same object by key, replacement by default, stacking different objects upwards, modelmessage containing the Provider/Model identity; no longer display dirty, failure extends to eight seconds and provides retry or close;
- The text draft of the Provider name, Base URL and API Key automatically save after stopinput 800 ms, flush immediately when disconnected/Enter/switched; the same Provider has only one timer and does not submit the same draft repeatedly, and does not trigger the time save during the Chinese IME comma;
- Two complex JSON edit areas remove repeated external borders, background and internal borders, leaving only fixed-altitude input boxes; MFJS switches are inserted into other settings;
- Team Plan state machines distinguish loading, request error from service end clearly unavailable; the details page no longer locks itself permanently after the first missing quota, blocking entitlement refresh with the unallocated entitlement state;
- Runtime Headers request to use `pixcodeProviderAccountAccessSchema` directly. API Key, Start, Individual, Team, Off-Peak The five Registry modes are all subject to strict Protocol testing, and the old `planKind` form is rejected.
- Settings page, Usage and Loginrestore are no longer used to parse Registry Access with dynamic `pixcodeAccountAccessSchema`. The UI only transmits the `{ type, family, mode }` static facts, the Host's Account Request Auth Service and then, based on currentconnection parsing dynamics `planKind` with Team scope; Team usage source combines static `team-coding-plan` mode with subscription project facts, without rewriting the project identity to Provider Config;
- The modelselection grouping and the Official MCP credential analysis have also been cut to the formal static Registry Access Schema. Official MCP calls the Host to parse the current dynamic connection at the boundary and includes a consistency check on the previous two accounts accesses; the same Family simultaneously enabled normal plan and Off-Peak, settings and Usage are parsed according to the exact Provider ID, and no longer require the only Provider to be parsed under Family;
- The maximum output token of the bugfix 03 is duplicate JSON entry pointsyncdelete, the only digital entry point to generate the complete `LimitOptionSpec` at inherited limit certainty;
- The Config Rule preview of the new Personal Model is only used as `inheritedConfig` and input placeholder, no longer replenished as user input; the context, input output format and capability provided by the Built-in general rule will not be miswritten as Personal Overlay when submitted;
- UI,Team Plan,Shared Protocol,Model Selection and Official MCP routing tests are passed; the root `pnpm typecheck` and `pnpm lint` are both warning with the Lint only retaining the 34 bar repository, and the round of file format modification check is passed;
- The `12,463 passed / 25 skipped` is the only two Server CLI ZIP cases that are not related to this round; the `ENOENT`, Provider/Model/Account/Settings regression, has no failure when the external command is started, because the current host has not installed `zip`.
- Linux Desktop E 2 E has been completed but the host is missing `xvfb-run`, and Electron withdraws before entering the caseassert. The environment blocking and macOS' latest development chain testing process did not disguise itself as automation, and continued as a pre-release authentication item.
