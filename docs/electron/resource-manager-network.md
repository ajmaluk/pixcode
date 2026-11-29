# Resource Manager Network Request Observation

## Confirmed Scope

- The Network page comes after CPU, Memory, and Storage, and shows only time, process/PID, method, and URL; it collects no Headers, request/response bodies, or SSE/WS messages, and shows no completion status or duration.
- It includes only local Main, window Host, the App's own Renderer, and managed CLIs; it includes plugin-management CLI requests themselves, and excludes MCP transport/authentication, Bash/MCP subprocesses, built-in browser external web pages, remote CLIs, and SSH/TCP raw connections.
- The App's own plan and rewards pages remain in scope; exclusion is not blanket by webview type.
- The Resource Manager window is the sole start/stop owner: when not open, this feature installs no network listeners and creates no collection timers; after opening, collection continues across tabs; on close, renderer crash, or destruction, it stops immediately and releases records. Reopening uses a new captureId and does not receive old batches. Clearing also rotates the captureId and clears each process's pending batches, rejecting in-flight results from before the clear.
- Only requests created after the listener takes effect are recorded; no history or previously existing SSE/WS connections are backfilled. The UI shows the most recent 1,000 entries with the evicted count visible; nothing is persisted. URLs strip username, password, and fragment, and query values are uniformly redacted and length-limited.

## Implementation and Invariants

```text
Window opens → Main captureId → Chromium observer + Main Node observer
                        → already-live/later-started Hosts → Node observer + local CLI control notification
CLI Node observer → bounded batches → Host → Main sole list → dedicated preload → Network page
Window closes → unregister observers + notify Host/CLI to stop → clear cache → reject old captureId
```

Node subscribes to diagnostics_channel and does not replace fetch/http, dispatchers, or Agents, and does not change proxies, noProxy, custom CAs, retries, or cancellation. HTTP proxy absolute paths restore the target URL; CONNECT is a proxy-internal connection and is no longer recorded as a business request. Chromium uses the shared onBeforeRequest dispatcher and coexists with other registered observers (such as the official version's security-check diagnostics); disabling this feature does not unregister other observers.

CLI process/networkCapture control notifications are handled immediately; they do not enter the business FIFO, do not wait for database readiness, do not refresh idle, do not start the CLI, and do not trigger the watchdog. Listeners are released when connections/processes close. Transport and callback exceptions affect only observation; batches are bounded by count and interval, and under stdio congestion diagnostic batches are dropped without accumulating bodies or blocking business.

The Host connects only to this process's existing local CLI registry, and new clients inherit the current collection state on registration. Remote services, relay, conversation continuous/replayable, owner/lease, and task snapshots do not connect to diagnostic data. Main holds only diagnostic data, not task business state.

## Impact Surface

| Level       | Entry/owner                                                                         | Change and isolation                                                                                                            |
| ----------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Must change | Help/question mark → ResourceManagerApp → dedicated preload                         | Shared singleton window; network display projection, filtering as local UI state; CPU/memory polling explicitly enabled per tab |
| Must change | resourceManagerWindow / desktopHostProcess / Host index                             | Window start/stop, Host lifecycle, bounded batches carrying captureId                                                           |
| Must change | Node diagnostics adapter / local CLI registry / stdio control                       | No listeners by default; new processes connect; diagnostics do not participate in business lifecycle                            |
| Must change | MCP transport fetch                                                                 | Async-context exclusion; original proxy and authentication behavior unchanged                                                   |
| Must verify | Other observers of the shared onBeforeRequest dispatcher / three proxy egress paths | Electron single-listener limitation; direct, proxy, noProxy, certificate, and failure paths                                     |
| Isolated    | Web/phone, remote CLI, external browser                                             | No new entries, no propagation of collection control, no change to task recovery semantics                                      |

Code scan entry points: ResourceManagerApp, openResourceManager, registerHostProcess, PixCodeAgentProcessManager, createMcpTransportFetch, PixCodeProtocolNdjsonConnection; verified along direct callers up to Host/CLI, without expanding to all statically reachable features. Desktop is currently not an architecture-policy managed module, and passing the architecture gate does not substitute for runtime proof.

The feature graph adds network aliases, node entry points, and window lifecycle invariants. There are no undecided product scopes; Body, remote, and raw sockets were all explicitly pruned by the user, and themes/platforms use representative coverage.

## Acceptance Cases and Evidence

| ID     | Setup/action                                                                       | Assertion                                                                                                     | Evidence                                                                                       |
| ------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| NET-01 | Send requests while unopened/open/after close respectively                         | New listeners exist only while open; reopening contains no old records                                        | Node unit tests + desktop E2E                                                                  |
| NET-02 | Four local process types send HTTP, SSE, WS handshakes                             | One row per request; no bodies; MCP/Bash do not appear                                                        | Collection/Host/CLI unit tests + App run                                                       |
| NET-03 | Direct, HTTP proxy, CONNECT, noProxy, custom CA                                    | Original business routes/results unchanged; list shows target URLs with no CONNECT duplicates                 | Local upstream/proxy integration tests                                                         |
| NET-04 | Toggle listeners while a long CLI business request is suspended                    | Control takes effect immediately, does not terminate business, does not trigger watchdog                      | Protocol transport tests                                                                       |
| NET-05 | New client/Host, close and reopen, late notifications                              | New processes inherit state; old captureId dropped; no implicit spawn                                         | Registry/lifecycle tests                                                                       |
| NET-06 | High-density events, clear, tab switching                                          | Bounded memory; clear effective; Network page does not poll CPU; light/dark themes and Chinese/English usable | Unit tests + desktop E2E                                                                       |
| NET-07 | Other onBeforeRequest observers already listening when toggling network collection | Original observers retained; listener failure does not block requests                                         | Dispatcher regression (official version separately runs security-check diagnostics regression) |

Write the above regressions first, then implement; desktop E2E uses a local HTTP service and does not depend on real models or the public internet. Before release, run root typecheck/lint, CLI typecheck/lint, affected unit tests, and Resource Manager E2E; unexecuted cross-OS items are listed honestly in the commit description.

## Implementation Verification (2026-09-28)

- macOS arm64, Node 24.14.0, Electron 41.0.3: root affected unit tests 13 files / 95 cases passed; CLI 4 files / 45 cases passed.
- Real local upstream/proxy verification of Host CONNECT, CLI forward proxy, and noProxy: original responses/routes unchanged and CONNECT not recorded twice; MCP direct and proxy connections do not enter the list. SSE, native WebSocket, and ws-library handshakes record only one metadata entry.
- Desktop E2E passed: real Main/Renderer requests, external session exclusion, cross-tab collection, filtering, clearing, and no history on reopen; dark English/light Chinese screenshots manually checked. Run record `desktop-e2e-20260928-030204-914`, executed after rebuilding App/CLI from current source.
- `pnpm typecheck`, root `pnpm lint`, CLI `typecheck`, and `architecture:check --changed` passed. New feature-graph seeds parse, with no new dangling edges (the original graph already had 4).
- Independent CLI `lint` still reports existing `max-lines` issues, including large files such as debug, contracts, adapters, and bootstrap that are not exempted under independent subproject configuration; this change adds no new root lint errors. Additional checking shows desktop `tsconfig.main.json` still has existing rootDir/type errors, with no errors in this network module.
- No Windows/Linux real-device or enterprise-proxy custom-CA joint debugging was performed; the original proxy/CA implementation is reused and existing strategy unit tests pass. Previously established SSE/WS connections are not backfilled; under stdio backpressure diagnostics may be dropped and the business protocol is not rate-limited.
