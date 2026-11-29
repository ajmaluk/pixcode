# Todo 83: Account Provider entitlement state and receipt of the process of closure

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> State: The first round of closures has been implemented
>
> The date of the event is 2026-09-04
>
> Source: Start Plan to be implemented after receipt; model settings page state exception; and reset page jump behavior after receipt

## 1. Target

Fixed Account Provider in the current but not yet in effect state that the current is in effect but not currently available model current is not selected, to avoid confusing account rights, settings page views, currentconnection and model options into a bullet value.

This Todo only deals with Account Provider state analysis, user interface processes and projected after-running, without changing the existing configurationsemantics of ordinary Built-in Providers, Personal Providers or Off-Peak.

## 2. Fixed data levels

```text
ProviderFamilyConnectionSelectionSettingspersistence
  └─ The user is on every Family Selection's connection method

Account Provider StateWhen running
  └─ Each refresh is based on account credential, rights interface, model./Quotaresult recalculated

Account Provider Config OverlayConfiguration projection when running
  └─ Only provided Provider Runtime Facts about account configuration required
```

- `ProviderFamilyConnectionSelectionSettings` continue to use existing fields, not new to each Provider's `current`, `visible` or `entitled` persistencefield.
- `current` is derived from current Family's connectionselection, and is only applicable to switched Account Providers (Start, Personal Coding Plan, Team Coding Plan); ordinary Built-in, Personal Provider, and Off-Peak do not use the concept.
- Account Overlay only carries the account configuration and dynamic model members needed to run, not the settings page showing state.
- This Todo is not a new persistencemigration; selection data is still interpreted by existing Family selectionsemantics.

## 3. Unified Account Provider state

Account Provider Resolver must be focused on generating stateresults, UI, Registry and Model Selection must not be repeatedly judged:

```ts
{
  (availability, // available | pending | unavailable | unknown
    entitled, // Current: Is the account entitled to use the current
    effectiveAt, // The first is that the current system is not in place.
    current, // current Family Whether the connection method was selected
    models, // Model members returning accounts
    executable, // Whether there is an executable model
    selectable); // If you can access the current model selection
}
```

### Map of the upper state of 3.1

Prioritizing the existing `available`, `unavailable`, `unknown` semantics, adding only the explicit `pending` indicates future effect, not the state of re-guessing different pages.

```text
available
  -> entitled = true

pendingReceivedeffectiveAt In the future
  -> Settings page to display
  -> entitled = falseCurrent is not available
  -> Keeping effectiveAt

unavailableService end clear current no rights or account unavailability
  -> entitled = false

unknownThe Internet/The service end cannot confirm for a while
  -> Keep the last display state, not hidden by a failure
```

If the upstream plane returns simultaneously to the `effective_at`, the upstream field cannot be transcribed silently into another meaning. The original time and source state should be retained, and the resulting data should be expressed clearly by the central mapping, but the current does not apply, and the test should be added to illustrate the mapping.

### 3.2 Exhibit, execute and select boundaries

- Account Provider appears on the settings page and is determined by the result of the Account connection displayed in the unified state; not to be confused with the static `visibility` in the Built-in Provider Config.
- `entitled` only indicates whether the current account rights are already available.
- `executable` depends on whether there is an executable model; even `entitled=true`, no model can be executed.
- `selectable` is only available to current connection and an account provider with an executable model. The Provider that is in effect, unselected, unmodelled or unusable cannot access Model Selection.
- The absence of a model simply means that the current cannot form a valid Model Selection; the account provider cannot be deemed unauthorized and cannot therefore lose its state or configurations snapshot. Provider requests are kept in the Registry according to the existing Runtime projection rule, but cannot generate an executable model request.
- A Family can query Start, the state of the Personal Coding Plan and the State of the Team Coding Plan simultaneously; it cannot assign any other connection error as unauthorized because one of the connections is currently selected.
- Only the current-selected Account Provider projected into the Registry when running; the current already has a voltage that is not the same as the current current is using.

## 4. Start Plan Get and jump

### 4.1 After the success of the exhibition

- To obtain a success card, you must retain the result state and display the `effectiveAt` (e.g. 09: 00 generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated generated
- The remaining pumps know the resulting operation of pumps and pump model settings; they cannot provide a pump that switches to the Start Plan immediately to begin experiencing the pump path.
- When the current connection is in effect and an executable model is available, the user activates the click button to start the current connection experience; read the latest state again before clicking, and cannot directly switch the old snapshot based on the success of the click.
- The current connection is not automatically changed.
- The current available for the experimental version of the model can only be met in the latest state when the current available for the model version is available; the current available for the model version is not available; the state unknown, the unknown, the explicitly unavailable or the lack of model, and the operation that will result in the switch are not provided.

### 4.2 Settings page manually entered

The user can still manually view the effective Start Plan state and time from the Modelsettings page, but the state cannot appear in the current model selection machine, nor can it generate invalid Model Selection.

### 4.3 Unlawful Jumping Protection

All Provider jumps initiated by the receiving page or other entry point must veriytarget:

- The target provider does not exist;
- The target provider cannot be displayed;
- The target provider has not obtained the current rights;
- Target Provider has no executable model.

When encountering an illegal target, the error should be clearly displayed and returned to the stable page, and the settings page should not remain in a permanent loading or blank state. The protection focuses on the jump entry point, not the copy of a set of judgments on each page.

## 5. Activity card refresh

Restore staging previews refresh behavior of existing activities: state is visible again, login, can refresh after completion; retains last valid result when the network temporarily fails. The current branch can't remove the current branch's wrongly deleted routing/refresh logic as an unrelated cleanup to this Todo. The specific routing interval is not part of the Provider abstract and can be implemented along existing lines.

## 6. Acceptance focus

- Unrealized, already validated, validated but without model, validated and with model, query unknown five states can be correctly displayed and restored.
- Current uses the Personal Coding Plan, and the rights of Team and Start remain separate queries; the connection that already exists but is not selected will not enter the current Model Selection.
- Start Plan can be seen when it is in effect; it does not automatically switch when it is in effect, and active switches start to experience switching when it is in effect and executable.
- No valid model selection is produced without a model available; the results of the Provider page, Registry and Model Selection are consistent.
- Illegal Provider bouncing will not be carded dead and will not damage the user's current page.
- The card is retrieved after logging in, re-displaying, retrieving and short network failure.
- State display and entry point behavior on the desktop end and Web/remote end; desktop graphics E 2 E running back on the MacBook Pro; not changing the boundaries of the message links between desktop continuous and Web replayable.

## 7. Relationship with the existing Todo

- Todo 50 / 51 has defined the existing boundaries of Provider configurationenable, account privileges and Off-Peak; this Todo does not restore the Provider top layer `enabled`, nor does it change the static hide configuration of Off-Peak.
- Todo 69 / 70 / 71 / 72 is responsible for rolling back compatible, old data migration and Model Selection restore; this Todo does not contain new selection migration, nor does it allow Account state to cover the user selection that has been restored.
- Todo 76 is responsible for the Built-in Config sublayer; Todo consumes only its unified Provider/Model Effective configuration, and does not use dynamic rights to write Built-in Template.
- Todo 78 is responsible for the Desktop Provider E 2 E default measurement; the Todo state matrix and the derivation process should be integrated into the E 2 E intercept, without replacing the real interface verify with a unit test.
- Todo 81 is responsible for the failure of the model selection prompt by the scene closure; this Todo only defines the state of the Account Provider and jumps the prefix, not misrepresenting the valid rights of the Composer migrationerror.

## 8. Not a target

- The account provider is not a regular personal provider.
- Do not delete Family connection selection persistence, nor do you know the `current` persistencefield of each Provider.
- The dynamic state of the Account Provider is not used to translate the normal Provider Config `visibility`.
- The first is that the user is not forced to switch to the Start Plan because the user has already received the Start Plan.
- Account Provider without available model does not replace the first one with a default model or Provider list.
- Automatic coverage repairs are not added to the history configuration of the error migration and writtenedisk; such cases continue to be handled manually.

## The first round of implementation of the 9 record (2026-09-04)

The first step in the process of changing the principle of the jump ban is to click the button with a clear behavior risk. The existing code already covers the following existing behaviours:

- `CodingPlanAvailabilityResult`'s `available / unavailable / unknown` is generated by service layer unification; the future validity of the Start Plan is analyzed by the `effectiveTime` in the rights snapshot and is displayed and disabled in the result dialog prior to use.
- After success, the refresh activity preview, privilege snapshot and Provider Settings are still in parallel; the success result is retained when network failure occurs, and the addiction to failure is not reduced once.
- Family selection is still the only persistenceconnection selection, with no new Provider-level `current`, `visible` or `entitled` field.

The new round of definitions is fixed:

- `ManualClaimPlanBanner` is a centralized access lock using the latest `ProviderSettingsView` after the user click-through experience begins.
- When the Provider refreshfailure, the target Provider is not present/unexecuted, or there is no model of `executable` and `selectable` at the same time, do not write `providerFamilyConnectionSelections`, only to indicate that the Start Plan current is not available.
- Access success but privilege queryfailure still retains the success dialog; only the Provider's latest View allows switching through the lock.

verify:

- The results of the test were: 7 file, 94 tests passed.
- `pnpm typecheck`: Passed by.
- `pnpm lint`: through the stock already there is a 40 article warning, 0 error; this round does not have new error)

This round does not show the rights snapshot, Provider Runtime and Settings forcing merge into a repeat DTO; they currently show the rights snapshot at the consumer service level, respectively, account availability, Provider Settings View and Rights Display. If the data contracts of the three are to be merged, the proof of the cross-page repeat state must be obtained and the Todo must be separately removed to avoid introducing a second set of caches or more complex asyncsync for the Unified System.
