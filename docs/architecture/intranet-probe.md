# Intranet probe capability (external service edition)

## Goal

Provide an independent, reusable intranet connectivity probe capability. Whether a specific product feature uses the probe result is defined by that feature itself.

## Plan

- Start a lightweight HTTP service on the intranet machine (default `10.0.0.100:3850`, overridable through `INTRANET_MACHINE_HOST`)
- The client calls `systemService.probeIntranet(...)` to probe that service
- The service returns fixed JSON: `{ ok: true, marker: "xxx" }`
- Client validation:
  - HTTP status `2xx`
  - `ok === true`
  - if `expectedMarker` is configured, `marker` must match

## Server side (independent of this repository)

The intranet probe service is not maintained with this project's code; deploy it independently on the intranet machine.

Default probe paths:

- `GET /api/intranet/probe`
- `POST /api/intranet/probe` (compatible, identical behavior)

Optional environment variables:

- `PORT` (default `3850`)
- `PIXCODE_INTRANET_PROBE_PATH` (default `/api/intranet/probe`)
- `PIXCODE_INTRANET_PROBE_MARKER` (default `pixcode-intranet`)
- `PIXCODE_INTRANET_PROBE_TOKEN` (optional; when configured, the client must send `x-pixcode-intranet-token`)

## Client

Usage example:

```ts
const result = await services.systemService.probeIntranet({
  targets: [
    {
      kind: "service",
      url: "http://10.0.0.100:3850/api/intranet/probe",
      expectedMarker: "pixcode-intranet",
      // token: "optional",
    },
  ],
});

if (result.isIntranet) {
  // the current network can reach the target intranet service
}
```

### SSH entry display policy

The remote connection (SSH) entry in the UI is always shown. Whether SSH is usable depends on the target machine, network path, and credentials; the intranet probe result is not used as a product visibility gate.

## Compatibility notes

`probeIntranet` still retains the legacy TCP target probe (`host + port`) for historical compatibility or dual-track transition.
