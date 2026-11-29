# CDN Zip Plugin Source Installation Design

## 1. Goals / non-goals

### Goals

- Support marketplace plugin entries pointing at CDN-hosted `.zip` plugin packages, reusing the existing installation loop:
  `installMarketplacePlugin` -> `cacheMarketplacePlugin` -> `resolvePluginSourceRoot` -> copy to
  `~/.pixcode/cli/plugins/cache/{marketplace}/{plugin}/{version}/` -> write
  `installed_plugins.json`.
- Add an explicit artifact type on the plugin entry's existing `{ "source": "url" }`:
  `{ "source": "url", "type": "zip", ... }`. A `{ "source": "url" }` without `type`
  keeps legacy git clone semantics; do not infer zip from the URL suffix.
- After download, validation, and extraction, still return a plain directory tree. The final installation artifact remains a directory containing
  `.pixcode-plugin/plugin.json`, `.claude-plugin/plugin.json`, or `.codex-plugin/plugin.json`,
  without retaining the zip archive long-term.
- The download pipeline must align with the existing marketplace/git network egress policy. Existing git subprocesses inject explicit network environment such as `PIXCODE_HTTP_PROXY` through
  `buildMarketplaceGitEnv()` and `applyNetworkEgressEnv()`;
  zip downloads should use the same network egress semantics rather than bypassing proxy configuration.
- Preserve Claude Marketplace Git compatibility. Phase 1 originally did not change `github`, `git`, `url`, or
  `git-subdir`; the later [Public GitHub plugin source without Git installation spec](./plugin-github-archive-source.md)
  converged anonymously readable GitHub HTTPS sources onto the same safe ZIP materializer, while other sources still use system Git.
  `npm` / `pip` remain recognized-but-not-installed diagnostic paths.
- On a spec-first basis, leave later coding agents concrete files, tests, and a rollout checklist.

### Non-goals

- Phase 1 does not support the marketplace itself being distributed as zip. An existing marketplace source's `"url"` still means
  HTTP-fetching `marketplace.json`, a different axis from plugin entry sources.
- Phase 1 does not implement package-manager installation inside zips and does not run `npm install` / `pip install`.
- Phase 1 does not change the plugin runtime, enabled state, or MCP/hook safety policies, nor sink any business state into the Electron
  main process, relay, or web remote pipeline.
- Phase 1 does not implement an automatic update daemon; it only extends pin-reading capability used by existing overview/update detection.
- Phase 1 introduces no new cache layout and does not use zip files as long-term cache keys or installation artifacts.

## 2. Source schema

Add a plugin entry URL artifact type:

```json
{
  "name": "cdn-plugin",
  "version": "1.2.3",
  "description": "Install from CDN zip",
  "source": {
    "source": "url",
    "type": "zip",
    "url": "https://cdn.example.com/pixcode/plugins/cdn-plugin-1.2.3.zip",
    "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "path": "packages/cdn-plugin",
    "stripRoot": true
  }
}
```

Field semantics:

| Field       | Phase 1 semantics                                                                                                                                                                                                                                                             |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `source`    | Fixed as `"url"`. This is a plugin entry source, not a marketplace source.                                                                                                                                                                                                    |
| `type`      | Required as `"zip"` for zip artifacts. Missing or `"git"` keeps legacy git clone. Unknown values diagnose/error directly without fallback.                                                                                                                                    |
| `url`       | Required; remote CDNs must be `https://` URLs. Local tests/fixtures may use loopback HTTP (`localhost` / `127.0.0.1` / `::1`).                                                                                                                                                |
| `sha256`    | Required for zip sources, 64 lowercase hex characters. After download, the digest must validate before extraction is allowed.                                                                                                                                                 |
| `path`      | Optional plugin subdirectory after zip extraction. Semantics align with git sources' `path`: safely extract to a temporary root first, then locate the plugin root inside it with `resolveInside(path)`.                                                                      |
| `headers`   | Optional, ordinary string headers only; sensitive headers such as `Authorization` and `Cookie` are prohibited in marketplace JSON. Phase 1 recommends supporting only public CDNs, without writing credentials into the marketplace.                                          |
| `stripRoot` | Optional boolean. `true` means that when all zip entries share one safe top-level directory, that layer may be stripped when locating the root; `true` is the recommended default, but implementation must make it mutually exclusive with `path` or define clear precedence. |

Recommended minimal public CDN entry:

```json
{
  "name": "superpowers-cdn",
  "source": {
    "source": "url",
    "type": "zip",
    "url": "https://cdn.example.com/plugins/superpowers.zip",
    "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  }
}
```

Monorepo zip entry with a subdirectory:

```json
{
  "name": "atomic-agents",
  "source": {
    "source": "url",
    "type": "zip",
    "url": "https://cdn.example.com/archives/agents-bundle.zip",
    "sha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    "path": "claude-plugin/atomic-agents"
  }
}
```

Why not adopt a typeless `{ "source": "url", "url": "https://...zip" }`:

- The current plugin entry `{source:"url"}` enters
  `resolveGitPluginSource()` in `resolvePluginSourceRoot()` and clones `source.url`.
- The current marketplace source `{source:"url"}` in `loadMarketplaceFromSource()` instead
  `fetch(source.url)`es and parses JSON. The two `"url"` values belong to different layers, and continued mixing would break Claude
  marketplace compatibility and users' mental models.
- Zip must therefore be written explicitly as `{source:"url", type:"zip"}`. Guessing the type from a `.zip` suffix is prohibited,
  because CDN signed URLs and suffix-less artifact URLs are both common.

### Marketplace URL filename and JSON contract

- A marketplace URL's filename plays no part in type judgment. `marketplace.json`, `index.json`, and extensionless URLs
  are all downloaded and JSON-parsed through the existing marketplace URL fetch path.
- Response content continues using the existing marketplace manifest format, with the top level directly containing a valid `name` and `plugins`;
  extension fields such as `description`, `owner`, and `description_i18n` may remain in the raw manifest under existing lenient parsing rules.
- No `{ "marketplace": { "name": "..." }, "plugins": [...] }` envelope compatibility is added. CDN publishers must output
  the existing format, avoiding clients maintaining two synonymous schemas simultaneously.
- A plugin artifact's zip filename likewise plays no part in judgment. The client dispatches only by the plugin entry's
  `{ "source": "url", "type": "zip" }` and validates downloaded content with `sha256`.

The official CDN marketplace may directly use:

```json
{
  "name": "pixcode-plugins-official",
  "description": "Official PixCode plugins marketplace",
  "plugins": [
    {
      "name": "example-plugin",
      "version": "0.1.1",
      "source": {
        "source": "url",
        "type": "zip",
        "url": "https://pixcode.uthakkan.in/zcode/official-plugin/plugins/example-plugin/0.1.1/plugin.zip",
        "sha256": "5e93c44a9a3c292d6c59688d76874d9035ff740486390612c5daf13566d4049b",
        "path": "example-plugin"
      }
    }
  ]
}
```

The entry URL is `https://pixcode.uthakkan.in/zcode/official-plugin/index.json`. Versions and digests in the example
represent only a publish-time snapshot; client smoke tests should read the live version from overview, avoiding hardcoded drift from incremental CDN publishing.

## 3. Install pipeline steps

Current installation pipeline facts:

- `installMarketplacePlugin()` first ensures the marketplace manifest is available, then resolves the dependency closure.
- Each entry enters `cacheMarketplacePlugin()`.
- `cacheMarketplacePlugin()` calls `resolvePluginSourceRoot()` to obtain `{ path, cleanup? }`.
- It then reads the plugin root's manifest version, computes the cache directory, `rm target`s, then `cp sourceRoot.path`
  to cache, and finally writes the installation record.
- `validateMarketplacePlugin()`, `describeMarketplacePlugin()`, and marketplace source validation
  also call `resolvePluginSourceRoot()`; the zip resolver must therefore be a temporary-directory + cleanup contract, not serve only the installation path.

Phase 1 zip installation steps:

1. `installMarketplacePlugin({ marketplace, name })` stays unchanged and finds the target `PluginMarketplaceEntry`.
2. `cacheMarketplacePlugin()` stays unchanged and calls `resolvePluginSourceRoot({ entry, ... })`.
3. `resolvePluginSourceRoot()` dispatches by `source.type` in the `sourceKind === "url"` branch:
   - When `url` is missing, not a string, or empty, error immediately; field errors in an explicit object source must not continue to the
     `localByName` fallback.
   - Missing `type` or `"git"`: continue calling the existing `resolveGitPluginSource()`.
   - `type === "zip"`: enter the zip download/extraction installation path.
   - Any other `type`: report an unsupported/invalid source.
   - Validate the `url` / `sha256` / `path` / `headers` / `stripRoot` shape.
   - Call `resolveZipPluginSource({ url, sha256, path, headers, stripRoot, signal })`.
4. `resolveZipPluginSource()` creates a temporary directory, for example `mkdtemp(join(tmpdir(), "pixcode-plugin-zip-"))`.
5. Download the zip to a temporary file or stream it into one:
   - Use the same AbortSignal as marketplace operations.
   - Align network egress configuration such as `PIXCODE_HTTP_PROXY` / `PIXCODE_HTTPS_PROXY` / `PIXCODE_NO_PROXY` / CA.
   - Track cumulative downloaded bytes, aborting immediately and deleting the temporary directory when the limit is exceeded.
6. Compute the downloaded content's SHA-256:
   - If the entry provides `sha256`, the actual digest must match exactly.
   - If policy allows missing `sha256`, still compute the digest and use it only for logs/diagnostics/update pins.
7. Safely extract the zip to a temporary extract root:
   - Validate each entry path, rejecting absolute paths, `..`, backslashes, Windows drives, empty paths, and NUL paths.
   - Reject symlinks, devices, sockets, and other non-regular files/directories.
   - Tally uncompressed bytes, file counts, directory counts, and single-file sizes per entry, failing on limit excess.
8. Locate the plugin root:
   - If `path` exists: use `resolveInside(extractRoot, path)` and require the directory to exist.
   - Otherwise if `stripRoot === true` or root detection is enabled by default: when all extracted entries share one top-level directory, use that top-level directory.
   - Otherwise use `extractRoot`.
   - The located root goes to the existing `validatePluginRoot()` / `resolveInstalledPluginVersion()` and must yield a valid plugin manifest, unless entry `strict:false` follows existing synthetic manifest rules.
9. `resolveZipPluginSource()` returns `{ path: pluginRoot, cleanup }`. Cleanup uses finite retries; failure paths must preserve
   the original download, validation, or extraction error and attach cleanup failure as an additional diagnostic.
10. `cacheMarketplacePlugin()` continues copying the plain directory by existing logic to:

```text
~/.pixcode/cli/plugins/cache/{marketplace}/{plugin}/{version}/
```

11. Source cleanup after successful cache copying is best-effort; cleanup failure must not block installation-record construction or
    `saveInstalledPlugins()`, avoiding cache and `installed_plugins.json` divergence.
12. `ensureMarketplaceEntryManifest()`, installation-record `source` writeback, and `saveInstalledPlugins()` all follow current logic. The installation record's `source` should preserve the complete zip source object for later `sha256` update-pin comparison.

## 4. Security requirements

### HTTPS

- Phase 1 remote CDNs allow only `https://` by default. `http://` is allowed only for loopback hosts (`localhost`, `127.0.0.1`, `::1`) for fixtures simulating real URLs and development validation.
- URLs must parse with `new URL()`; `file://`, `data:`, `blob:`, and `ftp:` are prohibited.
- When following redirects, the final URL must also be `https://`; redirect counts have an upper limit.

### Headers

- `headers` allows only ordinary string key-values.
- Sensitive headers are rejected by default: `authorization`, `cookie`, `proxy-authorization`, `set-cookie`.
- Redirects continue sending custom `headers` only when the target URL shares the current URL's origin; cross-origin redirects
  must clear all custom `headers` rather than relying on a sensitive-header denylist to prevent information leakage.
- Phase 1 recommends supporting only public CDNs. Private CDNs require designing credential-store integration first; tokens must not be written into marketplace JSON.

### Network egress

- ZIP downloads must use the adapters' web-fetch network egress semantics: explicit `PIXCODE_HTTP_PROXY` / `PIXCODE_NO_PROXY`
  take precedence, with fallback reads of user `HTTP_PROXY` / `HTTPS_PROXY` / sealed in `PIXCODE_TOOL_ENV_PASSTHROUGH_JSON`,
  `NO_PROXY`.
- The default HTTP resolver recognizing only explicit PixCode proxies cannot be used directly; otherwise, after the agent cleans standard proxy variables, git sources
  could install while ZIP sources attempt direct connections.
- CA, timeout, download size limits, and AbortSignal continue to be handled by the shared HTTP adapter, without duplicate implementation in the plugin layer.

### Integrity

- `sha256` is required by secure default, formatted as 64 hex characters and lowercased before comparison.
- When `sha256` is missing, install blocks and validate returns a clear diagnostic prompting that the manifest must provide `sha256`.
- Validation must happen before extraction. On digest mismatch, nothing may be extracted, no cache written, and no install record written.
- On download, validation, or extraction failure, the temporary directory must be cleaned up.
- Temporary-directory deletion makes at least a finite number of retries. If it ultimately fails, the original business error remains primary; the successful installation path must not roll back or skip the installed record because of
  cleanup failure.

### Zip Slip / unsafe entry

- Zip entry path normalization may reference the approach in `packages/services/src/skill-sync/skillSyncPath.ts`:
  reject absolute paths, `..`, backslashes, Windows drives, and empty segments, then use `relative(targetRoot, targetPath)`
  to reconfirm the target remains inside the extract root.
- Do not rely only on yauzl's path strings; perform containment yourself before writing files.
- Handle zip directory entries and file entries separately. Reject symlinks and special files; if the library cannot reliably expose external attrs,
  Phase 1's conservative policy writes only regular file entries and directory entries, failing other types.

### Size limits

Recommended constants live inside the adapters plugin zip helper:

```ts
const ZIP_DOWNLOAD_MAX_BYTES = 100 * 1024 * 1024;
const ZIP_EXTRACT_MAX_BYTES = 250 * 1024 * 1024;
const ZIP_MAX_ENTRIES = 20_000;
const ZIP_MAX_SINGLE_FILE_BYTES = 50 * 1024 * 1024;
```

Defaults may be adjusted by product, but must include:

- a compressed download limit;
- an uncompressed extracted-bytes limit;
- an entry-count limit;
- a single-file limit;
- temporary-directory cleanup.

### Network / proxy

- Existing git clone uses `execGitCommand()`, whose env comes from `buildMarketplaceGitEnv()` ->
  `sanitizePixCodeRuntimeEnv()` -> `applyNetworkEgressEnv()`.
- Zip downloads do not go through a git subprocess and cannot naturally inherit that env; implementation should add a fetch dispatcher/proxy-agent
  adaptation point or extract a shared network egress helper so HTTP zip downloads align with marketplace/git network policy.
- `@pixcode/adapters` already depends on `proxy-agent`, which may be preferred for constructing the Node fetch dispatcher; concrete APIs need validation against current Node/undici types at coding
  time, without this spec assuming nonexistent call signatures.

## 5. Update detection changes

Current update-detection facts:

- `apps/pixcode-cli/packages/bootstrap/src/plugins.ts` reads
  `entry.version` and `readPluginSourceSha(entry.source)` when building `latestPinByPluginId`.
- `comparePluginUpdate()` priorities are:
  1. Latest version exists -> semver/version compare;
  2. Otherwise latest sha exists -> sha identity compare;
  3. Otherwise -> `none`.
- `readPluginSourceSha()` currently reads only `source.sha`, compatible with `source.commit`.

Zip design:

- Keep version primary: when a marketplace entry has `version`, version remains the update axis.
- When an entry has no `version` but the zip source has `sha256`, use `sha256` as the content-integrity pin and update identity.
- To avoid conflating git commit shas with zip sha256, a more general helper is recommended:

```ts
readPluginSourcePin(source): { kind: "git-sha" | "zip-sha256"; value: string } | undefined
```

For minimal Phase 1 changes, the existing `readPluginSourceSha()` may also be extended:

- For git/url/github/git-subdir, return `sha` / `commit`;
- For zip, return `sha256`;
- Comments must clarify that this value is a "source identity pin" and no longer means only a git sha.

Recommended final name: `readPluginSourceIdentityPin()`, with parameter names in `bootstrap/src/plugins.ts` and
`version-compare.ts` updated in sync to reduce later misreading.

Installation records:

- `cacheMarketplacePlugin()` currently writes `input.entry.source` verbatim into `InstalledPluginRecord.source`.
  A zip installation record can therefore retain `source.sha256` for the next overview comparison.
- If missing `sha256` were allowed, the installation record could store the actual download digest as an internal field, but that would change the record schema.
  Phase 1 recommends adding no persistent field: entries missing `sha256` provide no update pin and can rely only on `version`.

## 6. Files/modules to touch

Must modify:

- `docs/plugin-cdn-zip-source.md`
  - This spec, updating decisions and acceptance results with implementation.
- `docs/claude-code-marketplace-plugin-compat.md`
  - Add `{source:"url", type:"zip"}` to the plugin entry source matrix.
  - Clarify that typeless `{source:"url"}` remains the git clone compatibility path and does not mean HTTP zip.
- `apps/pixcode-cli/packages/adapters/package.json`
  - `@pixcode/adapters` currently has no `yauzl`; if yauzl is adopted, adapters must declare the dependency itself.
  - The repository already has `yauzl`: `packages/desktop/package.json` and `packages/services/package.json` both depend on
    `yauzl` / `@types/yauzl`, but it cannot be used implicitly across packages.
- `apps/pixcode-cli/packages/adapters/src/plugins/marketplace.ts`
  - `PluginMarketplaceEntry.source` remains `unknown`, but `sourceKind === "url"` must dispatch by `source.type`.
  - Add `readPluginSourceIdentityPin()` or extend/rename `readPluginSourceSha()`.
  - `validateMarketplaceEntryShape()` gains zip shape and integrity diagnostics.
  - `getMarketplaceSourceValidationDeferral()` may also treat zip as a remote plugin source, deferring at marketplace-level
    validation to avoid bulk-downloading hundreds of zips.
- `apps/pixcode-cli/packages/adapters/src/plugins/zip-source.ts` (recommended new file)
  - `resolveZipPluginSource()`, download, sha256, safe extract, root locate.
  - Keep marketplace.ts size controllable.
- `apps/pixcode-cli/packages/adapters/src/plugins/index.ts`
  - If a new public helper or test export is needed, update the barrel.
- `apps/pixcode-cli/packages/adapters/src/network/subprocess-env.ts` or an adjacent network helper
  - Extract HTTP fetch/proxy alignment logic, preventing zip downloads from bypassing network policies such as `PIXCODE_HTTP_PROXY`.
- `apps/pixcode-cli/packages/bootstrap/src/plugins.ts`
  - Update overview's latest/installed pin reads extend from git sha to zip sha256.
- `apps/pixcode-cli/packages/adapters/src/plugins/version-compare.ts`
  - If string pins are retained, logic may stay unchanged but naming/comments update; if pin kinds are distinguished, update types and tests.

Tests that must be added/updated:

- `apps/pixcode-cli/packages/adapters/tests/plugins.test.ts`
- `apps/pixcode-cli/packages/adapters/tests/version-compare.test.ts`
- If a network/proxy helper is extracted: corresponding adapters network unit tests.

May need modification:

- `pnpm-lock.yaml`
  - Updates after adapters adds the `yauzl` dependency.
- `apps/pixcode-cli/packages/bootstrap/tests/plugins.test.ts`
  - If overview schema or helper semantics are exposed at the bootstrap layer, add coverage.

Should not modify:

- Electron main process / relay business state.
- Web remote task/session realtime semantics.
- Plugin cache layout and runtime-loader installed-artifact read semantics.

## 7. Test plan

### Unit: source parsing / validation

- zip source shape valid:
  - `source:"url"`, `type:"zip"`, an HTTPS or loopback HTTP url, valid sha256, optional path, optional stripRoot.
- zip source invalid:
  - Missing url;
  - Non-loopback `http://`;
  - `file://`;
  - Sha256 not 64 hex;
  - Headers not an object;
  - sensitive headers;
  - `path` containing `..` / a Windows drive / backslashes.
- Marketplace-level validation returns `plugin_validation_deferred` for remote zip sources without bulk downloads.

### Unit: download / integrity

- Download the zip and continue after sha256 matches.
- Sha256 mismatch: error, clean the temporary directory, write no cache, write no installed record.
- Download exceeding the compressed limit: error and abort.
- AbortSignal support: clean the temporary directory after aborting mid-download.
- Cleanup failure: failure paths preserve the original error with a cleanup diagnostic; when cache copying already succeeded, still write the
  installed record.
- Proxy configuration test: provide user `HTTP_PROXY` only in `PIXCODE_TOOL_ENV_PASSTHROUGH_JSON` without setting
  `PIXCODE_HTTP_PROXY`, asserting ZIP requests still pass through the local proxy; the test must not access the external network.
- Redirect safety test: reject redirects to non-HTTPS, non-loopback URLs; do not forward custom
  `headers` on cross-origin redirects, while same-origin redirects may retain ordinary headers.

### Unit: safe extract fixtures

- Normal zip: the root directly contains `.claude-plugin/plugin.json`.
- Single-top-level-directory zip: `plugin-1.0.0/.claude-plugin/plugin.json`, installing successfully after default root detection/`stripRoot:true`.
- Subdirectory zip: `bundle/claude-plugin/atomic-agents/.claude-plugin/plugin.json` + `path` installs successfully.
- Zip Slip:
  - `../escape.txt`;
  - `/absolute.txt`;
  - `C:\escape.txt`;
  - `nested/../../escape.txt`;
  - Backslash paths.
- Special entries:
  - symlink;
  - Device/socket or unknown types;
  - Directory/file mixes.
- limit:
  - Entry count over limit;
  - Extracted bytes over limit;
  - Single file over limit.

### Unit: install/cache behavior

- After `installMarketplacePlugin()` installs a zip source, the cache path remains:

```text
cache/{marketplace}/{plugin}/{version}/
```

- The installation record `source` retains `{source:"url", type:"zip", url, sha256, ...}`.
- The existing rule that a zip plugin manifest version takes precedence over the marketplace entry version remains unchanged.
- `describeMarketplacePlugin()` may temporarily download/extract/enumerate components for an uninstalled zip plugin, then clean up.
- `validateMarketplacePlugin()` deep-scans the root for a single zip plugin.

### Unit: update detection

- Entry has `version` and `sha256`: the version axis takes precedence, and a sha256 change with the same version -> `none`.
- Entry has no `version`, and installed/source sha256 differs from latest/source sha256 -> `update-available`.
- Latest has sha256 and installed lacks sha256 -> `version-changed`.
- No version and no sha256 -> `none` or a warning, fixed by product decision.
- Existing git `sha` / `commit` tests keep passing, proving the Claude official git path is unbroken.

### Desktop E2E: startup seed + service install + discover

- pending manual-review spec:
  `packages/desktop/test/e2e/plugins/installation/plugin-cdn-zip-marketplace-install.test.ts`.
- WDIO `beforeSession` starts a loopback zip fixture server before Electron launch and seeds the zip marketplace into
  `<E2E_HOME>/.pixcode/cli/plugins/known_marketplaces.json` and
  `<E2E_HOME>/.pixcode/cli/plugins/marketplaces/{marketplace}/marketplace.json`.
- The spec calls the real `pixcodeAgentService.installPlugin()` through renderer `window.__testActions`, covering
  the desktop renderer -> services -> agent protocol -> bootstrap -> adapters installation pipeline.
- Assertion scope:
  - Before install, overview shows the seeded marketplace and zip plugin;
  - After install, `cache/{marketplace}/{plugin}/{version}` has materialized;
  - `installed_plugins.json` retains `{source:"url", type:"zip", url, sha256}`;
  - `config.json#plugins.enabledPlugins[id] === true`;
  - `listPlugins()` discovers command/skill components.

### Desktop E2E: official CDN smoke

- pending manual-review spec:
  `packages/desktop/test/e2e/plugins/installation/manual-review/pending/plugin-cdn-zip-official-cdn-smoke.test.ts`.
- These two cases validate plugin installation and do not involve the conversation/session state machine, so they register in the plugin-specific catalog, not the
  conversation case catalog or coverage matrix.
- Add the official `index.json` through the real `addPluginMarketplace()`, then use the real
  `installPlugin()` and `listPlugins()` service entries.
- The version is read dynamically from overview after adding, without fixing the CDN release version in the test; successful installation simultaneously proves the manifest
  parses and the zip's `sha256` matches the downloaded content.
- Assert cache, `installed_plugins.json`, enabled config, and command/skill discovery.
- This case depends on the public network and current official CDN content and serves only as a manual smoke, not entering offline replay/CI stable suites; deterministic CI
  coverage is carried by the loopback seed case.

### Fixture strategy

- Test zips are dynamically created by test helpers without external CDN dependence.
- If `yauzl` read-only extraction is adopted, existing test dependencies can generate zips; without a zip writer, tests may introduce a lightweight dev helper or use an existing repository archive builder, but production helpers must not depend on test-only APIs.
- All zip fixtures must have stable path semantics across macOS/Linux/Windows.

## 8. Rollout phases

### Phase 1 minimal

- Add plugin entry `{source:"url", type:"zip"}`.
- Remote CDN HTTPS only, with loopback HTTP allowed for local fixtures.
- `sha256` required.
- Safe download, sha256 validation, safe extraction, root location.
- Reuse `resolvePluginSourceRoot()` -> `{ path, cleanup? }` -> `cacheMarketplacePlugin()`.
- Update the `docs/claude-code-marketplace-plugin-compat.md` source matrix.
- Unit tests cover install, validate, describe, update detection, zip slip, and limits.
- Do not change marketplace-as-zip.
- Do not change runtime or UI business semantics; the UI only naturally displays existing install/diagnostic results.

### Phase 2 hardening

- Private CDN credential scheme: headers are not written directly into marketplace JSON, instead using a credential store or marketplace trust policy.
- Finer trust policy: official/enterprise marketplaces can configure whether missing sha256 is allowed and which CDN hosts are allowed.
- Content-addressed temporary download cache: briefly reuse identical `{url, sha256}`, while still ultimately materializing into the existing cache directory.
- Supporting `.zip` marketplace sources needs a separate spec: marketplace-as-zip is another axis and cannot be conflated with plugin zip sources.
- Zip signature or manifest signature validation.
- UI display of integrity status, digest-mismatch diagnostics, and download size.
- Network proxy integration e2e or integration tests covering enterprise proxies/self-signed CAs.

## 9. Open questions / decisions for product owner

1. Is `sha256` strictly required?
   - Recommended default: required for third-party marketplaces; official/development fixtures may warn.
   - Impact: strict requirement is safest but blocks temporary marketplaces giving only CDN URLs.

2. What is the `stripRoot` default?
   - Recommended default: auto-detect a single top-level directory and use it; explicit `stripRoot:false` uses the extract root.
   - Impact: most GitHub release zips have one top-level directory, and default auto-stripping reduces manifest-author configuration.

3. Does Phase 1 support `headers`?
   - Recommended default: support non-sensitive public headers and reject sensitive headers.
   - Impact: supports CDN cache/control headers without opening a plaintext-token entry point.

4. How is update detection displayed when `sha256` is missing?
   - Recommended default: provide no identity pin and rely only on `version`; with no version either, show no comparable update.
   - Impact: avoids writing the actual download-time digest into the installed record and causing schema migration.

5. How are multiple plugin manifests in a zip root handled?
   - Recommended default: without `path`, accept only one plugin root at the extract root or under a single top-level directory; error on multiple candidates and require the marketplace entry to specify `path`.
   - Impact: avoids installing the wrong plugin.

6. Are `http://localhost` test sources allowed?
   - Decision: allow loopback HTTP for simulating real ZIP URL pulls; non-loopback HTTP remains prohibited.
   - Impact: tests can cover the real HTTP URL download pipeline without opening remote plaintext CDNs.

## 10. Implementation task checklist

- [ ] Read and keep this spec consistent with `docs/claude-code-marketplace-plugin-compat.md`.
- [ ] Add the zip dependency in adapters: prefer evaluating `yauzl`, declaring it explicitly in `apps/pixcode-cli/packages/adapters/package.json`
      without depending on desktop/services transitive dependencies.
- [ ] Create `apps/pixcode-cli/packages/adapters/src/plugins/zip-source.ts`:
  - [ ] `resolveZipPluginSource(input): Promise<ResolvedPluginSourceRoot>`;
  - [ ] HTTPS URL and redirect validation;
  - [ ] headers allow/deny list;
  - [ ] download byte limit + AbortSignal;
  - [ ] sha256 digest;
  - [ ] yauzl lazy entry safe extract;
  - [ ] Zip Slip / Windows path / symlink / special entry rejection;
  - [ ] extracted size / entry count / single file limit;
  - [ ] root locate: `path`, single top-level, extract root;
  - [ ] cleanup on every failure path.
- [ ] Extract or add an HTTP network egress helper aligning zip downloads with `buildMarketplaceGitEnv()` semantics.
- [ ] Modify `marketplace.ts`:
  - [ ] `resolvePluginSourceRoot()` dispatches by `type` in the `sourceKind === "url"` branch;
  - [ ] `validateMarketplaceEntryShape()` adds zip shape diagnostics;
  - [ ] `getMarketplaceSourceValidationDeferral()` classifies zip into remote deferral;
  - [ ] Rename/extend `readPluginSourceSha()` into an identity pin helper.
- [ ] Modify `bootstrap/src/plugins.ts` to use the identity pin helper, ensuring zip sha256 enters update overview.
- [ ] Modify `version-compare.ts` comments/types, keeping version primary and identity pin secondary.
- [ ] Update the plugin source matrix in `docs/claude-code-marketplace-plugin-compat.md`.
- [ ] Add adapters unit tests:
  - [ ] valid zip install;
  - [ ] zip `path` install;
  - [ ] single top-level root detection;
  - [ ] sha256 mismatch;
  - [ ] Zip Slip variants;
  - [ ] size/entry limits;
  - [ ] validate/describe cleanup;
  - [ ] update detection via sha256;
  - [ ] git url/sha existing behavior regression.
- [ ] Run narrow validation:
  - [ ] `pnpm --filter @pixcode/adapters test -- plugins.test.ts`
  - [ ] `pnpm --filter @pixcode/adapters test -- version-compare.test.ts`
  - [ ] `pnpm --filter @pixcode/adapters typecheck`
  - [ ] `pnpm --filter @pixcode/adapters lint`
- [ ] Run global validation per repository requirements:
  - [ ] `pnpm typecheck`
  - [ ] `pnpm lint`
- [ ] Submit a Conventional Commits commit whose body explains:
  - [ ] Impact scope: plugin marketplace install/validate/describe/update overview;
  - [ ] Safety boundaries: HTTPS, sha256, Zip Slip, size limits;
  - [ ] Uncovered items: marketplace-as-zip, private CDN credentials, UI integrity display.
