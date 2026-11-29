# Marking Touch Branch E2E Integrity audit

Date: 2026-09-12. Status: Audit, not functional completion or 95 per cent coverage acceptance.

## Feature Summary

| Fields                           | Contents                                                                                                                                        |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Intention                        | Check all changes of the current branch relative to statusing, list E2E Loss, invalidity and order of additions                                 |
| Work Branch                      | `test/marketing-touch-e2e-coverage` Created from current local changes, no push                                                                 |
| Audited for submission           | `d0028042fee3f2026a08f37365165a5255aa33ab` Include local resource clean-up submission                                                           |
| Remote comparison baseline       | This is the setch of the round `origin/staging`:`7a01923f5824760937e09a8df85a85372bcdeb63`                                                      |
| Starting point of the difference | merge-base `87d6a7b2fc32d088452334c4309f33b0f8b039b1`; Three points of difference 116 documents, +11406-4250                                    |
| Capacity                         | Marketing investment, media and ZIP, rich text, navigation/reproduction/receiving, reporting and neighbouring rights update                     |
| Level                            | presentation / validation / commit-effect / recovery / cache                                                                                    |
| Mode                             | impact-only; Only new audit records, without changes to business codes, test assertions or automatic positive examples                          |
| Main entrance                    | `MarketingTouchProvider` → Controller/Poller → Banner/Dialogs; Marketing/CloudContent Services                                                  |
| Not in the current round range   | Service-end realization, real receipt or payment, production function for workspace of external resources, creation of task/automated cut model |

Conclusion: Need for additions and adjustments. **118/122 (96.72%) in historical files is the old baseline Focus Vitast coverage**, not the current branch E2E Coverage, which cannot be used for this inspection. Existing examples have actually passed main paths and old ones exist. API, failure claims, cross-use examples of contamination, and unusual routes that have not been implemented.

## UI Surface Matrix

| scene                      | UI entrance                | Shared realization                  | Show yourself                            | Data sources                   | Doors are forbidden.                       | Submit Action                                             | Authority/continuation                           | Mode Boundary                                                | We have to quarantine.                                      |
| -------------------------- | -------------------------- | ----------------------------------- | ---------------------------------------- | ------------------------------ | ------------------------------------------ | --------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------ | ----------------------------------------------------------- |
| Banner                     | WorkspaceSidebar           | MarketingBanner/VisualBody          | Controller                               | GET banner                     | Resource readiness, ready, pending         | claim/open_url/navigate/copy/close                        | Service delivery and action; Host Resource Cache | Desktop/Web (a) Shared; Web ZIP fallback                     | Set pages, task model selection                             |
| Independent bullet windows | Shell AutoShow             | MarketingDialogs/CloudContentDialog | Controller waitingPopup/dialog           | GET popup                      | Page visible, no other modal               | Buttons and three closing entrances                       | Service delivery; Current window status          | Do not workspace rebuilding owner                            | Secure bomb layers, upgrade pages, existing bullet windows. |
| And then I hit the window. | Banner action successfully | The same. Dialog.                   | Controller waitingResult                 | Launching Same                 | Results prioritization, resource readiness | New action confirm; Close Do Not Repeat                   | Claim is the authority of success.               | Don't reverse the failure of refreshing                      | Other Independent Popup                                     |
| Failed to collect          | Banner/Popup claim         | MarketingFailureDialog/Alert        | Controller error                         | data.message                   | Unsuccessful or uncertain results          | I got it. Esc/Mask clearError                             | No automatic re-testing, no additional reporting | Common components. A narrow screen is not a live cell phone. | Original Popup should be restored                           |
| Setup/ Plugin Market       | navigate                   | Original Settings Page/Market Page  | Navigation Link + original page owner    | args with existing directories | Target confirmed after actual takeover     | Navigation only, no connection/installation plugins saved | Original Settings/Plugin Services                | workspaceIdentity; No other runtime                          | task/Models/connectivity facts                              |
| Upgrade purchase           | navigate upgrade           | Original Upgrade Provider/webview   | Navigation Link + Purchase of Containers | Current upgradeTarget          | dom-ready; Failed/Recovery                 | Open successful confirm, not successful payment           | Original purchase process                        | Desktop support; Web Unequivocal Failure                     | Automatically placed/paid                                   |

```text
HTTP GET(seq) -> schema -> Resource authorization/download/verification -> Controller current candidate
                                           +-> Banner -> Action snapshot/anti-connection point
                                           +-> waitingPopup -> modal access control -> Dialog
Action -> Security Verification/Host Capability -> Clear Result -> Confirm or Error Prompt
Close -> Close the current instance -> cancel (except the result pop-up window is closed)
Account/Language/Uninstall -> Old generation expires -> Late response is not allowed to restore the UI or report with new credentials
The next round of issuance of the same ID -> The server still decides whether to display it, and there is no local historical blacklist
```

## Shared And Divergent Behavior

| Watch it.     | Share                                                | Intentional difference                                                   | Audit requirements                                          |
| ------------- | ---------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------- |
| UI            | VisualBody, text security rendering, Button          | Banner 96px, ignore buttons; Dialog supports theme                       | No, Hero, succeed instead of video. Banner/Style Acceptance |
| Data Sources  | Marketing GET DTO                                    | Fixed to Operation Snapshot                                              | Fetching balances refreshing cannot overwrite result data   |
| Default value | locale/theme By App                                  | Banner empty format legal, Popup illegal                                 | Mixed legal/illegal release of independent resolution       |
| Verify        | Host authorization, summary, security decompression. | Web bookle Disktop Loopback                                              | Fault resource and cross-fallback to real trigger.          |
| Side effects  | Single Operations confirm/cancel                     | Copy reservation; ngavigate off; The result, close, cancel.              | Every move is based on true success.                        |
| Restore       | generation/Release                                   | The network failed to retain short-term content. Empty response dropped. | Not to be covered by only Happy Path                        |

## Feature Relationships

| Level          | Source Target                                                        | Semantics/Conditions                             | Reasons and evidence                                                                   |
| -------------- | -------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------- |
| must-inspect   | Root/Sidebar → MarketingTouchProvider                                | Window Single owner                              | Root, WorkspaceSidebar branch diff                                                     |
| must-inspect   | Provider → Controller/Poller → Service                               | identity, query, report                          | Current generation and event update; Serial numbers, serials, late response required   |
| must-inspect   | Service → AssetRegistry → BundleCache → iframe                       | Authorization, download, please, shake hands.    | Success ZIP Existing E2E The anomaly is mostly a single test.                          |
| must-inspect   | navigate → SettingsPage/ModelProviderSection/PluginStorePage/Upgrade | Target confirmed, not dispatch, is successful.   | Modelling Existing E2E Actual failure                                                  |
| should-inspect | claim Equity/account refresh                                         | Best effort, but refreshing must be implemented. | Provider Visits still not in place modelProviderService                                |
| invariant-only | shared-host/remote/task runtime                                      | Follow the service entrance. No increase. Agent  | remoteServiceAccess and services/node Register diff; No cross-purpose running evidence |
| evidence-only  | Unit/Old coverage docs/Resources                                     | Explain the path, no substitute E2E              | The old 96.72% is different from the current calibre.                                  |

## State Owners And Commit Sinks

| Status         | Show yourself                   | Authority owner                            | Submit Point                       | Persistence/Cache                                       | Evidence                                 |
| -------------- | ------------------------------- | ------------------------------------------ | ---------------------------------- | ------------------------------------------------------- | ---------------------------------------- |
| Qualification  | Controller Current Candidate    | Service                                    | GET /marketing/touch               | We're not going to go back to history.                  | marketingTouchController.ts              |
| seq            | None UI owner                   | Service process module count               | Actual GET Previous distribution   | Not Enduring                                            | marketingTouchService.ts                 |
| Current Action | Controller.pending/phase        | claim or host capacity results             | Provider.execute                   | Fixed candidate/scope                                   | MarketingTouchProvider.tsx               |
| Report.        | Current Operation               | Service Action                             | Service.report                     | Do Not Auto Retry                                       | Controller + marketingTouchService.ts    |
| Resources      | Iframe readiness                | Issue Authorizations and Hash              | readPublishedMedia/prepare/release | host-instance cache + lease                             | cloudContentService/contentBundleCache   |
| Navigation     | marketingNavigation Association | Original target page completes the signal. | finishMarketingNavigation          | Original setup page state, no model configuration added | marketingNavigation/Settings/PluginStore |

## Current case-by-case audit

Both sales specs are here. `packages/desktop/test/e2e/ui-shell/manual-review/pending/`. There are 16 deliverys `it` There's one. Multiple case IDs are written in a title that does not equal multiple independent tests.

| Scope                         | Existing setup/action/assertion                                                                                              | Missing or adjusted                                                                                                                                                                                                                         | Priority |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Initial Popup                 | MTC-01: Default standalone Popup Content Off button cancel just once                                                         | (a) Check the top right corner X, Esc, mask, respectively; Currently only check X styles without clicking on X to verify reporting                                                                                                          | P0       |
| Banner Retrieval              | MTC-03: Real HTTP/PNG/ZIP Secure access check, hang up claim claiding success/confirm                                        | Rapid double-click, secure check. cancel/error, unlogged in, timed out, clearly failed/uncertain; Could not double-click to submit count with disabled style assertion                                                                      | P0       |
| Claim Refresh                 | Access Popup Available                                                                                                       | It has to be true. account/The rights are updated and the projection is updated. And pour refreshing failure to confirm non-reversible claim                                                                                                | P0       |
| Same ID re-launch             | After success and after closure, wait normal 30s; (b) Re-opening the count; Independent Popup Re-launch                      | Continuing with ID is displaying no supersample; Old GET/Slow resources can't be restored and shut down.                                                                                                                                    | P0       |
| Rotation                      | 30s normal wait, online speed                                                                                                | (a) Rehabilitation, slow requests and consolidation, failed retreats, empty arrays withdrawn, 10 minutes expired, identity/linguistic reconstruction; Production 600s cannot be replaced by testing 30s                                     | P0/P1    |
| seq/Request Header            | First/coincident/failure/faceless service order                                                                              | Sixture only records pathname, lost query/headers; Increased dissensitization method/seq/Head presence books, verify 0 start, failure, increase. POST No serial number.                                                                     | P0       |
| Reliability of reporting      | Success, content closure, multiple copying confirm/cancel                                                                    | Anonymous, report 500/disconnected UI, unblocked and untried, account switching, no new token, results X/Esc/Mask does not repeat                                                                                                           | P0       |
| Copy                          | MTA-01 Original text/line break/HTML volume, duplicate, no SVG reservations; MTA-06 Permission failed                        | (a) The failure test is contaminated in the front sequence; Copy pending double-clicking, 10s uncertain results, late old account, no error input box/create job                                                                            | P1       |
| Setup Navigation              | MTA-02 Appearance; MTA-03 All 14 Divisions                                                                                   | Default/last partition, existing target reuse, do not create new settings tab; No side effects should read the current physical connection structure                                                                                        | P0/P1    |
| Provision of agreed positions | MTA-05 Specify provider and missing provider                                                                                 | Use old builtin: account-provider is not compatible with the current navigation contract; Connecting snapshots to delete fields may undefined against undefined pass; Add Current family/account/custom, Loading with Non-existent Paths    | P0       |
| Plugin Market                 | First page, first item of the table of contents, failure to report errors when they do not exist                             | Contents requirements case-local (b) Fixed content; We'll check it twice and then again, campaign confilm; No change in configuration/installation/task; Different path. workspaceIdentity We can't be mistaken.                            | P1       |
| Upgrade Page                  | MTA-07 Webview Visible, confirm once, close without add                                                                      | I can't do this before I'm ready. Load failure/early closure/overtime restoration Popup; Web does not support; Keep the normal upgrade entrance back                                                                                        | P0/P1    |
| ZIP Banner                    | MTC-BUNDLE Ready, data/theme, 96 px/94px, pointer-events, copy/close No increase in downloads                                | Relying on front download first ZIP, enter the settings first; They should be prepared individually. Cache/Symphony SHA Thermal Cache/Different SHA/lease Release; Download unadded cannot be shown separately as not repeating the package | P0       |
| ZIP/Hero Clear.               | Normal ZIP/Flip/replay                                                                                                       | Hash error, unauthorized/redirection, absence of anentry, malicious path/size exceeding, ready/error/Timeout/forgery of information; Network/fallback/lease We're going to take the real host chain.                                        | P0/P1    |
| Failed bullet window          | MTC-FAIL Service translation and blanks, no titles/X, Info, theme/358px, unreported                                          | Restore Popup after failure to collect in Popup; Esc/(a) Covers are not retried; code missing, number/string, pure text maliciously HTML; Long Scroll/ Focus Return                                                                         | P0/P1    |
| Rich Text                     | MTC-RICH HTML title/Markdown description/button; MTC-HTML class/style with outline priority                                  | Markdown Link/Table/Code, Security HTML/URL/style, title/button line with no nested interaction; Unknown retained class does not represent any Tailwind effect                                                                              | P1       |
| Media                         | MP4 Banner ready/Play/loop/muted/96px                                                                                        | Hero video controls, hidden/reduced-motion Pause, decode failed, dark image; Lottie is part of the public component but Marking DTO No, no, no, no.                                                                                         | P1       |
| Visuality/accessibility       | CSS Round corner/hit-test, saveScreenshot; Locally modified black theme class and 358px packagings                           | (a) Synthetic contours of the inner window and manual review; Real View, Tab/Enter/Escape/focus, actual locale switch; Local width does not count mobile/Web acceptance                                                                     | P1       |
| Equity and Connectivity       | An example of how to use it. HTTP {\cHFFFFFF}{\cH00FFFF} seed {\cHFFFFFF}{\cH00FFFF} check balance/Start/Individual/Subagent | 5 old API Type error; Independence seed/reset; It's not Banner. Split the locationable scene of the malfunction using the current structured selection                                                                                      | P0       |
| Decommissioning logic         | Old preview entrance does not exist, no /billing/preview Request                                                             | Original official spec deleted, new pending default excluded; Can't lose official return in the CI. Press process to correct after manual confirmation                                                                                      | P0       |
| Registration and Exit         | services/node, RemoteServiceAccess, Cache Dispose Changes                                                                    | App exit/host clean-up resources; remote/Web Support and fallback; No historical interception across windows; Could not close temporary folder:%s                                                                                           | P1       |
| Build/fixture                 | bundle/tsup/wdio/mock There's been a change in generator, lockfile.                                                          | As separate column for build/design test, not included in business E2E (a) Code rate; Generate ZIP/HTML Sixture is not equivalent to external formal resource acceptance and inspection                                                     | P1       |

## Must-Preserve Invariants

| No Variables                                                                 | Scope           | The proofs that must be made                          | Current situation                                              |
| ---------------------------------------------------------------------------- | --------------- | ----------------------------------------------------- | -------------------------------------------------------------- |
| Service-level decision display, same ID re-nderable                          | Banner/Popup    | Same ID, re-route and report.                         | Main path confirmed.                                           |
| Clear success factor confirm, write request not automatically retry          | Full Action     | ledger + malfunction/ timeout + UI                    | Normal routes are available; Unusual cross-process gap         |
| Navigator does not cut connections/models, does not install plugins/New jobs | Settings/Market | Current Real Last Field and Command Book              | Old field claims the risk of invalidity and cannot claim proof |
| Resource pre-validation. Late results do not restore old UI                  | Media/ZIP       | Controlled slow/bad resources + Host/DOM              | And by a single measure, E2E Incomplete                        |
| Desktop continuous and mobile non-proliferation                              | remote/task     | shared-host/The return of identity is representative. | It's not running many ends. It's not coming through.           |
| Case quarantine, failure without contamination of the next case              | All E2E         | Runs separately and in combination                    | This round has been observed to be contaminated.               |

## Codegraph Evidence

No codegrap tools available, no index impact scan is performed for this round. Adopt `git diff`, precise symbol/caller search and paragraph-by-section source code reading; Not a full call diagram attests.

| seed                       | Alternative Query  | Confirmed Path                                     | Depth | Limits                                                         |
| -------------------------- | ------------------ | -------------------------------------------------- | ----- | -------------------------------------------------------------- |
| MarketingTouchProvider     | diff + mg + Source | Root/Sidebar → Provider → Controller/Services      | 2     | Unlisted all operating environments                            |
| prepareMarketingHero       | rg + Source        | Provider → resources → CloudContentService → cache | 3     | Not available E2E We've been through every branch of security. |
| requestMarketingNavigation | diff + Source      | Provider • Set-up/market/upgradation finish        | 2     | Current migration blocking target                              |
| disposeServiceResources    | diff               | Host Service Release CloudContent.dispose          | 2     | Exit Behavior Validation                                       |

## Graph Drift Candidates

| Item                             | Current evidence                                  | Obsolete relationships                                    | Follow-up                                                                     |
| -------------------------------- | ------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------- |
| start-plan-manual-claim surface  | Old Banner/ResultDialog Deleted                   | graph still refers to old files and guide paths           | Replace with Marketing surface, not restore automatic mode                    |
| cloud-content-preview            | App preview entrance removed                      | graph still refers to preview component/ old mock file    | Remove Decommissioned Entry Relationship                                      |
| Test Evidence Node               | New spec in pending                               | Old formal E2E/Old Banner Single Test Reference           | Update to current evidence and specify sending                                |
| Marketing capacity relationships | Current Settings/Market/Upgrade Confirming chain. | Uncompleted description of new target and failed recovery | Compensatory relationship, do not equate UI selection to permanent connection |

## Graph Delta

This round is only programmed: new/correcting Marking Banner, independent Popup, result/failure Dialog, resource case, navigational target confirmation and reporting side; Remove retired preview/Autoguide side. Based on current diff/Source code and user identified navigate/copy_text Boundary. This round is not changed.

## 95% Measurement and sequence of implementation

1. The denominator freezes as merge-base Audited HEAD Adds/modes** Executable Business Source Line**, including UI, Shared Schema, servicees, and civil registration. Deletes the file to return separately and does not count the new line denominator. Testing, documentation, translation of data, pure type/declaration, construction scripts, separate reporting of external resource packages.
2. Only collect real App E2E It's... Renderer/Host/Main/CLI Data; Don't mix into Vitast. Each domain function/ branch is a separate column and cannot merge a different status ID directly.
3. Missing stake/source map/process data mark unknown, which cannot be used as the parent that has been covered or moved out quietly. The public Lottie and Marketing portals are not accessible in code to be clearly listed, and not 95% of them are tested for internal infusion of the executive business function.
4. Let's fix the old ones. API and case-local fixture/reset, refill P0 and run real; Only every case. setup/action/assertion Establishment to register both acts and performance coverage. The line overlay has failed to be tested, and is not equal to functional acceptance.
5. P1 is supplemented by an uncovered line/function/ branch inverse. The recommended thresholds are 95 per cent for the difference line, 95 per cent for the difference function and 95 per cent for the difference branch; The denominator and the unattainable boundary are first confirmed, and the missing items are listed separately and cannot be reported only as the highest of them.
6. Continuous stand-alone/assembly rerun, review the screenshot and then correct it on a skills basis, followed by a formal CI. The security branch may not be removed for the purposes of adoption, the semantics of old products may be restored or the business may be relaxed.

Implementation must be updated first catalog/coverage Matrix, rewriting failed tests, modified; This round was not implemented. The known type of error is the issue of the current candidate branch and the omission is omitted as "an existing error unrelated to this function".

## Unresolved Questions

| Problem                          | Optional                                                                               | Variance in scope                                                                                | Policy makers |
| -------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------- |
| Direct post-audit implementation | First-instance lists / Approval P0/P1 Completion and restoration of essential products | The latter will modify the tests and products, while the current round is currently only audited | User          |
| 95% final threshold              | Lines/functions/sub-divisions meet the target or specify the indicator                 | The denominator should be fixed before implementation and not downsized afterwards               | User/team     |
| Transcursors                     | CI Windows/Linux + Web/Cellular links, or rows to be explicitly accepted               | I can't use it. macOS A narrow layout instead                                                    | Team          |

## Planning Handoff

impact-only, this round does not modify the product spec/Test or automotion. Follow-up plan: pre-agreement/separation/API Blocks, P0 behavior and reporting, P1 and platform validation, final manual acceptance/correction.

## Current round of running evidence

### Static door prohibition and locator problems

| Inspection                                     | Outcome of the current round                                          |
| ---------------------------------------------- | --------------------------------------------------------------------- |
| workspace freshness                            | Adopted; No new test branch upstream                                  |
| `pnpm typecheck`                               | Failed, 9 Errors, as detailed in the table below                      |
| `pnpm --filter @pixcode/desktop typecheck:e2e` | Failure, right. E2E 5 old places API Error                            |
| `pnpm lint`                                    | 0 error / 45 warnings, unmodified code to eliminate existing warnings |
| `pnpm architecture:check --changed`            | 0 violations                                                          |

| Location                                               | Reasons and Supplementary Authentication                                                                                                                                                                      | Evidence of source attribution                                                                                                 |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| MarketingTouchProvider.tsx:275,278                     | - I understand Accessor. - No. modelProviderService; Reset call for successful path is still old API. The current example of receipt only asserts successful bullet windows and does not verify new execution | `git blame`:`fe04f4ba330`; Add new files to this branch                                                                        |
| Root.tsx:3,357                                         | Removed RefreshCw report, but failed to retry UI to retry it. Normal startup does not trigger the error branch, which should be plugged into the back.                                                        | `a19b8c64f11` Remove import; Baseline diff visible                                                                             |
| ModelProviderSection.tsx:1121                          | New Navigator Match Reading item.provider.id; CurrentProviderSettingsFormProvider is providerId. Could not replace the test selfer only to mask the custom provider path defect                               | `646cba8528f`; Add effect to this branch                                                                                       |
| marketing-touch-entitlement.test.ts:94,100,131,163,164 | account-providerCodingPlan/account-provider Enumeration and modelProviderFamilyModes/SelectedKeys Cannot initialise Evolution's mail component.                                                               | New migration of this branch spec; The current type of inspection is reproduced without assuming responsibility for relocation |
| marketing-touch-delivery.test.ts:35–42,393             | Connects no side effects check to read deleted two fields. Current Useable providerFamilyConnectionSelections, and first assert that a valid initial choice exists                                            | plain JSON Read bypass TS checks; The source code fact cannot claim that this round actually entered the claim.                |

No repairs to these issues will be carried out during the current round; They need to be dealt with during the complementary tests, rather than being released as unrelated errors.

### Actual E2E

All operations are segregated and do not receive online food packages or pay for them. First Build Settings `PIXCODE_E2E_COVERAGE=1`, then reset to the same coverage.

| Run ID(`packages/desktop/.e2e-artifacts/` Down) | Scope                                                                          | Result              | Interpretation                                                                                                                                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------ | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `desktop-e2e-20260911-170338-218`               | Complete 17 examples                                                           | 9 Passed / 8 Failed | MTA-05 (a) First failure; After that, six deliverys were contaminated with old bullet windows; entitlement Report "The model provider setting does not have an account projecter navigation item: missing" |
| `desktop-e2e-20260911-171040-787`               | Retain necessary presets, skip model positioning, 9 examples                   | 4 Passed / 5 Failed | MTA-06 (a) Individually, proving that the first round of failure was pollution; MTA-07 This round is still waiting for events to run out of time. Four of them are back in the way.                        |
| `desktop-e2e-20260911-171255-869`               | Keep necessary presets, skip model positioning and upgrading pages, 7 examples | 7/7 Adoption        | ZIP Banner, failed, Dialog, Markdown/HTML, MP4 Banner can pass; It's not a complete pass.                                                                                                                  |

Three times after weight: 14 out of 17 established tests passed at least once, and 3 still pending (model positioning, upgrade confirmation, equity connection). **14/17 is an implementation example, not a code coverage. ** Segregation does not pass through the replacement of a full set of stability checks, and three rounds do not change the test or product code. The third round of logs is `/tmp/pixcode-marketing-e2e-audit-assets.log`.

The exact range of failure of the upgrade page: The container shows that the assertion has been passed, but does not meet the expected number of acaction events within 35s. Whether the webview ready, fixture time series or product confirmation logic is not proven; This cannot be directly classified as a payment/network service issue. The paragraph should read ready/Failed/timeout to create separately controllable fixture and to keep the request associated log.

Original evidence is run-off `summary.md`,`test-results.ndjson`,`coverage/` And runtime logs. CLI Text log in `/tmp/pixcode-marketing-e2e-audit.log`,`/tmp/pixcode-marketing-e2e-audit-isolated.log`; Type, Lint, Architecture Log, `/tmp/pixcode-marketing-audit-{typecheck,e2e-types,lint,architecture}.log`. These local products are not included in Git and are not included in the report's public data.

Rerun command:

```sh
PIXCODE_E2E_COVERAGE=1 PIXCODE_E2E_MANUAL_REVIEW=1 \
pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts \
  --spec './test/e2e/ui-shell/manual-review/pending/marketing-touch-delivery.test.ts' \
  --spec './test/e2e/ui-shell/manual-review/pending/marketing-touch-entitlement.test.ts'
```

### Coverage integrity

First round of Renderer reports; Main/Host/CLI All reports are available at http://www.complete.unssingprocess=0. This only proves that the expected process was captured and does not mean that all source maps are sufficiently accurate.

| First round of differences | Okay.              | Functions        | Branch           | Use limits                                                                                                   |
| -------------------------- | ------------------ | ---------------- | ---------------- | ------------------------------------------------------------------------------------------------------------ |
| Mapd Renderer              | 583/896 = 65.07%   | 148/223 = 66.37% | 479/883 = 54.25% | Including codes that fail to use examples; It doesn't mean they're approved.                                 |
| Host Original Map          | 969/1068 = 90.73%  | 37/39 = 94.87%   | 94/175 = 53.71%  | V8 Row Maps include blanks/types, etc., and cannot be directly unified as a implementable branch denominator |
| Main Raw Map               | 1041/1068 = 97.47% | 0/0              | 0/0              | Part of the service file has a hit but no function/ branch, and is not allowed to fill the Host gap          |

For example: contentBundleCache.ts In the Main report 318 source lines have hit but both function and branch records are 0; Host has only 16 functions and 79 branch records. A simple line-to-line OR for different domains would result in a very high percentage of the entire chain, which is not used in the present report. The source map and operational domain ownership need to be verified first, followed by a uniform enforceable line baseline.

Plus, add manualClaimFailureMessage.ts No caller has been produced and no input into the Renderer post; Use same as separate TypeScript/JSX Istanbul parser has 16 executable rows, 1 function, 16 branch, none E2E Evidence of execution. The denominator cannot be moved silently because the document is not packaged. accessor.ts, services/index.ts, cloudContentDialogTypes.ts The missing map has been verified as 0 in parser and is not confused with this legacy business function.

Lottie runtime 36 map lines with no Lottie drop-in on the first 0 hit, Markering protocol; The public component should be returned to the portal or the retirement range should be confirmed first, and the internal function count should not be called directly through the test. CSS and ZIP Medium HTML/JS Not at present. TS/JS In the plugin indicator, separate entries are made for rendering and independent resource acceptance.

No credible "whole branch" at this time E2E 95%" Conclusion. Pre-accomplishment not only adds to the test, but also restores the test quarantine, old API, unattainable legacy code range and cross-domain coverage calibration.

### Three-round merger with construction of Renderer

Second two rounds of settings `PIXCODE_E2E_SKIP_BUILD=1 PIXCODE_E2E_SKIP_AGENT_BUILD=1`, maintain the same source code as the first round and integration. Only these three Renderer rounds. `coverage/coverage-final.json` Use Istanbul merge; Do Not Mix Host/Main It is not consistent with any single test results.

Method of calculation: `git diff --unified=0 <merge-base> d0028042fe -- <file>` Extract new side change rows, with `getLineCoverage()` (a) Intersection; Function by declaration starting line, branch branchMap.line(or loc.start.line Whether the difference is selected and the export count of each branch is maintained. The function/segment numbers are therefore a different node calibre, not " any line change in the function to include the entire function ". Fields deleted or deleted JSX/Importing without a separate status must return to the act and cannot be exempted from the indicator 0/0.

| Indicators | Implemented/magnified differential denominator | Coverage   | The current map denominator is 95%, at least it's still hit. |
| ---------- | ---------------------------------------------- | ---------- | ------------------------------------------------------------ |
| Okay.      | 653/896                                        | **72.88%** | 199 Rows                                                     |
| Functions  | 164/223                                        | **73.54%** | 48 Functions                                                 |
| Branches   | 546/883                                        | **61.83%** | 293 exports                                                  |

These are codes that implement coverage of upper-level evidence, including actual passage through failed processes; This does not mean that the corresponding assertion is passed, nor does it overwhelm the old default function of 16 lines. After filling the denominator with zero hits of the document, the rows/functions/divisions of 653/912 and 16244, 546/899 respectively, are only lower. The number of gaps in the table is also not a new case, and a fixed quantity test is not promised to achieve the target.

Compute scripts and detailed provisional data: `/tmp/pixcode-marketing-diff-coverage.cjs`,`/tmp/pixcode-marketing-diff-coverage-union.json`. See three run-times of original durable evidence. JSON; Scripts Only Git/coverage, no product function called. Temporary JSON Cross-area aggregates were not reviewed by the above calibre,** not as a percentage of acceptances,** used in the present report only `domains.renderer` is the result of a single domain.

File-by-file map results (path prefix) `packages/ui/src/`;0/0 indicates that there is no corresponding difference node and does not mean that function is waived:

| Documentation                                                | Okay.   | Functions | Branches |
| ------------------------------------------------------------ | ------- | --------- | -------- |
| `Root.tsx`                                                   | 0/0     | 0/0       | 0/0      |
| `SettingsPage.tsx`                                           | 8/9     | 3/3       | 8/10     |
| `WorkspaceSidebar.tsx`                                       | 1/1     | 1/1       | 0/0      |
| `components/cloud-content-dialog/CloudContentDialog.tsx`     | 42/48   | 12/15     | 52/71    |
| `components/cloud-content-dialog/CloudDialogDescription.tsx` | 25/39   | 6/9       | 34/58    |
| `components/cloud-content-dialog/CloudDialogHero.tsx`        | 59/72   | 23/26     | 37/63    |
| `components/cloud-content-dialog/CloudDialogMediaHero.tsx`   | 12/70   | 4/21      | 12/59    |
| `components/cloud-content-dialog/cloudDescriptionStyle.ts`   | 34/38   | 4/5       | 40/62    |
| `components/cloud-content-dialog/cloudLottieRuntime.ts`      | 0/36    | 0/3       | 0/43     |
| `components/cloud-content-dialog/useCloudHeroEnvironment.ts` | 14/14   | 5/6       | 3/7      |
| `components/marketing-touch/MarketingBanner.tsx`             | 6/6     | 3/3       | 20/24    |
| `components/marketing-touch/MarketingDialogs.tsx`            | 22/25   | 8/10      | 27/28    |
| `components/marketing-touch/MarketingFailureDialog.tsx`      | 1/2     | 1/2       | 0/2      |
| `components/marketing-touch/MarketingTouchProvider.tsx`      | 136/158 | 33/38     | 92/122   |
| `components/marketing-touch/marketingPopupAdapter.ts`        | 12/13   | 3/4       | 21/24    |
| `components/marketing-touch/marketingResources.ts`           | 52/78   | 13/19     | 22/59    |
| `components/marketing-touch/marketingTouchController.ts`     | 125/158 | 19/22     | 108/150  |
| `components/marketing-touch/marketingTouchPoller.ts`         | 21/32   | 6/9       | 11/20    |
| `lib/marketingNavigation.ts`                                 | 30/31   | 7/10      | 8/12     |
| `settings/CodingPlanEmbeddedWebviewDialog.tsx`               | 3/5     | 0/0       | 0/0      |
| `settings/CodingPlanUpgradeDialog.tsx`                       | 0/0     | 1/1       | 0/0      |
| `settings/CodingPlanUpgradeDialogProvider.tsx`               | 19/23   | 4/8       | 7/16     |
| `settings/ModelProviderSection.tsx`                          | 13/18   | 4/4       | 15/20    |
| `settings/PluginStorePage.tsx`                               | 18/20   | 4/4       | 29/33    |
