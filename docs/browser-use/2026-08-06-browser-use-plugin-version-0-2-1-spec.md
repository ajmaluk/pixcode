# Browser Use Plugin 0.2.1 Version Sync Specification

> The subsequent current release version is consolidated to `0.3.0` by `2026-08-14-browser-use-plugin-version-0-3-0-spec.md`.

> Status: Implemented and verified
> Date: 2026-08-06
> Baseline: `staging@1fdf1e658624`

## 1. Goal

Upgrade the official Browser Use plugin release identity minimally from `0.2.0` to `0.2.1`. This change switches only the version scope,
without modifying the Browser API, skill guidance, UI, protocol, or runtime behavior.

The following current-version fact sources must be unified to `0.2.1`:

1. workspace package `package.json`;
2. `.pixcode-plugin/plugin.json`;
3. Bootstrap `OFFICIAL_PLUGIN_DEFINITIONS`;
4. SEA `officialSeaPlugins`;
5. `node_repl` MCP `serverInfo.version`.

`0.2.0` may continue to exist only as a previous/stale cache fixture or unrelated dependency version, and must no longer serve as the Browser Use
current release version.

## 2. Impact Brief

### 2.1 Feature Summary

| Field            | Value                                                                                                                |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- |
| Developer intent | After pulling the latest staging, confirm Browser Use is `0.2.0` and upgrade to `0.2.1`                              |
| Capability       | `capability.browser-use-plugin-distribution`                                                                         |
| Change layer     | persistence + validation                                                                                             |
| Operating mode   | planning                                                                                                             |
| Primary seeds    | plugin package/manifest, Bootstrap official definition, SEA official assets, MCP server version, cache/version tests |
| Out of scope     | Browser command/runtime, skill guidance, UI, protocol, desktop/mobile delivery                                       |

### 2.2 UI Surface Matrix

| User scenario                          | UI entry                          | Shared implementation           | Display/draft owner                   | Default/inherit source                  | Validation/gating                                              | Commit action                           | Authority/persistence                                                     | Mode boundary                                                              | Must remain isolated from                                               |
| -------------------------------------- | --------------------------------- | ------------------------------- | ------------------------------------- | --------------------------------------- | -------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Use built-in Browser Use after startup | Plugin settings / skill discovery | bundled official plugin seeding | No drafts; UI reads discovery results | official definition + packaged manifest | package/manifest/Bootstrap/SEA/server versions aligned exactly | Seed to version-scoped cache at startup | `~/.pixcode/cli/plugins/cache/pixcode-plugins-official/browser-use/0.2.1` | filesystem, SEA, Desktop and remote continue reusing existing asset chains | Browser runtime, conversation stream, workspace identity, delivery kind |

### 2.3 Feature Relationships

| Rank           | From                     | Semantic edge   | To                            | Why inspect it                                                  | Evidence                                         |
| -------------- | ------------------------ | --------------- | ----------------------------- | --------------------------------------------------------------- | ------------------------------------------------ |
| must-inspect   | package/manifest         | versioned-by    | Bootstrap official definition | Determines filesystem seed cache path                           | `official-plugin-definitions.ts`                 |
| must-inspect   | package/manifest         | embedded-by     | SEA official assets           | SEA accepts only exact version matches                          | `sea-official-plugin-assets.mjs`, SEA build test |
| must-inspect   | plugin version           | identifies      | MCP server info               | Host needs to identify the actual Browser Use runtime           | `tool-contract.ts`, MCP server test              |
| must-inspect   | current official version | persisted-to    | version-scoped cache          | `0.2.1` must become the marketplace partition current root      | Bootstrap/Adapter tests                          |
| invariant-only | version bump             | must-not-change | Desktop/Web Remote delivery   | Must not change continuous/replayable or shared-host boundaries | diff audit                                       |

### 2.4 State Owners And Commit Sinks

| State/fact               | Authoritative owner           | Commit/build sink    | Persistence/cache                      | Evidence               |
| ------------------------ | ----------------------------- | -------------------- | -------------------------------------- | ---------------------- |
| workspace plugin version | `package.json`                | workspace build      | package metadata                       | package file           |
| runtime plugin identity  | `.pixcode-plugin/plugin.json` | plugin discovery     | seeded cache manifest                  | manifest               |
| bundled current version  | `OFFICIAL_PLUGIN_DEFINITIONS` | filesystem seed      | official cache + marketplace partition | Bootstrap source/tests |
| SEA embedded version     | `officialSeaPlugins`          | SEA asset collection | embedded manifest then official cache  | SEA source/tests       |
| MCP runtime version      | `NODE_REPL_SERVER_VERSION`    | `serverInfo`         | runtime handshake                      | MCP server source/test |

### 2.5 Must-Preserve Invariants

| Invariant                                                                  | Proof needed                                             |
| -------------------------------------------------------------------------- | -------------------------------------------------------- |
| All five current-version fact sources are `0.2.1`                          | exact-version assertions + alignment tests               |
| When `0.2.0` cache coexists with `0.2.1`, only the current partition loads | Adapter stale/current fixture                            |
| Browser Use required asset list unchanged and complete                     | Bootstrap/SEA asset tests                                |
| Desktop/remote asset staging behavior unchanged                            | existing runtime/remote asset tests + diff audit         |
| Does not change Browser runtime, protocol, or delivery                     | source diff does not touch corresponding implementations |

### 2.6 Codegraph Evidence

The current repository has no `.codegraph/` index; after codegraph explicitly refused the query, fallback verification used the feature graph's declared seeds and
depth-2 exact text scanning.

| Seed                          | Direct callers / key path                                  | Depth | Interpretation                                           |
| ----------------------------- | ---------------------------------------------------------- | ----- | -------------------------------------------------------- |
| `OFFICIAL_PLUGIN_DEFINITIONS` | `resolveOfficialPluginRoots`, Bootstrap plugin/cache tests | 2     | filesystem seed current version and cache path authority |
| `officialSeaPlugins`          | SEA asset collector, SEA build test                        | 2     | SEA embedded version authority                           |
| package/manifest              | Bootstrap/SEA alignment tests                              | 2     | release identity mechanical closure                      |
| `NODE_REPL_SERVER_VERSION`    | MCP server construction, server handshake test             | 2     | runtime serverInfo synced with package                   |

### 2.7 Graph Delta And Questions

- Graph delta: update the current spec reference for `capability.browser-use-plugin-distribution`; capability, edges, and code seeds
  are already complete, with no new product semantics.
- Graph drift candidate: full-graph check found existing `evidence.mcp-runtime-tests` still references the no-longer-existing
  `conversation-session-browser-use-iab-multisession.test.ts`; that stale seed predates this version upgrade and does not belong to the
  distribution capability; this change only records it, leaving it for the corresponding MCP/E2E graph maintenance task.
- Open questions: none; the user explicitly required upgrading `0.2.0` to `0.2.1`.

## 3. Release and Cache Timing

```text
package / manifest / Bootstrap / SEA / serverInfo = 0.2.1
                              |
                              v
                    build/startup validation
                              |
                              v
           seed temp -> atomic promote -> browser-use/0.2.1
                              |
                 +------------+------------+
                 |                         |
        0.2.0 remains stale       marketplace partition
                 |                  points to 0.2.1 only
                 +------------+------------+
                              |
                  existing Browser runtime/delivery
              desktop-continuous | web-remote-replayable
```

## 4. Accepted Cases And Pruning

| Case ID | Setup                              | Action                  | Assertions                                                                                  | Evidence             | E2E status |
| ------- | ---------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------- | -------------------- | ---------- |
| BUV-021 | workspace current sources          | run alignment tests     | package/manifest/Bootstrap/SEA/serverInfo all `0.2.1`                                       | config + unit        | not-needed |
| BUV-022 | `0.2.0` and `0.2.1` caches coexist | discover plugins        | Only `0.2.1` current partition loads, no duplicate diagnostic                               | Adapter unit         | not-needed |
| BUV-023 | filesystem/SEA asset collection    | validate required paths | server/client/docs/skills required assets remain complete                                   | Bootstrap + SEA unit | not-needed |
| BUV-024 | source diff                        | inspect touched files   | Does not modify Browser command, UI, protocol, remote/continuous/replayable implementations | diff audit           | not-needed |

| Decision ID | Pruned combinations                 | Guard/invariant                                               | Representative coverage |
| ----------- | ----------------------------------- | ------------------------------------------------------------- | ----------------------- |
| PRUNE-021   | desktop/mobile Browser action E2E   | This change does not alter runtime, UI, protocol, or delivery | BUV-021/023/024         |
| PRUNE-022   | All historical version permutations | previous + current suffices to prove stale coexistence        | BUV-022                 |

## 5. Planning Handoff

| Item            | Destination                                               | Status     |
| --------------- | --------------------------------------------------------- | ---------- |
| Spec update     | This document + current runtime/plugin compatibility docs | complete   |
| Case catalog    | Does not involve Conversation E2E                         | not-needed |
| Coverage matrix | BUV cases in this document                                | complete   |
| E2E handoff     | Deterministic version/asset contracts suffice             | not-needed |

## 6. Verification Record

| Verification item                   | Result                                                                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Red phase                           | Bootstrap, SEA Browser Use, and MCP server exact-version contracts all read the old `0.2.0` as expected and failed                   |
| Bootstrap plugin/cache tests        | 2 files / 39 tests passed                                                                                                            |
| Adapter stale/current cache test    | 1 passed, 46 skipped                                                                                                                 |
| Browser Use plugin tests            | 6 files / 32 tests passed                                                                                                            |
| SEA Browser Use version/assets test | 1/1 passed; package/manifest/SEA all `0.2.1`, required asset list complete                                                           |
| Desktop runtime asset scripts       | 39/39 passed                                                                                                                         |
| Remote official plugin assets       | 77/77 passed                                                                                                                         |
| Browser Use plugin build            | Passed, build identity `@pixcode/browser-use-plugin@0.2.1`                                                                           |
| CLI workspace typecheck             | 23/23 tasks passed                                                                                                                   |
| Root repository `pnpm typecheck`    | Passed                                                                                                                               |
| Root repository `pnpm lint`         | 0 errors, 36 existing warnings                                                                                                       |
| Feature graph check                 | node/edge/doc structure passed; found 1 existing stale code seed unrelated to this change, recorded in Graph Drift Candidates        |
| Old version rescan                  | Browser Use `0.2.0` remains only as stale cache fixture and this document's migration notes; other hits belong to unrelated fixtures |

Supplement: the SEA all-plugin alignment test is still blocked by the latest staging's existing
`restore-legacy-sessions` drift (package/manifest `0.1.1`, SEA list `0.1.0`); the independent Browser Use
SEA contract has been split out and passed, and this change does not modify that plugin out of scope.
