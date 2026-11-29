# Conversation Workspace Target Resolution Module

## Problem and Fix Scope

`resolveConversationWorkspaceTarget.ts` was added on 2026-09-13 to the unmanaged `ui` root module, triggering `unmanaged-new-file` and causing `verify:pre-push` to exit before the business unit tests.

Move the resolver into `packages/ui/src/conversation-workspace-target/`, register `conversation-workspace-target` as a managed module, and complete the contract, examples, and contract tests. The original Root call switches to the public entry. The architecture rules, date threshold, and baseline are retained.

## Pre-Implementation Decisions

- Layering: the contract defines a minimal read-only tab view and operation ports; the app layer composes the ports and does not directly import the Zustand store, Host, or platform implementations.
- Single owner: the window tab store owns tabs, and Registry / SourceManager own remote connections and Source ownership. The module holds no mutable state or persisted data.
- Single path: Root injects the existing `openRemoteConversation`, Source queries, and local directory resolution; no new open command or connection is introduced.
- Timing and failure: follow the current implementation — first wait for the remote open to complete, then read the Source and the latest tabs; match the conversation tab by Source and return its path and identity. When the Source is unknown, the tab is missing, or a port fails, propagate the error upward; do not fall back to local.
- Retry and concurrency: reuse the original open port's admission; do not add leases, timeouts, dedup caches, or queues.

```mermaid
sequenceDiagram
  participant Root
  participant Resolver as Target Resolver
  participant Owner as Existing store / Registry
  Root->>Resolver: current workspace + operation ports
  Resolver->>Owner: read current tab
  Resolver->>Owner: await openRemoteConversation
  Owner-->>Resolver: open complete
  Resolver->>Owner: re-read Source and tabs
  Resolver-->>Root: path + identity for the same Source
```

## Invariants and Compatibility Boundaries

An existing conversation tab returns itself directly; local projects keep using local directory resolution. Local and remote entries with the same path, and different Sources, remain isolated by identity. Settings tabs do not participate in workspace selection. The migration only changes module ownership and imports; it does not modify the database, protocol, UI, theme, or copy. The desktop continuous and mobile web-remote-replayable/shared-host paths both keep using the original path.

## Verification Requirements

First switch the existing six real tab store regression cases to the public entry, confirm they fail when the new entry does not exist, then migrate the implementation. Contract tests add non-workspace tabs, port exceptions, and Source read-back after opening. Run the related unit tests, typecheck, lint, the architecture check for the default branch range, and the full `verify:pre-push`. There is no interactive behavior change this time; check existing E2E coverage, and list environment verifications that were not run separately.

## Follow-Up Gate: Migration Test Expectations

After the architecture gate was lifted, the full unit tests found that the startup-barrier assertion in `taskIndexRepoWorkspaceIdentity.test.ts` only expected `0005_projects` and did not include the registered `0006_default_workspace_tasks`. Fix the test to verify both migrations sorted by ID, and verify after reopening that the ledger is unchanged; retain the assertion "does not re-import settings". This fix does not modify the migration implementation, SQL, or checksum.

## Follow-Up Gate: Project Row Default References

`reactStableReferences.test.ts` found that the `availability` and `additionalActions` defaults of `ProjectNodeContent` create new references on every render. Hoist the two read-only-consumed defaults to module constants; still use the original project-row rendering, menu, and operation paths, with the state owner, UI, default online semantics, and operation set unchanged. First record the original check failure, then run the reference check and the existing project-row component tests.

## Follow-Up Gate: Settings Order and Archive Test Timing

- The project repository already returns projects with "newly created first within the same Host", and the settings compatibility projection follows that order. Update the duplicate-root dedup expectation in `workspace-settings/contract.test.ts` to `/shared`, `/local`, retaining all assertions that deleted items do not revive.
- `projectAutoArchiveSelection.test.ts` originally waited for the second refresh before releasing the first; the current `docs/task-first-submit-visibility.md` specifies that overlapping refreshes share a flight, so the test deadlocked itself. Change the late-response scenario to switch service: the new service's tree is accepted first, then the old service's archive result is released, verifying that the old response does not clean up tasks or overwrite the new tree; do not change the refresh or archive implementation.

```text
Old test: read A in flight -> await refresh (reuses A) -> release A (never reached)
Fix: old service's A in flight -> switch service -> accept new tree -> release A -> old result rejected
```

## Verification Record (2026-09-16)

- Resolver module, real tab store, existing local directory hook: 3 files / 10 items passed; after type stripping, the resolver function matches the original implementation with the existing workspace kind guard inlined.
- Migration startup barrier and project-storage contract passed; React reference check, project-row online/offline component interaction, and download tests: 3 files / 11 items passed.
- Final typecheck and changed-file format check passed; lint retains 47 existing warnings and 0 errors; the default origin/staging range architecture check has 0 violations, with no baseline adjustment.
- The first full check exposed the migration assertion and default-reference problems before the fix, and also showed settings write/download timing failures; the two timing cases passed when rerun separately, without modifying their production implementations or test timeouts. The old round was stopped, and the final complete result is recorded separately.
- The second full run took 504 seconds: 1,785 files / 15,522 items passed, 2 files / 14 items skipped, with only the settings-order and old archive-timing items failing. After fixing those two tests, running them together with the first regression gave 3 files / 10 items passed. This distinguishes the full run from the post-fix targeted verification; the actual push still runs the full hook.
- Checked CWP13/CWP15 in `conversation-session-ssh-remote-project-conversation-scope.test.ts`; the cases remain manual-review/pending. Real SSH, mobile shared-host, and Windows/Linux GUI were not rerun this time, and historical E2E is not used as evidence for the current submission.
