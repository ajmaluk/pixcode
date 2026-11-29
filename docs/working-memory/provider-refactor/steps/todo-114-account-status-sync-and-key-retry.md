# Todo 114: account unavailable for reasons

> merge code description: Upstream source code Todo 105; 2026-09-10 was merged into this branch when it was renamed Todo 114 to avoid conflict with the existing list of individual/team models. T 105 case ID, Temporary Evidence path remains the same and easy to trace. 105

> state: implemented, directed single-test/integrated test and component browserverify passed; 2026-09-10 user authorization merge first,record ToDo, then implement. The full Electron/Mobile Remote Link has not been verified, and this is not counted as evidence. Baseline: `fix-account-status-sync` was built from staging, merged with `origin/fix/coding-plan-not-purchased-status` (`da708b7d4a`), without conflict.

> 2026-09-16 Behavior Update: Personal plancredential failure activated retry to user click to re-login to [Failure specifications](../../../ui/coding-plan-entitlement-failure-state.md). The following is the original implementation of history; no longer asserts interactions that are retouched to zero-zero-zero using the login.

## 1. Background and ruling

The original branch repaired the server, which was logged in, and the server did not display any personal plan, but displayed no connection. This is consistent with the single fact source that Provider has reconstructed, and does not restore the second-time rights detection of the UI. `unavailableReason`

The two areas of review needed to be corrected: Host sent newfield, but the strict sync schema used by CLI did not accept it, and would reject the entire Account snapshot; the Personal Coding Plan obtained Key failure when PixCode was classified according to the localogin information, while the account provider fixed the report of non-connection.

The user confirms:

- sync schema accepts the selectable cause field, retains strict validation; does not rearrange the entire set of states, and does not require cause and availability to be combined with differentiation.
- The individual plans of the two families are aligned to the Key failure classification. The interface for domain names, authorization and secret key adaptations remained up to date.
- ** Logged in but not received Key, please instruct the user to obtain a failure key, retry; cannot be forced to log in again simply because of lack of Key. ** Local user information only proves logging in, not guaranteeing that Token is still valid.
- Only clear logincredential evidence of failure is sufficient to require a re-login. The current Key service will classify all failures as null, without expanding the failure protocol, and without automatically invalidating the 401/403 of the null or model API Key as OAuth.
- Unlogged still runs the original connection entry point; successquery cleared no plan still display unopened, providing subscription entry point. Start, Team, Off-Peak does not extend the adjustment.
- The original branch has been named for reasons; `credential-failed` This round represents an access/validationcredential failure, without asserting OAuth has failed.

## 2. Modified structure and boundaries

### Syncstate member

```ts
unavailableReason?:
  | "not-authenticated"
  | "not-connected"
  | "credential-failed"
  | "not-entitled";
```

The reason is listed in the shared schema, where the type is derived from the schema, and the provider relies on shared iteration. Sync still uses `pixcodeProviderUpdateAccountConfigParamsSchema`, does not rebuild commands, does not reduce strict, does not rebuild state owners.

### State and Retry links

```text
Host Get a personal plan Key
  ├─ Lack of Key + No locallogin information → Not logged in/connectionentry point
  ├─ Lack of Key + Locallogin information → How to Get Failure
  └─ Yes, I did. Key → subscriptionquery → Available / Clearly not open / The unknown
                  |
                  v
       Account State(Host The only one owner)
            ├─ shared sync schema → CLI Get a full snapshot
            └─ Settings View → How to get a Failure Card
                                 |
                               clickretry
                                 |
                       Both settings-manual refresh
                                 |
                         Host Re-acquiring the Concurrency
```

Retry cards are replicated with existing refresh and their concurrency/versionguard, do not clean up OAuth, do not launch logins, do not start new timers, do not cache or do not sync states. The syncpath of the host/agent is unchanged; no changes to continuous/replayable,owner/lease or remote attachment.

## 3. Implemented in order

1. The first step is to complete the protocol back and forth, and the two failures test for missing key classification and card retry scenarios.
2. shared causes schema and is complemented by the Provider Reuse Derivation type, full sync states member.
3. services unifies the missing key into an existing helper, rather than changing the key to access network adaptation or cache.
4. UI Personal Plan provides retry when failure occurs, and refreshentry points are already reused; other plans and upgrades retain the original login operation. The first step is to use the translation, component and loading state.
5. verify, review, rewrite and submit actual evidence; this time, no authorization is being sent or built MR.

## 4. Verify and compatible with

- Protocol: Four reasons for return and return; no reason is accepted; error causes and unknown fieldreject; mixed available/unusable Provider snapshot overall reception.
- Service:PixCode/account provider each covers a lack of key state with/without login information, no subscription request; success with/without subscription and other plans with both caseeregression.
- Interaction: get the failureclick retrytriggerrefresh instead of login; retryfailure can be operated again, successrestorecurrentstate. The settings page verifies the actual scene with E 2 E, and distinguishes the desktop narrow window from the actual mobile test evidence.
- When running, verify the production/consumption function with the state using the real schema, and not just the source string assert to replace the protocolregression.
- The following is the list of the most common types of test: The environment blocks the actual result of record, not pretending to pass, not taking the opportunity to rebuild the entire E 2 E infrastructure. 2 2
- Only new mode fields are available, with no newfilestorage, database table or migration. App must be compatible with CLI; old CLI strict does not accept newfield and does not claim cross-version blending to be compatible.

## 5. Actual delivery and remaining issues

### The government has also announced that it will be closing the doors of the airport. 2026-09-10

The user requested to restore the `fix/coding-plan-not-purchased-status` branch of the original MR! 2594. The first pre-push affected test 14,484 passed through ⁇ 2 failure; the failure was due to React reference stability check on the already existing share components: SessionPane sent memo confirm Dock to the in-line feed, default preflight on the Selection Dock to each create object.

Reference stabilization is performed only by pushing the access restrictions normally: the former uses useCallback that relies on `sessionId` and `updateShareDockState` to maintain currentsessionbinding; the latter will only read idle default values to the module constant. Keep the original function body, state attribution, display and interaction, without changing the share protocol or permission decision. Failuretest has been submitted as a regression; it is submitted separately to identify this access control correction.

The four test files 45 / 45 were passed by, typecheck,lint(41 warning / 0 error) ̇ Architecture check and format check of two code. This time it was reference stabilization, no newshare interaction, no re-run share E 2 E; the full push-in restriction was then re-implemented.

### The following is a list of the most commonly used methods of data processing.

T 105 -UI 01: respectively render PixCode, account provider Personal planks to get the failure card; clickretry, controlled refresh not to be submitted again; the first refresh still failure to be retry again, the second restore to clearly unopened displaysubscription. The login of the entire process is reset to zero. Cover the Chinese shades of 390 px and the English shades of 1200 px, save browser error, scraping and refresh times.

The case enters `packages/ui/test/browser/manual-review/pending/account-provider-key-retry.*` and re-uses the existing Vite + Playwright component browser workflow. It demonstrates actual card interaction, and the actual parsing of the Host→protocol is verified separately by the integrated test; it does not declare the component fixture as a complete Electron or mobile shared-host E 2 E.

### Delivery

- The syncprotocol adds an optional cause field and continues strict; the `shared/account-provider-state` public subpath provides the only cause schema with the derivative type, while the Provider retains the original export name. Using a light quantum path, the Provider build avoids introducing Node environment definitions through shared total entry points; no change in packet dependence or synccommands.
- The PixCode/account provider's personal plan is unified by the corresponding family of local user information processing Key. The upper-level account identity is already early withdrawn, other plans, caches and network adaptations remain unchanged.
- Personal plan `credential-failed` cards are retry-activated via Detail; call the existing `useModelProviders.refresh()` → `settings-manual`, its loading/versionguard and error log alongside. button not trigger OAuth login; Start/Team and upgrade processes remain in operation.
- The new source schema Modules and test files belong to the code organization, not the user directorynewstoragefile.

### The first is the verify of the evidence. 2026-09-10

- The 8 is a 4 expected failure: 2 is a protocol cause, 2 is an account provider classification, is a retrybutton, and all of it is fixed after implementation.
- Finally, 7 is a directed testfile 280 / 280 that is used for: protocol back and forth/strict rejection, model configurationbuild closure, planavailability, account connection resolver, account state projection, card details, navigation projection. I'm not sure what I'm saying. `/tmp/todo105-final-unit.log`
- Service integration test using real Family Availability → Connection Resolver → Account Config Resolver → sync schema: both missing Keys release `credential-failed`, and the Snapshot's available Start Plan is not blocked. No source search was used to replace protocolverify when running.
- The component browser T 105 -UI 01 is passed by four groups: two ×(390 px Chinese light color / `/tmp/todo105-browser.log` px English dark color) The actual click veriyretryrequest number, disable in refresh, click again after failure, restore the subscription button, log in to zero, no page JS exception. Log `/tmp/pixcode-todo105-browser/`; screenshot with browser log 1200. The first environment lacked Chromium/libatk, installed the browser and run after a temporary dynamic library was reused; the first English assert was misspelled as Failed to fetch, according to the product translation Fetch failed.
- `pnpm typecheck` is not in the production code as amended; `pnpm architecture:check --changed` `tsconfig.e2e.json` violation / 0 baseline / 0 new. The format is approved with `git diff --check`. `pnpm lint` 0 41 0
- Modified modules shared, provider, services,ui are unmanaged in current policy, modules context undeclaration independent CONTRACT; this time there is no new cross-layer IO or variable state owner.

### Border with remainingverify

- Current takes the Key back to null, but still does not distinguish between network, create Key or OAuth failure; no new key identifies the detection or cause of OAuth failure. The lack of Key does not trigger the re-login.
- The browser fixture only demonstrates actual component interaction; the full Electron, real account API, real mobile shared-host/SSH is not executed. The former uses the environment/fixture gaps of the original branch record; the remaining product linksverify unified to Todo 102, without claiming end-to-end coverage.
- Current Linux browser lacks a middle text file, and the Chinese screenshot displays a default box; the Chinese DOM file and clickassert are accepted, but the screenshot cannot be accepted as a middle text form/reduction proof.
- App/CLI support release requirements remain unchanged; the new App with the old CLI is still not compatible with the newfield. No user configuration written, no newstoragemigration, no remote push or create MR.

The original branch's history documentation was `docs/coding-plan/connection-status-semantics.md`; the default file for the Failure → Re-login file and the undecided candidate for § 7.2 have been replaced by the user's decision for this Todo.
