# Todo 117: save Provider save account domain, complete planselection and cancellaccount disable

> 2026-09-11 implementation, local review, related single measurement and shared browser veriy approval; the entire batch is finally accepted and pushed to execution. The real mobile phone shared-host/pro connection is not executed, not counting the rounds that have been measured.

> 2026-09-11: The built-in account provider is not allowed to disable, and only the hidden entry point has been enabled = false continue. The manual Key Provider (including the example of preset template create) still allows activation.

## Background and Roots

Air logdisplay 15: 12: 34 save Provider Overlay after `providerFamilyDomain` is cleared from `account-provider`; subsequently the selection team, the privileges are true, but the account domain is still missing, and the `current=false` of Account State makes the planmodel unselectable. Log does not record the full parameters of the save, and cannot ascertain which control user specifically points to.

`ModelProviderSection.handleSave()` confuses configuration execution qualification with user connection selection. The plan switching is written as planselection, and cannot replenish the account domain; the settings page is normal from the login status bottom, and does not represent the complete persistence selection of the host. `executable`

## Changes have been decided

### 1. Automatically cleared after deletesave

- Provider save save save onlyconfiguration, update has both view and necessary refresh; delete branches of the empty account domain because the current domain cannot execute Provider.
- Cleanup is for the `hasUsableProviderInFamilyDomain` used by the branch and is not dependent on it.
- disable, lack of Key, unauthorized or configuration not completely affect execution eligibility, not changing account selection, time slots or migration tags.
- Login logs are logged out and logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical logical The overlay merge mechanism is not modified.

### 2. Save full selection when the user actively cuts plan

```text
User-activated selection account provider Team: Includes again selectioncurrent items
  → Compare account domain with full plan identity
  → There is a change./Missing account domain: same settings update
       providerFamilyDomain = account-provider
       connectionSelections["account-provider"] = Selected team identity
  → Recycling is already available Provider Refresh and judging public execution
```

- The plan identity retains the existing kind, organization, project, product, etc. field; retains the selection of another account domain, and does not create a new identity structure.
- The unchanged selection of the checkaccount domain must be simultaneously checkaccount domain with the plan; the same selection can be used to make up for missing account domain. Both of these methods are used simultaneously in retry/de-seemantics.
- The account domain write is dated along existing settings with the migration tag, not the newstatefield.
- Only active selectiontrigger; openpage, automatic hydration, background refresh, and changes in rights can not automatically change the domain or plan.
- Implementing Audit Add-on: Currentpage will automatically write the failed team as an individual after team subscription refresh. This effect is in direct conflict with the previous one, and this item deletes automatically the re-selection and its exclusive judgment function; the invalidity of the rights is still determined by the public qualification of the feedback, without the change of plan.
- When the target is not available, the public judges that it is not available, that it is not released, that it is not released, that it is not changed or that it is not opened by the Provider.

### 3. Account Provider cancel total disablecapability

- In the `access.type === "account"` judgment, all account providers using this type do not display the Provider's total stop-entry point in the settings interface; not by name or hard-coded Provider ID.
- `api-key`, `account-coding-plan-api-key` keeps the general switch; manual coding plan key is not equal to account connection.
- Internal account provider does not allow total disable: UI does not display entry point, public configurationwrite boundaries reject new disable operations, public parsing will no longer validise the `enabled=false` account, and cannot hide switches but leave unresetable disablestates. Settings view is the same as the execute read result, and is not disguised as enabled by the UI alone.
- Keep the General Provider External Layer `enabled` Schema, manually activate Key Provider semantics unchanged; no new Family switches, statecache or data migration. The disable effect is lost if account disable values are not deleted in batches/real user data is changed, specifically to achieve reuse of public configuration and parsing boundaries.
- The current connection, entitled, credential, configuration integrity and available model are public judgments that do not directly force `executable=true` on the account.
- The model lines are unchanged; they do not affect the execution of the set operation.
- This ruling replaces the original account class disable display and disable requirements; for the first time, migration does not import the old built-in account disable value, in support of Todo 118. This round does not involve the implementation of the Todo 115 title, menu and manual key switching layout adjustments.

## Scope and Acceptance

- Do not reconstruct single connection, accountsync, authentication, registry, model selection or first migration; public write/parse only adds the above account non-disable constraints, the first migration is assumed by Todo 118, without the new automatic inference mechanism.
- Desktop and mobile Web use shared components and settings services without new Host/Agent or changing continuous/replayable boundaries. The untested end is a clear record.
- [ ] Pre-test: savecurrent domain Provider, without additional clearing of the empty account domain or changing the plan when the Provider is disable/ unauthorized/ incomplete and unenforceable.
- [ ] Complement plan interaction test: two account domains, the same missing domain, switching plan/team identity, and the same selection; back-refresh does not write selection.
- [ ] After the default domain restore, the team model that meets the original public qualification can be selected; unauthorized or non-currentconnection cannot be executed, and manual Key Provider cannot be executed when disabled.
- [ ] The Provider is no longer disable; the new submitaccount is disable by the official writeentry point, and the account settings view/public execution result is consistent, and cannot be passed by default displaying the UI. Individual, team, Start, time account and two family; model disabled itself remain valid.
- [ ] Complementary shared UI interaction test: account class no total switches, manual key type with total switches and normal save; model switch maintains its original behavior; coverage of middle English and desktop/phone width.
- [ ] Implement three local repair and cleanup failures branches, dependencies; not extend other existing problems.
- [ ] Batch run related single-test, interactive E 2 E, typecheck, lint and architectural check; combined with running evidence review, not repeat large-scale regression for each small item.
- [ ] Complete review All requirements of this Todo, record evidence, untested limits and submission of marking are completed. The real user configuration adjustment requires additional authorization.

## The implementation of the project is subject to a review by project (2026-09-11)

- save only writes Provider; delete the executable by clear domain and special auxiliary functions. Activate plan to write the entire account domain/time/migration tag/original plan status at the same time update; revert to the permanent domain instead of the display bottom. The loginpath is reserved.
- mounted React regression Additional back-end team empty list → Auto-save personal back-end, remove the effect and special function/outdated test. dep:refs All domain only calls the business; testreference also uses rg verification. The team queue table is still displayed normally, the qualifications are still provided by the public result, no new account queries or automatic re-selection.
- Public Resolver ignores old accounts false, public save rejects new accounts false; does not delete original data. Settings Facade and Registry have the same parsing result. Both family × four modes, unauthorized/non-current, model disabled and manual Key disable are covered.
- 503 was tested in batch; after completing the system disable cause/miss Key and team project change assert, 18 was run over by a combination of the two, without adding. The four real browser card cases are available, Chinese/shallow/390 and 1200 sizes, account with no total switching and model switching retained, manual Key activation/Key retention/single link and error retry not returned.
- The root typecheck is passed, lint 0 errors / 41 warnings, and the 0 violations are built. The first time the browser is started, it runs on the libatk, using the already existing `/tmp/pixcode-xvfb-LMxR8B/root/usr/lib/x86_64-linux-gnu` isolation dependencies; no changes to the system or user configuration.
- Scope review: No changes to Model Selection, execute objects, account sync, overlay merge or remote control protocol. The full page retweet/mount test and shared card browser coverage does not imply a real Host/mobile link; the final batch still completes the delivery review.
