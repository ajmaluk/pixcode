# Todo 32: Team Plan settings page and the Effective Provider border closure

> State: Finished
>
> The date of the event is 2026-08-27
>
> Source: Team Plan settings page experience with Provider Refactor
>
> The following is the list of the most commonly used names for the name of the country: [`Todo 27`](./todo-27-provider-settings-dogfood-closeout.md) [`Todo 17`](./todo-17-provider-registry-settings-authority-boundary-closure.md)

## 1. The problem is

The Team Plan settings page currently compresses the navigation identity, Effective Provider, account connection, plan privileges, quotaquery and error display into the same `ModelProviderNavItem`. The details page then uses plan `status` to decide whether to render the entire Provider configuration area:

```text
Provider Configuration facts
accountconnectionstate
planpurchasestate
Team quota query
Team Project API Key state
page Navigation information
        |
        v
ModelProviderNavItem.status
        |
        +-- purchased -> Plan card + Provider/modelconfiguration
        `-- Other states  -> Just a plan card, hide Provider/modelconfiguration
```

The actual entry requirement is `dedicatedProvider!== null && status === "purchased"`. Therefore, the quota is loading, requestfailure, project key is not available or the service end is not clearly allocated, and the existing Effective Provider, model list and Personal Model Config editentry point disappear together.

Current implementation also does not allocate nickel through `statusLabelId` counter-recommended team plan, and merges into `unavailable` for several reasons:

```text
The service end is not clearly allocated ───────────────┐
Team Project Key Not to be used ─────────┤
quota requestfailure / State Unknown ───────┼─> unavailable / teamUnavailable
quota Loading and no snapshot ────────┘
```

This makes the default planstate card display error as the authority for the default Provider configuration, and also makes the temporary unknown error reporting that the server has been clearly determined not to be allocated.

## 2. The boundaries of authority have been decided

### What is 2.1 ProviderSettingsView?

`ProviderSettingsView` is not a new configuration layer or second configuration authority. It is a read-only projection of the same official Resolver result to the settings page:

```text
PixCode Built-in Provider Config
             |
             v
Account Provider Config
             |
             v
Personal Provider Config
             |
             v
Effective Provider Config
             |
             +-------------------------+
             |                         |
             v                         v
ProviderSettingsView              Provider Registry
Full settings projection                      Only full and executable members
```

`ProviderSettingsView.providers[].effectiveConfig` and `models[].effectiveConfig` are the final result of the settings page showing the Provider/Model. `effectiveBuiltinConfig`, `personalConfig`, `personalExactConfig` and `issues` only add the information needed for editing sources, restoredefault, rare save and fixing incomplete configurations, and do not participate in the second overlay.

The settings page cannot read only the Registry, as disabled or incomplete Providers/Models will be excluded from the Registry, but must still remain on the settings page for users to view and repair.

### 2.2 Renderer does not understand Account Overlay

Account Provider Config is only upstream from Resolver to participate in the creation of Effective Provider Config:

```text
Built-in -> Account -> Personal -> Effective
```

The Provider settings page must not re-read, apply or infer from the Account Overlay `enabled`, model members or Access. The final `effectiveConfig`, `models`, `enabled`, `executable` and `issues` are read in the page unified. `ProviderSettingsView`

The static account access request for team entitlement/usage request is also obtained from the `effectiveConfig.access` of the selected Effective Provider; the current Team connection `productId / organizationId / projectId` is from the navigation selection, only as the context of this rights/quota request, without rewriting the Provider Config,Account Overlay,Personal Config or Registry.

### 2.3 Planstate does not have Provider configuration visibility

The Team Plan page is fixed and consists of two independent projections:

```text
ProviderSettingsView
└─ selected providerId
   ├─ effectiveConfig
   ├─ effective models
   ├─ enabled / executable
   └─ Personal edit source
             |
             v
      Provider Configuration area

Team Plan selection
├─ productId
├─ organizationId
└─ projectId
             |
             v
      entitlement / quota
             |
             v
        Planstate card
```

The two projections are combined only in the right-hand detail layout. The planqueryresult can affect the status card, quota, retry and purchase/management operations, but cannot determine whether an Effective Provider, modelist or model entry point exists.

## 3. Target page structure

As long as there is a current Team Provider in `ProviderSettingsView`, the right side always maintains the same Provider page:

```text
┌─────────────────────────────────────┐
│ Provider Title, state and connection       │
├─────────────────────────────────────┤
│ Team Plan State card                    │
│ Organized / project / quota / error / retry    │
├─────────────────────────────────────┤
│ Effective modellist                  │
│ Model A                  [Switching][edit]│
│ Model B                  [Switching][edit]│
└─────────────────────────────────────┘
```

- Team Provider modeldisplay, sort, turn on and personal model config editcontinue using the Unified Provider settings component;
- Start Plan's account-specific model members remained with the read-only boundaries, and Todo remained unchanged.
- The Individual / Team Coding Plan page completely hides Endpoint and API Schema. This is just a projection of the settings page product: fieldcontinue is kept in the Effective Provider Config and is for Registry/Runtime use, and the renderer is not copied, deleted or covered.
- Access account is also not displayed as an editable form field.
- When the provider disabled, configuration is incomplete or plan is not available, the model can still be displayed and edited, but the fact that it cannot be executed must be accurately displayed;
- Provider displayloading mode while loading; when loading is indeed missing, display Provider configurationexception, cannot be disguised as unpurchase or unallocated.

## 4. Statesemantics

The Team Plan state must retain a clear reason and cannot be inferred from the general `statusLabelId`:

| state                    | Plan card behavior                                               | Provider configuration area |
| ------------------------ | ---------------------------------------------------------------- | --------------------------- |
| checking                 | Displayloading, clearing the previous Team quota                 | Provider is on display      |
| available                | display team identity and quota                                  | display                     |
| explicitly-not-allocated | Clear display team plan not allocated                            | display                     |
| credential-unavailable   | display Project Key/credential reasons and available operations  | display                     |
| request-failed / unknown | display obtains failure and allows retry, not called unallocated | display                     |
| provider-loading         | display Provider loading                                         | Displayed editor            |
| provider-missing         | display independent configuration with exception                 | The plan is not a fake.     |

Specific types can be duplicated with existing upstream differential results or created by a localized differential merger of pages, but can only be used as a plan card View State, cannot enter Provider Config or become a second Account/Registry state.

## 5. Implementation of the program

### 5.1 First fixed failures test

1. Provider exists and Team quota is still rendermodellist while loading;
2. Provider is present and remains a rendermodellist and editentry point when quota request failure occurs;
3. When the provider is present and the service end is not explicitly assigned, the display is not assigned a prompt but remains a rendermodellist;
4. The real reason for the failure of Project Key is that the display is not available, and the Provider configuration is still in place;
5. Provider and plan failures are not available using different UI states;
6. Team and Start's modeleditpermission differ, not being unified by shared components.
7. Individual / Team Coding Plan page does not render Endpoint and API Schema; hide cannot change save payload or running configuration.

### 5.2 Removed the error access

- delete the render access to the entire `status === "purchased"`; `InlineEditableProviderCard`
- Only the current `providerId` can be parsed in `ProviderSettingsView` to the configuration area that the Provider decides on;
- `CodingPlanStatusPanel` is always an independent `statusSection` in the Provider details;
- The modelist only consumes the `models` of the current Provider View and each `effectiveConfig`, not from the entitlement data model members.
- Individual/Team Coding Plan Fixes the closeconnection fact area when using the Unified Provider editor; no endpoint, API Schema may be re-exposed to the display modelist, or the Account Provider DTO established after the deleted field is removed.

### 5.3 Disconnects navigation identity and page facts

The `ModelProviderNavItem`'s responsibilities were narrowed, making it a key expression of navigation and connection selection:

```text
Navigation identity
├─ key / type / label
├─ providerId
└─ Team productId / organizationId / projectId
```

Provider details are separately analyzed from `ProviderSettingsView` by `providerId`; plan cardstate is separately analyzed from entitlement hook by Team selection. The DTO can't be continued to carry and cover the Provider, quota, purchases and error states at the same time.

If the one-time constriction type is expanded unrelated to the Family page change, a single-page projection and migration call party can be established first, and the old branch where the Provider details exist must be deleted with `status/statusLabelId` control.

### 5.4 Cleanupstate push back

- delete comparison of `selectedTeamPlanUnassigned` with `statusLabelId`;
- delete the logic of `apiKeyStatus=unavailable` to unify `quota unavailable` after merging with `teamUnavailable` for life;
- requestfailure, loading and no matching snapshot can only be expressed unknown, cannot express unallocated authority;
- Only when the authority response clearly demonstrates that there is no Team allocation/quota is the display team plan not allocated;
- The state card button determines retry, reconnection or management plan based on a clear reason, rather than showing the back-up behavior of the document.

## 6. State Owner and submit boundaries

| The facts                        | Authorized Owner                  | Page Projection             | What is persistence?        |
| -------------------------------- | --------------------------------- | --------------------------- | --------------------------- |
| Effective Provider/Model         | Provider Config Resolver          | `ProviderSettingsView`      | From official Config source |
| Personal Provider/Model edit     | Personal Config Repository        | Settings Draft/Facade       | Yes, I did.                 |
| Provider execution               | Resolver + Registry Integrity     | `enabled/executable/issues` | Not an independent field.   |
| Team current connection identity | Family connection selection       | Navigation selection        | Both settings               |
| Team plan, quota and error       | Entitlement/Quota Service         | `CodingPlanStatusPanel`     | There is only one cache.    |
| request period credential        | Host Account Request Auth Service | Not in settings             | No, not at all.             |

## 7. Invariant and out of scope

It must be maintained:

- The overlay order is still Built-in -> Account -> Personal;
- Model Rules are still backed up for Built-in + Personal, Personal;
- Renderer does not re-execut the Overlay, Complete Validation or Registry access algorithm;
- Account Overlay can still be restricted to the Built-in account Provider, but only reflected through Resolver in Effective result;
- The Team quota/entitlement UI does not directly modify the Provider `enabled`;
- Disabled/incomplete members are visible in Settings, and only complete executable members are retained in the Registry;
- Team scope does not write Config back; connectiontest and real requestcontinue through the official Registry/ModelFactory;
- Individual/Team pagehide Endpoint/API Schema only affects UI visibility, while Effective Config and ModelFactory installations remain unchanged.
- Desktop, Web and mobile sharing of settings; not changing desktop continuous, mobile replayable, remote workspace or model selection lifecycle.

The book Todo is unchanged:

- Account Overlay generates rules and priorities for the business;
- The service-end interface agreement for team entitlement, quota, billing;
- Start Plan's account model whitelist semantics;
- Request Auth, Runtime Headers and model network protocols;
- Remote Provisioning, release products or real accountverify.

## 8. Verify the matrix

| Provider View         | Team state               | expected configuration area              | expectedstate card                           |
| --------------------- | ------------------------ | ---------------------------------------- | -------------------------------------------- |
| Available and enabled | available                | Full display, editable Personal field    | Quota is normal                              |
| Existing but disabled | available/unknown        | display and accurate markup not executed | State of the Union                           |
| The existence         | checking                 | display, not flashback modelist          | loading                                      |
| The existence         | request-failed           | display                                  | Get the failure + retry                      |
| The existence         | explicitly-not-allocated | display                                  | Not clearly allocated                        |
| The existence         | credential-unavailable   | display                                  | Credential reasons                           |
| Loading               | The arbitrary            | Provider loading                         | State must not disguise itself as unpurchase |
| It is a real loss.    | The arbitrary            | configurationexception                   | The plan is to preserve the facts.           |

Automation covers at least:

- Effective Provider/Model generated by Resolver goes to the settings page as before via `ProviderSettingsFacade`;
- Account `enabled/models/access` is not merged into Renderer twice;
- Personal's last layer of coverage is still represented by Effective result, savecontinue generates a sparse Overlay;
- Team state changes only to the renderplan card, without unloading the modellist or losing the modeledit Draft;
- Provider/model sorting, switching, editing, connectiontest and save feedback are not returned;
- The Chinese language, dark themes, desktop and narrow screen layouts are available.
- Provider UI routing monometry, `pnpm typecheck`, `pnpm lint`, file format check and `git diff --check` are approved.

## 9. Finished the standard

- Team Plan's arbitrary planquerystate no longer controls the existence of the Effective Provider configuration region;
- The settings page is consumed only through the `ProviderSettingsView` final Effective Provider/Model, without account overlay;
- Navigation identity, Provider settings fact and planstate form at least three independent links on page projections;
- The unallocated team plan is generated only by the fact that the authority has not allocated the allocated team plan, and is no longer generated by error, loading, credential issues or i 18 n label reversals;
- The model list is always visible when the provider is present and can be sorted, activated and personal model configured according to existing permissions support;
- The Individual / Team Coding Plan page does not show the Endpoint and API Schema at all, but still uses Effective Provider Config when running.
- The second set of Config, Overlay, Registry, Plan or Account Access authority is not known.

## 10. Implementing the result

- Team/Individual Provider details are changed to `providerId` from `ProviderSettingsView` to accurate analysis, no longer using the expired Provider copy in the navigation item as a page fact; View has completed loading but the target Provider is missing display independent configurationoneexception.
- The planstate card and the Provider configuration area have removed the render access ban. When Team quota loading, failure, and Project Key are not available, existing Effective Provider and Modellist are still displayed.
- `not-allocated` and `credential-unavailable` became the obvious cause of pagestate; the state card no longer acts as a back-up business through i 18 n label, and quota restore eliminates the old n states.
- Team/Individual pagecontinue repeatedly uses the Unified Provider editor, but the hiddenconnection configuration area is fixed with the API Key area, so the Endpoint and API Schema are not on the page; the Effective Provider Config,Registry and ModelFactory data are not deleted.
- Start Plan maintains both read-only model and purchase access, this time without changing account model whitelist semantics.

Verifyresult: Provider UI-directed test 220 passes; unit test 1470 passes a single testfile; 12480 passes a test bar with a different warehouse already skipping it; root `typecheck`, `lint`, this round file format check and `git diff --check` passes. The entire `fmt:check` will still be blocked by the warehouse's existing Electron example HTML grammar and GB 2312 fixture, which has been formatted separately.
