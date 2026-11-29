# Todo 40: Provider settings and Automation model interfaces

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> The following Desktop graphics E 2 E are not standardized by the Todo 78, and the Todo is no longer separately edited.

> state: Completed ((Desktop Instance E 2 E Blocked by the current Linux environment missing `xvfb-run`)
>
> The date of the event is 2026-08-28
>
> Source: Provider Settings, Experience with Team Plan upgrade entry point and Automation Newly built Taskregression

## 1. Target

The Todo summarizes five interactive questions that have been resolved, not new Provider, Model or Automation abstractions:

1. Restore the original Family, Individual/Team Audience and the specific Team Plan 3D intent.
2. Provider settings page restore standard `max-w-4xl`, with only standard `max-w-2xl` extension for the Model Config dialog;
3. delete the `modelsReadOnly` that bundles modeledit, activate, add delete and connectiontest together;
4. Account Provider only hides Endpoint, API Schema and accountcredential, modelcontinue using the standard Effective Model editcapability;
5. Automation is no longer a virtual `inherit/default model` mode, and the newly created task directly consolidates specific models and reasoning.

## 2: Coding Plan upgrades planned

```text
Selected Account Provider
├─ provider family  -> account providers
├─ plan audience    -> personal / team
└─ team plan key    -> Specifically Team PlanOnly team entry points
          |
          v
CodingPlanUpgradeDialog
          |
          v
Embedded Website URL / Bridge
```

- The Team Provider ID must enter the standardized boundary of the Coding Plan upgrade entry point and cannot be unified into `null` at the dialogentry point; this should not include the Team Provider in static plan navigation candidates;
- `providerId` continue to decide on Family;
- `initialAudience` continue to decide on individual or team pages;
- `initialTeamPlanKey` continue to express the specific team plan of userclick;
- Status Card cannot write all upgrade/renewalentry points as `personal`;
- WebView must explicitly receive purchase intent to start, and Telemetry's `purchase_audience` cannot concur with the routing protocol;
- managemententry pointcontinue uses the personal/team management address in Family Spec to separate from the Purchase WebView responsibilities.

## 3. Provider settings page model behavior

```text
model.builtin
├─ true  -> Model ID Fixed, not deleted
└─ false -> Model ID Can edit, can delete

All models
├─ Can you edit Personal Model Config Overlay
├─ Can you change it? enabled
├─ Can participate in the ranking
└─ There is a formal test handler The connection test is available
```

- delete all transmission of `modelsReadOnly` and its contents from Account Detail to Model Row;
- deletemodeltest for the UI guess access to the API Key of the form, `readOnly` and `model.executable`;
- The test button is only displayed when there is formal testcapability and is disable only when requested.
- The default error is returned by the formal Model/Registry test chain.
- The Account Team / Individual / Start page does not display Endpoint, API Schema or account credential;
- The Account Provider's modellist directly displays the Effective Provider Config and allows standard Personal Overlay edit.
- Built-in API Key Provider still shows and locks Built-in-owned Endpoint/API Schema, field level only read capability and not deleted.

## 4. The layout is

- The provider settings pagerestore shares `max-w-4xl` content width;
- Model Config dialog is maintained at `max-w-2xl` and does not continue to expand;
- Not scrolling through the entire page by extending the repair dialog or details;
- Desktop, Web and narrow windowcontinue use existing responsive and independent scrolling structures.

## 5. Automation specific model

```text
Target Host ModelSelectionView ready
              |
              v
preferredSelection
              |
              v
Specifically providerId / modelId
              |
              v
model Option Spec The default reasoning
              |
              v
Save the full modelSelection
```

- delete `INHERIT_MODEL_VALUE` with the default model of the Workspace;
- After creating new tasks, modifying the old editrecord for missing models and switching to the target workspace, the `preferredSelection` of the target host is used to initialize the specific selection;
- The UI always displays specific models and specific reasoning;
- The user selection model is no longer covered by the subsequent View update;
- The default is not to create an implicit default, but to maintain the explicit non-submitstate when there is no `preferredSelection`;
- Create input alwayswrite complete `modelSelection`; Update continue allows `null` to be explicitly cleanup value only for existing protocols, and this form does not play as such;
- After the model changes selected, the reasoning is corrected by the target model Option Spec; Automation uses the modeldefaultlevel, no longer using the minimum level rule of the auxiliary modeltask.

## 6. Test and completion standards

- The test demonstrates that the Team Provider can open the WebView of Family, Audience and Team Plan Key;
- The URLs of individual account providers, personal / team will be unstrung to start the intent;
- Provider single test proves that the Account model can be edited, activated, tested, and the Builtin model cannot be deleted or ID changed;
- Automation single test demonstrates `preferredSelection` initialization, specific selection persistence, workspace switching and no available model failure mode;
- Desktop E 2 E covers Team upgrade entry points, Account modeledit/test, and Automation can be submitted without manual selection;
- Perform the affected monometer, Desktop E 2 E typecheck, Root `pnpm typecheck`, `pnpm lint` and `git diff --check`;
- Review confirm that there is no new Provider permission DTO, default model sentinel or second model set.

## 7. Implementing the result

- Coding Plan upgrade entry pointrestore `providerId + audience + teamPlanKey`, account providers are no longer in line with individual/team entry points;
- The Provider settings page restore `max-w-4xl`, the Model Config dialog is maintained at `max-w-2xl`;
- delete `modelsReadOnly` and modeltest for the API Key of the form, read only state and executable UI pre-determination;
- Account Provider continuehide Endpoint, API Schema and account credential, but model uses standard edit, activation and testcapability;
- Automation delete `inherit/default model` virtual mode, initialize with target host preferred and save specific model and reasoning;
- The built-in model is still guaranteed by `model.builtin` separately that ID cannot be changed, and member cannot be deleted.

## 8. Verifyrecord

- Provider / Coding Plan / Automation Directional Single Measurement: 318 is approved;
- Unit of total quantity: 1492 testfile, 12730 item passed, and another 1 testfile / 25 item has already been skipped;
- `packages/ui` TypeScript: passed;
- Desktop E 2 E TypeScript: Passed by;
- The following is the list of the most commonly used methods of measuring the number of roots in a given country: `pnpm typecheck`
- Root `pnpm lint`: 0 error (the 33 clause has a warning);
- This round 28 file format check: Passed; the root `pnpm fmt:check` is blocked by the illegal HTML of both binary `gb2312.js` and Electron fiddle in the warehouse, and is not related to this round file;
- The first is the "City of the Dead". `git diff --check`
- Automation Desktop E 2 E has completed production build, but the WebDriver startup phase is unable to create a Chrome session due to the lack of a `xvfb-run` native; this is a test running environment blocking, not a scene assert failure. Virtual interaction is still required on macOS with display environment or Linux environment with installed Xvfb.
