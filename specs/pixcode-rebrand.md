# PixCode Rebranding Specification

This specification tracks the complete scope of transforming this repository identity to **PixCode**. The brand truth is defined in exactly one place:
`pixcodeBrand` in `packages/desktop/scripts/desktop-product-identity.mjs`. When adding new brand strings, add them there first, and then derive them into build scripts, the main process, and documentation. Do not hardcode separate copies across installers, scripts, or UI.

## Brand Facts

| Field             | Value                                                                                               |
| ----------------- | --------------------------------------------------------------------------------------------------- |
| Brand Name        | PixCode                                                                                             |
| Slug / CLI Name   | pixcode                                                                                             |
| Bundle ID         | in.uthakkan.pixcode                                                                                 |
| Preview Bundle ID | in.uthakkan.pixcode.preview                                                                         |
| Category          | AI Coding Agent                                                                                     |
| Tagline           | Your AI Coding Agent. Build. Code. Debug.                                                           |
| Homepage          | https://pixcode.uthakkan.in (`pixcodeBrand.homepage`, packaging metadata and README reference this) |
| Support Email     | support@uthakkan.in (`pixcodeBrand.supportEmail`)                                                   |
| Developer         | Muhammed Ajmal U K (UTHAKKAN), Kerala, India (`pixcodeBrand.developerName` / `developerLocation`)   |
| Contact Email     | contact@uthakkan.in (`pixcodeBrand.contactEmail`)                                                   |

The agent-facing identity and attribution prompt is specified in
[`specs/agent-identity.md`](agent-identity.md).

## Model Access: BYOK

The product strictly accepts user-provided API keys (direct connections to OpenAI, Anthropic, PixCode, etc.) and does not host an internal model gateway:

- Authentication and account systems (Supabase Auth) are decoupled from model access; no model quotas are distributed;
- No dependence on the official `pixcode.uthakkan.in` gateway; the official endpoint in `config/provider/pixcode-builtin.json` is preserved only as an optional configuration;
- Hosting a custom gateway is a future optional capability; before landing, user keys must not be forwarded to any proprietary service.

## Phase Breakdown

The rebranding is split into two phases: **Phase A (visible identity + packaging identity + auth) must not break existing builds**, while **Phase B (internal identifiers) is migrated separately**.
Internal `@pixcode/*` scopes, `PIXCODE_*` environment variables, and the `.pixcode` data directory are invisible to end-users, carry high risk, and are deferred to last.

### Phase A1 — Brand Facts & Visible Identity

- [x] Single `pixcodeBrand` definition + `appId` / `productName` / Linux executable and package name
- [x] Desktop `package.json` description / author / productName
- [x] About window application name, title, copyright
- [x] `<title>` tags across Web, Desktop renderer, Web Share, dev-docs
- [x] Package metadata homepage / author email / Linux maintainer
- [x] Development Electron bundle (`PixCode Dev`) and dev AUMID
- [x] Finder "Open in..." service name and workflow bundle id
- [x] Linux desktop entry default productName / iconName
- [x] Runtime app name (`PixCode` / `PixCode Dev` / `PixCode Preview`), tray tooltip, process name prefix, window title
- [x] Web login / share / remote control brand copy and OpenRouter attribution header
- [x] 725 user-visible copy items across 5 language packs (en, zh, ja, ko, ru) (only values updated; keys like `togglePixCodeStdioTap` preserved)
- [x] Windows installation directory detection, development remote cache directory, runtime local CA name
- [x] Affected engineering test expectations updated

> Note: The user data directory migrates with the app name: Electron userData changes from `ZCode` to `PixCode`; legacy directories are not automatically migrated.
> Conversation data remains under `PIXCODE_DATA_BASE_DIR` (`.pixcode`) and is unaffected; Electron-level caches such as embedded browser profiles are rebuilt in the new directory.

### Phase A1.5 — Domains, Documentation & Visible Copy

- [x] Homepage switched to `https://pixcode.uthakkan.in` (`pixcodeBrand.homepage`)
- [x] `README.md` (main English doc) / `README.zh-CN.md` rewritten: PixCode identity, BYOK details, upstream chat/Discord links and release notes removed, upstream attribution retained in explanatory section and `NOTICE.md`
- [x] `NOTICE.md` header updated with notice that this repository is a modified fork, with README anchor links corrected
- [x] 730 Markdown files and 3,220 occurrences updated in `docs/`
- [x] Android resources: `app_name`, remote control title and prompts updated

### Phase A2 — Packaging Assets & Deep Links

- [x] Full icon suite replaced: `public/logo/icons/*` (16–1024 + ico/icns), `packages/desktop/build/*` (`icon.*`, `icon_installer.*`, `icon_windows.png`, `tray_icon.ico`, `icons/16–512`, `dmg_background*.png`). Upstream assets must not be reused (trademark/copyright).
      Generation rules and source files described in "Brand Assets" section; DMG background updated with PixCode typography.
- [x] Deep link scheme: `pixcode://` is the only scheme registered in `protocols.schemes`, the main-process resolution allowlist, `desktopLinuxDeepLinkRegistration`, and `DEV_ELECTRON_PROTOCOL_SCHEME`; Supabase callback `pixcode://auth-callback` integrated. Android keeps accepting the legacy `zcode://remote` form inside `RemoteControlUrlPolicy` for QR codes issued before the rebrand, while `pixcode://remote` is the primary form.
- [x] NSIS installer logs / prompt copy (`installer.nsh` log name and `DetailPrint` prefix updated to PixCode).
- [x] Bundled helper binary names (`pixcode-runtime-host.exe`, `pixcode-installer-process-helper.exe`, `pixcode-preinstalled-entry-shim.exe`, `pixcode-window-bounds`): bundled-tools output, signature verification, NSIS generation defines, and main process path resolution updated as a group.
- [ ] Internal bundle directory `glm/` is retained (`Resources/glm/pixcode.cjs`, `bundled-agents/<platform>/glm`, `mock-cdn/.../glm/<platform>`). It is a packaging/remote-deploy layout contract consumed by `prepare-agent-node-bundle.mjs`, `official-plugin-definitions.rootCandidates`, and the `glm:` skill identity prefix; renaming it is deferred to a dedicated packaging migration. The CLI distribution package itself ships `agent/pixcode.cjs`.
- [x] Window titles and app name assertions across E2E and containerized E2E audited and updated.
- [x] CLI executable names: `pixcode` is the only `bin` entry; website and README explain `pixcode`; CLI distribution packages renamed (`pnpm build:pixcode`, `dist/pixcode/`, `pixcode-<version>.tar.gz`, `bin/pixcode.mjs`, installation directory `~/.pixcode/runtime`). No `zcode` command alias is shipped.
- [x] Android `applicationId` and `namespace` set to `in.uthakkan.pixcode`.

### Phase A3 — Authentication & Backend

Supabase project: ref `aatqoxfmwnvkgkzjnchx` (region ap-northeast-1, Postgres 17). Database migrations in `supabase/migrations/` serve as single source of truth; live project mirrors it.

- [x] `supabase/` landed: `config.toml`, `migrations/20261127120000_pixcode_core.sql`, `email-templates/`, `README.md`.
- [x] `profiles` table (1:1 with `auth.users`), `updated_at` trigger, `on_auth_user_created` profile creation trigger, RLS enforced: select/insert/update restricted to owner; anon read returns empty array, write rejected with 42501 (verified via REST).
- [x] Storage bucket `avatars`: public read, 5 MB, PNG/JPEG/WebP, write scoped to `<uid>/...` path.
- [x] Auth settings: Site URL `https://pixcode.uthakkan.in`, callback allowlist includes Pages preview domains, local 5173/4173 and `pixcode://auth-callback`, email confirmation enabled (`mailer_autoconfirm=false`).
- [x] `.env.example` added `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` / `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`; actual values stored only in untracked `.env.local`.
- [ ] Email template application: free tier + built-in SMTP requires paid plan to alter templates (`entitlement_required`). Templates are saved in `supabase/email-templates/` to be pasted once custom SMTP (Resend/Brevo) is configured.
- [x] Web login page, desktop deep link callback, and CLI login flow integrated with Supabase Auth (Desktop `supabase` provider + `pixcode://auth-callback`, CLI defaults to Supabase loopback login; z.ai/account provider CodingPlan login retained as explicit option).
- [x] `packages/server` JWT verification: verified against Supabase JWKS (ES256) (issuer/audience/exp/nbf/sub + JWKS cache), coexisting with legacy `PIXCODE_SERVER_AUTH_TOKEN`.

### Phase B — Internal Identifiers

- [x] Workspace scope is `@pixcode/*` across `package.json`, `tsconfig` paths, `architecture-policy.yaml`, and the lockfiles; no `@zcode/*` scope remains. The nested `apps/pixcode-cli` lockfile was updated to the same scope.
- [x] Runtime environment variables use the `PIXCODE_*` prefix (`PIXCODE_DATA_BASE_DIR`, `PIXCODE_ENV`, `PIXCODE_PREVIEW_IDENTITY`, E2E switches). The `zcode` names survive only where persisted or third-party code requires them.
- [x] `PIXCODE_PROTOCOL_NAME = "PixCode Protocol"` and protocol constants are updated.
- [x] Data directory is `.pixcode` (`~/.pixcode`, `<workspace>/.pixcode`); legacy `.zcode` data is read only through the explicit migration paths.
- [x] Wire/storage compatibility keeps: `zcodeagentmcp` MCP source value, `zcodefeedbackaccesstoken` credential key, `zcode-artifact://` published artifact URI, legacy provider ids (`builtin:bigmodel*`, `account:zai-*`, `account:bigmodel-*`, `glm`, `zcode`), and the `zcode-agent` persisted agent id. Renaming any of them would orphan persisted user data or break the backend contract.

## Invariants

1. `LICENSE`, `NOTICE.md`, and `THIRD-PARTY-NOTICES.md` must be preserved; Apache-2.0 attributions and third-party notices cannot be removed, only annotated with modification statements.
2. Upstream trademarks and visual assets do not transfer with the repository: product name and icons must be replaced completely, not just display names.
3. `PIXCODE_ENV=test` is always the Preview identity; flavor and backend environment are independent axes and must not be conflated.
4. Packaged Windows AUMID must equal electron-builder's `appId`; development builds use an isolated AUMID to avoid polluting production Shell identity.

## Brand Assets

Icons are derived exclusively from user-supplied source files without redrawing glyphs:

| Source File                     | Description           | Purpose                         |
| ------------------------------- | --------------------- | ------------------------------- |
| Background icon (1254², opaque) | Pure white + black P  | Reference brand proportions     |
| Transparent icon (1536×1024, a) | Black P, bbox 751×751 | Glyph source for all icon sizes |

Generation rules (PNG decode, composite, and scale handled without sharp dependency):

- Plate: 1024² rounded square, corner radius 22.6%, vertical gradient `#FFFFFF → #F4F5F7`. The light plate needs no white outline; interactive logo shells may use a 1px 8% black inset border.
- macOS application icons inset the plate to 824×824 on the 1024 canvas (100px transparent safe area) so Dock/Finder sizing matches other apps. `icon_dock.png` carries the padded art for the runtime Dock override; web/favicon/site art stays full-bleed.
- Glyph: centered black glyph (`#0B0B0C`) scaled by area, with width occupying 58% of the plate.
- Output: `16/24/32/48/64/128/256/512/1024` PNG; `icon.icns` bundled via `iconutil`, `icon.ico` PNG-in-ICO (256/128/64/48/32/24/16), `favicon.ico` uses the same multi-size ICO.
- Output paths: `packages/desktop/build/` (`icon.*`, `icon_dock.png`, `icon_installer.*`, `icon_windows.png`, `icons/*`), `public/logo/icons/*`, `public/icon_512@2x.png`, `packages/web/public/favicon.ico`, `site/` (`favicon.ico`, `icon-64.png`, `icon-512.png`, `apple-touch-icon.png`, `og.png`).
- DMG background: 540×380 / 1080×760, light plate + PIXCODE wordmark + arrow.
- Site navigation and footer use `/icon-64.png` (rendered at 24px), `og.png` uses the same white icon in the header lockup at 1200×630.
- `apple-touch-icon.png` is an opaque white 180px square so iOS applies its own rounded mask without black corners.
- The About window, login, startup shell, titlebar badge, and share header all render the same white tile with the black P mark. No legacy Z glyph or dark app-icon tile remains.

When replacing icons, verify paths in `electron-builder.config.js`: `build/icon.png`, `build/icon_windows.png`, `build/icon.ico`, `build/icons/512x512.png`, and `dmg.icon`.

## Domain & Pre-release

`site/` is the static site for `pixcode.uthakkan.in`, hosted directly on Cloudflare Pages without build steps or Functions:

| Path       | File                | Purpose                                  |
| ---------- | ------------------- | ---------------------------------------- |
| `/`        | `site/index.html`   | Landing page (English, BYOK positioning) |
| `/docs`    | `site/docs.html`    | Settings "Product Docs" entry            |
| `/terms`   | `site/terms.html`   | Login Terms of Service                   |
| `/privacy` | `site/privacy.html` | Login Privacy Policy                     |
| 404        | `site/404.html`     | Custom 404 page                          |

- `_headers` serves CSP, HSTS, Referrer-Policy, and static asset caching; `_redirects` retains only `/home → /`.
- `wrangler.toml` fixes project name `pixcode-site` and `pages_build_output_dir = "."`.
- Local preview via `pnpm site:dev`; deploy via `pnpm site:deploy`; format check via `pnpm exec oxfmt --check site`; HTML validation via `npx html-validate site/*.html`.
- GitHub Releases links and `v4.0.0` version strings in the landing page are placeholders prior to release and must align with artifacts.

## Acceptance

```bash
pnpm typecheck
pnpm lint
pnpm architecture:check --changed
pnpm docs:stale-phrases:check
pnpm test:engineering
pnpm test:engineering packages/desktop/test/desktopProductIdentity.test.ts
pnpm test:engineering packages/desktop/test/devElectronAppBundle.test.ts
```

Desktop smoke: `PIXCODE_ENV=production pnpm bundle:desktop` produces package named `PixCode-<version>-<platform>-<arch>`, with `appId` `in.uthakkan.pixcode`, About dialog displaying PixCode, and Linux `Icon=pixcode`.
