# Agent Official Plugin Discovery & Install Recommendation

## Product Contract

The Settings toggle "Auto-recommend plugins" is off by default, and missing legacy config values also default to off. When off, in-conversation plugin search and install-suggestion tools are completely hidden and cannot be invoked even if the user explicitly asks; manual search and install on the Settings page remain available. When enabled, the Agent may proactively query the official marketplace when a task clearly benefits. The setting is stored in app settings, delivered through the existing runtime preferences channel, captured per input, and takes effect on the next input; it does not retroactively interrupt an in-flight install confirmation. Tool availability is enforced at the trusted Host input boundary rather than by prompt instructions alone, and does not alter manual confirmation of already-displayed cards, availability of existing plugins, or automatic reload. Search returns trusted candidates only and does not install anything; suggestion cards require explicit confirmation from an authorized user. The first valid response in a session takes effect; skipping or cancelling does not trigger installation. Installation, session reload, and plugin availability are three independent facts.

```text
SearchPlugins → Official catalog snapshot → Exact name first, BM25 → Candidate summary
SuggestPluginInstall → Current connection capability check → CLI pending confirmation → Desktop/Mobile response
   Skip → Record tool result, continue original task
   Confirm → Refresh and re-verify identity, action, scope → Install/restore/enable under target storage root lock
       → Save tool result → Turn completion, admitted input and active work finish
       → Lifecycle controller synchronously acquires eligibility → Restart same session
       → Restore history and subscriptions; next user input can use the newly ready capabilities
```

## Tool Exposure

Both tools are deferred tools (`shouldDefer`), announced by name via ToolSearch with schemas loaded on demand rather than permanently included in every request. The setting and trusted-input gate still determine whether they enter the candidate set for the turn. Session-specific guidance does not inject plugin recommendation prompts for now; comments remain in code for future restoration.

## Telemetry

Agent search, recommendation card emission, user response, and post-confirmation install outcomes reuse `plugin_discovery` / `plugin_lifecycle` (`entry=agent_recommendation`). CLI events are reported from a single point via the Desktop Host without uploading query terms or recommendation reasons. See [Plugin Telemetry · Agent Recommendation Pipeline](../monitoring/plugin-lifecycle-telemetry.md#agent-recommended-links).

## Search & Pagination

Each call reads the candidate array once. Personal sources, hidden, retired, and identity-conflicted entries are excluded before scoring; install status adds no boost. Up to 10 items per page, returning bounded summaries, status, `stale`, and `cursor`. Reuses official catalog refresh throttling and in-flight request coalescing; on refresh failure, search falls back to the stale catalog, while pre-install forced refresh failure aborts writes.

The name field combines `name`, default display name, and all localized display names with deduplicated tokens; the detail field uses descriptions, translations, categories, and example prompts, deduplicating identical normalized field values while preserving actual term frequency. Normalized with NFKC + lowercase; contiguous CJK characters are split into overlapping bigrams without crossing punctuation or field boundaries; other alphanumeric runs match as whole tokens. Query tokens are deduplicated, and single CJK characters match exact names only. Full IDs do not participate in general term-frequency scoring. Ordering ranks exact full-ID or canonical-name matches first, then exact display-name matches, then remaining candidates by descending score with original ID tie-breaking. Each field uses non-empty document count and average field length: `idf = ln(1+(N-df+0.5)/(df+0.5))`, contribution `idf × tf × (k1+1)/(tf+k1×(1-b+b×len/avgLen))`. Name and detail are scored separately with weight 4:1, `k1=1.2`, and `b=0` / `0.75` respectively. Empty fields contribute 0. Only exact or positive-score results are kept. Cursors bind algorithm version, full normalized query, and stable candidate snapshot, rejecting cross-query, expired, or out-of-bounds cursors. No persistent index is built; ToolSearch and page pinyin search are unchanged.

## Multilingual Payload Boundaries

Each translation map for plugin names and descriptions allows at most 16 entries; language keys are capped at 64 UTF-16 code units, each text value at 4,000 code units and 4 KiB UTF-8 JSON-encoded, and each serialized translation map at 24 KiB. Default text is preserved outside the translation map budget, subject to existing per-field length validation.
Catalog-to-candidate conversion and install-interaction creation use the same trimmer, and protocol validation enforces the same limits. Exact matches or language-prefix fallbacks for all supported UI languages are prioritized so desktop and mobile sharing a session do not fight over a single "current language". Other languages fill remaining budget in original order; oversized keys are dropped, text is truncated within budget without splitting valid surrogate pairs, and excess entries are omitted from events. Oversized payloads bypassing the trimmer are rejected by schema validation. This boundary does not alter plugin identity, install confirmation, or retirement policy.

## Installation, Capability, and Reload Boundaries

- Auto-reload is scheduled for the originating session only when a card actually changes state; already-enabled, failed, skipped, and manual store installs do not trigger it. Actual writes determine triggering rather than lock-free pre-reads. Scope, authorization, and official stable ID are verified by the target Host; clients never specify download URLs or credentials. Plugin packages continue to be managed via the existing user install entry; session confirmation authorizes enabling in the current workspace by default without modifying other workspace overrides.
- All cooperating writers synchronize cross-process on the actual plugin storage root; reading current state, re-verification, cache activation, and config write-back all happen inside the mutex boundary. Cancellation is re-checked after acquiring the lock. The same lock must never be acquired recursively. Different Hosts and different storage roots are independent.
- The CLI lifecycle is the sole owner of reload, coalescing pending intent per instance; before reloading, it confirms tool results are persisted, turn and protocol completion finished, and no admitted queue, pending interaction, background work, or conflicting operation exists. Viewers do not block reload. Earlier admission leases take precedence; once replacement eligibility is acquired, admission to the old instance is closed. Idle state is never guessed via timers. Manual restart or instance release invalidates stale requests; failures follow lifecycle errors without restart loops or escalating to workspace restart.
- Refresh shares requests only while callers remain. When the last caller cancels, the request is immediately removed and aborted so subsequent calls can refresh cleanly. Late completion of an aborted request neither updates the cache nor counts as a throttle attempt.
- The default install card explicitly states "Install and enable in current workspace", authorizing installation and current-workspace enablement in one confirmation without adding a settings toggle. `action=install, scope=workspace` represents this combined action; the package is still installed into user storage. Within the same storage lock, the CLI re-verifies and installs, then uses the existing enablement entry to write `true` for the current workspace while preserving explicit user-level disablement and other workspace configs. If already installed but disabled, it only enables the current workspace.
- Historical `install/user` cards retain their original wording; the new executor re-validates action and scope without escalating an old confirmation into workspace-enablement authorization. Post-install enablement failure must clearly report installed-but-not-enabled rather than claiming ready; retries resume from the installed state. On success, safe reload is scheduled once; OAuth or required configuration still completes separately.
- Missing configuration also schedules safe reload and returns `needsConfiguration`; other not-yet-ready states return `refreshRequired`, with tool result body `Plugin is installed.` only (no longer telling the model "do not use the new capability this turn"): the skill and MCP catalogs hot-update with the install record and become visible on the next step of the same turn (see [Skills Live Catalog](../skills-live-catalog.md)); hooks and other capabilities still take effect via automatic reload after the turn finishes. The old tool call does not wait for restart or falsely claim ready. Install side effects are not rolled back on refresh failure. No synthetic user message is sent and the prior turn is not replayed. `skip` is recovered from session tool results; reconsideration only occurs when explicitly requested by a new user message.
- Client capabilities for old and new clients are determined by the current trusted connection, never inferred from historical tool calls. The new tools are exposed only to authorized inputs supporting cards when the auto-recommend toggle is on; old/read-only clients cannot initiate or approve using another client's capabilities. Snapshots, deltas, and replay project per connection; capability profile changes re-fetch snapshots. Desktop `continuous`, mobile `replayable`, `workspaceIdentity`, and `remoteSessionId` are preserved. Disconnecting and reconnecting the same instance on a supported client preserves pending confirmations, while legacy clients see normal session frames. Strict new fields are not sent to unknown CLIs.
- Acceptance: Real ZIP skills execute successfully on the next input in the same session; no synthetic input, lost prior input, or duplicate execution; concurrent two-process installs preserve install records, caches, and enabled entries; capability upgrades/downgrades, cold recovery, and multi-client retries do not leak interactions. Frozen real catalog with >= 60 annotated queries achieves Recall@10 and nDCG@10 >= legacy rules and improves targeted weak cases; pure search p95 <= 50 ms on the real catalog, plus 1,000 / 10,000 item benchmarks.

## Impact Brief

Changed layers: `option-source` / `validation` / `commit-effect` / `presentation` / `recovery`. Without a CodeGraph index in the workspace, static scanning at depth 2 was performed via source symbols and direct callers.

| Scenario                            | Entry & Shared Implementation                                      | Authoritative Owner / Commit Target       | Defaults & Validation                                | Platform Boundary / Isolation                        |
| ----------------------------------- | ------------------------------------------------------------------ | ----------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------- |
| Agent discovers plugins             | `runtime tools -> PluginDiscoveryPort -> plugins overview`         | Official canonical catalog                | Official ID, store visibility, pagination            | Target Host; never mixes personal marketplaces       |
| Suggest install                     | `V4InteractionDialogs -> plugin card -> resolveInteraction`        | CLI interaction registry / plugin storage | Explicit install or skip; User install               | Desktop `continuous`, mobile `snapshot/gap` recovery |
| Existing store & prompt suggestions | `PluginStoreListView / ConversationDraftSuggestedPromptsContainer` | Existing plugin management                | Preserves existing install, restore, enable behavior | Does not alter draft or auto-send semantics          |

| Tier             | Relationship & Evidence                                          | Handling                                                             |
| ---------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------- |
| `must-inspect`   | `runtime-tools -> handlers -> executor context`                  | Thread port through, register by host capability                     |
| `must-inspect`   | `V4 registry -> product-projection -> pendingInteractions -> UI` | Dedicated interaction, no auto-resolve, single answer across clients |
| `must-inspect`   | `plugins.ts -> marketplace adapter / storage lock`               | Reuse install/restore/enable and SHA verification                    |
| `should-inspect` | Store Listing / official refresh / store hiding rules            | Single source, cache state, single hiding rule point                 |
| `invariant-only` | `session plugin catalog / CommandInbox / owner route`            | Safe reload of current instance, no extra queues                     |

Shared behavior: catalog, storage, install primitives, V4 delivery. Difference: the new entry awaits confirmation in the current session, whereas legacy suggested prompts only edit unsent drafts. Mutable state is owned by the CLI; Host/Renderer only route and project. Existing storage formats are not migrated.

Graph delta: Added `capability.agent-plugin-discovery`, linking official marketplace source, V4 interactions, and plugin storage; no prior node covered this capability, so existing capability definitions are unchanged. Open product questions: none; proceed per confirmed plan.

## Accepted Verification Scenarios

| ID    | Setup -> Action -> Assertion                                                                                                                                               | Evidence                                                                   |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| APD01 | EN/ZH official entries / personal entries / hidden entries -> query -> returns only relevant visible official entries; pagination has no gaps/duplicates                   | bootstrap unit tests                                                       |
| APD02 | Concurrent queries / stale / offline catalog -> refresh -> single-flight, 10-minute throttle, explicit `stale`                                                             | bootstrap unit tests                                                       |
| APD03 | `missing` / `disabled` / `restorable` -> suggest & confirm -> corresponding install / Workspace enable / builtin restore                                                   | adapter unit tests & Desktop E2E                                           |
| APD04 | Confirmation card -> wait / skip / cancel / dual-client click -> no auto-install, at most one mutation, skip is resumable                                                  | registry/projection/runtime & E2E                                          |
| APD05 | Forged ID / hidden / delisted / refresh failure -> suggest or confirm -> no install side effects                                                                           | bootstrap unit tests                                                       |
| APD06 | Card performs install -> tool result reports installed only -> same-turn ZIP Skill call -> reload same session after turn work finishes -> next user input calls ZIP Skill | bootstrap/core unit tests & PLM-LC-021 Desktop E2E                         |
| APD07 | New/old clients, standalone CLI, subagent -> create/execute -> only clients with toggle on and interaction support receive recommendation tools                            | registration & protocol tests                                              |
| APD08 | Desktop/Mobile same session -> mobile disconnect/reconnect -> card recovers from same snapshot, answered once only                                                         | V4 profile/schema/registry regressions pass; live mobile relay E2E pending |
| APD09 | External-service tasks vs ordinary coding tasks -> real model -> queries when helpful, does not over-recommend on ordinary tasks                                           | Not run: missing test model credentials; separate from replay              |

State dimensions cover high-risk combinations of catalog availability, plugin lifecycle, interaction decisions, client capabilities, and delivery profiles. Auto-install, third-party catalogs, mid-turn hot-reload, and unattended install are pruned as out-of-scope; manual approval has no timeout auto-approve. New E2E cases remain `manual-review/pending` until human review before entering formal CI.

## 2026-11-04 Settings Toggle Verification

"Settings → Agent Capabilities → Behavior & Tools → Auto-recommend plugins" is off by default. The entry moved on 2026-11-06; the run below reflects the pre-move control behavior. macOS Desktop E2E passed 1/1 (`desktop-e2e-20261104033807665-p58349-3fcf657995c2b204`): when off by default, explicit requests still did not expose search/recommend tools; when enabled, tools appeared and post-install auto-reload worked; when turned off again, new inputs in the same session no longer received the tools. Toggle state persisted across reopening Settings, verified in Chinese dark and English light narrow viewports. Live mobile relay was not part of this run.

## 2026-11-03 Verification

Verified against merged `staging@9e6d2f72d4`. 15 affected CLI test files (423 tests) passed; after rebuilding Desktop, the following cases ran with system FFmpeg recording:

- PLM-LC-021 (macOS Desktop): 1/1 passed (`desktop-e2e-20261103124904313-p61172-59e756836ce2d8a0`). First skipped and confirmed not installed, then confirmed install in another task. Generation incremented by 1 only, main replay had only search, suggest, and install-result requests; next user input invoked a real ZIP Skill whose tool result contained archive body text. Title generation ran as background work separate from main conversation request counts. Not auto-promoted to CI.
- P2: Targeted CLI / Core regressions (6 files, 150 tests) passed, covering SQLite cold recovery, capability switching on subsequent inputs, snapshot/delta/replay across two client types on one instance, and ensuring legacy client responses cannot approve installs. Protocol tests do not replace real legacy-client or mobile-relay verification.
- P1: Dual-process real ZIP install regression verified two records, two caches, and two enabled entries. BM25 frozen catalog, annotated queries, and metrics are in [Search Evaluation](../../apps/pixcode-cli/packages/bootstrap/tests/data/plugin-discovery-search/README.md). Fixed model replay proves the tool pipeline only, not autonomous model recommendation quality.

Review-fix re-verification: immediate retry after last reader cancels, late stale refresh, and user-level install preserving explicit disablement all have CLI regressions. Rebuilt CLI and replayed PLM-LC-021 (`desktop-e2e-20261103131023883-p21774-062cb58fecfdf9b2`), 1/1 passed.

## Prior Full-Flow Visual Evidence (Does Not Prove Auto-Reload)

Candidate E2E continuously recorded the Electron window from before prompt submission through query, confirmation card, skip outcome, new-task install confirmation, install result, and Settings installed details, saving numbered screenshots at each key step using `electron_capture_page`. Recordings and screenshots reflect real app execution; model decisions remain driven by case-local replay and do not constitute live model recommendation or mobile relay verification.

2026-09-16 re-recording passed: run `desktop-e2e-20260916132529990-p47686-fae27eb93008b51f`, 1/1 E2E; 21.8s video, 109 frames, 11 numbered screenshots, Settings toggle verified `true`. Artifacts under `packages/desktop/.e2e-artifacts/plugin-management/plm-lc-021/`: `full-flow.webm`, `full-flow.mp4`, `full-flow-screenshots.zip`, `full-flow.json`. Root typecheck/lint, Desktop `typecheck:e2e`, fixture check, and architecture check all passed with existing warnings preserved.

## Verification Commands

Root typecheck/lint/architecture, CLI typecheck/lint and affected `contracts`/`core`/`bootstrap` tests; Desktop E2E typecheck, plugin-recommendation candidate E2E, and mobile interaction verification. Record actual commands and results; note explicitly when real-model credentials are unavailable rather than substituting fixed replay.

### 2026-09-16 Implementation Verification

Baseline: `origin/staging@c32957bdad0002b0bebb42d87ddfa257288f94a4` on an isolated feature branch, run under the repo's pinned mise Node/pnpm environment:

| Check                                                 | Actual Result                                                                                                                                   |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm architecture:check --changed`                   | Passed, 0 architecture violations                                                                                                               |
| `pnpm typecheck`                                      | Passed                                                                                                                                          |
| `pnpm exec pnpm --dir apps/pixcode-cli typecheck`     | Passed, 24 tasks                                                                                                                                |
| `pnpm lint`                                           | Passed, 51 existing warnings, 0 errors                                                                                                          |
| Full CLI `pnpm exec pnpm --dir apps/pixcode-cli lint` | Failed: baseline already had `max-lines` violations. Diffed against HEAD with same rules: all 6 over-limit files pre-existed, 0 new diagnostics |
| Affected CLI regressions                              | 13 files / 378 tests passed; final incremental check 5 files / 27 tests passed                                                                  |
| Protocol adapter targeted tests                       | 4 tests passed: restore entry, Workspace enable override, missing config, `workspaceIdentity` pass-through on activation                        |
| App protocol/connection/UI regressions                | 10 files / 121 tests passed                                                                                                                     |
| `pnpm --filter @pixcode/desktop typecheck:e2e`        | Passed                                                                                                                                          |
| Candidate fixture check                               | Passed; 2 existing warnings on completion markers retained                                                                                      |
| Desktop candidate E2E                                 | macOS 1/1 passed (real ZIP install & state read; still `pending`)                                                                               |
| `git diff --check`                                    | Passed                                                                                                                                          |

Final Desktop run ID: `desktop-e2e-20260916115741578-p84753-08fac10243dccf5a` using `PIXCODE_E2E_SOURCE_EVIDENCE=1`, `PIXCODE_E2E_MANUAL_REVIEW=1`, and case-local replay fixtures. Report at `packages/desktop/.e2e-artifacts/<run-id>/summary.md`, screenshots at `packages/desktop/.e2e-artifacts/plugin-management/plm-lc-021/`.

Remaining unverified evidence: live-model recommendation precision/recall evaluation (no E2E model credentials configured in test environment); real mobile `/remote` dual-client click & reconnect E2E via live relay; Windows/Linux device runs.
