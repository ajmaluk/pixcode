# Todo 73: side-by-side accountplan tag and personal/team rights

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> The side-by-side graph E 2 E is unified into Todo 78; this Todo maintains the implementation and single-metering record.

> state: Completed: Type check and lint passed; desktop graphics E 2 E for Mac environment running again)
>
> Source: 2026-09-03 MacBook Air Factory Feedback, personal rating/team tag disappeared in the lower left corner next to the username.
>
> Relation: Provider Account Access end of consumption; does not rely on Todo 68 implementation, 72 does not modify the code in this drop-down.

## 1. Confirmed questions and evidence

The tag component is still there, not because the designer `fix/model-settings-ui-polish` has deleted the tag, nor because of the CSS issue of this discovery.

The `~/.pixcode/v2/logs/2026-09-03.log` of Air is in 15: 51: 36.836 record accountsyncresult:

- `account:pixcode-individual-coding-plan.access.entitled = false`;
- `account:pixcode-team-coding-plan.access.entitled = true`.

The team's quotaquerysuccess for the same period. Explaining that the account does have team interests, and that the label disappearance cannot be interpreted as a lack of plan. This time, the proof is log and code, Air verify after the repair has not been completed, and no CDP snapshot of the current component memory state has been obtained.

`WorkspaceSidebarFooterUsageSummary.tsx` uses the Individual Provider to call `resolveEntitledAccountProviderAccessFingerprint()`, but uses this fingerprint as the enabled prefix for `useEnterpriseCodingPlanProducts()`. The team query is closed when no individual human rights interest is returned. The `subscribedTeamProducts` was then empty and the headline returned to null. PixCode has a symmetry problem.

```text
No personal plan rights
        |
        v
Individual fingerprint Empty
        |
        v
Team pricing query is disabled
        |
        v
Team The data on the label is empty, even if the data is not available. Team Provider.entitled = true
```

The personal provider query has been blocked in history; the provider has not sync-disabled after reconstructing the individual/team identity. `bec05c983c` also narrowed the read interface unification to entitled semantics, where the currententerror dependence remains. It's not about relaxing the `resolveEntitledAccountProviderAccess()`, but the fact that the caller should read the right product.

## 2. Confirm behavior is associated with state

```text
currentaccount Family + Ready ProviderSettingsView
        |
        +--> Individual access.entitled + Personal level queries --> Personal grade tags
        |
        `--> Team access.entitled --------------------> Team Tag candidate

display priority: Confirmed personal ranking priority, otherwise according to existing loadingruleddisplay TeamIt's not showing.
```

- Team tags directly consume the same Family's Team Provider `effectiveConfig.access.entitled`; no personal plan, current selection of Team, executable model, API Key, or pricing success as a team account is required.
- Personal ranking continues with an existing personal entitlement snapshot and a class formatting, not new-level inference or alternative text case.
- Preserving prioritized protection during individual queryloading; not considering Ready/readfailure as a confirmed no-privilege.
- Currentaccount Family is unchanged, Family is switched, logs out, rights refresh is redirected; no other Family's old Team state is displayed.
- The label is just a display, not a rewriting of the Account Overlay, not a change in model selection/credential/quota, nor a new persistencestate or routine.
- Team pricing is still responsible for organizing, projecting, pricing and upgrade entry points; it cannot delete all relevant queries because the company is no longer dependent on it.

## 3. The impact side of the story

The following is a list of the most common types of data processing: The scope limits the necessary adjustments to the account plan tag and its shared hook.

| Entry point/ Priority                       | Sharing realizations and data                                                                                    | This time the border                                                                                                                                      |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The headline is labeled as "must-inspect".  | `WorkspaceSidebarFooter` → `useWorkspaceSidebarFooterUsageSummaryState` → `resolveSidebarFooterProfilePlanBadge` | The new approach is to transform the individual/team facts into independent readings, retaining existing styles and internationalizing the existing data. |
| Footer quota and upgrade, must-inspect      | The same UsageSummary hook, `teamSources`, `currentUsageSource`                                                  | Team query does not rely on individual human rights interests; organization/project sources do not degrade into personal sources                          |
| Provider Settings plan card, should-inspect | Account Access helper, enterprise pricing hook                                                                   | Keeping existing accounts and plan card behavior, not all-inclusive loosening of helper                                                                   |
| Desktop/Web/Mobile/Remote, invariant-only   | Hooks, services, and family borders are injected.                                                                | Repeat the current accounts fact source, no new runtime or direct-connection platform API; no change to task continuous/replayable links                  |

The authority facts come from account services, projected through Account Overlay / ProviderSettingsView; ratings and prices retain their existing services and caches respectively. The label has no Composer draft, default model inheritance, submit command or persistence drop-off point. The entry point shares data, not all display conditions.

There is no codegraph tool available, and evidence is available using a previous round of direct source, caller and git history verification; the range is from Footer to hooks/helper to two layers. The `packages/ui/test/workspaceSidebarFooterWebRemoteControlTooltip.test.ts` test has already covered the tag rule, but can't replace the hook only when the team's rights are in the best interest, and the upstream actually sends the components/hook regression of the Team Fact Hook.

Graph drift / proposed delta: `capability.plan-entitlements` should be added to the Footer tag entry point and the Team does not depend on the Individual invariant. The chart filecurrent is modified by another task, which does not edit in parallel; it is executed with the alignment and execute the chart integrity check. The old Provider ID/enabled/apiKey description of the associated fact document `docs/usage-stats-app-coding-plan-split.md` is not a current contract, and does not restore the old design; this Todo does not extend to the entire use of statistics design rewrite.

## 4. Execute the list

- [ ] Pre-added regression: The individual false/team true appears in the true form ProviderSettingsView, and the Footer, assert Team tag appears.
- [ ] Read the individual/team account access of the same Family, modify the badge input and team query access, remove misleading variables/comments.
- [ ] Check `teamSources` and other memo dependencies: read Team Access Team must subscribe to changes in fact, and cannot rely solely on Individual Access.
- [ ] The pricing query required to maintain the quota/upgradeentry point; and the normal build of the subscription team project without the addition of repeat queries without any individual human rights interest.
- [ ] Update Spec/Strateges related to test, clarify Account identity, grade, project price are different facts, not a new set of statemodel.
- [ ] Complement the interaction with E 2 E, performing the affected single measurement, `pnpm typecheck`, `pnpm lint`; verify and record submit numbers, screenshots and de-sensitive logs on MacBook Air.

## 5. Acceptance case and transmission

Confirmed dimensions are for Family, individual/team interests, loading/refreshstate only; no unrelated combination of model, reasoning, taskqueue is used.

| Case  | Settings and actions                                                                         | expected and evidence                                                                                                                      |
| ----- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 73-01 | Account provider Individual false, team true; Cold start sidewall                            | display Team; component/hook regression + E 2 E + Air                                                                                      |
| 73-02 | PixCode is also in the team's best interests.                                                | display team; component/hook regression                                                                                                    |
| 73-03 | Individual grades, with/without team interests                                               | Priority display personal rank; there is already a ruleregression                                                                          |
| 73-04 | Both are not entitled to benefits, or only Start Plan.                                       | No counterfeit individual/team rankings; single-testing                                                                                    |
| 73-05 | Switching from a Team Family to another unauthorized Family, or logging out                  | No remaining old Team tags; component test                                                                                                 |
| 73-06 | Personal queryloading, Provider View unready/failure, restore; team rights change separately | Do not identify the unknown as unauthorized, restore it to the latest facts display, and do not rely on refresh the entire page            |
| 73-07 | Open Footer quota/upgradeentry point only when Team; pricing failure                         | success: maintaining the correct organization/project; failure along existing error processing without erasing the confirmed Team identity |

Pruning: No model request, no new provider replay fixture; no session/submission changes, no extension of the conversationstate space. E 2 E control interests return on the basis of existing account/provider fixture, waiting for observable state, without fixed sleep. The low/deep theme, medium/English and narrow screen representation check, not the visual design of the label. Remote scenes keep the existing account sources isolated. case, coverage and E 2 E state are planned and are archived according to the e 2 e-case-lifecycle when implemented; this log survey cannot be written as a repairverify pass. Current does not require users to re-decide. Details of the testfile landing point and the time of Air execution are determined at the time of implementation.
