# Embedded Browser Permission Governance Spec

## Background

CNVD reports "PixCode Embedded Browser Unauthorized Access" (medium severity): embedded browsers lack default-deny permission controls for untrusted web pages; attacker pages can silently obtain sensitive capabilities such as camera/microphone, clipboard, and geolocation without product confirmation dialogs.

Current-state verification (2026-10-08):

- Embedded browsers are standard Electron 41 `<webview>` elements (`packages/ui/src/browser-use/BrowserViewportSurface.tsx:151`) with persistent partition sessions `persist:pixcode-embedded-browser` (`packages/desktop/src/main/browserDataManager.ts:32`).
- The partition registers no `setPermissionRequestHandler` / `setPermissionCheckHandler` / `setDevicePermissionHandler`; `desktopNetworkPolicy.ts` covers only proxies and certificates. Electron default behavior **automatically approves all permission requests**; malicious-page `getUserMedia` / `clipboard.readText` / `geolocation` requests pass silently without UI or logs.
- Existing hardening (`desktopWindowChrome.ts` `will-attach-webview`: sandbox / contextIsolation / URL protocol allowlists / window-open routing) performs process isolation only, capability gating none. Plugin sandbox partitions already have permission gates (`pluginSandbox/session.ts` + `permissionGate.ts`); inflight deduplication and in-memory consent modes are reused by this spec.
- Device classes (WebHID/WebUSB/WebSerial/Bluetooth) in Electron without `select-*` event listeners **silently authorize the first matching device by default**; screen sharing without registered `setDisplayMediaRequestHandler` fails requests directly.

## Goals

- Embedded-browser partition permission requests receive no automatic approval by default: harmless allowlists pass silently, sensitive capabilities use product-level dialogs for user decisions, everything else is explicitly denied.
- Three product dialogs: permission confirmation bubbles ("Allow once / Allow while visiting this site / Do not allow / Close" four states), screen-sharing source pickers, device pickers.
- Persistent site consent records + settings-page "Site Permissions" management (Allow/Block/Ask).
- Audit logs for every permission decision (info level, low frequency, retained in production).
- Camera, microphone, clipboard reads, geolocation, notifications, MIDI, USB, HID, Serial, Bluetooth, screen sharing, and related capabilities all fall under this governance.

## Non-Goals

- No changes to defaultSession, Coding Plan, Rewards, plugin sandbox, or screen-recording temporary-session permission behavior (scope narrowed by the 2026-10-08 decision to the embedded-browser partition only).
- No partition-persistence policy changes (login state is a product feature; the CNVD "non-persistent isolated partition" recommendation is answered primarily through default permission governance).
- No Chrome-style "remember site device authorization" (device classes show pickers every time); no tab-level scope for "Allow once" (application runtime scope).
- No macOS system-level (TCC) authorization guidance; web-layer approval remains system-constrained as Chromium-layer behavior.
- No effects on Web or mobile remote-control paths; permission dialogs exist only in Desktop embedded-browser panels hosting `<webview>` elements.

## Architecture and Decision Paths

The main process adds an `embeddedBrowserPermissionPolicy` module; application startup registers all handlers once on `fromPartition(EMBEDDED_BROWSER_PARTITION)` (immediately after `applyDesktopChromiumNetworkPolicies`):

```text
Guest pages initiate requests
  │
  ├─ permission request ──► ① Harmless allowlists? ──yes──► approval + info logs
  │                            │no
  │                            ▼
  │                    ② Consent-record lookups (in-memory sessionAllow → persistent JSON)
  │                       ├─ allow hits (either layer)──► approval + info logs
  │                       ├─ persistent deny hits ────────► denial + info logs (no repeat dialogs)
  │                       └─ no records ──► Dialog A: confirmation bubbles
  │                                      Allow/Once/Block/✕ timeout → record write-back + logs
  ├─ getDisplayMedia ──► setDisplayMediaRequestHandler
  │                       └─► Dialog B: source pickers (ask every time, no memory)
  ├─ requestDevice (hid/usb/serial/Bluetooth)──► select-* event listeners
  │                       └─► Dialog C: device pickers (ask every time, no memory)
  │                       (listener registration itself blocks "silently authorize the first device" default paths)
  └─ permission check ──► consent-record consistency: allow (either layer) → granted, otherwise → not granted
```

Dialog timing: request handlers suspend callbacks → main notifies main-window renderers over IPC → embedded-browser panels render dialogs (same origin+permission single-dialog deduplication, reusing pluginSandbox inflight modes) → user actions or 20s timeouts → renderers return results to main → callbacks → pages receive results. Invisible panels cannot interact with dialogs; 20s timeouts deny naturally — agent background pages are denied naturally without special branches.

## Permission Classification Table

| Level                          | Permissions                                                                                                                                                                                                                                                                   | Memory policy             |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Silent approval                | `clipboard-sanitized-write`, `fullscreen`, `pointerLock`, `mediaKeySystem`                                                                                                                                                                                                    | None                      |
| Dialog A: confirmation bubbles | `media` (camera/microphone identified by `details.mediaTypes`), `clipboard-read`, `geolocation`, `notifications`, `midi`, `midiSysex`, `idle-detection`, `speaker-selection`, `window-management`, `storage-access`, `top-level-storage-access`, `keyboardLock`, `fileSystem` | See Dialog A four states  |
| Dialog B: source pickers       | `display-capture` (screen sharing)                                                                                                                                                                                                                                            | Ask every time, no memory |
| Dialog C: device pickers       | `hid` / `usb` / `serial` / Bluetooth                                                                                                                                                                                                                                          | Ask every time, no memory |
| Explicit denial                | `openExternal` (external-protocol window opening already has independent "open in default browser" routing), `unknown`, `deprecated-sync-clipboard-read`                                                                                                                      | —                         |

Any permission string absent from the table is explicitly denied with warn logs (fail-closed, guarding against future Electron enum additions).

## Dialog Interactions

### A. Confirmation Bubbles (below the address bar on the left, inside embedded-browser panels, automatic)

```text
┌──────────────────────────────────────┐
│ example.com wants to use         [✕]  │
│  🎥 Camera                           │
│ ╭──────────────────────────────────╮ │
│ │ ●  Allow while visiting this site │ │
│ ╭──────────────────────────────────╮ │
│ │ ●  Allow once                     │ │
│ ╭──────────────────────────────────╮ │
│ │ ●  Do not allow                   │ │
│ ╰──────────────────────────────────╯ │
└──────────────────────────────────────┘
```

Requests pop up automatically on arrival (Chrome-style anchored bubbles, `w-80` popover cards: `rounded-xl` +
`bg-popover` + `border-popover-border` + `shadow-md`). Headers contain origin titles and ✕ close controls;
bodies contain capability-icon row lists (camera/microphone/clipboard, reusing `BrowserPermissionIcon` glyphs);
three options are vertical pill buttons (`rounded-full` secondary, left-aligned, wrappable).
2026-10-08 real-device finalization: no "permanently block" buttons — accidental clicks make site anomalies hard to self-heal; persistent deny management remains only in
site-permission settings (dialog layers provide none). ✕ close and "Do not allow" both mean denial for this request without memory.

| Action                         | Semantics                                                          | Storage                                      |
| ------------------------------ | ------------------------------------------------------------------ | -------------------------------------------- |
| Allow while visiting this site | Persistent approval, no further prompts                            | Persistent layer `origin+permission → allow` |
| Allow once                     | Approval during the current application run, invalid after restart | Main memory `Map<origin, Set<permission>>`   |
| Do not allow / 20s timeout     | Denial for this request, no memory, prompts again next time        | None                                         |

### B. Source Picker Dialogs (Screen Sharing)

`desktopCapturer.getSources()` thumbnail lists (entire screens / individual windows) → selections share those sources (`callback({ video: source })`); cancellation/timeouts → `callback({})`, pages receive `NotAllowedError`.

### C. Device Picker Dialogs (WebHID/USB/Serial/Bluetooth)

Requesting site names + device lists (name/vendor/serial number) + Allow/Cancel → `event.callback(selected device)` or `callback(undefined)`.

All three dialogs follow `DESIGN.md`, bilingual + dual-theme, covering Desktop and mobile remote-control displays.

## Data Models and Persistence

- Persistent layer: independent JSON (`embedded-browser-site-permissions.json`, atomic main-process reads/writes), structure `{ [origin]: { [permission]: "allow" | "deny" } }`, unrecorded = ask. Global settings excluded to avoid cross-window broadcast coupling.
- In-memory layer: main-process `sessionAllow` (allow once) + `inflight` (same origin+permission deduplication).
- "Once" scope = current application runtime.

## Site-Permission Data Cleanup

Settings-page "Embedded Browser" areas **no longer provide** "Site Permissions" sections (2026-10-09 decision: editing entry points converge on site-permission settings tabs, avoiding dual entry points). "Clear data" operations still synchronously clear site-permission JSON and embedded partition storage (fixing the accompanying issue where `desktopCommandHandlers.ts` clears only defaultSession and misses embedded-browser partitions).

## Site-Permission Settings Tabs (2026-10-09 Integration Addition)

The sole product entry point for site-permission editing, inside browser panels:

- **Entry points**: persistent slider icons on the left side of address-bar inputs (unchanged by permission requests; hidden during URL-editing focus without settling pending requests). Clicks open small bubbles showing current site origins and the sole "Permission Settings" action, entering independent settings tabs.
- **Settings tabs**: independent sidepane settings tabs reused by workspace/conversation scope (repeated opens in the same scope reuse the same tab). No webviews are created, tabs do not count as live site pages, and tabs are not exposed to Agents as operable web pages.
- **Page capabilities**: display recorded permission states for sites in the main persistent layer, individually settable to Ask/Allow/Block (Ask deletes records and restores per-request prompts); whole-site resets are supported (main-side `resetSite(origin)` clears all persistent decisions for origins); "once" temporary states are not displayed (consistent with settings-page section definitions).
- **Single data source**: all reads/writes go through the main site-permission store (`getEmbeddedBrowserSitePermissions` / `setEmbeddedBrowserSitePermission` / `resetEmbeddedBrowserSitePermission`); pages hold independent read-failure/write-failure states and explicit retries, infer no post-modification authorization, and add no authorization caches, automatic retries, or operation queues.
- Address-bar URLs are centered outside editing states; editing focus left-aligns URLs and hides left-side icons.
- Narrow panels (address bars narrower than 9rem, such as Windows 1280 screens at 150% scaling): address bars use small padding and hide left slider entry points; the same entry point moves into browser-toolbar "More" menus as "Site Permissions", entering the same settings tabs directly; wide panels keep address-bar entry points without menu duplication. Only http / https pages include this item.

## Integration Decision Records (2026-10-09)

The `fix/missing_tool` branch (ZP-20260916-09, spec in its `2026-09-24-embedded-browser-permissions-spec.md`)
and this spec (CNVD) are parallel implementations of the same permission governance. Integration conclusions:

- **Logic follows this spec**: main decision paths, permission classification tables, three dialog semantics, 20s timeouts, fail-closed behavior,
  persistent-layer structures, and audit logs are all retained; `fix/missing_tool` main-side implementations and protocol wiring are discarded.
- **Dialog visuals adopt the fix branch**: confirmation-bubble card structures, capability-icon lists, vertical pill buttons, and ✕ close controls;
  interactions remain this spec's automatic popups + three-state semantics (the third button is "Do not allow · this time", not the fix branch's persistent "Never allow").
- **Site-permission settings tabs adopt the fix branch**: address-bar slider entry points + independent settings tabs + sidepane scope reuse,
  with data layers adapted to this spec's main store. Original settings-page "Site Permissions" sections are subsequently removed (2026-10-09
  user finalization: single entry points, avoiding editing-surface drift); dedicated i18n keys and dead tests are deleted together,
  while `clearEmbeddedBrowserSitePermissions` protocols are retained ("clear data" paths and whole-site clearing capabilities remain main-side).
- The fix branch's "address-bar icons change with requests, clicks expand request bubbles" interaction is not adopted (request bubbles pop up automatically);
  its iframe-level cancellation, request-lifecycle refactoring, MessagePort handshakes, and other main-side enhancements are not adopted (discarded logic side).

## Audit Logs

```text
[embedded-browser-permission] decision=granted|denied origin=… permission=… source=allowlist|site-setting|session-allow|user-prompt|prompt-timeout|device-picker|source-picker|default-deny
```

Info level (low frequency, retained in production); dialog-path log volume matches permission-request counts in order of magnitude (extremely low frequency).

## Compatibility Impact Areas (Verified Item by Item)

| Path                                                          | Impact                                                                                                                                                                                 |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| agent browser-use (CDP screenshots, virtual clipboard)        | Zero impact — screenshots use `Page.captureScreenshot`, pasting uses synthetic `ClipboardEvent` + `execCommand` (`browserVirtualClipboardPageScript.ts`), neither triggers permissions |
| Web-page copy buttons / DRM video sites / web-page fullscreen | Unaffected (allowlist)                                                                                                                                                                 |
| `window.open` / new-tab routing / "open in default browser"   | Unaffected (existing independent `setWindowOpenHandler` mechanisms)                                                                                                                    |
| Screen sharing                                                | Changes from silent failure to dialog-controlled availability, gated by source pickers                                                                                                 |

## Test Requirements

- Permission E2E must initiate page requests without awaiting completion, then click product confirmation bars, then read page results.
  `executeJavaScript` awaits returned Promises; `getUserMedia` initiation uses `void` so tests do not wait for user decisions and lose click ability.
  Order: initiate requests -> confirmation bars visible -> click Allow/Deny -> assert results and second-request behavior.

- Unit tests: full decision-table enums (allowlists/record hits/no-record denial without dialog capability/unknown-permission fail-closed), check/request consistency, persistent-layer reads/writes and atomic writes, sessionAllow lifecycles, inflight deduplication, 20s timeout denial, select-\* and displayMedia denial callbacks.
- e2e (desktop e2e): confirmation bubbles appear → page-side results and second-request behavior for the three buttons + ✕; persistent memory after restart; settings-page state changes taking effect; source-picker selections making `getDisplayMedia` succeed and cancellation failing; `requestDevice` opening device pickers, with negative assertions that "without device selection the first device is no longer silently authorized".

### Permission Query and Request Origin Consistency

After fixing test deadlocks from awaiting permission Promises, `browser-permission-prompt.test.ts` still failed `permissions.query('camera')` assertions after persistent approval.
Runtime records showed `getUserMedia` returning `ok` while queries remained
`denied`: authorization was written to standard origins, while Electron check callbacks passed origins with trailing `/`, and verbatim queries missed.
Evidence is in local `packages/desktop/.e2e-artifacts/desktop-e2e-accountless-diagnosis-20261014b/`.
Both request and check use URL.origin normalization before querying the same records; persistent approval and once approval follow this constraint.
Unit tests cover bare origins, trailing slashes, page paths, and protocol/site/permission isolation; E2E retains post-authorization `granted` assertions.

## Implementation Order (Four-Step Commits, Each Independently Verifiable)

1. Main policy module: full registration of request/check/device handlers + `select-*` / displayMedia listeners; before dialogs are implemented, sensitive items are denied with logs (closed safety loop, independently releasable to plug leaks).
2. Dialog layer: confirmation bubbles + source pickers + device pickers (IPC + UI + deduplication + timeouts).
3. Persistence + settings pages: site-permission lists + data-clearing linkage.
4. Unit tests/e2e completion and documentation closeout.

## Acceptance Criteria

- Arbitrary web pages cannot obtain camera, microphone, clipboard-read, geolocation, notification, MIDI, device, or screen-sharing capabilities without user confirmation (automatic approval paths do not exist).
- Every sensitive-permission decision is auditable; allowlisted permissions cause no functional failures (copy, fullscreen, and DRM playback work normally).
- Existing agent browser-use regressions (CDP screenshots, virtual clipboard pasting, tab lifecycles) are unaffected.
