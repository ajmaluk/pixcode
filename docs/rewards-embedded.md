# Rewards Center Embedded Integration

## Scope and Ownership

The Windows/Linux rewards page and its login entry must retain top window buttons, and closing the web page and closing the window are independent operations.
`marketing-touch-rewards.test.ts` opens rewards and login and asserts window controls are visible and unobstructed; macOS follows the native traffic lights.

The Rewards center menu entry uses the Lucide `Gift` gift-box icon, retaining `size-4` and inheriting text color; the account avatar's `User` icon is unchanged.

The Rewards center entry is displayed only when the existing user login state is non-empty; when not logged in or after logout, the whole row is not rendered. Desktop and Web share the same condition, with no new login-state copy added.

Marketing navigate page=rewards shares RewardsProvider. The web page accepts only /{cn|en}/rewards; old page=referrals and old /{cn|en}/referrals are both rejected. The Provider uniquely holds the login-continuation attempt ID, discards it on cancel/failure/replacement, and opens only once after success and user readiness, independently of marketing-instance account-switch rebuilds. See marketing-touch-actions.md.

The menu entry retains "Refer a friend [Rewards]", and the embedded page title is "Rewards". Entry copy and title use independent rewards i18n keys. Menu width adapts to Chinese and English content, retaining light/dark themes and mobile support. Real friend invitations, invitation links, and invitation records inside the page still use referral/invite semantics.

The bottom-left avatar menu displays "Refer a friend [Rewards]" below Upgrade. The window-level Rewards Provider uniquely holds open state, does not depend on plan inventory, and changes no task, model, or settings navigation. App and website share the URL/bridge contract; invitation data and rewards are owned by the server, and the web page's current static sample does not count as business completion. Coding Plan purchase completion, channel, and theme original protocols remain compatible.

## 2026-09-15 Rewards Switch Verification

- 88 related App unit tests, full typecheck, lint, and architecture checks passed; the menu retains friend invitation and the rewards badge.
- 3 macOS Electron real-device E2E cases passed (marketing navigation/single reporting, menu/theme/language/close, cancel login). The final run desktop-e2e-20260915-094821-908's exit cleanup once reported a process timeout, and that PID later exited; passing functional assertions does not mean the exit stage had no anomaly.
- 5 Website unit tests, production build, type checking, affected-file lint, browser Chinese/English new-path 200/old-homepage 404, real invitation subroutes, and 390/900/1440px light/dark layout checks passed. Full Website lint still has pre-existing errors in unrelated files, and modifications were not expanded.
- This round did not verify production deployment, real server reward issuance, or Windows/Linux native operation; task real-time chains and the Coding Plan protocol were unchanged.

## Addresses and Modes

The entry displays a rewards badge, retaining the original plugin badge size, 6px copy spacing, and gift icon style.

The shared EmbeddedWebsiteHeader (friend invitation and upgrade pages) has bottom padding 0, retaining top py-4 and left/right px-6 / max-sm:px-4.

Layout constraint: the App WebView fills the window's available width, and the page scrollbar sits at the window's right side; the website internally constrains and centers content. Top navigation is displayed fixed outside the scroll viewport, with no App outer scroll container added. This fix changes no Coding Plan or Web/mobile external-open path.

- Local explicit development integration: http://localhost:3000; test: https://pixcode.uthakkan.in; production: https://pixcode.uthakkan.in.
- `pnpm dev:desktop:test` defaults to the test domain; `pnpm dev:desktop` defaults to the production domain, and development mode does not automatically switch to localhost.
- Local Website integration starts explicitly with: `VITE_REWARDS_WEBVIEW_ORIGIN=http://localhost:3000 pnpm dev:desktop:test`. It overrides only the rewards web page address, while App APIs still use the test environment; language, theme, and authentication protocols are unchanged.
- URL: /{cn|en}/rewards?embedded=app&theme={pixcode-light|pixcode-dark}; zh-CN maps to cn and en-US maps to en.
- Local addresses are allowed only for development/E2E; production and test deployments validate HTTPS origin, exact path, and the embedded marker. User information, forged subdomains, and similar paths are rejected.
- Desktop uses an isolated WebView; Web/mobile uses an HTTPS external web page and website login, without putting an App token into a URL or passing it to an external browser. Desktop-continuous / web-remote-replayable, host attachment, and authoritative task state are unchanged.

## State and Timing

### Rewards Page Request Headers (2026-09-16)

Final decision: accessing the rewards page injects no App common request headers or Authorization. The earlier request-header scheme is revoked; complete common headers and Bearer JWT are used only for the App's own `/event/report`; see [Reporting delivery contract](monitoring/event-report-delivery-reliability.md).

```text
Open WebView (ordinary web request) → dom-ready → original bridge injection/state synchronization (retained)
```

Delete the rewards-page-specific request-context IPC, hook, Main network interceptor, and corresponding schema; web page loading no longer waits for request-header preparation.

The Bridge retains login state, theme, language, and storage injection needed by the current web page, plus navigation/account generation validation. Web/mobile external opening still does not hand over an App token and changes no task continuous/replayable behavior.

Acceptance REW-17: the first request/refresh carries no additional App common parameters or Authorization; the original bridge/menu/theme/language and mobile external links are unchanged. The early request-header verification record at the end is only historical evidence for the revoked scheme and does not represent the current protocol.

Final regression: local Electron `desktop-e2e-20260916-043702-139` passed 3/3, simultaneously confirming App `/event/report` login/anonymous request headers; Docker was not used. After removing the dedicated IPC/hook, the "request-header context preparation" prerequisite step no longer appears.

```mermaid
sequenceDiagram
  participant App
  participant Bridge
  participant Website
  App->>Website: Open address containing language path and first-screen theme
  Website->>Bridge: Read current snapshot after subscribing
  App->>App: After dom-ready, validate address and read current account credentials
  App->>Bridge: Confirm navigation/account generation unchanged, clear old credentials and inject new credentials and context
  Bridge->>Website: auth/theme/lang notification
  App->>Bridge: Actual theme change
  Bridge->>Website: Update data-theme in place, no reload
  App->>Bridge: Language change
  Bridge->>Website: Replace language route, retain embedded/theme
```

## Bridge v1

### 2026-09-15 Direct Switch Decision

- Change layers: presentation / validation / commit-effect / persistence; existing state ownership is unchanged.
- Page-level directories, components, functions, types, i18n, logs, test identifiers, and build entries uniformly use Rewards/rewards; local environment configuration changes to VITE_REWARDS_WEBVIEW_ORIGIN and does not read the old variable.
- The new partition is persist:pixcode-rewards, and the new context event is pixcode-rewards-context; window.pixcodeBridge and OAuth/JWT keys are unchanged.
- The old persist:pixcode-referrals partition is not migrated, read, or automatically cleaned up; old events are not subscribed to, old aliases are not exported, old paths are not compatible, and no redirect or fallback to the old page on switch failure is added. Existing illegal-configuration validation, security rejection, and ordinary Web no-bridge behavior are not migration fallbacks and continue to be retained.
- Website /invite, /invite/accept, /invite/unavailable, and /referrals/unavailable are actual invitation business, not part of the removed rewards homepage, and retain their original semantics; only the old /{cn|en}/referrals root page returns 404.
- Upgrade, claiming, marketing reporting, tasks/sessions, mobile replayable, and desktop continuous are all unchanged. User data/rewards remain server-owned, page display state belongs to Website, and login continuation belongs to the window Provider.

| Acceptance item | Setting/action                                                        | Assertion/evidence                                                                                                                                   |
| --------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| REW-13          | Construct and validate URLs for three environments, cn/en, light/dark | Only the exact rewards path; old paths, similar paths, and old configuration are rejected/not read, unit tests                                       |
| REW-14          | Dispatch new and old events separately after installing the bridge    | Old events do not update state and new events take effect; the partition uses only the new name, unit tests/desktop E2E                              |
| REW-15          | Open from login menu and marketing button                             | Gift + Refer a friend [Rewards]; rewards routing, authentication, language/theme, and single reporting are normal, real Electron E2E                 |
| REW-16          | Website ordinary/embedded new/old homepages and invitation pages      | New page 200, old homepage 404; invitation routes unchanged, Chinese/English light/dark at 390/900/1440px with no horizontal overflow, browser tests |

The above cases have been accepted by user decision; migration/old-version compatibility combinations are pruned, with no migration tests added. The original login/bridge isolation case IDs REF-01…12 are followed; initially added E2E remains pending, with the 2026-09-16 promotion decision below, and Docker is not used. The graph retains stable capability IDs and adds Rewards aliases and marketing-entry relationships; codegraph is unavailable, so two-layer static call checking is used without claiming a complete index scan.

window.pixcodeBridge provides getTheme/onThemeChange, getLang/onLangChange, and getAuthState/onAuthChange. Subscriptions return an unsubscribe function; reads return null when not yet ready. Theme is pixcode-light/pixcode-dark, and locale is zh-CN/en-US. AuthState is {status: ready|anonymous, provider: zai|account-provider|null, revision: number}, where ready means only that injection is complete, not that server signature verification succeeded. Events carry no token. Purchase-completion capability is prohibited from appearing on the invitation page.

Credential keys match the purchase page: the current channel's oauth:zai:access_token or oauth:account-provider:access_token, plus pixcodejwttoken. Old values are cleared on account switching and closing; before each injection and after asynchronous reads, the current URL, component lifecycle, and account generation are checked, and old results cannot write into a new page. No active invitation submission or automatic business retry on authentication failure is added.

## Impact Surface (Static Check)

| Layer          | Entry/shared implementation                             | Ownership/constraint                                                                                |
| -------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| must-inspect   | WorkspaceSidebar avatar menu, Root                      | Rewards opening is independent of Coding Plan inventory                                             |
| must-inspect   | Web shell, Rewards Provider                             | Reuses display controls, with authentication and callbacks separated                                |
| must-inspect   | Desktop will-attach-webview, preload, partition cleanup | Trusted pages limit bridge permissions without spreading to ordinary browsers                       |
| should-inspect | CodingPlanEmbeddedWebviewDialog                         | Purchase navigation, close, refresh, and callbacks retain original behavior                         |
| invariant-only | Mobile remote control, task flow                        | Runtime, queues, and workspace identity are unchanged                                               |
| evidence-only  | UI unit tests, Electron WebView E2E, website unit tests | Assert settings, actions, and results, without using static samples to represent server integration |

Codegraph is unavailable, so the above is source static checking rather than a complete call-graph scan; the semantic graph has added a Rewards node and purchase-shell display reuse and remote-control boundary relationships.

## Acceptance and Handoff

| Case   | Setting and action                                                                    | Assertion                                                                                                                                                         |
| ------ | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REF-01 | Build URLs for cn/en, three environments, light/dark                                  | Domain, exact path, and embedded/theme are correct                                                                                                                |
| REF-02 | Menu click, repeated open, close                                                      | Entry below Upgrade; independent container; original task unchanged                                                                                               |
| REF-03 | Bridge ready before/after, switch theme                                               | Snapshot is readable, notification occurs once, no page reload, unsubscribe is effective                                                                          |
| REF-04 | Switch language                                                                       | Route is replaced while retaining theme/embedded, without carrying a token                                                                                        |
| REF-05 | Inject/switch account/close/late async result                                         | Old values are cleared, only the current channel is retained, old injections do not take effect                                                                   |
| REF-06 | External domain, similar path, malicious URL                                          | No bridge/no credential injection                                                                                                                                 |
| REF-07 | Load failure, refresh, reopen                                                         | Recoverable, and old events do not mix into a new page                                                                                                            |
| REF-08 | Ordinary web page/mobile                                                              | No crash without a bridge; no App token is handed over                                                                                                            |
| REF-09 | Regress Coding Plan                                                                   | Original purchase bridge and completion refresh are unchanged                                                                                                     |
| REF-10 | Scroll invitation page in light/dark themes                                           | WebView left/right boundaries match the window; the page can scroll and top navigation position is unchanged                                                      |
| REF-11 | Banner / independent dialog issues navigate rewards                                   | Opens the existing invitation page, each confirm reports only once, and claiming is not triggered                                                                 |
| REF-12 | After unauthenticated navigation, login succeeds, is cancelled, fails, or is replaced | Continues only with the same ID and a ready user; after cancel/failure/replacement it does not jump because of another login; a Web external link opens only once |

2026-09-16 user-confirmed promotion: 3 Rewards E2E cases move to `packages/desktop/test/e2e/ui-shell/marketing/marketing-touch-rewards.test.ts` and enter the default spec scan, without using Docker. The standard promotion dry run does not support ui-shell, so marketing-domain manual migration is followed. Formal runs have the runner start an isolated web fixture before building and configure a random loopback origin, without depending on manually starting localhost:3000; the fixture implements only the web-side bridge consumption protocol and long-page scrolling and does not replace real Website business or visual acceptance. Earlier real Website integration evidence is retained, and real server signature verification, deployment, and reward issuance are outside these cases' scope.

Promotion verification: local macOS Electron `desktop-e2e-20260916-033102-475`, formal path, no MANUAL_REVIEW switch, no manual web-address override, passed 3/3 with runner exit 0. Fixture HTTP unit tests passed 16/16, as did root typecheck, desktop typecheck:e2e, lint (47 warnings / 0 errors), and architecture checks. No Docker admission or remote CI was run, and account races, security boundaries, and environment selection covered by unit tests are not claimed as new E2E.

## 2026-09-15 Verification Record

- Marketing rewards navigation increment: 113 tests in 8 unit-test files passed; 3 macOS Electron E2E cases passed, including Banner/independent dialog each confirming once, anonymous guided login/cancel with reporting carrying no Authorization, and the original embedded flow. Login-success continuation, user-readiness timing, cancel/failure/replacement, and single Web opening are covered by Provider unit tests, and real OAuth authorization was not executed. E2E exit cleanup had one timeout warning, and the corresponding process had exited when checked.

- macOS Electron actually embedded localhost:3000: the entry was below Upgrade, OAuth/JWT was injected with the other channel cleared, light/dark switching did not reload, Chinese/English round trips, refresh, and close/reopen passed; screenshots are in local E2E artifacts.
- Two existing Coding Plan account-provider and PixCode purchase-completion notification, close, and Provider refresh E2E cases passed, without executing real payment.
- 85 URL/bridge/window-navigation/startup-authentication and Coding Plan related unit tests and 18 desktop command and partition-cleanup unit tests passed; 3 website protocol unit tests and the production build passed.
- App typecheck, lint, and architecture checks passed; lint has pre-existing repository warnings. The graph has 4 pre-existing dangling edges with none added this time, and new source seeds were validated; the codegraph runtime index is unavailable.
- Not verified: real Windows/Linux devices, real mobile browsers, real invitation APIs, real token-expiry responses, and production/test environment website deployment. The website currently subscribes only to authentication-readiness state and does not claim the server has verified login or issued rewards.

## 2026-09-16 Request-Header Verification Record

- 22 tests in 6 related unit-test files passed in total: covering request scope, window identity isolation, redirect revocation, requests with no owning window, anonymous requests, discarding late account-switch results, re-reading JWT on refresh, and existing bridge/navigation behavior.
- 3 macOS Electron E2E cases passed, run identifier `desktop-e2e-20260916-024814-751`. Requests issued on initial load and refresh were actually observed, confirming common parameters and Authorization without Bearer; theme, language, close/reopen, marketing navigation, and anonymous cancel were also regressed. Tests record only request-header presence and output no credentials.
- Root `pnpm typecheck`, desktop `typecheck:e2e`, `pnpm lint` (47 warnings, 0 errors), and `pnpm architecture:check --changed` passed. Desktop modules are not yet included in managed architecture contracts, so this cannot be treated as complete boundary proof.
- Independent main/preload/renderer TypeScript configurations were additionally compared against HEAD: pre-existing configuration/type diagnostics remain, with no new file, error-code, and message combinations; that additional check is not claimed as passing.
- This round did not verify real server signature verification, production/test website deployment, Windows/Linux, or real mobile devices. Web business APIs are outside the request-header injection scope of the current exact page route; the bridge retains its original behavior.
