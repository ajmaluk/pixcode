# Model HTTP Proxy

## Target

The model provider's HTTP(S) request must support PixCode explicit proxy configuration, so that the desktop, debug app, or users can observe the request URL, host, status, and streaming response through a controlled portal.

The same set of proxy resolution rules must also be reused for `HttpClientPort`, so that non-provider HTTP I/O such as `WebFetch` will not have a drift behavior of "one goes through the proxy and the other is directly connected" with the model request. The internal provider-native `web_search` side request initiated by the `WebSearch` handler still goes through the provider transport and therefore continues to follow the model request proxy strategy.

The same set of network egress policies must also enter child process and extension boundaries. If `Bash`, background terminal, stdio MCP server and other sub-processes started by PixCode themselves may initiate network requests, they should first isolate the app/provider runtime, and then restore network variables such as `HTTP_PROXY` / `http_proxy` / `NODE_EXTRA_CA_CERTS` in the user shell at the tool boundary to avoid these variables from accidentally contaminating model requests, while retaining the user's own network environment for commands.

`fetch`, XHR, page resources and embedded browser WebView in the desktop renderer also belong to PixCode's own exports. They must read the policy from the explicit HTTP proxy of the settings page and apply it to `defaultSession` and `persist:pixcode-embedded-browser` respectively through Electron `session.setProxy`; they must not rely on user shell environment variables, that is, they do not inherit `HTTP_PROXY` / `HTTPS_PROXY` / `NODE_EXTRA_CA_CERTS`. When the settings page is left blank, the underlying behaviors of the two Sessions are different: `defaultSession` is directly connected, converging PixCode's own backend and model traffic to explicit configuration; `persist:pixcode-embedded-browser` follows the local system proxy, because it carries the user's own browsing behavior and must be consistent with the sites reachable by the user's local browser. The system agent reads the OS network settings rather than the shell environment variables, so it does not conflict with the above "Do not inherit shell environment variables".

Remote resource manifest, component archive, and progress `HEAD` requests initiated by the Desktop Window Host during SSH/WSL/Docker deployment are also app-managed exits. They must consume the same set of page proxies, No Proxy, and custom CAs via a frozen request-scoped transport during the Host lifetime; reliance on bare `globalThis.fetch` or the process global dispatcher is prohibited. The component archive of `remote-download` is still downloaded by the remote `curl`/`wget` and does not inherit the desktop agent.

## Configure sources and priorities

1. Desktop `AppSettings.httpProxy` is filled in explicitly from the settings page and injected when starting the agent.
2. `network.httpProxy` configuration, suitable for explicitly configured unified model proxies.
3. `PIXCODE_HTTP_PROXY` environment variable, suitable for app/debug server/CLI runtime explicit injection.

Provider/app/General `HttpClientPort` itself only uses the above explicit sources; `WebFetch` is dedicated
`HttpClientPort` can also read the runtime archive to
User standard proxy variable of `PIXCODE_TOOL_ENV_PASSTHROUGH_JSON` as fallback. This fallback only reads the archived copy and does not directly inherit the bare standard environment variables in the current process. The order is:
`https_proxy`, `HTTPS_PROXY`, `http_proxy`, `HTTP_PROXY`, `all_proxy`, `ALL_PROXY`, that is, lower case first, consistent with the reading order of undici.

No Proxy Source:

1. Desktop `AppSettings.httpProxyNoProxy` is filled in explicitly from the settings page and injected when starting the agent.
2. `network.noProxy` configuration, suitable for explicitly configured unified model proxy bypass rules.
3. `PIXCODE_NO_PROXY` environment variable, suitable for app/debug server/CLI runtime explicit injection.

No Proxy takes effect for all the above proxy sources, supporting `*`, exact host, host:port, `.example.com` and `*.example.com` forms. Provider/app/General `HttpClientPort` does not read `NO_PROXY` / `no_proxy` in the user shell to avoid bypassing the explicit proxy policy; `WebFetch` dedicated `HttpClientPort` only reads the runtime archived copy when the explicit proxy is not hit, and `no_proxy`, `NO_PROXY` is lowercase first. The tool child process will restore the user's own no-proxy environment at the passthrough boundary, and the variable of the same name will be overridden by the explicit No Proxy configuration.

Custom TLS CA source:

1. `network.caCertFile` configuration.
2. Desktop `AppSettings.httpProxyCaCertPath` is filled in explicitly from the settings page.
3. `PIXCODE_AGENT_CA_CERT` environment variable, suitable for app/debug server/CLI runtime explicit injection.

Runtime inheritance environment filters `HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY` / `NO_PROXY`, `NODE_EXTRA_CA_CERTS` / `SSL_CERT_FILE` / `REQUESTS_CA_BUNDLE` / `CURL_CA_BUNDLE` / `GIT_SSL_CAINFO` and package manager agent/CA variables. Before filtering, these user shell network variables will be sealed into `PIXCODE_TOOL_ENV_PASSTHROUGH_JSON` inside PixCode; this variable does not participate in the proxy resolution of app/provider/general `HttpClientPort`, and is only used as a `WebFetch` dedicated fallback, or restored when the tool sub-process environment is constructed.

Subprocess agents and certificate environments restore user shell network variables before explicit network policies override similar targets. If `network.httpProxy`, `AppSettings.httpProxy` or `PIXCODE_HTTP_PROXY` is hit, the adapter will complete `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY` and lower case; if `network.noProxy`, `AppSettings.httpProxyNoProxy` or `PIXCODE_NO_PROXY`, the adapter will complete `NO_PROXY` and `no_proxy`; if `network.caCertFile`, `AppSettings.httpProxyCaCertPath` or `PIXCODE_AGENT_CA_CERT` is hit, the adapter will complete it `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE`, `REQUESTS_CA_BUNDLE`, `CURL_CA_BUNDLE` and `GIT_SSL_CAINFO`, improving consistency in Node, OpenSSL/curl, Python requests and git. Commands with `env.base: "empty"` do not restore user shell passthrough, leaving only explicit network configuration and command-level overlays.

## Behavior

- The proxy resolution logic is implemented uniformly by the adapter, and serves model requests and `HttpClientPort` at the same time.
- Only proxy model HTTP(S) requests initiated by the AI ​​SDK provider, and do not rewrite the provider `baseURL`.
- Dynamic provider endpoint routing must be pressed first
  [`provider-endpoint-routing.md`](./provider-endpoint-routing.md) Parse the final URL and then execute Proxy/No Proxy
  Match; configure the interface itself to use an independent `HttpClientPort`, and must not enter routing to form recursion.
- Continue to use native `fetch` when configured without a proxy or when explicit No Proxy is hit.
- When the proxy is enabled, fetch forwarding is unified through the adapter layer, and the response stream is retained to avoid damaging the streaming.
- When a custom CA configuration is hit, the adapter must ensure that the direct HTTPS, HTTPS proxy, and HTTP CONNECT paths all use the same additional trust chain.
- Desktop main must apply the Electron network policy to `defaultSession` and `persist:pixcode-embedded-browser` independently before creating the first window: when the settings page exists `httpProxy`, both Sessions use `session.setProxy({ mode: "fixed_servers", proxyRules, proxyBypassRules })`, where `proxyBypassRules` comes from `httpProxyNoProxy`; when left empty `defaultSession` uses `mode: "direct"`, `persist:pixcode-embedded-browser` uses `mode: "system"`, and closes the old connection pool after updating the policy. Do not issue `proxyBypassRules` when left blank - bypass rules are only meaningful for `fixed_servers`, and the exception list in `system` mode is maintained by the OS itself. The failure of either application in the two Sessions must not prevent the other from continuing to configure; configuration changes are only guaranteed to take effect the next time the application is started, and the settings page must prompt the user to restart.
- The Desktop Window Host must inject its hosted proxy-aware transport into the desktop-attached remote deployment as `RemoteAssetNetworkPort`. The manifest, component archive, and progress `HEAD` must not fall back to the bare `fetch` when the transport is missing or failed; the standalone server maintains the original direct connection contract when the port is not injected.
- Chromium Session's custom CA does not read `NODE_EXTRA_CA_CERTS`. Only when `httpProxyCaCertPath` exists on the settings page, the main process reads the PEM bundle and uses `setCertificateVerifyProc` of two Sessions to release the certificate containing the CA in the link; when left blank, Chromium default verification is restored.
- Other specialized WebView Sessions such as `persist:pixcode-coding-plan` do not inherit the network policy of the built-in browser. This boundary only fixes the explicit export configuration of renderer and built-in Browser / Browser Use, does not add a global certificate ignore switch, and does not release unconfigured self-signed certificates.
- When the adapter makes its own request (proxy, custom CA, `WebFetch` public network DNS verification), the processing of the upstream status code must be consistent with the native `fetch`, and **a response can never kill the agent process**: `HttpClientPort` returns any status code as it is, including non-standard codes other than 200–599 (LinkedIn returns `999` to crawlers), and the caller presses ordinary non-2xx Processing; 204 / 205 / 304 and other no-text status will result in empty text. proxy-aware fetch must return WHATWG `Response`, which cannot represent status other than 200–599, so that request fails with `TypeError` with `code: "PIXCODE_UNSUPPORTED_HTTP_STATUS"` and `status`, which is the same path as the network error. The code that converts the Node response into the upper-layer object is always try/catch in the `http.request` callback. If it fails, the response is destroyed and the request is rejected.
- The `HttpClientPort` response should carry the desensitized `egress` summary, which at least includes whether to use a proxy, proxy source, proxy host, whether to hit `NO_PROXY`, and whether to use a custom CA.
- `ExecutionPort` must construct environment variables from the infrastructure layer before spawning the child process: first select an inherited or empty environment and filter the common runtime/agent/certificate variables, then restore the archived user tool network environment, then inject an explicit network egress policy, and finally apply the single-execution `env.set` / `env.unset` overlay. This way ordinary commands get the user shell network configuration by default, while retaining app/provider's explicit network boundaries and command-level exceptions.
- When `network.httpProxy` or `PIXCODE_HTTP_PROXY` exists, the child process environment must complete `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY` and the corresponding lowercase variables; user standard proxy variables are not inherited as provider/app/general `HttpClientPort` input, and can only be passed through `WebFetch` dedicated fallback or tool passthrough Enter controlled boundaries.
- When `network.noProxy` or `PIXCODE_NO_PROXY` is present, the child process environment must be both case-completed; standard `NO_PROXY` / `no_proxy` is not inherited as a provider/app/generic `HttpClientPort` input, but can be used as a `WebFetch`-specific fallback, or restored as a user tool passthrough.
- The startup environment of stdio MCP server must go through the same sub-process network environment constructor; HTTP/SSE MCP transport must pass in proxy-aware fetch, and cannot rely on Node's global fetch to automatically read the proxy environment.
- core, bootstrap, CLI, TUI and normal business adapters must not call `fetch`, `http.request` or `https.request` directly; exceptions are only allowed within explicit network adapter/provider transport boundaries and are guarded by architectural tests.

## Boundary

This stage is "default network exit convergence", not a system-level firewall that cannot be bypassed. The child process can still delete the proxy environment within the command, use its own network stack, or go out to the Internet through non-HTTP protocols. Forcing all network traffic to pass through a unified egress requires subsequent introduction of OS sandbox, container network policy, or native firewall-level capabilities.

## Cancellation and resource life

Request normalization inherits the caller's valid signal (init.signal first, Request.signal second; explicit null means no inheritance). You cannot just leave the slave signal generated by the temporary Request: after the Request's controller is GCed, the cancellation of the parent signal may no longer be passed in. When the response body has not been read, the connection must still be closed if canceled.

The signal of each request is also passed to the proxy connection establishment layer. While HTTPS CONNECT is waiting for a response, the socket has not yet been handed over to the ClientRequest, and destroy ClientRequest alone cannot release it. Cancellation must close the socket and cannot affect other requests. Return to using the local real server, covering stream cancellation after GC, cancellation when CONNECT does not respond, and concurrency isolation.

The end of the response body and the end of the underlying connection are two independent boundaries. The `ClientRequest` error listener of proxy-aware fetch is recycled with the request object and cannot be removed in advance when the response or request is `close`, nor can it be listened to only once: the underlying socket and TLS can forward errors one after another. The transport will be closed immediately after the HTTP MCP handshake fails to read the response; at this time, the cancellation error of the proxy socket may still pass through the TLS socket and the request is returned after requesting `close`. This error only ends the current connection and must not become a process-level uncaught exception; the reader must still receive a cancellation error before the response body is completed. The same goes for model flow: abort is not performed until the end of the failed attempt, when the response has been read. The regression covers the cancellation after successful HTTPS CONNECT, the cancellation immediately after the text is read and continues to initiate the next request, the call is canceled only after the response is read under the ordinary HTTP proxy, and another MCP can still call the tool after a single MCP handshake fails.

## Test coverage

- `PIXCODE_HTTP_PROXY` enables model requests to go through the local HTTP proxy.
- When `network.noProxy` or `PIXCODE_NO_PROXY` is hit, the model request bypasses the proxy and connects directly to the upstream.
- `PIXCODE_HTTP_PROXY` also allows `WebFetch` to go through the same proxy; `WebSearch` handler internal model requests will reuse the provider transport layer proxy.
- `PIXCODE_AGENT_CA_CERT` enables `WebFetch` to trust a custom CA; `WebSearch` handler internal model requests reuse the provider certificate policy.
- `network.httpProxy` or `PIXCODE_HTTP_PROXY` can be injected into the `ExecutionPort` child process environment and complete the upper and lower case proxy variables.
- `network.caCertFile`, `AppSettings.httpProxyCaCertPath` or `PIXCODE_AGENT_CA_CERT` can be completed to Node, curl, git, Python requests common variables.
- The desktop settings page `httpProxy` can be applied to Electron `defaultSession` and `persist:pixcode-embedded-browser` at the same time after restarting, so that the renderer and built-in Browser / Browser Use traffic will go through the explicit proxy; when left empty, `defaultSession` will connect directly, `persist:pixcode-embedded-browser` Follow the system proxy to keep the built-in browser consistent with sites reachable by the user's native browser.
- The desktop settings page `httpProxyNoProxy` can be applied to the `proxyBypassRules` of the two target Sessions at the same time after restarting, and the `PIXCODE_NO_PROXY` / `NO_PROXY` / `no_proxy` can be injected into the agent.
- The desktop settings page `httpProxyCaCertPath` can inject the agent `NODE_EXTRA_CA_CERTS` after restarting, and let the two target Sessions trust the TLS certificate issued by the CA; other dedicated WebView Sessions are not affected.
- Desktop settings pages `httpProxy`, `httpProxyNoProxy` and `httpProxyCaCertPath` can control the Window Host's remote resource manifest, component archive and progress `HEAD` requests; direct requests must not occur when explicit proxying fails.
- When the `defaultSession` network policy application fails, `persist:pixcode-embedded-browser` continues to configure; the reverse is the same, and diagnosable logs are recorded according to the Session name.
- Standard proxy/certificate variables in the user shell do not go directly into model requests, app runtime or `WebFetch`; `WebFetch` only reads the standard proxy/no-proxy fallback archived in `PIXCODE_TOOL_ENV_PASSTHROUGH_JSON`. They are also restored to the inherited tool/MCP/Bash child process via this archive variable. Command-level env overlays can still be overridden or removed explicitly.
- stdio MCP server can inherit the unified network environment, and HTTP/SSE MCP transport can obtain proxy-aware fetch.
- When using the proxy, the upstream returns `999` / `204` / `304`: `HttpClientPort` returns the original status code (204 / 304 with empty body); proxy-aware fetch returns `Response` with empty body for 204 / 304, and returns `999` with `PIXCODE_UNSUPPORTED_HTTP_STATUS` fails; neither produces an uncaughtException (`packages/adapters/tests/http-response-status.test.ts`).
- Architectural testing scans in-process source code to prevent new direct HTTP exports from bypassing unified network boundaries.
