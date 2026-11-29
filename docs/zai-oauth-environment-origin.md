# PixCode OAuth Environment Origin

## Background

The PixCode OAuth login entry currently uses the `/api/oauth` prefix, and the production default entry is `https://chat.z.ai/api/oauth/authorize`. To support test environment login entries, complete authorization URLs need to be avoided scattered across multi-end code.

## Approach

- Host/service and Web/Vite both only read link constants grouped by `PIXCODE_ENV=test|production`.
- `PixCode_<ENV>_OAUTH_ORIGIN` is used to derive the PixCode OAuth `authorizeUrl` and `userinfoUrl`.
- `PixCode_<ENV>_BUSINESS_BASE_URL` is used to derive the PixCode business token exchange interface `/api/auth/z/login`.
- Existing complete URL overrides are retained: `PixCode_OAUTH_AUTHORIZE_URL` and `PixCode_OAUTH_USERINFO_URL` take priority over origin-derived values, for compatibility with old configurations.
- The business token complete URL override is retained: `PixCode_BUSINESS_LOGIN_URL` takes priority over `PixCode_BUSINESS_BASE_URL`, and is only used for testing or interface path migration.
- Token exchange goes through the PixCode API derived from `PIXCODE_<ENV>_BASE_URL`: desktop/host uses `${baseUrl}/api/v1/oauth/token`, and Web by default requests `/api/v1/oauth/token` with the Vite proxy forwarding according to the base url selected by `PIXCODE_ENV`.

## Test Environment Configuration

```env
PIXCODE_TEST_BASE_URL=https://pixcode.uthakkan.in
PixCode_TEST_OAUTH_CLIENT_ID=client_P8X5CMWmlaRO9gyO-KSqtg
PixCode_TEST_OAUTH_ORIGIN=https://chat.z.ai
PixCode_TEST_BUSINESS_BASE_URL=https://api.z.ai
```

Local development defaults to `PIXCODE_ENV=test`, so both `pnpm dev:web` and `pnpm dev:desktop:test` use the test environment login entry. Do not write `PIXCODE_ENV` in `.env*`; the current environment is injected by the startup script or CI.

The production environment explicitly configures the production client id in `.env.production`:

```env
PIXCODE_PRODUCTION_BASE_URL=https://pixcode.uthakkan.in
PixCode_PRODUCTION_OAUTH_ORIGIN=https://chat.z.ai
PixCode_PRODUCTION_BUSINESS_BASE_URL=https://api.z.ai
PixCode_PRODUCTION_OAUTH_CLIENT_ID=client_P8X5CMWmlaRO9gyO-KSqtg
```
