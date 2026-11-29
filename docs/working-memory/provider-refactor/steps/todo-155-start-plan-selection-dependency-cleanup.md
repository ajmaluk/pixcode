# Todo 155: Start connection depends on the cleanup and model switching plan

> state: List of issues in the first edition, replaced by [Todo156](todo-156-start-plan-followup-final-decisions.md). Preserving the investigation history of 2026-09-16, not as a current implementation scope; permanent decision-making, team governance extension and final veriy for Todo 156. Source: [Todo154](todo-154-start-plan-independent-provider.md) Air feedback after delivery, connection dependent special review and model switch prompt screenshot. The main review line: `f2b40bda8c`, branch of `start-plan-independent-provider`. The following path, function and replication conditions are evidence of lasting traceability, and the temporary report is not the only basis.

## 1. Target and state attributed

Start is now an independent Provider and should not continue to require universal plug-in connection to be selected in Start. According to the owner selectionstate source of the facts shown, not all scenarios are automatically converted into read-in-put boxes.

| The scene                                                 | The correct source                                                    |
| --------------------------------------------------------- | --------------------------------------------------------------------- |
| Input box quotas, submitted with modelplan recommended    | Current Input box/table valid Provider and model                      |
| The first is the "Sessions Balance/Error"                 | Provider, model and error facts about actual execution of the session |
| historymodel switching the separation prompt              | FromProvider/fromModel and toProvider/toModel in the record           |
| Start availability, settings page rights                  | Current loginaccount and Start account rights, model configuration    |
| Settings page Individual/team connection, team size scope | Global Payment Connection and Full Team Identity                      |

```text
loginaccount → Account Source → Start Rights / Registry
                                  ↓
The input box is valid Provider + model → The corresponding quota shows / Submit recommended
Implementation of the session Provider + model  → sessionbalance / Business error reminders
History switches the record to front and back     → historyplan name display

The whole world / Team selection → Context and team on paid access scope
                   Not as Start Access restrictions for use or display
```

Unnew variable state owner; maintains the desktop continuous boundary with the replayable phone along the original submit, cache and restore contracts.

## 2. List of issues and implementation

### T 155 - 01: Start balance still requires a global Start connection

- [ ] `resolveV4ContextPlanConnection` of `packages/ui/src/v4/composer/V4ComposerToolbar.tsx`: Start is defined by the current valid Provider, without requiring selection to exist or kind as a start-plan.
- [ ] Maintaining the legal dependence of individual/team quotas on the actual scope of payment.
- [ ] Check the final visibility of the `contextUsage.tsx` with the Start pending balance, refreshentry point.

Current status: When the two brands select Start, the entire system returns none for individuals, teams or unsettings; only the old start-plan returns Start. The new session circle without the context usage disappears; the useful session circle can appear, but the Start balance is still missing. The circle also carries the context usage, and cannot be considered as a null circle in the Start state itself.

### T 155 - 02: Old team information to complete the failure

- [ ] UnresolvedFamilies in `packages/services/src/model-provider/accountProviderConnectionResolver.ts` for shortcuts to the entire brand, Start independent queryaccount rights.
- [ ] Keep the limits on paying for team queries when you can't confirm team identity, don't guess organization/project, don't new migration.

The following is a list of the most commonly used methods of calculating the value of a business's income. Current marked the brand with the Start unknown when the old team lacked the organizationId and completed the full failure; cold start without a successful snapshot may result in Start being unselectable. The condition has not yet been replicated in Air's virtual world and cannot be interpreted as an explanation for the previous Air plan's expiration issue. `settingService.prepareLegacyAccountConnections` `node.ts`

### T 155 - 03: session balance with plan identity query missing accountAccess

- [ ] Start queryaccess description of `packages/ui/src/v4/useV4SessionQuotaBanner.ts`, which is derived from the session execution provider.
- [ ] Check and complete the access description of Start/Payment Query in `packages/ui/src/hooks/usePlanIdentitySnapshot.ts`, keeping the meaning of the original plan identity statistics.
- [ ] Cover cold, refreshed and already-cached caches to prevent other entry points from filling the cache to cover the gaps.

Status: useUsageEntitlement default relay parameter, account providerUsageQuotaProvider will not replenish the account with preferredProviderId onlyAccess; the missing Start query returns not_configured,provider=null,quota=null. The balance-driven low balance/exhaust prompt is affected; the service end error-driven prompt has an independent branch and cannot be declared to be invalid.

### T 155 - 04: Start No privileges are shown as unconnection/configuration missing

- [ ] The state projection of `providerFamilyConnectionVisibility.ts`, `Detail.tsx`, `StatusCards.tsx` is corrected.
- [ ] Distinguish between unlogged, explicitly unauthorized/expired, in effect, queryfailure and real configuration missing; no longer prompt connection/disconnect Start.
- [ ] Get, purchase and modelmanagement entry point displayed on real terms, without disconnected control entry point visibility.

Status: Start is excluded from explicitly unplanned branches, back disconnected; details run exclusively when available/purchased, and in other cases only because of the settings view is present that account ProviderConfigMissing is displayed, without judging whether the configuration is truly missing. The amendments must simultaneously verify the access to the card to avoid the disappearance of the entry point.

### T 155 - 05: Teamconnection is reading the current of the individual Provider

- [ ] The three structural branches of the check team navigation project, which avoid the development of individual templates, only replace the presetId, and still inherit the individual provider.
- [ ] `ProviderFamilyModeHeader.tsx` determines whether the actual team Provider and team identity are selected; correctly provide the placeholder when the space selection is required.

Current: Personal current = false, actual team current = true, drag may misspoke value as empty; SelectValue has no placeholder, and presents only arrow-free boxes. This controller is responsible for the global paid connection and cannot be converted into a Start selection that follows the input box.

### T 155 - 06: model switch prompt to indicate plan type

- [ ] User has confirmed: the session model in the screenshot uses the `GLM-5.3(Personal plan)`, `GLM-5.3(Experience plan)`, `GLM-5.3(Team plan)`; other models follow the same format.
- [ ] The Provider ID is marked on the front and back sides of the record, and the same model can be distinguished from the other plan; both the account provider and the PixCode are covered.
- [ ] The current universal connection, input box draft or directoryyavailability are not dependent, and the history record is not changed; the normal customprovider retains the original displayrule.
- [ ] Support international, desktop/mobile with deep, shallow themes, long names allowing normal switching.
- [ ] Unified implementation check the first use of the adjoining tips and switch toast as a common rule; the suspension of the preliminary draft has included both as a scope candidate review. The model menu, input box label or Subagent label are not required to be renamed.

The first is the `Model switched GLM-5.3(Team plan) → GLM-5.3(Experience plan)`.

### T 155 - 07: Cleanup discarded processes and kept the compatibleread

- [ ] Review `manualClaimPlanModelGuideStore` and Toolbar: Currently, there is no discovery production request, but consumers still require a start-plan and automatically select the model; after the retired process cleanup, the model cannot be automatically deleted after recovery.
- [ ] Reviewing old Start navigation filters such as `filterStartPlanItemsByEntitlement`: Start has been excluded before production calls, distinguishing between inaccessible branches and valid compatiblepaths.
- [ ] Keep the old kind:start-plan readcapability; do not rewrite the entire session, task, automation or Subagent data due to cleanup.
- [ ] The official specification, feature graph, still describes Start as a connection option, fails to automatically return the old content of the personal connection; the new specification is based on the independent Provider's decision of Todo 154.

## 3: The boundaries remain unchanged

- Individuals/multiple teams that do not start Todo 101 are fully synchronized, and do not merge the two brands Provider ID.
- Start requestcontinue using the current login account of JWT; no right to stealthily consume the payment quota.
- Model menu, precise Start, analysis, request authentication, and submitplan are recommended to maintain and fix the previously recommended main links.
- New account barrier, automatic reboot, second quota/connectionstate or additional data migration
- Tasktrigger, back-end execution, instant run and Bot does not newsubmit recommended.
- The same model plan retains the thought option compatible validation; the plan type is only display, not changing the model option.

## 4. Receiving matrix

| Number of the number | The scene and the expected                                                                                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SC-01                | Both brands × global individual/team/no selection/history Start: input box Select Start                                                                                                      |
| SC-02                | New session 0 context and already useful quantity session: circle/suspend layer correct; cut back payment quota followed by actual Provider                                                  |
| SC-03                | Old team organization repaired the failure: teams remain restricted, logged in and entitled Start is available independently; no new migration                                               |
| SC-04                | Start, low balance, run out, queryfailure, cold cache and refresh: access parameters correct; original error prompting no regression                                                         |
| SC-05                | Start Unlogin, Unplan/Expired, pending, unknown, real configuration missing respectively; get entry point and modelmanagement without misdirection connection                                |
| SC-06                | Team current=true, personal current=false: Download display real team; old Start users can still actively select the only paid plan                                                          |
| SC-07                | Plan three-category, model name/different name switching: correctly clicking on both sides; changing currentconnection, directory missing or history reset; not changing the wrong plan type |
| SC-08                | Normal custom provider retains the original tag; Chinese, desktop/mobile narrow screen, deep shallow subject without interruption or overflow                                                |
| SC-09                | Get/browse Start without modifying the model or the universal paid connection; history settings are still readable, Start is not available for free fallback                                 |

The first is the implementation of the real expected failures test, and the second is the implementation of the correct results. The necessary check includes root typecheck, lint, architecture:check --changed, affected test; interaction E 2 E Performed by Pro admin SSH as requested by the user. The desktop narrow screen cannot pretend to be the complete mobile shared-host E 2 E, without a clear record of the item being covered; complete review after completion.

## 5. Current evidence and suspension on the scene

- The 5 file 118 was passed by the test, but the round test still required a universal Start, and the old team added a complete test still asserted that Start was unknown; these cannot prove independent semantics correctly.
- Eight sets of inputverify are performed on the baseline source function, both brands returning only the old start-plan connection to the context of the Start quota; the service method probe for missing accountAccess returns not_configured empty snapshot.
- Only T 155 - 06 has been submitted before the suspension: `modelTriggerDisplay.ts`, `ConversationRowView.tsx`, `SessionPane.tsx`, `v4ConversationRowViewTimelineMarker.test.ts`, and a supplement to the official Start spec. Keep the workspace, not considered as completed delivery.
- The label drafted 7 item first verified expected failure, the corresponding 2 file 28 item passed after modification; complete typecheck, lint, visual/end verification and final review not completed, no commit or push.
- T 155 - 01 05, 07 has not yet been implemented. According to the latest user requirements, this round will only record new TODO and entry point links, without continuing to modify the product code.
