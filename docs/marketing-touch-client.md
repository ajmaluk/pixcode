# Marketing Touch Client Integration

## Banner Hover Bridge (2026-09-15)

The Banner iframe retains pointer-events:none, inert, non-focusable behavior and ignores in-package actions. App Banner is the sole hover owner: mouse enter/leave over the whole Banner sends `{type:"hover",instanceId,hovered:boolean}` through existing `pixcode-cloud-hero-v1`; it sends no coordinates, clicks, or business events and does not change server delivery fields.

```text
Mouse enter/leave → App Banner hovered → send hover after ready → resource package animation
pending / blur / page hidden / touch → hovered=false → restore
Whole-block click / close → original Controller → original confirm/cancel reporting
```

No hover sends before iframe ready; after ready it synchronizes the current value. Reduced motion sends false; resource removal follows destroy, URL replacement creates new state, and old instances cannot affect new instances. The resource end validates parent/channel/instanceId/boolean, and hover updates only motion effects without rerendering benefits. Old ZIPs ignore new messages and need new ZIP versions to respond to hover in App. Hero keeps native interaction, image/video are unaffected; Web fallback sends no iframe messages, touch does not trigger hover, and task/remote paths are unchanged.

Acceptance extension MTC-BUNDLE: real mouse enter/leave receives hover, click/close still report once each, and the iframe still receives no pointers; unit tests add pending, blur, hidden, touch, ready, and reduced-motion; resource browser checks real transforms and restoration.

Status: client implementation is complete and macOS App E2E with a local isolated API has passed; real server/official-version safety validation and other-platform integration remain pending acceptance. The server follows marketing_touch_design.md; this document fixes client semantics and replaces the old manual-claim Banner preview polling constraint. See cloud-content-dialog.md for the public display contract.

## Contracts and Responsibilities

### Claim Results No Longer Use Toasts (2026-09-14)

`claim_pixcode_plan` success or failure shows no toast. Success follows server `success_popup` (no extra prompt when unconfigured); failure, safety-validation cancellation, and uncertain results follow the existing failure dialog. The Provider's extra success toast is deleted, with no new state/timer and no changes to server protocol, benefit refresh, polling, or confirm/cancel reporting. Toasts for non-claim actions such as copy success and navigation remain, with shared desktop and Web behavior.

```text
Claim result → Controller → success: success_popup (if any)
                     └→ failure/uncertain: failure dialog
                     Neither path additionally triggers a toast
```

Regression: Provider success and post-refresh failure both have no toast; MTC-03/04/06/08 and MTC-FAIL observe toast DOM during the real claim-to-result dialog period, confirming no success/failure toast while retaining original dialog and reporting assertions.

Verification: real Electron first reproduced an `Action succeeded` toast on the success path (`desktop-e2e-20260914-092917-468`), with no toast on the failure path; after removal, `desktop-e2e-20260914-093051-737` passes both items (11 seconds, runner exit 0). Related unit tests 35/35, typecheck, typecheck:e2e, lint (46 existing warnings / 0 errors), and architecture (0 violations) pass. Real production APIs, Windows/Linux, and mobile real devices were not verified.

### Server Protocol Alignment (2026-09-12)

Per user-provided `marketing_touch_design.md` §7.3.1, marketing Banner background and Popup hero accept only `image / video / bundle`. Unagreed `lottie`, `lottie.dark`, and playback-parameter integration is withdrawn, without treating client-custom fields as server capabilities. The existing generic Lottie player remains but does not integrate marketing delivery. Unsupported visual types follow existing single-delivery rejection rules without affecting other valid deliveries in the same batch; polling, resource caching, closing, and reporting are unchanged. Prior Lottie mock tests proved only a custom client path, not server support.

Alignment regression: related unit tests 74/74; local macOS Electron formal cases MTC-BUNDLE / MTC-RICH 2/2 (7.5 seconds), covering existing resource packages, theme/data/reporting, rich text, and video Banner. Typecheck, lint (45 existing warnings / 0 errors), and architecture pass. Other operating systems, mobile real devices, and real servers were not reverified; historical coverage conclusions are unchanged.

### Claim Failure Prompts (2026-09-11)

The `msg` in `POST /api/v1/pixcode-plan/billing/claim` failure responses is not displayed; only `data.message` (server-translated) is used as plain text, retaining line breaks without interpreting HTML/Markdown. When message is missing, non-string, or whitespace-only, the App uses localized generic failure copy and no longer derives dates and copy from error codes such as 1005. The claim API accepts numeric and numeric-string codes, missing code still fails, and success still requires code=0 with data.plan present; other API unpacking is unchanged.

The Controller is the sole error-state source and carries the error's action; only claim_pixcode_plan failure prompts change from toast to Dialog. The dialog has no visible title and no Hero/close X; content is existing Alert + InfoIcon + AlertDescription, with "Got it" right-aligned below. A screen-reader hidden title is retained, and long copy can wrap and scroll. Alert reuses only semantics and icon-text layout, removing background, border, and padding without forming a second visible container; the outer Dialog is unchanged. No inner-container style regression: component unit tests pass, App MTC-01/07/08 and MTC-FAIL pass 2/2 (`desktop-e2e-20260911-153048-039`), with actual light/dark CSS both transparent background, 0 border, and 0 padding. Light/dark themes and narrow screens are supported. Overlay/Esc/Got it only clears the error, without retrying claim or extra confirm/cancel. When an existing marketing dialog's claim fails, the original dialog temporarily hides and restores after the prompt closes; other action errors continue as toasts.

```text
claim response → service reads data.message → Controller error + action
                                   → pending=false → failure Dialog
Got it/Esc/overlay → clearError → original delivery/polling logic (no automatic claim)
```

MTC-FAIL: service unit tests cover string/numeric codes, msg ignored, and message as-is/missing/blank/illegal values; components cover Info Alert, no visible title, plain text, and close without retry; Controller covers pending close-out and error clearing producing no reporting; App E2E runs real Banner → safety validation → claim failure → dialog → Got it, verifying service copy, light/dark/narrow screens, claim counts, and no confirm/cancel, retaining style screenshots. Desktop/Web share components with the same Host service mapping; session continuous/replayable boundaries do not change.

Verification: 142 related unit tests pass; macOS App MTC-01/07/08 and MTC-FAIL pass 2/2, run record `desktop-e2e-20260911-150225-383`. The isolated service returns real-format failure responses, verifying service copy/blank fallback, light/dark 358px narrow layout, close without retry, and no added reporting; screenshots wait for entry animations to end. Lint has 0 errors and architecture 0 violations. Whole-repo/E2E type checks remain blocked by existing modelProviderService, Root RefreshCw, Provider id, and marketing-touch-entitlement old account/settings field errors. Real production claim/safety validation, Windows/Linux, and mobile real devices were not verified; screenshots use test-environment English button labels.

### VisualBody and Formatted Copy (2026-09-11)

Banner background and popup hero share VisualBody: image / video / bundle. Video (MP4) follows prepareMarketingHero download, digest validation, playable preload, and fallback without building another cache or state source. Banner is fixed at 96px, video is muted looping without controls and does not intercept whole-image button clicks; it pauses when the page is hidden or reduced motion is enabled, and playback failure shows fallback. Hero original video controls are unchanged, and ZIP still displays only after ready.

```text
GET → VisualBody validation → prepareMarketingHero → Controller current delivery → Banner/Hero
Text format/content → adapt (retain formatting) → shared safe rendering → title/description/buttons
```

Plaintext displays as-is; markdown supports paragraphs, headings, emphasis, lists, quotes, code, links, and tables; HTML embedded in Markdown displays as text, and HTML format is used when HTML is needed. HTML and Markdown output both rebuild through the same safe tag/attribute rules, retaining existing class/style rules without executing scripts or loading embedded images. Titles and buttons use inline mode (block tags convert to spans), links show text only without nested interaction; description http(s) links still use platform callbacks. Old public Dialog string title/label compatibility remains, and the Marketing adapter provides UI-only formattedTitle/formattedLabel without adding server fields. Text emphasis inherits button foreground color without breaking primary-button contrast. Button actions, seq, and reporting are unchanged. Desktop/Web share components without changing Host, remote control, or session message semantics.

Acceptance: protocol accepts video and resource-failure fallback; components verify Markdown/HTML safe layout, title/button formatting retention, and clicks; MTC-RICH E2E verifies real App rich-text display, close reporting, and video Banner.

Verification: 117 related unit tests pass; macOS App MTC-01/07/08 and MTC-RICH pass 2/2, run record `desktop-e2e-20260911-123103-540`. It checks real MP4 decoding/looping/muting/no controls, 96px height, rich-text light/dark/358px narrow screens, and cancel/confirm reporting. The first test WebM was rejected by asset validation and changed to in-protocol MP4; a static single-frame test video could not loop and passed after multi-frame recording, without relaxing product validation. Lint has 0 errors and architecture 0 violations. Whole-repo and E2E type checks remain blocked by existing modelProviderService, Root RefreshCw, Provider id, and marketing-touch-entitlement old account/settings fields. Windows/Linux, mobile real devices, and real production services were not verified; sync, polling, and reporting state ownership were not modified.

### Dialog Button Themes

Dialog content buttons always show text only and do not automatically add share, copy-success check, or other icons by action. Copy-success text feedback, repeated clicks, disabled state, and confirm/cancel reporting are unchanged; the top-right close X is unaffected. Components and MTA-01 E2E cover no SVG before/after copying.

Standalone popup and success_popup buttons[].theme support variant/class/style. Variant is default/outline/secondary/ghost/destructive/warning/link; omitted and empty string equal default. Omitted or null theme likewise uses default and no longer derives secondary from the close action. Class/style are optional strings (each at most 512 characters); class merges through existing cn without a class-name allow-list, and only App-compiled Tailwind classes take effect without running a remote Tailwind compiler. Style reuses cloudDescriptionStyle property and value validation, allowing existing properties such as color, text, and limited spacing while forbidding resource URLs, fixed positioning, !important, etc.; final inline style overrides class, and class overrides base layout and variant. Banner ignores theme (including unknown variants), with close/loading styles unchanged. The dialog top-right X, overlay, and Esc are not part of buttons[] and keep behavior and styles unchanged. Text nodes retain only format/content; old text.style is discarded as an unknown field without rejecting historical deliveries. Class/style in HTML text content continue through original parsing and are unaffected.

```text
Delivery → popup/success_popup theme validation → adapt → shared Button
     → banner theme ignored
Click → original-action Controller → original confirm/cancel reporting
```

MTC-THEME: protocol covers seven variants, defaults, lengths, old-field discarding, and Banner ignoring; components cover class/style priority, dangerous-style filtering, and clicks; MTC-HTML E2E simultaneously verifies button themes, light/dark/narrow screens, and cancel reporting. Desktop and Web share components without modifying service processes or remote-sync boundaries.

2026-09-11 verification: 83 related unit tests pass, isolated MTC-01/07/08 and MTC-HTML macOS App E2E pass 2/2; lint has 0 errors and architecture checks pass. Full delivery regression passes 9/fails 5, with the first failure an existing model Provider navigation timeout and leftover dialogs interfering with later cases; direct WDIO grep isolating theme cases passes. Whole-repo and E2E type checks remain blocked by post-rebase Provider old API/fields and Root RefreshCw import issues, without expanding fixes this round. Windows/Linux and mobile real devices were not verified; narrow screens were desktop-internal layout verification.

2026-09-12 follow-up fix ([E2E implementation record](testing/marketing-touch-e2e-implementation.md)): migrated to `providerSettingsService.refresh("marketing-plan-claim")` while retaining best-effort benefit refresh, fixed `providerId` navigation matching and Root error-state icon imports, and type checks pass again. Interactive bundle dialogs initially focus the parent close button to avoid iframes swallowing the first Esc; users can still actively enter Hero. On Host exit, cloud resource services providing only `disposeAllAndWait` are recognized, waiting for leases and this Host's cache directory release; synchronous exit paths only start best-effort cleanup without treating it as waited completion. Current new regressions remain pending, with complete coverage and platform gaps following the implementation record and no claim of reaching 95%.

### Refresh After Task Completion (2026-09-18)

When a mounted workspace observes a session entering `completedSuccess` from a non-completed state, it refetches `GET /api/v1/marketing/touch` once, updating Banner and Popup candidates together. It does not depend on system-notification switches. First historical snapshots, baselines after workspace switch/reconnect, repeated completed states, failures, and manual interruptions do not trigger. Multiple tasks completing in the same batch trigger only once; in-flight requests continue merging through the window-unique poller into one subsequent query. Hidden pages send no requests and reuse existing refresh on becoming visible again. Popup display remains constrained by existing occlusion and deduplication rules.

```text
CLI task owner → sessions-index read-only projection → workspace hook observes successful-completion edge
  → window Marketing Touch poller → query → Banner/Popup candidates and existing display gates
Desktop continuous / mobile replayable: reuse original transport without adding message recovery or task-state owners
```

The workspace hook reuses registry subscriptions by endpoint + workspaceIdentity (local fallback workspacePath), storing only previous observed values; it does not subscribe before RPC is ready, clears observation baselines while non-live, and releases references on unmount. Acceptance MTC-TASK-COMPLETE: successful-completion refresh, no historical refresh, no failure/interruption refresh, repeated deduplication, completion after rerun, batch-completion merging, disconnect-recovery baseline, remote identity and cleanup, and hidden/in-flight scheduling.

### Bottom-Left and Highspeed Share Card Shared-Slot Priority (2026-09-20)

The "Claim tokens" marketing Banner at the bottom of the bottom-left sidebar and the Highspeed share card (global notification `highspeed-share`) fold into the **same display slot**; when both hit simultaneously, the **Claim tokens Banner takes priority on top**; only after the Banner disappears or closes does the same slot show the Highspeed share card. Arbitration is performed by read-only projection component `SidebarBottomActivity`: it reads both stores' visibility and renders one, without copying state or adding timers. Banner "visible" reuses the sole predicate `isMarketingBannerRenderable` (`banner && resource_position === "banner" && (image || bannerHero)`, still visible during claim `pending`). See [Highspeed card spec §9.5](highspeed/highspeed-card-spec.md) for complete timing and ownership.

```text
banner visible → render Claim tokens Banner (over Highspeed)
banner disappears/closes/pending ends with no delivery → same slot renders Highspeed share card (if still within 24h window)
```

### Startup Request Sequence seq

`GET /api/v1/marketing/touch?seq=0`: the first actual request uses 0, then increments sequentially. The sequence is held in-process by the Marketing Touch service module and shared across multiple service instances; component remounts and workspace, account, and language switches do not reset it. It is not persisted, and service-process restarts start from 0. Each Desktop window Host and standalone Web service process counts separately; mobile requests through existing service entries reuse that service process's sequence without new cross-end sync. Sequence numbers allocate after credential/device/language validation passes and just before HTTP calls; network failures and response-parse failures also consume sequence numbers, and concurrent requests do not duplicate. Unsent requests, paused polling, and POST actions consume no sequence. It serves only server-log location and does not change delivery judgment, polling periods, deduplication, or reporting semantics. This agreement overrides the server document's prior description starting from 1.

```text
Process start(0) → request validation → GET seq=0 → GET seq=1 → ...
                         Failures also increment; service-instance rebuild does not reset to zero
```

Acceptance: service tests cover first, sequential/concurrent, failure, validation rejection, login and language changes, service-instance rebuild, new-process module initialization, and actions not counting. This round does not modify UI interaction and reuses existing display E2E.

### Banner Border and Corner Radius (updated 2026-09-11)

Verification: 11 unit tests and 14 macOS App E2E pass (`desktop-e2e-20260911092935856-p13324-22f4d65aa5e1e68e`); runtime computed styles confirm button 96px, iframe 94px, border 1px, corner radius 12px, with screenshots confirming clipping. Typecheck, E2E types, and architecture pass; Lint has 0 errors/46 existing warnings. Display-layer-only change, without separately running Windows/Linux/mobile real devices.

The latest visual requirements override the historical no-border and proportional-height agreements below: whole-image buttons for image, ZIP, and fallback uniformly use `h-24 border border-border rounded-xl overflow-hidden` (fixed 96px including border, 1px theme border, 12px corner-radius clipping), with adaptive width and no added background or shadow. Images fill with object-cover, ZIP viewports fill the 94px-high content area without calculating height by 236:100; packages should respond to variable width and fixed height. Close/loading remain sibling overlays retaining ghost/rounded-full, original positions, and keyboard focus rings. Desktop and mobile Web and light/dark themes use the same component without changing ready/cache/action/reporting state. MTC-03 and MTC-BUNDLE check fixed height, computed border, corner radius, overflow, and corner hit areas, retaining existing click/close/loading/reporting regressions.

### Banner ZIP Resource Packages

`banner.background` supports `image | bundle` (not video/lottie). Bundle shares `{type:"bundle",bundle:{bundle:{src,sha256},entry:"index.html",fallback?:{src,sha256}},args?:{...}}` with Popup hero. Old image deliveries remain compatible; Banner button rules and success_popup are unchanged. ZIP uses existing host authorization, SHA-256 validation, safe extraction, and lease/cache without new download entries.

Background example (URL/hash are placeholders, replaced with actual resources and SHA-256 at publishing):

```json
{
  "type": "bundle",
  "bundle": {
    "bundle": {
      "src": "https://cdn.example.com/weekend-banner.zip",
      "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    },
    "entry": "index.html",
    "fallback": {
      "src": "https://cdn.example.com/weekend-banner.png",
      "sha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    }
  },
  "args": { "planName": "Weekend Build", "amountValue": "300,000,000", "amountUnit": "Tokens" }
}
```

```text
GET -> shared Schema -> resource authorization -> prepareMarketingHero(background)
                                      -> ZIP lease -> isolated iframe -> init(args/theme/locale)
                                                                   -> ready -> Banner display
                                                                   -> error/5s -> fallback / hide
App whole-image button/close -> original Controller -> safety validation/claim -> confirm/cancel
```

Banner bundle display ratio is 236:100, with width adapting to the sidebar; in-package visuals should respond to this viewport. The outer layer has no card background/border/corner radius/shadow, the iframe is transparent, non-focusable, and receives no pointers; the App whole-image button receives clicks and keyboard input, with close and loading overlaying it. Packages handle only visuals and autonomous animation; in-package action messages execute no business and provide no independent in-package click/drag interaction. It continues using `pixcode-cloud-hero-v1` init/theme/visibility/destroy/ready/error messages; args pass through existing plan-display mapping into data, original args fields are retained, and no credentials are carried. Resize does not change the fixed ratio.

The Controller remains the sole delivery/action owner; components hold only iframe readiness state. After download and extraction, the iframe mounts offscreen-clipped and does not display or enable controls before ready; errors use validated decoded fallback, otherwise hide without reporting. Replacement/withdrawal/close/identity switches discard late resources by existing generation and release leases, with success_popup resources and Banner resources held separately and released together. Identical deliveries do not remount, resources reuse existing cache, and no campaign deduplication is added. Web does not request Desktop loopback and shows only fallback; without fallback it hides. Shared components cover themes/languages/narrow screens, with task continuous/replayable and remote attachments unchanged.

Acceptance: MTC-BUNDLE unit tests cover Schema, authorization, data mapping/lease, ready/forged messages/errors/timeouts, remounting, pending controls, and ignoring in-package actions; App E2E uses a real ZIP to verify post-ready display, ratio, data, themes, click/close reporting, and same-SHA cache reuse. Original image E2E is retained, and unverified platforms must be listed in completion records.

2026-09-11 verification: 91 related unit tests and 14 macOS App E2E pass (run `desktop-e2e-20260911091948588-p91654-49a47f54650b1782`); typecheck, E2E typecheck, architecture, and diff checks pass, with Lint 0 errors/46 existing warnings. The first E2E run failed because prior navigation remained on the settings page without returning to the workspace; the second failed extracting visible text during ticket entry animation and passed after changing to precise DOM data and animation close-out separately verified. Runtime screenshots confirm real sidebar iframe rendering; the reused original 4:3 Hero serves only as a path fixture and is cropped at 236:100, not as a formal Banner design resource. No new Banner ZIP was published, server delivery was not modified, and no real plan was claimed; Windows/Linux/mobile real devices were not verified, with Web fallback covered by unit tests.

New actions are in the [navigate and copy_text protocol proposal](marketing-touch-actions.md): the client integrates settings sections, plugin management/marketplace and detail navigation, and plain-text copying, without new tasks or model switching. Navigation closes content and reports confirm after target-component confirmation; successful copying retains content, each real copy reports confirm, and subsequently closing Banner/standalone Popup still reports cancel. Neither triggers success_popup.

HTML descriptions support class without class-name allow-list filtering and inline style after property and value validation; see [HTML Styling](cloud-content-html-styling.md) for complete rules. Only packaged Tailwind CSS takes effect, outer description.style is unchanged, server content must be trusted, and arbitrary-class layout isolation is not promised.

Upgrade purchasing uses `{"type":"navigate","args":{"page":"upgrade"}}`; Desktop only reuses the existing embedded official-site purchase page and sidebar provider selection without accepting plan or automatic-payment parameters. While waiting for page ready, the marketing dialog hides; failure/cancel/timeout restores content without confirm reporting; after page ready it reports confirm once, meaning opening succeeded rather than purchase succeeded. Login and payment continue through the original purchase page.

2026-09-11 new-action acceptance: 86 related unit tests, 11 macOS isolated App E2E, and type/E2E type/architecture/format checks pass; Lint has 0 errors/46 existing warnings. See the action proposal's verification record for detailed runs and uncovered platforms. Server delivery and statistics integration are not part of completed claims.

Close controls use `ghost + rounded-full`, transparent by default with existing hover styles on hover; loading likewise has no background, avoiding base-color appearance during state switches. Neither adds `bg-card`. This is a display-layer-only fix reusing the same component across themes/desktop/mobile without changing action or reporting state. MTC-03/04 simultaneously verify close and loading transparent computed styles.

2026-09-11 verification: background assertions failed before the change; after it, 16 unit tests and 5 macOS delivery E2E pass, with runtime close/loading backgrounds both rgba(0, 0, 0, 0). Typecheck, E2E typecheck, and architecture pass; Lint has 0 errors/46 existing warnings. Windows/Linux/mobile and dual-theme visual acceptance were not separately run.

### Banner Protocol Naming Migration

Per the new server document, resource positions unify as `resource_position: "banner"` and the content field is `banner`; the old `card` protocol is no longer accepted. Component files, public types, Controller state/actions, test files, and testids synchronously use Banner/banner. Unknown old resource positions reject independently without affecting valid Popups.

This round migrates names only, retaining pure-image, empty button copy, close/loading, resource validation, success dialogs, polling, and reporting semantics; it does not expand Banner background types. The Controller remains the sole state owner, desktop and mobile reuse the same path, and task continuous/replayable boundaries do not change. HTTP fixtures update to Banner; the existing three delivery JSON versions are all standalone Popups without old fields and need no changes. Hero HTML/ZIP bytes and hashes are unchanged. Generic Card style tokens and benefit-card naming are outside this migration.

```text
GET banner -> Schema -> Service resource authorization -> Controller -> MarketingBanner
                                                    -> success_popup / report
Old card -> independent rejection; Popup in same response retained
```

Acceptance: new Banner + Popup parse simultaneously; old card rejects; empty-copy click/close, 30-second redelivery, and confirm/cancel App E2E remain passing.

This round's verification: before migration, 5 new-protocol assertions failed; after migration, 45 unit tests across 8 files and 5 macOS delivery E2E pass, with typecheck, E2E typecheck, and architecture passing and Lint 0 errors/46 existing warnings. Three Hero ZIP hashes are unchanged. Extra benefit E2E did not pass: the shared fixture withdrew Popup during merged runs; rerun separately per documentation, Popup steps pass but the settings page lacks the Start connection-method option (`selectAccountProviderPlan`), and that case's executable code matches pre-migration, with the cause pending separate investigation. Online delivery, real safety validation, and Windows/Linux/mobile real devices were not verified; the extra benefit case is not marked passing.

Text `style` is optional metadata: omitted, `null`, or object are all valid; omitted/null uses client default styles, and objects still do not inject directly into DOM. This rule applies uniformly to Banner buttons, Popup titles/descriptions/buttons, and success_popup; it does not relax business-parameter validation such as action.args.plan_id.

`style:null` regression: 1 test failed before the change and 14 related unit tests pass after; 3 macOS App E2E using null-style fixtures pass (run `desktop-e2e-20260910104035687-p56768-d8445a96ab6405e9`). Type/E2E type/architecture checks pass, with Lint 0 errors and 46 existing warnings; no other-platform real-device verification was added.

GET /api/v1/marketing/touch returns data.server_time, language, and deliveries; each uses the banner or popup field by resource_position without content wrapping. POST /api/v1/marketing/touch/action sends only campaign_id and action_type(confirm/cancel). Both APIs carry X-Device-Mid, X-Client-Language, X-PixCode-App-Version, and optional Authorization.

Banner is the bottom-left image or ZIP display position. Buttons have at most one close and one non-close; close reuses the top-right X, ordinary actions bind the whole image, and there is no banner.action. Unknown layout/action, multiple ordinary actions, and Banner types other than image/bundle reject independently without affecting the other resource position. Popup Hero may be empty; it supports image/video/bundle, with no server lottie for now. Text uses existing plaintext/html/markdown rendering capabilities (Banner button empty format counts as plaintext; markdown temporarily displays as original text), ignoring remote style. Button text extracts safe plain text for labels.

Banner is an API resource-position name and does not imply client card appearance. Image outer layers add no border, background, corner-radius clipping, or shadow, with transparent areas showing the page directly; images keep original aspect ratios. Top-right close/loading controls keep existing styles and positions, and whole-image buttons retain keyboard focus-visible prompts. Desktop and mobile Web and all themes use the same rule; this pure display-layer adjustment does not change polling, resource preparation, action, or reporting state. MTC-03 adds no-card-decoration component assertions and App computed-style verification.

Banner button copy may be empty (including whitespace and HTML extracting to empty); a close action shows X and a non-close action enables whole-image clicking, without using copy truthiness to judge action existence. ConnectedBanner derives hasAction/hasClose from actions and uses localized common.open/common.close for empty labels only as aria-label/image alt text, without adding visible copy. Without corresponding actions, whole-image remains disabled/X hidden; during pending, whole-image remains disabled with loading replacing X. MTC-04/08 add empty-copy click, close, and reporting verification, with other delivery/remote state semantics unchanged.

Banner button `text.format` additionally allows empty string `""`, with the shared Schema uniformly normalizing it to `plaintext` regardless of content emptiness; deliveries are not rejected for this. This rule applies only to `banner.buttons`; standalone Popup and success_popup titles, descriptions, and buttons still require plaintext/html/markdown, and unknown formats and missing/null formats still reject. The original parse→resource preparation→display/action reporting path is retained without changing state owners or desktop/mobile paths. MTC-01 unit tests verify scope and illegal values, and MTC-03/04/08 HTTP fixtures use empty format and empty content to verify whole-image actions, close, loading, and reporting.

Empty-format regression (2026-09-11): 2 tests failed before the change; after it, 54 protocol unit tests and 13 macOS delivery E2E pass. When a real GET returns two empty formats, corrected parsing yields deliveries=1/rejectedCount=0; this does not mean online claiming was verified. Typecheck, E2E typecheck, and architecture pass, with Lint 0 errors/46 existing warnings. Windows/Linux/mobile real devices were not separately run, and Hero ZIP is unchanged.

Empty-copy regression (2026-09-10): component assertions failed before the change; after it, 16 related unit tests and 5 macOS App E2E pass. The HTTP fixture's Banner action/close copy are both empty, verifying X visibility, pure image with no added text, and click/loading/success and close reporting; types, E2E types, and architecture pass, with Lint 0 errors/46 existing warnings. Windows/Linux/mobile real devices were not separately run, and Hero ZIP is unchanged.

Pure-image style verification (2026-09-10): component tests reproduced border-assertion failure before the change; after it, 14 related unit tests and 5 macOS App delivery E2E pass. Browser computed styles confirm 0px on all sides, transparent background, 0px corner radius, and shadow none; types, E2E types, and architecture pass, with Lint 0 errors/46 existing warnings. Dual-theme/mobile/Windows/Linux visual acceptance was not separately executed; cases remain pending.

Service DTOs are separate from CloudContentPayload; the adapter creates internal button IDs/instance revisions, and content-change identifiers do not serve as delivery batches. hero.args provides display data through explicit mapping without carrying credentials or triggering host business. All URLs/hashes validate before use.

```text
Touch Service -> App Shell Controller -> Banner / Popup queue -> CloudContentDialog
                       |                    |
                       |                    -> Asset Service -> verify -> decode/extract -> ready
                       -> registered action -> safety validation -> claim -> confirm report
                                                           -> success_popup
```

Service handles HTTP/credentials/file IO; the stable Shell Controller is the sole owner of window display state and polling. Workspace switches do not start another delivery instance; remote workspaces use local App capabilities. Main/relay/Agent own no marketing business state. Shared components and mobile layouts are reused; desktop-continuous/web-remote-replayable task message paths remain isolated. Resource leases are not task owner leases.

## Resource and Action Timing

Banner images display after download, SHA-256 validation, and decoding; failure hides them. Popups prepare resources before opening; main-resource failure prepares fallback, and without fallback degrades to body text and close. Video downloads and validates completely; ZIP obtains a controlled entry after safe extraction, with post-mount ready-handshake timeout degrading. ZIP size declaration is optional, while actual bytes/expanded volume always have caps and forged sizes are forbidden. Existing ZIP 8MiB and expanded 32MiB limits apply. Trusted sources are host-configured; arbitrary addresses or redirect bypasses are not accepted. Web does not use Desktop loopback, and bundles without safe hosting use fallback only.

After receiving a Banner, success_popup prepares in the background without pre-executing business actions. Resources reuse by hash; cancellation/identity switches/unmounts release references, and late results do not reopen content.

```text
ready -> login -> verifying -> submitting -> success-preparing -> result
                    |              |
                    -> cancelled   -> failed / uncertain
                           |               |
                           -> ready        -> reconcile or explicit feedback
```

During validation/submission/result waiting, images do not change and no overlay appears; the top-right X becomes loading; synchronous locks prevent repeated clicks and provide localized aria-live copy. The safety-validation interaction entry remains available. Cancellation or explicitly retryable failure restores X. Requests fix Campaign/action/success_popup snapshots; background polling cannot replace the Banner being operated. Claim success immediately determines facts, with benefit/provider refresh parallel and best effort without reversing success. Timeouts do not automatically resend write requests; without query/idempotency capability, explicit result-pending feedback is given. All waits have time limits. Without success_popup, local success feedback is used.

## Polling and Display

Environment frequency restoration: formal builds with `PIXCODE_ENV=production` use a normal polling interval of 10 minutes; test or development builds use 30 seconds. Random jitter is removed, retaining failure backoff and event immediate refresh. Old ManualClaimPlanBanner/ResultDialog and their dedicated helper logic and tests are deleted; model-selection guidance in use by the input box, shared failure copy, Hero HTML/ZIP, and test fixtures remain.

```text
query complete -> production build + production env ? 600s : 30s -> next query
hidden -> stop timing; foreground recovery/success events -> merge into one immediate query
```

This round's verification: 32 related unit tests and 3 macOS App E2E pass; automatic query logs at 18:54:29.865 and 18:54:59.873 are about 30 seconds apart. All four environment combinations for formal 600 seconds and test/development 30 seconds are precisely verified by fake timers. Typecheck, typecheck:e2e, and architecture pass, with Lint 0 errors/46 existing warnings. Windows/Linux/mobile real devices were not separately run; old code is recoverable from Git history and Hero ZIP hashes are unchanged.

A unique poller replaces Banner Billing Preview timed requests. Startup/visibility recovery/identity changes/language changes/network recovery/business success trigger refresh; identical in-flight requests merge, with setTimeout scheduling after completion. Formal builds with production environment use 10 minutes and test/development 30 seconds, without random jitter, with failure exponential backoff capped at 10 minutes; hidden pauses and recovery requests immediately. Successful empty arrays clear candidates, failures briefly retain the last valid Banner (at most 10 minutes) without treating network failure as an empty snapshot. Identity generations invalidate old responses, and account switches clear current operation views.

Standalone Popups open automatically after resources are ready, the page is visible, and no modal/safety-validation overlay exists. Result dialogs take priority over pending standalone Popups; withdrawn waiting Popups cancel; opened content remains fixed until close without changing with polling. The same Popup does not queue repeatedly while displaying, and after close a subsequent GET delivery may open it again. Closing a Popup does not affect Banner.

The server is the sole delivery-eligibility owner; the client saves no per-campaign_id processed/shown/reported sets and uses no broadcast claim or processed events to suppress other windows. Each window displays from its own latest GET; identical IDs and identical content may display again on subsequent delivery without new IDs or batch fields. campaign_id only associates current delivery with operation reporting and is not a client historical blacklist.

```text
GET -> resources ready -> display -> click success/close -> hide current instance and report
                                            | discard in-flight responses before operation completion
Next GET -> server still delivers same ID -> resources ready -> display again
           -> server does not deliver      -> do not display
```

Only the Controller's current pending anti-repeat-click, dialog mutual exclusion, and generation late-response protection remain. At operation completion, old queries/resource preparations invalidate and old deferred Banners release, preventing pre-operation snapshots from restoring just-hidden content; new requests are unrestricted by historical operations. After success, refresh triggers at current-operation close-out without automatically resending claim requests. Redisplay and reoperation after close/success require reporting again and cannot swallow events by Campaign.

## Reporting

User closing Banner/standalone Popup -> cancel for the owning original campaign_id; explicit business success or host-accepted external links -> confirm. Closing success results again does not repeat cancel; safety-validation cancellation, explicit business failure, polling withdrawal, and downloads report no confirm. No online show event exists for now. One local operation produces one event, closing out UI before asynchronous reporting; the server has no idempotency and uncertain-result POSTs do not retry. Reporting failure logs without blocking close; old-account events cannot send with new credentials.

### Server Delivery Authority Regression (2026-09-10)

- 4 regression unit tests failed before the change; after it, Controller/Poller/Adapter/Resources total 24 passing, covering same-ID Banner redisplay and reporting after success/close, Popup redisplay, no current-dialog stacking, and discarding pre-operation query/resource/deferred snapshots.
- 5 macOS App delivery E2E pass (`desktop-e2e-20260910111749436-p19940-a7dcfa2d853c65d5`); the fixture decides withdrawal/redelivery server-side with the same ID, verifying two automatic 30-second waits without bypassing client filtering by changing IDs. Query completion records at 19:19:20.278 and 19:19:50.286 are about 30 seconds apart; standalone Popup redelivery is accelerated and verified by online events.
- 1 shared-fixture post-claim benefit/model-connection E2E passes, confirming this round's server-fixture adjustments did not break adjacent flows.
- `typecheck`, `typecheck:e2e`, and architecture pass, with Lint 0 errors/46 existing warnings. Controller/Provider production code net-deletes 87 lines; Hero ZIP is unchanged. Tests remain manual-review/pending and do not represent online claiming/real safety validation, multi-window, or Windows/Linux/mobile real-device acceptance.

## Implementation and Acceptance

P0 spec/fixture -> P1 DTO/service/adapter -> P2 assets -> P3 controller/poll -> P4 Banner/actions -> P5 popup/report -> P6 E2E/migration.

| Case   | Scenarios and assertions                                                                                    | Verification layer |
| ------ | ----------------------------------------------------------------------------------------------------------- | ------------------ |
| MTC-01 | Two resource positions parse independently; bad Banner does not affect Popup; unknown action/layout rejects | unit               |
| MTC-02 | GET/POST required headers and original IDs; account switches reject late reporting; POST does not retry     | service            |
| MTC-03 | Banner hides before validation decoding; hash errors reject; identical hashes reuse cache                   | integration/E2E    |
| MTC-04 | Rapid repeated clicks claim only once; X->loading; safety-validation cancellation recovers                  | unit/E2E           |
| MTC-05 | Polling content changes during pending do not replace action snapshots; late responses isolate              | unit/E2E           |
| MTC-06 | Success facts are not reversed by refresh failure; preload/failure degradation/no result dialog             | unit/E2E           |
| MTC-07 | Standalone Popups do not stack; same-ID redelivery after close can open; candidate withdrawal cancels       | unit/E2E           |
| MTC-08 | Close cancel, success confirm, result close does not rereport; failure does not block                       | unit/E2E           |
| MTC-09 | Hidden pause/recovery, serial execution, failure backoff, empty arrays, language/identity generations       | unit               |
| MTC-10 | No cross-window history intercepts delivery; narrow screens/themes/keyboard; Web bundle degradation         | integration/E2E    |
| MTC-11 | Same-ID Banner redelivery after close/success can display and report; old responses cannot revive instances | unit/E2E           |

Fixtures use local controlled endpoints, real ZIP/hashes, and request ledgers without claiming online plans. Architecture:check, typecheck, lint, related unit tests, and App E2E are required; unrun platforms/paths explicitly leave gaps. Tests and completion status are backfilled separately without citing old mock tests as formal integration passes.

Impact scan: must-inspect WorkspaceSidebar/ManualClaimPlanBanner/CloudContentDialog/CloudContentService/service registration; should-inspect login and safety validation and benefit refresh; invariant-only task runtime/remote replay. Codegraph tooling is unavailable, so precise caller searches verify two-layer paths. The feature graph adds marketing-touch capability, shell controller, query/report service, and unchanged task message-flow boundaries.

## Current Implementation Boundaries

### Removing Temporary App Mock

Remove the "Content Mock" entry, preview components and corresponding copy, CloudContentService status/load/clear debug RPC, fixed mockOrigin, and development-source authorization bypasses. Apps in all environments obtain deliveries and resource authorization only through Marketing Touch. Hero ZIP, HTML source resources, packaging, and automated test fixtures remain; test servers do not mount into normal App startup paths.

```text
App -> Marketing Touch GET -> URL/hash authorization -> ZIP prepare/release -> Dialog
Test runner -> standalone fixture server (not an App fallback entry)
```

Acceptance: the App has no preview entry or debug RPC; unauthorized ZIP rejects; authorized ZIP download/cache/iframe ready and confirm/cancel remain passing. Old preview-panel-specific cases retire, and Marketing Touch E2E adds entry-nonexistence assertions. Task/remote sync and ZIP package content are unchanged.

Claim-failure copy functions are independent pure modules, and Marketing Touch no longer indirectly imports local Mock payloads through the old Banner. The old Banner component and dedicated tests are deleted, retaining only standalone Hero test fixtures.

Removal verification: 47 related unit tests, 2 standalone HTTP fixture tests, and 3 macOS App E2E pass (run `desktop-e2e-20260910100604307-p7477-2c05101905c03088`); type/E2E type and architecture checks pass, with Lint 0 errors and 46 existing warnings. The retained ZIP SHA-256 is `aae7d25f1618d27859152d4676f6b49902ef6bbfee761eee4313499f893eeb29`. Windows/Linux/mobile real-device verification was not separately run.

- Downloadable media: PNG/JPEG/WebP (8 MiB) and MP4 (16 MiB); SVG/arbitrary HTML are not accepted as images. Resource allow-lists are granted URL + SHA-256 only by host-validated GET responses, and production can still load authorized ZIPs with development mock entries closed. Images/video consume validated data URLs, and ZIP uses a standalone safe resource service. Network requests take at most 30 seconds and decoding at most 10 seconds; after invalidation results are discarded and leases released, without guaranteeing cancellation of business requests already delivered to the server.
- Cache directory: `cache/content-bundles/<host-instance-uuid>/` under the host application configuration directory, with safe extraction and reference counting reusing existing ContentBundleCache; it does not write workspaces or use ZIP entries directly as arbitrary disk paths.
- No cross-window marketing claim or processed broadcasts are used; safety validation and business requests promise only the current Controller's synchronous anti-repeat-click. Server eligibility validation is the cross-window claim-fact authority and cannot promise global exactly-once without backend idempotency keys.
- Web reuses components and host services, bundles use fallback, and Desktop loopback is not accessed. If standalone Web/server has no host deviceMid, queries reject before HTTP without fabricating new device identities; remote host attachments and task realtime paths do not change.
- Subsequent deliveries of the same Campaign fully obey the server without batch identifiers. Themes, internationalization, cross-platform resource policies, and desktop-continuous/web-remote-replayable message semantics are unchanged.

## 2026-09-10 Verification Record

- Related unit tests: 50 across 12 files pass; a production-authorized ZIP case was then added, with all 3 cloudContentService cases passing (51 related cases total). Coverage includes DTO isolation, authentication and reporting, resource hashes/cache/ZIP, Web degradation, polling, safety-validation cancellation, late resources, pending-operation snapshots, and dialog mutual exclusion.
- `pnpm typecheck` and `pnpm --filter @pixcode/desktop typecheck:e2e` pass.
- `pnpm lint`: 0 errors and 46 existing warnings; `pnpm architecture:check --changed`: 0 violations.
- macOS Electron delivery E2E: 3 pass, final run `desktop-e2e-20260910085452990-p8774-6db97d91e9675478`. Real HTTP/ZIP/iframe ready, suspended claim observes loading, and the ledger asserts confirm/cancel and no preview requests.
- macOS entitlement E2E: 1 passes, run `desktop-e2e-20260910085137939-p2018-6b1a685ecf45e04b`. Benefit refresh and Start/Individual and Subagent selection linkage are retained.
- Both new E2E are in `packages/desktop/test/e2e/ui-shell/manual-review/pending/marketing-touch-*.test.ts`. Per e2e-case-lifecycle they remain pending; automatic passing does not represent manual visual acceptance or formal suite promotion.
- Not executed: online real Campaign/claiming, real safety-validation services, multi-window real devices, Windows/Linux, mobile Web, and dual-theme narrow-screen visual acceptance; local fixtures must not impersonate those verifications.

User-confirmed formalization on 2026-09-12: three specs (delivery, entitlement, anonymous) are in `packages/desktop/test/e2e/ui-shell/`. Rerun: `pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/ui-shell/marketing-touch-*.test.ts'`, without MANUAL_REVIEW switches. Fixtures automatically provide Banner, standalone Popup, ZIP Hero, suspended/released claiming, and reporting ledgers without accessing real plans. Local Electron is used, not Docker. See `docs/testing/marketing-touch-e2e-implementation.md` for latest evidence and coverage boundaries; pending paths above are historical records.

# Push Regression Fix Constraints (2026-09-11)

When full gates hit native SIGSEGV in the Node 24/macOS threads pool, `PIXCODE_TEST_POOL=forks` may switch ordinary cases to two-process isolation mode; test sets, assertions, and original serial isolation groups do not change, and the default remains threads. This crash process PID was 88256 with system report node-2026-09-11-200243.ips, insufficient to locate a specific V8/native-module defect.

Marketing integration must not delete or roll back existing non-marketing translations; current marketing-added copy is retained. Test servers mount marketing fixtures only when marketingTouch is explicitly enabled, and old plan tests do not carry marketing release handshakes. Root isolation tests replace the marketing business subtree at the Provider boundary, avoiding incomplete dependencies and first-round module-import timeouts; marketing business remains covered by dedicated unit tests and App E2E without modifying production selection logic.

```text
Old plan tests -> default server -> claim direct response
Marketing E2E -> explicit marketingTouch -> claim waits -> release -> response
```
