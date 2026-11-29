# PixCode Endpoint Switching

PixCode runtime endpoints are derived from a single origin. Production uses
`https://pixcode.uthakkan.in`; local development uses `https://pixcode.uthakkan.in`
through `.env.development`.

The shared resolver exposes these derived URLs:

- API base: `/api/v1`
- PixCode Plan OpenAI base: `/api/v1/pixcode-plan`
- mobile remote entry: `/remote`
- web remote OAuth callback: `/web-remote/callback`
- relay WebSocket: `/ws`, with `https -> wss` and `http -> ws`

`PIXCODE_BASE_URL` is the canonical env variable for the origin. Production builds still ignore
settings overrides; the resolver uses `PIXCODE_BASE_URL` when present, otherwise falls back to
`https://pixcode.uthakkan.in`. This prevents a stale local setting from moving release builds to a test or
custom endpoint, while keeping release/test deploy targets explicit in env files.

In non-production desktop builds, the Help menu contains `PixCode Endpoint` with these actions:

- `Production (default)` stores the production origin explicitly.
- `Test` stores `https://pixcode.uthakkan.in`.
- `Custom...` accepts an `http` or `https` origin and normalizes it to `URL.origin`.
- `Reset to Default` clears the override and returns to the env/default origin.

The setting is stored as `pixcodeEndpointOrigin` in app settings and only acts as a non-production
temporary override above `PIXCODE_BASE_URL`. Changing it rebuilds the menu and stops active web remote
runtimes so the next connection uses the new relay and remote URL. Existing
HTTP requests are not cancelled; later requests are rewritten by `NodeApiClient` from the production
origin to the active origin, while unrelated domains such as `cdn.pixcode-ai.com` and
`feedback.example.invalid` are left untouched. Provider API domains are resolved by their own
environment rules; for example account provider API requests use `https://account-provider.cn` when
`PIXCODE_ENV=test` and `https://account-provider.cn` in production.

For Web dev server, desktop host services, scripts, and CLI testing, set `PIXCODE_BASE_URL`, for
example:

```bash
PIXCODE_BASE_URL=https://pixcode.uthakkan.in pnpm --filter @pixcode/web dev
PIXCODE_BASE_URL=http://localhost:3030 pixcode auth login
```

`PIXCODE_ENDPOINT_ORIGIN` is still read as a compatibility fallback, but new configs should use
`PIXCODE_BASE_URL`.

Android release builds only allow `https://pixcode.uthakkan.in/remote`. Debug builds additionally allow
`https://pixcode.uthakkan.in/remote` and the existing local/LAN development hosts.
