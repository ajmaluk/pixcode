# PixCode Endpoint DeviceMid Header

## Background

When the App layer accesses a PixCode endpoint (by default `https://pixcode.uthakkan.in`, or an endpoint derived from the current `PIXCODE_BASE_URL` / `PIXCODE_PRODUCTION_BASE_URL`), it needs to uniformly carry a device identifier header so the backend can align requests such as OAuth, client configs, billing, and snapshot with the existing telemetry/ARMS device dimension.

## Design

- The device identifier reuses `deviceMid` in the existing telemetry state, namely the `deviceMid` field of `{appConfigDir}/telemetry-state.json`.
- `buildPixCodeSourceHeadersFromContext()` is the pure cross-App/Agent source-header assembly rule; the app service layer's `buildPixCodeSourceHeaders()` continues to read the existing `deviceMid` and then call that shared rule.
- Only an existing `deviceMid` that can be emitted as an HTTP header is read; when reading fails or the field is missing, no new device ID is generated in this function, avoiding changes to the device ID lifecycle.
- In the general rule, `X-Device-Mid` is "include only when a value exists", but the `/api/v1/pixcode-plan/billing/balance` server treats it as required (missing returns `400 code 3001 parameter error`). Therefore any runtime environment that initiates a Start Plan entitlement query must ensure `deviceMid` is persisted before the first request and cannot rely on "a missing optional header can still succeed".
- Device ID generation is the responsibility of each runtime environment's lifecycle owner: Desktop main ensures it synchronously before window creation; standalone Servers (the Source Server Core for SSH/WSL/Docker, and the PixCode Lite HTTP entry) asynchronously ensure it through the shared assembly `createServerHostServices()`, which calls `ensureTelemetryDeviceMid()` before creating services; the old stdio entry ensures it itself after the handshake completes and before services are created; the standalone CLI ensures it itself at the first model request. All parties read and write the `deviceMid` field of the same `telemetry-state.json` and mutually exclude with the same-named `telemetry-state.lock`.
- `NodeApiClient` still only injects the headers returned by `buildPixCodeSourceHeaders()` when the current PixCode endpoint is matched, and retains same-named headers explicitly passed by the caller.
- The PixCode CLI's provider endpoint routing configuration GET asynchronously reads the same telemetry state through an independent bootstrap source-header provider and then calls the shared assembly rule; that read does not enter the model transport or ordinary tool HTTP egress.

## Coverage

This consolidation covers PixCode endpoint requests in app services that go through `NodeApiClient`, including OAuth token, client configs, release latest, Start Plan billing, and feedback, as well as the provider endpoint routing configuration GET independently initiated by the PixCode CLI. Other requests that directly bypass `NodeApiClient` still need separate handling at their own egress.

## Remote Server Device Identity

In a remote workspace (SSH/WSL/Docker) there are only the `pixcode-server` and Agent processes, with no Desktop main. From 3.12.0, account entitlements such as Start Plan are queried by the remote itself, while the `billing/balance` server treats `X-Device-Mid` as required; if no process on the remote host has ever written `telemetry-state.json`, the request lacks the header and is rejected as `parameter error`, and Start Plan is judged as not activated in the remote workspace.

```text
Desktop side                             Remote host / standalone Server
main --ensureDesktopDeviceMidSync--+     Core / Lite -> createServerHostServices --ensureTelemetryDeviceMid--+
                                   |     entry-stdio (old) --ensureRemoteServerDeviceMid----------------------+
                                   +-> ~/.pixcode/v2/telemetry-state.json.deviceMid <-------------------------+
host --buildPixCodeSourceHeaders read--+     services --buildPixCodeSourceHeaders read------------------------------+
                                          pixcode-cli --ensureCliDeviceMid-------------------------------------+
```

- The standalone Server entries (`packages/pixcode-server-cli/src/server-core/core.ts`, `packages/server/src/entry-http.ts`) are both assembled through `createServerHostServices()`; that function awaits `ensureTelemetryDeviceMid()` before migration and service creation, and the entry opens RPC/HTTP only after it returns, so `deviceMid` is persisted before the first Start Plan entitlement query. New standalone Server entries must reuse this assembly rather than adding their own copy at the entry.
- The old `packages/server/src/entry-stdio.ts` does not go through `createServerHostServices()` and still calls `ensureRemoteServerDeviceMid()` after the handshake completes and before services are created.
- All of the above calls reuse `ensureTelemetryDeviceMid()` from `@pixcode/services/node`, using the same file, field, and lock as telemetry reporting and the CLI, so the server and Agent on the same host get the same `deviceMid`; an existing `deviceMid` remains unchanged.
- The remote owns its own device identity and neither borrows nor receives the desktop `deviceMid`; the identity stays stable when the same remote is connected by multiple desktops.
- An ensure failure (filesystem or lock exception) only logs a warn and continues startup; in that case the request omits `X-Device-Mid` as before the fix, without forging a device ID.
