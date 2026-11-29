# Host External operations API Proxy Design

## Status

- Phase: achieved; 2026-08-28 Add a visible port consumer for remote resource downloads.
- Associated feedback: `ZCT-2092222819015462912`.
- Level of change:`commit-effect`,`validation`.
- The description of this article `NodeApiClient` Host agent achieved; Follow-up remote resource download extension continues to be reused request-scoped transport.

## Summary of issues

Setup page already put `httpProxy`,`httpProxyNoProxy` and `httpProxyCaCertPath` Apply to Electron Session, and starting Agent It's inoculated with the corresponding network configuration, but Windows Host has its own external operations API The request does not consume these three settings. OAuth Browser Authorization and deep-link Reactions can be successful, and the subsequent token exchange will still be directly connected to the public network; In the mandatory proxy network, the request is therefore timed out.

```text
Browser                  Electron Main              Window Host
   | OAuth authorize          |                         |
   |------------------------->|                         |
   | callback / deep-link     |                         |
   |------------------------->| route callback          |
   |                          |------------------------>|
   |                          |                         | NodeApiClient
   |                          |                         | -> global fetch
   |                          |                         | -> direct egress
   |                          |                         X corporate firewall
```

## Facts, assumptions and unknown

### The facts are confirmed.

- `AppSettings` is the persistent authority for desktop end-to-end visible agents, No Proxy and custom CAs; Sets a page hint to take effect after restarting.
- `packages/services/src/providers/api/nodeApiClient.ts` Default Call `globalThis.fetch`, no host network policy.
- `packages/services/src/node.ts` Creates a local service pool shared `NodeApiClient` OAuth, model supplier configuration, Coding Plan It is reused by services such as usage, client scenes, feedbackback, Repo Snapshot metadata.
- `packages/desktop/src/host/remoteWorkspaceServiceCollection.ts` Yes. desktop-attached Create a second in-house service for remote `NodeApiClient`; OAuth, certificates and packages are still held by the desktop Host.
- Main to Host will clean up shell `HTTP_PROXY`,`HTTPS_PROXY`,`ALL_PROXY`,`NO_PROXY` and CA variables; This is an existing isolation design that cannot be bypassed by re-inheriting environmental variables.
- Host still has Bot, Telemetry, object storage upload, off-peak Wait straight. `fetch` The exits. They don't belong. `NodeApiClient` Current harmonized operations API Boundary.

### Inferences supported by evidence

- Yeah. `NodeApiClient` Injection Visibility proxy-aware Fetch is enough to fix the worksheets, Oouth, Coding Plan and `client-scenes` Failure without the need to modify operational services.
- Process-wide dispatcher changes the flow of third parties, intranets, local and object uploads that are not part of the current worksheet in Host simultaneously, with a significantly larger return.

### Follow-up exports classified

- Desktop-attached SSH/WSL/Docker Remote resource humanist, component archive and progress `HEAD` Completed export classification: app-managed Download, reused version of the host life cycle transport, but by visible `RemoteAssetNetworkPort` Injection, do not set global dispatcher.
- Bot, Telemetry, Repo Snapshot Object Uploading and Other Naked `fetch` Whether App agents should be followed, and export classification still needs to be done separately; Not a global dispatcher to respond in advance to products.
- The system agent is not Host app-managed API The hidden source. (a) Maintaining a direct connection as space is available; If you want to add a system fallback in the future, you have to define a different boundary of trust from that of Electron embededbrowser.

## Structure contract

### Boundary Chart

```text
setting.json
  httpProxy / httpProxyNoProxy / httpProxyCaCertPath
                 |
                 | Host reads and freezes asynchronously when constructing a network exit for the first time
                 v
       HostApiNetworkPolicySnapshot
                 |
                 v
        request-scoped fetch transport
          | final URL -> No Proxy?
          |             | yes -> direct dispatcher + optional CA
          |             ` no  -> proxy dispatcher + optional CA
          v
             NodeApiClient
          /       |        \
       OAuth   Coding Plan  client-scenes / provider / usage / feedback

Reuse the transport via an explicit port:
  desktop-attached remote manifest / component archive / progress HEAD

Not entering this boundary:
  Electron Session | Agent/CLI | Bash/stdio MCP | Bot direct fetch
  telemetry direct fetch | object-upload fetch | RPC/WS/SSH | relay
```

### Decision D1: no change in authority

** Selection**: Host read-only `AppSettings.httpProxy`,`httpProxyNoProxy`,`httpProxyCaCertPath`; Empty values for direct links or defaults TLS Trust. Continues to clean up standard proxy and CA variables for user shell.

** Reason**: with existing app/provider The rules of network isolation are consistent and avoid the acquisition of invisible, non-diagnostic behaviour from start-up shell.

** Not selected**: cancelled `sanitizePixCodeRuntimeEnv` Clean-up of standard network variables; Use `NODE_USE_ENV_PROXY`.

### Decision D2: Use request level dispatcher, without setting process global dispatcher

**Selection**: `packages/services` Node. HTTP Provider Boundary Creation proxy-aware Fetch, pass. `NodeApiClientOptions.fetchImpl` Injecting. Proxy Mode Use `undici` the visible dispatcher; The straight-link mode retains the straight-link dispatcher.

** Reason**: change only to already declared external operations API Harmonized export requests, with retention relying on injection and testing replacement capabilities.

** Not selected**: call on Host startup `setGlobalDispatcher`. It will take over requests for remote server detection, Bot, telemetry, upload and localhost, and request additional product decision-making and regression matrix.

### Decision D3: Freeze configuration by Windows Host Life Cycle

** Option **: Each Windows Host first needs a web-based strategy, read settings, CA files and construct non-transformable snapshots by flying Promise step; Use the snapshot again within the same Host life cycle. The settings are modified and will be restarted by the next application/host.

Policy is Host Colletion RPC Hosting resources: local collection and desktop-attached Remote integration during their respective registration life cycle, disposer; Sync Quit Trigger best-effort Destroy, wait exit exit. Transport may not be registered as a renderer-able business service, or simply rely on the process to exit the recycling connector pool.

Reason \*\*: Maintaining the existing "effective after restart" contract on the set page to avoid each request to read the disk and also to avoid requests for intermediate switching of the connectors pool.

** Failed boundary**: current request failed when reading settings failed without cached project; Follow-up requests can be reread and retried. Visible configuration exists but the agent or CA is not valid and must reach the request without retreating silently.

### Decision D4: Rewrite endpoint before export

**Selection**: `NodeApiClient` We'll use the existing rules to make the defaults. PixCode Endpoint rewrites the current valid endpoint, then the final URL Execute No Proxy and Dispatcher selections.

** Reason**: No Proxy must match the real target and cannot match the production domain name before rewrite.

### Decision D5: No Proxy and Custom CA is consistent with the existing explicit semantics

**Selection**: No ProXy support `*` Exact host, host: port,`.example.com` and `*.example.com`; After hit, you only bypass the agent, not the custom CA. Custom CA is also used for direct connection TLS, HTTPS Proxy and HTTP CONNECT The goal after that. TLS.

** Failed boundary**: Strategicly managed requests return to a structured network error when CA files do not exist, readable or unreconciled; Can not close temporary folder:%s TLS Verify.

### Decision D6: Local and remote workspace owner borders remain unchanged

**Selection**:

- local: `createLocalServices` It's... `NodeApiClient` Use the Host policy.
- desktop-attached SSH/WSL/Docker: Far Agent/Document IO remains unchanged; Desktop Host app-global OAuth, provider, usage, Coding Plan Use the same kind of host policy as the client scenes.
- Server remote: Continue to use server authoritative services, not being exported from the desktop Host.
- Cell phone. `/remote`: Only existing shared-host attachment; Do Not Add Agent, Host, Relay status or network configuration protocol.

### Decision D7: Low frequency and dissensitisation of diagnostic logs

** Option **: A record of up to one life cycle log of the success or failure of the strategic snapshot construction; Request level export option only allowed `debug`, field only contains `mode` Post-sensitization target host, agent host, No Proxy hit and Custom CA enabled, no record of proxy documents, complete URL I'm not sure if I'm going to be able to do this, but I'm not going to do it.

## Impact Brief

### Feature Summary

| Field            | Value                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------- |
| Developer intent | Let Host External Operations API Follow the setup page visible proxy policy           |
| Capability       | Host app-managed API network policy                                                   |
| Change layer     | commit-effect, validation                                                             |
| Operating mode   | planning                                                                              |
| Primary seeds    | `NodeApiClient`,`createLocalServices`,`createRemoteWorkspaceServiceCollection`        |
| Out of scope     | Global Dispatcher, Naked `fetch` Governance, UI, protocols, session/replayable Status |

### UI Surface Matrix

| User scenario              | UI entry                                                         | Shared implementation            | Display/draft owner      | Default/inherit source | Validation/gating              | Commit action           | Authority/persistence | Mode boundary                                                        | Must remain isolated from               |
| -------------------------- | ---------------------------------------------------------------- | -------------------------------- | ------------------------ | ---------------------- | ------------------------------ | ----------------------- | --------------------- | -------------------------------------------------------------------- | --------------------------------------- |
| Configure Proxy            | Settings / General / Network                                     | `GeneralSectionContent`          | SettingsPage local draft | `AppSettings`          | setting schema + normalization | `settingService.update` | `setting.json`        | dsktop settings; After restart Host/Agent/Session Apply Individually | Shell Environmental Invisible Agent     |
| Outlook Login              | Login portal for provider                                        | `OAuthService` + `NodeApiClient` | OAuth pending state      | Host policy snapshot   | state, callback, network/TLS   | token exchange          | credential repo       | Local with desktop-attached Local identity of remote                 | Server remote identity and remote Agent |
| Back-office operations API | Coding Plan The portals, scenes, provider, usage, feedback, etc. | shared `NodeApiClient`           | Operational services     | Host policy snapshot   | URL, No Proxy, TLS, timeout    | API request             | All operations owner  | No change. desktop/mobile delivery                                   | Bot, Telemetry, object upload           |

### Feature Relationships

| Rank           | From                     | Semantic edge               | To                                            | Condition                 | Why inspect it                | Evidence                                        |
| -------------- | ------------------------ | --------------------------- | --------------------------------------------- | ------------------------- | ----------------------------- | ----------------------------------------------- |
| must-inspect   | desktop network settings | supplies explicit policy to | Host API network policy                       | next Host lifecycle       | Configure Authority           | `settingService.ts`, Setting Pages              |
| must-inspect   | Host API network policy  | injects transport into      | `NodeApiClient`                               | app-managed HTTP(S)       | Unified fixes                 | `nodeApiClient.ts`                              |
| must-inspect   | Host API network policy  | wires into                  | local and desktop-attached remote collections | local app-global services | Two cent assembly points      | `node.ts`,`remoteWorkspaceServiceCollection.ts` |
| conditional    | endpoint switching       | rewrites before             | proxy/No Proxy selection                      | dev/test override         | It has to match the end. URL  | `NodeApiClient.request`                         |
| invariant-only | Host API network policy  | must not alter              | desktop-continuous / web-remote-replayable    | all requests              | No session status change      | Structure Document                              |
| invariant-only | Host API network policy  | must not become global      | direct fetch / WS / SSH / RPC                 | first phase               | Control the backside.         | List of current direct exports                  |
| evidence-only  | Host API network policy  | covered by                  | focused unit/integration tests                | implementation            | Proof, not product dependence | Below                                           |

### State Owners And Commit Sinks

| State/fact                      | Draft/display owner  | Authoritative owner | Commit command/service   | Persistence/cache                  | Evidence                              |
| ------------------------------- | -------------------- | ------------------- | ------------------------ | ---------------------------------- | ------------------------------------- |
| proxy / no-proxy / CA path      | SettingsPage         | `AppSettings`       | `settingService.update`  | `setting.json`                     | `settingService.ts`                   |
| effective Host policy           | none                 | Window Host process | lazy snapshot creation   | process-memory snapshot + disposer | planned provider boundary             |
| OAuth pending callback          | OAuth UI/service     | `OAuthService`      | `handleCallback`         | process memory + credential repo   | `oauthService.ts`                     |
| remote workspace app-global API | remote UI projection | desktop Window Host | local service collection | local settings/credentials         | `remoteWorkspaceServiceCollection.ts` |

### Must-Preserve Invariants

| Invariant                                                                                     | Surfaces/modes        | Proof needed                                 | Evidence                     |
| --------------------------------------------------------------------------------------------- | --------------------- | -------------------------------------------- | ---------------------------- |
| Host operations when no visible agent is configured API Keep going straight.                  | all                   | direct test                                  | `HAP-001`                    |
| The obvious agent fails to return to the straight company.                                    | forced-proxy network  | capture upstream direct connection count = 0 | `HAP-004`                    |
| desktop-attached Local identity of remote API Use desktop policy, server remote not overwrite | remote modes          | wiring tests                                 | `HAP-008/009`                |
| No change. Agent, Electron Session Bot, Telemetry, object upload                              | all                   | dependency and regression checks             | `HAP-010`                    |
| No change. continuous/replayable, workspace activity or session status                        | desktop/mobile/remote | no protocol/schema/state diff                | static diff + existing tests |

### Codegraph Evidence

There are no callable codegrap tools available in the current environment; Press skill's fallback to use exact symbol/text Track, expand depth 2.

| Seed                    | Query             | Direct callers / key path                                                       | Depth | Interpretation                                 |
| ----------------------- | ----------------- | ------------------------------------------------------------------------------- | ----- | ---------------------------------------------- |
| `createNodeApiClient`   | callers           | `createLocalServices`,`createRemoteWorkspaceServiceCollection`                  | 1     | Two must connect.                              |
| `NodeApiClient.request` | callers/consumers | OAuth, provider, Coding Plan, usage, client scenes, feedback, snapshot metadata | 2     | Shared business API Exports                    |
| `settingService.get`    | key path          | AppSettings -> lazy Host policy snapshot                                        | 2     | Set authority and restart semantics            |
| direct `fetch`          | text inventory    | Bot, telemetry, object upload, off-peak, system probe                           | 1     | Evidence items; Not dependent on this product. |

### Graph Drift And Delta

Existing online strategy for electron renderer/ embedded Browner only, no host app-managed API Network policy nodes. Add independent character, service, environment and edge to the planning phase without expanding the semantics of the existing Browner capacity.

## Case Planning

### Clarification Log

| Round | Question                                                             | User answer                                                                              | Boundary fixed                                     | Follow-up needed |
| ----- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------- |
| 1     | The amount of modifications and the range of impacts covered by Host | User continues to call `pixcode-plan`; Follow suggested scoped `NodeApiClient` Programme | Fix it first. app-managed API No global dispatcher | no               |

### Boundary Decisions

| Boundary        | Decision               | Includes                        | Excludes / prunes          | Source               |
| --------------- | ---------------------- | ------------------------------- | -------------------------- | -------------------- |
| transport scope | scoped fetch injection | `NodeApiClient` consumers       | global/direct fetch        | code + risk analysis |
| config source   | AppSettings only       | proxy/no-proxy/CA               | ambient shell/system proxy | existing spec        |
| activation      | next Host lifecycle    | local + desktop-attached remote | live hot swap              | settings UI contract |
| remote owner    | keep current authority | desktop app-global services     | server remote override     | architecture docs    |

### Dimensions And Candidate Combinations

| Candidate ID | State                                 | Event                           | Target/surface                 | Expected guard/effect                               | Status   | Notes                  |
| ------------ | ------------------------------------- | ------------------------------- | ------------------------------ | --------------------------------------------------- | -------- | ---------------------- |
| HAP-001      | no explicit policy                    | API request                     | PixCode endpoint               | direct, existing behavior                           | accepted | baseline               |
| HAP-002      | explicit proxy                        | OAuth callback                  | final token URL                | exactly one proxied request                         | accepted | core ticket            |
| HAP-003      | proxy + matching No Proxy             | API request                     | exact/suffix/host: port target | direct, CA still applies                            | accepted | bypass semantics       |
| HAP-004      | unreachable proxy                     | API request                     | external endpoint              | structured failure, zero direct fallback            | accepted | security invariant     |
| HAP-005      | custom CA, no proxy                   | HTTPS request                   | private CA endpoint            | direct TLS succeeds                                 | accepted | direct CA              |
| HAP-006      | proxy + custom CA                     | CONNECT request                 | private CA endpoint            | tunnel TLS succeeds                                 | accepted | enterprise path        |
| HAP-007      | settings changed during Host lifetime | later request                   | same Host                      | old snapshot until restart; new Host uses new value | accepted | restart contract       |
| HAP-008      | desktop-attached remote               | local OAuth/Coding Plan request | desktop Host local service     | desktop policy applies                              | accepted | local authority        |
| HAP-009      | server remote                         | remote-owned API request        | server service                 | desktop Host policy does not replace it             | accepted | authority isolation    |
| HAP-010      | explicit proxy                        | non-ApiClient direct fetch      | Bot/telemetry/object upload    | unchanged in this phase                             | accepted | scope guard            |
| HAP-011      | endpoint override + No Proxy          | request                         | rewritten endpoint             | match final URL                                     | accepted | ordering               |
| HAP-012      | timeout/abort                         | proxied streamed response       | ApiClient                      | existing abort/timeout/stream behavior preserved    | accepted | transport parity       |
| HAP-013      | system/shell proxy only               | API request                     | Host                           | ignored; direct                                     | accepted | sanitization invariant |

### Pruning Decisions

| Decision ID | Pruned combinations                  | Guard/invariant                                            | Product reason                                     | Representative coverage               |
| ----------- | ------------------------------------ | ---------------------------------------------------------- | -------------------------------------------------- | ------------------------------------- |
| P-001       | proxy x every business service       | all share injected `NodeApiClient`                         | avoid duplicated business tests                    | OAuth + generic client + wiring tests |
| P-002       | desktop/mobile delivery permutations | no protocol/state changes                                  | network transport is below RPC business semantics  | static boundary check                 |
| P-003       | every remote target type             | SSH/WSL/Docker share desktop-attached app-global authority | representative desktop-attached remote wiring test | `HAP-008`                             |
| P-004       | direct-fetch product behaviors       | outside scoped transport                                   | requires separate owner decision                   | `HAP-010` invariant only              |

### Accepted Cases And Evidence

| Case ID     | Setup                                    | Action                                    | Assertions                                    | Evidence layers            | E2E status |
| ----------- | ---------------------------------------- | ----------------------------------------- | --------------------------------------------- | -------------------------- | ---------- |
| HAP-001     | no settings                              | request test server                       | direct success, no proxy agent                | unit + network             | planned    |
| HAP-002     | local CONNECT proxy; direct route denied | complete OAuth token request              | proxy observes final URL; response succeeds   | unit + integration/network | planned    |
| HAP-003     | explicit bypass patterns                 | request matching and nonmatching targets  | correct dispatcher chosen                     | unit                       | planned    |
| HAP-004     | dead proxy                               | request reachable direct upstream         | fails without upstream hit                    | integration/network        | planned    |
| HAP-005/006 | private CA endpoint; direct/proxy        | request endpoint                          | TLS succeeds only with configured CA          | integration/network        | planned    |
| HAP-007     | write setting after first request        | second request, then recreate Host/client | old/new lifecycle policies observed           | unit                       | planned    |
| HAP-008/009 | remote collection fixtures               | resolve local and server-owned services   | correct client authority                      | wiring unit                | planned    |
| HAP-010     | direct fetch spy                         | construct scoped client                   | global fetch/dispatcher unchanged             | unit/static                | planned    |
| HAP-011     | test endpoint rewrite                    | request production URL                    | No Proxy sees rewritten origin                | unit                       | planned    |
| HAP-012     | slow/stream server                       | abort and timeout                         | current `ApiError`/stream semantics preserved | unit + network             | planned    |

No requirements formal-proof Or conversion E2E handoff; This change does not add a combination of product status, command, snapshot or replayable. The real Windows enforcement agent smoke is a pre-publishing additional authentication, not a substitute for a definitive local agent integration test.

## Order of achievement (test first)

1. For Post Policy Snapshots request-scoped Fetch Write Failed Tests: Direct Company, Agent, No Proxy, CA, fail-closed, abort.
2. Yes. `NodeApiClient` Write endpoint rewrite post-routing and injection tests.
3. Achieved `packages/services` Host within API network provider; Disables syncing files.
4. Access `createLocalServices` Reconnect. desktop-attached Remote's in-house services are assembled and transport closes are included in the simultaneous/waiting release of two types of resource.
5. Add assembly/separation tests to confirm no call `setGlobalDispatcher`, server remote and direct fech remain the same, dispatcher does not leave open handle.
6. Conducting targeted testing, `pnpm typecheck`,`pnpm lint`; Do the Windows enforcement agent smoke when running.

## Risk and Rollback

| Risk                                             | The way it's going to be.                                            |
| ------------------------------------------------ | -------------------------------------------------------------------- |
| Error Proxy Localhost / Intranet / remote server | Scoped client + No Proxy + Global Dispatcher                         |
| Endpoint override matching error                 | rewrite-before-routing Test                                          |
| Leaking straight after agent failure             | fail-closed Integrated test, direct upstream hit                     |
| CA covers only one segment TLS                   | direct, HTTPS proxy, CONNECT Separate authentication                 |
| Connection pool or dispatcher leak               | Host Lifecycle holds and closes on service notice; Test open handles |
| Set thermal update semantic drift                | immutable lifecycle snapshot, set the text file to remain unchanged  |

Rollback just takes off. `NodeApiClient` Most policy input; No schema, protocol, certificate, settings or data migration, already electron Session and Agent The network path is not affected.

## Achieving conclusions

Owner, configuration source, domain, activation time, remote boundary, failure mode, testing and rollback have all been achieved and closed. Whether or not other post-naked Internet exports should follow App agents still have to be classified on a case-by-case basis and may not be smuggled through the global despatcher. Remote resource downloads have been used as a visible port consumer according to the independent spec portal, without changing the remaining exports of Bot, Telemetry, object upload, etc.
