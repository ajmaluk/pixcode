# PixCode Remote Relay

Cloudflare Worker + Durable Object implementing the PixCode mobile
remote-control relay (V2 protocol from
`packages/shared/src/web-remote-relay/contract.ts`).

## Endpoints

- `POST /api/v1/remote/device` — register a desktop (`{device_mid}`), returns `device_sid`
- `GET /api/v1/remote/device` — list the caller's devices with online state
- `POST /api/v1/remote/device/delete` — delete a device (`{device_sid}`)
- `POST /api/v1/remote/token` — one-time WebSocket token (`{role: "device" | "terminal"}`), 60s TTL
- `GET /api/v1/remote/notification/status` — push capability (`unavailable`: no push provider configured)
- `POST /api/v1/remote/notification/events` — acknowledges events as `ignored`
- `WS /api/v1/remote/ws2?token=&mid=` — relay socket (`auth_init`, `pair_status_query`, `data`)
- `GET /remote/v4`, `/remote/v3` — phone web client

HTTP endpoints require a Supabase access token (`Authorization: Bearer …`)
validated against the PixCode Supabase JWKS (ES256/RS256, issuer + audience +
expiry checked). The Durable Object stores device registrations and one-time
token hashes, and keeps one pairing room per `device_sid` (one device socket +
one terminal socket; a second same-role socket kicks the first).

## Deploy

Deployed with the Cloudflare connector (`/opt/hatch/bin/cloudflare execute`)
as Worker `pixcode-remote-relay` with routes
`pixcode.uthakkan.in/api/v1/remote/*` and `pixcode.uthakkan.in/remote/*`.
These are more specific than the existing `pixcode.uthakkan.in/api/*`
(update API) and `pixcode.uthakkan.in/*` (site) routes, so existing traffic
is unaffected.

## Test

`test/local-pair-test.mjs` runs the Worker under Miniflare with a local JWKS
and simulates a desktop + phone pair exchanging messages through the relay.
