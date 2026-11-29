# MR 2028 Change Scope: Workspace Hook Trust v2 (feat/hook-trust-v2 → staging)

**Total**: 21 commits / 196 files / +25,700 −1,225 (based on origin/staging).

## 0. What This MR Does

Workspace Hook Trust = a workspace-level Hook trust/admission mechanism (soft gate). Background attack chain: external deep link → open a malicious workspace → SessionStart hooks declared in project configuration automatically execute local commands. A prior fix stripped project hooks from executable configuration (ignoring them uniformly); this MR builds a complete trust system on top and restores project hook usability:

- Project hook declarations normalize into immutable `HookBundleSnapshot`, computing `hookDeclarationDigest` per declaration;
- Persistent Trust stores in the user-side trust store keyed by `workspaceIdentity + hookDeclarationDigest` (`~/.pixcode/security/workspace-hook-trust-v1.json`; workspace files cannot self-grant trust);
- **Soft gate**: untrusted hooks do not block turns — skip this round and report `HookRunBlocked`, with a pending banner appearing at the chat bottom; users click "Trust" per declaration in `Settings → Hooks`; trust applies only to future natural events, skipped SessionStart events are not replayed; declaration semantic changes → digest changes → old Trust expires;
- Managed policy deny takes precedence; no capable host, corrupt store, and snapshot mismatch all fail-closed;
- Headless/CLI operates through `pixcode hooks trust status|grant|revoke`.

Semantic authority spec: `docs/specs/workspace-hook-trust-persistent-only.md` (v2 retains only one authorization kind, "per-declaration persistent Trust for single exact declarations", deleting v1 allow_once/trust_all/keep_blocked multi-state authorizations).

## 1. Layered Change Overview

```
┌─ UI ─────────────────────────────────────────────────────────────┐
│ Settings→Hooks inline [Trust] buttons + lock switches · pending banner · review store  │  27 files
├─ Services ───────────────────────────────────────────────────────┤
│ hooksService reads trust store (full schema, same judgment) · settings data model   │  18 files
├─ Shared ─────────────────────────────────────────────────────────┤
│ v4 protocol projections workspaceHookAdmission/review · discovery · store     │  30 files
│ file schema (single-source authority, contracts re-export)                      │
├─ Bootstrap (apps/pixcode-cli)─────────────────────────────────────┤
│ app assembly · review controller/supervisor · pretrust RPC ·         │  46 files
│ CLI status/grant/revoke · v4 commands handlers                   │
├─ Core ───────────────────────────────────────────────────────────┤
│ Trust domain (digest/records/evaluation) · coordinator · runtime        │  31 files
│ admission (soft gate + HookRunBlocked) · review flow · policy/telemetry│
├─ Contracts / Adapters / CLI ─────────────────────────────────────┤
│ Trust store file/record/decision schemas · atomic persistence (rename retries) │  26 files
│ · pixcode hooks trust commands                                         │
├─ Desktop E2E ────────────────────────────────────────────────────┤
│ HK05–HK07 manual-review pending spec + fixture + wdio cold-start wiring  │   3 files
├─ Docs / Scripts ─────────────────────────────────────────────────┤
│ Main spec/persistent-only/soft-gate · user guide · manual acceptance ·         │  13 files
│ UAT fixture generator · coverage matrix · change-scope document               │
└──────────────────────────────────────────────────────────────────┘
```

## 2. Module Details

| Module         | Scale               | Core content                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **bootstrap**  | 46 files +6,879−337 | Review flow sole production entry `requestReview` (controller L607: flow reuse/supervisor/serial queue/deadline closure); workspace-level Settings pretrust RPC (new in v2, no-session scenarios, persists after managed policy validation); `pixcode hooks trust` CLI domain logic (status explicitly reports `workspace_hooks_trust_store_corrupt` for corruption); v4 protocol commands wiring                     |
| **core**       | 31 files +3,480−358 | Trust domain trio (types/domain/records); `evaluateWorkspaceHookEntry` (`effectiveRunnable = admitted && configuredEnabled && policy != deny`); per-workspace coordinator (security revision, policy subscription); runtime admission (pending reports `{pendingCount,bundleDigest,workspaceIdentity}`); runner soft gate emits `HookRunBlocked` (reasonCode `workspace_hooks_pending_trust`, without blocking turns) |
| **shared**     | 30 files +2,625−55  | v4 protocol: `pixcode-protocol-v4/workspace-hook-review` (decision/target/payload), snapshot/delta incremental field `workspaceHookAdmission` (additive, default null); discovery alignment; **store file schema single source** `workspace-hook-trust-store-file.ts` (CR-01 fix landing point)                                                                                                                       |
| **ui**         | 27 files +2,524−103 | `HooksSection`/`HooksList` inline trust interactions (untrusted rows: [Trust] button + locked-off Switch, no status badges/no bulk actions); `useWorkspaceHookInlineTrust` (RPC must route to the target workspace's host, preventing boundary crossing); `WorkspaceHookPendingBanner` ([Review]/[Ignore], Ignore is renderer-local dismiss); review store; reasonCode→i18n mapping                                   |
| **services**   | 18 files +1,575−240 | `hooksService` reads workspace configuration + trust store (v2 final state: complete strict schema, same judgment as runtime/adapters; async ENOENT distinguished); workspace hook settings model (discovery→UI rows); trust store corruption reports `trustStoreCorrupt`                                                                                                                                             |
| **adapters**   | 11 files +1,432−83  | File trust store: atomic writes (temp+fsync+rename, bounded Windows EPERM/EBUSY retries), file locks + stale cleanup, corruption rename recovery (`*.corrupt-<ts>`), revoke empty-array rejection, compact                                                                                                                                                                                                            |
| **contracts**  | 6 files +724−2      | Digest schema v1, review timeout, `WorkspaceHookTrustState`/admission class/reasonCode enums, effective state schema, bundle snapshot schema, review flow state, store file schema (now shared re-export), policy schema                                                                                                                                                                                              |
| **cli**        | 9 files +610−20     | `pixcode hooks trust status                                                                                                                                                                                                                                                                                                                                                                                           | review | grant | revoke` commands (--workspace/--hook-digest/--all-current/--bundle-digest/--json); human output includes grant guidance for pending and recovery guidance for corruption |
| **desktop**    | 5 files             | HK05–HK07 formal e2e + fixture helper + wdio.conf cold-start wiring + case-local provider fixture/manifest                                                                                                                                                                                                                                                                                                            |
| **docs**       | 13 files +5,005−27  | Main spec `workspace-hook-trust.md`, semantic authority `workspace-hook-trust-persistent-only.md`, soft-gate design `workspace-hook-trust-soft-gate.md`, user guide (including corruption recovery), manual acceptance handbook, conversation-session case catalog (HK05–07) + coverage matrix, change-scope document (this file)                                                                                     |
| **scripts**    | 1 file +258         | `create-workspace-hook-trust-uat-fixture.mjs`: generates harmless UAT workspaces (3 declarations + executions.jsonl recorder), `--verify` on-site drift prevention                                                                                                                                                                                                                                                    |
| **Root/other** | 2 files +137        | `pnpm-lock.yaml` (contracts adds `@pixcode/shared` workspace dependency); `.agents/skills/feature-boundary-planner/references/pixcode-feature-graph.yaml` (feature graph registration)                                                                                                                                                                                                                                |

## 3. Key Design Decisions

1. **v2 = persistent-only** (`141ebf7bda`): deletes the v1 multi-state authorization state machine (allow_once/trust_all/keep_blocked/timeout automatic decisions/SessionStart replay/standalone review panel), retaining only per-declaration exact persistent Trust. Decision contracts converge to `{ action: "trust_selected"; reviewItemIds }`.
2. **Trust store schema single source** (CR-01): schema sinks into `@pixcode/shared` (zod4), with contracts re-exporting (zod3 side does not compose references); services/runtime/CLI judge the same file identically — JSON syntax errors and structural illegality (missing schemaVersion/required fields, illegal decision/timestamps, unknown fields) all count as corrupt fail-closed, with no trusted_persistent displayed under corruption.
3. **Soft-gate semantics**: untrusted hooks skip this round + `HookRunBlocked` (without impersonating `HookRunFailed`), turns do not wait; trust applies only to future natural events; banner Ignore is renderer-local behavior (key = sessionId+bundleDigest) and produces no Trust mutation.
4. **workspaceIdentity isolation throughout**: trust keys, review bindings, pretrust RPC, and cache deduplication all follow `workspaceIdentity` (local fallback workspacePath); remote workspaces must not become local submission channels through path fallback.

## 4. Test and Verification Status

| Layer             | Evidence                                                                                                                                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit/integration  | 2,800+ cases: full contracts/core/adapters/bootstrap/cli/services/shared/ui coverage (including CR-01 parity 9 cases red→green, schema corruption samples 12 cases, review controller timing/concurrency/superseded) |
| Desktop E2E       | HK05–HK07 manual-review pending spec, macOS replay 3/3 passed (`desktop-e2e-20260817093717062-p95687-5fe4ae6a35334d65`, rerun after staging merge)                                                                   |
| typecheck/lint    | shared/services/contracts/bootstrap/cli + desktop all pass                                                                                                                                                           |
| Manual acceptance | `docs/testing/workspace-hook-trust-manual-acceptance.md` (UAT-01~05) + UAT fixture script                                                                                                                            |

**Verification still to add** (follow up after merge):

- Windows: trust store rename retries, e2e Docker admit / CI shards (`run-windows-e2e-shards.mjs`).
- After manual e2e spec review, run `e2e:promote` to formal directories and update matrix paths.
- Six pre-existing staging upstream unit-test failures (appARMSBootstrap minified pattern / feedback base assertions / onRuntimeLifecycle mock) are unrelated to this MR and need separate fixes.

## 4.5 Accompanying v4 Concurrency Fix (Review Note)

The MR contains one v4 change outside the hook trust domain but logically coupled to it, explicitly declared here for informed review:

**Turn-start uncertainty semantics in prompt-turn.ts / queue.ts** (+133/−81 and +31):

- Adds the `turnStartUncertain` flag and `fault.command.turnStartProjectionCommitFailed` reasonCode; `queue.ts` sendQueuedNow, when promotion fails with uncertainty-class failures, **keeps promoting without rolling back to queued** — late canonical TurnStarted events concurrent with retries would form duplicate messages.
- Logical link to the soft gate: the soft gate requires "turns never wait for review", and pending-hook skip paths share the same authority/projection commit timing as turn startup; concurrency windows exposed after admission exceptions inject into that timing belong to the same commit chain and cannot be cleanly stripped (stripping would require rewriting history and rebasing all subsequent commits).
- Review recommendation: treat it as an independent concurrency-correctness fix: focus on the `isPromptTurnStartUncertainFailure` branch in queue.ts (keeping promoting) and the `isTurnStartAuthorityObserved` determination in prompt-turn.ts.

**fork-edit-retry.ts**: previously mixed-in prettier rearrangement noise (+24/−57, zero semantic change) has been restored to the staging version and no longer appears in the MR diff.

## 5. Compatibility Notes

- Protocol increments are all additive (new v4 snapshot/delta fields default null); old clients can ignore them.
- Users with existing pixcode.json/.pixcode/config.json after upgrading: project hooks change from "ignored by security policy" to "pending-trust soft gate", first seeing per-declaration trust entries on the settings page — behavior changes match expectations with banner guidance.
- Desktop continuous and mobile replayable paths: trust determination completes in shared runtime/services layers, without changing stream/snapshot/queue/owner semantics; mobile uses the same review RPC and same trust store.
