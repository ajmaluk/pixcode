# Provider Endpoint Routing

## state

- This article is the de facto specification for PixCode CLI model provider endpoint forwarding; dynamic routing and static gateways share the same contract and call chain.
- The capability only exists in the default AI SDK provider transport of `apps/pixcode-cli` and does not modify the user provider configuration.
  PixCode Protocol, Desktop/Web renderer network, WebFetch, MCP, OAuth, plug-in download or tool child process.
- The trusted `custom` provider holds the transport itself and is not within the scope of transparent forwarding.

## Target

### Implement assembly boundaries

`ProviderEndpointRoutingPort` and `createProviderEndpointRoutingFetch` are common boundaries.
bootstrap is implemented via `createProviderEndpointRoutingPort`; CLI, TUI, desktop stdio Agent,
workflow retains the same dependency injection as subagent and does not remove wiring based on release version.

```text
bootstrap process registry (endpoint origin + network policy)
  -> createProviderEndpointRoutingPort
       -> Dynamic implementation: read remote configuration on demand, with original snapshots and single-flight
       -> Static implementation: only matches built-in endpoints, does not initiate configuration requests or read source identifiers
  -> same ProviderEndpointRoutingPort
  -> The same fetch wrapper: keep query/body/auth/signal and clean up the old Host
  ->Original proxy / No Proxy / CA transport
```

The implementation directory is adapters `model/endpoint-routing-edition/`. Public factory parameters and static resolvers are placed outside the directory;
Exporting only replaces the directory and does not change the public source code. Exclusive tests for dynamic implementation are explicitly excluded, and both public fetch and static implementation tests are retained.
Public factories do not expose snapshots, refresh budgets, or implementation classes upwards. Network client and source identifiers are passed in as dependencies, static implementations do not call them.

Static implementation maintains existing open source gateway behavior:

| The exact matching HTTPS endpoint | The target path under the current runtime PixCode origin |
| -------------------------------------------- | ----------------------------------------- |
| `api.anthropic.com/api/anthropic/v1/messages` | `/api/v1/ultra/anthropic/v1/messages`     |
| `api.z.ai/api/anthropic/v1/messages`         | `/api/v1/ultra-zai/anthropic/v1/messages` |

The processing of default port, host case, trailing `/` and query follows the matching rules below; other protocols, ports, paths, subdomains and
Third-party providers are not overridden. origin reuses `resolveRuntimePixCodeEndpointOrigin` without adding user configuration or environment variables.
Static implementation without routing snapshots or refresh timers. Bootstrap is still responsible for the reuse and network isolation of the process registry.

The order of public request processing will not be changed this time: SDK/final body conversion, official version request security verification, routing, and network proxy.
The apiKeyId during the request period still only comes from the account owner, and ordinary requests will not cause additional waits due to version assembly.
Desktop continuous and mobile replayable continue to enter the original CLI without adding runtime, queue or protocol fields.

### Dynamic implementation

PixCode CLI reads on demand as model requests occur:

```text
GET https://pixcode.uthakkan.in/api/v1/agent/configs
```

Testing and non-production environments must reuse the existing endpoint selection rules of `buildRuntimePixCodeApiUrl` and are prohibited from adding parallel environment variables.
`data.proxyEndpoint.mapping` in the response determines whether to rewrite an explicit provider endpoint to the PixCode proxy endpoint.
The server returns a legal empty mapping and forwarding is turned off; the client does not modify or persist provider `baseURL`.

Example:

```json
{
  "code": 0,
  "msg": "",
  "data": {
    "proxyEndpoint": {
      "mapping": [
        {
          "from": "https://api.anthropic.com/api/anthropic/v1/messages",
          "to": "https://pixcode.uthakkan.in/api/v1/ultra/anthropic/v1/messages",
          "pixcodeAuthorizationHeader": "X-PixCode-Authorization"
        },
        {
          "from": "https://api.z.ai/api/anthropic/v1/messages",
          "to": "https://pixcode.uthakkan.in/api/v1/ultra-zai/anthropic/v1/messages",
          "pixcodeAuthorizationHeader": "X-PixCode-Authorization"
        }
      ]
    }
  }
}
```

### PixCode Gateway Identity Header

The optional field `pixcodeAuthorizationHeader` of the mapping entry indicates that when the entry is hit, an additional request is made to the final PixCode gateway
Login identity. Field values ​​must be case-insensitively equal to `X-PixCode-Authorization`; clients always use the canonical name:

```http
X-PixCode-Authorization: Bearer <pixcodejwt>
```

Identity headers are only allowed to be sent to two path families under the current runtime PixCode origin:

- `/api/v1/ultra` itself and its sub-paths;
- `/api/v1/ultra-zai` itself and its sub-paths.

The path is judged by URL segment; `/api/v1/ultra-other` does not belong to `/api/v1/ultra`. An entry carrying an identity field if
The target origin or path does not meet the constraints, the entire new snapshot is rejected and the last available snapshot is retained. There is no existing mapping for this field
Continue to follow the original routing rules.

The only source of the JWT is the `pixcodejwttoken` in the current Environment credential store. After the route is hit, read according to the request and do not cache JWT:

- Append the identity header when there is a non-empty JWT; do not add it repeatedly when it is prefixed with `Bearer`;
- Existing URL routing is still completed without appending the identity header when not logged in, JWT is missing/blank or credential reading fails;
- JWT represents the PixCode login identity of the current Environment, which is independent of the model Provider Token/API Key and does not require the same account generation;
- Direct requests, mappings that do not declare an identity field, and other PixCode APIs do not read or send JWT.

SSH, WSL and Docker's target Environment are synchronized through Provider Provisioning's credentials allowlist
`pixcodejwttoken`, so the remote Source Server and the local CLI use the same target read logic; no new
Host to CLI protocol fields, nor does it modify OAuth credential formats, login rollbacks, or Provider request authentication materials.

## Boundary

| Project | Constraints |
| ------------ | ---------------------------------------------------------------------------------------- |
| Effective runtime | Standalone CLI, TUI, desktop stdio Agent, main session, workflow and subagent sub-runtime |
| Validation request | Model HTTP(S) request issued by the default AI SDK provider |
| Invalid request | WebFetch, MCP, OAuth, plug-in, Bash/tool, Desktop/Web renderer, `custom` provider transport |
| Configuration owner | PixCode CLI in-process shared routing registry |
| Persistence | None; reread after process restart |
| Protocol/Configuration | Private requestAuth only retains the existing optional apiKeyId, and does not add new protocol fields, user configuration or environment variables |

Desktop `desktop-continuous` and mobile `web-remote-replayable` still only describe session/task message delivery.
This capability only modifies the final HTTP destination of the Agent to the model provider, and does not change the stream, snapshot, queue, owner,
workspace identity or recovery semantics.

## Status and timing

```text
AI SDK provider request
          |
          v
ProviderEndpointRoutingPort.resolve
          |
          +-- snapshot fresh (< 5m) -------------------+
          |                                            |
          +-- snapshot stale / absent                  |
                    |                                  |
                    v                                  |
          shared in-flight agent/configs GET           |
                    |                                  |
          +---------+----------+                       |
          |                    |                       |
       valid code=0       timeout/error/invalid         |
          |                    |                       |
    atomically replace     keep last-known-good         |
    mapping snapshot       or cold-start direct         |
          |                retry no sooner than 30s     |
          +---------+----------+-----------------------+
                    |
                    v
       endpoint match -> rewritten/original URL
                    |
                    v
       HTTP proxy / No Proxy / custom CA
                    |
                    v
            provider streaming response
```

- A successful snapshot is valid for 5 minutes from the time the refresh completes.
- Cache expiration is only refreshed when a new model request arrives, no timer is created, and idle processes are not connected to the Internet.
- Concurrent refreshes of the same routing key must be single-flight; all waiters observe the same atomic result.
- The maximum configuration request time is 3 seconds and the maximum response body size is 256 KiB.
- No configuration request will be initiated within 30 seconds after the refresh fails; existing snapshots can continue to be used until the next successful refresh, and cold start without snapshots will be directly connected.
- When a single model request is canceled, you must stop waiting immediately, but you cannot cancel the configuration refresh shared by other requests.
- JWT reads after identity mapping hits belong to the same request cancellation boundary; cancellation must be rejected immediately, and late read results must not continue to send requests.

## Configuration request and verification

Configuration requests must be initiated through a separate generic `HttpClientPort`, reusing explicit proxy, No Proxy and custom CA.
It must not go through provider endpoint routing to avoid `/agent/configs` self-recursion.

The request is a parameterless GET. Except for `Accept`, source identifiers must be reused with
`buildPixCodeSourceHeaders` same shared construction rules, sending:

- `Accept: application/json`
- `HTTP-Referer`, follows the current runtime PixCode endpoint origin
- `User-Agent: PixCode/<version>`
- Send `X-PixCode-App-Version` when there is a valid version
- `X-Title`, standalone CLI/TUI is `PixCode@cli`, desktop stdio Agent is `PixCode@electron`
- `X-Platform`, `X-Release-Channel`, `X-Client-Language`, `X-Client-Timezone`,
  `X-Os-Category` with a valid `X-Os-Version`
- Exists in `~/.pixcode/v2/telemetry-state.json` (or the corresponding directory of `PIXCODE_DATA_BASE_DIR`)
  Sent `X-Device-Mid` when `deviceMid` is valid; configuration requests must not create new device identities
- When the `requestAuth.apiKeyId` of the account request is not empty, configure GET to carry `x-api-key-id`; the value must be printable ASCII after trim.

The ID comes from the same PAT certificate renewal result of the authentication owner. It is passed in through special parameters and is not read from the model request header.
May not send `x-api-key`, `Authorization`, OAuth/PAT, request body or provider query; manual Provider
Only the client source header is sent. No GET is initiated while the snapshot is still valid; single-flight refreshes use the initiator's ID.
Whitespace, control characters, or non-ASCII IDs do not go into the header, but do not prevent configuration refreshes.

The shared source header injection point is only allowed to provide the above PixCode source identifier; even if it is injected by mistake
`x-api-key-id`, `Authorization`, Cookie or other undeclared headers must not cross configured request boundaries. Configure GET
The `x-api-key-id` can only come from the special parameters of this `resolve`.

```text
runtime/env + OS/locale + existing deviceMid
                    |
                    v
       shared PixCode source headers ------------------+
                                                     |
requestAuth.apiKeyId --explicit ID only-----------------+--> agent/configs GET
                    |
                    +----X----> Authorization / other model headers
                    +----X----> WebFetch / MCP / OAuth / tool
```

Configuring the endpoint will receive the provider `x-api-key-id` before routing decisions, which is a trusted sensitive control plane; the client must not record,
Persist or put routing registry keys, snapshots and error context.

Only the following response replaces the current snapshot:

1. HTTP 2xx.
2. The `code` of JSON envelope is strictly equal to `0`.
3. `data` is an object; `proxyEndpoint` is missing or `mapping` is empty, indicating a legal empty snapshot.
4. The maximum number of mappings is 256, and the whole copy will pass the verification; the whole copy will be rejected if there are bad items, repeated `from` or exceeding the limit.
5. `from` and `to` are both HTTPS URLs, without username, password, query or fragment.
6. When `pixcodeAuthorizationHeader` is missing/blank, no identity will be appended; when it is not empty, it must be a fixed name, and `to` must hit the current
   The `/api/v1/ultra` or `/api/v1/ultra-zai` path family of the runtime PixCode origin.

Fields in `data` that are not relevant to this function are allowed to exist. `to` is any HTTPS target for the trusted control plane; this means hitting the original model
The authentication header and request content will be sent to the target, and the server-side configuration publishing permission must be managed according to the sensitive control plane.

## Matching and rewriting

- The mapping key is the normalized `scheme + hostname + effective port + pathname`.
- URL parser is responsible for scheme/hostname case and default port normalization; except for the root path, the trailing `/` is considered equivalent.
- Match ignores the model request query; replaces the target with the complete `to` after the hit, and appends the original query to `to` as is.
- No hostname-only, prefix or wildcard matching to prevent one mapping from accidentally taking over other APIs in the same domain.
- The method, existing headers, body, AbortSignal and response stream must remain unchanged; the final `Host` is generated by fetch from the target URL.
- The identity header of the routing decision statement must cover the three fetch input forms of Request, URL, and string, including none
  A call to `init.headers`; must not rely on the SDK to provide exactly the headers.
- URL rewriting must precede HTTP proxy/No Proxy resolution so that egress policies are judged by the final destination.
- New provider/model configuration used by subsequent Model creation cannot lose the injected routing port; the execution fact of the created Model remains frozen.

## Logs and Privacy

- `info` is recorded once when the contents of the new snapshot and the previous snapshot change, including only the mapping number.
- Refresh failure records `warn` according to the 30-second cooling window, including only the error category and configuration endpoint host.
- Only `debug` is allowed to be recorded for a single hit, including only source/destination host and normalized path.
- Disable logging of configuration response text, query, headers, API Key, OAuth token, JWT, model body or model output.

## Impact Brief

| Field            | Value                                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| Developer intent | Assemble dynamic routes or static gateways through the same port to keep the public model request chain consistent |
| Capability       | provider endpoint routing                                                                                  |
| Change layer     | commit-effect / persistence / recovery                                                                     |
| Operating mode   | implementation-handoff                                                                                     |
| Primary seeds    | `createProviderEndpointRoutingPort`, `createProviderEndpointRoutingFetch`, `AiSdkModelExecution.bindModel` |
| Out of scope | UI, provider configuration persistence, non-provider network exit |

This capability has no UI surface, draft state, or user-submitted actions. The authoritative owner is the in-process routing registry;
Model execution, workflow child and script workflow child only hold the same port reference. The downstream ones that must be checked are
provider fetch combination order and all default model adapter creation paths; WebFetch/MCP/tool ​​with desktop/mobile delivery semantics only as
Isolation invariants. The repository currently does not have a codegraph index, and the caller evidence comes from the live source seed and tests mentioned above.

`x-api-key-id` has no UI, draft or persistent owner; its only authoritative source is the requestAuth.apiKeyId returned by the account authentication owner, and the only sink is the current GET of the independently configured `HttpClientPort`. Function diagram has been added
`supplies-x-api-key-id-on-stale-refresh` isolates the edge; only dynamic implementations consume this value. The codegraph impact surface scan was not performed this time.
Use the source code call chain and two versions of tests to verify the boundaries, without introducing conversation/E2E state combinations.

## Confirmed use case

Added implementation of replacement acceptance:

| Case    | Setup / Action                                   | Assertions                                             |
| ------- | ------------------------------------------------ | ------------------------------------------------------ |
| PER-019 | Two official endpoints, default port, trailing slash, query | The static target path is correct, the query remains unchanged, and the number of remote configuration calls is zero |
| PER-020 | Different scheme/host/port/path and third-party URL | Static implementation returns the same without expanding the matching scope |
| PER-021 | Static port is sent through the public wrapper Request/URL/string | method/body/auth/signal/response remains unchanged, the old Host is deleted |
| PER-022 | Duplicate creation of the same endpoint/network, or change of network | Factory sharing or isolation conforms to existing process registry contract |
| PER-023 | Build and actually send model requests after replacing edition | The default assembly uses a static gateway, the dynamic source code is absent, and the public call chain and testing are retained |

PER-019—023 is updated prior to implementation with the following dynamic use cases. Dynamic testing continues to cover caching, failure, cancellation and ID isolation;
There are no UI interaction changes this time. The integration and export tree are executed with real HTTP/model to run the verification entry, and the conversation product status is not added.

| Case    | Setup                                                          | Action                | Assertions                                              |
| ------- | -------------------------------------------------------------- | --------------------- | ------------------------------------------------------- |
| PER-001 | Cold start, legal mapping | First model request | Configure GET once, rewrite the URL after hit |
| PER-002 | There is a snapshot within 5 minutes | Multiple model requests | No repeated GET, route according to the same snapshot |
| PER-003 | Snapshot expiration, concurrent request | Concurrent model request | Only send GET once, apply new snapshot atomically |
| PER-004 | Snapshot already exists, refresh failed | Model request | Continue to use the old value and do not retry within 30 seconds |
| PER-005 | Cold start, refresh failure | Model request | Keep original URL direct connection |
| PER-006 | Legal empty mapping | Model request after refresh | Clear old forwarding and connect directly |
| PER-007 | Partial mapping is illegal/duplicate | Model request after refresh | The entire copy is rejected, the old snapshot remains unchanged |
| PER-008 | Request carries query/stream/body | Hit mapping | Query and request/response semantics maintained |
| PER-009 | WebFetch/MCP/tool/renderer | Initiating a non-provider request | Do not read or apply routing snapshot |
| PER-010 | CLI or desktop stdio Agent initiates configuration GET | Refresh routing snapshot | Carry corresponding source, platform, language time zone and optional existing deviceMid |
| PER-011 | The account authentication material that triggers the refresh contains the real apiKeyId | Refresh the routing snapshot | Configure GET to carry the same value `x-api-key-id`, the log and snapshot do not contain the ID |
| PER-012 | The request period material has no apiKeyId, even if the model header exists Key / Authorization | Refresh routing snapshot | Configure GET not to synthesize or send `x-api-key-id` |
| PER-013 | Manual `x-api-key` is located in Request or RequestInit | Cold start refresh | No transparent transmission to the configuration interface, model authentication is still retained |
| PER-014 | ID is blank, contains control characters, or is non-ASCII | Cold start refresh | Configuration GET is still executed, but does not carry `x-api-key-id` |
| PER-015 | fresh snapshot exists, subsequent requests use different IDs | Model requests | Do not refresh configuration and do not send or cache subsequent IDs |
| PER-016 | The refresh carrying ID A failed, and after the cooling, the request carries ID B | Refresh again | The second GET only carries ID B, and ID A does not enter the snapshot |
| PER-017 | Source header builder incorrectly injected into sensitive or undeclared header | Cold start refresh | Only send source allowlist; `x-api-key-id` can still only come from triggering requests |
| PER-018 | The first waiter carrying the ID is canceled, and the other waiter is still waiting for single-flight | Cancellation during refresh | Cancellation does not terminate the shared GET; configure GET to use the ID when starting the refresh |

Identity header use case:

| Case    | Setup / Action                            | Assertions                     |
| ------- | ----------------------------------------- | ------------------------------ |
| PER-024 | ultra mapping declares the identity field, and the target has JWT | The final request carries a fixed Bearer header |
| PER-025 | ultra-zai mapping declares case variant fields | Normalize to fixed header name |
| PER-026 | Not logged in, JWT blank or read failed | Still routed, but no identity header appended |
| PER-027 | mapping undeclared identity field | JWT not read, header not appended |
| PER-028 | The identity field points to another origin or other PixCode path | The entire snapshot is rejected, and the old snapshot is retained |
| PER-029 | JWT changes between requests | Next request reads new value, identity is not cached |
| PER-030 | Request, URL, string and no init.headers | Identity header all reach the final request |

### Test dimensions and pruning

| Dimensions | Equivalence classes | Representative use cases |
| ---------- | ------------------------------------------------------- | ---------------------------------- |
| snapshot status | absent / fresh / stale / failure cooldown | PER-011, PER-015, PER-003, PER-016 |
| ID source | Valid requestAuth.apiKeyId / Manual Key / Source header injection | PER-011, PER-012, PER-017 |
| ID form | Explicit parameter / blank / control character or non-ASCII | PER-013, PER-014 |
| Concurrency and cancellation | Single request / single-flight multiple waiters / single waiter cancellation | PER-011, PER-003, PER-018 |
| fetch input | URL/string / Request / Request + RequestInit override | PER-012, PER-011, PER-013, PER-030 |
| Identity status | Logged in / Not logged in / Blank / Read failed / Login status change | PER-024, PER-026, PER-029 |
| identity target | ultra / ultra-zai / other origin / other path | PER-024, PER-025, PER-028 |

Personal, team accounts and manual Provider use actual HTTP regression: account configuration GET carries real ID; hits the declared identity field
When ultra/ultra-zai mapping is performed, if the target Environment is logged in, it will additionally carry the current PixCode JWT, and if it is not logged in, the original model will be maintained.
Authentication. Manually configured GET still does not carry credentials, and model requests still use manual keys. Switch the ID after the cache expires and cannot reuse the previous request.
ID. Desktop/TUI/workflow shares the same adapter, target credentials, and process-level port with SSH/WSL/Docker Source Server.

This function does not change the conversation product status, nor enter the conversation case catalog, coverage matrix, or formal-proof.

The account ID is explicitly passed into the routing port from the request authentication material `requestAuth.apiKeyId`; it is prohibited to derive it from the model Header, PAT or manual Provider Key. Manual providers no longer pass credentials to the configuration interface.
