# Todo 156: Start Independent Provider Follow-up Repair and Final Page Decision

> state: 2026-09-17 has been implemented by authorization F 01 09 and completed the self-assessment; necessaryverify still baseline failure; user has been informed of the explicit request for submit push. Implement verify and uncovered items see § 14. Source: [Todo154](todo-154-start-plan-independent-provider.md) After-delivery review, Air feedback and follow-up discussion on a case by case basis. This article replaces the original implementation of [Todo155](todo-155-start-plan-selection-dependency-cleanup.md); the Todo 155 maintains the investigation history and the conflict is for the final decision in this article. Review baseline: `f2b40bda8c`; not submitted before implementation of the label draft see § 11; this round has been reviewed concurrently.

## 1. The final range is attributed to the state

This round of repair starts the remaining reliance on the old connection mode, organizes the status display of the resident Provider, repair the team connection down, and suggests the name of the session model to replenish the plan; subsequent review confirms the submission recommendation of the reconciliation problem create the subscreen ((F 08, see § 12), and recommends balance sharing, on-demand refresh and 60 second validity period ((F 09, see § 13)). The sub-screen first model's delivery contract is completed before implementation, while the existing components, data owners and executing protocols are maintained.

| The facts                    | Source of authority                                                              | Location of display/consumption                                                |
| ---------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Next time submit the model   | Current input box/table valid Provider, model, options                           | Input box quotas, submitted with model recommendations                         |
| Model and error executed     | The Facts of the Session                                                         | session balance and business error reminders                                   |
| The history model switched   | The first is the fromProvider/fromModel, the second is the fromProvider/toModel. | Switch to separation prompt, do not read current draft or connection push back |
| Start Identity and Rights    | currentloginaccount,Account Source                                               | Provider availability, registry, settings page                                 |
| Payment connection selection | Saveselection and Selection in Submit                                            | Individual/team pull down, complete team identity matching                     |
| planbalance                  | The original UsageEntitlement service                                            | The plan and quota barrel are shown without creating a second balance state    |

```text
loginaccount → Account Source → Start The right to Registry
                                  ↓
The input box is valid Provider / model → The following is a list of the countries of the world by population.
Implementation of the session Provider / model  → Session balance and error feedback
History before and after switching Provider      → historyplan name

Save the paid connection + Selection from original submission → Payment for the selected items / Team scope
                             Not as Start The additional entry restrictions
```

`current` still shows a context matching accountacccess, and Start can be true at the same time as a paid Provider; it is not an input box selection, nor is it used to guess the drop-down box selection. Keep the desktop continuous, the phone replayable with the original submit owner.

## 2. F 01: Input box Start quota Removes old connection access

**discovery**: `resolveV4ContextPlanConnection` in `V4ComposerToolbar.tsx` requires a universal selection to exist and kind as a start-plan after Start in the input box. The overall individual/team/non-selection returned none.

**Impact**: The circle may completely disappear when the new session is not used in context; the circle may appear when there is already a context use, but the suspension layer still lacks Start balance. The circle also carries the context usage and cannot be considered a Start state point.

- [x] delete the above additional connection conditions of the Start branch, providing the corresponding balance between the Provider and the model in the input box valid.
- [x] Continue using the original account rights, model, configuration validation and "arefreshentry point".
- [x] Maintaining the individual/team quota dependence on the correct payment scope, without changing all of the Provider's semantics.

## 3. F 02: The old team is overwhelmingly failing to stop Start

**discovery**: `settingService.prepareLegacyAccountConnections` → readAccountProviderSettings of `node.ts` → `accountProviderConnectionResolver.ts` The old team lacked organizationId, and when complete failure occurred, unresolvedFamilies were generated; current would use the Provider icon unknown in the same brand including Start and skip queries.

- [x] Remove this limitation on Start, and Start continue is in the interest of loginaccount independent query rights.
- [x] When missing team information, keep the paid access limit on the information required, not guess the organization/project.
- [x] No migration, additional restore mechanisms or complex barrier.

The existing test has asserted Start with the entire brand unknown, and needs to be changed to the new correctly expected. The defect has source code and test evidence, but is not a confirmed cause of the previous Air plan deadline phenomenon.

## 4. F 03: Get, Success Feedback and View Plan

Two sets of processes must be distinguished: current activity receives entry points/dialogs carried by Marketing Touch; the old `manualClaimPlanModelGuideStore` and Toolbar consumer are waiting for the global Start, automatically select the model and display the Start button. The old manual did not find the production request.

** The final process**:

```text
Original activity entry point → Original Verify and Get → Success feedback
                              ├→ refresh Provider Rights and Balance
                              └→ Click by user“See the plan” → Permanent residence Start details

User-activated selection Start Model, or accepting a model recommendation when submitted → The actual use Start
```

- [x] Keep the original entry point, operation, success dialog and activity qualification rule; get the unchanged input box model or universal paid connection.
- [x] The button for jumping settings is unified by clicking on the plank. The actual content and buttons come from remote configuration, which verifies actual projection and navigation actions when implemented, rather than just handling local text.
- [x] Start Residence, click opendetails; rights refresh does not end on the original loading feedback on the details display, without adding special processes waiting for the entry point to appear.
- [x] Get interface success and refreshsuccess separately processed; refreshfailure cannot be reversed to get result.
- [x] Cleanup does not produce an entry point, does not restore the default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default and is the default default default default default default default default default default default default default default default default default default default default default default default default default default default default default
- [x] Get entry pointcontinue independent of the plan currently owned by the user, displayed as the original activity status.

## 5. F 04: Balancequeryaccountaccess parameters are filled in

**discovery**: The following call provides preferredProviderId, but leaks accountAccess; `useUsageEntitlement` does not match the parameters, `account providerUsageQuotaProvider` is not only driven by ID, Start can be returned not_configured,provider=null,quota=null.

| Calling location                                          | The scope of correction                                                                                               |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `useV4SessionQuotaBanner.ts`                              | Provider access is added according to actual execution description; original service end error prompt branch retained |
| `usePlanIdentitySnapshot.ts`                              | Check Start/ Payment Query, add parameters but keep the original plan identity statistics use                         |
| `MarketingTouchProvider.tsx` Balancerefresh after success | Complement the access description of the Start query, and still use existing services                                 |

- [x] Modify the above interface calls without requiring users to reconnect, without copying credentials to the UI.
- [x] Cover cold caches, already cached and refreshed, to prevent other entry points from filling the cache to cover the gaps.
- [x] No session feedback binding to an unsubmitted draft model, no newquota owner.

## 6. F 05: Start Residence with state on the right

### 6.1 Final product decision

**Start Provider is a permanent resident** The Hide Provider discussion program has been withdrawn. \*\* Show the rule, unify the Start name and real ID along the established brands. 2026-09-17 added the decision: The Z character symbols provided by the two experience plan users share, and the individual/team plan retains their own brand symbols. A permanent entry point is not always an executable model.

The original screenshot of the plugin programming plan/unconnection/configuration is currently not available. This round of changes to the state classification, reusing the page components already in place, and not making the page weight.

| The situation                                  | Finally showing and operating                                                               | The original/new nature                                                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Not logged in                                  | Start exclusive login instructions + loginentry point                                       | Adjusting the instructions and access, replicating the original login process; not calling connection Start |
| The first query has no content.                | + rotation in the original query                                                            | Recycled, no new skeleton                                                                                   |
| There is no clear plan                         | No experience plan available; retain original introduction and applicable event entry point | Start and Air State adjustments required                                                                    |
| Effective plan                                 | The first is the plan card, the quota card, the upgrade, the model management.              | Removeconnection/disconnect and payconnection down                                                          |
| It is in effect                                | Green is in effect                                                                          | Recycling, not committed                                                                                    |
| The quota is not synchronized                  | The right to refresh                                                                        | Recycling                                                                                                   |
| Quota is up                                    | 0%, empty progress bar, 0 / total; save plan information and model management               | Recycling without adding exhausted warnings                                                                 |
| First query failure                            | The first failed and the second retired.                                                    | Modify the classification and operation, no display, no plan or no connection                               |
| Background refresh failure                     | Cache/error processing with existing caches                                                 | Failure prompt bar not to cover old content, not to expand cache retain rule                                |
| Login/credential failure                       | Re-login operation of the server                                                            | Classification needed; normal network failure only retry                                                    |
| There is a real lack of Provider configuration | Configuration not available to display                                                      | Fixing error judgments, not due to lack of plan or balancefailuretrigger                                    |

- [x] Connect to `providerFamilyConnectionVisibility.ts`, `Detail.tsx`, `StatusCards.tsx`, original access/introduction entry point to avoid only changing the text resulting in the operation of the hidden.
- [x] Sometimes plan keeps the original plan name, expiration information, plan quota cards, model quota buckets, upgrades and model management layouts.
- [x] Multiple plancontinue is grouped exactly according to plan_id; one quota barrel is exhausted without affecting other barrel displays, or clearing the entire page.
- [x] Only the interface clearly proves that there is no valid plan to show the empty state. It is not good to assume that the no_plan is a history or expired date.
- [x] No model is counterfeited without a dynamic model list; Providers can make independent model judgments with the Registry.

### 6.2 Is clearly not new design

- The new quota has been depleted with the special warning bars or red style after depletion.
- Not new first loading skeleton; reuse query text and turnaround.
- New does not cover the default default default prompt for the default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default default
- No new Start Small round point loading mode, no modification of existing gray meanings, no expansion of the left-hand color system. De-enable ash/green executable/residual unusable ash and already grouped loading feedback maintaining normal state points.
- No refresherror is converted to retain old data. Current hook only retains the snapshot for some silent refresh; normal failure or service return unusable snapshot may be cleared/replaced, veriy as originally agreed.

### 6.3 Quota time is not a residual function

The balance of the response of the 2026-09-17 01:12:06 in Beijing time: daily period; two barrels expires_at= 1789660799 (9: `2026-09-17.log`: 59): plan ends_at= 1790006399 (9: 17: 23 QQNNNXZ) Log proves that both times are real. 59 21 23 59 59

```text
balance.expires_at → limit.nextResetTime → The time of the quota barrel
plan.ends_at      → expireTime          → The full plan expires
```

- [x] Keep the original time display, each barrel only uses its own expires_at, without borrowing the plan's expiry time.
- [x] No field does not falsify time; no additional commitment to return the time is required, and the last cycle may expire with the plan.

## 7. F 06: Team connection pull down to accurately reflect payment selection

### 7.1 Is introduced

`feeca80bd4` retains the only paid candidate for the old Start user, and the entry point for the active selection of the new Start user is selected by `selectedOption.item.provider.accountState.current`. The team entry inherits the old structure of the individual Provider object and is therefore misread; the empty value prompt is written in the SelectValue subcontent instead of the placeholder, leaving only the arrows.

### 7.2 This round defines how to fix

- [x] Directly pass settings page with the existing payment selection ((save + selection in original submit), not newstate.
- [x] Reuse existing complete matching logic: individuals by brand and type; teams by brand, organization, project, plan identity.
- [x] delete the user entry provider.current Guess the selected item.
- [x] The first option is not suitable for the first option, but it is suitable for the first option.
- [x] The only option is to hide when selected; the only option is to keep the downloadable operation when not selected.
- [x] Team is temporarily unavailable except for user cancelselection, and cannot be used only because of availability changes in the blank state; details show the reason for the corresponding change.
- [x] Start switching the input box does not change the global paid connection.

### 7.3 Is clearly postponed

Team entries can be built by copying personal plan data, and the three branches can inherit the provider, rights, subscription and quotafield. This is a structural problem that has been identified, but users ultimately decide** to stay with the subsequent exclusive governance**.

This round does not explicitly reconstruct all team entries, does not abstract team constructors, does not completely replace inheritance fields; only cuts off the drag selection to judge the error dependence on the object. The government cannot keep its middle-of-the-road approach in the hands of the good guys who are running the business.

## 8. F 07: session model suggests plan identification

```text
GLM-5.3(Personal plan)
GLM-5.3(Experience plan)
GLM-5.3(Team plan)

Model switched GLM-5.3(Team plan) → GLM-5.3(Experience plan)
```

- [x] The model names can also distinguish the source of the quota; other models use the same format.
- [x] The first time the mother was using the mother's cue and the corresponding toast.
- [x] The type takes a record/show its own authentic Provider ID, support account provider, PixCode and internationalizes it.
- [x] History is directly changed by the new rulerender, not migration; current account, connection, draft or directory changes do not change the wrong historyplan.
- [x] custom Provider retains the original name rule; the input box button, model menu and Subagent tag do not extend the modification.

## 9. Common boundaries aligned with documentation

- No migrationsession, task, automation, Subagent, bot or model selection data; keep the old kind:start-plan compatibleread.
- The company does not merge the two brands Provider ID, and does not launch Todo 101 with individual/multi-team full synchronization.
- Start No-benefit/non-available silent consumption fee quota; get a model or universal paid connection to browse unchanged.
- The same model recommended keeping the thinking compatible validation and the original submitted/accepted; task trigger, back-end execution, instant run, bot not recommended.
- Unnew identity read barrier, automatically restart, second accepted queue, connection or "statate".
- [x] The official Start spec, associated feature graph, will be aligned with the final decision of this article before implementation, eliminating the connection option, automatically returning the old description of the connection option, and retaining the original component design without introducing the withdrawn candidate.
- [x] Verify the authentication of the original reference before deleting old boot-like code; cleanup only for dedicated abandoned processes, not deleting valid history format compatibleread.

## 10. Regression and final review

| Number of the number | The scene must be verified                                                                                                                                                                                                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SF-01                | Two brands × global individual/team/no selection/history Start; input box Select Start to provide its quota                                                                                                                                                                      |
| SF-02                | New session zero context, already context; quota circle, suspended content and refresh normal; display correct scope after payment                                                                                                                                               |
| SF-03                | The old team organization repaired the failure, Start still managed to independently query; Team Access kept the original limitations                                                                                                                                            |
| SF-04                | sessionbalance, identity snapshot, after obtaining balancequery: cold cache/ already cached/ refresh                                                                                                                                                                             |
| SF-05                | Start Resident, not logged in, in query, no plan, valid, to be executed, failure, login failure, display correct status and operation                                                                                                                                            |
| SF-06                | quota is zero and retains the original card; multiple plan and quota barrels do not string data; barrel time is separated from plan due date, no field is not counterfeited                                                                                                      |
| SF-07                | After success, do not change the model/payment selection; view plan directly to open the permanent details; refreshfailure do not reverse success                                                                                                                                |
| SF-08                | Team selected and individual unavailable, download display team; team temporarily unavailable due to current vacuum; complete team identity matching                                                                                                                             |
| SF-09                | Old Start users did not choose payment, display request selectionplan; only one candidate can actively select; do not automatically select the first one                                                                                                                         |
| SF-10                | Plan, same name/different model, directory missing, history repositioning: separation tip/first use/toast correctly                                                                                                                                                              |
| SF-11                | Custom Provider tag unchanged; Chinese, deep-shell theme, desktop and phone narrow screen uninterrupted/outflow; left-handed newstate system                                                                                                                                     |
| SF-12                | Start, accurate analysis, request authentication, model recommendations, acquisitions, storage owners and continuous/replayable boundary non-regression                                                                                                                          |
| SF-13                | `/side <The Problem>` first submit:compatible and recommended when quoted;confirm only affects child, not using its original selection, close does not create/send and retain draft; empty `/side` does not prompt; both delivery modes maintain originalempotency and admission |
| SF-14                | Recommendations, settings pages, input boxes, floating-level balanceresult of sharing with Start accounts; settings page refresh after zero, recommendations cannot continue using the old valid quota; results from other accounts/providers cannot be mixed                    |
| SF-15                | Recommended balance not exceed 60 by actual quota judgement at seconds; refresh backlog after 60 seconds or unknown time, continue original selection this time, do not wait for query; submit the next time after success with a new result                                     |
| SF-16                | The same brand A → B: reuse account/provider refresh mechanism read B balance; allowing short-term use, older samples beyond validity period are recommended for stop use; queryfailure along both withdrawal and unblocked submission                                           |
| SF-17                | session switching, component unloading, re-hunting, the next day entry cannot make the old balance new again; repeated access repeated 60 second-saving flow and in-flight merge, no extra rounds when not in operation                                                          |
| SF-18                | Check the barrel validity by submit time: snapshot is not recommended for new but expired barrel; service end time is counted after sampling, retaining the original barrel/plan time display rule                                                                               |
| SF-19                | Get/benefit change triggers the original refresh link and sync recommendation basis; zero quota update is recommended for restoring after the correct quota, but still does not automatically cut model; covers all recommended entry points and the same host cell path         |

The old test series must be universally selected to start to have the quota series and the old team to complete the failure Start and the unknown series must be synchronized to correct the expected, without retaining the contradictory assert. The first test that can prove the correct expected test is then performed.

The following are the requirements for the use of the new operating system: E 2 E, compliance with the e-case-lifecycle of the e 2; deep-shadow subject/narrow-screenverify does not pose for a physical phone or full Web shared-host E 2 E, not covered items are clearly listed.

- [x] Overall review: Reviewed by state, source, call parameters, field attribution and errorpath, and added new scenario acceptance, see § 14.
- [x] Submitauthorization: CLI baseline lint and old protocol border check still failure, has been explained to the user; the user then explicitly requests to push the change to the wheel. Keep the failures record and run the Git check box correctly.

## 11. The suspension of the site and the evidence border before implementation

- During the investigation, an existing testfile 5 was passed; it still contains old semanticsassert that cannot prove that the problem has been solved. 118
- The original source probe veriy a combination of eight sets of connections for both brands, with only the old start-plan returning the context of the Start quota; the missing accountAccess query returning the not_configured empty snapshot.
- Prior to the suspension, only the relevant unsubmitted drafts for the label: `packages/ui/src/v4/composer/modelTriggerDisplay.ts`, `ConversationRowView.tsx`, `SessionPane.tsx`, `packages/ui/test/v4ConversationRowViewTimelineMarker.test.ts`, and the tag rule paragraphs for `docs/zai-start-plan-provider.md`.
- The label draft has previously verified 7 failure, and the corresponding 2 file 28 has been approved after modification; complete code check, visual/end verification and final review unfinished, no commit/push.
- This round has only recently been drafted by TODO and updateentry point, not continuous product implementation, not good at rolling back. The restore implementation cannot be completed directly by a single review draft under this Article.
- In the subsequent full-link review, users confirmed that F 08 was added and that F 09's recommended balance sharing, on-demand refresh and 60's second validity were confirmed. Users are allowed to use the account for a short time, but cannot continue to use it without the new complex identity barrier; specifically, see § 13, which is no longer considered for discussion.
- Conditional doubts of multiple instances of quota attribution/list key through the baseline replication: `StartPlanBalanceCard.tsx`, `StartPlanContextBalance.tsx`, `account-providerUsageQuotaProvider.ts` are no different from the pre-reformed `2772217134` and the local `origin/staging` at the time of the replication. The built-in probe does not prove that the production interface allows the combination, is not listed as a defining defect in this introduction, nor is it authorized to modify the original grouping/display rule that has been established by F 05. History `13bb702b38` withdrew the key with the entitlement_id single-contract fortress, after which `853b93b2c2` restore the theme to an earlier version; history notes that the current interface cannot be replaced with a current-contract verification.

## 12. F 08: Fixing the issue of the band create sub-screen Submit recommendations

**confirm**: 2026-09-17 user requested to add. Current `SessionPane` returns to `/side <The Problem>` in advance, calling `createSelectionSideSession({ firstInput: { text } })`; CLI create child to directly start the first input, bypassing the experience plan recommended in the normal sending path. The normal side-screen chat is still shared path.

```text
Submitted by the user /side <The Problem> → The valid model of the actual inheritance of the analytic session → Shared model recommendations
  Confirm switching → I'm not sure. Start selectioncreate child Submitted the first article
  No, not at all.     → by child Create and submit original selection
  close     → Keep the input drafts, not create childNot sending the first article

Father Session's model, operation and queue remained original semantics
```

- [x] The first submit boundary with text create sub-screen accessed shared recommendations, retaining the same model, thinking compatible, quota and the existing rules that no longer prompt the sub-screen.
- [x] The actual inheritance and analysis of the child model cannot be judged by the parent input box draft as the child's execution selection.
- [x] After confirm selection must be passed to child. The first execution is bounded by the original save, the box cannot be popped up and the old paid model is still executed; the parent session model or the universal payment connection are not modified.
- [x] The currentcommand only receives firstInput.text; implements the spec/protocol contract that is used to transmit the first model explicitly, verifies the type and runtime schema on both sides of the App, Host, CLI.
- [x] Keep the original admission, ACK, debug and failure processing with the first input; do not create an accepted queue, without sending a switch or automatically restarting it.
- [x] Open only the sub-screen, not recommended; normal sub-screen chat does not repeat access; the rule of exclusion for backstage, retry and Bot remains unchanged. `/side`
- [x] Confirm/no/close, thinking incompatible, unknown/zero quota, no more prompts, child and parent isolation; use the Pro admin SSH verify endpath and verify the original restore boundaries of the continuous/replayable respectively. 13

** Pre-implementation proof boundary**: The original survey came from the front end branch, shared schema and CLI handler, at which point the CLI buildentry point was missing. The implementation phase has built CLI dependent and completed the first requestverify of the Directional Regression and Pro, see § 14.

## 13. F 09: Recommended balance sharing, refresh and validity on demand

**confirm**: 2026-09-17 user confirms the program and requests a drop-down. The user can't switch to the plan/switch plan/no longer prompt the user to dial the planquota when the model has experienced the same planquota. This section deals with the long-term use of old balance, and the two issues that remain with old balance after a brand-name account change.

** Current status**: `useStartPlanRecommendation` only enables refreshOnMount; `useUsageEntitlement`'s initial branch has an unlimited validity for the use of shared caches. The recommendation is different from the request parameters/cache key of the settings page, and the settings page refresh does not update the recommendation based on it. The quota barrel will judge the time the snapshot was collected, not including the time before the submission. Hook Tonson is still recommended, unreported queries, settings page balance is zero but still recommended, and the same brand name is still used after the old quota; these are proofs of the problem, not proofs of completion.

### 13.1 Share the Balance Facts

- [x] Unified Start query parameters and cache identity; recommendations, settings pages, input box quotas flowcharts read the same Host, share query results and update notifications of the original service when the same Start account is used.
- [x] New balance after the settings page/floor refresh should update the recommended basis, and cannot continue to form synonymous caches that are not updated with each other.
- [x] Replicate existing account/provider rights and disability events, maintain the boundaries of different accounts, brands, providers, hosts; not create a new balance owner, not copy credential to the UI.
- [x] In the balance of fact, each entry point still makes a decision based on its valid model selection, registry, thinking compatibility and host recommendation preferences. The query parameters must not be unified bypassing the original query attribute or model execution validation.

### 13.2 Refresh as needed

- [x] When you access the recommended capability page user, submitmessage/savetask, etc., check if you need to refresh. Common access to replicate existing `USAGE_ENTITLEMENT_ACCESS_REFRESH_MS` 60 second-saving flows, conversion requests merge and failure avoidance.
- [x] When account changes, plan changes or rights changes, the Reuse Settings page already has a Provider's rights fingerprint and refresh mechanism in the background to read new resultconcurrency to the relevant consumers. account/ get refresh using the original triggeremantics, without newsync sending access restrictions.
- [x] The refresh transition period allows account changes to be used for a short time; new results are replaced after returning. When a query fails or there is no new result, the expired snapshot cannot continue as a recommendation basis.
- [x] No new rounds are used; the 60 secondary rounds are usually refreshed and recommended based on validity, not requests fixed once per second. 60
- [x] No new account switches the barrier, automatically resumes or second accepted queue.

### 13.3 Recommendation rule when submitting

| Balance facts when submit                                                                                                        | Identifying the behavior                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| The most recent successful sampling was no more than 60 seconds, and the same model barrel is still valid and has a clear quota. | The candidate's original thinking/preference conditions are met and recommended normally.                      |
| The most recent success sample was not more than 60 seconds, with a balance of zero.                                             | Not recommended, continue original selection                                                                   |
| The balance sample is greater than 60 seconds, or has not yet been detected.                                                     | Refresh the existing stream/defective rule background, continue original selection, do not wait for quotaquery |
| queryfailure                                                                                                                     | Normal submission is not affected by skipping the recommendation; follow-up to the original rule retreatry     |
| The snapshot is not longer than 60 seconds, but the corresponding quota barrel is expired.                                       | The original rule does not apply to other valid barrels of the same model.                                     |

- [x] Recommended timing based on the most recent real-success sample, readcache, reload, cross-entry point return cannot be reset age; refreshfailure cannot extend the validity of the old valid quota recommendations.
- [x] The quota barrel is valid for the actual time of submission. When using service end reference time, the time elapsed after the snapshot was collected cannot be fixed at snapshot.serverTime/generatedAt; the processing boundary of the original service end time with the local clock difference is retained.
- [x] This valid deadline is for recommendation decisions, not to change the display cache of all planpages to 60 after seconds, nor to new depletion/refreshfailure prompt style.
- [x] The first submission after a long delay may not be recommended: this time the original model is used as usual, the back-end is re-balanced and the subsequent submission is judged normally. Start will not be automatically rebooted or reused after the original submission has been sent.

```text
account/Provider Change, get it done → The right to free speech → release new Start balance
Go to the page/Submitted by the user          → Refreshcheck on request60 The second-saving flow, merge, retreat
                                                  ↓
                               Sharing balance → Settings page/Floating/Recommended to consumers

Submitted this time → The snapshot is 60 In seconds and the current is effective
  Yes, I did. → The same model, thinking, positive quotas and preference judgments → Originally recommended dialogue/submitpath
  No, not at all. → Background refresh as required; this original model is submitted as usual, not waiting, not repairing
```

### Acceptance and implementation of 13.4

- [x] SF-14, SF-19, specially veriy the old zero-quota conversion and the old zero-quota conversion as two-way conversion, and the same brands account exchange, re-hunting, cross-day, refreshfailure and restore.
- [x] Check all shared recommendations for entry points: Session, Automation, Subagent, Manual Wiki and F 08; keep the original submit/save owner of each entry point, verify the identity source and the sync boundary of the Host phone.
- [x] The official Start spec recommended ruleupdate as the final rule in this section before implementation, and supplemented the relevant regression test. The original limitation on the disc has been lifted by the current execution authorization.

Multi-example quota grouping/list key (see the previous review of item 4) is not processed at the user's discretion, maintaining behavior consistent with the original baseline, and not as an ancillary reconstruction of F 09.

## 14. 2026-09-17 Implementation and self-report

### 14.1 Has been delivered

- F 01 / F 02: Start quota input box as judged by the valid Provider; the old team organization repaired the entire failure only limiting the payment plan, not blocking Start. Payment scope and execution of authentication reserved.
- F 03 / F 04: delete the old automatic selection mode that does not produce entry points; the actual marketing button will check the Start details entry point as a filter by navigation action; get the success of the refresh provider and the shared balance, without changing the result, model or connection. The first step is to get the information from the user.
- F 05 / F 06: Start residence, reuse existing state cards; distinguish between no plan, network failure and explicit login failure, receive retry/login, and no longer misreport unconnection or configuration failure. No plan does not show a pay-as-you-go order button. Pay to drag readsave/submit selection, match as a full team, and no longer view the replicated individual Provider.current.
- F 07: First model tip, switch the separation lines and toast to the respective real Provider ID, tag the individual/experience/team plan, support both brands and Chinese; no migration history.
- F 08: The sub-screen first article recommends that the valid model inherits the parent runtime based on the confirmation of the selection through a createSelectionSideSession.firstInput.modelSelection. The father input box draft was not rewritten.
- F 09: Settings page, floating layer, Start query parameters and account fingerprints for recommendations and get refresh shared with the original service. Normal access uses 60 second-saving flow, concurrencymerge and error evasion; it is recommended to use only real samples within 60 seconds and count the time the barrel has expired. Share queryfailuresync to recommend entry points; no operation, no query, no newbalance owner.

### 14.2 Regression and evidence at the end

The following groups overlap and cannot be added to the sum of the independent cases:

| check                                                                 | Results and evidence                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Freshness/workspace before implementation                             | Checked; retained the original file and label drafts, unreset user content                                                                                                                                                                                                                                                                                                                                                         |
| The root causes of regression                                         | `pnpm exec vitest run --changed HEAD`: 622 file, 7041 bar passed, 7 bar was skipped, `/tmp/start156-unit-changed.log` was skipped. `test:unit:affected` jumped because HEAD was upstream, not counting as running proof                                                                                                                                                                                                            |
| The final page/shared balance direction                               | The 4 file, 223 article was passed, `/tmp/start156-final-targeted.log`; marketing `/tmp/start156-marketing-final.log` file, 12 article was passed, 2                                                                                                                                                                                                                                                                               |
| Session Desktop/Mobile Submitment Point                               | 68 article is adopted, containing new 6 group sub-screen confirm/no/close, parent model and draft isolation assert; `/tmp/start156-session-mobile.log`                                                                                                                                                                                                                                                                             |
| Check the root code                                                   | Typecheck, lint, architecture:check --changed through;lint 54 was a warning, architecture of 0 violation. The following is the list of the countries of the world: `/tmp/start156-{typecheck,lint,arch}-reviewed.log`                                                                                                                                                                                                              |
| CLI type/affected caller                                              | 28 typecheck task passes; sub-screen native 8 bar passes; selection child,continuous/replayable, to redirect to 3 file 26 bar passes through the 187 bar screening skip), `/tmp/start156-cli-typecheck.log`, `/tmp/start156-side-cli-green.log`, `/tmp/start156-cli-integration.log`                                                                                                                                               |
| The following is a list of the main characters in the anime series. 2 | `macbook-pro-admin`, isolated directory `/Users/dev/pixcode-start156-pro-e2e`; finally run `desktop-e2e-20260917051754556-p53534-7ee59f80ae96b31e` is passed. Cover team pulldowns, Start circles/tags, Subagent/Automation recommendations, chat closes/can't/confirm, sub-screen headers, real request Provider/thinking, main draft isolation, and no more prompting and restart to keep                                        |
| Pro browser page state                                                | 64 group: two brands × 8 state × desktop/ 390 px ⁇ Chinese English ⁇ deep shallow theme combination passed; after modifying the pending tooling field and the empty plane widely used order button, 16 group passed the empty plan/to be in effect oriented retest. `/tmp/start156-browser.log`, `/tmp/start156-browser-final2.log` (Pro); the scan has been copied to the local `/tmp/start156-pro-evidence/browser/` and checked |

Additional Pro regression: `marketing-touch-entitlement.test.ts` and `repo-wiki-model-plan-selection.test.ts` are both passed, running `desktop-e2e-20260917052049566-p56236-413567dc76597ef7`. Asserts refresh does not cover connection after acquisition, the old Start selection remains, the only paid candidate is available, and Wiki cannot/confirm persistence after switching. The summary of the final two runs has been copied from the local `/tmp/start156-pro-evidence/{desktop,claim-wiki}/`.

SF-01 19 is covered by a combination of components/Hook/Service/CLI and end-to-end proofs, which does not mean that every combination is E in the complete product. Particularly mobile evidence is the compact ForRemoteControl regression of the shared SessionPane, the CLI replayable border with the 390 px browser check;** unknown running physical mobile Safari or full Web shared-host joint E 2 E\*\***. Windows/Linux Electron, real accounts and online paid interfaces are also not running. E 2 E external services use isolation fixture, UI, Host/Worker, protocolrequest construction and persistence to run real links; newcase is still pending, not automatically transferred or declared CI access. 2

### 14.3 Self-revised and retained boundaries

- The discoveryquery failure itself has not notified other balance consumers, which may have caused the recommendation to continue with the old valid quota; the original shared error/defeated owner releasefailure fact has been reported after the refreshfailure of the supplemented settings page.
- The audit will change the explicit login ineffectiveness to a structured account LoginRequired to show the facts, avoiding login/retry behaviour using the i 18 n text key.
- The empty plan uses the general order button, which has been removed from the Start button; retains the plan introduction and activity qualification rule. Planupgrade and zero quota original cards remain valid/effective.
- E 2 E The corrected visible text is still read in the layout process, and the old dialog in the exit animation is misjudged as secondary recommendation; it is finally running after the corresponding UI state is passed. pending Visual filters are correctly effectiveTime/entitlementId and add a visible stateassert.
- The recommended Session, Automation, Subagent, Manual Wiki entry point, not moved to the backend to execute, bot or run immediately; the backend screen has no new independent accepted queue or pre-cut model.
- Reference checks before exclusive export delete; existing model menus are retained by general guide capability and other consumers.
- No migration, automatic payback, new account barrier; team entry replication structure, multiple instances of quota attribution/list key, maintained as it was after a confirmed extension decision.

### 14.4 Unpassed Access to the Baseline

- `pnpm --dir apps/pixcode-cli lint` failure: the original file for telemetry/adapters/contracts/debug exceeds the existing 400 line limit, log `/tmp/start156-cli-lint.log`. For example, the content of `telemetry/src/model-api-recorder.ts` is completely consistent with HEAD. This wheel has been passed, not to attribute CLI total failure to this wheel.
- `v4-native-boundary.test.ts` discovery 3 was originally V 4 → Old protocol import: `commands/handlers/goal-compact.ts`, `commands/handlers/session-flow.ts`, `commands/prompt-turn.ts`; the three files are the same as HEAD. The first is the log `/tmp/start156-cli-tests.log`. The modified side-screen handler does not introduce this type of dependence.
- The feature graph is parsed, but the original 4 column hangs in the blank, and the old codeSeed for plan-entitlements points to the now-defunct `modelProviderFamilyConnectionSelection.ts`; this round only syncs the confirmed planinvariant, not the extended chart governance. Codegraph service current is not invoked, affecting the scan using actual reference and regression evidence, and does not claim chartindexverify approval.

At the end of implementation, the default rule of the root AGENTS is to keep the workspace unsubmitted; users explicitly request a push after knowing the above limitation, so they continue to submit and run the push pads normally. The failure and unverified items continue to be retained, and this submission does not represent the complete approval of the access ban.
