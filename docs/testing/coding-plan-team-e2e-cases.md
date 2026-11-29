# Team Plan E2E Cases

This is the record, Team. Plan Desktop-end settings and accesses need to be covered after access E2E case. Limit scope to desktop local workspace, interface use WDIO case-local mock servicer, do not access real program / PixCode Package interface.

## Coverage principle

- Each case must have an independent setup, action, asert, and do not consider " path passing " as covering.
- Team Plan The amount and statistics must use the context of the team project: `organizationId`,`projectId`♪ Teamhead, ♪`type=2`.
- Coding Plan With Team Plan And when they exist, they're independent. Provider Display and load product data.
- E2E mock servicer records business requests to assert whether the business package list, personal quatas, team quatas, model and tool usages are requested.

## Accepted Cases

| Case   | scene                                                                                                          | Setup                                                                                                      | Action                                                                                            | Assertions                                                                                                                                                                                                                   |
| ------ | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CTP-01 | Get a list of the packages after login; You can trigger without entering the settings page, Team. Plan pricing | login account program, current program is account program tasking Plan, mock returns purchased Team Plan   | Start the default working area, do not open the settings page                                     | Mark server, copy. `/subscription/enterprise/v2/pricing`; Pages remain in the working area                                                                                                                                   |
| CTP-02 | Set page connection to show the amount by API Coding Plan With Team Plan                                       | Logged in account program, mock and return both to individuals and Team Plan                               | Opens the model settings and expands the connection; Select Team Plan                             | The menu contains three types of formal connections; Set the saving structure `providerFamilyConnectionSelections["account-provider"]` No old writing. `mode/selectedKey`                                                    |
| CTP-03 | User-Photo Menu Entry Team Plan Use statistics                                                                 | mock returns Team Aquota, currently connected to Team A                                                    | Click on the user header menu to use the statistical portal                                       | Usage page cut to Team Plan (a) Programming packages showing the name of Team A and the percentage of the remaining amount; Mock, copy that. `quota/limit?type=2`                                                            |
| CTP-04 | Setup Quick Use Statistics & Queue Programming Package to display Team Plan Usage                              | mock back Team A quata, model usage, tool usage                                                            | Open Settings Page Query Use Statistics Query Programming Package                                 | Page displays the Team A level, model use, tool use; Mock, copy that. `quota/limit?type=2`,`model-usage?type=2`,`tool-usage?type=2`                                                                                          |
| CTP-05 | Toggle Familialy and check individual/team sources separately after connecting                                 | mock and return with Team Plan                                                                             | Switching person to set page Plan With Team Plan                                                  | Product card and model members follow the current structured composition; Show all sources by statistical account tab, only the quata of the selected source is valid, and unselected Team tab is not treated as a data leak |
| CTP-06 | OAuth started restoration of reservation selected Team Plan                                                    | Save structured before cold starts, Team Plan Self-entry, account recoverable                              | Start App and open model settings                                                                 | Team Plan It's still the current connection. organization/project Completeness; OAuth Restore Does Not Overwrite Personal Plan                                                                                               |
| CTP-11 | quata retains source after fatal failure and can be restored                                                   | Login account projecter, currently connected to a person Plan, mock returns quata fatal for the first time | Open Use Statistics Plan; Scratch to App Usage after confirmation of error, then back Coding Plan | The error uses the current syntax "unable to read usage statistics "; command snapshot when it exists Plan Source Tab does not disappear; mark restore to source and display quata, model usage and tool usage               |

## Fixture Contract

### CTP-12 The name of the vendor leader ' s team and independence Plan Navigation (formal)

- Setup: Real Electron application, isolation test configuration, business mock provides long organizational names, personal/team packages and a valid Star Plan Equity.
- Action: From settings to model suppliers, select teams; Check names and arrows in a wide, narrow window and open independent Star Plan Navigation; Leave and re-enter the settings and return to the brand entrance.
- Asserves: wide screens show full names and headers with areas of operation; The name is omitted and the control does not cross the border when the narrow screen is insufficient; Start details do not show a fee connection down; Browses that Start does not change the saved team connection and re-enters the brand page to still show the original team.
- Current navigation contract [Start Independent Specification](../zai-start-plan-provider.md) Yes. Deleted experience package shortcut buttons and tooltips are no longer a prefix and do not restore old `kind: start-plan` Write.
- Only overwrites the real desktop application path; 20 Group component browser tests continued to carry size/language/theme combinations without claiming to cover mobile phones `/remote` The link.
- Automation:`packages/desktop/test/e2e/settings/providers/provider-family-responsive.test.ts`.2026-09-04 Local real Electron is operational through which the user confirms that it is in order; No official entrance. manual-review Switches have been passed again (1 passed).
- This example enables the exclusive long names and billing/balance fixture; Normal Team mock scene restores default data, and does not send model requests.

Official running command (this example does not call a model, the account interface uses a local business mock):

```bash
pnpm --filter @pixcode/desktop test:e2e -- --spec './test/e2e/settings/providers/provider-family-responsive.test.ts'
```

Through evidence: `packages/desktop/.e2e-artifacts/desktop-e2e-20260904060418619-p33484-6650d642259f46f0/summary.json`(1 passed). The exclusive nature of this revision runner JWT Initialization, waiting for the real refreshing end, and the WebDriver Selector for Radix Visible tooltip; No product change achieved.

Translating evidence: `packages/desktop/.e2e-artifacts/desktop-e2e-20260904060754282-p39563-0c1b2374a55285ca/summary.json`(1 passed, default official entrance). Reenter the settings to read-only restoration, without clicking the vendor navigation over the selected item again. The generic correct script only supports the review directory, which uses the example of moving and synchronizing references by setting field path; No Docker suit added.

The window takes 1800/480px (Electron 's minimum width 480px) and independently Start Navigates at 1200px. Each operation saves a wide screen, a narrow screen, the Star detail and a team-selection screenshot after re-entry, as well as geometric values and business request assertions. 2026-09-04 is recorded above as evidence of an old history of interaction.

Current navigation regression: 2026-10-14 macOS Electron,`desktop-e2e-tests-only-20261014b` Medium CTP-12 Adopted; The screenshot is stored in the local artifact directory. The run-off two Webview case failed at that time and did not consider this record as a whole pass.

### General constraints

- This group case does not generate DeepSeek projecter play fixture because the test does not send model requests.
- Every mock scenario restarts the pre-digner `lastWorkspaceSession` Fixed to quarantine. HOME It's... `PixCodeProject`; Can't inherit the last case transfer workspace, otherwise workspace is ready to assert and model-resolution Looked would fall into different shit.
- WDIO mock server for business interface:
  - `/api/biz/subscription/enterprise/v2/pricing`
  - `/api/biz/customer/getCustomerInfo`
  - `/api/monitor/usage/quota/limit`
  - `/api/monitor/usage/model-usage`
  - `/api/monitor/usage/tool-usage`
- `type=2` For Team Plan; None `type=2` Organisation Plan.
- mock server provided `/__e2e/coding-plan/scenario` and `/__e2e/coding-plan/requests` For spec to switch scenes and claims requests.

## Runner Preflight Contract

- Direct execution `wdio run wdio.conf.ts` The Electron package must also be verified. `path.txt` And the real enforceable documents to which it refers, they can't be just because... `node_modules/.bin/electron` The package script exists and is considered to be installed by Electron.
- WDIO Config must be loaded first on priority desktop/repo It's... `.env.e2e.local`, read Electron installation configuration and perform binary pre-checks, and guarantee `ELECTRON_MIRROR` Local configurations, such as agents, certificates and cache directories, are also transmitted to installation subprocesses and follow-up E2E Process.
- When the Electron package exists, the binary is missing. WDIO Config to run the package before creating the ChromeDriver session `install.js`, then re-check the true enforceable documents. The installation must have a boundary waiting: `PIXCODE_E2E_ELECTRON_INSTALL_TIMEOUT_MS` Overwrites the default 5-minute timeout, after which the subprocess must be terminated.
- The installation failed, timed or installed script was not binary, and the root cause of the installation must be reported directly to Electron, and the diagnosis contains the time-out, de-sensitized mirror address and pass `cause` Keep original anomaly, cannot continue to run and degrade to general `Chrome instance exited`.
- The pre-screening only fixes the machine. E2E Dependence, do not change desktopend `desktop-continuous` session, mobile phone `web-remote-replayable` Restores the state of the link or the product running time.

### CTP-11 Return of interest and amount (2026-09-17)

The same example is used in 1200px and 390px, respectively personalOnly and teamOnly: Subscription interface valid, quota business failure and transmission failure, and meal package entry still accessible; Restoring the quota and re-showing the respective amounts. Teammock Usage querySubscribeDetail Returning to a member ' s authorization; No more quita or person subscription/list Synthetic team rights. Cell phone UI returns the overlay logic from a shared component, authentic /remote validates a separate column, not extrapolated from the desktop.

### CTP-13 Start barance Resuscitation (2026-09-17)

Start Plan . Keep the Start title, a single failed hint and a retry action when the barance returns 429 without hinting to re-entry. Toggle the mock to retry after clicking on the valid barance, the package display is restored. Acclaims the current model returned using shared barance `GLM-5.3`(`GLM-5-Turbo` He was released from service. Share one second of the requested boundary, account isolation and invalid competition by `zaiStartPlanBalanceSharing.test.ts` Overwrite.

### CTP-14–19: Completing the presentation of interests (formal, 2026-09-18)

The semantics of the confirmed products are maintained and the catering business is not expanded. Locally HTTP Catalogs WDIO (b) Server held; Case starts the application reading interface after writing a separation certificate and connection selection after the old Electron has been completely out. No model is required (no model request sent).

| Case   | Setup / Action                                                                                                                                            | It must be asserted.                                                                                                                                                                                                                                                                                                                               |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CTP-14 | account programr not connected, open programming package                                                                                                  | Connect action, individual and team purchases Banner; No experience buying banner, no model list/addition model                                                                                                                                                                                                                                    |
| CTP-15 | Personally, the goods of the team are still subscribed, but the team is out of date.                                                                      | @Ambassah: #Gaza #Feb14 #Feb14 No list of models; Individual subscription requests to use short-term items Token (project_access) no longer carry long-term Key                                                                                                                                                                                    |
| CTP-16 | Select teams, expired, unallocated, interface failed                                                                                                      | (a) The corresponding status file; (b) Confirm that there is no model list when expired/undistributed (a query failure does not mean that there is no interest); The login state does not degrade to a connection button; List of valid interest restoration models after failure to retest; Team requests business token and organization/project |
| CTP-17 | Start returns status=active, old server_time, expired ends_at and old balance                                                                             | Here. HTTP (a) The expiry of the Date sentence; Show Expiry State, no current balance/list of old models                                                                                                                                                                                                                                           |
| CTP-18 | Start returning to expired and valid program simultaneously.                                                                                              | Only valid plan and balance display, model list available                                                                                                                                                                                                                                                                                          |
| CTP-19 | Effective Start + selected and recognized available individual or team connections to open independent Start navigation (retain paid connection identity) | Effective Start no upgrade/150% operation; Proof that no individual/team buys a banner with expired Star; It's obvious that the no-paying equity promotion is a positive comparison.                                                                                                                                                               |

Grouping by difference: CTP-16 Covering three independent team states; CTP-19 This is the first time that the project has been implemented. The Chinese and English brand names are followed. PN-01/02, the level failed to keep the entrance open. CTP-11 Individual/team and wide/ narrow screen combinations; The one second sharing request and the staggered failure are verified by a single service test. Desktop narrow windows don't match a real cell phone `/remote`, the latter is not included in this desktop replay evidence. These 9 cases have been confirmed by the user and moved to the settings official directory at 2026-09-18; Docker/CI Access is verified separately.

Playback found and repaired: The Start page directly used the team navigation `status=purchased` To judge that there is a payment interest, and that value can come from history. `pricing.subscribed`. Now buy/upgrade entrance only `ProviderSettingsView` Medium and platform fees Provider Account. `availability=available` and `entitled=true`. The catalogue is only responsible for identifying commodities and team identities. The corresponding component single cross-cover navigational state and Account equity, with two failures of the old realization, which was repaired and passed.

```text
Subscription interface → Account owner confirms rights → ProviderSettingsView → Start purchase/upgrade entrance
Product Catalog → Team Navigation Identity (not used as evidence of rights and interests)
```

Automation portal:[coding-plan-entitlement-presentation.test.ts](../../packages/desktop/test/e2e/settings/providers/coding-plan-entitlement-presentation.test.ts). Operational data by [entitlement-presentation.ts](../../packages/desktop/test/e2e/fixtures/entitlement-presentation.ts) Provides a list of active static individuals/teams, `subscribed=true` Real-time team goods, experience package previews and 150% activity to avoid emptying the "no show" assertion about missing configurations.

Existing examples of maintenance: CTP-10 / QR shared Account model selection updated to current round of Builtin datalog GLM-5.3; Isolation account is starting to share for the first time `skipOccupationOnboardingIfPresent` Finish the guide. The former Escape only temporarily shut down the guide, QR-09/10 After reloading, the Composer will be reset; When it failed. DOM The evidence is clear. `onboarding-page`, is not the interest or the amount interface failed.

### Current round of authentication evidence (2026-09-17)

Press `file + title` Final results, 34 independents E2E All adopted: 9 new presentations, existing CTP 19 with QR 6. Failures in the middle and repairing backplays keep the original report and do not leave the failed batch in green.

| Run(`packages/desktop/.e2e-artifacts/`) | Results and coverage                                                                                                                                                                         |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `desktop-e2e-20260917-153050-019`       | 26 out of 28 adopted. Existing CTP-10 Exposure to old models ID; The new team is retaining a paid link identity for the package. Two have been subsequently repositioned for rehabilitation. |
| `desktop-e2e-20260917-154234-621`       | New spec 9/9 adopted; CTP-10 and QR-01/02/03/04 Pass. QR-09/10 The guidance shield after exposure is reloaded, pending the next set of repairs.                                              |
| `desktop-e2e-20260917-155127-532`       | 8/8 Adopts: CTP-02, CTP-10, CTP-11 Individual/team x 1200/390px, and QR-09/10.                                                                                                               |

12 Related Services/UI Single Documents: 349 adopted; `pnpm typecheck`, desktop `typecheck:e2e`,`pnpm lint`,`pnpm architecture:check --changed`, change file format and diff check pass. lint maintains the baseline of 55 warnings/ 0 errors. Apply a re-build and replay it.

Validation environment is macOS Electron + Local Operations HTTP mock. Non-certified production services, Windows/Linux Real phone. `/remote`; It wasn't right at the time of the play, nor was it done. Docker/CI Access.

#### Official transfer for validation (2026-09-18)

Move 9 demonstration examples to the user-recognizing `settings/providers/coding-plan-entitlement-presentation.test.ts` and amend helper/fixture Reference. Generic Transcript Dry run accepted only conversation-session Path, so follow CTP-12 (b) The way in which the area is moved; Operations HTTP mock registration matches with a spec filename, no change required. No model request, no DeepSeek play fixture.

Close manual-review Switches, officially. WDIO The entrance, 9/9. All pass. The evidence is... `packages/desktop/.e2e-artifacts/desktop-e2e-20260917-161817-410/summary.json`. Root typecheck, desktop typecheck: e2e, lint (baseline 55 warnings/0 error), structural checks passed. This time only the nine examples were corrected, not the navigational language examples, not the ones that were used. Docker/CI Access.

CTP-16 Starts the folder to save old commodity ID, subscribes and returns the current commodity ID; Organization and project alignment. The states and the assertion after re-testing do not show that the "connection is not available" and the navigation covering changes in the team goods returns. Platform/organization/project isolation is covered by a navigation log.

2026-09-18 Commodity ID Return to Change: Native macOS Electron, playback. CTP-16 All three states were adopted (3/3), including a failed attempt to recover. List of evidence:`packages/desktop/.e2e-artifacts/desktop-e2e-20260918-042734-046/`. Navigation and visibility-related single measurements 243/243 pass; No real phone returned `/remote`, Docker is not used.

- CTP-20: Composer vendor submenu to present the actual team labels of an account provider and an account provider, with no extra connection; Personal teams switch to complete and permanent identification, lead-line labels, models and ticking. API Vendors maintain their original entrances. The two-way switch after selecting a non-default thinker slot must be kept and sample the whole switch DOM, it is forbidden to empty the middle slot or effort to disappear.

- CTP-20 At the same time, it injects available teams and clearly unauthorized teams to verify that the latter do not appear on the vendor list; DOM Time series must capture the main line loading/aria-busy , and the original reflection slots and controls are kept.

### Composer Connection Return Supplement (2026-10-08)

| Case   | The scene and the assertion.                                                                                                                                                                               | Validation range                                                           |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| CTP-21 | Hang up Host after thinking, select the resolution, then choose the model; The new model slot is not empty and does not trigger a connection with the connection operation.                                | macOS Electron, quarantine, mock, passed.                                  |
| CTP-22 | Personal API Team, team, team, team. API(a) Personal; Each of the two sections shows that the goal is well thought out; The list of models and the presentation of ideas during the event remained stable. | Two-way macOS Electron passed, 41 loads. DOM Sampling, no unstable frames. |
| CTP-23 | The group activates by following the language of the personal entry: zh-CN Show "Personal", en-US Display INDIVIDUAL; The actual name of the team remains unchanged.                                       | English, Chinese macOS Electron passed.                                    |
| CTP-32 | Personal. API I'm a man. I'm a team. API The same team; Cuts back without changing the settings version and connection map, thinking full and without error.                                               | Two-way macOS Electron passed.                                             |
| CTP-33 | The other window replaces Team A with Team B, this window point B row; Root Host identity and labels become B, set version unchanged, no error.                                                            | macOS Electron passed.                                                     |

Examples above do not send model requests; Cell phone. Web. Windows/Linux The real machine has not yet been verified. Compared to existing CTP-20 Direct individual/team switching, not hidden by team to complement each other.

CTP-32 Validation records (2026-11-05, ZCT-2118278184274395136):

- Pre-rehabilitation red: failed in both directions. Connection map is the same, but `providerFamilyDomainUpdatedAt` Rewritten (e.g., `1793875567452 → 1793875569205`) shows that there is a redundant setting written at the time of the cut. List of evidence:`packages/desktop/.e2e-artifacts/ctp32-red/`,`packages/desktop/.e2e-artifacts/ctp32-red2/`.
- After repair: CTP-32 Two-way, CTP-21, CTP-22 Two-way, CTP-24, CTP-28/29/31 9 adopted, list of evidence `packages/desktop/.e2e-artifacts/ctp32-green/`.`conversation-session-model-provider-plan-surface`(3 articles) and `conversation-session-v4-composer-toolbar`(16) with remote control of mobile phones CPG01 Pass, evidence catalogue. `packages/desktop/.e2e-artifacts/composer-regression/`.
- Test kit fixes: Teamline grouping key is a complete connection identity. `selectRegistryProviderModelById` Default `registry-provider:<id>` Can't find it. CTP-22 The team failed in the preparatory phase before the repairs. It's now in. `TEAM_PLAN_GROUP_KEY`, with CTP-32 Shared.
- Existing failures (with the same characteristics of failure before and after repair, not related to the current modification, not addressed):
  - CTP-20: The list of slots (about 10 ms) is empty for individual teams, and the full sample of line 800 claims has failed.
  - CTP-30: The Chinese-language interface shows "individuals" in personal rows, written as examples. `aria-label="account provider Individual"`.
  - Baseline evidence catalogue: `packages/desktop/.e2e-artifacts/ctp20-30-base/`.
- SSH Remote workspace: by RPR-01 Overwrite[Case Contents](../conversation-session-case-catalog.md)"Faceend Composer cut back the effective package connection."Docker, in the remote runner, the package mock listens only to the host `127.0.0.1`, the address forwarded to the far end points inside the container to the container itself; Use the example. SSH The reverse tunnel is listening to the same port inside the container and is in the container `/etc/environment` Patch `BIGMODEL_API_BASE_URL` I'm not gonna get the package until I get it. The pre-repair failure, two consecutive passes after repair, and the "reversible process at the remote end without synchronization" are all operational.

CTP-33 Validation records (2026-11-05, evaluation) CR-01):

- Simulates Windows Host for another window with an example of a written shared settings file. This window Host does not receive settings update events, and the root Host account snapshot is still Team A. This is an example of a pre-argument.
- Fixing pre-red survey: 99ms completed in team B after line, no error, set version unchanged, but root of host `connectionKey` Team A, connecting tags are still Team Org. Manually refresh becomes Team B. List of evidence:`packages/desktop/.e2e-artifacts/cr01-probe/`,`packages/desktop/.e2e-artifacts/ctp33-red/`.
- After repair: CTP-33, CTP-32 Two-way, CTP-22 Two-way, CTP-24, CTP-28/29/31 9 adopted, list of evidence `packages/desktop/.e2e-artifacts/ctp33-green/`.
- @Ambassy: @Ambassy: #Gaza CTP-21 Reliance on drafts left over from the previous example. Run or catch. CTP-32 Then, the starting point is normal. API(`e2e-upstream` The second model isn't. GLM-5.3-Flash. The same pattern of failure under baseline hook (`ctp21-after32-base/`) does not relate to this change and has not been addressed.

- CTP-24: Current selected team subscribes clearly EXPIRED Call real first. Provider Service refreshed and asserted unviilable, verify Composer Provider The sub-menu does not show the team, but the same Provider The next effective team is still visible, with full identity updates and switching completed after clicking; The unknown state is covered and retained by a projection sheet. Sets the page to hide the details. macOS Electron, quarantine. Mark, 1100. px/390px, PixCode Light/PixCode Dark passed; The cell phone is real remote control and... Windows/Linux The real thing is unverified.

- CTP-25: No Outlook login, already available API Provider , you can choose API model, does not show team login errors; Covers wide/ narrow screens and deep/substantial themes.
- CTP-26: No Outlook login, no configuration Provider , click the model button to enter directly Provider Settings, not to expand the empty menu; Covers wide/ narrow screens and deep/substantial themes.

### Border-connected returns (2026-10-12)

- CTP-30: Vendor list wide/ narrow screen x PixCode Light/PixCode Dark, continuous sampling of individual teams, list `scrollWidth <= clientWidth`; Lists can still scroll vertically when they spill over height. Test a list of measured height bindings in one row, first confirming at least two candidates and avoiding a fixed 96px without spills under the streamlined directory. macOS Electron 1100px/390px x Two themes were adopted, with a maximum horizontal spill of 94 sub-list sizes of 0; Original Code Redacting clientWidth=186px, scrollWidth=190px. List of evidence `packages/desktop/.e2e-artifacts/desktop-e2e-20261012-085803-464/`. A narrow screen belongs to the Electron Response Validation, a real cell phone remote control Windows/Linux Not validated.

- CTP-27: Team directory login and display, pre-quenching team usage; Set user =nul in the same mounted Composer and pause Provider Reconciling with old documents; (a) Hide the old organization and scale immediately and complete the real Host log-out once the barrier has been removed, without restoring the old identity; The old organization lines are not shown on either wide/ narrow screen or deep/subsidiary themes. API Models are still available.
- CTP-28: Connection read, CAS Execute another authentic setting for writing before submitting it; Shows failure and unlocks, keeps another family, re-selects success.
- CTP-31: Re-select the starting team through a real menu to confirm when the test service port is injected and the draft is re-reduced Provider (b) The prefix is ready for failure; Same team. Provider , the old ready is shown; (a) The tape input triggered by the target event failed to read, but was read independently and simultaneously and did not recur after the failure; Error visible. Operation unlocked. Restoring service only shut down the malfunction switch. Maintain the same. service/input/Composer, no redactions, no editing of drafts; Reselects the current connection successfully.
- CTP-29: Show owner when connected synchronise returns the same ready as revision, but points to another validity Provider/Models; Shows the failure and unlocks and resumes the resolution and selects the success.

CTP-27: macOS Electron, quarantine back, 1100. px/390px × PixCode Light/PixCode Dark's all passed; List of evidence `packages/desktop/.e2e-artifacts/desktop-e2e-20261012072737490-p73602-81686d33d6b37893/`. The actual execution of the logout and observation of the same mounted Composer does not require the re-launching of the substitute border verification.

CTP-28/29, CTP-20 and CTP-22 (a) Two-way switching of a total of 5 articles; List of evidence `packages/desktop/.e2e-artifacts/desktop-e2e-20261012075432860-p70907-5e99b6277afac91e/`. Runtime log confirmation CAS Carrying an operating version, while maintaining another family; Ready does not match the same view with the synchronized target. Failed to recheck the current connection. The real phone is remote. Windows/Linux The authenticity and production accounts were not validated.

CTP-25/26: macOS Electron, quarantine back, 1100. px/390px × PixCode Light/PixCode Dark's all passed; List of evidence `packages/desktop/.e2e-artifacts/desktop-e2e-20261012-053547-130/`. CTP-24 Synchronised back through. A narrow screen verification is an Electron response layout with a real cell phone remote control Windows/Linux Not validated.

MR Review and Restoration Validation: Add settings owner mandatory version CAS, OAuth/Sets the page/host production to write back with rollback, new version of same identity rollback protection, team size isolation and late response single. 1,017 VITES, 10,238 adopted, 1 skipped; The independent implementer 1 and the Node test 34 passed. Extra Filtered CTP-02B The use of the Chinese/English sidebar label failed in the original submission and fixation version and did not expand to the sidebar requirement; They will not be reported as adopted.

Current round of MR fixes version Electron: CTP-02/27/28/29 4 adopted, list of evidence `packages/desktop/.e2e-artifacts/desktop-e2e-20261012110143641-p43000-56076160c711037a/`. CTP-27 Overwrite 1100 px/390px x Two themes, in Provider Refresh the barrier to verify user=null, the team size source is empty; CTP-29 Use another valid option to guarantee meismatch, reopen the menu to see failure and allow retry. A narrow screen does not mean a mobile phone is a remote control machine; Windows/Linux The production account was not validated.

Shows proof of failure repair: real React hook group red after green; Article 69 of the relevant documents was adopted, article 4,724 of the 419 Vistast documents affected, article 1 of the independent implementer and article 34 of the Node test were adopted. CTP-27/28/29 Back through (product) `packages/desktop/.e2e-artifacts/desktop-e2e-20261012112541998-p18419-47fd77bb465fa512/`); CTP-31 First, after unrecovered build record event display failure independent sync success without error hint, 1 pass (product) `packages/desktop/.e2e-artifacts/desktop-e2e-20261012113004465-p28653-e3243aa5c1a3a4e4/`) The normal menu is retested successfully. Same for both teams. Provider/Models; Could not close temporary folder:%s The baseline format of the entire base file is problematic and only relevant records are added and no other examples are re-numbered.

No event retry validation: True Hook and Electron retry with connection failed to retry and then the visible display reread. 410 Vitst documents, 4,664 adopted, and independent implementers 1 and Node 34 adopted. CTP-27/28/29/31 4 adopted (products) `packages/desktop/.e2e-artifacts/desktop-e2e-20261012115220815-p78332-f37cd2f0c72393f8/`);`connection-retry-no-event.json` Not since the records were restored. target-event, presentation-recovered The review is still at 2. Same during recovery service/input/Composer, without editing the draft; Normal menu retrys the current connection successfully. Type, structure, Lint, modified file format and diff check pass.

CTP-31 ♪ And the rest of the world ♪ target-synchronized the actual value, not fixed to 2 in historical replay; The number of cold startup directories can change.

CTP-31 Complementing the old display Promise consumer returns: restore the visible read A hung, the same owner catalogue event triggers B success and then rejects A; Connections remain successful, without error and undoing pending. The current reading failure branch is still validated as it was. OAuth Round/ Deep Chain Use Real SettingService CAS (b) The successful conclusion of the joint return certification; Electron continues to verify the genuine authentication failure hint.

Current round of review repair evidence: joint hook-up back to red and green; SettingService CAS Round/deep chain 4 adopted; Article 4,698 of the 414 Vitest file, article 1 of the independent implementer and article 35 of the Node test were adopted. CTP-31 Electron, playback pass. Record. target-synchronized → presentation-failed → fault-recovered → obsolete-started → presentation-recovered(revision=2) → obsolete-failed, no errors and release. Products `packages/desktop/.e2e-artifacts/desktop-e2e-20261012133022821-p39573-b5f6819a454bc7fb/`. Real production accounts, mobile phones and Windows/Linux Not validated in this round.

Electron prefix for OAuth's failure: quarantine program if entering career guidance, exit by product Escape and search for login entry; Adjusts the initialization of the test only and does not modify the login behaviour.

AUTH-05 Start record recognition leave JWT (a) Trigger the expired confirmation layer and block the access door; The anonymous callback failed by using an empty account document folder to avoid sending tests to the real control JWT.

AUTH-05 Electron passed after repair of anonymous binder. `packages/desktop/.e2e-artifacts/desktop-e2e-20261012134331515-p59485-f6e61f7e604f8568/`: Real Host refuses invalid callback, UI displays errors, cancels and resumes the channel list.

OAuth's initialization of the conflict's return has intensified: polling/deep-link The real SettingService test no longer fails intentionally. Provider Refresh; Provides a personal package and normal entitlements/team directory response, asserting that only one initial submission attempt, team identity and simultaneous distribution remain unchanged, and sets a snapshot/Provider Refresh and successful tag completion. AUTH-05 Add success session after failure to cancel CAS Conflict Playback, authentication result composite, settings still submitted through real Electron RPC/SettingService Lock Inside CAS.

AUTH-05 Strengthen return to Electron by (product) `packages/desktop/.e2e-artifacts/desktop-e2e-20261012144218138-p47669-8fbdc8dc0a4bea3e/`):`oauth-cas-success.json` Recording an initial writing attempt, co-production team selection and version maintenance, read-only Provider Refresh and login successfully. (a) Article 18 of the Single Direction Measure is adopted; The old achieves the corresponding 3-line failed to confirm that the secondary automatic overwhelm path under normal query is overwritten.

2026-10-15 Plugin maintenance: CTP-26 Temporary Disable Normal Provider Keep and resume when you want `personalConfig`. Save interface replacement complete Overlay, not available `{}` Switchable, otherwise empty. API Configure and pollute follow-up CTP-27/CTP-22.
