# Plugin Publishing: Downloading Plugins with Extensions from the Plugin Store

> Status: §4 and the PixCode side of §6.3 are implemented (the store blocks incompatible versions, shows extension information before install, and the examples have been migrated out, 2026-11-07); the rest is design. The parent spec is [Extension Host](./extension-host.md). PixCode code locations were checked against staging `0e7fd207a2`; the marketplace repository `pixcode-plugins` was checked against staging `b67164f9`.
>
> Prerequisite: MR !3556 (extensions answering approvals and questions, switching permission modes, re-confirming existing grants, context-inspector total alignment, and renaming dot to Jarvis) was merged into staging (2026-11-07). Jarvis and plugin API `1.4.0` in this document both come from that MR.

## 1. Problem

- The example plugins with extensions, Jarvis and context-inspector, were written in PixCode's `examples/plugins/` (migrated out on 2026-11-07, §6.3) and could only be loaded with the development configuration `plugins.dirs`. Users want to download them from the plugin store.
- Plugin authors need the type package to write extension code. The type package is currently `private` and used only inside the repository ([extension-host.md](./extension-host.md) §17.9).
- The marketplace catalog has no version gate: each plugin lists only its latest version, and PixCode does not check whether it can run that version. An old PixCode can be "updated" to a new plugin version it cannot run, and cannot install the old version back.

## 2. Decisions

| Decision                                                                                                                                                                    | Status                                                |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Move the Jarvis and context-inspector source to the marketplace repository `pixcode-plugins`, which becomes the source of truth; list both                                  | User decision, 2026-11-06                             |
| After the move, PixCode keeps only test plugins                                                                                                                             | User decision, 2026-11-06                             |
| Publish the type package as `@pixcode-dev/plugin-api` (`@pixcode` is already taken by someone else); the user publishes it manually, and must be notified before publishing | User decision, 2026-11-06                             |
| Both official and community plugins may include extension code                                                                                                              | User decision, 2026-11-06                             |
| Plugin/host compatibility is judged by version number only, with no capability judgement                                                                                    | User decision, 2026-11-06                             |
| There is only one `marketplace.json`. It is accepted that old PixCode versions already installed on users' machines will see and install plugins they cannot use            | User decision, 2026-11-06                             |
| Version numbers use the plugin API version, not the App version (§3.1)                                                                                                      | User decision, 2026-11-07                             |
| The catalog lists only the latest version; when a new plugin version is incompatible, the store blocks it: it cannot be installed and no update is offered (§4.3)           | User decision, 2026-11-07                             |
| No special protection is added for community extensions (§7)                                                                                                                | User decision, 2026-11-07                             |
| Plugins themselves do only build and manifest validation and have no plugin-specific automated tests; manual acceptance before listing (§6.1)                               | User decision, 2026-11-07                             |
| UI plugins with only MCP Apps pages and no extension do not declare a plugin API version for now (§3.1)                                                                     | User decision, 2026-11-07                             |
| The store detail page shows "Contains resident code" and the requested permissions before install (§4.4)                                                                    | User decision, 2026-11-07                             |
| context-inspector is listed as normal. The marketplace repository withdrew two context plugins on 2026-10-22 (including `pixcode-context`) for unrecorded reasons           | User decision, 2026-11-07                             |
| The test marketplace may list before the PixCode release; the official marketplace waits for the release (§3.4)                                                             | Written per recommendation, not confirmed by the user |
| Extension plugin source goes in the marketplace repository's `ui-plugins/<name>`, without changing the build pipeline (§8)                                                  | Written per recommendation, not confirmed by the user |

## 3. Versioning

### 3.1 Single Number: Plugin API Version

- The App fixes one constant at build time: the plugin API version it implements. It is currently called `EXTENSION_API_VERSION` (`packages/shared/src/extension-host/manifest.ts:14`; `1.3.0` on staging, `1.4.0` in MR !3556). It is not the App version.
- The type package's version number equals this constant. An engineering test already pins the two equal (`packages/plugin-api/test/version.test.ts`).
- A plugin writes the range it needs in the manifest's `extension.engines.pixcode`, for example `^1.4.0`. Only `^x.y.z` and exact versions are supported ([extension-host.md](./extension-host.md) §5).
- Only plugins with extensions declare a version. UI plugins with only MCP Apps pages do not declare or check for now; a version is added later if an incompatibility appears (user decision, 2026-11-07).
- Why the App version is not used:
  - An App version can only express a "minimum version"; it cannot express whether the interface changed incompatibly. When the host removes or changes a capability, it cannot be used to block old plugins.
  - The App releases frequently. Authors would have to look up "which App version first had this capability"; with an API version, authors write the version of the type package they used.

### 3.2 How the App Evaluates Compatibility

```text
Fixed at App build time: plugin API version 1.4.0
Plugin manifest:         extension.engines.pixcode = "^1.2.0"
Judgement:               same major version, and the App version is not below the range lower bound -> compatible
```

| Plugin requirement | App plugin API version | Result                                                        |
| ------------------ | ---------------------- | ------------------------------------------------------------- |
| `^1.2.0`           | `1.4.0`                | Compatible                                                    |
| `^1.4.0`           | `1.4.0`                | Compatible                                                    |
| `^1.5.0`           | `1.4.0`                | Incompatible: PixCode must be updated                         |
| `^2.0.0`           | `1.4.0`                | Incompatible: PixCode must be updated                         |
| `^1.4.0`           | `2.0.0`                | Incompatible: wait for the plugin author to update the plugin |

- The judgement is made only in the App. Extensions run only in the App, and only the App knows the API version it implements. The extension process already judges this way when loading plugins ([extension-host.md](./extension-host.md) §5: incompatible plugins are judged `incompatible` and not loaded). This document adds the same judgement to the store and update prompts.
- The interface only says "Update PixCode required" and does not show a specific App version number. No "API version → App version" mapping table is maintained.
- Plugins without `extension` are not judged, and their behavior is unchanged.

### 3.3 Versioning Rules

| Change                                                        | Version                          |
| ------------------------------------------------------------- | -------------------------------- |
| New capability, new optional field, new optional parameter    | Bump minor                       |
| Removed capability, changed meaning, optional made required   | Bump major; avoid where possible |
| Only type-definition errors fixed, runtime behavior unchanged | Bump patch                       |

- Capabilities to be retired are first marked deprecated. A deprecated capability and its replacement coexist for at least one minor.
- Bumping major requires all plugins to update `engines`. Major is therefore bumped only when a deprecation transition cannot be used.
- A version number on npm cannot be republished. Once the type package publishes a version, that version is frozen, and adding content requires a minor bump. A version number whose type package has not been published yet can keep gaining content without another bump. Example: MR !3556 added the optional field `providerContextTokens` to `ContextComposition`, still within `1.4.0`.

### 3.4 Release Order

The two marketplaces come from two branches of the marketplace repository (marketplace repository `docs/marketplace-channels.md`):

| Marketplace repository branch | Marketplace id             | Catalog                                                | Read by PixCode                                                                                        |
| ----------------------------- | -------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `main`                        | `pixcode-plugins-official` | `https://pixcode.uthakkan.in/plugins/marketplace.json` | Built in, read by default (`packages/shared/src/plugin-marketplaces.ts:44`)                            |
| `staging`                     | `pixcode-plugins-test`     | `…/pixcode/test-plugin/marketplace.json`               | Not read by default; visible only after manually entering the address under "Plugin Marketplace → Add" |

```text
(1) Host changes merge into PixCode staging; plugin API rises to 1.N.0
        |
(2) The user publishes @pixcode-dev/plugin-api@1.N.0 (afterwards 1.N.0 is frozen, §3.3)
        |
        +--> The test marketplace may list first (per recommendation, unconfirmed): plugins write engines ^1.N.0 and merge into the marketplace repository's staging.
        |     Only people who manually added the test marketplace and use a PixCode staging build can install; a PixCode with an insufficient version shows "Update PixCode required" in the store.
        |
(3) The official PixCode release ships, carrying plugin API 1.N.0
        |
(4) The official marketplace lists (plugins merge into the marketplace repository's main)
```

- The type package is published right after step (1): the marketplace repository build must install it, so it must exist before the test marketplace lists.
- Exception (user decision, 2026-11-07: "npm can be prepared first; no rush to publish", and marketplace changes go to the test marketplace first): while 1.4.0 is not yet published to npm, the marketplace repository keeps a tarball produced by `pnpm pack` in `vendor/`, both plugins depend on it with `file:`, and `validate.py` reads the version from the tarball for the lower-bound check. After npm publication, delete `vendor/`, change the dependency back to `"1.4.0"`, and regenerate the lockfile. The vendor tarball must be the same build as the future published 1.4.0 (checked on 2026-11-07: the d.ts files are identical).
  The official marketplace must not list before the official PixCode release. Otherwise nobody can install the latest version in the catalog, and installed users receive no usable update.

### 3.5 Build-Time Check

- Marketplace build check: the lower bound of `engines.pixcode` must not be below the type package version used at build time. Example: building with `@pixcode-dev/plugin-api@1.4.0` while `engines` says `^1.2.0` fails the build.
- Reason: a plugin may use capabilities that only exist in 1.3 or 1.4. Installed on a 1.2 host, the host judges it compatible, but calls then report "method does not exist".
- Only version numbers are compared; which capabilities a plugin uses is not analyzed (§2: no capability judgement).
- Where the type package version is read from (the marketplace repository's approach, 2026-11-07): in the source package `ui-plugins/<name>/package.json`, `@pixcode-dev/plugin-api` must be an exact version (for example `"1.4.0"`, not `^`, `~`, or a range). The lower-bound check reads this exact version, not the lockfile.
- Example: context-inspector's `engines.pixcode` in the marketplace is `^1.4.0`. It uses `ContextComposition.providerContextTokens`, which only exists in 1.4 (the §3.3 example).

## 4. Marketplace Catalog & Store

### 4.1 Data Flow

```text
plugins/<name>/.pixcode-plugin/plugin.json (extension.engines, permission tiers requested by the extension)
   | Marketplace build (build_dist.py)
   v
marketplace.json entry: componentTypes includes "extension"; extensionSummary { engines, grants }
   | CLI reads the catalog (adapters/src/plugins/marketplace.ts, bootstrap/src/plugins.ts)
   v
Store listing (protocol): carries the extension summary; the CLI makes no judgement
   |
   v
App: judges with its own plugin API version --> install button, "Update available", "Update All", extension notes on the detail page
```

### 4.2 Catalog Entry

- There is only one `marketplace.json`, and its address is unchanged.
- At marketplace build time, if the manifest has `extension`, `"extension"` is added to `componentTypes` and an `extensionSummary` is written:

```jsonc
"extensionSummary": {
  "engines": { "pixcode": "^1.4.0" },
  "grants": ["sessions.fullAccess", "notifications"] // permission tiers requested by the extension in the manifest, copied as-is
}
```

- When the manifest's `extension` has no `grants`, the summary still writes `grants` with the empty array `[]` (the key is not omitted). When the CLI reads an old entry missing `grants`, it likewise treats it as `[]` (§4.3, "Fields").

- Optional `regions`: `("cn" | "global")[]`, declaring that the plugin is shown in the store only to users signed in in China (`cn`) or only to users signed in outside China (`global`). Omitting it means visible in all regions. The CLI keeps only these two values and deduplicates them; unknown values are ignored; an empty result after filtering is also treated as omitted. This affects only store display and does not restrict installation or running; installed plugins are unaffected. See [Region-targeted display by sign-in region](../plugin-marketplace-ui-ux.md#targeted-display-by-login-region-2026-11-17) for the definition.

- The field name is not `extension`: for plugins without a `plugin.json`, the CLI synthesizes a manifest from the catalog entry (`createManifestFromMarketplaceEntry`), and an incomplete `extension` key would be treated as manifest content. `extensionSummary` is stripped when synthesizing a manifest, handled the same way as store-listing fields.
- Old PixCode is unaffected: the App's `componentTypes` is an open string array (`componentTypes: z.array(z.string())` in `packages/shared/src/pixcode-protocol/index.ts`); keys in the catalog that it does not recognize are ignored when the CLI reads the catalog.
- The new CLI must change: currently `inferComponentTypes` (`apps/pixcode-cli/packages/bootstrap/src/plugins.ts:1376-1386`) passes only `"ui"` from catalog entries to the App; it must pass `"extension"` the same way.

### 4.3 Compatibility Gating & Protocol Evolution

- The CLI puts `extensionSummary` into the store listing (the `extensionSummary` of `pixcodePluginStoreListingSchema`) and does not judge it itself.
- Compatibility constraint: the store listing schema is strict. A new field makes an old end fail parsing, and the store page then fails to open entirely.

#### Layers the store listing passes through (checked at implementation time, 2026-11-07)

```text
Local workspace:
Renderer - MessagePort RPC (no validation) - Window Host services - stdio - local CLI
                                       + pixcodeAgentService.getPluginsOverview: strict parsing

Remote device (Scope selected per device on the settings page):
Renderer - Window Host (@pixcode/rpc forwards everything, no validation) - WS - remote Server Core services - stdio - remote CLI
                                                         + strict parsing is on the remote side, in the same distribution as the remote CLI

Web and phone remote control: browser - remote-control bridge forwarding (no validation) - desktop Host services - stdio - CLI
(The Web home page has no plugin management; pluginManagementService in packages/web/src/main.tsx reports unavailable)
```

- Only one layer parses the store listing with a strict schema: the services that call the CLI (`getPluginsOverview` in `packages/services/src/pixcode-agent/pixcodeAgentService.ts`, using `pixcodePluginsOverviewResultSchema`). The Renderer, the Window Host's remote forwarding, and the remote-control bridge do not parse; they read only by TypeScript type. A version difference between Desktop and the remote Server therefore cannot fail parsing: an old Renderer does not read the new key, and a new Renderer treats a missing key as "no extension summary".
- The services and the CLI they call may be different versions: a CLI specified by the environment variable `PIXCODE_AGENT_SERVER_COMMAND`, or the deployed CLI binary used as the remote fallback (`resolveDefaultPixCodeAgentCommand` in `pixcodeAgentProcessManager.ts`). The CLI therefore cannot add new fields unconditionally, and services cannot blindly send new parameters.

#### Approach: capability bit + request parameter (selected, 2026-11-07)

1. The CLI declares `pluginExtensionSummary: true` in `runtime/capabilities`. The capability result schema is not strict, so old services ignore it on receipt.
2. Before fetching the store listing, services read the capability bit once: once per CLI connection, reusing `discoverCapabilities` from `independentPlanSupport.ts`. If it cannot be read (an old CLI has no such method, or the request fails), it is treated as unsupported.
3. Only after seeing the capability bit do services include `includeExtensionSummary: true` in the `plugins/overview` parameters. The parameter schema is strict, and an old CLI rejects the whole request if it receives the extra key.
4. The CLI writes `extensionSummary` into `availablePlugins[].listing` and `installedPlugins[].listing` only when the parameters carry `includeExtensionSummary: true`. Other methods do not carry it: install, uninstall, and update results, and `plugins/resolveSuggestedReference`.
5. `"extension"` in `componentTypes` is passed as usual. It is an open string array, so an old App does not fail parsing.

services (the App side) and CLI:

| services | CLI | `plugins/overview` request              | Response                   | Store                                                                                               |
| -------- | --- | --------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------- |
| New      | New | Carries `includeExtensionSummary: true` | Carries `extensionSummary` | Blocks by plugin API version                                                                        |
| New      | Old | No capability bit, not carried          | Not carried                | Same as now, no blocking; after install, the extension process judges "version incompatible" (§4.5) |
| Old      | New | Old parameters have no such key         | Not carried                | Same as now                                                                                         |
| Old      | Old | Not carried                             | Not carried                | Same as now                                                                                         |

Desktop (Renderer) and remote Server (services and CLI in the same distribution):

| Desktop | Remote Server | Result                                                                                      |
| ------- | ------------- | ------------------------------------------------------------------------------------------- |
| New     | New           | Carries `extensionSummary`; blocks by the local App's API version                           |
| New     | Old           | Not carried; no blocking                                                                    |
| Old     | New           | Carried; the old Renderer does not read this key, no blocking, and the store opens as usual |
| Old     | Old           | Same as now                                                                                 |

- A remote device's store is also judged by the local App's API version, the same as the local store, with no separate distinction. Plugins installed on a remote device do not run extension code ([extension-host.md](./extension-host.md) §2), so this judgement and these notes are only advisory for remote devices (an implementation-time decision, not confirmed by the user).

#### Fields

```jsonc
// listing.extensionSummary (protocol)
{ "engines": { "pixcode": "^1.4.0" }, "grants": ["sessions.fullAccess", "notifications"] }
```

- The CLI writes this field only when the catalog entry's `extensionSummary.engines.pixcode` is a non-empty string. `grants` keeps only strings and is `[]` when there are none. All other keys are dropped, so only these two keys are on the wire and the schema can be strict. Adding a key later requires another capability bit.
- The CLI does not check the range format (it only passes it through). The App judges with the same function the extension process uses when loading manifests: `isExtensionEngineCompatible` (`packages/shared/src/extension-host/manifest.ts`), against the App's `EXTENSION_API_VERSION`.
- When the App does not recognize the range format (for example, a future new syntax), it judges incompatible and shows "Update PixCode required": a newer App may recognize it.
- An installed plugin's `listing` comes from the latest-version entry in the catalog, so `installedPlugins[].listing.extensionSummary` describes the latest version, not the installed version.

#### When incompatible

- Store: the install button is replaced by a disabled "Update PixCode required" (the card and the detail page use the same button). Below the description on the detail page, an added line explains that PixCode must be updated first.
- Installed plugins: when the latest version is incompatible, "Update available" is not shown (card badge, in-row update button, detail-page update area), "Update All" skips it, and the "Check for updates" count excludes it. The installed version keeps running as usual. Update prompts are currently computed by the CLI from version numbers (`adapters/src/plugins/version-compare.ts`), and the App filters by compatibility before display: `canUpdatePluginItem` and `needsPluginUpdate` in `packages/ui/src/settings/pluginStoreListing.ts`.
- The scope covers only the store and the plugin list. Other install entries are not blocked (an implementation-time decision, not confirmed by the user): plugin recommendation cards in sessions (`plugins/resolveSuggestedReference` carries no extension summary), Side Pane default-interface recommendations (which recommend only MCP Apps interface plugins), and data sync pushing local plugins to remote devices.

### 4.4 Pre-Install Disclosure (User Decision, 2026-11-07)

- For plugins with extensions, the store detail page shows "Contains resident code" before install and lists the requested permission tiers, with wording following the grant dialog's tier descriptions. When Full Access (`sessions.fullAccess`) is requested, a separate line states its meaning.
- This is notice only. Actual authorization still happens in the activation-time grant dialog ([extension-host.md](./extension-host.md) §17.7).
- Implementation (2026-11-07):
  - Only `listing.extensionSummary` is consulted, and the disclosure shows whether compatible or not. Its position matches the installed plugin's "Permissions" section (after the information area): this section shows when not installed, and the "Permissions" section shows when installed.
  - Title "Contains resident code", with one line of explanation: once enabled, extension code runs persistently in PixCode.
  - "Requested permissions": tiers are first narrowed along the session tier chain (`normalizeGrants`: Full Access includes read/write, read/write includes read), one tier per line, using the grant facade's tier names (`extensions.grants.tier.*`, such as "Read/write sessions (including Full Access)" and "Send system notifications"). Tiers the App does not recognize are shown verbatim. With no tiers, it shows "No permissions requested".
  - When Full Access is requested, an added line uses the grant dialog's Full Access text verbatim (`extensions.grants.dialog.fullAccessBody`).
  - Final line: this is explanation only; after install, authorization in the grant dialog is required before the plugin can use these permissions.

### 4.5 Legacy PixCode Versions

| Installed version                           | In the store                    | After install                                                                                              |
| ------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| No extension process                        | Visible, installable            | The extension part does not run; only the plugin's other components remain                                 |
| Has an extension process, lower API version | Visible, installable, updatable | The extension shows "version incompatible" and is not loaded ([extension-host.md](./extension-host.md) §5) |

User decision (2026-11-06): accepted; no extra handling for installed versions.

## 5. Type Package `@pixcode-dev/plugin-api`

- The package name changes from `@pixcode/plugin-api` to `@pixcode-dev/plugin-api`, and import paths change with it.
- Remove `private`. The LICENSE is Apache-2.0, consistent with the open-source PixCode and the marketplace repository (user, 2026-11-07: "do it", per recommendation). The package includes `LICENSE` and a `README.md` for plugin authors.
- The version equals the plugin API version (§3.1). Types only, no runtime code ([extension-host.md](./extension-host.md) §17.9).
- Publishing is done manually by the user (`@pixcode-dev` is our npm organization, and the user has publish permission). Notify the user before publishing. Before publishing, run `pnpm --filter @pixcode-dev/plugin-api build` and `pnpm pack` in the repository and check that the package contains only `dist/*.d.ts`, `LICENSE`, `README.md`, and `package.json`.
- It must be published before the official marketplace lists; the test marketplace may first use the temporary copy in `vendor/` (the §3.4 exception).

## 6. Migration

Prerequisite: MR !3556 was merged into staging (2026-11-07). The marketplace repository lists on the test marketplace first (the type package uses the temporary copy, §3.4). The examples in PixCode are deleted together with the store MR (user decision, 2026-11-09): the source is already in the marketplace repository and is changed only there from now on; keeping another copy in PixCode would only make the two diverge further. Problems found in acceptance are also fixed in the marketplace repository.

### 6.1 Verification (User Decision, 2026-11-07)

- The marketplace repository does only build and manifest validation for these two plugins (§8's `validate.py`), with no plugin-specific unit tests or page tests.
- Manual acceptance before listing: install from the test marketplace on desktop, enable, authorize, and walk the main flow; check light and dark themes and both Chinese and English.
  - Jarvis: send a message, streaming reply display, approve and answer questions in the page, switch permission modes.
  - context-inspector: the generation-rate slot, and the context-composition view's total matching the input-box ring.
- Host capabilities remain covered by PixCode's fixture E2E (§6.3).

### 6.2 Marketplace Repository

See §8.

### 6.3 PixCode (Completed, 2026-11-07)

- Delete `examples/plugins/jarvis` and `examples/plugins/context-inspector`, and remove these two directories from the root `typecheck`. The examples now live in the marketplace repository's `ui-plugins/jarvis` and `ui-plugins/context-inspector`.
- Delete cases PLM-EXT-2C (context-inspector), PLM-JARVIS-1, and PLM-JARVIS-2, plus the helpers used only by them (`jarvis-example.ts`), the case lists, and the replay fixtures. A `git grep` check confirmed no other case uses these two examples.
- The host behaviors they asserted were checked item by item against the fixture cases ("Example plugin moved out" in the [Coverage Matrix](../testing/plugin-management-lifecycle-e2e-coverage-matrix.md)), with no item left "uncovered". Behaviors previously covered only by the example cases were added to the fixture cases (in the two commits before the migration commit, so the migration can be removed on its own):
  - PLM-EXT-2B: slots with no text are not shown, category entries, the final event's model and tokens, `providerContextTokens` equaling the input-box ring, the page following theme and language, closing the view tab and `onDidClose`.
  - PLM-EXT-P3B: after reloading extensions, row subscriptions receive `reset`; the tail window of a long history and paging forward with `readRows` (`hasMore`).
  - PLM-EXT-P3C: rows arrive in segments during streaming; this turn failing (`turnHeader` is `failed`); after deleting a task, `sendToSession` reports `forbidden` and open row subscriptions do not end.
  - PLM-EXT-P3E: question options; switching back to build after Full Access; tool-row states in the row mirror.
  - PLM-EXT-JARVISHOST: the second model in `models.list`; App-scope views recovering after the extension process is killed; `dataPath` data surviving an App restart; `grants.request` requesting Full Access.
  - PLM-EXT-P2D: `settings.update` writing non-sensitive keys.
- Pure plugin-interface assertions are deleted (§6.1: plugins do only build and manifest validation, with manual acceptance).

### 6.4 Changes Users See

- Plugin ids change from `jarvis@inline` to `jarvis@<marketplace id>`, and likewise for context-inspector. Local data (brain session, persona, plugin settings, grants) does not carry over; enabling and authorization must be done again.
- Display name: the host currently shows the manifest name in several places, so it is lowercase `jarvis`, for example in the grant dialog, toasts, and the plugin project name. Marketplace entries have `displayName`. During migration, confirm whether those places read it.

## 7. Community Extensions (User Decision, 2026-11-07)

- No special protection is added.
- Reason: community plugins can already run arbitrary code through MCP stdio servers and hooks, and that code can already modify `grants.json` and configuration files. Extensions in the same process can impersonate other extensions ([extension-host.md](./extension-host.md) §7.3), so the added risk is small. The real boundary is "does the user trust this plugin's code", the same for all plugins with code.
- The two existing layers are retained: activation confirmation after store install (§17.7, P3b), and the same-process notice in the grant dialog.
- Marketplace review: extension code is handled the same way as existing community plugin code review.

## 8. Marketplace Repository Changes

| Location                                              | Change                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui-plugins/jarvis/`, `ui-plugins/context-inspector/` | New: source (`src/extension.ts`, `src/view/`, …) and `package.json` (`build` script; version consistent with the manifest; depends on `@pixcode-dev/plugin-api`). `scripts/plugin-catalog.mjs:33` looks for source only under `ui-plugins/<name>`; this directory is kept and the pipeline is unchanged (per recommendation, unconfirmed) |
| `plugins/jarvis/`, `plugins/context-inspector/`       | New: `.pixcode-plugin/plugin.json` (`extension.main: "./dist/extension.js"`), README, icons. `dist/` is copied in after being built by `scripts/build-plugins.mjs` and is not committed (already ignored by `.gitignore`)                                                                                                                 |
| `marketplace.json`                                    | Two entries: `displayName`, `description_i18n`, `icon`, `category`, `keywords`                                                                                                                                                                                                                                                            |
| `build_index_entry` in `scripts/build_dist.py`        | When the manifest has `extension`, add `"extension"` to `componentTypes` and write `extensionSummary` (§4.2; write `[]` when there is no `grants`). Capabilities are recognized only from the in-package manifest; catalog entries cannot self-report, the same rule as the existing `ui`                                                 |
| `build_zip` in `scripts/build_dist.py`                | At packaging time, check that the file pointed to by `extension.main` is in the plugin directory, and fail if it is not. This is at the packaging stage because when CI first runs `validate.py` there are no build artifacts yet (`dist/` is copied in only after `scripts/build-plugins.mjs` builds it)                                 |
| `scripts/validate.py`                                 | §3.5 and the two items below: the `engines.pixcode` format is valid; the lower bound is not below the `@pixcode-dev/plugin-api` version. The version is read from the exact version written in `ui-plugins/<name>/package.json` (§3.5: it must be an exact version), not from the lockfile                                                |
| `tests/`                                              | Add Python tests for the new `build_dist.py` and `validate.py` rules. These are the marketplace tooling's own tests, not plugin tests                                                                                                                                                                                                     |
| Documentation                                         | Add a document: how to develop, debug, and submit a plugin with extensions (load locally with `plugins.dirs`, build, list on the test marketplace); add the `extension` component type to the README                                                                                                                                      |

`scripts/build-plugins.mjs` needs no change: it builds by `package.json`'s `build` and copies `dist/`, independent of plugin type.

## 9. PixCode Change Scope (Estimate)

| Location    | Change                                                                                                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| shared      | Add the extension summary to store listings; the `pluginExtensionSummary` capability bit and the `plugins/overview` parameter `includeExtensionSummary` (§4.3)             |
| CLI         | `inferComponentTypes` passes `"extension"`; put `extensionSummary` into store listings; strip it when synthesizing manifests                                               |
| UI          | Judge compatibility in the store and plugin list: install button, "Update available", "Update All"; the detail page's "Contains resident code" and permission notes (§4.4) |
| plugin-api  | Rename, remove `private`, LICENSE                                                                                                                                          |
| PixCode E2E | Cases using example plugins switch to test plugins; add cases for the store blocking incompatible versions and pre-install disclosure                                      |

## 10. Open Items

1. The test marketplace may list first (§3.4) and the source directory keeps `ui-plugins/` (§8): written per recommendation, not confirmed by the user.
2. LICENSE (§5).
3. Whether to rename the constant `EXTENSION_API_VERSION` to `PLUGIN_API_VERSION`. Only extensions declare a version for now, so it is not renamed yet.
4. The compatibility approach for the store listing's new field (§4.3): capability bit + request parameter, selected. Remote-device stores also judge by the local API version, and other install entries are not blocked: implementation-time decisions, pending user confirmation.

## 11. Acceptance (at Implementation Time)

- New PixCode: for a plugin in the catalog whose `engines` requires a higher API version, the store shows "Update PixCode required" and it cannot be installed.
- An installed plugin's new version is incompatible: "Update available" is not shown and "Update All" skips it; the installed version keeps running as usual.
- Plugins without `extension`: store and update behavior are unchanged.
- Store detail page: plugins with extensions show "Contains resident code" and the requested permissions before install; Jarvis shows the Full Access line.
- Desktop and remote Server on different versions: the store opens as usual, with no parse failure from the new field.
- Marketplace build: fails when the `engines` lower bound is below the exact type-package version in the source package's `package.json`; fails at packaging (`build_zip`) when the `extension.main` file does not exist; `componentTypes` includes `extension`; the summary writes `[]` when there is no `grants`.
- Install Jarvis from the test marketplace: it can be enabled, authorized, and used, and the plugin id carries the marketplace id; all §6.1 manual acceptance items pass.
