# Todo 36: Provider Family Intersection between Right Symmetry and Failuresemantics

> state: Completed ((Subsequent Todo 57 has completed full warehouse regression with macOS Provider E 2 E live run)
>
> The date of the event is 2026-08-28
>
> Source: Provider Refactor merge code Review, Start Plan/Team Plan Reset of the problem
>
> The following documents are associated with [`Z.AI / account provider Start Plan Provider`](../../../zai-start-plan-provider.md), [`Todo 32`](./todo-32-team-plan-settings-effective-provider-boundary.md), [`Provider Family Merge`](../../../model-provider-family-merge.md)

## 1. Background and conclusions

Z.AI and the account provider are the structural symmetry of the Provider Family; each family contains the API Key, Start Plan, Individual Coding Plan and Team Coding Plan Provider. Start Plan is a standalone connection that can be shared with a paid Coding Plan and explicitly selected by the user, rather than fallback after a Coding Plan queryfailure.

However, the implementation still has a multi-round history fixing shape: the same set of Family Provider IDs are mapped through `family === "zai"?...:...` repeatedly in UI, OAuth restore and privilege queries; the Z.AI/account provider query is copied into four Hook links; the old annotation still claims that Coding Plan will disable Start fallback; some pages even push back by showing the name Family. The default default is not the same as the default default default.

The Todo does not change the design of the existing plan product, but completes the following:

1. Z.AI and account provider are coordinated entirely by `ModelProviderFamilySpec`;
2. Start, Individual, Team uses the same set of defined/unknown/failed statesemantics;
3. The real API, authenticationmaterials and Team scope differences continue to remain within the Service/Adapter boundaries;
4. The selection is only destroyed when the authority result clearly proves that there is no authority to benefit;
5. UI no longer constantly pushes back from the name, document or account provider Provider Family.

## 2. The model of the domain that has been decided

### The 2.1 Family is a static topology.

`packages/shared/src/model-provider-family.ts` in `MODEL_PROVIDER_FAMILY_SPECS` is the only mapping of the family to each Provider identity:

```text
ModelProviderFamilySpec
├─ id
├─ label
├─ oauthProviderId
├─ apiKeyProviderId
├─ startPlanProviderId
├─ individualCodingPlanProviderId
└─ teamCodingPlanProviderId
```

UI, OAuth restore, plan navigation, privilege queries and Team item constructs may not replace the Z.AI/account provider Provider ID control panel, nor may they use binary one-third-word expressions to duplicate the mapping.

Family specific page addresses such as purchase, management, registration and so on are also part of the Family presentation/product metadata. They should be accessed from a single Family element source and cannot be hidden in a common Team item construct function.

### 2.2 Plan is an independent connection, not a fallback chain

```text
One of them. Provider Family
├─ Start Plan
├─ Individual Coding Plan
└─ Team Coding Plan
```

- Start entitlement is a separate query when there is a corresponding Account Access;
- Individual and current selected teams use their respective stable Provider IDs;
- Team query is also provided with `productId / organizationId / projectId`;
- Coding Plan is effective and cannot hide Start, prohibit Start query or cover users who have selected Start;
- Start is not valid and cannot cover the user's explicit selection of the Individual/Team;
- Automatic selection is only used in cases where no retainable selection or currentselection has been explicitly declared invalid by the authorityresult.

### 2.3 Statesemantics must be symmetrical

All planconnections unify three types of facts:

```text
Identify the availability
└─ It works. subscription / quota / remaining The Facts of Authority and Benefits

Identifying the Benefitless
└─ The current protocol is back on the server. no_plan

Unknown for a while
├─ loading
├─ request is wrong
├─ unavailable
└─ Incomplete or unclassifiable snapshots
```

Temporary unknowns cannot project addiction without purchasing a plugin, nor can they disrupt current-saved connection selection. Only the uncertain-benefit-based start-entry point or trigger can be automatically removed.

`not_authenticated/not_configured` does not independently decide connection selection in this set of plan proof state machines: Account Source has been confirmed unconnected, the external layer `accountConnected` is projected directly as `disconnected`; the active logout is responsible for the OAuth,Account Source and Provider Family cleanup links. Entitlement cannot be mistaken for a non-purchase buyer based on whether users have withdrawn from the service or whether they have been pushed back.

### 2.4 Symmetry is not the same as deleting protocol differences

The following differences are a normal fact and must be maintained:

- Start Plan uses the balance/interest interface and may return to current accounts exclusive model members;
- Individual uses personal accounts in context;
- Team needs a complete product, organization and context for the project;
- Z.AI and the account provider can have different Endpoints, OAuth, registration pages, purchase pages and management pages.
- The specific request header, credential access and service end error protocol are the responsibility of the Service/Adapter.

The correct boundary is the top layer sorting and state machine symmetry, the difference is that the Spec/Access Context input and the bottom protocol implement their respective processing chips, rather than letting the UI judge Family or Plan Kind everywhere.

## 3. Discovery issues have been resolved

### 3.1 Start Temporary unavailability is considered invalid in the restore link

Settings page navigation is already ensuring that `checking/unavailable`'s selected Start remains, but `resolvePreservedStartPlanSelection()` does not retain the same return string for all non-empty and non-active snapshots. Service returns when the network fails:

```ts
{
  unavailableReason: "unavailable",
  subscription: null,
  quota: null,
  remaining: null,
}
```

The snapshot is not `null`, so login or restart restore may rewrite the selected Start to Individual/Team. This is only allowed to conflict with the `no_plan`, which is clearly stated.

target fix: establish a minimum pure function to judge entitlement proof, returning inactive only when `no_plan` is specified; returning active when there is already an authoritative benefit; returning unknown `null`, exception, `unavailable` and incomplete snapshot, and retaining already selected ones. The function does not process logouts and does not have Account connectionstate.

### 3.2 `notPurchased` ZX

The `resolveCodingPlanEntitlementState()` comment declaration string shows that the service end has returned the `no_plan` only when the service end has clearly returned the unpurchase string, but the unintended known branch is still unconditional upon returning the `notPurchased`. This will result in the misstatement of `not_authenticated` or future new/incomplete state as unpurchase.

Target Fix: Exhausted projections of type security for `UsageEntitlementSnapshot.unavailableReason`; default unknown state only enters `unavailable/checking/disconnected` in a context that is consistent with the above, and cannot enter `notPurchased`.

Whereas `disconnected` must be determined by `accountConnected` or other authoritative Account state, it cannot be done solely with entitlement snapshot cleanupconnection.

### 3.3 Family Provider ID mapping is repeatedly hardcoded

Current multiple modules repeat the following pattern:

```ts
family === "zai"
  ? BUILTIN_MODEL_PROVIDER_IDS.zaiTeamCodingPlan
  : BUILTIN_MODEL_PROVIDER_IDS["account-provider"]TeamCodingPlan;
```

The report also shows that the number of people living in the country is at least one percent.

- `modelProviderFamilyConnectionSelection.ts`;
- Individual/Team search, construction and quota judgement of `providerFamilyConnectionVisibility.ts`;
- `useEnterpriseCodingPlanProducts.ts`;
- The OAuth to Provider ID of `oauthProviderFamilySelectionRefresh.ts` is converted into a set of data.

Target Fix: Unified with `getModelProviderFamilySpec(family)` or `resolveModelProviderFamilySpecByProviderId(providerId)`; delete repeated mapping and read `[0]/[1]` based on array location.

### 3.4 Rights Hook is a four-link replica of the

`useCodingPlanEntitlements()` manual maintenance of Z.AI Coding, Z.AI Start, account provider Coding, account provider Start, four sets of Access, Fingerprint,Query, Refresh, Result and dependency arrays. Although the current behavior is essentially symmetrical, any subsequent correction is easily confined to one side of the code.

Target structure:

```text
useProviderFamilyEntitlements(familySpec, selection, settingsView)
├─ resolve Coding target(Individual or current Team)
├─ resolve Start target
├─ Produced by Account Access / cache identity
├─ Independent Calling entitlement hook
└─ Return to the same composition family result

useCodingPlanEntitlements
├─ The call is open Z.AI family hook
├─ The call is open account provider family hook
└─ The merger resulted in refresh
```

The external layer must explicitly call two custom hooks, and cannot call the React Hook in dynamic cycles. Extract only eliminates Family copy, and does not create a second rights cache, Provider DTO or state authority.

### 3.5 OAuth restore using unnamed location arrays and redundant access

`resolveCodingPlanProviderIdsFromOAuth()` returns `[individual, start, team]`, and the caller reads the subsignature. This makes the third Team ID easy to ignore and also obscures the existing Family Spec.

`ProviderFamilyDomain` has been limited to `zai | account-provider`, and in the restore to boot, write `if (domain === "account-provider" || domain === "zai")` again with no new protection meaning.

Target Repair: OAuth Provider is standardized to Family, then reads Family Spec; delete location arrays and redundant Family white lists.

### 3.6 Team management address error depending on account provider

General Team item build current to Z.AI and account provider write `BIGMODEL_CODING_PLAN_TEAM_MANAGE_URL`. This means that Z.AI Team's plugin management/upgrade plugin operations can also open an account provider page.

Target Repair:

- The account provider team uses the account provider team management address;
- Z.AI Team uses the corresponding management address of Z.AI;
- Addresses are obtained from Family product metadata;
- If the current is only Z.AI's subscription management address, the configuration explicitly states that address and does not allow the account provider's constant to be used as a fallback;
- Add two Family clicktargettest.

### 3.7 UI from `providerName` Family

`StatusCards.tsx` current uses:

```ts
providerName.toLowerCase() === "account-provider" ? "account-provider" : "zai";
```

This would interpret any non-exact `account provider` display name as Z.AI and allow localization or text adjustment to change business behavior. The icon, account prompt and registration prompt controlled by the result may be error-prone.

Target Fix: The state card receives the `providerId` or `family` as specified by Family Spec; `providerName` is only used for display and does not participate in any state, routing or interaction judgments.

### 3.8 Old commentary conflicts with deleted fallback semantics

`useCodingPlanEntitlements.ts`, `V4ComposerToolbar.tsx` and related tests are still in existence after the Start Plan fallback query is deactivated by the deactivated query. Implementation has been changed to Start independent queries, which can mislead subsequent maintainers into reintroducing mutually exclusive logic.

Target Repair: Delete or rewrite all old fallback notes, test names and variable descriptions. `enabledStartPlanProviderIds` should only express the current Start Provider query if the call value is still true, and should not continue with the fallback explanation.

### 3.9 Selection Resolver without production calls

`resolveMissingModelProviderFamilyConnectionSelection()` is currently only testreference, has no production calls, and has a different priority from the `resolveLatestModelProviderFamilyConnectionSelection()` in actual use. Two sets of similar algorithms make design look like there are two default selection rules.

target fix: delete without calling Resolver and its isolated test after using static referencecheckconfirm again; rename Resolver in real-use context, clarify that it is only used for automatic selection screens that cannot retain currentselection after the currentselection, not with the ambiguous `Latest/Missing`.

### 3.10 Team Family list and legacy default scattered throughout the business process

`providerFamilyConnectionVisibility.ts` is also a `TEAM_PLAN_DOMAINS = ["account-provider", "zai"]`, and some commodity data is still in deep use with `product.family?? "account-provider"`. These are potential expansion points.

Target Repair:

- Team Family is directly derived from `MODEL_PROVIDER_FAMILY_SPECS`;
- account provider compatible with `family` of the missing goods is only allowed to exist at the importer/normalizer boundary;
- Before entering the navigation and state structure, the product must already have a clear Family;
- Compatibleresults that do not change existing history data.

## 4. Target implementation of the structure

```text
MODEL_PROVIDER_FAMILY_SPECS
          |
          +-------------------------------+
          |                               |
          v                               v
Z.AI Family Context               account provider Family Context
├─ static provider ids            ├─ static provider ids
├─ product/manage URLs            ├─ product/manage URLs
└─ selected connection            └─ selected connection
          |                               |
          +---------------+---------------+
                          |
                          v
              Unity Family Entitlement The list
              ├─ Coding target
              │  ├─ Individual
              │  `─ Team + product/org/project
              ├─ Start target
              ├─ cache / refresh
              `─ entitlement outcome
                          |
          +---------------+----------------+
          |                                |
          v                                v
connectionselection restore and automaticselection                 Settings / Composer Projections
├─ active -> Keeping/Selected                  ├─ checking
├─ inactive -> Allowing them to go back                 ├─ purchased
`─ unknown -> Keep currentselection              ├─ notPurchasedThe only clear lack of interest
                                       `─ unavailable/disconnected
```

Account connection and active exit are located outside the chart: Account Source determines whether the Provider is connecting, enabling and executable; the login link is responsible for the cleananupaccount, credential and current Family. Entitlement outcome is not involved in the two ownership decisions.

Not new:

- The second set of Provider Family Registers;
- Account Overlay maintained by the Renderer itself;
- Plan capability DTO;
- A helper that is backed up by a display document, URL or Provider name;
- Business hardcoding when running a specific model ID or Provider ID.

## 5. Implemented in order

### 5.1 Is a failed test.

1. When the selected Start receives a `unavailable` snapshot, both login and restore restart retain selection and do not write Settings.
2. Continue to save when the selected Start query is dropped or returned to `null`;
3. Select Start to allow automatic selection of other connections when returning `no_plan` explicitly.
4. Neither `not_authenticated/not_configured/unavailable` is projected to be `notPurchased`; the connectionsemantics of the former two are determined by `accountConnected` /Account Source;
5. Z.AI shares the same state matrix with the account provider using the parameterized test;
6. Z.AI/account provider Start, Individual, Team all obtained Provider ID from Family Spec;
7. Z.AI Team management buttonopen Z.AI address, account provider Team open account provider address;
8. Modifying the Provider name display or localized text does not change the Family, icons and interactions;
9. Current user selection is prioritized over automatic selection; automatic selection is only performed if explicitly invalidated.
10. entitlement refresh continue according to the Provider/Team scope using a separate cache key and keeping in-flight merge.

### 5.2 Fixed failuresemantics

- The minimum pure function is to unify the plan proof to `active | inactive | unknown`: only the `no_plan` is inactive, the fact that the authoritative interest is already active, and the rest is unknown;
- The settings page state and selectionrestore are used together to reproduce this judgment, and cannot be interpreted individually.
- Modify Start preservation and the `notPurchased` substrate;
- The use of the combined type is limited to check, which will expose the future newstate in compilation or test.
- Do not include logout, account connection or credential cleanup in this function.

### 5.3 Family Classification

- All repeat Provider ID triad mappings are replaced with existing `ModelProviderFamilySpec`;
- The family entitlement hook is a family entitlement hook.
- OAuth/ restore the name of the device Spec field;
- Team navigation and quota judgement are unified by Spec work;
- legacy Family Default values are moved to a single standardized boundary.

### 5.4 Modified UI Identity and Management Links

- The state card is converted to receive the Provider/Family identity.
- The first is that the user can use the `providerName` ID to delete the ID inference.
- Family elements are complemented by their respective Team management addresses;
- delete the hard code for the account provider URL of the General Team item;
- The documentation of the name of the display is the sole responsibility of maintaining the name in multiple languages.

### 5.5 Delete the remaining

- delete Resolver that is not in production;
- delete false fallback notes and test instructions;
- delete the mapping helper, constant list and branch that has been replaced by Family Spec;
- Use `rg`, `pnpm dep:refs` and `pnpm knip` to check isolate export with the remaining old semantics.

## 6. Verify the matrix

### 6.1 Family symmetry

The following matrix uses the same set of parametric assert for Z.AI and account provider:

| connection | Access conditions                 | querytarget                      | Additional context  |
| ---------- | --------------------------------- | -------------------------------- | ------------------- |
| Start      | Start Account Access is available | `startPlanProviderId`            | No team scope       |
| Individual | Individual Access is available    | `individualCodingPlanProviderId` | Personal            |
| Team       | Selected Team connection valid    | `teamCodingPlanProviderId`       | product/org/project |

### 6.2 Failurestate

| Entitlement result        | Selection is already available   | Whether to keep                       | UI state                 |
| ------------------------- | -------------------------------- | ------------------------------------- | ------------------------ |
| active                    | The connection is arbitrary      | Yes, I did.                           | purchased                |
| no_plan                   | Connection to the correspondence | No, it can be automatically returned. | notPurchased             |
| unavailable               | Connection to the correspondence | Yes, I did.                           | unavailable              |
| not_authenticated         | Decided by Account Source        | Entitlement Not Just a Dictatorship   | disconnected/unavailable |
| not_configured            | Decided by Account Source        | Entitlement Not Just a Dictatorship   | disconnected/unavailable |
| request is missing / null | Connection to the correspondence | Yes, I did.                           | unavailable/checking     |
| Unknown snapshot          | Connection to the correspondence | Yes, I did.                           | unavailable              |

### 6.3 Regression

- Start is available when both Coding and Coding are valid, and user selection is not covered by refresh.
- When Team is valid at the same time as Individual, the selected Team is not covered by the Personal plan because of restore startup;
- Team pricing temporary failure remains with selected Team;
- Account Provider Settings continueeread `ProviderSettingsView`, without re-applying the Overlay;
- Start account model member coverage, Team scope and Request Auth behavior remain unchanged;
- Settings, Composer, Sidebar uses the same entitlement cache identity;
- Active logout continue is completely removed from the existing OAuth/Account/Family cleanup link, not from the entitlement state machine bottom;
- Desktop, Web, mobile phone remote controls are not newstate Owner, and do not change continuous/replayable semantics.

## 7. Automation requirements

The following are the results:

1. The user interface entitlement, Provider Family navigation, OAuth callback/startup restore, and the user interface are also used.
2. Services usage entitlement and Team scope orientation monologue;
3. The following is a list of the most commonly used account providers in the United States: 2
4. `pnpm typecheck`;
5. `pnpm lint`;
6. `pnpm test:unit`;
7. The `pnpm fmt:check` and `git diff --check` are the same.

All four relevant testfiles in the current Review baseline were 49 test items, but `unavailable` lacked Start selection preservation under non-empty snapshots, and `not_authenticated` could not be projected as `notPurchased`. The Todo must first complete these two types of failures, and border verification cannot be replaced by existing green light.

## 8. Finished the standard

- The Provider ID, Team management address and OAuth identity of Z.AI/account provider are all derived from a single Family Spec/metadata;
- The UI business code no longer deduces from Family by displaying the name;
- Family compiles the implementation of a non-repeatable Z.AI/account provider query;
- Start/Individual/Team consensus on the treatment of active, inactive, unknown;
- `notPurchased` is only generated by explicitly excluded interests;
- Temporary request failure does not disrupt the savedconnection;
- Old fallback notes, location arrays, redundant Family access blocks and uncalling Resolver cleanup completed;
- The relevant single checks, interactive verifiers, and full-story typecheck/lint/unit were passed;
- The final submit follows the Conventional Commit and lists the old branches and verification evidence of actual delete in the implementation record.

## 9. Implementing the record (2026-08-28)

- The new `active | inactive | unknown` plan is proof of the fact that only `no_plan` is inactive; unknown snapshot no longer misreports unpurchased, and no longer has the right to interpret Account disconnected state.
- Selection is already broken when login and restore are only clear inactive when Start; `unavailable`, requestexception and incomplete snapshots are retained.
- OAuth, Team Navigation, Sidebar, Composer and Enterprise Planquery are changed to read tool names `ModelProviderFamilySpec`, delete location arrays, Family Provider ID, and a second set of selection Resolver for three-dimensional mapping and non-production calls.
- Z.AI/account provider Team management address enters Family Spec; state card parses Family according to `providerId`, no longer read the display name.
- The four handwritten entitlement Hook chain is closed as a Family Hook and explicitly calls Z.AI, the account provider twice; Start and Coding continue using the independent Provider ID, Account Access and cache key.
- The account provider's explanation of Family's account provider focuses on a single standardization function, and navigation and usage projections no longer write back each fall.
- delete the fallback file after activation disable the false comments of the Start fallback file; Start is now clear to be an independent querytarget.

Phase Review evidence: the relevant 6 UI testfile has been tested by 278; `pnpm typecheck` has been tested; `pnpm lint` has been tested by 0 error (all existing warnings outside of this stage are 33); and `git diff --check` has been approved. Finally, `test:unit/fmt:check` was implemented in a unified manner with all phases.

Proof of subsequent regression: The 57 has completed the root `typecheck`, `lint`, full-size unit (by virtue of the 12,797 clause) and the macOS Provider/Account/Selection WDIO on the same Provider Refactor end-line. Todo 36 no longer retains independent steels pending the final regression steels state.
