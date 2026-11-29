# PIXCODE_ENV Environment Consolidation

## Background

Historically the desktop used `PIXCODE_ENV`, `PIXCODE_API_ENV`, and `PIXCODE_DESKTOP_BUILD_ENV*` at the same time to express build form, API environment, and release artifact environment, making it easy for test artifacts to accidentally carry development behavior and hard to judge CI defaults.

## Goal

`PIXCODE_ENV` is the sole product environment variable, with the enum retaining only:

- `test`: the test environment, using test API / OAuth endpoints and allowing test-only menus to be shown.
- `production`: the production environment, using production API / OAuth endpoints and hiding test-only menus.

Local development is not a product environment. When the generic builder does not explicitly set `PIXCODE_ENV`, it defaults to running as `test`; the desktop default startup and remote initialization entry points explicitly choose production, per the rules below. Local debugging capability is judged by runtime form, such as whether Electron is packaged, Vite dev mode, or dedicated debug switches.

## Configuration Rules

`.env*` files store only configuration such as links and public OAuth client ids, not the current product environment selection. Link configuration is grouped by environment prefix, avoiding host, Vite, and business code redeclaring the same URL:

- `PIXCODE_TEST_BASE_URL`
- `PIXCODE_PRODUCTION_BASE_URL`
- `PixCode_TEST_OAUTH_ORIGIN`
- `PixCode_PRODUCTION_OAUTH_ORIGIN`
- `PixCode_TEST_BUSINESS_BASE_URL`
- `PixCode_PRODUCTION_BUSINESS_BASE_URL`
- `PixCode_TEST_OAUTH_CLIENT_ID`
- `PixCode_PRODUCTION_OAUTH_CLIENT_ID`

Build configuration selects the corresponding links according to `PIXCODE_ENV` and injects public `VITE_*` values into the renderer. PixCode APIs, remote-control links, and pixcode-plan OpenAI/Anthropic entry points in the renderer, host/service, and agent are all derived through the `@pixcode/shared` endpoint resolver; business code must no longer hand-write pixcode-plan URLs for `pixcode.uthakkan.in` / `pixcode.uthakkan.in`.

## Endpoint resolver

`packages/shared/src/pixcodeEndpoint.ts` is the sole source of truth for product environment domains. Runtime callers must pass the current `env` explicitly into the resolver and must not read the compile-time global `PIXCODE_ENV` inside services/providers.

Default domain matrix:

| Product environment | PixCode API                   | PixCode OAuth       | PixCode Business API | account provider API          |
| ------------------- | ----------------------------- | ------------------- | -------------------- | ----------------------------- |
| `test`              | `https://pixcode.uthakkan.in` | `https://chat.z.ai` | `https://api.z.ai`   | `https://account-provider.cn` |
| `production`        | `https://pixcode.uthakkan.in` | `https://chat.z.ai` | `https://api.z.ai`   | `https://account-provider.cn` |

Override priority:

1. Full URL overrides first, such as `PixCode_OAUTH_AUTHORIZE_URL` and `BIGMODEL_OAUTH_AUTHORIZE_URL`.
2. Origin/base overrides without an environment prefix second, such as `PIXCODE_BASE_URL`, `PixCode_OAUTH_ORIGIN`, `PixCode_BUSINESS_BASE_URL`, and `BIGMODEL_API_BASE_URL`.
3. Environment-scoped overrides third, such as `PIXCODE_TEST_BASE_URL`, `PixCode_PRODUCTION_OAUTH_ORIGIN`, and `BIGMODEL_TEST_API_BASE_URL`.
4. Finally, the built-in default domains in the shared resolver.

`.env.development` stores only the test-environment link constants commonly used in local development; it does not itself select a product environment. Desktop startup scripts inject `PIXCODE_ENV` explicitly according to the chosen command; the default `pnpm dev:desktop` currently points to the production environment, and the test environment must explicitly use `pnpm dev:desktop:test`.

## Startup and CI

- `pnpm dev:desktop` defaults to the same as `pnpm dev:desktop:prod`.
- `pnpm dev:desktop:test` explicitly injects `PIXCODE_ENV=test`.
- `pnpm dev:desktop:prod` explicitly injects `PIXCODE_ENV=production`.
- When `PIXCODE_ENV` is unset or blank, `pnpm bootstrap:with-remote` injects `production` into all build subprocesses; explicit `test|production` values are retained, and invalid values are rejected before any initialization action. Test-environment artifacts should be paired with `pnpm dev:desktop:test`; see [Bootstrap commands](bootstrap.md).
- CI defaults to `production` when `PIXCODE_ENV` is not passed.
- CI accepts only `PIXCODE_ENV=test|production` and no longer reads `PIXCODE_DESKTOP_BUILD_ENV*` or `PIXCODE_API_ENV`.
- `PIXCODE_ENV=test` may only build, collect, and upload test artifacts; `publish-release.sh` rejects test-environment calls to the production release API.

## Installer Naming

Production-environment installers keep their original file names, such as `PixCode-3.0.0-mac-x64.dmg`. Test-environment installers append `_TEST` after the architecture, such as `PixCode-3.0.0-mac-x64_TEST.dmg`. The same rule applies to macOS, Windows, and Linux artifacts, avoiding confusion between test and production packages during download, upload, or manual acceptance. Build-artifact Feishu notifications show a "test environment/production environment" label; release publishing notifications are used only for production releases.
