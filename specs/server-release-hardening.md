# Server and release hardening

Status: implemented by this change.

## Scope

This spec covers five independent security and release-integrity boundaries:

1. Default loopback bind and fail-closed server authentication.
2. Explicit Supabase owner allowlist for server access.
3. SHA-256 verification in the CLI distribution installer.
4. Fail-closed Windows auto-update on unsigned builds.
5. Identity-correct release artifact parsing and release ordering.

## Owners

| Boundary                        | Sole owner                                                                                                       | Inputs                                                                                     | Consumers                                                       |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| HTTP bind and credential policy | `packages/server/src/http.ts` (`createHttpServer`)                                                               | `HttpServerOptions`, `PIXCODE_SERVER_HOST`, `PIXCODE_SERVER_AUTH_TOKEN`, Supabase settings | `packages/server/src/entry-http.ts`, Web/desktop remote clients |
| Supabase owner allowlist        | `packages/server/src/http.ts` authorization middleware                                                           | `PIXCODE_SERVER_OWNER_SUBJECTS`, `PIXCODE_SERVER_OWNER_EMAILS`, verified JWT claims        | Protected `/ws` and `/api/*` routes                             |
| Installer integrity             | `scripts/pixcode-distribution/installer.mjs` generated `install.sh`                                              | `latest.json` (`version`, `tarball`, `sha256`)                                             | Installed `pixcode` runtime                                     |
| Windows update installability   | `packages/desktop/src/main/autoUpdater.ts`                                                                       | packaged `resources/app-update.yml` `publisherName`                                        | Update menu, renderer update state, update check results        |
| Release artifact identity       | `scripts/publish-release.mjs` parser deriving names from `packages/desktop/scripts/desktop-product-identity.mjs` | built artifact file names                                                                  | Update API manifests, GitHub release assets                     |

## Product rules

### 1. Server bind and authentication

- A server started without an explicit bind host listens on loopback `127.0.0.1`, never on all interfaces.
- `PIXCODE_SERVER_HOST` / `HOST` still override the bind host.
- A non-loopback bind host is allowed only when at least one credential verifier is configured: a static `PIXCODE_SERVER_AUTH_TOKEN`, or Supabase JWT verification.
- Startup fails before listening when a non-loopback host has no credential verifier.
- `localhost`, `127.0.0.0/8`, and `::1` are loopback. Every other value is treated as non-loopback; no DNS resolution is performed.
- The `pixcode --web` wrapper keeps its existing behavior: it passes `127.0.0.1` and an explicit auth token value, including the empty value when token protection is disabled for loopback.

### 2. Supabase owner allowlist

- Supabase JWT verification alone is not an authorization decision for the agent, terminal, and file surface.
- `PIXCODE_SERVER_OWNER_SUBJECTS` and `PIXCODE_SERVER_OWNER_EMAILS` define an explicit owner allowlist. Values are comma- or whitespace-separated. Subject matching is exact; email matching ignores surrounding whitespace and case.
- A configured allowlist is enforced on every Supabase-authenticated request. A verified token whose subject and email are not in the allowlist receives HTTP `403 Forbidden`.
- A valid static `PIXCODE_SERVER_AUTH_TOKEN` remains sufficient by itself; it represents the server owner.
- A non-loopback server with Supabase verification must configure a non-empty owner allowlist. Startup fails otherwise, even if a static token is also configured.
- A loopback server may run Supabase verification without an allowlist so local development remains usable; in that case any verified Supabase token is accepted.
- Missing or invalid credentials still receive `401 Unauthorized`; a verified but unauthorized identity receives `403 Forbidden`.

### 3. Installer integrity

- `latest.json` must provide `version`, `tarball`, and a 64-character hexadecimal `sha256`.
- `version` and `tarball` must each be a single path component made only of `[A-Za-z0-9._+-]`; they must not start with `.` or contain `..`.
- The installer downloads the tarball into a temporary directory, computes SHA-256 locally, and compares it with the published digest before any extraction.
- Missing, malformed, or mismatched digests fail closed and leave no installed runtime change.
- Local hashing uses `sha256sum` when available and `shasum -a 256` otherwise; if neither exists, installation fails.

### 4. Windows auto-update installability

- A packaged Windows build must not offer or download an update unless the packaged `resources/app-update.yml` contains a non-empty `publisherName`, which is written only for signed builds.
- When `publisherName` is absent, unreadable, empty, or malformed, auto-update is disabled for the process. The menu/state reports updates as disabled, and manual/forced checks return a clear error instead of downloading an installer that cannot pass Authenticode verification.
- Development builds and non-Windows builds are unchanged.
- No signing credential, certificate, or signer script is introduced by this gate.

### 5. Release artifact identity and ordering

- Release artifact parsing accepts both product identities: `PixCode-<version>-<mac|win|linux>-<arch>.<ext>` and `PixCode Preview-<version>-<mac|win|linux>-<arch>.<ext>`.
- Product names are derived from the desktop product identity module rather than duplicated in the publisher script.
- `--require-all` validation completes before any manifests are written or uploaded and before GitHub release creation.
- GitHub release assets include both official and Preview product names.
- Update API publication remains the last step and is skipped when Cloudflare credentials are absent.

## Interfaces

### Server

`HttpServerOptions.supabaseAuth` gains optional `allowedSubjects` and `allowedEmails` string arrays. `createHttpServer` exports the bind/authorization helpers used by tests:

- `DEFAULT_HTTP_SERVER_HOST`
- `resolveHttpServerBindHost(host)`
- `isLoopbackBindHost(host)`
- `parseOwnerList(raw)`
- `assertHttpServerSecurity(options, bindHost)`
- `isSupabaseOwnerAllowed(claims, allowlist, options)`

Startup throws a plain `Error` with an actionable message before `serve()` is called.

### Installer

The generated shell script reads the existing `sha256` field produced by `scripts/build-pixcode.mjs` and its sibling `sha256.txt` remains informational. No new server endpoint is required.

### Auto-update

`packages/desktop/src/main/windowsUpdateSigning.ts` owns the pure detection logic:

- `hasWindowsUpdatePublisherName(configText): boolean`
- `isWindowsUpdateSignatureVerifiable(resourcesPath): Promise<boolean>`

### Release publisher

`scripts/publish-release.mjs` exports:

- `releaseArtifactProductNames()`
- `parseReleaseArtifactName(name, version, productNames?)`

## Event order

Server startup and request authorization:

```text
entry-http env parse
  -> createHttpServer resolves bind host (default 127.0.0.1)
  -> assert static token or Supabase verifier for non-loopback
  -> assert Supabase owner allowlist for non-loopback
  -> listen
request on /ws or /api/*
  -> static token valid? accept
  -> Supabase token verified? no -> 401
  -> owner allowlist configured? check subject/email -> no match -> 403
  -> accept
```

Installer:

```text
fetch latest.json
  -> validate version/tarball path components and sha256 shape
  -> download tarball
  -> compute local sha256
  -> mismatch/missing? abort before extraction
  -> extract, move release, update current symlink
```

Windows updater initialization:

```text
initAutoUpdater
  -> packaged Windows? no -> existing flow
  -> read resources/app-update.yml
  -> publisherName present? no -> disable updates, report disabled state
  -> yes -> existing check/download/install flow
```

Release publishing:

```text
collect artifacts with identity-aware parser
  -> --require-all verifies every expected platform
  -> write manifests
  -> create GitHub release with all product identities
  -> upload update manifests (optional credentials)
```

## Acceptance scenarios

1. `createHttpServer(services, 0)` binds `127.0.0.1`; an explicit `0.0.0.0` without credentials throws before listening.
2. Non-loopback with a static token starts; non-loopback with Supabase verification and no owner allowlist throws.
3. A verified Supabase token with an allowlisted subject gets `200` on `/api/server-info`; a verified token with another subject gets `403`; an invalid token gets `401`.
4. A loopback Supabase server without an allowlist accepts a valid token (local development remains usable).
5. The installer aborts before extraction for a missing `sha256`, malformed digest, digest mismatch, or traversal-shaped `version`/`tarball`.
6. The installer succeeds for a matching digest and installs the expected version.
7. A packaged Windows build without `publisherName` never starts an update check or download; manual checks return an explicit error. A build with `publisherName` keeps the existing behavior.
8. `parseReleaseArtifactName` accepts official and Preview names, maps platform/arch, and rejects mismatched versions, `_TEST` artifacts, unknown extensions, and path-like names.
9. `release.yml` runs `--require-all` manifest generation before creating the GitHub release and uploads both product names.
