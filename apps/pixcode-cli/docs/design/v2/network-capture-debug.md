# Debug Network Capture

`debug` provides local network packet capture capability during development, which is used to connect Jcode/PixCode CLI provider, MCP, plugin and other external HTTP(S) requests with `traceId`. This capability only belongs to the debug app and does not enter the default execution path of the production CLI.

## Target

- When the debug server is started, an HTTP(S) MITM proxy bound to the local loopback address is started by default.
- Use the mature library `http-mitm-proxy` to be responsible for HTTP proxy, HTTPS CONNECT, certificate generation by domain name and basic WebSocket proxy capabilities.
- Provide a local certificate container directory in the warehouse to save locally generated CA certificates and private keys, but the generated products are not submitted by default.
- The UI displays recent network requests in real time, including method, URL, status code, time taken, request/response bytes, errors and attributable traces.
- The UI displays the request list on a separate network request page and converts attributable requests into the `network` lane span of the Gantt chart.
- API and UI give explicit environment variables that can be used directly to start Jcode/PixCode: `PIXCODE_HTTP_PROXY`, `PIXCODE_AGENT_CA_CERT`, and provide one-click copy of the shell snippet in the UI.

## non-target

- No system-level global agent installation is performed, and no operating system trust chain is modified.
- Do not save the complete request body, response body or sensitive headers for a long time.
- Capture of network traffic that does not comply with proxy environment variables, certificate pinning, native sockets, HTTP/3/QUIC, or bypass Node/adapter is not guaranteed.
- Do not read the debug proxy status directly in the business module; if you need to transparently transmit traces during runtime, you need to inject headers through the HTTP adapter contract.

## Certificate container

Default container directory:

```text
packages/debug/certs/network-ca/
```

`http-mitm-proxy` is maintained in this directory:

- `certs/ca.pem`: Requires local CA certificates imported into the native trust chain or explicitly exposed to the PixCode runtime via `PIXCODE_AGENT_CA_CERT`.
- `keys/ca.private.key`: local CA private key, only used for the current development machine to generate site certificates, must be excluded by `.gitignore`.
- `keys/ca.public.key`: local CA public key, also does not need to be submitted.

If you want to change the certificate, delete `packages/debug/certs/network-ca/` and restart the debug server to regenerate it. This directory is the local state container of the debug app and does not participate in publishing products.

## Startup and configuration

The debug server enables network proxy by default and listens by default:

```text
127.0.0.1:4184
```

The supported debug app environment variables are as follows, which only affect the debug server:

- `PIXCODE_DEBUG_NETWORK_CAPTURE=0|false|off`: Turn off the default network proxy.
- `PIXCODE_DEBUG_NETWORK_HOST`: Agent listening host, default `127.0.0.1`. Unless you clearly need remote machine access, you should not bind a public network address.
- `PIXCODE_DEBUG_NETWORK_PORT`: proxy listening port, default `4184`.
- `PIXCODE_DEBUG_NETWORK_CA_DIR`: certificate container directory, default `packages/debug/certs/network-ca/`.
- `PIXCODE_DEBUG_NETWORK_MAX_ENTRIES`: The number of recent requests kept in memory, default `300`.

Use explicit environment variables returned by the API when starting Jcode/PixCode, for example:

```sh
PIXCODE_HTTP_PROXY=http://127.0.0.1:4184 \
PIXCODE_AGENT_CA_CERT=/absolute/path/to/packages/debug/certs/network-ca/certs/ca.pem \
pnpm --filter @pixcode/cli dev
```

The PixCode runtime will filter the standard proxy/certificate variables in the user shell; the debug app only provides `PIXCODE_HTTP_PROXY` and `PIXCODE_AGENT_CA_CERT` as explicit entries for model/provider packet capture. Ordinary user variables such as `http_proxy` will be sealed and restored only to the Bash/tool/MCP stdio child process. Therefore, if you want to capture model traffic during the development period, you should use the `PIXCODE_*` variables here. If you only want the user command /curl/git to use the local proxy, you can continue to use the standard proxy variables.

The UI must render these variables into reproducible startup environment fragments on the network request page, and support at least:

- POSIX shell: `export NAME='value'`
- PowerShell: `$env:NAME = 'value'`
- Windows cmd: `set "NAME=value"`

The copy operation only writes to the browser clipboard and does not automatically modify the user shell, system environment variables, or debug server process environment.

## Trace Attribution

The proxy extracts attribution information from the request header and query:

- `x-pixcode-trace-id`, `x-trace-id`, `traceparent`
- `traceId`, `trace_id` in query

The HTTP adapter should write the `traceId` of the current `ExecutionContext` into the `x-pixcode-trace-id` header. Fine-grained diagnostic information such as `sessionId`, `turnId`, `spanId`, `parentSpanId`, `modelRequestId` and other fine-grained diagnostic information are only saved in runtime events and logs and are not sent as outbound network headers. The proxy only reads this attribution information and does not generate new runtime traces or disguise unattributed requests as attributed.

## API Contract

### `GET /api/network/status`

Returns proxy status, port, certification path, replicable environment variables, recent request capacity, and recent errors.

### `GET /api/network/requests`

Query：

- `traceId?: string`
- `limit?: number`

Returns the most recent requests, in reverse chronological order. Only matching requests will be returned if `traceId` is present.

### `GET /api/network/events`

Server-Sent Events. When the connection is established, `status` and `snapshot` are sent first, and then sent in real time:

- `status`: Agent started, stopped or failed.
- `request`: New or updated network request.
- `reset`: The request buffer is cleared.

## Gantt chart integration

The front end can convert `NetworkRequestRecord` to `TraceSpan`:

- `id = "network:" + request.id`
- `lane = "network"`
- `source = "network"`
- `startAt = request.startedAt`
- `endAt = request.completedAt`
- `status = pending -> running, complete -> ok, error -> error`
- `traceId` inherits the agent attribution field; `sessionId`, `turnId`, `spanId` should be merged from the runtime event/log side if needed for display

Unattributed requests can only appear on the independent network request page; when the user views a trace in the Gantt chart, only the network requests matching the `traceId` will be merged to avoid accidentally stringing the traffic of other processes into the current trace.

## Data Security

By default, only the desensitized copy and number of bytes of the header are saved, and the body is not saved. The following header values ​​must appear as `[redacted]`:

- `authorization`
- `proxy-authorization`
- `cookie`
- `set-cookie`
- `x-api-key`
- `api-key`
- `openai-api-key`

## Test coverage

- API returns stable disabled state when proxy is not enabled.
- The proxy store can retain recent requests by capacity and filter by `traceId`.
- header/query trace attribution recognizes `x-pixcode-*` and query parameters.
- HTTP proxy smoke test uses temporary local upstream and temporary certificate directory, and does not rely on the real external network or user certificate.
