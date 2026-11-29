# Help Configure Authentication and E2E Overwrite

> Todo103: Maintains the records of scheduled conduct and historical acceptances of status; History is not counted for this adoption. This consolidation evidence is recorded in another file. todo103-staging-integration-ledger.md unchanged Provider/Selection Boundary.

## Feature Summary

Todo103 Repeat amendments: `setApplicationLocale` is the Main Native menu state, which does not correspond to the Renderer language settings. The current official use of the example is to write and reload English in the isolation configuration and then run the English UI assertion; Ends to restore the previous settings. Otherwise, the Chinese system will have it already. Help/The feedback portal was miscalculated as missing. There is no need to modify the product language mechanism.

| Item                  | Decision                                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------- |
| Purpose/ Mode         | Authentication client/configs Move, implementation-handoff                                            |
| Level                 | option-source, validation, commit-effect, persistence                                                 |
| Established semantics | Continue settings-community-link-config.md And the migration rules confirmed by the user of this task |
| Outside range         | Submission of work orders, Agent/session, owner, continuous/replayable, Server Changes                |

## UI Surface Matrix

| scene / entrance                                        | Share Achieved / owner                                 | Default and Validation                                             | Submit Droppoint           | Mode Difference / Segregation                                   |
| ------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------ | -------------------------- | --------------------------------------------------------------- |
| Question-Noise Menu Community                           | WorkspaceHelpMenuButton → platform → desktopHelpConfig | Current Language Remotely Inlined                                  | shell.openExternal         | Disktop / Web platform is open separately; No change of session |
| Native Menu / Command Panel Feedback                    | desktopCommandHandlers → helpAppConfig                 | (a) false internal bullet windows; True & Remote or Inline Address | OpenFeedbackDialog / shell | Web Platform always opens the address                           |
| Windows profile/ command candidate community visibility | canOpenCommunity                                       | No remote and default values for the same language                 | Read-only                  | Do not consider the display status as an open link              |
| Question number menu.                                   | helpMenuActions / feedbackStore                        | Do not read feedback switch                                        | Internal Dialog            | Maintain independence from the Platform feedback model          |
| Browser Configure Read                                  | resolveWebHelpConfig / readHelpConfig                  | Enterope, same language default                                    | Fetch + Memory Map         | Web omits platform; No remote control Host Add                  |

## Shared And Divergent Behavior / State Owners

HTTP Share with memory cache rules helpAppConfig; Feedback UI portal does not share switches. Far API It's a power set. It's built in. JSON is the default, Map saves only one hour for a successful response; There is no durable writing.

```text
Configuration status → User portal/platform action → Current endpoint request → code=0 verification
                                      |
                     Successfully cached in memory ←---+---→ field by field / same language fallback
                                      |
                       External link call/built-in pop-up window/unavailable
```

## Feature Relationships / Must-Preserve Invariants

- must-inspect: reader → Desktop/Web You can't ask for old CDN No cache failure, no endpoint contamination.
- should-inspect: Menu language, physical external chain, internal bullet windows; An "outlink number temporarily zero" can not be used as a window.
- invariant-only: task, remote attachment, continuous/replayable Not in that request chain.
- evidence-only: Original HC-01 Use net.fetch mock, only prove the request option, not the truth. HTTP Transfer or disk cache behavior.

## Codegraph Evidence / Graph Drift / Graph Delta

The current tool does not provide codegraph index queries; Checks direct call, depth 2, with rags. seeds: helpAppConfig, desktopHelpConfig, desktopCommandHandlers, communityUrl, WorkspaceHelpMenuButton. The mapping has not yet helped to configure capacity, and this is an increase in recognized capacity, seed, without extrapolating other business reliance. Wandering candidate: the question-point menu currently displays community items, and Windows caption and command panels are only visible when the date is over; Test to clearly distinguish the platform's usability from the question mark menu, avoiding claims that all access points are verified as hidden.

## Clarification / Boundary Decisions / Dimensions

Users have confirmed the migration rules and authorized the completion of the validation; Do not re-examine the established semantics. Dimensions to zh-CN/en-US, long-end full volume/part/failure, same/different endpoint, first/repeated request, Desktop/Web. Workspace identity, model, subject matter without prejudice to pure configuration results, with a full volume of cutters, calcium; Desktop clicks to authenticate the path. TTL Precise expiration, switch to endpoint when the request is not completed E2E Wait 1 hour for authentication. (a) Only in-house validation is performed; The browser narrow screen configuration integration is not a complete remote-controlled receipt/reception cell phone.

## Accepted Cases / Coverage Matrix

| ID    | Setup                                                                        | Action                                                                                                  | It must be asserted.                                                                                     | Evidence level       |
| ----- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------- |
| HC-01 | Local HTTP Full Chinese English Configuration                                | The real question number menu clicks on the community; Call for availability in Chinese and click again | Correct language extralink, actual requested path/parameter/number, repeat reading of life-image         | UI + network         |
| HC-02 | Remotely only Chinese, fixture provides an English-inline default            | English Platform Community Action                                                                       | Use the default value in English; Never enter the Chinese remote end                                     | runtime + filesystem |
| HC-03 | Far-end false, local true; Another endpoint far true                         | Platform feedback action                                                                                | false shows a real built-in Dialog, which is not called by the outside chain; True Open remote address   | UI + runtime         |
| HC-04 | 503/ Business Error/ Invalid JSON                                            | The availability of the platform and communities; Restores with endpoint 's successful response         | Default available, failed, restored new address; The platform is not available when no time is available | HTTP + runtime       |
| HC-05 | Chromium narrow screens to load the actual Web result. HTTP Fixture Variable | zh/en, System, Reload Browser Page                                                                      | Merge with language results, no platform, request; Reload the request and not leave. HTTP cache          | browser + HTTP       |

## E2E Handoff Notes

- Users are explicitly authorized to change through the adoption of 8/8; Formal path is `packages/desktop/test/e2e/feedback/help/help-client-config.test.ts`, Defaultdisktop E2E Collect.
- Use fixture case-local JSON; Model request policy none, all help request is synthetic, identified syntheticReason.
- Local HTTP I'm not listening to you. I'm listening to you. Restores the settings and temporary default configuration files for each case independent origin.
- Existing e2e: fixture: check / e2e: promote Only achieved conversation/plugins Domain, cannot directly process settings. This example uses local fixture contracts to check against WDIO; Do not move to circumvent the limit.
- Stop Docker authentication as required by the user, using only the results in this machine; Windows/Linux The real and mobile phones were not verified.

## Unresolved Questions / Planning Handoff

No new semantics have been added to the product; The question mark menu without configuration is recorded as a current drift and does not change UI during this pure migration validation. This document also contains the impact brief, catalog, matrix, and cut records; The actual operational evidence is as follows.

## Validation records (2026-09-04)

- macOS First round 8/8 passed: `desktop-e2e-20260904061809303-p54917-66703063e8ddebb5`, contains real HTTP and 390 x 844 Chromium Browser window.
- Formal interface press darwin-arm64, win32-x64, linux-x64, Web omit platform requests, all HTTP 200 / code 0, each containing three help fields. This evidence is not. Windows/Linux UI live validation.
- Original settings/manual-review Path is not defaulted WDIO Exclude Overwrite, now moved to existing auth/config `manual-review/pending`, avoid the example of a candidate entering the default suit.
- `e2e:fixture:check` Unsuppleted domain; No changes to the tool rules, no forgeries. Autovalidation of 8 synthetic scenes for reasons, all files exist, canonical specs are `./test/e2e/feedback/help/help-client-config.test.ts` And, provider policy is none.

- After moving to the supported candidate directory, limit the running rerun 8/8 passed: `desktop-e2e-20260904062010268-p58126-9129778db7899df8`. The program Capture's records are 0.
- 36/36 passed (shared tester, remote config, Web resolutionver, desktop companies).
- `pnpm --filter @pixcode/desktop typecheck:e2e`,`pnpm typecheck`,`pnpm lint` Adopt them all; Int 41 has been warning, zero error.

### Official use of running again

```bash
E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json \
pnpm --filter @pixcode/desktop test:e2e -- --spec ./test/e2e/feedback/help/help-client-config.test.ts
```

Finish typecheck and build/run Electron to avoid both writing. out/host. Don't leave Docker as required by the user; The attempt in this vessel has been terminated and the result of the adoption is not included.

### To the record.

2026-09-04 Users explicitly request a positive change. Promotion dry run denied auth/config Path, because scripts only support conversation-session; Follow the existing practice of moving directly to the root directory, amend the help inventory, and keep the current list valid and case-local fixture. Do not add a new version of the definition, do not add a Docker preset.

Turn back to the machine to verify:

- formal path default `desktop-e2e-20260904063506750-p72944-12b19ddcc35e5a3d`.
- Common fixture replay: 8/8 passed, artifact `desktop-e2e-20260904063636183-p75423-66532649b7413591`.
- None of the rounds were set `PIXCODE_E2E_MANUAL_REVIEW`, official spec was desktop WDIO Normal implementation.
- `typecheck:e2e`,`pnpm typecheck`,`pnpm lint` Passes (41 established warning, 0 error); Format with diff check through.
- The official path exists, 8 synthetic scenes indicate the reason, file fixure exists, policy policy is none.

## Optional login request header incremental acceptance (2026-11-03)

HC-05 On the same Chromium page, you read anonymous, account A, account B and exit status in turn, asserting that the head of the request, identity and cache are separated. Correspond client-config-service.md optional login agreements; This time, officially. E2E 9/9 Adopts the following: `packages/desktop/.e2e-artifacts/desktop-e2e-20261103072354051-p27008-4b1f5847ed2c0020`.

Supplementary segregation running: Node/Electron 56 and Chromium were passed by default on 5 inspection of storage of the evidence. Overwrite Open HTTP Cache, anonymous/entry A/Login B/Exit, error based on proof and illegal characters, identity cache isolation, late response, redirection to send papers, and missing browser session only. Full package, full package, full package, full package. Windows/Linux The mobile phone was not checked and checked on the backstage.
