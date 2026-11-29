# Cloud Common Dialog: Complete Implementation and Acceptance Plan

Date: 2026-09-04. Status: the Desktop mock and common components P0-P5 are delivered, and production integration is outside this round's scope. For the current contract and usage, see `docs/cloud-content-dialog.md`; for test evidence, see `docs/testing/cloud-content-dialog-coverage.md`. The stage plans and kickoff baseline below are retained as a design trajectory and do not represent current missing items.

Current delivery: P0/P1 contract and runtime validation, P2 Desktop ZIP resource service, P3 four Hero types and the common shell, P4 App HTTP mock entry, and P5 Weekend adaptation are all implemented. The complete App preview 4/4 and Weekend 4/4 pass; real WebM/Lottie, ZIP download/verification/caching/release, HTML, dynamic buttons, Chinese/English and themes, 390px layout, and reduced-motion are verified. The wrap-up adds close-focus restoration for controlled dialogs, with final results uniformly recorded in the coverage document.

Development mock startup: `node packages/desktop/scripts/cloud-content-mock.mjs`, defaulting to `http://127.0.0.1:4319/dialog`; then start Desktop dev and select content at the bottom-right preview entry to load it. The mock and App are connected; for detailed parameters, see the current spec.

P2 uses a host-exclusive cache directory, random lease resource URLs, release on close, and cancellation on exit. The cache guarantees reuse only within the same host lifecycle and does not promise cross-process or restart-persistent caching. Web/mobile have not integrated ZIP resource hosting, completing only shared-component compatibility, resource-unreachable degradation, and the Web build; real-device acceptance is not masqueraded. P6 production CDN/signing/delivery and the common banner are outside this round's scope.

New E2E remains manual-review/pending, and automated passing does not represent manual promotion. Old-round errors and their fix bases are retained in the coverage record.

## 1. Goals, current state, and boundaries

Acceptance follows the actual run evidence in the current coverage document; Web builds or desktop narrow-screen tests are not equated with mobile real-device tests.

Goal: at the App's development entry, through real HTTP fetch the dialog JSON, download the ZIP, verify and extract it, and load the isolated Hero, completely presenting and executing the cloud-declared controlled content. A campaign is only one consumer; feature introductions and notices can reuse the same component.

### Kickoff baseline (historical, superseded by the implementation above)

| Item                              | Current state                                                                                   | Basis                                                                                            |
| --------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Weekend Hero independent resource | HTML extracted, including starry sky, tickets, entry, tilt, flip, and Replay                    | `packages/ui/src/assets/cloud-content/weekend-plan-hero.html`                                    |
| iframe                            | Existing sandbox and init/ready/theme/visibility/destroy base messages                          | `packages/ui/src/components/cloud-content-dialog/CloudDialogHero.tsx`                            |
| Mock data                         | Local JSON import, with the adapter covering dynamic copy and Vite HTML URLs; no HTTP interface | `mockCloudContentDialog.ts` and `mocks/weekendPlanResultDialog.zh-CN.json` in the same directory |
| ZIP                               | Not implemented; the current bundle.url still points to HTML                                    | Same as above                                                                                    |
| Common dialog                     | No complete shell component yet, still using the Hero inside the Weekend result dialog          | `ManualClaimPlanResultDialog.tsx`                                                                |
| Field consumption                 | Title/description/button behavior not yet uniformly driven by the payload                       | Same as above                                                                                    |
| image/video/lottie                | Types declared only, renderers not implemented                                                  | `cloudContentDialogTypes.ts`, `CloudDialogHero.tsx`                                              |
| Simple HTML                       | Specification and test drafts written, production component not implemented                     | `packages/ui/test/cloudDialogDescription.test.ts` references a component that does not yet exist |

The above records only the kickoff-time state; at that time, after adding the HTML tests, overall verification had not yet been re-passed.

### Confirmed and excluded items

- Confirmed: dialog first; support image, video, interactive animation, and lottie; existing animation and interaction become resources; bundle.url is a ZIP; support simple HTML; complete mock verification inside the App.
- Not in this round: the common banner, an operations backend, automatic delivery/segmentation/priority/frequency systems, real campaign business rewrites, and arbitrary remote scripts calling client capabilities.
- Later production integration is accepted independently and does not use local mock success in place of a launch conclusion.

## 2. Data contract: every field has an explicit consumer

Update the shared types and runtime schema first, then write the corresponding contract tests. The following is the suggested frozen v1 contract, not the currently implemented interface.

| Field              | Semantics and consumer                                                | Validation/failure handling                                                                                      |
| ------------------ | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| schemaVersion      | The decoder selects the protocol version                              | An unsupported major version rejects presentation and records the reason                                         |
| id / revision      | Content identity and content version; used for logs and close records | Non-empty ID, positive-integer revision; not used as the ZIP cache key                                           |
| kind               | campaign / feature / notice classification                            | Weekend special cases are not injected by kind                                                                   |
| locale             | The returned content's actual language                                | Requests carry locale; the mock provides Chinese/English fixtures, with the fallback language explicitly visible |
| dialog.title       | The common title component                                            | Plain text with a length cap                                                                                     |
| dialog.description | format + text                                                         | plain_text / html; the formal markdown support policy is in the pending-confirmation items                       |
| dialog.hero        | The union-type renderer                                               | Unknown types are not executed and degrade to no Hero; the shell and close stay usable                           |
| dialog.buttons[]   | Renders id, label, variant, and actionId in order                     | Unique IDs, count/copy caps, and actionId must be resolvable                                                     |
| actions            | The host ActionDispatcher allowlist                                   | Undeclared/unavailable actions are not executable; dynamic code/arbitrary service names are prohibited           |

### Hero-specific fields

| Type               | Fields                                                    | Client responsibility                                                                                             |
| ------------------ | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| image              | src, darkSrc?, alt, fit?                                  | HTTPS source validation, theme image selection, load-failure placeholder                                          |
| video              | src, darkSrc?, poster, autoplay?, loop?, muted:true, fit? | Muted playback, pause on background/close, poster on autoplay failure, reduced motion                             |
| lottie             | src, darkSrc?, autoplay?, loop?, speed?, fallback?        | Restricted JSON and external-resource policy, player destruction, error degradation; check dependency reuse first |
| interactive_bundle | runtime, bundle, viewport, data, events, fallback?        | Download and parse resources, iframe isolation, handshake, timeouts, and event validation                         |

The interactive bundle is suggested to add `format:"zip"`, `sha256`, and `sizeBytes`, retaining `url` and a relative `entry`. The SHA-256 is genuinely generated by the build and cannot be a placeholder hash passing tests. The viewport uses a client-constrained aspect ratio, with the first fixture still 4:3. Data allows only limited-size JSON and passes no account credentials, host paths, or service handles.

```json
{
  "bundle": {
    "format": "zip",
    "url": "http://127.0.0.1:<mock-port>/bundles/weekend-hero.zip",
    "entry": "index.html",
    "sha256": "<SHA-256 generated after packaging>",
    "sizeBytes": "<Integer generated after packaging>"
  }
}
```

The above is a template rather than a directly submittable valid fixture; the generator fills in the port, hash, and integer size. HTTP exceptions are enabled only in explicit dev/test modes; production accepts only trusted HTTPS sources, and redirects are revalidated.

### Description and actions

- Simple HTML: keep p/br/b/strong/i/em/u/s/ul/ol/li/code/a/span/time; the client controls typography. Scripts, styles, event attributes, images, forms, embedded content, and dangerous URLs are prohibited. Untrusted DOM is not mounted directly into the page; it is rebuilt by allowlist with parser boundaries tested. A suggested input cap is 20,000 characters and depth 32, with plain-text fallback beyond the cap.
- Links allow only absolute HTTP(S), clicked through platform interfaces; dynamic business values are escaped first. Chinese, English, long text, lists, and keyboard navigation must all be covered.
- `close` closes only the current instance; `dismiss_content` means no longer prompt, and the two must not be conflated. The mock's dismissal is suggested to live in a dev-only namespace, with formal account/version frequency control belonging to later delivery design.
- `navigate` allows only registered destinations; `copy_text` and `open_external` can be triggered only by a user action on a host button.
- If `claim_plan` is retained, it must go through an injected business handler re-walking login/eligibility/confirmation/idempotency and is not executed by the common component. The mock uses a handler with no real side effects.
- iframe events by default allow only registered presentation events, such as Replay. iframe messages cannot be mapped directly into sensitive actions such as claiming, navigation, or the clipboard; the behavior of "passing unknown events through by original ID" is deleted.

## 3. Architecture and state ownership

```text
App dev preview / Weekend adapter
        |
        v
ContentSource -> HTTP JSON -> runtime schema -> Public ContentDialog
                                                   | title / description / buttons
                                                   |                    |
                                                   v                    v
                                              HeroRenderer       ActionDispatcher
                                                   |              -> injected handler
                                                   v
                                            ContentAssetResolver
                                                   |
                     +-----------------------------+--------------------+
                     | Desktop                     | Web/mobile         |
                     v                             v                    |
              local host asset service      platform asset adapter      |
              ZIP -> verify -> safe unzip   same bundle contract        |
              -> cache -> scoped URL        -> browser-loadable URL     |
                     +-----------------------------+--------------------+
                                                   v
                                            sandboxed iframe
                                       load -> init -> ready
```

| State/fact                       | Authoritative owner                            | Cache or mirror               | Side-effect landing point                     |
| -------------------------------- | ---------------------------------------------- | ----------------------------- | --------------------------------------------- |
| Content payload                  | Mock/future content service                    | ContentSource in-memory cache | Does not change claim results                 |
| Presentation/focus/loading state | A single Dialog instance                       | No cross-window sync          | React local state                             |
| ZIP and integrity                | Content resource service                       | Cached by hash                | App cache, not written to the workspace       |
| Animation inside the Hero        | iframe                                         | No business mirror            | The iframe's own DOM/RAF                      |
| Navigation, sharing, claiming    | Existing host capabilities/business Controller | Not copied into the iframe    | Injected handlers                             |
| dismissal                        | For now only the dev preview namespace         | By id+revision                | Formal account scope to be decided separately |

Main does only necessary platform path injection and resource-channel registration/pass-through and does not take on ZIP download or extraction business. The UI goes through hooks/services and platform injection and does not directly access the Repo, file system, or window bridge.

### ZIP cache and failure timing

Suggested directory (record the actual absolute path after confirming the platform root at runtime):

```text
<platform app cache>/content-bundles/
  staging/<unique-attempt>/
  <sha256>/index.html
  <sha256>/assets/...

absent -> downloading -> verifying -> extracting -> ready
                     failure -> discard staging -> retryable error
ready -> acquire lease -> render -> release lease -> eligible for eviction
```

- All IO is asynchronous; concurrent requests for the same hash are deduplicated. Closing an instance releases its reference; downloads still used by other instances must not be mistakenly cancelled.
- Download size/time, total extracted size, single-file size, and file count are all fixed client-side caps that server declarations cannot relax. Actual counts cannot trust ZIP metadata alone.
- Reject absolute paths, `..`, symlinks, duplicate/conflicting entries, and cross-platform path escapes; check that the entry exists and is an allowed HTML file. Handle ZIP bombs, hash mismatches, interrupted downloads, full disks, and concurrent writes.
- After staging validation succeeds, atomically promote within the same file system; incomplete caches are invisible. Resource URLs expose only verified in-package paths and expose no arbitrary disk-read capability.
- The cache is cleaned by volume budget and recent use; resources in use cannot be cleaned. Cache clearing and retry provide dev controls and observable evidence.
- A ready timeout of 5 seconds and a single-download timeout of 30 seconds are suggested, with concrete thresholds frozen after testing and resource-volume validation. Failures show a fallback or empty Hero without blocking the title/buttons/close.

### Multi-device boundaries and unknowns

Fact: cross-device resource-loading adaptation is not yet implemented, and desktop paths cannot serve as mobile URLs.

A technical validation before freezing transport is suggested: Desktop uses a restricted local resource channel; ordinary Web/mobile use same-hash unpacked static URLs from a trusted service or a controlled Web resource adapter. Which one depends on existing hosting capabilities, and a public resource server must not be silently added. If shared-host forwarding is needed, only the existing authenticated attachment is reused with no new Agent/runtime, and the remote-control architecture document must be read before deciding the interface.

iframe subresources, CSP, isolated origin, MIME, caching, and invalidation behavior must be verified. When ordinary Web or mobile lacks capability, give an explicit fallback and do not claim all four Hero types are complete on all devices. When the desktop is in an SSH/WSL/Docker workspace, resources still belong to the App locally and are not uploaded to the remote workspace.

## 4. Security boundaries

- A ZIP hash proves content consistency, not publisher trustworthiness; production additionally needs a trusted HTTPS source and a release authentication policy, with whether signing is mandatory confirmed by the release architecture.
- The iframe keeps `sandbox="allow-scripts"` without enabling same-origin/forms/popups/top-navigation and does not touch Node/preload.
- The host resource channel enforces CSP/origin isolation and cannot trust only the remote HTML's own CSP. External connections such as connect/frame/object/form are restricted, preventing resources from secretly networking out and exfiltrating data.
- Messages check the current contentWindow, instanceId, channel, type, event allowlist, and payload caps; old iframes/other windows/duplicate ready/out-of-order messages must not cross-write state.
- Untrusted-content logs do not output complete HTML, data, credentials, or URLs with sensitive parameters; high-frequency animation events do not enter production info logs.

## 5. Impact scan (Impact Brief)

Mode: planning. Layers: presentation, validation, commit-effect, persistence. Main seeds: CloudDialogHero, createWeekendPlanResultDialogMock, ManualClaimPlanResultDialog.

| Scenario/UI entry     | Shared implementation                   | Default source and validation              | Commit/persistence                              | Mode isolation                                                         |
| --------------------- | --------------------------------------- | ------------------------------------------ | ----------------------------------------------- | ---------------------------------------------------------------------- |
| Weekend claim result  | Common Dialog + business adapter        | Existing claim result, common schema       | Original Controller navigation/sharing/claiming | Does not change login/security validation/provider refresh             |
| App dev preview (new) | The same Dialog                         | HTTP fixture, explicitly selected scenario | Mock actions, dev dismissal/cache               | Does not depend on real claiming and does not enter production entries |
| Ordinary Web/mobile   | The same UI, different resource adapter | The same schema + capability checks        | Current-device navigation/platform capabilities | Does not copy desktop file paths or task recovery state                |

Shared: field parsing, typography, Hero protocol, action allowlist. Differences: resource-loading method, platform action availability, entry business data, and dismissal scope; business owners are not forcibly unified.

| Level          | Relationship and reason                                                                  | Evidence                                                                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| must-inspect   | ManualClaimPlanBanner -> ResultDialog -> Hero/mock; the sole discovered production entry | The above component sources, rg direct callers, depth 2                                                                                        |
| must-inspect   | Mock fixture -> types -> renderer; the three are currently not fully aligned             | The cloud-content-dialog directory                                                                                                             |
| should-inspect | Platform services, resource channels, and caching; a new IO boundary                     | `packages/shared/src/platform.ts`; `packages/desktop/src/main/localMediaPreviewProtocol.ts` as an adjacent seed, not directly assumed reusable |
| conditional    | Accessible resource plan for Web/mobile                                                  | The pending transport adaptation, without extending the task/Agent protocol                                                                    |
| invariant-only | Login/claim/provider authority, continuous/replayable, workspace isolation               | Existing manual-claim coverage and repository architecture constraints                                                                         |
| evidence-only  | Hero unit tests, manualClaimPlanBannerInteraction, start-plan-manual-claim-experience    | Existing tests; cannot substitute for new ZIP flow tests                                                                                       |

The codegraph tool is currently unavailable, so precise rg traces the above seeds and direct callers; not every statically reachable component is treated as functional impact. The existing feature graph already has cloud-content-dialog/shared-cloud-dialog-hero and Weekend relationships. Graph drift: the name may mislead readers into thinking complete capability is implemented and should be clarified by this document's status. Graph delta: the new dev surface and asset-service/cache relationships are proposed, to be written back after the adaptation plan is confirmed; this round does not write unimplemented owners as facts.

## 6. Implementation stages and delivery gates

P5 migration convention: the Weekend success state only constructs the payload and injects navigation/copy capabilities and the local copy-success prompt, no longer building its own button/description presentation shell; the failure state keeps the original business confirmation dialog. The common component keeps the 480px cap, 4:3 Hero, same-row wrappable buttons, and narrow-screen content scrolling. Copy-success copy is a host-localized label, and resource messages are not allowed to trigger the clipboard. Production Weekend still uses the HTML bundled with the App as an explicit `resolvedUrl` and does not depend on the development HTTP service; the remote mock's bundle must be a real ZIP going through host prepare. These two sources must be distinguished in types and documentation, without claiming production has connected to the cloud.

Each stage's order: update spec/cases -> write tests -> implement -> verify. At stage end, provide artifact paths, test output, and remaining risks.

| Stage                                                | Work                                                                                                                                               | Completion gate                                                                                                                                                |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0 Contract and technical validation                 | Freeze fields, error policy, and action permissions; validate Desktop/Web resource loading; handle the unfinished HTML test state                  | Schema/fixture/adaptation interface designs are consistent; the multi-device plan has evidence and undecided items are explicit                                |
| P1 Resources and mock HTTP                           | Package the current HTML into a ZIP; generate a real hash/size; provide JSON/ZIP/error-scenario routes and a startup command                       | Real JSON can be requested directly and the ZIP downloaded, with the animation self-contained after unpacking; no Vite URL substitution                        |
| P2 Resource service                                  | Async download, verification, safe extraction, caching, URL resolution, cancellation/cleanup/error codes                                           | First download and cache hits, polluted caches, malicious ZIPs, and concurrency all pass integration tests                                                     |
| P3 Common component                                  | Dialog shell, four Hero types, title, simple HTML, dynamic buttons, ActionDispatcher, loading/error states                                         | Changing JSON changes all visible fields and allowed behavior; no Weekend special cases; keyboard and focus are normal                                         |
| P4 App mock closed loop                              | Dev-only preview entry; scenario selection, theme/language, cache clearing, retry, status information                                              | The full HTTP-to-ZIP/cache/iframe-ready pipeline is visible inside the App, without login or claiming                                                          |
| P5 Migration and regression                          | Migrate the Weekend adapter to the common component; remove temporary duplicated description/button implementations; add multi-device verification | The original claim flow, failure results, navigation, and sharing are preserved; the four Hero types and Chinese/English, both themes, and narrow screens pass |
| P6 Production cloud integration (later, independent) | Replace the data source, trusted CDN/release authentication, account isolation, formal delivery policy, grayscale/rollback                         | Server contract joint debugging and security and release gates pass; before completion it is called only mock-complete                                         |

Both P2 and P3 depend on the P0/P1 contract, and only after P4 converges is there a user-verifiable complete mock. Building only the React component is not the completion standard.

## 7. Case planning, pruning, and E2E handoff

The App mock acceptance entry has entered implementation: `ui-shell/manual-review/pending/cloud-content-preview.test.ts` covers representative paths of CCD-01/02/03/04/05/06. The case owns a loopback 4319 fixture service (consistent with the development entry's default address; a port conflict fails rather than connecting to someone else's fixture); the host uses an E2E-independent data directory. This case has no model requests and no real claiming; new cases remain pending, and automated passing does not equal manual promotion.

Clarification record: the user has decided on dialog-first, the four Hero types, ZIP, and simple HTML; production delivery rules are undefined, and automatic pop-up/no-longer-prompt policies are not derived from "common dialog".

Domain: content presentation, resource download/persistence, platform capabilities, and security validation are included; model configuration, conversation state, and the Agent runtime are not included in implementation, with only isolation regressions retained.

Dimensions: Hero type × content validity × network/cache state × theme/language/screen × action capability. High-risk intersections: ZIP paths and Windows path rules; multiple instances and cancellation/cleanup; mobile and desktop resource URLs; HTML and links/dynamic interpolation; iframe events and business permissions.

| Case ID | setup -> action                                                              | Assertions and evidence layer                                                                                                      | Status                                                 |
| ------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| CCD-01  | Empty cache -> App preview opens an interactive Hero                         | HTTP JSON/ZIP requests, the hash-corresponding cache file, iframe ready, content from the fixture                                  | accepted/planned E2E                                   |
| CCD-02  | Already cached -> reopen/switch revision with the same hash                  | No repeated ZIP download; new copy takes effect with consistent package content; network + file evidence                           | accepted/planned integration + E2E                     |
| CCD-03  | 404/interruption/timeout/hash error/malicious ZIP -> open                    | Bad resources are not executed and no ready-polluted cache remains; fallback and close are usable                                  | accepted/planned integration, representative-error E2E |
| CCD-04  | Four Hero types -> open, theme switch, background, close                     | Correct display, pause/destroy, no residual listeners or animation; UI+runtime                                                     | accepted/planned E2E                                   |
| CCD-05  | Chinese/English, narrow screen, long HTML -> presentation/keyboard operation | Typography, scrolling, focus restoration, tag allowlist, safe URLs; UI+DOM                                                         | accepted/planned unit + E2E                            |
| CCD-06  | Fixture changes button order/copy/action -> click                            | Renders by data and hits only registered handlers; unknown actions are not executable                                              | accepted/planned unit + E2E                            |
| CCD-07  | Wrong window/instanceId/event -> postMessage                                 | No state cross-writing, navigation, copy, or claim side effects                                                                    | accepted/planned unit + runtime test                   |
| CCD-08  | Multiple windows with the same hash, close one, clear cache -> keep using    | Downloads are not mistakenly cancelled; in-use packages are not deleted; lease/file evidence                                       | accepted/planned integration                           |
| CCD-09  | Weekend success/pending-effective/failure -> operate                         | Original claim refresh/navigation/sharing assertions are unchanged; success uses the common description and failure builds no Hero | accepted/update existing E2E                           |
| CCD-10  | Desktop local/remote workspace, Web/mobile -> open                           | No new runtime is created; resources are reachable or explicitly degraded; the task flow is unchanged                              | accepted/planned; transport plan pending               |
| CCD-11  | Formal markdown / dismiss_content policy                                     | Product semantics are not frozen and coverage is not claimed                                                                       | undefined                                              |

Pruning: malicious ZIP path variants are mainly exhausted at the service integration layer, with E2E keeping one case; theme/language are covered in pairs on the shared renderer without repeatedly exhausting all network faults; remote workspaces are not fully multiplied across SSH/WSL/Docker because resources belong to the App, but a representative run check is needed. Automatic-delivery/account-frequency combinations are pruned because they are explicitly outside the mock scope, not assumed supported.

E2E fixture: a local independent mock server on a random port, a temporary cache root, verifiable ZIP generation, and an action recorder replacing real claiming; wait for request/ready states without fixed sleeps. Network, file, and UI evidence layers must be recorded. The Docker/container preset is chosen at implementation time by the existing harness, and the current formal-proof (covering only conversation) cannot masquerade as dialog coverage.

Backfill: `docs/testing/cloud-content-dialog-coverage.md` has been added and the existing Weekend coverage updated. The new E2E is implemented and passing but remains manual-review/pending awaiting manual review, without automatic promotion; the table above retains the original accepted/planned design record.

Quality gates: focused unit/integration, App E2E, `pnpm typecheck`, `pnpm lint`, affected format checks, and the Web build; items that cannot be actually tested on macOS/Windows/Linux and mobile are explicitly listed as risks and are not recorded as passing.

## 8. Launch, rollback, and undecided items

The mock data source and preview are explicitly enabled only in dev/test; production builds show no entry. During migration, switchable data sources/business adapters are retained so rollback does not roll back user claim state. Unknown protocols are rejected, resource failures degrade, and version caches are immutable; production can stop delivering a piece of content while clients can still close already-open instances.

Suggested defaults, frozen before implementation:

1. The first round guarantees plain_text + simple HTML; markdown either gains safe typography or is explicitly moved out of the v1 support set and cannot continue as "accepted by types but with no corresponding feature".
2. The mock is triggered manually first with no automatic delivery; close is not persisted, and the formal dismiss_content account and revision semantics await product confirmation.
3. The Web/mobile resource hosting plan needs technical validation and deployment-capability confirmation; if it is temporarily unavailable, only Desktop mock completion can be declared, not all-device completion.
4. Production release signing, trusted domains, resource budgets, and retention periods are not yet decided; these block P6, not offline fixtures or Desktop mock development.

Final mock acceptance: inside the App, modifying/switching only the HTTP fixture displays a campaign or feature introduction; the four Hero types, title, HTML description, and dynamic buttons all take effect by data; the interactive Hero genuinely goes through ZIP download verification and caching; first open/reopen/failure/retry are provable; business side effects are controlled; and the compatibility scope and remaining limits are written clearly.
