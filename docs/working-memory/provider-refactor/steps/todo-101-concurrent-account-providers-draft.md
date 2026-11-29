# Todo 101 Draft: Multiple specific account providers are available

> State:Draft / Delayed Implementation; 2026-09-09 User Decision: This update is completed on existing architecture, this item only records future direction, not implementation. This is not a current operating contract and does not automatically cover the current specs, migration rules, Todo 99 or Todo 100 rulings.

## A. Clear future direction of products

1. Personal plan, Team A, Team B can be connected and used simultaneously, no longer interchangeable via a universal current connection.
2. Settings pages are switched between individuals/teams, switching only to display pages, without changing the overall execution state.
3. Each explicit ModelSelection must point to a specific individual/team Provider; delete automatically corresponds to another Provider's logic according to currentconnection.
4. The Provider migration of the old ModelSelection had to be redesigned so that it could not be moved to the individual along the same line and then to the current plan line when running.
5. The modelselection adds a pull-up interface, and places multiple Account Providers on top. The exact form of the draw is yet to be confirmed.
6. You can still log in to one account at a time; multiple individual/team plans are not the same as multiple loginaccounts. The Loginaccount decides that the Loginac Account will not increase the login time of individual/Team A/Team B.

```text
The only loginaccount that allows multiple users to log in Account Provider and exist
├─ Personal plan
├─ Team A
├─ Team B
└─ Start PlanConcrete coexistence/The border access needs to be finalised

Session A   -> Team A / Model / Reasoning
Session B   -> Individual / Model / Reasoning
scheduled task -> Team B / Model / Reasoning

Settings page to see which plan does not affect the execution status
```

## The next step is to create a new network.

- This time, continue using existing single-connection architecture; do not delete current access blocks, do not stop current valid selection responses, or replace Provider IDs in advance.
- Change the settings/selection persistence format, account authentication attribution, template rule or selector layout without prior notice.
- Todo 100 has confirmed sync integrity, true confirmation, sending parameters loss, etc. issues are still to be decided on a case-by-case basis, and cannot be marked as untreated because of future remove current.
- The existing suspension experiment remains suspended; this article does not authorize Todo 99 restore, or authorize push or deploy.
- In this article, state cannot be noted that the current linear range of the pump has been implemented or the current design has been replaced.

### Guidance for current repair

1. Temporary sync correction is valid, and it does not build a new platform that is difficult to remove. The specifics of worker lifecycle regulation are still being discussed in the current debate on the single dictatorship decision.
2. Keeping public applied snapshots, full validation, original intent to protect and accurate ModelFactory, these capabilities will be needed in the future.
3. Current: If the individual/team automatic response needs to be repaired, reuse is a public rule, without adding more business specifications; its future deleted boundaries should be clear.
4. For now, the system does not automatically convert the servo to the Provider condensation based on the universal connection into the Model.bind or the bottom Factory. The future will still need to be precise, and it is not worthwhile to expand public APIs around eliminated semantics.
5. The current normal functioning is not removed as a reason for future architecture, nor is there a pre-introduction of a dual-account identity/migration path for the future.

## Three, the code investigation has confirmed structural constraints

The main line of investigation: `86bbe157c88e8e599694afb53c39f6dac125ac08`. The following is a list of design elements that have not been implemented.

| Current structure                                        | Why the future needs to be adjusted                                                                                      | Code entry point                                                                                                 |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Each domain has a fixed Team Provider ID.                | Team A/B shared IDs, cannot be specified separately in Selection at the same time                                        | `packages/shared/src/model-provider-types.ts`                                                                    |
| Each Family save a connection selection                  | The term is used to describe a current connection that is mutually exclusive, rather than multiple accounts.             | `packages/shared/src/provider-family-connection-selection.ts`                                                    |
| Settings Navigate write connection selection             | Browsing pages changes the execution side facts                                                                          | The `packages/ui/src/settings/ModelProviderSection.tsx` of `persistProviderFamilyModeForNavItem`                 |
| Account Resolver by limiting the current execution range | After multiple specific providers are added, there is no longer any need for a regular account current access ban.       | `packages/provider/src/resolver.ts`, `packages/services/src/model-provider/accountProviderConnectionResolver.ts` |
| requestauthenticationreadcurrentcompatibleconnection     | Even if the UI selects Team A, it cannot change the credential of Team B during the request period.                      | The `accountProviderConnectionResolver.ts` of `resolveCurrentAccountAccess`                                      |
| The old Coding Plan Unified Mapping Individual           | Accuracy depends on subsequent automatic responses; removing the correspondence requires a reset of the migration policy | `packages/shared/src/legacy-model-provider-identity.ts`                                                          |
| Account selection by fixed Family/Plan generating tag    | Dynamic team instances require a unique key, precise tag, and model source to be distinguished                           | `packages/ui/src/lib/modelSelectionGroups.ts`, `packages/ui/src/ModelConfigSelect.tsx`                           |

## Fourth, the proposed architectural direction (not yet frozen)

### 4.1 Provider Identification and Example

```text
Built-inPublic definition of plan type/modelrule
                    |
AccountIndividualTeam A,Team B The specific identity and rights of
                    |
                    v
             Specifically Provider Examples
                    |
PersonalConfiguration coverage, model start-up and sequencing of specific instances
                    |
                    v
             Full Registry / View
```

- Specific instances have a stable Provider ID, and do not use team names, list sequences, tokens, etc. as identities.
- ModelSelection can continue to retain the structure of the providerId/modelId/options; team identity is provided by the Provider in the corresponding account instance, without inserting credential into Selection.
- The fields involved in the stability of organizations, projects, products, etc. require verification of service-end entity semantics; requests require a field, which does not necessarily mean that the field is suitable for long-term ID.
- Built-in and Account responsibilities are changed from the fixing of a Team Provider + current team to the fixing of public type definitions + specific instance. Assess the reuse of existing Template capabilities, not disguising account instances as ordinary user self-build providers.
- It is clear that the login subject is not allowed to be an instance of the same domain account, and that the old selection cannot be silently tied to another person's plan.

### 4.2 Accurate selection, accurate authentication

```text
Selection The point is specific Team A Provider
                |
                v
Validation within the same full snapshot Provider / Model / Reasoning
                |
                v
ModelFactory Create exactly
                |
                v
by Team A Identity or refreshcredential
```

- delete personal→Team,Team A→Team B is running automatically.
- Public Input Selection View and validity results can be retained, but cannot be replaced with input providerId; Provider/Model cannot be retained when used, and execute explicit failure or UI is temporarily left blank under the default rule.
- Dynamic refresh Token/Key is not the same as dynamic change request attribution. Team A fails and cannot be executed with Team B's credentialcontinue.
- The implicit Subagent still inherits the parent Active Model; explicit selection uses the specific Provider; fixed execution, retry and internal override maintain the established boundaries.
- Account availability/entitled is still useful; ordinary account current is no longer used as an enforcement access restriction. Current browsing items are only in UI state.

### 4.3 Multi-entry point UI

- Individuals, teams, and Start display states, rights, and models are shown separately; page navigation does not modify the execution states.
- The selection machine places the Account Provider above the screen and the Provider is different from the selection model; only the Draft Selection cannot be modified.
- The model must be able to distinguish between individual/Team A/Team B sources; the internal ID is not directly used as a user document.
- Composer, Automation, Bot, Wiki, Subagent reuse the candidate and the group rule, each with a draft, submit and save boundary.
- Desktop and mobile sharing selectionsemantics; abstract form, search, keyboard navigation, theme, bilingualism and long team names are determined together in the formal design.

## Migration Special: We need to re-examine

### 5.1 No longer relies on automatic response when running

| Evidence from raw data                                            | Recommended directions for handling                                                                          |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Common Custom/API Provider Identification                         | Maintaining original identity, normal format migration                                                       |
| Identify your identity as an individual or as a team              | Transfer to the corresponding specific provider without requiring it to have current rights/model executable |
| Only the old General Coding Plan ID, with no specific attribution | The restorehistory team cannot be left with a single-entry policy.                                           |
| Personal model coverage/order under the old Team Provider         | The case must be decided by which one cannot be copied to the entire team.                                   |

Candidate: Priority to recording the old connection itself/verifiable information; when not enough, use the old connection saved before the upgrade as a one-time migration default. The default does not represent the actual history execution attribution, and has not yet been confirmed by the user. The user is still unable to determine how to keep the original record and prompt the user to make an alternative decision.

### 5.2 Will change the future of compatible range

- The principle that the previously incompatible branch had not been uploaded in the middle format cannot be used to ignore the actual write data after the official release.
- Before future implementation, the actual release version must be confirmed by the source, including the personal/fixed Team Provider ID that was officially saved at the time and the old connection information.
- If the old general selection has been transferred to the individual and the original attribution evidence no longer exists, the future cannot be inferred from the individual ID alone to which team it originally belonged; it is necessary to acknowledge the lack of information, to clarify the user confirmation or the one-time mapping policy.
- This time, no changes to the data or additional migration fields were made. The evidence for the re-audit data before its formal implementation is compatible with the scope, and cannot be moved according to the current draft assumption.
- The migration phase identifies the old field, and the official run does not continuously read back the old connection to determine the Provider; the network/registry is not available for a while to justify not constituting delete permanent selection.

## Six: Off-Peak, sync with the borderline

- The only loginaccount deciding to use the account provider or PixCode corresponding to the existing default Provider. Normal individual/team Provider can be synchronized, but not newly operated for individual/team task selection.
- Settings page browsing, normal model selection does not participate in the selection of the Provider when clicking; delete is the general reciprocal selection of the normal plan, not the loginaccount status.
- The Ticket obtained remains fixed binding; a loginaccount cannot be automatically linked to an existing Ticket. The protocols for qualification, credential and ticket are still available when the button is pressed, and the future implementation will verify the dependence of the old code on the normal current connection without transforming it into a new user selection item.
- Sync needs to transmit the fact of the complete account instance; the old current field will be deleted, but full reception, correct application, worker lifecycle and failures restore are still valid.
- Keep the target host authority, workspaceIdentity isolation, mobile shared-host attachment, and desktop continuous/web replayable dividers.
- This round does not extend the accountcapability of independent CLI; multiple loginaccount simultaneous online is clearly not covered by this section.

```text
The only loginaccount
    ├─ The person on the account / Team A / Team B -> Independent common Provider
    `─ Account related system account provider / PixCode   -> When to respond Provider -> Ticket
```

## Seven, pending a ruling

1. Do you want to open automatically after login with a qualification plan or a user-by-user connection? Seeing pages cannot imply side effects such as connection/create key.
2. The single account constraint is set; when logging out, the identity of the specific Provider and the permanent selection must be separated, retained and restored, and it must still be specified in the identity design.
3. The stability of identity grain in Team examples: What role do organizations, projects, and products play? How can you keep selection stable, rename, re-login?
4. Migration default of the old General Selection, processing of information when it is not available, and attribution of the old Personal Team coverage.
5. Is the pump a pump that is running inside the selector, or is it a full side/bottom panel? Do close and cancel only affect the state of browsing?

The issue of attribution has been resolved and is no longer listed as a viable option: it is determined by the only loginaccount and retains existing Ticket binding.

## Eight: future implementation and acceptance directions

Real code and data that were re-investigated before being implemented and after being put online, then supplemented with the formal spec and test; the following is just the suggested order:

1. Stable instance identity, connection lifecycle and configuration instance.
2. The use of the query rights is credential based on the specific instance; the deleterequest period is dependent on the universal connection.
3. The first is the identification of the source of migration and the one-time migration rule, the attribution of individual coverage.
4. Registry / Selection delete current automatically interacts with the Provider.
5. Settings page purely navigational, public selection drawing with accurate source tags.
6. Multi-entry point sending, back-task, Ticket, sync, attribution and desktop/mobile/SSH verify

Key Acceptance: Team A/B parallel requests for correct billing; viewing another page does not affect any selection; A fails and does not change the bet B; identifiable model of the same name; restart/rename does not lose instances; individual cover non-stringed teams; uncertain migration does not destroy the original data; fixed execution and Ticket not replaced.

The record of completing this draft does not mean the beginning of implementation. The user will only be able to run the contract after the update is restarted and the boundary is finalized.
