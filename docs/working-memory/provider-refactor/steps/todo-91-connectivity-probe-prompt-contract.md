# Todo 91: Fixed connectiontest Prompt contract

> 2026-09-12: Output budget is continuously adjusted by Todo 144 to standalone 1 Token; the 5,000 budget record in this text history is no longer a current requirement, and the exact Prompt contract remains unchanged.

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> state: Direct revisions have been implemented and completed, offline requestverify and Pro isolated Electron verify (2026-09-08) have been completed. The white list of services is unchanged, and the actual account is not tested.
>
> The main check lines are `c017752329`, `provider-refactor-e2e-recovery`.

## 1. The verdict has been confirmed

The connectiontest unifies the following fixed messages to preserve the exact text, size, markers, characters and order:

```yaml
system: You are PixCode connectivity probe.
user: hi
```

- The current formal model maintains the flow-like execution links, consumes the full flow and processes along existingingerror.
- Start Plan rights detection breakdowns that do not restore staging, and do not filter rights successes as modelconnections successes.
- Do not add instructions, international documents, historyconversation, tools or other systems to this group of messages; do not allow other requests to replicate this group of Prompt for ordinary conversations, headings, Wiki, Subagent, etc.
- The connection test for the normal API Provider and the Account Provider uses the same template. Off-Peak Hide, no newsettings page testentry point, no access to or consumption of tickets.
- This item does not restore the old Host HTTP Probe, does not modify model selection, account connection, Personal Config, persistence format or migration.

## 2. Background and correcting errors

`core/src/runtime/methods/workspace-generate-text.ts` of the current `testModelConnectivity()` only sends a user message `Reply briefly to confirm connectivity.`; `8ea78019f7` is introduced and the subsequent test of `49e1f83710d` solidifies the text.

The old Start Plan helper added the system + hi above to `2ae01c7584`; however, `3162baa586` subsequently changed the upper normal entry point to just check billing/balance. The fixed staging `16d999f6a48b` and the local `origin/staging` `a311537aa6` are both retained for early return. So the fact that there is still a shortage of old helpers is not the same as the shortage of staging current sending this Prompt shortage, nor is it proof that the service-side white list has been abandoned.

The user explains that the server may restrict account requests by the Prompt whitelist. The client warehouse cannot prove that it understands the list's current content or rules; this ruling is based on a clear fixed template, without claiming that the service end has been configured or that the actual account has been verified. The user must not repeat the test with the real account before it is confirmed.

## 3. Impact attributed to state

The following is a list of the most common types of content contracts: The range is only connectiontest, without changing session or restoresemantics.

| UI scene                                | Share implementation and demonstration state                                     | Source and validation                                                                                | Submit/Authority execution                                                   | Modelling and isolation                                                                                |
| --------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Account details model test              | Detail → ModelRowInput / useModelProviders; in-line pending with result feedback | Provider/Model saved; official Registry,Request Auth validation                                      | Settings Service → Agent protocol → testModelConnectivity → Model.streamText | Desktop/Web sharing; maintaining existing target environment routes without changing currentconnection |
| Common/template example model line test | InlineEditableProviderCard → The same line of control and hook                   | First flush the Provider draft; service waiting for the corresponding write, Worker refresh Registry | The official Adapter is responsible for the API format and option mapping.   | No new temporary Registry, no changes to other models or running requests                              |

```text
clicktest -> Waiting for the existing Save Borders -> Officially Registry create Model
                                      |
                               Fixed system + hi
                                      |
                        Officially Adapter / Request Auth
                                      |
                            current API The format of the flow request
```

| Classified     | Relationship with the checkpoint                                                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| must-inspect   | `testModelConnectivity` Creates a message; the adapter is converted to the final request body for the Anthropic system/messages,Chat messages,Responses instructions/input |
| should-inspect | currenttest `workspace-generate-text-streaming.test.ts` consolidates the old user text; replaces it with a new contract and adds no history/notoolassert                   |
| conditional    | Account request is still dependent on currentcredential, normal request security validation chain; cannot be used to bypass authentication by restore Prompt               |
| invariant-only | Save/refresh, minimum open reasoning level, output budget, timeout/retry, error feedback, workspace isolation are maintained; no Session/Active Model changes              |
| evidence-only  | The old staging helper and the older Service, the old privilege test are used to tell history, not file restore                                                            |

The code chart tool is not available, and has been tracked from the `surface.provider-settings`/`service.provider-settings` seed to call tracking verification directly; the default two layers, across the Application Agile Agent execution landing point, trace further to the Core/Adapter. The path is ModelProviderSection → useModelProviders → Provider Settings Service → pixcodeAgentService → workspace-model-runtime → Core testModelConnectivity. The diagrams add to the source links for this Todo; no other history diagram semantics are currently being rewritten.

## 4. Implementing the boundary with cleanup

1. The connection test description of the current valid `design/registry/settings.md` before the update is performed, specify the template and scope, and then write the failuretest.
2. The only fixed template/naming constant in the connectionontestmessage construct is maintained, without scattering multiple synonyms Prompt; no newconfiguration items, UI input or protocol parameters are required.
3. delete the old string and the corresponding old assert that were replaced; do not copy staging, do not introduce the Provider ID specification.
4. The exact text is hard-contracted; the protocol sequences the reuse of the existing Adapter. Ultimately, the body must retain the system role and the user role, and cannot integrate the system into the user. If the server end requires a specific sequencing structure and the existing Adapter is not satisfied, first specify the service end request and then discuss the minimum adaptation, and cannot guess changing the request.
5. The current support for calling maximum 5,000), the flow, the minimum reasoning, the source head, the request security validation, the timeout and the retry are not changed. Other differences mentioned in the previous audit were not allowed to restore in this round; the risk of a source-headed risk remains to be discussed and cannot be declared to have been eliminated entirely by the Todo.

## 5. Acceptance and pruning

| Case                                                | Scene and operation                                                                 | Assert/proof                                                                                                                                             | state                                                 |
| --------------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| C91-01                                              | Core testconnection, mock model collection of requests                              | It's just that system + user is two, fixed exact text and order, no tools/history; flow error still failure                                              | accepted; single-tested                               |
| C91-02                                              | The three official adapters, injected into offline transport                        | Intercept the final request object, confirm system/user text and characters stream=true;request model ID unchanged, not based on prompt contains release | accepted;protocolrequesttest to be implemented        |
| C91-03                                              | Account(Start/Personal/Team) with a common Provider using a fake credential fixture | The same template; identity and credential not used; Start still running modelrequest, not changing back to rights-request                               | accepted; service/ execute pathtest to be implemented |
| C91-04                                              | Isolate the electron environment from the model line                                | Final request to meet the contract, success/failure feedback is normal; normal conversation selection and configuration are unchanged                    | accepted;E 2 E to be written/reviewed/run             |
| Non-connectiontest consumers                        | The following is a list of the topics covered by the article:                       | invariant-only; do not change the generateWorkspaceText or share the help option to pass this Prompt                                                     | Not expanding to transition across the country        |
| Real account white list test                        | Re-send different Prompt                                                            | Pruned; sealing risk, not as automationverify method                                                                                                     | This round of veriy is prohibited                     |
| All the brands x all the protocols x all the themes | Full ranking                                                                        | Pruned; fixed text without locale/theme branches, protocol triad and account/general representation sufficient                                           | Representative of coverage                            |

The implementation phase is based on the existing E 2 E lifecycle supplement modelconnectiontestcase and coverage record, newcase first pending artificial review; test transport is prohibited from falling back onto the real network. The MacBook Pro runs the Electron verify isolator, and the phone/remote does not have actual veriy, and is not replaced by desktop. The following is a list of the most commonly used methods of measuring the performance of a single test: `pnpm typecheck` `pnpm lint`

## 6. Connecting to unconfirmed items

- Todo 90 continue is responsible for adding/editmodel shared draft, independent of this item; MFJS style and coverage are discussed, not mixed with this Prompt Todo.
- The only external unconfirmed item: which fields, roles and sequencing formats match the current whitelist on the service end. This is recordclienttarget, not claiming the service end has been set.
- Implementing record see the following section; not verifying offline is equivalent to a real account whitelist being released.

## 7. Implementation and review record (2026-09-08)

| project        | result                                                                                                                                                                                                                                                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C91-01         | Core four identity accuracy messageassert before red (4), only construct point after modification; new throwing; error event; no finish failureassert; original low reasoning/budget/complete flow and Wiki behavior retained                                                                                                                     |
| C91-02/03      | `connectivity-probe-wire.test.ts` uses formal configuration analysis, runner options and three SDK Adapters, offline transport intercepting final JSON; six sets of ordinary/account identities verify accurate character text, stream/model, false credential isolation, no tools; all requests are intercepted and do not return to the network |
| C91-04         | pending E 2 E Starting from the real settings model, the case-local loopback server returns a success SSE/400 failure; the final two requests are both fixed templates, Personal file,connectionselection and Composer draft.                                                                                                                     |
| Code reviewing | Only the connection testmessage and naming constants are produced; generateWorkspaceText, Adapter, Request Auth, protocol, budget, retry or connectionstate are not modified. delete old Prompt asserts, no restore staging                                                                                                                       |
| localverify    | CLI 3 A targeted file 32 test passed; Core typecheck, root pnpm typecheck passed; root lint 0 errors / 40 has warnings                                                                                                                                                                                                                            |
| Pro            | `desktop-e2e-20260908-102455-529`, 1 / 1 Passed, isolated directory `/Users/dev/pixcode-todo93-e2e.88xgST`; has been rebuilt Agent, running again only with the new build                                                                                                                                                                         |

The first round of E 2 E `desktop-e2e-20260908-102321-138` has a success/failure UI, but failureasserterror is waiting for the original gateway script; the official link is unified as `Provider rejected the model request.`. The test was not subject to the product error processing process, as it was approved after the existing contract correction assert.

The first is the "C" and the "C" are the "C" and the "C" are the "C" and the "C" are the "C" and the "C" are the "C" and the "C" are the "C" and "C" are the "C" and "C" are the "C" and "C" are the "C" and "C" are the "C" and "C" are the "C" and "C" are the "C" and "C" are the "C" and "C" are the "C" and "C" are the "C" and "C" are the "C" and "C" are the "C" and "C" are the "C" and "C" are the "C" and "C" are the "C" and "C" are the "C" and "C" are the "C" and "C" respectively. Fixed white lists prohibit the addition of Prompt markers, using independent `E2E_C91_MODEL`, complete message array and localhost endpoint recognition; synthetic/fast-text responses are only used for connection detection. Keep pending, not replacing user manual review with a redirect. Mobile phone/remote and real account network failures. `packages/desktop/test/e2e/settings/manual-review/pending/provider-connectivity-prompt.test.ts` 2

Additional CLI Core pack lint: multiple unrelated file over the 400 rows resulted in failure; the only directed oxlint produced file this time was passed. The root lint is still passed; the bundle lint is not recorded as green.
