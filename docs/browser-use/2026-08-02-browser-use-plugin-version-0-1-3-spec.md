# Browser Use Plugin 0.1.3 Version Sync Specification

> Historical specification: the `0.1.3` version sync contract is complete; the subsequent current release version is
> consolidated to `0.3.0` by `2026-08-14-browser-use-plugin-version-0-3-0-spec.md`.

> Status: Implemented, with release assets, documentation, and runtime contracts verified
> Date: 2026-08-02
> Baseline: `origin/staging@1203073aff`

## 1. Goal

Upgrade the Browser Use plugin's current release version minimally from `0.1.2` to `0.1.3`, so the
locator, action expected-effect, and popup dual-registry atomic observation guidance already in staging enters a new official cache directory, preventing the old
`0.1.2` cache from continuing to be treated as current packaged content.

All current-version fact sources must be unified to `0.1.3`:

1. workspace package `package.json`;
2. `.pixcode-plugin/plugin.json`;
3. Bootstrap `OFFICIAL_PLUGIN_DEFINITIONS`;
4. SEA `officialSeaPlugins`;
5. Bootstrap cache-path contracts and SEA/version alignment contracts;
6. Current Browser Use/Plugin compatibility documentation.

Historical/migration tests may retain old versions, but must explicitly indicate stale/previous cache and must not be named current.

## 2. Impact Brief

### 2.1 Feature Summary

| Field            | Value                                                                                                                             |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent | Branch independently from latest staging, minimally upgrade the Browser Use plugin to `0.1.3`, and unify all version entry points |
| Capability       | `capability.browser-use-plugin-distribution`                                                                                      |
| Change layer     | persistence + validation + commit-effect                                                                                          |
| Operating mode   | implementation-handoff                                                                                                            |
| Primary seeds    | plugin package/manifest, official definitions, SEA official assets, official cache tests                                          |
| Out of scope     | Browser command protocol, UI, desktop/mobile delivery semantics                                                                   |

### 2.2 UI Surface Matrix

| User scenario                          | UI entry                                | Shared implementation           | Display/draft owner                         | Default/inherit source                            | Validation/gating                                | Commit action                           | Authority/persistence                                                     | Mode boundary                                                                                            | Must remain isolated from                                    |
| -------------------------------------- | --------------------------------------- | ------------------------------- | ------------------------------------------- | ------------------------------------------------- | ------------------------------------------------ | --------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Use built-in Browser Use after startup | Plugin settings / agent skill discovery | bundled official plugin seeding | No local drafts; UI reads discovered plugin | `OFFICIAL_PLUGIN_DEFINITIONS` + packaged manifest | package/manifest/seed/SEA versions must be equal | Seed to version-scoped cache at startup | `~/.pixcode/cli/plugins/cache/pixcode-plugins-official/browser-use/0.1.3` | Desktop filesystem seed and SEA seed use the same version; remote follows existing runtime asset staging | conversation stream, workspace identity, browser tab runtime |

### 2.3 Shared And Divergent Behavior

| Concern              | Shared across surfaces                                                     | Deliberately different                                             | Why it matters for this change                                                                 |
| -------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Option source        | package, manifest, Bootstrap, and SEA all declare the same current version | Historical tests may declare stale versions                        | Current-version forks would prevent the packaged plugin from seeding or keep loading old cache |
| Validation           | Bootstrap/SEA automation mechanically verifies version consistency         | Adapter stale-cache tests retain both previous/current generations | Verifies both release facts and upgrade sites                                                  |
| Commit effect        | Current assets written to `browser-use/0.1.3`                              | Old version directories are not proactively deleted                | Version-directory switching enables recoverable upgrades without breaking old cache            |
| Persistence/recovery | bundled marketplace partition points to current cachePath                  | fallback scan used only for old states missing a partition         | The current authoritative partition must override residual old directories                     |

### 2.4 Feature Relationships

| Rank           | From                              | Semantic edge   | To                                                  | Condition                            | Why inspect it                                                                 | Evidence                                               |
| -------------- | --------------------------------- | --------------- | --------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------ | ------------------------------------------------------ |
| must-inspect   | Browser Use package/manifest      | versioned-by    | Bootstrap official definition                       | filesystem seed                      | Determines cache directory and marketplace version                             | `official-plugin-definitions.ts`                       |
| must-inspect   | Browser Use package/manifest      | embedded-by     | SEA official assets                                 | SEA build/startup                    | SEA accepts only manifest entries exactly matching the definition              | `sea-official-plugin-assets.mjs`, `bundled-plugins.ts` |
| must-inspect   | current official version          | persisted-to    | version-scoped cache                                | app startup                          | The new version must coexist with old `0.1.2` but become the sole current root | plugin adapter/bootstrap tests                         |
| must-inspect   | Browser Use plugin assets         | staged-by       | Desktop, SEA, production remote, development remote | all packaged/dev modes               | Every distribution chain must carry server/client/docs/skills together         | staging source + asset tests                           |
| must-inspect   | Browser included docs/API         | guides          | Node REPL persistent kernel                         | model executes examples across cells | included examples must be executable and reuse the canonical binding           | browser manifest tests                                 |
| invariant-only | plugin version and contract fixes | must-not-change | Browser command runtime/delivery                    | all modes                            | Does not change browser command or continuous/replayable semantics             | existing Browser Use tests                             |

### 2.5 State Owners And Commit Sinks

| State/fact               | Draft/display owner | Authoritative owner           | Commit command/service       | Persistence/cache                      | Evidence                    |
| ------------------------ | ------------------- | ----------------------------- | ---------------------------- | -------------------------------------- | --------------------------- |
| workspace plugin version | package metadata    | `package.json`                | build/package collection     | workspace package                      | package file                |
| runtime plugin identity  | plugin manifest     | `.pixcode-plugin/plugin.json` | plugin discovery             | seeded cache manifest                  | manifest                    |
| bundled current version  | Bootstrap           | `OFFICIAL_PLUGIN_DEFINITIONS` | `resolveOfficialPluginRoots` | official cache + marketplace partition | bundled plugin source/tests |
| SEA embedded version     | SEA asset collector | `officialSeaPlugins`          | SEA build                    | embedded manifest then official cache  | SEA source/tests            |

### 2.6 Must-Preserve Invariants

| Invariant                                                                           | Surfaces/modes              | Proof needed                                                                              | Evidence                   |
| ----------------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------- | -------------------------- |
| All four current-version fact sources are `0.1.3`                                   | filesystem + SEA            | exact-version assertions + alignment tests                                                | Bootstrap/SEA tests        |
| `0.1.2` appears only as previous/stale historical notes or fixtures                 | migration tests             | Full-repository exact rescan with classification                                          | `rg` audit                 |
| Browser Use remains a runtime-backed official plugin                                | desktop/SEA/remote assets   | `dist/mcp/server.js` and docs/client assets remain packaged                               | SEA asset tests            |
| Development remote asset hash and archive must include `scripts/browser-client.mjs` | SSH/WSL/Docker dev deploy   | Changing the client script changes dev asset identity; archive includes client            | remote deploy tests        |
| bootstrap reuse must not check only the server                                      | Desktop + production remote | Browser Use rebuilds from source each time, or proves both server/client fresh            | runtime asset script tests |
| `overview.md` / `workflow.md` included examples executable across cells             | all Browser Use sessions    | Real `NodeReplSession` executes examples and verifies `globalThis.browser`                | browser manifest tests     |
| API manifest and runtime `TabInfo` both declare required viewport                   | all backends                | API manifest v10 and fallback/effective docs both include `viewport: BrowserViewportSize` | browser manifest tests     |
| Does not change continuous/replayable or browser runtime                            | desktop/mobile              | No protocol/UI/runtime diff                                                               | diff audit                 |

### 2.7 Codegraph Evidence

The current environment has no PixCode codegraph tool; per skill rules, fallback verification uses feature graph seeds + depth-2 `rg`/direct-caller
fallback.

| Seed                             | Query            | Direct callers / key path                                            | Depth | Interpretation                                   |
| -------------------------------- | ---------------- | -------------------------------------------------------------------- | ----- | ------------------------------------------------ |
| `OFFICIAL_PLUGIN_DEFINITIONS`    | direct callers   | `bundled-plugins.ts` filesystem/SEA seed resolution, Bootstrap tests | 2     | Current official version and cachePath authority |
| `officialSeaPlugins`             | direct callers   | `collectSeaOfficialPluginAssets`, SEA build tests                    | 2     | SEA embedded manifest authority                  |
| plugin `package.json` / manifest | text/config scan | Bootstrap/SEA alignment tests                                        | 2     | Release content version facts                    |
| official cache path              | text/test scan   | Bootstrap resilience, Adapter stale coexistence tests                | 2     | Upgrade and recovery evidence                    |

### 2.8 Graph Drift Candidates

| Candidate                           | Live-code evidence                              | Missing/stale graph relation                                                              | Proposed follow-up                                                  |
| ----------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Browser Use distribution/versioning | official definitions, SEA manifest, cache tests | The original graph had only agent guidance capability, no plugin release/cache capability | Add `capability.browser-use-plugin-distribution` and evidence edges |

### 2.9 Graph Delta

| Status    | Node/edge                                             | Semantic reason                                                     | Evidence                            | Action                 |
| --------- | ----------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------- | ---------------------- |
| confirmed | `capability.browser-use-plugin-distribution`          | Version determines official seed, SEA matching, and cache identity  | User requirement + live source scan | Write to feature graph |
| confirmed | distribution -> build-release / agent-core / evidence | Release artifacts enter the agent runtime without changing delivery | bundled/SEA source                  | Write typed edges      |

### 2.10 Unresolved Questions

| Question | Candidate answers                                                         | Scope difference                                | Owner                     |
| -------- | ------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------- |
| none     | "Minimal version number" upgrades by semver patch from `0.1.2` to `0.1.3` | Introduces no minor/major compatibility changes | User instruction + semver |

## 3. Release Timing

```text
package/manifest/Bootstrap/SEA = 0.1.3
                    |
                    v
          build / startup validation
                    |
                    v
seed temp directory -> atomic promote -> browser-use/0.1.3
                    |
                    v
 bundled marketplace partition points only to 0.1.3
                    |
        +-----------+-----------+
        |                       |
 old 0.1.2 remains stale    discovery loads 0.1.3
        |                       |
        +------ no duplicate ---+
```

## 4. Accepted Cases And Pruning

| Case ID | Setup                                                           | Action                                                      | Assertions                                                                                                                      | Evidence layers       | E2E status |
| ------- | --------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ---------- |
| BUV-001 | workspace current version sources                               | run alignment tests                                         | package/manifest/Bootstrap/SEA all `0.1.3`                                                                                      | config + unit         | not-needed |
| BUV-002 | cache contains both previous/current                            | discover plugins                                            | bundled partition loads only `0.1.3`, no duplicate diagnostic                                                                   | adapter unit          | not-needed |
| BUV-003 | SEA asset collection                                            | build manifest                                              | Browser Use entry is `0.1.3` and includes skill/docs/server/client                                                              | SEA unit/build        | not-needed |
| BUV-004 | Development remote deployment has the Browser Use client script | Compute dev asset hash and generate official plugin archive | `scripts/browser-client.mjs` participates in hash and copy; content changes do not reuse old remote cache                       | server unit           | not-needed |
| BUV-005 | included Browser docs enter persistent Node REPL                | Execute overview/workflow examples in order                 | canonical `globalThis.browser` persists across cells; no `tabs.selected()` or local browser alias                               | core contract         | not-needed |
| BUV-006 | bootstrap workspace retains old runtime                         | Desktop/remote prepares official plugins                    | Browser Use does not skip rebuild merely because old `server.js` exists; staging only after server/client/docs/skills all exist | build-script contract | not-needed |
| BUV-007 | runtime/API/docs current-fact rescan                            | Generate effective documentation                            | `TabInfo.viewport`, RegExp, node_repl physical carrier, and server version wording consistent                                   | contract + docs       | not-needed |

| Decision ID | Pruned combinations                              | Guard/invariant                                                    | Product reason                                                               | Representative coverage |
| ----------- | ------------------------------------------------ | ------------------------------------------------------------------ | ---------------------------------------------------------------------------- | ----------------------- |
| PRUNE-001   | Run Browser E2E on each of desktop/web/mobile    | No runtime/API/UI changes                                          | Version identity verified by deterministic packaging contracts               | BUV-001/003             |
| PRUNE-002   | All historical plugin version permutations       | bundled partition is the current authority                         | One previous + current set suffices to verify stale coexistence              | BUV-002                 |
| PRUNE-003   | Run Browser action E2E on each of desktop/mobile | This change does not alter Browser command, tab owner, or delivery | Distribution and documentation contracts covered by deterministic unit tests | BUV-004..007            |

## 5. Planning Handoff

| Item             | Destination                                               | Status     |
| ---------------- | --------------------------------------------------------- | ---------- |
| Spec update      | This document + plugin compatibility/current runtime spec | complete   |
| Case catalog     | Does not involve Conversation E2E                         | not-needed |
| Coverage matrix  | BUV cases in this document                                | complete   |
| Decision backlog | None                                                      | not-needed |
| E2E handoff      | Deterministic packaging/version contracts suffice         | not-needed |

## 6. Verification Record

| Verification item                                         | Result                                                                                                                          |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Red phase                                                 | Bootstrap exact version/cache-path and SEA exact version contracts failed as expected, actual values all old `0.1.2`            |
| Bootstrap plugin/cache tests                              | 2 files / 38 tests passed                                                                                                       |
| Adapter stale/current cache test                          | 1 passed, 46 skipped                                                                                                            |
| Browser Use plugin tests                                  | 6 files / 29 tests passed                                                                                                       |
| SEA build tests                                           | 39/39 passed; includes version alignment, complete asset list, and rejecting packaging when the Browser client is missing       |
| PixCode CLI workspace build                               | All 15 tasks succeeded                                                                                                          |
| Browser Use plugin build                                  | Passed, build identity `@pixcode/browser-use-plugin@0.1.3`                                                                      |
| Bootstrap plugin tests                                    | 1 file / 30 tests passed; filesystem/SEA seed rejects when required Browser assets are missing, complete packages seed normally |
| Browser distribution and documentation focused regression | core 16 + plugin 29 + desktop 38 + server 77 + SEA 39 all passed                                                                |
| PixCode CLI workspace typecheck                           | 23/23 tasks passed                                                                                                              |
| Root repository `pnpm typecheck`                          | Passed                                                                                                                          |
| Root repository `pnpm lint`                               | 0 errors, 36 existing warnings                                                                                                  |
| Feature graph integrity                                   | 150 nodes / 259 edges / 216 code seeds; no duplicate nodes/edges, dangling edges, or missing code seeds                         |
| Old version rescan                                        | `0.1.2` remains only in this document's previous/stale notes and the Adapter stale-cache fixture; no old current source         |

## 7. Post-0.1.3 Audit Reinforcement Contract

The 2026-08-02 full-chain review found that although version facts were consistent, asset allowlists, included documentation, and current-fact documentation could still drift independently.
The 0.1.3 completion conditions are therefore supplemented as follows:

1. All five chains — Desktop, SEA, production remote, development remote, and filesystem seed — must include
   `dist/mcp/server.js`, `scripts/browser-client.mjs`, skills, and effective documentation.
2. Development remote content hash and copy must use the same allowlist; `scripts` changes must change `.dev-version`,
   prohibiting continued hits on old remote cache.
3. Browser Use bootstrap artifacts are a server/client pair. bootstrap build must not reuse workspace residue merely because `server.js` exists;
   Browser Use needs to regenerate the pair from current source.
4. `overview.md` and `workflow.md` are model-visible included documents by default. Examples must uniformly write
   `globalThis.browser`, must not use cross-cell non-persistent local `const browser`, and must not bypass the
   complete list -> model observation -> verified match -> get/claim protocol with `tabs.selected()`.
5. API manifest v10, Skill, included docs, fallback, current-fact spec, and coverage matrix must unify
   `TabInfo.viewport`, cross-Realm `RegExp`, explicit screenshot artifact paths, and the host `node_repl` real boundaries.
6. The `node_repl` MCP serverInfo version syncs with the Browser Use package version and is mechanically verified by automation; retaining an unexplained independent `0.1.0`
   in source long-term is prohibited.
7. SEA and remote must not treat only the Browser Use manifest or `dist/mcp/server.js` as completeness markers; if any required path among server, client,
   API/docs, and the two skills is missing, release must be rejected or redeployment forced.
