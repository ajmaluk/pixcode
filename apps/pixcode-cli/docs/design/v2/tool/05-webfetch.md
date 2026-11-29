# WebFetch Tool

## position

`WebFetch` grabs the URL content, converts it to markdown, and uses a small model to extract the results at the prompt.

The first version of PixCode v2 implements the L2 runtime contract of this article: the tool itself only expresses the intention of "crawling and extracting web page content", and the actual HTTP I/O, permission judgment, caching, artifact writing and secondary model calling must be completed through explicit ports or services.

Implementation status (2026-05-08): The L2a mainline has been implemented. `packages/contracts/src/tools/webfetch.ts` defines the runtime and provider JSON schema, `packages/core/src/tool/handlers/webfetch*.ts` implements URL canonicalization, host morphology verification, `HttpClientPort` GET, manual safe redirect, HTML/text extraction, memory fetch cache, lite model prompt processing, result budgeting and network status events. The permission layer uses `domain:<hostname>` through `packages/core/src/permission/service.ts` to match the WebFetch project rule first. Currently, cross-session persistent cache, robots/meta strategies, and true binary artifact storage have not yet been implemented; non-text-like content currently returns a structured failure.

Implementation status (2026-06-28 provider-visible convention): `WebFetch` will normalize the `http:` URL explicitly provided by the user to `https:` before initiating the crawl; the `https:` URL maintains the original protocol. The `url` in the tool results retains the user's original input, and `finalUrl` represents the actual request URL. Security constraints continue to be handled by host morphology verification, permission rules, manual redirect verification, and proxy/audit links.

Implementation status (corrected on 2026-07-07): `WebFetch` main link removes external `domain_info` / WebFetchPreflight pre-validation. Previously, calling a third-party domain safety service would cause the originally accessible target URL to fail before the actual fetch when the corporate network, proxy, or security policy blocked the service. The current contract is changed to: assuming boundaries through URL runtime schema, user/project `domain:<hostname>` permission rules, `HttpClientPort` unified network entrance, manual safe redirect, egress proxy response and network event auditing; the handler no longer relies on external domain name determination services before target requests.

Implementation status (2026-07-08 security boundary adjustment): PixCode's `WebFetch` request is sent from the machine where the agent runtime is located, instead of forcing it to go through the remote WebFetch proxy. After removing the external `domain_info`, only local/private network target blocking at the URL literal level is currently retained: ordinary domain names do not perform local DNS lookup preflight to avoid public network targets due to slow local DNS or corporate network resolution policies failing before real fetch; local targets such as literal IP and `.localhost` are still blocked before entering `HttpClientPort`. IP parsing and basic range judgment reuse `ipaddr.js`, PixCode only retains WebFetch-specific public policy, IPv4-mapped IPv6, DNS64 `64:ff9b::/96` Unpacking, `198.18.0.0/15`, `64:ff9b:1::/48`, `100::/64`, `2001:2::/48`, `2001:10::/28`, `2001:20::/28` and other URL literals are safely covered. This guard cannot be bypassed by `network.noProxy` / `NO_PROXY`.

## Enter contract

`WebFetch` inputs are strictly objects:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `url` | `string` | Yes | Full legal URL |
| `prompt` | `string` | Yes | Extraction or analysis instructions to be executed on the crawled content |

Design requirements:

- The URL must be resolvable by a standard `URL`.
- Only `http:` and `https:` are supported; `http:` will be normalized to `https:` before permissions and network requests, and `https:` will maintain the original protocol.
- URL length can be up to 2000 characters.
- The URL cannot carry username/password to prevent credentials from entering logs, permission rules and model context.
- The host must first satisfy the public domain name form: hostname contains at least two fragments separated by `.`. This rule will deny
  `localhost` and other single-label hosts.
- URL literal egress guard must be executed before each real GET: reject `.localhost`, loopback,
  link-local, private, carrier-grade NAT, multicast, unspecified, broadcast, reserved, etc.
  Non-public network literal IP. Ordinary domain names are no longer used for local DNS resolve preflight; IP parse/range is used
  `ipaddr.js`, which simultaneously unpacks IPv4-mapped IPv6 and DNS64 `64:ff9b::/96` and reuses IPv4 public
  policy;`198.18.0.0/15`, `64:ff9b:1::/48`, `100::/64`, `2001:2::/48`,
  `2001:10::/28`, `2001:20::/28` and other libraries are marked as unicast but should not be
  Special segments accessed by WebFetch continue to be blocked by PixCode policy.
- prompt cannot be empty, and the maximum length is 8000 characters.
- prompt describes the information to be extracted and does not replace permissions.
- If there is a certified web fetch provided by MCP, the MCP tool should be used first.
- GitHub URL It is recommended to use `gh` CLI in preference, as authentication and structured API may be required.

## Prompt constraints

PixCode provides full tool prompt semantics for `WebFetch` instead of just giving the model one line
"Fetch a URL". provider-visible tool description should be preceded by the short `description`
`modelInstructions` consists of, after projection, at least express:

- Must explicitly warn: `WebFetch WILL FAIL` for authenticated or private URLs; determine whether the URL points to the URL before use
  Authentication services such as Google Docs, Confluence, Jira, GitHub, etc., and give priority to finding dedicated ones that can authenticate access.
  MCP tool.
- `WebFetch` will crawl the specified URL, convert HTML to markdown, and then press `prompt` using a small and fast model
  Process the web page content and return the model's answer to the page content.
- Used when you need to retrieve and analyze web content; the input consists of URL and prompt, `prompt` should describe the content to be retrieved from the page
  Information extracted or analyzed.
- If the MCP provides a web fetch tool, the MCP version should be used in preference as it may have fewer restrictions or authentication capabilities.
- The URL must be a complete legal URL; `http:` will be normalized to `https:` according to the provider-visible convention and then crawled, `https:` will maintain the original protocol.
- Note that `localhost` and other host names that do not contain `.` will fail, and the local service uses Bash's curl instead (consistent with the host morphological verification above).
- tool It is read-only and does not modify any files, but it will execute the network GET, and possibly write session artifact/cache.
- Large content may be digested; same URL results go into a self-cleaning 15-minute, 50 MB in-memory cache for faster repeat access.
- PixCode only automatically follows security redirects at the same host/`www.` level; cross-host redirects will not automatically capture new hosts.
  The error message must bring out the redirect URL, and the model can only reissue the request with a new URL if user intent and permissions allow it.
- GitHub URL gives priority to `gh` CLI / GitHub API, such as `gh pr view`, `gh issue view`, `gh api`,
  Because they are generally better suited for authentication, PR, issues, and structured data reading.

## Output contract

Output:

| Field | Type | Description |
| --- | --- | --- |
| `bytes` | `number` | Fetch content size |
| `code` | `number` | HTTP status code |
| `codeText` | `string` | HTTP status text |
| `result` | `string` | prompt processed result |
| `durationMs` | `number` | Fetching and processing time |
| `url` | `string` | Original request URL |

PixCode output structure:

| Field | Type | Description |
| --- | --- | --- |
| `url` | `string` | Original request URL |
| `finalUrl` | `string` | The actual crawled URL, including the location after safe redirect |
| `status` | `number` | HTTP status code |
| `statusText` | `string` | HTTP status text |
| `contentType` | `string` | response content type |
| `bytes` | `number` | Number of raw response bytes |
| `durationMs` | `number` | Total time spent |
| `result` | `string` | prompt processed result |
| `cacheHit` | `boolean` | Whether fetch cache is hit |
| `redirects` | `array` | Accepted safe redirect chains |
| `artifactUri` | `string?` | The artifact reference when the original markdown/text content is dropped |
| `artifactPath` | `string?` | The local artifact path returned by the adapter, only used for internal/UI tracing, does not require the model to be visible |
| `truncated` | `boolean` | Input the secondary model or whether the visible results of the model are truncated by the budget |

The visible results of the model only return `result`, and the complete structure enters the tool result event and internal output.

## Behavioral semantics

The target core process is as follows; items with "follow-up" do not belong to the current L2a implementation:

1. Verify URL.
2. Keep the explicit protocol and port of the URL, and prohibit automatic rewriting of HTTP to HTTPS before requesting.
3. Check the 15-minute URL content cache.
4. Initiate a GET request, set the user agent, content length limit and 3-minute timeout.
5. Convert HTML to markdown, and process non-HTML as original text.
6. Follow-up: Binary content is added to disk, and the save path is prompted at the end of the result; currently, non-text-like content fails directly.
7. Non-pre-authorized or large content calls the small model processing prompt.
8. Follow-up: Pre-authorize markdown and return the content directly when the length is small; currently, the lite model is always called to execute prompt.
9. Cache crawl results.

Resource limits:

- Maximum URL length 2000.
- HTTP response maximum 10 MB.
- Main fetch times out by 3 minutes.
- same-host redirect maximum 10 Second-rate.
- markdown Up to 100000 characters before inputting the secondary model.
- URL cache TTL 15 minutes, total size 50 MB.

The first version of PixCode implemented a gradual implementation strategy. The current code has covered the L2a mainline, but L2b is still follow-up work:

- Implemented L2a: URL length and prompt length schema, URL parsing, HTTP->HTTPS normalization, host morphology verification, WebFetch URL literal egress guard, domain permission rule, `HttpClientPort` GET, manual redirect security, HTML/text extraction, 10 MB response limit, 15 minutes/50 MB memory cache, lite model prompt, result budget, artifact Write interface, large content truncation, trace propagation and `network_request_status` event.
- To be implemented L2b: binary artifacts, cross-session persistent cache, robots/meta strategies, more complete HTML cleaning, and more fine-grained path-level network permission rules.

## Redirect strategy

WebFetch will not unconditionally follow cross-host redirects:

- The protocols must be the same.
- ports must be the same.
- The redirect URL cannot contain username/password.
- host allows only adding and deleting `www.` or keeping the same host.
- Other redirects return special results, requiring the model to call `WebFetch` again with the new URL.

This prevents trusted domain name open redirects from being used to bypass user authorization.

## Permission model

`WebFetch` is read-only and concurrency-safe, but has network side effects.

The content of the permission rule is `domain:<hostname>`, where hostname must be normalized to lowercase and the trailing dot removed:

- Pre-authorized host/path can be allowed directly.
- explicit deny directly deny.
- explicit ask Enter ask.
- explicit allow directly allow.
- No rule defaults to ask, and it is recommended to add allow rule in local settings.

Pre-authorized domain names only apply to WebFetch GET requests and should not be shared with sandbox network permissions. PixCode should write this into `NetworkPermissionPolicy` to prevent GET pre-authorization from being expanded into arbitrary network access.

`PermissionService` should use `domain:<hostname>` as the rule subject when handling `WebFetch`, rather than the full URL. When the user clicks "always allow", it is recommended to save `domain:<hostname>` and not save the URL with path/query unless path-level rules are introduced later.

## Security and Copyright Constraints

The second-level model prompt has additional constraints on non-preauthorized domain names:

- Answer based only on web content.
- Exact quotes have an upper limit on length.
- Lyrics are not reproduced.
- Do not export legal self-evaluation.

If PixCode supports WebFetch digests, it should also put copyright and citation restrictions in `WebFetchProcessingPolicy` instead of scattered in the prompt string.

## Checksum error

Critical failure path:

- The URL is invalid.
- URL is too long.
- URL with username/password.
- host is not in publicly resolvable form.
-egress blocked.
- redirect missing Location.
- Too many redirects.
- content length exceeds limit.
- fetch timeout.
- Secondary model is canceled or failed.

Errors need to retain structured fields such as domain, URL, HTTP code, and whether egress is blocked.

## PixCode design conclusion

`WebFetch` should be broken down into:

- `WebFetchTool`: schema, permission entry, result serialization.
- `HttpClientPort`: Unified network portal with timeout, proxy, certificate, retry and auditing.
- `NetworkPermissionPolicy`: domain rule, preapproved list, redirect safety and public egress safety; does not rely on external domain safety service pre-verification.
- `ContentExtractionService`: HTML to markdown, binary persist, content budget.
- `ModelSummarizationPort`: Secondary model call, subject to cancellation and token/cost observations.
- `FetchCache`: Cache with TTL and size budget.

### `HttpClientPort`

`HttpClientPort` is the base contract for all non-provider HTTP I/O. The first version of WebFetch only requires GET, but the port design must support subsequent remote config, telemetry, and MCP HTTP transport convergence.

Network environment requirements for `WebFetch`-specific `HttpClientPort`:

- Explicit `network.httpProxy` configuration takes precedence.
- When not explicitly configured, read `PIXCODE_HTTP_PROXY` first; then read the runtime archived to
  User standard proxy variable for `PIXCODE_TOOL_ENV_PASSTHROUGH_JSON`. Must not directly inherit from the current process
  Bare `HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY`, because runtime initialization will clear these variables first,
  Only restore at clear tool/network boundaries.
  The runtime archived proxy variables are read in lower case first (the same as the reading order of undici):
  `https_proxy`, `HTTPS_PROXY`, `http_proxy`, `HTTP_PROXY`, `all_proxy`, `ALL_PROXY`.
- `network.noProxy` must be effective for WebFetch at the same time; `PIXCODE_NO_PROXY` and runtime are sealed
  `no_proxy` / `NO_PROXY` can be used as fallback, and lowercase is preferred. runtime archived `no_proxy`
  Only participates in WebFetch fallback, does not bypass explicit `network.httpProxy` / `PIXCODE_HTTP_PROXY`.
  Bare standard environment variables are not included as inheritance input.
- Custom CA supports at least `network.caCertFile` and `PIXCODE_AGENT_CA_CERT`; standard CA variables are only derived by the runtime for controlled child processes.
- WebFetch itself must not re-parse these environment variables, and must completely reuse the unified parsing logic of `HttpClientPort`.
- WebFetch uses normal HTTP total request timeout through `HttpClientPort`, default 60000ms; this timeout does not apply to long streaming requests such as provider SSE.
- WebFetch requests must execute the URL literal egress policy at the tool handler layer and then enter `HttpClientPort`.
  Reason for repair: PixCode WebFetch is not forced to go through the remote WebFetch proxy;
  After removing the external `domain_info`, relying only on plain HTTP proxy / noProxy will allow model-driven GET access
  The local service, cloud metadata endpoint or intranet address of the machine where the agent runtime is located. The current strategy is not normal yet
  Do a local DNS lookup on the domain name, and only block local/private network targets that appear directly in the URL.
- URL literal egress guard must take effect earlier than proxy/noProxy resolution and cannot be bypassed by configurations such as `NO_PROXY=127.0.0.1`.

Request fields:

- `url`: full URL.
- `method`: First version of WebFetch fixed `GET`.
- `headers`: passed in by tool/service, the adapter appends the trace header.
- `timeoutMs`: outer timeout, cut by tool contract and input.
- `maxResponseBytes`: hard upper limit of response body.
- `redirect`: `manual` or `follow`, WebFetch uses `manual` and the tool service determines the same-host safe redirect.
- `trace`: must carry the same `traceId`.

Response fields:

- `url`, `status`, `statusText`, `headers`, `body`, `bytes`, `durationMs`.
- `bodyTruncated` is only allowed to appear in explicit preview requests; WebFetch should throw a structured error if the formal crawl exceeds the upper limit and will not truncate silently.

Tests covered:

- `packages/core/tests/webfetch-tool.test.ts` overwrites the explicit HTTP URL and normalizes it to HTTPS, converts HTML to markdown and hands it to the lite model. The visible results of the model only return `result`, memory cache hits are still processed according to the new prompt, literal local/private IP is rejected, `.localhost` is rejected, ordinary domain names do not trigger DNS preflight, DNS64 private network literal mapping is rejected, and public network IP Literals allowed, `198.18.0.0/15` / `64:ff9b:1::/48` / `100::/64` / `2001:2::/48` / `2001:10::/28` / `2001:20::/28` special segment denied, cross-host redirect denied, single-label host denied, network pending/complete/error status events.
- `packages/core/tests/permission-service.test.ts` overrides the WebFetch project rule to use canonical `domain:<hostname>` matching, and domain deny overrides the full URL allow.
- `packages/core/tests/tool-contracts.test.ts` overrides the WebFetch tool contract declared as `sideEffectScope: network` and requires approval.
- `packages/adapters/tests/http.test.ts` overrides `HttpClientPort` trace header, `PIXCODE_HTTP_PROXY`, runtime archive proxy, `network.noProxy`, `PIXCODE_AGENT_CA_CERT`, standard proxy/certificate variable filtering, response size limit and unsupported protocol; `packages/adapters/tests/http-response-status.test.ts` covers the upstream return of `999` / `204` / `304` when using the proxy, bringing it back as it is without killing the process.
- `packages/desktop/test/e2e/conversation-session/tools/conversation-session-webfetch.test.ts`
  Preserving the desktop session `WebFetch` successfully closed the loop use case, but is currently in `manual-review/pending` and does not count towards official automatic coverage.
  The fixture is still located in `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-webfetch.json`.

Remaining test highlights:

- domain rule allow/deny/ask.
- Binary content is placed on disk.
- Large content truncation.
- abort signal.
- Pre-authorized domain names do not propagate to sandbox network permissions.
- Structured error field for egress blocked.
