# account provider API Environment Origin

## Goal

account provider API traffic should follow the selected product environment without changing
non-API links.

## Rules

- `PIXCODE_ENV=production` uses `https://account-provider.cn` for account provider API requests.
- `PIXCODE_ENV=test` uses `https://account-provider.cn` for account provider API requests.
- `BIGMODEL_API_BASE_URL` may override the selected API origin for local debugging.
- `BIGMODEL_TEST_API_BASE_URL` and `BIGMODEL_PRODUCTION_API_BASE_URL` are scoped
  overrides, following the same pattern as PixCode test/production endpoint config.
- account provider OAuth authorize/login uses the same environment main domain with
  `/login`, so `PIXCODE_ENV=test` opens `https://account-provider.cn/login`.
- Docs, purchase pages, and model runtime subdomains such as `api.anthropic.com`
  are not changed by this environment switch.
- The selected origin is resolved by the shared endpoint resolver in
  `packages/shared/src/pixcodeEndpoint.ts`; service-side OAuth and provider code should
  pass runtime `env` into that resolver instead of reading compiled globals.

## Covered Request Types

- Coding Plan subscription APIs under `/api/biz`.
- Coding Plan usage quota APIs under `/api/monitor`.
- account provider OAuth userinfo APIs under `/api/biz/customer`.
- account provider API key exchange APIs that use the root account provider API host.
